"use strict";
/* Propositions de grilles à partir d'un besoin :
   - infra    : une rame d'infrastructure qui fait une tournée différente chaque jour de la semaine
   - liaison  : une relation A ↔ B cadencée, avec les rames nécessaires
   Les horaires viennent du moteur de l'atelier ; les créneaux évitent les trains voyageurs du projet. */
const { norm, parseT, fmt, jStr, joursemaine, JN } = require("./moteur");

const sansLgv = (M, a, b) => !M.edges.some((e) => e.lgv && ((e.a === a && e.b === b) || (e.a === b && e.b === a)));

/* Axe (1-8, 9 = Paris–Lyon) d'une gare : chiffre A des numéros GADD des trains du projet qui la desservent */
function axeParGare(S) {
  const c = new Map();
  for (const t of S.trains) {
    if (!/^[1-4]\d{3}$|^85\d\d$/.test(t.numero)) continue;
    const axe = t.numero.startsWith("85") ? 9 : +t.numero[1];
    for (const a of t.arrets) {
      if (!c.has(a.g)) c.set(a.g, new Map());
      c.get(a.g).set(axe, (c.get(a.g).get(axe) || 0) + 1);
    }
  }
  const out = new Map();
  c.forEach((m, g) => out.set(g, [...m.entries()].sort((x, y) => y[1] - x[1])[0][0]));
  return out;
}

function numerosPris(S, ctx) {
  const s = new Set(S.trains.map((t) => t.numero));
  (ctx?.trajets || []).forEach((t) => s.add(t.nom));
  return s;
}
function ramesPrises(S, ctx) {
  const s = new Set(S.trains.map((t) => t.rame).filter(Boolean));
  (ctx?.trajets || []).forEach((t) => t.rame && s.add(t.rame));
  return s;
}
function prochainNumero(prefixe, impair, pris) {
  for (let n = impair ? 1 : 2; n < 100; n += 2) {
    const num = prefixe + String(n).padStart(2, "0");
    if (!pris.has(num)) { pris.add(num); return num; }
  }
  throw new Error("Plus de numéro libre pour " + prefixe + "xx");
}
function nomRameLibre(prefixe, prises) {
  for (let n = 1; ; n++) {
    const nom = prefixe + " " + String(n).padStart(2, "0");
    if (!prises.has(nom)) { prises.add(nom); return nom; }
  }
}

function fenetre(txt) {
  const m = /^(\d{1,2}[:h]\d{2})\s*[-–à]\s*(\d{1,2}[:h]\d{2})$/.exec(String(txt).trim());
  if (!m) throw new Error("fenêtre attendue sous la forme 10:00-16:00");
  let a = parseT(m[1]), b = parseT(m[2]);
  if (a == null || b == null) throw new Error("fenêtre illisible : " + txt);
  if (b <= a) b += 1440;
  return [a, b];
}

/* Construit un train à partir d'une liste de gares [{g, arret?}] : départ à `debut`, temps d'arrêt par gare (arret) ou dwell */
function construire(M, base, gares, debut, dwell) {
  const t = { ...base, arrets: gares.map((x) => ({ g: x.g, a: null, d: null })) };
  const vm = M.vmaxOf(t);
  t.arrets[0].d = debut;
  for (let i = 1; i < t.arrets.length; i++) {
    const r = M.runMin(M.segInfo(t.arrets[i - 1].g, t.arrets[i].g, vm), vm);
    if (r == null) throw new Error(`Pas de voie entre ${t.arrets[i - 1].g} et ${t.arrets[i].g}`);
    t.arrets[i].a = t.arrets[i - 1].d + r;
    t.arrets[i].d = i === t.arrets.length - 1 ? null : t.arrets[i].a + (gares[i].arret ?? dwell);
  }
  return t;
}

