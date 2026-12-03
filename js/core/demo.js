/* Données d'exemple (mode démo) créées via les mêmes fonctions métier que l'interface. */
(function () {
  var u = GC.u, L = GC.logic, store = GC.store;

  function step(build) { return store.commit(build(store.data)); }
  function find(table, pred) { return store.rows(table).filter(pred)[0]; }

  GC.demoData = {
    charger: function () {
      var j = function (n) { return u.addDays(u.today(), -n); };
      var p = step(function (db) {
        var b = db.Comptes.filter(function (c) { return c.id === 'CPT-BANQUE'; })[0];
        return L.catalogue.enregistrerCompte(db, { id: b.id, nom: b.nom, type: b.type, solde_initial: 300000, actif: true });
      });
      [['Vêtements', 'Hauts, pantalons, robes'], ['Chaussures', ''], ['Accessoires', 'Sacs, ceintures, bijoux']].forEach(function (c) {
        p = p.then(function () { return step(function (db) { return L.catalogue.enregistrerCategorie(db, { nom: c[0], description: c[1] }); }); });
      });
      p = p.then(function () { return step(function (db) { return L.catalogue.enregistrerTiers(db, 'Fournisseurs', { nom: 'Grossiste Textile Exemple', telephone: '0102030405' }); }); });
      [['Client Exemple A', '0700000001'], ['Client Exemple B', '0700000002']].forEach(function (c) {
        p = p.then(function () { return step(function (db) { return L.catalogue.enregistrerTiers(db, 'Clients', { nom: c[0], telephone: c[1] }); }); });
      });
      p = p.then(function () {
        var cat = function (n) { return find('Categories', function (c) { return c.nom === n; }).id; };
        return step(function (db) {
          return L.catalogue.enregistrerProduit(db, { nom: 'T-shirt coton', categorie_id: cat('Vêtements'), variantes: [
            { taille: 'S', couleur: 'Noir', prix_achat: 2500, prix_vente: 5000, stock_min: 3 },
            { taille: 'M', couleur: 'Noir', prix_achat: 2500, prix_vente: 5000, stock_min: 3 },
            { taille: 'L', couleur: 'Blanc', prix_achat: 2500, prix_vente: 5000, stock_min: 3 }] });
        }).then(function () {
          return step(function (db) {
            return L.catalogue.enregistrerProduit(db, { nom: 'Baskets urbaines', categorie_id: cat('Chaussures'), variantes: [
              { taille: '40', prix_achat: 12000, prix_vente: 22000, stock_min: 2 },
              { taille: '42', prix_achat: 12000, prix_vente: 22000, stock_min: 2 }] });
          });
        }).then(function () {
          return step(function (db) {
            return L.catalogue.enregistrerProduit(db, { nom: 'Sac à main', categorie_id: cat('Accessoires'), variantes: [
              { modele: 'Classique', prix_achat: 8000, prix_vente: 15000, stock_min: 1, stock_initial: 2 }] });
          });
        });
      });
      // Achat reçu, avec frais de transport, payé en partie
      p = p.then(function () {
        var frs = find('Fournisseurs', function () { return true; }).id;
        var vars = store.rows('Variantes').filter(function (v) { return Number(v.prix_achat) !== 8000; });
        return step(function (db) {
          return L.achats.creer(db, { date: j(20), fournisseur_id: frs, frais: 6000, recevoirTout: true,
            lignes: vars.map(function (v) { return { variante_id: v.id, quantite: Number(v.prix_achat) === 2500 ? 10 : 4, prix_unitaire: v.prix_achat }; }),
            paiement: { montant: 80000, compte_id: 'CPT-BANQUE', mode: 'Virement' } });
        });
      });
      // Ventes réparties sur les derniers jours
      var ventes = [
        { d: 15, sku: 0, q: 2, canal: 'Boutique', mode: 'Espèces', cpt: 'CPT-CAISSE', payer: 1 },
        { d: 11, sku: 3, q: 1, canal: 'WhatsApp', mode: 'Mobile Money', cpt: 'CPT-MOMO', payer: 1 },
        { d: 8, sku: 1, q: 3, canal: 'Facebook', mode: 'Mobile Money', cpt: 'CPT-MOMO', payer: 0.5, client: 1 },
        { d: 4, sku: 4, q: 1, canal: 'Boutique', mode: 'Carte', cpt: 'CPT-BANQUE', payer: 1 },
        { d: 2, sku: 2, q: 2, canal: 'Instagram', mode: 'Espèces', cpt: 'CPT-CAISSE', payer: 1 },
        { d: 0, sku: 5, q: 1, canal: 'Boutique', mode: 'Espèces', cpt: 'CPT-CAISSE', payer: 1 },
        { d: 0, sku: 0, q: 1, canal: 'WhatsApp', statut: 'Confirmée', client: 2 }
      ];
      ventes.forEach(function (s) {
        p = p.then(function () {
          var v = store.rows('Variantes')[s.sku];
          var cli = s.client ? store.rows('Clients')[s.client - 1].id : '';
          return step(function (db) {
            var total = v.prix_vente * s.q;
            return L.ventes.creer(db, { date: j(s.d), client_id: cli, canal: s.canal, statut: s.statut || 'Livrée',
              lignes: [{ variante_id: v.id, quantite: s.q, prix_unitaire: v.prix_vente }],
              paiement: s.payer ? { montant: u.round(total * s.payer, 0), compte_id: s.cpt, mode: s.mode } : null });
          });
        });
      });
      // Dépenses (une payée, une à payer) et un retour avec avoir
      p = p.then(function () {
        return step(function (db) { return L.depenses.creer(db, { date: j(10), categorie: 'Loyer', description: 'Loyer de la boutique', montant: 50000,
          paiement: { montant: 50000, compte_id: 'CPT-BANQUE', mode: 'Virement' } }); });
      }).then(function () {
        return step(function (db) { return L.depenses.creer(db, { date: j(3), categorie: 'Électricité / eau', description: 'Facture électricité', montant: 12000 }); });
      }).then(function () {
        var vte = store.rows('Ventes').filter(function (v) { return v.statut === 'Livrée' && v.statut_paiement === 'Payé'; })[0];
        var l = store.rows('VentesLignes').filter(function (x) { return x.vente_id === vte.id; })[0];
        return step(function (db) { return L.retours.creer(db, { vente_id: vte.id, date: j(1), type: 'Avoir', motif: 'Taille ne convient pas',
          lignes: [{ vente_ligne_id: l.id, quantite: 1, revendable: true }] }); });
      });
      return p.then(function () { GC.app.reload(); });
    }
  };
})();
