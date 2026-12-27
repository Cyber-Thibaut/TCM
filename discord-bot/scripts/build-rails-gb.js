#!/usr/bin/env node
"use strict";
/* Voies ferrées du Royaume-Uni et du tunnel sous la Manche (absents de Natural Earth), depuis OpenStreetMap (ODbL),
   pour que les trains de Londres roulent sur de vraies voies sur les cartes.
     node scripts/build-rails-gb.js            (envoie la requête à Overpass, 1 à 3 minutes)
     node scripts/build-rails-gb.js export.json (lit un export Overpass `out geom` déjà téléchargé)
   Écrit data/rails-gb.local.json (ignoré par Git ; src/rails.js le lit en plus de data/rails.json). */
const fs = require("fs");
const path = require("path");

const MIROIRS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
/* Grande-Bretagne (lignes principales et secondaires) + côte nord de la France jusqu'à Lille (raccord avec le réseau existant) */
const REQUETE = `[out:json][timeout:300];
(
  way["railway"="rail"]["usage"~"^(main|branch)$"][!"service"](49.9,-6.5,55.9,1.9);
  way["railway"="rail"]["usage"~"^(main|branch)$"][!"service"](50.5,1.5,51.3,3.2);
);
out geom qt;`;
const EPS = 0.003;
const SORTIE = path.join(__dirname, "../data/rails-gb.local.json");

function dp(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const pile = [[0, pts.length - 1]];
  while (pile.length) {
    const [a, b] = pile.pop();
    let dmax = 0, im = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > dmax) { dmax = d; im = i; }
    }
    if (dmax > eps && im > 0) { keep[im] = 1; pile.push([a, im], [im, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/* export Overpass (json, out geom) → [[lat×1000, lon×1000, …], …] */
function convertir(j) {
  const lignes = [];
  for (const e of j.elements || []) {
    if (e.type !== "way" || !e.geometry || e.geometry.length < 2) continue;
    const s = dp(e.geometry.map((p) => [p.lon, p.lat]), EPS);
    if (s.length < 2) continue;
    const flat = [];
    for (const [x, y] of s) flat.push(Math.round(y * 1000), Math.round(x * 1000));
    lignes.push(flat);
  }
  return lignes;
}

async function telecharger() {
  let derniere = "";
  for (let essai = 0; essai < 12; essai++) {
    for (const url of MIROIRS) {
      try {
        const r = await fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "tcm-discord-bot/1.0 (voies ferrees GB)" }, body: "data=" + encodeURIComponent(REQUETE), signal: AbortSignal.timeout(400000) });
        const txt = await r.text();
        if (r.ok && txt.startsWith("{")) return JSON.parse(txt);
        derniere = `${url} → HTTP ${r.status}`;
      } catch (e) {
        derniere = `${url} → ${e.cause ? e.cause.code || e.cause.message : e.message}`;
      }
    }
    console.log(`  … ${derniere}, essai ${essai + 1}`);
    await new Promise((r) => setTimeout(r, 15000));
  }
  throw new Error("Overpass injoignable : " + derniere);
}

if (require.main === module) {
  (async () => {
    const j = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], "utf8")) : await telecharger();
    const lignes = convertir(j);
    if (!lignes.length) throw new Error("Aucune voie reçue.");
    fs.writeFileSync(SORTIE, JSON.stringify({ _doc: "Voies ferrées du Royaume-Uni et du tunnel sous la Manche (OpenStreetMap, ODbL), simplifiées. Voir scripts/build-rails-gb.js.", lignes }) + "\n");
    console.log(`${lignes.length} lignes → ${SORTIE} (${(fs.statSync(SORTIE).size / 1e6).toFixed(2)} Mo). Redémarrez le bot.`);
  })().catch((e) => { console.error(e.message); process.exit(1); });
}
module.exports = { convertir, dp };
