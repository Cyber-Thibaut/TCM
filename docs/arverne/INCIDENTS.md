# Arverne — incidents

Fil « incidents ». Complète `docs/arverne/CONTRAT.md` (§5 : les incidents sont appliqués côté navigateur).

## Fichiers

| Fichier | Rôle |
|---|---|
| `data/arverne/incidents.json` | incidents publiés, vus par tout le monde |
| `assets/js/arverne-incidents.js` | `ARV.appliquerIncidents()`, `ARV.incidents()`, `ARV.etatReseau()`, simulateur `ARV.simulation` |
| `arverne-trafic.html` + `assets/js/pages/arverne-trafic.js` | info trafic rail et console du simulateur |
| `assets/js/site.js` (`TCM.etatArverne`) | état Arverne dans la barre du haut et le menu mobile, encart sur `trafic.html` |

**Pour qu'une page affiche les incidents**, charger le moteur après la bibliothèque :

```html
<script src="/assets/js/arverne.js" defer></script>
<script src="/assets/js/arverne-incidents.js" defer></script>
```

`ARV.donnees()` l'appelle alors tout seul. Le script affiche aussi un bandeau « Simulation · n incidents »
en bas à gauche quand une simulation tourne (à couper avec `<body data-arv-sans-bandeau>`, par exemple
sur un écran de quai). Il émet `arverne:incidents` sur `window` à chaque changement de simulation, y
compris depuis un autre onglet : rechargez alors avec `ARV.donnees({ recharger: true })`.

## Format d'un incident

```json
{
  "id": "inc-2026-12-12-travaux-issoire",
  "titre": "Travaux entre Issoire et Arvant : cars de substitution",
  "detail": "Texte voyageur complet.",
  "cause": "travaux",
  "gravite": "travaux",
  "debut": "2026-12-12T09:30",
  "fin": "2026-12-12T16:30",
  "axes": [3, 4],
  "gares": ["Issoire", "Arvant"],
  "substitution": "Cars de substitution entre Issoire et Arvant.",
  "conseil": "Consultez les horaires avant de partir.",
  "effets": [
    { "type": "axe", "axes": [3, 4], "entre": ["Issoire", "Arvant"], "mode": "suppression", "substitution": true }
  ]
}
```

- `gravite` : `interruption`, `perturbation`, `travaux`, `information` (mêmes clés et couleurs que l'info trafic TCM).
- `cause` : `materiel`, `meteo`, `travaux`, `social`, `securite`, `infrastructure`, `accident`, `voyageur`, `exploitation`, `information`.
- `debut` / `fin` : `AAAA-MM-JJ` (journée entière) ou `AAAA-MM-JJTHH:mm`, heure de Paris. L'incident est affiché d'ici à `fin`, « à venir » avant `debut`.
- `axes`, `gares` : périmètre affiché ; `axes` sert aussi de ciblage par défaut des effets qui ne nomment pas de train.

### Effets

Ciblage (tous facultatifs, combinés) : `trains` (numéro `"1101"` ou id `"1101-0"`), `axes`, `gammes`, `sens`,
`gare` (le train doit la desservir), `proportion` (0 à 1, tirage stable par train), `debut`/`fin` propres à l'effet.
Un train ciblé par numéro doit rouler pendant l'incident ; un train ciblé par id est toujours visé.

| `type` | Paramètres | Résultat |
|---|---|---|
| `retard` | `minutes`, `gare` facultative | retard à partir de cette gare (incluse) |
| `suppression` | `gare` facultative | train supprimé, ou supprimé à partir de la gare (terminus partiel) |
| `terminus` | `gare` | terminus avancé, arrêts suivants supprimés |
| `origine` | `gare` | origine reportée, arrêts précédents supprimés |
| `arret_supprime` | `gares` | gares non desservies |
| `voie` | `gare`, `voie` | changement de voie (`voie` et `voieInitiale` sur l'arrêt) |
| `axe` | `entre: [A, B]`, `mode` `suppression` ou `ralentissement`, `minutes`, `substitution` | coupure de tronçon (train limité, car de substitution) ou marche ralentie |

`message` sur un effet remplace le texte généré pour les trains.

## Ce que reçoit chaque circulation

En plus du contrat : `etat` (`prevu`, `retard`, `partiel`, `supprime`), `retard` (minutes au dernier arrêt desservi),
`message` (texte unique), `messages` (`[{ incident, cause, texte, simulation }]`), `incidents` (ids), `cause` (libellé),
`origineReelle` / `terminusReel` si le parcours est raccourci, `simulation: true` si un incident simulé la touche.
Chaque arrêt : `supprime`, `retard`, `voie` / `voieInitiale`, `substitution: "car"`. `ARV.desservi(c, arret)`
dit si un arrêt est réellement desservi (à utiliser dans le calculateur).

## Simulateur

`ARV.simulation` : `SCENARIOS` (panne de matériel, intempéries, travaux, mouvement social, bagage abandonné,
heurt et accident, panne de signalisation, malaise voyageur, changement de voie), `generer(cle, circulations, params)`,
`impact(incident, circulations)`, `journee("hiver" | "noire" | "hasard", circulations)`, `ajouter`, `retirer`, `vider`,
`exporter(incident)` (JSON prêt à coller dans `incidents.json`). Les scénarios s'appuient sur les vrais horaires :
trains en route, rotation suivante de la même rame (12 min de retournement), trains présents en gare pendant un
bouclage, voies de `gares.json`. La simulation est stockée dans le navigateur (`localStorage`, clé `arv-simulation`) :
elle ne concerne que l'appareil qui la lance.
