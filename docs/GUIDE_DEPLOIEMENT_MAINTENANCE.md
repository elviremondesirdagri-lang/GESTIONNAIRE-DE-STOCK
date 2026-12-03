# Guide de déploiement et de maintenance

## 1. Mettre l'application en ligne avec GitHub Pages

L'application est un simple site (HTML, CSS, JavaScript) : **aucune compilation**, donc aucun « workflow » GitHub Actions n'est nécessaire.
GitHub Pages publie directement les fichiers du dépôt.

### Première mise en ligne

1. Créez un dépôt : <https://github.com/new> › nom par exemple `gestion-commerciale` › **Public** › **Create repository**.
   *(GitHub Pages sur un dépôt privé demande un abonnement payant. Le dépôt public ne contient aucun secret : voir § 3.)*
2. Dans le dépôt : **Add file › Upload files**. Glissez **le contenu** du dossier du projet :
   `index.html`, `tests.html`, `.nojekyll`, `README.md`, et les dossiers `css/`, `js/`, `docs/`, `supabase/`.
   Puis **Commit changes**.
   > Le fichier `.nojekyll` est vide : il indique à GitHub de publier les fichiers tels quels. S'il n'apparaît pas dans
   > l'Explorateur Windows, activez *Affichage › Éléments masqués*.
3. **Settings › Pages** › *Source* : **Deploy from a branch** › *Branch* : `main`, dossier `/ (root)` › **Save**.
4. Après 1 à 2 minutes, l'adresse s'affiche en haut de la page : `https://VOTRE-NOM.github.io/gestion-commerciale/`.
5. Ouvrez-la, connectez-vous : le bandeau indique **Connecté (Supabase)**.

### Sur le téléphone ou un autre ordinateur

Ouvrez la même adresse, connectez-vous avec le même compte. Chaque appareil garde sa session ouverte jusqu'à **Se déconnecter**.
Donnez à chaque appareil un nom différent dans **Paramètres** (journal d'audit et synchronisation).
Astuce téléphone : menu du navigateur › *Ajouter à l'écran d'accueil*.

### Synchronisation entre appareils

Quand un appareil enregistre une opération, les autres sont prévenus en temps réel et rechargent les données
automatiquement. Si une fenêtre de saisie est ouverte, un message vous invite à cliquer sur **⟳ Actualiser** après votre saisie
(pour ne pas effacer ce que vous tapez). Le bouton **⟳ Actualiser** recharge toujours tout, à tout moment.

## 2. Mettre à jour l'application

| Ce qui change | Que faire |
|---|---|
| Fichiers de l'application (`js/`, `css/`, `index.html`) | Dépôt GitHub › **Add file › Upload files** › glissez les fichiers modifiés (en gardant les dossiers) › **Commit**. En ligne 1 à 2 min plus tard. Sur chaque appareil, rechargez la page (Ctrl+F5 sur ordinateur). |
| Base de données (`supabase/schema.sql`) | SQL Editor › collez le nouveau `schema.sql` › **Run**. Le script ne supprime rien ; il remplace les fonctions et ajoute ce qui manque. |
| Les deux | D'abord la base, puis les fichiers. |

Après chaque mise à jour : ouvrez `https://VOTRE-NOM.github.io/gestion-commerciale/tests.html` (tous les tests doivent être verts)
et relancez `supabase/tests.sql` dans le SQL Editor (toutes les lignes « OK »).

## 3. Sécurité : ce qu'il faut savoir

- **Ce qui est public** : l'adresse du projet et la clé *publishable* (dans `js/config.js`). C'est prévu ainsi par Supabase.
  Sans e-mail et mot de passe d'un compte propriétaire, elles ne donnent accès à **aucune** donnée (règles RLS testées par `tests.sql`).
- **Ce qui ne doit jamais sortir de Supabase** : la clé *secret* / *service_role* et votre mot de passe.
- Le navigateur ne peut **qu'appeler** les fonctions prévues (`charger_tout`, `commit_lot`, `journal_audit`, `statut_connexion`) et lire
  les tables ; il ne peut ni modifier ni supprimer une ligne directement.
- **Aucune suppression** : une erreur s'annule ou se corrige avec un motif ; tout est dans **Paramètres › Journal d'audit**.
- **Appareil perdu ou volé** : changez votre mot de passe (Authentication › Users) : les sessions ouvertes expirent.
  Par sécurité, vous pouvez aussi vous déconnecter partout : Authentication › Users › votre compte › *Sign out user*, si votre version de Supabase le propose.
- **Si une clé secrète a été divulguée par erreur** : Project Settings › API Keys › créez une nouvelle clé secrète et supprimez l'ancienne.
- Choisissez un mot de passe long et unique. Si votre version de Supabase propose la double authentification pour votre compte
  **Supabase** (celui du tableau de bord), activez-la.

## 4. Maintenance courante

### Projet en pause (offre gratuite)
Un projet Supabase gratuit est mis **en pause après environ une semaine sans aucune activité**. L'application affiche alors
« Connexion impossible à Supabase ». Rien n'est perdu : tableau de bord Supabase › votre projet › **Restore project** (quelques minutes).
Utiliser l'application au moins une fois par semaine suffit à l'éviter.

### Sauvegardes
- Faites régulièrement (par exemple chaque mois) un **export** : **Rapports › Export CSV** pour les chiffres, et dans Supabase
  **Table Editor** › chaque table importante (`ventes`, `ventes_lignes`, `paiements`, `produits`, `variantes`, `achats`, `mouvements`…)
  › bouton **Export** / *Download CSV*.
- Regardez dans **Database › Backups** ce que votre offre Supabase inclut (les sauvegardes automatiques dépendent de l'offre).

### Volume
L'application charge toutes les données à l'ouverture. Confortable jusqu'à quelques milliers de ventes par an.
La table la plus volumineuse est `mouvements` (une ligne par mouvement de stock). Quotas gratuits Supabase : 500 Mo de base,
largement suffisant pour plusieurs années d'activité d'une boutique. Consultation : **Project Settings › Usage**.

### Tables techniques (ne pas modifier à la main)
| Table | Rôle |
|---|---|
| `audit` | journal de toutes les créations et modifications (qui, quand, quel appareil, avant / après) |
| `idempotence` | empêche qu'un même enregistrement soit appliqué deux fois (double clic, réseau instable) |
| `compteurs` | numérotation des pièces (`VTE-2026-00001`…) |
| `revisions` | signal de synchronisation entre appareils |
| `proprietaires` | comptes autorisés |

Ne modifiez pas les données dans le *Table Editor* : passez par l'application, pour que chaque changement soit contrôlé et tracé.
(Le Table Editor de Supabase vous donne des droits d'administrateur qui contournent ces contrôles.)

### Signaler un problème
Notez le message exact (copie d'écran), l'écran concerné et l'heure. Le journal d'audit (Paramètres) montre la dernière opération réussie.
