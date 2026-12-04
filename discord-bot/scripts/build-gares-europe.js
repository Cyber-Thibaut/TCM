"use strict";
/* Génère data/gares-europe.json à partir du fichier CSV des gares européennes
   (https://github.com/KJSDR/EU-trains/blob/main/train_stations_europe.csv, tiré du jeu de données Kaggle
   « Train stations in Europe » de headsortails).
   Usage : node scripts/build-gares-europe.js chemin/train_stations_europe.csv
   Sortie : gares (clé normalisée → [[lat, lon, pays], …], gares principales d'abord) et fond (points épars
   pour dessiner l'Europe sur les cartes). */
const fs = require("fs");
const path = require("path");
const { cleGare } = require("../src/temps");

function csv(texte) {
  const lignes = [];
  let champ = "", ligne = [], q = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (q) {
      if (c === '"') { if (texte[i + 1] === '"') { champ += '"'; i++; } else q = false; }
      else champ += c;
    } else if (c === '"') q = true;
    else if (c === ",") { ligne.push(champ); champ = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texte[i + 1] === "\n") i++;
      ligne.push(champ); champ = "";
      if (ligne.length > 1) lignes.push(ligne);
      ligne = [];
    } else champ += c;
  }
  if (champ || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  return lignes;
}

const fichier = process.argv[2];
if (!fichier) { console.error("Usage : node scripts/build-gares-europe.js train_stations_europe.csv"); process.exit(1); }
const [entete, ...lignes] = csv(fs.readFileSync(fichier, "utf8"));
const col = Object.fromEntries(entete.map((n, i) => [n.trim(), i]));
const gares = {};
const grille = new Map();
let n = 0;
for (const l of lignes) {
  const lat = parseFloat(l[col.latitude]), lon = parseFloat(l[col.longitude]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
  if (l[col.is_airport] === "TRUE") continue;
  const nom = l[col.name];
  if (/gare routi[eè]re|busbahnhof|bus station|bus terminal|\bairport\b|flughafen/i.test(nom)) continue;
  const cle = cleGare(nom);
  if (!cle) continue;
  const principale = l[col.is_main_station] === "TRUE" ? 0 : l[col.parent_station_id] === "NA" ? 1 : 2;
  (gares[cle] = gares[cle] || []).push([principale, +lat.toFixed(4), +lon.toFixed(4), l[col.country]]);
  n++;
  if (l[col.is_city] === "TRUE" || l[col.is_main_station] === "TRUE" || l[col.parent_station_id] === "NA") {
    const k = Math.round(lat / 0.12) + "," + Math.round(lon / 0.12);
    if (!grille.has(k)) grille.set(k, [+lat.toFixed(2), +lon.toFixed(2)]);
  }
}
for (const k of Object.keys(gares)) {
  gares[k].sort((a, b) => a[0] - b[0]);
  /* au plus 3 candidats, un seul par pays et par rang */
  const vus = new Set();
  gares[k] = gares[k].filter((c) => { const id = c[3]; if (vus.has(id)) return false; vus.add(id); return true; }).slice(0, 3).map((c) => [c[1], c[2], c[3]]);
}
const sortie = {
  _doc: "Positions des gares européennes. gares : clé normalisée (voir temps.cleGare) → [[lat, lon, pays], …] ; fond : points épars pour dessiner l'Europe. Source : jeu de données Kaggle « Train stations in Europe » (headsortails), via KJSDR/EU-trains. Régénérer avec scripts/build-gares-europe.js.",
  gares,
  fond: [...grille.values()],
};
const cible = path.join(__dirname, "../data/gares-europe.json");
fs.writeFileSync(cible, JSON.stringify(sortie));
console.log(`${n} gares lues, ${Object.keys(gares).length} noms, ${sortie.fond.length} points de fond → ${cible} (${(fs.statSync(cible).size / 1e6).toFixed(2)} Mo)`);
