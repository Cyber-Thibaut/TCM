"use strict";
/* Tout-en-un : génère les requêtes Overpass des quais, les envoie à l'API, puis remplit data/quais-extra.json.
     node scripts/lancer-quais.js <requêtes de positions>.overpassql …
   Ex. (dans le dépôt TCM) : node scripts/lancer-quais.js ../data/arverne/overpass/*.overpassql
   Les exports bruts sont gardés dans exports-osm/ (relance sans retélécharger ceux qui existent déjà : --refaire pour tout refaire).
   Les serveurs Overpass limitent le débit : le script patiente et réessaie (429/504), un pays après l'autre. */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const MIROIRS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
const args = process.argv.slice(2);
const refaire = args.includes("--refaire");
const fichiers = args.filter((a) => !a.startsWith("--"));
if (!fichiers.length) { console.error("usage : node scripts/lancer-quais.js fichier.overpassql …"); process.exit(1); }

const dossier = path.join(__dirname, "../exports-osm");
const requetes = path.join(dossier, "requetes");
fs.mkdirSync(requetes, { recursive: true });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const morts = new Set(); /* miroirs injoignables (DNS ou pare-feu) : abandonnés pour la suite */
async function envoyer(requete) {
  let derniere = "";
  for (let essai = 0; essai < 30; essai++) {
    for (const url of MIROIRS.filter((u) => !morts.has(u))) {
      try {
        const r = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "tcm-discord-bot/1.0 (quais des gares)", accept: "application/json" },
          body: "data=" + encodeURIComponent(requete),
          signal: AbortSignal.timeout(300000),
        });
        const txt = await r.text();
        if (r.ok && txt.trim().startsWith("{")) return txt;
        derniere = `${url} → HTTP ${r.status}${txt.includes("rate_limited") || r.status === 429 ? " (limite de débit)" : ""}`;
      } catch (e) {
        derniere = `${url} → ${e.cause ? e.cause.code || e.cause.message : e.message}`;
        if (e.cause && /ENOTFOUND|ECONNREFUSED/.test(String(e.cause.code))) morts.add(url);
      }
    }
    const attente = /limite de débit/.test(derniere) ? Math.min(120, 20 * (essai + 1)) : 4; /* 503 de connexion : on réessaie vite */
    if (essai % 5 === 4) console.log(`  … ${derniere}, essai ${essai + 1}`);
    await pause(attente * 1000);
  }
  throw new Error("Overpass injoignable : " + derniere);
}

(async () => {
  spawnSync(process.execPath, [path.join(__dirname, "overpass-quais.js"), ...fichiers, "--out", requetes], { stdio: "inherit" });
  const exports_ = [];
  for (const f of fs.readdirSync(requetes).filter((x) => x.endsWith("-quais.overpassql")).sort()) {
    const sortie = path.join(dossier, f.replace(/\.overpassql$/, ".json"));
    exports_.push(sortie);
    if (!refaire && fs.existsSync(sortie)) { console.log(f + " : déjà téléchargé"); continue; }
    console.log(f + " : envoi…");
    fs.writeFileSync(sortie, await envoyer(fs.readFileSync(path.join(requetes, f), "utf8")));
    await pause(5000);
  }
  spawnSync(process.execPath, [path.join(__dirname, "build-quais-osm.js"), ...exports_], { stdio: "inherit" });
})().catch((e) => { console.error(e.message); process.exit(1); });
