#!/usr/bin/env node
/* Génère data/codes-nationaux.local.json (ignoré par Git, prioritaire sur data/codes-nationaux.json) : codes de gares propres à chaque pays (OpenStreetMap : railway:ref, ref:crs au Royaume-Uni),
   ex. Bruxelles-Midi FBMZ (Infrabel), Mannheim RM (DS100), Breda Bd (NS), Manchester Piccadilly MAN (CRS).
     node scripts/build-codes-nationaux.js exports/*.csv  export-overpass.json …
   Entrées : exports CSV d'Overpass (requêtes de scripts/overpass-codes.js, séparateur tabulation) ou JSON (nwr … out tags).
   Fusionne avec le fichier existant. Données © contributeurs OpenStreetMap, licence ODbL. */
const fs = require("fs");
const path = require("path");
const { cleGare } = require("../src/temps");

/* fichier local, ignoré par Git : le bot le lit en priorité sur data/codes-nationaux.json (celui du dépôt) */
const SORTIE = path.join(__dirname, "../data/codes-nationaux.local.json");
/* pays d'après les 2 premiers chiffres du code UIC */
const PAYS_UIC = { 70: "GB", 71: "ES", 80: "DE", 81: "AT", 82: "LU", 83: "IT", 84: "NL", 85: "CH", 86: "DK", 87: "FR", 88: "BE" };

const fichiers = process.argv.slice(2);
if (!fichiers.length) { console.error("usage : node scripts/build-codes-nationaux.js export.csv|json …"); process.exit(1); }

const lignes = []; /* { noms[], uic, code } */
function ajouter(noms, uic, ref, crs) {
  uic = String(uic || "").replace(/\D/g, "").slice(0, 7);
  /* ref:crs = code britannique (certaines gares étrangères en portent un pour l'Eurostar : on ne le garde que pour le Royaume-Uni) */
  const pays = PAYS_UIC[uic.slice(0, 2)] || (crs ? "GB" : null);
  if (pays === "FR") return; /* France : trigramme SNCF (data/trigrammes-sncf.json) */
  const code = String((pays === "GB" ? crs || ref : ref) || "").trim();
  if (!code || code.length > 8 || /[;,]/.test(code)) return; /* codes multiples ou douteux écartés */
  const liste = new Set();
  for (const nom of noms.filter(Boolean)) {
    liste.add(nom);
    for (const p of nom.split(/\s+-\s+|\//)) liste.add(p);
    liste.add(nom.replace(/hauptbahnhof/i, "Hbf")); liste.add(nom.replace(/hauptbahnhof/i, "HB")); liste.add(nom.replace(/\s+international$/i, ""));
  }
  lignes.push({ noms: [...liste], uic, code, pays });
}
for (const f of fichiers) {
  const txt = fs.readFileSync(f, "utf8");
  if (txt.trim().startsWith("{")) {
    for (const e of JSON.parse(txt).elements || []) {
      const t = e.tags || {};
      ajouter([t.name, t["name:fr"], t["name:en"], t["name:de"], t["name:nl"], t.short_name], t.uic_ref || t["ref:FR:uic8"], t["railway:ref"], t["ref:crs"]);
    }
  } else {
    const [entete, ...corps] = txt.split(/\r?\n/).filter(Boolean);
    const col = entete.split("\t");
    const ix = (n) => col.indexOf(n);
    for (const l of corps) {
      const c = l.split("\t");
      ajouter(["name", "name:fr", "name:nl", "name:de", "alt_name", "official_name"].map((n) => c[ix(n)]), c[ix("uic_ref")], c[ix("railway:ref")], c[ix("ref:crs")]);
    }
  }
}
let existant = {};
try { existant = JSON.parse(fs.readFileSync(SORTIE, "utf8")); } catch { /* premier passage */ }
const uic = { ...(existant.uic || {}) }, noms = { ...(existant.noms || {}) };
for (const l of lignes) {
  const v = [l.code, l.pays];
  if (l.uic.length >= 6) uic[l.uic] = v;
  for (const n of l.noms) { const k = cleGare(n); if (k && k.length > 2 && !noms[k]) noms[k] = v; }
}
fs.writeFileSync(SORTIE, JSON.stringify({ _doc: "Codes nationaux de gares (OpenStreetMap railway:ref / ref:crs, © contributeurs OpenStreetMap, ODbL) : [code, pays]. uic : code UIC (7 chiffres) ; noms : nom normalisé (temps.cleGare). Régénérer avec scripts/build-codes-nationaux.js.", uic, noms }) + "\n");
console.log(lignes.length, "gares lues →", Object.keys(uic).length, "par UIC,", Object.keys(noms).length, "par nom");
