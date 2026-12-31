"use strict";
/* Cartes du réseau (SVG → PNG) : sans fond de carte externe. Les 2 297 gares SNCF servent de points de fond
   et dessinent la France ; les lignes sont tracées entre arrêts consécutifs, par compagnie. */
const { coordonnees, pointsFond, correspondanceMin } = require("./data");
const fondCarte = require("./fond");
const { nomPlat } = require("./plats");
const { voyageurs } = require("./places");
const vues = require("./vues");
const { hhmm, cleGare } = require("./temps");
const { position } = require("./trafic");
const { capture } = require("./browser");

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
/* largeur du canevas (px logiques) : plus le réseau est dense, plus la carte est grande, pour que toutes les gares restent lisibles */
const largeurCarte = (n) => (n <= 40 ? 1100 : n <= 120 ? 1500 : 1900);

/* Mode d'un tronçon : « g » (ligne à grande vitesse) ou « » (ligne classique).
   Le jeu donne les liaisons LGV (data/lignes-lgv.json, tiré de lines.csv : « (Par LGV) » et distance par LGV / par ligne
   classique). Pour une paire connue : seule LGV → « g » ; LGV et classique → « g » si le temps de parcours est
   impossible par la ligne classique (vitesse moyenne sur la distance classique > SEUIL_CLASSIQUE_KMH).
   Paire absente du jeu (arrêt intermédiaire) : « g » si la vitesse moyenne à vol d'oiseau dépasse SEUIL_LGV_KMH,
   que le tronçon fait plus de 60 km et que le tracé calculé roule réellement sur des LGV. */
const SEUIL_LGV_KMH = Number(process.env.SEUIL_LGV_KMH) || 250;
const SEUIL_CLASSIQUE_KMH = Number(process.env.SEUIL_CLASSIQUE_KMH) || 200;
const LGV_JEU = (() => { try { return require("../data/lignes-lgv.json").paires; } catch { return {}; } })();
function modeTroncon(p1, p2, t1, t2, c1, c2) {
  if (t1 == null || t2 == null || t2 <= t1) return "";
  const h = (t2 - t1) / 60;
  const e = c1 && c2 ? LGV_JEU[[c1, c2].sort().join("|")] : null;
  if (e) return !e.classique || e.classique / h > SEUIL_CLASSIQUE_KMH ? "g" : "";
  if (!p1 || !p2) return "";
  const d = rails.km(p1[0], p1[1], p2[0], p2[1]);
  if (!(d >= 60 && d / h >= SEUIL_LGV_KMH)) return "";
  const c = rails.chemin(p1, p2, { grandeVitesse: true });
  return c && c.partLgv >= 0.3 ? "g" : "";
}
const suffixe = (mode) => (mode === "g" ? "|g" : "");

/* Régions pour limiter une carte : rectangle [lat min, lat max, lon min, lon max] (approximatif : les rectangles de régions voisines se
   recouvrent un peu). Les gares du rectangle sont affichées, ainsi que les liaisons qui y entrent ou en sortent (coupées au cadre). */
const REGIONS = {
  "ile-de-france": { nom: "Île-de-France", admin: "Île-de-France", b: [48.1, 49.25, 1.4, 3.6] },
  paris: { nom: "Paris et proche banlieue", b: [48.76, 48.97, 2.14, 2.56] },
  "hauts-de-france": { nom: "Hauts-de-France", admin: "Hauts-de-France", b: [48.8, 51.1, 1.4, 4.3] },
  normandie: { nom: "Normandie", admin: "Normandie", b: [48.1, 50.1, -1.95, 1.8] },
  bretagne: { nom: "Bretagne", admin: "Bretagne", b: [47.25, 48.9, -5.2, -1.0] },
  "pays-de-la-loire": { nom: "Pays de la Loire", admin: "Pays de la Loire", b: [46.25, 48.6, -2.6, 0.95] },
  "centre-val-de-loire": { nom: "Centre-Val de Loire", admin: "Centre-Val de Loire", b: [46.35, 48.95, 0.05, 3.15] },
  "grand-est": { nom: "Grand Est", admin: "Grand Est", b: [47.4, 50.2, 3.4, 8.25] },
  "bourgogne-franche-comte": { nom: "Bourgogne-Franche-Comté", admin: "Bourgogne-Franche-Comté", b: [46.15, 48.4, 2.8, 7.2] },
  "nouvelle-aquitaine": { nom: "Nouvelle-Aquitaine", admin: "Nouvelle-Aquitaine", b: [42.75, 47.2, -1.8, 2.6] },
  occitanie: { nom: "Occitanie", admin: "Occitanie", b: [42.3, 45.05, -0.35, 4.85] },
  "auvergne-rhone-alpes": { nom: "Auvergne-Rhône-Alpes", admin: "Auvergne-Rhône-Alpes", b: [44.1, 46.8, 2.05, 7.2] },
  paca: { nom: "Provence-Alpes-Côte d'Azur", admin: "Provence-Alpes-Côte-d'Azur", b: [43.0, 45.15, 4.2, 7.75] },
  corse: { nom: "Corse", admin: "Corse", b: [41.3, 43.05, 8.5, 9.6] },
  belgique: { nom: "Belgique", b: [49.45, 51.55, 2.5, 6.45] },
  "pays-bas": { nom: "Pays-Bas", b: [50.7, 53.6, 3.3, 7.25] },
  luxembourg: { nom: "Luxembourg", b: [49.4, 50.2, 5.7, 6.55] },
  allemagne: { nom: "Allemagne", b: [47.2, 55.1, 5.8, 15.1] },
  suisse: { nom: "Suisse", b: [45.8, 47.85, 5.9, 10.55] },
  autriche: { nom: "Autriche", b: [46.3, 49.1, 9.5, 17.2] },
  italie: { nom: "Italie du Nord", b: [43.7, 46.7, 6.5, 13.0] },
  espagne: { nom: "Espagne", b: [40.5, 43.5, -2.0, 3.4] },
  "royaume-uni": { nom: "Royaume-Uni", b: [49.8, 55.9, -6.4, 1.8] },
};
const dans = (b, p) => p[0] >= b[0] && p[0] <= b[1] && p[1] >= b[2] && p[1] <= b[3];

/* Un « train » = un numéro de train d'une compagnie. L'API renvoie aujourd'hui ET demain : un train qui roule les deux jours
   donne deux circulations, mais n'est compté qu'une fois (partout : légende, passages en gare, voyageurs). */
const cleTrain = (c) => c.compagnie.id + "|" + c.numero;
const nbTrains = (circs) => new Set(circs.map(cleTrain)).size;

