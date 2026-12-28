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
function octilineaire(a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const sx = Math.sign(dx), sy = Math.sign(dy);
  const ax = Math.abs(dx), ay = Math.abs(dy);
  const diag = Math.min(ax, ay);
  if (!diag || ax === ay) return [a, b];
  const pts = [a];
  if (ax > ay) pts.push([a[0] + sx * (ax - diag), a[1]]);
  else pts.push([a[0], a[1] + sy * (ay - diag)]);
  pts.push(b);
  return pts;
}

async function rendre(d, { compagnie = null, region = null, now, style = "classique", noms = false } = {}) {
  const r = carte.reseau(d, { compagnie, region });
  if (!r.gares.size) return null;
  const th = fond.style(style);
  const W = r.gares.size > 150 ? 2600 : r.gares.size > 60 ? 1900 : 1400;
  const G = Math.round(W / (r.gares.size > 150 ? 60 : r.gares.size > 60 ? 44 : 34));
  const bas = 40 + Math.max(0, (d.compagnies.length) * 26);
  const { f, H, W: Wn } = carte.projection([...r.gares.values()].map((g) => g.p), 70, null, bas, W);
  /* calage sur la grille : les gares les plus importantes gardent leur place, les autres cherchent la case libre la plus proche */
  const pris = new Map(), pos = new Map();
  const colMax = Math.floor((Wn - 80) / G), ligMax = Math.floor((H - 90 - bas) / G);
  const gs = [...r.gares.values()].sort((a, b) => b.n - a.n);
  for (const g of gs) {
    const [x, y] = f(g.p);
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
  /* liaisons : un faisceau par paire de gares, compagnies côte à côte */
  const faisceaux = new Map();
  for (const a of r.aretes) {
    const u = pos.get(cleP(a.a)), v = pos.get(cleP(a.b));
    if (!u || !v || (u[0] === v[0] && u[1] === v[1])) continue;
    const k = cleP(a.a) < cleP(a.b) ? cleP(a.a) + "|" + cleP(a.b) : cleP(a.b) + "|" + cleP(a.a);
    if (!faisceaux.has(k)) faisceaux.set(k, { u, v, cies: new Map() });
    const F = faisceaux.get(k);
    if (!F.cies.has(a.cie.nom)) F.cies.set(a.cie.nom, a.cie);
  }
  const PAS = 5;
  let lignes = "";
  const nomsCies = [...new Set(r.aretes.map((a) => a.cie.nom))].sort();
  for (const F of faisceaux.values()) {
    const base = octilineaire(F.u, F.v);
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
    const essais = [[x + ray + 4, y - h / 2, "start", x + ray + 6], [x - ray - 4 - l, y - h / 2, "end", x - ray - 6], [x - l / 2, y - ray - h - 3, "middle", x], [x - l / 2, y + ray + 4, "middle", x]];
    for (const [bx, by, ancre, tx] of essais) {
      const b = [bx, by, bx + l, by + h];
      if (b[0] < 6 || b[2] > Wn - 6 || b[1] < 74 || !libre(b)) continue;
      boites.push(b); nommees++;
      textes += `<text x="${tx.toFixed(1)}" y="${(by + h - 4).toFixed(1)}" text-anchor="${ancre}">${esc(nom)}</text>`;
      break;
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
