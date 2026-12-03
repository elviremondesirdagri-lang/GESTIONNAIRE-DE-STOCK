/*
 * Client Supabase (mode CONNECTÉ) : même interface que la base démo (ping, loadAll, commit, audit),
 * plus la connexion (e-mail + mot de passe) et la synchronisation temps réel entre appareils.
 * Toutes les écritures passent par la fonction serveur commit_lot (voir supabase/schema.sql).
 */
(function () {
  var u = GC.u;
  var CODES = { AUTH: 1, REQUETE: 1, INTROUVABLE: 1, CONFLIT: 1, DOUBLON: 1, STOCK: 1, PAIEMENT: 1, AVOIR: 1, RETOUR: 1, REFERENCE: 1 };

  GC.supabaseConfigure = function () {
    var s = GC.SUPABASE || {};
    return !!(s.url && s.cle);
  };

  function SupabaseDb(cfg) {
    cfg = cfg || GC.SUPABASE || {};
    if (!window.supabase || !window.supabase.createClient) {
      throw new u.BizError('Bibliothèque Supabase absente (js/vendor/supabase.js).', 'CONFIG');
    }
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(String(cfg.url || ''))) {
      throw new u.BizError('Adresse du projet Supabase invalide dans js/config.js.', 'CONFIG');
    }
    if (/^sb_secret_|service_role/.test(String(cfg.cle || ''))) {
      // Protection : une clé secrète ne doit jamais être utilisée dans un navigateur
      throw new u.BizError('La clé de js/config.js est une clé SECRÈTE : remplacez-la par la clé publique (publishable/anon) et changez la clé secrète dans Supabase.', 'CONFIG');
    }
    this.client = window.supabase.createClient(cfg.url, cfg.cle, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'gc_auth' }
    });
    this.revision = 0;
    this.canal = null;
  }

  /** Transforme une erreur Supabase en BizError lisible ; signale les erreurs réseau. */
  function convertir(error) {
    var msg = (error && error.message) || String(error || 'Erreur inconnue.');
    if (error && CODES[error.hint]) return new u.BizError(msg, error.hint);
    if (error && (error.code === '42501' || error.code === 'PGRST301' || error.code === 'PGRST303' || /JWT/i.test(msg))) {
      return new u.BizError('Session expirée ou accès refusé : reconnectez-vous.', 'AUTH');
    }
    if (estReseau(error)) return new u.BizError('Connexion impossible à Supabase. Vérifiez Internet puis réessayez.', 'RESEAU');
    return new u.BizError('Erreur du serveur : ' + msg, 'SERVEUR');
  }

  function estReseau(error) {
    var msg = (error && error.message) || '';
    return !error || (!error.code && /fetch|network|réseau|timeout|Load failed/i.test(msg));
  }

  /** Appel d'une fonction serveur, avec une seule nouvelle tentative en cas de coupure réseau
   *  (sans risque de double écriture : chaque lot porte une clé d'idempotence). */
  SupabaseDb.prototype.rpc = function (nom, args) {
    var self = this;
    var essai = function (n) {
      return self.client.rpc(nom, args || {}).then(function (r) {
        if (r.error) {
          if (estReseau(r.error) && n < 1) return attendre(1200).then(function () { return essai(n + 1); });
          var err = convertir(r.error);
          err.apresCoupure = n > 0;
          throw err;
        }
        return r.data;
      }, function (e) {
        if (n < 1) return attendre(1200).then(function () { return essai(n + 1); });
        var err = convertir(e);
        err.apresCoupure = true;
        throw err;
      });
    };
    return essai(0);
  };

  function attendre(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }

  /* ---- Connexion ---- */
  SupabaseDb.prototype.session = function () {
    return this.client.auth.getSession().then(function (r) { return (r.data && r.data.session) || null; });
  };

  SupabaseDb.prototype.connexion = function (email, motDePasse) {
    return this.client.auth.signInWithPassword({ email: String(email || '').trim(), password: motDePasse || '' }).then(function (r) {
      if (r.error) {
        var m = r.error.message || '';
        if (/invalid login credentials/i.test(m)) throw new u.BizError('E-mail ou mot de passe incorrect.', 'AUTH');
        if (/email not confirmed/i.test(m)) throw new u.BizError('Adresse e-mail non confirmée dans Supabase (Authentication › Users).', 'AUTH');
        if (estReseau(r.error) || r.error.status === 0) throw new u.BizError('Connexion impossible à Supabase. Vérifiez Internet.', 'RESEAU');
        throw new u.BizError('Connexion refusée : ' + m, 'AUTH');
      }
      return r.data.session;
    });
  };

  SupabaseDb.prototype.deconnexion = function () {
    this.arreterEcoute();
    return this.client.auth.signOut().then(function (r) { if (r.error) throw convertir(r.error); });
  };

  SupabaseDb.prototype.surChangementSession = function (fn) {
    this.client.auth.onAuthStateChange(function (evt, session) { fn(evt, session); });
  };

  /* ---- Interface commune avec la base démo ---- */
  SupabaseDb.prototype.ping = function () {
    return this.rpc('statut_connexion').then(function (r) {
      if (!r || !r.connecte) throw new u.BizError('Non connecté : identifiez-vous.', 'AUTH');
      if (!r.autorise) throw new u.BizError("Ce compte n'est pas autorisé à utiliser l'application (voir le guide d'installation, étape « propriétaire »).", 'AUTH');
      return { ok: true, nom: r.boutique || 'Supabase' };
    });
  };

  SupabaseDb.prototype.loadAll = function () {
    var self = this;
    return this.rpc('charger_tout').then(function (r) { self.revision = Number(r.revision) || 0; return r; });
  };

  SupabaseDb.prototype.commit = function (cs) {
    var self = this;
    return this.rpc('commit_lot', { lot: cs, appareil: GC.config.appareil() }).then(function (r) {
      self.revision = Math.max(self.revision, Number(r.revision) || 0);
      return r;
    }, function (e) {
      // Coupure pendant l'envoi puis « déjà enregistré » à la 2e tentative : le 1er envoi a bien abouti.
      if (e.code === 'DOUBLON' && e.apresCoupure) return { ok: true, rows: {}, recharger: true };
      throw e;
    });
  };

  SupabaseDb.prototype.audit = function (lim) { return this.rpc('journal_audit', { limite: lim || 200 }); };

  /* ---- Temps réel : prévenir quand un AUTRE appareil a enregistré quelque chose ---- */
  SupabaseDb.prototype.ecouter = function (fn) {
    var self = this;
    this.arreterEcoute();
    this.canal = this.client.channel('gc-revisions')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'revisions' }, function (p) {
        var n = p && p.new;
        if (!n || Number(n.valeur) <= self.revision) return;
        if (n.appareil === GC.config.appareil()) { self.revision = Number(n.valeur); return; }
        fn(n);
      })
      .subscribe();
  };

  SupabaseDb.prototype.arreterEcoute = function () {
    if (this.canal) { try { this.client.removeChannel(this.canal); } catch (e) { console.error(e); } this.canal = null; }
  };

  GC.SupabaseDb = SupabaseDb;
})();
