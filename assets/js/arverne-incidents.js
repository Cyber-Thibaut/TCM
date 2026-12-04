/* Arverne — incidents : moteur d'application et simulateur (voir docs/arverne/INCIDENTS.md).
   À charger après assets/js/arverne.js. Fournit :
   - ARV.appliquerIncidents(circulations, incidents) : appelé par ARV.donnees(), applique les incidents publiés
     (data/arverne/incidents.json) et ceux du simulateur (stockés dans ce navigateur) ;
   - ARV.incidents() : incidents publiés + simulés, avec leur statut (en_cours, a_venir, termine) ;
   - ARV.simulation : lecture, ajout, retrait des incidents simulés, scénarios réalistes et générateur.
   Un changement dans le simulateur (même dans un autre onglet) déclenche l'événement « arverne:incidents » sur window. */
(function () {
  "use strict";
  const ARV = (window.ARV = window.ARV || {});
  const CLE_SIM = "arv-simulation";

  /* ---------- référentiels ---------- */
  ARV.CAUSES = {
    materiel: { nom: "Panne de matériel", icone: "fa-screwdriver-wrench" },
    meteo: { nom: "Intempéries", icone: "fa-cloud-showers-heavy" },
    travaux: { nom: "Travaux", icone: "fa-person-digging" },
    social: { nom: "Mouvement social", icone: "fa-people-group" },
    securite: { nom: "Sûreté", icone: "fa-shield-halved" },
    infrastructure: { nom: "Incident d'infrastructure", icone: "fa-traffic-light" },
    accident: { nom: "Accident", icone: "fa-triangle-exclamation" },
    voyageur: { nom: "Assistance à un voyageur", icone: "fa-kit-medical" },
    exploitation: { nom: "Exploitation", icone: "fa-shuffle" },
    information: { nom: "Information", icone: "fa-circle-info" },
  };
  /* mêmes clés et mêmes classes de statut que l'info trafic TCM (TCM.TYPES) */
  ARV.GRAVITES = {
    interruption: { nom: "Interruption", classe: "statut-interruption", icone: "fa-circle-xmark", rang: 4 },
    perturbation: { nom: "Perturbation", classe: "statut-perturbation", icone: "fa-triangle-exclamation", rang: 3 },
    travaux: { nom: "Travaux", classe: "statut-travaux", icone: "fa-person-digging", rang: 2 },
    information: { nom: "Information", classe: "statut-info", icone: "fa-circle-info", rang: 1 },
  };
  ARV.ETATS = {
    prevu: { nom: "À l'heure", classe: "statut-ok" },
    retard: { nom: "Retardé", classe: "statut-perturbation" },
    partiel: { nom: "Parcours modifié", classe: "statut-travaux" },
    supprime: { nom: "Supprimé", classe: "statut-interruption" },
  };

  /* ---------- outils ---------- */
  const cle = (s) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[\s\-–—']+/g, " ")
      .trim();
  const memeGare = (a, b) => cle(a) === cle(b);
  const plus = (d, min) => new Date(d.getTime() + min * 60000);
  const minEntre = (a, b) => Math.round((b - a) / 60000);
  const t = (a) => a.heureDepart || a.heureArrivee;
  const tA = (a) => a.heureArrivee || a.heureDepart;
  /* hachage stable (choix déterministes : la même grève supprime les mêmes trains sur toutes les pages) */
  const hache = (s) => {
    let h = 2166136261;
    for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return (h >>> 0) / 4294967296;
  };
  ARV.dateIncident = (v, fin) => {
    if (!v) return fin ? new Date(8640000000000000) : new Date(0);
    if (v instanceof Date) return v;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(v + (fin ? "T23:59:59" : "T00:00:00"));
    const d = new Date(v);
    return isNaN(d) ? new Date(0) : d;
  };
  const isoLocal = (d) => {
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  ARV.isoLocal = isoLocal;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const nomGare = (g) => (ARV.gare ? ARV.gare(g).nom || g : g);
  /* « l'Express 1101 », « le Régio 2301 », « la Navette 3701 » ; du / au selon la préposition */
  const art = (c, p = "le") => {
    const l = ARV.libelle(c);
    const fem = c.gamme === "navette",
      voy = /^[aeéiou]/i.test(l);
    if (voy) return (p === "du" ? "de l'" : p === "au" ? "à l'" : "l'") + l;
    return (p === "du" ? (fem ? "de la " : "du ") : p === "au" ? (fem ? "à la " : "au ") : fem ? "la " : "le ") + l;
  };
  const Maj = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const suiteDe = (x) => "à la suite " + (/^une? /.test(x) ? "d'" + x : "de " + x);

  /* ---------- statut d'un incident ---------- */
  ARV.statutIncident = (inc, maintenant = new Date()) => {
    const d = ARV.dateIncident(inc.debut),
      f = ARV.dateIncident(inc.fin, true);
    return maintenant < d ? "a_venir" : maintenant > f ? "termine" : "en_cours";
  };

  /* ---------- ciblage : une circulation est-elle visée par un effet ? ---------- */
  function vise(c, e, inc) {
    if (e.trains && e.trains.length && !e.trains.some((n) => String(n) === c.numero || String(n) === c.id)) return false;
    const axes = e.axes || (e.trains && e.trains.length ? null : inc.axes);
    if (axes && axes.length && !axes.includes(c.axe)) return false;
    if (e.gammes && e.gammes.length && !e.gammes.includes(c.gamme)) return false;
    if (e.sens && c.sens !== e.sens) return false;
    if (e.gare && !c.arrets.some((a) => memeGare(a.gare, e.gare))) return false;
    if (e.proportion != null && e.proportion < 1 && hache(inc.id + "|" + c.id) >= e.proportion) return false;
    /* un train désigné par son id (numéro-jour) est visé quoi qu'il arrive ; sinon il doit rouler pendant
       l'incident (ou pendant la plage propre de l'effet) */
    if (e.trains && e.trains.length && e.trains.includes(c.id)) return true;
    const d = ARV.dateIncident(e.debut || inc.debut),
      f = ARV.dateIncident(e.fin || inc.fin, true);
    const cd = c.heureDepart || t(c.arrets[0]),
      cf = c.heureArrivee || tA(c.arrets[c.arrets.length - 1]);
    if (!cd || !cf) return true;
    return cd <= f && cf >= d;
  }

  /* bornes d'un tronçon dans l'ordre de parcours du train : [i, j] avec i < j, ou null */
  function troncon(c, entre) {
    if (!entre || entre.length < 2) return null;
    const i = c.arrets.findIndex((a) => memeGare(a.gare, entre[0]));
    const j = c.arrets.findIndex((a) => memeGare(a.gare, entre[1]));
    if (i < 0 || j < 0) return null;
    return [Math.min(i, j), Math.max(i, j)];
  }

  /* ---------- application ---------- */
  /* Chaque circulation reçoit : etat, retard, message, messages [{incident, cause, texte}], incidents [id],
     cause, origineReelle, terminusReel ; chaque arrêt : retard (minutes), supprime, voie / voieInitiale, substitution. */
  function appliquerUne(c, effets) {
    const n = c.arrets.length;
    const supp = new Array(n).fill(false);
    const extra = new Array(n).fill(0);
    const msgs = [];
    const base = c.retard || 0;
    let supprime = false,
      origine = 0,
      terminus = n - 1;
    const dire = (inc, texte) => msgs.push({ incident: inc.id, cause: inc.cause, texte, simulation: !!inc.simulation });
    const cause = (inc) => ((ARV.CAUSES[inc.cause] || ARV.CAUSES.information).nom || "").toLowerCase();
    const idx = (g) => c.arrets.findIndex((a) => memeGare(a.gare, g));

    for (const { e, inc } of effets) {
      switch (e.type) {
        case "suppression": {
          const g = e.gare ? idx(e.gare) : -1;
          if (g > 0 && g < n - 1) {
            /* supprimé à partir d'une gare = terminus partiel */
            terminus = Math.min(terminus, g);
            dire(inc, e.message || `Terminus ${nomGare(c.arrets[g].gare)} (${cause(inc)})`);
          } else {
            supprime = true;
            dire(inc, e.message || `Train supprimé (${cause(inc)})`);
          }
          break;
        }
        case "terminus": {
          const g = idx(e.gare);
          if (g < 0 || g >= terminus) break;
          terminus = g;
          dire(inc, e.message || `Terminus ${nomGare(c.arrets[g].gare)} au lieu de ${nomGare(c.arrets[n - 1].gare)} (${cause(inc)})`);
          break;
        }
        case "origine": {
          const g = idx(e.gare);
          if (g <= origine) break;
          origine = g;
          dire(inc, e.message || `Origine reportée à ${nomGare(c.arrets[g].gare)} (${cause(inc)})`);
          break;
        }
        case "arret_supprime": {
          const gs = (e.gares || [e.gare]).map(idx).filter((i) => i >= 0);
          if (!gs.length) break;
          gs.forEach((i) => (supp[i] = true));
          dire(inc, e.message || `Ne dessert pas ${gs.map((i) => nomGare(c.arrets[i].gare)).join(", ")} (${cause(inc)})`);
          break;
        }
        case "retard": {
          const m = Math.max(0, Math.round(e.minutes || 0));
          if (!m) break;
          const g = e.gare ? Math.max(0, idx(e.gare)) : 0;
          for (let i = g; i < n; i++) extra[i] += m;
          dire(inc, e.message || `Retard estimé de ${m} min${e.gare && g > 0 ? " à partir de " + nomGare(c.arrets[g].gare) : ""} (${cause(inc)})`);
          break;
        }
        case "voie": {
          const g = idx(e.gare);
          if (g < 0 || !e.voie) break;
          const a = c.arrets[g];
          const avant = a.voie || (ARV.voie ? ARV.voie(c, a.gare) : "");
          if (String(avant) === String(e.voie)) break;
          a.voieInitiale = avant;
          a.voie = String(e.voie);
          dire(inc, e.message || `${nomGare(a.gare)} : voie ${e.voie}${avant ? " au lieu de " + avant : ""}`);
          break;
        }
        case "axe": {
          const tr = troncon(c, e.entre);
          if (e.entre && !tr) break;
          const [i, j] = tr || [0, n - 1];
          const lib = tr ? `entre ${nomGare(c.arrets[i].gare)} et ${nomGare(c.arrets[j].gare)}` : "sur la ligne";
          if ((e.mode || "suppression") === "suppression") {
            if (!tr || (i === 0 && j === n - 1)) {
              supprime = true;
              dire(inc, e.message || `Train supprimé, circulation interrompue ${lib} (${cause(inc)})`);
            } else if (i === 0) {
              origine = Math.max(origine, j);
              for (let k = 0; k < j; k++) if (e.substitution) c.arrets[k].substitution = "car";
              dire(inc, e.message || `Origine reportée à ${nomGare(c.arrets[j].gare)}${e.substitution ? ", car de substitution depuis " + nomGare(c.arrets[0].gare) : ""} (${cause(inc)})`);
            } else {
              terminus = Math.min(terminus, i);
              for (let k = i + 1; k <= j; k++) if (e.substitution) c.arrets[k].substitution = "car";
              dire(inc, e.message || `Terminus ${nomGare(c.arrets[i].gare)}${e.substitution ? ", car de substitution jusqu'à " + nomGare(c.arrets[j].gare) : ""} (${cause(inc)})`);
            }
          } else {
            const m = Math.max(0, Math.round(e.minutes || 10));
            for (let k = Math.min(i + 1, n - 1); k < n; k++) extra[k] += m;
            dire(inc, e.message || `Marche ralentie ${lib} : retard estimé de ${m} min (${cause(inc)})`);
          }
          break;
        }
      }
    }

    /* écriture du résultat */
    for (let i = 0; i < n; i++) {
      const a = c.arrets[i];
      const hors = supprime || i < origine || i > terminus || supp[i];
      if (hors) a.supprime = true;
      if (msgs.length) a.retard = base + extra[i];
    }
    const servis = c.arrets.filter((a) => !a.supprime);
    c.incidents = [...new Set(msgs.map((m) => m.incident))];
    c.messages = msgs;
    c.message = msgs.map((m) => m.texte).join(" · ") || c.message || null;
    const premier = msgs[0] && ARV.incidentParId[msgs[0].incident];
    c.cause = premier ? (ARV.CAUSES[premier.cause] || ARV.CAUSES.information).nom : null;
    c.simulation = msgs.some((m) => m.simulation);
    if (supprime || servis.length < 2) {
      c.etat = "supprime";
      c.arrets.forEach((a) => {
        a.supprime = true;
        delete a.retard;
      });
      c.retard = null;
      return c;
    }
    if (origine > 0) c.origineReelle = c.arrets[origine].gare;
    if (terminus < n - 1) c.terminusReel = c.arrets[terminus].gare;
    const dernier = servis[servis.length - 1];
    const r = dernier.retard ?? base;
    c.retard = r || (c.retard == null ? null : 0);
    c.etat = servis.length < n ? "partiel" : c.retard > 0 ? "retard" : "prevu";
    return c;
  }

  ARV.incidentParId = {};
  ARV.appliquerIncidents = (circulations, publies = []) => {
    const tous = ARV.tousIncidents(publies);
    ARV.incidentParId = Object.fromEntries(tous.map((i) => [i.id, i]));
    for (const c of circulations) {
      const effets = [];
      for (const inc of tous) for (const e of inc.effets || []) if (vise(c, e, inc)) effets.push({ e, inc });
      if (effets.length) appliquerUne(c, effets);
      else if (c.retard > 0) c.etat = "retard";
    }
    return circulations;
  };

  /* incidents publiés + simulés, normalisés (id, gravite, cause), les plus graves d'abord */
  ARV.tousIncidents = (publies = []) => {
    const sim = ARV.simulation.lire();
    return [...publies.map((i, k) => ({ ...i, id: i.id || "pub-" + k })), ...sim]
      .map((i) => ({ gravite: "perturbation", cause: "information", axes: [], gares: [], effets: [], ...i, gravite: ARV.GRAVITES[i.gravite] ? i.gravite : "perturbation" }))
      .sort((a, b) => ARV.GRAVITES[b.gravite].rang - ARV.GRAVITES[a.gravite].rang || ARV.dateIncident(a.debut) - ARV.dateIncident(b.debut));
  };
  ARV.incidents = async (maintenant = new Date()) => {
    const brut = await (ARV.incidentsBruts ? ARV.incidentsBruts() : Promise.resolve({ incidents: [] }));
    try {
      await ARV.donnees(); /* remplit ARV.avisTravaux (trains Forge) */
    } catch (e) {}
    return ARV.tousIncidents([...(brut.incidents || []), ...(ARV.avisTravaux || [])])
      .map((i) => ({ ...i, statut: ARV.statutIncident(i, maintenant) }))
      .filter((i) => i.statut !== "termine");
  };
  /* un arrêt est-il réellement desservi ? (pour le calculateur et les panneaux) */
  ARV.desservi = (c, a) => c.etat !== "supprime" && !a.supprime;

  /* état d'ensemble pour une barre d'info trafic */
  ARV.etatReseau = (incidents) => {
    const en = incidents.filter((i) => i.statut === "en_cours" && i.gravite !== "information");
    if (!en.length) return { classe: "statut-ok", texte: "Trafic normal sur les lignes Arverne", gravite: null, nb: 0 };
    const pire = en[0];
    const axes = [...new Set(en.filter((i) => i.gravite === pire.gravite).flatMap((i) => i.axes || []))].sort();
    const g = ARV.GRAVITES[pire.gravite];
    return {
      classe: g.classe,
      gravite: pire.gravite,
      nb: en.length,
      texte:
        pire.gravite === "travaux"
          ? "Trafic normal · travaux" + (axes.length ? " sur " + axes.length + " axe" + (axes.length > 1 ? "s" : "") : "")
          : (pire.gravite === "interruption" ? "Trafic interrompu" : "Trafic perturbé") +
            (axes.length ? " · " + axes.map((a) => ARV.AXES[a]).join(", ") : ""),
    };
  };

  /* ====================================================================================
     Simulateur
     ==================================================================================== */
  const lireSim = () => {
    try {
      const v = JSON.parse(localStorage.getItem(CLE_SIM) || "null");
      return v && Array.isArray(v.incidents) ? v.incidents : [];
    } catch (e) {
      return [];
    }
  };
  const signaler = () => window.dispatchEvent(new CustomEvent("arverne:incidents"));
  const ecrireSim = (liste) => {
    try {
      localStorage.setItem(CLE_SIM, JSON.stringify({ version: 1, maj: new Date().toISOString(), incidents: liste }));
    } catch (e) {
      /* navigation privée : la simulation ne survit pas au rechargement */
      memoire = liste;
    }
    signaler();
  };
  let memoire = null;
  window.addEventListener("storage", (ev) => {
    if (ev.key === CLE_SIM) signaler();
  });

  /* tirage pseudo-aléatoire reproductible à partir d'une graine */
  const tirage = (graine) => {
    let s = Math.floor(hache(graine) * 2 ** 31) || 1;
    const f = () => ((s = (s * 48271) % 2147483647) - 1) / 2147483646;
    f.entre = (a, b) => Math.round(a + f() * (b - a));
    f.un = (l) => l[Math.floor(f() * l.length)];
    return f;
  };

  /* contexte : circulations utiles autour de maintenant */
  const contexte = (circulations, maintenant = new Date()) => {
    const C = circulations.filter((c) => c.heureDepart && c.heureArrivee);
    const vivantes = C.filter((c) => c.heureArrivee >= maintenant).sort((a, b) => a.heureDepart - b.heureDepart);
    /* ordre des gares par axe, dans le sens « depuis Clermont », d'après le plus long train */
    const ordre = {};
    for (const c of C) {
      if (!c.axe) continue;
      const g = c.arrets.map((a) => a.gare);
      if (c.sens === "vers_clermont") g.reverse();
      if (!ordre[c.axe] || g.length > ordre[c.axe].length) ordre[c.axe] = g;
    }
    return { C, vivantes, ordre, maintenant };
  };
  /* heure de passage (prévue) d'un train à une gare */
  const passage = (c, g) => {
    const a = c.arrets.find((x) => memeGare(x.gare, g));
    return a ? t(a) : null;
  };
  /* le train suivant du même matériel (roulement) : part de son terminus après son arrivée */
  const rotationSuivante = (ctx, c) =>
    ctx.C.filter((x) => x !== c && memeGare(x.origine, c.terminus) && x.materiel === c.materiel && x.heureDepart >= c.heureArrivee).sort(
      (a, b) => a.heureDepart - b.heureDepart
    )[0] || null;
  const RETOURNEMENT = 12; /* minutes minimales au terminus avant de repartir */

  /* répercussion d'un retard sur la rotation suivante ; renvoie l'effet ou null */
  const repercussion = (ctx, c, retardArrivee, inc) => {
    const s = rotationSuivante(ctx, c);
    if (!s) return null;
    const marge = minEntre(c.heureArrivee, s.heureDepart) - RETOURNEMENT;
    const r = retardArrivee - Math.max(0, marge);
    if (r < 3) return null;
    return { type: "retard", trains: [s.id], minutes: r, message: `Retard estimé de ${r} min : la rame arrive en retard ${art(c, "du")} (${inc})` };
  };

  const fenetre = (d, f) => ({ debut: isoLocal(d), fin: isoLocal(f) });
  const PANNES = {
    diesel: ["une avarie moteur", "une panne du circuit de refroidissement", "un défaut de transmission", "un problème de freinage", "une panne de la commande des portes"],
    electrique: ["un défaut de pantographe", "une panne du disjoncteur principal", "un problème de freinage", "un défaut de la chaîne de traction", "une panne de la commande des portes"],
    corail: ["une avarie de la locomotive", "un défaut de l'attelage", "un problème de freinage sur une voiture", "un échauffement d'essieu détecté"],
  };
  const famille = (m = "") => (/corail|bb|cc |locomotive/i.test(m) ? "corail" : /^SNCF (X|B 8)|diesel/i.test(m) ? "diesel" : /^SNCF Z|électrique/i.test(m) ? "electrique" : "diesel");
  const prochaineGare = (c, maintenant) => {
    const i = c.arrets.findIndex((a) => t(a) && t(a) >= maintenant);
    return Math.max(1, Math.min(c.arrets.length - 2, i < 0 ? 1 : i));
  };
  /* train en cours ou prochain départ, d'un axe donné ou non */
  const trainParDefaut = (ctx, axe) => {
    const l = ctx.vivantes.filter((c) => !axe || c.axe === +axe);
    /* de préférence un train en route qui n'a pas encore atteint son avant-dernier arrêt */
    const enRoute = l.find((c) => c.heureDepart <= ctx.maintenant && c.arrets.length > 2 && t(c.arrets[c.arrets.length - 2]) > ctx.maintenant);
    return enRoute || l.find((c) => c.heureDepart > ctx.maintenant) || l[0] || null;
  };
  const sectionParDefaut = (ctx, axe, r) => {
    const o = ctx.ordre[axe] || [];
    if (o.length < 2) return null;
    const i = r.entre(Math.max(0, o.length - 3), o.length - 2);
    return [o[i], o[i + 1]];
  };
  const trainsAPasser = (ctx, gare, d, f) =>
    ctx.C.filter((c) => {
      const h = passage(c, gare);
      return h && h >= d && h <= f;
    });

  /* ---------- scénarios ---------- */
  /* chaque scénario : parametres (pour le formulaire), defauts(ctx), generer(ctx, p) → incident */
  const SCENARIOS = [
    {
      cle: "panne",
      nom: "Panne de matériel",
      cause: "materiel",
      icone: "fa-screwdriver-wrench",
      resume: "Un train tombe en panne en ligne. Retard, secours ou suppression, et répercussion sur la rotation suivante de la rame.",
      parametres: ["train", "niveau"],
      niveaux: { leger: "Dépannage rapide (15 à 30 min)", lourd: "Train immobilisé (45 à 90 min)", hs: "Rame hors service (terminus anticipé)" },
      generer(ctx, p, r) {
        const c = ctx.C.find((x) => x.id === p.train) || trainParDefaut(ctx);
        if (!c) return null;
        const gi = prochaineGare(c, ctx.maintenant);
        const g = c.arrets[gi].gare;
        const panne = r.un(PANNES[famille(c.materiel)]);
        const inc = { cause: "materiel", gravite: "perturbation", axes: c.axe ? [c.axe] : [], gares: [g] };
        const libelle = ARV.libelle(c);
        let effets = [],
          retardArr = 0;
        if (p.niveau === "hs") {
          inc.titre = `${libelle} : rame hors service`;
          inc.detail = `${Maj(suiteDe(panne))} sur la rame (${c.materiel}), ${art(c)} ${c.origine} → ${c.terminus} termine son parcours à ${nomGare(g)}. Les voyageurs sont invités à emprunter le train suivant.`;
          effets.push({ type: "terminus", trains: [c.id], gare: g });
          const s = rotationSuivante(ctx, c);
          if (s) effets.push({ type: "suppression", trains: [s.id], message: `Train supprimé : rame indisponible à la suite d'une panne (${libelle})` });
        } else {
          const m = p.niveau === "lourd" ? r.entre(45, 90) : r.entre(15, 30);
          retardArr = m;
          inc.titre = `${libelle} retardé : ${p.niveau === "lourd" ? "train immobilisé" : "panne en ligne"} avant ${nomGare(g)}`;
          inc.detail =
            p.niveau === "lourd"
              ? `${Maj(art(c))} est immobilisé en ligne avant ${nomGare(g)} ${suiteDe(panne)}. Un engin de secours a été engagé. Reprise estimée dans ${m} min.`
              : `${Maj(art(c))} circule avec un retard d'environ ${m} min ${suiteDe(panne)}, traité par l'équipe de conduite.`;
          effets.push({ type: "retard", trains: [c.id], gare: g, minutes: m });
          const rep = repercussion(ctx, c, m, "panne de matériel");
          if (rep) effets.push(rep);
        }
        inc.conseil = "Suivez l'horaire réel sur les écrans en gare. Votre billet reste valable dans le train suivant de la même relation.";
        Object.assign(inc, fenetre(plus(c.heureDepart, -15), plus(c.heureArrivee, retardArr + 120)), { effets });
        return inc;
      },
    },
    {
      cle: "meteo",
      nom: "Intempéries",
      cause: "meteo",
      icone: "fa-snowflake",
      resume: "Neige, tempête ou crue sur un axe : marche ralentie, puis coupure du tronçon avec cars de substitution si c'est grave.",
      parametres: ["axe", "troncon", "phenomene", "intensite", "duree"],
      phenomenes: {
        neige: { nom: "Chutes de neige", texte: "Chutes de neige abondantes", icone: "fa-snowflake" },
        vent: { nom: "Tempête", texte: "Vents violents et chutes d'arbres", icone: "fa-wind" },
        crue: { nom: "Crue", texte: "Montée des eaux à proximité des voies", icone: "fa-water" },
        verglas: { nom: "Verglas", texte: "Givre sur la caténaire et verglas", icone: "fa-icicles" },
      },
      intensites: { faible: "Vigilance jaune : marche ralentie", forte: "Vigilance orange : fortes perturbations", extreme: "Vigilance rouge : tronçon fermé" },
      generer(ctx, p, r) {
        const axe = +p.axe || 3;
        const ph = this.phenomenes[p.phenomene] || this.phenomenes.neige;
        const sec = p.entre && p.entre[0] ? p.entre : sectionParDefaut(ctx, axe, r);
        if (!sec) return null;
        const d = ctx.maintenant,
          f = plus(d, (+p.duree || 6) * 60);
        const lib = `entre ${nomGare(sec[0])} et ${nomGare(sec[1])}`;
        const inc = Object.assign(fenetre(plus(d, -10), f), { cause: "meteo", axes: [axe], gares: sec, icone: ph.icone });
        if (p.intensite === "extreme") {
          inc.gravite = "interruption";
          inc.titre = `${ph.nom} : circulation interrompue ${lib}`;
          inc.detail = `${ph.texte} ${lib}. Par mesure de sécurité, aucun train ne circule sur ce tronçon. Des cars de substitution sont mis en place, avec un temps de parcours allongé.`;
          inc.substitution = `Cars de substitution ${lib}, départ devant le bâtiment voyageurs.`;
          inc.effets = [{ type: "axe", axes: [axe], entre: sec, mode: "suppression", substitution: true }];
        } else {
          const m = p.intensite === "forte" ? r.entre(20, 40) : r.entre(8, 15);
          inc.gravite = "perturbation";
          inc.titre = `${ph.nom} : trains ralentis ${lib}`;
          inc.detail = `${ph.texte} ${lib}. Les trains circulent à vitesse réduite : prévoyez environ ${m} min de retard.`;
          inc.effets = [{ type: "axe", axes: [axe], entre: sec, mode: "ralentissement", minutes: m }];
          if (p.intensite === "forte")
            inc.effets.push({ type: "axe", axes: [axe], entre: sec, mode: "suppression", proportion: 0.34, substitution: true, message: "Train supprimé sur le tronçon touché, car de substitution" });
        }
        inc.conseil = "Reportez si possible votre déplacement. Les billets sont échangeables et remboursables sans frais.";
        return inc;
      },
    },
    {
      cle: "travaux",
      nom: "Travaux programmés",
      cause: "travaux",
      icone: "fa-person-digging",
      resume: "Fermeture d'un tronçon sur une plage horaire, trains limités et cars de substitution. Se programme à l'avance.",
      parametres: ["axe", "troncon", "plage", "jour"],
      generer(ctx, p, r) {
        const axe = +p.axe || 1;
        const sec = p.entre && p.entre[0] ? p.entre : sectionParDefaut(ctx, axe, r);
        if (!sec) return null;
        const j = new Date(ctx.maintenant);
        j.setHours(0, 0, 0, 0);
        j.setDate(j.getDate() + (+p.jour || 0));
        const [h1, h2] = (p.plage || "09:30-16:30").split("-").map((x) => x.split(":").map(Number));
        const d = new Date(j),
          f = new Date(j);
        d.setHours(h1[0], h1[1] || 0);
        f.setHours(h2[0], h2[1] || 0);
        const nature = r.un(["renouvellement de voie et de ballast", "remplacement d'aiguillages", "confortement d'un ouvrage d'art", "travaux sur la caténaire", "remplacement de rails"]);
        const lib = `entre ${nomGare(sec[0])} et ${nomGare(sec[1])}`;
        return Object.assign(fenetre(d, f), {
          cause: "travaux",
          gravite: "travaux",
          axes: [axe],
          gares: sec,
          titre: `Travaux ${lib} : cars de substitution`,
          detail: `En raison de travaux de ${nature}, la circulation est interrompue ${lib} de ${ARV.hm(d)} à ${ARV.hm(f)}. Les trains concernés sont limités et remplacés par des cars sur le tronçon fermé.`,
          substitution: `Cars de substitution ${lib}. Temps de parcours allongé d'environ 25 min.`,
          conseil: "Consultez les horaires adaptés avant de partir. Les vélos non démontés ne sont pas acceptés dans les cars.",
          effets: [{ type: "axe", axes: [axe], entre: sec, mode: "suppression", substitution: true }],
        });
      },
    },
    {
      cle: "greve",
      nom: "Mouvement social",
      cause: "social",
      icone: "fa-people-group",
      resume: "Préavis de grève : une partie des trains est supprimée, les Express sont prioritaires dans le plan de transport.",
      parametres: ["taux", "jour"],
      taux: { 0.25: "1 train sur 4 supprimé", 0.5: "1 train sur 2 supprimé", 0.67: "2 trains sur 3 supprimés" },
      generer(ctx, p) {
        const tx = +p.taux || 0.5;
        const j = new Date(ctx.maintenant);
        j.setHours(0, 0, 0, 0);
        j.setDate(j.getDate() + (+p.jour || 0));
        const f = new Date(j);
        f.setHours(23, 59);
        const pct = (x) => Math.round(Math.min(0.95, x) * 100);
        return Object.assign(fenetre(j, f), {
          cause: "social",
          gravite: tx >= 0.5 ? "interruption" : "perturbation",
          axes: [],
          gares: [],
          titre: `Mouvement social : trafic ${tx >= 0.5 ? "très perturbé" : "perturbé"} ${+p.jour ? "demain" : "aujourd'hui"}`,
          detail: `À la suite d'un préavis de grève, le plan de transport est adapté : environ ${pct(tx * 0.5)} % des Express, ${pct(tx)} % des Régio et ${pct(tx * 1.2)} % des Navettes sont supprimés. Les trains maintenus sont affichés en gare et sur cette page.`,
          conseil: "Les billets des trains supprimés sont remboursables sans frais. Les abonnés peuvent emprunter tout train maintenu de leur relation.",
          effets: [
            { type: "suppression", gammes: ["express"], proportion: tx * 0.5 },
            { type: "suppression", gammes: ["regio"], proportion: tx },
            { type: "suppression", gammes: ["navette", "autre"], proportion: Math.min(0.95, tx * 1.2) },
          ],
        });
      },
    },
    {
      cle: "colis",
      nom: "Bagage abandonné",
      cause: "securite",
      icone: "fa-suitcase",
      resume: "Bagage abandonné en gare : intervention des démineurs, gare bouclée, trains retenus puis voies réattribuées.",
      parametres: ["gare", "duree"],
      generer(ctx, p, r) {
        const g = p.gare || ARV.SIEGE;
        const duree = +p.duree || r.entre(35, 75);
        const d = ctx.maintenant,
          f = plus(d, duree);
        const effets = [];
        /* trains attendus pendant le bouclage : retenus jusqu'à la levée, puis un débit réduit (2 min entre trains) */
        let file = 0;
        for (const c of trainsAPasser(ctx, g, d, plus(f, 20)).sort((a, b) => passage(a, g) - passage(b, g))) {
          const h = passage(c, g);
          const m = Math.max(0, minEntre(h, f)) + 2 * file++;
          if (m >= 3) effets.push({ type: "retard", trains: [c.id], gare: g, minutes: m });
          const rep = repercussion(ctx, c, m, "bagage abandonné");
          if (rep) effets.push(rep);
        }
        const voies = ARV.voiesGare ? ARV.voiesGare(g) : Object.values(ARV.gare(g).voies || {});
        if (voies.length > 1) {
          const ferme = r.un(voies);
          const autres = [...new Set(voies.filter((v) => v !== ferme))];
          for (const c of trainsAPasser(ctx, g, d, plus(f, 45))) if (String(ARV.voie(c, g)) === String(ferme)) effets.push({ type: "voie", trains: [c.id], gare: g, voie: r.un(autres) });
        }
        return Object.assign(fenetre(plus(d, -2), plus(f, 30)), {
          cause: "securite",
          gravite: "perturbation",
          axes: [],
          gares: [g],
          titre: `${nomGare(g)} : gare bouclée, bagage abandonné`,
          detail: `Un bagage abandonné a été signalé en gare de ${nomGare(g)}. Les services de déminage interviennent : la gare est évacuée et aucun train ne peut y entrer ni en sortir jusqu'à la levée du doute, estimée vers ${ARV.hm(f)}.`,
          conseil: "Ne laissez jamais vos bagages sans surveillance. Suivez les consignes des agents en gare.",
          effets,
        });
      },
    },
    {
      cle: "heurt",
      nom: "Heurt et accident",
      cause: "accident",
      icone: "fa-triangle-exclamation",
      resume: "Heurt d'un animal ou d'un véhicule à un passage à niveau : tronçon coupé le temps des constatations.",
      parametres: ["axe", "troncon", "nature", "duree"],
      natures: {
        animal: "Heurt d'un animal (sanglier) par un train",
        pn: "Heurt d'un véhicule à un passage à niveau",
        personne: "Accident de personne",
        arbre: "Arbre tombé sur la voie",
      },
      generer(ctx, p, r) {
        const axe = +p.axe || r.un(Object.keys(ctx.ordre).map(Number)) || 1;
        const sec = p.entre && p.entre[0] ? p.entre : sectionParDefaut(ctx, axe, r);
        if (!sec) return null;
        const nat = this.natures[p.nature] || this.natures.animal;
        const duree = +p.duree || (p.nature === "personne" ? 150 : p.nature === "pn" ? 120 : 60);
        const d = ctx.maintenant,
          f = plus(d, duree);
        const lib = `entre ${nomGare(sec[0])} et ${nomGare(sec[1])}`;
        const effets = [{ type: "axe", axes: [axe], entre: sec, mode: "suppression", substitution: duree >= 90, debut: isoLocal(d), fin: isoLocal(f) }];
        /* les trains qui suivent la reprise partent avec un retard dégressif */
        for (const c of ctx.C.filter((c) => c.axe === axe)) {
          const h = passage(c, sec[0]) || passage(c, sec[1]);
          if (!h || h <= f || h > plus(f, 90)) continue;
          const m = Math.max(0, Math.round(25 - minEntre(f, h) / 4));
          if (m >= 3) effets.push({ type: "retard", trains: [c.id], minutes: m, message: `Retard estimé de ${m} min après la reprise du trafic ${lib}` });
        }
        return Object.assign(fenetre(d, plus(f, 60)), {
          cause: "accident",
          gravite: "interruption",
          axes: [axe],
          gares: sec,
          titre: `Circulation interrompue ${lib}`,
          detail: `${nat} ${lib}. La circulation est interrompue le temps de l'intervention des secours et des constatations. Reprise estimée vers ${ARV.hm(f)}.`,
          substitution: duree >= 90 ? `Cars de substitution ${lib} en cours d'acheminement.` : null,
          conseil: "Les trains au départ attendent la reprise en gare. Restez à proximité des écrans.",
          effets,
        });
      },
    },
    {
      cle: "signalisation",
      nom: "Panne de signalisation",
      cause: "infrastructure",
      icone: "fa-traffic-light",
      resume: "Dérangement du poste d'aiguillage d'une gare : voies indisponibles, trains réorientés et retardés.",
      parametres: ["gare", "duree"],
      generer(ctx, p, r) {
        const g = p.gare || ARV.SIEGE;
        const duree = +p.duree || r.entre(60, 150);
        const d = ctx.maintenant,
          f = plus(d, duree);
        const voies = [...new Set(ARV.voiesGare ? ARV.voiesGare(g) : Object.values(ARV.gare(g).voies || {}))].sort();
        const hs = voies.length > 2 ? [voies[0], voies[1]] : voies.slice(0, 1);
        const ok = voies.filter((v) => !hs.includes(v));
        const effets = [];
        let k = 0;
        for (const c of trainsAPasser(ctx, g, d, f)) {
          effets.push({ type: "retard", trains: [c.id], gare: g, minutes: r.entre(6, 18) });
          if (ok.length && hs.includes(String(ARV.voie(c, g)))) effets.push({ type: "voie", trains: [c.id], gare: g, voie: ok[k++ % ok.length] });
        }
        return Object.assign(fenetre(d, f), {
          cause: "infrastructure",
          gravite: "perturbation",
          axes: [],
          gares: [g],
          titre: `${nomGare(g)} : dérangement de la signalisation`,
          detail: `Un dérangement du poste d'aiguillage de ${nomGare(g)} rend ${hs.length > 1 ? "les voies " + hs.join(" et ") + " indisponibles" : "une voie indisponible"}. Les trains sont reçus sur les autres voies, avec des retards de 5 à 20 min.${hs.length ? " Vérifiez la voie de votre train sur les écrans." : ""}`,
          conseil: "La voie de votre train peut changer : fiez-vous aux écrans et aux annonces en gare.",
          effets,
        });
      },
    },
    {
      cle: "malaise",
      nom: "Malaise voyageur",
      cause: "voyageur",
      icone: "fa-kit-medical",
      resume: "Prise en charge d'un voyageur à bord : le train est retenu en gare, les suivants légèrement retardés.",
      parametres: ["train"],
      generer(ctx, p, r) {
        const c = ctx.C.find((x) => x.id === p.train) || trainParDefaut(ctx);
        if (!c) return null;
        const g = c.arrets[prochaineGare(c, ctx.maintenant)].gare;
        const m = r.entre(10, 25);
        const effets = [{ type: "retard", trains: [c.id], gare: g, minutes: m }];
        const rep = repercussion(ctx, c, m, "prise en charge d'un voyageur");
        if (rep) effets.push(rep);
        return Object.assign(fenetre(plus(c.heureDepart, -10), plus(c.heureArrivee, m + 60)), {
          cause: "voyageur",
          gravite: "perturbation",
          axes: c.axe ? [c.axe] : [],
          gares: [g],
          titre: `${ARV.libelle(c)} retenu à ${nomGare(g)}`,
          detail: `${Maj(art(c))} est retenu en gare de ${nomGare(g)} pour la prise en charge d'un voyageur par les secours. Retard estimé : ${m} min.`,
          effets,
        });
      },
    },
    {
      cle: "voie",
      nom: "Changement de voie",
      cause: "exploitation",
      icone: "fa-shuffle",
      resume: "Voie occupée ou en maintenance : un train est reçu sur une autre voie, l'affichage du quai change.",
      parametres: ["train", "gare", "voie"],
      generer(ctx, p, r) {
        const c = ctx.C.find((x) => x.id === p.train) || trainParDefaut(ctx);
        if (!c) return null;
        const g = p.gare && c.arrets.some((a) => memeGare(a.gare, p.gare)) ? p.gare : c.origine;
        const avant = ARV.voie(c, g);
        const voies = [...new Set(ARV.voiesGare ? ARV.voiesGare(g) : Object.values(ARV.gare(g).voies || {}))].filter((v) => v !== avant);
        const v = p.voie || (voies.length ? r.un(voies) : String((+avant || 1) + 1));
        return Object.assign(fenetre(plus(passage(c, g), -60), plus(passage(c, g), 15)), {
          cause: "exploitation",
          gravite: "information",
          axes: c.axe ? [c.axe] : [],
          gares: [g],
          titre: `${ARV.libelle(c)} : changement de voie à ${nomGare(g)}`,
          detail: `${Maj(art(c))} de ${ARV.hm(passage(c, g))} ${memeGare(g, c.origine) ? "partira" : "sera reçu"} voie ${v}${avant ? " au lieu de la voie " + avant : ""} à ${nomGare(g)}.`,
          effets: [{ type: "voie", trains: [c.id], gare: g, voie: v }],
        });
      },
    },
  ];
  /* combinaisons prêtes à l'emploi */
  const JOURNEES = {
    hiver: { nom: "Journée d'hiver", resume: "Neige sur les Cévennes et l'Aubrac, une panne de matériel, un changement de voie à Clermont." },
    noire: { nom: "Journée noire", resume: "Grève, bagage abandonné à Clermont, heurt d'animal et panne lourde. Pour éprouver les panneaux." },
    hasard: { nom: "Au hasard", resume: "Un à trois incidents tirés selon leur fréquence réelle sur un réseau régional." },
  };
  const FREQUENCES = [
    ["panne", 30],
    ["malaise", 16],
    ["voie", 14],
    ["signalisation", 10],
    ["heurt", 10],
    ["meteo", 8],
    ["colis", 7],
    ["travaux", 5],
  ];

  let compteur = 0;
  const nouvelId = () => "sim-" + Date.now().toString(36) + "-" + (compteur++).toString(36);

  ARV.simulation = {
    SCENARIOS,
    JOURNEES,
    scenario: (k) => SCENARIOS.find((s) => s.cle === k),
    /* gares de chaque axe dans l'ordre, depuis Clermont (pour proposer des tronçons) */
    ordreAxes: (circulations) => contexte(circulations).ordre,
    lire: () => memoire || lireSim(),
    active: () => (memoire || lireSim()).length > 0,
    ecrire: ecrireSim,
    ajouter(incs) {
      const l = [].concat(incs).filter(Boolean);
      ecrireSim([...this.lire(), ...l]);
      return l;
    },
    retirer(id) {
      ecrireSim(this.lire().filter((i) => i.id !== id));
    },
    vider() {
      memoire = null;
      try {
        localStorage.removeItem(CLE_SIM);
      } catch (e) {}
      signaler();
    },
    /* construit (sans l'enregistrer) l'incident d'un scénario ; circulations = ARV.donnees().circulations */
    generer(cleScenario, circulations, params = {}, maintenant = new Date()) {
      const s = SCENARIOS.find((x) => x.cle === cleScenario);
      if (!s) return null;
      const id = nouvelId();
      const r = tirage(id + JSON.stringify(params));
      const inc = s.generer(contexte(circulations, maintenant), params, r);
      if (!inc) return null;
      return Object.assign({ id, simulation: true, scenario: s.cle, cree: new Date().toISOString() }, inc, { id });
    },
    journee(cleJournee, circulations, maintenant = new Date()) {
      const g = (k, p) => this.generer(k, circulations, p, maintenant);
      const ctx = contexte(circulations, maintenant);
      const r = tirage("j" + Date.now());
      if (cleJournee === "hiver")
        return [
          g("meteo", { axe: 3, phenomene: "neige", intensite: "forte", duree: 8 }),
          g("meteo", { axe: 4, phenomene: "neige", intensite: "extreme", duree: 6 }),
          g("panne", { niveau: "lourd" }),
          g("voie", {}),
        ].filter(Boolean);
      if (cleJournee === "noire")
        return [
          g("greve", { taux: 0.25 }),
          g("colis", { gare: ARV.SIEGE, duree: 60 }),
          g("heurt", { axe: r.un(Object.keys(ctx.ordre).map(Number)), nature: "animal" }),
          g("panne", { niveau: "hs", train: (ctx.vivantes[2] || {}).id }),
        ].filter(Boolean);
      const total = FREQUENCES.reduce((s, [, w]) => s + w, 0);
      const out = [];
      for (let k = 0, n = r.entre(1, 3); k < n; k++) {
        let x = r() * total,
          cle = FREQUENCES[0][0];
        for (const [c, w] of FREQUENCES) if ((x -= w) < 0) {
          cle = c;
          break;
        }
        const tr = r.un(ctx.vivantes.slice(0, 8));
        out.push(g(cle, { train: tr && tr.id, axe: tr && tr.axe, niveau: r.un(["leger", "leger", "lourd"]), intensite: r.un(["faible", "forte"]), phenomene: r.un(["neige", "vent", "verglas"]) }));
      }
      return out.filter(Boolean);
    },
    /* aperçu : applique un incident à une copie des circulations et renvoie les trains touchés */
    impact(inc, circulations) {
      const copie = circulations.map((c) => Object.assign({}, c, { arrets: c.arrets.map((a) => Object.assign({}, a)), etat: "prevu", messages: [], incidents: [] }));
      const avant = ARV.incidentParId;
      ARV.incidentParId = Object.assign({}, avant, { [inc.id]: inc });
      const out = [];
      for (const c of copie) {
        const effets = (inc.effets || []).filter((e) => vise(c, e, inc)).map((e) => ({ e, inc }));
        if (!effets.length) continue;
        appliquerUne(c, effets);
        ARV.reelles && ARV.reelles(c);
        out.push(c);
      }
      ARV.incidentParId = avant;
      return out.sort((a, b) => a.heureDepart - b.heureDepart);
    },
    /* incident prêt à publier dans data/arverne/incidents.json */
    exporter(inc) {
      const { simulation, scenario, cree, statut, ...pub } = inc;
      return Object.assign(pub, { id: String(inc.id).replace(/^sim-/, "inc-") });
    },
  };

  /* ---------- bandeau « simulation en cours » sur toutes les pages Arverne ---------- */
  function bandeau() {
    if (document.body && document.body.hasAttribute("data-arv-sans-bandeau")) return;
    let b = document.getElementById("arv-bandeau-simulation");
    const n = ARV.simulation.lire().length;
    if (!n) return b && b.remove();
    if (!b) {
      b = document.createElement("div");
      b.id = "arv-bandeau-simulation";
      b.setAttribute("role", "status");
      b.style.cssText =
        "position:fixed;left:1rem;bottom:1rem;z-index:60;display:flex;align-items:center;gap:.75rem;padding:.6rem .9rem;background:#1E2229;color:#E9E6E1;border-radius:.75rem 0 .75rem 0;box-shadow:0 10px 30px rgba(0,0,0,.3);font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;max-width:calc(100vw - 2rem)";
      document.body.appendChild(b);
      b.addEventListener("click", (e) => {
        if (e.target.closest("[data-arv-stop]")) ARV.simulation.vider();
      });
    }
    const ici = /arverne-trafic/.test(location.pathname);
    b.innerHTML = `<span style="--s:#C8461C;width:.55rem;height:.55rem;background:#C8461C;border-radius:.15rem 0 .15rem 0;flex:none" class="point-direct" aria-hidden="true"></span><span>Simulation · ${n} incident${n > 1 ? "s" : ""}</span>${
      ici ? "" : `<a href="/arverne-trafic.html#simulateur" style="color:#E8572A;text-decoration:underline;text-underline-offset:3px">Gérer</a>`
    }<button type="button" data-arv-stop style="color:#8A8F98;text-decoration:underline;text-underline-offset:3px;text-transform:uppercase;letter-spacing:.06em">Arrêter</button>`;
  }
  ARV.bandeauSimulation = bandeau;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bandeau);
  else bandeau();
  window.addEventListener("arverne:incidents", bandeau);
  ARV.esc = ARV.esc || esc;
})();
