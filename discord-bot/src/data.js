"use strict";
const fs = require("fs");
const path = require("path");
const config = require("./config");
const te = require("./te");
const { cleGare, parseHeure } = require("./temps");

/* Dans le dépôt TCM on lit directement data/arverne/gares.json (même fichier que le site, jamais de dérive) ;
   sinon (dossier copié seul) on prend la copie data/gares.json. */
const FICHIER_SITE = path.join(__dirname, "../../data/arverne/gares.json");
const gares = JSON.parse(fs.readFileSync(fs.existsSync(FICHIER_SITE) ? FICHIER_SITE : path.join(__dirname, "../data/gares.json"), "utf8"));
const demo = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/demo.json"), "utf8"));

/* Liste réelle des quais SNCF (2 297 gares) : voies à quai, quais, longueur du plus long quai, position. */
const quaisSncf = new Map(
  Object.entries(JSON.parse(fs.readFileSync(path.join(__dirname, "../data/quais-sncf.json"), "utf8")).gares).map(([k, v]) => [cleGare(k), v])
);

/* Gares dont le nom du jeu diffère de celui de la liste SNCF */
const ALIAS_QUAIS = { [cleGare("Paris Nord")]: cleGare("Paris-Nord-Surface") };

const coordsExtra = new Map(
  Object.entries(JSON.parse(fs.readFileSync(path.join(__dirname, "../data/coords-extra.json"), "utf8"))).filter(([k]) => k[0] !== "_").map(([k, v]) => [cleGare(k), v])
);

/* Positions exactes des gares du jeu (OpenStreetMap, voir gares-jeu.js et scripts/gares-jeu-import.js) */
const garesJeu = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, "../data/gares-jeu.json"), "utf8")).gares || {}; } catch { return {}; }
})();

/* Voies à quai saisies à la main pour les gares absentes de la liste SNCF (ex. gares étrangères) :
   { "Milano Centrale": { "voies_quai": 24, "quais": 12 }, … } */
const quaisExtra = new Map();
try {
  for (const [n, v] of Object.entries(JSON.parse(fs.readFileSync(path.join(__dirname, "../data/quais-extra.json"), "utf8")))) if (n[0] !== "_") quaisExtra.set(cleGare(n), v);
} catch { /* fichier facultatif */ }

/* Estimation du nombre de voies d'une gare sans donnée réelle, d'après le trafic des horaires chargés :
   1 + √(trains par jour / 2), de 1 à 12 voies. Recalculée à chaque chargement des horaires. */
let voiesEstimees = new Map();
function estimerVoies(circulations) {
  const trains = new Map();
  for (const c of circulations) for (const a of c.arrets) {
    if (!trains.has(a.cle)) trains.set(a.cle, new Set());
    trains.get(a.cle).add(c.compagnie.id + "|" + c.id);
  }
  const m = new Map();
  for (const [k, set] of trains) m.set(k, Math.max(1, Math.min(12, Math.round(1 + Math.sqrt(set.size / 2)))));
  voiesEstimees = m;
}

const COMPAGNIE_DEMO = { id: "arverne", nom: "Arverne", cle: "", url: null, couleur: "#C8461C" };

/* Circulation du contrat → circulation avec heures absolues (minutes depuis minuit du jour 0). */
function normaliser(c, compagnie) {
  let prec = c.jour * 1440 - 1;
  const arrets = [];
  for (const a of c.arrets || []) {
    let arr = parseHeure(a.arrivee), dep = parseHeure(a.depart);
    const mettre = (m) => {
      if (m == null) return null;
      let x = Math.floor(prec / 1440) * 1440 + (m % 1440);
      if (x < prec) x += 1440;
      prec = x;
      return x;
    };
    arr = mettre(arr);
    dep = mettre(dep);
    arrets.push({ gare: a.gare, cle: cleGare(a.gare), arr, dep, estime: !!a.estime });
  }
  return { ...c, compagnie, arrets };
}

/* Gares → nom d'affichage, voies, quais. data/arverne/gares.json (gares du réseau Arverne : voies par axe,
   correspondances) complété pour TOUTES les gares par la liste réelle des quais SNCF. */
