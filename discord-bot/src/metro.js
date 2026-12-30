"use strict";
/* « Plan de métro » du réseau : gares calées sur une grille, liaisons tracées en horizontales, verticales et diagonales à 45°,
   compagnies côte à côte sur les tronçons communs, correspondances en gros ronds. Aucun fond de carte. */
const carte = require("./carte");
const fond = require("./fond");
const { nomPlat } = require("./plats");
const { hhmm } = require("./temps");
const { capture } = require("./browser");

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const cleP = (p) => p.join(",");

/* Chemin octilinéaire de a à b (points de la grille) : tronçon droit puis diagonale */
function octilineaire(a, b, inverse = false) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const sx = Math.sign(dx), sy = Math.sign(dy);
  const ax = Math.abs(dx), ay = Math.abs(dy);
  const diag = Math.min(ax, ay);
  if (!diag || ax === ay) return [a, b];
  /* variante normale : droit puis diagonale ; variante inverse : diagonale puis droit */
  if (inverse) return [a, ax > ay ? [a[0] + sx * diag, a[1] + sy * diag] : [a[0] + sx * diag, a[1] + sy * diag], b];
  return [a, ax > ay ? [a[0] + sx * (ax - diag), a[1]] : [a[0], a[1] + sy * (ay - diag)], b];
}
/* distance d'un point à un segment */
function distSeg(p, a, b) {
  const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy;
  const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L)) : 0;
  return Math.hypot(p[0] - (a[0] + t * vx), p[1] - (a[1] + t * vy));
}
/* un segment coupe-t-il la boîte [x0,y0,x1,y1] ? (échantillonnage) */
function coupeBoite(a, b, bx) {
  const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6));
  for (let i = 0; i <= n; i++) {
    const x = a[0] + ((b[0] - a[0]) * i) / n, y = a[1] + ((b[1] - a[1]) * i) / n;
    if (x >= bx[0] - 2 && x <= bx[2] + 2 && y >= bx[1] - 2 && y <= bx[3] + 2) return true;
  }
  return false;
}

