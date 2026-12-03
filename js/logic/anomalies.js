/*
 * Détection d'anomalies : situations incohérentes ou à risque, à vérifier par le commerçant.
 * Chaque anomalie : { gravite: 'critique'|'attention', type, element, message, lien }.
 */
(function (A) {
  var u = GC.u, S = GC.logic.stock, P = GC.logic.paiements;

  function param(db, k, def) {
    var p = (db.Parametres || []).filter(function (r) { return r.id === k; })[0];
    return p && String(p.valeur).trim() !== '' ? u.num(p.valeur) : def;
  }
  function jours(d) { return d ? Math.round((u.parseDate(u.today()) - u.parseDate(d)) / 86400000) : 0; }

  A.detecter = function (db) {
    var out = [];
    var add = function (g, type, element, message, lien) { out.push({ gravite: g, type: type, element: element, message: message, lien: lien || '' }); };
    var produits = u.byId(db.Produits);
    var delaiC = param(db, 'delai_creance_jours', 30), delaiR = param(db, 'delai_reception_jours', 15), seuil = param(db, 'seuil_ecart_inventaire', 50000);

    (db.Variantes || []).forEach(function (v) {
      var lib = S.libelle(v, produits);
      if (Number(v.stock_physique) < 0) add('critique', 'Stock négatif', lib, 'Stock physique ' + u.qty(v.stock_physique) + ' : faites un comptage et un ajustement.', '#/stocks');
      else if (Number(v.stock_reserve) > Number(v.stock_physique)) add('critique', 'Réservé > physique', lib, 'Réservé ' + u.qty(v.stock_reserve) + ' pour ' + u.qty(v.stock_physique) + ' en stock.', '#/stocks');
    });

    (db.Ventes || []).forEach(function (v) {
      var lien = '#/ventes/' + v.id;
      if (v.statut === 'Annulée' || v.statut === 'Brouillon') return;
      if (Number(v.reste_du) < -0.005) add('critique', 'Trop-perçu', v.ref, 'Le client a payé ' + u.money(-v.reste_du) + ' de trop : remboursez-le ou faites un avoir.', lien);
      if (v.statut === 'Livrée') {
        var j = jours(v.date_livraison || v.date);
        if (Number(v.reste_du) > 0.005 && j > delaiC) add('attention', 'Créance en retard', v.ref + ' — ' + GC.nomTiersDb(db, 'Clients', v.client_id, 'Client comptant'), u.money(v.reste_du) + ' impayé depuis ' + j + ' jours.', lien);
        if (Number(v.marge) < -0.005) add('attention', 'Vente à perte', v.ref, 'Marge ' + u.money(v.marge) + '.', lien);
      }
    });

    (db.VentesLignes || []).forEach(function (l) {
      if (l.actif === false || !(Number(l.cout_total) > 0)) return;
      if (Number(l.total_ligne) < Number(l.cout_total) - 0.005) {
        var v = (db.Ventes || []).filter(function (x) { return x.id === l.vente_id; })[0];
        if (v && v.statut === 'Livrée') add('attention', 'Prix sous le coût', (v.ref || '') + ' — ' + l.designation, 'Vendu ' + u.money(l.total_ligne) + ' pour un coût de ' + u.money(l.cout_total) + '.', '#/ventes/' + v.id);
      }
    });

    (db.Achats || []).forEach(function (a) {
      if ((a.statut === 'Commandé' || a.statut === 'Partiellement reçu') && jours(a.date) > delaiR) {
        add('attention', 'Achat non reçu', a.ref + ' — ' + GC.nomTiersDb(db, 'Fournisseurs', a.fournisseur_id, ''), 'Commandé il y a ' + jours(a.date) + ' jours.', '#/achats/' + a.id);
      }
      if (a.statut !== 'Annulé' && Number(a.reste_du) < -0.005) add('critique', 'Fournisseur trop payé', a.ref, 'Payé ' + u.money(-a.reste_du) + ' de plus que dû.', '#/achats/' + a.id);
    });

    (db.Comptes || []).forEach(function (c) {
      if (c.actif === false) return;
      var s = P.soldeCompte(db, c);
      if (s < -0.005) add('critique', 'Solde négatif', c.nom, 'Solde ' + u.money(s) + ' : un encaissement manque ou une sortie est en trop.', '#/paiements');
    });

    var vus = {};
    (db.Depenses || []).forEach(function (d) {
      if (d.statut === 'Annulée') return;
      var k = d.date + '|' + d.categorie + '|' + Number(d.total);
      if (vus[k]) add('attention', 'Dépense en double ?', d.ref + ' / ' + vus[k], 'Même date, catégorie et montant (' + u.money(d.total) + ').', '#/depenses');
      else vus[k] = d.ref;
    });

    (db.Inventaires || []).forEach(function (i) {
      if (i.statut === 'Validé' && Math.abs(Number(i.ecart_valeur)) > seuil) {
        add('attention', 'Écart d\'inventaire important', i.ref, 'Écart de ' + u.money(i.ecart_valeur) + ' (seuil ' + u.money(seuil) + ').', '#/inventaire/' + i.id);
      }
    });
    return out.sort(function (a, b) { return (a.gravite === 'critique' ? 0 : 1) - (b.gravite === 'critique' ? 0 : 1); });
  };

  GC.nomTiersDb = function (db, table, id, defaut) {
    var t = (db[table] || []).filter(function (x) { return x.id === id; })[0];
    return t ? t.nom : (defaut === undefined ? '—' : defaut);
  };
})(GC.logic.anomalies = GC.logic.anomalies || {});
