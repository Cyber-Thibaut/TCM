#!/usr/bin/env node
/* Diagnostic du réseau de voies : où le chemin Paris → Londres se coupe-t-il ?
   Usage : node scripts/diag-rails.js            (étapes Paris Nord → Lille → Calais → tunnel → Ashford → Londres) */
const fs = require("fs"), path = require("path");
const rails = require("../src/rails");
const ETAPES = [
  ["Paris Nord", [48.8809, 2.3553]],
  ["Lille-Europe", [50.6395, 3.0757]],
  ["Calais-Fréthun", [50.9337, 1.815]],
  ["Ashford Intl", [51.1437, 0.8763]],
  ["Ebbsfleet Intl", [51.4425, 0.321]],
  ["London St Pancras", [51.532, -0.1263]],
];
for (const f of ["rails-gb.json", "rails-gb.local.json"]) {
  const p = path.join(__dirname, "../data", f);
  console.log(f, fs.existsSync(p) ? (fs.statSync(p).size / 1e6).toFixed(2) + " Mo" : "absent");
}
console.log("réseau disponible :", rails.disponible());
console.log("\nAccroche des gares au réseau :");
for (const [n, p] of ETAPES) { const s = rails.accrocher(p[0], p[1]); console.log(" ", n.padEnd(20), s ? s.d.toFixed(1) + " km" : "NON ACCROCHÉE (> 15 km ou composante trop petite)"); }
console.log("\nTronçons (classique / grande vitesse) :");
for (let i = 1; i < ETAPES.length; i++) {
  const [na, a] = ETAPES[i - 1], [nb, b] = ETAPES[i];
  const d = rails.km(a[0], a[1], b[0], b[1]);
  for (const gv of [false, true]) {
    const c = rails.chemin(a, b, { grandeVitesse: gv });
    console.log(`  ${na} → ${nb} [${gv ? "GV" : "classique"}] : ` + (c ? `OK ${rails.longueur(c).toFixed(0)} km (droite ${d.toFixed(0)} km, ${c.length} points)` : `AUCUN CHEMIN (droite ${d.toFixed(0)} km)`));
  }
}
