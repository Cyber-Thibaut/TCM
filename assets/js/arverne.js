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
    travaux: { nom: "Travaux", couleur: "#E0A800", texte: "#1E2229", icone: "fa-helmet-safety", accroche: "Trains d'infrastructure : jamais de voyageurs" },
    autre: { nom: "Train", couleur: "#5E6168", texte: "#FFFFFF", icone: "fa-train", accroche: "" },
  };
  ARV.AXES = { 1: "Paris", 2: "Lyon – St-Étienne", 3: "Brioude – Cévennes", 4: "Cantal – Aubrac", 5: "Riom – St-Germain des Fossés", 6: "Ussel – Limousin", 7: "Volvic – Laqueuille – Brive", 8: "Issoire" };
  ARV.SIEGE = "Clermont-Ferrand";
  /* gammes qui transportent des voyageurs (travaux exclus : ni billets, ni panneaux, ni calculateur) */
  ARV.GAMMES_VOYAGEURS = ["express", "regio", "navette", "nuit", "autre"];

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
  /* Voie d'un train dans une gare. gares.json donne la voie par axe (ou "*" par défaut) ; quand la gare figure dans la
     liste des quais SNCF (voies_quai), on s'en sert pour rester plausible : une voie numérique ne dépasse jamais le
     nombre de voies à quai, et dans une gare à voie par défaut unique les trains de sens opposés n'occupent pas la
     même voie (vers Clermont sur la voie par défaut, depuis Clermont sur la suivante). Les voies lettrées (Part-Dieu H,
     Perrache B…) et les voies fixées par axe (Clermont) sont conservées telles quelles. */
  ARV.voie = (c, gare) => {
    const g = ARV.gare(gare);
    const v = g.voies || {};
    const parAxe = v[String(c.axe)];
    const e = parAxe || v["*"] || "";
    const n = +g.voies_quai || 0;
    if (!n || !/^\d+$/.test(String(e))) return e;
    let k = Math.min(+e, n);
    if (!parAxe && n >= 2 && (c.sens === "depuis_clermont" || c.sens === "vers_clermont")) {
      const deux = c.sens === "depuis_clermont";
      k = deux ? (k < n ? k + 1 : k - 1) : k;
    }
    return String(Math.max(1, k));
  };
  /* voies que la gare possède : 1 à voies_quai (liste SNCF), plus les voies lettrées déclarées dans gares.json */
  ARV.voiesGare = (gare) => {
    const g = ARV.gare(gare);
    const decl = [...new Set(Object.values(g.voies || {}).map(String))];
    const n = +g.voies_quai || 0;
    if (!n) return decl;
    const lettres = decl.filter((x) => !/^\d+$/.test(x));
    const nums = Array.from({ length: n }, (_, i) => String(i + 1));
    return [...lettres.filter((x) => !nums.includes(x)), ...nums];
  };
  /* fiche quai d'une gare d'après la liste des quais SNCF ; null si la gare n'y figure pas */
  ARV.quaiGare = (gare) => {
    const g = ARV.gare(gare);
    if (!g.voies_quai && !g.quais && !g.longueur_quai_max) return null;
    return { voies: g.voies_quai || null, quais: g.quais || null, longueur: g.longueur_quai_max || null, voituresCorail: g.longueur_quai_max ? Math.max(1, Math.floor((g.longueur_quai_max - 20) / 26.4)) : null };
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
  /* même nettoyage que api/arverne.js, au cas où le relais renvoie encore des antislashs */
  const net = (s) => String(s == null ? "" : s).replace(/\\+/g, "").trim();
  const nettoyerFlux = (f) => {
    for (const c of [...f.circulations, ...(f.travaux || [])]) {
      if (c.nom) c.nom = net(c.nom);
      if (c.materiel) c.materiel = nomRame(c.materiel);
      for (const a of c.arrets || []) a.gare = net(a.gare);
    }
    return f;
  };
  ARV.flux = () =>
    (cache.flux =
      cache.flux ||
      json("/api/arverne")
        .then((f) => {
          if (!f || !Array.isArray(f.circulations)) throw new Error("flux vide");
          return nettoyerFlux(f);
        })
        .catch(() => json("/data/arverne/demo.json").then((f) => Object.assign(f, { source: "demo" }))));
  /* ---------- filiales (data/arverne/filiales.json) ---------- */
  let F = { filiales: {} };
  const sa = (x) => cle(x);
  ARV.chargerFiliales = () =>
    (cache.filiales =
      cache.filiales ||
      json("/data/arverne/filiales.json")
        .then((f) => (F = f))
        .catch(() => F));
  /* projets à venir (data/arverne/projets.json) : leurs trains sont retirés des circulations tant que le statut n'est pas « en_service » */
  let PJ = { projets: [] };
  ARV.chargerProjets = () =>
    (cache.projets =
      cache.projets ||
      json("/data/arverne/projets.json")
        .then((f) => (PJ = f))
        .catch(() => PJ));
  ARV.PROJETS = () => (PJ.projets || []).slice();
  const duProjet = (c) => ARV.PROJETS().find((p) => p.statut !== "en_service" && (p.trains || []).some((t) => (t.prefixe && String(c.numero || c.nom || "").startsWith(t.prefixe)) || (t.materiel && c.materiel === t.materiel)));
  /* carte HTML d'un projet à venir (accueil Arverne et page Filiales) ; `dessus` = fond sombre */
  ARV.carteProjet = (p, dessus) => {
    const e = TCM.esc;
    const f = ARV.FILIALES().find((x) => x.cle === p.filiale) || {};
    const couleur = p.couleur || f.couleur || "#C8461C";
    const h = Math.floor((p.duree_min || 0) / 60),
      m = (p.duree_min || 0) % 60;
    const duree = p.duree_min ? `${h} h ${String(m).padStart(2, "0")}` : "";
    return `<article class="carte overflow-hidden ${dessus ? "!bg-transparent !text-calcaire !border-calcaire/20" : ""}" style="border-left:8px solid ${e(couleur)}">
      <div class="flex flex-wrap items-center gap-3 p-5 sm:p-6">
        <span class="tuile grid h-12 w-12 shrink-0 place-items-center text-xl" style="background:${e(couleur)};color:#fff"><i class="fa-solid ${e(f.icone || "fa-train")}"></i></span>
        <div class="min-w-0"><p class="text-[11px] font-bold uppercase tracking-[0.16em] opacity-70">${e(f.nom || "Arverne")} · Projet à venir</p><h3 class="arv-titre text-2xl">${e(p.titre || p.nom)}</h3></div>
        <span class="ml-auto inline-flex items-center gap-2 border border-current px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em]"><i class="fa-regular fa-hourglass-half"></i>${p.statut === "en_service" ? "En service" : "À venir"}</span>
      </div>
      <div class="border-t border-current/15 p-5 sm:p-6">
        <p class="font-bold">${e(p.annonce || "")}</p>
        <p class="mt-2 max-w-3xl opacity-80">${e(p.description || "")}</p>
        <p class="arv-chiffres mt-3 text-sm opacity-80">${[p.distance_km && p.distance_km + " km", duree && duree + " de trajet", p.vitesse_max && "jusqu'à " + p.vitesse_max + " km/h", p.materiel, p.nb_trains && p.nb_trains + " train" + (p.nb_trains > 1 ? "s" : "") + " pour commencer"].filter(Boolean).map(e).join(" · ")}</p>
        <p class="mt-3 text-sm"><a class="lien" href="/arverne-carte.html">Voir sur la carte</a> · <a class="lien" href="/arverne-sillons.html?axe=100">Sillons prévus</a></p>
      </div></article>`;
  };
  ARV.FILIALES = () => Object.entries(F.filiales || {}).map(([k, v]) => Object.assign({ cle: k }, v)).sort((a, b) => a.rang - b.rang);
  /* filiale d'une circulation : champ `filiale` du jeu s'il est reconnu, sinon déduite de l'axe puis de la gamme */
  ARV.filiale = (c) => {
    const L = ARV.FILIALES();
    const brut = sa(c && c.filiale);
    let f = brut && L.find((x) => (x.noms || []).some((n) => sa(n) === brut));
    if (!f && c) f = L.find((x) => (x.axes_repli || []).includes(c.axe) && (x.gammes || []).includes(c.gamme));
    if (!f && c) f = L.find((x) => (x.gammes || []).includes(c.gamme));
    return f || { cle: null, nom: (c && c.filiale) || "Arverne", court: "Arverne", standing: "", couleur: "#5E6168", texte: "#FFFFFF", icone: "fa-train" };
  };
  /* prix indicatif d'un parcours (grille de la filiale), en euros, ou null */
  ARV.prixIndicatif = (c, classe = "seconde") => {
    const f = ARV.filiale(c);
    if (!f.tarif) return null;
    const km = c.km || null;
    return km ? Math.max(f.tarif.minimum, Math.round(km * f.tarif[classe + "_km"] * 10) / 10) : null;
  };

  /* ---------- matériel : nom de rame Train Empire → série et livrée ---------- */
  let M = { series: {}, rames: {} };
  /* ---------- voies : tracé OSM entre gares voisines (data/arverne/voies.json, outils/maj_voies.py) ---------- */
  let V = {};
  ARV.chargerVoies = () =>
    (cache.voies =
      cache.voies ||
      json("/data/arverne/voies.json")
        .then((v) => (V = v.voies || {}))
        .catch(() => V));
  const mesure = (a, b) => {
    const k = Math.PI / 180;
    return 6371000 * Math.hypot((b[1] - a[1]) * k * Math.cos(((a[0] + b[0]) / 2) * k), (b[0] - a[0]) * k);
  };
  const traces = {};
  /* Tracé de la gare a vers la gare b : { pts: [[lat, lon], …], cum: [m cumulés], total, voie } ; ligne droite si absent */
  ARV.trace = (a, b) => {
    const ga = ARV.gare(a),
      gb = ARV.gare(b),
      ka = ga.cle || a,
      kb = gb.cle || b,
      k = ka + "|" + kb;
    if (traces[k]) return traces[k];
    let pts = V[k] || (V[kb + "|" + ka] ? V[kb + "|" + ka].slice().reverse() : null);
    const voie = !!pts;
    if (!pts) pts = [[ga.lat, ga.lon], [gb.lat, gb.lon]];
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + mesure(pts[i - 1], pts[i]));
    return (traces[k] = { pts, cum, total: cum[cum.length - 1] || 1, voie });
  };
  /* point situé à la fraction f (0 à 1) de la longueur du tracé */
  ARV.pointSur = (tr, f) => {
    const d = Math.max(0, Math.min(1, f)) * tr.total;
    let i = 1;
    while (i < tr.cum.length - 1 && tr.cum[i] < d) i++;
    const seg = tr.cum[i] - tr.cum[i - 1] || 1,
      u = (d - tr.cum[i - 1]) / seg,
      A = tr.pts[i - 1],
      B = tr.pts[i];
    return { lat: A[0] + (B[0] - A[0]) * u, lon: A[1] + (B[1] - A[1]) * u };
  };
  ARV.chargerMateriel = () =>
    (cache.materiel =
      cache.materiel ||
      json("/data/arverne/materiel.json")
        .then((m) => (M = m))
        .catch(() => M));
  /* « –RGL 01 » (tiret cadratin devant le nom) → « RGL 01 », casse et espaces ignorés */
  const nomRame = (s) => String(s || "").replace(/^[\s\-\u2010-\u2015\u2212]+/, "").replace(/\s+/g, " ").trim();
  ARV.materiel = (c) => {
    const nom = c && c.materiel;
    const n = nomRame(nom).toLowerCase();
    const trouve = (o) => Object.keys(o || {}).find((k) => k === nom || k.toLowerCase() === n);
    const cle = (M.rames || {})[trouve(M.rames)] || (trouve(M.series) ? trouve(M.series) : null);
    return cle ? Object.assign({ cle }, M.series[cle]) : { cle: null, nom: nom || "Matériel non communiqué", image: null };
  };
  ARV.incidentsBruts = () => (cache.inc = cache.inc || json("/data/arverne/incidents.json").catch(() => ({ incidents: [] })));

  /* axe d'un train hors numérotation : celui des trains voyageurs dont il dessert le plus de gares */
  ARV.axeProbable = (t, C) => {
    const gs = new Set(t.arrets.map((a) => cle(a.gare)));
    const score = {};
    for (const c of C) if (c.axe) score[c.axe] = Math.max(score[c.axe] || 0, c.arrets.filter((a) => gs.has(cle(a.gare))).length);
    const [meilleur] = Object.entries(score).sort((a, b) => b[1] - a[1]);
    return meilleur && meilleur[1] >= 2 ? +meilleur[0] : null;
  };
  /* avis de travaux : un par axe et par jour, d'après les passages des trains Forge */
  function avisTravaux(T) {
    const groupes = {};
    for (const t of T) (groupes[(t.axe || 0) + "|" + t.jour] = groupes[(t.axe || 0) + "|" + t.jour] || []).push(t);
    const jours = ["aujourd'hui", "demain"];
    return Object.values(groupes).map((g) => {
      const axe = g[0].axe || null,
        jour = g[0].jour;
      const deb = new Date(Math.min(...g.map((t) => t.heureDepart || Infinity))),
        fin = new Date(Math.max(...g.map((t) => t.heureArrivee || t.heureDepart || 0)));
      const gares = [...new Set(g.flatMap((t) => [t.origine, t.terminus]))].map((x) => ARV.gare(x).nom || x);
      const marge = (d, m) => new Date(d.getTime() + m * 60000);
      return {
        id: "travaux-forge-" + (axe || "hors") + "-" + (jour ? "j1" : "j0"),
        titre: "Travaux de nuit et d'entretien" + (axe && ARV.AXES[axe] ? " : ligne " + ARV.AXES[axe] : ""),
        detail: `${g.length} train${g.length > 1 ? "s" : ""} de travaux Arverne Forge ${jours[jour] || ""} entre ${ARV.hm(deb)} et ${ARV.hm(fin)} (${g.map((t) => t.numero).join(", ")}). Les circulations voyageurs restent prévues ; de légers ralentissements sont possibles à l'approche des chantiers.`,
        cause: "travaux",
        gravite: "travaux",
        debut: marge(deb, -30),
        fin: marge(fin, 30),
        axes: axe ? [axe] : [],
        gares,
        conseil: "Les trains Forge ne prennent aucun voyageur : ils n'apparaissent ni sur les panneaux ni dans la billetterie.",
        effets: [],
        travaux: true,
      };
    });
  }
  ARV.avisTravaux = [];

  ARV.donnees = (opts = {}) => {
    if (opts.recharger) delete cache.flux, delete cache.donnees, delete cache.inc;
    return (cache.donnees =
      cache.donnees ||
      Promise.all([ARV.flux(), ARV.chargerGares(), ARV.incidentsBruts(), ARV.chargerMateriel(), ARV.chargerFiliales(), ARV.chargerVoies(), ARV.chargerProjets()]).then(async ([f, , inc]) => {
        const base = jourZero(f);
        let C = f.circulations.map((c) => convertir(c, base));
        /* trains d'un projet pas encore réalisé : à part, jamais sur la carte, les panneaux, la billetterie ni le calculateur */
        const P = [];
        C = C.filter((c) => {
          const p = duProjet(c);
          if (p) P.push(Object.assign(c, { projet: p.id }));
          return !p;
        });
        if (typeof ARV.appliquerIncidents === "function") C = (await ARV.appliquerIncidents(C, inc.incidents || [])) || C;
        C.forEach(ARV.reelles);
        P.forEach(ARV.reelles);
        /* trains de travaux (type « i » de Train Empire) : à part, jamais mêlés aux voyageurs */
        const T = (f.travaux || []).map((c) => Object.assign(convertir(c, base), { gamme: "travaux" }));
        for (const t of T) t.axe = t.axe || ARV.axeProbable(t, C);
        T.forEach(ARV.reelles);
        ARV.avisTravaux = avisTravaux(T);
        return { genere: f.genere, source: f.source, date: f.date, circulations: C, projets: P, travaux: T, incidents: inc.incidents || [] };
      }));
  };
  /* ---------- position d'un train à l'instant t (estimée d'après les horaires, retard compris) ----------
     Retourne { etat, lat, lon, de, vers, progression } ou null.
       etat : "avant" (pas encore parti), "arret" (en gare), "roule" (entre deux gares), "termine".
     Les arrêts supprimés sont ignorés ; les gares sans coordonnées sont sautées (le train les « traverse »).
     Entre deux gares le train suit le tracé de ARV.trace() (voie OSM) ou, à défaut, la ligne droite. */
  ARV.position = (c, t = new Date()) => {
    if (!c || c.etat === "supprime") return null;
    const pts = [];
    for (const a of c.arrets) {
      if (a.supprime) continue;
      const g = ARV.gare(a.gare);
      if (typeof g.lat !== "number" || typeof g.lon !== "number") continue;
      const ar = a.heureArriveeReelle || a.heureDepartReelle,
        de = a.heureDepartReelle || a.heureArriveeReelle;
      if (!ar || !de) continue;
      pts.push({ gare: g.nom || a.gare, lat: g.lat, lon: g.lon, ar, de, arret: a });
    }
    if (pts.length < 2) return null;
    if (t < pts[0].de) return Object.assign({ etat: "avant", de: pts[0], vers: pts[1], progression: 0 }, { lat: pts[0].lat, lon: pts[0].lon });
    const dernier = pts[pts.length - 1];
    if (t >= dernier.ar) return { etat: "termine", lat: dernier.lat, lon: dernier.lon, de: dernier, vers: dernier, progression: 1 };
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (t >= p.ar && t < p.de) return { etat: "arret", lat: p.lat, lon: p.lon, de: p, vers: pts[i + 1] || p, progression: 0 };
      const q = pts[i + 1];
      if (q && t >= p.de && t < q.ar) {
        const f = (t - p.de) / Math.max(1, q.ar - p.de);
        const o = ARV.pointSur(ARV.trace(p.gare, q.gare), f); /* le long de la voie si elle est connue */
        return { etat: "roule", lat: o.lat, lon: o.lon, de: p, vers: q, progression: f };
      }
    }
    return null;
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

  /* axes qui desservent chaque gare : { clé de gare → [axes] }, pour indiquer les correspondances entre axes */
  ARV.axesParGare = (circulations) => {
    const m = {};
    for (const c of circulations) {
      if (c.axe == null) continue;
      for (const a of c.arrets) {
        if (a.supprime) continue;
        const k = cle(a.gare);
        (m[k] = m[k] || new Set()).add(c.axe);
      }
    }
    return (gare, sauf) => [...(m[cle(gare)] || [])].filter((x) => x !== sauf).sort((a, b) => a - b);
  };

  /* toutes les gares présentes dans le flux, siège en tête */
  ARV.gares = async () => {
    const D = await ARV.donnees();
    const vu = new Map();
    for (const c of D.circulations) for (const a of c.arrets) if (!vu.has(cle(a.gare))) vu.set(cle(a.gare), ARV.gare(a.gare).nom || a.gare);
    return [...vu.values()].sort((a, b) => (a === ARV.SIEGE ? -1 : b === ARV.SIEGE ? 1 : a.localeCompare(b, "fr")));
  };
})();

