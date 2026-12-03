/*
 * Graphiques SVG légers, une seule série (pas de légende nécessaire : le titre nomme la série).
 * Barres fines à bout arrondi ancrées sur la ligne de base, grille discrète, infobulle au survol,
 * et chaque graphique a sa vue tableau (accessibilité).
 */
(function (ch) {
  var u = GC.u, ui = GC.ui;

  function tip() {
    var t = ui.$('#chart-tip');
    if (!t) { t = ui.el('<div id="chart-tip" class="chart-tip" role="tooltip" hidden></div>'); document.body.appendChild(t); }
    return t;
  }
  function showTip(e, html) {
    var t = tip(); t.innerHTML = html; t.hidden = false;
    var x = e.clientX + 14, y = e.clientY - 10;
    if (x + 220 > window.innerWidth) x = e.clientX - 230;
    t.style.left = x + 'px'; t.style.top = y + 'px';
  }
  function hideTip() { tip().hidden = true; }

  function niceMax(v) {
    if (v <= 0) return 1;
    var p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
  }
  function short(v) {
    var a = Math.abs(v);
    if (a >= 1e9) return (v / 1e9).toFixed(1).replace('.0', '') + ' Md';
    if (a >= 1e6) return (v / 1e6).toFixed(1).replace('.0', '') + ' M';
    if (a >= 1e3) return (v / 1e3).toFixed(1).replace('.0', '') + ' k';
    return String(Math.round(v));
  }

  /** Histogramme vertical (évolution dans le temps). points = [{x:'AAAA-MM-JJ' ou 'AAAA-MM', y}] */
  ch.columns = function (points, opts) {
    opts = opts || {};
    var W = 640, H = 220, L = 48, R = 8, T = 10, B = 28;
    var max = niceMax(Math.max.apply(null, points.map(function (p) { return p.y; }).concat([0])));
    var n = Math.max(points.length, 1), slot = (W - L - R) / n, bw = Math.max(2, Math.min(24, slot * 0.6));
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart" role="img" aria-label="' + u.esc(opts.title || '') + '">';
    for (var g = 0; g <= 4; g++) {
      var gy = T + (H - T - B) * (1 - g / 4);
      svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '" class="' + (g === 0 ? 'axis' : 'grid') + '"/>';
      svg += '<text x="' + (L - 6) + '" y="' + (gy + 4) + '" class="tick" text-anchor="end">' + short(max * g / 4) + '</text>';
    }
    var every = Math.ceil(n / 8);
    points.forEach(function (p, i) {
      var h = (H - T - B) * (p.y / max), x = L + slot * i + (slot - bw) / 2, y = H - B - h;
      var r = Math.min(4, bw / 2, h);
      if (h > 0) {
        svg += '<path class="bar" d="M' + x + ',' + (H - B) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y +
          'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + y + ' ' + (x + bw) + ',' + (y + r) + 'V' + (H - B) + 'Z"/>';
      }
      svg += '<rect class="hit" x="' + (L + slot * i) + '" y="' + T + '" width="' + slot + '" height="' + (H - T - B) + '" data-i="' + i + '"/>';
      if (i % every === 0) svg += '<text x="' + (L + slot * i + slot / 2) + '" y="' + (H - 8) + '" class="tick" text-anchor="middle">' + u.esc(label(p.x)) + '</text>';
    });
    svg += '</svg>';
    var box = ui.el('<div class="chart-box">' + svg + '</div>');
    ui.$$('.hit', box).forEach(function (r) {
      var p = points[+r.dataset.i];
      r.onmousemove = function (e) { showTip(e, '<b>' + u.esc(fullLabel(p.x)) + '</b><br>' + u.esc(u.money(p.y))); };
      r.onmouseleave = hideTip;
    });
    return withTable(box, points.map(function (p) { return [fullLabel(p.x), u.money(p.y)]; }), ['Période', opts.valueLabel || 'Montant']);
  };

  function label(x) { return x.length === 10 ? x.slice(8, 10) + '/' + x.slice(5, 7) : x.slice(5, 7) + '/' + x.slice(2, 4); }
  function fullLabel(x) { return x.length === 10 ? u.frDate(x) : x.slice(5, 7) + '/' + x.slice(0, 4); }

  /** Barres horizontales classées (comparaison de catégories), valeur écrite au bout. items = [{label, value, sub}] */
  ch.hbars = function (items, opts) {
    opts = opts || {};
    if (!items.length) return ui.el('<p class="muted">' + u.esc(opts.empty || 'Aucune donnée sur la période.') + '</p>');
    var max = Math.max.apply(null, items.map(function (i) { return i.value; }).concat([1]));
    var fmt = opts.format || u.money;
    var html = '<div class="hbars" role="list">' + items.map(function (it, i) {
      return '<div class="hbar" role="listitem" data-i="' + i + '"><div class="hbar-label">' + u.esc(it.label) + '</div>' +
        '<div class="hbar-track"><div class="hbar-fill" style="width:' + Math.max(0.5, it.value / max * 100) + '%"></div></div>' +
        '<div class="hbar-val">' + u.esc(fmt(it.value)) + '</div></div>';
    }).join('') + '</div>';
    var box = ui.el('<div class="chart-box">' + html + '</div>');
    ui.$$('.hbar', box).forEach(function (row) {
      var it = items[+row.dataset.i];
      row.onmousemove = function (e) { showTip(e, '<b>' + u.esc(it.label) + '</b><br>' + u.esc(fmt(it.value)) + (it.sub ? '<br>' + u.esc(it.sub) : '')); };
      row.onmouseleave = hideTip;
    });
    return box;
  };

  function withTable(box, rows, heads) {
    var wrap = ui.el('<div></div>');
    wrap.appendChild(box);
    var det = ui.el('<details class="chart-table"><summary>Voir en tableau</summary><table class="tbl"><thead><tr>' +
      heads.map(function (h) { return '<th>' + u.esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return '<td' + (i ? ' class="num"' : '') + '>' + u.esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table></details>');
    wrap.appendChild(det);
    return wrap;
  }
})(GC.charts = GC.charts || {});
