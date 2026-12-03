/* Module Inventaire : lancement, comptage (sauvegardable), validation des écarts, historique. */
(function () {
  var u = GC.u, ui = GC.ui, I = GC.logic.inventaire, store = GC.store;

  function render(main, param) {
    if (param) return fiche(main, param);
    var ec = I.enCours(store.data);
    var bar = ui.el('<div class="toolbar">' + (ec ? '<a class="btn primary" href="#/inventaire/' + u.esc(ec.id) + '">Continuer l\'inventaire ' + u.esc(ec.ref) + '</a>'
      : '<button class="btn primary" data-new>+ Lancer un inventaire</button>') + '</div>');
    main.appendChild(bar);
    var bn = ui.$('[data-new]', bar);
    if (bn) bn.onclick = nouveau;
    main.appendChild(ui.el('<div class="card"><p>Comment faire : 1) lancez l\'inventaire (le stock théorique est photographié) ; 2) comptez vos produits et saisissez les quantités, ' +
      'en plusieurs fois si besoin (bouton <b>Enregistrer le comptage</b>) ; 3) <b>Valider</b> : chaque écart devient un mouvement « Inventaire » tracé. ' +
      'Les ventes faites pendant le comptage sont conservées.</p></div>'));
    var card = ui.el('<div class="card"></div>');
    card.appendChild(ui.table([
      { label: 'Réf.', get: function (i) { return i.ref; } },
      { label: 'Date', get: function (i) { return u.frDate(i.date); }, sort: function (i) { return i.date; } },
      { label: 'Périmètre', get: function (i) { return i.perimetre; } },
      { label: 'Lignes', cls: 'num', get: function (i) { return String(i.nb_lignes); } },
      { label: 'Écart (valeur)', cls: 'num', get: function (i) { return u.money(i.ecart_valeur); }, sort: function (i) { return Number(i.ecart_valeur); } },
      { label: 'Statut', get: function (i) { return i.statut; }, html: function (i) { return ui.badge(i.statut, i.statut === 'Validé' ? 'good' : i.statut === 'Annulé' ? 'bad' : 'info'); } }
    ], store.rows('Inventaires').slice().sort(function (a, b) { return (b.date + b.cree_le).localeCompare(a.date + a.cree_le); }),
      { empty: 'Aucun inventaire.', onRow: function (i) { GC.app.go('#/inventaire/' + i.id); } }));
    main.appendChild(card);
  }

  function nouveau() {
    var idem = u.uid('form');
    var cats = store.rows('Categories').filter(function (c) { return c.actif !== false; }).map(function (c) { return { value: c.id, label: c.nom }; });
    var body = ui.el('<div>' + ui.form([
      { name: 'date', label: 'Date', type: 'date', value: u.today(), required: true },
      { name: 'categorie_id', label: 'Périmètre', type: 'select', options: cats, placeholder: 'Tout le stock' },
      { name: 'notes', label: 'Notes', type: 'textarea', cls: 'full' }
    ]) + '</div>');
    ui.modal({ title: 'Lancer un inventaire', body: body, buttons: [{ label: 'Annuler' }, { label: 'Lancer', cls: 'primary', onClick: function (close, btn) {
      var f = ui.values(body);
      btn.disabled = true;
      ui.run(function () { return I.creer(store.data, f); }, 'Inventaire lancé.', { idem: idem }).then(function (ok) {
        btn.disabled = false;
        if (ok) { close(); var ec = I.enCours(store.data); GC.app.go(ec ? '#/inventaire/' + ec.id : '#/inventaire'); }
      });
    } }] });
  }

  function fiche(main, id) {
    var inv = store.get('Inventaires', id);
    if (!inv) { main.innerHTML = '<div class="card">Inventaire introuvable. <a href="#/inventaire">Retour</a></div>'; return; }
    var lignes = store.rows('InventairesLignes').filter(function (l) { return l.inventaire_id === id; });
    var modifiable = inv.statut === 'En cours';
    var head = ui.el('<div class="toolbar"><a class="btn" href="#/inventaire">← Inventaires</a><span class="grow"><b>' + u.esc(inv.ref) + '</b> — ' + u.esc(inv.perimetre) +
      ' — ' + u.frDate(inv.date) + ' ' + ui.badge(inv.statut, inv.statut === 'Validé' ? 'good' : inv.statut === 'Annulé' ? 'bad' : 'info') + '</span>' +
      (modifiable ? '<button class="btn" data-save>Enregistrer le comptage</button><button class="btn primary" data-val>Valider l\'inventaire</button><button class="btn danger" data-ann>Annuler</button>' : '') +
      '<button class="btn" data-print>Imprimer la feuille de comptage</button></div>');
    main.appendChild(head);
    var compteur = ui.el('<div class="card"><span data-c></span></div>');
    main.appendChild(compteur);
    var card = ui.el('<div class="card"><div class="table-wrap"><table class="tbl"><thead><tr><th>Produit</th><th class="num">Théorique</th><th class="num">Compté</th><th class="num">Écart</th><th class="num">Valeur écart</th></tr></thead><tbody>' +
      lignes.map(function (l) {
        return '<tr data-l="' + u.esc(l.id) + '" data-t="' + l.stock_theorique + '" data-c="' + l.cout_unitaire + '"><td>' + u.esc(l.designation) + '</td><td class="num">' + u.qty(l.stock_theorique) + '</td><td class="num">' +
          (modifiable ? '<input type="number" min="0" step="any" style="width:100px" value="' + (l.compte ? l.stock_compte : '') + '" placeholder="à compter">' : (l.compte ? u.qty(l.stock_compte) : '—')) +
          '</td><td class="num" data-e></td><td class="num" data-v></td></tr>';
      }).join('') + '</tbody></table></div></div>');
    main.appendChild(card);

    function comptes() {
      var o = {};
      ui.$$('tr[data-l]', card).forEach(function (tr) { var i = ui.$('input', tr); if (i) o[tr.dataset.l] = i.value.trim(); });
      return o;
    }
    function maj() {
      var n = 0, val = 0;
      ui.$$('tr[data-l]', card).forEach(function (tr) {
        var i = ui.$('input', tr);
        var l = lignes.filter(function (x) { return x.id === tr.dataset.l; })[0];
        var compte = i ? i.value.trim() !== '' : l.compte;
        var q = i ? u.num(i.value) : l.stock_compte;
        var e = compte ? u.round(q - Number(tr.dataset.t), 3) : 0, v = e * Number(tr.dataset.c);
        if (compte) n++;
        val += v;
        ui.$('[data-e]', tr).textContent = compte ? (e > 0 ? '+' : '') + u.qty(e) : '';
        ui.$('[data-e]', tr).style.color = e < 0 ? 'var(--bad)' : e > 0 ? 'var(--good)' : '';
        ui.$('[data-v]', tr).textContent = compte && e ? u.money(v) : '';
      });
      ui.$('[data-c]', compteur).innerHTML = '<b>' + n + '</b> / ' + lignes.length + ' ligne(s) comptée(s) — écart total : <b>' + u.money(val) + '</b>' +
        (modifiable && n < lignes.length ? ' <span class="muted">(les lignes non comptées ne seront pas modifiées)</span>' : '');
    }
    ui.$$('input', card).forEach(function (i) { i.oninput = maj; });
    maj();

    var b;
    if ((b = ui.$('[data-save]', head))) b.onclick = function () {
      ui.run(function () { return I.enregistrer(store.data, id, comptes()); }, 'Comptage enregistré.').then(function (ok) { if (ok) GC.app.refresh(); });
    };
    if ((b = ui.$('[data-val]', head))) b.onclick = function () {
      ui.confirm('Valider l\'inventaire ?', 'Les écarts seront appliqués au stock (mouvements « Inventaire » tracés). Action définitive.', 'Valider').then(function (ok) {
        if (ok) ui.run(function () { return I.valider(store.data, id, comptes()); }, 'Inventaire validé, stock corrigé.').then(function (r) { if (r) GC.app.refresh(); });
      });
    };
    if ((b = ui.$('[data-ann]', head))) b.onclick = function () {
      ui.prompt('Annuler l\'inventaire', 'Motif (obligatoire). Le stock ne sera pas modifié.', 'Annuler l\'inventaire').then(function (m) {
        if (m) ui.run(function () { return I.annuler(store.data, id, m); }, 'Inventaire annulé.').then(function (ok) { if (ok) GC.app.refresh(); });
      });
    };
    ui.$('[data-print]', head).onclick = function () { window.print(); };
  }

  GC.modules.inventaire = { render: render };
})();
