/*
 * Créances (ce que les clients doivent) et Dettes (ce que la boutique doit : fournisseurs + dépenses impayées),
 * avec ancienneté (0-30, 31-60, 61-90, +90 jours), regroupement par tiers et paiement direct.
 */
(function () {
  var u = GC.u, ui = GC.ui, store = GC.store;
  var TRANCHES = [['0-30 j', 0, 30], ['31-60 j', 31, 60], ['61-90 j', 61, 90], ['+ 90 j', 91, 1e9]];

  function age(d) { return Math.max(0, Math.round((u.parseDate(u.today()) - u.parseDate(d)) / 86400000)); }
  function tranche(j) { for (var i = 0; i < TRANCHES.length; i++) if (j >= TRANCHES[i][1] && j <= TRANCHES[i][2]) return i; return 3; }

  function vue(main, items, opts) {
    // Synthèse par ancienneté
    var parT = [0, 0, 0, 0];
    items.forEach(function (it) { parT[tranche(it.age)] += it.reste; });
    var total = u.sum(items, function (it) { return it.reste; });
    main.appendChild(ui.el('<div class="kpis">' +
      '<div class="kpi"><div class="k-label">' + u.esc(opts.titreTotal) + '</div><div class="k-value">' + u.money(total) + '</div><div class="k-sub">' + items.length + ' pièce(s)</div></div>' +
      TRANCHES.map(function (t, i) {
        return '<div class="kpi' + (i >= 2 && parT[i] > 0 ? ' bad' : '') + '"><div class="k-label">Ancienneté ' + t[0] + '</div><div class="k-value">' + u.money(parT[i]) + '</div></div>';
      }).join('') + '</div>'));

    // Par tiers
    var parTiers = {};
    items.forEach(function (it) { var a = parTiers[it.tiers] || (parTiers[it.tiers] = { label: it.tiers, value: 0, n: 0 }); a.value += it.reste; a.n++; });
    var top = Object.keys(parTiers).map(function (k) { var a = parTiers[k]; a.value = u.round(a.value, 2); a.sub = a.n + ' pièce(s)'; return a; }).sort(function (a, b) { return b.value - a.value; }).slice(0, 10);
    var c1 = ui.el('<div class="card"><h3>' + u.esc(opts.titreTiers) + '</h3></div>');
    c1.appendChild(GC.charts.hbars(top, { empty: 'Rien à signaler.' }));
    main.appendChild(c1);

    var card = ui.el('<div class="card"><h3>Détail</h3></div>');
    card.appendChild(ui.table([
      { label: 'Réf.', get: function (it) { return it.ref; }, html: function (it) { return it.lien ? '<a href="' + it.lien + '">' + u.esc(it.ref) + '</a>' : u.esc(it.ref); } },
      { label: 'Nature', get: function (it) { return it.nature; } },
      { label: opts.labelTiers, get: function (it) { return it.tiers; } },
      { label: 'Date', get: function (it) { return u.frDate(it.date); }, sort: function (it) { return it.date; } },
      { label: 'Ancienneté', cls: 'num', get: function (it) { return it.age + ' j'; }, sort: function (it) { return it.age; } },
      { label: 'Total', cls: 'num', get: function (it) { return u.money(it.total); } },
      { label: 'Reste dû', cls: 'num', get: function (it) { return u.money(it.reste); }, sort: function (it) { return it.reste; } },
      { label: '', html: function (it) { return '<button class="btn sm primary" data-pay="' + u.esc(it.type + '|' + it.id) + '">' + opts.bouton + '</button>'; } }
    ], items.sort(function (a, b) { return b.age - a.age; }), {
      empty: opts.vide,
      afterDraw: function (h) { ui.$$('[data-pay]', h).forEach(function (b) { b.onclick = function () { var p = b.dataset.pay.split('|'); GC.modules.paiements.formulaire(p[0], p[1]); }; }); }
    }));
    main.appendChild(card);
  }

  GC.modules.creances = {
    render: function (main) {
      var items = store.rows('Ventes').filter(function (v) { return v.statut !== 'Brouillon' && v.statut !== 'Annulée' && Number(v.reste_du) > 0.004; }).map(function (v) {
        return { type: 'Vente', id: v.id, ref: v.ref, nature: 'Vente ' + v.statut.toLowerCase(), tiers: GC.nomTiers('Clients', v.client_id, 'Client comptant'),
          date: v.date_livraison || v.date, age: age(v.date_livraison || v.date), total: Number(v.total), reste: Number(v.reste_du), lien: '#/ventes/' + v.id };
      });
      vue(main, items, { titreTotal: 'Total des créances clients', titreTiers: 'Clients qui doivent le plus', labelTiers: 'Client', bouton: 'Encaisser',
        vide: 'Aucune créance : tous les clients sont à jour. 👍' });
      var av = GC.logic.paiements.avoirsOuverts(store.data);
      if (av.length) main.appendChild(ui.el('<div class="card"><h3>À noter</h3><p>La boutique doit aussi <b>' + u.money(u.sum(av, function (a) { return Number(a.solde); })) +
        '</b> en avoirs clients non utilisés (<a href="#/retours">voir les avoirs</a>).</p></div>'));
    }
  };

  GC.modules.dettes = {
    render: function (main) {
      var items = store.rows('Achats').filter(function (a) { return a.statut !== 'Annulé' && Number(a.reste_du) > 0.004; }).map(function (a) {
        return { type: 'Achat', id: a.id, ref: a.ref, nature: 'Achat (' + a.statut.toLowerCase() + ')', tiers: GC.nomTiers('Fournisseurs', a.fournisseur_id),
          date: a.date, age: age(a.date), total: Number(a.total), reste: Number(a.reste_du), lien: '#/achats/' + a.id };
      }).concat(store.rows('Depenses').filter(function (d) { return d.statut !== 'Annulée' && Number(d.reste_du) > 0.004; }).map(function (d) {
        return { type: 'Dépense', id: d.id, ref: d.ref, nature: 'Dépense : ' + d.categorie, tiers: d.fournisseur_id ? GC.nomTiers('Fournisseurs', d.fournisseur_id) : d.description,
          date: d.date, age: age(d.date), total: Number(d.total), reste: Number(d.reste_du), lien: '#/depenses' };
      }));
      vue(main, items, { titreTotal: 'Total des dettes', titreTiers: 'À qui la boutique doit le plus', labelTiers: 'Fournisseur / bénéficiaire', bouton: 'Payer',
        vide: 'Aucune dette : tout est payé. 👍' });
    }
  };
})();
