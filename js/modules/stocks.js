/* Module Stocks : état par variante, alertes rupture / minimum, historique des mouvements, ajustement tracé. */
(function () {
  var u = GC.u, ui = GC.ui, S = GC.logic.stock, store = GC.store;
  var vue = { onglet: 'etat', etat: '', variante: '', periode: '30j' };

  function render(main, param) {
    if (param) { vue.onglet = 'mouvements'; vue.variante = param; }
    var tabs = ui.el('<div class="toolbar">' + [['etat', 'État des stocks'], ['alertes', 'Alertes'], ['mouvements', 'Historique des mouvements']].map(function (t) {
      return '<button class="btn ' + (vue.onglet === t[0] ? 'primary' : '') + '" data-t="' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '</div>');
    main.appendChild(tabs);
    ui.$$('[data-t]', tabs).forEach(function (b) { b.onclick = function () { vue.onglet = b.dataset.t; if (location.hash !== '#/stocks') location.hash = '#/stocks'; else GC.app.refresh(); }; });
    if (vue.onglet === 'mouvements') mouvements(main);
    else etat(main, vue.onglet === 'alertes');
  }

  function etat(main, alertesSeules) {
    var produits = u.byId(store.rows('Produits'));
    var rows = store.rows('Variantes').filter(function (v) {
      var p = produits[v.produit_id];
      if (alertesSeules) return v.actif !== false && p && p.actif !== false && S.etat(v).code !== 'ok';
      return !vue.etat || S.etat(v).code === vue.etat;
    });
    var total = S.valeurStock(store.data);
    if (!alertesSeules) {
      var bar = ui.el('<div class="toolbar"><span class="grow">Valeur du stock (au coût moyen) : <b>' + u.money(total) + '</b></span>' +
        '<select aria-label="Filtrer">' + ui.options([{ value: 'rupture', label: 'Ruptures' }, { value: 'alerte', label: 'Stock bas' }, { value: 'ok', label: 'OK' }], vue.etat, 'Tous les états') + '</select></div>');
      ui.$('select', bar).onchange = function (e) { vue.etat = e.target.value; GC.app.refresh(); };
      main.appendChild(bar);
    }
    var card = ui.el('<div class="card">' + (alertesSeules ? '<h3>Produits en rupture ou sous le stock minimum</h3>' : '') + '</div>');
    card.appendChild(ui.table([
      { label: 'Produit / variante', get: function (v) { return S.libelle(v, produits); } },
      { label: 'SKU', get: function (v) { return v.sku; } },
      { label: 'Physique', cls: 'num', get: function (v) { return u.qty(v.stock_physique); }, sort: function (v) { return Number(v.stock_physique); } },
      { label: 'Réservé', cls: 'num', get: function (v) { return u.qty(v.stock_reserve); }, sort: function (v) { return Number(v.stock_reserve); } },
      { label: 'Disponible', cls: 'num', get: function (v) { return u.qty(S.disponible(v)); }, sort: S.disponible },
      { label: 'Minimum', cls: 'num', get: function (v) { return u.qty(v.stock_min); } },
      { label: 'Coût moyen', cls: 'num', get: function (v) { return u.money(v.cout_moyen, { dec: 2 }); } },
      { label: 'Valeur', cls: 'num', get: function (v) { return u.money(Math.max(0, v.stock_physique) * v.cout_moyen); }, sort: function (v) { return v.stock_physique * v.cout_moyen; } },
      { label: 'État', get: function (v) { return S.etat(v).label; }, html: function (v) { return v.actif === false ? ui.badge('Désactivée', 'muted') : ui.statutBadge(S.etat(v).label); } },
      { label: '', html: function (v) { return '<button class="btn sm" data-adj="' + u.esc(v.id) + '">Ajuster</button> <a class="btn sm" href="#/stocks/' + u.esc(v.id) + '">Historique</a>'; } }
    ], rows, {
      empty: alertesSeules ? 'Aucune alerte : tous les stocks sont au-dessus du minimum.' : 'Aucune variante.',
      afterDraw: function (h) { ui.$$('[data-adj]', h).forEach(function (b) { b.onclick = function () { ajuster(store.get('Variantes', b.dataset.adj)); }; }); }
    }));
    main.appendChild(card);
  }

  function ajuster(v) {
    var idem = u.uid('form');
    var produits = u.byId(store.rows('Produits'));
    var body = ui.el('<div><p><b>' + u.esc(S.libelle(v, produits)) + '</b> — stock physique actuel : <b>' + u.qty(v.stock_physique) + '</b> (réservé ' + u.qty(v.stock_reserve) + ')</p>' + ui.form([
      { name: 'qte', label: 'Nouvelle quantité physique comptée', type: 'number', min: 0, value: v.stock_physique, required: true },
      { name: 'motif', label: 'Motif', type: 'select', options: ['Casse', 'Perte / vol', 'Erreur de saisie', 'Péremption', 'Comptage', 'Don / échantillon', 'Autre'], required: true },
      { name: 'detail', label: 'Précision', type: 'textarea', cls: 'full' }
    ]) + '<p class="muted">Un mouvement « Ajustement » est créé et tracé ; le coût moyen n\'est pas modifié.</p></div>');
    ui.modal({
      title: 'Ajustement de stock', body: body,
      buttons: [{ label: 'Annuler', onClick: function (c) { c(); } }, { label: 'Valider l\'ajustement', cls: 'primary', onClick: function (close, btn) {
        var f = ui.values(body);
        btn.disabled = true;
        ui.run(function () { return S.ajuster(store.data, v.id, f.qte, f.motif + (f.detail ? ' — ' + f.detail : '')); }, 'Stock ajusté.', { idem: idem })
          .then(function (ok) { btn.disabled = false; if (ok) { close(); GC.app.refresh(); } });
      } }]
    });
  }

  function mouvements(main) {
    var produits = u.byId(store.rows('Produits'));
    var variantes = u.byId(store.rows('Variantes'));
    var bar = ui.el('<div class="toolbar"><select data-f="variante" aria-label="Variante" style="max-width:360px">' + ui.options(ui.varianteOptions(), vue.variante, 'Toutes les variantes') + '</select>' +
      '<select data-f="periode" aria-label="Période">' + ui.options([{ value: '7j', label: '7 jours' }, { value: '30j', label: '30 jours' }, { value: 'annee', label: 'Cette année' }, { value: 'tout', label: 'Tout' }], vue.periode) + '</select></div>');
    ui.$$('select', bar).forEach(function (s) { s.onchange = function () { vue[s.dataset.f] = s.value; if (location.hash !== '#/stocks') location.hash = '#/stocks'; else GC.app.refresh(); }; });
    main.appendChild(bar);
    var per = u.periode(vue.periode);
    var rows = store.rows('_Mouvements').filter(function (m) { return (!vue.variante || m.variante_id === vue.variante) && u.inRange(m.date, per.from, per.to); })
      .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    var refPiece = function (m) {
      var map = { 'Vente': ['Ventes', '#/ventes/'], 'Achat': ['Achats', '#/achats/'], 'Retour': ['Retours', '#/retours'], 'Inventaire': ['Inventaires', '#/inventaire/'] };
      var t = map[m.piece_type];
      var x = t ? store.get(t[0], m.piece_id) : null;
      if (!x) return u.esc(m.piece_type);
      var href = t[1].slice(-1) === '/' ? t[1] + u.esc(x.id) : t[1];
      return '<a href="' + href + '">' + u.esc(x.ref) + '</a>';
    };
    var card = ui.el('<div class="card"></div>');
    card.appendChild(ui.table([
      { label: 'Date', get: function (m) { return u.frDate(m.date) + ' ' + String(m.date).slice(11, 16); }, sort: function (m) { return m.date; } },
      { label: 'Variante', get: function (m) { return variantes[m.variante_id] ? S.libelle(variantes[m.variante_id], produits) : m.variante_id; } },
      { label: 'Type', get: function (m) { return m.type; } },
      { label: 'Δ Physique', cls: 'num', get: function (m) { return m.quantite_physique ? (m.quantite_physique > 0 ? '+' : '') + u.qty(m.quantite_physique) : ''; } },
      { label: 'Δ Réservé', cls: 'num', get: function (m) { return m.quantite_reservee ? (m.quantite_reservee > 0 ? '+' : '') + u.qty(m.quantite_reservee) : ''; } },
      { label: 'Physique après', cls: 'num', get: function (m) { return u.qty(m.physique_apres); } },
      { label: 'Réservé après', cls: 'num', get: function (m) { return u.qty(m.reserve_apres); } },
      { label: 'Coût unit.', cls: 'num', get: function (m) { return u.money(m.cout_unitaire, { dec: 2 }); } },
      { label: 'Pièce', get: function (m) { return m.piece_type; }, html: refPiece },
      { label: 'Notes', get: function (m) { return m.notes; } }
    ], rows, { empty: 'Aucun mouvement sur cette période.' }));
    main.appendChild(card);
  }

  GC.modules.stocks = { render: render };
})();
