# Bot Discord des compagnies

Bot Discord (Node.js, discord.js v14, commandes slash) qui rassemble les compagnies ferroviaires d'amis jouant à Train Empire.

| Commande | Rôle |
|---|---|
| `/gare gare:… [type] [compagnie] [nombre]` | Panneau de gare **départs / arrivées** (image générée, style afficheur original : basalte et lave), avec compagnie, voie et retard. |
| `/itineraire depart:… arrivee:… [heure]` | Recherche de trajet **mêlant toutes les compagnies**, avec correspondances (temps mini par gare, liaisons à pied). Jusqu'à 3 propositions. Affiche aussi le **prix** du trajet (2de et 1re), calculé comme sur le site : prorata du temps de trajet par tronçon, minimum 2,50 €, somme des tronçons. |
| `/correspondances gare:… [attente] [meme_compagnie]` | Pour chaque arrivée à une gare, les départs atteignables d'une **autre compagnie** (temps mini de correspondance respecté), avec voie. |
| `/retards [compagnie] [minutes]` | Trains en retard en ce moment, avec ponctualité par compagnie. |
| `/en-ligne [compagnie] [region]` | Trains en circulation, **placés sur une carte** (position interpolée entre deux gares, contour rouge si retard). `region` zoome sur une région (voir `/carte`). |
| `/carte [compagnie] [region]` | Carte du réseau : liaisons par compagnie, gares principales nommées. `region` (liste de choix : régions françaises, Belgique, Pays-Bas, Luxembourg, Allemagne, Suisse, Autriche, Italie du nord, Espagne, Royaume-Uni) ne garde que les gares de la région et recadre dessus ; les liaisons qui en sortent sont coupées au cadre. Les régions sont des rectangles approximatifs (`REGIONS` dans `src/carte.js`). |
| `/flotte [compagnie]` | Matériel roulant (`getCompanyEngines`) : modèles, quantités et **galerie d'images**. L'image est celle que l'API renvoie pour la compagnie : la **livrée personnalisée** (`…/matos/co<id>/<n>.png`) quand elle existe, sinon l'image du jeu (`…/matos/<n>.png`) ; les livrées perso sont repérées par un badge. |
| `/train numero:1101` | Fiche d'un train : arrêts, matériel, prix. |
| `/compagnie [compagnie]` | Fiche d'une compagnie : trains au programme, en ligne, retards, gares desservies, terminus fréquents, flotte. |
| `/direct demarrer [compagnie]` · `/direct arreter` | Poste dans le salon un tableau (carte des trains en ligne, liste, retards) **republié automatiquement** toutes les 3 min (`DIRECT_INTERVAL_SECONDS`, 60 s minimum). Réservé à qui peut gérer les messages. Les salons suivis sont mémorisés dans `direct.json` et repris après un redémarrage. |
| `/compagnies` | État des API (visible de vous seul). |
| `/spot [taille]` | Trains en circulation sur Train Empire, lus directement sur la page du jeu : composition, service, joueur, trajet et avancement, en carte aux couleurs du bot (bouton Actualiser, cache `SPOT_CACHE_SECONDS`, source `SPOT_SOURCE`). |
| `/spot gare:… [compagnie:…]` | Seulement les trains de **nos** compagnies à quai ou attendus (45 min) dans la gare, avec l'image du matériel de chacun. |

## Installation

```bash
cd discord-bot
npm install            # installe aussi le Chromium de Playwright (panneaux et /spot)
cp .env.example .env   # puis remplir
npm run deploy         # enregistre les commandes slash (une seule fois, ou à chaque changement)
npm start
```

Prérequis : Node 20 ou plus. Sur un serveur Linux nu, installez les dépendances du navigateur : `npx playwright install --with-deps chromium`.

