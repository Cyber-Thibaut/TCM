/* Arverne — réservation de billets : logique sans DOM (recherche, tarifs, places, panier, commandes).
   Voir docs/arverne/BILLETS.md. La recherche réutilise le moteur du calculateur (itineraire-moteur.js)
   sur un graphe réduit aux gares Arverne : seuls les trains comptent pour un billet.
   À charger après site.js, arverne.js, arverne-incidents.js, itineraire-moteur.js et itineraire-arverne.js.
   Tout est fictif : aucun paiement, aucune donnée envoyée, les commandes restent dans le navigateur. */
(function (racine) {
  "use strict";
  const ARV = (racine.ARV = racine.ARV || {});
  const TCM = racine.TCM || {};
  const R = (ARV.Resa = {});
  const plus = (d, min) => new Date(d.getTime() + min * 60000);
  const minutes = (a, b) => Math.round((a - b) / 60000);
  const arrondi = (n) => Math.round(n * 100) / 100;
  const deux = (n) => String(n).padStart(2, "0");
  /* « 2026-12-03 07:02 » en heure locale (heure de Paris pour les visiteurs) */
  R.local = (iso) => {
    const d = new Date(iso);
    return d.getFullYear() + "-" + deux(d.getMonth() + 1) + "-" + deux(d.getDate()) + " " + deux(d.getHours()) + ":" + deux(d.getMinutes());
  };
  const jourLocal = (iso) => R.local(iso).slice(0, 10);

  /* ---------- voyageurs et tarifs ---------- */
  R.TYPES = {
    adulte: { nom: "Adulte", detail: "28 à 59 ans", coef: 1, place: true },
    jeune: { nom: "Jeune", detail: "12 à 27 ans, −25 %", coef: 0.75, place: true },
    senior: { nom: "Senior", detail: "60 ans et plus, −15 %", coef: 0.85, place: true },
    enfant: { nom: "Enfant", detail: "4 à 11 ans, −50 %", coef: 0.5, place: true },
    bebe: { nom: "Bébé", detail: "moins de 4 ans, gratuit sur les genoux", coef: 0, place: false },
  };
  R.CLASSES = { seconde: { nom: "2de classe", court: "2de" }, premiere: { nom: "1re classe", court: "1re" } };
  R.MAX_VOYAGEURS = 9;
  R.HORIZON_JOURS = 90;
  /* tarif de repli quand le jeu ne donne pas de prix (euros par minute de trajet) */
  const REPLI = { seconde: 0.16, premiere: 0.22 };
  /* un tronçon d'un train se paie au prorata du temps de trajet, avec un plancher */
  const PLANCHER = 0.3;
  const PRIX_MINI = 2.5;
  const ATTENTE_MAX = 180;

  /* prix plein adulte d'un tronçon (leg) dans une classe */
  R.prixTroncon = (leg, classe) => {
    const plein = (leg.prixPlein || {})[classe];
    const part = Math.max(PLANCHER, Math.min(1, leg.part || 1));
    let p = plein > 0 ? plein * part : REPLI[classe] * leg.duree;
    if (plein > 0) p = Math.min(plein, Math.max(p, PRIX_MINI));
    else p = Math.max(p, PRIX_MINI);
    return Math.round(p * 10) / 10;
  };
  R.prixTrajet = (t, classe) => arrondi(t.legs.reduce((s, l) => s + R.prixTroncon(l, classe), 0));
  /* détail d'un voyage du panier : une ligne par voyageur et par sens */
  R.detailPrix = (v) => {
    const lignes = [];
    for (const sens of ["aller", "retour"]) {
      const s = v[sens];
      if (!s) continue;
      const base = R.prixTrajet(s.trajet, s.classe);
      v.voyageurs.forEach((p, i) => {
        const T = R.TYPES[p.type] || R.TYPES.adulte;
        lignes.push({ sens, voyageur: i, type: p.type, libelle: T.nom, base, prix: arrondi(base * T.coef) });
      });
    }
    return { lignes, total: arrondi(lignes.reduce((s, l) => s + l.prix, 0)) };
  };
  R.totalPanier = (panier) => arrondi((panier || []).reduce((s, v) => s + R.detailPrix(v).total, 0));

  /* ---------- recherche (moteur du calculateur, trains seuls) ---------- */
  let envP = null;
  R.environnement = () =>
    (envP =
      envP ||
      (async () => {
        const D = await ARV.donnees();
        const noms = await ARV.gares();
        const gares = {};
        const parCle = {};
        const cle = (s) => (TCM.cleNom ? TCM.cleNom(s) : String(s).toLowerCase());
        for (const nom of noms) {
          const g = ARV.gare(nom);
          const id = "g:" + (g.cle || nom);
          gares[id] = { nom: g.nom || nom, cle: g.cle || nom, code: g.code || "", ville: g.ville || "", siege: !!g.siege, tcm: null, correspondance: ARV.correspondanceMin(nom) };
          parCle[cle(g.cle || nom)] = id;
          parCle[cle(g.nom || nom)] = id;
        }
        const idGare = (nom) => parCle[cle(ARV.gare(nom).cle || nom)] || parCle[cle(nom)] || null;
        return { D, gares, idGare, noms: noms.map((n) => ARV.gare(n).nom || n) };
      })());
  R.recharger = () => ((envP = null), ARV.donnees({ recharger: true }));

  /* toutes les gares proposées dans la recherche : nom affiché, code, ville */
  R.gares = async () => {
    const E = await R.environnement();
    return Object.values(E.gares).sort((a, b) => (a.siege ? -1 : b.siege ? 1 : a.nom.localeCompare(b.nom, "fr")));
  };
  R.trouverGare = async (texte) => {
    const E = await R.environnement();
    const k = (s) =>
      String(s || "")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
    const t = k(texte);
    if (!t) return null;
    const G = Object.values(E.gares);
    return G.find((g) => k(g.nom) === t || k(g.code) === t) || G.find((g) => k(g.nom).startsWith(t)) || G.find((g) => k(g.nom).includes(t) || k(g.ville) === t) || null;
  };

  const debutJour = (d) => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  };

  /**
   * Trajets d'une gare à une autre pour une journée, à partir d'une heure.
   * @returns {Promise<{ trajets, theorique, source }>} trajets sérialisables (voir serialiser)
   */
  R.rechercher = async ({ de, a, apres }) => {
    const E = await R.environnement();
    const g0 = E.idGare(de),
      g1 = E.idGare(a);
    if (!g0 || !g1 || g0 === g1) return { trajets: [], theorique: false, source: E.D && E.D.source };
    const jour = debutJour(apres);
    const fin = plus(jour, 1440);
    const { trains, theorique } = TCM.trainsAutour(E.D, plus(jour, 12 * 60));
    const M = TCM.MoteurItineraire({ I: { arrets: [], lignes: {} }, freq: () => null, gares: E.gares, trains, idGare: E.idGare, desservi: ARV.desservi });
    const vus = new Map();
    const garder = (r) => {
      if (!r || !r.trains.length || r.depart >= fin || r.depart < apres) return false;
      const s = M.signature(r);
      if (!vus.has(s)) vus.set(s, r);
      return true;
    };
    let t = new Date(apres);
    for (let n = 0; n < 40; n++) {
      const r = M.chercher(g0, g1, t);
      if (!garder(r)) break;
      garder(M.chercher(g0, g1, t, { moinsCorr: true }));
      t = plus(r.depart, 1);
    }
    let res = [...vus.values()];
    const domine = (s, r) =>
      s !== r &&
      s.depart >= r.depart &&
      s.arrivee <= r.arrivee &&
      s.correspondances <= r.correspondances &&
      (s.depart > r.depart || s.arrivee < r.arrivee || s.correspondances < r.correspondances);
    /* pas de correspondance de plus de 3 h (une nuit en gare n'est pas un trajet) */
    const attenteMax = (r) => Math.max(0, ...r.trains.slice(1).map((e, i) => minutes(e.debut, r.trains[i].fin)));
    res = res.filter((r) => attenteMax(r) <= ATTENTE_MAX && !res.some((s) => domine(s, r)));
    res.sort((x, y) => x.depart - y.depart || x.arrivee - y.arrivee);
    return { trajets: res.map((r) => R.serialiser(r, E)), theorique, source: E.D && E.D.source };
  };

  /* trajet du moteur → objet simple (dates en ISO), prêt pour le panier et le billet */
  R.serialiser = (r, E) => {
    const legs = r.trains.map((e) => {
      const c = e.circulation;
      const A = c.arrets;
      const ad = A[e.de],
        aa = A[e.a];
      const hd = ad.heureDepart || ad.heureArrivee,
        ha = aa.heureArrivee || aa.heureDepart;
      const total = Math.max(1, minutes(A[A.length - 1].heureArrivee || A[A.length - 1].heureDepart, A[0].heureDepart || A[0].heureArrivee));
      const duree = Math.max(1, minutes(ha, hd));
      const M = ARV.materiel ? ARV.materiel(c) : { nom: c.materiel };
      const nom = (g) => ARV.gare(g).nom || g;
      return {
        id: c.id,
        numero: c.numero,
        gamme: c.gamme,
        libelle: ARV.libelle(c),
        axe: c.axe,
        de: nom(ad.gare),
        a: nom(aa.gare),
        codeDe: ARV.gare(ad.gare).code || "",
        codeA: ARV.gare(aa.gare).code || "",
        origine: nom(c.origine),
        terminus: nom(c.terminus),
        depart: hd.toISOString(),
        arrivee: ha.toISOString(),
        retard: c.etat === "retard" || (c.retard && c.retard > 0) ? c.retard || 0 : 0,
        etat: c.etat || "prevu",
        message: c.message || null,
        voieDe: ad.voie || ARV.voie(c, ad.gare) || "",
        voieA: aa.voie || ARV.voie(c, aa.gare) || "",
        duree,
        part: duree / total,
        prixPlein: c.prix || {},
        materiel: M.nom || c.materiel || "",
        serie: M.cle || null,
        image: M.image ? "/" + String(M.image).replace(/^\//, "") : null,
        places: M.places || null,
        cabine: M.cabine || null,
        um: M.um || 1,
        theorique: !!c.theorique,
        arrets: A.slice(e.de, e.a + 1).map((x) => ({ gare: nom(x.gare), heure: (x.heureDepart || x.heureArrivee || hd).toISOString(), estime: !!x.estime, supprime: !!x.supprime })),
      };
    });
    const depart = new Date(legs[0].depart),
      arrivee = new Date(legs[legs.length - 1].arrivee);
    return {
      cle: legs.map((l) => l.id + ":" + l.de + ">" + l.a).join("|"),
      de: legs[0].de,
      a: legs[legs.length - 1].a,
      depart: depart.toISOString(),
      arrivee: arrivee.toISOString(),
      duree: minutes(arrivee, depart),
      correspondances: legs.length - 1,
      theorique: legs.some((l) => l.theorique),
      legs,
    };
  };

  /* ---------- places : composition type par gamme, occupation simulée ---------- */
  const COMPO = {
    express: [{ classe: "premiere", n: 2, rangs: 12 }, { classe: "seconde", n: 6, rangs: 14 }],
    nuit: [{ classe: "premiere", n: 2, rangs: 10 }, { classe: "seconde", n: 4, rangs: 14 }],
    regio: [{ classe: "premiere", n: 1, rangs: 8 }, { classe: "seconde", n: 3, rangs: 12 }],
    navette: [{ classe: "premiere", n: 1, rangs: 4 }, { classe: "seconde", n: 2, rangs: 10 }],
  };
  /* 1re : 2 + 1 (A fenêtre | B couloir, C fenêtre)… on numérote rang × 10 + siège : 11 | 12 13 */
  const SCHEMA = {
    premiere: [{ s: 1, pos: "fenetre" }, null, { s: 2, pos: "couloir" }, { s: 3, pos: "fenetre" }],
    seconde: [{ s: 1, pos: "fenetre" }, { s: 2, pos: "couloir" }, null, { s: 3, pos: "couloir" }, { s: 4, pos: "fenetre" }],
  };
  R.SCHEMA = SCHEMA;
  const hash = (s) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  };
  const alea = (graine) => {
    let a = graine >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  /* places déjà prises par les commandes de ce navigateur (pour ne pas vendre deux fois la même) */
  const prisesLocales = (leg) => {
    const out = new Set();
    for (const cmd of R.commandes())
      if (cmd.etat !== "annulee")
        for (const v of cmd.voyages)
          for (const sens of ["aller", "retour"])
            if (v[sens])
              v[sens].trajet.legs.forEach((l, k) => {
                if (l.id !== leg.id || jourLocal(l.depart) !== jourLocal(leg.depart)) return;
                for (const p of (v[sens].places || [])[k] || []) if (p) out.add(p.voiture + "-" + p.place);
              });
    return out;
  };

  /* places déjà retenues par d'autres voyages du panier sur le même train et le même jour */
  R.prisesPanier = (leg, panier, sauf) => {
    const out = new Set();
    for (const v of panier || [])
      if (v !== sauf)
        for (const sens of ["aller", "retour"])
          if (v[sens])
            v[sens].trajet.legs.forEach((l, k) => {
              if (l.id !== leg.id || jourLocal(l.depart) !== jourLocal(leg.depart)) return;
              for (const p of (v[sens].places || [])[k] || []) if (p) out.add(p.voiture + "-" + p.place);
            });
    return out;
  };

  /* composition réelle de la rame : places de chaque classe relevées dans le jeu (materiel.json),
     voitures et disposition des sièges déduites (cabine du matériel si renseignée, sinon estimation).
     null si le modèle est inconnu : on retombe alors sur la composition type de la gamme. */
  const DISPO = { premiere: "2+1", seconde: "2+2" };
  const CAP_VOITURE = { premiere: 72, seconde: 100 };
  const schemaDispo = (d) => {
    const [a, b] = String(d).split("+").map(Number);
    const n = a + b;
    const sieges = [];
    for (let i = 0; i < n; i++) sieges.push({ s: i + 1, pos: i === 0 || i === n - 1 ? "fenetre" : "couloir" });
    sieges.splice(a, 0, null);
    return { cases: sieges, largeur: n };
  };
  /* Une rame = des caisses numérotées dans l'ordre (voitures). Cabine facultative par série :
     { caisses: 7, sans_places: [1, 10] (motrices), niveaux: 2, disposition: { seconde: "2+3" } }.
     Les places de chaque classe (jeu) sont réparties : 1re groupée en tête de rame (une seule caisse, partagée
     avec la 2de, si elle compte 30 places ou moins), 2de sur les autres caisses. Sans cabine : une caisse
     par tranche de places. um = 2 : la rame est doublée (UM2). */
  R.composition = (leg) => {
    const P = leg.places;
    if (!P || (P.premiere == null && P.seconde == null)) return null;
    const cab = leg.cabine || {};
    const tot = { premiere: Math.max(0, P.premiere || 0), seconde: Math.max(0, P.seconde || 0) };
    const um = leg.um === 2 ? 2 : 1;
    const dispo = (cl) => (cab.disposition || {})[cl] || DISPO[cl];
    let caisses = [];
    if (cab.caisses) {
      const sans = new Set(cab.sans_places || []);
      const avec = [];
      for (let i = 1; i <= cab.caisses; i++) if (!sans.has(i)) avec.push(i);
      const rep = (n, k) => Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
      /* poids réels par caisse (plan de la rame) : on répartit le total du jeu au prorata */
      const prorata = (n, w) => {
        const S = w.reduce((a, b) => a + b, 0);
        if (!S || !n) return w.map(() => 0);
        const q = w.map((x) => (n * x) / S);
        const r = q.map(Math.floor);
        let reste = n - r.reduce((a, b) => a + b, 0);
        q.map((x, i) => [x - r[i], i]).sort((a, b) => b[0] - a[0]).slice(0, reste).forEach(([, i]) => r[i]++);
        return r;
      };
      if (cab.poids) {
        const W = cab.poids;
        const p = prorata(tot.premiere, avec.map((i) => (W.premiere || [])[i - 1] || 0));
        const sv = prorata(tot.seconde, avec.map((i) => (W.seconde || [])[i - 1] || 0));
        avec.forEach((num, i) => (p[i] || sv[i]) && caisses.push({ num, premiere: p[i], seconde: sv[i] }));
      } else {
        const kP = tot.premiere ? (tot.premiere <= 30 ? 1 : Math.min(avec.length, Math.ceil(tot.premiere / 80))) : 0;
        const mixte = tot.premiere > 0 && tot.premiere <= 30;
        const p = rep(tot.premiere, kP || 1);
        const idxS = mixte ? avec : avec.slice(kP);
        const sv = rep(tot.seconde, Math.max(1, idxS.length));
        for (let i = 0; i < avec.length; i++) {
          const c = { num: avec[i], premiere: 0, seconde: 0 };
          if (i < kP) c.premiere = p[i];
          const j = idxS.indexOf(avec[i]);
          if (j >= 0) c.seconde = tot.seconde ? sv[j] : 0;
          caisses.push(c);
        }
      }
    } else {
      let n = 1;
      for (const cl of ["premiere", "seconde"]) {
        if (!tot[cl]) continue;
        const nv = Math.max(1, Math.ceil(tot[cl] / CAP_VOITURE[cl]));
        const base = Math.floor(tot[cl] / nv);
        for (let k = 0; k < nv; k++) caisses.push({ num: n++, premiere: 0, seconde: 0, [cl]: base + (k < tot[cl] - base * nv ? 1 : 0) });
      }
    }
    if (um === 2) {
      const n0 = Math.max(...caisses.map((c) => c.num));
      caisses = caisses.concat(caisses.map((c) => Object.assign({}, c, { num: c.num + n0 })));
    }
    const out = [];
    for (const c of caisses)
      for (const classe of ["premiere", "seconde"]) {
        if (!c[classe]) continue;
        const { cases, largeur } = schemaDispo(dispo(classe));
        out.push({ voiture: c.num, classe, sieges: c[classe], largeur, cases, rangs: Math.ceil(c[classe] / largeur), niveaux: cab.niveaux === 2, carres: classe === "seconde" && !!cab.carres, plateformes: cab.plateformes || 0 });
      }
    return out;
  };
  /* la classe existe-t-elle dans le matériel prévu ? (vrai si le modèle est inconnu) */
  R.classeDispo = (leg, classe) => {
    const compo = R.composition(leg);
    return !compo || compo.some((v) => v.classe === classe);
  };
  /* total de places d'une classe dans la rame, ou null si inconnu */
  R.placesClasse = (leg, classe) => {
    const compo = R.composition(leg);
    return compo ? compo.filter((v) => v.classe === classe).reduce((t, v) => t + v.sieges, 0) : null;
  };

  /** plan du train pour une classe : [{ voiture, classe, rangs: [[{ place, pos, occupe } | null]] }] */
  R.plan = (leg, classe, extra) => {
    const reel = R.composition(leg);
    const compo = reel || (COMPO[leg.gamme] || COMPO.regio);
    const jour = jourLocal(leg.depart);
    const h = new Date(leg.depart).getHours();
    const pointe = (h >= 7 && h <= 9) || (h >= 17 && h <= 19) ? 0.18 : h < 6 || h >= 21 ? -0.15 : 0;
    const loin = Math.min(0.3, Math.max(0, minutes(new Date(leg.depart), new Date()) / 1440) * 0.02);
    const prises = prisesLocales(leg);
    if (extra) for (const k of extra) prises.add(k);
    const out = [];
    let v = 1;
    /* rame réelle : une entrée par voiture ; composition type : n voitures par bloc */
    const voitures = reel ? reel : compo.flatMap((b) => Array.from({ length: b.n }, () => b));
    for (const bloc of voitures) {
      const num = reel ? bloc.voiture : v++;
      if (bloc.classe !== classe) continue;
      const rnd = alea(hash(leg.numero + "|" + jour + "|" + num + "|" + classe));
      const taux = Math.max(0.08, Math.min(0.88, 0.42 + pointe - loin + (classe === "premiere" ? -0.12 : 0) + (rnd() - 0.5) * 0.2));
      const cases = reel ? bloc.cases : SCHEMA[classe];
      let restant = reel ? bloc.sieges : Infinity;
      const rangs = [];
      for (let r = 1; r <= bloc.rangs; r++)
        rangs.push(
          cases.map((x) => {
            if (!x || restant <= 0) return null;
            restant--;
            const place = r * 10 + x.s;
            return { place, pos: x.pos, occupe: rnd() < taux || prises.has(num + "-" + place) };
          })
        );
      /* rame à deux niveaux : salle basse (un peu plus courte, entre les bogies) puis salle haute */
      const niveaux = bloc.niveaux && rangs.length > 3 ? [{ nom: "Salle basse", debut: 0 }, { nom: "Salle haute", debut: Math.floor(rangs.length * 0.45) }] : null;
      out.push({ voiture: num, classe, rangs, niveaux, carres: !!bloc.carres, plateformes: bloc.plateformes || 0 });
    }
    return out;
  };
  R.placesLibres = (plan) => plan.reduce((s, v) => s + v.rangs.flat().filter((x) => x && !x.occupe).length, 0);

  /* placement automatique : n places côte à côte si possible, dans la même voiture, selon la préférence */
  R.placerAuto = (leg, classe, n, pref = "indifferent", extra) => {
    if (!n) return [];
    const plan = R.plan(leg, classe, extra);
    const bon = (x) => pref === "indifferent" || x.pos === pref;
    const sortie = (v, L) => L.slice(0, n).map((x) => ({ voiture: v.voiture, place: x.place, pos: x.pos }));
    const tri = (L) => L.slice().sort((a, b) => (bon(b) ? 1 : 0) - (bon(a) ? 1 : 0));
    const libres = (L) => L.filter((x) => x && !x.occupe);
    const cotes = (rang) => {
      const out = [[]];
      for (const x of rang) x ? out[out.length - 1].push(x) : out.push([]);
      return out;
    };
    if (n === 1) {
      for (const v of plan) for (const x of libres(v.rangs.flat())) if (bon(x)) return sortie(v, [x]);
    } else {
      /* 1. même côté de l'allée, 2. même rang, 3. rangs voisins d'une même voiture */
      for (const v of plan) for (const r of v.rangs) for (const c of cotes(r)) if (libres(c).length >= n) return sortie(v, tri(libres(c)));
      for (const v of plan) for (const r of v.rangs) if (libres(r).length >= n) return sortie(v, tri(libres(r)));
      for (const v of plan)
        for (let i = 0; i < v.rangs.length; i++) {
          const L = libres(v.rangs.slice(i, i + Math.ceil(n / 2) + 1).flat());
          if (L.length >= n) return sortie(v, L);
        }
    }
    for (const v of plan) {
      const L = libres(v.rangs.flat());
      if (L.length >= n) return sortie(v, tri(L));
    }
    return plan.flatMap((v) => libres(v.rangs.flat()).map((x) => ({ voiture: v.voiture, place: x.place, pos: x.pos }))).slice(0, n);
  };

  /* ---------- références ---------- */
  const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  R.reference = (n = 6) => {
    let s = "";
    const c = racine.crypto && racine.crypto.getRandomValues ? racine.crypto.getRandomValues(new Uint32Array(n)) : Array.from({ length: n }, () => Math.floor(Math.random() * 1e9));
    for (let i = 0; i < n; i++) s += ALPHA[c[i] % ALPHA.length];
    return s;
  };
  /* numéro de billet : référence + sens + voyageur, avec une clé de contrôle */
  R.numeroBillet = (ref, iv, sens, ip) => {
    const base = ref + (iv + 1) + (sens === "retour" ? "R" : "A") + String(ip + 1).padStart(2, "0");
    return base + "-" + ALPHA[hash(base) % ALPHA.length] + ALPHA[(hash(base) >>> 8) % ALPHA.length];
  };
  /* contenu du QR code d'un billet (texte lisible par n'importe quel lecteur) */
  R.contenuQR = (cmd, iv, sens, ip) => {
    const v = cmd.voyages[iv];
    const s = v[sens];
    const p = v.voyageurs[ip];
    const places = (s.places || []).map((l) => (l && l[ip] ? "V" + l[ip].voiture + "P" + l[ip].place : "-"));
    return [
      "ARVERNE",
      R.numeroBillet(cmd.reference, iv, sens, ip),
      (p.nom || "").toUpperCase() + " " + (p.prenom || ""),
      R.TYPES[p.type] ? R.TYPES[p.type].nom : p.type,
      s.classe === "premiere" ? "1" : "2",
      s.trajet.legs.map((l, k) => l.numero + " " + (l.codeDe || l.de) + ">" + (l.codeA || l.a) + " " + R.local(l.depart) + " " + places[k]).join(" / "),
      "FICTIF",
    ].join("|");
  };

  /* ---------- stockage local ---------- */
  const lire = (k, d) => {
    try {
      const v = JSON.parse(racine.localStorage.getItem(k));
      return v == null ? d : v;
    } catch (e) {
      return d;
    }
  };
  const ecrire = (k, v) => {
    try {
      racine.localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {}
  };
  R.panier = () => lire("arv-panier", []);
  R.enregistrerPanier = (p) => ecrire("arv-panier", p);
  R.commandes = () => lire("arv-commandes", []);
  R.enregistrerCommandes = (c) => ecrire("arv-commandes", c);
  R.commande = (ref) => R.commandes().find((c) => c.reference === String(ref || "").toUpperCase()) || null;

  /* passe la commande (fictive) : fige le panier, attribue la référence et la date d'émission */
  R.commander = (voyages, contact = {}) => {
    const cmd = {
      reference: R.reference(),
      emise: new Date().toISOString(),
      etat: "confirmee",
      contact,
      voyages: JSON.parse(JSON.stringify(voyages)),
      total: R.totalPanier(voyages),
    };
    const C = R.commandes();
    C.unshift(cmd);
    R.enregistrerCommandes(C.slice(0, 30));
    return cmd;
  };
  R.annuler = (ref) => {
    const C = R.commandes();
    const c = C.find((x) => x.reference === ref);
    if (c) (c.etat = "annulee"), (c.annulee = new Date().toISOString());
    R.enregistrerCommandes(C);
    return c;
  };
  /* un voyage est-il déjà parti ? (on ne peut plus l'annuler) */
  R.parti = (v) => new Date(v.aller.trajet.depart) < new Date();

  R._interne = { hash, alea, COMPO };
  if (typeof module !== "undefined") module.exports = R;
})(typeof window !== "undefined" ? window : globalThis);
