# Arverne — contrat de données commun

Arverne est la compagnie ferroviaire de TCM (siège à Clermont-Ferrand), exploitée dans le jeu
[Train Empire](https://train-empire.com/api/doc/), époque VI. Ce document fixe ce que tous les
chantiers Arverne partagent : d'où viennent les données, leur forme, les noms de fichiers et qui
possède quoi. **Une modification de ce contrat se décide dans le fil « socle », pas en passant.**

## 1. Identité

- **Nom** : Arverne (signature « par TCM » quand le contexte l'exige).
- **DA « Basalte »** : basalte `#1E2229`, lave `#C8461C`, pierre `#8A8F98`, calcaire `#E9E6E1`.
  Le bleu TCM `#204BFE` est réservé à ce qui relève du réseau urbain (correspondances bus/tram).
  Titres en Archivo élargi (`font-stretch: 118%`, graisse 800, capitales), texte en Citroën Type,
  horaires en chiffres tabulaires. La tuile TCM (deux coins arrondis en diagonale) reste la forme de base.
- Jetons CSS : `--color-basalte`, `--color-lave`, `--color-pierre`, `--color-calcaire` et utilitaires
  `arv-*` dans `assets/css/site.css` (section « Arverne »). Ne pas inventer d'autres couleurs de marque.

## 2. Convention des trains (saisie dans le jeu)

| Champ Train Empire | Contenu | Exemple |
|---|---|---|
| `service` | gamme : `Express`, `Régio`, `Navette` ou `Nuit` | `Express` |
| `name` | numéro à 4 chiffres, identique sur **tous les tronçons** d'un même train | `1101` |

Numéro `GADD` : **G** gamme (1 Express, 2 Régio, 3 Navette, 4 Nuit) · **A** axe (1 Paris par Nevers, 2 Lyon / St-Étienne, 3 Brioude–Cévennes, 4 Cantal–Aubrac, 5 Riom–St-Germain des Fossés, 6 Ussel–Limousin, 7 Volvic–Laqueuille–Brive, 8 Issoire) · **DD** course, **impaire au
départ de Clermont, paire vers Clermont**.

**Nouvelles régions (GAADD)** : les lignes créées hors du réseau de Clermont par l'atelier MyTCM ont un numéro à **5 chiffres** : **G** gamme · **AA** axe à deux chiffres (**10 à 99**, un par ligne) · **DD** course. Les numéros de dépannage `G0nnn` (second chiffre 0) n'ont pas d'axe. Les axes 10 à 99 sont décrits dans `data/arverne/axes.json` (`{"axes": {"10": {"nom", "region", "gares"}}}`, généré par MyTCM à la publication) : `ARV.chargerAxes()` les ajoute à `ARV.AXES`, hors Clermont (`ARV.HORS_CLERMONT`).

**Trains qui traversent Clermont** (Paris → Aurillac, Lyon → Bordeaux…) : l'axe est celui de la branche
qui n'est ni Paris ni Lyon, la parité se lit depuis Clermont (impair quand le train quitte Clermont
vers cette branche), et les courses **90 à 99** leur sont réservées. Exemples : Paris → Aurillac `1491`,
Aurillac → Paris `1492`, Lyon → Bordeaux par Ussel et Limoges `1691`.

**Trains hors Clermont** (TGV Euroduplex Paris Gare de Lyon – Lyon Part-Dieu, filiale Arverne Dôme) :
numéros **85xx**, hors convention GADD. Le relais les laisse avec `axe` et `sens` nuls ; le site leur donne l'**axe 9 « Paris – Lyon »** (`convertir()` dans `assets/js/arverne.js`), ce qui les range sur le graphique des sillons, l'info trafic et la fiche train. Ils figurent aussi sur les panneaux et le calculateur, mais pas dans les fiches horaires PDF (axes de Clermont).

La gamme **Nuit** (classification `Nuit` dans le jeu) existe pour que les services de nuit
(équipements nocturnes) ne soient facturés que sur ces trains.

## 3. Ce que l'API Train Empire donne (constaté le 2 décembre 2026)

- Clé personnelle, **jamais côté navigateur** : variable d'environnement Vercel `TE_API_KEY`.
- `getTrajects` : départs de la compagnie de maintenant à demain. Un enregistrement = un **tronçon**
  (`from` → `to`, `departure`, `arrival`, `intermediate` = gares sans heure, ou `direct`).
  Chaque tronçon a son propre horaire : on reconstruit un train en regroupant par `name` + `day`.
- `day` 0 = aujourd'hui, 1 = demain : un même `innerID` revient pour chaque jour.
- `arrivalR` (arrivée estimée) vaut `null` quand le train ne roule pas.
- Pas de voie, pas de quai : la voie est attribuée par nous (`data/arverne/gares.json`, clé `voies`).
- `filiale` : nom de la filiale (voir `data/arverne/filiales.json` : Arverne Dôme, Sancy, Limagne, Obsidienne, Forge). `type` `v` voyageurs, `f` fret, `i` infra : seuls les `v` vont dans `circulations` ; les `i` vont dans `travaux` (même format, gamme `travaux`, numéro 9AdD), jamais dans les panneaux ni la billetterie. Le fret est ignoré.

## 4. Sources et fichiers

| Fichier | Rôle | Propriétaire |
|---|---|---|
| `api/arverne.js` | relais Vercel : appelle l'API avec la clé, regroupe les tronçons, met en cache 2 min | socle |
| `data/arverne/demo.json` | mêmes données au même format, utilisées sans clé ou si l'API tombe | socle |
| `data/arverne/gares.json` | gares : nom affiché, code, ville, arrêt TCM de correspondance, voies | socle (les autres fils peuvent ajouter des gares) |
| `data/arverne/materiel.json` | séries de matériel (engin Train Empire, places, vitesse, livrée Arverne) et correspondance nom de rame → série ; images `img/arverne/livrees/<série>.png` | socle (le fil grilles propose les séries) |
| `data/arverne/filiales.json` | filiales par standing : noms reconnus, couleurs, services, grille de prix | socle |
| `data/arverne/incidents.json` | incidents publiés ou simulés | fil incidents |
| `data/arverne/grille.json` | grille horaire proposée, même format que `demo.json` | fil grilles |
| `assets/js/arverne.js` | bibliothèque navigateur `ARV` (lecture, heures, départs, arrivées) | socle |
| `assets/js/arverne-incidents.js` | `ARV.appliquerIncidents()` et simulateur | fil incidents |
| `arverne.html` | accueil de la compagnie | socle |
| `arverne-gare.html`, `arverne-train.html`, `arverne-ecran.html` | panneaux départs/arrivées, fiche train, affichage quai plein écran | fil panneaux |
| `arverne-fiches.html`, `assets/js/pages/arverne-fiches.js`, `assets/css/arverne-fiches.css` | fiches horaires par axe (A4 paysage), aperçu et téléchargement ; mode PDF `?impression=1` | fil fiches |
| `outils/fiches_pdf.js`, `pdf/arverne/`, `pdf/tcm/`, `data/fiches_pdf.json` | build des PDF (`npm run fiches`) et index des fichiers générés | fil fiches |
| `billets.html`, `assets/js/arverne-reservation.js`, `assets/js/arverne-billet-pdf.js` | réservation fictive et e-billet PDF (voir `BILLETS.md`) | fil billets |
| `arverne-carte.html`, `assets/js/pages/arverne-carte.js`, `assets/css/arverne-carte.css` | carte des trains en circulation (position estimée par `ARV.position`, coordonnées `lat`/`lon` de `gares.json`) | fil carte |
| `data/arverne/voies.json`, `outils/maj_voies.py`, `.github/workflows/maj-voies.yml` | tracés de voie ferrée entre gares voisines (OSM) ; la carte y place les trains, ligne droite si absent. Générer : `python outils/maj_voies.py` ou l'action GitHub « Tracés de voie ferrée Arverne » | fil carte |
| `arverne-atelier.html`, `data/arverne/atelier-projet.json` | Atelier de grilles horaires (page autonome, données dans le navigateur) et export du projet de référence | fil grilles |
| `outils/proposer_grille.js`, `outils/grilles/`, `docs/arverne/GRILLES.md` | script de propositions (rame d'infrastructure, liaisons cadencées) : moteur de l'atelier + API Train Empire | fil grilles |
| `itineraire.html`, `assets/js/pages/itineraire.js`, graphe dans `site.js` | calcul trains + bus/tram | fil itinéraire |

## 5. Format `GET /api/arverne` (et `data/arverne/demo.json`)

```json
{
  "genere": "2026-12-02T12:30:00+01:00",
  "source": "train-empire",            // ou "demo"
  "date": "2026-12-02",                 // date de Paris du jour 0
  "circulations": [
    {
      "id": "1101-0",                   // numero-jour, unique
      "numero": "1101",
      "nom": "1101",                    // champ name brut
      "gamme": "express",               // express | regio | navette | nuit | autre
      "axe": 1,                         // 2e chiffre, null si numéro hors convention
      "sens": "depuis_clermont",        // depuis_clermont | vers_clermont | null
      "jour": 0,
      "materiel": "Ma première rame",
      "prix": { "premiere": 30.0, "seconde": 24.0 },
      "en_circulation": false,
      "retard": null,                   // minutes à l'arrivée, d'après arrivalR ; null si inconnu
      "arrets": [
        { "gare": "Clermont-Ferrand", "arrivee": null,    "depart": "13:00" },
        { "gare": "Paris Gare de Lyon", "arrivee": null,    "depart": "16:07" },
        { "gare": "Paris Nord",       "arrivee": "16:24", "depart": null }
      ]
    }
  ]
}
```

- Heures `HH:mm`, heure de Paris, relatives au `jour` de la circulation ; une heure plus petite
  que la précédente signifie le lendemain (passage de minuit). `ARV` convertit tout en `Date`.
- Une gare dont on ne connaît pas l'heure (gare `intermediate` sans tronçon propre) garde
  `arrivee`/`depart` à `null` et porte `"estime": true` si `ARV` a interpolé une heure.
- Les incidents n'apparaissent **pas** dans ce flux : ils sont appliqués côté navigateur par
  `ARV.appliquerIncidents()`, qui ajoute à chaque circulation `etat` (`prevu`, `retard`, `supprime`,
  `partiel`), `retard`, `message` et, par arrêt, `supprime: true`.

## 6. Bibliothèque `ARV` (assets/js/arverne.js)

```js
await ARV.donnees()                 // flux complet, incidents appliqués, heures converties en Date
await ARV.departs(gare, { depuis, n }) // [{ circulation, arret, heure, voie }] triés
await ARV.arrivees(gare, { depuis, n })
await ARV.circulation(id)           // une circulation
ARV.gare(nom)                       // fiche de data/arverne/gares.json (ou { nom })
ARV.GAMMES                          // libellés, couleurs, pictos des gammes
ARV.libelle(c)                      // « Express 1101 »
ARV.materiel(c)                     // série de la rame (data/arverne/materiel.json) ou { nom: c.materiel }
```

Chaque arrêt converti porte `heureArrivee` et `heureDepart` (`Date` ou `null`), plus
`heureArriveeReelle`/`heureDepartReelle` une fois le retard appliqué.

## 7. Navigation

Les pages Arverne **n'affichent pas le menu TCM** : elles placent `<div id="entete-arverne"></div>` et `<div id="pied-arverne"></div>` (et non `#entete-site` / `#pied-site`), injectés par `assets/js/arverne.js`. L'en-tête porte un lien de retour vers le réseau TCM. Les entrées du menu sont dans `ARV.MENU`.

## Flux indisponible : repli sur la grille publiée

Quand `/api/arverne` répond une erreur (clé `TE_API_KEY` absente ou API du jeu en panne), `ARV.flux()` utilise `data/arverne/grille.json` (source `"grille"`, horaires théoriques du jour selon les jours de circulation) et seulement à défaut `data/arverne/demo.json` (source `"demo"`). Toute page teste `ARV.horsLigne(D)` et affiche `ARV.libelleSource(D)`. Les noms des axes absents d'`axes.json` viennent de `noms_axes` dans `data/arverne/regions.json`.
