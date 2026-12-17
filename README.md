# Exode — Suivi des commandes de la buvette

Application web **statique** (HTML/CSS/JS, sans build) utilisée pendant le pèlerinage Exode pour suivre les commandes de la buvette en temps réel. Deux écrans partagent la même base **Firebase Realtime Database** : un panneau public d'affichage et un dashboard réservé à l'équipe.

> Ce README est la **carte de référence du dépôt** : il doit suffire à comprendre l'architecture et à intervenir sans relire tous les fichiers. Mettre à jour cette carte à chaque changement structurel (nouveau fichier, nouveau chemin Firebase, nouvel écran).

---

## 1. En une phrase

`index.html` affiche publiquement les commandes « En préparation » et « Prête » ; `dashboard.html` permet à un agent muni d'un code d'ajouter des commandes, de changer leur état, de régler le temps d'attente estimé et de piloter un bandeau d'information défilant.

## 2. Stack et principes

| Élément | Choix |
|---|---|
| Type | Site statique, aucun framework, aucun bundler, aucune dépendance npm |
| Scripts | Modules ES natifs (`<script type="module">`), imports Firebase par URL |
| Base de données | Firebase Realtime Database, projet `<mon-projet>`, région `europe-west1` |
| SDK | Firebase JS `10.8.0` depuis `https://www.gstatic.com/firebasejs/10.8.0/` |
| Polices | Google Fonts : `Plus Jakarta Sans` (interface) et `Instrument Serif` (accents) |
| PWA | Deux manifestes + service worker `sw.js` (cache `exode-resa-v2`) |
| Sécurité | CSP dans chaque page **et** dans `_headers` ; accès dashboard par code d'agent |

