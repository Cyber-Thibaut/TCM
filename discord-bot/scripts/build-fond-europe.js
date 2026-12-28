"use strict";
/* Fabrique data/fond-europe.json (côtes, frontières, fleuves, lacs, noms de pays) à partir de Natural Earth 1:50m (domaine public).
   Usage : node scripts/build-fond-europe.js <dossier avec les .geojson ne_50m_*>
   Sources : https://github.com/nvkelso/natural-earth-vector/tree/master/geojson */
const fs = require("fs");
const path = require("path");
const dir = process.argv[2] || ".";
const B = [33, 62, -13, 32]; /* lat min, lat max, lon min, lon max */
const lire = (n) => JSON.parse(fs.readFileSync(path.join(dir, n), "utf8")).features;
const r2 = (n) => Math.round(n * 100) / 100;
const dans = (l) => l.some(([lo, la]) => la >= B[0] && la <= B[1] && lo >= B[2] && lo <= B[3]);
const dp = (p, e) => {
  if (p.length < 3) return p;
  const [a, b] = [p[0], p[p.length - 1]];
  let m = 0, k = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const dx = b[0] - a[0], dy = b[1] - a[1], n = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((p[i][0] - a[0]) * dx + (p[i][1] - a[1]) * dy) / n));
    const d = Math.hypot(p[i][0] - a[0] - t * dx, p[i][1] - a[1] - t * dy);
    if (d > m) { m = d; k = i; }
  }
  return m > e ? dp(p.slice(0, k + 1), e).slice(0, -1).concat(dp(p.slice(k), e)) : [a, b];
};
const sortie = (l, e = 0.012) => dp(l, e).map(([lo, la]) => [r2(la), r2(lo)]).flat();
const lignes = (f) => (f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.type === "MultiLineString" ? f.geometry.coordinates : []);
const anneaux = (f) => (f.geometry.type === "Polygon" ? f.geometry.coordinates : f.geometry.type === "MultiPolygon" ? f.geometry.coordinates.flat() : []);
const out = { terre: [], lacs: [], fleuves: [], pays: [], noms: [], regions: [] };
for (const f of lire("ne_50m_land.geojson")) for (const a of anneaux(f)) if (dans(a)) out.terre.push(sortie(a));
for (const f of lire("ne_50m_lakes.geojson")) for (const a of anneaux(f)) if (dans(a) && a.length > 8) out.lacs.push(sortie(a, 0.01));
for (const f of lire("ne_50m_rivers_lake_centerlines.geojson")) for (const l of lignes(f)) if (dans(l) && l.length > 4) out.fleuves.push(sortie(l, 0.01));
for (const f of lire("ne_50m_admin_0_countries.geojson")) {
  const p = f.properties || {};
  for (const a of anneaux(f)) if (dans(a)) out.pays.push(sortie(a));
  const la = p.LABEL_Y, lo = p.LABEL_X;
  if (la >= B[0] && la <= B[1] && lo >= B[2] && lo <= B[3]) out.noms.push([p.NAME_FR || p.NAME, r2(la), r2(lo)]);
}
/* Subdivisions (régions françaises et italiennes, Länder, cantons, provinces…) : Natural Earth 1:10m, facultatif */
if (fs.existsSync(path.join(dir, "ne_10m_admin_1_states_provinces.geojson"))) {
  const PAYS = new Set(["FR", "DE", "CH", "IT", "BE", "NL", "LU", "AT", "ES", "GB", "CZ", "PL", "DK", "PT", "SI", "HR", "HU"]);
  const groupes = new Map();
  for (const f of lire("ne_10m_admin_1_states_provinces.geojson")) {
    const p = f.properties || {};
    if (!PAYS.has(p.iso_a2)) continue;
    const nom = (["FR", "IT", "ES", "GB"].includes(p.iso_a2) && p.region) || p.name_fr || p.name;
    const cle = p.iso_a2 + "|" + nom;
    if (!groupes.has(cle)) groupes.set(cle, { nom, pays: p.iso_a2, anneaux: [] });
    for (const a of anneaux(f)) if (dans(a)) groupes.get(cle).anneaux.push(sortie(a, 0.02));
  }
  out.regions = [...groupes.values()].filter((g) => g.anneaux.length);
}
fs.writeFileSync(path.join(__dirname, "../data/fond-europe.json"), JSON.stringify(out));
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])), fs.statSync(path.join(__dirname, "../data/fond-europe.json")).size, "octets");
