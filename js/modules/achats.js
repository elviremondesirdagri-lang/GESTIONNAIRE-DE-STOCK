/* Module Achats : commandes fournisseurs, réceptions (partielles), paiements, annulation / clôture tracées. */
(function () {
  var u = GC.u, ui = GC.ui, A = GC.logic.achats, P = GC.logic.paiements, store = GC.store;
  var filtre = { statut: '', periode: 'tout' };

  function liste(main) {
    var bar = ui.el('<div class="toolbar"><button class="btn primary" data-new>+ Nouvel achat</button><span class="grow"></span>' +
      '<select data-f="periode" aria-label="Période">' + ui.options([{ value: 'mois', label: 'Ce mois' }, { value: 'mois_prec', label: 'Mois précédent' },
        { value: 'annee', label: 'Cette année' }, { value: 'tout', label: 'Tout' }], filtre.periode) + '</select>' +
      '<select data-f="statut" aria-label="Statut">' + ui.options(A.STATUTS, filtre.statut, 'Tous les statuts') + '</select></div>');
    main.appendChild(bar);
    ui.$$('select', bar).forEach(function (s) { s.onchange = function () { filtre[s.dataset.f] = s.value; GC.app.refresh(); }; });
    ui.$('[data-new]', bar).onclick = formulaire;
    var per = u.periode(filtre.periode);
    var rows = store.rows('Achats').filter(function (a) { return u.inRange(a.date, per.from, per.to) && (!filtre.statut || a.statut === filtre.statut); })
      .sort(function (a, b) { return (b.date + b.cree_le).localeCompare(a.date + a.cree_le); });
    var card = ui.el('<div class="card"></div>');
    card.appendChild(ui.table([
      { label: 'Réf.', get: function (r) { return r.ref; } },
      { label: 'Date', get: function (r) { return u.frDate(r.date); }, sort: function (r) { return r.date; } },
      { label: 'Fournisseur', get: function (r) { return GC.nomTiers('Fournisseurs', r.fournisseur_id); } },
      { label: 'Total', cls: 'num', get: function (r) { return u.money(r.total); }, sort: function (r) { return Number(r.total); } },
      { label: 'Reçu (valeur)', cls: 'num', get: function (r) { return u.money(r.total_recu); } },
      { label: 'Reste à payer', cls: 'num', get: function (r) { return r.statut === 'Annulé' ? '' : u.money(r.reste_du); } },
      { label: 'Statut', get: function (r) { return r.statut; }, html: function (r) { return ui.statutBadge(r.statut); } },
      { label: 'Paiement', get: function (r) { return r.statut_paiement; }, html: function (r) { return r.statut === 'Annulé' ? '' : ui.statutBadge(r.statut_paiement); } }
    ], rows, { empty: 'Aucun achat.', onRow: function (r) { GC.app.go('#/achats/' + r.id); } }));
    main.appendChild(card);
  }

  function formulaire() {
    var idem = u.uid('form');
    var fournisseurs = store.rows('Fournisseurs').filter(function (f) { return f.actif !== false; }).map(function (f) { return { value: f.id, label: f.nom }; });
    if (!fournisseurs.length) { ui.toast('Créez d\'abord un fournisseur (menu Fournisseurs).', 'warn'); return; }
    var comptes = store.rows('Comptes').filter(function (c) { return c.actif !== false; }).map(function (c) { return { value: c.id, label: c.nom }; });
    var modes = u.list(store.params.modes_paiement);
    var body = ui.el('<div>' + ui.form([
      { name: 'date', label: 'Date de commande', type: 'date', value: u.today(), required: true },
      { name: 'fournisseur_id', label: 'Fournisseur', type: 'select', options: fournisseurs, placeholder: '— Choisir —', required: true },
      { name: 'frais', label: 'Frais d\'achat (transport, douane…)', type: 'number', min: 0, value: 0, help: 'Répartis sur le coût de revient des produits.' }
    ]) + '<fieldset><legend>Produits commandés</legend><div data-lines></div></fieldset>' +
      '<div class="totals" data-totals></div>' +
      '<label class="check" style="margin-top:8px"><input type="checkbox" name="recevoirTout"> Marchandise déjà reçue en totalité (le stock augmente maintenant)</label>' +
      '<fieldset><legend>Paiement immédiat (facultatif)</legend>' + ui.form([
        { name: 'pay_montant', label: 'Montant payé', type: 'number', min: 0 },
        { name: 'pay_compte', label: 'Compte débité', type: 'select', options: comptes, value: comptes[0] && comptes[0].value },
        { name: 'pay_mode', label: 'Mode', type: 'select', options: modes, value: modes[0] },
        { name: 'pay_ref', label: 'Réf. transaction', placeholder: 'facultatif' }
      ]) + '</fieldset>' + ui.form([{ name: 'notes', label: 'Notes', type: 'textarea', cls: 'full' }]) + '</div>');
    var editor = ui.lignesEditor({ mode: 'achat', onChange: recalc });
    ui.$('[data-lines]', body).appendChild(editor.el);
    ui.$('[name=frais]', body).oninput = recalc;
    function recalc() {
      if (!editor) return; // appelé pendant la construction de l'éditeur
      var c;
      try { c = A.calculer(editor.get(), ui.$('[name=frais]', body).value, P.dec(store.data)); }
      catch (e) { ui.$('[data-totals]', body).innerHTML = '<span style="color:var(--bad)">' + u.esc(e.message) + '</span>'; return; }
      ui.$('[data-totals]', body).innerHTML = '<span>Sous-total</span><span class="num">' + u.money(c.sous_total) + '</span><span>Frais</span><span class="num">+ ' +
        u.money(c.frais) + '</span><span class="grand">Total</span><span class="num grand">' + u.money(c.total) + '</span>';
    }
    recalc();
    ui.modal({
      title: 'Nouvel achat', body: body, wide: true,
      buttons: [{ label: 'Annuler', onClick: function (c) { c(); } }, { label: 'Enregistrer la commande', cls: 'primary', onClick: function (close, btn) {
        var f = ui.values(body);
        var data = { date: f.date, fournisseur_id: f.fournisseur_id, frais: f.frais, notes: f.notes, lignes: editor.get(), recevoirTout: f.recevoirTout };
        if (u.num(f.pay_montant) > 0) data.paiement = { montant: f.pay_montant, compte_id: f.pay_compte, mode: f.pay_mode, reference_externe: f.pay_ref };
        btn.disabled = true;
        ui.run(function () { return A.creer(store.data, data); }, 'Achat enregistré.', { idem: idem }).then(function (ok) {
          btn.disabled = false; if (ok) { close(); GC.app.refresh(); }
        });
      } }]
    });
  }

  function reception(achat) {
    var idem = u.uid('form');
    var lignes = store.rows('AchatsLignes').filter(function (l) { return l.achat_id === achat.id && l.actif !== false && l.quantite_recue < l.quantite; });
    var body = ui.el('<div>' + ui.form([{ name: 'date', label: 'Date de réception', type: 'date', value: u.today(), required: true }]) +
      '<table class="lines" style="margin-top:12px"><thead><tr><th>Produit</th><th class="w-q">Commandé</th><th class="w-q">Déjà reçu</th><th class="w-q">Reçu maintenant</th></tr></thead><tbody>' +
      lignes.map(function (l) {
        var reste = u.round(l.quantite - l.quantite_recue, 3);
        return '<tr><td>' + u.esc(l.designation) + '</td><td class="num">' + u.qty(l.quantite) + '</td><td class="num">' + u.qty(l.quantite_recue) +
          '</td><td class="w-q"><input type="number" min="0" max="' + reste + '" step="any" data-l="' + u.esc(l.id) + '" value="' + reste + '"></td></tr>';
      }).join('') + '</tbody></table><p class="muted">Le stock augmente des quantités saisies ; le coût moyen pondéré est recalculé (frais inclus).</p></div>');
    ui.modal({
      title: 'Réception — ' + achat.ref, body: body, wide: true,
      buttons: [{ label: 'Annuler', onClick: function (c) { c(); } }, { label: 'Valider la réception', cls: 'primary', onClick: function (close, btn) {
        var rec = {};
        ui.$$('[data-l]', body).forEach(function (i) { rec[i.dataset.l] = u.num(i.value); });
        var date = ui.$('[name=date]', body).value;
        btn.disabled = true;
        ui.run(function () { return A.recevoir(store.data, achat.id, rec, date); }, 'Réception enregistrée, stock mis à jour.', { idem: idem }).then(function (ok) {
          btn.disabled = false; if (ok) { close(); GC.app.refresh(); }
        });
      } }]
    });
  }

  function fiche(main, id) {
    var a = store.get('Achats', id);
    if (!a) { main.innerHTML = '<div class="card">Achat introuvable. <a href="#/achats">Retour</a></div>'; return; }
    var lignes = store.rows('AchatsLignes').filter(function (l) { return l.achat_id === id && l.actif !== false; });
    var pays = store.rows('Paiements').filter(function (p) { return p.type_piece === 'Achat' && p.piece_id === id; });
    var peutRecevoir = a.statut === 'Commandé' || a.statut === 'Partiellement reçu';
    var head = ui.el('<div class="toolbar"><a class="btn" href="#/achats">← Achats</a>' +
      (peutRecevoir ? '<button class="btn primary" data-rec>Réceptionner</button>' : '') +
      (a.statut !== 'Annulé' && a.reste_du > 0 ? '<button class="btn" data-pay>Payer</button>' : '') + '<span class="grow"></span>' +
      (a.statut === 'Partiellement reçu' ? '<button class="btn" data-clo>Clôturer (abandonner le reliquat)</button>' : '') +
      (a.statut === 'Commandé' ? '<button class="btn danger" data-ann>Annuler l\'achat</button>' : '') + '</div>');
    main.appendChild(head);
    main.appendChild(ui.el('<div class="cols"><div class="card"><h3>Achat ' + u.esc(a.ref) + ' ' + ui.statutBadge(a.statut) + '</h3><dl class="info">' +
      '<dt>Date</dt><dd>' + u.frDate(a.date) + '</dd><dt>Fournisseur</dt><dd>' + u.esc(GC.nomTiers('Fournisseurs', a.fournisseur_id)) + '</dd>' +
      (a.notes ? '<dt>Notes</dt><dd>' + u.esc(a.notes) + '</dd>' : '') + '</dl></div>' +
      '<div class="card"><h3>Montants</h3><dl class="info"><dt>Sous-total</dt><dd class="num">' + u.money(a.sous_total) + '</dd><dt>Frais</dt><dd class="num">' + u.money(a.frais) +
      '</dd><dt><b>Total</b></dt><dd class="num"><b>' + u.money(a.total) + '</b></dd><dt>Valeur reçue</dt><dd class="num">' + u.money(a.total_recu) +
      '</dd><dt>Payé</dt><dd class="num">' + u.money(a.montant_paye) + '</dd><dt>Reste à payer</dt><dd class="num">' + u.money(a.reste_du) + ' ' + ui.statutBadge(a.statut_paiement) + '</dd></dl></div></div>'));
    var cl = ui.el('<div class="card"><h3>Produits</h3></div>');
    cl.appendChild(ui.table([
      { label: 'Désignation', get: function (l) { return l.designation; } },
      { label: 'Commandé', cls: 'num', get: function (l) { return u.qty(l.quantite); } },
      { label: 'Reçu', cls: 'num', get: function (l) { return u.qty(l.quantite_recue); } },
      { label: 'Prix unit.', cls: 'num', get: function (l) { return u.money(l.prix_unitaire); } },
      { label: 'Coût de revient unit.', cls: 'num', get: function (l) { return u.money(A.coutRevient(a, l), { dec: 2 }); } },
      { label: 'Total', cls: 'num', get: function (l) { return u.money(l.total_ligne); } }
    ], lignes, { search: false }));
    main.appendChild(cl);
    var cp = ui.el('<div class="card"><h3>Paiements</h3></div>');
    cp.appendChild(GC.modules.paiements.tableau(pays));
    main.appendChild(cp);

    var b;
    if ((b = ui.$('[data-rec]', head))) b.onclick = function () { reception(a); };
    if ((b = ui.$('[data-pay]', head))) b.onclick = function () { GC.modules.paiements.formulaire('Achat', id); };
    if ((b = ui.$('[data-ann]', head))) b.onclick = function () {
      ui.prompt('Annuler l\'achat ' + a.ref, 'Motif (obligatoire)', 'Annuler l\'achat').then(function (m) {
        if (m) ui.run(function () { return A.annuler(store.data, id, m); }, 'Achat annulé.').then(function (ok) { if (ok) GC.app.refresh(); });
      });
    };
    if ((b = ui.$('[data-clo]', head))) b.onclick = function () {
      ui.prompt('Clôturer l\'achat ' + a.ref, 'Motif (ex. fournisseur en rupture). Le montant dû devient la valeur reçue.', 'Clôturer').then(function (m) {
        if (m) ui.run(function () { return A.cloturer(store.data, id, m); }, 'Achat clôturé.').then(function (ok) { if (ok) GC.app.refresh(); });
      });
    };
  }

  GC.modules.achats = { render: function (main, param) { if (param) fiche(main, param); else liste(main); } };
})();
