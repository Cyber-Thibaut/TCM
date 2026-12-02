/* Arverne — bibliothèque navigateur commune (voir docs/arverne/CONTRAT.md).
   Lit /api/arverne (relais Train Empire), ou data/arverne/demo.json si le relais est indisponible,
   convertit les heures en Date, interpole les heures manquantes et applique les incidents.
   À charger après assets/js/site.js ; arverne-incidents.js (facultatif) fournit ARV.appliquerIncidents. */
(function () {
  "use strict";
  const ARV = (window.ARV = window.ARV || {});
  const cache = {};

  ARV.GAMMES = {
    express: { nom: "Express", couleur: "#C8461C", texte: "#FFFFFF", icone: "fa-bolt", accroche: "Grandes lignes, peu d'arrêts" },
    regio: { nom: "Régio", couleur: "#1E2229", texte: "#FFFFFF", icone: "fa-train", accroche: "Toutes les gares principales de la région" },
    navette: { nom: "Navette", couleur: "#8A8F98", texte: "#FFFFFF", icone: "fa-train-subway", accroche: "Trains de proximité autour de Clermont" },
    nuit: { nom: "Nuit", couleur: "#2B2F5C", texte: "#FFFFFF", icone: "fa-moon", accroche: "Trains de nuit, couchettes et sièges inclinables" },
    autre: { nom: "Train", couleur: "#5E6168", texte: "#FFFFFF", icone: "fa-train", accroche: "" },
  };
  ARV.AXES = { 1: "Paris", 2: "Lyon", 3: "Le Puy", 4: "Aurillac", 5: "Vichy – Moulins", 6: "Thiers", 7: "Volvic – Montluçon", 8: "Issoire" };
  ARV.SIEGE = "Clermont-Ferrand";

  const json = (url, opts) =>
    fetch(url, Object.assign({ cache: "no-cache" }, opts)).then((r) => {
      if (!r.ok) throw new Error(url + " : " + r.status);
      return r.json();
    });
  const minutes = (hhmm) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
    return m ? +m[1] * 60 + +m[2] : null;
  };
  const jourZero = (flux) => {
    const d = flux.date ? new Date(flux.date + "T00:00:00") : new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  };
  const plus = (d, min) => new Date(d.getTime() + min * 60000);
  ARV.hm = (d) => (d ? String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0") : "");
  ARV.libelle = (c) => (ARV.GAMMES[c.gamme] || ARV.GAMMES.autre).nom + " " + c.numero;

  /* ---------- gares ---------- */
  let G = { gares: {}, correspondance_min: 6 };
  const index = {};
  const cle = (s) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[\s\-–—']+/g, " ")
      .trim();
  ARV.chargerGares = () =>
    (cache.gares =
      cache.gares ||
      json("/data/arverne/gares.json")
        .then((g) => {
          G = g;
          for (const [k, v] of Object.entries(g.gares || {})) index[cle(k)] = Object.assign({ cle: k }, v);
          return g;
        })
        .catch(() => G));
  ARV.gare = (nom) => index[cle(nom)] || { cle: nom, nom, voies: {} };
  ARV.voie = (c, gare) => {
    const v = (ARV.gare(gare).voies || {});
    return v[String(c.axe)] || v["*"] || "";
  };
  ARV.correspondanceMin = (gare) => ARV.gare(gare).correspondance_min || G.correspondance_min || 6;

  /* ---------- conversion d'une circulation ---------- */
  function convertir(c, base) {
    const debut = plus(base, (c.jour || 0) * 1440);
    let prec = null;
    const A = c.arrets.map((a) => {
      const o = Object.assign({}, a);
      for (const k of ["arrivee", "depart"]) {
        const m = minutes(a[k]);
        if (m == null) continue;
        let d = plus(debut, m);
        while (prec && d < prec) d = plus(d, 1440); /* passage de minuit */
        o[k === "arrivee" ? "heureArrivee" : "heureDepart"] = d;
        prec = d;
      }
      o.heureArrivee = o.heureArrivee || null;
      o.heureDepart = o.heureDepart || null;
      return o;
    });
    /* gares sans heure : interpolation linéaire entre les deux heures connues qui l'encadrent */
    const t = (o) => o.heureDepart || o.heureArrivee;
    for (let i = 1; i < A.length - 1; i++) {
      if (t(A[i])) continue;
      let p = i - 1,
        s = i + 1;
      while (s < A.length && !t(A[s])) s++;
      if (s >= A.length || !t(A[p])) continue;
      const t0 = A[p].heureDepart || A[p].heureArrivee,
        t1 = A[s].heureArrivee || A[s].heureDepart;
      const d = plus(t0, Math.round(((t1 - t0) / 60000) * ((i - p) / (s - p))));
      A[i].heureArrivee = d;
      A[i].heureDepart = plus(d, 1);
      A[i].estime = true;
    }
    const out = Object.assign({}, c, { arrets: A, etat: "prevu", message: null });
    out.origine = A[0].gare;
    out.terminus = A[A.length - 1].gare;
    out.heureDepart = A[0].heureDepart;
    out.heureArrivee = A[A.length - 1].heureArrivee;
    return out;
  }
  /* heures réelles = prévues + retard (retard appliqué à tous les arrêts non encore desservis) */
  ARV.reelles = (c) => {
    const r = c.etat === "supprime" ? 0 : c.retard || 0;
    for (const a of c.arrets) {
      a.heureArriveeReelle = a.heureArrivee ? plus(a.heureArrivee, a.retard ?? r) : null;
      a.heureDepartReelle = a.heureDepart ? plus(a.heureDepart, a.retard ?? r) : null;
    }
    return c;
  };

  /* ---------- flux ---------- */
  ARV.flux = () =>
    (cache.flux =
      cache.flux ||
      json("/api/arverne")
        .then((f) => {
          if (!f || !Array.isArray(f.circulations)) throw new Error("flux vide");
          return f;
        })
        .catch(() => json("/data/arverne/demo.json").then((f) => Object.assign(f, { source: "demo" }))));
  /* ---------- matériel : nom de rame Train Empire → série et livrée ---------- */
  let M = { series: {}, rames: {} };
  ARV.chargerMateriel = () =>
    (cache.materiel =
      cache.materiel ||
      json("/data/arverne/materiel.json")
        .then((m) => (M = m))
        .catch(() => M));
  ARV.materiel = (c) => {
    const nom = c && c.materiel;
    const cle = (M.rames || {})[nom] || (M.series[nom] ? nom : null);
    return cle ? Object.assign({ cle }, M.series[cle]) : { cle: null, nom: nom || "Matériel non communiqué", image: null };
  };
  ARV.incidentsBruts = () => (cache.inc = cache.inc || json("/data/arverne/incidents.json").catch(() => ({ incidents: [] })));

  ARV.donnees = (opts = {}) => {
    if (opts.recharger) delete cache.flux, delete cache.donnees, delete cache.inc;
    return (cache.donnees =
      cache.donnees ||
      Promise.all([ARV.flux(), ARV.chargerGares(), ARV.incidentsBruts(), ARV.chargerMateriel()]).then(async ([f, , inc]) => {
        const base = jourZero(f);
        let C = f.circulations.map((c) => convertir(c, base));
        if (typeof ARV.appliquerIncidents === "function") C = (await ARV.appliquerIncidents(C, inc.incidents || [])) || C;
        C.forEach(ARV.reelles);
        return { genere: f.genere, source: f.source, date: f.date, circulations: C, incidents: inc.incidents || [] };
      }));
  };
  ARV.circulation = async (id) => (await ARV.donnees()).circulations.find((c) => c.id === id || c.numero === id) || null;

  /* ---------- départs et arrivées d'une gare ---------- */
  const lister = async (gare, sens, { depuis = new Date(), n = 12, jusqua = null, avecSupprimes = true } = {}) => {
    const D = await ARV.donnees();
    const k = cle(ARV.gare(gare).cle || gare);
    const out = [];
    for (const c of D.circulations) {
      const i = c.arrets.findIndex((a) => cle(a.gare) === k);
      if (i < 0) continue;
      const a = c.arrets[i];
      const h = sens === "depart" ? a.heureDepart : a.heureArrivee;
      const hr = sens === "depart" ? a.heureDepartReelle : a.heureArriveeReelle;
      if (!h) continue;
      if ((hr || h) < plus(depuis, -1)) continue;
      if (jusqua && h > jusqua) continue;
      if (!avecSupprimes && (c.etat === "supprime" || a.supprime)) continue;
      out.push({
        circulation: c,
        arret: a,
        index: i,
        heure: h,
        heureReelle: hr || h,
        voie: a.voie || ARV.voie(c, a.gare),
        /* gares encore à desservir (départs) ou déjà desservies (arrivées) */
        via: sens === "depart" ? c.arrets.slice(i + 1) : c.arrets.slice(0, i),
        destination: sens === "depart" ? c.terminus : c.origine,
      });
    }
    out.sort((x, y) => x.heure - y.heure || x.circulation.numero.localeCompare(y.circulation.numero));
    return n ? out.slice(0, n) : out;
  };
  ARV.departs = (gare, o) => lister(gare, "depart", o);
  ARV.arrivees = (gare, o) => lister(gare, "arrivee", o);

  /* toutes les gares présentes dans le flux, siège en tête */
  ARV.gares = async () => {
    const D = await ARV.donnees();
    const vu = new Map();
    for (const c of D.circulations) for (const a of c.arrets) if (!vu.has(cle(a.gare))) vu.set(cle(a.gare), ARV.gare(a.gare).nom || a.gare);
    return [...vu.values()].sort((a, b) => (a === ARV.SIEGE ? -1 : b === ARV.SIEGE ? 1 : a.localeCompare(b, "fr")));
  };
})();
