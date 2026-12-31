/* Graphique des sillons Arverne (arverne-sillons.html) :
   gares en ordonnée, heures en abscisse, une ligne par train. Les données viennent de ARV.donnees()
   (relais Train Empire ou démo) : arrêts, heures prévues et heures réelles (retard, suppression, incidents). */
(async function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const esc = TCM.esc;
  const hm = ARV.hm;
  const NS = "http://www.w3.org/2000/svg";
  const HAUT_ENTETE = 34,
    MARGE_BAS = 16,
    PAS_EGAL = 58,
    MARGE_G = 14,
    MARGE_D = 28;

  let D = null,
    base = null, // minuit du jour 0
    axe = TCM.param("axe") === null || TCM.param("axe") === "" ? -1 : +TCM.param("axe"),
    jour = TCM.param("jour") || "0",
    gammesOff = new Set(),
    parFiliale = TCM.param("couleur") === "filiale",
    avecTravaux = TCM.param("travaux") !== "0",
    ppH = 120, // pixels par heure
    prop = false,
    iti = TCM.param("iti") === null || TCM.param("iti") === "" ? 0 : +TCM.param("iti"), // itinéraire choisi dans l'axe
    zoomAuto = true, // largeur d'une heure calculée pour remplir l'écran, tant que l'utilisateur ne touche pas à l'échelle
    groupes = {}, // axe -> [itinéraires] : { nom, ordre: [gares], ecarts: [minutes], cles: Set }
    actif = null,
    dernierTouche = null;

  const cle = (s) => ARV.gare(s).nom;
  /* trains hors numérotation (ex. « test ») : axe null, regroupés sous l'axe 0 */
  const axeDe = (c) => (Number.isInteger(c.axe) ? c.axe : 0);
  const nomAxe = (k) => (+k ? ARV.nomAxe(k) : "Hors numérotation (trains de test…)");
  const heures = (d) => (d - base) / 36e5;
  const sombre = () => document.documentElement.getAttribute("data-theme") === "night";
  const couleur = (c) => {
    const g = ARV.GAMMES[c.gamme] || ARV.GAMMES.autre;
    const k = c.gamme === "travaux" ? g.couleur : parFiliale ? ARV.filiale(c).couleur : g.couleur;
    return k === "#1E2229" && sombre() ? "#E8E4DA" : k;
  };
  /* voyageurs + trains de travaux (Forge), ces derniers selon la case à cocher */
  const tousTrains = () => (avecTravaux ? [...D.circulations, ...(D.travaux || [])] : D.circulations);
  const el = (nom, attrs = {}, parent) => {
    const e = document.createElementNS(NS, nom);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  };
  const lienTrain = (c) => `/arverne-train.html?n=${encodeURIComponent(c.id)}`;
  const hhmm = (h) => {
    const m = Math.round(h * 60);
    return String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  };

  /* ---------- itinéraires d'un axe ----------
     Un axe peut regrouper des lignes sans rapport (Clermont – Roanne, Dijon – Lyon, Lyon – L'Ardoise) ou des branches
     (Corse : Ponte-Leccia vers Corte et Ajaccio, ou vers L'Île-Rousse et Calvi). Empilées sur une seule échelle,
     les branches feraient passer des trains par des gares qu'ils ne desservent pas. On sépare donc l'axe en
     itinéraires : deux dessertes vont ensemble si elles partagent au moins deux gares et si, dans l'ordre fusionné,
     aucun train ne « traverse » une gare qui ne peut pas se trouver sur son trajet. */
  const seqDe = (c) => c.arrets.map((a) => cle(a.gare));
  const cleSeq = (c) => {
    const s = seqDe(c);
    const f = s.join(">"),
      r = [...s].reverse().join(">");
    return f < r ? f : r;
  };
  const minArret = (a) => {
    const d = a.heureArrivee || a.heureDepart;
    return d ? d / 6e4 : null;
  };
  /* durée entre deux gares d'un train (minutes), null si l'une manque */
  const duree = (c, g1, g2) => {
    const A = c.arrets.filter((a) => !a.estime);
    const a = A.find((x) => cle(x.gare) === g1),
      b = A.find((x) => cle(x.gare) === g2);
    if (!a || !b) return null;
    const ta = minArret(a),
      tb = minArret(b);
    return ta == null || tb == null ? null : Math.abs(tb - ta);
  };
  /* fusion de plusieurs séquences de gares en un ordre unique : on part de la plus longue, puis on insère les autres
     (retournées au besoin) à côté de leurs voisines déjà placées */
  function fusion(seqs) {
    const tri = seqs.slice().sort((a, b) => b.length - a.length);
    const ordre = tri[0].slice();
    for (const s0 of tri.slice(1)) {
      const s = s0.slice();
      const commun = s.filter((g) => ordre.includes(g));
      if (commun.length >= 2 && ordre.indexOf(commun[0]) > ordre.indexOf(commun[commun.length - 1])) s.reverse();
      let dernier = -1;
      for (let i = 0; i < s.length; i++) {
        const g = s[i];
        if (ordre.includes(g)) {
          dernier = ordre.indexOf(g);
          continue;
        }
        if (dernier >= 0) {
          ordre.splice(dernier + 1, 0, g);
          dernier++;
        } else {
          const suivant = s.slice(i + 1).find((x) => ordre.includes(x));
          ordre.splice(suivant ? ordre.indexOf(suivant) : 0, 0, g);
          dernier = ordre.indexOf(g);
        }
      }
    }
    return ordre;
  }
  /* l'ordre fusionné est-il possible ? aucune desserte ne doit traverser une gare qui n'est pas sur son trajet */
  function coherent(ordre, membres) {
    const trains = membres.flatMap((m) => m.trains.slice(0, 4));
    for (const m of membres) {
      const s = m.seq;
      for (let j = 0; j < s.length - 1; j++) {
        const ip = ordre.indexOf(s[j]),
          iq = ordre.indexOf(s[j + 1]);
        const lo = Math.min(ip, iq),
          hi = Math.max(ip, iq);
        for (let k = lo + 1; k < hi; k++) {
          const x = ordre[k];
          /* preuve directe : un train dessert p, x et q dans cet ordre (avec ou sans arrêts entre eux) */
          const triple = membres.some((n) => {
            const i = n.seq.indexOf(x),
              a = n.seq.indexOf(s[j]),
              b = n.seq.indexOf(s[j + 1]);
            return i >= 0 && a >= 0 && b >= 0 && ((a < i && i < b) || (b < i && i < a));
          });
          if (triple) continue;
          /* sinon, les durées doivent être cohérentes : x est plus proche de p, et de q, que p ne l'est de q */
          const dpq = duree(m.trains[0], s[j], s[j + 1]);
          if (dpq == null) continue;
          for (const t of trains) {
            const dpx = duree(t, s[j], x),
              dxq = duree(t, x, s[j + 1]);
            if ((dpx != null && dpx >= dpq) || (dxq != null && dxq >= dpq)) return false;
          }
        }
      }
    }
    return true;
  }
  function calculerGroupes() {
    const parAxe = {};
    for (const c of D.circulations) (parAxe[axeDe(c)] = parAxe[axeDe(c)] || []).push(c);
    for (const [k, trains] of Object.entries(parAxe)) {
      const parSeq = new Map();
      for (const c of trains) {
        const kk = cleSeq(c);
        if (!parSeq.has(kk)) parSeq.set(kk, { cle: kk, seq: seqDe(c), trains: [] });
        parSeq.get(kk).trains.push(c);
      }
      const seqs = [...parSeq.values()].sort((a, b) => b.seq.length - a.seq.length || b.trains.length - a.trains.length);
      const gr = [];
      for (const m of seqs) {
        const candidats = gr
          .map((g) => ({ g, communes: m.seq.filter((x) => g.ordre.includes(x)).length }))
          .filter((x) => x.communes >= 2)
          .sort((a, b) => b.communes - a.communes);
        let place = false;
        for (const { g } of candidats) {
          const membres = [...g.membres, m];
          const ordre = fusion(membres.map((x) => x.seq));
          if (coherent(ordre, membres)) {
            g.membres = membres;
            g.ordre = ordre;
            place = true;
            break;
          }
        }
        if (!place) gr.push({ membres: [m], ordre: m.seq.slice() });
      }
      for (const g of gr) {
        const i = g.ordre.indexOf(ARV.SIEGE);
        if (i > g.ordre.length / 2) g.ordre.reverse(); // siège en tête quand il est dans la seconde moitié
        g.cles = new Set(g.membres.map((m) => m.cle));
        g.nb = g.membres.reduce((n, m) => n + m.trains.length, 0);
        g.nom = g.ordre[0] + " – " + g.ordre[g.ordre.length - 1];
        // durée médiane entre gares voisines (espacement proportionnel)
        const mesures = {};
        for (const m of g.membres)
          for (const c of m.trains)
            for (let j = 0; j < c.arrets.length - 1; j++) {
              const a = c.arrets[j],
                b = c.arrets[j + 1];
              const t0 = a.heureDepart || a.heureArrivee,
                t1 = b.heureArrivee || b.heureDepart;
              if (!t0 || !t1 || a.estime || b.estime) continue;
              const ia = g.ordre.indexOf(cle(a.gare)),
                ib = g.ordre.indexOf(cle(b.gare));
              if (Math.abs(ia - ib) !== 1) continue;
              (mesures[Math.min(ia, ib)] = mesures[Math.min(ia, ib)] || []).push((t1 - t0) / 6e4);
            }
        const med = (l) => (l.sort((x, y) => x - y), l[Math.floor(l.length / 2)]);
        g.ecarts = g.ordre.slice(0, -1).map((_, j) => (mesures[j] ? Math.max(3, med(mesures[j])) : 12));
      }
      /* le plus gros itinéraire d'abord ; deux itinéraires de même nom se distinguent par leur nombre de gares */
      gr.sort((a, b) => b.nb - a.nb);
      /* même nom pour deux itinéraires : on nomme le second d'après les terminus de sa desserte la plus fréquente */
      const pris = new Set();
      for (const g of gr) {
        if (pris.has(g.nom)) {
          const m = g.membres.slice().sort((a, b) => b.trains.length - a.trains.length)[0];
          const n2 = m.seq[0] + " – " + m.seq[m.seq.length - 1];
          const n3 = m.seq[m.seq.length - 1] + " – " + m.seq[0];
          g.nom = [n2, n3].find((x) => !pris.has(x)) || g.nom + " (variante)";
        }
        pris.add(g.nom);
      }
      groupes[k] = gr;
    }
  }
  const courant = () => {
    const G = groupes[axe] || [];
    return G[Math.min(Math.max(iti, 0), G.length - 1)] || null;
  };

  /* ---------- données affichées ---------- */
  /* un train voyageurs appartient à l'itinéraire de sa desserte ; un train de travaux, à celui qui contient toutes ses gares */
  const dansItineraire = (c) => {
    const g = courant();
    if (!g) return false;
    if (c.gamme === "travaux") {
      const s = seqDe(c);
      return s.length >= 2 && s.every((x) => g.ordre.includes(x));
    }
    return g.cles.has(cleSeq(c));
  };
  const visibles = () =>
    tousTrains()
      .filter((c) => axeDe(c) === axe && dansItineraire(c))
      .filter((c) => jour === "tous" || c.jour === +jour)
      .filter((c) => !gammesOff.has(c.gamme))
      .sort((a, b) => a.heureDepart - b.heureDepart);

  /* points (heure, indice de gare) d'un train ; reel = heures réelles */
  function points(c, reel) {
    const ordre = courant().ordre;
    const P = [];
    for (const a of c.arrets) {
      const i = ordre.indexOf(cle(a.gare));
      if (i < 0 || a.supprime) continue;
      const arr = reel ? a.heureArriveeReelle : a.heureArrivee,
        dep = reel ? a.heureDepartReelle : a.heureDepart;
      if (arr) P.push([heures(arr), i]);
      if (dep && (!arr || +dep !== +arr)) P.push([heures(dep), i]);
    }
    return P;
  }

  /* ---------- tracé ---------- */
  function dessiner() {
    const C = courant();
    const ordre = C ? C.ordre : [];
    const T = visibles();
    $("#sg-vide").classList.toggle("hidden", T.length > 0);
    $("#sg-cadre").classList.toggle("hidden", !T.length);
    $("#sg-legende").classList.toggle("hidden", !T.length);
    if (!T.length) return rendreListe(T);

    // bornes horaires
    let t0 = Infinity,
      t1 = -Infinity;
    for (const c of T)
      for (const reel of [false, true])
        for (const [h] of points(c, reel)) {
          t0 = Math.min(t0, h);
          t1 = Math.max(t1, h);
        }
    t0 = Math.floor(t0 - 0.25);
    t1 = Math.ceil(t1 + 0.25);
    if (jour === "0") (t0 = Math.min(t0, 0)), (t1 = Math.max(t1, 24));
    if (zoomAuto) {
      const dispo = $("#sg-defil").clientWidth || 900;
      ppH = Math.min(400, Math.max(40, Math.floor((dispo - MARGE_G - MARGE_D) / Math.max(1, t1 - t0))));
      $("#sg-zoom").value = ppH;
    }
    const W = MARGE_G + (t1 - t0) * ppH + MARGE_D;

    // ordonnées
    const ys = [HAUT_ENTETE + 20];
    const k = prop ? 2.2 : 0;
    ordre.slice(0, -1).forEach((_, j) => ys.push(ys[j] + (prop ? Math.max(30, C.ecarts[j] * k) : PAS_EGAL)));
    const H = ys[ys.length - 1] + MARGE_BAS + 20;
    const X = (h) => MARGE_G + (h - t0) * ppH;

    // colonne des gares
    const gares = $("#sg-gares");
    gares.innerHTML = "";
    const sg = el("svg", { width: "100%", height: H, role: "presentation" }, gares);
    ordre.forEach((g, i) => {
      const t = el("text", { x: 10, y: ys[i] + 4, class: g === ARV.SIEGE ? "sg-siege" : "" }, sg);
      t.textContent = g;
    });

    // graphique
    const svg = el("svg", { width: W, height: H, role: "img", "aria-label": `Graphique horaire, ${nomAxe(axe)}${C ? ", " + C.nom : ""}, ${T.length} trains` });
    // nuit
    for (let h = Math.floor(t0 / 24) * 24; h < t1; h += 24) {
      const a = Math.max(h, t0),
        b = Math.min(h + 5, t1);
      if (b > a) el("rect", { x: X(a), y: HAUT_ENTETE, width: X(b) - X(a), height: H - HAUT_ENTETE, class: "sg-nuit" }, svg);
    }
    // grille verticale (heures, et demi-heures si l'échelle le permet)
    for (let h = t0; h <= t1; h++) {
      el("line", { x1: X(h), x2: X(h), y1: HAUT_ENTETE - 6, y2: H, class: "sg-grille-v sg-heure" }, svg);
      const t = el("text", { x: X(h), y: 14, "text-anchor": "middle", "font-size": 12, "font-weight": 700 }, svg);
      t.textContent = String(((h % 24) + 24) % 24).padStart(2, "0") + " h";
      if (h >= 24 || h < 0) {
        const j = el("text", { x: X(h), y: 27, "text-anchor": "middle", "font-size": 9, opacity: 0.6 }, svg);
        j.textContent = h >= 24 ? "demain" : "hier";
      }
      if (ppH >= 90 && h < t1) el("line", { x1: X(h + 0.5), x2: X(h + 0.5), y1: HAUT_ENTETE, y2: H, class: "sg-grille-v" }, svg);
    }
    ys.forEach((y) => el("line", { x1: 0, x2: W, y1: y, y2: y, class: "sg-grille-h" }, svg));

    // trains
    const gT = el("g", {}, svg);
    const posees = [];
    for (const c of T) {
      const P = points(c, false);
      if (P.length < 2) continue;
      const g = el("g", { class: "sg-train" + (c.etat === "supprime" ? " sg-supprime" : "") + (c.gamme === "travaux" ? " sg-travaux" : ""), "data-id": c.id }, gT);
      const d = "M" + P.map(([h, i]) => `${X(h).toFixed(1)} ${ys[i].toFixed(1)}`).join(" L");
      el("path", { d, class: "sg-trait", stroke: couleur(c) }, g);
      if (c.retard > 0 && c.etat !== "supprime") {
        const R = points(c, true);
        el("path", { d: "M" + R.map(([h, i]) => `${X(h).toFixed(1)} ${ys[i].toFixed(1)}`).join(" L"), class: "sg-reel" }, g);
      }
      el("path", { d, class: "sg-touche" }, g);
      // numéro, posé sur le plus long segment incliné, décalé s'il en recouvre un autre
      let best = null;
      for (let j = 0; j < P.length - 1; j++) {
        const dx = X(P[j + 1][0]) - X(P[j][0]),
          dy = ys[P[j + 1][1]] - ys[P[j][1]];
        if (dy !== 0 && (!best || dx > best.dx)) best = { j, dx, dy };
      }
      if (best && best.dx > 26) {
        const [xa, ya] = [X(P[best.j][0]), ys[P[best.j][1]]];
        const [xb, yb] = [X(P[best.j + 1][0]), ys[P[best.j + 1][1]]];
        const ang = (Math.atan2(yb - ya, xb - xa) * 180) / Math.PI;
        for (const f of [0.5, 0.36, 0.64, 0.24, 0.76]) {
          const cx = xa + (xb - xa) * f,
            cy = ya + (yb - ya) * f;
          if (posees.some(([px, py]) => Math.abs(px - cx) < 30 && Math.abs(py - cy) < 15)) continue;
          posees.push([cx, cy]);
          const t = el("text", { x: 0, y: 0, "text-anchor": "middle", class: "sg-num", transform: `translate(${cx} ${cy - 5}) rotate(${ang})`, fill: couleur(c) }, g);
          t.textContent = c.numero;
          break;
        }
      }
    }
    // maintenant
    const nh = heures(new Date());
    if (nh >= t0 && nh <= t1) {
      el("line", { x1: X(nh), x2: X(nh), y1: HAUT_ENTETE - 6, y2: H, class: "sg-maintenant" }, svg);
      const t = el("text", { x: X(nh), y: HAUT_ENTETE - 10, "text-anchor": "middle", "font-size": 10, class: "sg-maintenant-t" }, svg);
      t.textContent = hhmm(nh);
    }
    const defil = $("#sg-defil");
    const gauche = defil.scrollLeft;
    defil.innerHTML = "";
    defil.appendChild(svg);
    defil.scrollLeft = gauche;
    dessiner.t0 = t0;
    dessiner.X = X;
    rendreLegende(T);
    rendreListe(T);
  }

  /* ---------- légende et liste ---------- */
  function rendreLegende(T) {
    const gs = [...new Set(T.map((c) => c.gamme))].filter((k) => k !== "travaux");
    const fils = [...new Map(T.filter((c) => c.gamme !== "travaux").map((c) => [ARV.filiale(c).nom, ARV.filiale(c)])).values()];
    $("#sg-legende").innerHTML =
      (parFiliale
        ? fils.map((f) => `<span><span class="sg-pastille" style="background:${couleur({ gamme: "x", filiale: f.nom })}"></span>${esc(f.nom)}</span>`).join("")
        : gs.map((k) => `<span><span class="sg-pastille" style="background:${couleur({ gamme: k })}"></span>${esc((ARV.GAMMES[k] || ARV.GAMMES.autre).nom)}</span>`).join(""))
      + (T.some((c) => c.gamme === "travaux") ? `<span><span class="sg-pastille" style="background:repeating-linear-gradient(90deg,${ARV.GAMMES.travaux.couleur} 0 10px,transparent 10px 14px)"></span>Train de travaux (Forge)</span>` : "") +
      `<span><span class="sg-pastille" style="background:repeating-linear-gradient(90deg,#ff8a4c 0 5px,transparent 5px 8px)"></span>Heure réelle (retard)</span>` +
      `<span><span class="sg-pastille" style="background:repeating-linear-gradient(90deg,#999 0 2px,transparent 2px 7px)"></span>Supprimé</span>` +
      `<span><span class="sg-pastille" style="background:#c8461c;height:0.5rem;width:2px"></span>Maintenant</span>`;
  }
  function situation(c) {
    const e = ARV.ETATS && ARV.ETATS[c.etat];
    if (c.etat === "supprime") return `<span class="${e ? e.classe : "statut-interruption"} pastille fond-statut"><i class="fa-solid fa-ban"></i>Supprimé</span>`;
    const o = [];
    if (c.etat === "partiel") o.push(`<span class="statut-perturbation pastille fond-statut"><i class="fa-solid fa-code-branch"></i>Parcours modifié</span>`);
    if (c.retard > 0) o.push(`<span class="statut-perturbation pastille fond-statut arv-chiffres"><i class="fa-regular fa-clock"></i>+${c.retard} min</span>`);
    return o.join(" ") || `<span class="statut-ok pastille fond-statut">À l'heure</span>`;
  }
  function rendreListe(T) {
    $("#sg-liste").innerHTML = T.map((c) => {
      const g = ARV.GAMMES[c.gamme] || ARV.GAMMES.autre;
      return `<tr data-id="${esc(c.id)}"><td class="arv-chiffres px-4 py-3 font-black">${hm(c.heureDepart)}${c.jour ? '<span class="block text-[10px] font-bold uppercase text-doux">demain</span>' : ""}</td>
        <td class="px-4 py-3"><${c.gamme === "travaux" ? "span" : `a href="${lienTrain(c)}"`} class="arv-chiffres inline-flex h-7 min-w-[3.6rem] items-center justify-center gap-1.5 px-2 text-[13px] font-black tuile-s" style="background:${g.couleur};color:${g.texte}"><i class="fa-solid ${g.icone} text-[0.8em] opacity-80"></i>${esc(c.numero)}</${c.gamme === "travaux" ? "span" : "a"}>${c.gamme === "travaux" ? ' <span class="text-xs text-doux">Forge</span>' : ""}</td>
        <td class="px-4 py-3 font-bold">${esc(ARV.gare(c.origine).nom)} → ${esc(ARV.gare(c.terminus).nom)}</td>
        <td class="arv-chiffres px-4 py-3">${hm(c.heureArrivee)}</td>
        <td class="px-4 py-3">${situation(c)}</td></tr>`;
    }).join("");
  }

  /* ---------- bulle d'information ---------- */
  function bulle(c, ev) {
    const b = $("#sg-bulle");
    if (!c) return void (b.hidden = true);
    const lignes = c.arrets
      .map((a) => `<tr><td>${esc(ARV.gare(a.gare).nom)}</td><td>${a.heureArrivee ? hm(a.heureArrivee) : ""}</td><td>${a.heureDepart ? hm(a.heureDepart) : ""}</td></tr>`)
      .join("");
    b.innerHTML = `<strong>${esc(ARV.libelle(c))}</strong>${esc(ARV.gare(c.origine).nom)} → ${esc(ARV.gare(c.terminus).nom)}${c.retard > 0 ? `<br>+${c.retard} min` : ""}${
      c.etat === "supprime" ? "<br>Supprimé" : ""
    }<table>${lignes}</table><em style="opacity:.6">Cliquer pour la fiche du train</em>`;
    b.hidden = false;
    const r = b.getBoundingClientRect();
    b.style.left = Math.min(ev.clientX + 14, innerWidth - r.width - 8) + "px";
    b.style.top = Math.min(ev.clientY + 14, innerHeight - r.height - 8) + "px";
  }
  function brancher() {
    const defil = $("#sg-defil");
    const trouver = (e) => {
      const g = e.target.closest && e.target.closest(".sg-train");
      return g ? tousTrains().find((c) => c.id === g.dataset.id) : null;
    };
    const surligner = (id) => {
      if (actif === id) return;
      defil.querySelectorAll(".sg-actif").forEach((n) => n.classList.remove("sg-actif"));
      document.querySelectorAll("#sg-liste tr").forEach((n) => n.classList.remove("bg-carte-2"));
      actif = id;
      if (!id) return;
      const g = defil.querySelector(`.sg-train[data-id="${CSS.escape(id)}"]`);
      if (g) {
        g.classList.add("sg-actif");
        g.parentNode.appendChild(g);
        /* tracé du sillon : se dessine en 500 ms (coupé si l'utilisateur réduit les animations) */
        const t = g.querySelector(".sg-trait");
        if (t && t.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches && t.getTotalLength) {
          const L = t.getTotalLength();
          if (L > 0) t.animate([{ strokeDasharray: L + " " + L, strokeDashoffset: L }, { strokeDasharray: L + " " + L, strokeDashoffset: 0 }], { duration: 500, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
        }
      }
      const tr = document.querySelector(`#sg-liste tr[data-id="${CSS.escape(id)}"]`);
      if (tr) tr.classList.add("bg-carte-2");
    };
    defil.addEventListener("pointermove", (e) => {
      const c = trouver(e);
      surligner(c ? c.id : null);
      bulle(c, e);
    });
    defil.addEventListener("pointerleave", () => (surligner(null), bulle(null)));
    defil.addEventListener("click", (e) => {
      const c = trouver(e);
      if (!c || c.gamme === "travaux") return; // pas de fiche voyageur pour un train de travaux
      // au doigt : un premier toucher affiche la bulle, un second ouvre la fiche
      if (e.pointerType === "touch" || (matchMedia("(pointer: coarse)").matches && dernierTouche !== c.id)) {
        if (dernierTouche !== c.id) return void ((dernierTouche = c.id), surligner(c.id), bulle(c, e));
      }
      location.href = lienTrain(c);
    });
    document.querySelector("#sg-liste").addEventListener("pointerover", (e) => {
      const tr = e.target.closest("tr");
      surligner(tr ? tr.dataset.id : null);
    });
  }

  /* ---------- commandes ---------- */
  function majUrl() {
    const u = new URL(location.href);
    u.searchParams.set("axe", axe);
    iti ? u.searchParams.set("iti", iti) : u.searchParams.delete("iti");
    jour === "0" ? u.searchParams.delete("jour") : u.searchParams.set("jour", jour);
    parFiliale ? u.searchParams.set("couleur", "filiale") : u.searchParams.delete("couleur");
    avecTravaux ? u.searchParams.delete("travaux") : u.searchParams.set("travaux", "0");
    history.replaceState(null, "", u);
  }
  function aMaintenant(doux = true) {
    const defil = $("#sg-defil");
    if (!dessiner.X) return;
    const x = dessiner.X(heures(new Date()));
    defil.scrollTo({ left: Math.max(0, x - 80), behavior: doux ? "smooth" : "auto" });
  }
  function remplirAxes() {
    const nb = {};
    D.circulations.filter((c) => jour === "tous" || c.jour === +jour).forEach((c) => (nb[axeDe(c)] = (nb[axeDe(c)] || 0) + 1));
    const ids = Object.keys(groupes).map(Number).sort((a, b) => (a || 99) - (b || 99));
    if (!ids.includes(axe)) axe = ids.find((k) => k > 0) ?? ids[0] ?? 0;
    $("#sg-axe").innerHTML = ids.map((k) => `<option value="${k}" ${k === axe ? "selected" : ""}>${esc(nomAxe(k))} (${nb[k] || 0})</option>`).join("");
    const gs = [...new Set(D.circulations.map((c) => c.gamme))];
    $("#sg-gammes").innerHTML =
      '<legend class="sr-only">Gammes</legend>' +
      gs.map((k) => `<label class="flex items-center gap-1.5"><input type="checkbox" data-gamme="${k}" ${gammesOff.has(k) ? "" : "checked"} />${esc((ARV.GAMMES[k] || ARV.GAMMES.autre).nom)}</label>`).join("");
    remplirIti();
  }
  /* choix de l'itinéraire, seulement quand l'axe en compte plusieurs */
  function remplirIti() {
    const G = groupes[axe] || [];
    if (iti >= G.length || iti < 0) iti = 0;
    const compte = (g) => g.membres.reduce((n, m) => n + m.trains.filter((c) => jour === "tous" || c.jour === +jour).length, 0);
    $("#sg-iti").innerHTML = G.map((g, i) => `<option value="${i}" ${i === iti ? "selected" : ""}>${esc(g.nom)} (${compte(g)})</option>`).join("");
    $("#sg-iti-lib").classList.toggle("hidden", G.length < 2);
  }
  function entete() {
    $("#sg-source").textContent = ARV.libelleSource(D);
    $("#sg-heure").textContent = hm(new Date());
  }

  /* ---------- démarrage ---------- */
  async function charger(recharger) {
    D = await ARV.donnees({ recharger });
    base = new Date((D.date || new Date().toISOString().slice(0, 10)) + "T00:00:00");
    groupes = {};
    calculerGroupes();
    entete();
  }
  await charger(false);
  $("#sg-jour").value = jour;
  remplirAxes();
  $("#sg-zoom").value = ppH;
  brancher();
  dessiner();
  aMaintenant(false);

  $("#sg-axe").addEventListener("change", (e) => ((axe = +e.target.value), (iti = 0), remplirIti(), majUrl(), dessiner(), aMaintenant(false)));
  $("#sg-iti").addEventListener("change", (e) => ((iti = +e.target.value), majUrl(), dessiner(), aMaintenant(false)));
  $("#sg-jour").addEventListener("change", (e) => ((jour = e.target.value), remplirAxes(), majUrl(), dessiner(), aMaintenant(false)));
  $("#sg-zoom").addEventListener("input", (e) => ((zoomAuto = false), (ppH = +e.target.value), dessiner()));
  addEventListener("resize", () => zoomAuto && dessiner());
  $("#sg-prop").addEventListener("change", (e) => ((prop = e.target.checked), dessiner()));
  $("#sg-gammes").addEventListener("change", (e) => {
    const k = e.target.dataset.gamme;
    e.target.checked ? gammesOff.delete(k) : gammesOff.add(k);
    dessiner();
  });
  $("#sg-couleur").value = parFiliale ? "filiale" : "gamme";
  $("#sg-travaux").checked = avecTravaux;
  $("#sg-couleur").addEventListener("change", (e) => ((parFiliale = e.target.value === "filiale"), majUrl(), dessiner()));
  $("#sg-travaux").addEventListener("change", (e) => ((avecTravaux = e.target.checked), majUrl(), dessiner()));
  $("#sg-maintenant").addEventListener("click", () => aMaintenant());
  new MutationObserver(dessiner).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  // la ligne « maintenant » avance, les horaires se rafraîchissent toutes les 2 minutes
  setInterval(dessiner, 30000);
  setInterval(async () => {
    try {
      await charger(true);
      dessiner();
    } catch (e) {}
  }, 120000);
})();
