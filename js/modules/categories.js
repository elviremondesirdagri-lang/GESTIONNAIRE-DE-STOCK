/* Module Catégories. */
(function () {
  var u = GC.u, ui = GC.ui, C = GC.logic.catalogue, store = GC.store;

  function render(main) {
    var bar = ui.el('<div class="toolbar"><button class="btn primary" data-new>+ Nouvelle catégorie</button></div>');
    main.appendChild(bar);
    ui.$('[data-new]', bar).onclick = function () { formulaire(); };
    var nb = {};
    store.rows('Produits').forEach(function (p) { nb[p.categorie_id] = (nb[p.categorie_id] || 0) + 1; });
    var card = ui.el('<div class="card"></div>');
    card.appendChild(ui.table([
      { label: 'Catégorie', get: function (c) { return c.nom; } },
      { label: 'Description', get: function (c) { return c.description; } },
      { label: 'Produits', cls: 'num', get: function (c) { return String(nb[c.id] || 0); } },
      { label: 'État', get: function (c) { return c.actif !== false ? 'Active' : 'Désactivée'; }, html: function (c) { return c.actif !== false ? ui.badge('Active', 'good') : ui.badge('Désactivée', 'muted'); } }
    ], store.rows('Categories').slice().sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); }), { empty: 'Aucune catégorie.', onRow: formulaire }));
    main.appendChild(card);
  }

  function formulaire(cat) {
    var idem = u.uid('form');
    var c = cat || { actif: true };
    var body = ui.el('<div>' + ui.form([
      { name: 'nom', label: 'Nom', value: c.nom, required: true },
      { name: 'description', label: 'Description', type: 'textarea', value: c.description, cls: 'full' },
      { name: 'actif', label: 'Active', type: 'checkbox', value: c.actif !== false }
    ]) + '</div>');
    ui.modal({
      title: cat ? 'Catégorie — ' + cat.nom : 'Nouvelle catégorie', body: body,
      buttons: [{ label: 'Annuler', onClick: function (x) { x(); } }, { label: 'Enregistrer', cls: 'primary', onClick: function (close, btn) {
        var f = ui.values(body);
        btn.disabled = true;
        ui.run(function () { return C.enregistrerCategorie(store.data, { id: cat && cat.id, nom: f.nom, description: f.description, actif: f.actif }); },
          'Catégorie enregistrée.', { idem: idem }).then(function (ok) { btn.disabled = false; if (ok) { close(); GC.app.refresh(); } });
      } }]
    });
  }

  GC.modules.categories = { render: render };
})();
