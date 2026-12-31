"use strict";
/* Alliance « La Cour des Miracles » : réponses de l'espace web (cour-des-miracles/, api/cour.js).
   Fonctions pures sur les horaires fusionnés `d` (data.charger()) : accueil, recherche de trajets, gares. */
const data = require("./data");
const { creerPlanificateur } = require("./planner");
const { prixTrajet } = require("./prix");
const { cleGare, parseHeure } = require("./temps");

const NOM = "La Cour des Miracles";
const HORIZON = 72 * 60;   /* fenêtre de recherche « partir après » */
const CORRESP_MAX = 4;     /* limite du planificateur */

const entier = (v, min, max, defaut) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : defaut;
};
const texte = (v) => String(Array.isArray(v) ? v[0] : v ?? "").slice(0, 80).trim();
const retardDe = (c) => (c.retard > 0 ? c.retard : 0);
const hDep = (a) => a.dep ?? a.arr;
const hArr = (a) => a.arr ?? a.dep;

function roule(c, t) {
  const st = c.arrets.filter((a) => hDep(a) != null);
  if (st.length < 2) return false;
  const x = t - retardDe(c);
  return x >= hDep(st[0]) && x <= hArr(st[st.length - 1]);
}

function accueil(d, t) {
  const gares = data.nomsDeGares(d);
  const parCie = d.compagnies.map((co) => {
    const trains = d.circulations.filter((c) => c.compagnie.id === co.id);
    const desservies = new Set(trains.flatMap((c) => c.arrets.map((a) => a.cle)));
    return {
      id: co.id, nom: co.nom, couleur: co.couleur, ok: co.ok, perime: !!co.perime,
      trains: trains.filter((c) => c.jour === 0).length,
      enRoute: trains.filter((c) => roule(c, t)).length,
      retards: trains.filter((c) => c.jour === 0 && c.retard > 0).length,
      gares: desservies.size,
    };
  });
  /* gares partagées : là où l'alliance permet de changer de compagnie */
  const parGare = new Map();
  for (const c of d.circulations) for (const a of c.arrets) {
    if (!parGare.has(a.cle)) parGare.set(a.cle, { gare: a.gare, cies: new Set(), trains: 0 });
    const g = parGare.get(a.cle);
    g.cies.add(c.compagnie.id);
    if (c.jour === 0) g.trains++;
  }
  const poles = [...parGare.values()]
    .filter((g) => g.cies.size > 1)
    .sort((a, b) => b.cies.size - a.cies.size || b.trains - a.trains || a.gare.localeCompare(b.gare, "fr"))
    .slice(0, 12)
    .map((g) => ({ gare: g.gare, compagnies: [...g.cies], trains: g.trains }));
  const circulant = d.circulations.filter((c) => roule(c, t))
    .sort((a, b) => a.compagnie.nom.localeCompare(b.compagnie.nom, "fr") || String(a.numero).localeCompare(String(b.numero)))
    .map((c) => ({
      cie: c.compagnie.id, numero: c.numero, service: c.service || null, materiel: c.materiel || null, retard: retardDe(c),
      de: c.arrets[0].gare, vers: c.arrets[c.arrets.length - 1].gare,
      prochain: (() => {
        const a = c.arrets.find((x) => hArr(x) != null && hArr(x) + retardDe(c) >= t && x !== c.arrets[0]);
        return a ? { gare: a.gare, heure: hArr(a) + retardDe(c) } : null;
      })(),
    }));
  return { nom: NOM, minutes: t, compagnies: parCie, gares, poles, enRoute: circulant };
}

/* Découpe un trajet en étapes lisibles. */
function etapes(j) {
  return j.legs.map((l) => {
    if (l.type === "pied") return { type: "pied", min: l.min };
    const i = l.c.arrets.findIndex((a) => a.cle === l.de.cle && hDep(a) % 1440 === l.de.d % 1440);
    const k = l.c.arrets.findIndex((a, n) => n > i && a.cle === l.vers.cle);
    return {
      type: "train", cie: l.c.compagnie.id, numero: l.c.numero, service: l.c.service || null, materiel: l.c.materiel || null,
      retard: retardDe(l.c),
      de: l.de.gare, dep: l.de.d, depEstime: !!l.de.estime,
      vers: l.vers.gare, arr: l.vers.a, arrEstime: !!l.vers.estime,
      arrets: i >= 0 && k > i ? l.c.arrets.slice(i + 1, k).map((a) => a.gare) : [],
    };
  });
}

const trains = (j) => j.legs.filter((l) => l.type === "train");

