"use strict";
const fs = require("fs");
const path = require("path");
const config = require("./config");
const te = require("./te");
const { cleGare, parseHeure } = require("./temps");

const gares = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/gares.json"), "utf8"));
const demo = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/demo.json"), "utf8"));

const COMPAGNIE_DEMO = { id: "arverne", nom: "Arverne", cle: "", url: null, couleur: "#C8461C" };

/* Circulation du contrat → circulation avec heures absolues (minutes depuis minuit du jour 0). */
function normaliser(c, compagnie) {
  let prec = c.jour * 1440 - 1;
  const arrets = [];
  for (const a of c.arrets || []) {
    let arr = parseHeure(a.arrivee), dep = parseHeure(a.depart);
    const mettre = (m) => {
      if (m == null) return null;
      let x = Math.floor(prec / 1440) * 1440 + (m % 1440);
      if (x < prec) x += 1440;
      prec = x;
      return x;
    };
    arr = mettre(arr);
    dep = mettre(dep);
    arrets.push({ gare: a.gare, cle: cleGare(a.gare), arr, dep });
  }
  return { ...c, compagnie, arrets };
}

/* Gares → nom d'affichage, voie par axe */
function fiche(nom) {
  const k = cleGare(nom);
  for (const [n, g] of Object.entries(gares.gares)) if (cleGare(n) === k || cleGare(g.nom || "") === k) return { ...g, nom: g.nom || n };
  return { nom };
}
function voie(gare, circ) {
  const f = fiche(gare);
  if (!f.voies) return null;
  return f.voies[String(circ.axe)] || f.voies["*"] || null;
}
function correspondanceMin(cle) {
  for (const [n, g] of Object.entries(gares.gares)) if (cleGare(n) === cle && g.correspondance_min) return g.correspondance_min;
  return gares.correspondance_min || 6;
}

let cache = null;

/* → { genere, circulations, compagnies: [{...compagnie, ok, erreur, n}] } */
async function charger(force = false) {
  if (!force && cache && Date.now() - cache.t < config.cacheMs) return cache.val;
  const liste = config.compagnies.length ? config.compagnies : config.demo ? [COMPAGNIE_DEMO] : [];
  const resultats = await Promise.all(
    liste.map(async (co) => {
      try {
        const brut = config.compagnies.length ? await te.lire(co) : demo.circulations;
        const circ = brut.map((c) => normaliser(c, co));
        return { co: { ...co, ok: true, n: circ.length }, circ };
      } catch (e) {
        const ancien = cache && cache.val.circulations.filter((c) => c.compagnie.id === co.id);
        return { co: { ...co, ok: false, erreur: e.message, n: ancien ? ancien.length : 0, perime: !!(ancien && ancien.length) }, circ: ancien || [] };
      }
    })
  );
  const val = {
    genere: Date.now(),
    circulations: resultats.flatMap((r) => r.circ),
    compagnies: resultats.map((r) => r.co),
  };
  cache = { t: Date.now(), val };
  return val;
}

function nomsDeGares(d) {
  const m = new Map();
  for (const c of d.circulations) for (const a of c.arrets) if (!m.has(a.cle)) m.set(a.cle, a.gare);
  return [...m.values()].sort((a, b) => a.localeCompare(b, "fr"));
}

/* Retrouve une gare à partir d'un texte libre (exact, puis préfixe, puis contient). */
function trouverGare(d, texte) {
  const k = cleGare(texte);
  if (!k) return null;
  const noms = nomsDeGares(d);
  return noms.find((n) => cleGare(n) === k) || noms.find((n) => cleGare(n).startsWith(k)) || noms.find((n) => cleGare(n).includes(k)) || null;
}

module.exports = { charger, nomsDeGares, trouverGare, fiche, voie, correspondanceMin, gares };
