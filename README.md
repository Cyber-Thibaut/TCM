# Site TCM — Transport Clermont Métropole

Site statique hébergé sur Vercel, sans base de données. Toutes les données sont des fichiers JSON du dossier `data/`.

## Pages

| Page | Fichier | Données |
|---|---|---|
| Accueil | `index.html` | réseau, info trafic, parkings, agences, actualités |
| Lignes | `reseau.html` | `data/reseau.json` |
| Fiche ligne | `ligne.html?l=A` | `data/reseau.json`, `data/trafic.json`, `data/calendrier.json` |
| Nouveau réseau | `nouveau-reseau.html` | `data/reseau.json` |
| Info trafic | `trafic.html` | `data/trafic.json` ou une feuille Google (voir plus bas) |
| Tarifs | `tarifs.html` | `data/tarifs.json` |
| Agences | `agences.html` | `data/agences.json` |
| Parkings relais | `parkings.html` | `data/parkings.json` |
| Réseau de nuit | `nuit.html` | `data/reseau.json` |
| Actualités | `actualites.html` | site d'actualités WordPress (`data/config.json`) |
| Navettes montagne | `montagne.html` (`?saison=ete` pour forcer l'été) | `data/montagne.json` |
| Rugby 2027 | `rugby.html` | `data/rugby.json`, `data/tarifs.json` |
| Marque et presse | `marque.html` | charte « Lignes de force », `data/reseau.json` (familles) |
| Trains Arverne | `arverne.html` | `/api/arverne` ou `data/arverne/*.json` |
| Archives | `archives.html` → `src/*.html` | pages d'événements passés, conservées telles quelles |

Les anciennes adresses (`/src/reseau.html`, `/src/trafic.html`…) redirigent vers les nouvelles (`vercel.json` et petites pages de redirection dans `src/`).

## Mettre à jour l'info trafic

**Option 1 — fichier JSON.** Modifier `data/trafic.json` : une entrée par message, avec `lignes` (`["A", "10"]`, ou `["TCM"]` pour tout le réseau), `type` (`interruption`, `perturbation`, `travaux`, `evenement`, `information`), `debut`, `fin`, `titre`, `detail`. Le message apparaît et disparaît tout seul selon les dates.

**Option 2 — feuille Google, sans redéployer.** Créer une feuille avec les colonnes `lignes, type, debut, fin, titre, detail` (lignes séparées par des virgules), puis *Fichier > Partager > Publier sur le Web > CSV*. Coller le lien dans `data/config.json`, clé `trafic_google_sheet_csv`. Le site lit la feuille à chaque visite et revient au fichier JSON si elle est injoignable.

## État du réseau

La barre du haut, l'accueil et la pastille du menu « Info trafic » montrent le message le plus grave **parmi les lignes en service**. Un message qui ne vise que des lignes pas encore ouvertes (tram B, tram-train ET avant leur ouverture) reste une information : il apparaît dans l'info trafic mais ne compte pas comme une perturbation (`TCM.etatReseau()` dans `assets/js/site.js`).

## Navettes montagne : Skibus l'hiver, VTT l'été

`montagne.html` change de saison toute seule selon `data/montagne.json` :

- `saisons` : une entrée par saison (`type` `hiver` ou `ete`, `debut`, `fin`, `libelle`). Ajouter la saison suivante suffit ; `provisoire: true` affiche « dates provisoires ».
- `modes` : textes, atouts, tarifs et conseils de chaque saison.
- `lignes` : arrêts avec leur temps depuis le départ (`min`), horaires `aller` (départs du premier arrêt) et `retour` (départs du dernier). `seulement: "ete"` pour une ligne d'été (navette des cols).
- Jours de service : tous les jours pendant les vacances scolaires (zone A, `data/calendrier.json`), le week-end et les jours fériés le reste de la saison.
- La saison apparaît dans la barre du haut `annonce_jours` avant son ouverture, et en une de l'accueil. La bascule Skibus / VTT permet de consulter l'autre saison ; la photo, les couleurs et les pictos changent avec elle.

## Rugby 2027

`rugby.html` lit `data/rugby.json` : Tournoi des Six Nations (février-mars), Tournoi féminin (avril-mai), Coupe du monde en Australie (octobre-novembre).

- `matchs` : `date` en heure de Paris (`2027-02-06T17:40`, ou le jour seul si l'horaire n'est pas connu), `a` et `b` (codes à trois lettres, liste `TCM.NATIONS` de `site.js`), `pays` du stade (`FRA` = match en France), `lieu`, `ville`.
- Les stades des matchs à domicile des Bleues (24 avril et 8 mai) ne sont pas encore annoncés : il suffit de remplir `lieu` et `ville`. **Une `ville` « Clermont-Ferrand » active toute seule le dispositif « match au Michelin »** (navettes stade, ligne 102 renforcée).
- Renforts affichés selon l'heure du coup d'envoi : avant midi (matins de Coupe du monde), après 20h (retour tardif), plus la fan zone place de Jaude pour chaque match (`dispositifs`, `fan_zone`).
- « Rugby 2027 » apparaît dans la barre du haut à partir de `annonce` et jusqu'à `fin` ; le prochain match est aussi en une de l'accueil.

## Mettre à jour le réseau

`data/reseau.json` (lignes, fréquences, parcours, correspondances, véhicules) et `img/lignes/` sont fabriqués à partir des fichiers de l'assistant d'exploitation :

```
python outils/generer_reseau.py "F:/Perso/Assistant exploitation"
```

Le script lit le récap N6, les grilles d'affectation, la comparaison N5/N6, l'électrification, le planning d'ouverture et le calendrier scolaire. Il ne touche jamais aux fichiers modifiés à la main (`trafic.json`, `tarifs.json`, `agences.json`, `parkings.json`, `config.json`).

## Transport Manager (API v2)

`api/tm.js` relaie l'API v2 de Transport Manager sans exposer la clé : `/api/tm?p=lignes` (aussi `affectations`, `vehicules`, `parkings_relais`, `velos`, `stations_velo`, `depots`). Variables Vercel : `TM_API_KEY`, et `TM_API_BASE` seulement pour viser la préproduction (`https://project.transport-manager.net/api/v2`). Cache partagé de 1 à 10 minutes selon le point d'entrée (limite de l'API : 60 requêtes par minute). Sans clé, le relais répond 503 et les pages gardent leurs fichiers JSON.

## Arverne, la compagnie ferroviaire

Les trains Arverne viennent du jeu Train Empire. Tout est décrit dans `docs/arverne/CONTRAT.md` (format des données, convention de numérotation, rôle de chaque fichier).

- **Brancher les vrais horaires** : dans Vercel, *Settings > Environment Variables*, ajouter `TE_API_KEY` avec la clé API personnelle (page du compte dans Train Empire), puis redéployer. Le relais `api/arverne.js` appelle l'API, regroupe les tronçons en trains et met le résultat en cache 2 minutes. Sans clé, le site affiche les horaires de démonstration de `data/arverne/demo.json` (la page le signale).
- **Saisie dans le jeu** : champ *Classification* = gamme (`Express`, `Régio`, `Navette`), nom du train = numéro à 4 chiffres, le même sur tous les tronçons.
- **Gares** : `data/arverne/gares.json` (nom, voies, arrêt TCM de correspondance). Vérifier les noms exacts avec `/api/arverne?gares=1` une fois la clé en place.
- **Matériel et livrées** : `data/arverne/materiel.json` (nom de rame → série), images dans `img/arverne/livrees/`.

## La Cour des Miracles (espace de l'alliance)

`/cour-des-miracles/` : espace autonome (ni menu ni style du site TCM, non indexé) avec recherche de trajets entre compagnies,
gares, trains en direct et membres. Données : `api/cour.js`, qui réutilise le moteur du bot Discord (`discord-bot/src/cour.js`).
Compagnies : variables Vercel `COMPANY_n_NAME` / `COMPANY_n_KEY` / `COMPANY_n_COLOR`, comme pour `reseau-direct.html`.
Tests : `cd discord-bot && npm test`.

## Fiches horaires PDF (TCM et Arverne)

Les fiches sont de vrais PDF A4 vectoriels (texte, filets, QR codes, polices embarquées), générés par `outils/fiches_pdf.js` : il ouvre les pages du site en mode `?impression=1` dans Chromium, sans serveur ni réseau, et enregistre le PDF. Les PDF ne dépendent donc que des fichiers du dépôt.

```
npm install && npx playwright install chromium   # une seule fois
npm run fiches                 # tout : pdf/tcm/<ligne>.pdf, pdf/arverne/axe-<n>.pdf, recueil Arverne
npm run fiches -- tcm A 10     # seulement certaines lignes TCM
npm run fiches -- arverne 2    # seulement l'axe 2
```

- **TCM** (portrait) : `fiche-horaire.html` (`assets/js/pages/fiche.js`), à partir de `data/reseau.json` et `data/plans_n6.json`. Le bouton « Télécharger le PDF » de la page pointe vers `pdf/tcm/<ligne>.pdf`.
- **Sillons Arverne** : `arverne-sillons.html` (`assets/js/pages/arverne-sillons.js`, `assets/css/arverne-sillons.css`) trace le graphique horaire d'un axe (gares en ordonnée, heures en abscisse, un trait par train, heures réelles en pointillé orange) à partir de `ARV.donnees()`. `?axe=3&jour=tous` pour l'ouvrir sur un axe.
- **Filiales Arverne** : `data/arverne/filiales.json` classe les trains par standing (Dôme grande vitesse, Sancy intercités, Limagne régional, Obsidienne nuit, Forge infrastructure). Dans le jeu, mettre le nom dans le champ `filiale` du train ; sinon `ARV.filiale(c)` la déduit de l'axe puis de la gamme. Page `arverne-filiales.html` (fiches, services, grille de prix) ; sillons colorables par filiale (`?couleur=filiale`).
- **Trains de travaux** : les trains de type `i` de Train Empire (numéro `9AdD`, gamme `travaux`, filiale Forge) sortent de `/api/arverne` dans `travaux`, à part des voyageurs : visibles sur les sillons (pointillés jaunes) et la carte, **absents** des panneaux, billets, fiches et calculateur. `ARV.donnees()` en tire un avis de travaux par axe et par jour dans l'info trafic.
- **Arverne** (paysage) : `arverne-fiches.html`, à partir de `data/arverne/grille.json`, `gares.json` et `materiel.json`. Une page par sens et par relation d'un axe, trains en colonnes, gares en lignes, correspondances TCM aux gares reliées.
- **À relancer** après toute modification de la grille, du réseau ou des plans, puis commiter `pdf/` et `data/fiches_pdf.json` (liste lue par les pages pour afficher les liens). Le script échoue si une fiche déborde de sa page.

## Direction artistique « Lignes de force »

Identité du lancement du nouveau réseau, présentée sur `marque.html` :

- **La tuile** : la forme du logo (deux coins arrondis en diagonale). Classes `tuile-s`, `tuile`, `tuile-m`, `tuile-l`, `tuile-xl` ; boutons, champs, cartes et pastilles l'utilisent déjà.
- **Le Signal** : le dégradé du logo `#0096DE → #204BFE`. Classes `fond-signal`, `texte-signal` (`texte-signal-clair` sur fond sombre), `filet-signal`, `bouton-signal`.
- **Les courbes** : courbes de niveau de la chaîne des Puys (`img/motifs/courbes.svg`), en masque CSS : classe `courbes` (ou `trame`, l'ancien nom des bandeaux sombres), couleur = couleur du texte, réglages `--courbes-opacite` et `--courbes-pos`.
- **Le Volt** `#D7FF3B` : comptes à rebours et temps forts, toujours sur fond sombre (`bg-volt`, `text-volt`, `bouton-volt`).
- Logo vectoriel : `img/TCM.svg` (couleur) et `img/TCM-blanc.svg` (blanc) ; icônes d'application dans `img/icones/`.
- Images de partage (1200 × 630) : `img/partage/` (accueil et nouveau réseau, rugby, montagne, marque).
- Référencement : `sitemap.xml`, `robots.txt`, `site.webmanifest` (application installable), données structurées sur l'accueil.

## Styles

Tailwind CSS v4 (+ daisyUI pour les pages d'archives). Source : `assets/css/site.css`, fichier compilé : `dist/output.css` (déjà à jour dans le dépôt).

```
npm install
npm run css          # recompile dist/output.css
npm run css:watch    # recompile à chaque modification
```

Police : Citroën Type (`assets/fonts/`), la même que les dossiers du réseau. Icônes : Font Awesome (kit du site).

## Organisation

```
index.html, reseau.html, ligne.html…   pages
assets/css/site.css                    styles (source Tailwind)
assets/js/site.js                      en-tête, pied de page, thème, données communes
assets/js/pages/*.js                   script de chaque page
assets/fonts/                          Citroën Type (woff2)
data/                                  données du site (JSON)
img/lignes/                            pictogrammes des lignes
img/motifs/, img/rugby/, img/partage/  motif des courbes, emblème rugby, images de partage
img/TCM.svg, img/icones/               logo vectoriel et icônes d'application
img/photos/                            photos (WebP, 960 et 1920 px) — © Daimler Truck AG / EvoBus
outils/generer_reseau.py               génération de data/reseau.json
src/                                   pages d'archives et leurs scripts
```

## Plans de ligne et calculateur d'itinéraire

Source : les plans N6 publiés dans **AO Mobility Plan Studio** (tm-ao-beta.vercel.app).

- En ligne, le site les lit en direct par `/api/plans-n6` (réécriture vers le jeu dans `vercel.json`) : un plan publié dans l'outil apparaît sur le site sans redéploiement (cache de 10 min).
- `data/plans_n6.json` sert de secours (jeu injoignable, tests en local). Le mettre à jour avec `npm run plans` (`python outils/maj_plans.py`).
- `data/noms_arrets.json` : nom du jeu → nom affiché, alias, arrêts sans nom partagés par deux lignes (repérés par l'identifiant de l'arrêt dans le plan), lignes de nuit qui suivent un tracé de jour.
- Le calculateur (`itineraire.html`) construit son graphe dans le navigateur : plans N6 + temps et fréquences de `data/reseau.json`. Lignes sans plan (cars 2xx, E1, BEN2, BEN4) reliées par leurs terminus. Scolaires et TAD exclues.
- Durée estimée = attente moyenne (moitié de l'intervalle au moment du départ) + temps de parcours réparti entre les arrêts + 4 min par correspondance.
- Les fiches lignes affichent le plan complet quand il existe, sinon le schéma terminus et tronçons.

## Passages, arrêts et carte en direct

- `arret.html?a=<arrêt>` : prochains départs de toutes les lignes d'un arrêt ; `ligne.html` : prochains passages à l'arrêt choisi ; `carte.html` : tracés et véhicules sur le fond de carte de Clermont-Ferrand.
- Les passages sont **théoriques** : les départs s'enchaînent au rythme des fréquences de `reseau.json` (créneau, jour, vacances), décalés d'une valeur propre à chaque ligne. Toutes les pages donnent les mêmes heures. Pas de suivi GPS.
- `data/positions.json` : position des arrêts sur le plan du jeu (pixels), convertie autour de la gare de Clermont-Ferrand ; communes hors plan en coordonnées réelles.
- Carte : Leaflet (cdnjs) et fond CARTO / OpenStreetMap, chargés uniquement sur les pages qui ont une carte.
- Lignes scolaires : message automatique pendant les vacances, les week-ends et les jours fériés, avec la date de reprise.
- Agences : « Ouvre bientôt », « Ferme bientôt » (45 min), prochaine ouverture quand l'agence est fermée.

## Vélos en libre service

`velos.html` : les six stations (onglet `velos` de la feuille Google, sinon `data/velos.json`), disponibilité estimée une fois ouvertes, carte et tarifs (groupe vélo de `data/tarifs.json`). Les stations apparaissent aussi sur la carte en direct et sur les pages des arrêts.

Fond de carte : tuiles OpenStreetMap (gratuites, attribution obligatoire), assombries par CSS en thème nuit.
