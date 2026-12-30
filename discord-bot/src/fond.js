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
  f1: { nom: "Écuries de F1 (grand prix)", mer: "#101014", terre: "#1b1b22", cote: "#ffffff", front: "#3a3a46", fleuve: "#262633", lac: "#101014", points: "#262630", pays: "#555566",
    texte: "#f4f4f6", texteSec: "#a0a0b0", halo: "#101014", entete: "#0a0a0d", accent: "#e8222a", gare: "#101014", gareContour: "#ffffff", police: "'Arial Narrow','Helvetica Neue',Arial,sans-serif", maj: true, grille: null, bordure: "#e8222a", damier: true, classement: true, italique: true },
  routiere: { nom: "Carte routière / topo (papier)", mer: "#bddff0", terre: "#f7f0d6", cote: "#3a7ca5", front: "#b0498d", fleuve: "#5ea8d6", lac: "#bddff0", points: "#e6dcb4", pays: "#8a7a4a",
    texte: "#2a2a22", texteSec: "#6a6240", halo: "#f7f0d6", entete: "#fff6d0", accent: "#d8412f", gare: "#fff6d0", gareContour: "#2a2a22", police: "'Gill Sans','Trebuchet MS',Helvetica,sans-serif", maj: true, grille: "#2f6fb4", fin: true, degres: true },
  nuit: { nom: "Vue de nuit depuis l'espace", mer: "#02040c", terre: "#070b18", cote: "#223a66", front: "#13203d", fleuve: "#0b1428", lac: "#02040c", points: "#ffcf6a", pays: "#3a4f7a",
    texte: "#fff3d0", texteSec: "#9aa9c9", halo: "#02040c", entete: "#02040c", accent: "#ffb347", gare: "#ffe9a8", gareContour: "#ffb347", police: "'Helvetica Neue',Arial,sans-serif", maj: true, grille: null, lueur: true, etoiles: true },
  retro: { nom: "Jeu vidéo rétro (pixels)", mer: "#1b2f86", terre: "#2c8a3e", cote: "#0d3d1a", front: "#6fd37a", fleuve: "#4a74ff", lac: "#1b2f86", points: "#3da654", pays: "#d8ffd8",
    texte: "#ffffff", texteSec: "#c9d3ff", halo: "#11174a", entete: "#11174a", accent: "#ffd84a", gare: "#ffd84a", gareContour: "#11174a", police: "'Courier New',Consolas,monospace", maj: true, grille: null, pixel: true, carre: true },
  fantasy: { nom: "Heroic fantasy (carte au trésor)", mer: "#6f93a8", terre: "#e3d3a0", cote: "#3b2a14", front: "#9a7a3e", fleuve: "#4d7f9a", lac: "#6f93a8", points: "#cdb67a", pays: "#6a4f26",
    texte: "#2e2010", texteSec: "#5a4222", halo: "#e3d3a0", entete: "#2e2010", enteteTexte: "#f1e4b8", accent: "#a5281c", gare: "#f1e4b8", gareContour: "#2e2010", police: "Palatino,Georgia,'Times New Roman',serif", maj: false, italique: true, grille: null, vignette: "#4a3416", cadre: "#2e2010", fantasy: true },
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
function fondSvg(th, f, bornes, W, H, points, extra = "", gares = []) {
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
  s += extra;
  s += `<path d="${path(D.pays, true)}" fill="none" stroke="${th.front}" stroke-width="${1.1 * fin}" stroke-dasharray="6 4"/>`;
  s += `<path d="${path(D.terre, true)}" fill="none" stroke="${th.cote}" stroke-width="${(th.hud ? 2.2 : 1.7) * fin}" stroke-linejoin="round"${th.hud ? ' opacity="0.9"' : ""}/>`;
  if (th.hud) s += `<path d="${path(D.terre, true)}" fill="none" stroke="${th.cote}" stroke-width="7" opacity="0.1"/>`;
  if (th.damier) s += `<path d="${path(D.terre, true)}" fill="none" stroke="${th.accent}" stroke-width="${1.7 * fin}" stroke-dasharray="9 9" stroke-linejoin="round"/>`;
  s += `<path d="${path(D.lacs, true)}" fill="${th.lac}" stroke="${th.cote}" stroke-width="1"/>`;
  s += `<path d="${path(D.fleuves, false)}" fill="none" stroke="${th.fleuve}" stroke-width="${1.6 * fin}" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (th.degres) {
    let t = "";
    for (let lo = Math.ceil(lo0); lo <= lo1; lo++) { const [x] = f([la0, lo]); t += `<text x="${f1(x + 4)}" y="84">${Math.abs(lo)}°${lo < 0 ? "O" : "E"}</text>`; }
    for (let la = Math.ceil(la0); la <= la1; la++) { const [, y] = f([la, lo0]); t += `<text x="6" y="${f1(y - 4)}">${la}°N</text>`; }
    s += `<g fill="${th.grille}" font-size="12" font-weight="700" opacity="0.85">${t}</g>`;
  }
  s += th.lueur
    ? `<g fill="${th.points}" opacity="0.6">${points.map(([x, y]) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="1.7"/>`).join("")}</g>`
    : `<g fill="${th.points}">${points.map(([x, y]) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="1.3"/>`).join("")}</g>`;
  if (th.etoiles) {
    let g = 11, e = "";
    for (let i = 0; i < 260; i++) { g = (g * 16807) % 2147483647; const x = (g % 1000) / 1000 * W; g = (g * 16807) % 2147483647; const y = 70 + (g % 1000) / 1000 * (H - 70); e += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${i % 7 ? 0.9 : 1.6}"/>`; }
    s += `<g fill="#cfe0ff" opacity="0.35">${e}</g>`;
  }
  if (th.fantasy) s += decorFantasy(th, f, bornes, echelleLon, gares, W, H);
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
  const pxKm = echelleLon / (111.32 * Math.cos((((la0 + la1) / 2) * Math.PI) / 180)); /* 1 km en px */
  /* échelle : plus grand pas rond qui tient dans ~100 px (100 km sur l'Europe, 5 ou 10 km sur Paris) */
  const pas = [500, 200, 100, 50, 20, 10, 5, 2, 1].find((k) => k * pxKm <= 100) || 1;
  const px100 = pas * pxKm;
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

