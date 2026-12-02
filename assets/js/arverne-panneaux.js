/* Arverne — outils communs aux panneaux (arverne-gare, arverne-ecran, arverne-train).
   S'appuie sur la bibliothèque ARV (assets/js/arverne.js) et respecte docs/arverne/CONTRAT.md :
   états des circulations (prevu, retard, supprime, partiel), arrêts supprimés, voie, heures réelles.
   À charger après site.js et arverne.js. */
(function () {
  "use strict";
  const ARV = window.ARV;
  const P = (ARV.P = {});
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  P.esc = esc;
  P.param = (k) => new URLSearchParams(location.search).get(k);
  P.hm = (d) => (d ? ARV.hm(d) : "");
  P.hmh = (d) => (d ? d.getHours() + "h" + String(d.getMinutes()).padStart(2, "0") : "");
  P.minutes = (a, b) => Math.round((a - b) / 60000);
  P.duree = (min) => {
    const h = Math.floor(min / 60),
      m = min % 60;
    return h ? h + " h " + String(m).padStart(2, "0") : m + " min";
  };
  P.euros = (n) => (n == null ? "" : Number(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €");
  P.lienTrain = (c) => "/arverne-train.html?n=" + encodeURIComponent(c.numero) + (c.jour ? "&j=" + c.jour : "");
  P.lienGare = (g, onglet) => "/arverne-gare.html?g=" + encodeURIComponent(g) + (onglet ? "&t=" + onglet : "");
  P.nomGare = (g) => ARV.gare(g).nom || g;

  /* ---------- incidents (fil D) : chargé s'il existe, sans erreur sinon ---------- */
  let incP = null;
  P.chargerIncidents = () =>
    (incP =
      incP ||
      new Promise((ok) => {
        if (typeof ARV.appliquerIncidents === "function") return ok(true);
        const s = document.createElement("script");
        s.src = "/assets/js/arverne-incidents.js";
        s.onload = () => ok(true);
        s.onerror = () => {
          s.remove();
          ok(false);
        };
        document.head.appendChild(s);
      }));
  /* rafraîchissement en direct quand le simulateur ou les incidents changent (même depuis un autre onglet) */
  P.surIncidents = (fn) => {
    let t;
    addEventListener("arverne:incidents", () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        try {
          fn(await P.donnees(true));
        } catch (e) {}
      }, 150);
    });
  };
  P.donnees = async (recharger = false) => {
    await P.chargerIncidents();
    return ARV.donnees(recharger ? { recharger: true } : {});
  };

  /* ---------- gamme ---------- */
  P.gamme = (c) => ARV.GAMMES[c.gamme] || ARV.GAMMES.autre;
  /* étiquette « EXPRESS 1101 » en forme de tuile ; sombre=true sur fond basalte (la Régio prend un filet) */
  P.etiquette = (c, { taille = "m", sombre = false, numero = true } = {}) => {
    const g = P.gamme(c);
    /* numéro hors convention (ex. « Train test 0002 ») : on l'affiche seul, sans répéter la gamme */
    const libre = c.numero && !/^\d+$/.test(c.numero);
    const filet = sombre && c.gamme === "regio" ? "box-shadow: inset 0 0 0 1.5px #8A8F98;" : "";
    const t = { s: "text-[10px] px-1.5 py-0.5 gap-1", m: "text-[11px] px-2 py-1 gap-1.5", l: "text-sm px-3 py-1.5 gap-2", xl: "text-[clamp(.85rem,1.45vw,1.7rem)] px-[.6em] py-[.25em] gap-[.45em]" }[taille];
    return `<span class="arv-etiquette tuile-s inline-flex shrink-0 items-center whitespace-nowrap font-bold uppercase tracking-[0.06em] ${t}" style="background:${g.couleur};color:${g.texte};${filet}"><i class="fa-solid ${g.icone} opacity-80"></i>${libre && numero ? "" : esc(g.nom)}${numero ? `<span class="arv-chiffres font-black">${esc(c.numero)}</span>` : ""}</span>`;
  };

  /* ---------- arrivées : ARV.arrivees + gares intermédiaires connues seulement par leur départ ----------
     (Train Empire ne donne parfois que l'heure de départ d'une gare intermédiaire : le train y arrive quand même) */
  P.arrivees = async (gare, o = {}) => {
    const A = await ARV.arrivees(gare, Object.assign({}, o, { n: 0 }));
    const vus = new Set(A.map((x) => x.circulation.id));
    const B = (await ARV.departs(gare, Object.assign({}, o, { n: 0 })))
      .filter((x) => x.index > 0 && !x.arret.heureArrivee && !vus.has(x.circulation.id))
      .map((x) => Object.assign({}, x, { via: x.circulation.arrets.slice(0, x.index), destination: x.circulation.origine }));
    const L = A.concat(B).sort((x, y) => x.heure - y.heure);
    return o.n ? L.slice(0, o.n) : L;
  };

  /* ---------- arrêts desservis réellement ---------- */
  P.desservis = (c) => c.arrets.filter((a) => !a.supprime);
  P.terminusReel = (c) => {
    if (c.terminusReel) return c.terminusReel;
    const d = P.desservis(c);
    return d.length ? d[d.length - 1].gare : c.terminus;
  };
  P.origineReelle = (c) => {
    if (c.origineReelle) return c.origineReelle;
    const d = P.desservis(c);
    return d.length ? d[0].gare : c.origine;
  };

  /* ---------- statut d'un passage (entrée de ARV.departs / ARV.arrivees) ----------
     renvoie { cle, texte, court, classe } ; classe = statut-* du site (couleurs d'état existantes) */
  P.statut = (x, sens, now = new Date()) => {
    const c = x.circulation,
      a = x.arret;
    const r = Math.max(0, Math.round(P.minutes(x.heureReelle, x.heure)));
    if (c.etat === "supprime") return { cle: "supprime", texte: "Supprimé", court: "Supprimé", classe: "statut-interruption" };
    if (a.supprime && a.substitution === "car") return { cle: "supprime", texte: "Car de substitution", court: "Car", classe: "statut-travaux", car: true };
    if (a.supprime) return { cle: "supprime", texte: "Arrêt supprimé", court: "Supprimé", classe: "statut-interruption" };
    const base = (() => {
      if (sens === "depart" && c.etat === "partiel" && P.terminusReel(c) !== c.terminus)
        return { cle: "partiel", texte: "Terminus " + P.nomGare(P.terminusReel(c)), court: "Modifié", classe: "statut-perturbation" };
      if (sens === "arrivee" && c.etat === "partiel" && P.origineReelle(c) !== c.origine)
        return { cle: "partiel", texte: "Origine " + P.nomGare(P.origineReelle(c)), court: "Modifié", classe: "statut-perturbation" };
      return null;
    })();
    const ret = r > 0 ? { cle: "retard", texte: "Retard " + r + " min", court: "+" + r + " min", classe: "statut-perturbation", retard: r } : null;
    if (base) return Object.assign(base, ret ? { texte: base.texte + " · +" + r + " min", retard: r } : {});
    if (ret) return ret;
    /* le train est-il à quai ? */
    const arr = a.heureArriveeReelle || a.heureArrivee,
      dep = a.heureDepartReelle || a.heureDepart;
    if (sens === "depart" && arr && arr <= now && dep > now) return { cle: "quai", texte: "À quai", court: "À quai", classe: "statut-ok" };
    if (sens === "depart" && dep && dep <= now) return { cle: "parti", texte: "Départ", court: "Départ", classe: "statut-futur" };
    if (sens === "arrivee" && arr && arr <= now) return { cle: "arrive", texte: "Arrivé", court: "Arrivé", classe: "statut-futur" };
    if (sens === "arrivee" && arr && P.minutes(arr, now) <= 3) return { cle: "approche", texte: "À l'approche", court: "Approche", classe: "statut-ok" };
    return { cle: "heure", texte: "À l'heure", court: "À l'heure", classe: "statut-ok" };
  };
  /* voie affichée, en signalant un changement (incident « changement de voie » : arret.voie différente) */
  P.voie = (x) => {
    const prevue = x.arret.voieInitiale || ARV.voie(x.circulation, x.arret.gare);
    const v = x.arret.voie || x.voie || prevue;
    return { voie: v, change: !!(prevue && v && v !== prevue), prevue };
  };
  /* heure prévue + heure réelle si décalée */
  P.heure = (x, { grand = false } = {}) => {
    const r = P.minutes(x.heureReelle, x.heure);
    if (r <= 0 || x.circulation.etat === "supprime" || x.arret.supprime) return `<span class="arv-chiffres">${P.hm(x.heure)}</span>`;
    return `<span class="arv-chiffres text-[color:var(--color-lave)] dark:text-[color:var(--color-lave-vif)]">${P.hm(x.heureReelle)}</span><s class="arv-chiffres ${grand ? "ml-2 text-[0.55em]" : "block text-[0.7em]"} font-bold opacity-55">${P.hm(x.heure)}</s>`;
  };
  /* gares suivantes (départs) ou précédentes (arrivées), arrêts supprimés barrés */
  P.via = (x, max = 0) => {
    const c = x.circulation;
    const bout = x.via[0] && x.via[0] === c.arrets[0] ? P.origineReelle(c) : P.terminusReel(c);
    let L = x.via.filter((a) => a.gare !== x.destination && a.gare !== bout);
    if (max && L.length > max) L = L.slice(0, max);
    return L.map((a) => (a.supprime ? `<s class="opacity-60">${esc(P.nomGare(a.gare))}</s>` : esc(P.nomGare(a.gare))));
  };
  P.libelleJour = (d, now = new Date()) => {
    const j = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const k = Math.round((j(d) - j(now)) / 86400000);
    if (k === 0) return "Aujourd'hui";
    if (k === 1) return "Demain";
    if (k === -1) return "Hier";
    return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  };

  /* ---------- correspondances TCM (bus/tram) à l'arrêt rattaché à la gare ---------- */
  const tcmCache = {};
  P.arretTCM = async (gare) => {
    const g = ARV.gare(gare);
    if (!g.tcm || !window.TCM || !TCM.itineraires) return null;
    if (tcmCache[g.tcm]) return tcmCache[g.tcm];
    return (tcmCache[g.tcm] = (async () => {
      const [I, R] = await Promise.all([TCM.itineraires(), TCM.reseau()]);
      const k = TCM.cleNom(g.tcm);
      let a = I.arrets.find((x) => TCM.cleNom(x.nom) === k || (x.jeu || []).some((j) => TCM.cleNom(j) === k));
      if (!a) {
        const r = TCM.chercherArret(I, g.tcm)[0];
        if (r && r.score >= 80) a = r.arret;
      }
      if (!a) return { nom: g.tcm, arret: null, passages: [], lignes: [] };
      const L = R.lignes;
      const passages = [];
      for (const [lid, li] of Object.entries(I.lignes)) {
        const c = li.chemins.find((ch) => ch.some(([sid]) => sid === a.id));
        if (!c || !L[lid]) continue;
        const k2 = c.findIndex(([sid]) => sid === a.id);
        const fin = c[c.length - 1][1];
        const dir = (j) => (I.arrets.find((x) => x.id === c[j][0]) || {}).nom || "";
        if (li.boucle) passages.push({ lid, s: 0, t: c[k2][1], dir: "Ligne en boucle" });
        else {
          if (k2 < c.length - 1) passages.push({ lid, s: 0, t: c[k2][1], dir: dir(c.length - 1) });
          if (k2 > 0) passages.push({ lid, s: 1, t: fin - c[k2][1], dir: dir(0) });
        }
      }
      passages.sort((x, y) => TCM.triLignes(x.lid, y.lid) || x.s - y.s);
      const lignes = [...new Set([...passages.map((p) => p.lid), ...(a.lignes || [])])].filter((x) => L[x] && TCM.circule(L[x], new Date())).sort(TCM.triLignes);
      return { nom: a.nom, arret: a, passages, lignes, L };
    })().catch(() => null));
  };
  /* prochains passages bus/tram : [{ ligne, dir, heures: [Date] }] */
  P.passagesTCM = async (gare, now = new Date(), n = 2) => {
    const T = await P.arretTCM(gare);
    if (!T || !T.arret) return T;
    const fin = new Date(now.getTime() + 60 * 60000);
    const out = await Promise.all(
      T.passages.map(async (p) => ({ ligne: T.L[p.lid], dir: p.dir, heures: await TCM.passages(T.L[p.lid], p.s, p.t, now, n).catch(() => []) }))
    );
    return Object.assign({}, T, { prochains: out.filter((x) => x.heures.length && x.heures[0] <= fin) });
  };
  P.pictoTCM = (l, t = 32) => (window.TCM && TCM.picto ? TCM.picto(l, t, true) : `<span class="tuile-s bg-tcm-600 px-1.5 py-0.5 text-xs font-black text-white">${esc(l.id)}</span>`);

  /* ---------- correspondances train ↔ train à une gare ---------- */
  P.correspondancesTrain = async (gare, apres, { exclure = null, fenetre = 90, n = 4 } = {}) => {
    const min = ARV.correspondanceMin(gare);
    const depuis = new Date(apres.getTime() + min * 60000);
    const L = await ARV.departs(gare, { depuis, n: 0, jusqua: new Date(apres.getTime() + fenetre * 60000), avecSupprimes: false });
    return L.filter((x) => x.circulation.numero !== exclure && x.heureReelle >= depuis && x.index < x.circulation.arrets.length - 1).slice(0, n);
  };

  /* ---------- position d'une circulation à un instant ---------- */
  /* { etat: 'avant'|'quai'|'route'|'arrive'|'supprime', i, f } : i = index de l'arrêt (quai) ou du segment i→i+1 (route), f = avancement 0..1 */
  P.position = (c, now = new Date()) => {
    if (c.etat === "supprime") return { etat: "supprime" };
    const A = c.arrets;
    const arr = (a) => a.heureArriveeReelle || a.heureArrivee || a.heureDepartReelle || a.heureDepart;
    const dep = (a) => a.heureDepartReelle || a.heureDepart || a.heureArriveeReelle || a.heureArrivee;
    if (now < dep(A[0])) return { etat: "avant", i: 0, dans: P.minutes(dep(A[0]), now) };
    for (let i = 0; i < A.length; i++) {
      if (i > 0 && now >= arr(A[i]) && now < dep(A[i]) && i < A.length - 1) return { etat: "quai", i };
      if (i < A.length - 1 && now >= dep(A[i]) && now < arr(A[i + 1])) {
        const t0 = dep(A[i]),
          t1 = arr(A[i + 1]);
        return { etat: "route", i, f: Math.min(1, Math.max(0, (now - t0) / Math.max(1, t1 - t0))) };
      }
    }
    return { etat: "arrive", i: A.length - 1 };
  };

  /* ---------- horloge ---------- */
  P.horloge = (el, { secondes = false } = {}) => {
    const maj = () => {
      const d = new Date();
      el.innerHTML = secondes
        ? `${P.hm(d)}<span class="arv-secondes">${String(d.getSeconds()).padStart(2, "0")}</span>`
        : P.hm(d);
    };
    maj();
    return setInterval(maj, 1000);
  };
})();
