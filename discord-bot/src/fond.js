"use strict";
/* Fond de carte (côtes, frontières, fleuves, lacs, noms de pays) et styles visuels des cartes du réseau.
   Données : data/fond-europe.json (Natural Earth 1:50m, domaine public), fabriquées par scripts/build-fond-europe.js. */
let cache = null;
const donnees = () => {
  if (cache) return cache;
  try { cache = require("../data/fond-europe.json"); } catch { cache = { terre: [], lacs: [], fleuves: [], pays: [], noms: [] }; }
  return cache;
};

/* Styles : couleurs + décor. `halo` = contour des textes (doit rappeler la couleur du fond). */
const STYLES = {
  classique: { nom: "Classique (sombre)", mer: "#14171c", terre: "#1a1e25", cote: "#434c5a", front: "#343c48", fleuve: "#27425c", lac: "#14171c", points: "#2c323c", pays: "#3a4350",
    texte: "#E9E6E1", texteSec: "#8A8F98", halo: "#14171c", entete: "#1E2229", accent: "#C8461C", gare: "#14171c", gareContour: "#E9E6E1", police: "Helvetica Neue,Arial,sans-serif", maj: true, grille: null },
  jour: { nom: "Jour (clair)", mer: "#cfe1ee", terre: "#f6f2ea", cote: "#7d92a4", front: "#b7aea0", fleuve: "#8fb4d1", lac: "#cfe1ee", points: "#e2dccf", pays: "#b0a898",
    texte: "#1f242b", texteSec: "#5a6573", halo: "#f6f2ea", entete: "#ffffff", accent: "#C8461C", gare: "#ffffff", gareContour: "#1f242b", police: "Helvetica Neue,Arial,sans-serif", maj: true, grille: null },
  maraudeur: { nom: "Carte du Maraudeur (parchemin)", mer: "#dcc796", terre: "#ecdfb8", cote: "#4a3317", front: "#8a6b3a", fleuve: "#6f8a96", lac: "#dcc796", points: "#c9b27a", pays: "#7a5c2e",
    texte: "#3a2812", texteSec: "#6a4f26", halo: "#ecdfb8", entete: "#3a2812", enteteTexte: "#ecdfb8", accent: "#8b1a1a", gare: "#ecdfb8", gareContour: "#3a2812", police: "Palatino,Georgia,'Times New Roman',serif", maj: false, italique: true, grille: null, pas: true, vignette: "#6b4a1c", cadre: "#3a2812" },
  avengers: { nom: "Avengers (écran tactique)", mer: "#050b16", terre: "#0a1730", cote: "#31d6ff", front: "#1d5a8a", fleuve: "#14507a", lac: "#050b16", points: "#143156", pays: "#2a6fa0",
    texte: "#d8f4ff", texteSec: "#6fb7d6", halo: "#050b16", entete: "#04101f", accent: "#31d6ff", gare: "#050b16", gareContour: "#31d6ff", police: "'Courier New',Consolas,monospace", maj: true, grille: "#31d6ff", hud: true },
  blueprint: { nom: "Plan technique (bleu)", mer: "#0e3a6b", terre: "#134a85", cote: "#dcebff", front: "#7fa8d8", fleuve: "#6fa6e0", lac: "#0e3a6b", points: "#2a62a3", pays: "#9cc0ea",
    texte: "#eef5ff", texteSec: "#a9c6ea", halo: "#134a85", entete: "#0a2d55", accent: "#ffffff", gare: "#134a85", gareContour: "#ffffff", police: "'Courier New',Consolas,monospace", maj: true, grille: "#ffffff", fin: true },
};
const style = (id) => STYLES[id] || STYLES.classique;