/* Région (subdivision) qui contient le point, ou null : parité des croisements sur les anneaux */
let idxRegions = null;
function regionDe(la, lo) {
  const R = donnees().regions || [];
  if (!idxRegions) idxRegions = R.map((g) => { let b = [90, -90, 180, -180]; for (const a of g.anneaux) for (let i = 0; i < a.length; i += 2) { b = [Math.min(b[0], a[i]), Math.max(b[1], a[i]), Math.min(b[2], a[i + 1]), Math.max(b[3], a[i + 1])]; } return b; });
  for (let k = 0; k < R.length; k++) {
    const b = idxRegions[k];
    if (la < b[0] || la > b[1] || lo < b[2] || lo > b[3]) continue;
    let dedans = false;
    for (const a of R[k].anneaux) for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) {
      if ((a[i] > la) !== (a[j] > la) && lo < ((a[j + 1] - a[i + 1]) * (la - a[i])) / (a[j] - a[i]) + a[i + 1]) dedans = !dedans;
    }
    if (dedans) return k;
  }
  return null;
}
/* Un point (lat, lon) est-il sur la terre ferme ? (polygones de côtes, règle pair/impair) */
let idxTerre = null;
function surTerre(la, lo) {
  const T = donnees().terre || [];
  if (!idxTerre) idxTerre = T.map((a) => { let b = [90, -90, 180, -180]; for (let i = 0; i < a.length; i += 2) b = [Math.min(b[0], a[i]), Math.max(b[1], a[i]), Math.min(b[2], a[i + 1]), Math.max(b[3], a[i + 1])]; return b; });
  let dedans = false;
  for (let k = 0; k < T.length; k++) {
    const b = idxTerre[k];
    if (la < b[0] || la > b[1] || lo < b[2] || lo > b[3]) continue;
    const a = T[k];
    for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) {
      if ((a[i] > la) !== (a[j] > la) && lo < ((a[j + 1] - a[i + 1]) * (la - a[i])) / (a[j] - a[i]) + a[i + 1]) dedans = !dedans;
    }
  }
  return dedans;
}
/* Chaînes de montagnes (lat, lon), approximatives : décor du style fantasy */
const MONTAGNES = [
  [[43.8, 7.0], [44.5, 6.8], [45.2, 6.8], [45.9, 7.0], [46.4, 8.0], [46.5, 9.5], [46.7, 11.0], [47.0, 12.5], [47.3, 13.8], [47.5, 15.0]], /* Alpes */
  [[42.45, -1.8], [42.8, -0.5], [42.75, 0.7], [42.6, 1.8], [42.45, 2.9]], /* Pyrénées */
  [[44.4, 3.3], [45.0, 2.8], [45.6, 2.7], [45.9, 3.0]], /* Massif central */
  [[47.9, 7.0], [48.4, 7.1], [48.9, 7.2]], /* Vosges */
  [[46.2, 5.8], [46.8, 6.3], [47.3, 6.9], [47.5, 7.6]], /* Jura */
  [[47.6, 7.9], [48.3, 8.2], [48.7, 8.4]], /* Forêt-Noire */
  [[44.4, 8.9], [43.8, 11.0], [42.9, 13.0], [41.8, 14.3], [40.2, 15.8], [38.3, 16.1]], /* Apennins */
  [[50.0, 5.0], [50.3, 6.0]], /* Ardennes */
];
const FORETS = [[43.9, 44.8, -1.3, -0.7], [48.0, 48.8, 7.9, 8.5], [49.9, 50.4, 4.7, 5.8], [50.5, 51.0, 10.2, 11.4], [48.8, 49.4, 12.7, 13.6], [45.0, 45.6, 2.2, 3.0]];
const lcg = (g) => (g * 16807) % 2147483647;

