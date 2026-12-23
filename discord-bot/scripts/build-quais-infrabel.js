"use strict";
/* Complète data/quais-extra.json avec les quais des gares belges (Infrabel, données ouvertes « perronhoogten-in-stations ») :
     node scripts/build-quais-infrabel.js [export.json déjà téléchargé]
   Une ligne par quai (numéro `quai`, belge = numéro de voie) : voies = plus grand numéro de quai, quais = nombre de quais.
   Ne remplace jamais une valeur saisie à la main. Source : https://opendata.infrabel.be (licence Infrabel open data). */
const fs = require("fs");
const path = require("path");

const SORTIE = path.join(__dirname, "../data/quais-extra.json");
const URL_ = "https://opendata.infrabel.be/api/explore/v2.1/catalog/datasets/perronhoogten-in-stations/exports/json?select=longnamefrench%2Clongnamedutch%2Cquai%2Cptcarid";
const titre = (s) => String(s).toLowerCase().replace(/(^|[\s\-'/])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

(async () => {
  let lignes;
  if (process.argv[2]) lignes = JSON.parse(fs.readFileSync(process.argv[2], "utf8")); /* export déjà téléchargé */
  else {
    const r = await fetch(URL_, { headers: { "user-agent": "tcm-discord-bot/1.0" }, signal: AbortSignal.timeout(120000) });
    if (!r.ok) throw new Error("Infrabel : HTTP " + r.status);
    lignes = await r.json();
  }
  const gares = new Map();
  for (const l of lignes) {
    const k = l.ptcarid;
    if (!gares.has(k)) gares.set(k, { fr: l.longnamefrench, nl: l.longnamedutch, quais: new Set() });
    if (l.quai != null) gares.get(k).quais.add(+l.quai);
  }
  const existant = JSON.parse(fs.readFileSync(SORTIE, "utf8"));
  const out = { ...existant };
  let n = 0;
  for (const g of gares.values()) {
    if (!g.quais.size) continue;
    const val = { voies_quai: Math.max(...g.quais), quais: g.quais.size, _osm: true, _src: "infrabel" };
    for (const nom of new Set([titre(g.fr), titre(g.nl)].filter(Boolean))) {
      if (existant[nom] && !existant[nom]._osm) continue; /* saisie manuelle prioritaire */
      out[nom] = val;
    }
    n++;
  }
  fs.writeFileSync(SORTIE, JSON.stringify(out, null, 1) + "\n");
  console.log(`${n} gares belges (Infrabel) → ${SORTIE}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
