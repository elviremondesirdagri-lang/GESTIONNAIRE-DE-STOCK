/* Tests de la logique métier + de la base locale (qui reproduit les contrôles du serveur Supabase). */
(function () {
  var u = GC.u, L = GC.logic;

  /** Environnement neuf : base en mémoire + raccourcis. */
  function env() {
    var db = new GC.LocalDb(null);
    var E = {
      db: db,
      data: function () { return db.state.data; },
      commit: function (tx) { return db.commitSync(tx.build()); },
      row: function (t, id) { return db.state.data[t].filter(function (r) { return r.id === id; })[0]; },
      rows: function (t, f) { return db.state.data[t].filter(f || function () { return true; }); },
      variante: function (sku) { return E.rows('Variantes', function (v) { return v.sku === sku; })[0]; }
    };
    E.commit(L.catalogue.enregistrerTiers(E.data(), 'Fournisseurs', { nom: 'Fournisseur T' }));
    E.commit(L.catalogue.enregistrerTiers(E.data(), 'Clients', { nom: 'Client T' }));
    E.frs = E.rows('Fournisseurs')[0].id;
    E.cli = E.rows('Clients')[0].id;
    return E;
  }
  /** Produit à variantes ; renvoie l'environnement. */
  function produit(E, nom, variantes) {
    E.commit(L.catalogue.enregistrerProduit(E.data(), { nom: nom, variantes: variantes }));
    return E;
  }
  function venteSimple(E, sku, q, pu, statut, extra) {
    var d = { date: u.today(), client_id: E.cli, canal: 'Boutique', statut: statut,
      lignes: [{ variante_id: E.variante(sku).id, quantite: q, prix_unitaire: pu }] };
    Object.keys(extra || {}).forEach(function (k) { d[k] = extra[k]; });
    var res = E.commit(L.ventes.creer(E.data(), d));
    return res.rows.Ventes[0];
  }

  /* ------------------------------------------------------------ Noyau */
  test('Tx : get() reflète les modifications en attente, all() inclut les insertions', function () {
    var db = { T: [{ id: 'a', version: 1, x: 1 }] };
    var tx = new GC.Tx(db, 't');
    tx.update('T', 'a', { x: 5 });
    tx.insert('T', { id: 'b', x: 2 });
    eq(tx.get('T', 'a').x, 5);
    eq(db.T[0].x, 1, 'la source ne doit pas être modifiée');
    eq(tx.all('T').map(function (r) { return r.id; }), ['a', 'b']);
    eq(tx.build().updates[0].version, 1, 'la version lue est transmise');
  });

  test('Références uniques et séquentielles (VTE-AAAA-00001, 00002…)', function () {
    var E = produit(env(), 'Stylo', [{ sku: 'STY', prix_achat: 100, prix_vente: 200, stock_initial: 10 }]);
    var a = venteSimple(E, 'STY', 1, 200, 'Brouillon');
    var b = venteSimple(E, 'STY', 1, 200, 'Brouillon');
    var y = u.today().slice(0, 4);
    eq(a.ref, 'VTE-' + y + '-00001');
    eq(b.ref, 'VTE-' + y + '-00002');
  });

  test('Anti double soumission : le même lot envoyé deux fois est refusé', function () {
    var E = env();
    var cs = L.catalogue.enregistrerCategorie(E.data(), { nom: 'Cat' }).build();
    E.db.commitSync(cs);
    throws(function () { E.db.commitSync(cs); }, 'DOUBLON');
    eq(E.rows('Categories').length, 1);
  });

  test('Conflit de version : deux appareils modifient la même ligne → le second est refusé', function () {
    var E = env();
    E.commit(L.catalogue.enregistrerCategorie(E.data(), { nom: 'Cat' }));
    var id = E.rows('Categories')[0].id;
    var snap = u.clone(E.data());
    E.commit(L.catalogue.enregistrerCategorie(E.data(), { id: id, nom: 'Cat A' }));
    throws(function () { E.commit(L.catalogue.enregistrerCategorie(snap, { id: id, nom: 'Cat B' })); }, 'CONFLIT');
    eq(E.rows('Categories')[0].nom, 'Cat A');
  });

  test('Atomicité : un lot refusé ne laisse aucune écriture partielle', function () {
    var E = produit(env(), 'Stylo', [{ sku: 'STY', prix_achat: 100, prix_vente: 200, stock_initial: 1 }]);
    var avant = JSON.stringify(E.data());
    var v = E.variante('STY');
    var tx = new GC.Tx(E.data(), 'fraude');
    tx.insert('Categories', { id: 'x', nom: 'X' });
    tx.update('Variantes', v.id, { stock_physique: -5 }); // contourne la logique : le "serveur" doit refuser
    throws(function () { E.commit(tx); }, 'STOCK');
    eq(JSON.stringify(E.data()), avant);
  });

  /* ------------------------------------------------------------ Catalogue */
  test('Produit à variantes : chaque variante a son stock ; stock initial tracé', function () {
    var E = produit(env(), 'T-shirt', [
      { taille: 'S', couleur: 'Noir', sku: 'TS-S', prix_achat: 2500, prix_vente: 5000, stock_initial: 4 },
      { taille: 'M', couleur: 'Noir', sku: 'TS-M', prix_achat: 2500, prix_vente: 5000 }]);
    eq(E.variante('TS-S').stock_physique, 4);
    eq(E.variante('TS-M').stock_physique, 0);
    eq(E.variante('TS-S').cout_moyen, 2500);
    var m = E.rows('_Mouvements');
    eq(m.length, 1); eq(m[0].type, 'Stock initial'); eq(m[0].physique_apres, 4);
    ok(/^PRD-\d{4}-00001$/.test(E.rows('Produits')[0].ref), 'référence produit');
  });

  test('Catalogue : SKU en double et combinaison de variante en double refusés', function () {
    var E = produit(env(), 'A', [{ sku: 'X1', prix_achat: 1, prix_vente: 2 }]);
    throws(function () { L.catalogue.enregistrerProduit(E.data(), { nom: 'B', variantes: [{ sku: 'x1', prix_achat: 1, prix_vente: 2 }] }); });
    throws(function () { L.catalogue.enregistrerProduit(E.data(), { nom: 'C', variantes: [{ taille: 'M' }, { taille: 'm' }] }); });
    throws(function () { L.catalogue.enregistrerProduit(E.data(), { nom: 'a', variantes: [{}] }); }, undefined, 'nom de produit en double');
  });

  test('Clients : téléphone en double et e-mail invalide refusés', function () {
    var E = env();
    E.commit(L.catalogue.enregistrerTiers(E.data(), 'Clients', { nom: 'X', telephone: '07 00 00 00 01' }));
    throws(function () { L.catalogue.enregistrerTiers(E.data(), 'Clients', { nom: 'Y', telephone: '0700000001' }); });
    throws(function () { L.catalogue.enregistrerTiers(E.data(), 'Clients', { nom: 'Z', email: 'pas-un-mail' }); });
  });

  /* ------------------------------------------------------------ Achats */
  test('Achat : le stock n\'augmente qu\'à la réception (partielle puis complète)', function () {
    var E = produit(env(), 'Riz', [{ sku: 'RIZ', prix_achat: 1000, prix_vente: 1500 }]);
    var v = E.variante('RIZ');
    var res = E.commit(L.achats.creer(E.data(), { date: u.today(), fournisseur_id: E.frs, frais: 0, lignes: [{ variante_id: v.id, quantite: 10, prix_unitaire: 1000 }] }));
    var a = res.rows.Achats[0];
    eq(a.statut, 'Commandé'); eq(E.variante('RIZ').stock_physique, 0, 'pas de stock à la commande');
    var l = E.rows('AchatsLignes')[0];
    var rec = {}; rec[l.id] = 4;
    E.commit(L.achats.recevoir(E.data(), a.id, rec, u.today()));
    eq(E.variante('RIZ').stock_physique, 4);
    eq(E.row('Achats', a.id).statut, 'Partiellement reçu');
    rec[l.id] = 7;
    throws(function () { L.achats.recevoir(E.data(), a.id, rec, u.today()); }, undefined, 'réception au-delà de la commande');
    rec[l.id] = 6;
    E.commit(L.achats.recevoir(E.data(), a.id, rec, u.today()));
    eq(E.variante('RIZ').stock_physique, 10);
    eq(E.row('Achats', a.id).statut, 'Reçu');
  });

  test('Achat : coût de revient avec frais et coût moyen pondéré', function () {
    var E = produit(env(), 'Huile', [{ sku: 'H', prix_achat: 1000, prix_vente: 2000, stock_initial: 10 }]);
    var v = E.variante('H');
    eq(v.cout_moyen, 1000);
    // 10 unités à 1000 + 1000 de frais → coût de revient 1100 ; CMP = (10×1000 + 10×1100) / 20 = 1050
    E.commit(L.achats.creer(E.data(), { date: u.today(), fournisseur_id: E.frs, frais: 1000, recevoirTout: true, lignes: [{ variante_id: v.id, quantite: 10, prix_unitaire: 1000 }] }));
    eq(E.variante('H').stock_physique, 20);
    eq(E.variante('H').cout_moyen, 1050);
    var a = E.rows('Achats')[0];
    eq(a.total, 11000); eq(a.total_recu, 11000); eq(a.reste_du, 11000);
  });

  test('Achat : annulation interdite après réception ; clôture d\'un reliquat', function () {
    var E = produit(env(), 'Sel', [{ sku: 'S', prix_achat: 100, prix_vente: 150 }]);
    var v = E.variante('S');
    var a = E.commit(L.achats.creer(E.data(), { date: u.today(), fournisseur_id: E.frs, lignes: [{ variante_id: v.id, quantite: 10, prix_unitaire: 100 }] })).rows.Achats[0];
    var l = E.rows('AchatsLignes')[0], rec = {}; rec[l.id] = 3;
    E.commit(L.achats.recevoir(E.data(), a.id, rec));
    throws(function () { L.achats.annuler(E.data(), a.id, 'test'); });
    E.commit(L.achats.cloturer(E.data(), a.id, 'rupture fournisseur'));
    var c = E.row('Achats', a.id);
    eq(c.statut, 'Clôturé'); eq(c.total, 300); eq(c.reste_du, 300);
  });

  /* ------------------------------------------------------------ Ventes */
  test('Calcul : remise ligne + remise globale % + frais', function () {
    var c = L.ventes.calculer([{ quantite: 2, prix_unitaire: 1000, remise_ligne: 100 }, { quantite: 1, prix_unitaire: 500 }], '%', 10, 300, 0);
    eq(c.sous_total, 2400); eq(c.remise_montant, 240); eq(c.total, 2460);
    throws(function () { L.ventes.calculer([{ quantite: 1, prix_unitaire: 100 }], 'montant', 150, 0, 0); });
    throws(function () { L.ventes.calculer([{ quantite: 1, prix_unitaire: 100, remise_ligne: 200 }], '', 0, 0, 0); });
  });

  test('Vente confirmée : stock réservé (physique inchangé, disponible réduit)', function () {
    var E = produit(env(), 'Sac', [{ sku: 'SAC', prix_achat: 1000, prix_vente: 2000, stock_initial: 20 }]);
    venteSimple(E, 'SAC', 5, 2000, 'Confirmée');
    var v = E.variante('SAC');
    eq(v.stock_physique, 20); eq(v.stock_reserve, 5); eq(L.stock.disponible(v), 15);
  });

  test('Vente livrée : sortie définitive, réservation libérée, CMV et marge figés', function () {
    var E = produit(env(), 'Sac', [{ sku: 'SAC', prix_achat: 1150, prix_vente: 2000, stock_initial: 20 }]);
    var vt = venteSimple(E, 'SAC', 5, 2000, 'Confirmée');
    E.commit(L.ventes.changerStatut(E.data(), vt.id, 'En préparation'));
    E.commit(L.ventes.changerStatut(E.data(), vt.id, 'Expédiée'));
    E.commit(L.ventes.changerStatut(E.data(), vt.id, 'Livrée', u.today()));
    var v = E.variante('SAC'), s = E.row('Ventes', vt.id);
    eq(v.stock_physique, 15); eq(v.stock_reserve, 0);
    eq(s.cmv, 5750); eq(s.marge, 4250); eq(s.date_livraison, u.today());
    eq(E.rows('_Mouvements', function (m) { return m.piece_id === vt.id; }).map(function (m) { return m.type; }), ['Réservation', 'Sortie vente']);
  });

  test('Vente comptoir (Brouillon → Livrée directement) et refus si stock insuffisant', function () {
    var E = produit(env(), 'Pain', [{ sku: 'P', prix_achat: 100, prix_vente: 200, stock_initial: 3 }]);
    venteSimple(E, 'P', 2, 200, 'Livrée');
    eq(E.variante('P').stock_physique, 1);
    throws(function () { venteSimple(E, 'P', 2, 200, 'Livrée'); }, 'STOCK');
    throws(function () { venteSimple(E, 'P', 2, 200, 'Confirmée'); }, 'STOCK');
  });

  test('Le stock réservé par une commande n\'est pas revendable', function () {
    var E = produit(env(), 'Vélo', [{ sku: 'V', prix_achat: 1, prix_vente: 2, stock_initial: 3 }]);
    venteSimple(E, 'V', 2, 2, 'Confirmée');
    throws(function () { venteSimple(E, 'V', 2, 2, 'Livrée'); }, 'STOCK');
    venteSimple(E, 'V', 1, 2, 'Livrée');
    eq(E.variante('V').stock_physique, 2); eq(E.variante('V').stock_reserve, 2);
  });

  test('Plusieurs lignes sur la même variante dans une vente : cumul contrôlé', function () {
    var E = produit(env(), 'Lot', [{ sku: 'L', prix_achat: 1, prix_vente: 2, stock_initial: 3 }]);
    var v = E.variante('L');
    throws(function () {
      L.ventes.creer(E.data(), { date: u.today(), canal: 'Boutique', statut: 'Livrée', lignes: [
        { variante_id: v.id, quantite: 2, prix_unitaire: 2 }, { variante_id: v.id, quantite: 2, prix_unitaire: 2 }] });
    }, 'STOCK');
  });

  test('Stock négatif autorisé uniquement si le paramètre est activé', function () {
    var E = produit(env(), 'Eau', [{ sku: 'E', prix_achat: 1, prix_vente: 2, stock_initial: 1 }]);
    E.commit(L.catalogue.enregistrerParametres(E.data(), { stock_negatif_autorise: 'oui' }));
    venteSimple(E, 'E', 3, 2, 'Livrée');
    eq(E.variante('E').stock_physique, -2);
  });

  test('Annulation : réservation libérée ; refusée si des paiements existent', function () {
    var E = produit(env(), 'Jupe', [{ sku: 'J', prix_achat: 1, prix_vente: 10, stock_initial: 5 }]);
    var a = venteSimple(E, 'J', 2, 10, 'Confirmée');
    E.commit(L.ventes.changerStatut(E.data(), a.id, 'Annulée'));
    eq(E.variante('J').stock_reserve, 0);
    var b = venteSimple(E, 'J', 1, 10, 'Confirmée', { paiement: { montant: 5, compte_id: 'CPT-CAISSE', mode: 'Espèces' } });
    throws(function () { L.ventes.changerStatut(E.data(), b.id, 'Annulée'); });
  });

  test('Machine à états : transitions interdites refusées', function () {
    var E = produit(env(), 'K', [{ sku: 'K', prix_achat: 1, prix_vente: 2, stock_initial: 5 }]);
    var a = venteSimple(E, 'K', 1, 2, 'Livrée');
    throws(function () { L.ventes.changerStatut(E.data(), a.id, 'Annulée'); });
    var b = venteSimple(E, 'K', 1, 2, 'Brouillon');
    throws(function () { L.ventes.changerStatut(E.data(), b.id, 'Expédiée'); });
  });

  test('Brouillon modifiable : anciennes lignes désactivées (jamais supprimées)', function () {
    var E = produit(env(), 'M', [{ sku: 'M', prix_achat: 1, prix_vente: 2, stock_initial: 5 }]);
    var a = venteSimple(E, 'M', 1, 2, 'Brouillon');
    E.commit(L.ventes.modifierBrouillon(E.data(), a.id, { date: u.today(), canal: 'Boutique', lignes: [{ variante_id: E.variante('M').id, quantite: 3, prix_unitaire: 2 }] }));
    var lignes = E.rows('VentesLignes', function (l) { return l.vente_id === a.id; });
    eq(lignes.length, 2); eq(lignes.filter(function (l) { return l.actif !== false; }).length, 1);
    eq(E.row('Ventes', a.id).total, 6);
  });

  /* ------------------------------------------------------------ Paiements */
  test('Paiements partiels puis soldé ; dépassement refusé', function () {
    var E = produit(env(), 'Robe', [{ sku: 'R', prix_achat: 1, prix_vente: 10000, stock_initial: 5 }]);
    var a = venteSimple(E, 'R', 1, 10000, 'Livrée');
    E.commit(L.paiements.enregistrer(E.data(), { type_piece: 'Vente', piece_id: a.id, montant: 4000, compte_id: 'CPT-MOMO', mode: 'Mobile Money', date: u.today() }));
    var s = E.row('Ventes', a.id);
    eq(s.montant_paye, 4000); eq(s.reste_du, 6000); eq(s.statut_paiement, 'Partiel');
    throws(function () { L.paiements.enregistrer(E.data(), { type_piece: 'Vente', piece_id: a.id, montant: 7000, compte_id: 'CPT-CAISSE', mode: 'Espèces' }); });
    E.commit(L.paiements.enregistrer(E.data(), { type_piece: 'Vente', piece_id: a.id, montant: 6000, compte_id: 'CPT-CAISSE', mode: 'Espèces' }));
    eq(E.row('Ventes', a.id).statut_paiement, 'Payé');
  });

  test('Doublons de paiement : référence de transaction identique bloquée, paiement identique du jour à confirmer', function () {
    var E = produit(env(), 'Robe', [{ sku: 'R', prix_achat: 1, prix_vente: 10000, stock_initial: 5 }]);
    var a = venteSimple(E, 'R', 1, 10000, 'Livrée');
    var p = { type_piece: 'Vente', piece_id: a.id, montant: 1000, compte_id: 'CPT-MOMO', mode: 'Mobile Money', date: u.today(), reference_externe: 'MP2412.AB' };
    E.commit(L.paiements.enregistrer(E.data(), p));
    throws(function () { L.paiements.enregistrer(E.data(), p); }, 'DOUBLON');
    var q = { type_piece: 'Vente', piece_id: a.id, montant: 1000, compte_id: 'CPT-MOMO', mode: 'Mobile Money', date: u.today() };
    throws(function () { L.paiements.enregistrer(E.data(), q); }, 'DOUBLON_PROBABLE');
    q.forcer = true;
    E.commit(L.paiements.enregistrer(E.data(), q));
    eq(E.row('Ventes', a.id).montant_paye, 2000);
  });

  test('Contrôle serveur : paiement dépassant le total refusé même si la logique est contournée', function () {
    var E = produit(env(), 'Robe', [{ sku: 'R', prix_achat: 1, prix_vente: 100, stock_initial: 5 }]);
    var a = venteSimple(E, 'R', 1, 100, 'Livrée');
    var tx = new GC.Tx(E.data(), 'fraude');
    tx.insert('Paiements', { id: 'p1', type_piece: 'Vente', piece_id: a.id, montant: 500, statut: 'Validé', sens: 'Entrée', compte_id: 'CPT-CAISSE' });
    throws(function () { E.commit(tx); }, 'PAIEMENT');
  });

  test('Annulation de paiement : tracée et montant dû recalculé', function () {
    var E = produit(env(), 'Robe', [{ sku: 'R', prix_achat: 1, prix_vente: 100, stock_initial: 5 }]);
    var a = venteSimple(E, 'R', 1, 100, 'Livrée', { paiement: { montant: 100, compte_id: 'CPT-CAISSE', mode: 'Espèces' } });
    var p = E.rows('Paiements')[0];
    throws(function () { L.paiements.annuler(E.data(), p.id, ''); }, undefined, 'motif obligatoire');
    E.commit(L.paiements.annuler(E.data(), p.id, 'erreur de caisse'));
    eq(E.row('Paiements', p.id).statut, 'Annulé');
    eq(E.rows('Paiements').length, 1, 'aucune suppression');
    eq(E.row('Ventes', a.id).reste_du, 100);
    eq(L.paiements.soldeCompte(E.data(), E.row('Comptes', 'CPT-CAISSE')), 0);
  });

  /* ------------------------------------------------------------ Stock */
  test('Ajustement : motif obligatoire, mouvement tracé, coût moyen inchangé', function () {
    var E = produit(env(), 'Verre', [{ sku: 'G', prix_achat: 500, prix_vente: 900, stock_initial: 10 }]);
    var v = E.variante('G');
    throws(function () { L.stock.ajuster(E.data(), v.id, 8, ''); });
    E.commit(L.stock.ajuster(E.data(), v.id, 8, 'Casse'));
    eq(E.variante('G').stock_physique, 8); eq(E.variante('G').cout_moyen, 500);
    var m = E.rows('_Mouvements', function (x) { return x.type === 'Ajustement'; })[0];
    eq(m.quantite_physique, -2); eq(m.notes, 'Casse');
  });

  test('Alertes : rupture et stock minimum', function () {
    var E = produit(env(), 'Z', [
      { sku: 'Z0', taille: 'A', prix_achat: 1, prix_vente: 2, stock_min: 2 },
      { sku: 'Z1', taille: 'B', prix_achat: 1, prix_vente: 2, stock_min: 2, stock_initial: 2 },
      { sku: 'Z2', taille: 'C', prix_achat: 1, prix_vente: 2, stock_min: 2, stock_initial: 9 }]);
    var al = L.stock.alertes(E.data());
    eq(al.map(function (a) { return a.variante.sku + ':' + a.etat.code; }).sort(), ['Z0:rupture', 'Z1:alerte']);
  });

  /* ------------------------------------------------------------ Tableau de bord */
  test('Tableau de bord : CA, marge, panier, créances, dettes, trésorerie, valeur du stock', function () {
    var E = produit(env(), 'Sac', [{ sku: 'SAC', prix_achat: 1000, prix_vente: 3000, stock_initial: 10 }]);
    venteSimple(E, 'SAC', 2, 3000, 'Livrée', { paiement: { montant: 6000, compte_id: 'CPT-CAISSE', mode: 'Espèces' } });
    venteSimple(E, 'SAC', 1, 3000, 'Livrée', { paiement: { montant: 1000, compte_id: 'CPT-MOMO', mode: 'Mobile Money' } });
    venteSimple(E, 'SAC', 1, 3000, 'Confirmée'); // non livrée : pas dans le CA mais créance
    var v = E.variante('SAC');
    E.commit(L.achats.creer(E.data(), { date: u.today(), fournisseur_id: E.frs, lignes: [{ variante_id: v.id, quantite: 1, prix_unitaire: 1000 }],
      paiement: { montant: 400, compte_id: 'CPT-BANQUE', mode: 'Virement' } }));
    var k = L.dashboard.calculer(E.data(), u.today(), u.today());
    eq(k.ca, 9000); eq(k.cmv, 3000); eq(k.marge, 6000); eq(k.nbVentes, 2); eq(k.panierMoyen, 4500);
    eq(k.creances, 2000 + 3000); eq(k.dettes, 600);
    eq(k.tresorerie, 6000 + 1000 - 400);
    eq(k.valeurStock, 7000, 'stock physique 7 × 1000');
    eq(k.parCanal, [{ label: 'Boutique', value: 9000 }]);
    eq(k.commandesEnCours, 1);
  });

  /* ============================================================ ÉTAPE 2 */
  function chemise(E) {
    return produit(E, 'Chemise', [
      { taille: 'M', sku: 'C-M', prix_achat: 1000, prix_vente: 3000, stock_initial: 10 },
      { taille: 'L', sku: 'C-L', prix_achat: 1000, prix_vente: 3500, stock_initial: 10 }]);
  }
  function retour(E, venteId, q, revendable, type, extra) {
    var l = E.rows('VentesLignes', function (x) { return x.vente_id === venteId; })[0];
    var d = { vente_id: venteId, date: u.today(), type: type, motif: 'test', lignes: [{ vente_ligne_id: l.id, quantite: q, revendable: revendable }] };
    Object.keys(extra || {}).forEach(function (k) { d[k] = extra[k]; });
    return E.commit(L.retours.creer(E.data(), d));
  }

  test('Retour avec remboursement : stock remis, trop-perçu rendu, CA et marge nets', function () {
    var E = chemise(env());
    var v = venteSimple(E, 'C-M', 2, 3000, 'Livrée', { paiement: { montant: 6000, compte_id: 'CPT-CAISSE', mode: 'Espèces' } });
    retour(E, v.id, 1, true, 'Remboursement', { remboursement: { compte_id: 'CPT-CAISSE', mode: 'Espèces' } });
    var r = E.rows('Retours')[0], s = E.row('Ventes', v.id);
    eq(r.montant, 3000); eq(r.montant_rembourse, 3000); eq(r.cout_retour, 1000);
    ok(/^RET-\d{4}-00001$/.test(r.ref), 'référence retour');
    eq(E.variante('C-M').stock_physique, 9, 'revendable : remis en stock');
    eq(s.montant_retourne, 3000); eq(s.montant_paye, 3000); eq(s.reste_du, 0); eq(s.statut_paiement, 'Payé');
    eq(L.paiements.soldeCompte(E.data(), E.row('Comptes', 'CPT-CAISSE')), 3000);
    var k = L.dashboard.calculer(E.data(), u.today(), u.today());
    eq(k.caBrut, 6000); eq(k.retours, 3000); eq(k.ca, 3000); eq(k.cmv, 1000); eq(k.marge, 2000);
  });

  test('Retour non revendable sur vente impayée : pas de remise en stock, pas de remboursement, dette client réduite', function () {
    var E = chemise(env());
    var v = venteSimple(E, 'C-M', 2, 3000, 'Livrée');
    retour(E, v.id, 1, false, 'Remboursement');
    eq(E.variante('C-M').stock_physique, 8);
    eq(E.row('Ventes', v.id).reste_du, 3000);
    eq(E.rows('Retours')[0].montant_rembourse, 0);
    ok(E.rows('_Mouvements', function (m) { return m.piece_type === 'Retour'; })[0].type.indexOf('rebut') > 0, 'rebut tracé');
    throws(function () { retour(E, v.id, 2, true, 'Remboursement'); }, undefined, 'retour supérieur au vendu');
    throws(function () { retour(E, venteSimple(E, 'C-M', 1, 3000, 'Confirmée').id, 1, true, 'Avoir'); }, undefined, 'vente non livrée');
  });

  test('Retour : prix net tenant compte de la remise globale', function () {
    var E = chemise(env());
    var v = venteSimple(E, 'C-M', 2, 1000, 'Livrée', { remise_type: '%', remise_valeur: 10 });
    eq(v.total, 1800);
    retour(E, v.id, 1, true, 'Avoir');
    eq(E.rows('Retours')[0].montant, 900);
  });

  test('Avoir : créé au retour, utilisé comme paiement, réutilisable si le paiement est annulé', function () {
    var E = chemise(env());
    var v = venteSimple(E, 'C-M', 1, 3000, 'Livrée', { paiement: { montant: 3000, compte_id: 'CPT-CAISSE', mode: 'Espèces' } });
    retour(E, v.id, 1, true, 'Avoir');
    var av = E.rows('Avoirs')[0];
    eq(av.montant, 3000); eq(av.solde, 3000); eq(av.statut, 'Ouvert'); eq(av.client_id, E.cli);
    eq(E.row('Ventes', v.id).reste_du, 0);
    eq(L.paiements.soldeCompte(E.data(), E.row('Comptes', 'CPT-CAISSE')), 3000, 'un avoir ne sort pas d\'argent');
    var v2 = venteSimple(E, 'C-L', 1, 5000, 'Confirmée');
    E.commit(L.paiements.enregistrer(E.data(), { type_piece: 'Vente', piece_id: v2.id, montant: 3000, mode: 'Avoir', avoir_id: av.id }));
    eq(E.row('Avoirs', av.id).solde, 0); eq(E.row('Avoirs', av.id).statut, 'Utilisé');
    eq(E.row('Ventes', v2.id).reste_du, 2000);
    throws(function () { L.paiements.enregistrer(E.data(), { type_piece: 'Vente', piece_id: v2.id, montant: 1000, mode: 'Avoir', avoir_id: av.id }); });
    var pAv = E.rows('Paiements', function (p) { return p.piece_id === v2.id; })[0];
    E.commit(L.paiements.annuler(E.data(), pAv.id, 'erreur'));
    eq(E.row('Avoirs', av.id).solde, 3000); eq(E.row('Avoirs', av.id).statut, 'Ouvert');
    var creation = E.rows('Paiements', function (p) { return p.mode === 'Avoir' && p.sens === 'Sortie'; })[0];
    throws(function () { L.paiements.annuler(E.data(), creation.id, 'x'); }, undefined, 'la création d\'avoir n\'est pas annulable');
  });

  test('Échange : retour + nouvelle vente livrée payée par avoir + complément', function () {
    var E = chemise(env());
    var v = venteSimple(E, 'C-M', 1, 3000, 'Livrée', { paiement: { montant: 3000, compte_id: 'CPT-CAISSE', mode: 'Espèces' } });
    retour(E, v.id, 1, true, 'Échange', { echange: {
      lignes: [{ variante_id: E.variante('C-L').id, quantite: 1, prix_unitaire: 3500 }],
      paiement: { montant: 500, compte_id: 'CPT-CAISSE', mode: 'Espèces' } } });
    var r = E.rows('Retours')[0], nv = E.row('Ventes', r.vente_echange_id);
    eq(nv.statut, 'Livrée'); eq(nv.total, 3500); eq(nv.montant_paye, 3500); eq(nv.statut_paiement, 'Payé');
    eq(E.variante('C-M').stock_physique, 10); eq(E.variante('C-L').stock_physique, 9);
    eq(E.rows('Avoirs')[0].statut, 'Utilisé');
    eq(L.paiements.soldeCompte(E.data(), E.row('Comptes', 'CPT-CAISSE')), 3500);
  });

  test('Dépenses : à payer (dette), paiement, doublon probable, annulation tracée', function () {
    var E = env();
    E.commit(L.depenses.creer(E.data(), { date: u.today(), categorie: 'Loyer', description: 'Loyer', montant: 12000 }));
    var d = E.rows('Depenses')[0];
    eq(d.statut_paiement, 'Non payé'); eq(d.reste_du, 12000);
    eq(L.dashboard.calculer(E.data(), u.today(), u.today()).dettesDepenses, 12000);
    throws(function () { L.depenses.creer(E.data(), { date: u.today(), categorie: 'Loyer', description: 'Loyer bis', montant: 12000 }); }, 'DOUBLON_PROBABLE');
    E.commit(L.paiements.enregistrer(E.data(), { type_piece: 'Dépense', piece_id: d.id, montant: 12000, compte_id: 'CPT-CAISSE', mode: 'Espèces' }));
    eq(E.row('Depenses', d.id).statut_paiement, 'Payé');
    eq(L.paiements.soldeCompte(E.data(), E.row('Comptes', 'CPT-CAISSE')), -12000);
    var k = L.dashboard.calculer(E.data(), u.today(), u.today());
    eq(k.depenses, 12000); eq(k.resultat, -12000); eq(k.dettes, 0);
    E.commit(L.depenses.annuler(E.data(), d.id, 'saisie en double'));
    eq(E.row('Depenses', d.id).statut, 'Annulée');
    eq(L.paiements.soldeCompte(E.data(), E.row('Comptes', 'CPT-CAISSE')), 0, 'paiement annulé avec la dépense');
    eq(L.dashboard.calculer(E.data(), u.today(), u.today()).depenses, 0);
  });

  test('Inventaire : photo, comptage partiel, ventes pendant le comptage conservées, un seul en cours', function () {
    var E = chemise(env());
    E.commit(L.inventaire.creer(E.data(), { date: u.today() }));
    var inv = E.rows('Inventaires')[0];
    eq(inv.statut, 'En cours'); eq(inv.nb_lignes, 2);
    throws(function () { L.inventaire.creer(E.data(), {}); }, undefined, 'un seul inventaire en cours');
    venteSimple(E, 'C-M', 2, 3000, 'Livrée'); // pendant le comptage
    var lm = E.rows('InventairesLignes', function (l) { return l.variante_id === E.variante('C-M').id; })[0];
    var c = {}; c[lm.id] = 9;
    E.commit(L.inventaire.valider(E.data(), inv.id, c));
    eq(E.variante('C-M').stock_physique, 7, '10 − 2 vendues − 1 manquante');
    eq(E.variante('C-L').stock_physique, 10, 'non compté : inchangé');
    eq(E.row('Inventaires', inv.id).statut, 'Validé'); eq(E.row('Inventaires', inv.id).ecart_valeur, -1000);
    eq(E.rows('_Mouvements', function (m) { return m.type === 'Inventaire'; }).length, 1);
  });

  test('Anomalies : vente à perte, prix sous le coût, solde négatif, stock négatif', function () {
    var E = chemise(env());
    venteSimple(E, 'C-M', 1, 500, 'Livrée');
    E.commit(L.depenses.creer(E.data(), { date: u.today(), categorie: 'Loyer', description: 'x', montant: 100, paiement: { montant: 100, compte_id: 'CPT-MOMO', mode: 'Mobile Money' } }));
    E.commit(L.catalogue.enregistrerParametres(E.data(), { stock_negatif_autorise: 'oui' }));
    venteSimple(E, 'C-L', 12, 3500, 'Livrée');
    var types = L.anomalies.detecter(E.data()).map(function (a) { return a.type; });
    ['Vente à perte', 'Prix sous le coût', 'Solde négatif', 'Stock négatif'].forEach(function (t) { ok(types.indexOf(t) >= 0, 'anomalie attendue : ' + t + ' (obtenu ' + types.join(', ') + ')'); });
  });

  test('Rapports : synthèse cohérente avec le tableau de bord, CSV Excel, ventes par produit nettes des retours', function () {
    var E = chemise(env());
    var v = venteSimple(E, 'C-M', 2, 3000, 'Livrée', { paiement: { montant: 6000, compte_id: 'CPT-CAISSE', mode: 'Espèces' } });
    retour(E, v.id, 1, true, 'Avoir');
    E.commit(L.depenses.creer(E.data(), { date: u.today(), categorie: 'Transport', description: 'Taxi', montant: 500 }));
    var t = u.today();
    var syn = L.rapports.synthese(E.data(), t, t);
    var res = syn.lignes.filter(function (l) { return l.poste === '= Résultat'; })[0];
    eq(res.montant, L.dashboard.calculer(E.data(), t, t).resultat);
    eq(res.montant, 3000 - 1000 - 500);
    var prod = L.rapports.produits(E.data(), t, t);
    eq(prod.lignes[0].quantite, 1); eq(prod.lignes[0].ca, 3000); eq(prod.lignes[0].marge, 2000);
    var csv = L.rapports.csv(prod);
    ok(csv.charAt(0) === '﻿', 'BOM UTF-8'); ok(csv.indexOf('Produit;SKU;') > 0, 'séparateur ;'); ok(csv.indexOf('TOTAL') > 0, 'ligne total');
    L.rapports.LISTE.forEach(function (r) { var x = L.rapports.generer(r.id, E.data(), t, t); ok(x.colonnes.length > 0, r.id); });
  });

  test('Contrôles serveur étape 2 : remboursement excessif, retour excessif, avoir dépassé', function () {
    var E = chemise(env());
    var v = venteSimple(E, 'C-M', 1, 3000, 'Livrée');
    var tx = new GC.Tx(E.data(), 'fraude');
    tx.insert('Paiements', { id: 'r1', type_piece: 'Vente', piece_id: v.id, sens: 'Sortie', montant: 1000, statut: 'Validé', compte_id: 'CPT-CAISSE' });
    throws(function () { E.commit(tx); }, 'PAIEMENT');
    var l = E.rows('VentesLignes', function (x) { return x.vente_id === v.id; })[0];
    tx = new GC.Tx(E.data(), 'fraude');
    tx.insert('RetoursLignes', { id: 'x1', vente_ligne_id: l.id, quantite: 5 });
    throws(function () { E.commit(tx); }, 'RETOUR');
    tx = new GC.Tx(E.data(), 'fraude');
    tx.insert('Avoirs', { id: 'a1', montant: 100, montant_utilise: 200 });
    throws(function () { E.commit(tx); }, 'AVOIR');
  });
})();
