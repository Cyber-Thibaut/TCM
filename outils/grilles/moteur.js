"use strict";
/* Moteur de l'Atelier de grilles Arverne, côté Node.
   Reprend à l'identique le calcul de arverne-atelier.html (réseau, plus court chemin, temps de parcours)
   pour que le script de propositions et l'atelier donnent les mêmes horaires.
   Les données du réseau (DATA) sont lues dans la page elle-même : une seule source. */
const fs = require("fs");
const path = require("path");

const RACINE = path.join(__dirname, "..", "..");
const ATELIER = path.join(RACINE, "arverne-atelier.html");
const PROJET = path.join(RACINE, "data", "arverne", "atelier-projet.json");

const JL = ["L", "M", "M", "J", "V", "S", "D"];
const JN = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const parseT = (s) => {
  const m = /^\s*(\d{1,2})\s*[:hH.]\s*(\d{2})\s*$/.exec(s || "");
  if (!m) return null;
  const a = +m[1], b = +m[2];
  return a > 23 || b > 59 ? null : a * 60 + b;
};
const fmt = (m) => {
  if (m == null || isNaN(m)) return "";
  m = ((Math.round(m) % 1440) + 1440) % 1440;
  return String((m / 60) | 0).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};
const jStr = (j) => j.map((x, i) => (x ? JL[i] : "-")).join("");
const jParse = (s) => {
  const a = [0, 0, 0, 0, 0, 0, 0];
  String(s || "").padEnd(7, "L").slice(0, 7).split("").forEach((c, i) => (a[i] = /[-.\s·_0]/.test(c) ? 0 : 1));
  return a;
};
/* 0 = lundi … 6 = dimanche */
const joursemaine = (dateIso) => (new Date(dateIso + "T12:00:00Z").getUTCDay() + 6) % 7;
const ajouterJours = (dateIso, n) => new Date(new Date(dateIso + "T12:00:00Z").getTime() + n * 864e5).toISOString().slice(0, 10);

/* DATA (réseau ferré, plafonds, quais…) : ligne « const DATA={…}; » de la page */
function chargerDATA(fichier = ATELIER) {
  const m = /^const DATA=(.*);\s*$/m.exec(fs.readFileSync(fichier, "utf8"));
  if (!m) throw new Error("DATA introuvable dans " + fichier);
  return JSON.parse(m[1]);
}
function chargerProjet(fichier = PROJET) {
  const j = JSON.parse(fs.readFileSync(fichier, "utf8"));
  const p = j.projet || j;
  if (!p.trains || !p.series) throw new Error("projet de l'atelier attendu (export « Projet » de l'atelier)");
  return p;
}

