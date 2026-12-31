"use strict";
/* Statistiques sur les horaires : hubs, trous de service, fréquence, rotation d'une rame, courbe de charge, prochains départs.
   Les heures sont des minutes depuis minuit (Paris) du jour 0 ; 1440 = demain 00:00. */
const { cleGare } = require("./temps");

const tA = (a) => a.arr ?? a.dep;
const tD = (a) => a.dep ?? a.arr;
const cleTrain = (c) => c.compagnie.id + "|" + c.numero;
const debut = (c) => tD(c.arrets[0]);
const fin = (c) => tA(c.arrets[c.arrets.length - 1]);

/* Gares où le plus de correspondances entre compagnies différentes sont possibles dans la fenêtre */
function hubs(d, t0, { fenetre = 180, attenteMax = 30, mini = 6, compagnie = null } = {}) {
  const gares = new Map();
  for (const c of d.circulations) {
    if (compagnie && c.compagnie.id !== compagnie) continue;
    c.arrets.forEach((a, i) => {
      const g = gares.get(a.cle) || { nom: a.gare, arr: [], dep: [], cies: new Set() };
      g.cies.add(c.compagnie.nom);
      if (i > 0 && a.arr != null && a.arr >= t0 && a.arr <= t0 + fenetre) g.arr.push({ t: a.arr, cie: c.compagnie.id, k: cleTrain(c) });
      if (i < c.arrets.length - 1 && a.dep != null && a.dep >= t0 && a.dep <= t0 + fenetre + attenteMax) g.dep.push({ t: a.dep, cie: c.compagnie.id, k: cleTrain(c) });
      gares.set(a.cle, g);
    });
  }
  const out = [];
  for (const g of gares.values()) {
    let n = 0;
    for (const x of g.arr) for (const y of g.dep) if (x.cie !== y.cie && y.t - x.t >= mini && y.t - x.t <= attenteMax) n++;
    if (n) out.push({ nom: g.nom, n, cies: [...g.cies] });
  }
  return out.sort((a, b) => b.n - a.n || a.nom.localeCompare(b.nom));
}

/* Plus longue période sans train en gare pendant une journée de service complète (6 h → 23 h) : celle d'aujourd'hui, ou de demain une fois
   23 h passées, pour que le résultat ne dépende pas de l'heure de la commande. Un trou qui touche le début ou la fin de la plage
   (debutOuvert / finOuverte) est un minimum : on ne sait pas ce qui se passe avant 6 h ou après 23 h. */
function trous(d, t0, { compagnie = null, mini = 180 } = {}) {
  const k = Math.floor(t0 / 1440) + (t0 % 1440 >= 1380 ? 1 : 0);
  const ws = k * 1440 + 360, we = k * 1440 + 1380;
  const gares = new Map();
  for (const c of d.circulations) {
    if (compagnie && c.compagnie.id !== compagnie) continue;
    for (const a of c.arrets) {
      const g = gares.get(a.cle) || { nom: a.gare, t: new Set() };
      const t = tD(a);
      if (t != null) g.t.add(Math.round(t));
      gares.set(a.cle, g);
    }
  }
  const out = [];
  for (const g of gares.values()) {
    const ts = [...g.t].filter((x) => x >= ws && x <= we).sort((x, y) => x - y);
    const pts = [ws, ...ts.filter((x) => x > ws && x < we), we];
    let meilleur = null;
    for (let i = 1; i < pts.length; i++) {
      const dur = pts[i] - pts[i - 1];
      if (dur >= mini && (!meilleur || dur > meilleur.duree)) meilleur = { de: pts[i - 1], a: pts[i], duree: dur, debutOuvert: i === 1 && !g.t.has(ws), finOuverte: i === pts.length - 1 && !g.t.has(we) };
    }
    if (meilleur) out.push({ nom: g.nom, ...meilleur, passages: ts.length, ws, we });
  }
  return out.sort((a, b) => b.duree - a.duree || a.nom.localeCompare(b.nom));
}