const f1 = (n) => n.toFixed(1);
/* Tracé d'une ligne ou d'un anneau (tableau plat [la, lo, la, lo…]) projeté par f ; null si hors de la fenêtre */
function chemin(flat, f, [la0, la1, lo0, lo1], ferme) {
  let dedans = false, d = "";
  for (let i = 0; i < flat.length; i += 2) {
    const la = flat[i], lo = flat[i + 1];
    if (la >= la0 - 3 && la <= la1 + 3 && lo >= lo0 - 3 && lo <= lo1 + 3) dedans = true;
    const [x, y] = f([la, lo]);
    d += (i ? "L" : "M") + f1(x) + " " + f1(y);
  }
  return dedans ? d + (ferme ? "Z" : "") : "";
}

/* SVG du fond : mer (rect), terre, frontières, côtes, lacs, fleuves, grille, noms de pays, décor du style. */
function fondSvg(th, f, bornes, W, H, points) {
  const D = donnees();
  const [la0, la1, lo0, lo1] = bornes;
  const path = (liste, ferme) => liste.map((l) => chemin(l, f, bornes, ferme)).filter(Boolean).join("");
  const echelleLon = Math.abs(f([46, 3])[0] - f([46, 2])[0]); /* px par degré de longitude */
  const fin = th.fin ? 0.8 : 1;
  let s = `<rect width="${W}" height="${H}" fill="${th.mer}"/>`;
  if (th.grille) {
    let g = "";
    for (let lo = Math.ceil(lo0); lo <= lo1; lo++) { const [x] = f([la0, lo]); g += `M${f1(x)} 0V${H}`; }
    for (let la = Math.ceil(la0); la <= la1; la++) { const [, y] = f([la, lo0]); g += `M0 ${f1(y)}H${W}`; }
    s += `<path d="${g}" fill="none" stroke="${th.grille}" stroke-width="${th.fin ? 0.8 : 0.7}" opacity="${th.fin ? 0.16 : 0.1}"/>`;
  }
  s += `<path d="${path(D.terre, true)}" fill="${th.terre}" fill-rule="evenodd"/>`;
  s += `<path d="${path(D.pays, true)}" fill="none" stroke="${th.front}" stroke-width="${1.1 * fin}" stroke-dasharray="6 4"/>`;
  s += `<path d="${path(D.terre, true)}" fill="none" stroke="${th.cote}" stroke-width="${(th.hud ? 2.2 : 1.7) * fin}" stroke-linejoin="round"${th.hud ? ' opacity="0.9"' : ""}/>`;
  if (th.hud) s += `<path d="${path(D.terre, true)}" fill="none" stroke="${th.cote}" stroke-width="7" opacity="0.1"/>`;
  s += `<path d="${path(D.lacs, true)}" fill="${th.lac}" stroke="${th.cote}" stroke-width="1"/>`;
  s += `<path d="${path(D.fleuves, false)}" fill="none" stroke="${th.fleuve}" stroke-width="${1.6 * fin}" stroke-linecap="round" stroke-linejoin="round"/>`;
  s += `<g fill="${th.points}">${points.map(([x, y]) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="1.3"/>`).join("")}</g>`;
  /* noms de pays, discrets, seulement ceux de taille notable et visibles */
  const grands = new Set(["France", "Allemagne", "Italie", "Espagne", "Royaume-Uni", "Suisse", "Belgique", "Pays-Bas", "Autriche", "Pologne", "Tchéquie", "Portugal", "Danemark", "Hongrie", "Slovénie", "Croatie", "Luxembourg"]);
  let noms = "";
  for (const [nom, la, lo] of D.noms) {
    if (!grands.has(nom) || la < la0 || la > la1 || lo < lo0 || lo > lo1) continue;
    if (nom === "Luxembourg" && echelleLon < 90) continue;
    const [x, y] = f([la, lo]);
    noms += `<text x="${f1(x)}" y="${f1(y)}" text-anchor="middle">${th.maj ? nom.toUpperCase() : nom}</text>`;
  }
  s += `<g fill="${th.pays}" font-size="${Math.max(15, Math.min(34, echelleLon * 0.42))}" font-weight="700" letter-spacing="${th.maj ? 6 : 3}" opacity="0.55"${th.italique ? ' font-style="italic"' : ""}>${noms}</g>`;
  /* rose des vents + échelle */
  const R = 34, cx = W - 80, cy = H - 90;
  s += `<g transform="translate(${cx},${cy})" stroke="${th.cote}" fill="none" opacity="0.8"><circle r="${R}" stroke-width="1.2"/><circle r="${R - 8}" stroke-width="0.7"/><path d="M0 ${-R - 8}L7 0L0 ${R + 8}L-7 0Z" fill="${th.cote}" fill-opacity="0.25" stroke-width="1.3"/><path d="M${-R - 8} 0L0 5L${R + 8} 0L0 -5Z" stroke-width="0.9"/><text y="${-R - 14}" text-anchor="middle" fill="${th.texte}" stroke="none" font-size="15" font-weight="800">N</text></g>`;
  const px100 = (echelleLon * 100) / (111.32 * Math.cos((((la0 + la1) / 2) * Math.PI) / 180)); /* 100 km en px */
  const pas = 100;
  s += `<g transform="translate(${W - 80 - R},${H - 36})" stroke="${th.texte}" stroke-width="2" fill="none" opacity="0.8"><path d="M0 -6V0H${f1(px100)}V-6"/></g><text x="${f1(W - 80 - R)}" y="${H - 46}" font-size="13" fill="${th.texte}" opacity="0.8">${pas} km</text>`;
  if (th.hud) {
    /* écran tactique : repères aux angles, anneaux concentriques au centre, réticule */
    const c = (x, y, sx, sy) => `<path d="M${x} ${y + sy * 46}V${y}H${x + sx * 46}" fill="none" stroke="${th.accent}" stroke-width="3"/>`;
    s += c(14, 78, 1, 1) + c(W - 14, 78, -1, 1) + c(14, H - 14, 1, -1) + c(W - 14, H - 14, -1, -1);
    const [mx, my] = [W / 2, H / 2];
    s += `<g fill="none" stroke="${th.accent}" opacity="0.1" stroke-width="1.4">${[120, 240, 380, 540, 740].map((r) => `<circle cx="${mx}" cy="${my}" r="${r}"/>`).join("")}<path d="M${mx - 800} ${my}H${mx + 800}M${mx} ${my - 800}V${my + 800}"/></g>`;
  }
  if (th.vignette) {
    s += `<defs><radialGradient id="vig" cx="50%" cy="50%" r="75%"><stop offset="55%" stop-color="${th.vignette}" stop-opacity="0"/><stop offset="100%" stop-color="${th.vignette}" stop-opacity="0.55"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#vig)"/>`;
  }
  if (th.cadre) s += `<rect x="12" y="76" width="${W - 24}" height="${H - 88}" fill="none" stroke="${th.cadre}" stroke-width="3"/><rect x="20" y="84" width="${W - 40}" height="${H - 104}" fill="none" stroke="${th.cadre}" stroke-width="1"/>`;
  return s;
}

/* Empreintes de pas (style Maraudeur) le long d'un tracé en pixels */
function empreintes(pp, couleur, pas = 38) {
  let reste = 0, gauche = 1, s = "";
  for (let i = 1; i < pp.length; i++) {
    const [x0, y0] = pp[i - 1], [x1, y1] = pp[i];
    const L = Math.hypot(x1 - x0, y1 - y0);
    if (!L) continue;
    const ux = (x1 - x0) / L, uy = (y1 - y0) / L;
    for (let t = pas - reste; t < L; t += pas) {
      const x = x0 + ux * t - uy * 5 * gauche, y = y0 + uy * t + ux * 5 * gauche;
      const a = (Math.atan2(uy, ux) * 180) / Math.PI;
      s += `<g transform="translate(${f1(x)},${f1(y)}) rotate(${f1(a)})"><ellipse rx="4.2" ry="2.4" cx="-1"/><ellipse rx="1.8" ry="1.5" cx="4.6"/></g>`;
      gauche = -gauche;
    }
    reste = (reste + L) % pas;
  }
  return s ? `<g fill="${couleur}" opacity="0.32">${s}</g>` : "";
}

module.exports = { STYLES, style, fondSvg, empreintes };