/* Réseau : arêtes (paire de gares, par compagnie) et gares (nombre de trains distincts qui y passent). */
function reseau(d, { compagnie = null, region = null, zone = null } = {}) {
  const aretes = new Map();
  const gares = new Map();
  let sansPosition = new Set();
  const comptes = new Set();
  for (const c of d.circulations) {
    if (compagnie && c.compagnie.id !== compagnie) continue;
    /* le tracé garde toutes les circulations ; les compteurs (n, pax) ne comptent chaque train qu'une fois */
    const cle = cleTrain(c);
    const compte = !comptes.has(cle);
    comptes.add(cle);
    let prec = null;
    /* un nom présent dans plusieurs pays est départagé par une gare sûre du même train */
    const sure = c.arrets.map((a) => { const g = gares.get(a.cle); return g ? g.p : null; }).find(Boolean) || c.arrets.map((a) => coordonnees(a.gare)).find(Boolean) || null;
    for (const a of c.arrets) {
      const deja = gares.get(a.cle);
      const p = deja ? deja.p : coordonnees(a.gare, prec ? prec.p : sure);
      if (!p) { sansPosition.add(a.gare); prec = null; continue; } /* pas de trait à travers une gare inconnue */
      const g = gares.get(a.cle) || { nom: a.gare, p, n: 0, cies: new Set(), cle: a.cle, trains: new Map() };
      if (compte) g.n++;
      if (!g.trains.has(c.compagnie.nom)) g.trains.set(c.compagnie.nom, { couleur: c.compagnie.couleur, ids: new Set() });
      g.trains.get(c.compagnie.nom).ids.add(cle);
      g.cies.add(c.compagnie.id); gares.set(a.cle, g);
      if (prec && prec.cle !== a.cle) {
        const mode = modeTroncon(prec.p, p, prec.t, a.arr ?? a.dep, prec.cle, a.cle);
        const [x, y] = prec.cle < a.cle ? [prec, { cle: a.cle, p, nom: a.gare }] : [{ cle: a.cle, p, nom: a.gare }, prec];
        const key = x.cle + "|" + y.cle + "|" + c.compagnie.id + "|" + mode;
        if (!aretes.has(key)) aretes.set(key, { a: x.p, b: y.p, na: x.nom, nb: y.nom, cie: c.compagnie, n: 0, pax: 0, mode });
        if (compte) { aretes.get(key).n++; aretes.get(key).pax += voyageurs(c); }
      }
      prec = { cle: a.cle, p, t: a.dep ?? a.arr, nom: a.gare };
    }
  }
  let liste = [...aretes.values()];
  const R = zone || (region && REGIONS[region]);
  if (R) {
    /* région française : contours administratifs réels (le rectangle R.b ne sert plus qu'au cadre) ; une gare sur la limite est gardée,
       et une gare voisine hors région reste affichée si une ligne la relie à la région (la ligne se termine sur un nom, pas dans le vide) */
    const reel = R.admin ? (p) => fondCarte.dansRegion(R.admin, p[0], p[1]) : null;
    const dedans = (p) => (reel ? reel(p) !== false && dans(R.b, p) : dans(R.b, p));
    liste = liste.filter((a) => dedans(a.a) || dedans(a.b));
    const gardees = new Set();
    for (const a of liste) for (const p of [a.a, a.b]) if (dans(R.b, p)) gardees.add(p[0] + "," + p[1]);
    for (const [k, g] of gardees.size ? gares : []) if (!gardees.has(g.p[0] + "," + g.p[1])) gares.delete(k);
    if (!gardees.size) gares.clear();
  }
  return { aretes: liste, gares, sansPosition: [...sansPosition], chemins: cheminsReseau(liste), cadre: R ? R.b : null, region: R ? R.nom : null };
}

/* Un train « direct » (sans arrêt dans l'API) relie deux gares éloignées : le trait droit traverserait la carte
   en ignorant le réseau. On le fait suivre les liaisons connues quand elles offrent un détour raisonnable
   (≤ 1,2 × la distance à vol d'oiseau), comme le ferait la voie ferrée. Clé « a|b » (points « lat,lon »). */
const rails = require("./rails");
const cleP = (p) => p.join(",");

/* Tracé de chaque liaison : le long des vraies voies (data/rails.json) quand c'est possible, sinon, pour les
   longues liaisons, le long des liaisons connues (tracerChemins), sinon en ligne droite. */
function cheminsReseau(aretes) {
  const out = tracerChemins(aretes);
  if (!rails.disponible()) return out;
  for (const e of aretes) {
    const u = cleP(e.a), v = cleP(e.b), sf = suffixe(e.mode);
    if (out.has(u + "|" + v + sf) && out.get(u + "|" + v + sf).__rails) continue;
    const c = rails.chemin(e.a, e.b, { grandeVitesse: e.mode === "g" });
    if (!c) continue;
    c.__rails = true;
    out.set(u + "|" + v + sf, c);
    out.set(v + "|" + u + sf, Object.assign([...c].reverse(), { __rails: true }));
  }
  return out;
}
const km = (a, b) => Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 111 * Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180));
function tracerChemins(aretes, { mini = 40, tolerance = 1.2 } = {}) {
  const adj = new Map(), pts = new Map();
  const ajouter = (u, v, w) => { if (!adj.has(u)) adj.set(u, []); adj.get(u).push([v, w]); };
  const uniques = new Map();
  for (const e of aretes) {
    const u = cleP(e.a), v = cleP(e.b);
    if (u === v) continue;
    pts.set(u, e.a); pts.set(v, e.b);
    const k = u < v ? u + "|" + v : v + "|" + u;
    if (!uniques.has(k)) uniques.set(k, [u, v]);
  }
  for (const [u, v] of uniques.values()) { const w = km(pts.get(u), pts.get(v)); ajouter(u, v, w); ajouter(v, u, w); }
  const out = new Map();
  for (const [u, v] of uniques.values()) {
    const D = km(pts.get(u), pts.get(v));
    if (D < mini) continue;
    /* Dijkstra de u à v sans l'arête u–v, abandonné au-delà de tolerance × D */
    const dist = new Map([[u, 0]]), prec = new Map(), fait = new Set();
    for (;;) {
      let cur = null, cd = Infinity;
      for (const [n, dd] of dist) if (!fait.has(n) && dd < cd) { cur = n; cd = dd; }
      if (cur == null || cd > D * tolerance || cur === v) break;
      fait.add(cur);
      for (const [n, w] of adj.get(cur) || []) {
        if ((cur === u && n === v) || (cur === v && n === u)) continue;
        const nd = cd + w;
        if (nd < (dist.has(n) ? dist.get(n) : Infinity)) { dist.set(n, nd); prec.set(n, cur); }
      }
    }
    if (!dist.has(v) || dist.get(v) > D * tolerance || !prec.has(v)) continue;
    const chemin = [];
    for (let n = v; n != null; n = prec.get(n)) chemin.unshift(pts.get(n));
    out.set(u + "|" + v, chemin);
    out.set(v + "|" + u, [...chemin].reverse());
  }
  return out;
}