/* ------------------------------------------------------------------ infra */
function planifierInfra(M, o) {
  const S = M.S;
  const vmax = o.vmax || 120;
  const [f0, f1] = fenetre(o.fenetre || "08:00-20:00");
  const travail = o.travail ?? 45;
  const marge = o.marge ?? 3;
  const pas = o.pas ?? 5;
  const base = o.base || "Clermont-Ferrand";
  const jours = o.jours || [0, 1, 2, 3, 4, 5, 6];
  const avertissements = [];
  const serie = { nom: "Rame d'infrastructure", vmax, prefixe: o.prefixe || "INFRA", gammes: ["travaux"], engin: o.engin || null };
  const modele = { gamme: "travaux", serie: "infra", filiale: "forge", note: "" };
  // le moteur lit S.series[t.serie].vmax : on l'ajoute au projet en mémoire
  S.series.infra = S.series.infra || serie;
  S.series.infra.vmax = vmax;

  /* chantiers = lignes du projet (hors LGV) accessibles depuis la base */
  let lignes = S.lignes.filter((l) => sansLgv(M, l.a, l.b)).map((l) => ({ a: l.a, b: l.b }));
  if (o.chantiers && o.chantiers.length) {
    const veut = o.chantiers.map((c) => c.split(/\s*[-–>]\s*(?![^()]*\))/).map(norm));
    lignes = lignes.filter((l) => veut.some(([x, y]) => (norm(l.a).includes(x) && norm(l.b).includes(y)) || (norm(l.a).includes(y) && norm(l.b).includes(x))));
    if (!lignes.length) throw new Error("Aucune ligne du projet ne correspond à --chantiers");
  }
  const km = (a, b) => { const s = M.segInfo(a, b, vmax); return s ? s.km : null; };
  lignes = lignes.filter((l) => {
    const ok = km(base, l.a) != null && km(base, l.b) != null;
    if (!ok) avertissements.push(`Ligne ${l.a} – ${l.b} inaccessible depuis ${base} : ignorée.`);
    return ok;
  });
  if (!lignes.length) throw new Error("Aucune ligne accessible depuis " + base);
  const cle = (a, b) => (a < b ? a + "|" + b : b + "|" + a);
  const cleLigne = (l) => cle(l.a, l.b);

  /* Tournée = aller (base → chantiers, arrêt de travail au bout de chaque ligne) + retour (dernier chantier → base).
     Les lignes parcourues en chemin comptent comme inspectées. */
  const tourGares = (ls) => {
    const g = [{ g: base }];
    ls.forEach((l) => {
      if (g[g.length - 1].g !== l.entree) g.push({ g: l.entree, arret: 2 });
      g.push({ g: l.sortie, arret: travail });
    });
    return g;
  };
  const traversees = (gares) => {
    const s = new Set();
    for (let i = 1; i < gares.length; i++) (M.segInfo(gares[i - 1], gares[i], vmax)?.legs || []).forEach((x) => s.add(cle(x.from, x.to)));
    return s;
  };
  const evaluer = (ls) => {
    const g = tourGares(ls);
    const aller = construire(M, modele, g, 0, 2);
    const dernier = g[g.length - 1].g;
    const retour = construire(M, modele, [{ g: dernier }, { g: base }], 0, 2);
    return { total: M.tEnd(aller) + travail + M.tEnd(retour), couvert: traversees([...g.map((x) => x.g), base]) };
  };
  const orienter = (l, depuis) => (km(depuis, l.a) <= km(depuis, l.b) ? { ...l, entree: l.a, sortie: l.b } : { ...l, entree: l.b, sortie: l.a });

  /* paquets de lignes remplissant la fenêtre : on prend toujours la plus proche non couverte */
  const paquets = [];
  const dispo = f1 - f0;
  const aFaire = new Map(lignes.map((l) => [cleLigne(l), l]));
  while (aFaire.size) {
    let cour = [], pos = base, couvert = new Set();
    for (;;) {
      const cands = [...aFaire.values()].filter((l) => !couvert.has(cleLigne(l)));
      if (!cands.length) break;
      cands.sort((p, q) => Math.min(km(pos, p.a), km(pos, p.b)) - Math.min(km(pos, q.a), km(pos, q.b)));
      const l = orienter(cands[0], pos);
      const essai = [...cour, l];
      const ev = evaluer(essai);
      if (cour.length && ev.total > dispo) break;
      if (!cour.length && ev.total > dispo) avertissements.push(`La ligne ${l.entree} – ${l.sortie} seule dépasse la fenêtre de ${Math.round(dispo / 60)} h (${Math.round(ev.total / 60)} h).`);
      cour = essai; pos = l.sortie; couvert = ev.couvert;
    }
    paquets.push(cour);
    couvert.forEach((k) => aFaire.delete(k));
    cour.forEach((l) => aFaire.delete(cleLigne(l)));
  }
  const dureeTour = (ls) => evaluer(ls);

  const plan = [];
  const couvertes = new Set();
  const axe = axeParGare(S);
  const pris = numerosPris(S, o.ctx);
  const rames = ramesPrises(S, o.ctx);
  const rame = o.rame || nomRameLibre(serie.prefixe, rames);
  const occupee = (o.ctx?.trajets || []).filter((t) => t.rame === rame);
  if (occupee.length) avertissements.push(`La rame ${rame} est déjà affectée dans Train Empire au train ${occupee[0].nom} (${occupee[0].de} → ${occupee[0].vers}, ${occupee[0].depart}).`);

  jours.forEach((wd, i) => {
    const paquet = paquets[i % paquets.length];
    const occ = M.occupation(wd);
    const gares = tourGares(paquet);
    const loin = paquet.reduce((m, l) => (km(base, l.sortie) > km(base, m.sortie) ? l : m), paquet[0]);
    const dureeJour = dureeTour(paquet).total;
    const A = axe.get(loin.sortie) ?? axe.get(loin.entree) ?? 0;
    const pref = "9" + A;
    const numA = prochainNumero(pref, true, pris), numR = prochainNumero(pref, false, pris);
    const mask = [0, 0, 0, 0, 0, 0, 0]; mask[wd] = 1;
    /* créneau le moins conflictuel (puis le plus tôt) pour l'aller, puis pour le retour */
    const meilleur = (fabrique, de, jusqua) => {
      let best = null;
      for (let d = de; d <= jusqua + 1e-9; d += pas) {
        const t = fabrique(d), c = M.conflits(t, occ, marge);
        if (!best || c.length < best.c.length) best = { t, c };
        if (!c.length) break;
      }
      return best;
    };
    const aller0 = meilleur((d) => construire(M, { ...modele, numero: numA, rame, jours: mask }, gares, d, 2), f0, f1 - dureeJour);
    const aller = aller0 ? aller0.t : construire(M, { ...modele, numero: numA, rame, jours: mask }, gares, f0, 2);
    if (aller0 && aller0.c.length) avertissements.push(`${JN[wd]} : aller ${numA} à ${fmt(M.tStart(aller))} derrière un train voyageurs sur ${aller0.c.join(", ")} (aucun créneau libre).`);
    const dernier = paquet[paquet.length - 1].sortie;
    const ret0 = meilleur((d) => construire(M, { ...modele, numero: numR, rame, jours: mask }, [{ g: dernier }, { g: base }], d, 2), M.tEnd(aller) + travail, Math.max(f1 - 30, M.tEnd(aller) + travail));
    const retour = ret0.t;
    if (ret0.c.length) avertissements.push(`${JN[wd]} : retour ${numR} à ${fmt(M.tStart(retour))} derrière un train voyageurs sur ${ret0.c.join(", ")} (aucun créneau libre).`);
    if (M.tEnd(retour) > f1 + 1e-9) avertissements.push(`${JN[wd]} : retour à ${fmt(M.tEnd(retour))}, après la fin de fenêtre ${fmt(f1)}.`);
    traversees([...gares.map((x) => x.g), base]).forEach((k) => couvertes.add(k));
    plan.push({ jour: wd, lignes: paquet.map((l) => ({ a: l.entree, b: l.sortie })), trains: [aller, retour], km: Math.round(M.tKm(aller) + M.tKm(retour)) });
  });
  const manquantes = lignes.filter((l) => !couvertes.has(cleLigne(l)));
  if (manquantes.length) avertissements.push(`${manquantes.length} ligne(s) non couvertes cette semaine (${manquantes.map((l) => l.a + " – " + l.b).join(" ; ")}) : élargir la fenêtre, ajouter des jours ou une seconde rame.`);
  return { mode: "infra", rame, serie, base, fenetre: [f0, f1], plan, avertissements, lignesTotal: lignes.length, lignesCouvertes: lignes.length - manquantes.length };
}

