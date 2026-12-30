"use strict";
/* Vues thématiques de /carte : chaque vue reçoit le réseau (r), la projection (f), les bornes, le style (th) et rend :
   { extra (fond coloré sous les lignes), surcouche (dessus), bilan (légende), tamise, sous (sous-titre), titre, etiquette(g), point(g) } */
const fond = require("./fond");
const { cleGare, hhmm } = require("./temps");

const cleP = (p) => p.join(",");
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const kmEntre = (a, b) => {
  const R = 6371, r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r;
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};

/* Échelle « arc-en-ciel » (bleu → cyan → vert → jaune → orange → rouge) : t entre 0 et 1.
   Les écarts de teinte sont bien plus faciles à distinguer qu'un dégradé d'une seule couleur (daltonisme compris : on varie aussi la clarté). */
const RAMPE = [[0, [43, 43, 217]], [0.2, [0, 168, 255]], [0.4, [25, 214, 107]], [0.6, [255, 230, 0]], [0.8, [255, 138, 0]], [1, [224, 0, 27]]];
function arcEnCiel(t) {
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < RAMPE.length; i++) {
    if (t <= RAMPE[i][0]) {
      const [t0, c0] = RAMPE[i - 1], [t1, c1] = RAMPE[i], u = (t - t0) / (t1 - t0);
      return "#" + c0.map((v, k) => Math.round(v + (c1[k] - v) * u).toString(16).padStart(2, "0")).join("");
    }
  }
  return "#e0001b";
}
/* Légende de l'échelle : n pastilles du plus faible au plus fort */
const legendeRampe = (min, max, fmt, n = 6) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return { couleur: arcEnCiel(t), texte: i === 0 ? `${fmt(min)} (le plus faible)` : i === n - 1 ? `${fmt(max)} (le plus fort)` : fmt(min + (max - min) * t) }; }).reverse();

/* Passages de trains en gare par région et par compagnie (arrivées et départs sur les liaisons affichées) */
function scores(r) {
  const parGare = new Map();
  const ajouter = (p, cie, n) => {
    const k = cleP(p);
    if (!parGare.has(k)) parGare.set(k, new Map());
    const m = parGare.get(k);
    m.set(cie.nom, { n: (m.has(cie.nom) ? m.get(cie.nom).n : 0) + n, couleur: cie.couleur });
  };
  for (const a of r.aretes) { ajouter(a.a, a.cie, a.n); ajouter(a.b, a.cie, a.n); }
  const parRegion = new Map();
  for (const g of r.gares.values()) {
    const k = fond.regionDe(g.p[0], g.p[1]);
    const m = parGare.get(cleP(g.p));
    if (k == null || !m) continue;
    if (!parRegion.has(k)) parRegion.set(k, new Map());
    const t = parRegion.get(k);
    for (const [nom, v] of m) t.set(nom, { n: (t.has(nom) ? t.get(nom).n : 0) + v.n, couleur: v.couleur });
  }
  return parRegion;
}
/* Trains DIFFÉRENTS qui desservent chaque région, par compagnie (un train qui s'arrête dans 5 gares de la région compte 1) */
function trainsParRegion(r) {
  const parRegion = new Map();
  for (const g of r.gares.values()) {
    const k = fond.regionDe(g.p[0], g.p[1]);
    if (k == null || !g.trains) continue;
    if (!parRegion.has(k)) parRegion.set(k, new Map());
    const t = parRegion.get(k);
    for (const [nom, v] of g.trains) {
      if (!t.has(nom)) t.set(nom, { couleur: v.couleur, ids: new Set() });
      for (const id of v.ids) t.get(nom).ids.add(id);
    }
  }
  for (const t of parRegion.values()) for (const v of t.values()) v.n = v.ids.size;
  return parRegion;
}
const classes = (t) => [...t.entries()].sort((a, b) => b[1].n - a[1].n);

