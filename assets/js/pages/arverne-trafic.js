/* Info trafic Arverne et simulateur d'incidents (arverne-trafic.html) */
(async function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const esc = TCM.esc;
  const hm = ARV.hm;
  let D = null,
    incidents = [],
    filtre = "tous",
    axeFiltre = TCM.param("axe") || "";

  const toast = (txt) => {
    const t = $("#at-toast");
    t.textContent = txt;
    t.classList.remove("opacity-0", "translate-y-4");
    clearTimeout(toast.h);
    toast.h = setTimeout(() => t.classList.add("opacity-0", "translate-y-4"), 2600);
  };
  const copier = async (txt, ok) => {
    try {
      await navigator.clipboard.writeText(txt);
      toast(ok);
    } catch (e) {
      prompt("Copiez le JSON :", txt);
    }
  };

  /* ---------- petits rendus ---------- */
  const tuileTrain = (c, taille = "h-7 min-w-[3.6rem] text-[13px]") => {
    const g = ARV.GAMMES[c.gamme] || ARV.GAMMES.autre;
    return `<span class="arv-chiffres inline-flex ${taille} shrink-0 items-center justify-center gap-1.5 px-2 font-black tuile-s" style="background:${g.couleur};color:${g.texte}"><i class="fa-solid ${g.icone} text-[0.8em] opacity-80"></i>${esc(c.numero)}</span>`;
  };
  const lienTrain = (c) => `/arverne-train.html?n=${encodeURIComponent(c.id)}`;
  const situation = (c) => {
    const e = ARV.ETATS[c.etat] || ARV.ETATS.prevu;
    if (c.etat === "supprime") return `<span class="${e.classe} pastille fond-statut"><i class="fa-solid fa-ban"></i>Supprimé</span>`;
    const out = [];
    if (c.etat === "partiel")
      out.push(
        `<span class="${e.classe} pastille fond-statut"><i class="fa-solid fa-code-branch"></i>${c.terminusReel ? "Terminus " + esc(ARV.gare(c.terminusReel).nom) : "Origine " + esc(ARV.gare(c.origineReelle).nom)}</span>`
      );
    if (c.retard > 0) out.push(`<span class="statut-perturbation pastille fond-statut arv-chiffres"><i class="fa-regular fa-clock"></i>+${c.retard} min</span>`);
    const voie = c.arrets.find((a) => a.voieInitiale !== undefined);
    if (voie) out.push(`<span class="statut-info pastille fond-statut"><i class="fa-solid fa-shuffle"></i>Voie ${esc(voie.voie)} à ${esc(ARV.gare(voie.gare).nom)}</span>`);
    return out.join(" ") || `<span class="statut-ok pastille fond-statut">À l'heure</span>`;
  };
  const periode = (i) => {
    const d = ARV.dateIncident(i.debut),
      f = ARV.dateIncident(i.fin, true);
    const jour = (x) => {
      const auj = new Date();
      auj.setHours(0, 0, 0, 0);
      const k = Math.round((new Date(x).setHours(0, 0, 0, 0) - auj) / 864e5);
      return k === 0 ? "aujourd'hui" : k === 1 ? "demain" : k === -1 ? "hier" : x.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
    };
    return jour(d) === jour(f) ? `${jour(d)}, de ${hm(d)} à ${hm(f)}` : `du ${jour(d)} ${hm(d)} au ${jour(f)} ${hm(f)}`;
  };

  /* ---------- en-tête ---------- */
  function rendreEntete() {
    const e = ARV.etatReseau(incidents);
    $("#at-point").className = `${e.classe} point-statut point-direct mt-2 shrink-0 !h-3 !w-3`;
    const aVenir = incidents.filter((i) => i.statut === "a_venir").length;
    $("#at-resume").innerHTML =
      esc(e.texte) +
      "." +
      (e.nb ? ` ${e.nb} message${e.nb > 1 ? "s" : ""} en cours.` : " Tous les trains circulent comme prévu.") +
      (aVenir ? ` <span class="text-pierre">${aVenir} à venir.</span>` : "");
    $("#at-heure").textContent = hm(new Date());
    $("#at-source").textContent = D.source === "demo" ? "Données de démonstration" : "En direct de Train Empire";
    const jour = D.circulations.filter((c) => c.jour === 0);
    const n = (f) => jour.filter(f).length;
    const ok = n((c) => c.etat === "prevu");
    const K = [
      ["Trains du jour", jour.length, ""],
      ["À l'heure", jour.length ? Math.round((ok / jour.length) * 100) + " %" : "—", "text-calcaire"],
      ["Retardés", n((c) => c.etat === "retard"), "text-[#FF8A4C]"],
      ["Parcours modifiés", n((c) => c.etat === "partiel"), "text-[#F2B33D]"],
      ["Supprimés", n((c) => c.etat === "supprime"), "text-[#FF6B7D]"],
    ];
    $("#at-kpi").innerHTML = K.map(
      ([t, v, cl], i) =>
        `<div class="bg-basalte-2 p-4 ${i === 0 ? "col-span-2 sm:col-span-1" : ""}"><dt class="text-[11px] font-bold uppercase tracking-[0.14em] text-pierre">${t}</dt><dd class="arv-titre arv-chiffres mt-1 text-3xl ${cl}">${v}</dd></div>`
    ).join("");
  }

  /* ---------- état des axes ---------- */
  function rendreAxes() {
    const jour = D.circulations.filter((c) => c.jour === 0);
    $("#at-axes").innerHTML = Object.entries(ARV.AXES)
      .map(([k, nom]) => {
        const axe = +k;
        const trains = jour.filter((c) => c.axe === axe);
        const touches = trains.filter((c) => c.etat !== "prevu");
        const inc = incidents.filter((i) => i.statut === "en_cours" && (i.axes || []).includes(axe) && i.gravite !== "information")[0];
        const generaux = incidents.filter((i) => i.statut === "en_cours" && !(i.axes || []).length && touches.some((c) => (c.incidents || []).includes(i.id)))[0];
        const pire = inc || generaux;
        const g = pire ? ARV.GRAVITES[pire.gravite] : null;
        const classe = !trains.length ? "statut-futur" : g ? g.classe : touches.some((c) => c.etat === "supprime") ? "statut-perturbation" : "statut-ok";
        const texte = !trains.length ? "Pas de train aujourd'hui" : g ? g.nom : touches.length ? `${touches.length} train${touches.length > 1 ? "s" : ""} touché${touches.length > 1 ? "s" : ""}` : "Trafic normal";
        return `<li><button type="button" data-axe="${k}" class="${classe} group flex w-full items-center gap-3 py-3 text-left ${axeFiltre === k ? "font-black" : ""}">
          <span class="arv-chiffres grid h-8 w-8 shrink-0 place-items-center bg-basalte text-xs font-black text-calcaire tuile-s">${k}</span>
          <span class="min-w-0 flex-1"><span class="block truncate text-sm font-bold group-hover:underline">Clermont ⇄ ${esc(nom)}</span><span class="block text-xs text-doux">${esc(texte)}${trains.length ? ` · ${trains.length} trains` : ""}</span></span>
          <span class="point-statut shrink-0 !h-2.5 !w-2.5"></span></button></li>`;
      })
      .join("");
  }

  /* ---------- messages ---------- */
  const FILTRES = [
    ["tous", "Tous"],
    ["en_cours", "En cours"],
    ["a_venir", "À venir"],
    ["simulation", "Simulés"],
  ];
  function rendreMessages() {
    $("#at-filtres").innerHTML = FILTRES.map(
      ([k, n]) =>
        `<button class="onglet !py-1.5 ${filtre === k ? "!border-lave !text-encre" : ""}" role="tab" data-filtre="${k}" aria-selected="${filtre === k}">${n}<span class="ml-1 text-doux">${
          incidents.filter((i) => k === "tous" || i.statut === k || (k === "simulation" && i.simulation)).length
        }</span></button>`
    ).join("");
    const liste = incidents.filter(
      (i) =>
        (filtre === "tous" || i.statut === filtre || (filtre === "simulation" && i.simulation)) && (!axeFiltre || !(i.axes || []).length || (i.axes || []).includes(+axeFiltre))
    );
    if (!liste.length) {
      $("#at-messages").innerHTML = `<div class="carte flex items-center gap-4 p-6"><span class="statut-ok fond-statut grid h-12 w-12 shrink-0 place-items-center text-xl tuile-s"><i class="fa-solid fa-circle-check"></i></span><div><p class="font-black">Aucun message</p><p class="text-sm text-doux">Les trains Arverne circulent normalement${
        axeFiltre ? " sur l'axe " + esc(ARV.AXES[axeFiltre]) : ""
      }. Pour voir les panneaux réagir, lancez un scénario dans le <a class="lien" href="#simulateur">simulateur</a>.</p></div></div>`;
      return;
    }
    $("#at-messages").innerHTML = liste
      .map((i) => {
        const g = ARV.GRAVITES[i.gravite];
        const ca = ARV.CAUSES[i.cause] || ARV.CAUSES.information;
        const trains = D.circulations.filter((c) => (c.incidents || []).includes(i.id)).sort((a, b) => a.heureDepart - b.heureDepart);
        const axes = (i.axes || []).map((a) => `<span class="pastille bg-carte-2 text-doux"><span class="arv-chiffres">${a}</span> ${esc(ARV.AXES[a] || "")}</span>`).join("");
        return `<article id="${esc(i.id)}" class="${g.classe} carte bande-statut scroll-mt-28 p-5 sm:p-6">
          <div class="flex flex-wrap items-center gap-2">
            <span class="pastille fond-statut"><i class="fa-solid ${g.icone}"></i>${g.nom}</span>
            <span class="pastille bg-carte-2 text-doux"><i class="fa-solid ${esc(i.icone || ca.icone)}"></i>${esc(ca.nom)}</span>
            ${i.statut === "a_venir" ? '<span class="pastille bg-carte-2 text-encre"><i class="fa-regular fa-calendar"></i>À venir</span>' : ""}
            ${i.simulation ? '<span class="pastille bg-basalte text-calcaire"><i class="fa-solid fa-flask"></i>Simulation</span>' : ""}
            <span class="ml-auto text-xs text-doux first-letter:uppercase">${esc(periode(i))}</span>
          </div>
          <h3 class="mt-3 text-xl leading-snug">${esc(i.titre || "Information trafic")}</h3>
          ${i.detail ? `<p class="mt-2 text-doux">${esc(i.detail)}</p>` : ""}
          ${i.substitution ? `<p class="mt-3 flex gap-2 bg-carte-2 p-3 text-sm tuile-s"><i class="fa-solid fa-bus mt-0.5 text-tcm-600 dark:text-tcm-300"></i><span>${esc(i.substitution)}</span></p>` : ""}
          ${i.conseil ? `<p class="mt-3 flex gap-2 text-sm"><i class="fa-solid fa-lightbulb mt-0.5 text-lave"></i><span>${esc(i.conseil)}</span></p>` : ""}
          ${axes ? `<div class="mt-4 flex flex-wrap gap-1.5">${axes}</div>` : ""}
          ${
            trains.length
              ? `<details class="mt-4 border-t border-trait pt-3" ${trains.length <= 4 ? "open" : ""}><summary class="cursor-pointer text-sm font-bold">${trains.length} train${trains.length > 1 ? "s" : ""} concerné${trains.length > 1 ? "s" : ""}</summary>
                <ul class="mt-3 space-y-2">${trains
                  .map(
                    (c) => `<li><a href="${lienTrain(c)}" class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm hover:underline">${tuileTrain(c)}<span class="arv-chiffres font-bold">${hm(c.heureDepart)}</span><span class="min-w-0 truncate">${esc(ARV.gare(c.origine).nom)} → ${esc(ARV.gare(c.terminus).nom)}${c.jour ? ' <span class="text-doux">(demain)</span>' : ""}</span><span class="ml-auto">${situation(c)}</span></a></li>`
                  )
                  .join("")}</ul></details>`
              : ""
          }
          ${
            i.simulation
              ? `<div class="mt-4 flex flex-wrap gap-4 border-t border-trait pt-3 text-xs font-bold uppercase tracking-[0.08em]"><button data-retirer="${esc(i.id)}" class="text-lave underline underline-offset-4">Lever l'incident</button><button data-exporter="${esc(i.id)}" class="text-doux underline underline-offset-4 hover:text-encre">Copier le JSON pour publication</button></div>`
              : ""
          }
        </article>`;
      })
      .join("");
  }

  /* ---------- trains touchés ---------- */
  function rendreTrains() {
    const l = D.circulations
      .filter((c) => c.etat !== "prevu" || c.arrets.some((a) => a.voieInitiale !== undefined))
      .filter((c) => !axeFiltre || c.axe === +axeFiltre)
      .filter((c) => c.heureArrivee >= new Date(Date.now() - 3 * 3600e3))
      .sort((a, b) => a.heureDepart - b.heureDepart);
    $("#at-trains").innerHTML =
      l
        .map(
          (c) => `<tr class="align-top">
        <td class="arv-chiffres px-4 py-3 font-black">${hm(c.heureDepart)}${c.jour ? '<span class="block text-[10px] font-bold uppercase text-doux">demain</span>' : ""}</td>
        <td class="px-4 py-3"><a href="${lienTrain(c)}" class="inline-flex">${tuileTrain(c)}</a></td>
        <td class="px-4 py-3"><span class="font-bold">${esc(ARV.gare(c.origine).nom)} → ${esc(ARV.gare(c.terminus).nom)}</span><span class="block text-xs text-doux">${esc(c.message || "")}</span></td>
        <td class="px-4 py-3"><div class="flex flex-wrap gap-1">${situation(c)}</div></td></tr>`
        )
        .join("") || `<tr><td colspan="4" class="px-4 py-8 text-center text-doux">Aucun train touché${axeFiltre ? " sur cet axe" : ""} : tout circule comme prévu.</td></tr>`;
  }

  /* ====================================================================================
     Simulateur
     ==================================================================================== */
  const S = ARV.simulation;
  let choix = "panne",
    graine = 0,
    brouillon = null,
    ordre = {};
  const DUREES_MIN = [30, 45, 60, 90, 120, 180];
  const DUREES_H = [2, 4, 6, 8, 12, 24];
  const PLAGES = {
    "09:30-16:30": "En journée, 9 h 30 à 16 h 30",
    "05:00-12:00": "Matinée, 5 h à 12 h",
    "20:30-23:59": "Soirée, après 20 h 30",
    "00:00-23:59": "Toute la journée",
  };

  const select = (nom, libelle, options, val) =>
    `<label class="grid gap-1 text-[11px] font-bold uppercase tracking-[0.12em] text-pierre">${libelle}<select name="${nom}" class="h-11 w-full border border-calcaire/15 bg-basalte px-3 text-sm font-normal normal-case tracking-normal text-calcaire tuile-s focus:border-lave focus:outline-none">${options
      .map(([v, t, dis]) => `<option value="${esc(v)}" ${String(v) === String(val ?? "") ? "selected" : ""} ${dis ? "disabled" : ""}>${esc(t)}</option>`)
      .join("")}</select></label>`;

  function champs(s) {
    const maintenant = new Date();
    const trains = D.circulations
      .filter((c) => c.heureArrivee >= maintenant && c.etat !== "supprime")
      .sort((a, b) => a.heureDepart - b.heureDepart)
      .slice(0, 40);
    const axesOk = Object.keys(ordre).map(Number);
    const axeSel = $("#sim-form [name=axe]")?.value || (s.cle === "meteo" ? (axesOk.includes(3) ? 3 : axesOk[0]) : axesOk[0]);
    const html = [];
    for (const p of s.parametres) {
      if (p === "train")
        html.push(
          select(
            "train",
            "Train",
            [["", "Le prochain train en route"], ...trains.map((c) => [c.id, `${hm(c.heureDepart)}${c.jour ? " (demain)" : ""} · ${ARV.libelle(c)} · ${ARV.gare(c.origine).nom} → ${ARV.gare(c.terminus).nom}`])],
            ""
          )
        );
      if (p === "niveau") html.push(select("niveau", "Gravité", Object.entries(s.niveaux), "leger"));
      if (p === "axe")
        html.push(
          select(
            "axe",
            "Axe",
            Object.entries(ARV.AXES).map(([k, n]) => [k, `${k} · Clermont ⇄ ${n}${axesOk.includes(+k) ? "" : " (aucun train)"}`, !axesOk.includes(+k)]),
            axeSel
          )
        );
      if (p === "troncon") {
        const o = ordre[axeSel] || [];
        const paires = [];
        for (let i = 0; i < o.length - 1; i++) paires.push([o[i] + "|" + o[i + 1], `${ARV.gare(o[i]).nom} – ${ARV.gare(o[i + 1]).nom}`]);
        for (let i = 0; i < o.length - 2; i++) paires.push([o[i] + "|" + o[i + 2], `${ARV.gare(o[i]).nom} – ${ARV.gare(o[i + 2]).nom}`]);
        html.push(select("troncon", "Tronçon", [["", "Choisi selon le scénario"], ...paires], ""));
      }
      if (p === "phenomene") html.push(select("phenomene", "Phénomène", Object.entries(s.phenomenes).map(([k, v]) => [k, v.nom]), "neige"));
      if (p === "intensite") html.push(select("intensite", "Intensité", Object.entries(s.intensites), "forte"));
      if (p === "nature") html.push(select("nature", "Nature", Object.entries(s.natures), "animal"));
      if (p === "duree")
        html.push(
          s.cle === "meteo"
            ? select("duree", "Durée", DUREES_H.map((h) => [h, h + " h"]), 6)
            : select("duree", "Durée estimée", [["", "Tirée au sort"], ...DUREES_MIN.map((m) => [m, m < 60 ? m + " min" : m / 60 + " h" + (m % 60 ? " " + (m % 60) : "")])], "")
        );
      if (p === "plage") html.push(select("plage", "Plage horaire", Object.entries(PLAGES), "09:30-16:30"));
      if (p === "jour") html.push(select("jour", "Jour", [["0", "Aujourd'hui"], ["1", "Demain"]], "0"));
      if (p === "taux") html.push(select("taux", "Ampleur", Object.entries(s.taux), "0.5"));
      if (p === "gare") html.push(select("gare", "Gare", D.gares.map((g) => [g, g]), ARV.SIEGE));
      if (p === "voie") html.push(`<label class="grid gap-1 text-[11px] font-bold uppercase tracking-[0.12em] text-pierre">Nouvelle voie<input name="voie" placeholder="Au choix du régulateur" class="h-11 w-full border border-calcaire/15 bg-basalte px-3 text-sm font-normal normal-case tracking-normal text-calcaire tuile-s placeholder:text-pierre focus:border-lave focus:outline-none"></label>`);
    }
    return `<div class="grid gap-3 sm:grid-cols-2">${html.join("")}</div>`;
  }
  const lireForm = () => {
    const f = new FormData($("#sim-form"));
    const p = Object.fromEntries([...f.entries()].filter(([, v]) => v !== ""));
    if (p.troncon) p.entre = p.troncon.split("|");
    delete p.troncon;
    return p;
  };

  function rendreScenarios() {
    $("#sim-scenarios").innerHTML = S.SCENARIOS.map(
      (s) => `<button type="button" role="radio" aria-checked="${s.cle === choix}" data-scenario="${s.cle}" class="group flex h-full flex-col gap-2 border p-4 text-left transition tuile ${
        s.cle === choix ? "border-lave bg-basalte-2" : "border-calcaire/10 hover:border-calcaire/40"
      }">
        <span class="flex items-center gap-3"><span class="grid h-9 w-9 shrink-0 place-items-center tuile-s ${s.cle === choix ? "bg-lave text-white" : "bg-basalte-2 text-lave-vif"}"><i class="fa-solid ${s.icone}"></i></span><span class="font-black uppercase tracking-[0.04em]">${esc(s.nom)}</span></span>
        <span class="text-sm text-calcaire/65">${esc(s.resume)}</span></button>`
    ).join("");
    $("#sim-journees").innerHTML = Object.entries(S.JOURNEES)
      .map(
        ([k, j]) =>
          `<button type="button" data-journee="${k}" title="${esc(j.resume)}" class="bouton !h-10 !px-4 border border-calcaire/25 text-calcaire hover:border-lave hover:bg-lave"><i class="fa-solid ${k === "hiver" ? "fa-snowflake" : k === "noire" ? "fa-skull" : "fa-dice"}"></i>${esc(j.nom)}</button>`
      )
      .join("");
  }
  function rendreForm() {
    const s = S.scenario(choix);
    $("#sim-titre").innerHTML = `<i class="fa-solid ${s.icone} mr-2 text-lave-vif"></i>${esc(s.nom)}`;
    $("#sim-champs").innerHTML = champs(s);
    apercu();
  }
  function apercu() {
    graine++;
    brouillon = S.generer(choix, D.circulations, lireForm());
    const el = $("#sim-apercu");
    if (!brouillon) {
      el.innerHTML = `<p class="text-[#FF8A4C]">Aucun train ne correspond à ces réglages. Choisissez un autre axe ou un autre train.</p>`;
      return;
    }
    const imp = S.impact(brouillon, D.circulations);
    const g = ARV.GRAVITES[brouillon.gravite];
    const n = (e) => imp.filter((c) => c.etat === e).length;
    el.innerHTML = `<p class="font-bold text-calcaire">${esc(brouillon.titre)}</p>
      <p class="mt-1 text-calcaire/70">${esc(brouillon.detail || "")}</p>
      <p class="mt-3 flex flex-wrap gap-1.5"><span class="${g.classe} pastille fond-statut">${g.nom}</span><span class="pastille bg-basalte text-calcaire/80">${esc(periode(brouillon))}</span></p>
      <p class="mt-3 text-calcaire">${imp.length ? `<strong>${imp.length}</strong> train${imp.length > 1 ? "s" : ""} touché${imp.length > 1 ? "s" : ""}` : "Aucun train touché pour l'instant (aucune circulation dans la fenêtre)"}${
        imp.length ? ` : ${[n("supprime") && n("supprime") + " supprimé(s)", n("partiel") && n("partiel") + " limité(s)", n("retard") && n("retard") + " retardé(s)"].filter(Boolean).join(", ") || "changements de voie"}` : ""
      }.</p>
      ${
        imp.length
          ? `<ul class="mt-2 max-h-48 space-y-1.5 overflow-y-auto pr-1">${imp
              .slice(0, 30)
              .map(
                (c) =>
                  `<li class="flex items-center gap-2 text-xs">${tuileTrain(c, "h-6 min-w-[3.2rem] text-[11px]")}<span class="arv-chiffres">${hm(c.heureDepart)}</span><span class="min-w-0 flex-1 truncate text-calcaire/70">${esc(c.messages.map((m) => m.texte).join(" · "))}</span></li>`
              )
              .join("")}</ul>`
          : ""
      }`;
  }

  function rendreActives() {
    const l = S.lire();
    $("#sim-actives").innerHTML =
      l
        .map((i) => {
          const g = ARV.GRAVITES[i.gravite] || ARV.GRAVITES.perturbation;
          const st = ARV.statutIncident(i);
          return `<li class="${g.classe} flex items-start gap-3 border border-calcaire/10 p-3 tuile-s"><span class="point-statut mt-1.5 shrink-0"></span><span class="min-w-0 flex-1"><a href="#${esc(i.id)}" class="block truncate text-sm font-bold hover:underline">${esc(i.titre)}</a><span class="block text-xs text-pierre">${
            st === "termine" ? "Terminé" : st === "a_venir" ? "À venir" : "En cours"
          } · ${esc(periode(i))}</span></span><button data-exporter="${esc(i.id)}" class="grid h-8 w-8 shrink-0 place-items-center text-pierre hover:text-calcaire" title="Copier le JSON pour publication" aria-label="Copier le JSON"><i class="fa-regular fa-copy"></i></button><button data-retirer="${esc(i.id)}" class="grid h-8 w-8 shrink-0 place-items-center text-pierre hover:text-lave-vif" title="Lever l'incident" aria-label="Lever l'incident"><i class="fa-solid fa-xmark"></i></button></li>`;
        })
        .join("") || `<li class="border border-dashed border-calcaire/15 p-4 text-sm text-pierre tuile-s">Aucune simulation. Le réseau tourne avec les seuls incidents publiés.</li>`;
  }

  /* ---------- chargement et rafraîchissement ---------- */
  async function charger(recharger) {
    D = await ARV.donnees({ recharger });
    D.gares = await ARV.gares();
    ordre = S.ordreAxes(D.circulations);
    incidents = await ARV.incidents();
    rendreEntete();
    rendreAxes();
    rendreMessages();
    rendreTrains();
    rendreActives();
  }
  try {
    await charger(false);
  } catch (e) {
    console.error(e);
    $("#at-resume").textContent = "L'état du trafic Arverne est momentanément indisponible.";
    return;
  }
  const sel = $("#at-axe");
  sel.innerHTML += Object.entries(ARV.AXES)
    .map(([k, n]) => `<option value="${k}">${k} · ${esc(n)}</option>`)
    .join("");
  sel.value = axeFiltre;
  rendreScenarios();
  rendreForm();

  const majAxe = (k) => {
    axeFiltre = k;
    sel.value = k;
    history.replaceState(null, "", (k ? "?axe=" + k : location.pathname) + location.hash);
    rendreAxes();
    rendreMessages();
    rendreTrains();
  };
  sel.addEventListener("change", () => majAxe(sel.value));
  $("#at-axes").addEventListener("click", (e) => {
    const b = e.target.closest("[data-axe]");
    if (b) majAxe(axeFiltre === b.dataset.axe ? "" : b.dataset.axe);
  });
  $("#at-filtres").addEventListener("click", (e) => {
    const b = e.target.closest("[data-filtre]");
    if (!b) return;
    filtre = b.dataset.filtre;
    rendreMessages();
  });
  document.addEventListener("click", (e) => {
    const r = e.target.closest("[data-retirer]");
    if (r) {
      S.retirer(r.dataset.retirer);
      toast("Incident levé");
    }
    const x = e.target.closest("[data-exporter]");
    if (x) {
      const i = S.lire().find((k) => k.id === x.dataset.exporter);
      if (i) copier(JSON.stringify(S.exporter(i), null, 2), "JSON copié : collez-le dans data/arverne/incidents.json");
    }
  });
  $("#sim-scenarios").addEventListener("click", (e) => {
    const b = e.target.closest("[data-scenario]");
    if (!b) return;
    choix = b.dataset.scenario;
    rendreScenarios();
    rendreForm();
  });
  $("#sim-champs").addEventListener("change", (e) => {
    if (e.target.name === "axe") $("#sim-champs").innerHTML = champs(S.scenario(choix));
    apercu();
  });
  $("#sim-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!brouillon) return toast("Rien à déclencher avec ces réglages");
    S.ajouter(brouillon);
    toast("Incident déclenché : panneaux et calculateur mis à jour");
    apercu();
  });
  document.querySelector("[data-sim=tirer]").addEventListener("click", apercu);
  document.querySelector("[data-sim=vider]").addEventListener("click", () => {
    S.vider();
    toast("Simulation arrêtée : retour au trafic publié");
  });
  document.querySelector("[data-sim=exporter-tout]").addEventListener("click", () => {
    const l = S.lire().map(S.exporter);
    if (!l.length) return toast("Aucune simulation à copier");
    copier(JSON.stringify({ incidents: l }, null, 2), `${l.length} incident${l.length > 1 ? "s" : ""} copié${l.length > 1 ? "s" : ""}`);
  });
  $("#sim-journees").addEventListener("click", (e) => {
    const b = e.target.closest("[data-journee]");
    if (!b) return;
    const l = S.journee(b.dataset.journee, D.circulations);
    S.ajouter(l);
    toast(`${S.JOURNEES[b.dataset.journee].nom} : ${l.length} incident${l.length > 1 ? "s" : ""} déclenché${l.length > 1 ? "s" : ""}`);
  });

  /* toute modification de la simulation (ici ou dans un autre onglet) recharge l'état */
  window.addEventListener("arverne:incidents", async () => {
    await charger(true);
    apercu();
  });
  setInterval(() => charger(true).catch(() => {}), 60000);

  /* état du réseau urbain dans l'encart */
  TCM.etatReseau?.()
    .then((e) => {
      const el = document.querySelector("[data-etat-tcm]");
      if (el) el.textContent = e.texte;
    })
    .catch(() => {});
  if (location.hash && location.hash !== "#simulateur") setTimeout(() => document.querySelector(location.hash)?.scrollIntoView({ behavior: "smooth" }), 200);
})();
