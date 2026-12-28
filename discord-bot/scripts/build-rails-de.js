#!/usr/bin/env node
"use strict";
/* Voies ferrées principales d'Allemagne (lacunes de Natural Earth : Francfort–Fulda–Erfurt–Leipzig, etc.), depuis OpenStreetMap (ODbL).
     node scripts/build-rails-de.js            (envoie la requête à Overpass, 3 à 10 minutes)
     node scripts/build-rails-de.js export.json (lit un export Overpass `out geom` déjà téléchargé)
   Écrit data/rails-de.local.json (ignoré par Git ; src/rails.js le lit en plus de data/rails.json). */
const fs = require("fs");
const path = require("path");
const { convertir } = require("./build-rails-gb");
const MIROIRS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
/* lignes principales (usage=main) d'Allemagne et frontières proches (Pays-Bas, Suisse, Autriche, Pologne, Tchéquie) */
const REQUETE = `[out:json][timeout:600];
way["railway"="rail"]["usage"="main"][!"service"](47.2,5.8,55.1,15.1);
out geom qt;`;
const SORTIE = path.join(__dirname, "../data/rails-de.local.json");

async function telecharger() {
  let derniere = "";
  for (let essai = 0; essai < 12; essai++) {
    for (const url of MIROIRS) {
      try {
        const r = await fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "tcm-discord-bot/1.0 (voies ferrees DE)" }, body: "data=" + encodeURIComponent(REQUETE), signal: AbortSignal.timeout(700000) });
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

(async () => {
  const j = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], "utf8")) : await telecharger();
  const lignes = convertir(j);
  if (!lignes.length) throw new Error("Aucune voie reçue.");
  fs.writeFileSync(SORTIE, JSON.stringify({ _doc: "Voies ferrées principales d'Allemagne (OpenStreetMap, ODbL), simplifiées. Voir scripts/build-rails-de.js.", lignes }) + "\n");
  console.log(`${lignes.length} lignes → ${SORTIE} (${(fs.statSync(SORTIE).size / 1e6).toFixed(2)} Mo). Redémarrez le bot.`);
})().catch((e) => { console.error(e.message); process.exit(1); });
