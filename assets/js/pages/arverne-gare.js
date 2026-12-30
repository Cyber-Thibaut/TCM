/* Arverne — page d'une gare : arverne-gare.html?g=<gare>&t=departs|arrivees
   Départs et arrivées en direct (retards, suppressions, voies), correspondances TCM en gare. */
(async function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const P = ARV.P,
    esc = P.esc;
  const etat = {
    gare: P.param("g") || ARV.SIEGE,
    sens: P.param("t") === "arrivees" ? "arrivee" : "depart",
    gamme: P.param("gamme") || "",
    n: 14,
  };

  let D = await P.donnees();
  const gares = await ARV.gares();
  const fiche = ARV.gare(etat.gare);
  etat.gare = fiche.nom || etat.gare;
  const connue = gares.some((g) => P.nomGare(g) === etat.gare);

  /* ---------- en-tête ---------- */
  document.title = `${etat.gare} : départs et arrivées — Arverne`;
  $("#gare-nom").textContent = etat.gare;
  $("#gare-code").textContent = fiche.code || "—";
  $("#gare-ville").innerHTML = [fiche.ville && fiche.ville !== etat.gare ? esc(fiche.ville) : "", fiche.siege ? "Siège de la compagnie" : "", fiche.tcm ? '<i class="fa-solid fa-bus mr-1 text-tcm-300"></i>Correspondance TCM' : ""]
    .filter(Boolean)
    .join(" · ");
  $("#gare-choix").innerHTML = (connue ? gares : [etat.gare, ...gares])
    .map((g) => `<option value="${esc(g)}"${P.nomGare(g) === etat.gare ? " selected" : ""}>${esc(P.nomGare(g))}</option>`)
    .join("");
  $("#gare-choix").addEventListener("change", (e) => (location.href = P.lienGare(e.target.value, etat.sens === "arrivee" ? "arrivees" : "")));
  $("#gare-ecran").href = "/arverne-ecran.html?g=" + encodeURIComponent(etat.gare);
  $("#gare-corresp").textContent = ARV.correspondanceMin(etat.gare) + " min";
  P.horloge($("#gare-horloge"));
  const dateTxt = () => ($("#gare-date").textContent = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
  dateTxt();

  if (ARV.horsLigne(D))
    $("#gare-bandeau").innerHTML = `<div class="border-b border-trait bg-carte-2"><p class="conteneur py-2.5 text-xs text-doux"><i class="fa-solid fa-flask mr-2 text-lave"></i>${D.source === "grille" ? "Horaires théoriques de la grille publiée : retards et voies réels indisponibles, le flux du jeu ne répond pas pour le moment." : "Horaires de démonstration : le service Arverne en direct sera affiché dès que la liaison avec l'exploitation sera active."}</p></div>`;

  /* ---------- gammes : légende et filtres ---------- */
  const presentes = [...new Set(D.circulations.filter((c) => c.arrets.some((a) => P.nomGare(a.gare) === etat.gare)).map((c) => c.gamme))];
  const ordre = ["express", "regio", "navette", "autre"].filter((g) => presentes.includes(g));
  $("#gare-gammes").innerHTML = ["express", "regio", "navette"]
    .map((g) => {
      const G = ARV.GAMMES[g];
      return `<li class="flex items-start gap-3">${P.etiquette({ gamme: g, numero: "" }, { taille: "s", numero: false })}<span class="text-doux">${esc(G.accroche)}</span></li>`;
    })
    .join("");
  $("#gare-filtres").insertAdjacentHTML(
    "beforeend",
    ordre
      .map((g) => `<button data-gamme="${g}" aria-pressed="false" class="arv-filtre pastille border border-trait text-encre hover:border-encre"><i class="fa-solid ${ARV.GAMMES[g].icone}" style="color:${ARV.GAMMES[g].couleur}"></i>${esc(ARV.GAMMES[g].nom)}</button>`)
      .join("")
  );
  const majFiltres = () =>
    document.querySelectorAll(".arv-filtre").forEach((b) => {
      const on = b.dataset.gamme === etat.gamme;
      b.setAttribute("aria-pressed", on);
      b.classList.toggle("bg-encre", on);
      b.classList.toggle("text-fond", on);
      b.classList.toggle("border-encre", on);
      b.classList.toggle("text-encre", !on);
    });
  document.querySelectorAll(".arv-filtre").forEach((b) =>
    b.addEventListener("click", () => {
      etat.gamme = b.dataset.gamme;
      majFiltres();
      rendre();
    })
  );
  majFiltres();

  /* ---------- onglets ---------- */
  const majOnglets = () => {
    for (const b of document.querySelectorAll("[role=tab]")) b.setAttribute("aria-selected", b.dataset.sens === etat.sens);
    $("#col-dest").textContent = etat.sens === "depart" ? "Destination" : "Provenance";
    const u = new URL(location.href);
    u.searchParams.set("g", etat.gare);
    if (etat.sens === "arrivee") u.searchParams.set("t", "arrivees");
    else u.searchParams.delete("t");
    history.replaceState(null, "", u);
  };
  document.querySelectorAll("[role=tab]").forEach((b) =>
    b.addEventListener("click", () => {
      etat.sens = b.dataset.sens;
      etat.n = 14;
      majOnglets();
      rendre();
    })
  );
  majOnglets();
  $("#gare-plus").addEventListener("click", () => {
    etat.n += 12;
    rendre();
  });

  /* ---------- liste ---------- */
  const ligne = (x, now) => {
    const c = x.circulation;
    const st = P.statut(x, etat.sens, now);
    const v = P.voie(x);
    const supp = st.cle === "supprime";
    const dest = etat.sens === "depart" ? P.terminusReel(c) : P.origineReelle(c);
    const via = P.via(x, 6);
    const prefixe = etat.sens === "depart" ? "via" : "de";
    const msg = c.message ? `<p class="mt-1 text-xs font-bold ${st.classe} texte-statut"><i class="fa-solid fa-triangle-exclamation mr-1"></i>${esc(c.message)}</p>` : "";
    return `<li><a href="${P.lienTrain(c)}" class="arv-ligne group py-3.5 transition-colors hover:bg-carte-2 md:px-2"${supp ? " data-supprime" : ""}>
      <span class="arv-num row-span-2 text-2xl font-black leading-none md:row-span-1 md:text-[1.7rem]">${P.heure(x)}</span>
      <span class="order-first hidden md:order-none md:block">${P.etiquette(c, { taille: "s" })}</span>
      <span class="min-w-0">
        <span class="md:hidden">${P.etiquette(c, { taille: "s" })}</span>
        <span class="arv-dest mt-1 block truncate text-lg font-black uppercase leading-tight md:mt-0">${esc(P.nomGare(dest))}${dest !== x.destination ? ` <s class="text-sm font-bold opacity-50">${esc(P.nomGare(x.destination))}</s>` : ""}</span>
        <span class="mt-0.5 block truncate text-xs text-doux">${via.length ? prefixe + " " + via.join(" · ") : etat.sens === "depart" ? "Direct" : "Sans arrêt"}${c.materiel ? ` · <span class="opacity-75">${esc(ARV.materiel(c).nom || c.materiel)}</span>` : ""}</span>
        ${msg}
      </span>
      <span class="${st.classe} text-right md:text-left"><span class="pastille fond-statut">${st.cle === "heure" ? '<i class="fa-solid fa-check"></i>' : st.cle === "supprime" ? '<i class="fa-solid fa-xmark"></i>' : st.cle === "retard" ? '<i class="fa-solid fa-clock"></i>' : ""}<span class="md:hidden">${esc(st.court)}</span><span class="hidden md:inline">${esc(st.texte)}</span></span></span>
      <span class="hidden text-right md:block">${v.voie && !supp ? `<span class="arv-voie"${v.change ? ' data-change title="Changement de voie, initialement ' + esc(v.prevue) + '"' : ""}>${esc(v.voie)}</span>` : '<span class="text-doux">—</span>'}</span>
      <span class="col-start-3 row-start-2 text-right md:hidden">${v.voie && !supp ? `<span class="text-[10px] font-bold uppercase tracking-[0.14em] text-doux">Voie</span> <span class="arv-voie !h-8 !min-w-8 !text-base"${v.change ? " data-change" : ""}>${esc(v.voie)}</span>` : ""}</span>
    </a></li>`;
  };

  const rendre = async () => {
    const now = new Date();
    $("#gare-maj").textContent = P.hmh(now);
    const fn = etat.sens === "depart" ? ARV.departs : P.arrivees;
    let L = await fn(etat.gare, { depuis: now, n: 0 });
    /* un départ s'affiche jusqu'à son départ réel, une arrivée 5 min après */
    L = L.filter((x) => (etat.sens === "depart" ? x.heureReelle >= new Date(now - 60000) : x.heureReelle >= new Date(now - 5 * 60000)));
    if (etat.sens === "depart") L = L.filter((x) => x.index < x.circulation.arrets.length - 1);
    else L = L.filter((x) => x.index > 0);
    if (etat.gamme) L = L.filter((x) => x.circulation.gamme === etat.gamme);
    const total = L.length;
    L = L.slice(0, etat.n);
    $("#gare-plus").hidden = total <= etat.n;
    if (!L.length) {
      $("#gare-liste").innerHTML = `<li class="py-16 text-center text-doux"><i class="fa-solid fa-moon mb-3 block text-3xl"></i>${
        connue ? `Plus aucun ${etat.sens === "depart" ? "départ" : "arrivée"} prévu${etat.sens === "depart" ? "" : "e"} d'ici demain${etat.gamme ? " pour cette gamme" : ""}.` : "Cette gare n'est pas desservie par Arverne."
      }</li>`;
      return;
    }
    let jour = P.libelleJour(now, now);
    const html = [];
    for (const x of L) {
      const j = P.libelleJour(x.heure, now);
      if (j !== jour) {
        html.push(`<li class="flex items-center gap-3 bg-carte-2 px-2 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-doux"><i class="fa-solid fa-calendar-day text-lave"></i>${esc(j)}</li>`);
        jour = j;
      }
      html.push(ligne(x, now));
    }
    $("#gare-liste").innerHTML = html.join("");
  };

  /* ---------- correspondances TCM ---------- */
  const rendreTCM = async () => {
    const T = await P.passagesTCM(etat.gare, new Date(), 2);
    if (!fiche.tcm) {
      $("#tcm-corps").innerHTML = `<p>Pas de correspondance avec le réseau TCM dans cette gare.</p>`;
      $("#tcm-lien").hidden = true;
      return;
    }
    if (!T || !T.arret) {
      $("#tcm-corps").innerHTML = `<p>Arrêt TCM <b class="text-encre">${esc(fiche.tcm)}</b> à la sortie de la gare.</p>`;
      $("#tcm-lien").hidden = true;
      return;
    }
    $("#tcm-lien").href = "/arret.html?a=" + encodeURIComponent(T.arret.id);
    const lignes = (T.prochains || [])
      .slice(0, 8)
      .map(
        (p) => `<li class="flex items-center gap-3 py-2.5">
        ${P.pictoTCM(p.ligne, 32)}
        <span class="min-w-0 flex-1 truncate text-sm"><span class="text-doux">vers</span> <b class="text-encre">${esc(p.dir)}</b></span>
        <span class="chiffres text-right text-sm font-black text-tcm-600 dark:text-tcm-300">${esc(TCM.delai(p.heures[0]))}${p.heures[1] ? `<span class="block text-[11px] font-bold text-doux">puis ${P.hmh(p.heures[1])}</span>` : ""}</span>
      </li>`
      )
      .join("");
    $("#tcm-corps").innerHTML = `<p class="text-xs">Arrêt <b class="text-encre">${esc(T.nom)}</b>, à la sortie de la gare.</p>
      <div class="mt-3 flex flex-wrap gap-1.5">${T.lignes.map((id) => P.pictoTCM(T.L[id], 28)).join("")}</div>
      ${lignes ? `<ul class="mt-3 divide-y divide-trait">${lignes}</ul>` : `<p class="mt-3">Aucun passage dans l'heure.</p>`}
      <a href="/itineraire.html?de=${encodeURIComponent(T.arret.id)}" class="lien mt-4 inline-block text-xs">Continuer en bus ou en tram</a>`;
  };

  /* ---------- fiche de la gare : quais SNCF, voies, plan ---------- */
  const rendreFiche = async (initial) => {
    const Q = ARV.quaiGare(etat.gare);
    const now = new Date();
    const horizon = new Date(now.getTime() + 3 * 3600000);
    /* prochain train de chaque voie (départs et arrivées de l'heure qui vient) */
    const parVoie = new Map();
    const dep = await ARV.departs(etat.gare, { depuis: now, n: 0, jusqua: horizon });
    const arr = await P.arrivees(etat.gare, { depuis: now, n: 0, jusqua: horizon });
    for (const [sens, L] of [["depart", dep], ["arrivee", arr]])
      for (const x of L) {
        if (x.circulation.etat === "supprime" || x.arret.supprime) continue;
        const v = P.voie(x).voie;
        if (!v) continue;
        const k = { x, sens };
        const cur = parVoie.get(v);
        if (!cur || x.heureReelle < cur.x.heureReelle) parVoie.set(v, k);
      }
    if (initial) {
      $("#fiche-code").textContent = fiche.code || "";
      const cases = Q
        ? [
            [Q.voies, Q.voies > 1 ? "voies à quai" : "voie à quai"],
            [Q.quais, Q.quais > 1 ? "quais" : "quai"],
            [Q.longueur, "m, plus long quai"],
          ]
        : [];
      $("#fiche-chiffres").innerHTML = cases
        .map(([n, l]) => `<div class="px-2 py-4"><dd class="arv-num text-3xl font-black leading-none">${n == null ? "—" : n}</dd><dt class="mt-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-doux">${esc(l)}</dt></div>`)
        .join("");
      if (!Q) $("#fiche-chiffres").remove();
      $("#fiche-note").innerHTML = Q
        ? Q.longueur
          ? `Le plus long quai (${Q.longueur} m) accueille environ ${Q.voituresCorail} voitures Corail de 26,4 m, locomotive comprise. Source : liste des quais SNCF.`
          : "Source : liste des quais SNCF."
        : "Cette gare ne figure pas dans la liste des quais SNCF : seule la voie attribuée par Arverne est connue.";
      if (typeof fiche.lat === "number" && window.TCM && TCM.leaflet)
        TCM.leaflet()
          .then((Lf) => {
            const el = $("#fiche-carte");
            el.hidden = false;
            const carte = Lf.map(el, { zoomControl: false, attributionControl: true, scrollWheelZoom: false, dragging: !Lf.Browser.mobile }).setView([fiche.lat, fiche.lon], 15);
            TCM.fondCarte(Lf, carte);
            Lf.circleMarker([fiche.lat, fiche.lon], { radius: 9, color: "#1E2229", weight: 4, fillColor: "#C8461C", fillOpacity: 1 }).addTo(carte);
          })
          .catch(() => {});
    }
    /* au plus 8 voies ; les voies utilisées par un train passent devant */
    const voies = ARV.voiesGare(etat.gare);
    const tri = [...voies].sort((a, b) => (parVoie.has(b) ? 1 : 0) - (parVoie.has(a) ? 1 : 0) || voies.indexOf(a) - voies.indexOf(b));
    const montrees = tri.slice(0, 8).sort((a, b) => voies.indexOf(a) - voies.indexOf(b));
    $("#fiche-voies").innerHTML =
      montrees
        .map((v) => {
          const k = parVoie.get(v);
          const txt = k
            ? `<span class="arv-num font-black text-encre">${P.hm(k.x.heureReelle)}</span> <span class="text-doux">${k.sens === "depart" ? "→" : "←"}</span> <span class="font-bold text-encre">${esc(P.nomGare(k.sens === "depart" ? P.terminusReel(k.x.circulation) : P.origineReelle(k.x.circulation)))}</span>`
            : '<span class="text-doux">libre</span>';
          return `<li class="flex items-center gap-3"><span class="arv-voie !h-8 !min-w-8 !text-base">${esc(v)}</span><span class="h-0.5 w-6 shrink-0 bg-[repeating-linear-gradient(90deg,var(--color-pierre)_0_6px,transparent_6px_9px)]"></span><span class="min-w-0 flex-1 truncate text-sm">${txt}</span></li>`;
        })
        .join("") + (voies.length > 8 ? `<li class="pl-1 text-xs text-doux">et ${voies.length - 8} autres voies</li>` : "");
  };

  /* ---------- formulaire « trouver un train » ---------- */
  $("#train-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const n = $("#train-num").value.trim();
    if (n) location.href = "/arverne-train.html?n=" + encodeURIComponent(n);
  });

  P.surIncidents((d) => {
    D = d;
    rendre();
    rendreFiche(false).catch(() => {});
  });
  await rendre();
  rendreFiche(true).catch(() => ($("#fiche-voies").innerHTML = ""));
  rendreTCM().catch(() => ($("#tcm-corps").textContent = "Correspondances indisponibles."));
  /* rafraîchissement : affichage toutes les 20 s, données toutes les 2 min (cache du relais) */
  setInterval(rendre, 20000);
  setInterval(() => rendreTCM().catch(() => {}), 60000);
  setInterval(() => rendreFiche(false).catch(() => {}), 30000);
  setInterval(async () => {
    try {
      D = await P.donnees(true);
      dateTxt();
      rendre();
    } catch (e) {
      $("#gare-point").className = "statut-perturbation point-statut mr-2";
    }
  }, 120000);
})();
