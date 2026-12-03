/*
 * Paiements : encaissements clients, paiements fournisseurs et dépenses, remboursements, utilisation d'avoirs.
 * Sens "normal" : Vente = Entrée ; Achat et Dépense = Sortie. Un paiement en sens inverse est un remboursement.
 * Net payé d'une pièce = paiements normaux − remboursements. Reste dû = total − retours − net payé.
 * Un paiement par AVOIR (mode « Avoir ») ne touche aucun compte de trésorerie.
 * Doublons : référence externe identique = bloqué ; même pièce + même montant + même jour = confirmation exigée.
 */
(function (P) {
  var u = GC.u;
  P.PIECES = {
    'Vente': { table: 'Ventes', sens: 'Entrée', annule: 'Annulée' },
    'Achat': { table: 'Achats', sens: 'Sortie', annule: 'Annulé' },
    'Dépense': { table: 'Depenses', sens: 'Sortie', annule: 'Annulée' }
  };
  P.MODE_AVOIR = 'Avoir';

  P.dec = function (db) {
    var p = (db.Parametres || []).filter(function (r) { return r.id === 'decimales'; })[0];
    return p ? u.num(p.valeur) : 0;
  };

  P.statutPaiement = function (total, paye) {
    if (paye <= 0.004) return total <= 0.004 ? 'Payé' : 'Non payé';
    return paye >= total - 0.004 ? 'Payé' : 'Partiel';
  };

  /** Montant net dû sur la pièce (total − retours). */
  P.totalNet = function (piece) { return u.round((Number(piece.total) || 0) - (Number(piece.montant_retourne) || 0), 2); };

  P.netPaye = function (tx, typePiece, pieceId) {
    var sens = P.PIECES[typePiece].sens;
    return u.round(u.sum(tx.all('Paiements', function (p) {
      return p.type_piece === typePiece && p.piece_id === pieceId && p.statut !== 'Annulé';
    }), function (p) { return (p.sens === sens ? 1 : -1) * (Number(p.montant) || 0); }), 2);
  };

  /** Recalcule montant payé / reste dû / statut de paiement d'une pièce (dans la Tx). */
  P.recalculerPiece = function (tx, typePiece, pieceId) {
    var def = P.PIECES[typePiece];
    var piece = tx.get(def.table, pieceId);
    var paye = P.netPaye(tx, typePiece, pieceId), net = P.totalNet(piece);
    tx.update(def.table, pieceId, { montant_paye: paye, reste_du: u.round(net - paye, 2), statut_paiement: P.statutPaiement(net, paye) });
  };

  P.doublonProbable = function (tx, p) {
    return tx.all('Paiements', function (x) {
      return x.statut !== 'Annulé' && x.type_piece === p.type_piece && x.piece_id === p.piece_id && x.sens === p.sens &&
        Math.abs(Number(x.montant) - Number(p.montant)) < 0.005 && String(x.date).slice(0, 10) === String(p.date).slice(0, 10);
    })[0] || null;
  };

  /** Avoirs encore utilisables d'un client (ou sans client). */
  P.avoirsOuverts = function (db, clientId) {
    return (db.Avoirs || []).filter(function (a) { return a.statut === 'Ouvert' && Number(a.solde) > 0.004 && (!clientId || !a.client_id || a.client_id === clientId); });
  };

  /**
   * Ajoute un paiement dans une Tx existante.
   * p = { type_piece, piece_id, montant, compte_id, mode, date, reference_externe, notes, forcer,
   *       sens (facultatif : sens inverse = remboursement), avoir_id (si mode « Avoir ») }
   */
  P.ajouter = function (tx, p) {
    var def = P.PIECES[p.type_piece];
    if (!def) u.fail('Type de pièce inconnu.');
    var piece = tx.get(def.table, p.piece_id);
    if (!piece) u.fail('Pièce introuvable.');
    if (piece.statut === def.annule) u.fail('Impossible de payer une pièce annulée.');
    if (piece.statut === 'Brouillon') u.fail('Confirmez la vente avant d\'enregistrer un paiement.');
    var sens = p.sens || def.sens, remboursement = sens !== def.sens;
    var montant = u.round(u.num(p.montant), 2);
    if (!(montant > 0)) u.fail('Le montant doit être supérieur à 0.');
    var paye = P.netPaye(tx, p.type_piece, p.piece_id);
    if (remboursement) {
      if (montant > paye + 0.004) u.fail('Remboursement supérieur aux sommes reçues (' + u.money(paye) + ').');
    } else {
      var reste = u.round(P.totalNet(piece) - paye, 2);
      if (montant > reste + 0.004) u.fail('Montant supérieur au reste à payer (' + u.money(reste) + ').');
    }
    var avoirId = '';
    if (p.mode === P.MODE_AVOIR) {
      if (!p.avoir_id) u.fail('Choisissez l\'avoir à utiliser.');
      var av = tx.get('Avoirs', p.avoir_id);
      if (!av || av.statut !== 'Ouvert') u.fail('Avoir introuvable ou déjà soldé.');
      if (av.client_id && piece.client_id && av.client_id !== piece.client_id) u.fail('Cet avoir appartient à un autre client.');
      if (montant > Number(av.solde) + 0.004) u.fail('Solde de l\'avoir insuffisant (' + u.money(av.solde) + ').');
      var utilise = u.round(Number(av.montant_utilise) + montant, 2), solde = u.round(Number(av.montant) - utilise, 2);
      tx.update('Avoirs', av.id, { montant_utilise: utilise, solde: solde, statut: solde <= 0.004 ? 'Utilisé' : 'Ouvert' });
      avoirId = av.id;
      p.compte_id = '';
    } else if (!p.interne) {
      var compte = tx.get('Comptes', p.compte_id);
      if (!compte || compte.actif === false) u.fail('Choisissez un compte de paiement valide.');
      if (!p.mode) u.fail('Choisissez un mode de paiement.');
    }
    var refExt = String(p.reference_externe || '').trim();
    if (refExt) {
      var dup = tx.all('Paiements', function (x) { return x.statut !== 'Annulé' && String(x.reference_externe || '').trim().toLowerCase() === refExt.toLowerCase(); })[0];
      if (dup) u.fail('Référence de transaction déjà enregistrée (' + (dup.ref || dup.id) + ') : doublon bloqué.', 'DOUBLON');
    }
    var date = p.date || u.today();
    if (!p.forcer) {
      var prob = P.doublonProbable(tx, { type_piece: p.type_piece, piece_id: p.piece_id, montant: montant, date: date, sens: sens });
      if (prob) u.fail('Un paiement identique existe déjà ce jour pour cette pièce (' + (prob.ref || 'en cours') + '). Confirmez s\'il ne s\'agit pas d\'un doublon.', 'DOUBLON_PROBABLE');
    }
    var tiers = p.type_piece === 'Vente' ? piece.client_id : piece.fournisseur_id;
    var row = tx.insert('Paiements', {
      id: u.uid('pay'), date: date, sens: sens, type_piece: p.type_piece, piece_id: p.piece_id, tiers_id: tiers || '',
      compte_id: p.compte_id || '', mode: p.mode, montant: montant, reference_externe: refExt,
      notes: p.notes || '', statut: 'Validé', avoir_id: avoirId || p.avoir_id || ''
    }, 'PAY');
    P.recalculerPiece(tx, p.type_piece, p.piece_id);
    return row;
  };

  P.enregistrer = function (db, p) {
    var tx = new GC.Tx(db, p.type_piece === 'Vente' ? 'Paiement client' : p.type_piece === 'Achat' ? 'Paiement fournisseur' : 'Paiement dépense');
    P.ajouter(tx, p);
    return tx;
  };

  /** Annulation traçable (jamais de suppression). */
  P.annuler = function (db, paiementId, motif) {
    if (!motif || !String(motif).trim()) u.fail('Indiquez le motif de l\'annulation.');
    var tx = new GC.Tx(db, 'Annulation de paiement');
    P.annulerDans(tx, paiementId, motif);
    return tx;
  };

  P.annulerDans = function (tx, paiementId, motif) {
    var p = tx.get('Paiements', paiementId);
    if (!p) u.fail('Paiement introuvable.');
    if (p.statut === 'Annulé') u.fail('Ce paiement est déjà annulé.');
    if (p.mode === P.MODE_AVOIR && p.sens === 'Sortie') u.fail('Ce mouvement correspond à la création d\'un avoir lors d\'un retour : il ne peut pas être annulé.');
    tx.update('Paiements', paiementId, { statut: 'Annulé', notes: (p.notes ? p.notes + ' | ' : '') + 'ANNULÉ : ' + motif });
    if (p.mode === P.MODE_AVOIR && p.avoir_id) { // l'avoir utilisé redevient disponible
      var av = tx.get('Avoirs', p.avoir_id);
      var utilise = u.round(Number(av.montant_utilise) - Number(p.montant), 2), solde = u.round(Number(av.montant) - utilise, 2);
      tx.update('Avoirs', av.id, { montant_utilise: utilise, solde: solde, statut: solde > 0.004 ? 'Ouvert' : 'Utilisé' });
    }
    if (P.PIECES[p.type_piece]) P.recalculerPiece(tx, p.type_piece, p.piece_id);
  };

  /** Solde d'un compte = solde initial + entrées − sorties (paiements validés). */
  P.soldeCompte = function (db, compte, jusquau) {
    var s = Number(compte.solde_initial) || 0;
    (db.Paiements || []).forEach(function (p) {
      if (p.statut === 'Annulé' || p.compte_id !== compte.id) return;
      if (jusquau && String(p.date).slice(0, 10) > jusquau) return;
      s += (p.sens === 'Entrée' ? 1 : -1) * (Number(p.montant) || 0);
    });
    return u.round(s, 2);
  };
})(GC.logic.paiements = GC.logic.paiements || {});
