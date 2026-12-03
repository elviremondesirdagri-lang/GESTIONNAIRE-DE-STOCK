/* Module Produits : fiche produit + variantes (taille / couleur / modèle), chacune avec son propre stock. */
(function () {
  var u = GC.u, ui = GC.ui, S = GC.logic.stock, C = GC.logic.catalogue, store = GC.store;
  var filtre = { categorie: '', actif: 'oui' };

  function render(main) {
    var cats = store.rows('Categories').map(function (c) { return { value: c.id, label: c.nom }; });
    var bar = ui.el('<div class="toolbar"><button class="btn primary" data-new>+ Nouveau produit</button><span class="grow"></span>' +
      '<select data-f="categorie" aria-label="Catégorie">' + ui.options(cats, filtre.categorie, 'Toutes catégories') + '</select>' +
      '<select data-f="actif" aria-label="État">' + ui.options([{ value: 'oui', label: 'Actifs' }, { value: 'non', label: 'Désactivés' }, { value: '', label: 'Tous' }], filtre.actif) + '</select></div>');
    main.appendChild(bar);
    ui.$$('select', bar).forEach(function (s) { s.onchange = function () { filtre[s.dataset.f] = s.value; GC.app.refresh(); }; });
    ui.$('[data-new]', bar).onclick = function () { formulaire(); };

    var catById = u.byId(store.rows('Categories'));
    var varsByProd = {};
    store.rows('Variantes').forEach(function (v) { (varsByProd[v.produit_id] = varsByProd[v.produit_id] || []).push(v); });
    var rows = store.rows('Produits').filter(function (p) {
      return (!filtre.categorie || p.categorie_id === filtre.categorie) && (!filtre.actif || (filtre.actif === 'oui') === (p.actif !== false));
    }).sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); });
    var card = ui.el('<div class="card"></div>');
    card.appendChild(ui.table([
      { label: 'Réf.', get: function (p) { return p.ref; } },
      { label: 'Produit', get: function (p) { return p.nom; } },
      { label: 'Catégorie', get: function (p) { return catById[p.categorie_id] ? catById[p.categorie_id].nom : '—'; } },
      { label: 'Variantes', cls: 'num', get: function (p) { return String((varsByProd[p.id] || []).length); } },
      { label: 'Disponible', cls: 'num', get: function (p) { return u.qty(u.sum(varsByProd[p.id] || [], S.disponible)); }, sort: function (p) { return u.sum(varsByProd[p.id] || [], S.disponible); } },
      { label: 'Prix de vente', cls: 'num', get: function (p) {
        var px = (varsByProd[p.id] || []).map(function (v) { return Number(v.prix_vente); });
        if (!px.length) return '';
        var mi = Math.min.apply(null, px), ma = Math.max.apply(null, px);
        return mi === ma ? u.money(mi) : u.money(mi) + ' – ' + u.money(ma);
      } },
      { label: 'État', get: function (p) {
        var al = (varsByProd[p.id] || []).filter(function (v) { return v.actif !== false; }).map(S.etat);
        return al.some(function (e) { return e.code === 'rupture'; }) ? 'Rupture' : al.some(function (e) { return e.code === 'alerte'; }) ? 'Stock bas' : 'OK';
      }, html: function (p) {
        if (p.actif === false) return ui.badge('Désactivé', 'muted');
        var al = (varsByProd[p.id] || []).filter(function (v) { return v.actif !== false; }).map(S.etat);
        return ui.statutBadge(al.some(function (e) { return e.code === 'rupture'; }) ? 'Rupture' : al.some(function (e) { return e.code === 'alerte'; }) ? 'Stock bas' : 'OK');
      } }
    ], rows, { empty: 'Aucun produit. Cliquez sur « Nouveau produit ».', onRow: formulaire }));
    main.appendChild(card);
  }

  function ligneVariante(v, isNew) {
    return '<tr data-id="' + u.esc(v.id || '') + '">' +
      '<td><input data-f="taille" value="' + u.esc(v.taille) + '" placeholder="ex. M"></td>' +
      '<td><input data-f="couleur" value="' + u.esc(v.couleur) + '" placeholder="ex. Noir"></td>' +
      '<td><input data-f="modele" value="' + u.esc(v.modele) + '"></td>' +
      '<td><input data-f="sku" value="' + u.esc(v.sku) + '" placeholder="auto"></td>' +
      '<td><input data-f="prix_achat" type="number" min="0" step="any" value="' + u.esc(v.prix_achat || 0) + '"></td>' +
      '<td><input data-f="prix_vente" type="number" min="0" step="any" value="' + u.esc(v.prix_vente || 0) + '"></td>' +
      '<td><input data-f="stock_min" type="number" min="0" step="any" value="' + u.esc(v.stock_min || 0) + '"></td>' +
      (isNew ? '<td><input data-f="stock_initial" type="number" min="0" step="any" value="0" title="Stock déjà en boutique"></td><td><button type="button" class="icon-btn" data-rm aria-label="Retirer">✕</button></td>'
        : '<td class="num">' + u.qty(v.stock_physique) + '</td><td><label class="check"><input type="checkbox" data-f="actif"' + (v.actif !== false ? ' checked' : '') + '> active</label></td>') +
      '</tr>';
  }

  function formulaire(prod) {
    var idem = u.uid('form');
    var p = prod || { unite: 'pièce', actif: true };
    var vars = prod ? store.rows('Variantes').filter(function (v) { return v.produit_id === prod.id; }) : [];
    var cats = store.rows('Categories').filter(function (c) { return c.actif !== false || c.id === p.categorie_id; }).map(function (c) { return { value: c.id, label: c.nom }; });
    var body = ui.el('<div>' + ui.form([
      { name: 'nom', label: 'Nom du produit', value: p.nom, required: true },
      { name: 'categorie_id', label: 'Catégorie', type: 'select', options: cats, value: p.categorie_id, placeholder: '— Sans catégorie —' },
      { name: 'unite', label: 'Unité', type: 'select', options: ['pièce', 'kg', 'litre', 'mètre', 'paquet', 'carton', 'lot'], value: p.unite },
      { name: 'description', label: 'Description', type: 'textarea', value: p.description, cls: 'full' },
      { name: 'actif', label: 'Produit actif (vendable)', type: 'checkbox', value: p.actif !== false }
    ]) + '<fieldset><legend>Variantes — chaque variante a son propre stock</legend><div class="table-wrap"><table class="lines"><thead><tr>' +
      '<th>Taille</th><th>Couleur</th><th>Modèle</th><th>Code (SKU)</th><th>Prix achat</th><th>Prix vente</th><th>Stock min.</th><th>' + (prod ? 'Stock / ' : '') + 'Stock initial</th><th></th></tr></thead><tbody>' +
      vars.map(function (v) { return ligneVariante(v, false); }).join('') + (prod ? '' : ligneVariante({}, true)) +
      '</tbody></table></div><button type="button" class="btn sm" data-addv>+ Ajouter une variante</button>' +
      '<p class="muted">Produit simple sans variante : laissez taille/couleur/modèle vides. Le stock existant ne se modifie pas ici (utilisez Achats ou Stocks › Ajuster).</p></fieldset></div>');
    var tbody = ui.$('tbody', body);
    function bindRm() { ui.$$('[data-rm]', tbody).forEach(function (b) { b.onclick = function () { b.closest('tr').remove(); }; }); }
    ui.$('[data-addv]', body).onclick = function () { tbody.appendChild(ui.el('<table><tbody>' + ligneVariante({}, true) + '</tbody></table>').querySelector('tr')); bindRm(); };
    bindRm();

    ui.modal({
      title: prod ? 'Produit ' + (prod.ref || '') + ' — ' + prod.nom : 'Nouveau produit', body: body, wide: true,
      buttons: [{ label: 'Annuler', onClick: function (c) { c(); } }, { label: 'Enregistrer', cls: 'primary', onClick: function (close, btn) {
        var f = ui.values(body);
        var variantes = ui.$$('tr', tbody).map(function (tr) {
          var o = { id: tr.dataset.id || undefined };
          ui.$$('[data-f]', tr).forEach(function (i) { o[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value.trim(); });
          return o;
        });
        btn.disabled = true;
        ui.run(function () {
          return C.enregistrerProduit(store.data, { id: prod && prod.id, nom: f.nom, categorie_id: f.categorie_id, unite: f.unite, description: f.description, actif: f.actif, variantes: variantes });
        }, 'Produit enregistré.', { idem: idem }).then(function (ok) { btn.disabled = false; if (ok) { close(); GC.app.refresh(); } });
      } }]
    });
  }

  GC.modules.produits = { render: render, formulaire: formulaire };
})();