/* Projection équirectangulaire ajustée au cadre. */
function projection(points, haut, cadre = null, bas = 0, W = 1100) {
  const pad = 70;
  let [la0, la1, lo0, lo1] = [90, -90, 180, -180];
  for (const [la, lo] of points) { la0 = Math.min(la0, la); la1 = Math.max(la1, la); lo0 = Math.min(lo0, lo); lo1 = Math.max(lo1, lo); }
  if (!points.length) [la0, la1, lo0, lo1] = [41, 51.5, -5, 9.5];
  const marge = cadre ? 0.05 : 0.8;
  if (cadre) {
    /* région : on se resserre sur les gares affichées (sans sortir du cadre de la région) */
    if (points.length) {
      const m = 0.35, [c0, c1, d0, d1] = cadre;
      [la0, la1, lo0, lo1] = [Math.max(c0, la0 - m), Math.min(c1, la1 + m), Math.max(d0, lo0 - m), Math.min(d1, lo1 + m)];
    } else [la0, la1, lo0, lo1] = cadre;
  }
  la0 -= marge; la1 += marge; lo0 -= marge; lo1 += marge;
  const k = Math.cos((((la0 + la1) / 2) * Math.PI) / 180);
  const larg = (lo1 - lo0) * k, hauteur = la1 - la0;
  const H = Math.round(Math.min(Math.round((950 * W) / 1100), Math.max(520, ((W - 2 * pad) * hauteur) / larg + 2 * pad + (haut || 0) + bas)));
  const echelle = Math.min((W - 2 * pad) / larg, (H - 2 * pad - (haut || 0) - bas) / hauteur);
  /* carte plus haute que large : on resserre le canevas sur le réseau (de la place reste pour les noms) au lieu de laisser des marges vides */
  const Wn = echelle < (W - 2 * pad) / larg ? Math.max(760, Math.min(W, Math.round(larg * echelle + 2 * pad + 240))) : W;
  const ox = (Wn - larg * echelle) / 2, oy = pad + (haut || 0) + (H - 2 * pad - (haut || 0) - bas - hauteur * echelle) / 2;
  const f = ([la, lo]) => [ox + (lo - lo0) * k * echelle, oy + (la1 - la) * echelle];
  return { f, H, W: Wn, bornes: [la0, la1, lo0, lo1] };
}

/* Simplification (Douglas-Peucker) puis tracé arrondi : les tracés issus des voies ont des petits crans qui, une fois
   décalés, donnaient des lignes en dents de scie (surtout les LGV, tracées en tireté). */
function simplifier(pts, eps) {
  if (pts.length < 3) return pts;
  const garde = new Uint8Array(pts.length);
  garde[0] = garde[pts.length - 1] = 1;
  const pile = [[0, pts.length - 1]];
  while (pile.length) {
    const [a, b] = pile.pop();
    let dmax = 0, im = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > dmax) { dmax = d; im = i; }
    }
    if (dmax > eps && im > 0) { garde[im] = 1; pile.push([a, im], [im, b]); }
  }
  return pts.filter((_, i) => garde[i]);
}
/* courbe quadratique passant par le milieu de chaque segment, les sommets servant de points de contrôle */
function courbe(pts) {
  const f = (n) => n.toFixed(1);
  if (pts.length < 3) return pts.map(([x, y], j) => (j ? "L" : "M") + f(x) + " " + f(y)).join("");
  let d = "M" + f(pts[0][0]) + " " + f(pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += (i === 1 ? "L" + f((pts[0][0] + pts[1][0]) / 2) + " " + f((pts[0][1] + pts[1][1]) / 2) : "") + "Q" + f(pts[i][0]) + " " + f(pts[i][1]) + " " + f(mx) + " " + f(my);
  }
  const l = pts[pts.length - 1];
  return d + "L" + f(l[0]) + " " + f(l[1]);
}

/* supprime les « crochets » : le tracé qui va au bout d'une voie sans issue et revient sur ses pas */
function sansRebroussement(pp) {
  const out = [];
  for (const p of pp) {
    if (out.length >= 2 && Math.hypot(out[out.length - 2][0] - p[0], out[out.length - 2][1] - p[1]) < 2) out.pop();
    else out.push(p);
  }
  return out.length >= 2 ? out : pp;
}

