/*
 * Base locale (mode DÉMO et tests) : reproduit le comportement du serveur Supabase
 * (versions, références uniques, anti-doublon, contrôle de stock et de paiements, audit),
 * en stockant les données dans le navigateur (localStorage) ou en mémoire.
 * Le code de référence côté serveur est la fonction commit_lot de supabase/schema.sql :
 * toute règle changée ici doit l'être là-bas.
 */
(function () {
  var u = GC.u;

  var TABLES = ['Parametres', 'Comptes', 'Categories', 'Produits', 'Variantes', 'Clients', 'Fournisseurs',
    'Ventes', 'VentesLignes', 'Achats', 'AchatsLignes', 'Paiements', '_Mouvements',
    'Depenses', 'Retours', 'RetoursLignes', 'Avoirs', 'Inventaires', 'InventairesLignes'];
  var UNIQUE = { Variantes: ['sku'], Paiements: ['reference_externe'] };
  var PIECES = { 'Vente': { table: 'Ventes', sens: 'Entrée' }, 'Achat': { table: 'Achats', sens: 'Sortie' }, 'Dépense': { table: 'Depenses', sens: 'Sortie' } };

  var DEFAULT_PARAMS = [
    ['nom_boutique', 'Ma Boutique (démo)'], ['devise', 'FCFA'], ['decimales', '0'],
    ['canaux', 'Boutique,WhatsApp,Facebook,Instagram,Site web,Téléphone'],
    ['modes_paiement', 'Espèces,Mobile Money,Virement,Carte'],
    ['stock_negatif_autorise', 'non'],
    ['delai_creance_jours', '30'], ['delai_reception_jours', '15'], ['seuil_ecart_inventaire', '50000'],
    ['categories_depenses', 'Loyer,Salaires,Électricité / eau,Transport,Communication,Marketing,Fournitures,Impôts et taxes,Entretien,Banque / frais,Autre']
  ];
  var DEFAULT_COMPTES = [['CPT-CAISSE', 'Caisse', 'Espèces'], ['CPT-MOMO', 'Mobile Money', 'Mobile Money'], ['CPT-BANQUE', 'Banque', 'Banque']];

  function emptyState() {
    var now = u.nowIso();
    var s = { data: {}, counters: {}, idem: {}, audit: [] };
    TABLES.forEach(function (t) { s.data[t] = []; });
    DEFAULT_PARAMS.forEach(function (p) { s.data.Parametres.push({ id: p[0], valeur: p[1], description: '', version: 1, cree_le: now, modifie_le: now }); });
    DEFAULT_COMPTES.forEach(function (c) { s.data.Comptes.push({ id: c[0], nom: c[1], type: c[2], solde_initial: 0, actif: true, notes: '', version: 1, cree_le: now, modifie_le: now }); });
    return s;
  }

  function err(code, msg) { return new u.BizError(msg, code); }

  /**
   * @param {string|null} storageKey  clé localStorage, ou null pour une base en mémoire (tests)
   */
  function LocalDb(storageKey) {
    this.key = storageKey;
    this.state = null;
    if (storageKey) {
      try { this.state = JSON.parse(localStorage.getItem(storageKey) || 'null'); } catch (e) { this.state = null; }
    }
    if (!this.state) this.state = emptyState();
    TABLES.forEach(function (t) { if (!this.state.data[t]) this.state.data[t] = []; }, this);
    // Mise à niveau d'une démo plus ancienne : paramètres ajoutés depuis
    var have = {}, now = u.nowIso(), P = this.state.data.Parametres;
    P.forEach(function (r) { have[r.id] = 1; });
    DEFAULT_PARAMS.forEach(function (p) { if (!have[p[0]]) P.push({ id: p[0], valeur: p[1], description: '', version: 1, cree_le: now, modifie_le: now }); });
  }

  LocalDb.prototype.save = function () { if (this.key) localStorage.setItem(this.key, JSON.stringify(this.state)); };
  LocalDb.prototype.reset = function () { this.state = emptyState(); this.save(); };
  LocalDb.prototype.ping = function () { return Promise.resolve({ ok: true, nom: 'Base locale (démo)' }); };
  LocalDb.prototype.loadAll = function () { return Promise.resolve({ ok: true, data: u.clone(this.state.data) }); };
  LocalDb.prototype.audit = function (lim) { return Promise.resolve({ ok: true, rows: this.state.audit.slice(-(lim || 200)).reverse() }); };

  LocalDb.prototype.commit = function (cs) {
    try { return Promise.resolve(this.commitSync(cs)); } catch (e) { return Promise.reject(e); }
  };

  LocalDb.prototype.commitSync = function (cs) {
    var st = this.state;
    if (!cs.idem) throw err('REQUETE', "Clé d'idempotence manquante.");
    if (st.idem[cs.idem]) throw err('DOUBLON', 'Cette opération a déjà été enregistrée (double envoi bloqué).');
    // Travail sur une copie : rien n'est appliqué si une règle échoue (atomicité)
    var data = u.clone(st.data), counters = u.clone(st.counters);
    var now = u.nowIso(), touched = {}, audit = [];
    var find = function (t, id) { var rows = data[t]; for (var i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i]; return null; };
    var mark = function (t, id) { (touched[t] = touched[t] || {})[id] = true; };

    (cs.updates || []).forEach(function (up) {
      if (!data[up.table]) throw err('REQUETE', 'Table inconnue : ' + up.table);
      var row = find(up.table, up.id);
      if (!row) throw err('INTROUVABLE', up.table + ' ' + up.id + ' introuvable.');
      if (Number(row.version) !== Number(up.version)) throw err('CONFLIT', 'Donnée modifiée entre-temps sur un autre appareil. Rechargez puis recommencez.');
      var before = {};
      Object.keys(up.set).forEach(function (k) { if (k === 'id' || k === 'version' || k === 'cree_le') return; before[k] = row[k]; row[k] = up.set[k]; });
      row.version = Number(row.version) + 1;
      row.modifie_le = now;
      mark(up.table, up.id);
      audit.push({ date: now, operation: cs.label, action: 'MODIF', table: up.table, id: up.id, avant: JSON.stringify(before), apres: JSON.stringify(up.set) });
    });

    (cs.inserts || []).forEach(function (op) {
      if (!data[op.table]) throw err('REQUETE', 'Table inconnue : ' + op.table);
      var row = u.clone(op.row);
      if (!row.id) throw err('REQUETE', 'Identifiant manquant.');
      if (find(op.table, row.id)) throw err('DOUBLON', 'Identifiant déjà existant.');
      if (op.refPrefix) {
        var key = op.refPrefix + '-' + String(row.date || now).slice(0, 4);
        counters[key] = (counters[key] || 0) + 1;
        row.ref = key + '-' + ('0000' + counters[key]).slice(-5);
      }
      row.version = 1; row.cree_le = now; row.modifie_le = now;
      data[op.table].push(row);
      mark(op.table, row.id);
      audit.push({ date: now, operation: cs.label, action: 'CREATION', table: op.table, id: row.id, avant: '', apres: JSON.stringify(row) });
    });

    validate(data, touched, find);

    st.data = data; st.counters = counters; st.idem[cs.idem] = now;
    st.audit = st.audit.concat(audit).slice(-2000);
    this.save();
    var out = {};
    Object.keys(touched).forEach(function (t) { out[t] = Object.keys(touched[t]).map(function (id) { return u.clone(find(t, id)); }); });
    return { ok: true, rows: out };
  };

  function validate(data, touched, find) {
    var params = {};
    data.Parametres.forEach(function (r) { params[r.id] = r.valeur; });
    var negOk = String(params.stock_negatif_autorise || 'non').toLowerCase() === 'oui';
    if (touched.Variantes && !negOk) {
      Object.keys(touched.Variantes).forEach(function (id) {
        var v = find('Variantes', id), phys = Number(v.stock_physique), res = Number(v.stock_reserve);
        if (phys < 0 || res < 0 || phys - res < -1e-9) throw err('STOCK', 'Stock insuffisant pour ' + (v.sku || id) + ' (physique ' + phys + ', réservé ' + res + ').');
      });
    }
    Object.keys(UNIQUE).forEach(function (t) {
      if (!touched[t]) return;
      UNIQUE[t].forEach(function (col) {
        var seen = {};
        data[t].forEach(function (r) {
          var v = String(r[col] || '').trim().toLowerCase();
          if (!v || r.statut === 'Annulé') return;
          if (seen[v]) throw err('DOUBLON', 'Valeur déjà utilisée pour « ' + col + ' » : ' + r[col]);
          seen[v] = 1;
        });
      });
    });
    if (touched.Paiements) {
      var sums = {};
      data.Paiements.forEach(function (p) {
        if (p.statut === 'Annulé' || !PIECES[p.type_piece]) return;
        var k = p.type_piece + '|' + p.piece_id;
        sums[k] = (sums[k] || 0) + (p.sens === PIECES[p.type_piece].sens ? 1 : -1) * Number(p.montant);
      });
      Object.keys(touched.Paiements).forEach(function (id) {
        var p = find('Paiements', id);
        if (p.statut !== 'Annulé' && !(Number(p.montant) > 0)) throw err('PAIEMENT', 'Montant de paiement invalide.');
        if (!PIECES[p.type_piece] || p.statut === 'Annulé') return;
        var piece = find(PIECES[p.type_piece].table, p.piece_id);
        if (!piece) throw err('PAIEMENT', 'Pièce liée introuvable.');
        if (piece.statut === 'Annulée' || piece.statut === 'Annulé') throw err('PAIEMENT', 'Pièce annulée : paiement refusé.');
        var net = sums[p.type_piece + '|' + p.piece_id], max = Number(piece.total) - Number(piece.montant_retourne || 0);
        if (net > max + 0.005) throw err('PAIEMENT', 'Le total payé dépasserait le montant de ' + (piece.ref || 'la pièce') + '.');
        if (net < -0.005) throw err('PAIEMENT', 'Remboursement supérieur aux sommes reçues pour ' + (piece.ref || 'la pièce') + '.');
      });
    }
    if (touched.Avoirs) {
      Object.keys(touched.Avoirs).forEach(function (id) {
        var a = find('Avoirs', id);
        if (Number(a.montant_utilise) > Number(a.montant) + 0.005 || Number(a.montant_utilise) < -0.005) throw err('AVOIR', "Solde de l'avoir " + (a.ref || '') + ' insuffisant.');
      });
    }
    if (touched.RetoursLignes) {
      var ret = {};
      data.RetoursLignes.forEach(function (r) { ret[r.vente_ligne_id] = (ret[r.vente_ligne_id] || 0) + Number(r.quantite); });
      Object.keys(touched.RetoursLignes).forEach(function (id) {
        var r = find('RetoursLignes', id), vl = find('VentesLignes', r.vente_ligne_id);
        if (!vl) throw err('RETOUR', 'Ligne de vente introuvable.');
        if (ret[r.vente_ligne_id] > Number(vl.quantite) + 1e-9) throw err('RETOUR', 'Quantité retournée supérieure à la quantité vendue (' + vl.designation + ').');
      });
    }
  }

  GC.LocalDb = LocalDb;
})();
