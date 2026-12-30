/* Arverne — fiche d'un train : arverne-train.html?n=<numéro ou id de circulation>&j=<jour>
   Arrêts avec heures prévues/réelles, position en direct, composition (livrée), tarifs, correspondances. */
(async function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const P = ARV.P,
    esc = P.esc;
  const n = (P.param("n") || "").trim();
  const jParam = P.param("j");

  let D = await P.donnees();

  /* une circulation : id exact (1101-0), sinon numéro + jour, sinon la prochaine qui n'est pas arrivée */
  const trouver = () => {
    const C = D.circulations;
    let c = C.find((x) => x.id === n);
    if (c) return c;
    const memes = C.filter((x) => x.numero === n).sort((a, b) => a.jour - b.jour);
    if (jParam != null) c = memes.find((x) => String(x.jour) === jParam);
    return c || memes.find((x) => (x.arrets[x.arrets.length - 1].heureArriveeReelle || x.heureArrivee) > new Date()) || memes[0] || null;
  };
  let c = trouver();

  $("#train-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = $("#train-num").value.trim();
    if (v) location.href = "/arverne-train.html?n=" + encodeURIComponent(v);
  });

  if (!c) {
    document.title = "Train introuvable — Arverne";
    $("#train-titre").textContent = n ? "Train " + n + " introuvable" : "Quel train ?";
    $("#train-resume").textContent = "Ce numéro ne circule ni aujourd'hui ni demain.";
    document.querySelector("main > .conteneur.grid > section").hidden = true;
    const now = new Date();
    const prochains = D.circulations.filter((x) => x.heureDepart > now).sort((a, b) => a.heureDepart - b.heureDepart).slice(0, 12);
    $("#train-inconnu").hidden = false;
    $("#train-inconnu").innerHTML = `<p class="surtitre mb-4">Prochains trains Arverne</p><div class="flex flex-wrap justify-center gap-2">${prochains
      .map((x) => `<a href="${P.lienTrain(x)}" class="carte-lien flex items-center gap-2 px-3 py-2 text-sm">${P.etiquette(x, { taille: "s" })}<span class="arv-num font-bold text-encre">${P.hm(x.heureDepart)}</span><span>${esc(P.nomGare(x.terminus))}</span></a>`)
      .join("")}</div>`;
    return;
  }

  /* ---------- en-tête ---------- */
  const entete = () => {
    const G = P.gamme(c);
    document.title = `${ARV.libelle(c)} ${P.nomGare(c.origine)} → ${P.nomGare(c.terminus)} — Arverne`;
    $("#train-etiquette").innerHTML = `${P.etiquette(c, { taille: "l", sombre: true })}<span class="text-sm text-calcaire/60"><span class="font-bold" style="color:${esc(ARV.filiale(c).couleur === "#1E2229" ? "#E9E6E1" : ARV.filiale(c).couleur)}"><i class="fa-solid ${esc(ARV.filiale(c).icone)} mr-1"></i>${esc(ARV.filiale(c).nom)}</span> · ${esc(G.accroche)}${c.axe && ARV.AXES[c.axe] ? " · axe " + esc(ARV.AXES[c.axe]) : ""}</span>`;
    $("#train-titre").innerHTML = `${esc(P.nomGare(c.origine))} <span class="text-lave">→</span> ${esc(P.nomGare(c.terminus))}`;
    const dur = P.minutes(c.heureArrivee, c.heureDepart);
    const nb = c.arrets.length - 2;
    $("#train-resume").innerHTML = [
      `<span class="capitalize">${esc(P.libelleJour(c.heureDepart))}</span>`,
      `départ <b class="text-calcaire">${P.hm(c.heureDepart)}</b>`,
      `arrivée <b class="text-calcaire">${P.hm(c.heureArrivee)}</b>`,
      P.duree(dur),
      nb > 0 ? nb + " arrêt" + (nb > 1 ? "s" : "") + " intermédiaire" + (nb > 1 ? "s" : "") : "sans arrêt",
    ].join('<span class="mx-2 text-calcaire/30">·</span>');
    const jours = D.circulations.filter((x) => x.numero === c.numero).sort((a, b) => a.jour - b.jour);
    $("#train-jours").innerHTML =
      jours.length > 1
        ? jours
            .map(
              (x) =>
                `<a href="${P.lienTrain(x)}" class="tuile-s px-3 py-1.5 text-xs font-bold uppercase tracking-[0.08em] ${x.id === c.id ? "bg-calcaire text-basalte" : "border border-calcaire/25 text-calcaire/75 hover:border-calcaire"}">${esc(P.libelleJour(x.heureDepart))}</a>`
            )
            .join("")
        : "";
  };

  /* ---------- bandeau d'état ---------- */
  const bandeauEtat = (pos) => {
    const now = new Date();
    let cls = "statut-ok",
      ico = "fa-circle-check",
      titre,
      detail = c.message || "";
    if (c.etat === "supprime") {
      cls = "statut-interruption";
      ico = "fa-circle-xmark";
      titre = "Train supprimé";
    } else if (c.etat === "partiel") {
      cls = "statut-perturbation";
      ico = "fa-route";
      titre = `Parcours limité : ${P.nomGare(P.origineReelle(c))} → ${P.nomGare(P.terminusReel(c))}`;
    } else if ((c.retard || 0) > 0) {
      cls = "statut-perturbation";
      ico = "fa-clock";
      titre = `Retard de ${c.retard} min`;
    } else titre = "À l'heure";
    if (c.etat === "partiel" && c.retard > 0) titre += ` · retard ${c.retard} min`;
    let pos_ = "";
    if (pos.etat === "avant") pos_ = pos.dans <= 60 ? `Départ de ${P.nomGare(c.arrets[0].gare)} dans ${pos.dans} min` : `Départ de ${P.nomGare(c.arrets[0].gare)} à ${P.hmh(c.arrets[0].heureDepartReelle)}`;
    else if (pos.etat === "quai") pos_ = `À quai à ${P.nomGare(c.arrets[pos.i].gare)}`;
    else if (pos.etat === "route") pos_ = `Entre ${P.nomGare(c.arrets[pos.i].gare)} et ${P.nomGare(c.arrets[pos.i + 1].gare)}`;
    else if (pos.etat === "arrive") pos_ = `Arrivé à ${P.nomGare(P.terminusReel(c))}`;
    $("#train-etat").innerHTML = `<div class="${cls} fond-statut border-b border-trait"><div class="conteneur flex flex-wrap items-center gap-x-6 gap-y-1 py-3 text-sm">
      <p class="font-black uppercase tracking-[0.06em]"><i class="fa-solid ${ico} mr-2"></i>${esc(titre)}</p>
      ${pos_ && c.etat !== "supprime" ? `<p class="font-bold text-encre"><span class="point-statut point-direct mr-2"></span>${esc(pos_)}</p>` : ""}
      ${detail ? `<p class="text-encre/80">${esc(detail)}</p>` : ""}
      ${ARV.horsLigne(D) ? `<p class="ml-auto text-xs text-doux"><i class="fa-solid fa-flask mr-1"></i>${esc(ARV.libelleSource(D))}</p>` : ""}
    </div></div>`;
    $("#train-maj").textContent = P.hmh(now);
  };

  /* ---------- frise des arrêts ---------- */
  const corresp = {};
  const autresAxes = ARV.axesParGare(D.circulations);
  const frise = async (pos) => {
    const A = c.arrets;
    const tcm = await Promise.all(A.map((a) => P.arretTCM(a.gare).catch(() => null)));
    const html = A.map((a, i) => {
      const prem = i === 0,
        der = i === A.length - 1;
      const passe = (pos.etat === "route" && i <= pos.i) || (pos.etat === "quai" && i < pos.i) || pos.etat === "arrive";
      const h = (prevue, reelle) => {
        if (!prevue) return "";
        const r = reelle ? P.minutes(reelle, prevue) : 0;
        const est = a.estime ? '<span class="mr-0.5 text-doux">≈</span>' : "";
        if (r > 0 && !a.supprime && c.etat !== "supprime")
          return `<span class="block"><span class="font-black text-lave">${est}${P.hm(reelle)}</span> <s class="text-xs text-doux">${P.hm(prevue)}</s></span>`;
        return `<span class="block font-black">${est}${P.hm(prevue)}</span>`;
      };
      let heures;
      if (prem) heures = h(a.heureDepart, a.heureDepartReelle);
      else if (der) heures = h(a.heureArrivee, a.heureArriveeReelle);
      else
        heures =
          a.heureArrivee && a.heureDepart && P.minutes(a.heureDepart, a.heureArrivee) >= 2 && !a.estime
            ? `${h(a.heureArrivee, a.heureArriveeReelle)}<span class="block text-xs text-doux">${P.hm(a.heureDepartReelle || a.heureDepart)}</span>`
            : h(a.heureArrivee || a.heureDepart, a.heureArriveeReelle || a.heureDepartReelle);
      const v = P.voie({ circulation: c, arret: a, voie: a.voie || ARV.voie(c, a.gare) });
      const T = tcm[i];
      const marque =
        pos.etat === "route" && pos.i === i
          ? `<span class="arv-frise-train" style="top:calc(.55rem + ${(pos.f * 100).toFixed(1)}%)" title="Position estimée du train"><i class="fa-solid fa-train text-[11px]"></i></span>`
          : pos.etat === "quai" && pos.i === i
            ? `<span class="arv-frise-train" style="top:.25rem" title="Le train est à quai"><i class="fa-solid fa-train text-[11px]"></i></span>`
            : "";
      const ci = corresp[i];
      return `<li class="arv-frise-arret pb-6"${prem || der ? " data-terminal" : ""}${passe ? " data-passe" : ""}${a.supprime ? " data-supprime" : ""}>
        <div class="arv-num pt-1.5 text-right text-lg leading-tight">${heures}</div>
        <div class="arv-frise-rail"><span class="arv-frise-point"></span>${marque}</div>
        <div class="min-w-0 pt-1">
          <a href="${P.lienGare(a.gare)}" class="arv-frise-gare ${prem || der ? "text-xl font-black uppercase" : "text-lg font-bold"} hover:underline">${esc(P.nomGare(a.gare))}</a>
          <div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-doux">
            ${a.supprime ? (a.substitution === "car" ? '<span class="statut-travaux fond-statut pastille"><i class="fa-solid fa-bus-simple"></i>Car de substitution</span>' : '<span class="statut-interruption fond-statut pastille">Arrêt supprimé</span>') : ""}
            ${v.voie && !a.supprime ? `<span class="pastille ${v.change ? "bg-lave text-white" : "bg-carte-2 text-encre"}">Voie ${esc(v.voie)}${v.change ? " (au lieu de " + esc(v.prevue) + ")" : ""}</span>` : ""}
            ${!prem && !der && a.heureArrivee && a.heureDepart && !a.estime ? `<span>arrêt ${Math.max(1, P.minutes(a.heureDepart, a.heureArrivee))} min</span>` : ""}
            ${autresAxes(a.gare, c.axe).length && !a.supprime ? `<a href="${P.lienGare(a.gare)}" class="pastille bg-basalte text-calcaire hover:bg-lave" style="min-width:0" title="Autres axes Arverne desservant cette gare"><i class="fa-solid fa-shuffle mr-1"></i>Correspondance ${autresAxes(a.gare, c.axe).map((x) => "axe " + x + (ARV.AXES[x] ? " (" + esc(ARV.AXES[x]) + ")" : "")).join(" · ")}</a>` : ""}
            ${T && T.arret ? `<a href="/arret.html?a=${encodeURIComponent(T.arret.id)}" class="pastille bg-tcm-600 text-white hover:bg-tcm-800" title="Correspondance avec le réseau TCM"><i class="fa-solid fa-bus"></i>TCM ${T.lignes.slice(0, 6).map(esc).join(" ")}${T.lignes.length > 6 ? "…" : ""}</a>` : ""}
          </div>
          ${ci && ci.length && !der ? `<p class="mt-1.5 text-xs text-doux"><i class="fa-solid fa-shuffle mr-1 text-lave"></i>Correspondances : ${ci
            .slice(0, 3)
            .map((x) => `<a href="${P.lienTrain(x.circulation)}" class="font-bold text-encre hover:underline">${esc(ARV.libelle(x.circulation))}</a> ${P.hm(x.heure)} → ${esc(P.nomGare(x.destination))}`)
            .join(" · ")}</p>` : ""}
        </div>
      </li>`;
    });
    $("#train-frise").innerHTML = html.join("");
  };
  /* correspondances train ↔ train à chaque arrêt intermédiaire (calculées une fois) */
  const calculerCorresp = async () => {
    await Promise.all(
      c.arrets.map(async (a, i) => {
        if (i === 0 || a.supprime || !a.heureArrivee) return;
        corresp[i] = (await P.correspondancesTrain(a.gare, a.heureArriveeReelle || a.heureArrivee, { exclure: c.numero, fenetre: 60, n: 4 })).filter(
          (x) => !c.arrets.some((b) => b.gare === x.destination) /* on garde les trains qui vont ailleurs */
        );
      })
    );
  };

  /* ---------- composition et livrée ---------- */
  const silhouette = (gamme) => {
    /* repli quand la série n'a pas encore d'image : rame stylisée aux couleurs Basalte, en pixels */
    const corps = "#1E2229",
      bande = gamme === "navette" ? "#8A8F98" : "#C8461C",
      vitre = "#9FB3C8",
      filet = "#E9E6E1";
    const voiture = (x, w, nez) => {
      let s = `<rect x="${x}" y="6" width="${w}" height="16" fill="${corps}"/>`;
      if (nez === "g") s += `<polygon points="${x},6 ${x - 6},12 ${x - 6},22 ${x},22" fill="${corps}"/>`;
      if (nez === "d") s += `<polygon points="${x + w},6 ${x + w + 6},12 ${x + w + 6},22 ${x + w},22" fill="${corps}"/>`;
      s += `<rect x="${x}" y="16" width="${w}" height="2" fill="${bande}"/><rect x="${x}" y="19" width="${w}" height="1" fill="${filet}"/>`;
      for (let k = x + 4; k < x + w - 4; k += 6) s += `<rect x="${k}" y="9" width="4" height="4" fill="${vitre}"/>`;
      s += `<rect x="${x + 4}" y="22" width="8" height="2" fill="#555"/><rect x="${x + w - 12}" y="22" width="8" height="2" fill="#555"/>`;
      return s;
    };
    let s = "",
      W;
    if (gamme === "express") {
      s += voiture(8, 34, "g");
      for (let k = 0; k < 4; k++) s += voiture(44 + k * 52, 50);
      W = 44 + 4 * 52 + 4;
    } else if (gamme === "regio") {
      s += voiture(8, 56, "g") + voiture(66, 56, "d");
      W = 136;
    } else {
      s += voiture(8, 48, "g") + voiture(58, 40) + voiture(100, 48, "d");
      W = 162;
    }
    return `<svg viewBox="0 0 ${W} 26" shape-rendering="crispEdges" role="img" aria-label="Silhouette de la rame" style="width:100%;max-width:${W * 2}px">${s}</svg>`;
  };
  const composition = () => {
    const M = ARV.materiel(c);
    const G = P.gamme(c);
    $("#compo-gamme").textContent = G.nom + " " + c.numero;
    $("#compo-livree").innerHTML = M.image
      ? `<img src="${esc(M.image)}" alt="Livrée ${esc(M.nom)}" style="image-rendering:pixelated;height:auto;width:100%" class="block" onload="this.style.maxWidth=this.naturalWidth*2+'px'" onerror="this.replaceWith(document.createRange().createContextualFragment(this.dataset.repli))" data-repli="${esc(silhouette(c.gamme))}"/>`
      : silhouette(c.gamme) + `<p class="mt-2 text-[11px] text-doux">Livrée à venir : silhouette indicative.</p>`;
    const places = M.places ? (M.places.premiere || 0) + (M.places.seconde || 0) : 0;
    const items = [
      ["Matériel", M.nom || c.materiel || "Non communiqué"],
      M.engin_te && M.engin_te !== M.nom ? ["Engin", M.engin_te] : null,
      M.vmax ? ["Vitesse max.", M.vmax + " km/h"] : null,
      places ? ["Places", `${places}${M.places.premiere ? ` (dont ${M.places.premiere} en 1re)` : ""}`] : null,
      M.livree ? ["Livrée", M.livree] : null,
    ].filter(Boolean);
    $("#compo-fiche").innerHTML = items
      .map(([k, v], i) => `<div class="${i === 0 || k === "Livrée" ? "col-span-2" : ""}"><dt class="text-[10px] font-bold uppercase tracking-[0.16em] text-doux">${esc(k)}</dt><dd class="mt-0.5 font-bold">${esc(v)}</dd></div>`)
      .join("");
  };

  /* ---------- tarifs ---------- */
  const tarifs = () => {
    const p = c.prix || {};
    const case_ = (cl, v, fonce) =>
      `<div class="tuile p-4 ${fonce ? "bg-basalte text-calcaire dark:bg-calcaire dark:text-basalte" : "border border-trait"}"><p class="text-[10px] font-bold uppercase tracking-[0.16em] opacity-70">${cl}</p><p class="arv-num mt-1 text-2xl font-black">${v != null ? P.euros(v) : "—"}</p></div>`;
    $("#train-prix").innerHTML = case_("1re classe", p.premiere, true) + case_("2de classe", p.seconde, false);
  };

  /* ---------- correspondances au terminus ---------- */
  const terminus = async () => {
    const t = c.arrets.filter((a) => !a.supprime).pop();
    if (!t || c.etat === "supprime") return ($("#train-corresp").innerHTML = "<p>Aucune : le train ne circule pas.</p>");
    const arr = t.heureArriveeReelle || t.heureArrivee;
    $("#titre-corresp").textContent = "Correspondances à " + P.nomGare(t.gare);
    const prevu = t.heureArrivee || arr;
    const retardMin = Math.max(0, Math.round((arr - prevu) / 60000));
    const [trains, T, initiaux] = await Promise.all([
      P.correspondancesTrain(t.gare, arr, { exclure: c.numero, fenetre: 120, n: 5 }),
      P.passagesTCM(t.gare, arr, 1).catch(() => null),
      retardMin ? P.correspondancesTrain(t.gare, prevu, { exclure: c.numero, fenetre: 120, n: 5 }) : Promise.resolve([]),
    ]);
    /* correspondances prévues à l'horaire mais devenues impossibles à cause du retard de ce train */
    const gardes = new Set(trains.map((x) => x.circulation.id));
    const manquees = initiaux.filter((x) => !gardes.has(x.circulation.id));
    const marge = (x) => Math.round((x.heureReelle - arr) / 60000);
    let html = "";
    if (retardMin) html += `<p class="mb-2 text-sm font-bold text-encre">Ce train a ${retardMin} min de retard : les marges ci-dessous sont recalculées sur l'heure réelle d'arrivée.</p>`;
    if (trains.length || manquees.length)
      html += `<ul class="divide-y divide-trait">${trains
        .map(
          (x) => `<li><a href="${P.lienTrain(x.circulation)}" class="flex items-center gap-3 py-2.5 hover:bg-carte-2">
          <span class="arv-num w-12 font-black text-encre">${P.hm(x.heure)}</span>${P.etiquette(x.circulation, { taille: "s" })}
          <span class="min-w-0 flex-1 truncate font-bold text-encre">${esc(P.nomGare(x.destination))}</span>
          <span class="arv-num text-xs font-bold">Marge ${marge(x)} min</span><span class="text-xs">${x.voie ? "voie " + esc(x.voie) : ""}</span></a></li>`
        )
        .join("")}${manquees
        .map(
          (x) => `<li class="flex items-center gap-3 py-2.5 text-doux" aria-label="Correspondance manquée"><span class="arv-num w-12 font-black line-through">${P.hm(x.heure)}</span>
          <span class="min-w-0 flex-1 truncate line-through">${esc(P.nomGare(x.destination))}</span><span class="border border-dashed border-current px-1.5 text-[10px] font-extrabold uppercase tracking-wider">Manquée</span></li>`
        )
        .join("")}</ul>`;
    else html += `<p>Pas de train Arverne dans les deux heures qui suivent l'arrivée.</p>`;
    if (T && T.arret && T.prochains && T.prochains.length)
      html += `<p class="mt-4 text-[10px] font-bold uppercase tracking-[0.16em] text-tcm-600 dark:text-tcm-300"><i class="fa-solid fa-bus mr-1"></i>Bus et tram TCM · ${esc(T.nom)}</p>
        <ul class="mt-1 divide-y divide-trait">${T.prochains
          .slice(0, 6)
          .map((p) => `<li class="flex items-center gap-3 py-2">${P.pictoTCM(p.ligne, 26)}<span class="min-w-0 flex-1 truncate">vers <b class="text-encre">${esc(p.dir)}</b></span><span class="chiffres font-bold text-encre">${P.hmh(p.heures[0])}</span></li>`)
          .join("")}</ul>`;
    $("#train-corresp").innerHTML = html;
  };

  const tout = async () => {
    const pos = P.position(c);
    bandeauEtat(pos);
    await frise(pos);
  };
  entete();
  composition();
  tarifs();
  await calculerCorresp();
  await tout();
  terminus().catch(() => ($("#train-corresp").textContent = "Correspondances indisponibles."));
  P.surIncidents(async (d) => {
    D = d;
    c = D.circulations.find((x) => x.id === c.id) || c;
    entete();
    composition();
    await calculerCorresp();
    await tout();
    terminus().catch(() => {});
  });
  setInterval(tout, 15000);
  setInterval(async () => {
    try {
      D = await P.donnees(true);
      c = D.circulations.find((x) => x.id === c.id) || c;
      entete();
      await calculerCorresp();
      await tout();
    } catch (e) {
      $("#train-point").className = "statut-perturbation point-statut mr-2";
    }
  }, 120000);
})();
