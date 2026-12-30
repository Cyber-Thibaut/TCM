"use strict";
/* Logique « temps réel » sur les circulations de toutes les compagnies : trains en ligne et leur position,
   retards, correspondances. Les heures sont des minutes depuis minuit du jour 0 (voir temps.js). */
const { cleGare } = require("./temps");

const tArr = (a) => a.arr ?? a.dep;
const tDep = (a) => a.dep ?? a.arr;

/* Position d'un train à l'instant t (minutes) : interpolée entre les deux arrêts qui l'encadrent.
   → { suivant, precedent, avance (0..1), aQuai, theorique } ou null s'il ne roule pas. */
function position(c, t) {
  const st = c.arrets.map((a, i) => ({ ...a, i, a: tArr(a), d: tDep(a) })).filter((s) => s.a != null);
  if (st.length < 2) return null;
  const retard = c.retard > 0 ? c.retard : 0;
  const x = t - retard; /* heure « dans l'horaire » : un train en retard est moins avancé */
  const premier = st[0].d, dernier = st[st.length - 1].a;
  let enHoraire = x >= premier && x <= dernier;
  if (!enHoraire && !c.en_circulation) return null;
  /* le jeu dit que le train roule mais l'horaire le place un autre jour (ex. circulation du lendemain marquée « en cours ») :
     on le recale sur le jour où son horaire tombe maintenant, d'après l'heure de la journée */
  if (!enHoraire && c.en_circulation && x < premier) {
    const k = Math.ceil((premier - x) / 1440);
    if (x + k * 1440 <= dernier) { t = t + k * 1440; return position({ ...c, en_circulation: true }, t); }
  }
  if (x < premier) return { precedent: st[0], suivant: st[0], avance: 0, aQuai: true, theorique: false, attente: "depart", heure: st[0].d };
  if (x >= dernier) return { precedent: st[st.length - 1], suivant: st[st.length - 1], avance: 1, aQuai: true, theorique: false, attente: "arrive", heure: dernier };
  for (let k = 0; k < st.length; k++) {
    const s = st[k];
    if (x >= s.a && x <= s.d) return { precedent: s, suivant: st[k + 1] || s, avance: 0, aQuai: true, theorique: !c.en_circulation };
    const n = st[k + 1];
    if (n && x > s.d && x < n.a) return { precedent: s, suivant: n, avance: (x - s.d) / Math.max(1, n.a - s.d), aQuai: false, theorique: !c.en_circulation };
  }
  return null;
}

/* Un train = une compagnie + un numéro (l'API renvoie aujourd'hui ET demain : le même train y figure deux fois). */
const cleTrain = (c) => c.compagnie.id + "|" + c.numero;

/* Trains en ligne à l'instant t, avec leur position. Un train n'est compté qu'une fois.
   Par défaut seuls ceux qui sont réellement entre leur départ et leur terminus (retard compris) comptent :
   avec `attente`, on garde aussi ceux que le jeu signale « en cours » alors qu'ils sont avant leur départ ou après leur arrivée. */
function enLigne(d, t, { compagnie = null, attente = false } = {}) {
  const vus = new Map();
  for (const c of d.circulations) {
    if (compagnie && c.compagnie.id !== compagnie) continue;
    const p = position(c, t);
    if (!p || (p.attente && !attente)) continue;
    const k = cleTrain(c), avant = vus.get(k);
    if (!avant || (avant.attente && !p.attente)) vus.set(k, { circ: c, ...p });
  }
  const out = [...vus.values()];
  return out.sort((a, b) => (b.circ.retard || 0) - (a.circ.retard || 0) || String(a.circ.numero).localeCompare(String(b.circ.numero)));
}

/* Trains en retard (retard connu à l'arrivée terminus), du plus grand au plus petit. */
function retards(d, t, { compagnie = null, mini = 1 } = {}) {
  const out = [];
  for (const c of d.circulations) {
    if (compagnie && c.compagnie.id !== compagnie) continue;
    if (!(c.retard >= mini)) continue;
    const fin = c.arrets[c.arrets.length - 1];
    if (tArr(fin) + c.retard < t - 5) continue; /* déjà arrivé */
    out.push({ circ: c, retard: c.retard, terminus: fin, origine: c.arrets[0], position: position(c, t) });
  }
  return out.sort((a, b) => b.retard - a.retard);
}

/* « Spot » d'une gare : trains à quai ou attendus dans les `fenetre` prochaines minutes (retard compris),
   pour les compagnies du jeu (toutes ou une seule). → [{ circ, arret, etat: 'quai'|'arrive', dans, arr, dep }] triés par heure. */
