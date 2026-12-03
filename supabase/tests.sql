-- =====================================================================================
-- TESTS DE LA BASE SUPABASE — à lancer dans « SQL Editor » APRÈS schema.sql et après avoir déclaré
-- le propriétaire (select public.definir_proprietaire('...')).
--
-- Les tests s'exécutent en se faisant passer pour le propriétaire connecté (rôle « authenticated »),
-- puis TOUT est annulé à la fin : aucune donnée de test ne reste dans la base (ni compteur, ni audit).
-- Résultat attendu : chaque ligne commence par « OK ».
-- =====================================================================================

create or replace function pg_temp.essai(p_lot jsonb, p_code text) returns text
language plpgsql as $$
declare h text;
begin
  perform public.commit_lot(p_lot, 'tests-sql');
  if p_code is null then return 'OK'; end if;
  return 'ÉCHEC : lot accepté alors que le refus ' || p_code || ' était attendu';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  if p_code is not null and h = p_code then return 'OK (refus ' || p_code || ' : ' || sqlerrm || ')'; end if;
  return 'ÉCHEC : ' || coalesce(h, '?') || ' — ' || sqlerrm;
end $$;

create or replace function pg_temp.lancer_tests() returns setof text
language plpgsql as $$
declare
  res text[] := '{}';
  v_owner uuid;
  v_ref text; v_n int; v_j jsonb; h text;
  j date := current_date;
