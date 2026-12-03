/*
 * Retours clients sur une vente LIVRÉE : total ou partiel, avec remboursement, avoir ou échange.
 *  - Le produit ne revient en stock que s'il est « revendable » ; sinon un mouvement « rebut » est tracé (quantité 0).
 *  - Valeur d'une ligne retournée = prix net payé (remise de ligne ET remise globale déduites ; frais non remboursés).
 *  - La valeur retournée réduit d'abord ce que le client doit encore ; seul le trop-perçu est remboursé
 *    (Remboursement) ou converti en avoir (Avoir / Échange).
 *  - Échange : le trop-perçu devient un avoir aussitôt utilisé sur une nouvelle vente livrée.
 *  - Un retour n'est jamais supprimé ni annulé : une erreur se corrige par une nouvelle opération (ex. vente).
 */
(function (R) {
  var u = GC.u, S = GC.logic.stock, P = GC.logic.paiements, V = GC.logic.ventes;
  R.TYPES = ['Remboursement', 'Avoir', 'Échange'];

  R.dejaRetourne = function (db, venteLigneId) {
    return u.sum((db.RetoursLignes || []).filter(function (r) { return r.vente_ligne_id === venteLigneId; }), function (r) { return Number(r.quantite) || 0; });
  };

  /** Prix unitaire net réellement payé pour une ligne (remise globale répartie au prorata). */
  R.prixNet = function (vente, ligne) {
    var st = Number(vente.sous_total) || 0;
    var facteur = st > 0 ? (st - (Number(vente.remise_montant) || 0)) / st : 1;
    var q = Number(ligne.quantite) || 0;
    return q > 0 ? (Number(ligne.total_ligne) || 0) / q * facteur : 0;
  };

  /** Lignes d'une vente avec quantités encore retournables. */
  R.lignesRetournables = function (db, venteId) {
    var vente = (db.Ventes || []).filter(function (v) { return v.id === venteId; })[0];
    return (db.VentesLignes || []).filter(function (l) { return l.vente_id === venteId && l.actif !== false; }).map(function (l) {
      var deja = R.dejaRetourne(db, l.id);
      return { ligne: l, deja: deja, max: u.round(l.quantite - deja, 3), prixNet: R.prixNet(vente, l) };
    });
  };

  /**
   * data = { vente_id, date, type, motif,
   *   lignes: [{ vente_ligne_id, quantite, revendable }],
   *   remboursement: { compte_id, mode, reference_externe },             (type Remboursement)
   *   echange: { lignes: [{variante_id, quantite, prix_unitaire, remise_ligne}], paiement: {montant, compte_id, mode} } }
   */
  R.creer = function (db, data) {
    var tx = new GC.Tx(db, 'Retour client (' + data.type + ')');
    var dec = P.dec(db);
    var vente = tx.get('Ventes', data.vente_id);
    if (!vente) u.fail('Vente introuvable.');
    if (vente.statut !== 'Livrée') u.fail('Seule une vente livrée peut faire l\'objet d\'un retour (sinon, annulez la vente).');
    if (R.TYPES.indexOf(data.type) < 0) u.fail('Choisissez le type de retour.');
    if (!String(data.motif || '').trim()) u.fail('Indiquez le motif du retour.');
    var date = data.date || u.today();
    var lignes = (data.lignes || []).filter(function (l) { return u.num(l.quantite) > 0; });
    if (!lignes.length) u.fail('Indiquez au moins une quantité retournée.');

    var retour = tx.insert('Retours', {
      id: u.uid('ret'), date: date, vente_id: vente.id, client_id: vente.client_id || '', type: data.type,
      montant: 0, cout_retour: 0, montant_rembourse: 0, montant_avoir: 0, avoir_id: '', vente_echange_id: '', motif: data.motif
    }, 'RET');

    var montant = 0, coutRetour = 0;
    lignes.forEach(function (l) {
      var vl = tx.get('VentesLignes', l.vente_ligne_id);
      if (!vl || vl.vente_id !== vente.id) u.fail('Ligne de vente invalide.');
      var q = u.num(l.quantite);
      var max = u.round(vl.quantite - R.dejaRetourne(db, vl.id), 3);
      if (q > max + 1e-9) u.fail('« ' + vl.designation + ' » : au plus ' + u.qty(max) + ' peut être retourné.');
      var m = u.round(q * R.prixNet(vente, vl), dec);
      var cout = Number(vl.cout_unitaire) || 0;
      var revendable = l.revendable === true || l.revendable === 'true';
      tx.insert('RetoursLignes', {
        id: u.uid('rl'), retour_id: retour.id, vente_id: vente.id, vente_ligne_id: vl.id, variante_id: vl.variante_id,
        designation: vl.designation, quantite: q, prix_unitaire: u.round(R.prixNet(vente, vl), 2), montant: m,
        revendable: revendable, cout_unitaire: cout
      });
      if (revendable) {
        S.mouvement(tx, vl.variante_id, { phys: q, type: 'Retour client (revendable)', cout: cout, piece_type: 'Retour', piece_id: retour.id, notes: data.motif });
        coutRetour += q * cout;
      } else {
        S.mouvement(tx, vl.variante_id, { phys: 0, type: 'Retour non revendable (rebut ' + u.qty(q) + ')', cout: cout, majCout: false, piece_type: 'Retour', piece_id: retour.id, notes: data.motif });
      }
      montant += m;
    });
    montant = u.round(montant, dec);

    // La vente diminue de la valeur retournée
    tx.update('Ventes', vente.id, { montant_retourne: u.round((Number(vente.montant_retourne) || 0) + montant, 2) });
    P.recalculerPiece(tx, 'Vente', vente.id);
    var tropPercu = Math.max(0, -Number(tx.get('Ventes', vente.id).reste_du) || 0);
    tropPercu = u.round(tropPercu, 2);
    var set = { montant: montant, cout_retour: u.round(coutRetour, 2) };

    if (data.type === 'Remboursement') {
      if (tropPercu > 0) {
        var rb = data.remboursement || {};
        P.ajouter(tx, { type_piece: 'Vente', piece_id: vente.id, sens: 'Sortie', montant: tropPercu, compte_id: rb.compte_id,
          mode: rb.mode, reference_externe: rb.reference_externe, date: date, notes: 'Remboursement retour', forcer: true });
        set.montant_rembourse = tropPercu;
      }
    } else if (tropPercu > 0) {
      // Avoir (ou échange) : le trop-perçu sort de la vente sans toucher la caisse
      var avoir = tx.insert('Avoirs', {
        id: u.uid('avo'), date: date, client_id: vente.client_id || '', retour_id: retour.id, montant: tropPercu,
        montant_utilise: 0, solde: tropPercu, statut: 'Ouvert', notes: 'Retour sur ' + (vente.ref || '')
      }, 'AVO');
      tx.insert('Paiements', {
        id: u.uid('pay'), date: date, sens: 'Sortie', type_piece: 'Vente', piece_id: vente.id, tiers_id: vente.client_id || '',
        compte_id: '', mode: P.MODE_AVOIR, montant: tropPercu, reference_externe: '', notes: 'Converti en avoir', statut: 'Validé', avoir_id: avoir.id
      }, 'PAY');
      P.recalculerPiece(tx, 'Vente', vente.id);
      set.montant_avoir = tropPercu;
      set.avoir_id = avoir.id;
    }

    if (data.type === 'Échange') {
      var ech = data.echange || {};
      if (!ech.lignes || !ech.lignes.length) u.fail('Échange : choisissez le(s) produit(s) remis au client.');
      var nv = V.creerDans(tx, { date: date, client_id: vente.client_id, canal: vente.canal, statut: 'Livrée',
        notes: 'Échange — retour sur ' + (vente.ref || ''), lignes: ech.lignes });
      set.vente_echange_id = nv.id;
      if (set.avoir_id) {
        var aUtiliser = Math.min(tropPercu, Number(tx.get('Ventes', nv.id).total));
        if (aUtiliser > 0) P.ajouter(tx, { type_piece: 'Vente', piece_id: nv.id, montant: aUtiliser, mode: P.MODE_AVOIR, avoir_id: set.avoir_id, date: date, forcer: true });
      }
      if (ech.paiement && u.num(ech.paiement.montant) > 0) {
        P.ajouter(tx, { type_piece: 'Vente', piece_id: nv.id, montant: ech.paiement.montant, compte_id: ech.paiement.compte_id,
          mode: ech.paiement.mode, reference_externe: ech.paiement.reference_externe, date: date, forcer: true });
      }
    }
    tx.update('Retours', retour.id, set);
    return tx;
  };
})(GC.logic.retours = GC.logic.retours || {});
