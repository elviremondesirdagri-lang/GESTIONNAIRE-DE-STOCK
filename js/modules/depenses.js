/* Module Dépenses : saisie, paiement immédiat ou différé, annulation tracée, totaux par catégorie. */
(function () {
  var u = GC.u, ui = GC.ui, D = GC.logic.depenses, store = GC.store;
  var filtre = { periode: 'mois', categorie: '', paiement: '' };

  function render(main) {
    var cats = D.categories(store.data);
    var bar = ui.el('<div class="toolbar"><button class="btn primary" data-new>+ Nouvelle dépense</button><span class="grow"></span>' +
      '<select data-f="periode" aria-label="Période">' + ui.options([{ value: 'mois', label: 'Ce mois' }, { value: 'mois_prec', label: 'Mois précédent' },
        { value: 'annee', label: 'Cette année' }, { value: 'tout', label: 'Tout' }], filtre.periode) + '</select>' +
      '<select data-f="categorie" aria-label="Catégorie">' + ui.options(cats, filtre.categorie, 'Toutes catégories') + '</select>' +
      '<select data-f="paiement" aria-label="Paiement">' + ui.options(['Non payé', 'Partiel', 'Payé'], filtre.paiement, 'Tous paiements') + '</select></div>');
    main.appendChild(bar);
    ui.$$('select', bar).forEach(function (s) { s.onchange = function () { filtre[s.dataset.f] = s.value; GC.app.refresh(); }; });
    ui.$('[data-new]', bar).onclick = function () { formulaire(); };

    var per = u.periode(filtre.periode);
    var rows = store.rows('Depenses').filter(function (d) {
      return u.inRange(d.date, per.from, per.to) && (!filtre.categorie || d.categorie === filtre.categorie) && (!filtre.paiement || (d.statut_paiement === filtre.paiement && d.statut !== 'Annulée'));
    }).sort(function (a, b) { return (b.date + b.cree_le).localeCompare(a.date + a.cree_le); });
    var valides = rows.filter(function (d) { return d.statut !== 'Annulée'; });

    var parCat = {};
    valides.forEach(function (d) { parCat[d.categorie] = (parCat[d.categorie] || 0) + Number(d.total); });
    var cols = ui.el('<div class="cols"></div>');
    var c1 = ui.el('<div class="card"><h3>' + u.esc(per.label) + ' : ' + u.money(u.sum(valides, function (d) { return Number(d.total); })) + ' de dépenses</h3>' +
      '<p class="muted">Reste à payer (toutes périodes) : <b>' + u.money(u.sum(store.rows('Depenses').filter(function (d) { return d.statut !== 'Annulée'; }), function (d) { return Math.max(0, Number(d.reste_du)); })) + '</b></p></div>');
    var c2 = ui.el('<div class="card"><h3>Par catégorie</h3></div>');
    c2.appendChild(GC.charts.hbars(Object.keys(parCat).map(function (k) { return { label: k, value: u.round(parCat[k], 2) }; }).sort(function (a, b) { return b.value - a.value; })));
    cols.appendChild(c1); cols.appendChild(c2);
    main.appendChild(cols);

    var card = ui.el('<div class="card"></div>');
    card.appendChild(ui.table([
      { label: 'Réf.', get: function (d) { return d.ref; } },
      { label: 'Date', get: function (d) { return u.frDate(d.date); }, sort: function (d) { return d.date; } },
      { label: 'Catégorie', get: function (d) { return d.categorie; } },
      { label: 'Description', get: function (d) { return d.description; } },
      { label: 'Bénéficiaire', get: function (d) { return d.fournisseur_id ? GC.nomTiers('Fournisseurs', d.fournisseur_id) : ''; } },
      { label: 'Montant', cls: 'num', get: function (d) { return u.money(d.total); }, sort: function (d) { return Number(d.total); } },
      { label: 'Reste à payer', cls: 'num', get: function (d) { return d.statut === 'Annulée' ? '' : u.money(d.reste_du); } },
      { label: 'Statut', get: function (d) { return d.statut === 'Annulée' ? 'Annulée' : d.statut_paiement; }, html: function (d) {
        if (d.statut === 'Annulée') return ui.statutBadge('Annulée');
        return ui.statutBadge(d.statut_paiement) + (d.reste_du > 0 ? ' <button class="btn sm" data-pay="' + u.esc(d.id) + '">Payer</button>' : '') +
          ' <button class="btn sm danger" data-ann="' + u.esc(d.id) + '">Annuler</button>';
      } }
    ], rows, {
      empty: 'Aucune dépense sur cette période.',
      afterDraw: function (h) {
        ui.$$('[data-pay]', h).forEach(function (b) { b.onclick = function () { GC.modules.paiements.formulaire('Dépense', b.dataset.pay); }; });
        ui.$$('[data-ann]', h).forEach(function (b) {
          b.onclick = function () {
            ui.prompt('Annuler la dépense', 'Motif (obligatoire). Ses paiements seront annulés aussi.', 'Annuler la dépense').then(function (m) {
              if (m) ui.run(function () { return D.annuler(store.data, b.dataset.ann, m); }, 'Dépense annulée.').then(function (ok) { if (ok) GC.app.refresh(); });
            });
          };
        });
      }
    }));
    main.appendChild(card);
  }

  function formulaire() {
    var idem = u.uid('form');
    var comptes = store.rows('Comptes').filter(function (c) { return c.actif !== false; }).map(function (c) { return { value: c.id, label: c.nom }; });
    var modes = u.list(store.params.modes_paiement);
    var frs = store.rows('Fournisseurs').filter(function (f) { return f.actif !== false; }).map(function (f) { return { value: f.id, label: f.nom }; });
    var body = ui.el('<div>' + ui.form([
      { name: 'date', label: 'Date', type: 'date', value: u.today(), required: true },
      { name: 'categorie', label: 'Catégorie', type: 'select', options: D.categories(store.data), placeholder: '— Choisir —', required: true },
      { name: 'montant', label: 'Montant', type: 'number', min: 0, required: true },
      { name: 'description', label: 'Description', placeholder: 'ex. Loyer de mars', required: true },
      { name: 'fournisseur_id', label: 'Bénéficiaire (facultatif)', type: 'select', options: frs, placeholder: '—' },
      { name: 'notes', label: 'Notes', type: 'textarea', cls: 'full' }
    ]) + '<fieldset><legend>Paiement</legend>' + ui.form([
      { name: 'payer', label: 'Payée maintenant (sinon elle reste « à payer » dans Dettes)', type: 'checkbox', value: true, cls: 'full' },
      { name: 'pay_compte', label: 'Compte débité', type: 'select', options: comptes, value: comptes[0] && comptes[0].value },
      { name: 'pay_mode', label: 'Mode', type: 'select', options: modes, value: modes[0] },
      { name: 'pay_ref', label: 'Réf. transaction', placeholder: 'facultatif' }
    ]) + '</fieldset></div>');
    ui.modal({
      title: 'Nouvelle dépense', body: body,
      buttons: [{ label: 'Annuler', onClick: function (c) { c(); } }, { label: 'Enregistrer', cls: 'primary', onClick: function (close, btn) {
        var f = ui.values(body);
        btn.disabled = true;
        ui.run(function (force) {
          return D.creer(store.data, { date: f.date, categorie: f.categorie, montant: f.montant, description: f.description, fournisseur_id: f.fournisseur_id,
            notes: f.notes, forcer: force, paiement: f.payer ? { montant: f.montant, compte_id: f.pay_compte, mode: f.pay_mode, reference_externe: f.pay_ref } : null });
        }, 'Dépense enregistrée.', { idem: idem }).then(function (ok) { btn.disabled = false; if (ok) { close(); GC.app.refresh(); } });
      } }]
    });
  }

  GC.modules.depenses = { render: render, formulaire: formulaire };
})();
