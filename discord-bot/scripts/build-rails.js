"use strict";
/* Construit data/rails.json (voies ferrées d'Europe) à partir de Natural Earth « Railroads » (domaine public) :
     node scripts/build-rails.js [fichier ou URL .geojson]
   Par défaut : https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_railroads.geojson
   Les lignes sont filtrées sur l'Europe puis simplifiées (Douglas-Peucker, 0,003°) et stockées en entiers (° × 1000). */
const fs = require("fs");
const path = require("path");

const SRC = process.argv[2] || "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_railroads.geojson";
const BBOX = { lonMin: -11, lonMax: 32, latMin: 34, latMax: 61 };
const EPS = 0.003;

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

(async () => {
  const txt = /^https?:/.test(SRC) ? await (await fetch(SRC)).text() : fs.readFileSync(SRC, "utf8");
  const j = JSON.parse(txt);
  const lignes = [];
  let points = 0;
  for (const f of j.features) {
    const g = f.geometry;
    if (!g) continue;
    for (const l of g.type === "MultiLineString" ? g.coordinates : g.type === "LineString" ? [g.coordinates] : []) {
      if (!l.some(([x, y]) => x >= BBOX.lonMin && x <= BBOX.lonMax && y >= BBOX.latMin && y <= BBOX.latMax)) continue;
      const s = dp(l, EPS);
      if (s.length < 2) continue;
      const flat = [];
      for (const [x, y] of s) flat.push(Math.round(y * 1000), Math.round(x * 1000)); /* lat, lon */
      lignes.push(flat);
      points += s.length;
    }
  }
  const out = path.join(__dirname, "../data/rails.json");
  fs.writeFileSync(out, JSON.stringify({ _doc: "Voies ferrées d'Europe (Natural Earth, domaine public), simplifiées. lignes : [[lat×1000, lon×1000, …], …]. Voir scripts/build-rails.js.", lignes }));
  console.log(`${lignes.length} lignes, ${points} points → ${out} (${(fs.statSync(out).size / 1e6).toFixed(2)} Mo)`);
})();
