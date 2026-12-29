# Arverne — DA « régulation »

Fil « refonte du site Arverne ». Complète `CONTRAT.md` §1 (identité) sans la modifier : aucune couleur nouvelle.

## Intention
- Console de régulation : basalte profond, filets d'un pixel, règles graduées, repères d'axe.
- Palette contractuelle seule : basalte, lave, pierre, calcaire ; `#204BFE` réservé aux correspondances TCM.
- La lave ne marque que l'action, le retard, le sillon d'un train perturbé et son halo.
- Sombre pour le direct (carte, départs), calcaire pour lire et imprimer (fiche train, billet).
- Titres Archivo élargi (118 %, 800, capitales) ; heures, voies, retards et PK en chiffres tabulaires étroits.
- La tuile TCM encadre les grands blocs (fiche) ; en petit (voie, pastille, marqueur) elle est réduite.
- Mouvement : split-flap 260 ms, UI 180 ms, tracé du sillon 800 ms, courbe `cubic-bezier(.2,.8,.2,1)`.
- Densité forte, pas de cartes décoratives, pas de flou, pas de dégradé.

## Jetons
`assets/css/arverne-regulation.css` : `--reg-basalte|lave|pierre|calcaire|tcm`, surfaces `--reg-s0..s2`,
filets `--reg-filet`, `--reg-filet-fort`, règle `--reg-graduation`, états `--reg-ok|retard|partiel|supprime`,
mouvement `--reg-ease`, `--reg-t-ui|flap|trace`, géométrie `--reg-tuile`, `--reg-tuile-s`.

## Composants (appliqués à `reseau-direct.html`)
En-tête de régulation (onglets soulignés), KPI télémétrique (règle graduée), filtres, ligne de départ
(heure tabulaire, voie encadrée, état en masque : retard plein, partiel pointillé, supprimé barré), fiche train
calcaire avec règle graduée, sillon actif (calcaire, lave + halo seulement si incident), barre de graduation
de la carte, split-flap sur les compteurs.

## Plan d'intégration (reste à faire, page par page)
1. `arverne-gare.html`, `arverne-ecran.html` : reprendre `.rd-ligne` (heure, voie, état) pour les panneaux.
2. `arverne-train.html`, `arverne-sillons.html` : fiche calcaire et sillon actif.
3. `billets.html` : surface calcaire pour billet et panier, voie encadrée.
4. `arverne.html` : en-tête et départs en direct.
À chaque étape : ne pas toucher à `ARV`, `ARV.appliquerIncidents()`, `ARV.Resa`, `TCM.MoteurItineraire` ;
lancer `node outils/test_reservation.js` et `node outils/test_itineraire.js`.
