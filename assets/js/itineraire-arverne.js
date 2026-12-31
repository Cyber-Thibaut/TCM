/* Calculateur d'itinéraire : assemblage des données (réseau TCM, trains Arverne, fréquences en direct)
   autour du moteur (itineraire-moteur.js). À charger après site.js, arverne.js et itineraire-moteur.js.
   TCM.environnementItineraire() → { I, R, messages, D, gares, moteur(date), freq, source… } */
(function () {
  "use strict";
  const TCM = (window.TCM = window.TCM || {});
  const plus = (d, min) => new Date(d.getTime() + min * 60000);
  const PREFIXE = "arverne-";

  /* ---------- fréquences en direct (Transport Manager, via /api/tm) ---------- */
  const MOMENT_TM = { creuse: "creux", pointe: "pointe", soir: "soir", nuit: "nocturne" };
  let directP = null;
  TCM.frequencesDirect = () =>
    (directP =
      directP ||
      fetch("/api/tm?p=lignes&limit=200", { cache: "no-cache" })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((j) => {
          const liste = Array.isArray(j) ? j : j.data || j.lignes || j.items || j.resultats || [];
          const out = {};
          for (const l of liste) {
            const num = String(l.numero ?? l.code ?? l.id ?? "").trim();
            if (!num) continue;
            const per = {};
            for (const jour of ["semaine", "samedi", "dimanche"])
              for (const m of Object.values(MOMENT_TM)) {
                const k = jour + "_" + m;
                const v = l[k] || (l.periodes && l.periodes[k]) || (l.frequences && l.frequences[k]);
                if (v && typeof v === "object") per[k] = { exploitee: v.exploitee !== false, intervalle: +v.intervalle_minutes || null };
              }
            if (Object.keys(per).length) out[num.toUpperCase()] = per;
          }
          return Object.keys(out).length ? out : null;
        })
        .catch(() => null));

  /* ---------- trains sur la fenêtre utile ---------- */
  /* Le flux couvre aujourd'hui (jour 0) et demain (jour 1). Au-delà, on reprend la grille du jour 0
     décalée à la date voulue, marquée « horaires théoriques ». */
  const decaler = (c, jours) => {
    const m = jours * 1440;
    const d = (x) => (x ? plus(x, m) : null);
    return Object.assign({}, c, {
      id: c.numero + "-t" + jours,
      jour: jours,
      theorique: true,
      etat: "prevu",
      retard: null,
      message: null,
      heureDepart: d(c.heureDepart),
      heureArrivee: d(c.heureArrivee),
      arrets: c.arrets.map((a) =>
        Object.assign({}, a, {
          supprime: false,
          retard: undefined,
          heureArrivee: d(a.heureArrivee),
          heureDepart: d(a.heureDepart),
          heureArriveeReelle: d(a.heureArrivee),
          heureDepartReelle: d(a.heureDepart),
        })
      ),
    });
  };
  function trainsAutour(D, date) {
    if (!D || !D.circulations.length) return { trains: [], theorique: false };
    const base = D.date ? new Date(D.date + "T00:00:00") : new Date();
    base.setHours(0, 0, 0, 0);
    const k = Math.floor((new Date(date).setHours(0, 0, 0, 0) - base) / 86400000);
    const parJour = {};
    for (const c of D.circulations) (parJour[c.jour || 0] = parJour[c.jour || 0] || []).push(c);
    const modele = parJour[0] || parJour[Object.keys(parJour)[0]];
    const trains = [];
    let theorique = false;
    for (let n = k - 1; n <= k + 1; n++) {
      if (parJour[n]) trains.push(...parJour[n]);
      else {
        /* jour théorique : seuls les trains qui roulent ce jour de la semaine (champ « jours » L M M J V S D, quand il existe) */
        const dow = (new Date(base.getTime() + n * 86400000).getDay() + 6) % 7;
        trains.push(...modele.filter((c) => !c.jours || String(c.jours)[dow] !== "-").map((c) => decaler(c, n - (c.jour || 0))));
        if (n === k) theorique = true;
      }
    }
    return { trains, theorique };
  }
  TCM.trainsAutour = trainsAutour; /* utilisé aussi par la réservation de billets (arverne-reservation.js) */

  /* ---------- environnement complet ---------- */
  let envP = null;
  TCM.environnementItineraire = () =>
    (envP =
      envP ||
      (async () => {
        const [I, R, ms, direct] = await Promise.all([TCM.itineraires(), TCM.reseau(), TCM.messages().catch(() => []), TCM.frequencesDirect()]);
        let D = null;
        if (window.ARV) D = await ARV.donnees().catch(() => null);

        /* gares Arverne ajoutées au graphe comme des arrêts, reliées à pied à leur arrêt TCM */
        const gares = {};
        const parCle = {};
        if (D && D.circulations.length && !I._arverne) {
          const parNom = {};
          for (const a of I.arrets) if (!a.partage) parNom[TCM.cleNom(a.nom)] = a;
          for (const nom of await ARV.gares()) {
            const g = ARV.gare(nom);
            const id = PREFIXE + TCM.cleNom(g.nom || nom).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
            const tcm = g.tcm ? parNom[TCM.cleNom(g.tcm)] : null;
            const corr = ARV.correspondanceMin(nom);
            gares[id] = { nom: g.nom || nom, cle: g.cle || nom, siege: !!g.siege, code: g.code || "", ville: g.ville || "", tcm: tcm ? tcm.id : null, correspondance: corr, marche: corr };
            parCle[TCM.cleNom(g.cle || nom)] = id;
            I.arrets.push({
              id,
              cle: id,
              nom: g.nom || nom,
              jeu: [g.ville && g.ville !== (g.nom || nom) ? "Gare de " + g.ville : "", g.code, "Gare " + (g.nom || nom)].filter(Boolean),
              lignes: [],
              partage: false,
              arverne: { code: g.code || "", ville: g.ville || "", tcm: tcm ? tcm.nom : null, siege: !!g.siege },
            });
            if (tcm) tcm.gareArverne = id;
          }
          I.arrets.sort((x, y) => x.nom.localeCompare(y.nom, "fr"));
          I._arverne = { gares, parCle };
        } else if (I._arverne) Object.assign(gares, I._arverne.gares), Object.assign(parCle, I._arverne.parCle);
        const idGare = (nom) => parCle[TCM.cleNom(ARV.gare(nom).cle || nom)] || null;

        /* fréquence d'une ligne à une date : en direct (TM) près d'aujourd'hui, sinon reseau.json */
        const periodes = {};
        const preparer = async (d) => {
          for (let n = -1; n <= 2; n++) {
            const j = plus(d, n * 1440);
            const k = TCM.iso(j);
            if (!periodes[k]) periodes[k] = await TCM.periodeDu(j);
          }
        };
        const coupees = (d) =>
          new Set(
            Object.keys(R.lignes).filter((id) =>
              ms.some(
                (m) =>
                  m.type === "interruption" &&
                  (m.lignes.includes(id) || m.lignes.includes(R.lignes[id].code)) &&
                  (!m.debut || TCM.date(m.debut) <= d) &&
                  (!m.fin || TCM.date(m.fin) >= d)
              )
            )
          );
        let coupe = new Set();
        let sansDirect = false;
        const directUtile = (d) => !sansDirect && direct && Math.abs(d - Date.now()) < 7 * 86400000;
        const freq = (id, d) => {
          const l = R.lignes[id];
          if (!l || coupe.has(id)) return null;
          if (l.statut && l.statut.etat === "ouverture" && TCM.date(l.statut.date) > d) return null;
          if (l.statut && l.statut.etat === "fermee") return null;
          const per = periodes[TCM.iso(d)];
          if (!per) return null;
          const moment = TCM.momentDu(d, per.jour);
          if (directUtile(d)) {
            const v = (direct[String(l.id).toUpperCase()] || direct[String(l.code || "").toUpperCase()] || {})[per.jour + "_" + MOMENT_TM[moment]];
            /* intervalle en direct seulement s'il est exploitable ; ligne non exploitée = ne roule pas */
            if (v && v.exploitee && v.intervalle > 0) return v.intervalle;
            if (v && !v.exploitee) return null;
          }
          return l.frequences?.[per.vacances ? "vacances" : "scolaire"]?.[per.jour]?.[moment] || null;
        };

        const env = {
          I,
          R,
          messages: ms,
          D,
          gares,
          idGare,
          freq,
          direct: !!direct,
          directUtile,
          periodes,
          async contexte(d) {
            await preparer(d);
            const per = periodes[TCM.iso(d)];
            return { per, moment: TCM.momentDu(d, per.jour) };
          },
          /* exemples tirés des données (aucun nom de gare écrit en dur) :
             direct (siège → terminus), busTrain (arrêt TCM du siège → terminus), trainTrain (deux axes avec
             correspondance au siège), trainBus (terminus → arrêt TCM le plus desservi), relie (autre gare reliée au TCM) */
          exemplesTrain() {
            const out = {};
            if (!env.D || !env.D.circulations.length) return out;
            const C = env.D.circulations.filter((c) => (c.jour || 0) === 0 && c.etat !== "supprime");
            const siege = Object.keys(gares).find((k) => gares[k].siege) || Object.keys(gares)[0];
            const hDep = (c, k) => c.arrets[k].heureDepart;
            const idx = (c, g) => c.arrets.findIndex((a) => idGare(a.gare) === g);
            const rang = { express: 0, regio: 1, navette: 2 };
            const partants = C.filter((c) => idx(c, siege) === 0).sort((x, y) => (rang[x.gamme] ?? 3) - (rang[y.gamme] ?? 3) || x.heureDepart - y.heureDepart);
            const c0 = partants[0];
            if (c0) {
              out.direct = { de: siege, a: idGare(c0.terminus), heure: plus(c0.heureDepart, -30), circulation: c0 };
              if (gares[siege].tcm) out.busTrain = { de: gares[siege].tcm, a: idGare(c0.terminus), heure: plus(c0.heureDepart, -60), circulation: c0 };
            }
            let best = null;
            for (const c1 of C) {
              const i = idx(c1, siege);
              if (i <= 0 || i !== c1.arrets.length - 1) continue;
              const t1 = c1.arrets[i].heureArrivee;
              for (const c2 of partants) {
                if (c2.axe === c1.axe || idGare(c2.terminus) === idGare(c1.origine)) continue;
                const w = (hDep(c2, 0) - t1) / 60000;
                if (w >= gares[siege].correspondance && (!best || w < best.w)) best = { w, c1, c2 };
              }
            }
            if (best) out.trainTrain = { de: idGare(best.c1.origine), a: idGare(best.c2.terminus), heure: plus(best.c1.heureDepart, -15), attendu: [best.c1, best.c2] };
            const arrivant = C.find((c) => idx(c, siege) === c.arrets.length - 1 && c.arrets.length > 2);
            const pivot = I.arrets.filter((x) => !x.arverne && !x.partage && x.id !== gares[siege].tcm).sort((x, y) => y.lignes.length - x.lignes.length)[0];
            if (arrivant && pivot && gares[siege].tcm) out.trainBus = { de: idGare(arrivant.origine), a: pivot.id, heure: plus(arrivant.heureDepart, -15), circulation: arrivant };
            const autre = Object.keys(gares).find((k) => k !== siege && gares[k].tcm);
            if (autre) {
              const c = C.find((x) => idx(x, autre) >= 0 && idx(x, autre) < x.arrets.length - 1);
              if (c) out.relie = { de: gares[autre].tcm, a: idGare(c.terminus), heure: plus(c.arrets[idx(c, autre)].heureDepart, -40), circulation: c };
            }
            return out;
          },
          /* après un incident publié ou simulé : relire le flux, le graphe des gares ne change pas */
          async recharger() {
            if (window.ARV) env.D = await ARV.donnees({ recharger: true }).catch(() => env.D);
            return env;
          },
          /* opts.sansDirect : fréquences de reseau.json seulement (repli si le direct ne donne aucun trajet) */
          async moteur(d, opts = {}) {
            sansDirect = !!opts.sansDirect;
            await preparer(d);
            coupe = coupees(d);
            const { trains, theorique } = trainsAutour(env.D, d);
            const M = TCM.MoteurItineraire({ I, freq, gares, trains, idGare, desservi: window.ARV && ARV.desservi });
            M.theorique = theorique;
            return M;
          },
        };
        return env;
      })());

  /* résumé texte d'un trajet (tests, partage) */
  TCM.resumeTexte = (r, env) => {
    const hm = (d) => String(d.getHours()).padStart(2, "0") + "h" + String(d.getMinutes()).padStart(2, "0");
    const nom = (id) => (env.I.arrets.find((a) => a.id === id) || {}).nom || id;
    const morceaux = r.etapes.map((e) =>
      e.mode === "train"
        ? `${ARV.libelle(e.circulation)} ${nom(e.depuis)} ${hm(e.debut)} → ${nom(e.vers)} ${hm(e.fin)}`
        : e.mode === "bus"
          ? `${e.ligne} ${nom(e.depuis)} → ${nom(e.vers)}`
          : `à pied ${nom(e.depuis)} → ${nom(e.vers)} (${e.duree} min)`
    );
    return `${hm(r.depart)} → ${hm(r.arrivee)} (${Math.round(r.temps)} min, ${r.correspondances} corr.) : ${morceaux.join(" | ")}`;
  };
})();
