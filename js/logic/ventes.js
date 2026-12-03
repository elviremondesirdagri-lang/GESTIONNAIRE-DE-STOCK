/*
 * Ventes multi-produits : remises (ligne + globale), frais, canal, statuts, paiements partiels.
 * Stock : réservé à la confirmation, sorti définitivement à la livraison, libéré à l'annulation.
 * Le coût des marchandises vendues (CMV) est figé à la livraison au coût moyen du moment.
 */
(function (V) {
  var u = GC.u, S = GC.logic.stock, P = GC.logic.paiements;

  V.STATUTS = ['Brouillon', 'Confirmée', 'En préparation', 'Expédiée', 'Livrée', 'Annulée'];
  V.TRANSITIONS = {
    'Brouillon': ['Confirmée', 'Livrée', 'Annulée'],
    'Confirmée': ['En préparation', 'Expédiée', 'Livrée', 'Annulée'],
    'En préparation': ['Expédiée', 'Livrée', 'Annulée'],
    'Expédiée': ['Livrée', 'Annulée'],
    'Livrée': [],
    'Annulée': []
  };
  var RESERVE = { 'Confirmée': 1, 'En préparation': 1, 'Expédiée': 1 };
  V.estReserve = function (statut) { return !!RESERVE[statut]; };
  V.peutPasser = function (de, vers) { return (V.TRANSITIONS[de] || []).indexOf(vers) >= 0; };

  /** Calcul pur des totaux. */
  V.calculer = function (lignes, remiseType, remiseValeur, frais, dec) {
    var d = dec === undefined ? 0 : dec;
    var out = lignes.map(function (l) {
      var q = u.num(l.quantite), pu = u.num(l.prix_unitaire), rl = u.num(l.remise_ligne);
      var brut = q * pu;
      if (rl < 0) u.fail('Une remise ne peut pas être négative.');
      if (rl > brut + 0.004) u.fail('La remise d\'une ligne dépasse son montant.');
      return { quantite: q, prix_unitaire: pu, remise_ligne: rl, total_ligne: u.round(brut - rl, d) };
    });
    var sousTotal = u.round(u.sum(out, function (l) { return l.total_ligne; }), d);
    var rv = u.num(remiseValeur), remise = 0;
    if (rv < 0) u.fail('La remise globale ne peut pas être négative.');
    if (remiseType === '%') { if (rv > 100) u.fail('Remise en % : maximum 100.'); remise = u.round(sousTotal * rv / 100, d); }
    else if (remiseType === 'montant') { if (rv > sousTotal + 0.004) u.fail('La remise globale dépasse le sous-total.'); remise = u.round(rv, d); }
    var f = u.num(frais);
    if (f < 0) u.fail('Les frais ne peuvent pas être négatifs.');
    return { lignes: out, sous_total: sousTotal, remise_montant: remise, frais: u.round(f, d), total: u.round(sousTotal - remise + f, d) };
  };

  V.lignes = function (tx, venteId) {
    return tx.all('VentesLignes', function (l) { return l.vente_id === venteId && l.actif !== false; });
  };

  function verifierEntree(tx, data) {
    if (!data.date) u.fail('Indiquez la date de la vente.');
    if (!data.canal) u.fail('Choisissez le canal de vente.');
    if (!data.lignes || !data.lignes.length) u.fail('Ajoutez au moins un produit.');
    data.lignes.forEach(function (l, i) {
      var v = tx.get('Variantes', l.variante_id);
      if (!v) u.fail('Ligne ' + (i + 1) + ' : choisissez un produit.');
      if (v.actif === false) u.fail('Ligne ' + (i + 1) + ' : ce produit est désactivé.');
      if (!(u.num(l.quantite) > 0)) u.fail('Ligne ' + (i + 1) + ' : quantité invalide.');
      if (u.num(l.prix_unitaire) < 0) u.fail('Ligne ' + (i + 1) + ' : prix invalide.');
    });
    if (data.client_id && !tx.get('Clients', data.client_id)) u.fail('Client introuvable.');
  }

  function ecrireLignes(tx, venteId, data, calc) {
    var produits = u.byId(tx.db.Produits);
    data.lignes.forEach(function (l, i) {
      var v = tx.get('Variantes', l.variante_id);
      tx.insert('VentesLignes', {
        id: u.uid('vl'), vente_id: venteId, variante_id: l.variante_id, designation: S.libelle(v, produits),
        quantite: calc.lignes[i].quantite, prix_unitaire: calc.lignes[i].prix_unitaire, remise_ligne: calc.lignes[i].remise_ligne,
        total_ligne: calc.lignes[i].total_ligne, cout_unitaire: 0, cout_total: 0, actif: true
      });
    });
  }

  /** Change le statut dans une Tx et applique les effets sur le stock. */
  V.transition = function (tx, venteId, nouveau, date) {
    var vente = tx.get('Ventes', venteId);
    var ancien = vente.statut;
    if (!V.peutPasser(ancien, nouveau)) u.fail('Passage « ' + ancien + ' » → « ' + nouveau + ' » non autorisé.');
    var lignes = V.lignes(tx, venteId);
    var wasRes = V.estReserve(ancien), willRes = V.estReserve(nouveau);
    var piece = { piece_type: 'Vente', piece_id: venteId };
    var set = { statut: nouveau };

    if (!wasRes && willRes) {
      lignes.forEach(function (l) { S.mouvement(tx, l.variante_id, { res: l.quantite, type: 'Réservation', piece_type: 'Vente', piece_id: venteId }); });
    }
    if (nouveau === 'Livrée') {
      var cmv = 0;
      lignes.forEach(function (l) {
        var cout = Number(tx.get('Variantes', l.variante_id).cout_moyen) || 0;
        S.mouvement(tx, l.variante_id, {
          phys: -l.quantite, res: wasRes ? -l.quantite : 0, type: 'Sortie vente', cout: cout, majCout: false,
          piece_type: piece.piece_type, piece_id: piece.piece_id
        });
        var ct = u.round(cout * l.quantite, 2);
        cmv += ct;
        tx.update('VentesLignes', l.id, { cout_unitaire: cout, cout_total: ct });
      });
      set.cmv = u.round(cmv, 2);
      set.marge = u.round((Number(vente.total) || 0) - cmv, 2);
      set.date_livraison = date || u.today();
    }
    if (nouveau === 'Annulée') {
      if ((Number(vente.montant_paye) || 0) > 0) u.fail('Cette vente a des paiements : annulez-les (ou remboursez) avant d\'annuler la vente.');
      if (wasRes) {
        lignes.forEach(function (l) { S.mouvement(tx, l.variante_id, { res: -l.quantite, type: 'Libération (annulation)', piece_type: 'Vente', piece_id: venteId }); });
      }
    }
    tx.update('Ventes', venteId, set);
  };

  /**
   * Crée une vente. data = { date, client_id, canal, notes, remise_type, remise_valeur, frais,
   *   lignes:[{variante_id, quantite, prix_unitaire, remise_ligne}], statut, paiement:{montant, compte_id, mode, reference_externe} }
   */
  V.creer = function (db, data) {
    var tx = new GC.Tx(db, 'Nouvelle vente');
    V.creerDans(tx, data);
    return tx;
  };

  /** Crée la vente dans une Tx existante (utilisé aussi par les échanges). Renvoie la ligne de vente. */
  V.creerDans = function (tx, data) {
    verifierEntree(tx, data);
    var calc = V.calculer(data.lignes, data.remise_type, data.remise_valeur, data.frais, P.dec(tx.db));
    var vente = tx.insert('Ventes', {
      id: u.uid('vte'), date: data.date, client_id: data.client_id || '', canal: data.canal, statut: 'Brouillon',
      sous_total: calc.sous_total, remise_type: data.remise_type || '', remise_valeur: u.num(data.remise_valeur),
      remise_montant: calc.remise_montant, frais: calc.frais, total: calc.total, cmv: 0, marge: 0,
      montant_paye: 0, reste_du: calc.total, statut_paiement: P.statutPaiement(calc.total, 0),
      date_livraison: '', notes: data.notes || '', montant_retourne: 0
    }, 'VTE');
    ecrireLignes(tx, vente.id, data, calc);
    var statut = data.statut || 'Brouillon';
    if (statut !== 'Brouillon') V.transition(tx, vente.id, statut, data.date);
    if (data.paiement && u.num(data.paiement.montant) > 0) {
      P.ajouter(tx, { type_piece: 'Vente', piece_id: vente.id, montant: data.paiement.montant, compte_id: data.paiement.compte_id,
        mode: data.paiement.mode, date: data.date, reference_externe: data.paiement.reference_externe, forcer: true });
    }
    return tx.get('Ventes', vente.id);
  };

  /** Modifie une vente encore en Brouillon : anciennes lignes désactivées (tracées), nouvelles lignes créées. */
  V.modifierBrouillon = function (db, venteId, data) {
    var tx = new GC.Tx(db, 'Modification vente (brouillon)');
    var vente = tx.get('Ventes', venteId);
    if (!vente) u.fail('Vente introuvable.');
    if (vente.statut !== 'Brouillon') u.fail('Seule une vente en Brouillon peut être modifiée. Sinon, annulez-la et créez-en une nouvelle.');
    verifierEntree(tx, data);
    var calc = V.calculer(data.lignes, data.remise_type, data.remise_valeur, data.frais, P.dec(db));
    V.lignes(tx, venteId).forEach(function (l) { tx.update('VentesLignes', l.id, { actif: false }); });
    ecrireLignes(tx, venteId, data, calc);
    tx.update('Ventes', venteId, {
      date: data.date, client_id: data.client_id || '', canal: data.canal, notes: data.notes || '',
      sous_total: calc.sous_total, remise_type: data.remise_type || '', remise_valeur: u.num(data.remise_valeur),
      remise_montant: calc.remise_montant, frais: calc.frais, total: calc.total
    });
    P.recalculerPiece(tx, 'Vente', venteId);
    if (data.statut && data.statut !== 'Brouillon') V.transition(tx, venteId, data.statut, data.date);
    return tx;
  };

  V.changerStatut = function (db, venteId, nouveau, date) {
    var tx = new GC.Tx(db, 'Vente → ' + nouveau);
    if (!tx.get('Ventes', venteId)) u.fail('Vente introuvable.');
    V.transition(tx, venteId, nouveau, date);
    return tx;
  };
})(GC.logic.ventes = GC.logic.ventes || {});