/* ---------- en-tête et pied de page Arverne : les pages Arverne n'utilisent pas le menu TCM ----------
   Une page Arverne place <div id="entete-arverne"></div> et <div id="pied-arverne"></div> (pas #entete-site ni #pied-site). */
(function () {
  "use strict";
  const ARV = window.ARV;
  ARV.MENU = [
    { titre: "Accueil", href: "/arverne.html" },
    { titre: "Départs et arrivées", href: "/arverne-gare.html?g=Clermont-Ferrand", actif: "/arverne-gare.html" },
    { titre: "Fiches horaires", href: "/arverne-fiches.html" },
    { titre: "Filiales", href: "/arverne-filiales.html" },
    { titre: "Sillons", href: "/arverne-sillons.html" },
    { titre: "Carte des trains", href: "/arverne-carte.html" },
    { titre: "Info trafic", href: "/arverne-trafic.html" },
    { titre: "Trajet train + bus", href: "/itineraire.html" },
    { titre: "Billets", href: "/billets.html" },
  ];
  function entete() {
    const hote = document.getElementById("entete-arverne");
    if (!hote) return;
    const ici = location.pathname;
    const lien = (m, cl) =>
      `<a href="${m.href}" class="${cl} ${ici === (m.actif || m.href.split("?")[0]) ? "text-calcaire" : "text-calcaire/65 hover:text-calcaire"}"${ici === (m.actif || m.href.split("?")[0]) ? ' aria-current="page"' : ""}>${m.titre}</a>`;
    hote.innerHTML = `
      <a href="#contenu" class="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-lave focus:p-3 focus:text-white">Aller au contenu</a>
      <div class="bg-black text-calcaire/70"><div class="conteneur flex items-center justify-between gap-4 py-2 text-xs">
        <a href="/index.html" class="inline-flex items-center gap-2 font-bold hover:text-calcaire"><i class="fa-solid fa-arrow-left"></i>Réseau TCM, bus et tram</a>
        <span id="arv-horloge" class="arv-chiffres font-bold text-calcaire"></span></div></div>
      <header class="sticky top-0 z-40 border-b border-calcaire/10 bg-basalte text-calcaire">
        <div class="conteneur flex items-center gap-6 py-3">
          <a href="/arverne.html" class="flex shrink-0 items-center gap-3" aria-label="Arverne, accueil">
            <img src="/img/arverne.svg" alt="" width="40" height="40" class="h-10 w-10" />
            <span class="arv-titre text-xl">Arverne</span></a>
          <nav class="ml-auto hidden items-center gap-6 text-sm font-bold md:flex" aria-label="Arverne">${ARV.MENU.map((m) => lien(m, "")).join("")}</nav>
          <details class="relative ml-auto md:hidden"><summary class="tuile cursor-pointer list-none border border-calcaire/25 px-3 py-2 text-sm font-bold">Menu</summary>
            <nav class="tuile-m absolute right-0 mt-2 flex w-60 flex-col gap-1 border border-calcaire/15 bg-basalte-2 p-3 text-sm font-bold shadow-xl" aria-label="Arverne">${ARV.MENU.map((m) => lien(m, "px-2 py-2")).join("")}</nav></details>
        </div>
      </header>`;
    const h = () => {
      const e = document.getElementById("arv-horloge");
      if (e) e.textContent = ARV.hm(new Date());
    };
    h();
    setInterval(h, 15000);
  }
  function pied() {
    const hote = document.getElementById("pied-arverne");
    if (!hote) return;
    hote.innerHTML = `<footer class="mt-24 border-t-4 border-lave bg-basalte text-calcaire/70"><div class="conteneur flex flex-wrap items-center justify-between gap-6 py-10 text-sm">
      <span class="flex items-center gap-3"><img src="/img/arverne.svg" alt="" width="32" height="32" class="h-8 w-8" /><span><strong class="text-calcaire">Arverne</strong>, la compagnie ferroviaire de TCM · siège à Clermont-Ferrand</span></span>
      <nav class="flex flex-wrap gap-5" aria-label="Liens du pied de page">${ARV.MENU.map((m) => `<a class="hover:text-calcaire" href="${m.href}">${m.titre}</a>`).join("")}<a class="hover:text-calcaire" href="/index.html">Réseau TCM</a><a class="hover:text-calcaire" href="/mentions.html">Mentions</a></nav>
    </div></footer>`;
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => (entete(), pied()));
  else entete(), pied();
})();
