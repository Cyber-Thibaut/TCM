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
    arrets.push({ gare: a.gare, cle: cleGare(a.gare), arr, dep, estime: !!a.estime });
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
let enCours = null;
const VIDE = { genere: 0, circulations: [], compagnies: [] };

/* → { genere, circulations, compagnies: [{...compagnie, ok, erreur, n}] }
   Certaines API mettent 20 à 30 s : on sert le cache existant tout de suite et on le
   rafraîchit en arrière-plan quand il est périmé. Seul le tout premier chargement attend. */
async function charger(force = false) {
  if (!force && cache) {
    if (Date.now() - cache.t >= config.cacheMs) rafraichir().catch(() => {});
    return cache.val;
  }
  return rafraichir();
}

/* Pour l'autocomplétion (Discord exige une réponse en 3 s) : jamais d'attente. */
function instantane() {
  if (!cache || Date.now() - cache.t >= config.cacheMs) rafraichir().catch(() => {});
  return cache ? cache.val : VIDE;
}

function rafraichir() {
  if (!enCours) enCours = recharger().finally(() => { enCours = null; });
  return enCours;
}

async function recharger() {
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

module.exports = { charger, instantane, nomsDeGares, trouverGare, fiche, voie, correspondanceMin, gares };
