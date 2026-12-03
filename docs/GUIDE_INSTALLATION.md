# Guide d'installation et de configuration — Supabase + GitHub Pages

Comptez environ 20 minutes. Il vous faut un compte **Supabase** (gratuit) et un compte **GitHub** (gratuit).
Aucune installation sur votre ordinateur n'est nécessaire.

## Comment ça marche

```
[ Application web ]  ───────────────▶  [ Supabase ]
  hébergée sur GitHub Pages              • connexion (e-mail + mot de passe)
  écrans + calculs                       • base de données PostgreSQL
                                         • fonction commit_lot : verrou, contrôles, références, audit
                                         • temps réel : prévient les autres appareils
```

- Le navigateur **lit** les données et prépare chaque opération (une vente, un achat…).
- Supabase **vérifie et enregistre** l'opération en une seule fois : tout ou rien.
  Le stock, les paiements, les doublons et les conflits entre appareils sont contrôlés **sur le serveur**.
- Sans connexion, personne ne peut lire ni écrire vos données.

### Les deux clés de Supabase (important)

| Clé | Où la trouver | Peut-on la mettre dans l'application ? |
|---|---|---|
| **Publishable** (`sb_publishable_…`) ou **anon** | Project Settings › API Keys | **Oui.** Elle est faite pour être visible. Seule, elle ne donne accès à rien : il faut aussi se connecter. |
| **Secret** (`sb_secret_…`) ou **service_role** | Project Settings › API Keys | **JAMAIS.** Elle contourne toute la sécurité. Ne la copiez nulle part, ne l'envoyez à personne. |

L'application refuse de démarrer si une clé secrète est placée par erreur dans `js/config.js`.

---

## Étape 1 — Le projet Supabase (déjà fait)

Votre projet existe : `https://xtqcmwmongfhoibyvndb.supabase.co`. Sa clé publique est déjà inscrite dans `js/config.js`.

> Si un jour vous changez de projet : remplacez `url` et `cle` dans `js/config.js` (clé **publishable** uniquement).

## Étape 2 — Créer les tables et les règles de sécurité

1. Ouvrez <https://supabase.com/dashboard> et entrez dans votre projet.
2. Menu de gauche : **SQL Editor** › **New query**.
3. Ouvrez le fichier `supabase/schema.sql` du projet avec le Bloc-notes, **sélectionnez tout** (Ctrl+A), copiez (Ctrl+C),
   puis collez dans l'éditeur Supabase (Ctrl+V).
4. Cliquez sur **Run** (en bas à droite).
   Résultat attendu : *Success. No rows returned.*
   Si Supabase affiche un avertissement sur une opération « destructive », c'est à cause des lignes `revoke` (retrait de droits) :
   vous pouvez confirmer, aucune donnée n'est supprimée.
5. Vérification : menu **Table Editor** : les tables `ventes`, `produits`, `paiements`… apparaissent, avec la mention **RLS enabled**.

> Ce script peut être relancé sans danger (par exemple après une mise à jour) : il ne supprime rien.

## Étape 3 — Créer votre compte utilisateur

C'est **vous** qui choisissez le mot de passe, directement dans Supabase. Ne le communiquez à personne (pas même à moi).

1. Menu **Authentication** › **Users** › bouton **Add user** › **Create new user**.
2. Saisissez votre e-mail et un mot de passe solide (12 caractères ou plus).
3. Cochez **Auto Confirm User** (sinon Supabase attendrait la confirmation par e-mail).
4. **Create user**.

## Étape 4 — Déclarer ce compte comme propriétaire des données

Un compte n'a accès à rien tant qu'il n'est pas déclaré « propriétaire ».

1. **SQL Editor** › **New query**, tapez (avec **votre** adresse) :
   ```sql
   select public.definir_proprietaire('votre-adresse@exemple.com');
   ```
2. **Run**. Résultat attendu : `OK : votre-adresse@exemple.com peut maintenant utiliser l'application.`

> Cette commande ne peut être lancée que depuis le SQL Editor (le navigateur n'y a pas accès).
> Pour un second utilisateur plus tard (associé, employé) : refaites les étapes 3 et 4 avec son adresse.

## Étape 5 — Fermer les inscriptions publiques

Votre application n'a pas besoin que des inconnus puissent créer un compte.

1. Menu **Authentication** › **Sign In / Providers** (selon la version : *Providers* ou *Settings*).
2. Désactivez **Allow new users to sign up** (autoriser les inscriptions), puis **Save**.

Même si cette option restait active, un compte inconnu ne verrait aucune donnée (il n'est pas propriétaire) ;
la désactiver évite simplement les comptes inutiles.

## Étape 6 — Vérifier la base avec les tests

1. **SQL Editor** › **New query** › collez tout le contenu de `supabase/tests.sql` › **Run**.
2. Un tableau s'affiche : **chaque ligne doit commencer par « OK »** (26 contrôles : stock, doublons, conflits, paiements,
   retours, avoirs, sécurité RLS, visiteur anonyme…).
3. Les données de test sont automatiquement annulées : votre base reste vide.

Si une ligne commence par « ÉCHEC » ou « ARRÊT INATTENDU », copiez-moi ce tableau.

## Étape 7 — Essayer l'application sur votre ordinateur

1. Double-cliquez sur `index.html`. L'écran **Connexion** s'affiche.
2. Saisissez l'e-mail et le mot de passe de l'étape 3 › **Se connecter**.
3. Le bandeau en haut indique **Connecté (Supabase)**. Les paramètres et les trois comptes (Caisse, Mobile Money, Banque) sont déjà là.
4. **Paramètres › Tester la connexion** → « Connexion réussie ».
5. Donnez un nom à l'appareil (ex. `PC boutique`) : il apparaît dans le journal d'audit.

## Étape 8 — Mettre l'application en ligne (GitHub Pages)

Voir le [guide de déploiement et de maintenance](GUIDE_DEPLOIEMENT_MAINTENANCE.md), partie 1.

---

## Le mode démo

Sur l'écran de connexion, **Essayer en mode démo** ouvre l'application avec des données stockées dans **ce navigateur
seulement** (rien n'est envoyé à Supabase). Pour revenir aux vraies données : **Paramètres › Mode : Connecté (Supabase) › Enregistrer**.

## En cas de problème

| Message | Solution |
|---|---|
| « E-mail ou mot de passe incorrect. » | Vérifiez l'adresse. Mot de passe oublié : Authentication › Users › votre compte › menu ⋯ › changer le mot de passe (ou *Send password recovery*). |
| « Adresse e-mail non confirmée » | Authentication › Users : confirmez l'utilisateur, ou recréez-le avec **Auto Confirm User**. |
| « Ce compte n'est pas autorisé… » | L'étape 4 n'a pas été faite pour cette adresse. |
| « Connexion impossible à Supabase » | Vérifiez Internet. Si le projet est **en pause** (offre gratuite, après une semaine sans activité) : tableau de bord Supabase › **Restore project**. |
| « Erreur du serveur : Could not find the function public.charger_tout… » | L'étape 2 n'a pas été faite (ou a échoué) : relancez `schema.sql`. |
| « Configuration Supabase invalide » | `js/config.js` contient une adresse ou une clé incorrecte (ou une clé secrète). |
| « Donnée modifiée entre-temps sur un autre appareil » | Normal si deux appareils modifient la même fiche : les données ont été rechargées, refaites l'opération. |
| « Session expirée… reconnectez-vous » | Reconnectez-vous. |