Contraintes à respecter : pas de script inline (la CSP l'interdit), pas de nouvelle origine externe sans l'ajouter à la CSP **dans les deux pages et dans `_headers`**.

## 3. Carte des fichiers

| Fichier | Rôle | À savoir |
|---|---|---|
| `index.html` | Panneau public « Exode — Suivi des Commandes » | CSS inline complet, structure : `#vue-ecran`, `#liste-prep`, `#liste-prete`, `#temps-attente`, `#bandeau-texte`. Charge `./ecran.js`. `Ctrl+D` ouvre le dashboard. |
| `ecran.js` | Logique du panneau public | Écoute `commandes`, `config/tempsParCommande`, `config/bandeau`. Fonctions : `syncBadges()`, `mettreAJourTempsAttente()`, `mettreAJourAffichage()`. |
| `dashboard.html` | Dashboard « Exode — Dashboard Préparateur » | CSS inline complet. Deux vues dans le même document : `#vue-login` et `#vue-dashboard`. Charge `./dashboard.js`. `Ctrl+P` ouvre le panneau public. |
| `dashboard.js` | Logique du dashboard | Connexion, Kanban, création/suppression de commandes, temps d'attente, bandeau, installation PWA. |
| `sw.js` | Service worker | Cache `exode-resa-v2`, stratégie réseau d'abord pour le même origine, ignore Firebase et Google Fonts. |
| `manifest.webmanifest` | Manifeste du dashboard | `start_url: ./dashboard.html`, `display: standalone`. |
| `manifest-ecran.webmanifest` | Manifeste du panneau public | `start_url: ./index.html`, `display: standalone`. |
| `icon-192.png`, `icon-512.png` | Icônes PWA | Référencées par les deux pages, les manifestes et `sw.js`. |
| `_headers` | En-têtes HTTP (convention Netlify / Cloudflare Pages) | Contient la CSP pour `/*`. |

## 4. Les deux écrans

### Panneau public — `index.html`
- En-tête : marque, verset (Ecclésiaste 9, 7), encadré `#wait-time-box` avec `#temps-attente`.
- Deux colonnes : « En préparation » (`#liste-prep`) et « Prête » (`#liste-prete`), remplies par `syncBadges()`.
- Bandeau défilant : `#bandeau-texte`, affiché seulement si `config/bandeau.actif` est vrai et `texte` non vide. Durée : `Math.max(12, round(longueur * 0.18 + 8))` secondes.
- Temps d'attente : `Math.round(nbEnFile * tempsParCommande)`, où `nbEnFile` = commandes « Non traitée » + « En préparation ». L'encadré est masqué s'il n'y a rien en file.
- Animation des badges nouvellement passés en « Prête ».

### Dashboard — `dashboard.html`
- **Connexion** : `#inputLoginCode` + `#btnConnecter`. `connecterAgent()` écrit `Date.now()` dans `auth_check/{code}` ; si l'écriture passe, le code devient `currentAgent` et est conservé dans `sessionStorage` sous la clé `codeAgent`.
- **Kanban** : trois colonnes `#col-non`, `#col-prep`, `#col-prete` (attributs `data-col`), filtres mobiles `#mobileColTabs`.
- **Nouvelle commande** : `#numCmd` (numéro), `#etatCmd` (état initial), `#btnAjouter`.
- **Temps d'attente** : `#inputTempsPrep` (1–120, défaut 3), `#btnSaveTemps`.
- **Bandeau** : `#toggleBandeau`, `#bandeau-list`, `#inputBandeau`, `#btnSaveBandeau`, indicateur `#status-bandeau`.
- **PWA** : `#btnInstallerApp` et `#btnInstallerLogin` via `beforeinstallprompt`.
- **Déconnexion** : `#btnDeconnecter` vide `sessionStorage`.

## 5. Modèle de données Firebase

| Chemin | Contenu | Qui lit / écrit |
|---|---|---|
| `commandes/{num}` | `{ etat: string, agent: string, updatedAt: number }` | Dashboard : lit tout, écrit et supprime. Panneau : lit tout. |
| `config/tempsParCommande` | Nombre de minutes par commande (défaut client : `3`) | Dashboard : écrit. Les deux écrans : lisent. |
| `config/bandeau` | `{ actif: boolean, texte: string, messages: string[], agent: string }` | Dashboard : écrit l'objet complet. Les deux écrans : lisent. |
| `auth_check/{code}` | Timestamp `Date.now()` | Dashboard : écrit uniquement (test d'accès). Aucun lecteur ni nettoyage dans le code. |

**États de commande** — chaînes littérales, sensibles à la casse et aux accents :
`Non traitée` → `En préparation` → `Prête`.

Messages de bandeau par défaut :
1. `Rupture de stock sur un produit — renseignez-vous au comptoir`
2. `Objet trouvé disponible à l'accueil de la buvette`
3. `Fermeture prochaine de la buvette — pensez à récupérer vos commandes`

## 6. Fonctions de `dashboard.js`

| Fonction | Rôle |
|---|---|
| `actualiserVue()` | Bascule `#vue-login` / `#vue-dashboard` selon `currentAgent`, met à jour `#badge-agent`. |
| `connecterAgent()` | Teste le code par une écriture dans `auth_check/{code}`, puis mémorise la session. |
| `actualiserPreviewAttente()` | Compte les commandes en file et met à jour `#preview-attente`. |
| `majBadgeBandeau()` | Libellé et classes de `#status-bandeau`. |
| `afficherMsgBandeau()` | Message de retour dans `#bandeau-msg`, effacé après 3 s. |
| `sauvegarderBandeau()` | Écrit `{ actif, texte, messages, agent }` dans `config/bandeau`. |
| `renderBandeauList()` | Liste des messages : sélection et suppression. |
| `appliquerFiltreMobile()` | Affiche/masque les colonnes selon le filtre mobile actif. |
| `lancerInstallationPWA()` | Déclenche le prompt d'installation différé. |
| `formaterHeureMaj()` | `Mis à jour à {h}h{min}min` ou `Mis à jour récemment`. |
| `ajouterCommande()` | Lit le numéro et l'état, délègue à `changerEtat()`. |
| `changerEtat(num, etat)` | `set()` sur `commandes/{num}` avec `{ etat, agent, updatedAt }`. |
| `retirerDuPanneau(num)` | `remove()` sur `commandes/{num}`. |

## 7. Conventions

- **Langue** : interface et messages en français ; code et noms de variables en français également (`commandes`, `etat`, `bandeau`).
- **Styles** : CSS inline dans chaque page, jetons en variables CSS `:root`. Ne pas créer de feuille externe sans raison : la CSP et le service worker devraient être mis à jour.
- **Palette** : sable `#F7F1E5` / `#F5F1EA`, crème `#FFFDF8`, encre `#1A1412`, encre atténuée `#6B5D54`, orange flamme `#E8531E` (survol `#D44715`), ambre `#F59E0B`, turquoise eau `#0D9488` / `#0F766E`.
- **Responsive** : points de rupture à `768px` (panneau public) et `1120px`, `860px`, `640px` (dashboard).
- **Pas de build** : les fichiers sont servis tels quels ; toute nouvelle ressource doit être ajoutée à `APP_SHELL` dans `sw.js` et la version du cache doit être incrémentée (`exode-resa-vN`).

## 8. Où intervenir

| Besoin | Fichiers |
|---|---|
| Changer l'affichage public (colonnes, bandeau, temps) | `index.html` (structure + CSS), `ecran.js` (logique) |
| Ajouter une action sur une commande | `dashboard.js` (`changerEtat`, rendu des cartes), `dashboard.html` (boutons/CSS) |
| Ajouter un réglage global | Nouveau chemin `config/...`, lecture dans `ecran.js` et `dashboard.js` |
| Changer la police, les couleurs, les rayons | Blocs `:root` des deux pages |
| Ajouter une page | Nouveau HTML avec la même CSP, entrée dans `sw.js` et, si besoin, un manifeste |
| Modifier la politique de sécurité | `_headers` **et** les balises CSP des deux pages |

## 9. Points de vigilance

1. **Règles Firebase** : la version de référence est `database.rules.json` ; la protection réelle dépend de ce qui est publié dans la console Firebase.
2. **Code d'agent** : `auth_check/{code}` sert de test d'écriture ; les entrées ne sont jamais supprimées et aucun écran ne gère la révocation d'un code.
3. **Injection HTML** : dans `dashboard.js`, `num` est inséré dans `card.innerHTML` sans échappement ; le champ n'est validé que comme « non vide ».
4. **Écrasement** : `set()` sur `commandes/{num}` remplace l'objet entier ; un numéro existant écrase la commande précédente. Pas d'historique ni de fusion.
5. **États non validés** : une valeur d'état hors des trois chaînes connues n'apparaît dans aucune colonne et n'est pas comptée.
6. **Erreurs de lecture** : les `onValue()` n'ont pas de callback d'erreur.
7. **Cache** : `cache.addAll(APP_SHELL)` échoue silencieusement (`.catch(() => {})`) ; incrémenter `CACHE_NAME` à chaque mise en production.
8. **Hors ligne** : le service worker n'intercepte pas Firebase ; aucune file d'attente hors ligne n'existe.

## 10. Déploiement

- Héberger le contenu de la racine du dépôt tel quel (site statique). `_headers` suppose un hébergeur qui lit ce fichier (Netlify, Cloudflare Pages).
- Aucun build, aucune variable d'environnement : la configuration Firebase est dans `dashboard.js` et `ecran.js`.
- Après déploiement : vérifier que la CSP ne bloque rien dans la console, que le service worker se met à jour (nouveau `CACHE_NAME`), et que les deux manifestes s'installent séparément.

## 11. Hors périmètre du dépôt

Règles Firebase, comptes ou codes d'agents autorisés, procédure de déploiement, tests, historique des commandes, gestion des stocks et du catalogue produits.

## 12. Protection de la base (App Check)

- App Check est initialisé dans `appcheck.js`, importé par `dashboard.js` et `ecran.js` : aucun agent ni visiteur n'a besoin de se connecter.
- Tant que `RECAPTCHA_SITE_KEY` est vide dans `appcheck.js`, App Check reste inactif et le site se comporte comme avant.
- Mise en route : créer une clé de site reCAPTCHA Enterprise dans App Check, la coller dans `appcheck.js`, publier les règles de `database.rules.json`, puis activer l'application d'App Check sur Realtime Database.
- Les règles de `database.rules.json` n'exigent aucune authentification : lectures publiques, écritures autorisées mais validées (état connu, horodatage numérique, bandeau borné). Une suppression de commande reste possible.
