"use strict";
/* Génère data/arverne/voies-ne.json : tracé le long des voies (Natural Earth, discord-bot/data/rails.json) pour les
   paires de gares voisines de la grille Arverne qui n'ont pas encore de tracé OpenStreetMap (data/arverne/voies.json).
   Même format que voies.json (« Gare A|Gare B » → [[lat, lon], …]) ; la carte du site s'en sert en complément, les
   tracés OSM restant prioritaires.
     node discord-bot/scripts/build-voies-site.js */
const fs = require("fs");
const path = require("path");
const rails = require("../src/rails");

const RACINE = path.join(__dirname, "../..");
const lire = (f) => JSON.parse(fs.readFileSync(path.join(RACINE, f), "utf8"));
const cle = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[\s\-–—']+/g, " ").trim();

const gares = lire("data/arverne/gares.json").gares;
const index = {};
for (const [k, v] of Object.entries(gares)) index[cle(k)] = { cle: k, ...v };
const osm = lire("data/arverne/voies.json").voies || {};

const paires = new Set();
for (const f of ["data/arverne/grille.json", "data/arverne/demo.json"]) {
  let j;
  try { j = lire(f); } catch { continue; }
  for (const c of j.circulations || []) {
    const a = c.arrets || [];
    for (let i = 1; i < a.length; i++) paires.add(a[i - 1].gare + "\u0000" + a[i].gare);
  }
}

const voies = {};
let ignorees = 0, sansCoords = 0, echecs = 0;
for (const p of paires) {
  const [na, nb] = p.split("\u0000");
  const ga = index[cle(na)] || { cle: na }, gb = index[cle(nb)] || { cle: nb };
  const k = ga.cle + "|" + gb.cle, inv = gb.cle + "|" + ga.cle;
  if (k === inv || osm[k] || osm[inv] || voies[k] || voies[inv]) { ignorees++; continue; }
  if (ga.lat == null || gb.lat == null) { sansCoords++; continue; }
  const c = rails.chemin([ga.lat, ga.lon], [gb.lat, gb.lon]);
  if (!c) { echecs++; continue; }
  voies[k] = c.map(([la, lo]) => [Math.round(la * 1e4) / 1e4, Math.round(lo * 1e4) / 1e4]);
}
const sortie = path.join(RACINE, "data/arverne/voies-ne.json");
fs.writeFileSync(sortie, JSON.stringify({ _doc: "Tracés le long des voies ferrées entre gares voisines, complément de voies.json pour les paires sans tracé OpenStreetMap. Source : Natural Earth « Railroads » (domaine public), généralisée (~1 km). Généré par discord-bot/scripts/build-voies-site.js.", voies }, null, 0) + "\n");
console.log(`${Object.keys(voies).length} tracés ajoutés · ${ignorees} paires déjà couvertes par OSM · ${sansCoords} sans coordonnées · ${echecs} sans chemin → ${sortie}`);
