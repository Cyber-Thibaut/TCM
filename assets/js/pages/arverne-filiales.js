/* Filiales Arverne (arverne-filiales.html) : une fiche par filiale (standing, services, grille de prix,
   trains du jour) et les trains de travaux Forge. Données : data/arverne/filiales.json + ARV.donnees(). */
(async function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const esc = TCM.esc;
  const D = await ARV.donnees();
  const euros = (n) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  const aujourdhui = D.circulations.filter((c) => c.jour === 0);

  $("#fl-liste").innerHTML = ARV.FILIALES()
    .filter((f) => f.type !== "infra")
    .map((f) => {
      const C = aujourdhui.filter((c) => ARV.filiale(c).cle === f.cle).sort((a, b) => a.heureDepart - b.heureDepart);
      const axes = [...new Set(C.map((c) => c.axe).filter(Boolean))].sort();
      const prix = C.map((c) => c.prix && c.prix.seconde).filter((x) => x > 0);
      const trains = C.slice(0, 8)
        .map((c) => `<li><a href="/arverne-train.html?n=${encodeURIComponent(c.id)}" class="flex items-center gap-3 text-sm hover:underline"><span class="arv-chiffres w-12 font-black">${ARV.hm(c.heureDepart)}</span><span class="arv-chiffres w-12 text-doux">${esc(c.numero)}</span><span class="min-w-0 truncate">${esc(ARV.gare(c.origine).nom)} → ${esc(ARV.gare(c.terminus).nom)}</span></a></li>`)
        .join("");
      return `<article id="${esc(f.cle)}" class="carte scroll-mt-28 overflow-hidden">
        <div class="flex flex-wrap items-center gap-4 p-5 sm:p-6" style="border-left:8px solid ${esc(f.couleur)}">
          <span class="tuile grid h-14 w-14 shrink-0 place-items-center text-2xl" style="background:${esc(f.couleur)};color:${esc(f.texte)}"><i class="fa-solid ${esc(f.icone)}"></i></span>
          <div class="min-w-0"><p class="text-[11px] font-bold uppercase tracking-[0.16em] text-doux">${esc(f.standing)}</p><h2 class="arv-titre text-3xl">${esc(f.nom)}</h2></div>
          <p class="arv-chiffres ml-auto text-sm text-doux"><strong class="font-arverne text-2xl font-extrabold text-encre">${C.length}</strong> train${C.length > 1 ? "s" : ""} aujourd'hui${axes.length ? " · " + axes.length + " ligne" + (axes.length > 1 ? "s" : "") : ""}</p>
        </div>
        <div class="grid gap-6 border-t border-trait p-5 sm:p-6 lg:grid-cols-3">
          <div><p class="text-doux">${esc(f.accroche)}</p>
            <h3 class="mt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-doux">Services</h3>
            <ul class="mt-2 space-y-1 text-sm">${(f.services || []).map((x) => `<li><i class="fa-solid fa-check mr-2 text-lave"></i>${esc(x)}</li>`).join("")}</ul></div>
          <div><h3 class="text-[11px] font-bold uppercase tracking-[0.14em] text-doux">Grille de prix indicative</h3>
            <dl class="arv-chiffres mt-2 grid grid-cols-[1fr_auto] gap-y-1 text-sm">
              <dt>2de classe</dt><dd class="text-right font-bold">${euros(f.tarif.seconde_km)} / km</dd>
              <dt>1re classe</dt><dd class="text-right font-bold">${euros(f.tarif.premiere_km)} / km</dd>
              <dt>Minimum de perception</dt><dd class="text-right font-bold">${euros(f.tarif.minimum)}</dd>
              ${prix.length ? `<dt>Trains du jour (2de)</dt><dd class="text-right font-bold">${euros(Math.min(...prix))} à ${euros(Math.max(...prix))}</dd>` : ""}
            </dl><p class="mt-2 text-xs text-doux">Le prix d'un billet reste celui du train dans le jeu.</p></div>
          <div><h3 class="text-[11px] font-bold uppercase tracking-[0.14em] text-doux">Prochains trains</h3>
            <ul class="mt-2 space-y-1.5">${trains || '<li class="text-sm text-doux">Aucun train aujourd\'hui.</li>'}</ul></div>
        </div></article>`;
    })
    .join("");

  const projets = ARV.PROJETS().filter((p) => p.statut !== "en_service");
  if (projets.length) {
    $("#fl-projets").innerHTML = projets.map((p) => ARV.carteProjet(p)).join("");
    $("#fl-projets-bloc").hidden = false;
  }

  const T = (D.travaux || []).slice().sort((a, b) => a.heureDepart - b.heureDepart);
  $("#fl-travaux").innerHTML = T.length
    ? `<table class="w-full min-w-[34rem] text-left text-sm"><thead class="border-b border-trait text-[11px] font-bold uppercase tracking-[0.12em] text-doux"><tr><th class="px-4 py-3">Départ</th><th class="px-4 py-3">Train</th><th class="px-4 py-3">Parcours</th><th class="px-4 py-3">Arrivée</th><th class="px-4 py-3">Engin</th></tr></thead><tbody class="divide-y divide-trait">${T.map(
        (c) => `<tr><td class="arv-chiffres px-4 py-3 font-black">${ARV.hm(c.heureDepart)}${c.jour ? '<span class="block text-[10px] font-bold uppercase text-doux">demain</span>' : ""}</td>
        <td class="px-4 py-3"><span class="arv-chiffres inline-flex h-7 min-w-[3.6rem] items-center justify-center gap-1.5 px-2 text-[13px] font-black tuile-s" style="background:${ARV.GAMMES.travaux.couleur};color:${ARV.GAMMES.travaux.texte}"><i class="fa-solid ${ARV.GAMMES.travaux.icone} text-[0.8em]"></i>${esc(c.numero)}</span></td>
        <td class="px-4 py-3 font-bold">${esc(ARV.gare(c.origine).nom)} → ${esc(ARV.gare(c.terminus).nom)}</td><td class="arv-chiffres px-4 py-3">${ARV.hm(c.heureArrivee)}</td><td class="px-4 py-3 text-doux">${esc(c.materiel || "—")}</td></tr>`
      ).join("")}</tbody></table>`
    : `<p class="p-5 text-doux">Aucun train de travaux annoncé.</p>`;
})();