function dominante(r, f, bornes, th) {
  const R = fond.regions();
  const liste = [], gagnees = new Map();
  for (const [k, t] of scores(r)) {
    const [nom, v] = classes(t)[0];
    liste.push({ k, couleur: v.couleur, nom: R[k].nom });
    gagnees.set(nom, { n: (gagnees.has(nom) ? gagnees.get(nom).n : 0) + 1, couleur: v.couleur });
  }
  const bilan = [...gagnees.entries()].sort((a, b) => b[1].n - a[1].n).map(([nom, v]) => ({ couleur: v.couleur, texte: `${nom} · dominante dans ${v.n} région${v.n > 1 ? "s" : ""}` }));
  return { extra: fond.regionsRemplies(liste, f, bornes, th, [...r.gares.values()].map((g) => f(g.p))), bilan, titre: "Compagnie dominante par région", sous: "mesure : passages de trains en gare" };
}

/* Risk sur une carte régionale : chaque gare a son territoire (cellules les plus proches, limitées à la terre et à
   une portée maximale), à la couleur de la compagnie qui y fait passer le plus de trains différents ; hachuré si le 2e en a ≥ 70 %. */
function riskGares(r, f, bornes, th) {
  const [la0, la1, lo0, lo1] = bornes;
  const gs = [...r.gares.values()].filter((g) => g.trains && g.trains.size).map((g) => {
    const c = [...g.trains.entries()].map(([nom, v]) => [nom, { n: v.ids.size, couleur: v.couleur }]).sort((a, b) => b[1].n - a[1].n);
    const disp = c[1] && c[1][1].n >= 0.7 * c[0][1].n;
    return { g, c, disp, xy: f(g.p), nom: c[0][0], couleur: c[0][1].couleur, n: c[0][1].n, couleur2: disp ? c[1][1].couleur : null };
  });
  if (!gs.length) return { extra: "", bilan: [], titre: "Conquête des gares", sous: "aucune gare" };
  const [xa, ya] = f([la1, lo0]), [xb, yb] = f([la0, lo1]);
  const larg = Math.abs(xb - xa), portee = Math.max(40, larg * 0.07);
  const N = 120, dla = (la1 - la0) / N, dlo = (lo1 - lo0) / N;
  const chemins = new Map();
  let defs = "";
  const motifs = new Set();
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const la = la0 + (i + 0.5) * dla, lo = lo0 + (j + 0.5) * dlo;
    const [x, y] = f([la, lo]);
    let m = 1e9, best = null;
    for (const q of gs) { const dd = Math.hypot(q.xy[0] - x, q.xy[1] - y); if (dd < m) { m = dd; best = q; } }
    if (!best || m > portee || fond.regionDe(la, lo) == null) continue;
    const cle = best.disp ? best.couleur + "|" + best.couleur2 : best.couleur;
    const P = [f([la0 + i * dla, lo0 + j * dlo]), f([la0 + (i + 1) * dla, lo0 + j * dlo]), f([la0 + (i + 1) * dla, lo0 + (j + 1) * dlo]), f([la0 + i * dla, lo0 + (j + 1) * dlo])];
    chemins.set(cle, (chemins.get(cle) || "") + "M" + P.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L") + "Z");
  }
  let corps = "";
  for (const [cle, d] of chemins) {
    let fill = cle;
    if (cle.includes("|")) {
      const [a, b] = cle.split("|"), id = "rg" + motifs.size;
      motifs.add(id);
      defs += `<pattern id="${id}" patternUnits="userSpaceOnUse" width="12" height="12" patternTransform="rotate(45)"><rect width="6" height="12" fill="${a}"/><rect x="6" width="6" height="12" fill="${b}"/></pattern>`;
      fill = `url(#${id})`;
    }
    corps += `<path d="${d}" fill="${fill}" stroke="${fill}" stroke-width="1"/>`;
  }
  const tern = new Map();
  let nDisputes = 0;
  for (const q of gs) {
    const t = tern.get(q.nom) || { n: 0, d: 0, couleur: q.couleur };
    t.n++; if (q.disp) { t.d++; nDisputes++; }
    tern.set(q.nom, t);
  }
  const bilan = [...tern.entries()].sort((a, b) => b[1].n - a[1].n).map(([nom, v]) => ({ couleur: v.couleur, texte: `${nom} · ${v.n} gare${v.n > 1 ? "s" : ""}${v.d ? ` (dont ${v.d} disputée${v.d > 1 ? "s" : ""})` : ""}` }));
  return { extra: `<defs>${defs}</defs><g opacity="0.55">${corps}</g>`, bilan, titre: "Conquête des gares", sous: `couleur = compagnie la plus présente · hachures = disputée (${nDisputes})` };
}