/* Trains qui vont de A à B (dans cet ordre) dans les `heures` qui viennent */
function frequence(d, cleA, cleB, t0, heures = 24, compagnie = null) {
  const vus = new Set(), deps = [];
  for (const c of d.circulations) {
    if (compagnie && c.compagnie.id !== compagnie) continue;
    const i = c.arrets.findIndex((a) => a.cle === cleA), j = c.arrets.findIndex((a) => a.cle === cleB);
    if (i < 0 || j <= i) continue;
    const dep = c.arrets[i].dep ?? c.arrets[i].arr, arr = c.arrets[j].arr ?? c.arrets[j].dep;
    if (dep == null || arr == null || dep < t0 || dep > t0 + heures * 60) continue;
    const k = cleTrain(c) + "|" + dep;
    if (vus.has(k)) continue;
    vus.add(k);
    deps.push({ t: dep, arr, c, duree: arr - dep });
  }
  deps.sort((a, b) => a.t - b.t);
  const ecarts = deps.slice(1).map((x, i) => x.t - deps[i].t);
  const moyen = ecarts.length ? Math.round(ecarts.reduce((s, x) => s + x, 0) / ecarts.length) : null;
  return { deps, moyen, maxEcart: ecarts.length ? Math.max(...ecarts) : null };
}

/* Journée d'une rame (nom du matériel) : ses trains dans l'ordre, avec les ruptures de continuité (un train repart d'une autre gare que celle où le précédent est arrivé) */
/* Une rame = une compagnie + un nom (deux compagnies peuvent avoir une « TGV 002 »). `rame` : « idCompagnie::nom » (saisie assistée) ou le nom seul ;
   un nom seul porté par plusieurs compagnies renvoie { ambigu: [compagnies] } au lieu de mélanger leurs trains. */
function rotation(d, rame, t0 = 0) {
  let cie = null, nomRame = String(rame);
  const m = /^([^:]+)::(.+)$/.exec(nomRame);
  if (m) { cie = m[1]; nomRame = m[2]; }
  const k = cleGare(nomRame);
  const cies = new Map();
  for (const c of d.circulations) if (c.materiel && cleGare(c.materiel) === k) cies.set(c.compagnie.id, c.compagnie.nom);
  if (!cie && cies.size > 1) return { nom: nomRame, lignes: [], km: null, ambigu: [...cies].map(([id, nom]) => ({ id, nom })) };
  const vus = new Set(), liste = [];
  for (const c of d.circulations) {
    if (!c.materiel || cleGare(c.materiel) !== k) continue;
    if (cie && c.compagnie.id !== cie) continue;
    const id = cleTrain(c) + "|" + debut(c);
    if (vus.has(id)) continue;
    vus.add(id);
    if (fin(c) < t0) continue;
    liste.push(c);
  }
  liste.sort((a, b) => debut(a) - debut(b));
  const lignes = liste.map((c, i) => {
    const prec = liste[i - 1];
    const gareDep = c.arrets[0].gare, arrPrec = prec ? prec.arrets[prec.arrets.length - 1].gare : null;
    return { c, depuis: gareDep, vers: c.arrets[c.arrets.length - 1].gare, t: debut(c), tFin: fin(c), repos: prec ? debut(c) - fin(prec) : null, rupture: prec && cleGare(arrPrec) !== cleGare(gareDep) ? arrPrec : null };
  });
  return { nom: liste[0] ? liste[0].materiel : nomRame, compagnie: liste[0] ? liste[0].compagnie.nom : null, plusieursCompagnies: cies.size > 1, lignes, km: null };
}

/* Trains en ligne (selon l'horaire) à chaque heure pleine sur 24 h, par compagnie */
function pointe(d, t0, { compagnie = null } = {}) {
  const base = Math.floor(t0 / 60) * 60;
  const out = [];
  for (let h = 0; h < 24; h++) {
    const t = base + h * 60;
    const par = new Map(), vus = new Set();
    for (const c of d.circulations) {
      if (compagnie && c.compagnie.id !== compagnie) continue;
      if (debut(c) > t || fin(c) < t) continue;
      const k = cleTrain(c);
      if (vus.has(k)) continue;
      vus.add(k);
      par.set(c.compagnie.nom, (par.get(c.compagnie.nom) || 0) + 1);
    }
    out.push({ t, par, total: vus.size });
  }
  return out;
}