function decorFantasy(th, f, bornes, echelleLon, gares, W, H) {
  const [la0, la1, lo0, lo1] = bornes;
  const dedans = (la, lo) => la >= la0 && la <= la1 && lo >= lo0 && lo <= lo1;
  const taille = Math.max(10, Math.min(26, echelleLon * 0.22));
  let g = 7, m = "", a = "";
  const px = (gares || []).map((p) => f(p));
  for (const ch of MONTAGNES) {
    for (let i = 1; i < ch.length; i++) {
      const [a0, b0] = ch[i - 1], [a1, b1] = ch[i];
      const n = Math.max(2, Math.round(Math.hypot(a1 - a0, b1 - b0) / 0.17));
      for (let k = 0; k < n; k++) {
        g = lcg(g); const j1 = ((g % 1000) / 1000 - 0.5) * 0.4;
        g = lcg(g); const j2 = ((g % 1000) / 1000 - 0.5) * 0.4;
        const la = a0 + ((a1 - a0) * k) / n + j1, lo = b0 + ((b1 - b0) * k) / n + j2;
        if (!dedans(la, lo) || !surTerre(la, lo)) continue;
        const [x, y] = f([la, lo]);
        const t = taille * (0.75 + ((g % 100) / 100) * 0.6);
        /* pas de montagne sur une gare : elle cacherait le point et son nom */
        if (px.some(([qx, qy]) => Math.hypot(qx - x, qy - y) < t * 1.6 + 6)) continue;
        m += `<g transform="translate(${f1(x)},${f1(y)})"><path d="M0 ${-t}L${-t * 0.8} ${t * 0.5}H${t * 0.8}Z" fill="#a9855a" stroke="${th.cote}" stroke-width="1.2"/><path d="M0 ${-t}L${t * 0.8} ${t * 0.5}H${t * 0.05}Z" fill="#7a5a36"/><path d="M0 ${-t}L${-t * 0.22} ${-t * 0.55}L${t * 0.05} ${-t * 0.6}L${t * 0.22} ${-t * 0.55}Z" fill="#fff"/></g>`;
      }
    }
  }
  for (const [x0, x1, y0, y1] of FORETS) {
    for (let i = 0; i < 18; i++) {
      g = lcg(g); const la = x0 + ((g % 1000) / 1000) * (x1 - x0);
      g = lcg(g); const lo = y0 + ((g % 1000) / 1000) * (y1 - y0);
      if (!dedans(la, lo) || !surTerre(la, lo)) continue;
      const [x, y] = f([la, lo]);
      const t = taille * 0.4;
      if (px.some(([qx, qy]) => Math.hypot(qx - x, qy - y) < t * 2 + 6)) continue;
      a += `<path d="M${f1(x)} ${f1(y - t)}L${f1(x - t * 0.6)} ${f1(y + t * 0.6)}H${f1(x + t * 0.6)}Z" fill="#4c7a3a" stroke="${th.cote}" stroke-width="0.8"/>`;
    }
  }
  /* mers : noms et serpent de mer */
  let mers = "";
  const mer = (la, lo, t) => { if (dedans(la, lo)) { const [x, y] = f([la, lo]); mers += `<text x="${f1(x)}" y="${f1(y)}" text-anchor="middle">${t}</text>`; } };
  mer(39.5, 5.5, "Mare Nostrum"); mer(46.2, -6.2, "Océan des Tempêtes"); mer(54.6, 3.5, "Mer des Brumes"); mer(43.0, 15.5, "Mer Adriatique");
  let monstre = "";
  if (dedans(45.0, -5.0)) {
    const [x, y] = f([45.0, -5.0]);
    monstre = `<g transform="translate(${f1(x)},${f1(y)})" fill="none" stroke="${th.cote}" stroke-width="3" stroke-linecap="round"><path d="M-60 10Q-45 -22 -30 10Q-15 -22 0 10Q15 -22 30 10"/><path d="M30 10Q50 -10 48 -28Q58 -34 64 -26" /><circle cx="52" cy="-28" r="2" fill="${th.cote}"/></g>`;
  }
  /* « Ici vivent les ploukitos » : la terre la plus éloignée de toute gare desservie */
  let ploukitos = "";
  let meilleur = null;
  for (let la = la0; la <= la1; la += 0.4) for (let lo = lo0; lo <= lo1; lo += 0.4) {
    if (regionDe(la, lo) == null) continue;
    const [px0, py0] = f([la, lo]);
    if (px0 < 120 || px0 > W - 120 || py0 < 120 || py0 > H - 130 || (px0 < 460 && py0 > H - 230)) continue;
    let mini = Infinity;
    for (const p of gares) { const d = Math.hypot(la - p[0], (lo - p[1]) * Math.cos((la * Math.PI) / 180)); if (d < mini) mini = d; }
    if (!meilleur || mini > meilleur.d) meilleur = { la, lo, d: mini };
  }
  if (meilleur && meilleur.d > 1.2) {
    const [x, y] = f([meilleur.la, meilleur.lo]);
    ploukitos = `<g transform="translate(${f1(x)},${f1(y)})" text-anchor="middle" fill="${th.accent}" font-weight="700" font-style="italic"><text font-size="${Math.round(taille * 0.9)}">Ici vivent</text><text y="${Math.round(taille * 1.0)}" font-size="${Math.round(taille * 0.9)}">les ploukitos</text><path d="M-40 ${Math.round(taille * 1.5)}h80" stroke="${th.accent}" stroke-width="2"/></g>`;
  }
  return `<g>${a}${m}</g>${monstre}<g fill="${th.texteSec}" font-size="${Math.round(taille * 0.85)}" font-style="italic" letter-spacing="3" opacity="0.8">${mers}</g>${ploukitos}`;
}