/* Risk : territoires, armées = trains différents, régions disputées (le 2e a au moins 70 % du 1er) hachurées */
function risk(r, f, bornes, th) {
  if (r.cadre) return riskGares(r, f, bornes, th);
  const R = fond.regions();
  const liste = [], tern = new Map(), dispute = new Map();
  let defs = "", nDisputes = 0;
  for (const [k, t] of trainsParRegion(r)) {
    const c = classes(t);
    const [nom, v] = c[0];
    const second = c[1];
    const disp = second && second[1].n >= 0.7 * v.n;
    let remplissage = null;
    if (disp) {
      const id = "rk" + k;
      defs += `<pattern id="${id}" patternUnits="userSpaceOnUse" width="14" height="14" patternTransform="rotate(45)"><rect width="7" height="14" fill="${v.couleur}"/><rect x="7" width="7" height="14" fill="${second[1].couleur}"/></pattern>`;
      remplissage = `url(#${id})`;
      nDisputes++;
      dispute.set(nom, (dispute.get(nom) || 0) + 1);
    }
    liste.push({ k, couleur: v.couleur, fill: remplissage, opacite: disp ? 0.6 : 0.5, nom: R[k].nom, pastille: v.n });
    tern.set(nom, { n: (tern.has(nom) ? tern.get(nom).n : 0) + 1, couleur: v.couleur });
  }
  const bilan = [...tern.entries()].sort((a, b) => b[1].n - a[1].n).map(([nom, v]) => ({ couleur: v.couleur, texte: `${nom} · ${v.n} territoire${v.n > 1 ? "s" : ""}${dispute.get(nom) ? ` (dont ${dispute.get(nom)} disputé${dispute.get(nom) > 1 ? "s" : ""})` : ""}` }));
  return { extra: `<defs>${defs}</defs>` + fond.regionsRemplies(liste, f, bornes, th, [...r.gares.values()].map((g) => f(g.p))), bilan, titre: "Conquête des régions", sous: `armées = trains différents desservant la région · hachures = région disputée (${nDisputes})` };
}

/* Carte de chaleur : chaque gare rayonne selon son nombre de passages */
function chaleur(r, f, bornes, th, W) {
  const k = W / 1100;
  const tous = [...r.gares.values()].sort((a, b) => a.n - b.n);
  const max = Math.max(1, ...tous.map((g) => g.n));
  let halo = "", coeur = "";
  for (const g of tous) {
    const [x, y] = f(g.p);
    const v = g.n / max, ray = (16 + Math.sqrt(v) * 70) * k, c = arcEnCiel(Math.sqrt(v));
    halo += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${ray.toFixed(1)}" fill="${c}"/>`;
    coeur += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(ray * 0.45).toFixed(1)}" fill="${c}"/>`;
  }
  const extra = `<defs><filter id="flou" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${(14 * k).toFixed(1)}"/></filter></defs><g filter="url(#flou)"><g opacity="0.42">${halo}</g><g opacity="0.7">${coeur}</g></g>`;
  return { extra, tamise: true, titre: "Carte de chaleur", sous: "bleu = peu de trains · rouge = beaucoup de trains",
    bilan: legendeRampe(0, max, (n) => Math.round(n) + " trains") };
}