/* ------------------------------------------------------------------ liaison */
function planifierLiaison(M, o) {
  const S = M.S;
  const gamme = o.gamme || "regio";
  const serieKey = o.serie || Object.keys(S.series).find((k) => S.series[k].gammes.includes(gamme));
  if (!serieKey || !S.series[serieKey]) throw new Error("Série de matériel inconnue : " + o.serie);
  const serie = S.series[serieKey];
  const [de, a] = [o.de, o.a];
  if (!de || !a) throw new Error("--de et --a sont obligatoires");
  for (const g of [de, a]) if (!M.names.has(g)) throw new Error(`Gare inconnue de l'atelier : ${g}`);
  const via = o.via || [];
  const avertissements = [];
  const cadence = o.cadence || 60;
  const premier = parseT(o.premier || "06:30"), dernier = parseT(o.dernier || "21:30");
  const mask = o.jours || [1, 1, 1, 1, 1, 1, 1];
  const filiale = o.filiale || Object.keys(S.filiales).find((k) => S.filiales[k].gammes.includes(gamme)) || "limagne";
  const modeleBase = { gamme, serie: serieKey, filiale, jours: mask, note: "" };
  const gares = [de, ...via, a].map((g) => ({ g }));
  const retourGares = [...gares].reverse();
  const run = M.tEnd(construire(M, modeleBase, gares, 0, M.dwellDef(gamme)));
  const ret = M.turnDef(gamme);
  const axe = axeParGare(S);
  const A = axe.get(de === "Clermont-Ferrand" ? a : de) ?? axe.get(a) ?? 0;
  const pris = numerosPris(S, o.ctx);
  const prefixeNum = String(({ express: 1, regio: 2, navette: 3, nuit: 4 })[gamme] || 2) + A;
  const departClermont = de === "Clermont-Ferrand" || a !== "Clermont-Ferrand";
  const trains = [];
  for (let d = premier; d <= dernier; d += cadence) {
    const t = construire(M, { ...modeleBase, numero: prochainNumero(prefixeNum, departClermont, pris) }, gares, d, M.dwellDef(gamme));
    const r = construire(M, { ...modeleBase, numero: prochainNumero(prefixeNum, !departClermont, pris) }, retourGares, M.tEnd(t) + ret, M.dwellDef(gamme));
    trains.push(t, r);
  }
  /* rames : chaînage glouton, comme l'atelier (une rame repart d'où elle est arrivée, après le temps de retournement) */
  const prises = ramesPrises(S, o.ctx);
  const chaines = [];
  [...trains].sort((x, y) => M.tStart(x) - M.tStart(y)).forEach((t) => {
    const o0 = t.arrets[0];
    const libres = chaines.filter((c) => c.g === o0.g && c.libre + ret <= o0.d);
    let c = libres.sort((x, y) => y.libre - x.libre)[0];
    if (!c) { c = { g: null, libre: -1e9, l: [] }; chaines.push(c); }
    c.g = t.arrets[t.arrets.length - 1].g; c.libre = M.tEnd(t); c.l.push(t);
  });
  const prefRame = serie.prefixe || serieKey.toUpperCase();
  chaines.forEach((c) => { const nom = o.rame && chaines.length === 1 ? o.rame : nomRameLibre(prefRame, prises); c.l.forEach((t) => (t.rame = nom)); c.nom = nom; });
  if (o.ctx?.actif && o.ctx.engins.length && serie.engin) {
    const e = o.ctx.engins.find((x) => norm(x.nom) === norm(serie.engin));
    if (e && e.quant < chaines.length) avertissements.push(`Il faut ${chaines.length} rame(s) ${serie.engin} mais la compagnie n'en possède que ${e.quant} dans Train Empire.`);
    if (!e) avertissements.push(`Engin « ${serie.engin} » absent de getCompanyEngines.`);
  }
  let nConf = 0;
  for (let wd = 0; wd < 7; wd++) {
    if (!mask[wd]) continue;
    const occ = M.occupation(wd);
    trains.forEach((t) => { if (M.conflits(t, occ, o.marge ?? 2).length) nConf++; });
  }
  if (nConf) avertissements.push(`${nConf} passage(s) de ces trains côtoient un train du projet sur un même tronçon (marge ${o.marge ?? 2} min) : voir l'analyse de l'atelier pour les détails.`);
  return { mode: "liaison", de, a, gamme, serieKey, cadence, run, rames: chaines.map((c) => ({ nom: c.nom, trains: c.l.map((t) => t.numero) })), trains, avertissements };
}

