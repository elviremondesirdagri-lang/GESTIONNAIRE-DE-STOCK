/*
 * Tx : construit un lot d'écritures atomique (un "commit") à partir d'un instantané des données.
 * - get(table, id) renvoie la ligne telle qu'elle sera APRÈS les modifications déjà préparées,
 *   ce qui permet d'enchaîner plusieurs mouvements de stock sur la même variante.
 * - Chaque mise à jour porte la version lue : le serveur refuse si quelqu'un a modifié entre-temps.
 * - Le résultat (build) est envoyé tel quel au serveur (ou à la base locale de démo).
 */
(function () {
  var u = GC.u;

  function Tx(db, label) {
    this.db = db;
    this.label = label || '';
    this.inserts = [];
    this.updates = {};   // clé table|id -> {table,id,version,set}
    this.order = [];
    this.pending = {};   // clé table|id -> ligne insérée
  }

  Tx.prototype.rows = function (table) { return this.db[table] || []; };

  Tx.prototype.find = function (table, id) {
    var k = table + '|' + id;
    if (this.pending[k]) return this.pending[k];
    var rows = this.rows(table);
    for (var i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i];
    return null;
  };

  /** Ligne courante (base + modifications en attente). */
  Tx.prototype.get = function (table, id) {
    var base = this.find(table, id);
    if (!base) return null;
    var up = this.updates[table + '|' + id];
    if (!up) return base;
    var r = {};
    Object.keys(base).forEach(function (k) { r[k] = base[k]; });
    Object.keys(up.set).forEach(function (k) { r[k] = up.set[k]; });
    return r;
  };

  /** Toutes les lignes d'une table (existantes avec modifications + insérées dans ce lot), filtrées. */
  Tx.prototype.all = function (table, filter) {
    var self = this, out = [];
    this.rows(table).forEach(function (r) { var cur = self.get(table, r.id); if (!filter || filter(cur)) out.push(cur); });
    this.inserts.forEach(function (op) { if (op.table === table && (!filter || filter(op.row))) out.push(op.row); });
    return out;
  };

  Tx.prototype.insert = function (table, row, refPrefix) {
    if (!row.id) row.id = u.uid();
    var op = { table: table, row: row };
    if (refPrefix) { op.refPrefix = refPrefix; if (!row.ref) row.ref = ''; }
    this.inserts.push(op);
    this.pending[table + '|' + row.id] = row;
    return row;
  };

  Tx.prototype.update = function (table, id, set) {
    var k = table + '|' + id;
    if (this.pending[k]) { // ligne créée dans ce même lot : on modifie directement l'insertion
      Object.keys(set).forEach(function (f) { this.pending[k][f] = set[f]; }, this);
      return;
    }
    var base = this.find(table, id);
    if (!base) u.fail(table + ' introuvable (' + id + ').');
    if (!this.updates[k]) { this.updates[k] = { table: table, id: id, version: base.version, set: {} }; this.order.push(k); }
    Object.keys(set).forEach(function (f) { this.updates[k].set[f] = set[f]; }, this);
  };

  Tx.prototype.isEmpty = function () { return !this.inserts.length && !this.order.length; };

  Tx.prototype.build = function () {
    var self = this;
    return {
      // idem peut être fixé par le formulaire à son ouverture : deux envois du même formulaire = même clé
      idem: this.idem || u.uid('op'),
      label: this.label,
      inserts: this.inserts,
      updates: this.order.map(function (k) { return self.updates[k]; })
    };
  };

  GC.Tx = Tx;
})();