/* Jusqu'où en N heures : arrivée au plus tôt depuis une gare (balayage des liaisons dans l'ordre de départ) */
function atteignables(d, cleDepart, t0, tFin, minCorr) {
  const liaisons = [];
  d.circulations.forEach((c, ic) => {
    const st = c.arrets;
    for (let i = 0; i + 1 < st.length; i++) {
      const dep = st[i].dep ?? st[i].arr, arr = st[i + 1].arr ?? st[i + 1].dep;
      if (dep == null || arr == null || dep > tFin) continue;
      liaisons.push({ de: st[i].cle, vers: st[i + 1].cle, dep, arr, ic });
    }
  });
  liaisons.sort((a, b) => a.dep - b.dep);
  const tot = new Map([[cleDepart, t0]]);
  const abord = new Set();
  for (const l of liaisons) {
    const t = tot.get(l.de);
    if (t == null && !abord.has(l.ic)) continue;
    const ok = abord.has(l.ic) || (t != null && t + (l.de === cleDepart ? 0 : minCorr(l.de)) <= l.dep);
    if (!ok) continue;
    abord.add(l.ic);
    if (l.arr <= tFin && (!tot.has(l.vers) || l.arr < tot.get(l.vers))) tot.set(l.vers, l.arr);
  }
  return tot;
}
const duree = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m} min`);

function atteignable(d, { gare, t0, heures, minCorr }) {
  return (r, f, bornes, th, W) => {
    const tFin = t0 + heures * 60;
    const tot = atteignables(d, cleGare(gare), t0, tFin, minCorr);
    const bandes = [0.2, 0.4, 0.6, 0.8, 1].map((p) => ({ max: Math.round(heures * 60 * p), couleur: arcEnCiel(p) }));
    const couleurDe = (m) => arcEnCiel(m / (heures * 60));
    let n = 0, cercles = "";
    const k = W / 1100;
    const g0 = [...r.gares.values()].find((g) => g.cle === cleGare(gare));
    if (g0) {
      const [x, y] = f(g0.p);
      cercles += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${24 * k}" fill="none" stroke="${th.accent}" stroke-width="4"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${34 * k}" fill="none" stroke="${th.accent}" stroke-width="1.6" stroke-dasharray="5 5"/>`;
    }
    for (const g of r.gares.values()) if (tot.has(g.cle) && g.cle !== cleGare(gare)) n++;
    return {
      surcouche: cercles, tamise: true,
      titre: `Jusqu'où en ${heures} h depuis ${gare} ?`,
      sous: `départ ${hhmm(t0)} · ${n} gare${n > 1 ? "s" : ""} atteignable${n > 1 ? "s" : ""} · horaires d'aujourd'hui et de demain seulement`,
      etiquette: (g, nomAff) => (tot.has(g.cle) && g.cle !== cleGare(gare) ? `${nomAff(g)} · ${duree(tot.get(g.cle) - t0)}` : g.cle === cleGare(gare) ? nomAff(g) : null),
      point: (g) => (tot.has(g.cle) ? { fill: couleurDe(tot.get(g.cle) - t0), stroke: th.gareContour, rayon: g.cle === cleGare(gare) ? 9 : 5.5 } : { fill: "#3a404a", stroke: "#5d636d", rayon: 3 }),
      bilan: bandes.map((b, i) => ({ couleur: b.couleur, texte: `${i ? "de " + duree(bandes[i - 1].max) + " à " : "moins de "}${duree(b.max)}` })).reverse(),
    };
  };
}

