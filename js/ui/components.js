/* Composants d'interface : modales, notifications, tableaux, champs, exécution sécurisée des actions. */
(function (ui) {
  var u = GC.u;

  ui.el = function (html) {
    var t = document.createElement('template');
    t.innerHTML = String(html).trim();
    return t.content.firstElementChild;
  };
  ui.$ = function (sel, root) { return (root || document).querySelector(sel); };
  ui.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ---------- Notifications ---------- */
  ui.toast = function (msg, type) {
    var box = ui.$('#toasts');
    var t = ui.el('<div class="toast ' + (type || 'ok') + '" role="status">' + u.esc(msg) + '</div>');
    box.appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 300); }, type === 'err' ? 7000 : 3500);
  };

  /* ---------- Occupation (bloque les doubles clics) ---------- */
  var busyCount = 0;
  ui.busy = function (on, label) {
    busyCount = Math.max(0, busyCount + (on ? 1 : -1));
    var b = ui.$('#busy');
    b.hidden = busyCount === 0;
    if (label) ui.$('#busy-label').textContent = label;
  };

  /* ---------- Modales ---------- */
  ui.modal = function (opts) {
    var m = ui.el(
      '<div class="modal-back"><div class="modal ' + (opts.wide ? 'wide' : '') + '" role="dialog" aria-modal="true">' +
      '<div class="modal-head"><h2>' + u.esc(opts.title) + '</h2><button class="icon-btn" data-close aria-label="Fermer">✕</button></div>' +
      '<div class="modal-body"></div><div class="modal-foot"></div></div></div>');
    var body = ui.$('.modal-body', m), foot = ui.$('.modal-foot', m);
    if (typeof opts.body === 'string') body.innerHTML = opts.body; else if (opts.body) body.appendChild(opts.body);
    var close = function () { m.remove(); document.removeEventListener('keydown', esc); if (opts.onClose) opts.onClose(); };
    var esc = function (e) { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc);
    ui.$$('[data-close]', m).forEach(function (b) { b.onclick = close; });
    (opts.buttons || []).forEach(function (bt) {
      var b = ui.el('<button class="btn ' + (bt.cls || '') + '">' + u.esc(bt.label) + '</button>');
      b.onclick = function () { bt.onClick ? bt.onClick(close, b) : close(); };
      foot.appendChild(b);
    });
    document.body.appendChild(m);
    var first = ui.$('input:not([type=hidden]),select,textarea', body);
    if (first) setTimeout(function () { first.focus(); }, 30);
    return { el: m, body: body, close: close };
  };

  ui.confirm = function (title, message, okLabel) {
    return new Promise(function (resolve) {
      var done = false;
      ui.modal({
        title: title, body: '<p>' + u.esc(message) + '</p>',
        onClose: function () { if (!done) resolve(false); },
        buttons: [
          { label: 'Annuler', onClick: function (c) { c(); } },
          { label: okLabel || 'Confirmer', cls: 'primary', onClick: function (c) { done = true; c(); resolve(true); } }
        ]
      });
    });
  };

  /** Demande un texte (ex. motif d'annulation). */
  ui.prompt = function (title, label, okLabel) {
    return new Promise(function (resolve) {
      var done = false;
      var m = ui.modal({
        title: title, body: '<label class="field"><span>' + u.esc(label) + '</span><textarea rows="3" name="v"></textarea></label>',
        onClose: function () { if (!done) resolve(null); },
        buttons: [
          { label: 'Annuler', onClick: function (c) { c(); } },
          { label: okLabel || 'Valider', cls: 'primary', onClick: function (c) {
            var v = ui.$('textarea', m.body).value.trim();
            if (!v) { ui.toast('Ce champ est obligatoire.', 'err'); return; }
            done = true; c(); resolve(v);
          } }
        ]
      });
    });
  };

  /**
   * Exécute une action métier : construit le lot (build), l'envoie, gère erreurs et doublons probables.
   * build(force) doit renvoyer une GC.Tx. Renvoie une promesse résolue à true en cas de succès.
   */
  ui.run = function (build, successMsg, opts) {
    opts = opts || {};
    var tx;
    try { tx = build(false); } catch (e) { return handleErr(e, build, successMsg, opts); }
    if (opts.idem) tx.idem = opts.idem;
    ui.busy(true, 'Enregistrement…');
    return GC.store.commit(tx).then(function () {
      ui.busy(false);
      if (successMsg) ui.toast(successMsg, 'ok');
      return true;
    }, function (e) {
      ui.busy(false);
      return handleErr(e, build, successMsg, opts);
    });
  };

  function handleErr(e, build, successMsg, opts) {
    if (e && e.code === 'DOUBLON_PROBABLE' && !opts.forced) {
      return ui.confirm('Doublon possible', e.message, 'Enregistrer quand même').then(function (ok) {
        if (!ok) return false;
        return ui.run(function () { return build(true); }, successMsg, { idem: opts.idem, forced: true });
      });
    }
    if (!(e instanceof u.BizError)) console.error(e);
    var msg = e && e.message ? e.message : String(e);
    if (e && e.code === 'CONFLIT') msg += ' (données rechargées)';
    ui.toast(msg, 'err');
    return Promise.resolve(false);
  }

  /* ---------- Champs de formulaire ---------- */
  ui.options = function (items, selected, placeholder) {
    var html = placeholder !== undefined ? '<option value="">' + u.esc(placeholder) + '</option>' : '';
    return html + items.map(function (it) {
      var v = typeof it === 'object' ? it.value : it, l = typeof it === 'object' ? it.label : it;
      return '<option value="' + u.esc(v) + '"' + (String(v) === String(selected) ? ' selected' : '') + '>' + u.esc(l) + '</option>';
    }).join('');
  };

  ui.field = function (f) {
    var v = f.value === undefined || f.value === null ? '' : f.value;
    var req = f.required ? ' required' : '';
    var lab = '<span>' + u.esc(f.label) + (f.required ? ' <b class="req">*</b>' : '') + '</span>';
    var input;
    if (f.type === 'select') input = '<select name="' + f.name + '"' + req + '>' + ui.options(f.options || [], v, f.placeholder) + '</select>';
    else if (f.type === 'textarea') input = '<textarea name="' + f.name + '" rows="' + (f.rows || 2) + '">' + u.esc(v) + '</textarea>';
    else if (f.type === 'checkbox') return '<label class="check ' + (f.cls || '') + '"><input type="checkbox" name="' + f.name + '"' + (v ? ' checked' : '') + '> ' + u.esc(f.label) + '</label>';
    else input = '<input type="' + (f.type || 'text') + '" name="' + f.name + '" value="' + u.esc(v) + '"' + req +
      (f.type === 'number' ? ' step="' + (f.step || 'any') + '"' + (f.min !== undefined ? ' min="' + f.min + '"' : '') + ' inputmode="decimal"' : '') +
      (f.placeholder ? ' placeholder="' + u.esc(f.placeholder) + '"' : '') + '>';
    return '<label class="field ' + (f.cls || '') + '">' + lab + input + (f.help ? '<small>' + u.esc(f.help) + '</small>' : '') + '</label>';
  };

  ui.form = function (fields) { return '<div class="grid-form">' + fields.map(ui.field).join('') + '</div>'; };

  ui.values = function (root) {
    var o = {};
    ui.$$('[name]', root).forEach(function (i) {
      if (i.closest('[data-skip]')) return;
      o[i.name] = i.type === 'checkbox' ? i.checked : i.value;
    });
    return o;
  };

  /* ---------- Tableau avec recherche ---------- */
  /**
   * cols: [{ label, get(row) -> texte brut, html(row) -> html optionnel, cls, sort }]
   * opts: { empty, onRow(row), search: true, pageSize }
   */
  ui.table = function (cols, rows, opts) {
    opts = opts || {};
    var wrap = ui.el('<div class="table-wrap"></div>');
    var state = { q: '', page: 0, sort: null, dir: 1 };
    var size = opts.pageSize || 50;
    if (opts.search !== false) {
      var s = ui.el('<input class="search" type="search" placeholder="Rechercher…" aria-label="Rechercher">');
      s.oninput = function () { state.q = u.norm(s.value); state.page = 0; draw(); };
      wrap.appendChild(s);
    }
    var holder = ui.el('<div></div>');
    wrap.appendChild(holder);

    function draw() {
      var list = rows;
      if (state.q) list = list.filter(function (r) { return cols.some(function (c) { return u.norm(c.get ? c.get(r) : '').indexOf(state.q) >= 0; }); });
      if (state.sort !== null) {
        var c = cols[state.sort];
        list = list.slice().sort(function (a, b) {
          var x = c.sort ? c.sort(a) : (c.get ? c.get(a) : ''), y = c.sort ? c.sort(b) : (c.get ? c.get(b) : '');
          return (x > y ? 1 : x < y ? -1 : 0) * state.dir;
        });
      }
      var pages = Math.max(1, Math.ceil(list.length / size));
      state.page = Math.min(state.page, pages - 1);
      var slice = list.slice(state.page * size, state.page * size + size);
      var html = '<table class="tbl"><thead><tr>' + cols.map(function (c, i) {
        return '<th class="' + (c.cls || '') + '" data-i="' + i + '">' + u.esc(c.label) + (state.sort === i ? (state.dir > 0 ? ' ▲' : ' ▼') : '') + '</th>';
      }).join('') + '</tr></thead><tbody>';
      if (!slice.length) html += '<tr><td colspan="' + cols.length + '" class="empty">' + u.esc(opts.empty || 'Aucune donnée.') + '</td></tr>';
      slice.forEach(function (r, i) {
        html += '<tr data-r="' + i + '"' + (opts.onRow ? ' class="clickable" tabindex="0"' : '') + '>' + cols.map(function (c) {
          return '<td class="' + (c.cls || '') + '">' + (c.html ? c.html(r) : u.esc(c.get ? c.get(r) : '')) + '</td>';
        }).join('') + '</tr>';
      });
      html += '</tbody></table>';
      if (pages > 1) html += '<div class="pager"><button class="btn sm" data-p="-1"' + (state.page === 0 ? ' disabled' : '') + '>◀</button> Page ' + (state.page + 1) + ' / ' + pages + ' <button class="btn sm" data-p="1"' + (state.page >= pages - 1 ? ' disabled' : '') + '>▶</button></div>';
      html += '<div class="count">' + list.length + ' ligne(s)</div>';
      holder.innerHTML = html;
      ui.$$('th', holder).forEach(function (th) {
        th.onclick = function () { var i = +th.dataset.i; if (state.sort === i) state.dir = -state.dir; else { state.sort = i; state.dir = 1; } draw(); };
      });
      ui.$$('[data-p]', holder).forEach(function (b) { b.onclick = function () { state.page += +b.dataset.p; draw(); }; });
      if (opts.onRow) ui.$$('tbody tr[data-r]', holder).forEach(function (tr) {
        var go = function () { opts.onRow(slice[+tr.dataset.r]); };
        tr.onclick = function (e) { if (!e.target.closest('button,a,input,select')) go(); };
        tr.onkeydown = function (e) { if (e.key === 'Enter') go(); };
      });
      if (opts.afterDraw) opts.afterDraw(holder, slice);
    }
    draw();
    return wrap;
  };

  ui.badge = function (text, kind) { return '<span class="badge ' + (kind || '') + '">' + u.esc(text) + '</span>'; };
  ui.statutBadge = function (s) {
    var k = { 'Brouillon': 'muted', 'Confirmée': 'info', 'En préparation': 'info', 'Expédiée': 'info', 'Livrée': 'good', 'Annulée': 'bad', 'Annulé': 'bad',
      'Commandé': 'info', 'Partiellement reçu': 'warn', 'Reçu': 'good', 'Clôturé': 'muted', 'Payé': 'good', 'Partiel': 'warn', 'Non payé': 'bad',
      'Validé': 'good', 'Rupture': 'bad', 'Stock bas': 'warn', 'OK': 'good' }[s];
    return ui.badge(s, k);
  };

  /* ---------- Sélecteur de variante avec recherche (liste déroulante filtrable) ---------- */
  ui.varianteOptions = function (opts) {
    opts = opts || {};
    var produits = u.byId(GC.store.rows('Produits'));
    return GC.store.rows('Variantes').filter(function (v) {
      var p = produits[v.produit_id];
      return v.actif !== false && p && p.actif !== false;
    }).map(function (v) {
      var dispo = GC.logic.stock.disponible(v);
      return { value: v.id, label: GC.logic.stock.libelle(v, produits) + ' [' + v.sku + ']' + (opts.stock ? ' — dispo ' + u.qty(dispo) : '') };
    }).sort(function (a, b) { return a.label.localeCompare(b.label, 'fr'); });
  };
})(GC.ui = GC.ui || {});
