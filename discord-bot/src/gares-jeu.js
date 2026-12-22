"use strict";
/* Positions exactes des gares du jeu à partir d'OpenStreetMap (Overpass).
   1. requete(gares)  : requête Overpass pour exactement les gares du jeu (à coller dans overpass-turbo.eu) ;
   2. rapprocher(...) : rapproche le CSV exporté des gares du jeu → data/gares-jeu.json.
   Utilisé par scripts/gares-jeu-*.js et par la commande /gares-controle. */
const { cleGare } = require("./temps");

/* Boîtes englobantes approximatives [latMin, latMax, lonMin, lonMax] : écartent un homonyme d'un autre pays */
const BOITES = { BE: [49.4, 51.6, 2.5, 6.5], NL: [50.7, 53.7, 3.3, 7.3], LU: [49.4, 50.2, 5.7, 6.6], DE: [47.2, 55.1, 5.8, 15.1], FR: [41.3, 51.2, -5.3, 9.6],
  CH: [45.8, 47.9, 5.9, 10.6], AT: [46.3, 49.1, 9.5, 17.2], IT: [43.7, 46.7, 6.5, 13.0], GB: [49.8, 55.9, -6.4, 1.8], ES: [40.5, 43.5, -2, 3.4], LI: [47, 47.3, 9.4, 9.7], MC: [43.7, 43.8, 7.4, 7.5] };
const surface = (b) => (b[1] - b[0]) * (b[3] - b[2]);
/* le point appartient au pays dont la boîte est la plus petite parmi celles qui le contiennent (la Belgique l'emporte sur la France) */
const dans = (p, lat, lon) => {
  const c = Object.entries(BOITES).filter(([, b]) => lat >= b[0] && lat <= b[1] && lon >= b[2] && lon <= b[3]).sort((x, y) => surface(x[1]) - surface(y[1]));
  return !c.length || !BOITES[p] || c[0][0] === p;
};

/* Groupes de l'export du jeu → pays ISO (DB et DD = Allemagne de l'Ouest/de l'Est du jeu) */
const PAYS_GROUPE = { DB: "DE", DD: "DE" };
const pays = (g) => PAYS_GROUPE[g] || g;

const nettoyer = (n) => String(n || "").replace(/\\'/g, "'").replace(/\([A-Za-z]{2}\)/g, " ").replace(/[^\p{L}\p{N}\s'’./()-]/gu, " ").replace(/\s+/g, " ").trim();

/* Noms sous lesquels OpenStreetMap peut écrire la gare. `sur` = variante qui désigne forcément la même gare
   (Hbf → Hauptbahnhof, « am Main » → « (Main) », Saint → St…) ; les troncatures (« Kontich-Lint » → Kontich) ne le sont pas,
   sauf quand le morceau retiré est générique (« -Ville », « -Centre »…). */
const GENERIQUES = new Set(["ville", "centre", "centrale", "central", "hbf", "gare"]);
function formesDetail(nom) {
  const base = nettoyer(nom);
  const f = new Map([[base, true]]);
  const ajout = (s, sur) => { s = s.replace(/\s+/g, " ").trim(); if (s.length >= 3 && !(f.get(s))) f.set(s, sur); };
  ajout(base.replace(/\bHbf\b/g, "Hauptbahnhof"), true);
  ajout(base.replace(/\bHB\b/g, "Hauptbahnhof"), true);
  ajout(base.replace(/\bam Main\b/g, "(Main)"), true);
  ajout(base.replace(/\bam Main\b/g, "(Main)").replace(/\bHbf\b/g, "Hauptbahnhof"), true);
  ajout(base.replace(/\bSt\b\.?/g, "Saint").replace(/\bSte\b\.?/g, "Sainte"), true);
  ajout(base.replace(/\([^)]*\)/g, ""), true);
  for (const m of base.matchAll(/\s*[-–/]\s*/g)) {
    const avant = base.slice(0, m.index), apres = base.slice(m.index + m[0].length);
    ajout(avant, GENERIQUES.has(cleGare(apres)));
    ajout(apres, GENERIQUES.has(cleGare(avant)));
  }
  return [...f].map(([forme, sur]) => ({ forme, sur }));
}
const formesOsm = (nom) => formesDetail(nom).map((x) => x.forme);

const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\"\s'’-]/g, ".");

/* Motif tolérant pour un nom du jeu : séparateurs (espace, tiret, « - ») = 1 à 3 caractères, St = St ou Saint,
   et le nom peut être suivi d'un complément (« Valence TGV » → « Valence TGV Sud Rhône-Alpes »). */
function motif(nom) {
  const base = nettoyer(nom).replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  return base.split(/[\s\-–/]+/).filter(Boolean).map((m) => (/^(st|ste)\.?$/i.test(m) ? `(${m.toLowerCase() === "st" ? "St|Saint" : "Ste|Sainte"})` : echapper(m))).join(".{1,3}");
}

const ENTETE = '[out:csv(::lat, ::lon, name, "name:fr", "name:nl", "name:de", alt_name, official_name, uic_ref, wikidata, railway; true)][timeout:180];';

/* gares : { PAYS: [{id,name}] } (export du jeu) → liste de requêtes { fichier, pays, nb, texte }, une par pays et par
   lot de `lot` gares : Overpass Turbo refuse les requêtes trop longues ou trop lourdes. */
