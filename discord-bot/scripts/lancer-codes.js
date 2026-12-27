"use strict";
/* Tout-en-un : envoie à Overpass les requêtes de data/overpass-codes/*-codes.overpassql (générées par scripts/overpass-codes.js)
   puis remplit data/codes-nationaux.local.json (scripts/build-codes-nationaux.js).
     node scripts/lancer-codes.js [--refaire]
   Exports CSV gardés dans exports-osm/codes/ (relance sans retélécharger ceux qui existent ; --refaire pour tout refaire). */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const MIROIRS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
const refaire = process.argv.includes("--refaire");
const requetes = path.join(__dirname, "../data/overpass-codes");
const dossier = path.join(__dirname, "../exports-osm/codes");
fs.mkdirSync(dossier, { recursive: true });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const morts = new Set();

async function envoyer(requete) {
  let derniere = "";
  for (let essai = 0; essai < 30; essai++) {
    for (const url of MIROIRS.filter((u) => !morts.has(u))) {
      try {
        const r = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "tcm-discord-bot/1.0 (codes de gares)" },
          body: "data=" + encodeURIComponent(requete),
          signal: AbortSignal.timeout(300000),
        });
        const txt = await r.text();
        if (r.ok && txt.startsWith("@lat")) return txt;
        derniere = `${url} → HTTP ${r.status}${r.status === 429 ? " (limite de débit)" : ""}`;
      } catch (e) {
        derniere = `${url} → ${e.cause ? e.cause.code || e.cause.message : e.message}`;
        if (e.cause && /ENOTFOUND|ECONNREFUSED/.test(String(e.cause.code))) morts.add(url);
      }
    }
    if (essai % 5 === 4) console.log(`  … ${derniere}, essai ${essai + 1}`);
    await pause((/limite de débit/.test(derniere) ? Math.min(120, 20 * (essai + 1)) : 4) * 1000);
  }
  throw new Error("Overpass injoignable : " + derniere);
}

(async () => {
  const sorties = [];
  for (const f of fs.readdirSync(requetes).filter((x) => x.endsWith("-codes.overpassql")).sort()) {
    const sortie = path.join(dossier, f.replace(/\.overpassql$/, ".csv"));
    sorties.push(sortie);
    if (!refaire && fs.existsSync(sortie)) { console.log(f + " : déjà téléchargé"); continue; }
    console.log(f + " : envoi…");
    fs.writeFileSync(sortie, await envoyer(fs.readFileSync(path.join(requetes, f), "utf8")));
    await pause(5000);
  }
  spawnSync(process.execPath, [path.join(__dirname, "build-codes-nationaux.js"), ...sorties], { stdio: "inherit" });
})().catch((e) => { console.error(e.message); process.exit(1); });
