# Arverne — DA « vitrine voyageurs »

Complète `DA-REGULATION.md` (console de l'Alliance) et `CONTRAT.md` §1. Mêmes jetons, densité plus aérée.

- Brut de basalte, précis comme un quai : fond calcaire pour lire, bandeaux basalte pour la marque et le direct.
- Lave réservée à l'action, à la voie, à l'alerte, au rail ; `#204BFE` aux correspondances TCM.
- Chaîne des Puys en filet vectoriel d'un pixel (hero) ; tuile TCM sur les grands cadres, version réduite sur les voies.
- Filiales : sigle encadré + libellé, jamais d'aplat. Noms exacts : Arverne, Sancy, Arverne Dôme, Limagne, Obsidienne, Pariou ; Forge = infrastructure, hors panneaux voyageurs.
- Mouvement : split-flap 260 ms sur l'heure, courbe `cubic-bezier(.2,.8,.2,1)`, coupé avec `prefers-reduced-motion` et à l'impression.

Fichiers : `assets/css/arverne-vitrine.css`, `arverne.html` (hero), `assets/js/pages/arverne.js` (tableau, recherche, filiales).
La recherche ouvre `billets.html?de=&a=&h=#/resultats` (pré-remplissage lu dans `billets.js`, réservation fictive via `ARV.Resa`).

Reste à habiller : `arverne-gare.html`, `arverne-train.html`, `arverne-sillons.html`, `billets.html`, `arverne-filiales.html`.

## Pages intérieures (`assets/css/arverne-pages.css`, `<body class="vit-page">`)
Gare, fiche train, sillons, billets, filiales et fiches horaires : en-tête sans diagonales, chaîne des Puys en filet et rail lave, voies encadrées en tuile réduite, billet calcaire avec talon, trait de sillon actif en lave qui se dessine en 500 ms, filiales par sigle encadré. Afficheur plein écran (`vit-ecran` : états sans couleur nouvelle, plus de clignotement) et info trafic inclus.

## Pages par région (arverne-regions.html)

DA validée le 29/12/2026. Une seule page, deux vues : la liste des régions, puis `?r=<cle>` pour une région.
- `data/arverne/regions.json` regroupe les axes en régions (Auvergne 1 à 8, Paris – Lyon 9, Lyon Perrache 11 à 17, Alpes et Italie 10/18/19, Suisse et Allemagne 90 à 95/97/98, Londres 96).
- **En service** = le train figure dans le flux du jeu (`ARV.donnees()`). **Prévu** = il n'est que dans la grille publiée (`data/arverne/grille.json`). Aucun statut n'est saisi à la main : une région passe d'elle-même de « prévue » à « en service ».
- Axe d'un train : champ `axe`, sinon 85xx = 9, GAADD = chiffres 2 et 3, GADD = chiffre 2, G0xxx = dépannage (ignoré).
- Styles : `assets/css/arverne-regions.css` (palette du contrat, pas de lave en petit texte, états lisibles par la forme).
