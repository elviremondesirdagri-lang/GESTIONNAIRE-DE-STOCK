/* Tableau de bord : indicateurs filtrés par période, graphiques et alertes. */
(function () {
  var u = GC.u, ui = GC.ui, D = GC.logic.dashboard, store = GC.store;
  var etat = { periode: 'mois', from: '', to: '' };

  function kpi(label, value, sub, cls, href) {
    return '<div class="kpi ' + (cls || '') + (href ? ' clickable" data-href="' + href : '') + '"><div class="k-label">' + u.esc(label) + '</div><div class="k-value">' + value + '</div>' +
      (sub ? '<div class="k-sub">' + sub + '</div>' : '') + '</div>';
  }

  function render(main) {
    var periodes = [['jour', "Aujourd'hui"], ['7j', '7 jours'], ['30j', '30 jours'], ['mois', 'Ce mois'], ['mois_prec', 'Mois précédent'], ['annee', 'Cette année'], ['perso', 'Personnalisée']];
    var bar = ui.el('<div class="periods">' + periodes.map(function (p) {
      return '<button class="btn sm ' + (etat.periode === p[0] ? 'on' : '') + '" data-p="' + p[0] + '">' + (etat.periode === p[0] ? '✓ ' : '') + p[1] + '</button>';
    }).join('') + (etat.periode === 'perso' ? ' <input type="date" data-d="from" value="' + etat.from + '" aria-label="Du"> <input type="date" data-d="to" value="' + etat.to + '" aria-label="Au">' : '') + '</div>');
    main.appendChild(bar);
    ui.$$('[data-p]', bar).forEach(function (b) {
      b.onclick = function () {
        etat.periode = b.dataset.p;
        if (etat.periode === 'perso' && !etat.from) { etat.from = u.today().slice(0, 8) + '01'; etat.to = u.today(); }
        GC.app.refresh();
      };
    });
    ui.$$('[data-d]', bar).forEach(function (i) { i.onchange = function () { etat[i.dataset.d] = i.value; GC.app.refresh(); }; });

    var per = u.periode(etat.periode, etat);
    if (per.from > per.to) { main.appendChild(ui.el('<p class="muted">La date de début est après la date de fin.</p>')); return; }
    var k = D.calculer(store.data, per.from, per.to);
    var vide = !store.rows('Produits').length;
    if (vide) {
      main.appendChild(ui.el('<div class="card"><h3>Bienvenue 👋</h3><p>Pour commencer : 1) créez vos <a href="#/categories">catégories</a> et vos <a href="#/produits">produits</a> ; ' +
        '2) ajoutez vos <a href="#/fournisseurs">fournisseurs</a> et enregistrez un <a href="#/achats">achat</a> (ou saisissez un stock initial) ; 3) enregistrez vos <a href="#/ventes">ventes</a>.</p>' +
        (GC.config.mode() === 'demo' ? '<p class="muted">Vous êtes en mode démo : les données restent dans ce navigateur. Passez en mode connecté (Supabase) dans <a href="#/parametres">Paramètres</a>.</p>' : '') + '</div>'));
    }

    main.appendChild(ui.el('<div class="kpis">' +
      kpi("CA du jour", u.money(k.caJour)) +
      kpi('CA du mois', u.money(k.caMois)) +
      kpi('CA net — ' + per.label, u.money(k.ca), k.nbVentes + ' vente(s) livrée(s)' + (k.retours ? ' · retours − ' + u.money(k.retours) : '')) +
      kpi('Panier moyen', u.money(k.panierMoyen)) +
      kpi('Marge brute', u.money(k.marge), 'Taux : ' + u.pct(k.tauxMarge) + ' · CMV ' + u.money(k.cmv), k.marge < 0 ? 'bad' : '') +
      kpi('Dépenses', u.money(k.depenses), per.label, '', '#/depenses') +
      kpi('Résultat', u.money(k.resultat), 'marge − dépenses', k.resultat < 0 ? 'bad' : 'good', '#/rapports') +
      kpi('Encaissements', u.money(k.encaisse), 'décaissements ' + u.money(k.decaisse)) +
      '</div>'));
    main.appendChild(ui.el('<div class="kpis">' +
      kpi('Trésorerie (tous comptes)', u.money(k.tresorerie), 'à ce jour', k.tresorerie < 0 ? 'bad' : '', '#/paiements') +
      kpi('Créances clients', u.money(k.creances), 'reste à encaisser' + (k.avoirs ? ' · avoirs dus ' + u.money(k.avoirs) : ''), '', '#/creances') +
      kpi('Dettes', u.money(k.dettes), 'fournisseurs ' + u.money(k.dettesAchats) + ' · dépenses ' + u.money(k.dettesDepenses), '', '#/dettes') +
      kpi('Valeur du stock', u.money(k.valeurStock), 'au coût moyen', '', '#/stocks') +
      kpi('Ruptures', String(k.ruptures), k.stockBas + ' en stock bas', k.ruptures ? 'bad' : 'good', '#/stocks') +
      kpi('Commandes en cours', String(k.commandesEnCours), 'confirmées non livrées', '', '#/ventes') +
      (function () {
        var an = GC.logic.anomalies.detecter(store.data);
        var crit = an.filter(function (a) { return a.gravite === 'critique'; }).length;
        return kpi('Anomalies', String(an.length), crit ? crit + ' critique(s)' : 'à vérifier', crit ? 'bad' : an.length ? '' : 'good', '#/rapports');
      })() +
      '</div>'));
    ui.$$('.kpi[data-href]', main).forEach(function (el) { el.onclick = function () { GC.app.go(el.dataset.href); }; });

    var c1 = ui.el('<div class="card"><h3>Évolution du chiffre d\'affaires livré (brut, avant retours) — ' + u.esc(per.label) + '</h3></div>');
    c1.appendChild(GC.charts.columns(k.serie, { title: 'Évolution du CA', valueLabel: 'CA livré' }));
    main.appendChild(c1);

    var cols = ui.el('<div class="cols"></div>');
    var c2 = ui.el('<div class="card"><h3>Top produits (CA livré)</h3></div>');
    c2.appendChild(GC.charts.hbars(k.top.map(function (t) { return { label: t.nom, value: u.round(t.ca, 2), sub: u.qty(t.quantite) + ' vendu(s) · marge ' + u.money(t.marge) }; })));
    var c3 = ui.el('<div class="card"><h3>Ventes par canal (CA livré)</h3></div>');
    c3.appendChild(GC.charts.hbars(k.parCanal));
    var c4 = ui.el('<div class="card"><h3>Encaissements par mode de paiement</h3></div>');
    c4.appendChild(GC.charts.hbars(k.parMode));
    var c5 = ui.el('<div class="card"><h3>Alertes de stock</h3></div>');
    if (!k.alertes.length) c5.appendChild(ui.el('<p class="muted">✓ Aucune rupture ni stock bas.</p>'));
    else c5.appendChild(ui.el('<div>' + k.alertes.slice(0, 10).map(function (a) {
      return '<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid #f0f1f3"><span>' + u.esc(a.libelle) + '</span><span>' +
        u.qty(GC.logic.stock.disponible(a.variante)) + ' ' + ui.statutBadge(a.etat.label) + '</span></div>';
    }).join('') + (k.alertes.length > 10 ? '<p><a href="#/stocks">Voir les ' + k.alertes.length + ' alertes</a></p>' : '') + '</div>'));
    [c2, c3, c4, c5].forEach(function (c) { cols.appendChild(c); });
    main.appendChild(cols);
  }

  GC.modules.dashboard = { render: render };
})();
