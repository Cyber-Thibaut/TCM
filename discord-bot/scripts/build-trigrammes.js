#!/usr/bin/env node
/* Génère data/trigrammes-sncf.json : trigramme SNCF (3 lettres, code interne, pas un code AITA) des gares de voyageurs,
   d'après le jeu « Gares de voyageurs » de SNCF Gares & Connexions (open data, licence ouverte) :
     node scripts/build-trigrammes.js [export.json]
   Index par code UIC (7 premiers chiffres, comme data/gares-jeu.json) et par nom normalisé. */
const fs = require("fs");
const path = require("path");
const { cleGare } = require("../src/temps");

const URL_ = "https://ressources.data.sncf.com/api/explore/v2.1/catalog/datasets/gares-de-voyageurs/exports/json";
(async () => {
  let j;
  if (process.argv[2]) j = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  else {
    const r = await fetch(URL_, { headers: { "user-agent": "tcm-discord-bot/1.0" }, signal: AbortSignal.timeout(120000) });
    if (!r.ok) throw new Error("SNCF open data : HTTP " + r.status);
    j = await r.json();
  }
  const uic = {}, noms = {};
  for (const g of j) {
    const t = String(g.libellecourt || "").trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(t)) continue;
    for (const u of String(g.codes_uic || "").split(/[;,]/)) { const d = u.replace(/\D/g, ""); if (d.length >= 7) uic[d.slice(0, 7)] = uic[d.slice(0, 7)] || t; }
    const c = cleGare(g.nom || "");
    if (c) noms[c] = noms[c] || t;
  }
  fs.writeFileSync(path.join(__dirname, "../data/trigrammes-sncf.json"), JSON.stringify({ _doc: "Trigrammes SNCF des gares de voyageurs (code interne SNCF, pas un code AITA). Source : open data SNCF Gares & Connexions « Gares de voyageurs ». Régénérer avec scripts/build-trigrammes.js.", uic, noms }) + "\n");
  console.log(Object.keys(uic).length, "trigrammes par UIC,", Object.keys(noms).length, "par nom");
})().catch((e) => { console.error(e.message); process.exit(1); });
