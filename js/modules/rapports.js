/* Module Rapports : rapports périodiques (export CSV / impression) et anomalies détectées. */
(function () {
  var u = GC.u, ui = GC.ui, R = GC.logic.rapports, store = GC.store;
  var vue = { onglet: 'rapports', rapport: 'synthese', periode: 'mois', from: '', to: '' };

  function render(main) {
    var nbAno = GC.logic.anomalies.detecter(store.data).length;
    var tabs = ui.el('<div class="toolbar">' + [['rapports', 'Rapports'], ['anomalies', 'Anomalies (' + nbAno + ')']].map(function (t) {
      return '<button class="btn ' + (vue.onglet === t[0] ? 'primary' : '') + '" data-t="' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '</div>');
    main.appendChild(tabs);
    ui.$$('[data-t]', tabs).forEach(function (b) { b.onclick = function () { vue.onglet = b.dataset.t; GC.app.refresh(); }; });
    if (vue.onglet === 'anomalies') return anomalies(main);
    rapports(main);
  }

  function rapports(main) {
    var bar = ui.el('<div class="toolbar"><select data-f="rapport" aria-label="Rapport">' + ui.options(R.LISTE.map(function (r) { return { value: r.id, label: r.label }; }), vue.rapport) + '</select>' +
      '<select data-f="periode" aria-label="Période">' + ui.options([{ value: 'jour', label: "Aujourd'hui" }, { value: '7j', label: '7 jours' }, { value: 'mois', label: 'Ce mois' },
        { value: 'mois_prec', label: 'Mois précédent' }, { value: 'annee', label: 'Cette année' }, { value: 'tout', label: 'Depuis le début' }, { value: 'perso', label: 'Personnalisée' }], vue.periode) + '</select>' +
      (vue.periode === 'perso' ? '<input type="date" data-d="from" value="' + vue.from + '" aria-label="Du"><input type="date" data-d="to" value="' + vue.to + '" aria-label="Au">' : '') +
      '<span class="grow"></span><button class="btn" data-csv>⬇ Export CSV (Excel)</button><button class="btn" data-print>Imprimer</button></div>');
    main.appendChild(bar);
    ui.$$('select', bar).forEach(function (s) {
      s.onchange = function () {
        vue[s.dataset.f] = s.value;
        if (vue.periode === 'perso' && !vue.from) { vue.from = u.today().slice(0, 8) + '01'; vue.to = u.today(); }
        GC.app.refresh();
      };
    });
    ui.$$('[data-d]', bar).forEach(function (i) { i.onchange = function () { vue[i.dataset.d] = i.value; GC.app.refresh(); }; });

    var per = u.periode(vue.periode, vue);
    var rep = R.generer(vue.rapport, store.data, per.from, per.to);
    var periodeTxt = vue.rapport === 'stock' ? 'à ce jour' : (per.from ? 'du ' + u.frDate(per.from) + ' au ' + u.frDate(per.to) : 'depuis le début');
    var card = ui.el('<div class="card"><h3>' + u.esc(rep.titre) + ' — ' + u.esc(periodeTxt) + '</h3><p class="muted">' + u.esc(store.params.nom_boutique || '') + ' · édité le ' + u.frDate(u.today()) + '</p></div>');
    var html = '<div class="table-wrap"><table class="tbl"><thead><tr>' + rep.colonnes.map(function (c) {
      return '<th class="' + (c.type === 'text' || c.type === 'date' ? '' : 'num') + '">' + u.esc(c.label) + '</th>';
    }).join('') + '</tr></thead><tbody>';
    if (!rep.lignes.length) html += '<tr><td class="empty" colspan="' + rep.colonnes.length + '">Aucune donnée sur la période.</td></tr>';
    rep.lignes.forEach(function (l) {
      html += '<tr' + (l.fort ? ' style="font-weight:600;background:#f7faff"' : '') + '>' + rep.colonnes.map(function (c) {
        var type = l.type && c.type === 'money' ? l.type : c.type;
        return '<td class="' + (type === 'text' || type === 'date' ? '' : 'num') + '">' + u.esc(R.format(l[c.key], type)) + '</td>';
      }).join('') + '</tr>';
    });
    if (rep.totaux && rep.lignes.length) {
      html += '<tr style="font-weight:700;border-top:2px solid var(--line)">' + rep.colonnes.map(function (c, i) {
        return '<td class="' + (i ? 'num' : '') + '">' + (i === 0 ? 'TOTAL' : rep.totaux[c.key] !== undefined ? u.esc(R.format(rep.totaux[c.key], c.type)) : '') + '</td>';
      }).join('') + '</tr>';
    }
    card.appendChild(ui.el(html + '</tbody></table></div>'));
    main.appendChild(card);

    ui.$('[data-print]', bar).onclick = function () { window.print(); };
    ui.$('[data-csv]', bar).onclick = function () {
      var blob = new Blob([R.csv(rep)], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = u.slug(rep.titre).toLowerCase() + '_' + (per.from || 'debut') + '_' + (per.to || u.today()) + '.csv';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    };
  }

  function anomalies(main) {
    var list = GC.logic.anomalies.detecter(store.data);
    var card = ui.el('<div class="card"><h3>' + (list.length ? list.length + ' anomalie(s) détectée(s)' : '✓ Aucune anomalie détectée') + '</h3>' +
      '<p class="muted">Contrôles : stock négatif ou incohérent, trop-perçus, créances en retard, ventes à perte ou sous le coût, achats non reçus, ' +
      'soldes de compte négatifs, dépenses en double, gros écarts d\'inventaire. Délais et seuils réglables dans Paramètres.</p></div>');
    card.appendChild(ui.table([
      { label: 'Gravité', get: function (a) { return a.gravite; }, html: function (a) { return a.gravite === 'critique' ? ui.badge('Critique', 'bad') : ui.badge('À vérifier', 'warn'); } },
      { label: 'Type', get: function (a) { return a.type; } },
      { label: 'Élément', get: function (a) { return a.element; }, html: function (a) { return a.lien ? '<a href="' + u.esc(a.lien) + '">' + u.esc(a.element) + '</a>' : u.esc(a.element); } },
      { label: 'Détail', get: function (a) { return a.message; } }
    ], list, { empty: 'Tout est en ordre.' }));
    main.appendChild(card);
  }

  GC.modules.rapports = { render: render };
})();
