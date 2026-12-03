/*
 * Dépenses (charges) : loyer, salaires, transport… payées tout de suite ou plus tard (elles deviennent alors des dettes).
 * Annulation tracée : ses paiements sont annulés dans le même lot.
 */
(function (D) {
  var u = GC.u, P = GC.logic.paiements;

  D.categories = function (db) {
    var p = (db.Parametres || []).filter(function (r) { return r.id === 'categories_depenses'; })[0];
    var l = u.list(p ? p.valeur : '');
    return l.length ? l : ['Loyer', 'Salaires', 'Électricité / eau', 'Transport', 'Communication', 'Marketing', 'Fournitures', 'Impôts et taxes', 'Entretien', 'Banque / frais', 'Autre'];
  };

  /** data = { date, categorie, description, fournisseur_id, montant, notes, forcer, paiement: {montant, compte_id, mode, reference_externe} } */
  D.creer = function (db, data) {
    var tx = new GC.Tx(db, 'Nouvelle dépense');
    if (!data.date) u.fail('Indiquez la date.');
    if (!data.categorie) u.fail('Choisissez une catégorie.');
    if (!String(data.description || '').trim()) u.fail('Décrivez la dépense (ex. « Loyer de mars »).');
    var montant = u.round(u.num(data.montant), P.dec(db));
    if (!(montant > 0)) u.fail('Le montant doit être supérieur à 0.');
    if (data.fournisseur_id && !tx.get('Fournisseurs', data.fournisseur_id)) u.fail('Fournisseur introuvable.');
    if (!data.forcer) {
      var dup = tx.all('Depenses', function (d) {
        return d.statut !== 'Annulée' && d.date === data.date && d.categorie === data.categorie && Math.abs(Number(d.total) - montant) < 0.005;
      })[0];
      if (dup) u.fail('Une dépense identique (même date, catégorie et montant) existe déjà : ' + dup.ref + '. Confirmez s\'il ne s\'agit pas d\'un doublon.', 'DOUBLON_PROBABLE');
    }
    var dep = tx.insert('Depenses', {
      id: u.uid('dep'), date: data.date, categorie: data.categorie, description: data.description.trim(),
      fournisseur_id: data.fournisseur_id || '', total: montant, montant_paye: 0, reste_du: montant,
      statut_paiement: P.statutPaiement(montant, 0), statut: 'Validée', notes: data.notes || ''
    }, 'DEP');
    if (data.paiement && u.num(data.paiement.montant) > 0) {
      P.ajouter(tx, { type_piece: 'Dépense', piece_id: dep.id, montant: data.paiement.montant, compte_id: data.paiement.compte_id,
        mode: data.paiement.mode, reference_externe: data.paiement.reference_externe, date: data.date, forcer: true });
    }
    return tx;
  };

  D.annuler = function (db, id, motif) {
    if (!String(motif || '').trim()) u.fail('Indiquez le motif de l\'annulation.');
    var tx = new GC.Tx(db, 'Annulation dépense');
    var d = tx.get('Depenses', id);
    if (!d) u.fail('Dépense introuvable.');
    if (d.statut === 'Annulée') u.fail('Déjà annulée.');
    tx.all('Paiements', function (p) { return p.type_piece === 'Dépense' && p.piece_id === id && p.statut !== 'Annulé'; })
      .forEach(function (p) { P.annulerDans(tx, p.id, 'annulation de la dépense : ' + motif); });
    tx.update('Depenses', id, { statut: 'Annulée', notes: (d.notes ? d.notes + ' | ' : '') + 'ANNULÉE : ' + motif });
    return tx;
  };

  D.periode = function (db, from, to) {
    return (db.Depenses || []).filter(function (d) { return d.statut !== 'Annulée' && u.inRange(d.date, from, to); });
  };
})(GC.logic.depenses = GC.logic.depenses || {});
