/* Page d'accueil */
(async function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  TCM.brancherRecherche($("#recherche"), $("#recherche-resultats"));

  /* ---- héros : itinéraire ou recherche de ligne ---- */
  const deH = $("#heros-de"),
    aH = $("#heros-a");
  const allerIti = () => {
    if (!deH.dataset.arret) return deH.focus();
    if (!aH.dataset.arret) return aH.focus();
    location.href = `/itineraire.html?de=${deH.dataset.arret}&a=${aH.dataset.arret}`;
  };
  TCM.brancherArret(deH, $("#heros-de-liste"), () => aH.focus());
  TCM.brancherArret(aH, $("#heros-a-liste"), () => deH.dataset.arret && allerIti());
  $("#heros-iti").addEventListener("submit", (e) => {
    e.preventDefault();
    allerIti();
  });
  $("#heros-onglets").addEventListener("click", (e) => {
    const b = e.target.closest("[data-t]");
    if (!b) return;
    document.querySelectorAll("#heros-onglets [data-t]").forEach((x) => {
      x.setAttribute("aria-selected", x === b);
      $("#" + x.dataset.t).hidden = x !== b;
    });
    $("#" + b.dataset.t)
      .querySelector("input")
      .focus();
  });

  const R = await TCM.reseau();
  const L = R.lignes;
  const now = new Date();
  const avant = now < TCM.date(R.mise_en_service);
  const d = TCM.date(R.mise_en_service);
  const court = String(d.getDate()).padStart(2, "0") + "." + String(d.getMonth() + 1).padStart(2, "0") + "." + d.getFullYear();
  $("#heros-etiquette").textContent = (avant ? "Nouveau réseau le " : "Nouveau réseau depuis le ") + court;
  $("#heros-raccourcis").innerHTML = ["A", "B", "ET", "10", "3", "BEN1"]
    .filter((id) => L[id])
    .map((id) => TCM.picto(L[id], 34, true))
    .join("");
  $("#heros-heure").textContent = now.getHours() + "h" + String(now.getMinutes()).padStart(2, "0");

  /* ---- état du réseau et info trafic ---- */
  const ms = await TCM.messages().catch(() => []);
  const nb = Object.keys(L).length;
  const etat = await TCM.etatReseau().catch(() => ({ classe: "statut-ok", texte: "Trafic normal sur tout le réseau", lignes: [] }));
  $("#heros-etat").innerHTML = `<span class="${etat.classe} point-statut point-direct mr-2.5 align-middle"></span>${TCM.esc(etat.texte)}`;
  $("#heros-etat-lignes").innerHTML = etat.lignes
    .filter((id) => L[id])
    .slice(0, 8)
    .map((id) => TCM.picto(L[id], 26))
    .join("");
  $("#trafic-resume").textContent =
    etat.classe === "statut-ok"
      ? `Trafic normal sur les ${nb} lignes du réseau.`
      : `${etat.texte}. ${etat.lignes.length ? "Trafic normal sur les autres lignes." : ""}`.trim();
  $("#trafic-liste").innerHTML =
    ms
      .slice(0, 3)
      .map((m) => {
        const t = TCM.TYPES[m.type];
        const pictos = m.lignes.includes("TCM")
          ? '<span class="pastille bg-carte-2 text-doux">Tout le réseau</span>'
          : m.lignes
              .filter((id) => L[id])
              .map((id) => TCM.picto(L[id], 28))
              .join("");
        return `<li class="bg-carte"><a href="/trafic.html#${m.id}" class="${t.classe} bande-statut flex h-full flex-col gap-3 p-5 transition-colors hover:bg-carte-2">
      <span class="flex items-center gap-2"><span class="pastille fond-statut"><i class="fa-solid ${t.icone}"></i>${t.nom}</span><span class="ml-auto flex gap-1">${pictos}</span></span>
      <span class="font-bold leading-snug">${TCM.esc(m.titre)}</span>
      <span class="mt-auto text-xs text-doux">Jusqu'au ${TCM.dateFr(m.fin)}</span></a></li>`;
      })
      .join("") || '<li class="bg-carte p-5 text-sm text-doux lg:col-span-3">Aucun message en cours.</li>';

  /* ---- campagne du nouveau réseau : compte à rebours ---- */
  const jours = Math.ceil((d - now) / 864e5);
  if (avant || now < new Date(d.getTime() + 45 * 864e5)) {
    $("#heros-campagne").hidden = false;
    $("#heros-campagne-j").innerHTML = avant ? "J-" + jours : '<i class="fa-solid fa-check"></i>';
    $("#nouveau-compte").hidden = false;
    $("#nouveau-compte").innerHTML = avant
      ? `<span class="chiffres bg-volt px-2.5 py-1 text-tcm-950 tuile-s">J-${jours}</span>Mise en service le ${TCM.dateFr(R.mise_en_service, { jour: true })}`
      : `<span class="bg-volt px-2.5 py-1 text-tcm-950 tuile-s"><i class="fa-solid fa-check"></i></span>En service depuis le ${TCM.dateFr(R.mise_en_service, { annee: false })}`;
  }

  /* ---- nouveau réseau ---- */
  const cartes = [
    { id: "A", titre: "Tram A", texte: "De L'Attaque à la clinique Saint-Paul, sur un parcours redessiné." },
    { id: "ET", titre: "Tram-train ET", texte: "La gare reliée à l'aéroport en 28 minutes, avec un tarif dédié." },
    { id: "10", titre: "BHNS", texte: "Les lignes 5, 7, 8 et 10 à haut niveau de service ; la 10 en électrique." },
    { id: "BEN1", titre: "Nuit", texte: "Quatre lignes BEN pour rentrer à toute heure, jusqu'au Cendre." },
  ].filter((c) => L[c.id]);
  $("#nouveau-cartes").innerHTML = cartes
    .map((c, i) => {
      const l = L[c.id];
      const futur = l.statut.etat === "ouverture" && TCM.date(l.statut.date) > now;
      return `<a href="${TCM.lienLigne(c.id)}" class="apparait group flex min-h-64 flex-col border-b border-r border-white/15 p-6 transition-colors hover:bg-tcm-600">
      <div class="flex items-start justify-between"><span class="chiffres text-xs font-bold text-white/40">0${i + 1}</span>${TCM.picto(l, 48)}</div>
      <h3 class="mt-auto pt-10 text-2xl uppercase">${c.titre}</h3>
      <p class="mt-2 text-sm text-white/65 group-hover:text-white/90">${c.texte}</p>
      <p class="mt-4 text-[11px] font-bold uppercase tracking-[0.16em] ${futur ? "text-volt" : "text-white/50"} group-hover:text-white">${futur ? "Ouverture " + TCM.dateFr(l.statut.date) : "En service"} <i class="fa-solid fa-arrow-right ml-1"></i></p></a>`;
    })
    .join("");
  $("#nouveau-etapes").innerHTML = R.etapes
    .map((e) => {
      const passe = TCM.date(e.date) <= now;
      return `<li class="apparait border-t-2 ${passe ? "border-volt" : "border-white/25"} pt-5">
      <p class="chiffres text-sm font-bold ${passe ? "text-volt" : "text-white/60"}">${TCM.dateFr(e.date)}</p>
      <p class="mt-2 text-lg font-black uppercase">${TCM.esc(e.titre)}</p><p class="mt-2 text-sm text-white/60">${TCM.esc(e.texte)}</p></li>`;
    })
    .join("");

  /* ---- familles : une rangée par famille ---- */
  $("#nb-lignes").textContent = nb;
  $("#familles").innerHTML = R.familles
    .map(
      (f, i) => `
    <a href="/reseau.html#${f.cle}" class="apparait group grid items-center gap-4 border-b border-trait py-5 transition-colors hover:bg-carte md:grid-cols-12 md:px-3">
      <span class="chiffres hidden text-xs font-bold text-doux md:col-span-1 md:block">${String(i + 1).padStart(2, "0")}</span>
      <span class="md:col-span-4"><span class="flex items-center gap-3"><span class="h-4 w-4 shrink-0" style="background:${f.couleur}"></span><span class="text-lg font-black uppercase leading-tight">${TCM.esc(f.nom)}</span></span><span class="mt-1 block text-sm text-doux md:pl-7">${TCM.esc(f.accroche)}</span></span>
      <span class="flex flex-wrap gap-1 md:col-span-6">${f.lignes
        .slice(0, 16)
        .map((id) => TCM.picto(L[id], 30))
        .join(
          ""
        )}${f.lignes.length > 16 ? `<span class="grid h-[30px] place-items-center bg-carte-2 px-2 text-xs font-bold text-doux">+${f.lignes.length - 16}</span>` : ""}</span>
      <i class="fa-solid fa-arrow-right hidden justify-self-end text-doux transition-transform group-hover:translate-x-1 group-hover:text-tcm-600 md:col-span-1 md:block"></i>
    </a>`
    )
    .join("");
  $("#chiffre-elec").textContent = R.chiffres.electriques;
  $("#chiffre-tram").textContent = R.chiffres.tram;

  /* ---- parkings relais ---- */
  TCM.parkings()
    .then(async (PR) => {
      const rows = await Promise.all(
        PR.map(async (p) => {
          const lignes = Object.values(L).filter(
            (l) => l.depart === p.arret || l.terminus === p.arret || (l.troncons || []).some((t) => t.de === p.arret || t.a === p.arret)
          );
          let droite;
          if (p.statut !== "ouvert")
            droite = `<div class="${p.statut === "ferme" ? "statut-interruption" : "statut-futur"} text-right"><p class="texte-statut text-lg font-black uppercase leading-tight">${p.statut === "ferme" ? "Fermé" : "Bientôt"}</p><p class="mt-1 text-[11px] font-bold uppercase tracking-wider text-doux">${p.ouverture && p.statut !== "ferme" ? TCM.dateFr(p.ouverture) : p.places + " places"}</p></div>`;
          else {
            const o = await TCM.occupation(p);
            const cls = o.etat === "complet" ? "statut-interruption" : o.etat === "presque" ? "statut-perturbation" : "statut-ok";
            droite = `<div class="${cls} text-right"><p class="chiffres texte-statut text-4xl font-black leading-none">${o.libres}</p><p class="mt-1 text-[11px] font-bold uppercase tracking-wider text-doux">places libres</p></div>`;
          }
          return `<li class="flex items-center gap-4 border-b border-trait py-4"><div class="min-w-0 flex-1"><p class="font-bold uppercase">${TCM.esc(p.nom)}</p><div class="mt-2 flex flex-wrap gap-1">${lignes
            .slice(0, 6)
            .map((l) => TCM.picto(l, 24, true))
            .join("")}</div></div>${droite}</li>`;
        })
      );
      $("#pr-liste").innerHTML = rows.join("");
    })
    .catch(() => {});

  /* ---- agences ---- */
  TCM.json("/data/agences.json")
    .then(async (A) => {
      const etats = await Promise.all(A.agences.map((a) => TCM.etatAgence(a)));
      const n = etats.filter((e) => e.ouvert).length;
      $("#ag-ouvertes").textContent = n + " / " + A.agences.length + " ouvertes";
      $("#ag-ouvertes").className = "pastille shrink-0 whitespace-nowrap " + (n ? "fond-statut statut-ok" : "bg-carte-2 text-doux");
      $("#ag-liste").innerHTML = A.agences
        .map(
          (a, i) =>
            `<li class="flex items-center gap-3 border-b border-trait py-3 sm:odd:pr-4 sm:even:pl-4"><span class="${etats[i].classe} point-statut"></span><span class="min-w-0"><span class="block truncate text-sm font-bold">${TCM.esc(a.nom)}</span><span class="block text-xs text-doux">${etats[i].texte}</span></span></li>`
        )
        .join("");
    })
    .catch(() => {});

  /* ---- actualités (WordPress du réseau) ---- */
  TCM.config()
    .then(async (c) => {
      if (!c.actualites_wordpress) return;
      const r = await fetch(`${c.actualites_wordpress}?_embed&per_page=3${c.actualites_categorie ? "&categories=" + c.actualites_categorie : ""}`);
      if (!r.ok) return;
      const posts = await r.json();
      if (!posts.length) return;
      $("#actus").innerHTML = posts
        .map((p) => {
          const img = p._embedded?.["wp:featuredmedia"]?.[0]?.source_url;
          const txt = document.createElement("div");
          txt.innerHTML = p.excerpt?.rendered || "";
          const titre = document.createElement("div");
          titre.innerHTML = p.title.rendered;
          return `<a href="/actualites.html?id=${p.id}" class="group block">
        <div class="aspect-[16/10] overflow-hidden bg-carte-2">${img ? `<img src="${img}" alt="" class="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" loading="lazy">` : ""}</div>
        <p class="mt-5 text-[11px] font-bold uppercase tracking-[0.16em] text-doux">${TCM.dateFr(p.date)}</p>
        <h3 class="mt-2 text-xl leading-snug group-hover:text-tcm-600">${TCM.esc(titre.textContent)}</h3><p class="mt-2 line-clamp-3 text-sm text-doux">${TCM.esc(txt.textContent.trim())}</p></a>`;
        })
        .join("");
      $("#bloc-actus").hidden = false;
    })
    .catch(() => {});

  /* ---- à la une : ouvertures, saison montagne, rugby, vélos (classes possibles : xl:grid-cols-2 xl:grid-cols-3 xl:grid-cols-4) ---- */
  const BALLON = `<svg class="pointer-events-none absolute -right-16 -top-10 h-72 w-72 text-white/10" viewBox="0 0 400 400" fill="none" stroke="currentColor" aria-hidden="true"><g transform="translate(200 200) rotate(-32)"><ellipse rx="172" ry="106" stroke-width="4"/><ellipse rx="136" ry="81" stroke-width="3"/><ellipse rx="100" ry="56" stroke-width="2.5"/><ellipse rx="64" ry="32" stroke-width="2"/><path d="M-46 0H46M-33-12v24M-11-12v24M11-12v24M33-12v24" stroke-width="4" stroke-linecap="round"/></g></svg>`;
  const jusqua = (iso) => Math.ceil((TCM.date(iso) - now) / 864e5);
  const appel = (t) =>
    `<span class="appel relative mt-6 inline-flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.12em]">${t}<i class="fa-solid fa-arrow-right"></i></span>`;
  const cartesUne = await Promise.all([
    (async () => {
      const l = Object.values(L)
        .filter((x) => x.statut && x.statut.etat === "ouverture" && TCM.date(x.statut.date) > now)
        .sort((a, b) => TCM.date(a.statut.date) - TCM.date(b.statut.date))[0];
      if (!l) return "";
      const e = (R.etapes || []).find((x) => x.date === l.statut.date);
      return `<a href="${TCM.lienLigne(l.id)}" class="apparait group relative flex min-h-[25rem] flex-col overflow-hidden p-6 text-white fond-signal tuile-m sm:p-7">
        <div class="courbes absolute inset-0 text-white" style="--courbes-opacite:.18;--courbes-pos:75% 25%"></div>
        <div class="relative flex items-start justify-between gap-3">${TCM.picto(l, 56)}<span class="chiffres bg-volt px-2.5 py-1 text-sm font-black text-tcm-950 tuile-s">J-${jusqua(l.statut.date)}</span></div>
        <p class="relative mt-auto text-[11px] font-bold uppercase tracking-[0.2em] text-white/75">Ouverture le ${TCM.dateFr(l.statut.date)}</p>
        <h3 class="relative mt-2 text-3xl uppercase leading-none">${TCM.esc(l.nom)}</h3>
        <p class="relative mt-3 text-sm text-white/85">${TCM.esc(e ? e.texte : l.depart + " – " + l.terminus)}</p>${appel("Découvrir la ligne")}</a>`;
    })(),
    (async () => {
      const M = await TCM.montagne();
      const sm = TCM.saisonMontagne(M, now);
      const quand =
        sm.etat === "en-cours"
          ? "Jusqu'au " + TCM.dateFr(sm.fin, { annee: false })
          : sm.etat === "a-venir"
            ? "Dès le " + TCM.dateFr(sm.debut, { jour: true, annee: false })
            : "Saison terminée";
      return `<a href="/montagne.html" data-saison="${sm.type}" class="apparait group relative isolate flex min-h-[25rem] flex-col overflow-hidden p-6 text-white tuile-m sm:p-7">
        <img src="/img/photos/montagne-960.webp" alt="" class="photo-saison absolute inset-0 -z-20 h-full w-full object-cover object-[60%_50%] transition-transform duration-700 group-hover:scale-105" loading="lazy">
        <div class="absolute inset-0 -z-10" style="background:linear-gradient(to top, var(--saison-fonce) 30%, transparent 85%)"></div>
        ${sm.type === "hiver" ? '<div class="neige pointer-events-none absolute inset-0 -z-10 opacity-60"></div>' : ""}
        <span class="pastille self-start text-white" style="background:var(--saison)"><i class="fa-solid ${sm.mode.icone || "fa-mountain"}"></i>${TCM.esc(sm.libelle)}</span>
        <p class="mt-auto text-[11px] font-bold uppercase tracking-[0.2em] text-white/75">${quand}</p>
        <h3 class="mt-2 text-3xl uppercase leading-none">${TCM.esc(sm.nom)}</h3>
        <p class="mt-3 text-sm text-white/85">${TCM.esc(sm.mode.accroche || "")}</p>${appel(sm.type === "hiver" ? "Horaires du Skibus" : "Horaires des navettes")}</a>`;
    })().catch(() => ""),
    (async () => {
      const G = await TCM.rugby();
      const m = TCM.prochainMatch(G, now, (x) => x.a && x.b);
      if (!m) return "";
      const c = G.competitions.find((x) => x.id === m.competition) || {};
      const dm = TCM.date(m.date);
      return `<a href="/rugby.html" class="apparait group relative flex min-h-[25rem] flex-col overflow-hidden bg-tcm-950 p-6 text-white tuile-m sm:p-7">${BALLON}
        <div class="relative flex items-start justify-between gap-3"><span class="pastille bg-white/10 text-white"><i class="fa-solid fa-football"></i>Rugby 2027</span><span class="chiffres bg-volt px-2.5 py-1 text-sm font-black text-tcm-950 tuile-s">J-${jusqua(TCM.iso(dm))}</span></div>
        <p class="relative mt-auto text-[11px] font-bold uppercase tracking-[0.2em] text-white/60">${TCM.esc(c.court || "")} · ${TCM.dateFr(m.date, { jour: true, annee: false })} · ${dm.getHours()}h${String(dm.getMinutes()).padStart(2, "0")}</p>
        <h3 class="relative mt-2 text-3xl uppercase leading-none">${TCM.esc(TCM.affiche(m))}</h3>
        <p class="relative mt-3 text-sm text-white/70">Six Nations, Tournoi féminin, Coupe du monde : tous les matchs des Bleus en fan zone place de Jaude.</p>${appel("Le calendrier des Bleus")}</a>`;
    })().catch(() => ""),
    (async () => {
      const V = await TCM.velos();
      const ouvertes = V.filter((v) => v.statut === "ouverte").length;
      const prochaine = V.filter((v) => v.statut === "a venir" && v.ouverture)
        .map((v) => v.ouverture)
        .sort()[0];
      return `<a href="/velos.html" class="apparait group relative flex min-h-[25rem] flex-col overflow-hidden border border-trait bg-carte p-6 tuile-m sm:p-7">
        <div class="flex items-start justify-between gap-3"><span class="grid h-14 w-14 place-items-center bg-tcm-600 text-2xl text-white tuile"><i class="fa-solid fa-bicycle"></i></span>${prochaine && !ouvertes ? `<span class="chiffres bg-tcm-950 px-2.5 py-1 text-sm font-black text-volt tuile-s">J-${jusqua(prochaine)}</span>` : ""}</div>
        <p class="chiffres mt-auto text-7xl font-black leading-none">${V.length}</p>
        <p class="mt-1 text-[11px] font-bold uppercase tracking-[0.2em] text-doux">${ouvertes ? ouvertes + " station" + (ouvertes > 1 ? "s ouvertes" : " ouverte") : prochaine ? "Stations dès le " + TCM.dateFr(prochaine, { annee: false }) : "Stations"}</p>
        <h3 class="mt-3 text-3xl uppercase leading-none">Vélos en libre service</h3>
        <p class="mt-3 text-sm text-doux">Mécaniques et électriques, aux grands pôles du réseau.</p>${appel("Les stations").replace("relative ", "relative text-tcm-600 dark:text-tcm-300 ")}</a>`;
    })().catch(() => ""),
  ]);
  $("#une").innerHTML = cartesUne.filter(Boolean).join("");
  $("#une").className = $("#une").className.replace("xl:grid-cols-4", "xl:grid-cols-" + Math.max(2, Math.min(4, cartesUne.filter(Boolean).length)));

  TCM.observer();
})();
