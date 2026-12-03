/* Module Paiements : journal des encaissements/décaissements, saisie liée à une pièce, annulation tracée. */
(function () {
  var u = GC.u, ui = GC.ui, P = GC.logic.paiements, store = GC.store;
  var filtre = { periode: 'mois', sens: '', compte: '' };

  function pieceRef(p) {
    var def = P.PIECES[p.type_piece];
    var x = def ? store.get(def.table, p.piece_id) : null;
    return x ? x.ref : p.type_piece;
  }
  function lienPiece(p) {
    var r = u.esc(pieceRef(p));
    if (p.type_piece === 'Vente') return '<a href="#/ventes/' + u.esc(p.piece_id) + '">' + r + '</a>';
    if (p.type_piece === 'Achat') return '<a href="#/achats/' + u.esc(p.piece_id) + '">' + r + '</a>';
    if (p.type_piece === 'Dépense') return '<a href="#/depenses">' + r + '</a>';
    return r;
  }
  function libSens(p) {
    var def = P.PIECES[p.type_piece];
    if (p.mode === P.MODE_AVOIR) return p.sens === 'Sortie' ? 'Avoir créé' : 'Avoir utilisé';
    return def && p.sens !== def.sens ? 'Remboursement' : p.sens;
  }

  function tableau(rows, comptes) {
    comptes = comptes || u.byId(store.rows('Comptes'));
    rows = rows.slice().sort(function (a, b) { return (b.date + b.cree_le).localeCompare(a.date + a.cree_le); });
    return ui.table([
      { label: 'Réf.', get: function (p) { return p.ref; } },
      { label: 'Date', get: function (p) { return u.frDate(p.date); }, sort: function (p) { return p.date; } },
      { label: 'Sens', get: libSens },
      { label: 'Pièce', get: function (p) { return pieceRef(p); }, html: lienPiece },
      { label: 'Compte', get: function (p) { return comptes[p.compte_id] ? comptes[p.compte_id].nom : (p.mode === P.MODE_AVOIR ? '— (avoir)' : ''); } },
      { label: 'Mode', get: function (p) { return p.mode; } },
      { label: 'Réf. transaction', get: function (p) { return p.reference_externe; } },
      { label: 'Montant', cls: 'num', get: function (p) { return (p.sens === 'Sortie' ? '− ' : '') + u.money(p.montant); }, sort: function (p) { return Number(p.montant); } },
      { label: 'Statut', get: function (p) { return p.statut; }, html: function (p) {
        var annulable = p.statut !== 'Annulé' && !(p.mode === P.MODE_AVOIR && p.sens === 'Sortie');
        return ui.statutBadge(p.statut) + (annulable ? ' <button class="btn sm danger" data-cancel="' + u.esc(p.id) + '">Annuler</button>' : '');
      } }
    ], rows, {
      search: rows.length > 8, empty: 'Aucun paiement.',
      afterDraw: function (holder) {
        ui.$$('[data-cancel]', holder).forEach(function (b) {
          b.onclick = function () {
            ui.prompt('Annuler le paiement', 'Motif de l\'annulation (obligatoire, conservé dans l\'historique)', 'Annuler le paiement').then(function (motif) {
              if (!motif) return;
              ui.run(function () { return P.annuler(store.data, b.dataset.cancel, motif); }, 'Paiement annulé.').then(function (ok) { if (ok) GC.app.refresh(); });
            });
          };
        });
      }
    });
  }

  /** Saisie d'un paiement. Si pieceId est vide, l'utilisateur choisit la pièce dans une liste. */
  function formulaire(typePiece, pieceId) {
    var idem = u.uid('form');
    var def = P.PIECES[typePiece], table = def.table;
    var tiersDe = function (x) {
      return typePiece === 'Vente' ? GC.nomTiers('Clients', x.client_id, 'Client comptant') :
        typePiece === 'Achat' ? GC.nomTiers('Fournisseurs', x.fournisseur_id) : (x.description || x.categorie);
    };
    var ouvertes = store.rows(table).filter(function (x) {
      return x.statut !== def.annule && x.statut !== 'Brouillon' && Number(x.reste_du) > 0;
    }).map(function (x) { return { value: x.id, label: x.ref + ' — ' + tiersDe(x) + ' — reste ' + u.money(x.reste_du) }; });
    var comptes = store.rows('Comptes').filter(function (c) { return c.actif !== false; }).map(function (c) { return { value: c.id, label: c.nom }; });
    var modes = u.list(store.params.modes_paiement);
    if (typePiece === 'Vente') modes = modes.concat([P.MODE_AVOIR]);
    var piece = pieceId ? store.get(table, pieceId) : null;
    var titres = { 'Vente': ['Vente à encaisser', 'Compte encaissé', 'Encaisser un paiement client'], 'Achat': ['Achat à payer', 'Compte débité', 'Payer un fournisseur'],
      'Dépense': ['Dépense à payer', 'Compte débité', 'Payer une dépense'] }[typePiece];
    var body = ui.el('<div>' + ui.form([
      { name: 'piece_id', label: titres[0], type: 'select', options: ouvertes, value: pieceId, placeholder: '— Choisir —', required: true, cls: 'full' },
      { name: 'date', label: 'Date', type: 'date', value: u.today(), required: true },
      { name: 'montant', label: 'Montant', type: 'number', min: 0, value: piece ? piece.reste_du : '', required: true },
      { name: 'mode', label: 'Mode de paiement', type: 'select', options: modes, value: modes[0], required: true },
      { name: 'compte_id', label: titres[1], type: 'select', options: comptes, value: comptes[0] && comptes[0].value, required: true, cls: 'w-compte' },
      { name: 'avoir_id', label: 'Avoir à utiliser', type: 'select', options: [], cls: 'w-avoir' },
      { name: 'reference_externe', label: 'Réf. transaction', placeholder: 'ID Mobile Money, n° de virement…', help: 'Une même référence ne peut pas être enregistrée deux fois.' },
      { name: 'notes', label: 'Notes', type: 'textarea', cls: 'full' }
    ]) + '</div>');
    var sel = ui.$('[name=piece_id]', body), modeSel = ui.$('[name=mode]', body);
    function majMode() {
      var avoir = modeSel.value === P.MODE_AVOIR;
      ui.$('.w-compte', body).hidden = avoir;
      ui.$('.w-avoir', body).hidden = !avoir;
      if (avoir) {
        var x = store.get(table, sel.value);
        var avs = P.avoirsOuverts(store.data, x ? x.client_id : '');
        ui.$('[name=avoir_id]', body).innerHTML = ui.options(avs.map(function (a) { return { value: a.id, label: a.ref + ' — solde ' + u.money(a.solde) }; }), '', avs.length ? undefined : 'Aucun avoir disponible');
      }
    }
    sel.onchange = function () { var x = store.get(table, sel.value); if (x) ui.$('[name=montant]', body).value = x.reste_du; majMode(); };
    modeSel.onchange = majMode;
    majMode();
    ui.modal({
      title: titres[2], body: body,
      buttons: [{ label: 'Annuler', onClick: function (c) { c(); } }, { label: 'Enregistrer le paiement', cls: 'primary', onClick: function (close, btn) {
        var f = ui.values(body);
        btn.disabled = true;
        ui.run(function (force) {
          return P.enregistrer(store.data, { type_piece: typePiece, piece_id: f.piece_id, date: f.date, montant: f.montant, compte_id: f.compte_id,
            mode: f.mode, avoir_id: f.avoir_id, reference_externe: f.reference_externe, notes: f.notes, forcer: force });
        }, 'Paiement enregistré.', { idem: idem }).then(function (ok) { btn.disabled = false; if (ok) { close(); GC.app.refresh(); } });
      } }]
    });
  }

  function render(main) {
    var bar = ui.el('<div class="toolbar"><button class="btn primary" data-in>+ Encaissement client</button><button class="btn" data-out>+ Paiement fournisseur</button><span class="grow"></span>' +
      '<select data-f="periode" aria-label="Période">' + ui.options([{ value: 'jour', label: "Aujourd'hui" }, { value: '7j', label: '7 jours' }, { value: 'mois', label: 'Ce mois' },
        { value: 'mois_prec', label: 'Mois précédent' }, { value: 'annee', label: 'Cette année' }, { value: 'tout', label: 'Tout' }], filtre.periode) + '</select>' +
      '<select data-f="sens" aria-label="Sens">' + ui.options(['Entrée', 'Sortie'], filtre.sens, 'Entrées et sorties') + '</select>' +
      '<select data-f="compte" aria-label="Compte">' + ui.options(store.rows('Comptes').map(function (c) { return { value: c.id, label: c.nom }; }), filtre.compte, 'Tous les comptes') + '</select></div>');
    main.appendChild(bar);
    ui.$$('select', bar).forEach(function (s) { s.onchange = function () { filtre[s.dataset.f] = s.value; GC.app.refresh(); }; });
    ui.$('[data-in]', bar).onclick = function () { formulaire('Vente'); };
    ui.$('[data-out]', bar).onclick = function () { formulaire('Achat'); };

    // Soldes des comptes (trésorerie)
    var soldes = ui.el('<div class="kpis"></div>');
    store.rows('Comptes').filter(function (c) { return c.actif !== false; }).forEach(function (c) {
      soldes.appendChild(ui.el('<div class="kpi"><div class="k-label">' + u.esc(c.nom) + ' <small>(' + u.esc(c.type) + ')</small></div><div class="k-value">' + u.money(P.soldeCompte(store.data, c)) + '</div></div>'));
    });
    main.appendChild(soldes);

    var per = u.periode(filtre.periode);
    var rows = store.rows('Paiements').filter(function (p) {
      return u.inRange(p.date, per.from, per.to) && (!filtre.sens || p.sens === filtre.sens) && (!filtre.compte || p.compte_id === filtre.compte);
    });
    var valides = rows.filter(function (p) { return p.statut !== 'Annulé'; });
    var ent = u.sum(valides.filter(function (p) { return p.sens === 'Entrée'; }), function (p) { return Number(p.montant); });
    var sor = u.sum(valides.filter(function (p) { return p.sens === 'Sortie'; }), function (p) { return Number(p.montant); });
    var card = ui.el('<div class="card"><h3>Journal — ' + u.esc(per.label) + ' : entrées ' + u.money(ent) + ' · sorties ' + u.money(sor) + '</h3></div>');
    card.appendChild(tableau(rows));
    main.appendChild(card);
  }

  GC.modules.paiements = { render: render, tableau: tableau, formulaire: formulaire };
})();
