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
const tri = lire("trigrammes-sncf.json") || {};
/* codes nationaux : fichier du dépôt, complété (et surchargé) par le fichier local écrit par scripts/lancer-codes.js, ignoré par Git */
const natDepot = lire("codes-nationaux.json") || {};
const natLocal = lire("codes-nationaux.local.json") || {};
const nat = { uic: { ...(natDepot.uic || {}), ...(natLocal.uic || {}) }, noms: { ...(natDepot.noms || {}), ...(natLocal.noms || {}) } };
const osm = lire("iata-osm.json") || {};
const aeroports = new Set(osm.aeroports || []);
const extra = lire("iata-extra.json") || {};
const parExtra = Object.fromEntries(Object.entries(extra).filter(([k]) => k[0] !== "_").map(([k, v]) => [cleGare(k), String(v).toUpperCase()]));
const jeu = (lire("gares-jeu.json") || {}).gares || {};

/* Cherche dans une source (index par UIC puis par nom) */
function chercher(k, j, uic, noms) {
  if (j && j[3] && uic[j[3]]) return uic[j[3]];
  return noms[k] || null;
}

/* → { code, source, aeroport?, autre? } ou null. Ordre : saisie manuelle, OpenStreetMap, Wikidata ;
   `autre` = code différent donné par l'autre source (désaccord à signaler). */
/* noms du jeu qui désignent une gare écrite autrement dans OpenStreetMap */
const ALIAS = { "bale cff sncf": "basel sbb", "berlin hbf lehrter": "berlin hbf" };
function code(nom) {
  const k0 = cleGare(nom);
  const k = ALIAS[k0] || k0;
  if (parExtra[k]) return { code: parExtra[k], source: "manuel", aeroport: aeroports.has(parExtra[k]) };
  const j = jeu[k0];
  const o = chercher(k, j, osm.uic || {}, osm.noms || {});
  const w = chercher(k, j, parUic, parNom);
  const c = o || w;
  if (!c) return null;
  const r = { code: c, source: o ? "OpenStreetMap" : "Wikidata", aeroport: aeroports.has(c) };
  if (o && w && o !== w) r.autre = { code: w, source: "Wikidata" };
  return r;
}

/* Trigramme SNCF (code interne à 3 lettres, pas un code AITA) ; noms du jeu écrits autrement par la SNCF */
const ALIAS_TRI = { "paris nord": "paris gare du nord" };
function trigramme(nom) {
  const k0 = cleGare(nom), k = ALIAS_TRI[k0] || k0;
  const j = jeu[k0];
  return (j && j[3] && (tri.uic || {})[j[3]]) || (tri.noms || {})[k] || null;
}

/* Code national d'une gare étrangère (OpenStreetMap : DS100, NS, Infrabel, CRS…) → { code, pays } ou null */
function codeNational(nom) {
  const k0 = cleGare(nom), j = jeu[k0];
  const v = (j && j[3] && (nat.uic || {})[j[3]]) || (nat.noms || {})[ALIAS[k0] || k0];
  return v ? { code: v[0], pays: v[1] } : null;
}

/* Gares dont le code commence par / contient le texte (ex. recherche inverse « XPG ») */
function parCode(texte) {
  const c = String(texte || "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(c)) return [];
  const out = [];
  for (const [u, v] of Object.entries({ ...parUic, ...(osm.uic || {}) })) if (v === c) for (const [k, g] of Object.entries(jeu)) if (g[3] === u && !out.includes(k)) out.push(k);
  for (const [k, v] of Object.entries({ ...parNom, ...(osm.noms || {}), ...parExtra })) if (v === c && !out.includes(k)) out.push(k);
  return out;
}

const nombre = () => new Set([...Object.values(parUic), ...Object.values(parNom), ...Object.values(parExtra), ...Object.values(osm.uic || {}), ...Object.values(osm.noms || {})]).size;
/* recherche inverse d'un trigramme → clés de gares du jeu */
function parTrigramme(texte) {
  const c = String(texte || "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(c)) return [];
  const out = [];
  for (const [u, v] of Object.entries(tri.uic || {})) if (v === c) for (const [k, g] of Object.entries(jeu)) if (g[3] === u && !out.includes(k)) out.push(k);
  const inverse = Object.fromEntries(Object.entries(ALIAS_TRI).map(([a, b]) => [b, a]));
  for (const [k, v] of Object.entries(tri.noms || {})) { const n = inverse[k] || k; if (v === c && !out.includes(n)) out.push(n); }
  return out;
}

module.exports = { code, trigramme, codeNational, parTrigramme, parCode, nombre };
