/* Démarrage de l'application, menu latéral et navigation (#/module/parametre). */
(function () {
  var u = GC.u, ui = GC.ui;

  var MENU = [
    { id: 'dashboard', label: 'Tableau de bord', icon: '◧' },
    { id: 'ventes', label: 'Ventes', icon: '🛒' },
    { id: 'achats', label: 'Achats', icon: '📦' },
    { id: 'produits', label: 'Produits', icon: '🏷' },
    { id: 'categories', label: 'Catégories', icon: '🗂' },
    { id: 'clients', label: 'Clients', icon: '👤' },
    { id: 'fournisseurs', label: 'Fournisseurs', icon: '🏭' },
    { id: 'paiements', label: 'Paiements', icon: '💳' },
    { id: 'stocks', label: 'Stocks', icon: '📊' },
    { id: 'depenses', label: 'Dépenses', icon: '🧾' },
    { id: 'retours', label: 'Retours / remboursements', icon: '↩' },
    { id: 'inventaire', label: 'Inventaire', icon: '📋' },
    { id: 'creances', label: 'Créances', icon: '⏳' },
    { id: 'dettes', label: 'Dettes', icon: '⌛' },
    { id: 'rapports', label: 'Rapports & anomalies', icon: '📑' },
    { id: 'parametres', label: 'Paramètres', icon: '⚙' }
  ];

  var current = { id: 'dashboard', param: '' };

  function buildMenu() {
    var nav = ui.$('#menu');
    nav.innerHTML = MENU.map(function (m) {
      return '<a href="#/' + m.id + '" data-id="' + m.id + '" class="' + (m.etape2 ? 'soon' : '') + '">' +
        '<span class="ico" aria-hidden="true">' + m.icon + '</span><span>' + u.esc(m.label) + '</span>' +
        (m.etape2 ? '<small>étape 2</small>' : '') + '</a>';
    }).join('');
  }

  function parseHash() {
    var h = (location.hash || '#/dashboard').replace(/^#\/?/, '').split('/');
    return { id: h[0] || 'dashboard', param: decodeURIComponent(h.slice(1).join('/')) };
  }

  function render() {
    current = parseHash();
    var item = MENU.filter(function (m) { return m.id === current.id; })[0] || MENU[0];
    ui.$$('#menu a').forEach(function (a) { a.classList.toggle('active', a.dataset.id === item.id); });
    ui.$('#page-title').textContent = item.label;
    var main = ui.$('#view');
    main.innerHTML = '';
    if (!GC.store.loaded) { main.innerHTML = '<p class="muted">Chargement…</p>'; return; }
    var mod = GC.modules[item.id];
    try {
      if (item.etape2 || !mod) {
        main.innerHTML = '<div class="card"><h3>' + u.esc(item.label) + '</h3><p>Ce module arrive à l\'<b>étape 2</b> du projet. ' +
          'Les données nécessaires sont déjà prévues dans la base.</p></div>';
      } else {
        mod.render(main, current.param);
      }
    } catch (e) {
      console.error(e);
      main.innerHTML = '<div class="card error"><h3>Erreur d\'affichage</h3><p>' + u.esc(e.message) + '</p></div>';
    }
    document.body.classList.remove('menu-open');
  }

  function updateHeader() {
    var mode = GC.config.mode();
    ui.$('#shop-name').textContent = GC.store.params.nom_boutique || 'Gestion commerciale';
    var m = ui.$('#mode');
    m.textContent = mode === 'connecte' ? 'Connecté (Supabase)' : 'Mode démo (données locales)';
    m.className = 'mode ' + mode;
    ui.$('#logout').hidden = mode !== 'connecte' || document.body.classList.contains('login');
  }

  function passerEnDemo() {
    GC.config.set({ mode: 'demo' });
    document.body.classList.remove('login');
    GC.store.initBackend();
    GC.app.reload();
  }

  /* Écran de connexion (mode connecté, aucune session ouverte sur cet appareil) */
  function ecranConnexion(message) {
    document.body.classList.add('login');
    ui.$('#page-title').textContent = 'Connexion';
    updateHeader();
    var main = ui.$('#view');
    main.innerHTML = '';
    var card = ui.el('<div class="card login-card"><h3>Connexion</h3>' +
      '<p class="muted">Identifiez-vous avec le compte créé dans Supabase (Authentication › Users).</p>' +
      (message ? '<p class="login-msg">' + u.esc(message) + '</p>' : '') +
      '<form novalidate>' + ui.form([
        { name: 'email', label: 'E-mail', type: 'email', required: true, cls: 'full' },
        { name: 'mdp', label: 'Mot de passe', type: 'password', required: true, cls: 'full' }
      ]) + '<div class="toolbar" style="margin-top:12px"><button class="btn primary" type="submit">Se connecter</button>' +
      '<button class="btn" type="button" data-demo>Essayer en mode démo</button></div></form></div>');
    main.appendChild(card);
    var inp = ui.$('input[name="email"]', card);
    inp.setAttribute('autocomplete', 'username');
    ui.$('input[name="mdp"]', card).setAttribute('autocomplete', 'current-password');
    inp.focus();
    ui.$('[data-demo]', card).onclick = passerEnDemo;
    ui.$('form', card).onsubmit = function (ev) {
      ev.preventDefault();
      var f = ui.values(card);
      if (!f.email || !f.mdp) { ui.toast('Saisissez l\'e-mail et le mot de passe.', 'err'); return; }
      var btn = ui.$('button[type="submit"]', card);
      btn.disabled = true;
      ui.busy(true, 'Connexion…');
      GC.store.backend.connexion(f.email, f.mdp).then(function () {
        ui.busy(false);
        document.body.classList.remove('login');
        demarrerConnecte();
      }, function (e) {
        ui.busy(false);
        btn.disabled = false;
        ui.toast(e.message || String(e), 'err');
      });
    };
  }

  /* Session présente : vérifier l'autorisation, charger, écouter les autres appareils */
  function demarrerConnecte() {
    var b = GC.store.backend;
    return GC.app.reload().then(function (ok) {
      if (!ok || GC.store.backend !== b || !b.ecouter) return;
      b.ecouter(function () {
        if (document.querySelector('.modal-back')) {
          ui.toast('Des données ont été modifiées sur un autre appareil : cliquez sur ⟳ Actualiser après votre saisie.', 'warn');
          return;
        }
        GC.store.load().then(function () { render(); ui.toast('Données mises à jour depuis un autre appareil.', 'ok'); },
          function (e) { ui.toast(e.message || String(e), 'err'); });
      });
    });
  }

  function demarrer() {
    var b;
    try { b = GC.store.initBackend(); } catch (e) {
      // Configuration Supabase incorrecte : on l'affiche clairement, sans masquer l'erreur
      console.error(e);
      GC.store.backend = new GC.LocalDb(GC.store.demoKey);
      GC.store.setData({});
      ui.$('#view').innerHTML = '<div class="card error"><h3>Configuration Supabase invalide</h3><p>' + u.esc(e.message || e) +
        '</p><p><button class="btn" id="go-demo">Passer en mode démo</button></p></div>';
      ui.$('#go-demo').onclick = passerEnDemo;
      return;
    }
    if (GC.config.mode() !== 'connecte') { GC.app.reload(); return; }
    b.surChangementSession(function (evt) {
      if (evt === 'SIGNED_OUT' && GC.store.backend === b) {
        b.arreterEcoute();
        GC.store.setData({});      // efface les données de l'écran
        GC.store.loaded = false;
        ecranConnexion('Vous êtes déconnecté.');
      }
    });
    ui.busy(true, 'Vérification de la session…');
    b.session().then(function (s) {
      ui.busy(false);
      if (s) demarrerConnecte(); else ecranConnexion();
    }, function (e) { ui.busy(false); ecranConnexion(e.message || String(e)); });
  }

  GC.app = {
    go: function (hash) { if (location.hash === hash) render(); else location.hash = hash; },
    refresh: render,
    /** Recharge toutes les données. Renvoie true si le chargement a réussi. */
    reload: function () {
      if (document.body.classList.contains('login')) return Promise.resolve(false);
      ui.busy(true, 'Chargement des données…');
      return GC.store.load().then(function () { ui.busy(false); updateHeader(); render(); return true; }, function (e) {
        ui.busy(false);
        ui.toast(e.message || String(e), 'err');
        if (e && e.code === 'AUTH' && GC.config.mode() === 'connecte') {
          GC.store.backend.session().then(function (s) {
            if (!s) { ecranConnexion(e.message); return; }
            GC.store.loaded = true; GC.store.setData({});
            ui.$('#view').innerHTML = '<div class="card error"><h3>Accès refusé</h3><p>' + u.esc(e.message || e) +
              '</p><p><button class="btn primary" id="go-logout">Se déconnecter</button> <button class="btn" id="go-demo">Passer en mode démo</button></p></div>';
            ui.$('#go-logout').onclick = GC.app.deconnexion;
            ui.$('#go-demo').onclick = passerEnDemo;
          });
          return false;
        }
        if (!GC.store.loaded) {
          ui.$('#view').innerHTML = '<div class="card error"><h3>Connexion impossible</h3><p>' + u.esc(e.message || e) +
            '</p><p><button class="btn primary" id="go-retry">Réessayer</button> <button class="btn" id="go-demo">Passer en mode démo</button></p></div>';
          GC.store.loaded = true; // permet d'ouvrir Paramètres
          GC.store.setData({});
          ui.$('#go-retry').onclick = function () { GC.store.loaded = false; GC.app.reload(); };
          ui.$('#go-demo').onclick = passerEnDemo;
        }
        return false;
      });
    },
    deconnexion: function () {
      var b = GC.store.backend;
      if (!b || !b.deconnexion) return;
      ui.busy(true, 'Déconnexion…');
      b.deconnexion().then(function () { ui.busy(false); }, function (e) { ui.busy(false); ui.toast(e.message || String(e), 'err'); });
    },
    /** Change de mode (démo / connecté) sur cet appareil puis redémarre. */
    changerMode: function (mode) {
      GC.config.set({ mode: mode });
      document.body.classList.remove('login');
      GC.store.loaded = false;
      demarrer();
    },
    menu: MENU
  };

  document.addEventListener('DOMContentLoaded', function () {
    buildMenu();
    ui.$('#burger').onclick = function () { document.body.classList.toggle('menu-open'); };
    ui.$('#reload').onclick = function () { GC.app.reload(); };
    ui.$('#logout').onclick = function () { GC.app.deconnexion(); };
    window.addEventListener('hashchange', function () { if (!document.body.classList.contains('login')) render(); });
    GC.store.onChange(function () { updateHeader(); });
    demarrer();
  });
})();