function spot(d, cle, t, { compagnie = null, fenetre = 45 } = {}) {
  const out = [];
  for (const c of d.circulations) {
    if (compagnie && c.compagnie.id !== compagnie) continue;
    const retard = c.retard > 0 ? c.retard : 0;
    const arret = c.arrets.find((a) => a.cle === cle);
    if (!arret) continue;
    const arr = tArr(arret) + retard, dep = tDep(arret) + retard;
    if (arr == null || isNaN(arr)) continue;
    if (t >= arr && t <= dep) out.push({ circ: c, arret, etat: "quai", dans: 0, arr, dep });
    else if (arr > t && arr <= t + fenetre) out.push({ circ: c, arret, etat: "arrive", dans: Math.round(arr - t), arr, dep });
  }
  return out.sort((a, b) => (a.etat === b.etat ? a.arr - b.arr : a.etat === "quai" ? -1 : 1));
}

/* Ponctualité par compagnie : trains en ligne / en retard. */
function ponctualite(d, t) {
  return d.compagnies.map((co) => {
    const l = enLigne(d, t, { compagnie: co.id });
    const r = l.filter((x) => x.circ.retard > 0);
    return { compagnie: co, enLigne: l.length, enRoute: l.filter((x) => !x.aQuai).length, enGare: l.filter((x) => x.aQuai).length, enRetard: r.length, retardMax: r.reduce((m, x) => Math.max(m, x.circ.retard), 0) };
  });
}

/* Correspondances à une gare : pour chaque arrivée, les départs de AUTRES trains atteignables
   (temps mini de correspondance respecté, au plus `max` minutes d'attente). */
function correspondances(d, gare, t, { max = 45, toutes = false, mini = () => 6 } = {}) {
  const k = cleGare(gare);
  const arrivees = [], departs = [];
  for (const c of d.circulations) {
    const i = c.arrets.findIndex((a) => a.cle === k);
    if (i < 0) continue;
    const a = c.arrets[i], retard = c.retard > 0 ? c.retard : 0;
    if (i > 0 && a.arr != null) arrivees.push({ c, a, heure: a.arr + retard, prevu: a.arr, origine: c.arrets[0], precedent: c.arrets[i - 1] });
    if (i < c.arrets.length - 1 && a.dep != null) departs.push({ c, a, heure: a.dep, contre: c.arrets[c.arrets.length - 1], suivant: c.arrets[i + 1] });
  }
  const m = mini(k);
  const out = [];
  for (const ar of arrivees.sort((x, y) => x.heure - y.heure)) {
    if (ar.heure < t - 2) continue;
    const liste = departs
      .filter((dp) => dp.c !== ar.c && (toutes || dp.c.compagnie.id !== ar.c.compagnie.id))
      .filter((dp) => dp.suivant.cle !== ar.precedent.cle) /* pas de demi-tour sur le même parcours */
      .map((dp) => ({ ...dp, attente: dp.heure - ar.heure }))
      .filter((dp) => dp.attente >= m && dp.attente <= max)
      .sort((x, y) => x.heure - y.heure);
    if (liste.length) out.push({ arrivee: ar, correspondances: liste });
  }
  return out;
}

/* Un train quotidien qui passe minuit apparaît aussi sous la forme d'un « reste » : le tronçon d'après minuit de la veille, déjà compris
   dans la circulation complète (même gares, mêmes heures absolues). On retire ces restes pour ne pas compter ni afficher le train deux fois
   (rotation d'une rame, /gare, /pointe, comptages). Une circulation n'est retirée que si ses arrêts sont une fin exacte d'une autre du même train. */
function sansRestesMinuit(circs) {
  const parTrain = new Map();
  for (const c of circs) {
    const k = cleTrain(c);
    if (!parTrain.has(k)) parTrain.set(k, []);
    parTrain.get(k).push(c);
  }
  const t = (a) => (a.dep ?? a.arr);
  const reste = (y, x) => {
    if (y === x || y.arrets.length < 2 || y.arrets.length >= x.arrets.length) return false;
    const i = x.arrets.length - y.arrets.length;
    return y.arrets.every((a, k) => x.arrets[i + k].cle === a.cle && (k === y.arrets.length - 1 || Math.abs(t(x.arrets[i + k]) - t(a)) <= 1));
  };
  const retirer = new Set();
  for (const liste of parTrain.values()) {
    if (liste.length < 2) continue;
    for (const y of liste) if (liste.some((x) => reste(y, x))) retirer.add(y);
  }
  return retirer.size ? circs.filter((c) => !retirer.has(c)) : circs;
}

module.exports = { sansRestesMinuit, cleTrain, position, enLigne, spot, retards, ponctualite, correspondances };
