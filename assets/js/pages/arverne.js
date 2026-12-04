/* Accueil Arverne : prochains départs de Clermont, gammes, destinations directes, correspondances TCM, chiffres */
(async function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const esc = TCM.esc;
  const SIEGE = ARV.SIEGE;

  const horloge = () => ($("#a-heure").textContent = ARV.hm(new Date()));
  horloge();
  setInterval(horloge, 15000);

  const etiquette = (c) => {
    const g = ARV.GAMMES[c.gamme] || ARV.GAMMES.autre;
    return `<span class="tuile-s inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em]" style="background:${g.couleur};color:${g.texte}"><i class="fa-solid ${g.icone}"></i>${esc(g.nom)} ${esc(c.numero)}</span>`;
  };
  const duree = (min) => (min >= 60 ? Math.floor(min / 60) + " h " + String(min % 60).padStart(2, "0") : min + " min");
  const euros = (n) => (n ? n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €" : "—");

  /* ---------- prochains départs ---------- */
  async function departs() {
    const L = await ARV.departs(SIEGE, { n: 6 });
    if (!L.length) {
      $("#a-departs").innerHTML = `<li class="px-5 py-6 text-sm text-calcaire/60">Plus de départ d'ici demain.</li>`;
      return;
    }
    $("#a-departs").innerHTML = L.map((d) => {
      const c = d.circulation;
      const supp = c.etat === "supprime" || d.arret.supprime;
      const retard = !supp && d.heureReelle - d.heure >= 60000 ? Math.round((d.heureReelle - d.heure) / 60000) : 0;
      const etat = supp
        ? `<span class="font-bold text-lave-vif">Supprimé</span>`
        : retard
          ? `<span class="font-bold text-lave-vif">+${retard} min</span>`
          : `<span class="text-calcaire/50">À l'heure</span>`;
      const via = d.via
        .slice(0, -1)
        .map((a) => a.gare)
        .slice(0, 3)
        .join(" · ");
      return `<li><a href="/arverne-train.html?n=${encodeURIComponent(c.id)}" class="grid grid-cols-[3.6rem_minmax(0,1fr)_auto] items-center gap-3 px-5 py-3 transition hover:bg-calcaire/5">
        <span class="arv-chiffres font-arverne text-xl font-extrabold ${supp ? "line-through text-calcaire/40" : ""}">${ARV.hm(d.heure)}</span>
        <span class="min-w-0"><span class="block truncate font-bold">${esc(ARV.gare(d.destination).nom || d.destination)}</span>
          <span class="mt-0.5 flex min-w-0 items-center gap-2 text-xs text-calcaire/55">${etiquette(c)}<span class="truncate">${esc(via)}</span></span></span>
        <span class="text-right text-xs"><span class="block text-[10px] uppercase tracking-[0.14em] text-calcaire/45">Voie</span><span class="arv-chiffres text-lg font-extrabold">${esc(d.voie || "–")}</span><span class="block">${etat}</span></span>
      </a></li>`;
    }).join("");
  }

  /* ---------- tout le reste ---------- */
  const D = await ARV.donnees();
  $("#a-source").innerHTML =
    D.source === "demo"
      ? `<span class="inline-block h-2 w-2 rounded-full bg-pierre"></span>Horaires de démonstration`
      : `<span class="inline-block h-2 w-2 animate-pulse rounded-full bg-lave-vif"></span>En direct de Train Empire · mis à jour à ${ARV.hm(new Date(D.genere))}`;
  await departs();
  setInterval(async () => {
    await ARV.donnees({ recharger: true });
    departs();
  }, 120000);

  /* alerte : incidents en cours (si le module incidents en publie) */
  const actifs = (D.incidents || []).filter((i) => {
    const n = new Date();
    return (!i.debut || new Date(i.debut) <= n) && (!i.fin || new Date(i.fin) >= n);
  });
  if (actifs.length) {
    const a = $("#a-alerte");
    a.hidden = false;
    a.innerHTML = `<div class="border-b border-lave/40 bg-lave text-white"><div class="conteneur flex flex-wrap items-center gap-3 py-3 text-sm"><i class="fa-solid fa-triangle-exclamation"></i><strong>${actifs.length} perturbation${actifs.length > 1 ? "s" : ""} en cours</strong><span class="min-w-0 flex-1 truncate">${esc(actifs[0].titre || actifs[0].message || "")}</span><a href="/arverne-trafic.html" class="font-bold underline">Info trafic</a></div></div>`;
  }

  const aujourdhui = D.circulations.filter((c) => c.jour === 0);

  /* gammes */
  $("#a-gammes").innerHTML = ["express", "regio", "navette"]
    .map((k) => {
      const g = ARV.GAMMES[k];
      const C = aujourdhui.filter((c) => c.gamme === k);
      const dest = [...new Set(C.filter((c) => c.origine === SIEGE).map((c) => ARV.gare(c.terminus).nom || c.terminus))];
      return `<article class="tuile-m flex flex-col gap-4 border border-calcaire-2 bg-white/70 p-6">
        <div class="flex items-center justify-between"><span class="tuile grid h-12 w-12 place-items-center text-xl" style="background:${g.couleur};color:${g.texte}"><i class="fa-solid ${g.icone}"></i></span>
        <span class="arv-chiffres text-sm text-basalte/60"><strong class="font-arverne text-2xl font-extrabold text-basalte">${C.length}</strong> trains aujourd'hui</span></div>
        <h3 class="arv-titre text-3xl">${esc(g.nom)}</h3>
        <p class="text-basalte/75">${esc(g.accroche)}</p>
        <p class="mt-auto border-t border-calcaire-2 pt-4 text-sm text-basalte/70">${dest.length ? "Vers " + dest.map(esc).join(", ") : "Pas de départ de Clermont aujourd'hui"}</p>
      </article>`;
    })
    .join("");

  /* filiales */
  const fils = ARV.FILIALES().filter((f) => f.type !== "infra");
  $("#a-filiales").innerHTML = fils
    .map((f) => {
      const C = aujourdhui.filter((c) => ARV.filiale(c).cle === f.cle);
      return `<a href="/arverne-filiales.html#${esc(f.cle)}" class="tuile-m flex flex-col gap-3 border border-calcaire/15 bg-basalte-2 p-5 transition hover:border-calcaire/40">
        <span class="tuile grid h-11 w-11 place-items-center text-lg" style="background:${f.couleur};color:${f.texte}"><i class="fa-solid ${f.icone}"></i></span>
        <span class="arv-titre text-2xl">${esc(f.court)}</span><span class="text-[11px] font-bold uppercase tracking-[0.14em] text-pierre">${esc(f.standing)}</span>
        <span class="text-sm text-calcaire/70">${esc(f.accroche)}</span>
        <span class="arv-chiffres mt-auto pt-2 text-sm text-calcaire/60"><strong class="text-calcaire">${C.length}</strong> train${C.length > 1 ? "s" : ""} aujourd'hui</span></a>`;
    })
    .join("");

  /* projets à venir */
  const projets = ARV.PROJETS().filter((p) => p.statut !== "en_service");
  if (projets.length) {
    $("#a-projets").innerHTML = projets.map((p) => ARV.carteProjet(p)).join("");
    $("#a-projets-bloc").hidden = false;
  }

  /* destinations directes depuis Clermont */
  const maintenant = new Date();
  const dest = new Map();
  for (const c of D.circulations) {
    if (c.etat === "supprime") continue;
    const i = c.arrets.findIndex((a) => a.gare === SIEGE);
    if (i < 0 || !c.arrets[i].heureDepart) continue;
    for (const a of c.arrets.slice(i + 1)) {
      const h = a.heureArrivee || a.heureDepart;
      if (!h) continue;
      const nom = ARV.gare(a.gare).nom || a.gare;
      const min = Math.round((h - c.arrets[i].heureDepart) / 60000);
      const d = dest.get(nom) || { nom, min: Infinity, gammes: new Set(), prochain: null, prix: Infinity };
      d.min = Math.min(d.min, min);
      d.gammes.add(c.gamme);
      if (c.arrets[i].heureDepartReelle >= maintenant && (!d.prochain || c.arrets[i].heureDepart < d.prochain.h)) d.prochain = { h: c.arrets[i].heureDepart, c };
      if (a.gare === c.terminus && c.prix && c.prix.seconde) d.prix = Math.min(d.prix, c.prix.seconde);
      dest.set(nom, d);
    }
  }
  const lignesDest = [...dest.values()].sort((a, b) => a.min - b.min);
  $("#a-destinations").innerHTML = lignesDest.length
    ? lignesDest
        .map(
          (d) => `<tr class="border-b border-trait">
        <td class="py-3 pr-4"><a class="font-bold hover:underline" href="/arverne-gare.html?g=${encodeURIComponent(d.nom)}">${esc(d.nom)}</a></td>
        <td class="py-3 pr-4"><span class="flex flex-wrap gap-1">${[...d.gammes].map((g) => `<span class="tuile-s px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em]" style="background:${ARV.GAMMES[g].couleur};color:${ARV.GAMMES[g].texte}">${esc(ARV.GAMMES[g].nom)}</span>`).join("")}</span></td>
        <td class="py-3 pr-4 font-bold">${duree(d.min)}</td>
        <td class="py-3 pr-4">${d.prochain ? `<a class="hover:underline" href="/arverne-train.html?n=${encodeURIComponent(d.prochain.c.id)}">${d.prochain.c.jour ? "demain " : ""}${ARV.hm(d.prochain.h)} <span class="text-doux">· ${esc(ARV.libelle(d.prochain.c))}</span></a>` : `<span class="text-doux">Demain</span>`}</td>
        <td class="py-3 pr-4 text-right">${Number.isFinite(d.prix) ? euros(d.prix) : "—"}</td></tr>`
        )
        .join("")
    : `<tr><td colspan="5" class="py-6 text-doux">Aucun train au départ de Clermont-Ferrand dans les données actuelles.</td></tr>`;

  /* correspondances TCM : gares qui ont un arrêt TCM */
  try {
    const [I, R] = await Promise.all([TCM.itineraires(), TCM.reseau()]);
    const parNom = Object.fromEntries(I.arrets.map((a) => [TCM.cleNom(a.nom), a]));
    const gares = await ARV.gares();
    const cartes = gares
      .map((g) => ({ g, fiche: ARV.gare(g) }))
      .filter((x) => x.fiche.tcm && parNom[TCM.cleNom(x.fiche.tcm)])
      .map(({ g, fiche }) => {
        const arret = parNom[TCM.cleNom(fiche.tcm)];
        const lignes = arret.lignes.map((id) => R.lignes[id]).filter(Boolean);
        return `<a href="/arverne-gare.html?g=${encodeURIComponent(g)}" class="tuile-m flex flex-col gap-3 border border-trait bg-fond p-5 transition hover:border-encre">
          <span class="flex items-center justify-between gap-3"><span class="font-bold">${esc(fiche.nom || g)}</span><i class="fa-solid fa-train text-lave"></i></span>
          <span class="text-xs text-doux">Arrêt TCM « ${esc(arret.nom)} »</span>
          <span class="flex flex-wrap gap-1.5">${lignes.slice(0, 10).map((l) => TCM.picto(l, 30)).join("")}</span></a>`;
      });
    $("#a-corresp").innerHTML = cartes.length ? cartes.join("") : `<p class="text-doux">Les correspondances s'afficheront dès que les gares seront reliées au réseau TCM.</p>`;
  } catch (e) {
    $("#a-corresp").innerHTML = `<p class="text-doux">Correspondances momentanément indisponibles.</p>`;
  }

  /* numérotation */
  $("#a-numero").innerHTML = [
    ["1101", "Express (1), axe Paris (1), 1er départ de Clermont (01)"],
    ["2302", "Régio (2), axe Brioude–Cévennes (3), retour vers Clermont (02)"],
    ["3805", "Navette (3), axe Issoire (8), 3e départ de Clermont (05)"],
  ]
    .map(([n, t]) => `<span class="arv-chiffres font-arverne text-lg font-extrabold text-lave-vif">${n}</span><span class="text-calcaire/70">${t}</span>`)
    .join("");

  /* chiffres */
  const gares = await ARV.gares();
  const materiel = new Set(aujourdhui.map((c) => c.materiel).filter(Boolean));
  const chiffres = [
    ["Trains aujourd'hui", aujourdhui.length],
    ["Gares desservies", gares.length],
    ["Séries de matériel", materiel.size],
    ["Siège", "Clermont-Ferrand"],
  ];
  $("#a-chiffres").innerHTML = chiffres
    .map(
      ([k, v]) =>
        `<div class="bg-basalte p-5"><dt class="text-[10px] font-bold uppercase tracking-[0.18em] text-calcaire/50">${k}</dt><dd class="arv-chiffres mt-1 font-arverne ${typeof v === "number" ? "text-4xl" : "text-xl"} font-extrabold">${esc(v)}</dd></div>`
    )
    .join("");
})();