/* Régions remplies : liste [{k (index région), couleur, fill?, opacite?, nom, pastille?, icone?}] → SVG (fond coloré, nom discret, pastille ou icône au centre) */
function regionsRemplies(liste, f, bornes, th, eviter = []) {
  const R = donnees().regions || [];
  let fond = "", noms = "", marques = "";
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  for (const { k, couleur, fill, opacite, nom, pastille, icone } of liste) {
    const g = R[k];
    let d = "", grand = null;
    for (const a of g.anneaux) {
      const c = chemin(a, f, bornes, true);
      if (c) d += c;
      if (!grand || a.length > grand.length) grand = a;
    }
    if (!d) continue;
    fond += `<path d="${d}" fill="${fill || couleur}" fill-opacity="${opacite ?? 0.42}" stroke="${couleur}" stroke-width="1.2" stroke-opacity="0.8" fill-rule="evenodd"/>`;
    if (grand) {
      let [a0, a1, o0, o1] = [90, -90, 180, -180];
      for (let i = 0; i < grand.length; i += 2) { a0 = Math.min(a0, grand[i]); a1 = Math.max(a1, grand[i]); o0 = Math.min(o0, grand[i + 1]); o1 = Math.max(o1, grand[i + 1]); }
      let [x, y] = f([(a0 + a1) / 2, (o0 + o1) / 2]);
      /* le nom va à l'endroit de la région le plus éloigné des gares (et des autres pastilles) */
      if (eviter.length) {
        const dedans = (la, lo) => { let c = false; for (let i = 0, j = grand.length - 2; i < grand.length; j = i, i += 2) { if ((grand[i + 1] > lo) !== (grand[j + 1] > lo) && la < ((grand[j] - grand[i]) * (lo - grand[i + 1])) / (grand[j + 1] - grand[i + 1]) + grand[i]) c = !c; } return c; };
        let meilleur = -1;
        for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
          const la = a0 + ((a1 - a0) * i) / 12, lo = o0 + ((o1 - o0) * j) / 12;
          if (!dedans(la, lo)) continue;
          const [px, py] = f([la, lo]);
          let m = 1e9;
          for (const q of eviter) m = Math.min(m, Math.hypot(q[0] - px, q[1] - py));
          if (m > meilleur) { meilleur = m; x = px; y = py; }
        }
      }
      noms += `<text x="${f1(x)}" y="${f1(y + (pastille || icone ? 34 : 0))}" text-anchor="middle">${esc(nom)}</text>`;
      if (pastille != null) marques += `<g transform="translate(${f1(x)},${f1(y)})"><circle r="15" fill="${th.mer}" stroke="${couleur}" stroke-width="3"/><text y="5" text-anchor="middle" font-size="14" font-weight="800" fill="${th.texte}" stroke="none">${esc(pastille)}</text></g>`;
      if (icone) marques += `<g transform="translate(${f1(x)},${f1(y)})">${icone}</g>`;
    }
  }
  return `${fond}<g fill="${th.texte}" font-size="15" font-weight="700" letter-spacing="1" opacity="0.55" stroke="${th.mer}" stroke-width="0.8" paint-order="stroke">${noms}</g>${marques}`;
}
const regions = () => donnees().regions || [];

