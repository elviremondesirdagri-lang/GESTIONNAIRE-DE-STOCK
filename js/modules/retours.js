/* Module Retours / remboursements / échanges, et suivi des avoirs clients. */
(function () {
  var u = GC.u, ui = GC.ui, R = GC.logic.retours, P = GC.logic.paiements, store = GC.store;
  var vue = { onglet: 'retours', periode: 'tout' };

  function render(main) {
    var bar = ui.el('<div class="toolbar"><button class="btn ' + (vue.onglet === 'retours' ? 'primary' : '') + '" data-t="retours">Retours</button>' +
      '<button class="btn ' + (vue.onglet === 'avoirs' ? 'primary' : '') + '" data-t="avoirs">Avoirs clients</button><span class="grow"></span>' +
      '<button class="btn primary" data-new>+ Nouveau retour</button></div>');
    main.appendChild(bar);
    ui.$$('[data-t]', bar).forEach(function (b) { b.onclick = function () { vue.onglet = b.dataset.t; GC.app.refresh(); }; });
    ui.$('[data-new]', bar).onclick = function () { choisirVente(); };
    if (vue.onglet === 'avoirs') return avoirs(main);

    var ventes = u.byId(store.rows('Ventes'));
    var rows = store.rows('Retours').slice().sort(function (a, b) { return (b.date + b.cree_le).localeCompare(a.date + a.cree_le); });
    var card = ui.el('<div class="card"><p class="muted">Un retour se fait sur une vente <b>livrée</b>. Le produit ne revient en stock que s\'il est revendable. ' +
      'Un retour n\'est jamais supprimé : il est tracé avec son motif.</p></div>');
    card.appendChild(ui.table([
      { label: 'Réf.', get: function (r) { return r.ref; } },
      { label: 'Date', get: function (r) { return u.frDate(r.date); }, sort: function (r) { return r.date; } },
      { label: 'Vente', get: function (r) { return ventes[r.vente_id] ? ventes[r.vente_id].ref : ''; }, html: function (r) { return ventes[r.vente_id] ? '<a href="#/ventes/' + u.esc(r.vente_id) + '">' + u.esc(ventes[r.vente_id].ref) + '</a>' : ''; } },
      { label: 'Client', get: function (r) { return GC.nomTiers('Clients', r.client_id, 'Client comptant'); } },
      { label: 'Type', get: function (r) { return r.type; } },
      { label: 'Valeur', cls: 'num', get: function (r) { return u.money(r.montant); } },
      { label: 'Remboursé', cls: 'num', get: function (r) { return r.montant_rembourse ? u.money(r.montant_rembourse) : ''; } },
      { label: 'Avoir', cls: 'num', get: function (r) { return r.montant_avoir ? u.money(r.montant_avoir) : ''; } },
      { label: 'Échange', get: function (r) { return r.vente_echange_id && ventes[r.vente_echange_id] ? ventes[r.vente_echange_id].ref : ''; },
        html: function (r) { return r.vente_echange_id && ventes[r.vente_echange_id] ? '<a href="#/ventes/' + u.esc(r.vente_echange_id) + '">' + u.esc(ventes[r.vente_echange_id].ref) + '</a>' : ''; } },
      { label: 'Motif', get: function (r) { return r.motif; } }
    ], rows, { empty: 'Aucun retour.', onRow: detail }));
    main.appendChild(card);
  }

  function detail(r) {
    var lignes = store.rows('RetoursLignes').filter(function (l) { return l.retour_id === r.id; });
    var box = ui.el('<div><dl class="info"><dt>Type</dt><dd>' + u.esc(r.type) + '</dd><dt>Motif</dt><dd>' + u.esc(r.motif) + '</dd>' +
      '<dt>Valeur retournée</dt><dd>' + u.money(r.montant) + '</dd><dt>Remboursé</dt><dd>' + u.money(r.montant_rembourse) + '</dd><dt>Avoir</dt><dd>' + u.money(r.montant_avoir) + '</dd></dl></div>');
    box.appendChild(ui.table([
      { label: 'Produit', get: function (l) { return l.designation; } },
      { label: 'Qté', cls: 'num', get: function (l) { return u.qty(l.quantite); } },
      { label: 'Prix net', cls: 'num', get: function (l) { return u.money(l.prix_unitaire); } },
      { label: 'Valeur', cls: 'num', get: function (l) { return u.money(l.montant); } },
      { label: 'Revendable', get: function (l) { return l.revendable ? 'Oui (remis en stock)' : 'Non (rebut)'; } }
    ], lignes, { search: false }));
    ui.modal({ title: 'Retour ' + r.ref, body: box, wide: true, buttons: [{ label: 'Fermer' }] });
  }

  function avoirs(main) {
    var rows = store.rows('Avoirs').slice().sort(function (a, b) { return b.date.localeCompare(a.date); });
    var ouverts = rows.filter(function (a) { return a.statut === 'Ouvert'; });
    var card = ui.el('<div class="card"><h3>Avoirs ouverts : ' + u.money(u.sum(ouverts, function (a) { return Number(a.solde); })) + '</h3>' +
      '<p class="muted">Un avoir s\'utilise comme moyen de paiement : sur une vente, bouton <b>Encaisser</b> › mode <b>Avoir</b>.</p></div>');
    card.appendChild(ui.table([
      { label: 'Réf.', get: function (a) { return a.ref; } },
      { label: 'Date', get: function (a) { return u.frDate(a.date); }, sort: function (a) { return a.date; } },
      { label: 'Client', get: function (a) { return GC.nomTiers('Clients', a.client_id, 'Client comptant'); } },
      { label: 'Montant', cls: 'num', get: function (a) { return u.money(a.montant); } },
      { label: 'Utilisé', cls: 'num', get: function (a) { return u.money(a.montant_utilise); } },
      { label: 'Solde', cls: 'num', get: function (a) { return u.money(a.solde); }, sort: function (a) { return Number(a.solde); } },
      { label: 'Statut', get: function (a) { return a.statut; }, html: function (a) { return ui.badge(a.statut, a.statut === 'Ouvert' ? 'info' : 'muted'); } },
      { label: 'Origine', get: function (a) { return a.notes; } }
    ], rows, { empty: 'Aucun avoir.' }));
    main.appendChild(card);
  }

  function choisirVente() {
    var ventes = store.rows('Ventes').filter(function (v) {
      return v.statut === 'Livrée' && R.lignesRetournables(store.data, v.id).some(function (l) { return l.max > 0; });
    }).sort(function (a, b) { return b.date.localeCompare(a.date); }).map(function (v) {
      return { value: v.id, label: v.ref + ' — ' + u.frDate(v.date) + ' — ' + GC.nomTiers('Clients', v.client_id, 'Client comptant') + ' — ' + u.money(v.total) };
    });
    if (!ventes.length) { ui.toast('Aucune vente livrée ne peut faire l\'objet d\'un retour.', 'warn'); return; }
    var body = ui.el('<div>' + ui.form([{ name: 'vente', label: 'Vente concernée', type: 'select', options: ventes, placeholder: '— Choisir —', cls: 'full' }]) + '</div>');
    ui.modal({ title: 'Retour : choisir la vente', body: body, buttons: [{ label: 'Annuler' }, { label: 'Continuer', cls: 'primary', onClick: function (close) {
      var id = ui.$('[name=vente]', body).value;
      if (!id) { ui.toast('Choisissez une vente.', 'err'); return; }
      close(); formulaire(id);
    } }] });
  }

  /** Formulaire de retour sur une vente livrée. */
  function formulaire(venteId) {
    var idem = u.uid('form');
    var vente = store.get('Ventes', venteId);
    var lignes = R.lignesRetournables(store.data, venteId).filter(function (l) { return l.max > 0; });
    var comptes = store.rows('Comptes').filter(function (c) { return c.actif !== false; }).map(function (c) { return { value: c.id, label: c.nom }; });
    var modes = u.list(store.params.modes_paiement);
    var body = ui.el('<div><p>Vente <b>' + u.esc(vente.ref) + '</b> du ' + u.frDate(vente.date) + ' — ' + u.esc(GC.nomTiers('Clients', vente.client_id, 'Client comptant')) +
      ' — total ' + u.money(vente.total) + ', payé ' + u.money(vente.montant_paye) + ', reste dû ' + u.money(vente.reste_du) + '</p>' +
      '<table class="lines"><thead><tr><th>Produit</th><th class="w-q">Vendu</th><th class="w-q">Déjà retourné</th><th class="w-p">Prix net</th><th class="w-q">Qté retournée</th><th>Revendable ?</th></tr></thead><tbody>' +
      lignes.map(function (l) {
        return '<tr data-l="' + u.esc(l.ligne.id) + '"><td>' + u.esc(l.ligne.designation) + '</td><td class="num">' + u.qty(l.ligne.quantite) + '</td><td class="num">' + u.qty(l.deja) +
          '</td><td class="num">' + u.money(l.prixNet) + '</td><td class="w-q"><input type="number" min="0" max="' + l.max + '" step="any" value="0" data-q></td>' +
          '<td><label class="check"><input type="checkbox" checked data-rev> remettre en stock</label></td></tr>';
      }).join('') + '</tbody></table>' +
      ui.form([
        { name: 'date', label: 'Date du retour', type: 'date', value: u.today(), required: true },
        { name: 'type', label: 'Que fait-on pour le client ?', type: 'select', options: [
          { value: 'Remboursement', label: 'Remboursement (argent rendu)' }, { value: 'Avoir', label: 'Avoir (crédit à utiliser plus tard)' }, { value: 'Échange', label: 'Échange contre un autre produit' }] },
        { name: 'motif', label: 'Motif', type: 'select', options: ['Défectueux', 'Taille / couleur ne convient pas', 'Erreur de commande', 'Produit abîmé à la livraison', 'Changement d\'avis', 'Autre'], required: true },
        { name: 'motif_detail', label: 'Précision', placeholder: 'facultatif' }
      ]) +
      '<div class="totals" data-totals></div>' +
      '<fieldset data-rb><legend>Remboursement</legend>' + ui.form([
        { name: 'rb_compte', label: 'Compte débité', type: 'select', options: comptes, value: comptes[0] && comptes[0].value },
        { name: 'rb_mode', label: 'Mode', type: 'select', options: modes, value: modes[0] },
        { name: 'rb_ref', label: 'Réf. transaction', placeholder: 'facultatif' }
      ]) + '</fieldset>' +
      '<fieldset data-ech hidden><legend>Produit(s) remis en échange (nouvelle vente livrée)</legend><div data-lines></div>' + ui.form([
        { name: 'ech_montant', label: 'Complément payé par le client', type: 'number', min: 0, value: 0 },
        { name: 'ech_compte', label: 'Compte', type: 'select', options: comptes, value: comptes[0] && comptes[0].value },
        { name: 'ech_mode', label: 'Mode', type: 'select', options: modes, value: modes[0] }
      ]) + '</fieldset></div>');
    var editor = ui.lignesEditor({ mode: 'vente', onChange: recalc });
    ui.$('[data-lines]', body).appendChild(editor.el);
    var typeSel = ui.$('[name=type]', body);
    ui.$$('[data-q],[data-rev]', body).forEach(function (i) { i.oninput = recalc; i.onchange = recalc; });
    typeSel.onchange = recalc;

    function saisie() {
      return ui.$$('tr[data-l]', body).map(function (tr) {
        return { vente_ligne_id: tr.dataset.l, quantite: u.num(ui.$('[data-q]', tr).value), revendable: ui.$('[data-rev]', tr).checked };
      });
    }
    function recalc() {
      if (!editor || !typeSel) return;
      var t = typeSel.value;
      ui.$('[data-rb]', body).hidden = t !== 'Remboursement';
      ui.$('[data-ech]', body).hidden = t !== 'Échange';
      var valeur = 0;
      var byId = {};
      lignes.forEach(function (l) { byId[l.ligne.id] = l; });
      saisie().forEach(function (s) { if (byId[s.vente_ligne_id]) valeur += s.quantite * byId[s.vente_ligne_id].prixNet; });
      valeur = u.round(valeur, P.dec(store.data));
      var net = P.totalNet(vente) - valeur;
      var trop = Math.max(0, u.round(Number(vente.montant_paye) - net, 2));
      var html = '<span>Valeur retournée</span><span class="num">' + u.money(valeur) + '</span>' +
        '<span>Le client devait encore</span><span class="num">' + u.money(Math.max(0, vente.reste_du)) + '</span>' +
        '<span class="grand">' + (t === 'Remboursement' ? 'À rembourser' : 'Avoir créé') + '</span><span class="num grand">' + u.money(trop) + '</span>';
      if (t === 'Échange') {
        var nouveau = u.sum(editor.get(), function (l) { return l.quantite * l.prix_unitaire - (l.remise_ligne || 0); });
        html += '<span>Nouveaux produits</span><span class="num">' + u.money(nouveau) + '</span>' +
          '<span>Complément à payer</span><span class="num">' + u.money(Math.max(0, nouveau - trop)) + '</span>';
        ui.$('[name=ech_montant]', body).value = Math.max(0, u.round(nouveau - trop, P.dec(store.data)));
      }
      ui.$('[data-totals]', body).innerHTML = html;
    }
    recalc();

    ui.modal({
      title: 'Retour sur la vente ' + vente.ref, body: body, wide: true,
      buttons: [{ label: 'Annuler' }, { label: 'Valider le retour', cls: 'primary', onClick: function (close, btn) {
        var f = ui.values(body);
        var data = { vente_id: venteId, date: f.date, type: f.type, motif: f.motif + (f.motif_detail ? ' — ' + f.motif_detail : ''), lignes: saisie(),
          remboursement: { compte_id: f.rb_compte, mode: f.rb_mode, reference_externe: f.rb_ref } };
        if (f.type === 'Échange') data.echange = { lignes: editor.get(), paiement: { montant: f.ech_montant, compte_id: f.ech_compte, mode: f.ech_mode } };
        btn.disabled = true;
        ui.run(function () { return R.creer(store.data, data); }, 'Retour enregistré.', { idem: idem }).then(function (ok) {
          btn.disabled = false; if (ok) { close(); GC.app.refresh(); }
        });
      } }]
    });
  }

  GC.modules.retours = { render: render, formulaire: formulaire };
})();
