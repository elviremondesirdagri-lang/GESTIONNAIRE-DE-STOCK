# Guide d'utilisation — pour bien démarrer

Ce guide explique, pas à pas, comment utiliser l'application au quotidien. Aucune connaissance technique n'est nécessaire.

## 1. Se repérer

- **À gauche**, le menu : Tableau de bord, Ventes, Achats, Produits, etc. (sur téléphone, touchez ☰ en haut).
- **Connexion** : à la première ouverture sur un appareil, saisissez votre e-mail et votre mot de passe. La session reste ouverte
  jusqu'à ce que vous cliquiez sur **Se déconnecter** (en haut à droite).
- **En haut**, le bandeau indique si vous êtes en **mode démo** (essai) ou **connecté (Supabase)** (vos vraies données).
- **⟳ Actualiser** recharge les dernières données. Les enregistrements faits sur un autre appareil arrivent aussi automatiquement.
- Les messages en bas à droite confirment chaque action (vert) ou expliquent un refus (rouge).

## 2. Mettre en place sa boutique (une seule fois)

1. **Paramètres › Boutique** : nom de la boutique, devise (FCFA par défaut), canaux de vente (Boutique, WhatsApp, Facebook…),
   modes de paiement. Cliquez sur **Enregistrer**.
2. **Paramètres › Comptes de trésorerie** : trois comptes existent déjà (Caisse, Mobile Money, Banque).
   Cliquez sur un compte pour indiquer l'argent qu'il contient aujourd'hui (**solde d'ouverture**).
3. **Catégories** : créez vos familles de produits (ex. Vêtements, Chaussures).
4. **Fournisseurs** et **Clients** : ajoutez-les (le nom suffit ; le téléphone évite les doublons).

## 3. Créer un produit et ses variantes

**Produits › + Nouveau produit**

- Indiquez le **nom** et la **catégorie**.
- Dans **Variantes**, une ligne par déclinaison : taille, couleur, modèle. Exemple pour un T-shirt :
  `S / Noir`, `M / Noir`, `L / Blanc`. **Chaque variante a son propre stock.**
- Produit simple (sans taille ni couleur) : gardez une seule ligne avec taille, couleur et modèle vides.
- **Code (SKU)** : laissez vide, il est créé automatiquement.
- **Prix achat / Prix vente / Stock min.** : le stock minimum déclenche l'alerte « Stock bas ».
- **Stock initial** : la quantité que vous avez *déjà* en boutique au démarrage.

Pour modifier un produit, cliquez sur sa ligne. On ne supprime jamais un produit : décochez **Produit actif**.

## 4. Acheter de la marchandise (commande → réception → paiement)

**Achats › + Nouvel achat**

1. Choisissez le fournisseur, ajoutez les produits (**+ Ajouter un produit**), les quantités et prix d'achat.
2. **Frais d'achat** (transport, douane) : ils sont répartis sur le coût de revient des produits.
3. Si la marchandise est déjà arrivée, cochez **Marchandise déjà reçue en totalité**.
4. Si vous payez tout de suite, remplissez **Paiement immédiat**.

👉 **Le stock n'augmente qu'à la réception.** Si la marchandise arrive plus tard : ouvrez l'achat › **Réceptionner** et
saisissez les quantités réellement reçues (une réception partielle est possible).

Pour payer plus tard : ouvrez l'achat › **Payer**. Si le fournisseur ne livrera jamais le reste : **Clôturer**.

## 5. Vendre

### Vente rapide en boutique : **Ventes › ⚡ Vente comptoir**
Choisissez les produits, vérifiez le total, cochez **Encaisser la totalité**, choisissez le compte (Caisse…) et le mode
(Espèces…) puis **Enregistrer**. La vente est livrée, le stock sort, le paiement est enregistré.

### Commande (WhatsApp, en ligne…) : **Ventes › + Nouvelle vente**
- **Enregistrer comme** :
  - *Brouillon* : un devis, sans effet sur le stock (modifiable) ;
  - *Confirmée* : le stock est **réservé** (il ne peut plus être vendu à quelqu'un d'autre) ;
  - *Livrée* : le stock sort définitivement.
- Remises : par ligne (**Remise ligne**) et/ou globale (en % ou en montant). **Frais** : livraison facturée au client.
- Un avertissement ⚠ s'affiche si la quantité dépasse le stock disponible ou si le prix est sous le coût d'achat.

Ensuite, ouvrez la vente (cliquez sur sa ligne) pour la faire avancer :
`Confirmée → En préparation → Expédiée → Livrée`. **Livrée** fait sortir le stock et calcule la marge.

**Encaisser** : bouton **Encaisser** sur la vente (paiements en plusieurs fois possibles). Le reste dû est mis à jour.

**Annuler une vente** : bouton **Annuler la vente** (avant livraison). Le stock réservé est libéré.
Si la vente a déjà des paiements, annulez-les d'abord (menu Paiements). Une vente livrée ne s'annule pas : on fait un
**retour** (voir plus bas).

## 6. Paiements et argent

**Paiements** montre le solde de chaque compte et le journal des entrées / sorties d'argent.

- **Référence de transaction** (ID Mobile Money, n° de virement) : une même référence ne peut pas être saisie deux fois.
- Si vous saisissez le même montant, le même jour, pour la même vente, l'application vous demande de confirmer
  (pour éviter les doubles saisies).
- Une erreur ? **Annuler** le paiement en indiquant le motif. Il reste visible avec le statut « Annulé », pour la traçabilité.

## 6 bis. Retours, échanges et avoirs

