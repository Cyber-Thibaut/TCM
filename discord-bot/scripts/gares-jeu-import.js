"use strict";
/* node scripts/gares-jeu-import.js gares.json export-overpass.csv [autre.csv …]
   → data/gares-jeu.json (positions OpenStreetMap des gares du jeu) + rapport. Les entrées marquées "manuel" sont conservées. */
const fs = require("fs");
const path = require("path");
const { rapprocher, lireCsv } = require("../src/gares-jeu");
const args = process.argv.slice(2);
const accepter = args.includes("--approx");
const [jeu, ...csv] = args.filter((a) => a !== "--approx");
if (!jeu || !csv.length) { console.error("usage : node scripts/gares-jeu-import.js gares.json export.csv [...] [--approx]"); process.exit(1); }
const sortie = path.join(__dirname, "../data/gares-jeu.json");
const ancien = fs.existsSync(sortie) ? JSON.parse(fs.readFileSync(sortie, "utf8")).gares || {} : {};
/* un fichier nommé FR-1.csv, DE2.csv, DE-restes.csv… est rattaché à son pays (sinon : deviné d'après la position) */
const lignes = csv.flatMap((f) => lireCsv(fs.readFileSync(f, "utf8"), (/^([A-Z]{2})(?:[-_]?\d+|[-_]restes)?\.[a-z]+$/.exec(path.basename(f)) || [])[1] || null));
const r = rapprocher(JSON.parse(fs.readFileSync(jeu, "utf8")), lignes, ancien, { approx: accepter });
const total = { ...ancien, ...r.gares };
fs.writeFileSync(sortie, JSON.stringify({ _doc: "Positions des gares du jeu (clé = temps.cleGare du nom). [lat, lon, source, uic]. Source : osm (scripts/gares-jeu-import.js) ou manuel (conservé aux mises à jour).", gares: total }, null, 0) + "\n");
/* gares encore sans position OSM, au format de l'export du jeu → scripts/gares-jeu-requete.js */
const restes = {};
for (const a of r.restes) (restes[a.g] = restes[a.g] || []).push({ name: a.nom });
fs.writeFileSync(path.join(__dirname, "../data/gares-jeu-restes.json"), JSON.stringify(restes));
console.log(`${lignes.length} lignes OSM · ${Object.keys(r.gares).length} gares rapprochées · ${r.absentes.length} sans correspondance`);
if (r.approx.length) console.log("\nRapprochements approximatifs (--approx pour les écrire ; sinon à ajouter à la main avec la source « manuel ») :\n  " + r.approx.join("\n  "));
if (r.absentes.length) console.log("\nSans correspondance OSM :\n  " + r.absentes.join(", "));
