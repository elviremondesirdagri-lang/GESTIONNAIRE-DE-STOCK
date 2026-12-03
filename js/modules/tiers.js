/* Modules Clients et Fournisseurs (même structure) avec solde dû et historique des pièces. */
(function () {
  var u = GC.u, ui = GC.ui, C = GC.logic.catalogue, store = GC.store;

  function make(table) {
    var estClient = table === 'Clients';
    var pieces = estClient ? 'Ventes' : 'Achats';
    var cle = estClient ? 'client_id' : 'fournisseur_id';
    var annule = estClient ? 'Annulée' : 'Annulé';
    var mot = estClient ? 'client' : 'fournisseur';

    function solde(t) {
      return u.sum(store.rows(pieces).filter(function (p) { return p[cle] === t.id && p.statut !== annule && p.statut !== 'Brouillon'; }), function (p) { return Math.max(0, Number(p.reste_du) || 0); });
    }

    function render(main) {
      var bar = ui.el('<div class="toolbar"><button class="btn primary" data-new>+ Nouveau ' + mot + '</button></div>');
      main.appendChild(bar);
      ui.$('[data-new]', bar).onclick = function () { formulaire(); };
      var card = ui.el('<div class="card"></div>');
      card.appendChild(ui.table([
        { label: 'Réf.', get: function (t) { return t.ref; } },
        { label: 'Nom', get: function (t) { return t.nom; } },
        { label: 'Téléphone', get: function (t) { return t.telephone; } },
        { label: 'E-mail', get: function (t) { return t.email; } },
        { label: estClient ? 'Nb achats' : 'Nb commandes', cls: 'num', get: function (t) { return String(store.rows(pieces).filter(function (p) { return p[cle] === t.id && p.statut !== annule; }).length); } },
        { label: estClient ? 'Doit (créance)' : 'À payer (dette)', cls: 'num', get: function (t) { return u.money(solde(t)); }, sort: solde },
        { label: 'État', get: function (t) { return t.actif !== false ? 'Actif' : 'Désactivé'; }, html: function (t) { return t.actif !== false ? '' : ui.badge('Désactivé', 'muted'); } }
      ], store.rows(table).slice().sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); }), { empty: 'Aucun ' + mot + '.', onRow: formulaire }));
      main.appendChild(card);
    }

    function formulaire(t) {
      var idem = u.uid('form');
      var x = t || { actif: true };
      var body = ui.el('<div>' + ui.form([
        { name: 'nom', label: 'Nom', value: x.nom, required: true },
        { name: 'telephone', label: 'Téléphone', type: 'tel', value: x.telephone },
        { name: 'email', label: 'E-mail', type: 'email', value: x.email },
        { name: 'adresse', label: 'Adresse', value: x.adresse },
        { name: 'notes', label: 'Notes', type: 'textarea', value: x.notes, cls: 'full' },
        { name: 'actif', label: 'Actif', type: 'checkbox', value: x.actif !== false }
      ]) + '<div data-hist></div></div>');
      if (t) {
        var hist = store.rows(pieces).filter(function (p) { return p[cle] === t.id; }).sort(function (a, b) { return b.date.localeCompare(a.date); });
        var h = ui.el('<fieldset><legend>Historique — solde dû : ' + u.money(solde(t)) + '</legend></fieldset>');
        h.appendChild(ui.table([
          { label: 'Réf.', get: function (p) { return p.ref; } },
          { label: 'Date', get: function (p) { return u.frDate(p.date); } },
          { label: 'Total', cls: 'num', get: function (p) { return u.money(p.total); } },
          { label: 'Reste dû', cls: 'num', get: function (p) { return u.money(p.reste_du); } },
          { label: 'Statut', get: function (p) { return p.statut; }, html: function (p) { return ui.statutBadge(p.statut); } }
        ], hist, { search: false, pageSize: 10, onRow: function (p) { ui.$$('.modal-back').forEach(function (m) { m.remove(); }); GC.app.go('#/' + pieces.toLowerCase() + '/' + p.id); } }));
        ui.$('[data-hist]', body).appendChild(h);
      }
      ui.modal({
        title: t ? (estClient ? 'Client ' : 'Fournisseur ') + (t.ref || '') + ' — ' + t.nom : 'Nouveau ' + mot, body: body, wide: !!t,
        buttons: [{ label: 'Annuler', onClick: function (c) { c(); } }, { label: 'Enregistrer', cls: 'primary', onClick: function (close, btn) {
          var f = ui.values(body);
          f.id = t && t.id;
          btn.disabled = true;
          ui.run(function () { return C.enregistrerTiers(store.data, table, f); }, (estClient ? 'Client' : 'Fournisseur') + ' enregistré.', { idem: idem })
            .then(function (ok) { btn.disabled = false; if (ok) { close(); GC.app.refresh(); } });
        } }]
      });
    }
    return { render: render, formulaire: formulaire };
  }

  GC.modules.clients = make('Clients');
  GC.modules.fournisseurs = make('Fournisseurs');
})();
