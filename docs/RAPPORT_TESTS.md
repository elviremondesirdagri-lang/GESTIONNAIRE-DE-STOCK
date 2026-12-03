# Rapport de tests et limites — version Supabase + GitHub Pages

## 1. Ce qui a réellement été fait (sans exagération)

Environnement disponible : Windows 11 avec **Microsoft Edge en mode headless** (sans écran). Pas de Node.js, pas de Python,
**pas d'accès à votre projet Supabase** (je n'ai ni compte ni mot de passe, et je n'en demande pas).

| Vérification | Méthode | Résultat |
|---|---|---|
| 38 tests de la logique métier (§ 2) | `tests.html` **exécuté** dans Edge headless | **38 réussis** |
| 9 tests du connecteur Supabase avec un faux serveur (§ 2, n° 39 à 47) | `tests.html` **exécuté** | **9 réussis** — total **47/47** |
| Test de fumée de l'interface en mode démo (§ 3) | Page de test **exécutée** dans Edge headless | **Aucune erreur JavaScript** |
| Démarrage en mode connecté : chargement de la bibliothèque Supabase 2.120.0, écran de connexion, navigation bloquée sans connexion, bouton « mode démo » | Page de test **exécutée** | Conforme, **aucune erreur JavaScript** |
| `supabase/schema.sql` (tables, contraintes, index, RLS, fonctions `commit_lot`, `charger_tout`…) | **Relecture uniquement** | **Jamais exécuté** : à lancer chez vous (guide d'installation, étape 2) |
| `supabase/tests.sql` (26 contrôles côté serveur, dont la sécurité RLS) | **Écrit, non exécuté** | À lancer chez vous (étape 6) ; c'est lui qui validera le serveur |
| Connexion réelle, temps réel entre deux appareils, GitHub Pages | Non testés | Recette § 4 |

**Conséquence honnête** : la partie navigateur est vérifiée ; la partie serveur (SQL) ne l'est pas encore. Elle reprend
fidèlement les règles de la base démo (`js/core/localdb.js`) testées ci-dessous, mais une erreur de syntaxe ou de droits
reste possible tant que `schema.sql` et `tests.sql` n'ont pas tourné dans votre projet. Envoyez-moi le résultat de `tests.sql`.

## 2. Tests automatiques : `tests.html` — exécutés, 47/47

Pour les relancer vous-même, ouvrez `tests.html`. Résultat attendu : **47 réussi(s), 0 échoué(s)**.
Les tests 1 à 38 utilisent une base en mémoire (`js/core/localdb.js`) qui reproduit les contrôles du serveur.
Les tests 39 à 47 utilisent un faux client Supabase : aucun appel réseau.

### Étape 1 (28 tests)

| # | Domaine | Ce qui est vérifié |
|---|---|---|
| 1 | Noyau | Une transaction voit ses propres modifications en attente ; la version lue est transmise |
| 2 | Références | `VTE-AAAA-00001`, puis `00002` |
| 3 | Double soumission | Le même lot envoyé deux fois → refusé (`DOUBLON`) |
| 4 | Concurrence | Deux appareils modifient la même ligne → le second est refusé (`CONFLIT`) |
| 5 | Atomicité | Un lot refusé ne laisse aucune écriture partielle |
| 6 | Variantes | Stock propre à chaque variante ; stock initial tracé dans les mouvements |
| 7 | Catalogue | SKU, combinaison de variante et nom de produit en double refusés |
| 8 | Clients | Téléphone en double et e-mail invalide refusés |
| 9 | Achats | Stock inchangé à la commande ; réception partielle puis complète ; sur-réception refusée |
| 10 | Coûts | Frais répartis (coût de revient 1 100) et coût moyen pondéré (1 050) |
| 11 | Achats | Annulation refusée après réception ; clôture du reliquat (montant dû = valeur reçue) |
| 12 | Calculs | Remise ligne + remise globale % + frais (2 460) ; remises excessives refusées |
| 13 | Ventes | Confirmation = réservation (physique inchangé, disponible réduit) |
| 14 | Ventes | Livraison = sortie + libération de la réservation ; CMV 5 750 et marge 4 250 |
| 15 | Ventes | Vente comptoir directe ; refus si stock insuffisant |
| 16 | Ventes | Le stock réservé n'est pas revendable |
| 17 | Ventes | Deux lignes sur la même variante : cumul contrôlé |
| 18 | Paramètre | Stock négatif possible seulement si autorisé |
| 19 | Ventes | Annulation libère la réservation ; refusée s'il y a des paiements |
| 20 | Statuts | Transitions interdites refusées (Livrée → Annulée, Brouillon → Expédiée) |
| 21 | Traçabilité | Modification d'un brouillon : anciennes lignes désactivées, jamais supprimées |
| 22 | Paiements | Partiel → Payé ; dépassement du reste dû refusé |
| 23 | Doublons | Même référence de transaction bloquée ; paiement identique du jour → confirmation exigée |
| 24 | Contrôle serveur | Paiement supérieur au total refusé même si la logique du navigateur est contournée |
| 25 | Paiements | Annulation avec motif obligatoire, aucune suppression, soldes recalculés |
| 26 | Stock | Ajustement : motif obligatoire, mouvement tracé, coût moyen inchangé |
| 27 | Alertes | Rupture (disponible 0) et stock bas (disponible ≤ minimum) |
| 28 | Tableau de bord | CA, CMV, marge, panier, créances, dettes, trésorerie, valeur du stock, canal, commandes en cours |

### Étape 2 (10 tests)

| # | Domaine | Ce qui est vérifié |
|---|---|---|
| 29 | Retour + remboursement | Article revendable remis en stock ; trop-perçu de 3 000 rendu depuis la caisse ; CA net 3 000, CMV net 1 000, marge 2 000 |
| 30 | Retour non revendable | Pas de remise en stock (rebut tracé) ; vente impayée → la dette du client baisse, rien n'est remboursé ; retour au-delà du vendu et retour sur vente non livrée refusés |
| 31 | Remise globale | Valeur retournée = prix net payé (900 pour un article à 1 000 avec 10 % de remise) |
| 32 | Avoir | Créé au retour sans toucher la caisse ; utilisé comme paiement ; réutilisation au-delà du solde refusée ; ré-ouvert si le paiement est annulé ; création non annulable |
| 33 | Échange | Retour M + nouvelle vente L livrée, payée par l'avoir + complément de 500 ; stocks M et L corrects |
| 34 | Dépenses | Dépense à payer → dette ; paiement ; doublon probable ; annulation qui annule aussi le paiement ; résultat = marge − dépenses |
| 35 | Inventaire | Photo du stock ; un seul inventaire en cours ; vente pendant le comptage conservée (10 − 2 vendues − 1 manquante = 7) ; ligne non comptée inchangée ; écart valorisé |
| 36 | Anomalies | Vente à perte, prix sous le coût, solde de compte négatif, stock négatif détectés |
| 37 | Rapports | Résultat de la synthèse = tableau de bord ; ventes par produit nettes des retours ; CSV avec BOM, séparateur « ; » et ligne TOTAL ; les 10 rapports se génèrent |
| 38 | Contrôles serveur | Remboursement supérieur aux sommes reçues, retour supérieur au vendu, avoir utilisé au-delà de son montant : refusés même si la logique du navigateur est contournée |

### Connecteur Supabase (9 tests, faux serveur)

| # | Ce qui est vérifié |
|---|---|
| 39 | Une clé **secrète** (`sb_secret_…`) ou une adresse non Supabase dans la configuration → l'application refuse de démarrer |
| 40 | Un refus du serveur (ex. stock insuffisant) arrive à l'écran avec son code et son message exact (erreurs jamais masquées) |
| 41 | Coupure réseau → **une seule** nouvelle tentative, avec la **même clé anti-doublon** |
| 42 | Coupure pendant l'envoi puis « déjà enregistré » → considéré comme réussi et données rechargées (pas de faux message d'erreur, pas de doublon) |
| 43 | Double envoi sans coupure → refus `DOUBLON` affiché |
| 44 | Réseau coupé durablement → message clair « Connexion impossible à Supabase… » |
| 45 | Session expirée → `AUTH` (retour à l'écran de connexion) ; compte non déclaré propriétaire → `AUTH` |
| 46 | Mauvais mot de passe → « E-mail ou mot de passe incorrect. » |
| 47 | Temps réel : seuls les enregistrements d'un **autre** appareil, plus récents que les données chargées, déclenchent un rechargement |

## 3. Tests de fumée de l'interface — exécutés

**Mode démo** (toute l'application) :

| Étape | Résultat observé |
|---|---|
| Chargement des données d'exemple | 3 produits, 6 variantes, 7 ventes, 1 achat, 2 dépenses, 1 retour avec avoir |
| Affichage des 16 écrans du menu + fiche vente, fiche achat, historique d'une variante | 19/19 affichés sans erreur |
| Ouverture des formulaires : vente, vente comptoir, produit (nouveau et existant), client, paiement, achat, dépense, retour, paiement de dépense | 10/10 ouverts |
| Vente comptoir saisie dans le formulaire | Vente **Livrée / Payé**, stock 8 → 7 ; **double clic** → une seule vente |
| Les 10 rapports, onglet Anomalies, onglet Avoirs | Tous affichés |
| Inventaire via l'interface : lancer → saisir une quantité → enregistrer le comptage | `INV-2026-00001` en cours, écart calculé et enregistré |
| Paramètres : carte « Connexion à la base Supabase » | Affichée (projet, mode, nom de l'appareil) |
| Erreurs JavaScript (console, exceptions, promesses rejetées) | **Aucune** |

**Mode connecté, sans session** : bibliothèque Supabase chargée ; écran **Connexion** (champs e-mail et mot de passe) ;
le menu est masqué et la navigation vers `#/ventes` reste sur la connexion ; **Essayer en mode démo** bascule correctement.
Aucune erreur JavaScript. *(Aucune tentative de connexion réelle n'a été faite.)*

## 4. Recette à faire chez vous (Supabase + appareils réels)

1. Installation (guide, étapes 2 à 5), puis **`supabase/tests.sql`** → 26 lignes « OK ». **Envoyez-moi ce tableau.**
2. `index.html` → connexion → bandeau **Connecté (Supabase)** ; **Paramètres › Tester la connexion** → « Connexion réussie ».
3. Mauvais mot de passe → message clair ; **Se déconnecter** → retour à l'écran de connexion.
4. Catégorie, produit à 2 variantes avec stock initial, client, fournisseur → visibles dans Supabase (**Table Editor**, lecture seule).
5. Achat avec frais, réception partielle, paiement partiel.
6. Vente **Confirmée** puis **Livrée** ; encaisser 50 % avec une référence Mobile Money ; ressaisir la même référence → refus.
7. Retour en **Avoir**, utilisation de l'avoir ; **Échange** ; **Dépense** ; **Inventaire** validé.
8. **Deux appareils** (PC + téléphone) connectés : une vente sur l'un apparaît sur l'autre sans recharger ; modifier la même fiche
   des deux côtés → le second reçoit « Donnée modifiée entre-temps… ».
9. Double clic rapide sur **Enregistrer** → une seule opération.
10. Couper le Wi-Fi puis enregistrer → message « Connexion impossible à Supabase » ; rien n'est perdu ni doublé au retour du réseau.
11. **Paramètres › Journal d'audit** : toutes les opérations, avec le nom de chaque appareil.
12. Mise en ligne GitHub Pages (guide de déploiement) puis `…/tests.html` en ligne → 47/47.

## 5. Limites connues

**Techniques**
- **Volume** : l'application charge toutes les données à l'ouverture. Confortable jusqu'à quelques milliers de ventes par an ;
  au-delà de plusieurs dizaines de milliers de mouvements de stock, l'ouverture ralentira (une archive annuelle serait à prévoir).
- **Offre gratuite Supabase** : pause du projet après environ une semaine sans activité (« Restore project » pour le relancer) ;
  sauvegardes automatiques selon l'offre (voir le guide de maintenance).
- **Hors ligne** : en mode connecté, rien ne s'enregistre sans Internet (pas de file d'attente locale) ; un message l'indique clairement.
- Les règles serveur existent en deux exemplaires : `supabase/schema.sql` (vraie base) et `js/core/localdb.js` (démo et tests).
  Toute modification de règle doit être faite dans les deux.
- Les tables `idempotence` et `audit` grandissent sans limite (quelques Mo par an pour une boutique).
- Navigateurs anciens (Internet Explorer) non pris en charge.

**Sécurité**
- Un seul niveau d'accès : tout compte déclaré propriétaire a tous les droits (pas de rôles vendeur / gérant).
- Le nom d'appareil du journal d'audit est déclaratif ; l'identifiant du compte connecté est, lui, enregistré par le serveur.
- Le Table Editor de Supabase (administrateur) contourne les contrôles de l'application : à n'utiliser qu'en lecture.

**Fonctionnelles**
- **Plus d'alertes par e-mail** ni de rapport hebdomadaire automatique (abandonnés avec Google Sheets, à votre demande) :
  les alertes sont dans l'application (Rapports & anomalies, Stocks › Alertes, tableau de bord).
- Un **retour** ne s'annule pas (une erreur se corrige par une nouvelle vente). Les retours ne sont possibles que sur des ventes livrées.
- Les **frais facturés** (livraison) ne sont pas remboursés lors d'un retour.
- Un avoir ne peut pas être remboursé en argent directement (il s'utilise sur une vente).
- Pas de TVA ni de facture PDF dédiée : l'impression utilise celle du navigateur (« Enregistrer en PDF »).
- Le graphique « top produits » et les ventes par canal / client sont en **brut** (avant retours) ; la synthèse et le rapport « ventes par produit » sont **nets** des retours.

**Règles de gestion choisies (à valider)**
- Le **CA et la marge sont comptés à la livraison** ; les retours sont déduits **à leur date**.
- Le CA inclut les **frais facturés** au client (livraison).
- Les **dettes** = reste à payer sur les achats non annulés (même non reçus) + dépenses non payées.
- Le coût des marchandises vendues est le **coût moyen pondéré** au moment de la livraison ; un article retourné revendable revient en stock à son coût d'origine.
- Inventaire : l'écart (compté − théorique **au lancement**) est appliqué au stock actuel, pour ne pas effacer les ventes faites pendant le comptage.
