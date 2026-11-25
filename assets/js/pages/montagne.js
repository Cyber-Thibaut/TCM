/* Navettes montagne (data/montagne.json) : la même page bascule entre le Skibus (hiver) et les navettes VTT (été).
   Saison du jour choisie toute seule ; la bascule permet de consulter l'autre (lien partageable : ?saison=ete). */
(async function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const M = await TCM.montagne();
  const page = $("main[data-saison]");
  const auj = new Date();
  const duJour = TCM.saisonMontagne(M, auj);
  const hhmm = (m) => Math.floor(m / 60) + "h" + String(m % 60).padStart(2, "0");
  const enMin = (x) => {
    const [h, m] = x.split(":").map(Number);
    return h * 60 + m;
  };
  /* la saison d'un type (hiver ou été) à consulter : celle en cours ou la prochaine, sinon la dernière connue */
  const saisonDe = (type) => {
    const j = TCM.iso(auj);
    const liste = M.saisons.filter((s) => s.type === type).sort((a, b) => (a.debut < b.debut ? -1 : 1));
    return liste.find((s) => s.fin >= j) || liste[liste.length - 1];
  };
  /* jour de service : dans la saison, et vacances scolaires, week-end ou jour férié */
  const service = async (s, d) => {
    const j = TCM.iso(d);
    if (j < s.debut || j > s.fin) return false;
    const p = await TCM.periodeDu(d);
    return p.vacances || p.jour !== "semaine";
  };
  const prochainJour = async (s, depuis) => {
    const d0 = new Date(Math.max(depuis.getTime(), TCM.date(s.debut).getTime()));
    for (let k = 0; k < 200; k++) {
      const d = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + k);
      if (TCM.iso(d) > s.fin) return null;
      if (await service(s, d)) return d;
    }
    return null;
  };

  const rendre = async (type) => {
    const auj = new Date();
    const s = saisonDe(type);
    const mode = M.modes[type];
    const lignes = M.lignes.filter((l) => !l.seulement || l.seulement === type).filter((l) => l[type]);
    const j = TCM.iso(auj);
    const etat = j >= s.debut && j <= s.fin ? "en-cours" : j < s.debut ? "a-venir" : "terminee";
    page.dataset.saison = type;
    document.querySelectorAll("[data-saison-choix]").forEach((b) => b.setAttribute("aria-checked", b.dataset.saisonChoix === type));
    $("#m-titre").textContent = mode.titre;
    $("#m-libelle").textContent = "Navettes montagne · " + s.libelle;
    $("#m-accroche").textContent = mode.accroche;
    $("#m-condition").textContent =
      `${lignes.length} ligne${lignes.length > 1 ? "s" : ""} au départ de Clermont-Ferrand, du ${TCM.dateFr(s.debut, { annee: false })} au ${TCM.dateFr(s.fin)}. ${mode.condition}`;
    $("#m-bascule-note").textContent =
      type === duJour.type && duJour.etat === "en-cours"
        ? "Saison en cours."
        : duJour.etat === "en-cours"
          ? `En ce moment : ${duJour.nom}, ${duJour.libelle.charAt(0).toLowerCase() + duJour.libelle.slice(1)}.`
          : `Prochaine saison : ${duJour.nom}, dès le ${TCM.dateFr(duJour.debut, { jour: true, annee: false })}.`;
    const url = new URL(location.href);
    if (type === duJour.type) url.searchParams.delete("saison");
    else url.searchParams.set("saison", type);
    history.replaceState(null, "", url);

    /* carte d'état : aujourd'hui, prochain départ, ouverture */
    const pj = await prochainJour(s, auj);
    const premier = Math.min(...lignes.map((l) => enMin(l[type].aller[0])));
    let tete, corps;
    if (etat === "a-venir") {
      const n = Math.ceil((TCM.date(s.debut) - auj) / 864e5);
      tete = `<span class="pastille text-white" style="background:var(--saison)"><i class="fa-solid fa-calendar"></i>Ouverture J-${n}</span>`;
      corps = `<p class="mt-5 text-3xl font-black uppercase leading-tight">${TCM.dateFr(s.debut, { jour: true, annee: false })}</p><p class="mt-2 text-doux">Premier départ de la gare de Clermont-Ferrand à ${hhmm(premier)}.${s.provisoire ? " Dates provisoires." : ""}</p>`;
    } else if (etat === "terminee") {
      tete = `<span class="pastille bg-carte-2 text-doux"><i class="fa-solid fa-flag-checkered"></i>Saison terminée</span>`;
      corps = `<p class="mt-5 text-3xl font-black uppercase leading-tight">À la saison prochaine</p><p class="mt-2 text-doux">Les dates seront publiées ici.</p>`;
    } else {
      const ok = await service(s, auj);
      const reste = ok && lignes.some((l) => l[type].aller.some((h) => enMin(h) > auj.getHours() * 60 + auj.getMinutes()));
      tete = ok
        ? `<span class="pastille fond-statut statut-ok"><span class="point-statut point-direct"></span>En service aujourd'hui</span>`
        : `<span class="pastille bg-carte-2 text-doux"><i class="fa-solid fa-moon"></i>Pas de navette aujourd'hui</span>`;
      const suivant = ok && reste ? auj : await prochainJour(s, new Date(auj.getFullYear(), auj.getMonth(), auj.getDate() + 1));
      corps = suivant
        ? `<p class="mt-5 text-sm font-bold uppercase tracking-[0.14em] text-doux">Prochain départ</p><p class="mt-1 text-3xl font-black uppercase leading-tight">${TCM.iso(suivant) === j ? "Aujourd'hui" : TCM.dateFr(suivant, { jour: true, annee: false })}</p><p class="mt-2 text-doux">Depuis la gare de Clermont-Ferrand, dès ${hhmm(premier)}. Saison jusqu'au ${TCM.dateFr(s.fin, { annee: false })}.</p>`
        : `<p class="mt-5 text-3xl font-black uppercase leading-tight">Dernier jour de la saison</p>`;
    }
    $("#m-etat").innerHTML =
      `<div class="flex items-center justify-between gap-3"><p class="text-[11px] font-bold uppercase tracking-[0.2em] text-doux">${TCM.esc(mode.titre)}</p>${tete}</div>${corps}
      <div class="mt-6 grid grid-cols-3 gap-px overflow-hidden bg-trait tuile">${[
        [lignes.length, "lignes"],
        [lignes.reduce((n, l) => n + l[type].aller.length, 0), "départs / jour"],
        [Math.min(...lignes.filter((l) => /clermont/i.test(l.arrets[0].nom)).map((l) => l.arrets[l.arrets.length - 1].min)) + " min", "dès Clermont"],
      ]
        .map(
          ([v, t]) =>
            `<div class="bg-carte-2 px-3 py-3 text-center"><p class="chiffres text-2xl font-black leading-none">${v}</p><p class="mt-1 text-[10px] font-bold uppercase tracking-[0.12em] text-doux">${t}</p></div>`
        )
        .join("")}</div>`;

    /* bande des prochains jours */
    const depart = etat === "a-venir" ? TCM.date(s.debut) : auj;
    const jours = [];
    for (let k = 0; k < 14; k++) {
      const d = new Date(depart.getFullYear(), depart.getMonth(), depart.getDate() + k);
      jours.push([d, await service(s, d)]);
    }
    $("#m-jours").innerHTML = jours
      .map(
        ([d, ok]) =>
          `<li class="relative flex w-16 shrink-0 flex-col items-center gap-1 border py-3 tuile-s ${ok ? "border-transparent text-white" : "border-trait text-doux"}" style="${ok ? "background:var(--saison)" : ""}"><span class="text-[10px] font-bold uppercase tracking-[0.12em]">${TCM.JOURS[d.getDay()].slice(0, 3)}</span><span class="chiffres text-xl font-black leading-none">${d.getDate()}</span><i class="fa-solid ${ok ? mode.icone : "fa-minus"} text-xs"></i><span class="sr-only">${ok ? "navettes" : "pas de navette"}</span></li>`
      )
      .join("");

    /* lignes : tracé, horaires aller et retour */
    $("#m-lignes").innerHTML = lignes
      .map((l) => {
        const h = l[type];
        const tot = l.arrets[l.arrets.length - 1].min;
        const puce = `<span class="grid h-12 w-12 shrink-0 place-items-center text-lg font-black text-white tuile-s" style="background:var(--saison)">${l.id}</span>`;
        const arrets = l.arrets
          .map(
            (a, i) =>
              `<li class="relative flex items-center gap-4 py-2 pl-8"><span class="absolute left-[7px] top-1/2 h-3.5 w-3.5 -translate-y-1/2 border-[3px] bg-carte ${i === 0 || i === l.arrets.length - 1 ? "rounded-none" : "rounded-full"}" style="border-color:var(--saison)"></span><span class="min-w-0 flex-1 ${i === 0 || i === l.arrets.length - 1 ? "font-black uppercase" : "font-bold"}">${TCM.esc(a.nom)}${a.pr ? ' <span class="pastille ml-1 bg-tcm-600 !py-0.5 text-white">P+R</span>' : ""}</span><span class="chiffres text-xs font-bold text-doux">${a.min ? "+" + a.min + " min" : "départ"}</span></li>`
          )
          .join("");
        const horaires = (
          titre,
          liste,
          de,
          a
        ) => `<div><p class="text-[11px] font-bold uppercase tracking-[0.14em] text-doux">${titre}</p><p class="mt-1 text-xs text-doux">${TCM.esc(de)} → ${TCM.esc(a)}</p>
          <ul class="mt-3 flex flex-wrap gap-1.5">${liste
            .map(
              (x) =>
                `<li class="chiffres bg-carte-2 px-2.5 py-1.5 text-sm font-black tuile-s">${hhmm(enMin(x))}<span class="ml-1.5 font-bold text-doux">→ ${hhmm(enMin(x) + tot)}</span></li>`
            )
            .join("")}</ul></div>`;
        return `<article class="carte flex flex-col p-6 sm:p-8">
          <div class="flex items-center gap-4">${puce}<div class="min-w-0"><h3 class="text-2xl uppercase leading-none">${TCM.esc(l.nom)}</h3><p class="mt-1 text-sm text-doux">${tot} min de bout en bout${l.seulement ? " · l'été seulement" : ""}</p></div></div>
          <ol class="relative mt-6 before:absolute before:bottom-4 before:left-[13px] before:top-4 before:w-[3px] before:bg-[var(--saison)]">${arrets}</ol>
          <div class="mt-6 grid gap-6 border-t border-trait pt-6 sm:grid-cols-2">${horaires("Aller", h.aller, l.arrets[0].nom, l.arrets[l.arrets.length - 1].nom)}${horaires("Retour", h.retour, l.arrets[l.arrets.length - 1].nom, l.arrets[0].nom)}</div>
        </article>`;
      })
      .join("");

    /* atouts, tarifs, conseils */
    $("#m-atouts-titre").textContent = type === "hiver" ? "Pensé pour la glisse" : "Pensé pour le vélo";
    $("#m-atouts").innerHTML = mode.atouts
      .map(
        (a) =>
          `<div class="flex flex-col bg-carte p-6 tuile-m sm:p-8"><span class="grid h-14 w-14 place-items-center text-2xl text-white tuile" style="background:var(--saison)"><i class="fa-solid ${a.icone}"></i></span><h3 class="mt-8 text-xl uppercase leading-tight">${TCM.esc(a.titre)}</h3><p class="mt-2 text-doux">${TCM.esc(a.texte)}</p></div>`
      )
      .join("");
    $("#m-tarifs").innerHTML = mode.tarifs
      .map(
        (t) =>
          `<div class="bg-carte p-6"><p class="text-sm font-bold uppercase tracking-[0.12em] text-doux">${TCM.esc(t.nom)}</p><p class="chiffres mt-3 text-4xl font-black">${TCM.euros(t.prix)}</p><p class="mt-2 text-sm text-doux">${TCM.esc(t.detail || "")}</p></div>`
      )
      .join("");
    $("#m-conseils").innerHTML = mode.conseils
      .map(
        (c, i) =>
          `<li class="flex gap-4 border-b border-trait py-5"><span class="chiffres text-sm font-black" style="color:var(--saison)">0${i + 1}</span><p>${TCM.esc(c)}</p></li>`
      )
      .join("");
  };

  const voulu = TCM.param("saison");
  await rendre(["hiver", "ete"].includes(voulu) ? voulu : duJour.type);
  document.querySelector("[role=radiogroup]").addEventListener("click", (e) => {
    const b = e.target.closest("[data-saison-choix]");
    if (b && b.dataset.saisonChoix !== page.dataset.saison) rendre(b.dataset.saisonChoix);
  });
  document.querySelector("[role=radiogroup]").addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      const t = page.dataset.saison === "hiver" ? "ete" : "hiver";
      rendre(t).then(() => document.querySelector(`[data-saison-choix="${t}"]`).focus());
    }
  });
  setInterval(() => rendre(page.dataset.saison), 5 * 60000);
})();
