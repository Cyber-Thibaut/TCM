#!/usr/bin/env node
/* Ajoute les codes AITA (IATA) d'OpenStreetMap (tag `iata` des gares) : data/iata-osm.json
     node scripts/build-iata-osm.js export-overpass.json
   Export = résultat JSON d'Overpass pour  nwr["railway"~"^(station|halt)$"]["iata"];out tags center;
   Rapprochement par code UIC (uic_ref, ou ref:FR:uic8 sans la clé) puis par nom (name, name:fr/en/de/nl, parties de « A - B »).
   Données © contributeurs OpenStreetMap, licence ODbL. */
const fs = require("fs");
const path = require("path");
const { cleGare } = require("../src/temps");

/* codes d'aéroports voisins portés par ces gares : pas des codes de gare */
const AEROPORTS = new Set(["CTA", "REG", "CAG", "FCO", "FIR"]);

const src = process.argv[2];
if (!src) { console.error("Usage : node scripts/build-iata-osm.js export-overpass.json"); process.exit(1); }
const els = JSON.parse(fs.readFileSync(src, "utf8")).elements || [];
const uic = {}, noms = {};
let n = 0;
for (const e of els) {
  const t = e.tags || {};
  const code = String(t.iata || "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) continue;
  n++;
  const u = String(t.uic_ref || "").replace(/\D/g, "") || String(t["ref:FR:uic8"] || "").replace(/\D/g, "").slice(0, 7);
  if (u.length >= 6) uic[u] = code;
  const liste = new Set();
  for (const k of ["name", "name:fr", "name:en", "name:de", "name:nl", "short_name"]) if (t[k]) { liste.add(t[k]); for (const p of t[k].split(/\s+-\s+|\//)) liste.add(p); }
  /* variantes d'écriture : Hauptbahnhof → Hbf / HB, « International » final retiré */
  for (const nom of [...liste]) { liste.add(nom.replace(/hauptbahnhof/i, "Hbf")); liste.add(nom.replace(/hauptbahnhof/i, "HB")); liste.add(nom.replace(/\s+international$/i, "")); }
  for (const nom of liste) { const c = cleGare(nom); if (c && c.length > 2) noms[c] = noms[c] || code; }
}
const aeroports = [...AEROPORTS].filter((c) => Object.values(uic).includes(c) || Object.values(noms).includes(c));
fs.writeFileSync(path.join(__dirname, "../data/iata-osm.json"), JSON.stringify({ _doc: "Codes AITA/IATA des gares d'après OpenStreetMap (tag iata), © contributeurs OpenStreetMap, ODbL. aeroports = codes d'aéroports voisins, pas des codes de gare. Régénérer avec scripts/build-iata-osm.js.", aeroports, uic, noms }) + "\n");
console.log(n, "gares OSM →", Object.keys(uic).length, "par UIC,", Object.keys(noms).length, "par nom");
