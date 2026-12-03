/* Espace de noms global et utilitaires de base (aucune dépendance). */
var GC = window.GC || {};
window.GC = GC;
GC.logic = GC.logic || {};
GC.modules = GC.modules || {};

(function (u) {
  /** Erreur métier : message affichable tel quel à l'utilisateur. */
  function BizError(message, code) {
    this.name = 'BizError';
    this.message = message;
    this.code = code || 'METIER';
  }
  BizError.prototype = Object.create(Error.prototype);
  u.BizError = BizError;
  u.fail = function (msg, code) { throw new BizError(msg, code); };

  /** Identifiant unique (aléatoire, sûr même hors HTTPS). */
  u.uid = function (prefix) {
    var b = new Uint8Array(10);
    (window.crypto || window.msCrypto).getRandomValues(b);
    var s = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return (prefix ? prefix + '_' : '') + Date.now().toString(36) + s;
  };

  /** Arrondi monétaire sûr (évite 0.1+0.2). */
  u.round = function (x, dec) {
    var d = dec === undefined ? 2 : dec;
    var f = Math.pow(10, d);
    return Math.round((Number(x) || 0) * f + (x >= 0 ? 1e-9 : -1e-9)) / f;
  };
  u.num = function (x) { var n = Number(String(x === undefined || x === null ? '' : x).replace(',', '.').replace(/\s/g, '')); return isFinite(n) ? n : 0; };
  u.sum = function (arr, fn) { return arr.reduce(function (s, x) { return s + (fn ? fn(x) : x); }, 0); };

  /** Format monétaire selon paramètres (devise, décimales). */
  u.money = function (x, opts) {
    var p = (GC.store && GC.store.params) || {};
    var dec = opts && opts.dec !== undefined ? opts.dec : u.num(p.decimales || 0);
    var s = (Number(x) || 0).toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    return s.replace(/ | /g, ' ') + ' ' + (p.devise || 'FCFA');
  };
  u.qty = function (x) { return (Number(x) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 3 }).replace(/ | /g, ' '); };
  u.pct = function (x) { return (isFinite(x) ? (x * 100).toFixed(1) : '0.0').replace('.', ',') + ' %'; };

  /* ---------- Dates (format interne : 'AAAA-MM-JJ' pour les dates métier) ---------- */
  function pad(n) { return ('0' + n).slice(-2); }
  u.dateKey = function (d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  u.today = function () { return u.dateKey(new Date()); };
  u.nowIso = function () { return new Date().toISOString(); };
  /** Horodatage en heure locale 'AAAA-MM-JJTHH:MM:SS' (pour que la date affichée = la date du commerçant). */
  u.nowLocal = function () { var d = new Date(); return u.dateKey(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); };
  u.parseDate = function (s) { var p = String(s).slice(0, 10).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); };
  u.addDays = function (s, n) { var d = u.parseDate(s); d.setDate(d.getDate() + n); return u.dateKey(d); };
  u.frDate = function (s) { if (!s) return ''; var p = String(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s; };
  u.inRange = function (s, from, to) { var k = String(s || '').slice(0, 10); return k && (!from || k >= from) && (!to || k <= to); };

  /** Périodes prédéfinies pour les filtres. */
  u.periode = function (code, custom) {
    var t = u.today(), d = new Date();
    switch (code) {
      case 'jour': return { from: t, to: t, label: "Aujourd'hui" };
      case '7j': return { from: u.addDays(t, -6), to: t, label: '7 derniers jours' };
      case '30j': return { from: u.addDays(t, -29), to: t, label: '30 derniers jours' };
      case 'mois': return { from: t.slice(0, 8) + '01', to: t, label: 'Ce mois' };
      case 'mois_prec': {
        var a = new Date(d.getFullYear(), d.getMonth() - 1, 1), b = new Date(d.getFullYear(), d.getMonth(), 0);
        return { from: u.dateKey(a), to: u.dateKey(b), label: 'Mois précédent' };
      }
      case 'annee': return { from: t.slice(0, 4) + '-01-01', to: t, label: 'Cette année' };
      case 'perso': return { from: (custom && custom.from) || t, to: (custom && custom.to) || t, label: 'Personnalisée' };
      default: return { from: '', to: '', label: 'Tout' };
    }
  };

  /* ---------- Divers ---------- */
  u.esc = function (s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  u.list = function (csv) { return String(csv || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); };
  u.clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  u.byId = function (rows) { var m = {}; (rows || []).forEach(function (r) { m[r.id] = r; }); return m; };
  u.slug = function (s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '');
  };
  u.norm = function (s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
})(GC.u = GC.u || {});