/* Met bout à bout deux trajets (passage par une gare). Même train qui continue : ce n'est pas une correspondance. */
function joindre(a, b) {
  const fin = trains(a).at(-1), debut = trains(b)[0];
  let legsB = b.legs;
  let legsA = a.legs;
  if (fin && debut && legsA.at(-1) === fin && legsB[0] === debut && fin.c.compagnie.id === debut.c.compagnie.id && fin.c.id === debut.c.id && debut.de.d - fin.vers.a < 720) {
    legsA = [...legsA.slice(0, -1), { ...fin, vers: debut.vers }];
    legsB = legsB.slice(1);
  }
  const legs = [...legsA, ...legsB];
  return { depart: a.depart, arrivee: b.arrivee, legs, correspondances: legs.filter((l) => l.type === "train").length - 1 };
}

/* Trajets partant à partir de `depuis` (avec passage éventuel par `via`). */
function partirApres(plan, o, depuis, n) {
  if (!o.via) return plan.chercher(o.de, o.vers, depuis, n);
  const out = [];
  let t = depuis;
  for (let essai = 0; essai < n * 3 && out.length < n; essai++) {
    const premiers = plan.chercher(o.de, o.via, t, 1);
    if (!premiers.length) break;
    const a = premiers[0];
    /* le même train peut continuer : on repart dès son arrivée, sinon il faut le temps de correspondance */
    const direct = plan.chercher(o.via, o.vers, a.arrivee, 3)
      .map((b) => ({ a, b, j: joindre(a, b) }))
      .filter(({ b, j }) => j.legs.length < a.legs.length + b.legs.length || b.depart >= a.arrivee + o.correspondance(cleGare(o.via)))
      .sort((x, y) => x.j.arrivee - y.j.arrivee)[0];
    if (direct && !out.some((r) => r.arrivee === direct.j.arrivee && r.depart >= direct.j.depart)) out.push(direct.j);
    t = a.depart + 1;
  }
  return out;
}

/* Trajets arrivant au plus tard à `limite` : on avance de départ en départ et on garde les derniers. */
function arriverAvant(plan, o, limite, n, maintenant) {
  const trouves = [];
  let t = Math.max(limite - 24 * 60, maintenant); /* jamais un train déjà parti */
  for (let essai = 0; essai < 80 && t <= limite; essai++) {
    const lot = partirApres(plan, o, t, 3);
    if (!lot.length) break;
    for (const j of lot) if (j.arrivee <= limite && !trouves.some((r) => r.depart === j.depart && r.arrivee === j.arrivee)) trouves.push(j);
    if (lot.every((j) => j.arrivee > limite)) break;
    t = Math.max(t + 1, lot.at(-1).depart + 1);
  }
  const domine = (a, b) => a !== b && a.depart >= b.depart && a.arrivee <= b.arrivee && a.correspondances <= b.correspondances;
  return trouves.filter((j) => !trouves.some((r) => domine(r, j))).sort((a, b) => a.depart - b.depart).slice(-n);
}

