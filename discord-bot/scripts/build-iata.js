#!/usr/bin/env node
/* Génère data/iata.json : codes AITA (IATA) des gares, d'après Wikidata (propriété P238, gares ferroviaires).
     node scripts/build-iata.js [export.json]   (export = réponse JSON déjà téléchargée de la requête SPARQL)
   Pour chaque gare : code UIC (P722) → code ; et nom normalisé (libellés fr/en/de/nl/it/es) → code.
   Wikidata : données CC0. Les deux index sont utilisés par src/iata.js. */
const fs = require("fs");
const path = require("path");
const { cleGare } = require("../src/temps");

const SPARQL = `SELECT ?code ?uic ?l WHERE {
  ?s wdt:P238 ?code .
  ?s wdt:P31/wdt:P279* wd:Q55488 .
  OPTIONAL { ?s wdt:P722 ?uic }
  OPTIONAL { ?s rdfs:label ?l FILTER(LANG(?l) IN ("fr","en","de","nl","it","es")) }
}`;
const URL_ = "https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(SPARQL);

(async () => {
  let j;
  if (process.argv[2]) j = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  else {
    const r = await fetch(URL_, { headers: { "user-agent": "tcm-discord-bot/1.0", accept: "application/sparql-results+json" }, signal: AbortSignal.timeout(120000) });
    if (!r.ok) throw new Error("Wikidata : HTTP " + r.status);
    j = await r.json();
  }
  const uic = {}, noms = {};
  for (const b of j.results.bindings) {
    const code = b.code.value.toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) continue;
    if (b.uic) uic[String(b.uic.value).replace(/\D/g, "")] = code;
    if (b.l) noms[cleGare(b.l.value)] = noms[cleGare(b.l.value)] || code;
  }
  fs.writeFileSync(path.join(__dirname, "../data/iata.json"), JSON.stringify({ _doc: "Codes AITA/IATA des gares (Wikidata P238, CC0). uic : code UIC → code ; noms : nom normalisé (temps.cleGare) → code. Régénérer avec scripts/build-iata.js.", uic, noms }) + "\n");
  console.log(Object.keys(uic).length, "codes par UIC,", Object.keys(noms).length, "par nom");
})().catch((e) => { console.error(e.message); process.exit(1); });
