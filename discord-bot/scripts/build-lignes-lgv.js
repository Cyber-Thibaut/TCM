#!/usr/bin/env node
/* Construit data/lignes-lgv.json à partir de l'export « lines.csv » du jeu (Depart;Arrivee;Distance;…;Commentaire;…).
   Pour chaque paire de gares : distance par la LGV (commentaire « (Par LGV) ») et par la ligne classique.
   Usage : node scripts/build-lignes-lgv.js lines.csv */
const fs = require("fs");
const path = require("path");
const { cleGare } = require("../src/temps");

const src = process.argv[2];
if (!src) { console.error("Usage : node scripts/build-lignes-lgv.js lines.csv"); process.exit(1); }
const lignes = fs.readFileSync(src, "utf8").split(/\r?\n/).slice(1).filter(Boolean);
const paires = {};
for (const l of lignes) {
  const [dep, arr, dist, , , com] = l.split(";");
  const km = parseInt(dist, 10);
  if (!dep || !arr || !km) continue;
  const k = [cleGare(dep), cleGare(arr)].sort().join("|");
  const e = (paires[k] = paires[k] || {});
  if (/\(Par LGV\)/i.test(com || "")) e.lgv = Math.min(e.lgv || Infinity, km);
  else if (!/LGV/i.test(com || "")) e.classique = Math.min(e.classique || Infinity, km);
}
/* on ne garde que les paires desservies par une LGV */
const out = Object.fromEntries(Object.entries(paires).filter(([, e]) => e.lgv));
fs.writeFileSync(path.join(__dirname, "../data/lignes-lgv.json"), JSON.stringify({ _source: "lines.csv du jeu : « (Par LGV) » = distance par la LGV, sinon ligne classique", paires: out }) + "\n");
console.log(Object.keys(out).length, "paires avec LGV,", Object.values(out).filter((e) => e.classique).length, "avec aussi une ligne classique");
