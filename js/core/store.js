/*
 * Configuration locale de l'appareil + magasin de données en mémoire.
 * GC.store.data contient toutes les tables chargées ; GC.store.commit(tx) envoie un lot
 * à Supabase (ou à la base démo) puis fusionne les lignes renvoyées.
 */
(function () {
  var u = GC.u;
  var CFG_KEY = 'gc_config';
  var DEMO_KEY = 'gc_demo_db';

  GC.config = {
    get: function () {
      try { return JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); } catch (e) { return {}; }
    },
    set: function (patch) {
      var c = GC.config.get();
      Object.keys(patch).forEach(function (k) { c[k] = patch[k]; });
      localStorage.setItem(CFG_KEY, JSON.stringify(c));
      return c;
    },
    /** 'connecte' (Supabase) par défaut dès que js/config.js est rempli ; 'demo' si choisi sur cet appareil. */
    mode: function () {
      var c = GC.config.get();
      if (c.mode === 'demo' || !GC.supabaseConfigure || !GC.supabaseConfigure()) return 'demo';
      return 'connecte';
    },
    appareil: function () {
      var c = GC.config.get();
      if (!c.appareil) c = GC.config.set({ appareil: 'Appareil-' + u.uid().slice(-6) });
      return c.appareil;
    }
  };

  var listeners = [];

  var store = {
    data: {},
    params: {},
    backend: null,
    loaded: false,
    demoKey: DEMO_KEY,

    useBackend: function (b) { store.backend = b; },

    initBackend: function () {
      if (store.backend && store.backend.arreterEcoute) store.backend.arreterEcoute();
      store.backend = GC.config.mode() === 'connecte' ? new GC.SupabaseDb(GC.SUPABASE) : new GC.LocalDb(DEMO_KEY);
      return store.backend;
    },

    load: function () {
      return store.backend.loadAll().then(function (res) {
        store.setData(res.data);
        return store.data;
      });
    },

    setData: function (data) {
      store.data = data || {};
      ['Parametres', 'Comptes', 'Categories', 'Produits', 'Variantes', 'Clients', 'Fournisseurs', 'Ventes',
        'VentesLignes', 'Achats', 'AchatsLignes', 'Paiements', '_Mouvements',
        'Depenses', 'Retours', 'RetoursLignes', 'Avoirs', 'Inventaires', 'InventairesLignes'].forEach(function (t) {
        if (!store.data[t]) store.data[t] = [];
      });
      store.computeParams();
      store.loaded = true;
      store.emit();
    },

    computeParams: function () {
      var p = {};
      store.data.Parametres.forEach(function (r) { p[r.id] = r.valeur; });
      store.params = p;
    },

    /** Envoie un lot. En cas de conflit ou de doublon, recharge les données avant de propager l'erreur. */
    commit: function (tx) {
      if (tx.isEmpty()) return Promise.resolve({ ok: true, rows: {} });
      var cs = tx.build();
      return store.backend.commit(cs).then(function (res) {
        if (res.recharger) return store.load().then(function () { return res; });
        store.merge(res.rows || {});
        return res;
      }, function (e) {
        if (e && (e.code === 'CONFLIT' || e.code === 'DOUBLON')) {
          return store.load().then(function () { throw e; }, function () { throw e; });
        }
        throw e;
      });
    },

    merge: function (rowsByTable) {
      Object.keys(rowsByTable).forEach(function (t) {
        var rows = store.data[t] || (store.data[t] = []);
        var idx = {};
        rows.forEach(function (r, i) { idx[r.id] = i; });
        rowsByTable[t].forEach(function (r) {
          if (idx[r.id] !== undefined) rows[idx[r.id]] = r; else rows.push(r);
        });
      });
      if (rowsByTable.Parametres) store.computeParams();
      store.emit();
    },

    onChange: function (fn) { listeners.push(fn); },
    emit: function () { listeners.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } }); },

    /* Accès pratiques */
    rows: function (t) { return store.data[t] || []; },
    get: function (t, id) { var r = store.rows(t); for (var i = 0; i < r.length; i++) if (r[i].id === id) return r[i]; return null; },
    tx: function (label) { return new GC.Tx(store.data, label); }
  };

  GC.store = store;
})();
