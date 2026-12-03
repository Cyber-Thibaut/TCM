/* Moteur du calculateur d'itinéraire : bus et tram à la fréquence, trains Arverne en horaires réels.
   Recherche « au plus tôt » dépendante du temps (Dijkstra sur les heures d'arrivée) :
   - bus/tram : attente moyenne = moitié de l'intervalle en vigueur à l'heure où l'on monte ;
   - trains : on balaie les départs réels de la gare (connexions triées, façon CSA), avec le temps de
     correspondance train↔train de la gare (ARV.correspondanceMin) et le retard / les suppressions connus ;
   - marche : liaison gare Arverne ↔ arrêt TCM de correspondance (champ « tcm » de data/arverne/gares.json).
   Aucune dépendance au DOM : utilisable dans le navigateur (TCM.MoteurItineraire) et dans Node pour les tests. */
(function (racine) {
  "use strict";
  const CORRESPONDANCE_BUS = 4; // minutes pour changer de quai ou de trottoir
  const PENALITE_MOINS_CORR = 12; // minutes « fictives » par correspondance quand on veut en faire moins
  const plus = (d, min) => new Date(d.getTime() + min * 60000);
  const ecart = (a, b) => (a - b) / 60000;

  /**
   * @param {object} o
   *   I       graphe TCM.itineraires() (arrets, lignes)
   *   freq    (ligne, date) => intervalle en minutes, ou null si la ligne ne roule pas
   *   gares   { idNoeud: { nom, cle, tcm: idArretTcm|null, correspondance: min, marche: min } }
   *   trains  circulations ARV converties (arrets[].gare, heureDepartReelle…), déjà étendues aux jours utiles
   *   idGare  (nomGare) => idNoeud
   */
  function MoteurItineraire(o) {
    const { I, freq, gares = {}, trains = [], idGare } = o;
    /* ARV.desservi (fil incidents) tient compte des trains supprimés et des terminus/origines partiels */
    const desservi = o.desservi || ((c, a) => c.etat !== "supprime" && !a.supprime);

    /* bus / tram : pour chaque arrêt, les positions sur les lignes */
    const desserte = {};
    for (const [id, li] of Object.entries(I.lignes))
      li.chemins.forEach((c, ci) =>
        c.forEach((n, pos) => {
          if (li.boucle && pos === c.length - 1) return; // le dernier point d'une boucle est le premier
          (desserte[n[0]] = desserte[n[0]] || []).push({ ligne: id, ci, pos });
        })
      );
    const trajetsBus = (stop) => {
      const out = [];
      for (const d of desserte[stop] || []) {
        const li = I.lignes[d.ligne];
        const c = li.chemins[d.ci];
        const t0 = c[d.pos][1];
        if (li.boucle) {
          const tour = c[c.length - 1][1];
          for (let k = 1; k < c.length - 1; k++) {
            const j = (d.pos + k) % (c.length - 1);
            out.push({ ligne: d.ligne, ci: d.ci, de: d.pos, a: j, vers: c[j][0], duree: c[j][1] - t0 + (j <= d.pos ? tour : 0), sens: 1 });
          }
        } else
          c.forEach((n, j) => {
            if (j !== d.pos) out.push({ ligne: d.ligne, ci: d.ci, de: d.pos, a: j, vers: n[0], duree: Math.abs(n[1] - t0), sens: j > d.pos ? 1 : -1 });
          });
      }
      return out;
    };
    const cacheBus = {};
    const directsBus = (s) => (cacheBus[s] = cacheBus[s] || trajetsBus(s));

    /* trains : départs de chaque gare, triés par heure réelle */
    const departs = {};
    /* une gare intermédiaire peut n'avoir qu'une des deux heures (tronçons du jeu) : on prend l'autre */
    const hDep = (a) => a.heureDepartReelle || a.heureDepart || a.heureArriveeReelle || a.heureArrivee;
    const hArr = (a) => a.heureArriveeReelle || a.heureArrivee || a.heureDepartReelle || a.heureDepart;
    for (const c of trains) {
      if (c.etat === "supprime") continue;
      c.arrets.forEach((a, i) => {
        if (!desservi(c, a) || !hDep(a) || i === c.arrets.length - 1) return;
        const g = idGare(a.gare);
        if (!g) return;
        (departs[g] = departs[g] || []).push({ c, i, h: hDep(a) });
      });
    }
    for (const k in departs) departs[k].sort((x, y) => x.h - y.h);

    /* liaisons à pied gare ↔ arrêt TCM */
    const marche = {};
    for (const [g, v] of Object.entries(gares)) {
      if (!v.tcm) continue;
      const m = v.marche || 5;
      (marche[g] = marche[g] || []).push({ vers: v.tcm, duree: m });
      (marche[v.tcm] = marche[v.tcm] || []).push({ vers: g, duree: m });
    }

    /* recherche au plus tôt depuis « depart » à la date d */
    function chercher(depart, arrivee, d, opts = {}) {
      const interdites = opts.interdites || new Set();
      const sansTrain = !!opts.sansTrain;
      const L = { [depart]: { cout: 0, t: d, corr: -1, prec: null } };
      const faits = new Set();
      const ouverts = new Set([depart]);
      const relacher = (u, lu, vers, t, etape, estCorr) => {
        const pen = estCorr && opts.moinsCorr ? PENALITE_MOINS_CORR : 0;
        const cout = ecart(t, d) + (lu.pen || 0) + pen;
        const v = L[vers];
        if (v && !(cout < v.cout - 1e-9)) return;
        L[vers] = { cout, t, pen: (lu.pen || 0) + pen, corr: lu.corr + (estCorr || !lu.prec ? 1 : 0), prec: Object.assign(etape, { depuis: u, vers }) };
        if (!faits.has(vers)) ouverts.add(vers);
      };
      for (;;) {
        let u = null;
        for (const k of ouverts) if (u === null || L[k].cout < L[u].cout) u = k;
        if (u === null || u === arrivee) break;
        ouverts.delete(u);
        faits.add(u);
        const lu = L[u];
        const pm = lu.prec && lu.prec.mode;
        if (opts.limite && lu.t > opts.limite) continue;
        /* bus et tram */
        if (!gares[u])
          for (const tr of directsBus(u)) {
            if (interdites.has(tr.ligne) || (lu.prec && lu.prec.ligne === tr.ligne)) continue;
            const changement = pm === "bus" ? CORRESPONDANCE_BUS : 0;
            const monte = plus(lu.t, changement);
            const f = freq(tr.ligne, monte);
            if (!f) continue;
            const attente = f / 2;
            const t = plus(monte, attente + tr.duree);
            relacher(u, lu, tr.vers, t, Object.assign({ mode: "bus", attente, changement, debut: plus(monte, attente), fin: t, intervalle: f }, tr), !!lu.prec && pm !== "marche");
          }
        /* à pied entre une gare et son arrêt TCM */
        if (pm !== "marche")
          for (const m of marche[u] || []) {
            if (sansTrain) continue;
            relacher(u, lu, m.vers, plus(lu.t, m.duree), { mode: "marche", duree: m.duree, debut: lu.t, fin: plus(lu.t, m.duree) }, false);
          }
        /* trains */
        if (gares[u] && !sansTrain) {
          const corr = pm === "train" ? gares[u].correspondance || 6 : 0;
          const pret = plus(lu.t, corr);
          const vus = new Set();
          for (const dp of departs[u] || []) {
            if (dp.h < pret) continue;
            if (opts.limite && dp.h > opts.limite) break;
            if (ecart(dp.h, pret) > 18 * 60) break;
            if (vus.has(dp.c.id) || interdites.has("train:" + dp.c.numero)) continue;
            if (lu.prec && lu.prec.circulation === dp.c) continue;
            vus.add(dp.c.id);
            for (let j = dp.i + 1; j < dp.c.arrets.length; j++) {
              const a = dp.c.arrets[j];
              if (!desservi(dp.c, a) || !hArr(a)) continue;
              const g = idGare(a.gare);
              if (!g) continue;
              relacher(
                u,
                lu,
                g,
                hArr(a),
                { mode: "train", circulation: dp.c, de: dp.i, a: j, debut: dp.h, fin: hArr(a), attente: ecart(dp.h, lu.t), changement: corr },
                !!lu.prec && pm !== "marche"
              );
            }
          }
        }
      }
      if (!L[arrivee] || depart === arrivee) return null;
      const etapes = [];
      for (let k = arrivee; L[k].prec; k = L[k].prec.depuis) etapes.unshift(L[k].prec);
      return recaler({ etapes, d, cout: L[arrivee].cout });
    }

    /* Quand le trajet comporte un train, on ne fait pas attendre en gare : les étapes qui précèdent
       le premier train sont recalées pour arriver juste à temps (plus tard dans la journée). */
    function recaler(r) {
      const k = r.etapes.findIndex((e) => e.mode === "train");
      if (k > 0) {
        let fin = r.etapes[k].debut;
        for (let i = k - 1; i >= 0; i--) {
          const e = r.etapes[i];
          const duree = ecart(e.fin, e.debut);
          e.fin = fin;
          e.debut = plus(fin, -duree);
          fin = e.mode === "bus" ? plus(e.debut, -(e.attente + e.changement)) : e.debut;
        }
        r.depart = fin;
        r.etapes[k].attente = 0;
      } else if (k === 0) {
        r.depart = r.etapes[0].debut;
        r.etapes[0].attente = 0;
      } else {
        const e0 = r.etapes[0];
        r.depart = e0.mode === "bus" ? plus(e0.debut, -(e0.attente + e0.changement)) : e0.debut;
      }
      r.arrivee = r.etapes[r.etapes.length - 1].fin;
      r.temps = ecart(r.arrivee, r.depart);
      r.trains = r.etapes.filter((e) => e.mode === "train");
      r.correspondances = r.etapes.filter((e) => e.mode !== "marche").length - 1;
      return r;
    }

    const signature = (r) => r.etapes.map((e) => (e.mode === "train" ? "T" + e.circulation.id : e.mode === "bus" ? e.ligne : "~") + ":" + e.depuis + ">" + e.vers).join("|");

    /* plusieurs propositions : le plus tôt, les trains suivants, des variantes sans une ligne, sans train… */
    function alternatives(depart, arrivee, d, opts = {}) {
      const res = [];
      const ajouter = (r) => r && !res.some((x) => signature(x) === signature(r)) && res.push(r);
      const base = chercher(depart, arrivee, d, opts);
      if (!base) return [];
      ajouter(base);
      /* trains suivants : on repart juste après le départ de la proposition précédente */
      if (base.trains.length) {
        let r = base;
        for (let n = 0; n < 3 && r; n++) {
          r = chercher(depart, arrivee, plus(r.depart, 1), opts);
          if (!r || !r.trains.length || ecart(r.depart, d) > 12 * 60 || r.temps > base.temps * 1.5 + 60) break;
          ajouter(r);
        }
      }
      /* sans chacune des lignes de bus utilisées */
      for (const e of base.etapes)
        if (e.mode === "bus") {
          const r = chercher(depart, arrivee, d, Object.assign({}, opts, { interdites: new Set([...(opts.interdites || []), e.ligne]) }));
          if (r && r.temps <= base.temps * 1.6 + 10) ajouter(r);
        }
      /* tout en bus et tram, pour comparer */
      if (base.trains.length && !opts.sansTrain) {
        const r = chercher(depart, arrivee, d, Object.assign({}, opts, { sansTrain: true }));
        if (r && r.temps <= base.temps * 2.5 + 15) ajouter(r);
      }
      ajouter(chercher(depart, arrivee, d, Object.assign({}, opts, { moinsCorr: !opts.moinsCorr })));
      res.sort((x, y) => x.depart - y.depart || x.arrivee - y.arrivee);
      /* on retire les propositions « dominées » : partir plus tôt pour arriver plus tard */
      const domine = (s, r) =>
        s.depart >= r.depart && s.arrivee <= r.arrivee && s.correspondances <= r.correspondances && (s.depart > r.depart || s.arrivee < r.arrivee || s.correspondances < r.correspondances);
      const garde = res.filter((r) => !res.some((s) => s !== r && domine(s, r)));
      return garde.slice(0, 5);
    }

    return { chercher, alternatives, signature };
  }
  MoteurItineraire.CORRESPONDANCE_BUS = CORRESPONDANCE_BUS;

  if (racine.TCM) racine.TCM.MoteurItineraire = MoteurItineraire;
  if (typeof module !== "undefined") module.exports = MoteurItineraire;
})(typeof window !== "undefined" ? window : globalThis);