### Créer le bot Discord
1. <https://discord.com/developers/applications> → *New Application* → onglet **Bot** → *Reset Token* → `DISCORD_TOKEN`.
2. L'*Application ID* (onglet General Information) → `DISCORD_CLIENT_ID`.
3. Invitation : *OAuth2 → URL Generator*, cases `bot` et `applications.commands`, permissions *Send Messages*, *Embed Links*, *Attach Files*.
4. Aucun intent privilégié n'est nécessaire.
5. Pour tester, mettez l'id de votre serveur dans `DISCORD_GUILD_ID` : les commandes apparaissent tout de suite (les commandes globales peuvent prendre un moment).

### Brancher les compagnies
Dans `.env`, jusqu'à 8 blocs `COMPANY_n_NAME` / `COMPANY_n_KEY` / `COMPANY_n_COLOR`. Chaque clé est celle de la société concernée : le bot appelle `getTrajects` de l'[API Train Empire](https://train-empire.com/api/doc/) et regroupe les tronçons en trains, exactement comme `api/arverne.js` du site (numéro `name`, tronçons du même jour, etc.). Les clés ne sont lues que depuis `.env`, jamais écrites dans le code ni envoyées ailleurs qu'à Train Empire.

Si une compagnie possède déjà un relais au format `docs/arverne/CONTRAT.md`, renseignez `COMPANY_n_URL` : le bot lira `circulations` à cette adresse (la clé, si fournie, est passée en paramètre `auth`).

Une API qui tombe n'arrête pas le bot : ses dernières données sont conservées et le bas de l'embed signale l'indisponibilité. Sans aucune clé, `DEMO=1` utilise `data/demo.json`.

### Gares, voies, correspondances
Dans le dépôt TCM, le bot lit directement `data/arverne/gares.json` (le même fichier que le site) ; la copie `discord-bot/data/gares.json` ne sert que si le dossier est utilisé seul. Le panneau `/gare` affiche sous le titre le nombre de voies à quai, de quais et la longueur du quai maximal quand la gare les connaît (`voies_quai`, `quais`, `longueur_quai_max`). Une voie configurée n'existant pas à quai est écartée, et une gare sans voie configurée reçoit une voie plausible (une par sens sur une gare à 2 voies, sinon répartition stable selon le numéro du train).

Même format que `data/arverne/gares.json` du site : nom, ville, voie par axe, `correspondance_min`. Pour relier deux gares proches (ex. Paris), ajoutez à la racine :

```json
"a_pied": [["Paris Gare de Lyon", "Paris Nord", 25]]
```

Pour **toutes** les gares (pas seulement celles du réseau Arverne), voies à quai, quais et longueur de quai viennent de la liste réelle des quais SNCF (`data/quais-sncf.json`, 2 297 gares). Quelques gares du jeu en sont absentes (Brive, Millau, Limoges-Bénédictins, Genève…) : pour elles, comme pour toutes les gares étrangères, aucune source ouverte ne donne les voies : le bot **estime** leur nombre d'après le trafic des horaires chargés (1 + √(trains par jour ÷ 2), de 1 à 12) et le panneau l'affiche comme « ≈ 6 voies (estimé) », avec une voie plausible pour chaque train. **Déjà fait pour vous** : `data/quais-extra.json` contient les voies de 554 gares belges (Infrabel, `scripts/build-quais-infrabel.js`) et de 267 gares d'Allemagne, d'Autriche, de Suisse, d'Italie, d'Espagne, du Royaume-Uni, de Monaco et du Liechtenstein (OpenStreetMap, `scripts/lancer-quais.js`, qui envoie les requêtes tout seul à l'API Overpass puis remplit le fichier). Les voies OSM sont des numéros de voie relevés sur les quais (sous-secteurs « 3a/3b » regroupés) : fiables pour les grandes gares, parfois incomplets ailleurs. Les gares sans donnée gardent l'estimation. Détail des étapes manuelles : les vraies voies peuvent venir d'OpenStreetMap (quais `railway=platform` avec `ref`, `railway:track_ref`) : `node scripts/overpass-quais.js <requêtes de positions>.overpassql --out dossier` génère une requête par pays à coller dans [overpass-turbo.eu](https://overpass-turbo.eu) (Exporter → données brutes OSM → JSON), puis `node scripts/build-quais-osm.js export*.json` remplit `quais-extra.json` (la couverture varie ; une gare sans numéro garde l'estimation). Pour une valeur exacte, renseignez la gare dans `data/quais-extra.json` (`"Milano Centrale": { "voies_quai": 24, "quais": 12 }`) : elle prime sur l'estimation.

Les gares sont rapprochées par nom (sans accents ni ponctuation, « Saint » = « St ») : deux compagnies qui écrivent la même gare de la même façon sont connectées automatiquement.

### Cartes
Les cartes sont dessinées par le bot (pas de fond de carte externe). Les gares du jeu sont placées par leurs coordonnées, dans cet ordre : `data/arverne/gares.json`, liste SNCF, **liste des gares européennes** (`data/gares-europe.json`, 61 500 noms dans toute l'Europe), puis `data/coords-extra.json`. Un nom présent dans plusieurs pays est départagé par une autre gare du même train. Les points de fond dessinent l'Europe. Une gare sans position n'apparaît pas sur la carte ; elle est signalée en bas de l'embed.

**Tracés le long des voies.** Chaque liaison entre deux gares est dessinée le long des vraies voies ferrées (`data/rails.json`, 79 000 points, 1 Mo) : les gares sont accrochées à la voie la plus proche (15 km max) et un A* trouve le chemin. Un direct et un omnibus de la même ligne se superposent donc au lieu de se croiser en droites. Si une gare est hors réseau ou si le détour est déraisonnable (> 1,6 × la distance à vol d'oiseau), la liaison revient au tracé par les liaisons connues, puis à la droite. Les trains de `/en-ligne` et `/direct` roulent sur ce même tracé. **LGV et ligne classique.** Le jeu donne ses liaisons LGV (`lines.csv`, commentaire « (Par LGV) », converti par `scripts/build-lignes-lgv.js` en `data/lignes-lgv.json`). Pour une liaison qui existe en LGV *et* en ligne classique (ex. Paris-Est → Strasbourg : 406 km / 502 km), un train est classé LGV si son temps de parcours est impossible par la ligne classique (vitesse moyenne > `SEUIL_CLASSIQUE_KMH`, 200 par défaut) ; si elle n'existe qu'en LGV, c'est LGV. Pour un arrêt intermédiaire absent de la liste, il faut une vitesse moyenne à vol d'oiseau > `SEUIL_LGV_KMH` (250), plus de 60 km et un tracé qui roule réellement sur des LGV. Les tronçons LGV suivent le tracé `data/lgv.json` (OpenStreetMap, ODbL, `scripts/build-lgv.js`) et sont dessinés en **tireté**, `/train` affiche le parcours en km. Source des voies classiques : [Natural Earth « Railroads »](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/railroads/) (domaine public), simplifiée ; pour la régénérer : `node scripts/build-rails.js [fichier ou URL .geojson]`.

`data/gares-europe.json` est généré à partir du fichier [`train_stations_europe.csv`](https://github.com/KJSDR/EU-trains/blob/main/train_stations_europe.csv), tiré du jeu de données Kaggle « Train stations in Europe » de headsortails (qualité des données non garantie, licence à vérifier avant tout usage hors de ce projet) :

```bash
curl -o /tmp/stations.csv https://raw.githubusercontent.com/KJSDR/EU-trains/refs/heads/main/train_stations_europe.csv
node scripts/build-gares-europe.js /tmp/stations.csv
```

## Mise à jour des commandes
Quand une version ajoute des commandes, relancez `npm run deploy` une fois puis redémarrez le bot.

## Limites connues
- L'API ne donne ni voie ni quai : la voie vient de `gares.json` (les gares inconnues n'en affichent pas).
- Le retard n'est connu qu'à l'arrivée terminus ; il est appliqué à tous les arrêts d'un train en circulation. L'itinéraire se base sur l'horaire prévu.
- L'horizon est celui de l'API (aujourd'hui et demain).
- `/en-ligne` : la position est une estimation entre deux gares (l'API ne donne pas de position GPS) ; un train que le jeu ne signale pas en circulation mais qui devrait rouler selon l'horaire est marqué ≈.
- `/flotte` : sans accès direct à l'API d'une compagnie (relais `COMPANY_n_URL`), les rames sont déduites des horaires, sans quantité.

## Hébergement
Pas à pas pour un Raspberry Pi : [INSTALL-RASPBERRY.md](INSTALL-RASPBERRY.md).

Le bot garde une connexion websocket ouverte en permanence : il lui faut un processus qui tourne 24 h/24. **L'hébergement mutualisé (o2switch) ne convient pas**, il coupe les processus de longue durée. Le Chromium des panneaux demande environ 512 Mo de RAM.

| Option | Coût indicatif | Remarques |
|---|---|---|
| **Petit VPS** (Hetzner CX22, OVH, Scaleway) | 4 à 6 €/mois | Le plus simple et le plus stable. `npm i`, puis `pm2 start src/index.js --name tcm-bot` ou un service systemd (`Restart=always`). |
| **Railway** | environ 5 $/mois d'usage | Déploiement depuis GitHub, dossier racine `discord-bot`, variables d'environnement dans l'interface. Playwright : image Docker conseillée. |
| **Fly.io** | quelques euros/mois | `fly launch` avec le Dockerfile ci-dessous, une machine de 1 Go, `fly secrets set DISCORD_TOKEN=…`. |
| Un PC ou un Raspberry Pi 4/5 à la maison | 0 € | Fonctionne très bien tant qu'il reste allumé. |

Dockerfile prêt à l'emploi (base officielle avec Chromium) :

```dockerfile
FROM mcr.microsoft.com/playwright:v1.48.0-jammy
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
CMD ["node", "src/index.js"]
```

(Alignez le numéro de version de l'image sur celui de `playwright` dans `package-lock.json`.)

## Tests
`npm test` : tests du moteur d'itinéraires (correspondances inter-compagnies, temps mini, liaisons à pied).

## Positions des gares

`coordonnees()` cherche dans l'ordre : `data/coords-extra.json` (corrections manuelles) → `data/gares-jeu.json` (positions OpenStreetMap des gares du jeu) → `gares.json` / liste SNCF → liste européenne approximative.

À chaque mise à jour du jeu :
1. `/gares-controle` (administrateurs) liste les gares sans position sûre et joint la requête Overpass pour ces gares uniquement.
2. Collez la requête dans <https://overpass-turbo.eu/>, exécutez, exportez en CSV.
3. Exportez en **CSV** (pas GeoJSON ni JSON : en mode CSV ils sont vides) et nommez le fichier `FR-1.csv`, `DE2.csv`… (le préfixe = pays de la requête). Rangez-les dans `data/overpass-csv/` puis `node scripts/gares-jeu-import.js data/jeu-gares-export.json data/overpass-csv/*.csv` écrit `data/gares-jeu.json` et affiche les rapprochements douteux (`--approx` pour les accepter). Les entrées dont la source est `manuel` ne sont jamais écrasées.

Pour toutes les gares d'un export du jeu : `node scripts/gares-jeu-requete.js data/jeu-gares-export.json requetes/` (un fichier par pays et par lot de 60 gares).

### Purger d'anciennes commandes
Si le token vient d'un ancien projet dont les commandes slash traînent encore : `npm run purge` supprime toutes les commandes du bot (globales et celles du serveur `DISCORD_GUILD_ID`), puis `npm run deploy` enregistre les bonnes. `deploy` ne remplace que la portée (serveur ou globale) qu'il utilise : les commandes de l'autre portée restent, d'où les fantômes.

## Codes AITA (IATA) des gares

`/iata gare:<nom>` donne le code AITA d'une gare (ex. Bruxelles-Midi → ZYR) ; `/iata gare:ZYR` fait la recherche inverse. Les codes viennent d'OpenStreetMap (tag `iata`, `data/iata-osm.json`, `scripts/build-iata-osm.js` à partir d'un export Overpass de `nwr["railway"~"^(station|halt)$"]["iata"]`, © contributeurs OpenStreetMap, licence ODbL), puis de Wikidata (`data/iata.json`, `scripts/build-iata.js`, CC0). Ils couvrent une quarantaine de gares du jeu ; certaines gares portent le code de l'aéroport voisin (CTA, REG, CAG, FCO, FIR : signalé par la commande), et un désaccord entre les deux sources est signalé aussi. Le **trigramme SNCF** (code interne à 3 lettres, ex. PNO = Paris Nord, **pas** un code AITA) est affiché en plus pour les gares françaises : `data/trigrammes-sncf.json`, généré par `scripts/build-trigrammes.js` depuis l'open data SNCF Gares & Connexions « Gares de voyageurs » ; `/iata gare:PNO` retrouve la gare. Pour ajouter ou corriger un code AITA, éditer `data/iata-extra.json` (`"Nom de la gare": "XXX"`, prioritaire).

**Codes nationaux des gares étrangères** (DS100 en Allemagne, Infrabel en Belgique, NS aux Pays-Bas, CRS au Royaume-Uni… : formes et longueurs variables, ce ne sont pas des codes AITA) : `data/codes-nationaux.json`, tiré du tag OpenStreetMap `railway:ref` (`ref:crs` pour le Royaume-Uni), affiché par `/iata` avec le pays. Pour les compléter : `node scripts/lancer-codes.js` envoie à Overpass les requêtes de `data/overpass-codes/` (une par pays, mêmes gares que les requêtes de positions, avec deux colonnes de plus ; régénérables avec `scripts/overpass-codes.js`) puis remplit **`data/codes-nationaux.local.json`** (ignoré par Git, lu en priorité par le bot : un `git pull` ne l'écrase jamais ; `scripts/build-codes-nationaux.js` lit aussi des exports CSV/JSON déjà téléchargés). Données © contributeurs OpenStreetMap, ODbL.

**Piques.** Le bot ajoute de temps en temps (35 % des commandes, `PIQUES_PROBA` dans `.env`, 0 pour couper ; et 8 % du temps, `PIQUES_SEUL`, il répond **uniquement** par une pique, sans faire la commande ; `/direct` n'est jamais remplacée) une petite phrase taquine au-dessus de sa réponse. Les phrases sont dans `data/piques.json` : `generales` pour tout le monde, `pour` pour cibler quelqu'un (identifiant Discord, nom d'utilisateur ou pseudo du serveur ; ces personnes en reçoivent deux fois plus souvent). Pour ajouter les tiennes sans risque de conflit au `git pull`, crée `data/piques.local.json` (ignoré par Git, même format ; ses phrases s'ajoutent à celles du dépôt, ou les remplacent avec `"remplacer": true`).

**Royaume-Uni et tunnel sous la Manche.** Natural Earth n'a aucune voie au Royaume-Uni : les trains de Londres sont donc tracés en ligne droite à travers la Manche. Pour les faire rouler sur de vraies voies, lance une fois `node scripts/build-rails-gb.js` (requête Overpass directe, 1 à 3 minutes, OpenStreetMap ODbL ; accepte aussi un export `out geom` déjà téléchargé). Il écrit `data/rails-gb.local.json` (ignoré par Git) que `src/rails.js` lit en plus de `data/rails.json` ; redémarre ensuite le bot.