/* ------------------------------------------------------------------ sorties */
function circulation(M, t, jour) {
  const S = M.S;
  const f = S.filiales[t.filiale];
  const n = t.numero;
  const conv = /^\d{4}$/.test(n);
  return {
    id: `${n}-${jour}`, numero: n, nom: n, gamme: t.gamme, service: { travaux: "Travaux", regio: "Régio", express: "Express", navette: "Navette", nuit: "Nuit" }[t.gamme] || t.gamme,
    axe: conv ? +n[1] : null, sens: conv ? (+n % 2 ? "depuis_clermont" : "vers_clermont") : null, jour,
    materiel: t.rame || null, filiale: f?.nom || null, prix: { premiere: null, seconde: null }, en_circulation: false, retard: null,
    jours: jStr(t.jours), svc: t.rame || null,
    arrets: t.arrets.map((a) => ({ gare: a.g, arrivee: a.a == null ? null : fmt(a.a), depart: a.d == null ? null : fmt(a.d) })),
  };
}
/* Format grille.json (CONTRAT.md §5) sur `nJours` jours à partir de `date` */
function versGrille(M, resultat, { date, nJours = 7 }) {
  const trains = resultat.mode === "infra" ? resultat.plan.flatMap((p) => p.trains) : resultat.trains;
  const out = { circulations: [], travaux: [] };
  for (let j = 0; j < nJours; j++) {
    const wd = (joursemaine(date) + j) % 7;
    trains.filter((t) => t.jours[wd]).sort((x, y) => M.tStart(x) - M.tStart(y)).forEach((t) => (t.gamme === "travaux" ? out.travaux : out.circulations).push(circulation(M, t, j)));
  }
  const roul = {};
  trains.forEach((t) => { if (!t.rame) return; (roul[t.rame] = roul[t.rame] || { serie: t.serie, trains: [] }).trains.push(t.numero); });
  const doc = { _doc: `Proposition « ${resultat.mode} » générée par outils/proposer_grille.js. Même format que demo.json ; jour 0 = ${date}. À importer dans l'Atelier de grilles (Import).`, genere: new Date().toISOString(), source: "proposition", date, roulements: roul, circulations: out.circulations };
  if (out.travaux.length) doc.travaux = out.travaux;
  return doc;
}
/* Projet de l'atelier augmenté des trains proposés (à importer via « Projet » dans l'atelier) */
function versProjet(M, resultat) {
  const S = JSON.parse(JSON.stringify(M.S));
  const trains = resultat.mode === "infra" ? resultat.plan.flatMap((p) => p.trains) : resultat.trains;
  if (resultat.mode === "infra") S.series.infra = { ...resultat.serie, vmax: resultat.serie.vmax };
  trains.forEach((t) => S.trains.push({ id: S.next++, numero: t.numero, gamme: t.gamme, serie: t.serie, filiale: t.filiale, rame: t.rame, jours: t.jours, arrets: t.arrets.map((a) => ({ g: a.g, a: a.a, d: a.d })), note: t.note || "Proposition du script" }));
  return { _outil: "arverne-atelier-grilles", version: 1, exporte: new Date().toISOString(), projet: S };
}

