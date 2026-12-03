/*
 * Tests du connecteur Supabase (js/core/supabase.js) avec un FAUX client Supabase :
 * aucun appel réseau. On vérifie la traduction des erreurs du serveur, la nouvelle tentative après coupure,
 * la protection contre les clés secrètes, la connexion et le filtrage des notifications temps réel.
 * (Les règles du serveur lui-même sont testées par supabase/tests.sql, dans Supabase.)
 */
(function () {
  var CFG = { url: 'https://exemple-projet.supabase.co', cle: 'sb_publishable_test' };

  /** Installe un faux client ; reponses = liste des réponses successives à client.rpc(). */
  function faux(reponses, auth) {
    var appels = [], handler = null;
    var client = {
      rpc: function (nom, args) {
        appels.push({ nom: nom, args: JSON.parse(JSON.stringify(args)) });
        var r = reponses.shift();
        return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
      },
      auth: {
        getSession: function () { return Promise.resolve({ data: { session: null }, error: null }); },
        signInWithPassword: function () { return Promise.resolve(auth || { data: { session: { user: { email: 'x@y.z' } } }, error: null }); },
        signOut: function () { return Promise.resolve({ error: null }); },
        onAuthStateChange: function () {}
      },
      channel: function () {
        var ch = { on: function (a, b, fn) { handler = fn; return ch; }, subscribe: function () { return ch; } };
        return ch;
      },
      removeChannel: function () {}
    };
    window.supabase = { createClient: function () { return client; } };
    return { appels: appels, emettre: function (p) { handler(p); } };
  }
  function lot() { return { idem: 'op-test-1', label: 'Test', inserts: [], updates: [] }; }

  test('Supabase : une clé secrète ou une adresse invalide est refusée dans le navigateur', function () {
    faux([]);
    throws(function () { new GC.SupabaseDb({ url: CFG.url, cle: 'sb_secret_abcdef' }); }, 'CONFIG');
    throws(function () { new GC.SupabaseDb({ url: 'http://pirate.example.com', cle: CFG.cle }); }, 'CONFIG');
    ok(new GC.SupabaseDb(CFG), 'clé publique acceptée');
  });

  test('Supabase : un refus du serveur garde son code métier et son message', function () {
    faux([{ data: null, error: { message: 'Stock insuffisant pour TSH-M (physique 0, réservé 0).', hint: 'STOCK', code: 'P0001' } }]);
    var db = new GC.SupabaseDb(CFG);
    return rejects(db.commit(lot()), 'STOCK').then(function (e) { ok(/TSH-M/.test(e.message), 'message conservé'); });
  });

  test('Supabase : coupure réseau → une seule nouvelle tentative, avec la MÊME clé anti-doublon', function () {
    var f = faux([{ data: null, error: { message: 'TypeError: Failed to fetch', code: '' } },
      { data: { ok: true, rows: { Categories: [{ id: 'c1' }] }, revision: 7 }, error: null }]);
    var db = new GC.SupabaseDb(CFG);
    return db.commit(lot()).then(function (r) {
      eq(f.appels.length, 2);
      eq(f.appels[0].args.lot.idem, f.appels[1].args.lot.idem, 'même clé');
      eq(r.rows.Categories[0].id, 'c1');
      eq(db.revision, 7);
    });
  });

  test('Supabase : coupure puis « déjà enregistré » = succès (le 1er envoi avait abouti) → rechargement demandé', function () {
    faux([{ data: null, error: { message: 'Failed to fetch', code: '' } },
      { data: null, error: { message: 'Cette opération a déjà été enregistrée (double envoi bloqué).', hint: 'DOUBLON', code: 'P0001' } }]);
    return new GC.SupabaseDb(CFG).commit(lot()).then(function (r) { eq(r.recharger, true); });
  });

  test('Supabase : double envoi sans coupure → refus DOUBLON visible', function () {
    faux([{ data: null, error: { message: 'Cette opération a déjà été enregistrée (double envoi bloqué).', hint: 'DOUBLON', code: 'P0001' } }]);
    return rejects(new GC.SupabaseDb(CFG).commit(lot()), 'DOUBLON');
  });

  test('Supabase : réseau toujours coupé → erreur RESEAU claire (pas d\'échec silencieux)', function () {
    faux([new TypeError('Failed to fetch'), new TypeError('Failed to fetch')]);
    return rejects(new GC.SupabaseDb(CFG).loadAll(), 'RESEAU').then(function (e) { ok(/Internet/.test(e.message)); });
  });

  test('Supabase : session expirée (JWT) → AUTH ; compte non autorisé → AUTH', function () {
    faux([{ data: null, error: { message: 'JWT expired', code: 'PGRST301' } },
      { data: { ok: true, connecte: true, autorise: false }, error: null }]);
    var db = new GC.SupabaseDb(CFG);
    return rejects(db.loadAll(), 'AUTH').then(function () { return rejects(db.ping(), 'AUTH'); });
  });

  test('Supabase : mauvais mot de passe → message clair', function () {
    faux([], { data: {}, error: { message: 'Invalid login credentials', status: 400 } });
    return rejects(new GC.SupabaseDb(CFG).connexion('a@b.c', 'faux'), 'AUTH').then(function (e) {
      eq(e.message, 'E-mail ou mot de passe incorrect.');
    });
  });

  test('Supabase : temps réel — seules les modifications d\'un AUTRE appareil déclenchent un rechargement', function () {
    var f = faux([{ data: { ok: true, data: {}, revision: 10 }, error: null }]);
    var db = new GC.SupabaseDb(CFG), recus = [];
    return db.loadAll().then(function () {
      db.ecouter(function (n) { recus.push(n.valeur); });
      f.emettre({ new: { valeur: 11, appareil: GC.config.appareil() } });   // mon propre enregistrement
      f.emettre({ new: { valeur: 9, appareil: 'Autre' } });                 // ancien, déjà chargé
      f.emettre({ new: { valeur: 12, appareil: 'Autre' } });                // nouveau, autre appareil
      eq(recus, [12]);
    });
  });
})();