/* Déserts ferroviaires : villes de plus de 150 000 habitants sans gare des compagnies à moins de `seuil` km */
function deserts(r, f, bornes, th, W, seuil = 30) {
  let villes = [];
  try { villes = require("../data/villes-europe.json").villes; } catch { /* données absentes */ }
  const [la0, la1, lo0, lo1] = bornes;
  const stations = [...r.gares.values()].map((g) => g.p);
  const k = W / 1100;
  const ds = [];
  for (const v of villes) {
    if (v.la < la0 || v.la > la1 || v.lo < lo0 || v.lo > lo1) continue;
    let mini = Infinity;
    for (const p of stations) { const dd = kmEntre([v.la, v.lo], p); if (dd < mini) mini = dd; }
    ds.push({ ...v, km: mini });
  }
  const seches = ds.filter((v) => v.km > seuil).sort((a, b) => b.pop - a.pop);
  let s = "";
  const M = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(".", ",") + " M" : Math.round(n / 1000) + " k");
  seches.slice(0, 18).forEach((v) => {
    const [x, y] = f([v.la, v.lo]);
    const ray = (7 + Math.sqrt(v.pop / 1e5) * 2.2) * k;
    s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${ray.toFixed(1)}" fill="#ff3d3d" fill-opacity="0.25" stroke="#ff3d3d" stroke-width="2.4" stroke-dasharray="4 3"/><text x="${(x + ray + 4).toFixed(1)}" y="${(y + 4).toFixed(1)}">${esc(v.nom)} · ${M(v.pop)} hab. · à ${Math.round(v.km)} km</text>`;
  });
  const surcouche = `<g fill="${th.texte}" font-size="14" font-weight="700" stroke="${th.halo}" stroke-width="3.4" paint-order="stroke">${s}</g>`;
  const bilan = [{ couleur: "#ff3d3d", texte: `${seches.length} ville${seches.length > 1 ? "s" : ""} de plus de 150 000 hab. à plus de ${seuil} km d'une gare` }]
    .concat(seches.slice(0, 5).map((v, i) => ({ couleur: "#ff3d3d", texte: `${i + 1}. ${v.nom} (${M(v.pop)} hab., à ${Math.round(v.km)} km)` })));
  return { surcouche, tamise: true, titre: "Déserts ferroviaires", sous: `${ds.length} villes examinées · population : agglomération (Natural Earth)`, bilan,
    etiquette: () => null };
}