function texte(M, r) {
  const L = [];
  if (r.mode === "infra") {
    L.push(`Rame d'infrastructure ${r.rame} · base ${r.base} · fenêtre ${fmt(r.fenetre[0])}–${fmt(r.fenetre[1] % 1440)} · ${r.lignesCouvertes}/${r.lignesTotal} lignes couvertes`);
    r.plan.forEach((p) => {
      L.push("", `${JN[p.jour].toUpperCase()} — ${p.lignes.map((l) => l.a + " → " + l.b).join(" ; ")} (${p.km} km)`);
      p.trains.forEach((t) => L.push(`  ${t.numero}  ` + t.arrets.map((a) => `${a.g} ${a.a == null ? "" : fmt(a.a) + (a.d != null && a.d !== a.a ? "/" : "")}${a.d == null ? "" : fmt(a.d)}`.trim()).join("  ›  ")));
    });
  } else {
    L.push(`Liaison ${r.de} ↔ ${r.a} · ${r.cadence} min · ${r.trains.length} trains · ${r.rames.length} rame(s) · parcours ${Math.floor(r.run / 60)} h ${String(r.run % 60).padStart(2, "0")}`);
    r.trains.sort((x, y) => M.tStart(x) - M.tStart(y)).forEach((t) => L.push(`  ${t.numero}  ${t.rame.padEnd(12)} ${t.arrets[0].g} ${fmt(t.arrets[0].d)} → ${t.arrets[t.arrets.length - 1].g} ${fmt(M.tEnd(t))}`));
    r.rames.forEach((x) => L.push(`  ${x.nom} : ${x.trains.join(", ")}`));
  }
  if (r.avertissements.length) L.push("", "À vérifier :", ...r.avertissements.map((x) => "  - " + x));
  return L.join("\n");
}

module.exports = { planifierInfra, planifierLiaison, versGrille, versProjet, texte, fenetre, axeParGare };
