/* Marque et presse : nuancier (copie du code au clic), familles de lignes et déclinaisons de campagne */
(async function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const PRINCIPALES = [
    ["Bleu TCM", "#204BFE", "La couleur de marque : boutons, liens, repères.", "bg-[#204BFE] text-white"],
    ["Signal", "#0096DE → #204BFE", "Le dégradé du logo : campagne, bandeaux, nouveautés.", "fond-signal text-white"],
    ["Ciel", "#10B4FF", "Accent numérique : focus, cartes, tracés.", "bg-[#10B4FF] text-[#070B1A]"],
    ["Volt", "#D7FF3B", "Les temps forts, sur fond sombre uniquement.", "bg-[#D7FF3B] text-[#070B1A]"],
    ["Nuit", "#070B1A", "Fonds sombres, pied de page, texte.", "bg-[#070B1A] text-white ring-1 ring-white/10"],
  ];
  const NEUTRES = [
    ["Fond", "#F3F4F6"],
    ["Carte", "#FFFFFF"],
    ["Trait", "#D9DCE3"],
    ["Doux", "#5B6275"],
  ];
  const STATUTS = [
    ["Normal", "#12A150"],
    ["Travaux", "#E28A00"],
    ["Perturbation", "#E35B00"],
    ["Interruption", "#D7263D"],
    ["Événement", "#8B3FD9"],
  ];
  const copier = (txt, el) => {
    const fait = () => {
      const avant = el.dataset.libelle;
      el.querySelector("[data-code]").textContent = "Copié";
      setTimeout(() => (el.querySelector("[data-code]").textContent = avant), 1200);
    };
    try {
      navigator.clipboard.writeText(txt).then(fait, fait);
    } catch (e) {
      fait();
    }
  };
  const nuance = (nom, code, texte, cls) =>
    `<button type="button" data-copie="${code.split(" ")[0]}" data-libelle="${code}" class="group flex flex-col overflow-hidden border border-trait bg-carte text-left transition hover:-translate-y-0.5 hover:shadow-haute tuile-m">
      <span class="flex h-40 items-end p-4 ${cls}"><span class="text-[11px] font-bold uppercase tracking-[0.18em] opacity-80" data-code>${code}</span></span>
      <span class="flex-1 bg-carte p-4"><span class="block font-black uppercase">${nom}</span><span class="mt-1 block text-sm text-doux">${texte}</span></span></button>`;
  const petite = ([nom, code]) =>
    `<button type="button" data-copie="${code}" data-libelle="${code}" class="flex items-center gap-3 border border-trait bg-carte p-2 text-left transition hover:border-encre tuile"><span class="h-10 w-10 shrink-0 ring-1 ring-trait tuile-s" style="background:${code}"></span><span class="min-w-0"><span class="block truncate text-sm font-bold">${nom}</span><span class="chiffres block text-xs text-doux" data-code>${code}</span></span></button>`;
  $("#mq-couleurs").innerHTML = PRINCIPALES.map((x) => nuance(...x)).join("");
  $("#mq-neutres").innerHTML = NEUTRES.map(petite).join("");
  $("#mq-statuts").innerHTML = STATUTS.map(petite).join("");
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-copie]");
    if (b) copier(b.dataset.copie, b);
  });

  const R = await TCM.reseau();
  const L = R.lignes;
  $("#mq-familles").innerHTML = R.familles
    .map(
      (f) =>
        `<div class="flex items-center gap-3 border border-trait bg-carte p-3 tuile"><span class="h-10 w-10 shrink-0 tuile-s" style="background:${f.couleur}"></span><span class="min-w-0"><span class="block truncate text-sm font-black uppercase">${TCM.esc(f.nom)}</span><span class="chiffres block text-xs text-doux">${f.couleur.toUpperCase()} · ${f.lignes.length} ligne${f.lignes.length > 1 ? "s" : ""}</span></span></div>`
    )
    .join("");
  $("#mq-affiche-lignes").innerHTML = ["A", "ET", "10", "5", "BEN1"]
    .filter((id) => L[id])
    .map((id) => TCM.picto(L[id], 36))
    .join("");
  if (L.A) $("#mq-carre-picto").innerHTML = TCM.picto(L.A, 56);
  /* compte à rebours de la bannière, calé sur la mise en service */
  const debut = TCM.date(R.mise_en_service);
  const j = Math.ceil((debut - new Date()) / 864e5);
  document.querySelectorAll("#campagne .chiffres.bg-volt").forEach((el) => {
    if (/^J-/.test(el.textContent.trim())) el.textContent = j > 0 ? "J-" + j : "J+" + Math.abs(j);
  });
})();
