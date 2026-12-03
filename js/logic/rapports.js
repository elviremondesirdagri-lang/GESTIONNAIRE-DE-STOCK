/*
 * Rapports périodiques. Chaque rapport renvoie { titre, colonnes:[{label,key,type}], lignes:[{...}], totaux:{...} }
 * (type : text | money | qty | pct | date) et peut être exporté en CSV ou imprimé.
 */
(function (R) {
  var u = GC.u, S = GC.logic.stock, P = GC.logic.paiements, D = GC.logic.dashboard;

  function col(label, key, type) { return { label: label, key: key, type: type || 'text' }; }
  function totaux(lignes, keys) { var t = {}; keys.forEach(function (k) { t[k] = u.round(u.sum(lignes, function (l) { return Number(l[k]) || 0; }), 2); }); return t; }
  function livrees(db, from, to) { var ids = {}; D.ventesLivrees(db, from, to).forEach(function (v) { ids[v.id] = v; }); return ids; }

  R.LISTE = [
    { id: 'synthese', label: 'Synthèse (compte de résultat simplifié)' },
    { id: 'tresorerie', label: 'Trésorerie par compte' },
    { id: 'produits', label: 'Ventes par produit' },
    { id: 'clients', label: 'Ventes par client' },
    { id: 'canaux', label: 'Ventes par canal' },
    { id: 'journal', label: 'Journal des ventes' },
    { id: 'retours', label: 'Retours' },
    { id: 'depenses', label: 'Dépenses par catégorie' },
    { id: 'stock', label: 'État du stock valorisé (à ce jour)' },
    { id: 'mouvements', label: 'Mouvements de stock' }
  ];

  R.synthese = function (db, from, to) {
    var k = D.calculer(db, from, to);
    var lignes = [
      { poste: 'Chiffre d\'affaires brut (ventes livrées)', montant: k.caBrut },
      { poste: '− Retours clients', montant: -k.retours },
      { poste: '= Chiffre d\'affaires net', montant: k.ca, fort: true },
      { poste: '− Coût des marchandises vendues (net des retours remis en stock)', montant: -k.cmv },
      { poste: '= Marge brute (' + u.pct(k.tauxMarge) + ')', montant: k.marge, fort: true }
    ];
    var parCat = {};
    GC.logic.depenses.periode(db, from, to).forEach(function (d) { parCat[d.categorie] = (parCat[d.categorie] || 0) + Number(d.total); });
    Object.keys(parCat).sort().forEach(function (c) { lignes.push({ poste: '− Dépense : ' + c, montant: -u.round(parCat[c], 2) }); });
    lignes.push({ poste: '= Résultat', montant: k.resultat, fort: true });
    lignes.push({ poste: 'Nombre de ventes livrées', montant: k.nbVentes, type: 'qty' });
    lignes.push({ poste: 'Panier moyen', montant: k.panierMoyen });
    lignes.push({ poste: 'Encaissements de la période', montant: k.encaisse });
    lignes.push({ poste: 'Décaissements de la période', montant: -k.decaisse });
    lignes.push({ poste: 'Trésorerie à ce jour', montant: k.tresorerie });
    lignes.push({ poste: 'Créances clients à ce jour', montant: k.creances });
    lignes.push({ poste: 'Dettes (fournisseurs + dépenses) à ce jour', montant: k.dettes });
    lignes.push({ poste: 'Avoirs clients non utilisés', montant: k.avoirs });
    lignes.push({ poste: 'Valeur du stock à ce jour', montant: k.valeurStock });
    return { titre: 'Synthèse', colonnes: [col('Poste', 'poste'), col('Montant', 'montant', 'money')], lignes: lignes, totaux: null };
  };

  R.tresorerie = function (db, from, to) {
    var veille = from ? u.addDays(from, -1) : '';
    var lignes = (db.Comptes || []).map(function (c) {
      var pay = (db.Paiements || []).filter(function (p) { return p.statut !== 'Annulé' && p.compte_id === c.id && u.inRange(p.date, from, to); });
      var ent = u.sum(pay.filter(function (p) { return p.sens === 'Entrée'; }), function (p) { return Number(p.montant); });
      var sor = u.sum(pay.filter(function (p) { return p.sens === 'Sortie'; }), function (p) { return Number(p.montant); });
      var debut = veille ? P.soldeCompte(db, c, veille) : Number(c.solde_initial) || 0;
      return { compte: c.nom, debut: debut, entrees: u.round(ent, 2), sorties: u.round(sor, 2), fin: u.round(debut + ent - sor, 2) };
    });
    return { titre: 'Trésorerie', colonnes: [col('Compte', 'compte'), col('Solde début', 'debut', 'money'), col('Entrées', 'entrees', 'money'),
      col('Sorties', 'sorties', 'money'), col('Solde fin', 'fin', 'money')], lignes: lignes, totaux: totaux(lignes, ['debut', 'entrees', 'sorties', 'fin']) };
  };

  R.produits = function (db, from, to) {
    var ids = livrees(db, from, to), vars = u.byId(db.Variantes), prods = u.byId(db.Produits), agg = {};
    (db.VentesLignes || []).forEach(function (l) {
      if (!ids[l.vente_id] || l.actif === false) return;
      var v = vars[l.variante_id], key = l.variante_id;
      var a = agg[key] || (agg[key] = { produit: v ? S.libelle(v, prods) : l.designation, sku: v ? v.sku : '', quantite: 0, ca: 0, cmv: 0 });
      a.quantite += Number(l.quantite); a.ca += Number(l.total_ligne); a.cmv += Number(l.cout_total);
    });
    (db.RetoursLignes || []).forEach(function (r) {
      if (!u.inRange((db.Retours || []).filter(function (x) { return x.id === r.retour_id; }).map(function (x) { return x.date; })[0], from, to)) return;
      var v = vars[r.variante_id], key = r.variante_id;
      var a = agg[key] || (agg[key] = { produit: v ? S.libelle(v, prods) : r.designation, sku: v ? v.sku : '', quantite: 0, ca: 0, cmv: 0 });
      a.quantite -= Number(r.quantite); a.ca -= Number(r.montant); if (r.revendable) a.cmv -= Number(r.quantite) * Number(r.cout_unitaire);
    });
    var lignes = Object.keys(agg).map(function (k) { var a = agg[k]; a.marge = u.round(a.ca - a.cmv, 2); a.taux = a.ca > 0 ? a.marge / a.ca : 0; a.ca = u.round(a.ca, 2); a.cmv = u.round(a.cmv, 2); return a; })
      .sort(function (a, b) { return b.ca - a.ca; });
    return { titre: 'Ventes par produit (nettes des retours)', colonnes: [col('Produit', 'produit'), col('SKU', 'sku'), col('Qté', 'quantite', 'qty'), col('CA', 'ca', 'money'),
      col('Coût', 'cmv', 'money'), col('Marge', 'marge', 'money'), col('Taux', 'taux', 'pct')], lignes: lignes, totaux: totaux(lignes, ['quantite', 'ca', 'cmv', 'marge']) };
  };

  R.clients = function (db, from, to) {
    var agg = {};
    D.ventesLivrees(db, from, to).forEach(function (v) {
      var k = v.client_id || '';
      var a = agg[k] || (agg[k] = { client: GC.nomTiersDb(db, 'Clients', v.client_id, 'Client comptant'), nb: 0, ca: 0, marge: 0 });
      a.nb++; a.ca += Number(v.total); a.marge += Number(v.marge);
    });
    var lignes = Object.keys(agg).map(function (k) {
      var a = agg[k];
      a.reste = u.round(u.sum((db.Ventes || []).filter(function (v) { return (v.client_id || '') === k && v.statut !== 'Annulée' && v.statut !== 'Brouillon'; }), function (v) { return Math.max(0, Number(v.reste_du)); }), 2);
      a.ca = u.round(a.ca, 2); a.marge = u.round(a.marge, 2); return a;
    }).sort(function (a, b) { return b.ca - a.ca; });
    return { titre: 'Ventes par client', colonnes: [col('Client', 'client'), col('Ventes', 'nb', 'qty'), col('CA (brut)', 'ca', 'money'), col('Marge (brute)', 'marge', 'money'),
      col('Doit à ce jour', 'reste', 'money')], lignes: lignes, totaux: totaux(lignes, ['nb', 'ca', 'marge', 'reste']) };
  };

  R.canaux = function (db, from, to) {
    var agg = {};
    D.ventesLivrees(db, from, to).forEach(function (v) {
      var a = agg[v.canal] || (agg[v.canal] = { canal: v.canal || 'Non précisé', nb: 0, ca: 0, marge: 0 });
      a.nb++; a.ca += Number(v.total); a.marge += Number(v.marge);
    });
    var lignes = Object.keys(agg).map(function (k) { var a = agg[k]; a.panier = a.nb ? u.round(a.ca / a.nb, 2) : 0; a.ca = u.round(a.ca, 2); a.marge = u.round(a.marge, 2); return a; })
      .sort(function (a, b) { return b.ca - a.ca; });
    return { titre: 'Ventes par canal', colonnes: [col('Canal', 'canal'), col('Ventes', 'nb', 'qty'), col('CA (brut)', 'ca', 'money'), col('Panier moyen', 'panier', 'money'),
      col('Marge (brute)', 'marge', 'money')], lignes: lignes, totaux: totaux(lignes, ['nb', 'ca', 'marge']) };
  };

  R.journal = function (db, from, to) {
    var lignes = (db.Ventes || []).filter(function (v) { return v.statut !== 'Brouillon' && u.inRange(v.date, from, to); })
      .sort(function (a, b) { return a.date.localeCompare(b.date); }).map(function (v) {
        return { ref: v.ref, date: v.date, client: GC.nomTiersDb(db, 'Clients', v.client_id, 'Client comptant'), canal: v.canal, statut: v.statut,
          total: v.statut === 'Annulée' ? 0 : v.total, retours: v.montant_retourne || 0, paye: v.montant_paye, reste: v.statut === 'Annulée' ? 0 : v.reste_du };
      });
    return { titre: 'Journal des ventes', colonnes: [col('Réf.', 'ref'), col('Date', 'date', 'date'), col('Client', 'client'), col('Canal', 'canal'), col('Statut', 'statut'),
      col('Total', 'total', 'money'), col('Retours', 'retours', 'money'), col('Payé', 'paye', 'money'), col('Reste dû', 'reste', 'money')],
      lignes: lignes, totaux: totaux(lignes, ['total', 'retours', 'paye', 'reste']) };
  };

  R.retours = function (db, from, to) {
    var ventes = u.byId(db.Ventes);
    var lignes = (db.Retours || []).filter(function (r) { return u.inRange(r.date, from, to); }).map(function (r) {
      return { ref: r.ref, date: r.date, vente: ventes[r.vente_id] ? ventes[r.vente_id].ref : '', client: GC.nomTiersDb(db, 'Clients', r.client_id, 'Client comptant'),
        type: r.type, montant: r.montant, rembourse: r.montant_rembourse, avoir: r.montant_avoir, motif: r.motif };
    });
    return { titre: 'Retours', colonnes: [col('Réf.', 'ref'), col('Date', 'date', 'date'), col('Vente', 'vente'), col('Client', 'client'), col('Type', 'type'),
      col('Valeur', 'montant', 'money'), col('Remboursé', 'rembourse', 'money'), col('Avoir', 'avoir', 'money'), col('Motif', 'motif')],
      lignes: lignes, totaux: totaux(lignes, ['montant', 'rembourse', 'avoir']) };
  };

  R.depenses = function (db, from, to) {
    var agg = {};
    GC.logic.depenses.periode(db, from, to).forEach(function (d) {
      var a = agg[d.categorie] || (agg[d.categorie] = { categorie: d.categorie, nb: 0, total: 0, paye: 0, reste: 0 });
      a.nb++; a.total += Number(d.total); a.paye += Number(d.montant_paye); a.reste += Number(d.reste_du);
    });
    var lignes = Object.keys(agg).map(function (k) { return agg[k]; }).sort(function (a, b) { return b.total - a.total; });
    var tot = u.sum(lignes, function (l) { return l.total; });
    lignes.forEach(function (l) { l.part = tot ? l.total / tot : 0; });
    return { titre: 'Dépenses par catégorie', colonnes: [col('Catégorie', 'categorie'), col('Nombre', 'nb', 'qty'), col('Total', 'total', 'money'), col('Part', 'part', 'pct'),
      col('Payé', 'paye', 'money'), col('Reste à payer', 'reste', 'money')], lignes: lignes, totaux: totaux(lignes, ['nb', 'total', 'paye', 'reste']) };
  };

  R.stock = function (db) {
    var prods = u.byId(db.Produits), cats = u.byId(db.Categories);
    var lignes = (db.Variantes || []).map(function (v) {
      var p = prods[v.produit_id];
      return { produit: S.libelle(v, prods), sku: v.sku, categorie: p && cats[p.categorie_id] ? cats[p.categorie_id].nom : '', physique: v.stock_physique,
        reserve: v.stock_reserve, disponible: S.disponible(v), cout: v.cout_moyen, valeur: u.round(Math.max(0, v.stock_physique) * v.cout_moyen, 2), etat: S.etat(v).label };
    }).sort(function (a, b) { return a.produit.localeCompare(b.produit, 'fr'); });
    return { titre: 'État du stock valorisé', colonnes: [col('Produit', 'produit'), col('SKU', 'sku'), col('Catégorie', 'categorie'), col('Physique', 'physique', 'qty'),
      col('Réservé', 'reserve', 'qty'), col('Disponible', 'disponible', 'qty'), col('Coût moyen', 'cout', 'money'), col('Valeur', 'valeur', 'money'), col('État', 'etat')],
      lignes: lignes, totaux: totaux(lignes, ['physique', 'reserve', 'disponible', 'valeur']) };
  };

  R.mouvements = function (db, from, to) {
    var vars = u.byId(db.Variantes), prods = u.byId(db.Produits);
    var lignes = (db._Mouvements || []).filter(function (m) { return u.inRange(m.date, from, to); }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); })
      .map(function (m) {
        return { date: String(m.date).replace('T', ' ').slice(0, 16), produit: vars[m.variante_id] ? S.libelle(vars[m.variante_id], prods) : m.variante_id, type: m.type,
          physique: m.quantite_physique, reserve: m.quantite_reservee, apres: m.physique_apres, piece: m.piece_type, notes: m.notes };
      });
    return { titre: 'Mouvements de stock', colonnes: [col('Date', 'date'), col('Produit', 'produit'), col('Type', 'type'), col('Δ Physique', 'physique', 'qty'),
      col('Δ Réservé', 'reserve', 'qty'), col('Physique après', 'apres', 'qty'), col('Pièce', 'piece'), col('Notes', 'notes')], lignes: lignes, totaux: null };
  };

  R.generer = function (id, db, from, to) { return R[id](db, from, to); };

  /** Valeur affichable / exportable d'une cellule. */
  R.format = function (val, type, csv) {
    if (val === undefined || val === null) return '';
    if (type === 'money') return csv ? String(u.round(val, 2)).replace('.', ',') : u.money(val);
    if (type === 'qty') return csv ? String(val).replace('.', ',') : u.qty(val);
    if (type === 'pct') return csv ? String(u.round(val * 100, 1)).replace('.', ',') + ' %' : u.pct(val);
    if (type === 'date') return u.frDate(val);
    var s = String(val);
    return csv && /^[=+\-@]/.test(s) ? "'" + s : s; // pas de formule injectée dans Excel
  };

  /** CSV compatible Excel français (séparateur ;, BOM UTF-8). */
  R.csv = function (rep) {
    var esc = function (s) { s = String(s); return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var out = [rep.colonnes.map(function (c) { return esc(c.label); }).join(';')];
    rep.lignes.forEach(function (l) { out.push(rep.colonnes.map(function (c) { return esc(R.format(l[c.key], l.type && c.type === 'money' ? l.type : c.type, true)); }).join(';')); });
    if (rep.totaux) out.push(rep.colonnes.map(function (c, i) { return i === 0 ? 'TOTAL' : esc(rep.totaux[c.key] !== undefined ? R.format(rep.totaux[c.key], c.type, true) : ''); }).join(';'));
    return '﻿' + out.join('\r\n');
  };
})(GC.logic.rapports = GC.logic.rapports || {});
