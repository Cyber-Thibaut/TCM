"use strict";
/* Lecture d'une compagnie : API Train Empire (getTrajects) ou relais au format Arverne.
   La logique de regroupement des tronçons en trains est celle de api/arverne.js du site. */
const { TE_BASE } = require("./config");
const { sansAccent } = require("./temps");

const min = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
  return m ? +m[1] * 60 + +m[2] : null;
};
const prix = (s) => {
  const n = parseFloat(String(s || "0").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const GAMMES = { 1: "express", 2: "regio", 3: "navette", 4: "nuit" };
function gammeDe(service, numero) {
  const s = sansAccent(service).toLowerCase();
  if (s.startsWith("express")) return "express";
  if (s.startsWith("regio")) return "regio";
  if (s.startsWith("navette")) return "navette";
  if (s.startsWith("nuit")) return "nuit";
  return (numero && GAMMES[numero[0]]) || "autre";
}

/* Certaines API renvoient des apostrophes échappées (« St-Georges-d\\\'Aurac ») */
const propre = (x) => (x == null ? x : String(x).replace(/\\+(['"])/g, "$1"));

/* Les arrêts intermédiaires n'ont pas d'heure dans l'API : on l'estime au prorata entre
   les deux arrêts horodatés qui les encadrent (marqués estime: true). */
function estimer(arrets) {
  const t = arrets.map((a) => min(a.depart) ?? min(a.arrivee));
  for (let i = 1; i < arrets.length - 1; i++) {
    if (t[i] != null) continue;
    let p = i - 1; while (p >= 0 && t[p] == null) p--;
    let n = i + 1; while (n < arrets.length && t[n] == null) n++;
    if (p < 0 || n >= arrets.length) continue;
    let tp = t[p], tn = min(arrets[n].arrivee) ?? t[n];
    if (tn < tp) tn += 1440;
    const m = Math.round(tp + ((tn - tp) * (i - p)) / (n - p)) % 1440;
    const h = String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
    arrets[i].arrivee = arrets[i].depart = h;
    arrets[i].estime = true;
  }
}

/* Un train qui franchit minuit apparaît dans l'API avec day=0 pour la partie avant minuit et day=1 pour la
   suite : on le recolle en une seule circulation. Deux groupes de même nom sont fusionnés quand le second
   repart de la gare où le premier s'arrête, au plus 2 h après (un même train quotidien, lui, repart de son origine). */
function bornes(g) {
  let debut = Infinity, fin = -Infinity, origine = null, terminus = null;
  for (const t of g.troncons) {
    const d = min(t.departure), a = min(t.arrival);
    if (d == null) continue;
    const ad = g.jour * 1440 + d;
    const aa = a == null ? ad : ad + ((a - d + 1440) % 1440);
    if (ad < debut) { debut = ad; origine = sansAccent(String(t.from).trim()).toLowerCase(); }
    if (aa > fin) { fin = aa; terminus = sansAccent(String(t.to).trim()).toLowerCase(); }
  }
  return { debut, fin, origine, terminus };
}
function fusionnerMinuit(groupes) {
  const parNom = new Map();
  for (const g of groupes) {
    if (!parNom.has(g.nom)) parNom.set(g.nom, []);
    parNom.get(g.nom).push(g);
  }
  const out = [];
  for (const liste of parNom.values()) {
    liste.sort((a, b) => a.jour - b.jour);
    const restants = liste.map((g) => ({ g, b: bornes(g) }));
    while (restants.length) {
      let { g, b } = restants.shift();
      for (let i = 0; i < restants.length; ) {
        const s = restants[i];
        const ecart = s.b.debut - b.fin;
        if (s.g.jour > g.jour && s.b.origine && s.b.origine === b.terminus && ecart >= -5 && ecart <= 120) {
          g = { ...g, troncons: [...g.troncons, ...s.g.troncons] };
          b = bornes(g);
          restants.splice(i, 1);
          i = 0;
        } else i++;
      }
      out.push(g);
    }
  }
  return out;
}

/* Arrêts intermédiaires : séparés par « ; » ou « - », mais certaines gares ont un « - » dans leur nom
   (« Châtelet - Les Halles », « Les Arcs - Draguignan »…) : on les recolle d'après la liste des gares du jeu. */
let composes = null;
function nomsComposes() {
  if (composes) return composes;
  composes = new Set();
  try {
    for (const l of Object.values(require("../data/jeu-gares-export.json"))) for (const g of l) if (/ - /.test(g.name)) composes.add(sansAccent(g.name).toLowerCase().replace(/\s+/g, " "));
  } catch { /* liste absente : pas de recollage */ }
  return composes;
}
function decouper(txt) {
  const parts = String(txt).split(/\s*;\s*|\s+-\s+/).map((x) => x.trim()).filter(Boolean);
  const set = nomsComposes();
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    let fait = false;
    for (const n of [3, 2]) {
      if (i + n > parts.length) continue;
      const nom = parts.slice(i, i + n).join(" - ");
      if (set.has(sansAccent(nom).toLowerCase().replace(/\s+/g, " "))) { out.push(nom); i += n - 1; fait = true; break; }
    }
    if (!fait) out.push(parts[i]);
  }
  return out;
}

function regrouper(troncons) {
  troncons = (troncons || []).map((t) => t && { ...t, name: propre(t.name), from: propre(t.from), to: propre(t.to), intermediate: propre(t.intermediate) });
  const groupes = new Map();
  for (const t of troncons) {
    if (!t || (t.type && t.type !== "v")) continue;
    const nom = String(t.name || "").trim() || "sans-nom-" + t.innerID;
    const jour = +t.day || 0;
    const cle = nom + "|" + jour;
    if (!groupes.has(cle)) groupes.set(cle, { nom, jour, troncons: [] });
    groupes.get(cle).troncons.push(t);
  }
  const circulations = [];
  for (const g of fusionnerMinuit([...groupes.values()])) {
    const ts = g.troncons;
    const gares = (t) => [t.from, ...(t.intermediate && t.intermediate !== "direct" ? decouper(t.intermediate) : []), t.to].map((x) => String(x).trim());
    let ordre = [];
    for (const t of [...ts].sort((a, b) => gares(b).length - gares(a).length)) {
      const gs = gares(t);
      if (!ordre.length) ordre = gs;
      else
        for (let i = 0; i < gs.length; i++) {
          if (ordre.includes(gs[i])) continue;
          const avant = gs.slice(0, i).reverse().find((x) => ordre.includes(x));
          const apres = gs.slice(i + 1).find((x) => ordre.includes(x));
          if (avant) ordre.splice(ordre.indexOf(avant) + 1, 0, gs[i]);
          else if (apres) ordre.splice(ordre.indexOf(apres), 0, gs[i]);
          else ordre.push(gs[i]);
        }
    }
    const arrets = ordre.map((gare) => ({ gare, arrivee: null, depart: null }));
    const A = Object.fromEntries(arrets.map((a) => [a.gare, a]));
    for (const t of ts) {
      const d = A[String(t.from).trim()], a = A[String(t.to).trim()];
      if (d && t.departure && (!d.depart || min(t.departure) < min(d.depart))) d.depart = t.departure;
      if (a && t.arrival && (!a.arrivee || min(t.arrival) > min(a.arrivee))) a.arrivee = t.arrival;
    }
    arrets[0].arrivee = null;
    arrets[arrets.length - 1].depart = null;
    estimer(arrets);
    const principal = ts.find((t) => String(t.from).trim() === ordre[0] && String(t.to).trim() === ordre[ordre.length - 1]) || ts[0];
    const numero = (/(?:^|\D)([1-4]\d{3})(?!\d)/.exec(g.nom) || [])[1] || null;
    const axe = numero && GAMMES[numero[0]] ? +numero[1] : null;
    const sens = numero && GAMMES[numero[0]] ? (+numero[3] % 2 ? "depuis_clermont" : "vers_clermont") : null;
    const term = ts.find((t) => String(t.to).trim() === ordre[ordre.length - 1] && t.arrivalR);
    let retard = null;
    if (term && term.arrival) {
      let r = min(term.arrivalR) - min(term.arrival);
      if (r < -720) r += 1440;
      if (r > 720) r -= 1440;
      retard = r;
    }
    circulations.push({
      id: (numero || g.nom.replace(/\W+/g, "-")) + "-" + g.jour,
      numero: numero || g.nom,
      nom: g.nom,
      gamme: gammeDe(principal.service, numero),
      service: principal.service || null,
      axe, sens, jour: g.jour,
      materiel: principal.trainset || null,
      prix: { premiere: prix(principal.price1), seconde: prix(principal.price2) },
      en_circulation: ts.some((t) => String(t.ongoing) === "1"),
      retard,
      arrets,
    });
  }
  return circulations;
}

const DELAI_MS = (+process.env.API_TIMEOUT_SECONDS || 45) * 1000;

async function getJson(url) {
  const r = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(DELAI_MS) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const txt = await r.text();
  try { return JSON.parse(txt); } catch { throw new Error("réponse illisible"); }
}

/* → liste de circulations au format du contrat, pour une compagnie */
async function lire(compagnie) {
  if (compagnie.url) {
    const u = new URL(compagnie.url);
    if (compagnie.cle) u.searchParams.set("auth", compagnie.cle);
    const j = await getJson(u);
    return Array.isArray(j.circulations) ? j.circulations : [];
  }
  const u = new URL("getTrajects.php", TE_BASE);
  u.searchParams.set("auth", compagnie.cle);
  u.searchParams.set("limit", "1000");
  const j = await getJson(u);
  if (!Array.isArray(j)) throw new Error(j && (j.error || j.erreur) ? String(j.error || j.erreur) : "réponse inattendue");
  return regrouper(j);
}

/* Flotte de la compagnie (getCompanyEngines) → [{ id, nom, quantite, img }] ; null si pas d'API directe */
async function flotte(compagnie) {
  if (compagnie.url || !compagnie.cle) return null;
  const u = new URL("getCompanyEngines.php", TE_BASE);
  u.searchParams.set("auth", compagnie.cle);
  u.searchParams.set("noPic", "1");
  const j = await getJson(u);
  if (!Array.isArray(j)) throw new Error("réponse inattendue");
  return j.map((e) => {
    /* img = image de l'engin « pour la compagnie » : livrée personnalisée (…/matos/co<id>/<n>.png) si elle existe */
    let img = null;
    try { img = e.img ? new URL(e.img, "https://www.train-empire.com/fr/matos/").href : null; } catch { /* URL illisible */ }
    return { id: e.id, nom: propre(e.name), quantite: +e.quant || 0, img, perso: !!img && /\/matos\/co\d+\//.test(img) };
  });
}

module.exports = { lire, regrouper, flotte, decouper };
