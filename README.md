# Gestion commerciale — HTML/JS/CSS + Supabase

Mini-application de gestion commerciale pour commerçant (boutique physique et/ou en ligne), en français, devise FCFA par défaut.

- **Interface** : HTML/JS/CSS pur, hébergée sur **GitHub Pages** (aucune compilation).
- **Base de données** : **Supabase** (PostgreSQL), avec connexion par e-mail + mot de passe et règles de sécurité RLS.
- **Serveur** : la fonction `commit_lot` (`supabase/schema.sql`) applique chaque opération en une fois ou la refuse :
  verrou, contrôle de version entre appareils, références uniques, anti-doublon, revalidation du stock et des paiements, journal d'audit.
- **Synchronisation** : les autres appareils sont prévenus en temps réel.
- **Mode démo** : sans compte, l'application fonctionne avec des données stockées dans le navigateur.

## Démarrer
- Installer et configurer : [docs/GUIDE_INSTALLATION.md](docs/GUIDE_INSTALLATION.md)
- Mettre en ligne, mettre à jour, sauvegarder : [docs/GUIDE_DEPLOIEMENT_MAINTENANCE.md](docs/GUIDE_DEPLOIEMENT_MAINTENANCE.md)
- Utiliser au quotidien : [docs/GUIDE_UTILISATION.md](docs/GUIDE_UTILISATION.md)
- Tests et limites : [docs/RAPPORT_TESTS.md](docs/RAPPORT_TESTS.md) — `tests.html` (navigateur) et `supabase/tests.sql` (serveur).

## Organisation du code
```
supabase/schema.sql   tables, contraintes, index, RLS, fonctions serveur (commit_lot, charger_tout…)
supabase/tests.sql    tests du serveur, à lancer dans le SQL Editor (aucune donnée conservée)
js/config.js          adresse du projet Supabase + clé PUBLIQUE (jamais la clé secrète)
js/vendor/            supabase-js 2.120.0 (copie locale figée)
js/core/              utilitaires, transactions (Tx), base démo (localdb), client Supabase, store
js/logic/             règles métier pures : stock, ventes, achats, paiements, retours, dépenses, inventaire, rapports…
js/ui/                composants, graphiques SVG, éditeur de lignes
js/modules/           un fichier par écran
js/tests/             tests automatiques (tests.html)
```
Principe : le navigateur calcule un **lot d'écritures** (`GC.Tx`) ; le serveur l'applique en une fois ou le refuse en entier.
Aucune ligne n'est supprimée : les annulations sont des changements de statut, toutes tracées.

## État
Tous les modules du cahier des charges sont livrés (étapes 1 et 2) et migrés vers Supabase.
Les alertes par e-mail ont été retirées ; les alertes restent affichées dans l'application.
Partie navigateur testée (47/47) ; partie serveur à valider en lançant `supabase/tests.sql` (voir le rapport de tests).
