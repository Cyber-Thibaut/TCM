"use strict";
/* node scripts/gares-jeu-requete.js gares.json dossier [gares-par-requete=60]
   → un fichier .overpassql par pays et par lot, à coller dans https://overpass-turbo.eu/ (une requête à la fois). */
const fs = require("fs");
const path = require("path");
const { requetes } = require("../src/gares-jeu");
const [jeu, dossier, lot] = process.argv.slice(2);
if (!jeu || !dossier) { console.error("usage : node scripts/gares-jeu-requete.js gares.json dossier [lot]"); process.exit(1); }
fs.mkdirSync(dossier, { recursive: true });
for (const r of requetes(JSON.parse(fs.readFileSync(jeu, "utf8")), +lot || 60)) {
  fs.writeFileSync(path.join(dossier, r.fichier), r.texte + "\n");
  console.log(`${r.fichier} : ${r.nb} gares, ${r.texte.length} octets`);
}
