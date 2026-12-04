"use strict";
/* Recherche d'itinéraires multi-compagnies (RAPTOR simplifié) :
   arrivée au plus tôt, avec un nombre minimal de correspondances, sur l'ensemble des circulations
   de toutes les compagnies. Les temps de correspondance viennent de data/gares.json, plus les
   liaisons à pied éventuelles (gares.json → "a_pied": [["Paris Gare de Lyon","Paris Nord",25]]). */
const { cleGare } = require("./temps");

const MAX_CORRESP = 4;

/* opts: { correspondanceMin(cle) → min, aPied: [[cleA, cleB, min]] } */
function creerPlanificateur(circulations, opts = {}) {
  const corr = opts.correspondanceMin || (() => 6);
  const pieds = new Map();
  for (const [a, b, m] of opts.aPied || []) {
    const A = cleGare(a), B = cleGare(b);
    if (!pieds.has(A)) pieds.set(A, []);
    if (!pieds.has(B)) pieds.set(B, []);
    pieds.get(A).push([B, m]);
    pieds.get(B).push([A, m]);
  }
  /* seuls les arrêts avec heure comptent */
  const trips = circulations
    .map((c) => ({ c, st: c.arrets.map((a, i) => ({ ...a, i, a: a.arr ?? a.dep, d: a.dep ?? a.arr })).filter((s) => s.a != null) }))
    .filter((t) => t.st.length >= 2);

  const parGare = new Map();
  trips.forEach((t, ti) => t.st.forEach((s, si) => {
    if (!parGare.has(s.cle)) parGare.set(s.cle, []);
    parGare.get(s.cle).push([ti, si]);
  }));

  /* une passe : meilleure arrivée à destination en partant de `de` à partir de `t0` */
  function passe(de, vers, t0) {
    const INF = Infinity;
    const best = new Map(); /* gare → meilleure arrivée toutes rondes */
    let rondes = [new Map()];
    const set = (m, k, v, p) => { if (!m.has(k) || m.get(k).t > v) m.set(k, { t: v, ...p }); };
    set(rondes[0], de, t0, { type: "depart" });
    best.set(de, t0);
    const etendrePieds = (ronde, marques) => {
      for (const k of [...marques]) {
        const e = ronde.get(k);
        for (const [b, m] of pieds.get(k) || []) {
          const t = e.t + m;
          if (t < (best.get(b) ?? INF)) {
            best.set(b, t);
            ronde.set(b, { t, type: "pied", de: k, min: m, prec: e });
            marques.add(b);
          }
        }
      }
    };
    let marques = new Set([de]);
    etendrePieds(rondes[0], marques);
    for (let k = 1; k <= MAX_CORRESP + 1 && marques.size; k++) {
      const prev = rondes[k - 1];
      const cur = new Map();
      const nouveaux = new Set();
      const vus = new Set();
      for (const g of marques) for (const [ti] of parGare.get(g) || []) {
        if (vus.has(ti)) continue;
        vus.add(ti);
        const { st, c } = trips[ti];
        let mont = null;
        for (let si = 0; si < st.length; si++) {
          const s = st[si];
          if (mont) {
            if (s.a < (best.get(s.cle) ?? INF) && s.a < (best.get(vers) ?? INF)) {
              best.set(s.cle, s.a);
              cur.set(s.cle, { t: s.a, type: "train", c, de: mont.s, vers: s, prec: mont.e });
              nouveaux.add(s.cle);
            }
          }
          const e = prev.get(s.cle);
          if (e && s.d != null) {
            const marge = e.type === "depart" ? 0 : corr(s.cle);
            if (e.t + marge <= s.d && (!mont || s.d < mont.s.d)) mont = { s, e };
          }
        }
      }
      rondes.push(cur);
      etendrePieds(cur, nouveaux);
      marques = nouveaux;
    }
    /* meilleure ronde à destination */
    let choix = null;
    for (let k = 1; k < rondes.length; k++) {
      const e = rondes[k].get(vers);
      if (e && e.type !== "depart" && (!choix || e.t < choix.t)) choix = e;
    }
    return choix;
  }

  function tronconner(e) {
    const legs = [];
    let x = e;
    while (x && x.type !== "depart") {
      if (x.type === "train") legs.push({ type: "train", c: x.c, de: x.de, vers: x.vers });
      else legs.push({ type: "pied", de: x.de, min: x.min });
      x = x.prec;
    }
    return legs.reverse();
  }

  /* → [{ depart, arrivee, legs, correspondances }] */
  function chercher(de, vers, depuis, n = 3) {
    const D = cleGare(de), V = cleGare(vers);
    const res = [];
    let t = depuis;
    for (let essai = 0; essai < 12 && res.length < n; essai++) {
      const e = passe(D, V, t);
      if (!e) break;
      const legs = tronconner(e);
      const premier = legs.find((l) => l.type === "train");
      if (!premier) break;
      const dep = premier.de.d;
      const trains = legs.filter((l) => l.type === "train");
      const j = { depart: dep, arrivee: e.t, legs, correspondances: trains.length - 1 };
      /* ignore un résultat dominé par un précédent (part plus tard mais arrive pas plus tôt) */
      if (!res.some((r) => r.arrivee <= j.arrivee && r.correspondances <= j.correspondances && r.depart >= j.depart)) res.push(j);
      t = dep + 1;
    }
    return res.sort((a, b) => a.depart - b.depart);
  }
  return { chercher };
}

module.exports = { creerPlanificateur };
