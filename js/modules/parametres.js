/* Paramètres : connexion à Supabase (propre à l'appareil), réglages boutique (partagés), comptes, audit, démo. */
(function () {
  var u = GC.u, ui = GC.ui, C = GC.logic.catalogue, store = GC.store;

  function render(main) {
    connexion(main);
    boutique(main);
    comptes(main);
    audit(main);
    if (GC.config.mode() === 'demo') demo(main);
  }

  function connexion(main) {
    var configure = GC.supabaseConfigure();
    var mode = GC.config.mode();
    var card = ui.el('<div class="card"><h3>Connexion à la base Supabase <small class="muted">(réglage propre à cet appareil)</small></h3>' +
      (configure ? '<dl class="info"><dt>Projet</dt><dd>' + u.esc(GC.SUPABASE.url) + '</dd>' +
        '<dt>Compte connecté</dt><dd data-user>' + (mode === 'connecte' ? '…' : '<i>aucun (mode démo)</i>') + '</dd></dl>'
        : '<p class="muted">Aucun projet Supabase n\'est renseigné dans <code>js/config.js</code> : seule la démo est disponible.</p>') +
      ui.form([
        { name: 'mode', label: 'Mode', type: 'select', value: mode, options: [{ value: 'demo', label: 'Démo (données dans ce navigateur)' }].concat(configure ? [{ value: 'connecte', label: 'Connecté (Supabase)' }] : []) },
        { name: 'appareil', label: 'Nom de cet appareil (journal d\'audit)', value: GC.config.appareil() }
      ]) + '<div class="toolbar" style="margin-top:12px">' + (mode === 'connecte' ? '<button class="btn" data-test>Tester la connexion</button>' : '') +
      '<button class="btn primary" data-save>Enregistrer</button>' + (mode === 'connecte' ? '<button class="btn" data-logout>Se déconnecter</button>' : '') + '</div></div>');
    main.appendChild(card);
    if (mode === 'connecte' && store.backend.session) {
      store.backend.session().then(function (s) {
        var dd = ui.$('[data-user]', card);
        if (dd) dd.textContent = s && s.user ? s.user.email : 'aucun';
      }, function (e) { ui.toast(e.message || String(e), 'err'); });
    }
    if (ui.$('[data-test]', card)) ui.$('[data-test]', card).onclick = function () {
      ui.busy(true, 'Test de connexion…');
      store.backend.ping().then(function (r) { ui.busy(false); ui.toast('Connexion réussie (boutique « ' + r.nom + ' »).', 'ok'); },
        function (e) { ui.busy(false); ui.toast(e.message, 'err'); });
    };
    if (ui.$('[data-logout]', card)) ui.$('[data-logout]', card).onclick = function () { GC.app.deconnexion(); };
    ui.$('[data-save]', card).onclick = function () {
      var f = ui.values(card);
      GC.config.set({ appareil: f.appareil.trim() || GC.config.appareil() });
      if (f.mode !== mode) { GC.app.changerMode(f.mode); return; }
      ui.toast('Nom de l\'appareil enregistré.', 'ok');
    };
  }

  function boutique(main) {
    var p = store.params;
    var card = ui.el('<div class="card"><h3>Boutique <small class="muted">(partagé par tous les appareils)</small></h3>' + ui.form([
      { name: 'nom_boutique', label: 'Nom de la boutique', value: p.nom_boutique },
      { name: 'devise', label: 'Devise', value: p.devise || 'FCFA' },
      { name: 'decimales', label: 'Décimales des montants', type: 'number', min: 0, step: 1, value: p.decimales || 0 },
      { name: 'stock_negatif_autorise', label: 'Stock négatif', type: 'select', value: p.stock_negatif_autorise || 'non', options: [{ value: 'non', label: 'Interdit (recommandé)' }, { value: 'oui', label: 'Autorisé exceptionnellement' }] },
      { name: 'canaux', label: 'Canaux de vente (séparés par des virgules)', value: p.canaux, cls: 'full' },
      { name: 'modes_paiement', label: 'Modes de paiement (séparés par des virgules)', value: p.modes_paiement, cls: 'full' },
      { name: 'categories_depenses', label: 'Catégories de dépenses (séparées par des virgules)', value: p.categories_depenses, cls: 'full' }
    ]) + '<fieldset><legend>Alertes et anomalies</legend>' + ui.form([
      { name: 'delai_creance_jours', label: 'Créance en retard après (jours)', type: 'number', min: 1, step: 1, value: p.delai_creance_jours || 30 },
      { name: 'delai_reception_jours', label: 'Achat en retard après (jours)', type: 'number', min: 1, step: 1, value: p.delai_reception_jours || 15 },
      { name: 'seuil_ecart_inventaire', label: 'Écart d\'inventaire signalé au-delà de (valeur)', type: 'number', min: 0, value: p.seuil_ecart_inventaire || 50000 }
    ]) + '<p class="muted">Les alertes s\'affichent dans l\'application (Rapports & anomalies, Stocks › Alertes).</p></fieldset>' +
      '<div class="toolbar" style="margin-top:12px"><button class="btn primary" data-save>Enregistrer</button></div></div>');
    main.appendChild(card);
    ui.$('[data-save]', card).onclick = function () {
      var f = ui.values(card);
      if (!u.list(f.canaux).length || !u.list(f.modes_paiement).length) { ui.toast('Indiquez au moins un canal et un mode de paiement.', 'err'); return; }
      if (f.stock_negatif_autorise === 'oui' && p.stock_negatif_autorise !== 'oui') {
        ui.confirm('Autoriser le stock négatif ?', 'Les ventes pourront dépasser le stock réel. À réserver aux cas exceptionnels.').then(function (ok) { if (ok) save(f); });
      } else save(f);
    };
    function save(f) { ui.run(function () { return C.enregistrerParametres(store.data, f); }, 'Paramètres enregistrés.').then(function (ok) { if (ok) GC.app.refresh(); }); }
  }

  function comptes(main) {
    var card = ui.el('<div class="card"><h3>Comptes de trésorerie</h3><div class="toolbar"><button class="btn sm" data-new>+ Nouveau compte</button></div></div>');
    card.appendChild(ui.table([
      { label: 'Compte', get: function (c) { return c.nom; } },
      { label: 'Type', get: function (c) { return c.type; } },
      { label: 'Solde initial', cls: 'num', get: function (c) { return u.money(c.solde_initial); } },
      { label: 'Solde actuel', cls: 'num', get: function (c) { return u.money(GC.logic.paiements.soldeCompte(store.data, c)); } },
      { label: 'État', get: function (c) { return c.actif !== false ? '' : 'Désactivé'; } }
    ], store.rows('Comptes'), { search: false, onRow: formCompte }));
    main.appendChild(card);
    ui.$('[data-new]', card).onclick = function () { formCompte(); };
  }

  function formCompte(cpt) {
    var idem = u.uid('form');
    var c = cpt || { type: 'Espèces', actif: true, solde_initial: 0 };
    var body = ui.el('<div>' + ui.form([
      { name: 'nom', label: 'Nom', value: c.nom, required: true },
      { name: 'type', label: 'Type', type: 'select', options: ['Espèces', 'Mobile Money', 'Banque', 'Carte', 'Autre'], value: c.type },
      { name: 'solde_initial', label: 'Solde d\'ouverture', type: 'number', value: c.solde_initial, help: 'Argent présent sur le compte au démarrage de l\'application.' },
      { name: 'notes', label: 'Notes', type: 'textarea', value: c.notes, cls: 'full' },
      { name: 'actif', label: 'Actif', type: 'checkbox', value: c.actif !== false }
    ]) + '</div>');
    ui.modal({
      title: cpt ? 'Compte — ' + cpt.nom : 'Nouveau compte', body: body,
      buttons: [{ label: 'Annuler', onClick: function (x) { x(); } }, { label: 'Enregistrer', cls: 'primary', onClick: function (close, btn) {
        var f = ui.values(body); f.id = cpt && cpt.id;
        btn.disabled = true;
        ui.run(function () { return C.enregistrerCompte(store.data, f); }, 'Compte enregistré.', { idem: idem }).then(function (ok) { btn.disabled = false; if (ok) { close(); GC.app.refresh(); } });
      } }]
    });
  }

  function audit(main) {
    var card = ui.el('<div class="card"><h3>Journal d\'audit</h3><p class="muted">Chaque création ou modification est tracée (date, appareil, opération, valeurs avant / après). Rien n\'est jamais supprimé.</p>' +
      '<button class="btn sm" data-load>Afficher les 200 dernières opérations</button><div data-out></div></div>');
    main.appendChild(card);
    ui.$('[data-load]', card).onclick = function () {
      ui.busy(true, 'Chargement du journal…');
      store.backend.audit(200).then(function (r) {
        ui.busy(false);
        var out = ui.$('[data-out]', card); out.innerHTML = '';
        out.appendChild(ui.table([
          { label: 'Date', get: function (a) { return String(a.date).replace('T', ' ').slice(0, 19); } },
          { label: 'Appareil', get: function (a) { return a.appareil || ''; } },
          { label: 'Opération', get: function (a) { return a.operation; } },
          { label: 'Action', get: function (a) { return a.action; } },
          { label: 'Table', get: function (a) { return a.table; } },
          { label: 'Avant', get: function (a) { return String(a.avant || '').slice(0, 120); } },
          { label: 'Après', get: function (a) { return String(a.apres || '').slice(0, 120); } }
        ], r.rows, { pageSize: 25 }));
      }, function (e) { ui.busy(false); ui.toast(e.message, 'err'); });
    };
  }

  function demo(main) {
    var card = ui.el('<div class="card"><h3>Mode démo</h3><p>Les données sont stockées dans ce navigateur uniquement. Idéal pour essayer l\'application.</p>' +
      '<div class="toolbar"><button class="btn" data-sample>Charger des données d\'exemple</button><button class="btn danger" data-reset>Effacer les données de démo</button></div></div>');
    main.appendChild(card);
    ui.$('[data-reset]', card).onclick = function () {
      ui.confirm('Effacer la démo ?', 'Toutes les données de démo de ce navigateur seront effacées (cela ne touche jamais la base Supabase).', 'Effacer').then(function (ok) {
        if (!ok) return;
        new GC.LocalDb(store.demoKey).reset();
        store.initBackend();
        GC.app.reload();
      });
    };
    ui.$('[data-sample]', card).onclick = function () {
      if (store.rows('Produits').length) { ui.toast('Effacez d\'abord les données de démo existantes.', 'warn'); return; }
      ui.busy(true, 'Création des exemples…');
      GC.demoData.charger().then(function () { ui.busy(false); ui.toast('Données d\'exemple chargées.', 'ok'); GC.app.go('#/dashboard'); },
        function (e) { ui.busy(false); console.error(e); ui.toast(e.message, 'err'); });
    };
  }

  GC.modules.parametres = { render: render };
})();
