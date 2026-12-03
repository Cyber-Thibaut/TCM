/* Relais Arverne : appelle l'API Train Empire avec la clé du serveur (variable TE_API_KEY),
   regroupe les tronçons en trains et renvoie le format décrit dans docs/arverne/CONTRAT.md.
   Sans clé ou si l'API ne répond pas : 503, et le navigateur bascule sur data/arverne/demo.json.
   GET /api/arverne            → circulations
   GET /api/arverne?gares=1    → gares desservies par la compagnie (getCompanyStations), pour la mise au point */
"use strict";

const BASE = "https://train-empire.com/api/";
const CACHE_S = 120;

const sansAccent = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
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

/* L'API renvoie des noms avec des apostrophes échappées plusieurs fois (« St-Georges-d\\\\\\'Aurac »)
   et un tiret en tête des noms de rame (« –RGL 01 »). On nettoie tout à l'entrée. */
const propre = (s) => String(s == null ? "" : s).replace(/\\+(['"])/g, "$1").replace(/\\+/g, "").trim();
const nomRame = (s) => propre(s).replace(/^[\s\-–—]+/, "");
/* gares intermédiaires : séparées par « ; » (ou « - » dans l'ancien format) */
const decoupe = (s) => propre(s).split(/\s*;\s*|\s+-\s+/).filter(Boolean);

/* Date de Paris (AAAA-MM-JJ) à l'instant t */
function dateParis(t = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
}
function isoParis(t = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZoneName: "longOffset", hour12: false })
      .formatToParts(t)
      .map((x) => [x.type, x.value])
  );
  const off = (p.timeZoneName || "GMT+01:00").replace("GMT", "") || "+00:00";
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${off}`;
}

/* Tronçons Train Empire → circulations.
   Un train = tous les tronçons de même name et même day. Chaque tronçon donne l'heure de départ
   à sa gare d'origine et l'heure d'arrivée à sa gare de destination ; les gares « intermediate »
   d'un tronçon sans tronçon propre restent sans heure. */
function regrouper(troncons) {
  const groupes = new Map();
  for (const brut of troncons) {
    if (!brut || (brut.type && brut.type !== "v")) continue;
    const t = Object.assign({}, brut, { from: propre(brut.from), to: propre(brut.to), name: propre(brut.name), trainset: nomRame(brut.trainset), intermediate: propre(brut.intermediate) });
    const nom = String(t.name || "").trim() || "sans-nom-" + t.innerID;
    const jour = +t.day || 0;
    const cle = nom + "|" + jour;
    if (!groupes.has(cle)) groupes.set(cle, { nom, jour, troncons: [] });
    groupes.get(cle).troncons.push(t);
  }

  const circulations = [];
  for (const g of groupes.values()) {
    const ts = g.troncons;
    /* ordre des gares : on part du tronçon le plus long (le plus de gares), puis on insère
       les gares des autres tronçons à leur place */
    const gares = (t) => [t.from, ...(t.intermediate && t.intermediate !== "direct" ? decoupe(t.intermediate) : []), t.to].map((x) => String(x).trim());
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
      const d = A[String(t.from).trim()],
        a = A[String(t.to).trim()];
      if (d && t.departure && (!d.depart || min(t.departure) < min(d.depart))) d.depart = t.departure;
      if (a && t.arrival && (!a.arrivee || min(t.arrival) > min(a.arrivee))) a.arrivee = t.arrival;
    }
    arrets[0].arrivee = null;
    arrets[arrets.length - 1].depart = null;

    /* tronçon principal : celui qui part de l'origine et va le plus loin */
    const principal = ts.find((t) => String(t.from).trim() === ordre[0] && String(t.to).trim() === ordre[ordre.length - 1]) || ts[0];
    const numero = (/(?:^|\D)([1-4]\d{3})(?!\d)/.exec(g.nom) || [])[1] || null; /* numéro GADD (gamme 1 à 4) */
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
      axe,
      sens,
      jour: g.jour,
      materiel: principal.trainset || null,
      filiale: principal.filiale || null,
      prix: { premiere: prix(principal.price1), seconde: prix(principal.price2) },
      en_circulation: ts.some((t) => String(t.ongoing) === "1"),
      retard,
      arrets,
    });
  }
  const premier = (c) => c.jour * 1440 + (min(c.arrets[0].depart) ?? 0);
  return circulations.sort((a, b) => premier(a) - premier(b));
}

async function appeler(script, params) {
  const u = new URL(script + ".php", BASE);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error("Train Empire " + script + " : HTTP " + r.status);
  const txt = await r.text();
  try {
    return JSON.parse(txt);
  } catch (e) {
    throw new Error("Train Empire " + script + " : réponse illisible");
  }
}

module.exports = async function handler(req, res) {
  const cle = process.env.TE_API_KEY;
  res.setHeader("content-type", "application/json; charset=utf-8");
  if (!cle) {
    res.statusCode = 503;
    return res.end(JSON.stringify({ erreur: "TE_API_KEY absente : le site utilise les données de démonstration." }));
  }
  try {
    const q = (req.query) || Object.fromEntries(new URL(req.url, "http://x").searchParams);
    if (q.gares) {
      const g = await appeler("getCompanyStations", { auth: cle });
      res.setHeader("cache-control", `s-maxage=3600, stale-while-revalidate=86400`);
      return res.end(JSON.stringify(g));
    }
    const brut = await appeler("getTrajects", { auth: cle, limit: 1000 });
    const out = {
      genere: isoParis(),
      source: "train-empire",
      date: dateParis(),
      circulations: regrouper(Array.isArray(brut) ? brut : []),
    };
    res.setHeader("cache-control", `s-maxage=${CACHE_S}, stale-while-revalidate=600`);
    return res.end(JSON.stringify(out));
  } catch (e) {
    res.statusCode = 502;
    return res.end(JSON.stringify({ erreur: String(e.message || e) }));
  }
};
module.exports.regrouper = regrouper;