begin
  select user_id into v_owner from public.proprietaires order by cree_le limit 1;
  if v_owner is null then
    return next 'IMPOSSIBLE : aucun propriétaire déclaré. Lancez d''abord select public.definir_proprietaire(''votre-email'');';
    return;
  end if;

  begin
    perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    set local role authenticated;

    -- 1. Création catalogue (catégorie, produit, variante avec stock 5)
    res := res || ('01 Création catalogue : ' || pg_temp.essai(jsonb_build_object('idem', 'T-1', 'label', 'test', 'updates', '[]'::jsonb,
      'inserts', jsonb_build_array(
        jsonb_build_object('table', 'Categories', 'row', jsonb_build_object('id', 'T-CAT', 'nom', 'Test', 'actif', true)),
        jsonb_build_object('table', 'Produits', 'refPrefix', 'PRD', 'row', jsonb_build_object('id', 'T-PRD', 'ref', '', 'nom', 'Produit test', 'categorie_id', 'T-CAT', 'actif', true)),
        jsonb_build_object('table', 'Variantes', 'row', jsonb_build_object('id', 'T-VAR', 'produit_id', 'T-PRD', 'sku', 'TEST-SKU-1', 'prix_vente', 1000, 'stock_physique', 5, 'stock_reserve', 0, 'actif', true))
      )), null));

    -- 2. Lecture directe autorisée pour le propriétaire (RLS)
    select stock_physique::int into v_n from public.variantes where id = 'T-VAR';
    res := res || ('02 Lecture RLS propriétaire : ' || case when v_n = 5 then 'OK' else 'ÉCHEC (' || coalesce(v_n::text, 'rien') || ')' end);

    -- 3. Même lot renvoyé deux fois
    res := res || ('03 Double envoi : ' || pg_temp.essai(jsonb_build_object('idem', 'T-1', 'label', 'test', 'inserts', '[]'::jsonb), 'DOUBLON'));

    -- 4. Version périmée (autre appareil)
    res := res || ('04 Conflit de version : ' || pg_temp.essai(jsonb_build_object('idem', 'T-4', 'label', 'test',
      'updates', jsonb_build_array(jsonb_build_object('table', 'Variantes', 'id', 'T-VAR', 'version', 99, 'set', jsonb_build_object('prix_vente', 1)))), 'CONFLIT'));

    -- 5. Stock négatif interdit
    res := res || ('05 Stock négatif : ' || pg_temp.essai(jsonb_build_object('idem', 'T-5', 'label', 'test',
      'updates', jsonb_build_array(jsonb_build_object('table', 'Variantes', 'id', 'T-VAR', 'version', 1, 'set', jsonb_build_object('stock_physique', 5, 'stock_reserve', 6)))), 'STOCK'));

    -- 6. SKU en double (majuscules/minuscules ignorées)
    res := res || ('06 SKU en double : ' || pg_temp.essai(jsonb_build_object('idem', 'T-6', 'label', 'test',
      'inserts', jsonb_build_array(jsonb_build_object('table', 'Variantes', 'row', jsonb_build_object('id', 'T-VAR2', 'produit_id', 'T-PRD', 'sku', 'test-sku-1')))), 'DOUBLON'));

    -- 7. Vente livrée de 1 000 avec référence automatique
    res := res || ('07 Vente + référence : ' || pg_temp.essai(jsonb_build_object('idem', 'T-7', 'label', 'test',
      'inserts', jsonb_build_array(
        jsonb_build_object('table', 'Ventes', 'refPrefix', 'VTE', 'row', jsonb_build_object('id', 'T-VTE', 'ref', '', 'date', j, 'statut', 'Livrée', 'total', 1000, 'date_livraison', j, 'client_id', '')),
        jsonb_build_object('table', 'VentesLignes', 'row', jsonb_build_object('id', 'T-VL', 'vente_id', 'T-VTE', 'variante_id', 'T-VAR', 'designation', 'Produit test', 'quantite', 1, 'prix_unitaire', 1000, 'total_ligne', 1000, 'actif', true))
      )), null));
    select ref into v_ref from public.ventes where id = 'T-VTE';
    res := res || ('08 Format de référence : ' || case when v_ref ~ ('^VTE-' || to_char(j, 'YYYY') || '-[0-9]{5}$') then 'OK (' || v_ref || ')' else 'ÉCHEC (' || coalesce(v_ref, 'vide') || ')' end);

    -- 9. Paiements : 600 accepté, puis 600 de plus refusé (dépasse 1 000)
    res := res || ('09 Paiement 600 : ' || pg_temp.essai(jsonb_build_object('idem', 'T-9', 'label', 'test',
      'inserts', jsonb_build_array(jsonb_build_object('table', 'Paiements', 'refPrefix', 'PAY', 'row', jsonb_build_object('id', 'T-PAY1', 'ref', '', 'date', j, 'sens', 'Entrée', 'type_piece', 'Vente', 'piece_id', 'T-VTE', 'compte_id', 'CPT-CAISSE', 'mode', 'Espèces', 'montant', 600, 'reference_externe', 'MP-TEST-1', 'statut', 'Validé', 'avoir_id', '')))), null));
    res := res || ('10 Paiement au-delà du total : ' || pg_temp.essai(jsonb_build_object('idem', 'T-10', 'label', 'test',
      'inserts', jsonb_build_array(jsonb_build_object('table', 'Paiements', 'row', jsonb_build_object('id', 'T-PAY2', 'date', j, 'sens', 'Entrée', 'type_piece', 'Vente', 'piece_id', 'T-VTE', 'compte_id', 'CPT-CAISSE', 'montant', 600, 'statut', 'Validé')))), 'PAIEMENT'));
    res := res || ('11 Remboursement > reçu : ' || pg_temp.essai(jsonb_build_object('idem', 'T-11', 'label', 'test',
      'inserts', jsonb_build_array(jsonb_build_object('table', 'Paiements', 'row', jsonb_build_object('id', 'T-PAY3', 'date', j, 'sens', 'Sortie', 'type_piece', 'Vente', 'piece_id', 'T-VTE', 'compte_id', 'CPT-CAISSE', 'montant', 700, 'statut', 'Validé')))), 'PAIEMENT'));
    res := res || ('12 Référence de transaction en double : ' || pg_temp.essai(jsonb_build_object('idem', 'T-12', 'label', 'test',
      'inserts', jsonb_build_array(jsonb_build_object('table', 'Paiements', 'row', jsonb_build_object('id', 'T-PAY4', 'date', j, 'sens', 'Entrée', 'type_piece', 'Vente', 'piece_id', 'T-VTE', 'compte_id', 'CPT-MOMO', 'montant', 100, 'reference_externe', 'mp-test-1', 'statut', 'Validé')))), 'DOUBLON'));

    -- 13. Lien vers une variante inexistante
    res := res || ('13 Lien invalide : ' || pg_temp.essai(jsonb_build_object('idem', 'T-13', 'label', 'test',
      'inserts', jsonb_build_array(jsonb_build_object('table', 'VentesLignes', 'row', jsonb_build_object('id', 'T-VL9', 'vente_id', 'T-VTE', 'variante_id', 'N-EXISTE-PAS', 'quantite', 1)))), 'REFERENCE'));

    -- 14. Atomicité : la catégorie valide du lot refusé ne doit pas exister
    perform pg_temp.essai(jsonb_build_object('idem', 'T-14', 'label', 'test',
      'inserts', jsonb_build_array(
        jsonb_build_object('table', 'Categories', 'row', jsonb_build_object('id', 'T-CAT2', 'nom', 'Ne doit pas rester')),
        jsonb_build_object('table', 'Variantes', 'row', jsonb_build_object('id', 'T-VAR3', 'produit_id', 'T-PRD', 'stock_physique', -3)))), 'STOCK');
    select count(*) into v_n from public.categories where id = 'T-CAT2';
    res := res || ('14 Atomicité (lot refusé = rien écrit) : ' || case when v_n = 0 then 'OK' else 'ÉCHEC' end);

    -- 15. Colonne inconnue
    res := res || ('15 Colonne inconnue : ' || pg_temp.essai(jsonb_build_object('idem', 'T-15', 'label', 'test',
      'inserts', jsonb_build_array(jsonb_build_object('table', 'Categories', 'row', jsonb_build_object('id', 'T-CAT3', 'pirate', 'x')))), 'REQUETE'));

    -- 16. Table non autorisée
    res := res || ('16 Table interdite : ' || pg_temp.essai(jsonb_build_object('idem', 'T-16', 'label', 'test',
      'inserts', jsonb_build_array(jsonb_build_object('table', 'proprietaires', 'row', jsonb_build_object('id', 'x')))), 'REQUETE'));

    -- 17. Retour supérieur à la quantité vendue (1 vendu, 2 retournés)
    res := res || ('17 Retour > vendu : ' || pg_temp.essai(jsonb_build_object('idem', 'T-17', 'label', 'test',
      'inserts', jsonb_build_array(
        jsonb_build_object('table', 'Retours', 'row', jsonb_build_object('id', 'T-RET', 'date', j, 'vente_id', 'T-VTE', 'type', 'Avoir', 'motif', 'test')),
        jsonb_build_object('table', 'RetoursLignes', 'row', jsonb_build_object('id', 'T-RL', 'retour_id', 'T-RET', 'vente_id', 'T-VTE', 'vente_ligne_id', 'T-VL', 'variante_id', 'T-VAR', 'quantite', 2)))), 'RETOUR'));

    -- 18. Avoir utilisé au-delà de son montant
    res := res || ('18 Avoir dépassé : ' || pg_temp.essai(jsonb_build_object('idem', 'T-18', 'label', 'test',
      'inserts', jsonb_build_array(jsonb_build_object('table', 'Avoirs', 'row', jsonb_build_object('id', 'T-AV', 'date', j, 'montant', 500, 'montant_utilise', 800, 'statut', 'Ouvert')))), 'AVOIR'));

    -- 19. Journal d'audit alimenté
    v_j := public.journal_audit(50);
    res := res || ('19 Journal d''audit : ' || case when jsonb_array_length(v_j->'rows') >= 5 then 'OK (' || jsonb_array_length(v_j->'rows') || ' lignes)' else 'ÉCHEC' end);

    -- 20. Chargement complet
    v_j := public.charger_tout();
    res := res || ('20 charger_tout : ' || case when jsonb_array_length(v_j->'data'->'Ventes') >= 1 and v_j->'data' ? '_Mouvements'
      and (v_j->'data'->'Ventes'->0) ? 'ref' then 'OK' else 'ÉCHEC' end);

    -- 21. Écriture directe dans une table : interdite même pour le propriétaire
    begin
      insert into public.categories (id, nom) values ('T-DIRECT', 'x');
      res := res || '21 Écriture directe bloquée : ÉCHEC (insertion acceptée)'::text;
    exception when insufficient_privilege then
      res := res || '21 Écriture directe bloquée : OK'::text;
    end;

    -- 22. Lecture des tables techniques interdite
    begin
      perform count(*) from public.audit;
      res := res || '22 Table audit protégée : ÉCHEC (lecture acceptée)'::text;
    exception when insufficient_privilege then
      res := res || '22 Table audit protégée : OK'::text;
    end;

    -- 23. Utilisateur connecté mais non autorisé
    perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
    res := res || ('23 Compte non autorisé (écriture) : ' || pg_temp.essai(jsonb_build_object('idem', 'T-23', 'inserts', '[]'::jsonb), 'AUTH'));
    select count(*) into v_n from public.ventes;
    res := res || ('24 Compte non autorisé (lecture) : ' || case when v_n = 0 then 'OK (0 ligne visible)' else 'ÉCHEC (' || v_n || ' lignes visibles)' end);

    -- 25. Visiteur anonyme (clé publique seule, sans connexion)
    reset role;
    set local role anon;
    begin
      perform count(*) from public.ventes;
      res := res || '25 Visiteur anonyme : ÉCHEC (lecture acceptée)'::text;
    exception when insufficient_privilege then
      res := res || '25 Visiteur anonyme : OK (accès refusé)'::text;
    end;
    begin
      perform public.commit_lot('{"idem":"T-25"}'::jsonb, 'x');
      res := res || '26 Visiteur anonyme (commit_lot) : ÉCHEC (appel accepté)'::text;
    exception when insufficient_privilege then
      res := res || '26 Visiteur anonyme (commit_lot) : OK (accès refusé)'::text;
    end;

    raise exception 'FIN_DES_TESTS';   -- annule TOUT ce qui précède
  exception when others then
    if sqlerrm <> 'FIN_DES_TESTS' then
      get stacked diagnostics h = pg_exception_hint;
      res := res || ('ARRÊT INATTENDU : ' || sqlerrm || coalesce(' [' || h || ']', ''));
    end if;
  end;

  return query select unnest(res);
  return next 'Fin : les données de test ont été annulées (base inchangée).';
end $$;

select * from pg_temp.lancer_tests() as resultat;
