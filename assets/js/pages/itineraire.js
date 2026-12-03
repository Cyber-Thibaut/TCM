/* Calculateur d'itinéraire : bus et tram à la fréquence, trains Arverne en horaires réels.
   Le calcul est fait par TCM.MoteurItineraire (assets/js/itineraire-moteur.js) ; les données sont
   assemblées par TCM.environnementItineraire (assets/js/itineraire-arverne.js). */
(async function () {
  "use strict";
  const $ = (s) => document.querySelector(s);

  const env = await TCM.environnementItineraire();
  const { I, R } = env;
  const ms = env.messages;
  const A = Object.fromEntries(I.arrets.map((a) => [a.id, a]));
  const L = R.lignes;
  const avecArverne = !!(env.D && env.D.circulations.length && window.ARV);

  /* ---------- formulaire ---------- */
  const de = $("#de"),
    a = $("#a"),
    quand = $("#quand"),
    moinsCorr = $("#moins-corr"),
    avecTrains = $("#avec-trains");
  const locale = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const remplir = (champ, id) => {
    if (A[id]) {
      champ.value = A[id].nom;
      champ.dataset.arret = id;
    }
  };
  const pret = () => de.dataset.arret && a.dataset.arret;
  TCM.brancherArret(de, $("#de-liste"), () => (a.dataset.arret ? lancer() : a.focus()));
  TCM.brancherArret(a, $("#a-liste"), () => de.dataset.arret && lancer());
  remplir(de, TCM.param("de"));
  remplir(a, TCM.param("a"));
  quand.value = TCM.param("quand") || locale(new Date());
  moinsCorr.checked = TCM.param("corr") === "moins";
  avecTrains.checked = TCM.param("trains") !== "non";
  if (!avecArverne) avecTrains.closest("label").hidden = true;

  $("#inverser").addEventListener("click", () => {
    [de.value, a.value] = [a.value, de.value];
    [de.dataset.arret, a.dataset.arret] = [a.dataset.arret || "", de.dataset.arret || ""];
    if (pret()) lancer();
  });
  $("#maintenant").addEventListener("click", () => {
    quand.value = locale(new Date());
    if (pret()) lancer();
  });
  for (const c of [quand, moinsCorr, avecTrains]) c.addEventListener("change", () => pret() && lancer());
  $("#form-iti").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!de.dataset.arret) return de.focus();
    if (!a.dataset.arret) return a.focus();
    lancer();
  });
  /* un incident publié ou simulé (fil incidents) : on recalcule avec les nouvelles heures */
  window.addEventListener("arverne:incidents", async () => {
    await env.recharger();
    if (pret() && !$("#iti-resultats").hidden) lancer(true);
  });

  /* ---------- exemples ---------- */
  const parNom = (n) => I.arrets.find((x) => x.nom === n);
  const exemples = [
    ["Gare de Clermont-Ferrand", "Aéroport Clermont-Ferrand Auvergne"],
    ["L'Attaque", "Pôle Tertiaire"],
    ["Campus Alan Turing", "Gare de Clermont-Ferrand"],
  ]
    .map(([x, y]) => [parNom(x), parNom(y)])
    .filter(([x, y]) => x && y);
  /* exemples avec train : tirés des horaires Arverne, pour suivre les gares réellement desservies */
  if (avecArverne) {
    const X = env.exemplesTrain();
    for (const k of ["busTrain", "trainTrain", "trainBus"]) if (X[k] && A[X[k].de] && A[X[k].a]) exemples.push([A[X[k].de], A[X[k].a], true]);
  }
  $("#exemples").innerHTML = exemples
    .map(
      ([x, y, t]) => `<li><a href="?de=${x.id}&a=${y.id}" class="group flex items-center gap-4 border-b border-trait py-4 transition-colors hover:bg-carte md:px-3">
      ${t ? '<span class="tuile-s grid h-7 w-7 shrink-0 place-items-center bg-basalte text-[11px] text-white"><i class="fa-solid fa-train"></i></span>' : '<span class="tuile-s grid h-7 w-7 shrink-0 place-items-center bg-tcm-600 text-[11px] text-white"><i class="fa-solid fa-bus"></i></span>'}
      <span class="min-w-0 flex-1 font-bold">${TCM.esc(x.nom)} <i class="fa-solid fa-arrow-right mx-2 text-xs text-doux"></i> ${TCM.esc(y.nom)}</span>
      <i class="fa-solid fa-arrow-right text-doux transition-transform group-hover:translate-x-1 group-hover:text-tcm-600"></i></a></li>`
    )
    .join("");

  /* ---------- outils d'affichage ---------- */
  const PERIODE_NOM = { pointe: "heure de pointe", creuse: "heures creuses", soir: "soirée", nuit: "nuit" };
  const heure = (d) => d.getHours() + "h" + String(d.getMinutes()).padStart(2, "0");
  const ecart = (x, y) => Math.round((x - y) / 60000);
  const duree = (m) => {
    m = Math.max(1, Math.round(m));
    return m < 60 ? m + " min" : Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0");
  };
  const memeJour = (x, y) => x.toDateString() === y.toDateString();
  const jourCourt = (d, ref) => (memeJour(d, ref) ? "" : ` <span class="text-[10px] font-bold uppercase text-doux">${TCM.JOURS ? TCM.JOURS[d.getDay()].slice(0, 3) : ""}. ${d.getDate()}</span>`);
  const nomArret = (id) => A[id]?.nom || "?";
  const estGare = (id) => !!A[id]?.arverne;
  const lienArret = (id) => (estGare(id) ? "/arverne-gare.html?g=" + encodeURIComponent(A[id].nom) : "/arret.html?a=" + encodeURIComponent(id));
  const G = (c) => (window.ARV && ARV.GAMMES[c.gamme]) || { nom: "Train", couleur: "#5E6168", texte: "#FFFFFF", icone: "fa-train" };
  const lienTrain = (c) => "/arverne-train.html?n=" + encodeURIComponent(c.theorique ? c.numero : c.id);
  /* pictogramme d'un train : tuile à la couleur de la gamme, numéro en chiffres tabulaires */
  const pictoTrain = (c, h = 28) => {
    const g = G(c);
    return `<span class="tuile-s inline-flex shrink-0 items-center gap-1 px-1.5 font-black arv-chiffres" style="height:${h}px;background:${g.couleur};color:${g.texte};box-shadow:inset 0 0 0 1px rgb(255 255 255 / .22);font-size:${Math.round(h * 0.4)}px" title="${TCM.esc(g.nom + " " + c.numero)}"><i class="fa-solid ${g.icone}" style="font-size:${Math.round(h * 0.34)}px"></i>${TCM.esc(c.numero)}</span>`;
  };
  const pictoEtape = (e, h = 28) => (e.mode === "train" ? pictoTrain(e.circulation, h) : TCM.picto(L[e.ligne], h));
  const RAIL = "background:linear-gradient(90deg,var(--color-basalte) 0 30%,var(--color-lave) 30% 70%,var(--color-basalte) 70%)";
  const retardDe = (a, sens) => {
    const p = sens === "dep" ? a.heureDepart : a.heureArrivee;
    const r = sens === "dep" ? a.heureDepartReelle : a.heureArriveeReelle;
    return p && r ? ecart(r, p) : 0;
  };
  /* heure d'un arrêt de train : réelle, avec la prévue barrée si retard */
  const heureTrain = (a, sens) => {
    const autre = sens === "dep" ? "arr" : "dep";
    if (!(sens === "dep" ? a.heureDepart : a.heureArrivee) && (sens === "dep" ? a.heureArrivee : a.heureDepart)) sens = autre;
    const p = sens === "dep" ? a.heureDepart : a.heureArrivee;
    const r = (sens === "dep" ? a.heureDepartReelle : a.heureArriveeReelle) || p;
    if (!p) return "";
    const rt = ecart(r, p);
    return rt > 0
      ? `<span class="block text-lave">${heure(r)}</span><s class="block text-[11px] font-normal text-doux">${heure(p)}</s>`
      : heure(p) + (a.estime ? '<span class="block text-[10px] font-normal text-doux">estimé</span>' : "");
  };
  const etatTrain = (c) => {
    if (c.theorique) return `<span class="pastille border border-trait text-doux"><i class="fa-regular fa-calendar"></i>Horaire théorique</span>`;
    const rt = Math.max(0, ...c.arrets.map((x) => retardDe(x, "arr")));
    if (c.etat === "partiel") return `<span class="pastille bg-lave text-white"><i class="fa-solid fa-code-branch"></i>Parcours modifié</span>`;
    if (rt > 0) return `<span class="pastille bg-lave text-white"><i class="fa-solid fa-clock"></i>Retard +${rt} min</span>`;
    return `<span class="pastille bg-basalte text-white dark:bg-calcaire dark:text-basalte"><i class="fa-solid fa-check"></i>À l'heure</span>`;
  };
  const voie = (c, gare) => (window.ARV ? ARV.voie(c, gare) : "");

  function resume(r, i, actif, marques) {
    const legs = r.etapes.filter((e) => e.mode !== "marche");
    const trains = r.trains.map((e) => e.circulation);
    const touche = trains.find((c) => c.message || c.etat === "partiel" || (c.retard || 0) > 0);
    return `<li><button type="button" data-o="${i}" class="carte-lien w-full p-4 text-left ${actif ? (trains.length ? "!border-lave shadow-[inset_4px_0_0_#C8461C]" : "!border-tcm-600 shadow-[inset_4px_0_0_#204BFE]") : ""}">
      <span class="flex items-baseline justify-between gap-3"><span class="chiffres text-3xl font-black">${duree(r.temps)}</span><span class="chiffres text-sm text-doux">${heure(r.depart)} <i class="fa-solid fa-arrow-right mx-1 text-[10px]"></i> ${heure(r.arrivee)}${jourCourt(r.arrivee, r.depart)}</span></span>
      <span class="mt-3 flex flex-wrap items-center gap-1.5">${legs.map((e) => pictoEtape(e, 28)).join('<i class="fa-solid fa-chevron-right text-[10px] text-doux"></i>')}</span>
      <span class="mt-3 block text-xs text-doux">${r.correspondances ? r.correspondances + " correspondance" + (r.correspondances > 1 ? "s" : "") : "Direct"}${trains.length ? " · " + trains.length + " train" + (trains.length > 1 ? "s" : "") : ""}${marques.map((m) => ` · <span class="font-bold ${trains.length ? "text-lave" : "text-tcm-600 dark:text-tcm-300"}">${m}</span>`).join("")}</span>
      ${touche ? `<span class="mt-2 block text-xs font-bold text-lave"><i class="fa-solid fa-triangle-exclamation mr-1"></i>${TCM.esc(touche.message || ARV.libelle(touche) + " perturbé")}</span>` : ""}
    </button></li>`;
  }

  const rangee = (temps, contenu, point = "") =>
    `<li class="grid grid-cols-[3.5rem_1.5rem_1fr] gap-x-3"><span class="chiffres pt-0.5 text-right text-sm font-bold">${temps}</span><span class="relative flex justify-center">${point}</span><div class="min-w-0 pb-6">${contenu}</div></li>`;
  const pointArret = '<span class="relative z-10 mt-1 h-3.5 w-3.5 border-[3px] border-encre bg-carte"></span>';
  const pointGare = '<span class="tuile-s relative z-10 mt-1 h-3.5 w-3.5 bg-lave"></span>';
  const tiret = '<span class="absolute inset-y-0 w-0 border-l-2 border-dashed border-trait"></span>';
  const nomLieu = (id, grand) =>
    `<a href="${lienArret(id)}" class="${estGare(id) ? "hover:text-lave" : "hover:text-tcm-600"}">${TCM.esc(nomArret(id))}</a>${estGare(id) ? ` <span class="pastille ml-1 bg-basalte align-middle text-white dark:bg-calcaire dark:text-basalte"><i class="fa-solid fa-train"></i>Gare Arverne</span>` : ""}`;

  function blocBus(e) {
    const l = L[e.ligne];
    const m = TCM.MODES[l.mode] || TCM.MODES.bus;
    const li = I.lignes[e.ligne];
    const c = li.chemins[e.ci];
    const n = c.length - (li.boucle ? 1 : 0);
    const via = [];
    for (let j = (e.de + e.sens + n) % n; j !== e.a; j = (j + e.sens + n) % n) if (!li.boucle || j < n) via.push(c[j]);
    const nb = c[e.a][2] != null && c[e.de][2] != null ? Math.abs(c[e.a][2] - c[e.de][2]) : null;
    const dir = li.boucle ? "Boucle" : nomArret(c[e.sens > 0 ? c.length - 1 : 0][0]);
    const alertes = TCM.etatLigne(l, ms).messages.filter(
      (x) => x.type !== "information" && (!x.fin || TCM.date(x.fin) >= e.debut) && (!x.debut || TCM.date(x.debut) <= e.fin)
    );
    return rangee(
      "",
      `<div class="flex items-start gap-3">
        ${TCM.picto(l, 44, true)}
        <div class="min-w-0">
          <p class="font-bold leading-snug"><i class="fa-solid ${m.icone} mr-1.5 text-doux"></i>${m.nom} ${TCM.esc(l.id)} <span class="font-normal text-doux">direction</span> ${TCM.esc(dir)}</p>
          <p class="mt-1 text-sm text-doux">Un passage toutes les ${Math.round(e.intervalle)} min${env.directUtile(e.debut) && env.direct ? " (en direct)" : ""} · attente moyenne ${duree(e.attente)}</p>
          <p class="mt-1 text-sm text-doux">${nb && !(li.boucle && e.a < e.de) ? nb + " arrêt" + (nb > 1 ? "s" : "") + " · " : ""}${duree(e.duree)} à bord</p>
          ${via.filter((x) => !A[x[0]]?.partage).length ? `<details class="mt-2 text-sm"><summary class="cursor-pointer text-doux hover:text-encre">Principaux arrêts</summary><ul class="mt-2 grid gap-1 border-l-2 pl-3" style="border-color:${l.couleur}">${via.filter((x) => !A[x[0]]?.partage).map((x) => `<li>${TCM.esc(nomArret(x[0]))}</li>`).join("")}</ul></details>` : ""}
          ${alertes.map((x) => `<a href="/trafic.html#${x.id}" class="${TCM.TYPES[x.type].classe} pastille fond-statut mt-2"><i class="fa-solid ${TCM.TYPES[x.type].icone}"></i>${TCM.esc(x.titre)}</a>`).join("")}
        </div></div>`,
      `<span class="absolute inset-y-0 w-1.5" style="background:${l.couleur}"></span>`
    );
  }

  function blocTrain(e) {
    const c = e.circulation;
    const g = G(c);
    const dep = c.arrets[e.de],
      arr = c.arrets[e.a];
    const via = c.arrets.slice(e.de + 1, e.a);
    const v = voie(c, dep.gare);
    const desservi = (x) => (window.ARV && ARV.desservi ? ARV.desservi(c, x) : !x.supprime);
    return rangee(
      "",
      `<div class="tuile-m overflow-hidden border border-basalte/20 bg-calcaire/40 dark:border-calcaire/15 dark:bg-basalte-2/60">
        <div class="flex flex-wrap items-center gap-3 bg-basalte px-4 py-3 text-white dark:border-b dark:border-calcaire/10 dark:bg-black/45">
          <span class="hidden sm:inline-flex">${pictoTrain(c, 34)}</span>
          <div class="min-w-0 flex-1">
            <p class="arv-titre text-base leading-tight">${/^\d+$/.test(c.numero) ? TCM.esc(g.nom) + " " : ""}${TCM.esc(c.numero)} <span class="font-sans text-xs font-normal normal-case tracking-normal text-white/60">direction</span> ${TCM.esc(ARV.gare(c.terminus).nom || c.terminus)}</p>
            <p class="mt-0.5 text-xs text-white/60">Arverne${c.materiel ? " · " + TCM.esc(c.materiel) : ""}</p>
          </div>
          ${v ? `<span class="text-center"><span class="block text-[9px] font-bold uppercase tracking-[0.18em] text-white/50">Voie</span><span class="arv-titre block text-2xl text-white">${TCM.esc(v)}</span></span>` : ""}
        </div>
        <div class="px-4 py-3 text-sm">
          <p class="flex flex-wrap items-center gap-2">${etatTrain(c)}<span class="text-doux">${duree(ecart(e.fin, e.debut))} de train${via.length ? " · " + via.length + " arrêt" + (via.length > 1 ? "s" : "") + " intermédiaire" + (via.length > 1 ? "s" : "") : " · sans arrêt"}</span></p>
          ${c.message ? `<p class="mt-2 font-bold text-lave"><i class="fa-solid fa-triangle-exclamation mr-1.5"></i>${TCM.esc(c.message)}</p>` : ""}
          ${
            via.length
              ? `<details class="mt-2"><summary class="cursor-pointer text-doux hover:text-encre">Arrêts desservis</summary><ul class="mt-2 grid gap-1 border-l-2 border-lave pl-3">${via
                  .map(
                    (x) =>
                      `<li class="flex justify-between gap-3 ${desservi(x) ? "" : "text-doux line-through"}"><span>${TCM.esc(ARV.gare(x.gare).nom || x.gare)}</span><span class="arv-chiffres text-doux">${x.heureArrivee ? heure(x.heureArriveeReelle || x.heureArrivee) : ""}${x.estime ? " env." : ""}</span></li>`
                  )
                  .join("")}</ul></details>`
              : ""
          }
          <p class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-doux">
            ${c.prix && c.prix.seconde ? `<span><i class="fa-solid fa-ticket mr-1"></i>${TCM.euros(c.prix.seconde)} en 2<sup>de</sup>${c.prix.premiere ? " · " + TCM.euros(c.prix.premiere) + " en 1<sup>re</sup>" : ""}</span>` : ""}
            <a href="${lienTrain(c)}" class="font-bold text-encre hover:text-lave">Fiche du train <i class="fa-solid fa-arrow-right ml-0.5 text-[10px]"></i></a>
          </p>
        </div>
      </div>`,
      `<span class="absolute inset-y-0 w-2" style="${RAIL}"></span>`
    );
  }

  function detail(r) {
    let h = "";
    r.etapes.forEach((e, i) => {
      const prec = r.etapes[i - 1];
      const suiv = r.etapes[i + 1];
      if (i === 0) {
        const t = e.mode === "train" ? heureTrain(e.circulation.arrets[e.de], "dep") : heure(r.depart);
        h += rangee(t, `<p class="text-lg font-black uppercase leading-tight">${nomLieu(e.depuis)}</p><p class="text-xs text-doux">Départ${e.mode === "bus" ? " · partez vers " + heure(r.depart) : ""}</p>`, estGare(e.depuis) ? pointGare : pointArret);
      }
      if (e.mode === "marche") {
        const versGare = estGare(e.vers);
        h += rangee(
          "",
          `<p class="text-sm text-doux"><i class="fa-solid fa-person-walking mr-2"></i>${versGare ? "Rejoindre la gare Arverne" : "Sortir de la gare vers l'arrêt"} ${TCM.esc(nomArret(e.vers))} · ${duree(e.duree)}${versGare ? " (accès aux quais compris)" : ""}</p>`,
          tiret
        );
        return;
      }
      if (i > 0 && prec.mode !== "marche") {
        const attente = e.mode === "train" ? ecart(e.debut, prec.fin) : e.changement;
        const tt = e.mode === "train" && prec.mode === "train";
        h += rangee(
          "",
          tt
            ? `<p class="text-sm"><i class="fa-solid fa-right-left mr-2 text-lave"></i><span class="font-bold">Correspondance train ↔ train</span> <span class="text-doux">à ${TCM.esc(nomArret(e.depuis))} · ${duree(attente)}${
                voie(e.circulation, e.circulation.arrets[e.de].gare) ? " · voie " + TCM.esc(voie(e.circulation, e.circulation.arrets[e.de].gare)) : ""
              } (minimum ${env.gares[e.depuis]?.correspondance || 6} min)</span></p>`
            : `<p class="text-sm text-doux"><i class="fa-solid fa-person-walking mr-2"></i>Correspondance à ${TCM.esc(nomArret(e.depuis))} · ${duree(attente)}</p>`,
          tiret
        );
      }
      if (e.mode === "train" && i > 0)
        h += rangee(heureTrain(e.circulation.arrets[e.de], "dep"), `<p class="font-bold">${nomLieu(e.depuis)}</p><p class="text-xs text-doux">Monter dans le train</p>`, pointGare);
      h += e.mode === "train" ? blocTrain(e) : blocBus(e);
      const derniere = !suiv;
      const t = e.mode === "train" ? heureTrain(e.circulation.arrets[e.a], "arr") : heure(e.fin);
      h += rangee(
        t + (memeJour(e.fin, r.depart) ? "" : jourCourt(e.fin, r.depart)),
        `<p class="${derniere ? "text-lg font-black uppercase leading-tight" : "font-bold"}">${nomLieu(e.vers)}</p><p class="text-xs text-doux">${derniere ? "Arrivée" : "Descendre ici"}</p>`,
        estGare(e.vers) ? pointGare : pointArret
      );
    });
    const trains = r.trains.map((e) => e.circulation);
    const bus = r.etapes.some((e) => e.mode === "bus");
    const etApres = r.etapes.some((e) => e.ligne === "ET");
    const prix = trains.reduce((s, c) => s + ((c.prix && c.prix.seconde) || 0), 0);
    const billets = [];
    if (trains.length) billets.push(`Billet${trains.length > 1 ? "s" : ""} Arverne : ${prix ? TCM.euros(prix) + " en 2<sup>de</sup>" : "voir la fiche du train"}`);
    if (bus) billets.push(etApres ? "Ticket Aéroport pour le tram-train ET" : "Titre TCM pour le bus et le tram");
    return `<div class="flex flex-wrap items-end justify-between gap-4 border-b border-trait p-5 sm:p-6">
        <div><p class="${trains.length ? "arv-surtitre" : "surtitre"}">${trains.length ? (bus ? "Trajet train + TCM" : "Trajet en train") : "Trajet estimé"}</p><p class="chiffres mt-1 text-4xl font-black">${duree(r.temps)}</p>
        <p class="chiffres mt-1 text-sm text-doux">${heure(r.depart)} → ${heure(r.arrivee)}${jourCourt(r.arrivee, r.depart)}</p></div>
        <div class="flex gap-2"><button type="button" id="partager" class="bouton bouton-ligne"><i class="fa-solid fa-link"></i>Copier le lien</button></div>
      </div>
      <ol class="p-5 sm:p-6">${h}</ol>
      <div class="border-t border-trait p-5 text-sm text-doux sm:px-6"><i class="fa-solid fa-ticket mr-2"></i>${billets.join(" · ") || "Trajet à pied."} <a href="/tarifs.html" class="lien">Voir les tarifs</a></div>`;
  }

  /* ---------- calcul ---------- */
  let choix = [];
  let actuel = 0;
  let marques = [];
  async function lancer(garder) {
    const d = quand.value ? new Date(quand.value) : new Date();
    const dep = de.dataset.arret,
      arr = a.dataset.arret;
    const q = new URLSearchParams({ de: dep, a: arr, quand: quand.value });
    if (moinsCorr.checked) q.set("corr", "moins");
    if (!avecTrains.checked) q.set("trains", "non");
    history.replaceState(null, "", "?" + q);
    const ctx = await env.contexte(d);
    $("#periode").textContent =
      (ctx.per.vacances ? "Vacances scolaires" : "Période scolaire") +
      " · " +
      { semaine: "semaine", samedi: "samedi", dimanche: "dimanche et fêtes" }[ctx.per.jour] +
      " · " +
      PERIODE_NOM[ctx.moment] +
      (env.direct && env.directUtile(d) ? " · fréquences en direct" : "");
    $("#iti-vide").hidden = true;
    $("#iti-resultats").hidden = false;
    const M = await env.moteur(d);
    const sansTrain = !avecTrains.checked || !avecArverne;
    const alertes = [];
    if (d < TCM.date(R.mise_en_service))
      alertes.push(`<p class="statut-futur fond-statut p-4 text-sm"><i class="fa-solid fa-circle-info mr-2"></i>Calcul fait sur le nouveau réseau, en service à partir du ${TCM.dateFr(R.mise_en_service, { jour: true })}.</p>`);
    if (!sansTrain && M.theorique)
      alertes.push(`<p class="tuile border border-trait bg-carte p-4 text-sm"><i class="fa-solid fa-train mr-2 text-lave"></i>Trains Arverne en <b>horaires théoriques</b> : les horaires réels, avec retards et voies, sont publiés pour aujourd'hui et demain.</p>`);
    else if (!sansTrain && env.D.source === "demo")
      alertes.push(`<p class="tuile border border-trait bg-carte p-4 text-sm"><i class="fa-solid fa-train mr-2 text-lave"></i>Horaires Arverne de démonstration : le flux en direct n'est pas disponible pour le moment.</p>`);
    $("#iti-alerte").innerHTML = alertes.length ? `<div class="mb-8 grid gap-2">${alertes.join("")}</div>` : "";
    if (dep === arr) {
      choix = [];
      $("#iti-options").innerHTML = "";
      $("#iti-detail").innerHTML = '<p class="p-6 text-doux">Le départ et l\'arrivée sont le même arrêt.</p>';
      return;
    }
    const ancien = garder && choix[actuel] ? M.signature(choix[actuel]) : null;
    choix = M.alternatives(dep, arr, d, { moinsCorr: moinsCorr.checked, sansTrain });
    /* les fréquences en direct peuvent marquer des lignes non exploitées sur un créneau : si plus
       aucun trajet n'existe, on refait le calcul sur les fréquences théoriques et on le signale */
    let theoriques = false;
    if (!choix.length && env.direct && env.directUtile(d)) {
      const M2 = await env.moteur(d, { sansDirect: true });
      choix = M2.alternatives(dep, arr, d, { moinsCorr: moinsCorr.checked, sansTrain });
      theoriques = choix.length > 0;
      if (!theoriques) await env.moteur(d);
    }
    if (theoriques)
      $("#iti-alerte").insertAdjacentHTML(
        "beforeend",
        `<p class="tuile mb-8 border border-trait bg-carte p-4 text-sm"><i class="fa-solid fa-circle-info mr-2 text-tcm-600"></i>Les fréquences en direct ne donnent aucun bus ou tram pour ce trajet à cette heure : calcul fait sur les fréquences théoriques du réseau.</p>`
      );
    actuel = Math.max(0, ancien ? choix.findIndex((r) => M.signature(r) === ancien) : 0);
    if (!choix.length) {
      $("#iti-options").innerHTML = "";
      const train = estGare(dep) || estGare(arr);
      $("#iti-detail").innerHTML = `<div class="p-6"><p class="text-lg font-black uppercase">Pas de trajet à cette heure-ci</p>
        <p class="mt-2 text-doux">${
          train && sansTrain
            ? "Cochez « Trains Arverne » pour rejoindre une gare."
            : train
              ? diagnostic(M, dep, arr, d) +
                " Essayez un autre horaire ou consultez les <a class=\"lien\" href=\"/arverne-gare.html?g=" + encodeURIComponent(nomArret(estGare(dep) ? dep : arr)) + "\">départs de la gare</a>."
              : ctx.moment === "nuit"
                ? "La nuit, seules quelques lignes circulent. Essayez un autre horaire."
                : "Aucune ligne en service ne relie ces deux arrêts à ce moment. Essayez un autre horaire."
        }</p></div>`;
      return;
    }
    const plusRapide = choix.reduce((m, r) => (r.temps < m.temps ? r : m), choix[0]);
    const plusTot = choix.reduce((m, r) => (r.arrivee < m.arrivee ? r : m), choix[0]);
    marques = choix.map((r) => [r === plusRapide ? "Le plus rapide" : "", r === plusTot && r !== plusRapide ? "Arrivée au plus tôt" : ""].filter(Boolean));
    afficher();
  }
  /* pourquoi aucun trajet : jusqu'où le train mène-t-il, et le réseau TCM prend-il le relais ? */
  function diagnostic(M, dep, arr, d) {
    const relais = Object.keys(env.gares).filter((g) => env.gares[g].tcm);
    if (estGare(dep) && !estGare(arr)) {
      for (const g of relais) {
        const r = g === dep ? null : M.chercher(dep, g, d, {});
        if (r)
          return `Le train vous amène à ${TCM.esc(nomArret(g))} à ${heure(r.arrivee)}, mais aucun bus ni tram ne rejoint ${TCM.esc(nomArret(arr))} ensuite à cette heure-là.`;
      }
      return relais.length
        ? `Aucun train au départ de ${TCM.esc(nomArret(dep))} ne rejoint une gare en correspondance avec le réseau TCM (${relais.map((g) => TCM.esc(nomArret(g))).join(", ")}) dans les prochaines heures.`
        : "Aucune gare Arverne n'est reliée au réseau TCM.";
    }
    return `Aucun train ne permet ce trajet dans les prochaines heures.`;
  }
  function afficher() {
    $("#iti-titre").textContent = choix.length > 1 ? choix.length + " trajets proposés" : "Trajet proposé";
    $("#iti-options").innerHTML = choix.map((r, i) => resume(r, i, i === actuel, marques[i])).join("");
    $("#iti-detail").innerHTML = detail(choix[actuel]);
    $("#iti-options").onclick = (e) => {
      const b = e.target.closest("[data-o]");
      if (!b) return;
      actuel = +b.dataset.o;
      afficher();
      if (matchMedia("(max-width: 1023px)").matches) $("#iti-detail").scrollIntoView({ behavior: "smooth", block: "start" });
    };
    $("#partager").onclick = async (e) => {
      try {
        await navigator.clipboard.writeText(location.href);
        e.currentTarget.innerHTML = '<i class="fa-solid fa-check"></i>Lien copié';
      } catch (err) {
        e.currentTarget.textContent = "Copiez l'adresse de la page";
      }
    };
  }

  if (pret()) lancer();
  else if (!de.dataset.arret) de.focus({ preventScroll: true });
})();