/* Météo du JT : soleil sur les régions bien desservies, nuages au milieu, orages sur les autres */
function meteo(r, f, bornes, th) {
  const R = fond.regions();
  const parRegion = scores(r);
  const tot = new Map();
  for (const [k, t] of parRegion) tot.set(k, [...t.values()].reduce((s, v) => s + v.n, 0));
  const valeurs = [...tot.values()].sort((a, b) => a - b);
  const q = (p) => valeurs[Math.min(valeurs.length - 1, Math.floor(p * valeurs.length))] ?? 0;
  const [b1, b2] = [q(0.33), q(0.66)];
  const soleil = (c) => `<circle r="13" fill="#FFC83D" stroke="#E8A200" stroke-width="2"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path d="M0 -18V-25" stroke="#FFC83D" stroke-width="3.4" stroke-linecap="round" transform="rotate(${a})"/>`).join("")}`;
  const nuage = (c, fill) => `<g fill="${fill}" stroke="#7c8794" stroke-width="1.6"><circle cx="-10" cy="2" r="9"/><circle cx="2" cy="-5" r="12"/><circle cx="14" cy="3" r="8"/><rect x="-19" y="3" width="42" height="9" rx="4.5" stroke="none"/></g>`;
  const orage = `${nuage(0, "#5b6475")}<path d="M3 8L-5 22H1L-3 33L9 17H3L8 8Z" fill="#FFE04A" stroke="#C99A00" stroke-width="1.2"/>`;
  const liste = [];
  const compte = { s: 0, n: 0, o: 0 };
  for (const [k, n] of tot) {
    const cat = n > b2 ? "s" : n > b1 ? "n" : "o";
    compte[cat]++;
    liste.push({ k, couleur: cat === "s" ? "#f2b52e" : cat === "n" ? "#9fb0c3" : "#5b4d8c", opacite: 0.32, nom: R[k].nom, icone: cat === "s" ? soleil() : cat === "n" ? nuage(0, "#f4f7fb") : orage });
  }
  /* régions du pays sans aucune gare : orage aussi (pays où le réseau passe seulement) */
  const pays = new Set([...tot.keys()].map((k) => R[k].pays));
  R.forEach((g, k) => { if (!tot.has(k) && pays.has(g.pays)) { compte.o++; liste.push({ k, couleur: "#5b4d8c", opacite: 0.32, nom: g.nom, icone: orage }); } });
  return { extra: fond.regionsRemplies(liste, f, bornes, th, [...r.gares.values()].map((g) => f(g.p))), titre: "Météo des rails", sous: "soleil = très bien desservi · nuages = moyennement · orages = peu ou pas de trains",
    bilan: [{ couleur: "#f2b52e", texte: `☀ ensoleillé : ${compte.s} région${compte.s > 1 ? "s" : ""}` }, { couleur: "#9fb0c3", texte: `⛅ nuageux : ${compte.n}` }, { couleur: "#5b4d8c", texte: `⛈ orageux : ${compte.o}` }] };
}

/* Tournoi des 6 Nations : France, Italie, Angleterre, Écosse, Pays de Galles, Irlande (maillots), classés au nombre de passages de trains */
const NATIONS = [
  { id: "fr", nom: "France", couleur: "#2d6cdf" }, { id: "it", nom: "Italie", couleur: "#2aa7e0" }, { id: "en", nom: "Angleterre", couleur: "#f1f1f1" },
  { id: "sc", nom: "Écosse", couleur: "#1a2f6e" }, { id: "wa", nom: "Pays de Galles", couleur: "#d62b2b" }, { id: "ie", nom: "Irlande", couleur: "#1fa24a" },
];
const ECOSSE = new Set(["Highlands and Islands", "North Eastern", "South Western", "Eastern"]);
const GALLES = new Set(["West Wales and the Valleys", "East Wales"]);
function nationDe(g) {
  if (g.pays === "FR") return "fr";
  if (g.pays === "IT") return "it";
  if (g.pays !== "GB") return null;
  if (g.nom === "Northern Ireland") return "ie";
  if (ECOSSE.has(g.nom)) return "sc";
  if (GALLES.has(g.nom)) return "wa";
  return "en";
}
function tournoi(r, f, bornes, th) {
  const R = fond.regions();
  const tot = new Map(NATIONS.map((n) => [n.id, 0]));
  for (const [k, t] of scores(r)) {
    const id = nationDe(R[k]);
    if (id) tot.set(id, tot.get(id) + [...t.values()].reduce((s, v) => s + v.n, 0));
  }
  const classement = NATIONS.map((n, i) => ({ ...n, i, n: tot.get(n.id) })).sort((a, b) => b.n - a.n || a.i - b.i);
  const somme = classement.reduce((s, x) => s + x.n, 0);
  const rang = new Map(classement.map((x, i) => [x.id, i + 1]));
  const britanniques = classement.filter((x) => ["en", "sc", "wa", "ie"].includes(x.id) && x.n > 0);
  const liste = [], principal = new Map();
  /* la pastille de chaque nation va dans la région qui compte le plus de gares (à défaut, la plus grande) */
  const gareParRegion = new Map();
  for (const g of r.gares.values()) { const k = fond.regionDe(g.p[0], g.p[1]); if (k != null) gareParRegion.set(k, (gareParRegion.get(k) || 0) + 1); }
  R.forEach((g, k) => {
    const id = nationDe(g);
    if (!id) return;
    const taille = (gareParRegion.get(k) || 0) * 1e6 + g.anneaux.reduce((s, a) => s + a.length, 0);
    if (!principal.has(id) || taille > principal.get(id).taille) principal.set(id, { k, taille });
  });
  R.forEach((g, k) => {
    const id = nationDe(g);
    if (!id) return;
    const n = NATIONS.find((x) => x.id === id);
    const chef = principal.get(id).k === k;
    liste.push({ k, couleur: n.couleur, opacite: 0.5, nom: chef ? `${n.nom.toUpperCase()} · ${tot.get(id)}` : "", pastille: chef ? rang.get(id) : undefined });
  });
  const bilan = classement.map((x, i) => {
    const marques = [];
    if (i === 0 && somme && x.n >= somme / 2) marques.push("Grand Chelem");
    else if (i === 0) marques.push("vainqueur");
    if (britanniques[0] && britanniques[0].id === x.id) marques.push("Triple Couronne");
    if (i === classement.length - 1) marques.push("cuillère de bois");
    return { couleur: x.couleur, texte: `${i + 1}. ${x.nom} · ${x.n} passages${marques.length ? " · " + marques.join(" · ") : ""}` };
  });
  return { extra: fond.regionsRemplies(liste, f, bornes, th, [...r.gares.values()].map((g) => f(g.p))), bilan, titre: "Tournoi des 6 Nations", sous: "classement : passages de trains en gare dans chaque nation" };
}

/* Voyageurs transportés (estimation) : places × taux de remplissage sur chaque liaison, chaque train compté une fois */
const milliers = (n) => Math.round(n).toLocaleString("fr-FR").replace(/\u202f|\u00a0/g, " ");
function voyageurs(r, f, bornes, th, W) {
  const k = W / 1100;
  const parGare = new Map();
  for (const a of r.aretes) for (const [p, nom] of [[a.a, a.na], [a.b, a.nb]]) {
    const c = cleP(p), v = parGare.get(c) || { p, nom, pax: 0 };
    v.pax += a.pax / 2; parGare.set(c, v);
  }
  const gares = [...parGare.values()].filter((g) => g.pax > 0).sort((a, b) => b.pax - a.pax);
  const max = Math.max(1, ...gares.map((g) => g.pax));
  let halo = "", coeur = "";
  for (const g of [...gares].reverse()) {
    const [x, y] = f(g.p);
    const v = g.pax / max, ray = (12 + Math.sqrt(v) * 64) * k, c = arcEnCiel(Math.sqrt(v));
    halo += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${ray.toFixed(1)}" fill="${c}"/>`;
    coeur += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(ray * 0.42).toFixed(1)}" fill="${c}"/>`;
  }
  const extra = `<defs><filter id="flou" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${(12 * k).toFixed(1)}"/></filter></defs><g filter="url(#flou)"><g opacity="0.4">${halo}</g><g opacity="0.7">${coeur}</g></g>`;
  const total = r.aretes.reduce((s, a) => s + a.pax, 0);
  const parCie = new Map();
  for (const a of r.aretes) { const v = parCie.get(a.cie.nom) || { n: 0, couleur: a.cie.couleur }; v.n += a.pax; parCie.set(a.cie.nom, v); }
  const top = [...r.aretes].filter((a) => a.pax > 0).sort((a, b) => b.pax - a.pax).slice(0, 3);
  const echelle = legendeRampe(0, max, (n) => milliers(Math.round(n)) + " voyageurs/gare");
  const bilan = [{ couleur: "#b6ff5a", texte: `${milliers(total)} voyageurs estimés (par jour de circulation) (remplissage estimé par compagnie)` }]
    .concat([...parCie.entries()].sort((a, b) => b[1].n - a[1].n).map(([nom, v]) => ({ couleur: v.couleur, texte: `${nom} · ${milliers(v.n)} voyageurs` })))
    .concat(top.map((a, i) => ({ couleur: "#22c3a6", texte: `Top ${i + 1} : ${a.na} – ${a.nb} · ${milliers(a.pax)}` })))
    .concat(echelle);
  return { extra, tamise: true, bilan, titre: "Voyageurs transportés (estimation)", sous: "places des rames × remplissage, chaque train compté une fois, par liaison" };
}

module.exports = { arcEnCiel, dominante, risk, chaleur, atteignable, deserts, meteo, tournoi, voyageurs, NATIONS, atteignables, scores };
