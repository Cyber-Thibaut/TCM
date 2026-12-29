# Bibliothèques tierces servies par le site

Copiées telles quelles depuis npm (pas de CDN : le billet PDF doit pouvoir se générer même si un CDN est bloqué).

| Fichier | Paquet | Licence | Utilisé par |
|---|---|---|---|
| `jspdf-2.5.1.umd.min.js` | [jspdf](https://github.com/parallax/jsPDF) 2.5.1 (`dist/jspdf.umd.min.js`, commentaire de source map retiré) | MIT | `assets/js/arverne-billet-pdf.js`, chargé à la demande |
| `qrcode-generator-1.4.4.js` | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 1.4.4 (`qrcode.js`) | MIT | billets Arverne (QR à l'écran et dans le PDF) |

| fontawesome/ | @fortawesome/fontawesome-free 6 | OFL 1.1 (icônes), MIT (code) | toutes les pages (icônes `fa-solid`, `fa-regular`, `fa-brands`) |
