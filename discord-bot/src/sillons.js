"use strict";
/* Graphique des sillons (temps en abscisse, gares d'un axe en ordonnée) pour les trains de toutes les compagnies.
   Un axe = une ligne continue de gares (data/axes.json) ; un train n'est tracé que sur la partie de l'axe qu'il parcourt. */
const fs = require("fs");
const path = require("path");
const { cleGare, hhmm } = require("./temps");
const { capture } = require("./browser");
const { coordonnees } = require("./data");

const W = 1700;
const km = (a, b) => {
  const R = 6371, r = Math.PI / 180;
  const dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r;
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

let cache = null;
function axes() {
  if (cache) return cache;
  try { cache = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/axes.json"), "utf8")).axes || []; } catch { cache = []; }
  return cache;
}
const nomsGare = (g) => (Array.isArray(g) ? g : [g]);

/* Position de chaque gare de l'axe : distance cumulée (km) et clés de recherche */
function preparer(axe) {
  const st = axe.gares.map((g) => ({ nom: nomsGare(g)[0], cles: nomsGare(g).map(cleGare), km: 0 }));
  let prec = null, cumul = 0;
  for (const s of st) {
    const p = nomsGare(axe.gares[st.indexOf(s)]).map((n) => coordonnees(n)).find(Boolean) || null;
    if (prec && p) cumul += Math.max(5, km(prec, p));
    else if (prec) cumul += 25; /* position inconnue : espacement par défaut */
    s.km = cumul;
    if (p) prec = p;
  }
  return st;
}

/* Parcours des trains sur l'axe : pour chaque circulation, des séries de points [{t, i}] (t en minutes depuis minuit du jour 0,
   i = rang de la gare dans l'axe) toujours dans le même sens. */
function tracer(d, axe, { debut, fin, compagnie = null }) {
  const st = preparer(axe);
  const rang = new Map();
  st.forEach((s, i) => s.cles.forEach((c) => rang.set(c, i)));
  const trains = [];
  const vues = new Set();
  for (const c of d.circulations) {
    if (compagnie && c.compagnie.id !== compagnie) continue;
    const pts = [];
    for (const a of c.arrets) {
      const i = rang.get(a.cle);
      if (i == null) continue;
      vues.add(i);
      if (a.arr != null) pts.push({ t: a.arr, i });
      if (a.dep != null && a.dep !== a.arr) pts.push({ t: a.dep, i });
    }
    if (pts.length < 2) continue;
    /* découpe en séries monotones (un train qui revient sur ses pas fait deux séries) */
    let serie = [pts[0]], sens = 0;
    const series = [];
    for (let k = 1; k < pts.length; k++) {
      const s = Math.sign(pts[k].i - pts[k - 1].i);
      if (s !== 0 && sens !== 0 && s !== sens) { series.push(serie); serie = [pts[k - 1]]; sens = 0; }
      if (s !== 0) sens = s;
      serie.push(pts[k]);
    }
    series.push(serie);
    for (const sr of series) {
      if (new Set(sr.map((p) => p.i)).size < 2) continue;
      const t0 = sr[0].t, t1 = sr[sr.length - 1].t;
      if (t1 < debut || t0 > fin) continue;
      trains.push({ c, pts: sr });
    }
  }
  return { st, trains, vues };
}

function svg(d, axe, { debut, fin, compagnie = null, jour = null }) {
  const { st, trains, vues } = tracer(d, axe, { debut, fin, compagnie });
  const total = st[st.length - 1].km || 1;
  const gauche = 250, droite = 40, haut = 130, bas = 90;
  /* hauteur : proportionnelle aux distances, avec un espacement minimal pour garder les noms lisibles */
  let mini = Infinity;
  for (let i = 1; i < st.length; i++) mini = Math.min(mini, st[i].km - st[i - 1].km);
  const k = Math.max(700 / total, 30 / Math.max(1, mini));
  const ys = st.map((s) => haut + s.km * k);
  for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + 28);
  const H = Math.round(Math.min(2200, ys[ys.length - 1] + bas));
  const px = (t) => gauche + ((t - debut) / (fin - debut)) * (W - gauche - droite);
  let grille = "";
  const pas = fin - debut <= 8 * 60 ? 30 : 60;
  for (let t = Math.ceil(debut / pas) * pas; t <= fin; t += pas) {
    const x = px(t), plein = t % 60 === 0;
    grille += `<line x1="${x.toFixed(1)}" y1="${haut - 12}" x2="${x.toFixed(1)}" y2="${H - bas + 12}" stroke="${plein ? "#3a404a" : "#2a2f38"}" stroke-width="${plein ? 1.3 : 1}"/>`;
    if (plein || pas === 30) {
      const lab = hhmm(t) + (t >= 1440 ? " +1" : "");
      grille += `<text x="${x.toFixed(1)}" y="${haut - 22}" text-anchor="middle">${lab}</text><text x="${x.toFixed(1)}" y="${H - bas + 32}" text-anchor="middle">${lab}</text>`;
    }
  }
  let gares = "";
  st.forEach((s, i) => {
    const y = ys[i].toFixed(1);
    const vide = !vues.has(i);
    gares += `<line x1="${gauche}" y1="${y}" x2="${W - droite}" y2="${y}" stroke="#4a515c" stroke-width="1.4" stroke-dasharray="${vide ? "3 6" : "0"}"/><text x="${gauche - 14}" y="${(+y + 5).toFixed(1)}" text-anchor="end" fill="${vide ? "#6b7280" : "#E9E6E1"}" class="g">${esc(s.nom)}</text>`;
  });
  let lignes = "", numeros = "";
  const nbEtiq = trains.length <= 90;
  const cies = new Map();
  for (const { c, pts } of trains) {
    const couleur = c.compagnie.couleur;
    cies.set(c.compagnie.id, (cies.get(c.compagnie.id) || 0) + 1);
    const dd = pts.map((p, j) => (j ? "L" : "M") + px(p.t).toFixed(1) + " " + ys[p.i].toFixed(1)).join("");
    lignes += `<path d="${dd}" fill="none" stroke="${esc(couleur)}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" opacity="0.92"/>`;
    if (nbEtiq) {
      const p = pts.find((q) => q.t >= debut) || pts[0];
      const x = px(Math.max(debut, p.t));
      numeros += `<text x="${(x + 3).toFixed(1)}" y="${(ys[p.i] - 4).toFixed(1)}" fill="${esc(couleur)}" class="n">${esc(String(c.numero))}</text>`;
    }
  }
  const legende = d.compagnies
    .filter((c) => cies.has(c.id))
    .map((c, j) => `<g transform="translate(${gauche + j * 300},${H - 20})"><rect width="22" height="8" rx="4" fill="${esc(c.couleur)}" y="-8"/><text x="30" y="0" class="l">${esc(c.nom)} · ${cies.get(c.id)}</text></g>`)
    .join("");
  const manquantes = st.filter((_, i) => !vues.has(i)).map((s) => s.nom);
  const jourTxt = jour == null ? "" : (jour ? "demain · " : "aujourd'hui · ");
  const sous = `${jourTxt}${hhmm(debut)}${debut >= 1440 ? " (+1)" : ""} → ${hhmm(fin)}${fin >= 1440 ? " (+1)" : ""} · ${trains.length} train${trains.length > 1 ? "s" : ""}`;
  const s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Helvetica Neue,Arial,sans-serif">
<style>text{fill:#8A8F98;font-size:12px}.g{font-size:14px;font-weight:600}.n{font-size:10px;font-weight:700;paint-order:stroke;stroke:#14171c;stroke-width:2.5px}.l{fill:#E9E6E1;font-size:14px;font-weight:600}</style>
<defs><clipPath id="fen"><rect x="${gauche}" y="${haut - 12}" width="${W - gauche - droite}" height="${H - bas - haut + 24}"/></clipPath></defs>
<rect width="${W}" height="${H}" fill="#14171c"/>
<rect width="${W}" height="64" fill="#1E2229"/><rect y="64" width="${W}" height="3" fill="#C8461C"/>
<text x="36" y="40" style="fill:#E9E6E1;font-size:26px;font-weight:800;letter-spacing:1.5px">${esc(("Sillons · " + axe.nom).toUpperCase())}</text>
<text x="${W - 36}" y="40" text-anchor="end" style="font-size:15px">${esc(sous)}</text>
${grille}${gares}<g clip-path="url(#fen)">${lignes}</g>${numeros}${legende}
</svg>`;
  return { svg: s, H, trains: trains.length, manquantes };
}

async function rendre(d, axe, opts) {
  const r = svg(d, axe, opts);
  const png = await capture({ html: `<!doctype html><body style="margin:0;background:#14171c">${r.svg}</body>`, width: W, height: r.H, echelle: 2 });
  return { png, trains: r.trains, manquantes: r.manquantes };
}

module.exports = { axes, rendre, svg, tracer, preparer };