function svg({ titre, sous, r, trains = [], legende, tamise = false, sortie = null, largeur = 0, style = "classique", noms = false, vue = null, soloFond = false, fondImage = null }) {
  const th = fondCarte.style(style);
  if (th.classement && String(titre).startsWith("Réseau des compagnies")) titre = "Championnat du monde des constructeurs" + titre.slice("Réseau des compagnies".length);
  /* plusieurs gares d'une même ville auraient le même plat : on précise avec le nom de la gare */
  const dejaPris = new Map(), memo = new Map();
  const nomAff = (g) => {
    if (!noms) return g.nom;
    if (memo.has(g.cle)) return memo.get(g.cle);
    let n = nomPlat(g.nom);
    if (dejaPris.has(n)) {
      const suite = g.nom.split(/[\s-]+/).slice(1).join(" ").trim();
      const k = dejaPris.get(n) + 1;
      n = `${n} (${suite || "bis " + k})`;
      if (dejaPris.has(n)) n += " " + k;
    }
    dejaPris.set(n, (dejaPris.get(n) || 0) + 1);
    memo.set(g.cle, n);
    return n;
  };
  const pts = [...r.gares.values()].map((g) => g.p);
  const Wmax = largeur || largeurCarte(r.gares.size);
  const nLeg = Math.max(legende.length, vue ? 6 : 0) + (r.aretes.some((a) => a.mode === "g") ? 1 : 0);
  const { f, H, W, bornes } = projection(pts, 0, r.cadre, Math.max(0, nLeg * 24 - 30), Wmax);
  const [la0, la1, lo0, lo1] = bornes;
  const V = vue ? vue(r, f, bornes, th, W) : {};
  const extra = V.extra || "", bilan = V.bilan || null;
  if (V.tamise) tamise = true;
  if (V.titre && titre.startsWith("Réseau des compagnies")) titre = V.titre + titre.slice("Réseau des compagnies".length);
  if (V.sous) sous = V.sous + " · " + String(sous).split(" · ").pop();
  let fond = fondCarte.fondSvg(th, f, bornes, W, H, pointsFond().filter(([la, lo]) => la >= la0 && la <= la1 && lo >= lo0 && lo <= lo1).map((p) => f(p)), extra, [...r.gares.values()].map((g) => g.p));
  if (soloFond) return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${th.police}">${fond}</svg>`;
  if (fondImage) fond = `<rect width="${W}" height="${H}" fill="${th.mer}"/><image href="${fondImage}" width="${W}" height="${H}" preserveAspectRatio="none" image-rendering="pixelated" style="image-rendering:pixelated"/>`;
  /* Décalage parallèle : sur chaque petit tronçon de voie, les compagnies qui le partagent sont dessinées côte à côte
     (et plus les unes sur les autres). Le décalage est calculé tronçon par tronçon, dans une direction canonique,
     puis lissé aux sommets : deux lignes qui ne se partagent qu'une partie du trajet ne se superposent que là où elles roulent ensemble. */
  const q = ([x, y]) => Math.round(x) + "," + Math.round(y);
  const cleSeg = (p1, p2) => { const k1 = q(p1), k2 = q(p2); return k1 < k2 ? k1 + "|" + k2 : k2 + "|" + k1; };
  const traces = r.aretes.map((a) => {
    const chemin = r.chemins.get(cleP(a.a) + "|" + cleP(a.b) + suffixe(a.mode)) || r.chemins.get(cleP(a.a) + "|" + cleP(a.b)) || [a.a, a.b];
    return { a, pp: sansRebroussement(chemin.map((p) => f(p))) };
  });
  const usagers = new Map(); /* tronçon → compagnies qui l'empruntent */
  const nomsCie = [...new Set(r.aretes.map((a) => a.cie.nom))].sort();
  for (const t of traces)
    for (let j = 1; j < t.pp.length; j++) {
      const k = cleSeg(t.pp[j - 1], t.pp[j]);
      if (!usagers.has(k)) usagers.set(k, new Set());
      usagers.get(k).add(t.a.cie.nom);
    }
  const PAS = 4.2;
  /* Orientation de référence de chaque tronçon (la même pour toutes les compagnies qui le partagent) : fixée par le premier tracé
     qui l'emprunte, puis prolongée sans à-coup le long de chaque tracé (une orientation « canonique » recalculée tronçon par tronçon
     changeait de signe d'un tronçon à l'autre et renvoyait la ligne de l'autre côté : les zigzags). */
  const orient = new Map();
  const R_LISSAGE = 45; /* px : le décalage est moyenné sur cette distance pour que les changements de nombre de lignes soient progressifs */
  let lignes = "";
  for (const { a, pp } of traces) {
    const n = pp.length;
    const vec = [], lon = [], mil = [];
    let s = 1, cumul = 0;
    for (let j = 1; j < n; j++) {
      const [x1, y1] = pp[j - 1], [x2, y2] = pp[j];
      const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy);
      const k = cleSeg(pp[j - 1], pp[j]);
      const u = [...usagers.get(k)].sort((x, y) => nomsCie.indexOf(x) - nomsCie.indexOf(y));
      let off = [0, 0];
      if (l > 0.01) {
        const ux = dx / l, uy = dy / l;
        if (orient.has(k)) { const o = orient.get(k); s = ux * o[0] + uy * o[1] >= 0 ? 1 : -1; }
        else orient.set(k, [ux * s, uy * s]);
        if (u.length > 1) {
          const o = (u.indexOf(a.cie.nom) - (u.length - 1) / 2) * PAS;
          const ref = orient.get(k);
          off = [-ref[1] * o, ref[0] * o];
        }
      }
      vec.push(off); lon.push(l); mil.push(cumul + l / 2); cumul += l;
    }
    /* position curviligne de chaque sommet, puis moyenne pondérée des décalages voisins */
    const sv = [0];
    for (let j = 0; j < lon.length; j++) sv.push(sv[j] + lon[j]);
    const decale = pp.map(([x, y], j) => {
      let sx = 0, sy = 0, sw = 0;
      for (let k = 0; k < vec.length; k++) {
        const dd = Math.abs(mil[k] - sv[j]);
        if (dd >= R_LISSAGE) { if (mil[k] > sv[j]) break; continue; }
        const w = (1 - dd / R_LISSAGE) * (lon[k] + 0.5);
        sx += vec[k][0] * w; sy += vec[k][1] * w; sw += w;
      }
      return sw ? [x + sx / sw, y + sy / sw] : [x, y];
    });
    const d = courbe(simplifier(decale, a.mode === "g" ? 4 : 2));
    lignes += `<path d="${d}" fill="none" stroke="${esc(a.cie.couleur)}" stroke-width="${Math.min(4, 1.8 + Math.log2(1 + a.n) * 0.4)}" stroke-linecap="${th.pixel ? "butt" : "round"}" stroke-linejoin="${th.pixel ? "miter" : "round"}"${a.mode === "g" ? ' stroke-dasharray="14 7"' : ""} opacity="${tamise ? 0.28 : 0.9}"/>`;
  }
  /* gares, étiquettes des principales sans chevauchement */
  const gs = [...r.gares.values()].sort((a, b) => b.n - a.n);
  const nommees = new Set();
  const boites = []; /* étiquettes déjà posées : [x0, y0, x1, y1] */
  let points = "", etiquettes = "", reperes = "", aNommer = 0;
  const libre = (b) => !boites.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  const cadreCarte = (b) => b[0] >= 8 && b[2] <= W - 8 && b[1] >= 74;
  /* un nom ne doit pas recouvrir la gare d'une autre (sinon « Reding » se lit comme la gare de Saverne voisine) */
  const pxGares = gs.map((g) => ({ g, p: f(g.p) }));
  const surAutre = (b, g) => pxGares.some((o) => o.g !== g && o.p[0] > b[0] - 3 && o.p[0] < b[2] + 3 && o.p[1] > b[1] - 3 && o.p[1] < b[3] + 3);
  for (const g of gs) {
    const [x, y] = f(g.p);
    const rayon = Math.min(8, 3 + Math.sqrt(g.n) * 0.65);
    const pt = V.point ? V.point(g) : null;
    const ry = pt ? pt.rayon : rayon, rf = pt ? pt.fill : tamise ? "#3a404a" : th.gare, rs = pt ? pt.stroke : tamise ? "#5d636d" : th.gareContour;
    points += th.carre
      ? `<rect x="${(x - ry).toFixed(1)}" y="${(y - ry).toFixed(1)}" width="${(2 * ry).toFixed(1)}" height="${(2 * ry).toFixed(1)}" fill="${rf}" stroke="${rs}" stroke-width="2"/>`
      : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${ry.toFixed(1)}" fill="${rf}" stroke="${rs}" stroke-width="1.6"/>${th.lueur && !tamise ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(ry * 3.2).toFixed(1)}" fill="#ffb347" opacity="0.16"/>` : ""}`;
    const nomG = V.etiquette ? V.etiquette(g, nomAff) : nomAff(g);
    if (nomG == null) continue;
    aNommer++;
    if (boites.length >= 400) continue;
    const l = nomG.length * 7.6 + 6, h = 17;
    /* à droite, sinon à gauche, sinon au-dessus ou au-dessous de la gare */
    const essais = [
      [x + rayon + 3, y - h / 2 - 1, "start", x + rayon + 5], [x - rayon - 3 - l, y - h / 2 - 1, "end", x - rayon - 5],
      [x - l / 2, y - rayon - h - 2, "middle", x], [x - l / 2, y + rayon + 3, "middle", x],
      /* gares quasi superposées (plusieurs gares d'une même ville) : on empile les noms */
      [x + rayon + 3, y - h / 2 - 1 + h, "start", x + rayon + 5], [x + rayon + 3, y - h / 2 - 1 - h, "start", x + rayon + 5],
      [x - rayon - 3 - l, y - h / 2 - 1 + h, "end", x - rayon - 5], [x - rayon - 3 - l, y - h / 2 - 1 - h, "end", x - rayon - 5],
      [x + rayon + 3, y - h / 2 - 1 + 2 * h, "start", x + rayon + 5], [x + rayon + 3, y - h / 2 - 1 - 2 * h, "start", x + rayon + 5],
    ];
    let pose = false;
    for (const [bx, by, ancre, tx] of essais) {
      const b = [bx, by, bx + l, by + h];
      if (!cadreCarte(b) || !libre(b) || surAutre(b, g)) continue;
      boites.push(b);
      nommees.add(g.cle);
      etiquettes += `<text x="${tx.toFixed(1)}" y="${(by + h - 4).toFixed(1)}" text-anchor="${ancre}">${esc(nomG)}</text>`;
      pose = true;
      break;
    }
    /* zone encombrée (Paris, Bruxelles, Lyon, Marseille…) : le nom est posé plus loin, relié à sa gare par un fin trait */
    if (!pose) {
      const lointains = [];
      for (const dist of [22, 36, 52, 72, 96]) for (let k = 0; k < 12; k++) {
        const a = (k * Math.PI) / 6, ca = Math.cos(a), sa = Math.sin(a);
        const px = x + ca * (rayon + dist), py = y + sa * (rayon + dist);
        const bx = ca > 0.35 ? px : ca < -0.35 ? px - l : px - l / 2, by = sa > 0.35 ? py : sa < -0.35 ? py - h : py - h / 2;
        lointains.push([bx, by, ca > 0.35 ? "start" : ca < -0.35 ? "end" : "middle", ca > 0.35 ? bx + 2 : ca < -0.35 ? bx + l - 2 : bx + l / 2, px, py]);
      }
      for (const [bx, by, ancre, tx, px, py] of lointains) {
        const b = [bx, by, bx + l, by + h];
        if (!cadreCarte(b) || !libre(b) || surAutre(b, g)) continue;
        boites.push(b);
        nommees.add(g.cle);
        reperes += `<path d="M${x.toFixed(1)} ${y.toFixed(1)}L${px.toFixed(1)} ${py.toFixed(1)}"/><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.4" fill="${th.texte}" stroke="none"/>`;
        etiquettes += `<text x="${tx.toFixed(1)}" y="${(by + h - 4).toFixed(1)}" text-anchor="${ancre}">${esc(nomG)}</text>`;
        break;
      }
    }
  }
  if (sortie) { sortie.nommees = nommees; sortie.aNommer = aNommer; sortie.largeurUtilisee = W; }
  /* trains en ligne : les retardataires d'abord, étiquettes sans chevauchement (avec celles des gares) */
  let marqueurs = "";
  const petit = trains.length > 40;
  const placerTrain = (t) => {
    const gp = (a, autre) => (r.gares.get(a.cle) || {}).p || coordonnees(a.gare, autre);
    const pa = gp(t.precedent, null), ps = gp(t.suivant, pa);
    const base = pa || ps, cible = ps || pa;
    if (!base) return;
    const sf = suffixe(modeTroncon(pa, ps, t.precedent.d, t.suivant.a, t.precedent.cle, t.suivant.cle));
    const chemin = (pa && ps && (r.chemins.get(cleP(pa) + "|" + cleP(ps) + sf) || r.chemins.get(cleP(pa) + "|" + cleP(ps)))) || [base, cible];
    const pp = chemin.map((p) => f(p));
    const long = [];
    let total = 0;
    for (let i = 1; i < pp.length; i++) { total += Math.hypot(pp[i][0] - pp[i - 1][0], pp[i][1] - pp[i - 1][1]); long.push(total); }
    let reste = total * Math.min(1, Math.max(0, t.avance || 0));
    for (let i = 1; i < pp.length; i++) {
      const seg = long[i - 1] - (long[i - 2] || 0);
      if (reste <= seg || i === pp.length - 1) {
        const k = seg ? Math.min(1, reste / seg) : 0;
        return [pp[i - 1][0] + (pp[i][0] - pp[i - 1][0]) * k, pp[i - 1][1] + (pp[i][1] - pp[i - 1][1]) * k];
      }
      reste -= seg;
    }
    return pp[0];
  };
  const ordre = [...trains].sort((a, b) => (b.circ.retard > 0) - (a.circ.retard > 0) || (b.circ.retard || 0) - (a.circ.retard || 0));
  const etiq = boites.map((b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]);
  const rayon = petit ? 5 : 8;
  /* cercles d'abord, étiquettes ensuite pour qu'elles restent lisibles par-dessus */
  let cercles = "", textes = "";
  for (const t of ordre) {
    const p = placerTrain(t);
    if (!p) continue;
    const [x, y] = p;
    const retard = t.circ.retard > 0;
    cercles += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rayon}" fill="${esc(t.circ.compagnie.couleur)}" stroke="${retard ? "#ff5a3c" : "#fff"}" stroke-width="${retard ? 3 : 1.6}"/>`;
    if (!etiq.some(([px, py]) => Math.hypot(px - x, py - y) < 34) && (retard || !petit || etiq.length < 90)) {
      etiq.push([x, y]);
      textes += `<text x="${(x + rayon + 4).toFixed(1)}" y="${(y - rayon).toFixed(1)}">${esc(t.circ.numero)}${retard ? " +" + t.circ.retard : ""}</text>`;
    }
  }
  marqueurs = cercles + `<g fill="#F2B544" font-size="13" font-weight="800" stroke="${th.halo}" stroke-width="3.4" paint-order="stroke">${textes}</g>`;
  if (bilan) legende = bilan;
  else if (th.classement) {
    const PTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
    legende = legende.map((l) => ({ ...l, n: +((/(\d+) train/.exec(l.texte) || [])[1] || 0) })).sort((a, b) => b.n - a.n)
      .map((l, i) => ({ couleur: l.couleur, texte: `P${i + 1}  ${l.texte.replace(/ · .*$/, "")} · ${l.n} trains · ${PTS[i] || 0} pts` }));
  }
  let f1extra = "";
  if (th.classement && !bilan) {
    const top = legende.filter((l) => /^P\d/.test(l.texte)).slice(0, 3);
    const px = W - 400, py = 84;
    const nomEq = (l) => l.texte.replace(/^P\d+\s+/, "").replace(/ · .*$/, "");
    const ptsEq = (l) => (/(\d+) pts/.exec(l.texte) || [])[1] || "0";
    const marches = [[1, 62, 0], [0, 92, 1], [2, 42, 2]]; /* ordre d'affichage P2, P1, P3 */
    let pod = `<rect x="${px - 14}" y="${py - 10}" width="394" height="196" rx="6" fill="${th.mer}" fill-opacity="0.88" stroke="${th.accent}" stroke-width="2"/><text x="${px + 4}" y="${py + 14}" font-size="15" font-weight="800" fill="${th.accent}" letter-spacing="2">PODIUM</text>`;
    marches.forEach(([idx, h, pos]) => {
      const l = top[idx]; if (!l) return;
      const x = px + pos * 126, base = py + 176;
      pod += `<rect x="${x}" y="${base - h}" width="118" height="${h}" fill="${esc(l.couleur)}"/><text x="${x + 59}" y="${base - h + 34}" font-size="30" font-weight="900" text-anchor="middle" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${idx + 1}</text><text x="${x + 59}" y="${base - h - 22}" font-size="12" font-weight="800" text-anchor="middle" fill="${th.texte}">${esc(nomEq(l).toUpperCase().slice(0, 17))}</text><text x="${x + 59}" y="${base - h - 7}" font-size="12" text-anchor="middle" fill="${th.texteSec}">${ptsEq(l)} pts</text>`;
    });
    f1extra += `<g>${pod}</g>`;
    /* tableau des temps (tour de chronométrage) à gauche */
    const tous = legende.filter((l) => /^P\d/.test(l.texte));
    const nTr = (l) => +((/(\d+) train/.exec(l.texte) || [])[1] || 0);
    const code = (l) => nomEq(l).normalize("NFD").replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase().padEnd(3, "X");
    const lead = tous.length ? nTr(tous[0]) : 0;
    let tour = `<rect x="22" y="${py - 10}" width="236" height="${34 + tous.length * 28}" rx="6" fill="${th.mer}" fill-opacity="0.9" stroke="${th.accent}" stroke-width="2"/><text x="38" y="${py + 14}" font-size="14" font-weight="900" fill="${th.accent}" letter-spacing="2">TABLEAU DES TEMPS</text>`;
    tous.forEach((l, i) => {
      const y = py + 28 + i * 28;
      const ecart = i === 0 ? "LEADER" : "+" + (lead - nTr(l)) + " tr.";
      tour += `<rect x="30" y="${y}" width="26" height="22" fill="#fff"/><text x="43" y="${y + 17}" font-size="15" font-weight="900" text-anchor="middle" fill="#111">${i + 1}</text><rect x="58" y="${y}" width="6" height="22" fill="${esc(l.couleur)}"/><text x="74" y="${y + 17}" font-size="16" font-weight="900" fill="${th.texte}" letter-spacing="1">${code(l)}</text><text x="248" y="${y + 17}" font-size="13" font-weight="700" text-anchor="end" fill="${i === 0 ? "#f2c500" : th.texteSec}">${ecart}</text>`;
    });
    f1extra += `<g>${tour}</g>`;
    /* zones DRS sur les LGV les plus longues */
    const lgv = r.aretes.filter((a) => a.mode === "g").map((a) => [f(a.a), f(a.b)]).map(([a, b]) => ({ m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l: Math.hypot(a[0] - b[0], a[1] - b[1]) })).sort((a, b) => b.l - a.l);
    const posesDrs = [];
    for (const e of lgv) {
      if (posesDrs.length >= 6 || e.l < 60) break;
      if (posesDrs.some((q) => Math.hypot(q[0] - e.m[0], q[1] - e.m[1]) < 120)) continue;
      posesDrs.push(e.m);
      f1extra += `<g transform="translate(${e.m[0].toFixed(1)},${(e.m[1] + 24).toFixed(1)})"><rect x="-22" y="-10" width="44" height="18" rx="4" fill="#00c853" stroke="#fff" stroke-width="1.4"/><text y="4" font-size="12" font-weight="900" text-anchor="middle" fill="#04200f">DRS</text></g>`;
    }
    /* radio d'écurie du leader */
    if (top[0]) {
      const citations = ["Box, box, box !", "Le train a du retard ? C'est la stratégie.", "Plan B… non, plan C. Plan D, même.", "J'ai un souci de moteur, je le sens.", "Tu me confirmes que c'est bien le bon quai ?", "Laisse-le passer… non, ne le laisse pas passer.", "Les pneus sont finis. Enfin, les rails."];
      const q = citations[(top[0].texte.length * 7 + (top[0].couleur.charCodeAt(2) || 0)) % citations.length];
      const bx = W / 2 - 270, by = H - 74;
      f1extra += `<g><rect x="${bx}" y="${by}" width="540" height="50" rx="8" fill="${th.mer}" fill-opacity="0.92" stroke="${esc(top[0].couleur)}" stroke-width="3"/><text x="${bx + 16}" y="${by + 20}" font-size="12" font-weight="900" fill="${th.accent}" letter-spacing="2">TEAM RADIO · ${esc(nomEq(top[0]).toUpperCase())}</text><text x="${bx + 16}" y="${by + 40}" font-size="17" font-style="italic" fill="${th.texte}">« ${esc(q)} »</text></g>`;
    }
    const meilleur = [...r.aretes].sort((a, b) => b.n - a.n)[0];
    if (meilleur) {
      const [ax, ay] = f(meilleur.a), [bx, by] = f(meilleur.b), mx = (ax + bx) / 2, my = (ay + by) / 2;
      f1extra += `<g transform="translate(${mx.toFixed(1)},${(my - 26).toFixed(1)})" font-size="12" font-weight="900"><rect x="-84" y="-14" width="168" height="22" rx="11" fill="#9b30ff" stroke="#fff" stroke-width="1.5"/><text y="2" text-anchor="middle" fill="#fff" letter-spacing="1">TOUR LE PLUS RAPIDE</text></g>`;
    }
    const pole = gs[0];
    if (pole) {
      const [gx, gy] = f(pole.p);
      f1extra += `<g transform="translate(${gx.toFixed(1)},${gy.toFixed(1)})"><path d="M0 0V-34" stroke="#fff" stroke-width="2"/><path d="M0 -34h30v18H0z" fill="url(#dam)"/><text x="36" y="-20" font-size="12" font-weight="900" fill="${th.texte}" stroke="${th.halo}" stroke-width="3" paint-order="stroke">POLE POSITION</text></g>`;
    }
  }
  if (!bilan && r.aretes.some((a) => a.mode === "g")) legende = legende.concat([{ couleur: "#8A8F98", texte: "tireté : ligne à grande vitesse (LGV)" }]);
  const lg = legende
    .map((l, i) => `<g transform="translate(36,${H - 30 - (legende.length - 1 - i) * 24})"><rect width="22" height="8" rx="4" fill="${esc(l.couleur)}" y="-8"/><text x="32" y="0">${esc(l.texte)}</text></g>`)
    .join("");
  const damier = th.damier ? `<defs><pattern id="dam" width="16" height="12" patternUnits="userSpaceOnUse"><rect width="16" height="12" fill="#fff"/><rect width="8" height="6" fill="#111"/><rect x="8" y="6" width="8" height="6" fill="#111"/></pattern></defs><rect y="52" width="${W}" height="12" fill="url(#dam)"/>` : "";
  if (th.lueur) lignes = lignes.replace(/stroke-width="[\d.]+"/g, 'stroke-width="9"').replace(/ opacity="[\d.]+"/g, ' opacity="0.14"') + lignes;
  /* sur parchemin les traits clairs (jaune, vert) se perdent : un contour sombre les détache du fond */
  if (th.fantasy || th.pas) lignes = lignes.replace(/stroke="[^"]*"/g, `stroke="${th.cote}"`).replace(/stroke-width="([\d.]+)"/g, (m, w) => `stroke-width="${(+w + 2.2).toFixed(1)}"`).replace(/ opacity="[\d.]+"/g, ' opacity="0.3"') + lignes;
  const empr = th.pas ? traces.map((t) => fondCarte.empreintes(t.pp, th.cadre)).join("") : "";
  const tc = th.enteteTexte || th.texte;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${th.police}">