function fiche(nom) {
  const k = cleGare(nom);
  let f = { nom };
  for (const [n, g] of Object.entries(gares.gares)) if (cleGare(n) === k || cleGare(g.nom || "") === k) { f = { ...g, nom: g.nom || n }; break; }
  const q = quaisSncf.get(k) || quaisSncf.get(ALIAS_QUAIS[k]);
  if (q) {
    if (!f.voies_quai) f.voies_quai = q.v;
    if (!f.quais) f.quais = q.q;
    if (!f.longueur_quai_max) f.longueur_quai_max = q.l;
    if (f.lat == null) { f.lat = q.la; f.lon = q.lo; }
  }
  /* gares hors liste SNCF (étranger, petites gares) : valeurs saisies à la main (data/quais-extra.json), sinon estimation */
  if (!f.voies_quai) {
    const m = quaisExtra.get(k);
    if (m) Object.assign(f, m);
    else if (voiesEstimees.has(k)) { f.voies_quai = voiesEstimees.get(k); f.estime = true; }
  }
  return f;
}
/* Gares européennes (data/gares-europe.json, voir scripts/build-gares-europe.js) : chargées à la demande. */
let europe = null;
function lireEurope() {
  if (europe) return europe;
  try {
    const j = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/gares-europe.json"), "utf8"));
    europe = { gares: new Map(Object.entries(j.gares)), fond: j.fond || [] };
  } catch {
    europe = { gares: new Map(), fond: [] };
  }
  return europe;
}

const distance2 = (a, b) => (a[0] - b[0]) ** 2 + ((a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180)) ** 2;

/* Noms du jeu → clés de recherche. « Essen (BE) », « Bruxelles-Aéroport-Zaventem ✈ », « Kontich-Lint »,
   « Berlin Hbf-Lehrter », « Frankfurt am Main Hbf » : on retire pays entre parenthèses et pictogrammes, on
   normalise (Hauptbahnhof → Hbf, « am Main » → « Main »), puis on raccourcit le nom mot par mot. */