function creer(S, DATA) {
  const ek = (a, b) => (a < b ? a + "|" + b : b + "|" + a);
  const adj = new Map();
  const E = new Map();
  (S.reseauR || DATA.R).forEach(([a, b, km, el, lgv]) => {
    const k = ek(a, b) + (lgv ? "#L" : "");
    const o = E.get(k);
    if (!o || km < o.km) E.set(k, { a, b, km, elec: !!el, lgv: !!lgv });
  });
  S.lignes.forEach((l) => {
    const k = ek(l.a, l.b);
    const base = E.get(k);
    if (base || l.km != null) E.set(k, { ...(base || {}), a: l.a, b: l.b, km: l.km ?? base.km, elec: l.elec ?? base?.elec ?? true, vmax: l.vmax || base?.vmax, voies: l.voies || base?.voies, custom: true });
  });
  const names = new Set();
  E.forEach((o) => {
    for (const [x, y] of [[o.a, o.b], [o.b, o.a]]) {
      if (!adj.has(x)) adj.set(x, []);
      adj.get(x).push([y, o]);
      names.add(x);
    }
  });
  Object.keys(S.gares).forEach((g) => names.add(g));

  const plafond = (e, vmax) => Math.min(vmax, e.vmax || (e.lgv ? 320 : e.elec ? 200 : 140));

  function dijkstra(a, b, lgvOK) {
    if (a === b) return { legs: [], km: 0 };
    const dist = new Map([[a, 0]]), prev = new Map(), done = new Set();
    const file = [[0, a]];
    while (file.length) {
      let mi = 0;
      for (let i = 1; i < file.length; i++) if (file[i][0] < file[mi][0]) mi = i;
      const [d, u] = file.splice(mi, 1)[0];
      if (done.has(u)) continue;
      done.add(u);
      if (u === b) break;
      for (const [v, e] of adj.get(u) || []) {
        if (e.lgv && !lgvOK) continue;
        const nd = d + e.km;
        if (nd < (dist.get(v) ?? 1e9)) { dist.set(v, nd); prev.set(v, [u, e]); file.push([nd, v]); }
      }
    }
    if (!prev.has(b)) return null;
    const legs = [];
    let c = b;
    while (c !== a) { const [p, e] = prev.get(c); legs.unshift({ from: p, to: c, e }); c = p; }
    return { legs, km: dist.get(b) };
  }
  const cache = new Map();
  function segInfo(a, b, vmax) {
    const lgvOK = vmax >= 250, k = a + ">" + b + (lgvOK ? "L" : "");
    if (!cache.has(k)) cache.set(k, dijkstra(a, b, lgvOK));
    return cache.get(k);
  }
  /* minutes de roulage, arrondies au-dessus (facteur = marge de l'atelier) */
  function runMin(seg, vmax) {
    if (!seg) return null;
    let m = 0;
    seg.legs.forEach((l) => (m += l.e.km / (S.params.facteur * plafond(l.e, vmax)) * 60));
    return Math.max(3, Math.ceil(m - 1e-9));
  }
  const vmaxOf = (t) => S.series[t.serie]?.vmax || 160;
  const dwellDef = (g) => S.params.arret[g] ?? 2;
  const turnDef = (g) => S.params.ret[g] ?? 15;

  /* Recalcule les horaires d'un train à partir de son premier départ (même règle que l'atelier) */
  function recalc(t, dwell) {
    const a = t.arrets, vm = vmaxOf(t);
    const dw = a.map((s) => (s.a != null && s.d != null ? s.d - s.a : dwell ?? dwellDef(t.gamme)));
    a[0].a = null;
    for (let i = 1; i < a.length; i++) {
      const r = runMin(segInfo(a[i - 1].g, a[i].g, vm), vm);
      if (r == null) throw new Error(`Pas de voie entre ${a[i - 1].g} et ${a[i].g}`);
      a[i].a = a[i - 1].d + r;
      a[i].d = i === a.length - 1 ? null : a[i].a + dw[i];
    }
    return t;
  }
  const tStart = (t) => t.arrets[0]?.d ?? 0;
  const tEnd = (t) => { const l = t.arrets[t.arrets.length - 1]; return l ? l.a ?? l.d : 0; };
  function tKm(t) {
    let k = 0;
    for (let i = 1; i < t.arrets.length; i++) { const s = segInfo(t.arrets[i - 1].g, t.arrets[i].g, vmaxOf(t)); if (s) k += s.km; }
    return k;
  }

  /* Occupation des tronçons par les trains voyageurs, pour le jour de semaine wd (0 = lundi) :
     { clé de tronçon → [[début, fin], …] } en minutes depuis minuit. Les trains de la veille qui
     passent minuit comptent (décalés de -1440), et ceux du lendemain tôt (+1440). */
  function occupation(wd) {
    const occ = new Map();
    const ajoute = (cle, d, f, de) => { if (!occ.has(cle)) occ.set(cle, []); occ.get(cle).push([d, f, de]); };
    for (const t of S.trains) {
      if (t.gamme === "travaux" || t.arrets.length < 2) continue;
      for (const [jour, dec] of [[wd, 0], [(wd + 6) % 7, -1440], [(wd + 1) % 7, 1440]]) {
        if (!t.jours[jour]) continue;
        for (let i = 1; i < t.arrets.length; i++) {
          const d = t.arrets[i - 1].d, f = t.arrets[i].a;
          if (d == null || f == null) continue;
          const seg = segInfo(t.arrets[i - 1].g, t.arrets[i].g, vmaxOf(t));
          if (!seg || !seg.km) continue;
          let x = d;
          for (const l of seg.legs) {
            const dt = ((f - d) * l.e.km) / seg.km;
            ajoute(ek(l.from, l.to), x + dec, x + dt + dec, l.from);
            x += dt;
          }
        }
      }
    }
    return occ;
  }
  /* Conflits d'un train (arrêts datés) avec l'occupation : liste de { troncon, avec } */
  function conflits(t, occ, marge) {
    const out = [];
    for (let i = 1; i < t.arrets.length; i++) {
      const d = t.arrets[i - 1].d, f = t.arrets[i].a;
      const seg = segInfo(t.arrets[i - 1].g, t.arrets[i].g, vmaxOf(t));
      if (!seg || !seg.km) continue;
      let x = d;
      for (const l of seg.legs) {
        const dt = ((f - d) * l.e.km) / seg.km;
        /* même sens, ou ligne à voie unique : deux trains ne peuvent pas se suivre de trop près ni se croiser */
        const voies = l.e.voies ?? S.params.voiesLigne;
        for (const [a, b, de] of occ.get(ek(l.from, l.to)) || []) if ((de === l.from || voies < 2) && x < b + marge && x + dt > a - marge) { out.push(l.from + " – " + l.to); break; }
        x += dt;
      }
    }
    return out;
  }

  return { S, DATA, names, segInfo, runMin, recalc, tStart, tEnd, tKm, vmaxOf, dwellDef, turnDef, occupation, conflits, edges: [...E.values()] };
}

module.exports = { creer, chargerDATA, chargerProjet, norm, parseT, fmt, jStr, jParse, joursemaine, ajouterJours, JL, JN, RACINE };