async function rendre(d, { compagnie = null, region = null, now, style = "classique", noms = false } = {}) {
  const r = carte.reseau(d, { compagnie, region });
  if (!r.gares.size) return null;
  const th = fond.style(style);
  /* plus il y a de gares, plus la grille est large : un nom (~110 px) doit tenir entre deux gares voisines */
  const W = r.gares.size > 150 ? 3300 : r.gares.size > 60 ? 2400 : 1700;
  const G = r.gares.size > 150 ? 58 : r.gares.size > 60 ? 58 : 56;
  const bas = 40 + Math.max(0, (d.compagnies.length) * 26);
  const { f, H, W: Wn } = carte.projection([...r.gares.values()].map((g) => g.p), 70, null, bas, W);
  /* calage sur la grille : les gares les plus importantes gardent leur place, les autres cherchent la case libre la plus proche */
  const pris = new Map(), pos = new Map();
  const colMax = Math.floor((Wn - 80) / G), ligMax = Math.floor((H - 90 - bas) / G);
  const gs = [...r.gares.values()].sort((a, b) => b.n - a.n);
  /* étirement des zones denses : chaque coordonnée est rapprochée de son rang (même nombre de gares par bande), en gardant l'ordre
     géographique. Lyon–Clermont ou le Benelux, très chargés, gagnent de la place ; les grands vides (Manche, Alpes) se resserrent. */
  const brut = new Map(gs.map((g) => [cleP(g.p), f(g.p)]));
  const egalise = (k, mix = 0.6) => {
    const v = [...brut.values()].map((p) => p[k]).sort((a, b) => a - b);
    const lo = v[0], hi = v[v.length - 1], n = v.length;
    return (x) => {
      const a = v.findIndex((q) => q >= x), b = v.length - 1 - [...v].reverse().findIndex((q) => q <= x);
      const rang = n > 1 ? ((a + b) / 2) / (n - 1) : 0.5;
      return (1 - mix) * x + mix * (lo + rang * (hi - lo));
    };
  };
  const ex = egalise(0), ey = egalise(1);
  const proj = (g) => { const [x, y] = brut.get(cleP(g.p)); return [ex(x), ey(y)]; };
  for (const g of gs) {
    const [x, y] = proj(g);
    const c0 = Math.max(1, Math.min(colMax, Math.round(x / G))), l0 = Math.max(1, Math.min(ligMax, Math.round((y - 70) / G)));
    let choix = null;
    for (let rayon = 0; rayon < 10 && !choix; rayon++) {
      let meilleur = null;
      for (let dc = -rayon; dc <= rayon; dc++) for (let dl = -rayon; dl <= rayon; dl++) {
        if (Math.max(Math.abs(dc), Math.abs(dl)) !== rayon) continue;
        const c = c0 + dc, l = l0 + dl;
        if (c < 1 || l < 1 || c > colMax || l > ligMax || pris.has(c + "," + l)) continue;
        const dd = dc * dc + dl * dl;
        if (!meilleur || dd < meilleur.dd) meilleur = { c, l, dd };
      }
      if (meilleur) choix = meilleur;
    }
    if (!choix) continue;
    pris.set(choix.c + "," + choix.l, g.cle);
    pos.set(cleP(g.p), [choix.c * G, 70 + choix.l * G]);
  }
  /* liaisons : un faisceau par paire de gares, compagnies côte à côte.
     Un « raccourci » (train sans arrêt entre deux gares éloignées) est omis quand la même compagnie dessine déjà le trajet
     par des gares intermédiaires : sur un plan de métro on relie les gares voisines, pas les extrémités. */
  const faisceaux = new Map();
  const raccourcis = new Set();
  for (const co of new Set(r.aretes.map((a) => a.cie.nom))) {
    const sous = r.aretes.filter((a) => a.cie.nom === co);
    const ch = carte.tracerChemins(sous, { mini: 25, tolerance: 1.35 });
    const dk = (a, b) => Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 111 * Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180));
    for (const [k, chemin] of ch) {
      /* on n'omet que la liaison la plus longue de son détour : jamais un tronçon court qui ferait perdre la connexion */
      const D = dk(chemin[0], chemin[chemin.length - 1]);
      if (chemin.slice(1).every((q, i) => dk(chemin[i], q) < D)) raccourcis.add(co + "|" + k);
    }
  }
  for (const a of r.aretes) {
    if (raccourcis.has(a.cie.nom + "|" + cleP(a.a) + "|" + cleP(a.b))) continue;
    const u = pos.get(cleP(a.a)), v = pos.get(cleP(a.b));
    if (!u || !v || (u[0] === v[0] && u[1] === v[1])) continue;
    const k = cleP(a.a) < cleP(a.b) ? cleP(a.a) + "|" + cleP(a.b) : cleP(a.b) + "|" + cleP(a.a);
    if (!faisceaux.has(k)) faisceaux.set(k, { u, v, cies: new Map() });
    const F = faisceaux.get(k);
    if (!F.cies.has(a.cie.nom)) F.cies.set(a.cie.nom, a.cie);
  }
  const PAS = 5;
  let lignes = "";
  const segments = [];
  const occupe = [...pos.values()];
  const traverse = (pts, u, v) => occupe.some((q) => q !== u && q !== v && pts.some((p, i) => i && distSeg(q, pts[i - 1], p) < 3));
  const nomsCies = [...new Set(r.aretes.map((a) => a.cie.nom))].sort();
  for (const F of faisceaux.values()) {
    let base = octilineaire(F.u, F.v);
    if (base.length > 2 && traverse(base, F.u, F.v)) { const alt = octilineaire(F.u, F.v, true); if (!traverse(alt, F.u, F.v)) base = alt; }
    const liste = [...F.cies.values()].sort((a, b) => a.nom.localeCompare(b.nom));
    liste.forEach((c, i) => {
      const dec = (i - (liste.length - 1) / 2) * PAS;
      const pts = base.map((p, j) => {
        const pr = base[Math.max(0, j - 1)], su = base[Math.min(base.length - 1, j + 1)];
        let tx = su[0] - pr[0], ty = su[1] - pr[1];
        const L = Math.hypot(tx, ty) || 1;
        tx /= L; ty /= L;
        return [p[0] - ty * dec, p[1] + tx * dec];
      });
      for (let i = 1; i < pts.length; i++) segments.push([pts[i - 1], pts[i]]);
      lignes += `<path d="M${pts.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L")}" fill="none" stroke="${esc(c.couleur)}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>`;
    });
  }
  /* gares : correspondances (plusieurs compagnies ou gros trafic) en gros ronds, autres en petits ronds, noms sans chevauchement */
  const boites = [];
  const libre = (b) => !boites.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  let ronds = "", textes = "";
  const maxN = Math.max(1, ...gs.map((g) => g.n));
  let nommees = 0;
  for (const g of gs) {
    const p = pos.get(cleP(g.p));
    if (!p) continue;
    const [x, y] = p;
    const grosse = g.cies.size >= 2 || g.n > maxN * 0.3;
    const ray = grosse ? 8 : 4.4;
    ronds += `<circle cx="${x}" cy="${y}" r="${ray}" fill="${th.gare === th.mer ? "#fff" : th.gare}" stroke="${th.gareContour}" stroke-width="${grosse ? 3 : 2}"/>`;
    const nom = noms ? nomPlat(g.nom) : g.nom;
    const l = nom.length * 7.6 + 6, h = 17;
    const essais = [[x + ray + 4, y - h / 2, "start", x + ray + 6], [x - ray - 4 - l, y - h / 2, "end", x - ray - 6], [x - l / 2, y - ray - h - 3, "middle", x], [x - l / 2, y + ray + 4, "middle", x],
      [x + ray + 2, y - h - ray, "start", x + ray + 4], [x + ray + 2, y + ray - 2, "start", x + ray + 4], [x - ray - 2 - l, y - h - ray, "end", x - ray - 4], [x - ray - 2 - l, y + ray - 2, "end", x - ray - 4]];
    const valide = (b) => !(b[0] < 6 || b[2] > Wn - 6 || b[1] < 74 || !libre(b));
    /* d'abord une place sans ligne dessous, sinon une place libre quelconque */
    const choisi = essais.find(([bx, by]) => { const b = [bx, by, bx + l, by + h]; return valide(b) && !segments.some(([p, q]) => coupeBoite(p, q, b)); })
      || essais.find(([bx, by]) => valide([bx, by, bx + l, by + h]));
    if (choisi) {
      const [bx, by, ancre, tx] = choisi;
      boites.push([bx, by, bx + l, by + h]); nommees++;
      textes += `<text x="${tx.toFixed(1)}" y="${(by + h - 4).toFixed(1)}" text-anchor="${ancre}">${esc(nom)}</text>`;
    }
  }
  const lg = nomsCies.map((n, i) => {
    const c = r.aretes.find((a) => a.cie.nom === n).cie;
    return `<g transform="translate(36,${H - 30 - (nomsCies.length - 1 - i) * 26})"><rect width="30" height="8" rx="4" fill="${esc(c.couleur)}" y="-8"/><text x="42" y="0">${esc(n)}</text></g>`;
  }).join("");
  const s = `<svg xmlns="http://www.w3.org/2000/svg" width="${Wn}" height="${H}" viewBox="0 0 ${Wn} ${H}" font-family="${th.police}">
<rect width="${Wn}" height="${H}" fill="${th.mer}"/>
<g>${lignes}</g><g>${ronds}</g>
<g fill="${th.texte}" font-size="14.5" font-weight="600" stroke="${th.mer}" stroke-width="3.6" paint-order="stroke">${textes}</g>
<rect width="${Wn}" height="64" fill="${th.entete}"/><rect y="64" width="${Wn}" height="3" fill="${th.accent}"/>
<text x="36" y="40" fill="${th.enteteTexte || th.texte}" font-size="26" font-weight="800" letter-spacing="1.5">${esc("PLAN DU RÉSEAU")}</text>
<text x="${Wn - 36}" y="40" fill="${th.enteteTexte || th.texteSec}" font-size="15" text-anchor="end">${esc(`${r.gares.size} gares · schéma, distances non respectées · ${hhmm(now)}`)}</text>
<g fill="${th.texte}" font-size="15" font-weight="600" stroke="${th.mer}" stroke-width="3.4" paint-order="stroke">${lg}</g>
</svg>`;
  return { png: await capture({ html: `<!doctype html><body style="margin:0;background:${th.mer}">${s}</body>`, width: Wn, height: H, echelle: Math.min(2.5, 4200 / Wn) }), nommees, gares: r.gares.size };
}

module.exports = { rendre, octilineaire };