/* Prochain départ de la gare vers chaque terminus */
function prochains(d, cle, t0, { compagnie = null, max = 15 } = {}) {
  const dest = new Map();
  for (const c of d.circulations) {
    if (compagnie && c.compagnie.id !== compagnie) continue;
    const i = c.arrets.findIndex((a) => a.cle === cle);
    if (i < 0 || i === c.arrets.length - 1) continue;
    const dep = c.arrets[i].dep ?? c.arrets[i].arr;
    if (dep == null || dep < t0) continue;
    const vers = c.arrets[c.arrets.length - 1];
    const e = dest.get(vers.cle);
    if (!e) dest.set(vers.cle, { vers: vers.gare, t: dep, c, n: 1 });
    else { e.n++; if (dep < e.t) { e.t = dep; e.c = c; } }
  }
  return [...dest.values()].sort((a, b) => a.t - b.t).slice(0, max);
}

/* Résumé comparable d'une compagnie */
function resume(d, id, t0) {
  const cs = d.circulations.filter((c) => c.compagnie.id === id);
  const trains = new Set(cs.map(cleTrain));
  const gares = new Set(), kmHeure = new Set();
  for (const c of cs) for (const a of c.arrets) gares.add(a.cle);
  const vus = new Set();
  let retards = 0, enLigne = 0;
  for (const c of cs) {
    if (debut(c) <= t0 && fin(c) + Math.max(0, c.retard || 0) >= t0) {
      const k = cleTrain(c);
      if (vus.has(k)) continue;
      vus.add(k);
      enLigne++;
      if (c.retard > 0) retards++;
    }
  }
  return { trains: trains.size, circulations: cs.length, gares: gares.size, enLigne, retards, materiels: new Set(cs.map((c) => c.materiel).filter(Boolean)).size };
}

/* Répartition des services d'une région entre les compagnies. `dedans(cle, nom)` dit si une gare est dans la région.
   Un train (numéro de train d'une compagnie, compté une fois) compte s'il dessert au moins une gare de la région ; une « relation » est une
   liaison origine ↔ terminus (les deux sens comptent pour une seule). Un train à cheval sur deux régions compte dans chacune
   (« traversent » : l'origine ou le terminus est hors de la région). */
function repartition(d, dedans) {
  const cies = new Map();
  const vus = new Set();
  for (const c of d.circulations) {
    const k = cleTrain(c);
    if (vus.has(k)) continue;
    const dans = c.arrets.filter((a) => dedans(a.cle, a.gare));
    if (!dans.length) continue;
    vus.add(k);
    const o = c.arrets[0], t = c.arrets[c.arrets.length - 1];
    const x = cies.get(c.compagnie.id) || { id: c.compagnie.id, nom: c.compagnie.nom, trains: 0, relations: new Set(), internes: new Set(), traversent: new Set(), gares: new Set() };
    x.trains++;
    const rel = [o.cle, t.cle].sort().join("|");
    x.relations.add(rel);
    (dedans(o.cle, o.gare) && dedans(t.cle, t.gare) ? x.internes : x.traversent).add(rel);
    for (const a of dans) x.gares.add(a.cle);
    cies.set(c.compagnie.id, x);
  }
  return [...cies.values()]
    .map((x) => ({ id: x.id, nom: x.nom, trains: x.trains, relations: x.relations.size, internes: x.internes.size, traversent: x.traversent.size, gares: x.gares.size }))
    .sort((a, b) => b.relations - a.relations || b.trains - a.trains);
}

module.exports = { repartition, hubs, trous, frequence, rotation, pointe, prochains, resume };
