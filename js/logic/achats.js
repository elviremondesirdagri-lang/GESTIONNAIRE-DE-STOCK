/*
 * Achats multi-produits : Commande → Réception(s) → Paiement(s).
 * Le stock n'augmente qu'à la réception. Coût de revient = prix d'achat + quote-part des frais
 * (répartis au prorata de la valeur), puis coût moyen pondéré de la variante.
 */
(function (A) {
  var u = GC.u, S = GC.logic.stock, P = GC.logic.paiements;

  A.STATUTS = ['Commandé', 'Partiellement reçu', 'Reçu', 'Clôturé', 'Annulé'];

  A.calculer = function (lignes, frais, dec) {
    var d = dec === undefined ? 0 : dec;
    var out = lignes.map(function (l) {
      var q = u.num(l.quantite), pu = u.num(l.prix_unitaire);
      return { quantite: q, prix_unitaire: pu, total_ligne: u.round(q * pu, 2) };
    });
    var sousTotal = u.round(u.sum(out, function (l) { return l.total_ligne; }), d);
    var f = u.num(frais);
    if (f < 0) u.fail('Les frais ne peuvent pas être négatifs.');
    return { lignes: out, sous_total: sousTotal, frais: u.round(f, d), total: u.round(sousTotal + f, d) };
  };

  /** Coût de revient unitaire d'une ligne (frais répartis au prorata de la valeur commandée). */
  A.coutRevient = function (achat, ligne) {
    var st = Number(achat.sous_total) || 0, f = Number(achat.frais) || 0;
    var pu = Number(ligne.prix_unitaire) || 0;
    return st > 0 ? u.round(pu * (1 + f / st), 4) : pu;
  };

  A.lignes = function (tx, achatId) {
    return tx.all('AchatsLignes', function (l) { return l.achat_id === achatId && l.actif !== false; });
  };

  /** data = { date, fournisseur_id, frais, notes, lignes:[{variante_id, quantite, prix_unitaire}], recevoirTout, paiement } */
  A.creer = function (db, data) {
    var tx = new GC.Tx(db, 'Nouvel achat');
    if (!data.date) u.fail('Indiquez la date de la commande.');
    if (!data.fournisseur_id || !tx.get('Fournisseurs', data.fournisseur_id)) u.fail('Choisissez un fournisseur.');
    if (!data.lignes || !data.lignes.length) u.fail('Ajoutez au moins un produit.');
    data.lignes.forEach(function (l, i) {
      var v = tx.get('Variantes', l.variante_id);
      if (!v) u.fail('Ligne ' + (i + 1) + ' : choisissez un produit.');
      if (!(u.num(l.quantite) > 0)) u.fail('Ligne ' + (i + 1) + ' : quantité invalide.');
      if (u.num(l.prix_unitaire) < 0) u.fail('Ligne ' + (i + 1) + ' : prix invalide.');
    });
    var calc = A.calculer(data.lignes, data.frais, P.dec(db));
    var achat = tx.insert('Achats', {
      id: u.uid('ach'), date: data.date, fournisseur_id: data.fournisseur_id, statut: 'Commandé',
      sous_total: calc.sous_total, frais: calc.frais, total: calc.total, total_recu: 0,
      montant_paye: 0, reste_du: calc.total, statut_paiement: P.statutPaiement(calc.total, 0), notes: data.notes || ''
    }, 'ACH');
    var produits = u.byId(db.Produits);
    data.lignes.forEach(function (l, i) {
      tx.insert('AchatsLignes', {
        id: u.uid('al'), achat_id: achat.id, variante_id: l.variante_id,
        designation: S.libelle(tx.get('Variantes', l.variante_id), produits),
        quantite: calc.lignes[i].quantite, quantite_recue: 0, prix_unitaire: calc.lignes[i].prix_unitaire,
        total_ligne: calc.lignes[i].total_ligne, actif: true
      });
    });
    if (data.recevoirTout) {
      var rec = {};
      A.lignes(tx, achat.id).forEach(function (l) { rec[l.id] = l.quantite; });
      A.appliquerReception(tx, achat.id, rec, data.date);
    }
    if (data.paiement && u.num(data.paiement.montant) > 0) {
      P.ajouter(tx, { type_piece: 'Achat', piece_id: achat.id, montant: data.paiement.montant, compte_id: data.paiement.compte_id,
        mode: data.paiement.mode, date: data.date, reference_externe: data.paiement.reference_externe, forcer: true });
    }
    return tx;
  };

  /** receptions = { ligneId: quantité reçue maintenant } */
  A.appliquerReception = function (tx, achatId, receptions, date) {
    var achat = tx.get('Achats', achatId);
    if (achat.statut === 'Annulé' || achat.statut === 'Clôturé' || achat.statut === 'Reçu') u.fail('Cet achat ne peut plus être réceptionné (' + achat.statut + ').');
    var total = 0, nb = 0;
    A.lignes(tx, achatId).forEach(function (l) {
      var q = u.num(receptions[l.id]);
      if (!q) return;
      if (q < 0) u.fail('Quantité reçue négative.');
      var reste = u.round(l.quantite - l.quantite_recue, 3);
      if (q > reste + 1e-9) u.fail('« ' + l.designation + ' » : on ne peut recevoir que ' + u.qty(reste) + ' de plus.');
      var cout = A.coutRevient(achat, l);
      S.mouvement(tx, l.variante_id, { phys: q, type: 'Entrée achat', cout: cout, piece_type: 'Achat', piece_id: achatId, date: date ? date + 'T12:00:00' : undefined });
      tx.update('Variantes', l.variante_id, { prix_achat: l.prix_unitaire });
      tx.update('AchatsLignes', l.id, { quantite_recue: u.round(l.quantite_recue + q, 3) });
      total += q * cout; nb++;
    });
    if (!nb) u.fail('Saisissez au moins une quantité reçue.');
    var lignes = A.lignes(tx, achatId);
    var complet = lignes.every(function (l) { return l.quantite_recue >= l.quantite - 1e-9; });
    tx.update('Achats', achatId, {
      total_recu: u.round((Number(achat.total_recu) || 0) + total, 2),
      statut: complet ? 'Reçu' : 'Partiellement reçu'
    });
  };

  A.recevoir = function (db, achatId, receptions, date) {
    var tx = new GC.Tx(db, 'Réception achat');
    if (!tx.get('Achats', achatId)) u.fail('Achat introuvable.');
    A.appliquerReception(tx, achatId, receptions, date);
    return tx;
  };

  A.annuler = function (db, achatId, motif) {
    var tx = new GC.Tx(db, 'Annulation achat');
    var a = tx.get('Achats', achatId);
    if (!motif || !String(motif).trim()) u.fail('Indiquez le motif de l\'annulation.');
    if (a.statut !== 'Commandé') u.fail('Seul un achat sans aucune réception peut être annulé. Utilisez « Clôturer » pour abandonner le reliquat.');
    if ((Number(a.montant_paye) || 0) > 0) u.fail('Cet achat a des paiements : annulez-les d\'abord.');
    tx.update('Achats', achatId, { statut: 'Annulé', notes: (a.notes ? a.notes + ' | ' : '') + 'ANNULÉ : ' + motif });
    return tx;
  };

  /** Clôture une commande partiellement reçue : le montant dû devient la valeur réellement reçue. */
  A.cloturer = function (db, achatId, motif) {
    var tx = new GC.Tx(db, 'Clôture achat');
    var a = tx.get('Achats', achatId);
    if (a.statut !== 'Partiellement reçu') u.fail('Seul un achat partiellement reçu peut être clôturé.');
    var nouveauTotal = u.round(Number(a.total_recu) || 0, P.dec(db));
    if ((Number(a.montant_paye) || 0) > nouveauTotal + 0.004) u.fail('Déjà payé plus que la valeur reçue : annulez un paiement d\'abord.');
    tx.update('Achats', achatId, {
      statut: 'Clôturé', total: nouveauTotal,
      notes: (a.notes ? a.notes + ' | ' : '') + 'CLÔTURÉ (total initial ' + a.total + ') : ' + (motif || 'reliquat abandonné')
    });
    P.recalculerPiece(tx, 'Achat', achatId);
    return tx;
  };
})(GC.logic.achats = GC.logic.achats || {});