/* Le point (lat, lon) est-il dans la région administrative `nom` (contours de data/fond-europe.json) ? `tol` (degrés) garde aussi les gares
   situées juste sur la limite (les contours sont simplifiés) : on teste le point et 8 voisins à cette distance. */
const anneauxRegion = new Map();
function dansRegion(nom, la, lo, tol = 0.04) {
  if (!anneauxRegion.has(nom)) anneauxRegion.set(nom, ((donnees().regions || []).filter((g) => g.nom === nom && g.pays === "FR")).flatMap((g) => g.anneaux));
  const anneaux = anneauxRegion.get(nom);
  if (!anneaux.length) return null; /* contours inconnus : l'appelant garde le rectangle */
  const test = (y, x) => {
    let dedans = false;
    for (const a of anneaux) for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) {
      if ((a[i] > y) !== (a[j] > y) && x < ((a[j + 1] - a[i + 1]) * (y - a[i])) / (a[j] - a[i]) + a[i + 1]) dedans = !dedans;
    }
    return dedans;
  };
  if (test(la, lo)) return true;
  if (!tol) return false;
  const k = tol / Math.cos((la * Math.PI) / 180);
  for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) if (test(la + dy * tol, lo + dx * k)) return true;
  return false;
}

module.exports = { dansRegion, regionDe, regions, regionsRemplies, STYLES, style, fondSvg, empreintes };
