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
  const maxCorresp = opts.maxCorresp ?? MAX_CORRESP; /* 0 = trains directs seulement */
  const pieds = new Map();
  for (const [a, b, m] of opts.aPied || []) {
    const A = cleGare(a), B = cleGare(b);
    if (!pieds.has(A)) pieds.set(A, []);
    if (!pieds.has(B)) pieds.set(B, []);
    pieds.get(A).push([B, m]);
    pieds.get(B).push([A, m]);
  }
  /* seuls les arrêts avec heure comptent */
  /* opts.repeter = { depuis, jusqua } : les circulations roulent chaque jour, on les duplique sur la fenêtre
     de recherche (sinon une recherche tard le soir ou « demain » ne trouve rien). */
  const decalages = (c) => {
    if (!opts.repeter) return [0];
    const { depuis, jusqua } = opts.repeter;
    const h = c.arrets.flatMap((a) => [a.arr, a.dep]).filter((x) => x != null);
    if (!h.length) return [0];
    const debut = Math.min(...h), fin = Math.max(...h);
    const out = [];
    for (let j = -3; j <= 6; j++) if (fin + j * 1440 >= depuis && debut + j * 1440 <= jusqua) out.push(j * 1440);
    return out;
  };
  const decale = (c, d) => d ? { ...c, arrets: c.arrets.map((a) => ({ ...a, arr: a.arr == null ? a.arr : a.arr + d, dep: a.dep == null ? a.dep : a.dep + d })) } : c;
  const trips = circulations
    .flatMap((c) => decalages(c).map((d) => decale(c, d)))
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
    for (let k = 1; k <= maxCorresp + 1 && marques.size; k++) {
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
    /* une option par nombre de correspondances qui améliore l'arrivée (plus rapide OU moins de changements) */
    const choix = [];
    let meilleur = Infinity;
    for (let k = 1; k < rondes.length; k++) {
      const e = rondes[k].get(vers);
      if (e && e.type !== "depart" && e.t < meilleur) { choix.push(e); meilleur = e.t; }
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
    for (let essai = 0; essai < 20 && res.length < n; essai++) {
      const choix = passe(D, V, t);
      if (!choix.length) break;
      let suivant = Infinity;
      for (const e of choix) {
        const legs = tronconner(e);
        const premier = legs.find((l) => l.type === "train");
        if (!premier) continue;
        const dep = premier.de.d;
        suivant = Math.min(suivant, dep + 1);
        const trains = legs.filter((l) => l.type === "train");
        const j = { depart: dep, arrivee: e.t, legs, correspondances: trains.length - 1 };
        /* ignore un résultat dominé (part plus tôt/égal, arrive pas plus tard, pas plus de changements) */
        const domine = (a, b) => a.arrivee <= b.arrivee && a.correspondances <= b.correspondances && a.depart >= b.depart;
        if (res.some((r) => domine(r, j))) continue;
        for (let x = res.length - 1; x >= 0; x--) if (domine(j, res[x])) res.splice(x, 1);
        res.push(j);
      }
      if (suivant === Infinity) break;
      t = suivant;
    }
    return res.sort((a, b) => a.depart - b.depart || a.arrivee - b.arrivee).slice(0, n);
  }
  return { chercher };
}

module.exports = { creerPlanificateur };
