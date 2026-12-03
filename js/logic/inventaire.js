/*
 * Inventaire physique : photo du stock théorique → comptage (en plusieurs fois si besoin) → validation.
 * À la validation, chaque écart (compté − théorique au moment de la photo) devient un mouvement « Inventaire »,
 * appliqué au stock actuel : les ventes faites pendant le comptage ne sont donc pas écrasées.
 * Les lignes non comptées ne sont pas modifiées.
 */
(function (I) {
  var u = GC.u, S = GC.logic.stock;

  I.enCours = function (db) { return (db.Inventaires || []).filter(function (i) { return i.statut === 'En cours'; })[0] || null; };

  /** data = { date, categorie_id (facultatif), notes } */
  I.creer = function (db, data) {
    var tx = new GC.Tx(db, 'Nouvel inventaire');
    var ec = I.enCours(db);
    if (ec) u.fail('L\'inventaire ' + ec.ref + ' est déjà en cours : validez-le ou annulez-le d\'abord.');
    var produits = u.byId(db.Produits);
    var cat = data.categorie_id ? (db.Categories || []).filter(function (c) { return c.id === data.categorie_id; })[0] : null;
    var vars = (db.Variantes || []).filter(function (v) {
      var p = produits[v.produit_id];
      return v.actif !== false && p && p.actif !== false && (!cat || p.categorie_id === cat.id);
    }).sort(function (a, b) { return S.libelle(a, produits).localeCompare(S.libelle(b, produits), 'fr'); });
    if (!vars.length) u.fail('Aucun produit à inventorier.');
    var inv = tx.insert('Inventaires', {
      id: u.uid('inv'), date: data.date || u.today(), statut: 'En cours', perimetre: cat ? 'Catégorie : ' + cat.nom : 'Tout le stock',
      notes: data.notes || '', nb_lignes: vars.length, ecart_valeur: 0, date_validation: ''
    }, 'INV');
    vars.forEach(function (v) {
      tx.insert('InventairesLignes', {
        id: u.uid('il'), inventaire_id: inv.id, variante_id: v.id, designation: S.libelle(v, produits) + ' [' + v.sku + ']',
        stock_theorique: Number(v.stock_physique) || 0, stock_compte: 0, compte: false, ecart: 0,
        cout_unitaire: Number(v.cout_moyen) || 0, valeur_ecart: 0
      });
    });
    return tx;
  };

  I.lignes = function (tx, invId) { return tx.all('InventairesLignes', function (l) { return l.inventaire_id === invId; }); };

  /** comptes = { ligneId: quantité (nombre) ou '' (non compté) } */
  function appliquerComptage(tx, invId, comptes) {
    var inv = tx.get('Inventaires', invId);
    if (!inv || inv.statut !== 'En cours') u.fail('Cet inventaire n\'est plus modifiable.');
    I.lignes(tx, invId).forEach(function (l) {
      if (!(l.id in comptes)) return;
      var raw = comptes[l.id];
      var compte = raw !== '' && raw !== null && raw !== undefined;
      var q = compte ? u.num(raw) : 0;
      if (q < 0) u.fail('Quantité comptée négative pour ' + l.designation + '.');
      var ecart = compte ? u.round(q - l.stock_theorique, 3) : 0;
      if (l.compte !== compte || Number(l.stock_compte) !== q) {
        tx.update('InventairesLignes', l.id, { stock_compte: q, compte: compte, ecart: ecart, valeur_ecart: u.round(ecart * l.cout_unitaire, 2) });
      }
    });
    var total = u.sum(I.lignes(tx, invId), function (l) { return Number(l.valeur_ecart) || 0; });
    tx.update('Inventaires', invId, { ecart_valeur: u.round(total, 2) });
  }

  I.enregistrer = function (db, invId, comptes) {
    var tx = new GC.Tx(db, 'Comptage inventaire');
    appliquerComptage(tx, invId, comptes);
    return tx;
  };

  I.valider = function (db, invId, comptes) {
    var tx = new GC.Tx(db, 'Validation inventaire');
    appliquerComptage(tx, invId, comptes || {});
    var lignes = I.lignes(tx, invId).filter(function (l) { return l.compte; });
    if (!lignes.length) u.fail('Aucune ligne comptée : saisissez au moins une quantité.');
    lignes.forEach(function (l) {
      if (Math.abs(l.ecart) > 1e-9) {
        S.mouvement(tx, l.variante_id, { phys: l.ecart, type: 'Inventaire', majCout: false, piece_type: 'Inventaire', piece_id: invId,
          notes: 'Théorique ' + u.qty(l.stock_theorique) + ', compté ' + u.qty(l.stock_compte) });
      }
    });
    tx.update('Inventaires', invId, { statut: 'Validé', date_validation: u.nowLocal() });
    return tx;
  };

  I.annuler = function (db, invId, motif) {
    if (!String(motif || '').trim()) u.fail('Indiquez le motif.');
    var tx = new GC.Tx(db, 'Annulation inventaire');
    var inv = tx.get('Inventaires', invId);
    if (!inv || inv.statut !== 'En cours') u.fail('Seul un inventaire en cours peut être annulé.');
    tx.update('Inventaires', invId, { statut: 'Annulé', notes: (inv.notes ? inv.notes + ' | ' : '') + 'ANNULÉ : ' + motif });
    return tx;
  };
})(GC.logic.inventaire = GC.logic.inventaire || {});
