"use strict";
/* Voies ferrées d'Europe (data/rails.json, Natural Earth) : sert à tracer les trajets des cartes le long des vraies
   voies. Les gares sont accrochées au nœud de voie le plus proche, puis un A* trouve le chemin entre deux gares. */
const fs = require("fs");
const path = require("path");

const SNAP_MAX_KM = 15; /* au-delà, la gare n'est pas accrochée au réseau */
const DETOUR_MAX = 1.6; /* chemin par les voies / distance à vol d'oiseau */
const FUSION = 4; /* extrémités de lignes à moins de 0,004° : même nœud */
const PETIT = 40; /* composantes de moins de 40 nœuds ignorées (tronçons isolés) */

let G = null;
const km = (la1, lo1, la2, lo2) => Math.hypot((la1 - la2) * 111.2, (lo1 - lo2) * 111.2 * Math.cos((((la1 + la2) / 2) * Math.PI) / 180));

function construire() {
  let j;
  try { j = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/rails.json"), "utf8")); } catch { return { vide: true }; }
  let lgvLignes = [];
  try { lgvLignes = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/lgv.json"), "utf8")).lignes || []; } catch { /* lignes à grande vitesse facultatives */ }
  const lat = [], lon = [], adj = [];
  const exact = new Map(), cellules = new Map(); /* cellules : extrémités, pour fusionner les raccords */
  const cle = (a, o) => a + "," + o;
  const noeud = (a, o, extremite) => {
    const k = cle(a, o);
    let id = exact.get(k);
    if (id != null) return id;
    if (extremite) {
      const ca = Math.floor(a / FUSION), co = Math.floor(o / FUSION);
      for (let da = -1; da <= 1 && id == null; da++)
        for (let dc = -1; dc <= 1 && id == null; dc++)
          for (const n of cellules.get(cle(ca + da, co + dc)) || []) if (Math.abs(lat[n] - a) <= FUSION && Math.abs(lon[n] - o) <= FUSION) { id = n; break; }
      if (id != null) { exact.set(k, id); return id; }
    }
    id = lat.length;
    lat.push(a); lon.push(o); adj.push([]);
    exact.set(k, id);
    if (extremite) {
      const ck = cle(Math.floor(a / FUSION), Math.floor(o / FUSION));
      if (!cellules.has(ck)) cellules.set(ck, []);
      cellules.get(ck).push(id);
    }
    return id;
  };
  const nLgv = new Map(); /* nœud → voisins LGV distincts (les doubles voies comptent une fois) */
  const classiques = new Set();
  const tracer = (lignes, lgv) => {
    for (const l of lignes) {
      let prec = null;
      for (let i = 0; i < l.length; i += 2) {
        const n = noeud(l[i], l[i + 1], i === 0 || i === l.length - 2);
        if (prec != null && prec !== n) {
          const w = km(lat[prec] / 1000, lon[prec] / 1000, lat[n] / 1000, lon[n] / 1000);
          adj[prec].push([n, w, lgv]); adj[n].push([prec, w, lgv]);
          if (lgv) { if (!nLgv.has(prec)) nLgv.set(prec, new Set()); if (!nLgv.has(n)) nLgv.set(n, new Set()); nLgv.get(prec).add(n); nLgv.get(n).add(prec); } else { classiques.add(prec); classiques.add(n); }
        }
        prec = n;
      }
    }
  };
  tracer(j.lignes, false);
  /* Royaume-Uni et tunnel sous la Manche (absents de Natural Earth) : data/rails-gb.json (dépôt) ou data/rails-gb.local.json
     (écrit par scripts/build-rails-gb.js, ignoré par Git) */
  for (const f of ["rails-gb.json", "rails-gb.local.json", "rails-de.json", "rails-de.local.json"]) {
    try { tracer(JSON.parse(fs.readFileSync(path.join(__dirname, "../data", f), "utf8")).lignes || [], false); } catch { /* facultatif */ }
  }
  tracer(lgvLignes, true);
  /* les LGV rejoignent le réseau classique à leurs extrémités (raccords à moins de 8 km) */
  if (nLgv.size) {
    const cl = new Map();
    for (const n of classiques) { const k = Math.floor(lat[n] / 50) + "," + Math.floor(lon[n] / 50); if (!cl.has(k)) cl.set(k, []); cl.get(k).push(n); }
    for (const [n, voisins] of nLgv) {
      if (voisins.size !== 1 || classiques.has(n)) continue;
      let best = null;
      const ca = Math.floor(lat[n] / 50), co = Math.floor(lon[n] / 50);
      for (let da = -2; da <= 2; da++) for (let dc = -2; dc <= 2; dc++) for (const m of cl.get((ca + da) + "," + (co + dc)) || []) {
        const d = km(lat[n] / 1000, lon[n] / 1000, lat[m] / 1000, lon[m] / 1000);
        if (d < 8 && (!best || d < best.d)) best = { m, d };
      }
      if (best) { adj[n].push([best.m, best.d, false]); adj[best.m].push([n, best.d, false]); }
    }
  }
  /* composantes connexes : on ne s'accroche qu'aux grandes */
  const comp = new Int32Array(lat.length).fill(-1), taille = [];
  for (let s = 0; s < lat.length; s++) {
    if (comp[s] >= 0) continue;
    const id = taille.length; let n = 0; const pile = [s]; comp[s] = id;
    while (pile.length) { const u = pile.pop(); n++; for (const [v] of adj[u]) if (comp[v] < 0) { comp[v] = id; pile.push(v); } }
    taille.push(n);
  }
  const grille = new Map(); /* nœuds utiles par cellule de 0,05° */
  for (let n = 0; n < lat.length; n++) {
    if (taille[comp[n]] < PETIT) continue;
    const k = cle(Math.floor(lat[n] / 50), Math.floor(lon[n] / 50));
    if (!grille.has(k)) grille.set(k, []);
    grille.get(k).push(n);
  }
  return { lat, lon, adj, grille, cache: new Map(), snaps: new Map() };
}
const graphe = () => (G = G || construire());
const disponible = () => !graphe().vide;

/* nœud de voie le plus proche d'une gare → { n, d (km) } ou null */
function accrocher(la, lo) {
  const g = graphe();
  const k = la.toFixed(4) + "," + lo.toFixed(4);
  if (g.snaps.has(k)) return g.snaps.get(k);
  const ca = Math.floor((la * 1000) / 50), co = Math.floor((lo * 1000) / 50);
  let best = null;
  for (let r = 0; r <= 6; r++) {
    for (let da = -r; da <= r; da++)
      for (let dc = -r; dc <= r; dc++) {
        if (Math.max(Math.abs(da), Math.abs(dc)) !== r) continue;
        for (const n of g.grille.get((ca + da) + "," + (co + dc)) || []) {
          const d = km(la, lo, g.lat[n] / 1000, g.lon[n] / 1000);
          if (!best || d < best.d) best = { n, d };
        }
      }
    if (best && best.d < r * 5) break; /* une couronne de plus ne peut plus améliorer */
  }
  if (best && best.d > SNAP_MAX_KM) best = null;
  g.snaps.set(k, best);
  return best;
}

/* A* entre deux nœuds → liste d'ids ou null */
function astar(g, a, b, gv) {
  /* coût : en mode grande vitesse les LGV comptent 0,7 ; sinon elles sont pénalisées (×2,5) pour que omnibus et
     intercités restent sur la ligne classique */
  const cLgv = gv ? 0.7 : 2.5, h0 = gv ? 0.7 : 1;
  const h = (n) => h0 * km(g.lat[n] / 1000, g.lon[n] / 1000, g.lat[b] / 1000, g.lon[b] / 1000);
  const dist = new Map([[a, 0]]), prec = new Map(), fait = new Set();
  const tas = [[h(a), a]];
  const push = (x) => { tas.push(x); let i = tas.length - 1; while (i) { const p = (i - 1) >> 1; if (tas[p][0] <= tas[i][0]) break; [tas[p], tas[i]] = [tas[i], tas[p]]; i = p; } };
  const pop = () => { const top = tas[0], last = tas.pop(); if (tas.length) { tas[0] = last; let i = 0; for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < tas.length && tas[l][0] < tas[m][0]) m = l; if (r < tas.length && tas[r][0] < tas[m][0]) m = r; if (m === i) break; [tas[m], tas[i]] = [tas[i], tas[m]]; i = m; } } return top; };
  let pas = 0;
  while (tas.length && pas++ < 600000) {
    const [, u] = pop();
    if (u === b) { const out = []; for (let n = b; n != null; n = prec.get(n)) out.unshift(n); return out; }
    if (fait.has(u)) continue;
    fait.add(u);
    for (const [v, w, lgv] of g.adj[u]) {
      const nd = dist.get(u) + (lgv ? w * cLgv : w);
      if (nd < (dist.has(v) ? dist.get(v) : Infinity)) { dist.set(v, nd); prec.set(v, u); push([nd + h(v), v]); }
    }
  }
  return null;
}

