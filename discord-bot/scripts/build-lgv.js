"use strict";
/* Construit data/lgv.json : les lignes à grande vitesse d'Europe (OpenStreetMap, railway=rail + highspeed=yes), simplifiées
   (Douglas-Peucker 0,003°) dans le même format que rails.json :
     node scripts/build-lgv.js [FR DE IT …]      (tous les pays par défaut ; export Overpass déjà téléchargé : --depuis dossier)
   Données © contributeurs OpenStreetMap (ODbL). Le serveur Overpass répond parfois 503 : le script réessaie. */
const fs = require("fs");
const path = require("path");

const PAYS = ["FR", "DE", "IT", "ES", "BE", "NL", "CH", "AT", "GB", "LU", "PT"];
const args = process.argv.slice(2);
const depuis = args.includes("--depuis") ? args[args.indexOf("--depuis") + 1] : null;
const pays = args.filter((a) => /^[A-Z]{2}$/.test(a));
const EPS = 0.003;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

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

async function telecharger(iso) {
  const q = `[out:json][timeout:240];area["ISO3166-1"="${iso}"]["admin_level"="2"]->.z;way(area.z)[railway=rail][highspeed=yes];out geom qt;`;
  for (let essai = 0; essai < 40; essai++) {
    try {
      const r = await fetch("https://overpass-api.de/api/interpreter", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "tcm-discord-bot/1.0 (lignes a grande vitesse)", accept: "application/json" },
        body: "data=" + encodeURIComponent(q),
        signal: AbortSignal.timeout(300000),
      });
      const txt = await r.text();
      if (r.ok && txt.trim().startsWith("{")) return txt;
      if (r.status === 429) await pause(30000);
    } catch { /* réessai */ }
    await pause(4000);
  }
  throw new Error("Overpass injoignable pour " + iso);
}

(async () => {
  const lignes = [];
  let points = 0;
  for (const iso of pays.length ? pays : PAYS) {
    const f = depuis ? path.join(depuis, iso + ".json") : null;
    let txt;
    if (f && fs.existsSync(f)) txt = fs.readFileSync(f, "utf8");
    else {
      console.log(iso + " : téléchargement…");
      txt = await telecharger(iso);
      if (depuis) { fs.mkdirSync(depuis, { recursive: true }); fs.writeFileSync(f, txt); }
    }
    let n = 0;
    for (const e of JSON.parse(txt).elements || []) {
      if (!e.geometry || e.geometry.length < 2) continue;
      if (/^(abandoned|disused|razed|proposed|construction)$/.test((e.tags || {}).railway || "")) continue;
      const s = dp(e.geometry.map((g) => [g.lon, g.lat]), EPS);
      const flat = [];
      for (const [x, y] of s) flat.push(Math.round(y * 1000), Math.round(x * 1000)); /* lat, lon */
      lignes.push(flat);
      points += s.length; n++;
    }
    console.log(`${iso} : ${n} tronçons`);
    await pause(3000);
  }
  const out = path.join(__dirname, "../data/lgv.json");
  fs.writeFileSync(out, JSON.stringify({ _doc: "Lignes à grande vitesse d'Europe (OpenStreetMap, highspeed=yes, © contributeurs OpenStreetMap, ODbL), simplifiées. lignes : [[lat×1000, lon×1000, …], …]. Voir scripts/build-lgv.js.", lignes }));
  console.log(`${lignes.length} tronçons, ${points} points → ${out} (${(fs.statSync(out).size / 1e6).toFixed(2)} Mo)`);
})().catch((e) => { console.error(e.message); process.exit(1); });