${fond}
<clipPath id="carte"><rect y="67" width="${W}" height="${H - 67}"/></clipPath>
<g clip-path="url(#carte)">${empr}${lignes}<g fill="none" stroke="${th.texte}" stroke-width="1.6" opacity="0.9">${reperes}</g>${points}${V.surcouche || ""}${f1extra}
<g fill="${th.texte}" font-size="14.5" font-weight="600"${th.italique ? ' font-style="italic"' : ""} stroke="${th.halo}" stroke-width="3.6" paint-order="stroke">${etiquettes}</g>
<g>${marqueurs}</g></g>
<rect width="${W}" height="64" fill="${th.entete}"/>${damier}<rect y="64" width="${W}" height="3" fill="${th.accent}"/>
<text x="36" y="40" fill="${tc}" font-size="26" font-weight="800" letter-spacing="1.5"${th.italique ? ' font-style="italic"' : ""}>${esc(th.maj ? titre.toUpperCase() : titre)}</text>
<text x="${W - 36}" y="40" fill="${th.enteteTexte ? th.enteteTexte : th.texteSec}" font-size="15" text-anchor="end">${esc(sous)}</text>${th.classement ? `<g transform="translate(${W / 2 - 120},18)" font-size="11" font-weight="900" text-anchor="middle"><rect width="76" height="9" fill="#9b30ff"/><rect x="82" width="76" height="9" fill="#00c853"/><rect x="164" width="76" height="9" fill="#f2c500"/><text x="38" y="24" fill="${th.texteSec}">S1</text><text x="120" y="24" fill="${th.texteSec}">S2</text><text x="202" y="24" fill="${th.texteSec}">S3</text></g>` : ""}
<g fill="${th.texte}" font-size="15" font-weight="600" stroke="${th.halo}" stroke-width="3.4" paint-order="stroke">${lg}</g>
</svg>`;
}

async function png(s, { max = 9 * 1024 * 1024 } = {}) {
  const h = +/height="(\d+)"/.exec(s)[1], w = +/width="(\d+)"/.exec(s)[1];
  const bg = (/<rect width="\d+" height="\d+" fill="(#[0-9a-fA-F]{3,6})"/.exec(s) || [])[1] || "#14171c";
  const html = `<!doctype html><body style="margin:0;background:${bg}">${s}</body>`;
  let echelle = +process.env.CARTE_ECHELLE || Math.min(3, Math.round((4200 / w) * 10) / 10);
  let buf = await capture({ html, width: w, height: h, echelle });
  /* Discord refuse les fichiers trop lourds : on retombe sur une définition plus petite */
  while (buf.length > max && echelle > 1) { echelle = Math.max(1, echelle - 0.5); buf = await capture({ html, width: w, height: h, echelle }); }
  return buf;
}

function legendeCies(d, compagnie, compte) {
  return d.compagnies.filter((c) => !compagnie || c.id === compagnie).map((c) => ({ couleur: c.couleur, texte: `${c.nom}${compte && compte[c.id] != null ? " · " + compte[c.id] : ""}` }));
}

/* Sous-réseau limité à un cadre [lat0, lat1, lon0, lon1] (mêmes tracés, calculés une seule fois) */
function restreindre(r, b, nom) {
  const gares = new Map([...r.gares].filter(([, g]) => dans(b, g.p)));
  return { ...r, aretes: r.aretes.filter((a) => dans(b, a.a) || dans(b, a.b)), gares, cadre: b, region: nom };
}

/* Vues détaillées : la vue d'ensemble ne peut nommer qu'une partie des gares ; on ajoute des cadres sur les zones où des gares
   restent sans nom, jusqu'à ce que chacune soit nommée sur au moins une image (au plus `max` vues). */
function zonesDetail(r, titre, nommees, rendu, max = 9) {
  const toutes = [...r.gares.values()];
  const vues = [];
  let sans = toutes.filter((g) => !nommees.has(g.cle));
  const impossibles = new Set();
  if (!toutes.length) return { vues, impossibles: [] };
  let [la0, la1, lo0, lo1] = [90, -90, 180, -180];
  for (const g of toutes) { la0 = Math.min(la0, g.p[0]); la1 = Math.max(la1, g.p[0]); lo0 = Math.min(lo0, g.p[1]); lo1 = Math.max(lo1, g.p[1]); }
  while (sans.length && vues.length < max) {
    let retenu = null;
    for (const frac of [0.36, 0.24, 0.15, 0.09]) {
      const dla = Math.max(0.35, (la1 - la0) * frac), dlo = Math.max(0.5, (lo1 - lo0) * frac);
      let meilleur = null;
      for (let a = la0 - dla / 2; a <= la1; a += dla / 2)
        for (let o = lo0 - dlo / 2; o <= lo1; o += dlo / 2) {
          const b = [a, a + dla, o, o + dlo];
          const n = sans.filter((g) => dans(b, g.p)).length;
          if (n && (!meilleur || n > meilleur.n)) meilleur = { b, n };
        }
      if (!meilleur) break;
      const sortie = {};
      const sr = restreindre(r, meilleur.b, null);
      rendu(sr, sortie, "dry");
      const nouvelles = sans.filter((g) => dans(meilleur.b, g.p) && sortie.nommees.has(g.cle));
      if (nouvelles.length && (nouvelles.length >= meilleur.n * 0.8 || frac === 0.09)) { retenu = { b: meilleur.b, nouvelles }; break; }
      if (nouvelles.length && !retenu) retenu = { b: meilleur.b, nouvelles };
    }
    if (!retenu) { for (const g of sans) impossibles.add(g.cle); break; }
    const dedans = sans.filter((g) => dans(retenu.b, g.p)).sort((x, y) => y.n - x.n);
    vues.push({ b: retenu.b, ville: dedans[0] ? dedans[0].nom : "", nouvelles: retenu.nouvelles.length });
    for (const g of retenu.nouvelles) nommees.add(g.cle);
    sans = sans.filter((g) => !nommees.has(g.cle));
  }
  for (const g of sans) impossibles.add(g.cle);
  return { vues, impossibles: [...impossibles] };
}

const TITRES_VUE = { dominante: "Compagnie dominante par région", risk: "Conquête des régions", chaleur: "Carte de chaleur", atteignable: "Jusqu'où en N h", deserts: "Déserts ferroviaires", meteo: "Météo des rails", voyageurs: "Voyageurs transportés (estimation)" };

/* vue : reseau | dominante | risk | chaleur | atteignable | deserts | meteo (options : gare, t0, heures pour « atteignable ») */
async function rendreReseau(d, { compagnie = null, region = null, now, details = true, style = "classique", noms = false, vue = "reseau", gare = null, t0 = null, heures = 3 } = {}) {
  let r = reseau(d, { compagnie, region });
  /* « Jusqu'où en N h » : la carte se resserre sur les gares atteignables */
  if (vue === "atteignable" && gare) {
    const tot = vues.atteignables(d, cleGare(gare), t0 ?? now, (t0 ?? now) + heures * 60, (c) => correspondanceMin(c));
    const pts = [...r.gares.values()].filter((g) => tot.has(g.cle)).map((g) => g.p);
    if (pts.length >= 2) {
      const m = 0.6;
      const b = [Math.min(...pts.map((p) => p[0])) - m, Math.max(...pts.map((p) => p[0])) + m, Math.min(...pts.map((p) => p[1])) - m, Math.max(...pts.map((p) => p[1])) + m];
      r = reseau(d, { compagnie, region, zone: { b, nom: null } });
    }
  }
  const legende = () => legendeCies(d, compagnie, Object.fromEntries(d.compagnies.map((c) => [c.id, nbTrains(d.circulations.filter((x) => x.compagnie.id === c.id)) + " trains"])));
  const titre = "Réseau des compagnies" + (r.region ? " · " + r.region : "");
  let vueFn = null;
  if (vue === "atteignable") vueFn = vues.atteignable(d, { gare, t0: t0 ?? now, heures, minCorr: (c) => correspondanceMin(c) });
  else if (vue !== "reseau" && vues[vue]) vueFn = (rr, f, bo, th, W) => vues[vue](rr, f, bo, th, W);
  if (vueFn) details = false;
  /* une seule grande carte : on agrandit le canevas jusqu'à ce que toutes les gares soient nommées (les polices gardent leur taille) */
  const base = largeurCarte(r.gares.size);
  let sortie, s;
  for (const w of [...new Set([base, 2400, 3000, 3600])].filter((w) => w >= base)) {
    sortie = {};
    s = svg({ titre, sous: `${r.gares.size} gares · ${r.aretes.length} liaisons · ${hhmm(now)}`, r, legende: legende(), sortie, largeur: w, style, noms, vue: vueFn });
    if (sortie.nommees.size >= (sortie.aNommer ?? r.gares.size)) break;
  }
  if (fondCarte.style(style).pixel) {
    /* style rétro : le fond est rendu en petit puis agrandi sans lissage (gros pixels) */
    const opts = { titre, sous: "", r, legende: legende(), sortie: {}, largeur: sortie.largeurUtilisee || base, style, noms, vue: vueFn };
    const fondSvgStr = svg({ ...opts, soloFond: true });
    const W0 = +/width="(\d+)"/.exec(fondSvgStr)[1], H0 = +/height="(\d+)"/.exec(fondSvgStr)[1];
    const petit = fondSvgStr.replace(/width="\d+" height="\d+"/, `width="${Math.round(W0 / 7)}" height="${Math.round(H0 / 7)}"`);
    const buf = await capture({ html: `<!doctype html><body style="margin:0">${petit}</body>`, width: Math.round(W0 / 7), height: Math.round(H0 / 7), echelle: 1 });
    sortie = {};
    s = svg({ ...opts, sous: `${r.gares.size} gares · ${r.aretes.length} liaisons · ${hhmm(now)}`, sortie, fondImage: "data:image/png;base64," + buf.toString("base64") });
  }
  const out = { png: null, details: [], vueEnsemble: sortie.nommees.size, gares: r.gares.size, liaisons: r.aretes.length, sansPosition: r.sansPosition, nommees: 0, sansNom: [] };
  const nommees = new Set(sortie.nommees);
  const svgDetail = (sr, so, t) => svg({ titre: titre + (t === "dry" ? "" : " · vue " + t), sous: `${sr.gares.size} gares · ${hhmm(now)}`, r: sr, legende: legende(), sortie: so, style, noms, vue: vueFn });
  let plan = { vues: [], impossibles: [] };
  if (details && r.gares.size > 0) plan = zonesDetail(r, titre, nommees, svgDetail);
  out.nommees = nommees.size;
  out.sansNom = plan.impossibles.map((k) => (r.gares.get(k) || {}).nom).filter(Boolean);
  out.png = await png(s);
  let total = out.png.length;
  for (let k = 0; k < plan.vues.length; k++) {
    const v = plan.vues[k];
    const sr = restreindre(r, v.b, null);
    const buf = await png(svgDetail(sr, {}, `${k + 1}/${plan.vues.length}`), { max: Math.max(1, 9.5 * 1024 * 1024 - total) });
    total += buf.length;
    out.details.push({ png: buf, ville: v.ville, nouvelles: v.nouvelles });
  }
  return out;
}

/* Trains dont la gare précédente ou suivante est dans la région (tous si pas de région) */
function trainsDeRegion(trains, region) {
  const R = region && REGIONS[region];
  if (!R) return trains;
  return trains.filter((t) => [t.precedent, t.suivant].some((a) => { const p = coordonnees(a.gare, null); return p && dans(R.b, p); }));
}

async function rendreEnLigne(d, trains, { compagnie = null, region = null, now, style = "classique", noms = false } = {}) {
  const r = reseau(d, { compagnie, region });
  trains = trainsDeRegion(trains, region);
  const s = svg({
    titre: "Trains en ligne" + (r.region ? " · " + r.region : ""),
    sous: `${trains.length} train${trains.length > 1 ? "s" : ""} · positions estimées d'après les horaires · ${hhmm(now)}`,
    r,
    trains,
    tamise: true, style, noms,
    legende: legendeCies(d, compagnie).concat([{ couleur: "#ff5a3c", texte: "contour rouge : train en retard" }]),
  });
  return { png: await png(s), sansPosition: r.sansPosition };
}

