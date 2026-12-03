/*
 * Indicateurs du tableau de bord (calculs purs).
 * Convention : le chiffre d'affaires (CA) et la marge sont comptés à la LIVRAISON (date_livraison),
 * car c'est là que la marchandise sort du stock et que le coût (CMV) est connu.
 * CA = total facturé (après remises, frais facturés inclus) − retours de la période.
 * Marge brute = CA net − (CMV − coût des articles retournés remis en stock). Résultat = marge brute − dépenses.
 * Trésorerie, créances et dettes sont des soldes à date (non filtrés par période).
 */
(function (D) {
  var u = GC.u, S = GC.logic.stock, P = GC.logic.paiements;

  D.ventesLivrees = function (db, from, to) {
    return (db.Ventes || []).filter(function (v) { return v.statut === 'Livrée' && u.inRange(v.date_livraison, from, to); });
  };

  /** CA net = ventes livrées − retours de la période. */
  D.caNet = function (db, from, to) {
    return u.round(u.sum(D.ventesLivrees(db, from, to), function (v) { return Number(v.total) || 0; }) -
      u.sum((db.Retours || []).filter(function (r) { return u.inRange(r.date, from, to); }), function (r) { return Number(r.montant) || 0; }), 2);
  };

  D.calculer = function (db, from, to) {
    var today = u.today(), moisDeb = today.slice(0, 8) + '01';
    var livP = D.ventesLivrees(db, from, to);
    var ca = u.sum(livP, function (v) { return Number(v.total) || 0; });
    var cmv = u.sum(livP, function (v) { return Number(v.cmv) || 0; });
    var nb = livP.length;

    var ventesOuvertes = (db.Ventes || []).filter(function (v) { return v.statut !== 'Brouillon' && v.statut !== 'Annulée'; });
    var creances = u.sum(ventesOuvertes, function (v) { return Math.max(0, Number(v.reste_du) || 0); });
    var dettesAchats = u.sum((db.Achats || []).filter(function (a) { return a.statut !== 'Annulé'; }), function (a) { return Math.max(0, Number(a.reste_du) || 0); });
    var dettesDep = u.sum((db.Depenses || []).filter(function (d) { return d.statut !== 'Annulée'; }), function (d) { return Math.max(0, Number(d.reste_du) || 0); });
    var tresorerie = u.sum((db.Comptes || []).filter(function (c) { return c.actif !== false; }), function (c) { return P.soldeCompte(db, c); });
    var avoirs = u.sum((db.Avoirs || []).filter(function (a) { return a.statut === 'Ouvert'; }), function (a) { return Number(a.solde) || 0; });

    // Retours de la période (à leur date) : diminuent le CA ; le coût des articles remis en stock diminue le CMV
    var retoursP = (db.Retours || []).filter(function (r) { return u.inRange(r.date, from, to); });
    var retCa = u.sum(retoursP, function (r) { return Number(r.montant) || 0; });
    var retCout = u.sum(retoursP, function (r) { return Number(r.cout_retour) || 0; });
    var depenses = u.sum(GC.logic.depenses ? GC.logic.depenses.periode(db, from, to) : [], function (d) { return Number(d.total) || 0; });

    // Mouvements d'argent réels (hors avoirs, qui ne touchent aucun compte)
    var paiementsP = (db.Paiements || []).filter(function (p) { return p.statut !== 'Annulé' && p.compte_id && u.inRange(p.date, from, to); });
    var encaisse = u.sum(paiementsP.filter(function (p) { return p.sens === 'Entrée'; }), function (p) { return Number(p.montant) || 0; });
    var decaisse = u.sum(paiementsP.filter(function (p) { return p.sens === 'Sortie'; }), function (p) { return Number(p.montant) || 0; });

    // Commandes en cours (confirmées non livrées)
    var enCours = (db.Ventes || []).filter(function (v) { return GC.logic.ventes.estReserve(v.statut); });

    // Top produits (quantités livrées sur la période)
    var livIds = {};
    livP.forEach(function (v) { livIds[v.id] = 1; });
    var prodAgg = {};
    var variantes = u.byId(db.Variantes);
    var produits = u.byId(db.Produits);
    (db.VentesLignes || []).forEach(function (l) {
      if (!livIds[l.vente_id] || l.actif === false) return;
      var v = variantes[l.variante_id];
      var pid = v ? v.produit_id : l.variante_id;
      var a = prodAgg[pid] || (prodAgg[pid] = { nom: produits[pid] ? produits[pid].nom : l.designation, quantite: 0, ca: 0, marge: 0 });
      a.quantite += Number(l.quantite) || 0;
      a.ca += Number(l.total_ligne) || 0;
      a.marge += (Number(l.total_ligne) || 0) - (Number(l.cout_total) || 0);
    });
    var top = Object.keys(prodAgg).map(function (k) { return prodAgg[k]; }).sort(function (a, b) { return b.ca - a.ca; }).slice(0, 8);

    // Évolution journalière (CA livré)
    var parJour = {};
    livP.forEach(function (v) { var k = String(v.date_livraison).slice(0, 10); parJour[k] = (parJour[k] || 0) + (Number(v.total) || 0); });
    var serie = [];
    if (from && to) {
      var nbJours = Math.round((u.parseDate(to) - u.parseDate(from)) / 86400000) + 1;
      if (nbJours <= 92) {
        for (var d = from; d <= to; d = u.addDays(d, 1)) serie.push({ x: d, y: u.round(parJour[d] || 0, 2) });
      } else { // regroupement par mois
        var parMois = {};
        Object.keys(parJour).forEach(function (k) { parMois[k.slice(0, 7)] = (parMois[k.slice(0, 7)] || 0) + parJour[k]; });
        for (var m = from.slice(0, 7); m <= to.slice(0, 7); m = u.addDays(m + '-01', 32).slice(0, 7)) serie.push({ x: m, y: u.round(parMois[m] || 0, 2) });
      }
    } else {
      Object.keys(parJour).sort().forEach(function (k) { serie.push({ x: k, y: u.round(parJour[k], 2) }); });
    }

    // Ventes par canal (CA livré) et encaissements par mode de paiement
    var canal = {};
    livP.forEach(function (v) { canal[v.canal || 'Non précisé'] = (canal[v.canal || 'Non précisé'] || 0) + (Number(v.total) || 0); });
    var mode = {};
    paiementsP.filter(function (p) { return p.sens === 'Entrée'; }).forEach(function (p) { mode[p.mode || 'Autre'] = (mode[p.mode || 'Autre'] || 0) + (Number(p.montant) || 0); });
    var toList = function (o) { return Object.keys(o).map(function (k) { return { label: k, value: u.round(o[k], 2) }; }).sort(function (a, b) { return b.value - a.value; }); };

    var alertes = S.alertes(db);
    return {
      caJour: D.caNet(db, today, today),
      caMois: D.caNet(db, moisDeb, today),
      caBrut: u.round(ca, 2), retours: u.round(retCa, 2), coutRetours: u.round(retCout, 2),
      ca: u.round(ca - retCa, 2), cmv: u.round(cmv - retCout, 2), marge: u.round((ca - retCa) - (cmv - retCout), 2),
      tauxMarge: ca - retCa > 0 ? ((ca - retCa) - (cmv - retCout)) / (ca - retCa) : 0,
      nbVentes: nb, panierMoyen: nb ? u.round(ca / nb, 2) : 0,
      depenses: u.round(depenses, 2),
      resultat: u.round((ca - retCa) - (cmv - retCout) - depenses, 2),
      encaisse: u.round(encaisse, 2), decaisse: u.round(decaisse, 2),
      tresorerie: u.round(tresorerie, 2), creances: u.round(creances, 2),
      dettes: u.round(dettesAchats + dettesDep, 2), dettesAchats: u.round(dettesAchats, 2), dettesDepenses: u.round(dettesDep, 2),
      avoirs: u.round(avoirs, 2),
      valeurStock: S.valeurStock(db),
      ruptures: alertes.filter(function (a) { return a.etat.code === 'rupture'; }).length,
      stockBas: alertes.filter(function (a) { return a.etat.code === 'alerte'; }).length,
      alertes: alertes,
      commandesEnCours: enCours.length,
      top: top, serie: serie, parCanal: toList(canal), parMode: toList(mode)
    };
  };
})(GC.logic.dashboard = GC.logic.dashboard || {});
