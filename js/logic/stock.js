/*
 * Règles de stock (fonctions pures sur une Tx).
 *   disponible = physique − réservé
 *   Chaque variation crée une ligne dans _Mouvements (avant / après, pièce liée).
 */
(function (S) {
  var u = GC.u;

  S.disponible = function (v) { return u.round((Number(v.stock_physique) || 0) - (Number(v.stock_reserve) || 0), 3); };

  S.negatifAutorise = function (db) {
    var p = (db.Parametres || []).filter(function (r) { return r.id === 'stock_negatif_autorise'; })[0];
    return !!p && String(p.valeur).toLowerCase() === 'oui';
  };

  S.libelle = function (v, produits) {
    var p = produits ? produits[v.produit_id] : null;
    var attrs = [v.taille, v.couleur, v.modele].filter(Boolean).join(' / ');
    return (p ? p.nom : v.sku) + (attrs ? ' — ' + attrs : '');
  };

  /**
   * Applique un mouvement.
   * @param {GC.Tx} tx
   * @param {string} varianteId
   * @param {object} m  { phys: Δphysique, res: Δréservé, type, piece_type, piece_id, cout, notes, date }
   */
  S.mouvement = function (tx, varianteId, m) {
    var v = tx.get('Variantes', varianteId);
    if (!v) u.fail('Variante introuvable.');
    var physAv = Number(v.stock_physique) || 0, resAv = Number(v.stock_reserve) || 0;
    var physAp = u.round(physAv + (m.phys || 0), 3), resAp = u.round(resAv + (m.res || 0), 3);
    if (!S.negatifAutorise(tx.db)) {
      if (physAp < 0 || resAp < 0 || physAp - resAp < -1e-9) {
        u.fail('Stock insuffisant pour ' + (v.sku || 'la variante') + ' (disponible : ' + u.qty(physAv - resAv) + ').', 'STOCK');
      }
    }
    var set = { stock_physique: physAp, stock_reserve: resAp };
    // Coût moyen pondéré : recalculé seulement sur une entrée valorisée
    if (m.phys > 0 && m.cout !== undefined && m.cout !== null && m.majCout !== false) {
      var cm = Number(v.cout_moyen) || 0;
      set.cout_moyen = physAv <= 0 ? u.round(m.cout, 4) : u.round((physAv * cm + m.phys * m.cout) / (physAv + m.phys), 4);
    }
    tx.update('Variantes', varianteId, set);
    tx.insert('_Mouvements', {
      id: u.uid('mvt'), date: m.date || u.nowLocal(), variante_id: varianteId, type: m.type,
      quantite_physique: m.phys || 0, quantite_reservee: m.res || 0,
      physique_avant: physAv, physique_apres: physAp, reserve_avant: resAv, reserve_apres: resAp,
      cout_unitaire: m.cout !== undefined && m.cout !== null ? m.cout : (Number(v.cout_moyen) || 0),
      piece_type: m.piece_type || '', piece_id: m.piece_id || '', notes: m.notes || ''
    });
    return tx.get('Variantes', varianteId);
  };

  /** Ajustement manuel (casse, perte, correction) : motif obligatoire. */
  S.ajuster = function (db, varianteId, nouvelleQte, motif) {
    if (!motif || !String(motif).trim()) u.fail('Indiquez le motif de l\'ajustement.');
    var q = u.num(nouvelleQte);
    if (q < 0 && !S.negatifAutorise(db)) u.fail('La quantité ne peut pas être négative.');
    var tx = new GC.Tx(db, 'Ajustement de stock');
    var v = tx.get('Variantes', varianteId);
    var delta = u.round(q - (Number(v.stock_physique) || 0), 3);
    if (delta === 0) u.fail('Aucun écart : la quantité est déjà ' + u.qty(q) + '.');
    S.mouvement(tx, varianteId, { phys: delta, type: 'Ajustement', piece_type: 'Ajustement', notes: motif, majCout: false });
    return tx;
  };

  /** État d'alerte d'une variante. */
  S.etat = function (v) {
    var dispo = S.disponible(v), min = Number(v.stock_min) || 0;
    if (dispo <= 0) return { code: 'rupture', label: 'Rupture' };
    if (min > 0 && dispo <= min) return { code: 'alerte', label: 'Stock bas' };
    return { code: 'ok', label: 'OK' };
  };

  S.alertes = function (db) {
    var produits = u.byId(db.Produits);
    return (db.Variantes || []).filter(function (v) {
      var p = produits[v.produit_id];
      return v.actif !== false && (!p || p.actif !== false);
    }).map(function (v) {
      return { variante: v, etat: S.etat(v), libelle: S.libelle(v, produits) };
    }).filter(function (a) { return a.etat.code !== 'ok'; });
  };

  S.valeurStock = function (db) {
    return u.round(u.sum(db.Variantes || [], function (v) { return Math.max(0, Number(v.stock_physique) || 0) * (Number(v.cout_moyen) || 0); }), 2);
  };
})(GC.logic.stock = GC.logic.stock || {});