/* Parcours d'un train : distance le long des voies, avec les tronçons LGV repérés, et la distance qu'ils auraient
   par la ligne classique → { km, kmClassique, lgv } ou null si une gare est inconnue. */
function parcours(c) {
  let km = 0, kmClassique = 0, lgv = false, prec = null;
  for (const a of c.arrets) {
    const p = coordonnees(a.gare, prec ? prec.p : null);
    if (!p) return null;
    if (prec && prec.cle !== a.cle) {
      const mode = modeTroncon(prec.p, p, prec.t, a.arr ?? a.dep, prec.cle, a.cle);
      const droit = rails.km(prec.p[0], prec.p[1], p[0], p[1]);
      const long = (m) => { const ch = rails.chemin(prec.p, p, { grandeVitesse: m === "g" }); return ch ? rails.longueur(ch) : droit * 1.15; };
      const l = long(mode);
      km += l;
      if (mode === "g") { lgv = true; kmClassique += long(""); } else kmClassique += l;
    }
    prec = { cle: a.cle, p, t: a.dep ?? a.arr };
  }
  return km ? { km: Math.round(km), kmClassique: Math.round(kmClassique), lgv } : null;
}

/* Le point [lat, lon] est-il dans la région `id` (contours administratifs réels pour les régions françaises, sinon rectangle) ? */
function dansLaRegion(id, p) {
  const R = REGIONS[id];
  if (!R || !p) return false;
  if (!dans(R.b, p)) return false;
  const reel = R.admin ? fondCarte.dansRegion(R.admin, p[0], p[1], 0) : null;
  return reel === null ? true : reel;
}

module.exports = { dansLaRegion, nbTrains, REGIONS, trainsDeRegion, reseau, rendreReseau, rendreEnLigne, projection, tracerChemins, parcours, modeTroncon };