const PAYS = new Set(["FR", "BE", "DE", "NL", "LU", "CH", "IT", "ES", "GB", "AT", "PL", "CZ", "DK", "PT"]);
function variantesNom(nom) {
  let pays = null;
  let txt = String(nom || "").replace(/\(([A-Za-z]{2})\)/g, (m, c) => { if (PAYS.has(c.toUpperCase())) pays = c.toUpperCase(); return " "; });
  txt = txt.replace(/\([^)]*\)/g, " ").replace(/[^\p{L}\p{N}\s'’.-]/gu, " ");
  const base = cleGare(txt)
    .replace(/\b(hauptbahnhof|hauptbf)\b/g, "hbf")
    .replace(/\b(am|an der|im) main\b/g, "main")
    .replace(/\b(aeroport|airport|flughafen|aeropuerto)\b/g, "aeroport");
  const mots = base.split(" ").filter(Boolean);
  const cles = [];
  const ajouter = (k) => { if (k && !cles.includes(k)) cles.push(k); };
  ajouter(cleGare(txt));
  ajouter(base);
  ajouter(base.replace(/\bhbf\b/g, "hauptbahnhof"));
  ajouter(base.replace(/\b(main|am main)\b/g, "").trim());
  ajouter(base.replace(/\b(am|im|an der|an|bei) /g, "").trim()); /* « Freiburg am Breisgau Hbf » → « freiburg breisgau hbf » (OSM : « Freiburg (Breisgau) Hbf ») */
  const sans = mots.filter((m) => m !== "aeroport");
  for (let n = mots.length - 1; n >= 1; n--) ajouter(mots.slice(0, n).join(" ")); /* préfixes : « berlin hbf lehrter » → « berlin hbf » */
  for (let d = 1; d < mots.length; d++) ajouter(mots.slice(d).join(" ")); /* suffixes : « bruxelles aeroport zaventem » → « zaventem » */
  if (sans.length !== mots.length) ajouter(sans.join(" "));
  return { pays, cles: cles.filter((k, i) => i === 0 || k.length >= 4) };
}

/* Entre plusieurs gares homonymes : le pays indiqué, sinon la plus proche de `ref` (autre gare du train). */
function choisir(liste, pays, ref) {
  let l = liste;
  if (pays) { const f = l.filter((x) => x[2] === pays); if (f.length) l = f; else return null; }
  if (ref && l.length > 1) l = [...l].sort((x, y) => distance2(x, ref) - distance2(y, ref));
  return [l[0][0], l[0][1]];
}

/* Position [lat, lon] d'une gare, ou null. Ordre : coords-extra.json (manuel), gares-jeu.json (OSM), gares.json, liste SNCF, liste européenne (nom exact, puis
   variantes du nom), positions approximatives. Un nom présent dans plusieurs pays est départagé par le pays
   entre parenthèses (« Essen (BE) »), sinon par `ref` : la position d'une autre gare du même train. */
function coordonnees(nom, ref = null) {
  const k = cleGare(nom);
  if (coordsExtra.has(k)) return coordsExtra.get(k); /* corrections manuelles : toujours prioritaires */
  if (garesJeu[k]) return [garesJeu[k][0], garesJeu[k][1]];
  const f = fiche(nom);
  if (f.lat != null && f.lon != null) return [f.lat, f.lon];
  const { pays, cles } = variantesNom(nom);
  const eu = lireEurope().gares;
  for (const c of cles) {
    const liste = eu.get(c);
    if (liste && liste.length) { const r = choisir(liste, pays, ref); if (r) return r; }
  }
  for (const c of cles) if (coordsExtra.has(c)) return coordsExtra.get(c);
  /* dernier recours (avec une gare voisine du même train) : nom OSM suivi d'un complément (« Müllheim (Baden) », « Lahr (Schwarzw) »,
     « Biberach (Baden) »), on prend le plus proche de la gare voisine, à moins de 3° */
  if (ref) {
    const suf = prefixesEurope();
    for (const c of cles.slice(0, 3)) {
      const liste = (suf.get(c) || []).filter((x) => distance2(x, ref) < 9);
      if (liste.length) { const r = choisir(liste, pays, ref); if (r) return r; }
    }
  }
  return null;
}
let prefixes = null;
function prefixesEurope() {
  if (prefixes) return prefixes;
  const eu = lireEurope().gares;
  prefixes = new Map();
  for (const [k, liste] of eu) {
    const m = k.lastIndexOf(" ");
    if (m < 4) continue;
    const base = k.slice(0, m);
    if (eu.has(base)) continue;
    if (!prefixes.has(base)) prefixes.set(base, []);
    prefixes.get(base).push(...liste);
  }
  return prefixes;
}

/* « sûre » = position du jeu (manuelle ou OSM) ou de gares.json / liste SNCF ; sinon approximative (liste européenne, variantes) */
function positionConnue(nom) {
  const k = cleGare(nom);
  if (coordsExtra.has(k) || garesJeu[k]) return true;
  const f = fiche(nom);
  return f.lat != null && f.lon != null;
}

/* Points de fond des cartes : l'Europe (liste européenne), sinon les gares SNCF */
const pointsFond = () => {
  const e = lireEurope().fond;
  return e.length ? e : [...quaisSncf.values()].map((q) => [q.la, q.lo]);
};

/* Voie préférée d'un train en gare. La voie configurée (data/gares.json, gares du réseau Arverne : par axe) ne vaut que
   pour la compagnie du fichier (GARES_JSON_COMPAGNIE, « arverne » par défaut) et est gardée si elle existe réellement à quai ;
   sinon on en choisit une plausible parmi les voies à quai : gare à 2 voies = une voie par sens, sinon répartition stable
   selon le numéro du train. */
const CIE_GARES_JSON = new RegExp(process.env.GARES_JSON_COMPAGNIE || "arverne", "i");
function voiePreferee(gare, circ) {
  const f = fiche(gare);
  const n = f.voies_quai;
  const cfg = f.voies && CIE_GARES_JSON.test((circ.compagnie && circ.compagnie.nom) || "") ? f.voies[String(circ.axe)] || f.voies["*"] || null : null;
  if (cfg && (!n || !/^\d+$/.test(String(cfg)) || +cfg <= n)) return String(cfg);
  if (!n) return cfg ? String(cfg) : null;
  if (n === 1) return "1";
  /* numéros non numériques (« LYD-PLY 2 ») : parseInt donnait 0 et tous les trains tombaient sur la voie 1 → on hache le texte */
  const texte = String(circ.numero ?? "") + "|" + ((circ.compagnie && circ.compagnie.id) || "");
  let num = 0;
  for (let k = 0; k < texte.length; k++) num = (num * 31 + texte.charCodeAt(k)) >>> 0;
  if (n === 2) return circ.sens === "vers_clermont" ? "2" : circ.sens === "depuis_clermont" ? "1" : String((num % 2) + 1);
  return String(((num + (circ.axe || 0)) % n) + 1);
}

/* Occupation des voies d'une gare sur toute la journée des horaires chargés : chaque train garde sa voie préférée si elle
   est libre pendant son arrêt (arrivée → départ, + 3 min de marge), sinon prend la voie à quai suivante qui l'est.
   → Map(id de circulation → voie). Mis en cache par horaires chargés. */
const planVoies = new WeakMap();
function attribuerVoies(d, gare) {
  if (!d || !d.circulations) return new Map();
  const k = cleGare(gare);
  if (!planVoies.has(d)) planVoies.set(d, new Map());
  const cache = planVoies.get(d);
  if (cache.has(k)) return cache.get(k);
  const n = fiche(gare).voies_quai || 0;
  const pool = Array.from({ length: n }, (_, i) => String(i + 1));
  const evts = [];
  for (const c of d.circulations) {
    const a = c.arrets.find((x) => x.cle === k);
    if (!a) continue;
    const debut = a.arr != null ? a.arr : a.dep - 5;
    const fin = (a.dep != null ? a.dep : a.arr + 5) + 3;
    evts.push({ c, debut, fin, pref: voiePreferee(gare, c) });
  }
  evts.sort((x, y) => x.debut - y.debut || x.fin - y.fin || String(x.c.id).localeCompare(String(y.c.id)));
  const libreA = new Map(); /* voie → fin du dernier occupant */
  const out = new Map();
  for (const e of evts) {
    const i = pool.indexOf(e.pref);
    const suite = i >= 0 ? pool.slice(i + 1).concat(pool.slice(0, i)) : pool;
    const candidats = [e.pref, ...suite].filter((v, j, t) => v != null && t.indexOf(v) === j);
    let choix = candidats.find((v) => (libreA.get(v) ?? -Infinity) <= e.debut);
    if (choix == null) choix = candidats.sort((x, y) => (libreA.get(x) ?? -Infinity) - (libreA.get(y) ?? -Infinity))[0] ?? null; /* gare saturée : la moins occupée */
    if (choix != null) libreA.set(choix, e.fin);
    out.set(e.c.id, choix);
  }
  cache.set(k, out);
  return out;
}

/* Voie d'un train en gare : celle du plan d'occupation si les horaires `d` sont donnés, sinon la voie préférée. */
function voie(gare, circ, d) {
  if (d) { const v = attribuerVoies(d, gare).get(circ.id); if (v !== undefined) return v; }
  return voiePreferee(gare, circ);
}

/* « 8 voies à quai · 4 quais · quai max 498 m » (null si inconnu) */
function infosQuais(gare) {
  const f = fiche(gare);
  const p = [];
  if (f.voies_quai) p.push(f.estime ? `≈ ${f.voies_quai} voie${f.voies_quai > 1 ? "s" : ""} (estimé)` : `${f.voies_quai} voie${f.voies_quai > 1 ? "s" : ""} à quai`);
  if (f.quais) p.push(`${f.quais} quai${f.quais > 1 ? "s" : ""}`);
  if (f.longueur_quai_max) p.push(`quai max ${f.longueur_quai_max} m`);
  return p.length ? p.join(" · ") : null;
}

function correspondanceMin(cle) {
  for (const [n, g] of Object.entries(gares.gares)) if (cleGare(n) === cle && g.correspondance_min) return g.correspondance_min;
  return gares.correspondance_min || 6;
}

let cache = null;
let enCours = null;
const VIDE = { genere: 0, circulations: [], compagnies: [] };

/* → { genere, circulations, compagnies: [{...compagnie, ok, erreur, n}] }
   Certaines API mettent 20 à 30 s : on sert le cache existant tout de suite et on le
   rafraîchit en arrière-plan quand il est périmé. Seul le tout premier chargement attend. */
async function charger(force = false) {
  if (!force && cache) {
    if (Date.now() - cache.t >= config.cacheMs) rafraichir().catch(() => {});
    return cache.val;
  }
  return rafraichir();
}

/* Pour l'autocomplétion (Discord exige une réponse en 3 s) : jamais d'attente. */
function instantane() {
  if (!cache || Date.now() - cache.t >= config.cacheMs) rafraichir().catch(() => {});
  return cache ? cache.val : VIDE;
}

function rafraichir() {
  if (!enCours) enCours = recharger().finally(() => { enCours = null; });
  return enCours;
}

async function recharger() {
  const liste = config.compagnies.length ? config.compagnies : config.demo ? [COMPAGNIE_DEMO] : [];
  const resultats = await Promise.all(
    liste.map(async (co) => {
      try {
        const brut = config.compagnies.length ? await te.lire(co) : demo.circulations;
        const circ = require("./trafic").sansRestesMinuit(brut.map((c) => normaliser(c, co)));
        return { co: { ...co, ok: true, n: circ.length }, circ };
      } catch (e) {
        const ancien = cache && cache.val.circulations.filter((c) => c.compagnie.id === co.id);
        return { co: { ...co, ok: false, erreur: e.message, n: ancien ? ancien.length : 0, perime: !!(ancien && ancien.length) }, circ: ancien || [] };
      }
    })
  );
  const val = {
    genere: Date.now(),
    circulations: resultats.flatMap((r) => r.circ),
    compagnies: resultats.map((r) => r.co),
  };
  estimerVoies(val.circulations);
  cache = { t: Date.now(), val };
  return val;
}

/* Flottes (getCompanyEngines), en cache 10 min ; sans accès direct, rames déduites des horaires. */
const cacheFlottes = new Map();
async function flottes(compagnies) {
  const out = {};
  await Promise.all(
    compagnies.map(async (co) => {
      const c = cacheFlottes.get(co.id);
      if (c && Date.now() - c.t < 600000) return void (out[co.id] = c.v);
      let v;
      try {
        const api = await te.flotte(co);
        if (api) v = { source: "api", engins: api };
      } catch (e) {
        v = { erreur: e.message };
      }
      if (!v) {
        const noms = new Set(((cache && cache.val.circulations) || []).filter((x) => x.compagnie.id === co.id && x.materiel).map((x) => x.materiel));
        v = { source: "horaires", engins: [...noms].sort().map((nom) => ({ nom, quantite: 0 })) };
      }
      if (!v.erreur) cacheFlottes.set(co.id, { t: Date.now(), v });
      out[co.id] = v;
    })
  );
  return out;
}

function nomsDeGares(d) {
  const m = new Map();
  for (const c of d.circulations) for (const a of c.arrets) if (!m.has(a.cle)) m.set(a.cle, a.gare);
  return [...m.values()].sort((a, b) => a.localeCompare(b, "fr"));
}

/* Retrouve une gare à partir d'un texte libre (exact, puis préfixe, puis contient). */
function trouverGare(d, texte) {
  const k = cleGare(texte);
  if (!k) return null;
  const noms = nomsDeGares(d);
  return noms.find((n) => cleGare(n) === k) || noms.find((n) => cleGare(n).startsWith(k)) || noms.find((n) => cleGare(n).includes(k)) || null;
}

module.exports = { attribuerVoies, estimerVoies, positionConnue, flottes, coordonnees, variantesNom, pointsFond, charger, instantane, nomsDeGares, trouverGare, fiche, voie, infosQuais, correspondanceMin, gares };
