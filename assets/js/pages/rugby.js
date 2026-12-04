/* Rugby 2027 : Six Nations, Tournoi féminin et Coupe du monde (data/rugby.json) — calendrier des Bleus, fan zone, réseau */
(async function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const [G, R, T] = await Promise.all([TCM.rugby(), TCM.reseau(), TCM.json("/data/tarifs.json").catch(() => null)]);
  const L = R.lignes;
  const C = Object.fromEntries(G.competitions.map((c) => [c.id, c]));
  const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  const aHeure = (m) => String(m.date).length > 10;
  const jourCourt = (d) => (d.getDate() === 1 ? "1er" : d.getDate()) + " " + MOIS[d.getMonth()];
  const hhmm = (d) => d.getHours() + "h" + String(d.getMinutes()).padStart(2, "0");
  const enFrance = (m) => m.pays === "FRA";
  const aClermont = (m) => /clermont/i.test(m.ville || "") || /michelin/i.test(m.lieu || "");
  const moment = (m) => {
    if (!aHeure(m)) return null;
    const h = TCM.date(m.date).getHours();
    return h < 12 ? "matin" : h >= 20 ? "soir" : "jour";
  };
  const lieu = (m) =>
    [m.lieu, m.ville].filter(Boolean).join(", ") || (enFrance(m) ? "En France · stade à confirmer" : TCM.NATIONS[m.pays] || "Lieu à confirmer");
  const fini = (m, d = new Date()) => TCM.date(m.date).getTime() + (aHeure(m) ? 2 * 36e5 : 864e5) < d.getTime();
  const code = (x, cls = "h-6 min-w-10 text-[10px]") =>
    `<span class="chiffres inline-grid ${cls} place-items-center px-1.5 font-black tracking-[0.08em] tuile-s ${x === "FRA" ? "bg-tcm-600 text-white" : "bg-carte-2 text-encre ring-1 ring-trait"}">${x}</span>`;
  const ouvertureFz = (m) => new Date(TCM.date(m.date).getTime() - (G.fan_zone.ouverture_min || 90) * 6e4);
  const dispositifs = (m) => {
    const d = [G.dispositifs.base];
    if (moment(m) === "matin") d.push(G.dispositifs.matin);
    if (moment(m) === "soir") d.push(G.dispositifs.soir);
    if (aClermont(m)) d.push(G.dispositifs.clermont);
    return d.filter(Boolean);
  };

  /* ---- prochain match, avec compte à rebours ---- */
  const carte = $("#r-prochain");
  const rendreProchain = () => {
    const now = new Date();
    const m = TCM.prochainMatch(G, now, (x) => x.a && x.b);
    if (!m) {
      carte.innerHTML = `<p class="surtitre">Saison 2027</p><p class="mt-4 text-3xl font-black uppercase leading-tight">Merci d'avoir suivi les Bleus avec nous</p><p class="mt-3 text-doux">Rendez-vous pour la prochaine saison.</p>`;
      return;
    }
    const d = TCM.date(m.date);
    const ms = d - now;
    const direct = ms <= 0;
    const c = C[m.competition] || {};
    const bloc = (v, t) =>
      `<div class="bg-carte-2 px-2 py-3 text-center"><p class="chiffres text-3xl font-black leading-none">${String(v).padStart(2, "0")}</p><p class="mt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-doux">${t}</p></div>`;
    const compte = direct
      ? `<div class="flex items-center justify-center gap-3 bg-[#D7263D] px-4 py-4 text-center text-white tuile"><span class="relative flex h-2.5 w-2.5 shrink-0"><span class="absolute inset-0 animate-ping rounded-full bg-white/70"></span><span class="relative h-2.5 w-2.5 rounded-full bg-white"></span></span><span class="font-black uppercase tracking-[0.12em]">Match en cours · fan zone ouverte</span></div>`
      : `<div class="grid grid-cols-4 gap-1 overflow-hidden tuile">${bloc(Math.floor(ms / 864e5), "jours")}${bloc(Math.floor(ms / 36e5) % 24, "heures")}${bloc(Math.floor(ms / 6e4) % 60, "min")}${bloc(Math.floor(ms / 1e3) % 60, "s")}</div>`;
    carte.innerHTML = `
      <div class="flex items-center justify-between gap-3"><p class="text-[11px] font-bold uppercase tracking-[0.2em] ${direct ? "text-[#D7263D]" : "text-doux"}">${direct ? "En direct" : "Prochain match"}</p><span class="pastille bg-tcm-50 text-tcm-700 dark:bg-tcm-900/60 dark:text-tcm-200">${TCM.esc(c.court || "")} · ${TCM.esc(m.phase || "")}</span></div>
      <div class="mt-7 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
        <div>${code(m.a, "h-16 w-full max-w-28 text-2xl")}<p class="mt-2 text-sm font-black uppercase">${TCM.esc(TCM.NATIONS[m.a] || m.a)}</p></div>
        <span class="text-sm font-black text-doux">VS</span>
        <div>${code(m.b, "h-16 w-full max-w-28 text-2xl")}<p class="mt-2 text-sm font-black uppercase">${TCM.esc(TCM.NATIONS[m.b] || m.b)}</p></div>
      </div>
      <p class="mt-7 text-center text-xl font-black uppercase">${TCM.dateFr(m.date, { jour: true, annee: false })}${aHeure(m) ? " · " + hhmm(d) : ""}</p>
      <p class="mt-1 text-center text-sm text-doux">${TCM.esc(lieu(m))}${enFrance(m) ? ' · <span class="font-bold text-tcm-600 dark:text-tcm-300">en France</span>' : ""}</p>
      <div class="mt-6">${compte}</div>
      <a href="#fan-zone" class="bouton-plein mt-3 w-full">${direct ? "Rejoindre la fan zone" : "Fan zone dès " + hhmm(ouvertureFz(m))}<i class="fa-solid fa-arrow-right"></i></a>`;
  };
  rendreProchain();
  setInterval(rendreProchain, 1000);

  /* ---- les trois rendez-vous de l'année ---- */
  const j = TCM.iso(new Date());
  $("#r-saison").innerHTML = G.competitions
    .map((c, i) => {
      const etat = j > c.fin ? "termine" : j >= c.debut ? "en-cours" : "a-venir";
      const d1 = TCM.date(c.debut),
        d2 = TCM.date(c.fin);
      const nb = G.matchs.filter((m) => m.competition === c.id && m.a && m.b).length;
      return `<li class="flex flex-col bg-tcm-950 p-6 sm:p-7">
        <div class="flex items-center justify-between gap-3"><span class="chiffres text-xs font-bold text-white/40">0${i + 1}</span>
        <span class="pastille ${etat === "en-cours" ? "bg-volt text-tcm-950" : etat === "termine" ? "bg-white/5 text-white/40" : "bg-white/10 text-white/75"}">${etat === "en-cours" ? "En cours" : etat === "termine" ? "Terminé" : "À venir"}</span></div>
        <p class="mt-8 text-2xl font-black uppercase leading-none">${TCM.esc(c.court)}</p>
        <p class="chiffres mt-2 text-sm font-bold text-ciel">${jourCourt(d1)} → ${jourCourt(d2)} ${d2.getFullYear()}</p>
        <p class="mt-3 text-sm text-white/60">${TCM.esc(c.texte)}</p>
        <a href="#calendrier" data-aller="${c.id}" class="appel mt-auto inline-flex items-center gap-2 pt-6 text-[12px] font-bold uppercase tracking-[0.12em] text-white/80 hover:text-white">${nb} match${nb > 1 ? "s" : ""} ${c.equipe.includes("féminin") ? "des Bleues" : "des Bleus"}<i class="fa-solid fa-arrow-right"></i></a></li>`;
    })
    .join("");

  /* ---- calendrier, filtrable par compétition ---- */
  const FILTRES = [["tous", "Tous"], ...G.competitions.map((c) => [c.id, c.court])];
  let filtre = location.hash.startsWith("#c-") ? location.hash.slice(3) : "tous";
  $("#r-filtres").innerHTML = FILTRES.map(
    ([k, t]) =>
      `<button type="button" role="tab" data-f="${k}" aria-selected="${k === filtre}" class="shrink-0 whitespace-nowrap border border-trait px-4 py-2 text-[12px] font-bold uppercase tracking-[0.08em] transition-colors tuile-s hover:border-encre aria-selected:border-tcm-600 aria-selected:bg-tcm-600 aria-selected:text-white">${t}</button>`
  ).join("");
  const ligneMatch = (m, prochainId) => {
    const d = TCM.date(m.date);
    const passe = fini(m);
    const prochain = m === prochainId;
    const titre = m.a && m.b ? TCM.affiche(m) : m.titre;
    const badges = [];
    if (aClermont(m)) badges.push(`<span class="pastille bg-volt text-tcm-950"><i class="fa-solid fa-location-dot"></i>Au Michelin</span>`);
    else if (enFrance(m))
      badges.push(`<span class="pastille bg-tcm-50 text-tcm-700 dark:bg-tcm-900/60 dark:text-tcm-200"><i class="fa-solid fa-house"></i>En France</span>`);
    if (m.conditionnel) badges.push(`<span class="pastille bg-carte-2 text-doux">${TCM.esc(m.conditionnel)}</span>`);
    const disp = passe
      ? `<span class="pastille bg-carte-2 text-doux"><i class="fa-solid fa-flag-checkered"></i>Terminé</span>`
      : dispositifs(m)
          .map(
            (x) =>
              `<span class="inline-flex h-8 items-center gap-2 bg-carte-2 px-2.5 text-[11px] font-bold uppercase tracking-[0.06em] text-tcm-700 tuile-s dark:text-tcm-200" title="${TCM.esc(x.texte)}"><i class="fa-solid ${x.icone}"></i>${TCM.esc(x.court || "")}<span class="sr-only"> : ${TCM.esc(x.texte)}</span></span>`
          )
          .join("");
    return `<li class="relative grid items-center gap-x-6 gap-y-3 border-b border-trait py-5 md:grid-cols-12 ${passe ? "opacity-55" : ""} ${prochain ? "bg-carte md:-mx-4 md:px-4" : ""}">
      ${prochain ? '<span class="absolute inset-y-0 -left-4 hidden w-1 bg-volt md:block" aria-hidden="true"></span>' : ""}
      <div class="flex items-baseline gap-3 md:col-span-2"><span class="chiffres text-4xl font-black leading-none">${String(d.getDate()).padStart(2, "0")}</span><span class="text-[11px] font-bold uppercase leading-tight tracking-[0.12em] text-doux">${MOIS[d.getMonth()]}<br>${TCM.JOURS[d.getDay()]}</span></div>
      <div class="min-w-0 md:col-span-5">
        <p class="flex flex-wrap items-center gap-2 text-lg font-black uppercase leading-tight sm:text-xl">${m.a && m.b ? `<span class="flex gap-1">${code(m.a)}${code(m.b)}</span>` : ""}<span>${TCM.esc(titre)}</span></p>
        <p class="mt-1 text-sm text-doux">${TCM.esc((C[m.competition] || {}).court || "")} · ${TCM.esc(m.phase || "")} · ${TCM.esc(lieu(m))}</p>
        ${badges.length ? `<p class="mt-2 flex flex-wrap gap-1.5">${badges.join("")}</p>` : ""}
      </div>
      <div class="md:col-span-2"><p class="chiffres text-2xl font-black leading-none">${aHeure(m) ? hhmm(d) : "—"}</p><p class="mt-1 text-xs text-doux">${aHeure(m) ? (passe ? "coup d'envoi" : "fan zone dès " + hhmm(ouvertureFz(m))) : "horaire à confirmer"}</p></div>
      <div class="flex flex-wrap gap-1.5 md:col-span-3 md:justify-end">${disp}</div>
    </li>`;
  };
  const rendreMatchs = () => {
    const prochain = TCM.prochainMatch(G, new Date(), (x) => x.a && x.b);
    const comps = filtre === "tous" ? G.competitions : G.competitions.filter((c) => c.id === filtre);
    $("#r-matchs").innerHTML = comps
      .map((c) => {
        const ms = G.matchs.filter((m) => m.competition === c.id).sort((a, b) => TCM.date(a.date) - TCM.date(b.date));
        return `<div class="mt-10 first:mt-6"><div class="flex flex-wrap items-baseline justify-between gap-2"><h3 class="text-xl uppercase">${TCM.esc(c.nom)}</h3><p class="text-xs font-bold uppercase tracking-[0.14em] text-doux">${TCM.esc(c.equipe)}</p></div>
        <ul class="mt-3 border-t border-encre">${ms.map((m) => ligneMatch(m, prochain)).join("")}</ul></div>`;
      })
      .join("");
  };
  const choisir = (f) => {
    filtre = FILTRES.some(([k]) => k === f) ? f : "tous";
    document.querySelectorAll("#r-filtres [data-f]").forEach((b) => b.setAttribute("aria-selected", b.dataset.f === filtre));
    rendreMatchs();
  };
  $("#r-filtres").addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]");
    if (b) choisir(b.dataset.f);
  });
  $("#r-saison").addEventListener("click", (e) => {
    const a = e.target.closest("[data-aller]");
    if (a) choisir(a.dataset.aller);
  });
  choisir(filtre);
  setInterval(rendreMatchs, 60000);

  /* ---- réseau les jours de match ---- */
  const liberte = T && T.groupes.flatMap((g) => g.titres).find((t) => /libert/i.test(t.nom));
  if (liberte) $("#r-billet").textContent = `${liberte.nom}, ${TCM.euros(liberte.prix)} les 24 h`;
  const cartesDisp = [
    ["Les matins de Coupe du monde", G.dispositifs.matin],
    ["Les soirs de Tournoi", G.dispositifs.soir],
    ["Les grands matchs au Michelin", G.dispositifs.clermont],
    [
      "Un seul ticket",
      {
        icone: "fa-ticket",
        texte: liberte
          ? `Le ${liberte.nom} (${TCM.euros(liberte.prix)}) couvre l'aller, le retour et la fan zone pendant 24 heures.`
          : "Le ticket 24 heures couvre l'aller, le retour et la fan zone.",
      },
    ],
  ].filter(([, x]) => x);
  $("#r-dispositifs").innerHTML = cartesDisp
    .map(
      ([t, x], i) =>
        `<div class="carte flex flex-col p-6"><div class="flex items-start justify-between"><span class="grid h-12 w-12 place-items-center bg-tcm-600 text-lg text-white tuile">${`<i class="fa-solid ${x.icone}"></i>`}</span><span class="chiffres text-xs font-bold text-doux">0${i + 1}</span></div>
        <h3 class="mt-8 text-lg uppercase leading-tight">${t}</h3><p class="mt-2 text-sm text-doux">${TCM.esc(x.texte)}</p></div>`
    )
    .join("");
  $("#r-fz-texte").textContent = G.fan_zone.texte;
  $("#r-stade-texte").textContent = G.stade.texte;

  /* ---- arrêts de la fan zone et du stade : lignes, itinéraire, carte ---- */
  try {
    const I = await TCM.itineraires();
    const trouve = (nom) => I.arrets.find((a) => TCM.cleNom(a.nom) === TCM.cleNom(nom));
    const lignes = (a) =>
      a
        ? a.lignes
            .filter((id) => L[id] && TCM.enService(L[id]))
            .sort(TCM.triLignes)
            .map((id) => TCM.picto(L[id], 30, true))
            .join("")
        : "";
    const jaude = trouve(G.fan_zone.arret),
      stade = trouve(G.stade.arret);
    if (jaude) {
      $("#r-fz-lignes").innerHTML = lignes(jaude);
      $("#r-fz-iti").href = "/itineraire.html?a=" + encodeURIComponent(jaude.id);
      $("#r-fz-arret").href = "/arret.html?a=" + encodeURIComponent(jaude.id);
    }
    if (stade) $("#r-stade-lignes").innerHTML = lignes(stade);
    else $("#r-stade-lignes").closest("div").remove();

    const [Lf, Geo] = await Promise.all([TCM.leaflet(), TCM.geo()]);
    const pts = [
      [jaude, "Fan zone", "fa-tv", "#204BFE"],
      [stade, "Stade Marcel-Michelin", "fa-football", "#070B1A"],
    ].filter(([a]) => a && Geo.parId[a.id]);
    if (!pts.length) throw new Error("pas de position");
    const c = Lf.map("r-carte", { scrollWheelZoom: false });
    TCM.fondCarte(Lf, c);
    for (const id of ["A", "10"])
      if (Geo.traces[id] && L[id])
        Lf.polyline(
          Geo.traces[id].pts.map((p) => p.pos),
          { color: L[id].couleur, weight: 5, opacity: 0.6 }
        ).addTo(c);
    for (const [a, t, ic, coul] of pts)
      Lf.marker(Geo.parId[a.id], {
        icon: Lf.divIcon({
          className: "",
          html: `<span style="display:grid;place-items:center;width:40px;height:40px;background:${coul};color:#fff;border:3px solid #D7FF3B;border-radius:12px 0 12px 0;font-size:16px"><i class="fa-solid ${ic}"></i></span>`,
          iconSize: [40, 40],
          iconAnchor: [20, 20],
        }),
      })
        .bindTooltip(`${t} · ${TCM.esc(a.nom)}`, { direction: "top", offset: [0, -18], permanent: pts.length > 1 })
        .addTo(c);
    if (pts.length > 1) c.fitBounds(Lf.latLngBounds(pts.map(([a]) => Geo.parId[a.id])).pad(0.6));
    else c.setView(Geo.parId[pts[0][0].id], 15);
  } catch (e) {
    const boite = $("#r-carte");
    if (boite) {
      boite.className = "courbes relative flex h-[26rem] flex-col justify-end overflow-hidden bg-tcm-950 p-8 text-white tuile-l lg:h-full lg:min-h-[32rem]";
      boite.style.cssText = "--courbes-opacite:.22;--courbes-pos:40% 50%";
      boite.innerHTML = `<span class="grid h-16 w-16 place-items-center bg-tcm-600 text-2xl tuile"><i class="fa-solid fa-tv"></i></span><p class="mt-6 text-4xl font-black uppercase leading-none">Place de Jaude</p><p class="mt-2 text-white/65">Arrêt Place de Jaude, au cœur de la ville.</p>`;
    }
  }
  TCM.observer();
})();
