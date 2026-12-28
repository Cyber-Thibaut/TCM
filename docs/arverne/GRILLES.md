# Atelier de grilles et propositions automatiques

## L'atelier (page du site)

`arverne-atelier.html` : l'Atelier de grilles horaires Arverne (trains, cadencement, roulements, graphique, conflits, export `grille.json`). Le projet est enregistré dans le navigateur (`localStorage`) ; **Projet → Importer** charge `data/arverne/atelier-projet.json`, l'export de référence (réseau Arverne, 178 trains). Lien depuis `arverne.html`. La page est en `noindex`.

## Le script de propositions

```
npm run grilles -- infra   [options]
npm run grilles -- liaison --de GARE --a GARE [options]
npm run grilles -- api
npm run grilles -- --aide
```

Le script reprend le calcul de l'atelier (`outils/grilles/moteur.js` lit le réseau directement dans `arverne-atelier.html` : une seule source) et propose des trains avec **horaires** et **rame**. Il évite les trains voyageurs du projet (même sens, ou ligne à voie unique, marge réglable) et signale ce qu'il n'a pas pu éviter.

### `infra` : la rame d'infrastructure, un trajet différent chaque jour

```
npm run grilles -- infra --rame "INFRA 01" --fenetre 08:00-20:00 --travail 45 \
  --sortie /tmp/grille-infra.json --projet-sortie /tmp/projet-infra.json
```

Chaque jour de la semaine reçoit une tournée : un aller `9AdD` (impair) de la gare d'attache jusqu'aux lignes à inspecter, avec `--travail` minutes au bout de chaque ligne, et un retour `9AdD+1` (pair). Les lignes du projet sont réparties pour tenir dans la fenêtre ; une ligne traversée en chemin compte comme inspectée. Options utiles : `--jours LMMJV--` (jours de service), `--chantiers "Clermont-Nevers;Alès"` (limiter les lignes), `--base`, `--vmax`, `--prefixe`. Filiale `forge`, gamme `travaux` (jamais sur les panneaux voyageurs).

### `liaison` : une relation cadencée et les rames nécessaires

```
npm run grilles -- liaison --de Clermont-Ferrand --a Nevers --gamme regio --serie regiolis \
  --premier 06:30 --dernier 20:30 --cadence 120
```

Génère les allers-retours, numérote en GADD (impair au départ de Clermont), chaîne les rames comme l'atelier (temps de retournement de la gamme) et indique combien de rames il faut.

### Sorties

- `--sortie FICHIER` : grille au format `grille.json` / `demo.json` (§5 de `CONTRAT.md`, trains de travaux dans `travaux`), à charger dans l'atelier (**Import**) ou à copier vers `data/arverne/grille.json`.
- `--projet-sortie FICHIER` : le projet de l'atelier augmenté des trains proposés (série `infra` ajoutée), à importer comme projet.
- `--json` : affiche la grille en JSON au lieu du tableau.

## API Train Empire

[Documentation](https://train-empire.com/api/doc/) (v1.2.4). Le script lit la clé dans la variable d'environnement **`TE_API_KEY`** (jamais dans un fichier du dépôt) ; sans clé, ou avec `--hors-ligne`, il travaille sur le projet seul et le dit. Appels : `getCompanyEngines` (engin « Infra » possédé et quantité, rames nécessaires pour une liaison), `getTrajects` (rames et numéros déjà pris dans le jeu : le script choisit une rame libre et d'autres numéros, et prévient si la rame demandée est déjà affectée), `getCompanyStations` (gares sans départ de la compagnie). Chaque appel qui échoue est signalé dans « À vérifier » sans bloquer les autres. `npm run grilles -- api` affiche ce que l'API renvoie.

Les propositions ne sont pas écrites dans le jeu : l'API est en lecture seule. Il reste à saisir les trains dans Train Empire (`name` = numéro, `service` = gamme, rame choisie).

## Tests

`node outils/test_proposer.js` (hors ligne, API simulée).
