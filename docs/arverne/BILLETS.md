# Arverne — réservation de billets (fictive)

Page `billets.html` : recherche, résultats avec correspondances, classe, places, panier, paiement fictif, e-billet PDF avec QR code.
**Aucun paiement réel, aucune donnée envoyée** : panier (`arv-panier`) et commandes (`arv-commandes`) restent dans le `localStorage` du navigateur.

| Fichier | Rôle |
|---|---|
| `billets.html`, `assets/js/pages/billets.js`, `assets/css/arverne-billets.css` | interface (vues par hash : `#/`, `#/resultats`, `#/retour`, `#/options`, `#/panier`, `#/paiement`, `#/confirmation/<réf>`, `#/billets[/<réf>]`) |
| `assets/js/arverne-reservation.js` | logique sans DOM : `ARV.Resa` (recherche, prix, places, commandes) |
| `assets/js/arverne-billet-pdf.js` | `ARV.BilletPDF` : PDF (jsPDF) et QR (qrcode-generator), chargés à la demande |
| `assets/vendor/` | jsPDF 2.5.1 et qrcode-generator 1.4.4, copiés de npm (voir `LISEZMOI.md`) |
| `outils/test_reservation.js` | `node outils/test_reservation.js` : recherche, prix, correspondance, places, commande |

## Règles
- **Recherche** : moteur du calculateur (`TCM.MoteurItineraire`) sur les seules gares Arverne, sans bus ni tram ; `TCM.trainsAutour` fournit les trains (horaires réels, ou grille du jour reportée et marquée « théorique » au-delà de demain). Horizon 90 jours, correspondance max 3 h, trajets dominés retirés.
- **Prix** : `prix.seconde` / `prix.premiere` de l'API sont le prix plein du train ; un tronçon partiel paie au prorata du temps de trajet (plancher 30 %, minimum 2,50 €). Avec correspondance, on additionne les tronçons. Réductions : jeune −25 %, senior −15 %, enfant −50 %, bébé gratuit sans place.
- **Places** : plan simulé (voitures 1 à n selon la gamme, 1re puis 2de), occupation déterministe par train et par jour ; les places vendues dans ce navigateur sont retirées de la vente.
- **Billet** : numéro `<réf><voyage><A|R><voyageur>-<contrôle>`, QR texte `ARVERNE|n°|nom|type|classe|trains|FICTIF`.
