/*
 * Catalogue : catégories, produits + variantes, clients, fournisseurs, comptes, paramètres.
 * Jamais de suppression : désactivation (actif = false), tracée dans l'audit.
 */
(function (C) {
  var u = GC.u, S = GC.logic.stock;

  function nomUnique(tx, table, nom, id) {
    var n = u.norm(nom).trim();
    var dup = tx.all(table, function (r) { return r.id !== id && u.norm(r.nom).trim() === n; })[0];
    if (dup) u.fail('« ' + nom + ' » existe déjà.');
  }

  C.genSku = function (produitNom, v) {
    var base = u.slug(produitNom).slice(0, 10) || 'ART';
    var attrs = [v.taille, v.couleur, v.modele].filter(Boolean).map(function (x) { return u.slug(x).slice(0, 4); }).join('-');
    return base + (attrs ? '-' + attrs : '') + '-' + u.uid().slice(-4).toUpperCase();
  };

  C.enregistrerCategorie = function (db, data) {
    var tx = new GC.Tx(db, data.id ? 'Modification catégorie' : 'Nouvelle catégorie');
    if (!String(data.nom || '').trim()) u.fail('Le nom est obligatoire.');
    nomUnique(tx, 'Categories', data.nom, data.id);
    var row = { nom: data.nom.trim(), description: data.description || '', actif: data.actif !== false };
    if (data.id) tx.update('Categories', data.id, row); else { row.id = u.uid('cat'); tx.insert('Categories', row); }
    return tx;
  };

  /**
   * Produit + variantes.
   * data = { id?, nom, categorie_id, unite, description, actif,
   *   variantes: [{ id?, sku, taille, couleur, modele, prix_achat, prix_vente, stock_min, stock_initial, actif }] }
   */
  C.enregistrerProduit = function (db, data) {
    var tx = new GC.Tx(db, data.id ? 'Modification produit' : 'Nouveau produit');
    var nom = String(data.nom || '').trim();
    if (!nom) u.fail('Le nom du produit est obligatoire.');
    nomUnique(tx, 'Produits', nom, data.id);
    if (!data.variantes || !data.variantes.length) u.fail('Un produit doit avoir au moins une variante (même unique).');
    var row = { nom: nom, categorie_id: data.categorie_id || '', unite: data.unite || 'pièce', description: data.description || '', actif: data.actif !== false };
    var pid = data.id;
    if (pid) tx.update('Produits', pid, row);
    else { row.id = u.uid('prd'); pid = row.id; tx.insert('Produits', row, 'PRD'); }

    var combos = {};
    var skus = {};
    data.variantes.forEach(function (v, i) {
      var key = [v.taille, v.couleur, v.modele].map(function (x) { return u.norm(x).trim(); }).join('|');
      if (combos[key]) u.fail('Variante ' + (i + 1) + ' : même combinaison taille/couleur/modèle qu\'une autre.');
      combos[key] = 1;
      var pa = u.num(v.prix_achat), pv = u.num(v.prix_vente), min = u.num(v.stock_min);
      if (pa < 0 || pv < 0 || min < 0) u.fail('Variante ' + (i + 1) + ' : les prix et le stock minimum doivent être positifs.');
      var sku = String(v.sku || '').trim() || C.genSku(nom, v);
      var skuKey = sku.toLowerCase();
      if (skus[skuKey]) u.fail('Code article (SKU) en double : ' + sku);
      skus[skuKey] = 1;
      var dup = tx.all('Variantes', function (x) { return x.id !== v.id && String(x.sku).toLowerCase() === skuKey; })[0];
      if (dup) u.fail('Le code article ' + sku + ' est déjà utilisé.');
      var set = { sku: sku, taille: v.taille || '', couleur: v.couleur || '', modele: v.modele || '',
        prix_achat: pa, prix_vente: pv, stock_min: min, actif: v.actif !== false };
      if (v.id) {
        tx.update('Variantes', v.id, set);
      } else {
        set.id = u.uid('var'); set.produit_id = pid; set.cout_moyen = pa; set.stock_physique = 0; set.stock_reserve = 0;
        tx.insert('Variantes', set);
        var si = u.num(v.stock_initial);
        if (si < 0) u.fail('Variante ' + (i + 1) + ' : stock initial négatif.');
        if (si > 0) S.mouvement(tx, set.id, { phys: si, type: 'Stock initial', cout: pa, piece_type: 'Stock initial' });
      }
    });
    return tx;
  };

  C.enregistrerTiers = function (db, table, data) {
    var label = table === 'Clients' ? 'client' : 'fournisseur';
    var tx = new GC.Tx(db, (data.id ? 'Modification ' : 'Nouveau ') + label);
    var nom = String(data.nom || '').trim();
    if (!nom) u.fail('Le nom est obligatoire.');
    if (data.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email)) u.fail('Adresse e-mail invalide.');
    var tel = String(data.telephone || '').trim();
    if (tel) {
      var t = tel.replace(/\D/g, '');
      var dup = tx.all(table, function (r) { return r.id !== data.id && String(r.telephone || '').replace(/\D/g, '') === t; })[0];
      if (dup) u.fail('Ce numéro est déjà enregistré pour « ' + dup.nom + ' ».');
    }
    var row = { nom: nom, telephone: tel, email: data.email || '', adresse: data.adresse || '', notes: data.notes || '', actif: data.actif !== false };
    if (data.id) tx.update(table, data.id, row);
    else { row.id = u.uid(table === 'Clients' ? 'cli' : 'frs'); tx.insert(table, row, table === 'Clients' ? 'CLI' : 'FRS'); }
    return tx;
  };

  C.enregistrerCompte = function (db, data) {
    var tx = new GC.Tx(db, data.id ? 'Modification compte' : 'Nouveau compte');
    if (!String(data.nom || '').trim()) u.fail('Le nom du compte est obligatoire.');
    nomUnique(tx, 'Comptes', data.nom, data.id);
    var row = { nom: data.nom.trim(), type: data.type || 'Espèces', solde_initial: u.num(data.solde_initial), notes: data.notes || '', actif: data.actif !== false };
    if (data.id) tx.update('Comptes', data.id, row); else { row.id = u.uid('cpt'); tx.insert('Comptes', row); }
    return tx;
  };

  C.enregistrerParametres = function (db, valeurs) {
    var tx = new GC.Tx(db, 'Paramètres');
    if (valeurs.decimales !== undefined) {
      var d = u.num(valeurs.decimales);
      if (d < 0 || d > 3 || Math.floor(d) !== d) u.fail('Décimales : entre 0 et 3.');
    }
    ['delai_creance_jours', 'delai_reception_jours', 'seuil_ecart_inventaire'].forEach(function (k) {
      if (valeurs[k] !== undefined && (String(valeurs[k]).trim() === '' || u.num(valeurs[k]) < 0)) u.fail('Valeur invalide pour « ' + k.replace(/_/g, ' ') + ' ».');
    });
    Object.keys(valeurs).forEach(function (k) {
      var cur = tx.get('Parametres', k);
      var v = String(valeurs[k] === undefined ? '' : valeurs[k]).trim();
      if (cur) { if (String(cur.valeur) !== v) tx.update('Parametres', k, { valeur: v }); }
      else tx.insert('Parametres', { id: k, valeur: v, description: '' });
    });
    return tx;
  };
})(GC.logic.catalogue = GC.logic.catalogue || {});
