# Calculateur d'itinéraire : trains Arverne + bus/tram TCM

| Fichier | Rôle |
|---|---|
| `assets/js/itineraire-moteur.js` | moteur pur (sans DOM) : `TCM.MoteurItineraire({ I, freq, gares, trains, idGare, desservi })` |
| `assets/js/itineraire-arverne.js` | assemble les données : `TCM.environnementItineraire()`, `TCM.frequencesDirect()` |
| `assets/js/pages/itineraire.js` | formulaire et affichage (train en Basalte, bus/tram en bleu TCM) |
| `outils/test_itineraire.js` | `node outils/test_itineraire.js` : trajets types vérifiés sans navigateur |

## Calcul
- Recherche « au plus tôt » dépendante du temps (Dijkstra sur l'heure d'arrivée à chaque arrêt ou gare).
- **Bus/tram** : attente moyenne = moitié de l'intervalle en vigueur *à l'heure où l'on monte* (un trajet qui finit le soir
  prend les fréquences du soir). Intervalles en direct par `/api/tm?p=lignes` (Transport Manager) à moins de 7 jours
  d'aujourd'hui, sinon `reseau.json`.
- **Trains** : départs réels de chaque gare triés (balayage façon CSA), heures réelles (`heureDepartReelle`…), arrêts où
  `ARV.desservi(c, a)` est faux ignorés. Correspondance **train ↔ train** = `ARV.correspondanceMin(gare)`.
- **Gare ↔ arrêt TCM** : liaison à pied de `correspondanceMin` minutes vers l'arrêt nommé dans le champ `tcm` de
  `data/arverne/gares.json`. Une gare sans `tcm` n'est joignable qu'en train.
- Avant le premier train, les étapes bus/tram sont recalées pour arriver juste à temps (pas d'attente sur le quai).
- Propositions : le plus tôt, les 3 trains suivants, variantes sans une ligne de bus, tout bus (pour comparer), moins
  de correspondances ; les propositions dominées (partir plus tôt pour arriver plus tard) sont retirées.
- Le flux couvre aujourd'hui et demain ; au-delà, la grille du jour 0 est reportée et marquée « horaires théoriques ».
- L'événement `arverne:incidents` relance le calcul avec les nouvelles heures.
- Aucun nom de gare n'est écrit en dur : les exemples de la page et les tests sont tirés des horaires (`env.exemplesTrain()`).