function requetes(gares, lot = 60) {
  const parPays = {};
  for (const [g, liste] of Object.entries(gares)) (parPays[pays(g)] = parPays[pays(g)] || []).push(...liste);
  const out = [];
  for (const [g, liste] of Object.entries(parPays)) {
    for (let i = 0; i < liste.length; i += lot) {
      const part = liste.slice(i, i + lot);
      const noms = [...new Set(part.map((x) => motif(x.name)))];
      const n = Math.floor(i / lot) + 1;
      out.push({
        fichier: `${g}-${n}.overpassql`, pays: g, nb: part.length,
        texte: `${ENTETE}\narea["ISO3166-1"="${g}"]["admin_level"="2"]->.z;\nnwr(area.z)[railway~"^(station|halt)$"][name~"^(${noms.join("|")})",i];\nout center;`,
      });
    }
  }
  return out;
}

/* Requête pour une simple liste de noms (gares sans position sûre), sur toute l'Europe */
function requeteNoms(noms) {
  const n = [...new Set(noms.map(motif))];
  return `${ENTETE}\nnwr(34,-11,72,32)[railway~"^(station|halt)$"][name~"^(${n.join("|")})",i];\nout center;`;
}

/* `pays` : code du pays de la requête (nom de fichier FR-1.csv, DE2.csv…) ; sans lui on devine d'après la position */
function lireCsv(texte, codePays = null) {
  const l = texte.replace(/^﻿/, "").split(/\r?\n/).filter(Boolean);
  const cols = l[0].split("\t").map((c) => c.replace(/^@/, "").replace(/^::/, ""));
  return l.slice(1).map((x) => { const v = x.split("\t"); return Object.fromEntries(cols.map((c, i) => [c, v[i] || ""])); })
    .map((r) => ({ ...r, lat: +r.lat, lon: +r.lon, pays: codePays })).filter((r) => isFinite(r.lat) && isFinite(r.lon) && (r.lat || r.lon));
}

const d2 = (a, b) => (a[0] - b[0]) ** 2 + ((a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180)) ** 2;

/* → { gares: {cle: [lat, lon, "osm", uic]}, approx: [...], absentes: [...] } */
function rapprocher(gares, lignes, ancien = {}, { approx: accepter = false } = {}) {
  const index = new Map();
  for (const r of lignes) {
    const noms = [r.name, r["name:fr"], r["name:nl"], r["name:de"], r.official_name, ...String(r.alt_name || "").split(";")];
    for (const n of noms.filter(Boolean)) for (const p of [String(n), ...String(n).split(/ - | – /)]) {
      const k = cleGare(p);
      if (!k) continue;
      if (!index.has(k)) index.set(k, new Set());
      index.get(k).add(r);
    }
  }
  const sortie = {}, approx = [], absentes = [], choisies = new Map();
  const pris = [];
  for (const [g, liste] of Object.entries(gares)) {
    for (const x of liste) {
      let trouvee = false;
      const formes = formesDetail(x.name).map((f) => ({ k: cleGare(f.forme), exact: f.sur }));
      for (const f of formes) {
        const c = [...(index.get(f.k) || [])].filter((r) => (r.pays ? r.pays === pays(g) : dans(pays(g), r.lat, r.lon)));
        if (!c.length) continue;
        pris.push({ g: pays(g), nom: x.name, cle: cleGare(x.name), rows: c, exact: f.exact });
        trouvee = true;
        break;
      }
      if (!trouvee) {
        /* repli : le nom OSM commence par celui du jeu (« Valence TGV » → « Valence TGV Sud Rhône-Alpes »), jamais écrit sans --approx */
        const k = cleGare(nettoyer(x.name));
        const c = k.length >= 5 ? [...index].filter(([n]) => n.startsWith(k + " ")).flatMap(([, v]) => [...v]).filter((r) => (r.pays ? r.pays === pays(g) : dans(pays(g), r.lat, r.lon))) : [];
        if (c.length) { pris.push({ g: pays(g), nom: x.name, cle: cleGare(x.name), rows: c, exact: false }); trouvee = true; }
      }
      if (!trouvee) absentes.push({ g: pays(g), nom: x.name });
    }
  }
  /* homonymes : on garde la plus proche du centre des gares sûres (non ambiguës) du même pays */
  const centre = {};
  for (const p of pris.filter((p) => p.rows.length === 1)) (centre[p.g] = centre[p.g] || []).push([p.rows[0].lat, p.rows[0].lon]);
  const med = (a, i) => { const s = a.map((x) => x[i]).sort((u, v) => u - v); return s[Math.floor(s.length / 2)]; };
  for (const p of pris) {
    let r = p.rows[0];
    if (p.rows.length > 1) {
      const c = centre[p.g] && [med(centre[p.g], 0), med(centre[p.g], 1)];
      /* plusieurs entrées (quais, gares du même nom) : les tags « station » d'abord, puis la plus proche */
      const st = p.rows.filter((x) => x.railway === "station");
      const cand = st.length ? st : p.rows;
      r = c ? [...cand].sort((a, b) => d2([a.lat, a.lon], c) - d2([b.lat, b.lon], c))[0] : cand[0];
    }
    if (ancien[p.cle] && ancien[p.cle][2] === "manuel") continue;
    if (!p.exact) { approx.push(`${p.nom} → ${r.name} (${r.lat}, ${r.lon})${accepter ? "" : " · non écrit"}`); if (!accepter) continue; }
    sortie[p.cle] = [Math.round(r.lat * 1e5) / 1e5, Math.round(r.lon * 1e5) / 1e5, "osm", r.uic_ref || undefined].filter((v, i) => i < 3 || v);
  }
  /* on ne signale que les pays couverts par l'export */
  const couverts = new Set(pris.filter((p) => p.exact || accepter).map((p) => p.g));
  return { gares: sortie, approx, absentes: absentes.filter((a) => couverts.has(a.g)).map((a) => a.nom), restes: absentes };
}

module.exports = { requeteNoms, requetes, rapprocher, lireCsv, formesOsm, pays };
