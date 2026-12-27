"use strict";
/* Code AITA (IATA) des gares : data/iata.json, généré par scripts/build-iata.js (Wikidata, propriété P238).
   Recherche par code UIC de la gare du jeu (data/gares-jeu.json) puis par nom normalisé. */
const fs = require("fs");
const path = require("path");
const { cleGare } = require("./temps");

function lire(f) { try { return JSON.parse(fs.readFileSync(path.join(__dirname, "../data", f), "utf8")); } catch { return null; } }
const iata = lire("iata.json") || {};
const parUic = iata.uic || {};
const parNom = { ...(iata.noms || {}) };
/* codes saisis à la main (data/iata-extra.json : nom de gare → code), prioritaires */
const extra = lire("iata-extra.json") || {};
const parExtra = Object.fromEntries(Object.entries(extra).filter(([k]) => k[0] !== "_").map(([k, v]) => [cleGare(k), String(v).toUpperCase()]));
const jeu = (lire("gares-jeu.json") || {}).gares || {};

/* → { code, source } ou null */
function code(nom) {
  const k = cleGare(nom);
  if (parExtra[k]) return { code: parExtra[k], via: "manuel" };
  const j = jeu[k];
  if (j && j[3] && parUic[j[3]]) return { code: parUic[j[3]], via: "uic" };
  if (parNom[k]) return { code: parNom[k], via: "nom" };
  return null;
}

/* Gares dont le code commence par / contient le texte (ex. recherche inverse « XPG ») */
function parCode(texte) {
  const c = String(texte || "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(c)) return [];
  const out = [];
  for (const [u, v] of Object.entries(parUic)) if (v === c) for (const [k, g] of Object.entries(jeu)) if (g[3] === u) out.push(k);
  for (const [k, v] of Object.entries({ ...parNom, ...parExtra })) if (v === c && !out.includes(k)) out.push(k);
  return out;
}

const nombre = () => new Set([...Object.values(parUic), ...Object.values(parNom), ...Object.values(parExtra)]).size;
module.exports = { code, parCode, nombre };
