/* Module Ventes : liste filtrable, création/modification, fiche détaillée, statuts et encaissements. */
(function () {
  var u = GC.u, ui = GC.ui, V = GC.logic.ventes, P = GC.logic.paiements, store = GC.store;
  var filtre = { statut: '', periode: 'mois', paiement: '' };

  function nomTiers(table, id, defaut) { var t = store.get(table, id); return t ? t.nom : (defaut || '—'); }
  GC.nomTiers = nomTiers;

  function liste(main) {
    var bar = ui.el('<div class="toolbar">' +
      '<button class="btn primary" data-new>+ Nouvelle vente</button>' +
      '<button class="btn" data-quick title="Vente comptoir : livrée et encaissée immédiatement">⚡ Vente comptoir</button><span class="grow"></span>' +
      '<select data-f="periode" aria-label="Période">' + ui.options([
        { value: 'jour', label: "Aujourd'hui" }, { value: '7j', label: '7 jours' }, { value: 'mois', label: 'Ce mois' },
        { value: 'mois_prec', label: 'Mois précédent' }, { value: 'annee', label: 'Cette année' }, { value: 'tout', label: 'Tout' }], filtre.periode) + '</select>' +
      '<select data-f="statut" aria-label="Statut">' + ui.options(V.STATUTS, filtre.statut, 'Tous les statuts') + '</select>' +
      '<select data-f="paiement" aria-label="Paiement">' + ui.options(['Non payé', 'Partiel', 'Payé'], filtre.paiement, 'Tous paiements') + '</select>' +
      '</div>');
    main.appendChild(bar);
    ui.$$('select', bar).forEach(function (s) { s.onchange = function () { filtre[s.dataset.f] = s.value; GC.app.refresh(); }; });
    ui.$('[data-new]', bar).onclick = function () { formulaire(); };
    ui.$('[data-quick]', bar).onclick = function () { formulaire(null, true); };

    var per = u.periode(filtre.periode);
    var rows = store.rows('Ventes').filter(function (v) {
      return u.inRange(v.date, per.from, per.to) && (!filtre.statut || v.statut === filtre.statut) &&
        (!filtre.paiement || (v.statut_paiement === filtre.paiement && v.statut !== 'Brouillon' && v.statut !== 'Annulée'));
    }).sort(function (a, b) { return (b.date + b.cree_le).localeCompare(a.date + a.cree_le); });

    var card = ui.el('<div class="card"></div>');
    card.appendChild(ui.table([
      { label: 'Réf.', get: function (r) { return r.ref; } },
      { label: 'Date', get: function (r) { return u.frDate(r.date); }, sort: function (r) { return r.date; } },
      { label: 'Client', get: function (r) { return nomTiers('Clients', r.client_id, 'Client comptant'); } },
      { label: 'Canal', get: function (r) { return r.canal; } },
      { label: 'Total', cls: 'num', get: function (r) { return u.money(r.total); }, sort: function (r) { return Number(r.total); } },
      { label: 'Reste dû', cls: 'num', get: function (r) { return r.statut === 'Annulée' ? '' : u.money(r.reste_du); }, sort: function (r) { return Number(r.reste_du); } },
      { label: 'Statut', get: function (r) { return r.statut; }, html: function (r) { return ui.statutBadge(r.statut); } },
      { label: 'Paiement', get: function (r) { return r.statut_paiement; }, html: function (r) { return r.statut === 'Brouillon' || r.statut === 'Annulée' ? '' : ui.statutBadge(r.statut_paiement); } }
    ], rows, { empty: 'Aucune vente sur cette période.', onRow: function (r) { GC.app.go('#/ventes/' + r.id); } }));
    main.appendChild(card);
  }

  /** Formulaire de vente (création, ou modification d'un brouillon). quick = vente comptoir. */
  function formulaire(vente, quick) {
    var idem = u.uid('form');
    var lignesExist = vente ? store.rows('VentesLignes').filter(function (l) { return l.vente_id === vente.id && l.actif !== false; }) : [];
    var clients = store.rows('Clients').filter(function (c) { return c.actif !== false || (vente && c.id === vente.client_id); })
      .map(function (c) { return { value: c.id, label: c.nom + (c.telephone ? ' (' + c.telephone + ')' : '') }; });
    var comptes = store.rows('Comptes').filter(function (c) { return c.actif !== false; }).map(function (c) { return { value: c.id, label: c.nom }; });
    var modes = u.list(store.params.modes_paiement);
    var v = vente || { date: u.today(), canal: u.list(store.params.canaux)[0], remise_type: '', remise_valeur: 0, frais: 0 };

    var body = ui.el('<div>' + ui.form([
      { name: 'date', label: 'Date', type: 'date', value: v.date, required: true },
      { name: 'client_id', label: 'Client', type: 'select', options: clients, value: v.client_id, placeholder: '— Client comptant —' },
      { name: 'canal', label: 'Canal de vente', type: 'select', options: u.list(store.params.canaux), value: v.canal, required: true },
      { name: 'statut', label: 'Enregistrer comme', type: 'select', value: vente ? 'Brouillon' : (quick ? 'Livrée' : 'Confirmée'), options: [
        { value: 'Brouillon', label: 'Brouillon (devis, sans effet sur le stock)' },
        { value: 'Confirmée', label: 'Confirmée (stock réservé)' },
        { value: 'Livrée', label: 'Livrée (stock sorti)' }] }
    ]) + '<fieldset><legend>Produits</legend><div data-lines></div></fieldset>' +
      '<div class="cols" style="margin-top:12px"><div>' + ui.form([
        { name: 'remise_type', label: 'Remise globale', type: 'select', value: v.remise_type, options: [
          { value: '', label: 'Aucune' }, { value: '%', label: 'En pourcentage (%)' }, { value: 'montant', label: 'En montant' }] },
        { name: 'remise_valeur', label: 'Valeur de la remise', type: 'number', min: 0, value: v.remise_valeur },
        { name: 'frais', label: 'Frais facturés (livraison…)', type: 'number', min: 0, value: v.frais },
        { name: 'notes', label: 'Notes', type: 'textarea', value: v.notes, cls: 'full' }
      ]) + '</div><div class="totals" data-totals></div></div>' +
      '<fieldset data-pay><legend>Encaissement immédiat (facultatif)</legend>' + ui.form([
        { name: 'pay_montant', label: 'Montant encaissé', type: 'number', min: 0, value: '' },
        { name: 'pay_compte', label: 'Compte', type: 'select', options: comptes, value: comptes[0] && comptes[0].value },
        { name: 'pay_mode', label: 'Mode', type: 'select', options: modes, value: modes[0] },
        { name: 'pay_ref', label: 'Réf. transaction (Mobile Money…)', placeholder: 'facultatif' }
      ]) + '<label class="check" style="margin-top:8px"><input type="checkbox" data-payall' + (quick ? ' checked' : '') + '> Encaisser la totalité</label></fieldset></div>');

    var editor = ui.lignesEditor({ mode: 'vente', lignes: lignesExist, onChange: recalc });
    ui.$('[data-lines]', body).appendChild(editor.el);
    ui.$$('[name=remise_type],[name=remise_valeur],[name=frais]', body).forEach(function (i) { i.oninput = recalc; i.onchange = recalc; });
    var statutSel = ui.$('[name=statut]', body), payAll = ui.$('[data-payall]', body);
    statutSel.onchange = function () { ui.$('[data-pay]', body).hidden = statutSel.value === 'Brouillon'; };
    payAll.onchange = recalc;
    var lastTotal = 0;

    function recalc() {
      if (!editor || !payAll) return; // appelé pendant la construction de l'éditeur
      var f = ui.values(body);
      var box = ui.$('[data-totals]', body);
      try {
        var c = V.calculer(editor.get(), f.remise_type, f.remise_valeur, f.frais, P.dec(store.data));
        lastTotal = c.total;
        box.innerHTML = '<span>Sous-total</span><span class="num">' + u.money(c.sous_total) + '</span>' +
          '<span>Remise</span><span class="num">− ' + u.money(c.remise_montant) + '</span>' +
          '<span>Frais</span><span class="num">+ ' + u.money(c.frais) + '</span>' +
          '<span class="grand">Total</span><span class="num grand">' + u.money(c.total) + '</span>';
        if (payAll.checked) ui.$('[name=pay_montant]', body).value = c.total;
      } catch (e) { box.innerHTML = '<span style="color:var(--bad);grid-column:1/-1">' + u.esc(e.message) + '</span>'; }
    }
    recalc();
    if (vente) ui.$('[data-pay]', body).hidden = true;

    ui.modal({
      title: vente ? 'Modifier la vente ' + vente.ref : (quick ? 'Vente comptoir' : 'Nouvelle vente'), body: body, wide: true,
      buttons: [{ label: 'Annuler', onClick: function (c) { c(); } }, { label: 'Enregistrer', cls: 'primary', onClick: function (close, btn) {
        var f = ui.values(body);
        var data = { date: f.date, client_id: f.client_id, canal: f.canal, statut: f.statut, notes: f.notes,
          remise_type: f.remise_type, remise_valeur: f.remise_valeur, frais: f.frais, lignes: editor.get() };
        if (!vente && f.statut !== 'Brouillon' && u.num(f.pay_montant) > 0) {
          data.paiement = { montant: f.pay_montant, compte_id: f.pay_compte, mode: f.pay_mode, reference_externe: f.pay_ref };
        }
        btn.disabled = true;
        ui.run(function () { return vente ? V.modifierBrouillon(store.data, vente.id, data) : V.creer(store.data, data); },
          vente ? 'Vente modifiée.' : 'Vente enregistrée.', { idem: idem }).then(function (ok) {
          btn.disabled = false;
          if (ok) { close(); GC.app.refresh(); }
        });
      } }]
    });
  }

  function fiche(main, id) {
    var v = store.get('Ventes', id);
    if (!v) { main.innerHTML = '<div class="card">Vente introuvable. <a href="#/ventes">Retour</a></div>'; return; }
    var lignes = store.rows('VentesLignes').filter(function (l) { return l.vente_id === id && l.actif !== false; });
    var pays = store.rows('Paiements').filter(function (p) { return p.type_piece === 'Vente' && p.piece_id === id; });
    var comptes = u.byId(store.rows('Comptes'));

    var actions = V.TRANSITIONS[v.statut].map(function (s) {
      return '<button class="btn ' + (s === 'Annulée' ? 'danger' : s === 'Livrée' ? 'good' : '') + '" data-st="' + u.esc(s) + '">' +
        (s === 'Annulée' ? 'Annuler la vente' : '→ ' + u.esc(s)) + '</button>';
    }).join('');
    var head = ui.el('<div class="toolbar"><a class="btn" href="#/ventes">← Ventes</a>' +
      (v.statut === 'Brouillon' ? '<button class="btn" data-edit>Modifier</button>' : '') +
      (v.statut !== 'Brouillon' && v.statut !== 'Annulée' && v.reste_du > 0 ? '<button class="btn primary" data-pay>Encaisser</button>' : '') +
      (v.statut === 'Livrée' && GC.logic.retours.lignesRetournables(store.data, id).some(function (l) { return l.max > 0; }) ? '<button class="btn" data-ret>↩ Retour / échange</button>' : '') +
      (v.statut !== 'Annulée' && v.reste_du < -0.004 ? '<button class="btn danger" data-rb>Rembourser le trop-perçu</button>' : '') +
      '<span class="grow"></span>' + actions + '<button class="btn" data-print>Imprimer</button></div>');
    main.appendChild(head);

    var info = ui.el('<div class="cols"><div class="card"><h3>Vente ' + u.esc(v.ref) + ' ' + ui.statutBadge(v.statut) + '</h3><dl class="info">' +
      '<dt>Date</dt><dd>' + u.frDate(v.date) + '</dd><dt>Client</dt><dd>' + u.esc(nomTiers('Clients', v.client_id, 'Client comptant')) + '</dd>' +
      '<dt>Canal</dt><dd>' + u.esc(v.canal) + '</dd>' + (v.date_livraison ? '<dt>Livrée le</dt><dd>' + u.frDate(v.date_livraison) + '</dd>' : '') +
      (v.notes ? '<dt>Notes</dt><dd>' + u.esc(v.notes) + '</dd>' : '') + '</dl></div>' +
      '<div class="card"><h3>Montants</h3><dl class="info">' +
      '<dt>Sous-total</dt><dd class="num">' + u.money(v.sous_total) + '</dd><dt>Remise</dt><dd class="num">− ' + u.money(v.remise_montant) + '</dd>' +
      '<dt>Frais</dt><dd class="num">+ ' + u.money(v.frais) + '</dd><dt><b>Total</b></dt><dd class="num"><b>' + u.money(v.total) + '</b></dd>' +
      (Number(v.montant_retourne) > 0 ? '<dt>Retours</dt><dd class="num">− ' + u.money(v.montant_retourne) + '</dd>' : '') +
      '<dt>Payé</dt><dd class="num">' + u.money(v.montant_paye) + '</dd><dt>Reste dû</dt><dd class="num">' + u.money(v.reste_du) + ' ' + (v.statut !== 'Brouillon' && v.statut !== 'Annulée' ? ui.statutBadge(v.statut_paiement) : '') + '</dd>' +
      (v.statut === 'Livrée' ? '<dt>Coût (CMV)</dt><dd class="num">' + u.money(v.cmv) + '</dd><dt>Marge</dt><dd class="num">' + u.money(v.marge) + (v.total > 0 ? ' (' + u.pct(v.marge / v.total) + ')' : '') + '</dd>' : '') +
      '</dl></div></div>');
    main.appendChild(info);

    var cl = ui.el('<div class="card"><h3>Produits</h3></div>');
    cl.appendChild(ui.table([
      { label: 'Désignation', get: function (l) { return l.designation; } },
      { label: 'Qté', cls: 'num', get: function (l) { return u.qty(l.quantite); } },
      { label: 'Prix unit.', cls: 'num', get: function (l) { return u.money(l.prix_unitaire); } },
      { label: 'Remise', cls: 'num', get: function (l) { return u.money(l.remise_ligne); } },
      { label: 'Total', cls: 'num', get: function (l) { return u.money(l.total_ligne); } }
    ].concat(v.statut === 'Livrée' ? [{ label: 'Coût', cls: 'num', get: function (l) { return u.money(l.cout_total); } }] : []), lignes, { search: false }));
    main.appendChild(cl);

    var cp = ui.el('<div class="card"><h3>Paiements</h3></div>');
    cp.appendChild(GC.modules.paiements.tableau(pays, comptes));
    main.appendChild(cp);

    var rets = store.rows('Retours').filter(function (r) { return r.vente_id === id; });
    if (rets.length) {
      var cr = ui.el('<div class="card"><h3>Retours</h3></div>');
      cr.appendChild(ui.table([
        { label: 'Réf.', get: function (r) { return r.ref; } },
        { label: 'Date', get: function (r) { return u.frDate(r.date); } },
        { label: 'Type', get: function (r) { return r.type; } },
        { label: 'Valeur', cls: 'num', get: function (r) { return u.money(r.montant); } },
        { label: 'Remboursé', cls: 'num', get: function (r) { return u.money(r.montant_rembourse); } },
        { label: 'Avoir', cls: 'num', get: function (r) { return u.money(r.montant_avoir); } },
        { label: 'Motif', get: function (r) { return r.motif; } }
      ], rets, { search: false }));
      main.appendChild(cr);
    }
    var br = ui.$('[data-ret]', head); if (br) br.onclick = function () { GC.modules.retours.formulaire(id); };
    var brb = ui.$('[data-rb]', head); if (brb) brb.onclick = function () { rembourser(v); };

    ui.$$('[data-st]', head).forEach(function (b) {
      b.onclick = function () {
        var s = b.dataset.st;
        var msg = s === 'Livrée' ? 'Le stock sortira définitivement et la marge sera calculée.' :
          s === 'Annulée' ? 'Le stock réservé sera libéré. Cette action est définitive (tracée).' :
          s === 'Confirmée' ? 'Le stock sera réservé pour cette vente.' : 'Passer la vente en « ' + s + ' » ?';
        ui.confirm('Vente ' + v.ref + ' → ' + s, msg).then(function (ok) {
          if (!ok) return;
          ui.run(function () { return V.changerStatut(store.data, id, s, u.today()); }, 'Statut mis à jour : ' + s).then(function (r) { if (r) GC.app.refresh(); });
        });
      };
    });
    var be = ui.$('[data-edit]', head); if (be) be.onclick = function () { formulaire(v); };
    var bp = ui.$('[data-pay]', head); if (bp) bp.onclick = function () { GC.modules.paiements.formulaire('Vente', id); };
    ui.$('[data-print]', head).onclick = function () { window.print(); };
  }

  /** Rembourse un trop-perçu (ex. après l'annulation d'un paiement d'avoir ou une erreur). */
  function rembourser(v) {
    var idem = u.uid('form');
    var comptes = store.rows('Comptes').filter(function (c) { return c.actif !== false; }).map(function (c) { return { value: c.id, label: c.nom }; });
    var modes = u.list(store.params.modes_paiement);
    var body = ui.el('<div>' + ui.form([
      { name: 'montant', label: 'Montant à rendre', type: 'number', min: 0, value: -v.reste_du, required: true },
      { name: 'compte_id', label: 'Compte débité', type: 'select', options: comptes, value: comptes[0] && comptes[0].value },
      { name: 'mode', label: 'Mode', type: 'select', options: modes, value: modes[0] },
      { name: 'reference_externe', label: 'Réf. transaction', placeholder: 'facultatif' }
    ]) + '</div>');
    ui.modal({ title: 'Rembourser le client — ' + v.ref, body: body, buttons: [{ label: 'Annuler' }, { label: 'Rembourser', cls: 'primary', onClick: function (close, btn) {
      var f = ui.values(body);
      btn.disabled = true;
      ui.run(function (force) {
        return P.enregistrer(store.data, { type_piece: 'Vente', piece_id: v.id, sens: 'Sortie', montant: f.montant, compte_id: f.compte_id, mode: f.mode,
          reference_externe: f.reference_externe, notes: 'Remboursement du trop-perçu', forcer: force });
      }, 'Remboursement enregistré.', { idem: idem }).then(function (ok) { btn.disabled = false; if (ok) { close(); GC.app.refresh(); } });
    } }] });
  }

  GC.modules.ventes = {
    render: function (main, param) { if (param) fiche(main, param); else liste(main); },
    formulaire: formulaire
  };
})();
