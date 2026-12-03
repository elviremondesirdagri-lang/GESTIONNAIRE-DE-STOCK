-- =====================================================================================
-- GESTION COMMERCIALE — Base de données Supabase (PostgreSQL)
--
-- À exécuter UNE FOIS dans Supabase : menu « SQL Editor » › New query › coller tout ce fichier › Run.
-- Le script peut être relancé sans danger : il crée ce qui manque et ne supprime aucune donnée.
--
-- Principes de sécurité :
--   * RLS (Row Level Security) activé sur TOUTES les tables ;
--   * le navigateur ne peut que LIRE, et seulement si l'utilisateur connecté est déclaré propriétaire ;
--   * toute écriture passe par la fonction commit_lot(), qui applique un lot complet ou le refuse en entier
--     (verrou, contrôle de version, références uniques, anti-doublon, revalidation du stock et des paiements,
--     journal d'audit) — mêmes règles que l'ancien serveur Google et que js/core/localdb.js ;
--   * aucune suppression : les annulations sont des changements de statut, toutes tracées.
--
-- Codes d'erreur renvoyés à l'application (champ « hint ») : AUTH, REQUETE, INTROUVABLE, CONFLIT, DOUBLON,
-- STOCK, PAIEMENT, AVOIR, RETOUR, REFERENCE.
-- =====================================================================================

-- -------------------------------------------------------------------------------------
-- 1. TABLES MÉTIER
--    Les noms de colonnes sont ceux qu'utilise l'application (objets JavaScript).
--    Textes : '' par défaut ; nombres : 0 par défaut ; colonnes « *_id » qui pointent vers une autre table :
--    vides = NULL (contrôlées par des clés étrangères).
-- -------------------------------------------------------------------------------------

create table if not exists public.parametres (
  id text primary key,
  valeur text not null default '',
  description text not null default '',
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.comptes (
  id text primary key,
  nom text not null default '',
  type text not null default '',
  solde_initial numeric not null default 0,
  actif boolean not null default true,
  notes text not null default '',
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.categories (
  id text primary key,
  nom text not null default '',
  description text not null default '',
  actif boolean not null default true,
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.produits (
  id text primary key,
  ref text not null default '',
  nom text not null default '',
  categorie_id text references public.categories(id) deferrable initially deferred,
  unite text not null default '',
  description text not null default '',
  actif boolean not null default true,
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.variantes (
  id text primary key,
  produit_id text references public.produits(id) deferrable initially deferred,
  sku text not null default '',
  taille text not null default '',
  couleur text not null default '',
  modele text not null default '',
  prix_achat numeric not null default 0,
  prix_vente numeric not null default 0,
  cout_moyen numeric not null default 0,
  stock_physique numeric not null default 0,
  stock_reserve numeric not null default 0,
  stock_min numeric not null default 0,
  actif boolean not null default true,
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.clients (
  id text primary key,
  ref text not null default '',
  nom text not null default '',
  telephone text not null default '',
  email text not null default '',
  adresse text not null default '',
  notes text not null default '',
  actif boolean not null default true,
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.fournisseurs (
  id text primary key,
  ref text not null default '',
  nom text not null default '',
  telephone text not null default '',
  email text not null default '',
  adresse text not null default '',
  notes text not null default '',
  actif boolean not null default true,
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.ventes (
  id text primary key,
  ref text not null default '',
  date date,
  client_id text references public.clients(id) deferrable initially deferred,
  canal text not null default '',
  statut text not null default 'Brouillon'
    constraint ventes_statut_valide check (statut in ('Brouillon','Confirmée','En préparation','Expédiée','Livrée','Annulée')),
  sous_total numeric not null default 0,
  remise_type text not null default '',
  remise_valeur numeric not null default 0,
  remise_montant numeric not null default 0,
  frais numeric not null default 0,
  total numeric not null default 0,
  cmv numeric not null default 0,
  marge numeric not null default 0,
  montant_paye numeric not null default 0,
  reste_du numeric not null default 0,
  statut_paiement text not null default '',
  date_livraison date,
  notes text not null default '',
  montant_retourne numeric not null default 0,
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.ventes_lignes (
  id text primary key,
  vente_id text references public.ventes(id) deferrable initially deferred,
  variante_id text references public.variantes(id) deferrable initially deferred,
  designation text not null default '',
  quantite numeric not null default 0 constraint ventes_lignes_quantite_positive check (quantite > 0),
  prix_unitaire numeric not null default 0,
  remise_ligne numeric not null default 0,
  total_ligne numeric not null default 0,
  cout_unitaire numeric not null default 0,
  cout_total numeric not null default 0,
  actif boolean not null default true,
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.achats (
  id text primary key,
  ref text not null default '',
  date date,
  fournisseur_id text references public.fournisseurs(id) deferrable initially deferred,
  statut text not null default 'Commandé'
    constraint achats_statut_valide check (statut in ('Commandé','Partiellement reçu','Reçu','Clôturé','Annulé')),
  sous_total numeric not null default 0,
  frais numeric not null default 0,
  total numeric not null default 0,
  total_recu numeric not null default 0,
  montant_paye numeric not null default 0,
  reste_du numeric not null default 0,
  statut_paiement text not null default '',
  notes text not null default '',
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.achats_lignes (
  id text primary key,
  achat_id text references public.achats(id) deferrable initially deferred,
  variante_id text references public.variantes(id) deferrable initially deferred,
  designation text not null default '',
  quantite numeric not null default 0 constraint achats_lignes_quantite_positive check (quantite > 0),
  quantite_recue numeric not null default 0 constraint achats_lignes_recue_positive check (quantite_recue >= 0),
  prix_unitaire numeric not null default 0,
  total_ligne numeric not null default 0,
  actif boolean not null default true,
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.depenses (
  id text primary key,
  ref text not null default '',
  date date,
  categorie text not null default '',
  description text not null default '',
  fournisseur_id text references public.fournisseurs(id) deferrable initially deferred,
  total numeric not null default 0,
  montant_paye numeric not null default 0,
  reste_du numeric not null default 0,
  statut_paiement text not null default '',
  statut text not null default 'Validée'
    constraint depenses_statut_valide check (statut in ('Validée','Annulée')),
  notes text not null default '',
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.retours (
  id text primary key,
  ref text not null default '',
  date date,
  vente_id text references public.ventes(id) deferrable initially deferred,
  client_id text references public.clients(id) deferrable initially deferred,
  type text not null default ''
    constraint retours_type_valide check (type in ('Remboursement','Avoir','Échange')),
  montant numeric not null default 0,
  cout_retour numeric not null default 0,
  montant_rembourse numeric not null default 0,
  montant_avoir numeric not null default 0,
  avoir_id text,               -- lien circulaire avec avoirs : clé étrangère ajoutée plus bas
  vente_echange_id text references public.ventes(id) deferrable initially deferred,
  motif text not null default '',
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.retours_lignes (
  id text primary key,
  retour_id text references public.retours(id) deferrable initially deferred,
  vente_id text references public.ventes(id) deferrable initially deferred,
  vente_ligne_id text references public.ventes_lignes(id) deferrable initially deferred,
  variante_id text references public.variantes(id) deferrable initially deferred,
  designation text not null default '',
  quantite numeric not null default 0 constraint retours_lignes_quantite_positive check (quantite >= 0),
  prix_unitaire numeric not null default 0,
  montant numeric not null default 0,
  revendable boolean not null default false,
  cout_unitaire numeric not null default 0,
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.avoirs (
  id text primary key,
  ref text not null default '',
  date date,
  client_id text references public.clients(id) deferrable initially deferred,
  retour_id text references public.retours(id) deferrable initially deferred,
  montant numeric not null default 0,
  montant_utilise numeric not null default 0,
  solde numeric not null default 0,
  statut text not null default 'Ouvert'
    constraint avoirs_statut_valide check (statut in ('Ouvert','Utilisé')),
  notes text not null default '',
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  constraint avoirs_utilisation_valide check (montant_utilise >= -0.005 and montant_utilise <= montant + 0.005)
);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'retours_avoir_id_fkey') then
    alter table public.retours add constraint retours_avoir_id_fkey
      foreign key (avoir_id) references public.avoirs(id) deferrable initially deferred;
  end if;
end $$;

create table if not exists public.paiements (
  id text primary key,
  ref text not null default '',
  date date,
  sens text not null default 'Entrée'
    constraint paiements_sens_valide check (sens in ('Entrée','Sortie')),
  type_piece text not null default '',
  piece_id text not null default '',        -- vente, achat ou dépense selon type_piece
  tiers_id text not null default '',        -- client ou fournisseur selon type_piece
  compte_id text references public.comptes(id) deferrable initially deferred,   -- vide pour un paiement par avoir
  mode text not null default '',
  montant numeric not null default 0,
  reference_externe text not null default '',
  notes text not null default '',
  statut text not null default 'Validé'
    constraint paiements_statut_valide check (statut in ('Validé','Annulé')),
  avoir_id text references public.avoirs(id) deferrable initially deferred,
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  constraint paiements_montant_positif check (statut = 'Annulé' or montant > 0)
);

create table if not exists public.inventaires (
  id text primary key,
  ref text not null default '',
  date date,
  statut text not null default 'En cours'
    constraint inventaires_statut_valide check (statut in ('En cours','Validé','Annulé')),
  perimetre text not null default '',
  notes text not null default '',
  nb_lignes numeric not null default 0,
  ecart_valeur numeric not null default 0,
  date_validation timestamp,
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.inventaires_lignes (
  id text primary key,
  inventaire_id text references public.inventaires(id) deferrable initially deferred,
  variante_id text references public.variantes(id) deferrable initially deferred,
  designation text not null default '',
  stock_theorique numeric not null default 0,
  stock_compte numeric not null default 0,
  compte boolean not null default false,
  ecart numeric not null default 0,
  cout_unitaire numeric not null default 0,
  valeur_ecart numeric not null default 0,
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.mouvements (
  id text primary key,
  date timestamp,
  variante_id text references public.variantes(id) deferrable initially deferred,
  type text not null default '',
  quantite_physique numeric not null default 0,
  quantite_reservee numeric not null default 0,
  physique_avant numeric not null default 0,
  physique_apres numeric not null default 0,
  reserve_avant numeric not null default 0,
  reserve_apres numeric not null default 0,
  cout_unitaire numeric not null default 0,
  piece_type text not null default '',
  piece_id text not null default '',
  notes text not null default '',
  version int not null default 1,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

-- -------------------------------------------------------------------------------------
-- 2. TABLES TECHNIQUES (jamais lisibles directement par le navigateur)
-- -------------------------------------------------------------------------------------

create table if not exists public.proprietaires (      -- comptes autorisés à utiliser l'application
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  cree_le timestamptz not null default now()
);

create table if not exists public.compteurs (           -- numérotation VTE-2026-00001…
  id text primary key,
  valeur int not null default 0
);

create table if not exists public.idempotence (         -- anti double envoi
  id text primary key,
  date timestamptz not null default now(),
  operation text not null default '',
  appareil text not null default ''
);

create table if not exists public.audit (               -- journal : jamais modifié, jamais vidé par l'application
  id bigint generated always as identity primary key,
  date timestamptz not null default now(),
  utilisateur uuid,
  appareil text not null default '',
  operation text not null default '',
  action text not null default '',
  table_nom text not null default '',
  ligne_id text not null default '',
  avant jsonb,
  apres jsonb
);

create table if not exists public.revisions (           -- signal de synchronisation temps réel
  id int primary key,
  valeur bigint not null default 0,
  appareil text not null default '',
  modifie_le timestamptz not null default now()
);
insert into public.revisions (id, valeur) values (1, 0) on conflict (id) do nothing;

-- -------------------------------------------------------------------------------------
-- 3. INDEX (unicité + rapidité)
-- -------------------------------------------------------------------------------------

create unique index if not exists variantes_sku_unique on public.variantes (lower(btrim(sku))) where btrim(sku) <> '';
create unique index if not exists paiements_refext_unique on public.paiements (lower(btrim(reference_externe)))
  where btrim(reference_externe) <> '' and statut <> 'Annulé';

create index if not exists produits_categorie_idx on public.produits (categorie_id);
create index if not exists variantes_produit_idx on public.variantes (produit_id);
create index if not exists ventes_date_idx on public.ventes (date);
create index if not exists ventes_client_idx on public.ventes (client_id);
create index if not exists ventes_lignes_vente_idx on public.ventes_lignes (vente_id);
create index if not exists ventes_lignes_variante_idx on public.ventes_lignes (variante_id);
create index if not exists achats_date_idx on public.achats (date);
create index if not exists achats_fournisseur_idx on public.achats (fournisseur_id);
create index if not exists achats_lignes_achat_idx on public.achats_lignes (achat_id);
create index if not exists paiements_piece_idx on public.paiements (type_piece, piece_id);
create index if not exists paiements_date_idx on public.paiements (date);
create index if not exists depenses_date_idx on public.depenses (date);
create index if not exists retours_vente_idx on public.retours (vente_id);
create index if not exists retours_lignes_vl_idx on public.retours_lignes (vente_ligne_id);
create index if not exists avoirs_client_idx on public.avoirs (client_id);
create index if not exists inventaires_lignes_inv_idx on public.inventaires_lignes (inventaire_id);
create index if not exists mouvements_variante_idx on public.mouvements (variante_id, date);
create index if not exists audit_date_idx on public.audit (date desc);

-- -------------------------------------------------------------------------------------
-- 4. DONNÉES DE DÉPART (paramètres et comptes par défaut ; jamais écrasés si déjà présents)
-- -------------------------------------------------------------------------------------

insert into public.parametres (id, valeur) values
  ('nom_boutique', 'Ma Boutique'),
  ('devise', 'FCFA'),
  ('decimales', '0'),
  ('canaux', 'Boutique,WhatsApp,Facebook,Instagram,Site web,Téléphone'),
  ('modes_paiement', 'Espèces,Mobile Money,Virement,Carte'),
  ('stock_negatif_autorise', 'non'),
  ('delai_creance_jours', '30'),
  ('delai_reception_jours', '15'),
  ('seuil_ecart_inventaire', '50000'),
  ('categories_depenses', 'Loyer,Salaires,Électricité / eau,Transport,Communication,Marketing,Fournitures,Impôts et taxes,Entretien,Banque / frais,Autre')
on conflict (id) do nothing;

insert into public.comptes (id, nom, type) values
  ('CPT-CAISSE', 'Caisse', 'Espèces'),
  ('CPT-MOMO', 'Mobile Money', 'Mobile Money'),
  ('CPT-BANQUE', 'Banque', 'Banque')
on conflict (id) do nothing;

-- -------------------------------------------------------------------------------------
-- 5. FONCTIONS INTERNES
-- -------------------------------------------------------------------------------------

-- Nom utilisé par l'application -> nom de la table SQL (liste blanche des tables écrivables)
create or replace function public.gc_table(p_nom text) returns text
language sql immutable set search_path = public as $$
  select case p_nom
    when 'Parametres' then 'parametres'        when 'Comptes' then 'comptes'
    when 'Categories' then 'categories'        when 'Produits' then 'produits'
    when 'Variantes' then 'variantes'          when 'Clients' then 'clients'
    when 'Fournisseurs' then 'fournisseurs'    when 'Ventes' then 'ventes'
    when 'VentesLignes' then 'ventes_lignes'   when 'Achats' then 'achats'
    when 'AchatsLignes' then 'achats_lignes'   when 'Paiements' then 'paiements'
    when '_Mouvements' then 'mouvements'       when 'Depenses' then 'depenses'
    when 'Retours' then 'retours'              when 'RetoursLignes' then 'retours_lignes'
    when 'Avoirs' then 'avoirs'                when 'Inventaires' then 'inventaires'
    when 'InventairesLignes' then 'inventaires_lignes'
  end
$$;

create or replace function public.gc_tables_client() returns text[]
language sql immutable as $$
  select array['Parametres','Comptes','Categories','Produits','Variantes','Clients','Fournisseurs','Ventes',
    'VentesLignes','Achats','AchatsLignes','Paiements','_Mouvements','Depenses','Retours','RetoursLignes',
    'Avoirs','Inventaires','InventairesLignes']
$$;

-- L'utilisateur connecté est-il autorisé ? (utilisée par les règles RLS)
create or replace function public.est_proprietaire() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from public.proprietaires where user_id = auth.uid())
$$;

-- Remplace les NULL par '' (l'application attend des chaînes vides, comme avant)
create or replace function public.gc_sans_nulls(p jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_object_agg(key, case when value = 'null'::jsonb then '""'::jsonb else value end), '{}'::jsonb)
  from jsonb_each(p)
$$;

-- Vérifie et convertit les valeurs envoyées par l'application selon le type de chaque colonne.
-- Colonne inconnue = refus (protège contre l'écriture de champs non prévus).
create or replace function public.gc_nettoyer(p_table text, p_obj jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  k text; v jsonb; t text; nullable text; res jsonb := '{}'::jsonb;
begin
  for k, v in select key, value from jsonb_each(coalesce(p_obj, '{}'::jsonb)) loop
    if k in ('id', 'version', 'cree_le', 'modifie_le') then continue; end if;
    select c.data_type, c.is_nullable into t, nullable
      from information_schema.columns c
     where c.table_schema = 'public' and c.table_name = p_table and c.column_name = k;
    if t is null then
      raise exception 'Colonne inconnue « % » dans %.', k, p_table using hint = 'REQUETE';
    end if;
    if v = 'null'::jsonb or (v = '""'::jsonb and (t <> 'text' or nullable = 'YES')) then
      v := case
             when t = 'numeric' or t = 'integer' then '0'::jsonb
             when t = 'boolean' then 'false'::jsonb
             when t = 'text' and nullable = 'NO' then '""'::jsonb
             else 'null'::jsonb
           end;
    elsif t = 'text' and jsonb_typeof(v) <> 'string' then
      v := to_jsonb(v #>> '{}');
    elsif t = 'boolean' and jsonb_typeof(v) = 'string' then
      v := to_jsonb(lower(v #>> '{}') in ('true', 'vrai', 'oui', '1'));
    end if;
    res := res || jsonb_build_object(k, v);
  end loop;
  return res;
end $$;

-- -------------------------------------------------------------------------------------
-- 6. COMMIT_LOT : applique un lot d'écritures de l'application, en entier ou pas du tout.
--    lot = { idem, label, inserts:[{table,row,refPrefix}], updates:[{table,id,version,set}] }
-- -------------------------------------------------------------------------------------
create or replace function public.commit_lot(lot jsonb, appareil text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_idem text := lot->>'idem';
  v_label text := left(coalesce(lot->>'label', ''), 120);
  v_app text := left(coalesce(appareil, ''), 80);
  v_now timestamptz := now();
  op jsonb; v_tab text; v_id text; v_set jsonb; v_row jsonb; v_avant jsonb; v_cols text; v_ver int;
  v_prefix text; v_key text; v_num int; v_ref text;
  v_touch jsonb := '{}'::jsonb;   -- { "Ventes": ["id1", ...], ... }
  v_neg boolean; r record; v_max numeric; v_net numeric; v_contrainte text; v_out jsonb := '{}'::jsonb;
begin
  if not public.est_proprietaire() then
    raise exception 'Accès refusé : ce compte n''est pas autorisé à utiliser l''application.' using hint = 'AUTH';
  end if;
  if coalesce(v_idem, '') = '' then
    raise exception 'Clé d''idempotence manquante.' using hint = 'REQUETE';
  end if;

  -- Un seul lot à la fois (équivalent du verrou Google), relâché automatiquement à la fin
  perform pg_advisory_xact_lock(hashtext('gestion_commerciale_commit'));

  -- Anti double envoi
  insert into idempotence (id, date, operation, appareil) values (v_idem, v_now, v_label, v_app)
  on conflict (id) do nothing;
  if not found then
    raise exception 'Cette opération a déjà été enregistrée (double envoi bloqué).' using hint = 'DOUBLON';
  end if;

  begin
    set constraints all deferred;   -- les liens sont contrôlés à la fin du lot (lignes créées dans n'importe quel ordre)

    -- 1. Mises à jour, avec contrôle de version (concurrence entre appareils)
    for op in select value from jsonb_array_elements(coalesce(lot->'updates', '[]'::jsonb)) loop
      v_tab := public.gc_table(op->>'table');
      if v_tab is null then raise exception 'Table inconnue : %', op->>'table' using hint = 'REQUETE'; end if;
      v_id := op->>'id';
      execute format('select to_jsonb(t) from public.%I t where id = $1 for update', v_tab) into v_avant using v_id;
      if v_avant is null then
        raise exception '% % introuvable.', op->>'table', v_id using hint = 'INTROUVABLE';
      end if;
      if (v_avant->>'version')::int is distinct from (op->>'version')::int then
        raise exception 'Donnée modifiée entre-temps sur un autre appareil (%). Rechargez puis recommencez.', op->>'table' using hint = 'CONFLIT';
      end if;
      v_set := public.gc_nettoyer(v_tab, op->'set');
      select string_agg(quote_ident(key), ', ') into v_cols from jsonb_object_keys(v_set) key;
      if v_cols is null then
        execute format('update public.%I set version = version + 1, modifie_le = $2 where id = $1', v_tab) using v_id, v_now;
      else
        execute format('update public.%I t set (%s) = (select %s from jsonb_populate_record(null::public.%I, $3)), version = t.version + 1, modifie_le = $2 where t.id = $1',
                       v_tab, v_cols, v_cols, v_tab) using v_id, v_now, v_set;
      end if;
      insert into audit (date, utilisateur, appareil, operation, action, table_nom, ligne_id, avant, apres)
      values (v_now, auth.uid(), v_app, v_label, 'MODIF', op->>'table', v_id,
              (select coalesce(jsonb_object_agg(key, v_avant->key), '{}'::jsonb) from jsonb_object_keys(v_set) key), op->'set');
      v_touch := jsonb_set(v_touch, array[op->>'table'], coalesce(v_touch->(op->>'table'), '[]'::jsonb) || to_jsonb(v_id));
    end loop;

    -- 2. Insertions, avec attribution des références (VTE-2026-00001…)
    for op in select value from jsonb_array_elements(coalesce(lot->'inserts', '[]'::jsonb)) loop
      v_tab := public.gc_table(op->>'table');
      if v_tab is null then raise exception 'Table inconnue : %', op->>'table' using hint = 'REQUETE'; end if;
      v_id := op->'row'->>'id';
      if coalesce(v_id, '') = '' then raise exception 'Identifiant manquant (%).', op->>'table' using hint = 'REQUETE'; end if;
      v_row := public.gc_nettoyer(v_tab, op->'row');
      v_prefix := coalesce(op->>'refPrefix', '');
      if v_prefix <> '' then
        if v_prefix !~ '^[A-Z]{2,6}$' then raise exception 'Préfixe de référence invalide.' using hint = 'REQUETE'; end if;
        if not (v_row ? 'ref') and not exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = v_tab and column_name = 'ref') then
          raise exception 'La table % n''a pas de référence.', op->>'table' using hint = 'REQUETE';
        end if;
        v_key := v_prefix || '-' || left(coalesce(nullif(op->'row'->>'date', ''), to_char(v_now, 'YYYY')), 4);
        insert into compteurs (id, valeur) values (v_key, 1)
        on conflict (id) do update set valeur = compteurs.valeur + 1
        returning valeur into v_num;
        v_ref := v_key || '-' || lpad(v_num::text, 5, '0');
        v_row := v_row || jsonb_build_object('ref', v_ref);
      end if;
      v_row := v_row || jsonb_build_object('id', v_id);
      select string_agg(quote_ident(key), ', ') into v_cols from jsonb_object_keys(v_row) key;
      execute format('insert into public.%I (%s, version, cree_le, modifie_le) select %s, 1, $2, $2 from jsonb_populate_record(null::public.%I, $1)',
                     v_tab, v_cols, v_cols, v_tab) using v_row, v_now;
      insert into audit (date, utilisateur, appareil, operation, action, table_nom, ligne_id, avant, apres)
      values (v_now, auth.uid(), v_app, v_label, 'CREATION', op->>'table', v_id, null, v_row);
      v_touch := jsonb_set(v_touch, array[op->>'table'], coalesce(v_touch->(op->>'table'), '[]'::jsonb) || to_jsonb(v_id));
    end loop;

    -- 3. Revalidation des règles critiques (même si la logique du navigateur a été contournée)
    select lower(coalesce((select valeur from parametres where id = 'stock_negatif_autorise'), 'non')) = 'oui' into v_neg;

    if v_touch ? 'Variantes' and not v_neg then
      for r in select v.* from variantes v where v.id in (select jsonb_array_elements_text(v_touch->'Variantes')) loop
        if r.stock_physique < 0 or r.stock_reserve < 0 or r.stock_physique - r.stock_reserve < -0.000000001 then
          raise exception 'Stock insuffisant pour % (physique %, réservé %).', coalesce(nullif(r.sku, ''), r.id),
            trim_scale(r.stock_physique), trim_scale(r.stock_reserve) using hint = 'STOCK';
        end if;
      end loop;
    end if;

    if v_touch ? 'Paiements' then
      for r in select p.* from paiements p
                where p.id in (select jsonb_array_elements_text(v_touch->'Paiements'))
                  and p.statut <> 'Annulé' and p.type_piece in ('Vente', 'Achat', 'Dépense') loop
        if r.type_piece = 'Vente' then
          select v.total - v.montant_retourne, v.statut, v.ref into v_max, v_contrainte, v_ref from ventes v where v.id = r.piece_id;
        elsif r.type_piece = 'Achat' then
          select a.total, a.statut, a.ref into v_max, v_contrainte, v_ref from achats a where a.id = r.piece_id;
        else
          select d.total, d.statut, d.ref into v_max, v_contrainte, v_ref from depenses d where d.id = r.piece_id;
        end if;
        if not found or v_max is null then
          raise exception 'Pièce liée introuvable.' using hint = 'PAIEMENT';
        end if;
        if v_contrainte in ('Annulée', 'Annulé') then
          raise exception 'Pièce annulée : paiement refusé.' using hint = 'PAIEMENT';
        end if;
        select coalesce(sum(case when p.sens = (case when r.type_piece = 'Vente' then 'Entrée' else 'Sortie' end)
                                 then p.montant else -p.montant end), 0)
          into v_net from paiements p
         where p.type_piece = r.type_piece and p.piece_id = r.piece_id and p.statut <> 'Annulé';
        if v_net > v_max + 0.005 then
          raise exception 'Le total payé dépasserait le montant de %.', coalesce(nullif(v_ref, ''), 'la pièce') using hint = 'PAIEMENT';
        end if;
        if v_net < -0.005 then
          raise exception 'Remboursement supérieur aux sommes reçues pour %.', coalesce(nullif(v_ref, ''), 'la pièce') using hint = 'PAIEMENT';
        end if;
      end loop;
    end if;

    if v_touch ? 'Avoirs' then
      for r in select a.* from avoirs a where a.id in (select jsonb_array_elements_text(v_touch->'Avoirs')) loop
        if r.montant_utilise > r.montant + 0.005 or r.montant_utilise < -0.005 then
          raise exception 'Solde de l''avoir % insuffisant.', r.ref using hint = 'AVOIR';
        end if;
      end loop;
    end if;

    if v_touch ? 'RetoursLignes' then
      for r in select rl.vente_ligne_id, vl.quantite as vendu, vl.designation,
                      (select coalesce(sum(x.quantite), 0) from retours_lignes x where x.vente_ligne_id = rl.vente_ligne_id) as retourne
                 from retours_lignes rl left join ventes_lignes vl on vl.id = rl.vente_ligne_id
                where rl.id in (select jsonb_array_elements_text(v_touch->'RetoursLignes')) loop
        if r.vendu is null then
          raise exception 'Ligne de vente introuvable.' using hint = 'RETOUR';
        end if;
        if r.retourne > r.vendu + 0.000000001 then
          raise exception 'Quantité retournée supérieure à la quantité vendue (%).', r.designation using hint = 'RETOUR';
        end if;
      end loop;
    end if;

    -- 4. Liens entre tables (clés étrangères) vérifiés maintenant, à l'intérieur du lot
    set constraints all immediate;

  exception
    when unique_violation then
      get stacked diagnostics v_contrainte = constraint_name;
      raise exception '%', case
        when v_contrainte = 'variantes_sku_unique' then 'Ce code (SKU) est déjà utilisé par une autre variante.'
        when v_contrainte = 'paiements_refext_unique' then 'Cette référence de transaction a déjà été saisie.'
        else 'Identifiant déjà existant.' end using hint = 'DOUBLON';
    when foreign_key_violation then
      get stacked diagnostics v_contrainte = constraint_name;
      raise exception 'Lien invalide vers une donnée inexistante (%).', v_contrainte using hint = 'REFERENCE';
    when check_violation then
      get stacked diagnostics v_contrainte = constraint_name;
      if v_contrainte = 'avoirs_utilisation_valide' then
        raise exception 'Solde de l''avoir insuffisant.' using hint = 'AVOIR';
      elsif v_contrainte = 'paiements_montant_positif' then
        raise exception 'Montant de paiement invalide.' using hint = 'PAIEMENT';
      elsif v_contrainte like '%quantite%' or v_contrainte like '%recue%' then
        raise exception 'Quantité invalide (%).', v_contrainte using hint = 'REQUETE';
      end if;
      raise exception 'Valeur refusée par la base (%).', v_contrainte using hint = 'REQUETE';
    when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then
      raise exception 'Valeur au mauvais format : %', sqlerrm using hint = 'REQUETE';
  end;

  -- 5. Signal de synchronisation pour les autres appareils
  update revisions set valeur = valeur + 1, appareil = v_app, modifie_le = v_now where id = 1;

  -- 6. Réponse : lignes finales (avec références, versions et dates attribuées par le serveur)
  for v_tab in select jsonb_object_keys(v_touch) loop
    execute format('select coalesce(jsonb_agg(public.gc_sans_nulls(to_jsonb(t))), ''[]''::jsonb) from public.%I t where t.id in (select jsonb_array_elements_text($1))',
                   public.gc_table(v_tab)) into v_row using v_touch->v_tab;
    v_out := v_out || jsonb_build_object(v_tab, v_row);
  end loop;

  return jsonb_build_object('ok', true, 'rows', v_out, 'serveur', v_now,
                            'revision', (select valeur from revisions where id = 1));
end $$;

-- -------------------------------------------------------------------------------------
-- 7. LECTURE
-- -------------------------------------------------------------------------------------

-- Toutes les données, au format attendu par l'application
create or replace function public.charger_tout() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_nom text; v_rows jsonb; v_data jsonb := '{}'::jsonb;
begin
  if not public.est_proprietaire() then
    raise exception 'Accès refusé : ce compte n''est pas autorisé à utiliser l''application.' using hint = 'AUTH';
  end if;
  foreach v_nom in array public.gc_tables_client() loop
    execute format('select coalesce(jsonb_agg(public.gc_sans_nulls(to_jsonb(t)) order by t.cree_le, t.id), ''[]''::jsonb) from public.%I t',
                   public.gc_table(v_nom)) into v_rows;
    v_data := v_data || jsonb_build_object(v_nom, v_rows);
  end loop;
  return jsonb_build_object('ok', true, 'data', v_data, 'serveur', now(),
                            'revision', (select valeur from revisions where id = 1));
end $$;

-- Journal d'audit (les plus récents d'abord)
create or replace function public.journal_audit(limite int default 200) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.est_proprietaire() then
    raise exception 'Accès refusé.' using hint = 'AUTH';
  end if;
  return jsonb_build_object('ok', true, 'rows', coalesce((
    select jsonb_agg(jsonb_build_object(
             'date', a.date, 'appareil', a.appareil, 'operation', a.operation, 'action', a.action,
             'table', a.table_nom, 'id', a.ligne_id,
             'avant', coalesce(a.avant::text, ''), 'apres', coalesce(a.apres::text, '')) order by a.id desc)
      from (select * from audit order by id desc limit least(greatest(coalesce(limite, 200), 1), 1000)) a), '[]'::jsonb));
end $$;

-- Test de connexion (fonctionne même pour un compte non autorisé, pour pouvoir le lui dire)
create or replace function public.statut_connexion() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', true, 'nom', 'Supabase', 'serveur', now(),
    'connecte', auth.uid() is not null, 'autorise', public.est_proprietaire(),
    'boutique', (select valeur from parametres where id = 'nom_boutique'))
$$;

-- Déclarer le propriétaire (à lancer à la main dans le SQL Editor, jamais depuis le navigateur) :
--   select public.definir_proprietaire('votre-adresse@exemple.com');
create or replace function public.definir_proprietaire(p_email text) returns text
language plpgsql security definer set search_path = public as $$
declare v_uid uuid;
begin
  select id into v_uid from auth.users where lower(email) = lower(btrim(p_email));
  if v_uid is null then
    raise exception 'Aucun utilisateur avec l''adresse %. Créez-le d''abord dans Authentication › Users.', p_email;
  end if;
  insert into public.proprietaires (user_id, email) values (v_uid, lower(btrim(p_email)))
  on conflict (user_id) do nothing;
  return 'OK : ' || p_email || ' peut maintenant utiliser l''application.';
end $$;

-- -------------------------------------------------------------------------------------
-- 8. SÉCURITÉ : RLS + droits
-- -------------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['parametres','comptes','categories','produits','variantes','clients','fournisseurs',
    'ventes','ventes_lignes','achats','achats_lignes','paiements','depenses','retours','retours_lignes','avoirs',
    'inventaires','inventaires_lignes','mouvements','proprietaires','compteurs','idempotence','audit','revisions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;

  -- Lecture seule pour le propriétaire connecté (les écritures passent uniquement par commit_lot)
  foreach t in array array['parametres','comptes','categories','produits','variantes','clients','fournisseurs',
    'ventes','ventes_lignes','achats','achats_lignes','paiements','depenses','retours','retours_lignes','avoirs',
    'inventaires','inventaires_lignes','mouvements','revisions'] loop
    execute format('grant select on public.%I to authenticated', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'lecture_proprietaire') then
      execute format('create policy lecture_proprietaire on public.%I for select to authenticated using (public.est_proprietaire())', t);
    end if;
  end loop;
  -- proprietaires, compteurs, idempotence, audit : aucune règle = aucun accès direct depuis le navigateur.
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.est_proprietaire() to authenticated;
grant execute on function public.commit_lot(jsonb, text) to authenticated;
grant execute on function public.charger_tout() to authenticated;
grant execute on function public.journal_audit(int) to authenticated;
grant execute on function public.statut_connexion() to authenticated;
-- definir_proprietaire, gc_* : réservées à l'administrateur (SQL Editor).

-- -------------------------------------------------------------------------------------
-- 9. TEMPS RÉEL : les autres appareils sont prévenus à chaque enregistrement
-- -------------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                     and schemaname = 'public' and tablename = 'revisions') then
    alter publication supabase_realtime add table public.revisions;
  end if;
end $$;