Un client rapporte un article d'une vente **livrée** : ouvrez la vente › **↩ Retour / échange** (ou menu **Retours › + Nouveau retour**).

1. Saisissez la **quantité retournée** sur chaque ligne (retour partiel possible).
2. **Remettre en stock** : cochez si l'article peut être revendu ; décochez s'il est abîmé (il est alors noté « rebut » et ne revient pas en stock).
3. Choisissez ce que vous faites pour le client :
   - **Remboursement** : l'argent est rendu (choisissez le compte : caisse, Mobile Money…) ;
   - **Avoir** : le client garde un crédit, utilisable plus tard ;
   - **Échange** : choisissez le(s) nouveau(x) produit(s) ; l'application crée la nouvelle vente, la paie avec le crédit du retour
     et calcule le **complément** éventuel à encaisser.
4. Le motif est obligatoire.

Bon à savoir : si le client n'avait pas encore tout payé, le retour réduit d'abord ce qu'il doit ; seul le surplus est remboursé ou mis en avoir.
Le montant affiché « À rembourser / Avoir créé » vous l'indique avant de valider.

**Utiliser un avoir** : sur une vente, **Encaisser** › mode **Avoir** › choisissez l'avoir. La liste des avoirs est dans **Retours › Avoirs clients**.

## 6 ter. Dépenses

**Dépenses › + Nouvelle dépense** : date, catégorie (loyer, salaires, électricité…), montant, description.
- Cochez **Payée maintenant** et choisissez le compte ; sinon la dépense reste **à payer** et apparaît dans **Dettes**.
- Une même dépense (date, catégorie, montant) saisie deux fois déclenche une demande de confirmation.
- Une erreur ? **Annuler** avec un motif : ses paiements sont annulés aussi, et l'argent revient sur le compte.
- Les catégories se modifient dans **Paramètres › Boutique**.

## 6 quater. Créances et dettes

- **Créances** : ce que vos clients vous doivent, classé par ancienneté (0-30 jours, 31-60, 61-90, plus de 90). Bouton **Encaisser** sur chaque ligne.
- **Dettes** : ce que vous devez (achats fournisseurs + dépenses non payées), par ancienneté. Bouton **Payer**.

## 7. Suivre son stock

**Stocks** :
- **État des stocks** : physique (en rayon), réservé (commandes en cours), **disponible** (= physique − réservé),
  valeur au coût moyen.
- **Alertes** : produits en **rupture** ou sous le **stock minimum**.
- **Historique des mouvements** : chaque entrée et sortie, avec la pièce d'origine (vente, achat, ajustement).
- **Ajuster** : après un comptage, une casse ou une perte, saisissez la quantité réelle et le **motif** (obligatoire).

## 7 bis. Faire un inventaire

**Inventaire › + Lancer un inventaire** (tout le stock ou une catégorie). L'application « photographie » le stock théorique.
1. Comptez vos produits et saisissez les quantités. Vous pouvez imprimer la feuille de comptage, et **Enregistrer le comptage**
   pour continuer plus tard.
2. **Valider** : chaque écart devient un mouvement « Inventaire » dans l'historique. Les lignes laissées vides ne changent pas.
   Les ventes faites pendant le comptage sont bien prises en compte.

## 7 ter. Rapports et anomalies

**Rapports & anomalies** :
- **Rapports** : choisissez le rapport (synthèse/compte de résultat, trésorerie, ventes par produit, client ou canal, journal
  des ventes, retours, dépenses, état du stock, mouvements) et la période. **Export CSV** s'ouvre dans Excel ; **Imprimer**
  permet aussi d'enregistrer en PDF.
- **Anomalies** : l'application signale ce qui doit être vérifié (stock négatif, trop-perçu, créance en retard, vente à perte,
  prix sous le coût, achat non reçu, solde de compte négatif, dépense en double, gros écart d'inventaire). Cliquez sur l'élément
  pour aller le corriger. Les délais et seuils se règlent dans **Paramètres › Alertes et anomalies**.
- Les ruptures et stocks bas sont aussi listés dans **Stocks › Alertes** et sur le tableau de bord.
  (Il n'y a pas d'envoi d'alertes par e-mail.)

## 8. Le tableau de bord

Choisissez la période en haut (Aujourd'hui, 7 jours, Ce mois…). Vous voyez :

- **CA net** (ventes **livrées** − retours), nombre de ventes, **panier moyen** ;
- **Marge brute** = CA net − coût d'achat des produits vendus ; **Dépenses** et **Résultat** (= marge − dépenses) ;
- **Trésorerie** (argent sur tous les comptes), **Créances** (ce que les clients vous doivent),
  **Dettes** (ce que vous devez aux fournisseurs) — ces trois montants sont toujours « à aujourd'hui » ;
- **Valeur du stock**, **ruptures**, **anomalies**, **top produits**, évolution des ventes, ventes par canal et par mode de paiement.

Cliquez sur une case (ex. Ruptures) pour aller au détail.

## 9. Bonnes pratiques

- Saisissez toujours **via l'application**, jamais directement dans les tables de Supabase.
- Sur un appareil partagé ou prêté, cliquez sur **Se déconnecter** en partant.
- Une erreur ne se « supprime » pas : on l'**annule** ou on la **corrige**, avec un motif. Tout est visible dans
  **Paramètres › Journal d'audit**.
- Si un message dit « Donnée modifiée entre-temps sur un autre appareil » : les données ont été rechargées, refaites simplement l'opération.
- Faites un **comptage** régulier de vos produits et utilisez **Ajuster** pour corriger les écarts.