/* Tracé d'une gare à l'autre le long des voies : [[lat, lon], …] (gares comprises), ou null si impossible
   (gare hors réseau, voies non connectées, détour déraisonnable). */
function chemin(p, q, { grandeVitesse = false } = {}) {
  if (!disponible()) return null;
  const g = graphe();
  const ck = p.join(",") + "|" + q.join(",") + (grandeVitesse ? "|g" : "");
  if (g.cache.has(ck)) return g.cache.get(ck);
  let res = null;
  const direct = km(p[0], p[1], q[0], q[1]);
  const sa = accrocher(p[0], p[1]), sb = accrocher(q[0], q[1]);
  if (sa && sb && direct > 0.5) {
    const ids = sa.n === sb.n ? [sa.n] : astar(g, sa.n, sb.n, grandeVitesse);
    if (ids) {
      const pts = [p, ...ids.map((n) => [g.lat[n] / 1000, g.lon[n] / 1000]), q];
      let L = 0;
      for (let i = 1; i < pts.length; i++) L += km(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
      if (L <= direct * DETOUR_MAX + 3) {
        res = pts;
        /* part du trajet qui roule réellement sur une LGV (arêtes marquées) */
        let lg = 0, tot = 0;
        for (let i = 1; i < ids.length; i++) {
          const a = ids[i - 1], b = ids[i], e = g.adj[a].find((x) => x[0] === b);
          const l = km(g.lat[a] / 1000, g.lon[a] / 1000, g.lat[b] / 1000, g.lon[b] / 1000);
          tot += l; if (e && e[2]) lg += l;
        }
        res.partLgv = tot ? lg / tot : 0;
      }
    }
  }
  g.cache.set(ck, res);
  const inv = q.join(",") + "|" + p.join(",") + (grandeVitesse ? "|g" : "");
  g.cache.set(inv, res && [...res].reverse());
  return res;
}

/* longueur d'un tracé en km */
const longueur = (pts) => pts.reduce((s, p, i) => (i ? s + km(pts[i - 1][0], pts[i - 1][1], p[0], p[1]) : 0), 0);

module.exports = { chemin, disponible, accrocher, longueur, km };