/* q : { de, vers, via?, jour: 0|1, heure: "HH:MM", sens: "depart"|"arrivee", cies: "a,b", corr: 0-4, marge: min en plus } */
function trajets(d, q, t) {
  const saisieDe = texte(q.de), saisieVers = texte(q.vers), saisieVia = texte(q.via);
  const de = data.trouverGare(d, saisieDe), vers = data.trouverGare(d, saisieVers);
  const via = saisieVia ? data.trouverGare(d, saisieVia) : null;
  if (!de) return { erreur: saisieDe ? `Gare de départ inconnue : ${saisieDe}` : "Indiquez une gare de départ." };
  if (!vers) return { erreur: saisieVers ? `Gare d'arrivée inconnue : ${saisieVers}` : "Indiquez une gare d'arrivée." };
  if (saisieVia && !via) return { erreur: `Gare de passage inconnue : ${saisieVia}` };
  if (cleGare(de) === cleGare(vers)) return { erreur: "Le départ et l'arrivée sont identiques." };
  if (via && [cleGare(de), cleGare(vers)].includes(cleGare(via))) return { erreur: "La gare de passage doit différer du départ et de l'arrivée." };

  let jour = entier(q.jour, 0, 1, 0);
  const arrivee = texte(q.sens) === "arrivee";
  const h = parseHeure(texte(q.heure));
  const heure = h != null ? h : arrivee ? 23 * 60 + 59 : jour ? 0 : t;
  /* une heure de départ déjà passée aujourd'hui vaut pour demain (comme /itineraire) */
  const reporte = !arrivee && !jour && h != null && h < t - 5;
  if (reporte) jour = 1;
  const instant = jour * 1440 + heure;
  if (arrivee && instant <= t) return { erreur: "Cette heure d'arrivée est déjà passée : choisissez « Demain »." };
  const voulues = new Set(texte(q.cies).split(",").filter(Boolean));
  const circulations = voulues.size ? d.circulations.filter((c) => voulues.has(c.compagnie.id)) : d.circulations;
  const corrMax = entier(q.corr, 0, CORRESP_MAX, CORRESP_MAX);
  const marge = entier(q.marge, 0, 120, 0);
  const correspondance = (cle) => data.correspondanceMin(cle) + marge;

  const plan = creerPlanificateur(circulations, {
    correspondanceMin: correspondance,
    aPied: data.gares.a_pied || [],
    maxCorresp: corrMax,
    repeter: arrivee ? { depuis: Math.max(instant - 24 * 60, t), jusqua: instant + 60 } : { depuis: instant, jusqua: instant + HORIZON },
  });
  const o = { de, vers, via, correspondance };
  let res = arrivee ? arriverAvant(plan, o, instant, 5, t) : partirApres(plan, o, instant, 5);
  res = res.filter((j) => j.correspondances <= corrMax);

  const sortie = res.map((j) => ({
    depart: j.depart, arrivee: j.arrivee, duree: j.arrivee - j.depart, correspondances: j.correspondances,
    prix: prixTrajet(j), compagnies: [...new Set(trains(j).map((l) => l.c.compagnie.id))], etapes: etapes(j),
  }));
  const out = { de, vers, via, jour, reporte, heure, sens: arrivee ? "arrivee" : "depart", trajets: sortie };
  if (!sortie.length) {
    const part = circulations.some((c) => c.arrets.some((a, n) => a.cle === cleGare(de) && n < c.arrets.length - 1));
    const arrive = circulations.some((c) => c.arrets.some((a, n) => a.cle === cleGare(vers) && n > 0));
    out.message = !part ? `Aucun train des compagnies choisies ne part de ${de}.`
      : !arrive ? `Aucun train des compagnies choisies n'arrive à ${vers}.`
      : "Aucune combinaison ne relie ces deux gares avec ces réglages. Essayez une autre heure, plus de correspondances ou plus de compagnies.";
  }
  return out;
}

/* Panneau d'une gare et destinations accessibles sans changer de train. */
function gare(d, q, t) {
  const nom = data.trouverGare(d, texte(q.gare));
  if (!nom) return { erreur: texte(q.gare) ? `Gare inconnue : ${texte(q.gare)}` : "Indiquez une gare." };
  const k = cleGare(nom);
  const departs = [], arrivees = [], dest = new Map();
  for (const c of d.circulations) {
    const i = c.arrets.findIndex((a) => a.cle === k);
    if (i < 0) continue;
    const a = c.arrets[i], r = retardDe(c);
    const ligne = (prevu, autre) => ({ prevu, reel: prevu + r, retard: r, autre, cie: c.compagnie.id, numero: c.numero, service: c.service || null, materiel: c.materiel || null, voie: data.voie(nom, c, d) || null });
    const visible = (x) => x != null && x + r >= t - 1 && x + r <= t + 12 * 60;
    if (i < c.arrets.length - 1) {
      if (visible(a.dep)) departs.push(ligne(a.dep, c.arrets[c.arrets.length - 1].gare));
      if (a.dep != null) for (const s of c.arrets.slice(i + 1)) {
        if (s.cle === k || hArr(s) == null) continue;
        if (!dest.has(s.cle)) dest.set(s.cle, { gare: s.gare, trains: 0, duree: Infinity, cies: new Set() });
        const v = dest.get(s.cle);
        if (c.jour === 0) v.trains++;
        v.duree = Math.min(v.duree, hArr(s) - a.dep);
        v.cies.add(c.compagnie.id);
      }
    }
    if (i > 0 && visible(a.arr)) arrivees.push(ligne(a.arr, c.arrets[0].gare));
  }
  const tri = (x, y) => x.reel - y.reel;
  return {
    gare: nom, quais: data.infosQuais(nom), minutes: t,
    departs: departs.sort(tri).slice(0, 20), arrivees: arrivees.sort(tri).slice(0, 20),
    directs: [...dest.values()].map((v) => ({ ...v, cies: [...v.cies] })).sort((a, b) => a.gare.localeCompare(b.gare, "fr")),
  };
}

module.exports = { NOM, accueil, trajets, gare };
