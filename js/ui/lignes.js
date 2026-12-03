/* Éditeur de lignes multi-produits (ventes et achats) avec listes déroulantes et totaux en direct. */
(function (ui) {
  var u = GC.u;

  /**
   * opts: { mode: 'vente'|'achat', lignes: [...], onChange: fn(lignes) }
   * Renvoie { el, get() }
   */
  ui.lignesEditor = function (opts) {
    var vente = opts.mode === 'vente';
    var variantes = u.byId(GC.store.rows('Variantes'));
    var choix = ui.varianteOptions({ stock: true });
    var el = ui.el('<div><table class="lines"><thead><tr><th>Produit / variante</th><th class="w-q">Qté</th><th class="w-p">' +
      (vente ? 'Prix unitaire' : 'Prix d\'achat') + '</th>' + (vente ? '<th class="w-p">Remise ligne</th>' : '') +
      '<th class="w-t">Total</th><th></th></tr></thead><tbody></tbody></table>' +
      '<button type="button" class="btn sm" data-add>+ Ajouter un produit</button></div>');
    var tbody = ui.$('tbody', el);

    function addRow(l) {
      l = l || {};
      var tr = ui.el('<tr>' +
        '<td><select data-f="variante_id">' + ui.options(choix, l.variante_id, '— Choisir —') + '</select><span class="hint"></span></td>' +
        '<td class="w-q"><input data-f="quantite" type="number" min="0" step="any" value="' + u.esc(l.quantite || 1) + '"></td>' +
        '<td class="w-p"><input data-f="prix_unitaire" type="number" min="0" step="any" value="' + u.esc(l.prix_unitaire !== undefined ? l.prix_unitaire : '') + '"></td>' +
        (vente ? '<td class="w-p"><input data-f="remise_ligne" type="number" min="0" step="any" value="' + u.esc(l.remise_ligne || 0) + '"></td>' : '') +
        '<td class="w-t" data-total></td>' +
        '<td><button type="button" class="icon-btn" title="Retirer la ligne" aria-label="Retirer la ligne">✕</button></td></tr>');
      var sel = ui.$('select', tr);
      sel.onchange = function () {
        var v = variantes[sel.value];
        if (v) ui.$('[data-f=prix_unitaire]', tr).value = vente ? v.prix_vente : v.prix_achat;
        update();
      };
      ui.$$('input', tr).forEach(function (i) { i.oninput = update; });
      ui.$('button', tr).onclick = function () { tr.remove(); update(); };
      tbody.appendChild(tr);
      update();
    }

    function get() {
      return ui.$$('tr', tbody).map(function (tr) {
        return {
          variante_id: ui.$('[data-f=variante_id]', tr).value,
          quantite: u.num(ui.$('[data-f=quantite]', tr).value),
          prix_unitaire: u.num(ui.$('[data-f=prix_unitaire]', tr).value),
          remise_ligne: vente ? u.num(ui.$('[data-f=remise_ligne]', tr).value) : 0
        };
      }).filter(function (l) { return l.variante_id; });
    }

    function update() {
      ui.$$('tr', tbody).forEach(function (tr) {
        var v = variantes[ui.$('[data-f=variante_id]', tr).value];
        var q = u.num(ui.$('[data-f=quantite]', tr).value), p = u.num(ui.$('[data-f=prix_unitaire]', tr).value);
        var r = vente ? u.num(ui.$('[data-f=remise_ligne]', tr).value) : 0;
        ui.$('[data-total]', tr).textContent = u.money(q * p - r);
        var hint = ui.$('.hint', tr);
        if (!v) { hint.textContent = ''; return; }
        var dispo = GC.logic.stock.disponible(v);
        hint.textContent = 'Disponible : ' + u.qty(dispo) + (vente && q > dispo ? ' ⚠ insuffisant' : '') +
          (vente && p < (Number(v.cout_moyen) || 0) ? ' ⚠ prix sous le coût (' + u.money(v.cout_moyen) + ')' : '');
        hint.style.color = vente && (q > dispo || p < (Number(v.cout_moyen) || 0)) ? 'var(--bad)' : '';
      });
      if (opts.onChange) opts.onChange(get());
    }

    ui.$('[data-add]', el).onclick = function () { addRow(); };
    (opts.lignes && opts.lignes.length ? opts.lignes : [{}]).forEach(addRow);
    return { el: el, get: get };
  };
})(GC.ui);
