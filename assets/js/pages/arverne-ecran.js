/* Arverne — afficheur de gare plein écran : arverne-ecran.html?g=<gare>&vue=departs|arrivees|alterne|quai&voie=<voie>
   Pensé pour un écran de hall ou de quai : aucune interaction nécessaire, rafraîchissement automatique,
   réglages discrets qui apparaissent quand la souris bouge. */
(async function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const P = ARV.P,
    esc = P.esc;
  const VOIE_AFFICHEE_MIN = 20; /* la voie d'un départ s'affiche 20 min avant, comme dans les gares */
  const etat = {
    gare: P.param("g") || ARV.SIEGE,
    vue: ["departs", "arrivees", "alterne", "quai"].includes(P.param("vue")) ? P.param("vue") : "departs",
    voie: P.param("voie") || "",
    phase: "depart",
  };

  await P.donnees();
  const gares = await ARV.gares();
  etat.gare = P.nomGare(etat.gare);
  document.title = `${etat.gare} — afficheur Arverne`;
  $("#ecran-gare").textContent = etat.gare;
  $("#r-retour").href = P.lienGare(etat.gare);
  P.horloge($("#ecran-heure"), { secondes: true });

  /* voies connues de la gare (gares.json) + voies vues dans les données */
  const voiesGare = async () => {
    const V = new Set(Object.values(ARV.gare(etat.gare).voies || {}));
    for (const x of await ARV.departs(etat.gare, { n: 0, depuis: new Date(Date.now() - 864e5) })) V.add(P.voie(x).voie);
    return [...V].filter(Boolean).sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
  };
  const voies = await voiesGare();
  if (etat.vue === "quai" && !etat.voie) etat.voie = voies[0] || "1";

  /* ---------- réglages ---------- */
  $("#r-gare").innerHTML = gares.map((g) => `<option${P.nomGare(g) === etat.gare ? " selected" : ""}>${esc(P.nomGare(g))}</option>`).join("");
  $("#r-vue").value = etat.vue;
  $("#r-voie").innerHTML = voies.map((v) => `<option value="${esc(v)}"${v === etat.voie ? " selected" : ""}>Voie ${esc(v)}</option>`).join("");
  $("#r-voie").hidden = etat.vue !== "quai";
  const aller = () => {
    const u = new URL(location.href);
    u.search = "";
    u.searchParams.set("g", $("#r-gare").value);
    u.searchParams.set("vue", $("#r-vue").value);
    if ($("#r-vue").value === "quai") u.searchParams.set("voie", $("#r-voie").value || voies[0] || "1");
    location.href = u;
  };
  ["#r-gare", "#r-vue", "#r-voie"].forEach((s) => $(s).addEventListener("change", aller));
  $("#r-plein").addEventListener("click", () => (document.fullscreenElement ? document.exitFullscreen() : $("#ecran").requestFullscreen?.()));
  let veille;
  const reveil = () => {
    $("#ecran").setAttribute("data-souris", "");
    clearTimeout(veille);
    veille = setTimeout(() => $("#ecran").removeAttribute("data-souris"), 3500);
  };
  ["mousemove", "touchstart", "keydown"].forEach((e) => addEventListener(e, reveil, { passive: true }));
  addEventListener("keydown", (e) => {
    if (e.key === "f" || e.key === "F") $("#r-plein").click();
  });

  /* ---------- vue liste (hall) ---------- */
  const hauteurLigne = () => Math.max(56, Math.min(innerHeight * 0.095, 120));
  const statutEcran = (st) => {
    const cls = { heure: "ok", retard: "retard", partiel: "retard", supprime: "supprime", quai: "quai", approche: "ok", parti: "quai", arrive: "quai" }[st.cle] || "";
    if (st.car) return `<span class="s retard">car de substitution</span>`;
    const txt = { partiel: st.retard ? "modifié · +" + st.retard + " min" : "parcours modifié", heure: "à l'heure", approche: "à l'approche", quai: "à quai", parti: "départ", arrive: "arrivé" }[st.cle] || st.texte;
    return `<span class="s ${cls}">${esc(txt)}</span>`;
  };
  const ligneHall = (x, sens, now, rang) => {
    const c = x.circulation;
    const st = P.statut(x, sens, now);
    const supp = st.cle === "supprime";
    const v = P.voie(x);
    const dest = sens === "depart" ? P.terminusReel(c) : P.origineReelle(c);
    const montrerVoie = !supp && v.voie && (sens === "arrivee" || P.minutes(x.heureReelle, now) <= VOIE_AFFICHEE_MIN);
    const via = P.via(x);
    const viaTxt = via.length ? (sens === "depart" ? "Dessert : " : "En provenance de : ") + via.join(" · ") : sens === "depart" ? "Train direct" : "Sans arrêt";
    const r = P.minutes(x.heureReelle, x.heure);
    const defile = rang < 3 && via.length > 2;
    return `<div class="arv-ecran-ligne"${supp ? " data-supprime" : ""}>
      <span class="h">${P.hm(x.heure)}${r > 0 && !supp ? `<span class="hr">${P.hm(x.heureReelle)}</span>` : P.libelleJour(x.heure, now) === "Demain" ? '<span class="hr" style="color:var(--color-pierre);text-transform:uppercase;font-size:.32em;letter-spacing:.12em">demain</span>' : ""}</span>
      <span class="g">${P.etiquette(c, { taille: "xl", sombre: true })}</span>
      <span class="min-w-0"><span class="d block">${esc(P.nomGare(dest))}</span><span class="v block"${defile ? ` style="--duree:${Math.max(12, viaTxt.length * 0.28)}s"` : ""}>${defile ? `<span>${viaTxt}</span>` : viaTxt}</span></span>
      ${statutEcran(st)}
      <span class="q"${v.change && montrerVoie ? " data-change" : ""}>${montrerVoie ? esc(v.voie) : ""}</span>
    </div>`;
  };
  const rendreListe = async (sens) => {
    const now = new Date();
    const h = hauteurLigne();
    const corps = $("#ecran-corps");
    const n = Math.max(3, Math.floor(corps.clientHeight / h));
    corps.style.setProperty("--h", Math.floor(corps.clientHeight / n) + "px");
    $("#ecran-sens").textContent = sens === "depart" ? "Départs" : "Arrivées";
    let L = await (sens === "depart" ? ARV.departs : ARV.arrivees)(etat.gare, { depuis: now, n: 0 });
    L = L.filter((x) => (sens === "depart" ? x.index < x.circulation.arrets.length - 1 && x.heureReelle >= new Date(now - 30000) : x.index > 0 && x.heureReelle >= new Date(now - 3 * 60000))).slice(0, n);
    corps.innerHTML = L.length
      ? L.map((x, i) => ligneHall(x, sens, now, i)).join("")
      : `<div class="arv-ecran-vide"><div><i class="fa-solid fa-moon mb-[2vh] block text-[8vh] text-lave"></i>Plus ${sens === "depart" ? "de départ" : "d'arrivée"} prévu${sens === "depart" ? "" : "e"} aujourd'hui</div></div>`;
  };

  /* ---------- vue quai ---------- */
  const rendreQuai = async () => {
    const now = new Date();
    $("#ecran-sens").textContent = "Voie " + etat.voie;
    let L = await ARV.departs(etat.gare, { depuis: now, n: 0 });
    L = L.filter((x) => P.voie(x).voie === etat.voie && x.index < x.circulation.arrets.length - 1 && x.heureReelle >= new Date(now - 30000));
    const corps = $("#ecran-corps");
    const x = L[0];
    if (!x) {
      corps.innerHTML = `<div class="arv-quai"><div class="arv-quai-train"><p class="arv-quai-dest text-pierre">Pas de train</p><p class="text-[3.5vh] text-pierre">Aucun départ prévu sur cette voie d'ici demain. Ne vous approchez pas de la bordure du quai.</p></div><div class="arv-quai-voie"><span class="text-[3vh] font-bold uppercase tracking-[0.2em]">Voie</span><b>${esc(etat.voie)}</b></div></div>`;
      return;
    }
    const c = x.circulation;
    const st = P.statut(x, "depart", now);
    const via = P.via(x);
    const viaTxt = via.length ? "Dessert : " + via.join(" · ") + " · " + esc(P.nomGare(P.terminusReel(c))) : "Train direct pour " + esc(P.nomGare(P.terminusReel(c)));
    const M = ARV.materiel(c);
    const r = P.minutes(x.heureReelle, x.heure);
    const dans = P.minutes(x.heureReelle, now);
    const supp = st.cle === "supprime";
    corps.innerHTML = `<div class="arv-quai">
      <div class="arv-quai-train">
        <div class="flex flex-wrap items-center gap-[2vw]">${P.etiquette(c, { taille: "xl", sombre: true })}<span class="text-[3.2vh] font-bold uppercase tracking-[0.14em] ${supp || r > 0 ? "text-[#FFB27D]" : "text-pierre"}">${
      supp ? "Train supprimé" : st.cle === "quai" ? "Le train est à quai" : r > 0 ? `Retard estimé ${r} min` : dans <= 1 ? "Départ imminent" : `Départ dans ${dans} min`
    }</span></div>
        <div class="flex items-end gap-[2vw]"><p class="arv-quai-heure"${supp ? ' style="text-decoration:line-through;opacity:.5"' : ""}>${P.hm(x.heure)}</p>${r > 0 && !supp ? `<p class="arv-num pb-[1.2vh] text-[8vh] font-black leading-none text-[#FFB27D]">${P.hm(x.heureReelle)}</p>` : ""}</div>
        <p class="arv-quai-dest"${supp ? ' style="text-decoration:line-through;opacity:.5"' : ""}>${esc(P.nomGare(P.terminusReel(c)))}</p>
        <p class="arv-quai-via"><span style="--duree:${Math.max(14, viaTxt.length * 0.25)}s">${viaTxt}</span></p>
        ${c.message ? `<p class="text-[3vh] font-bold text-[#FFB27D]"><i class="fa-solid fa-triangle-exclamation mr-2"></i>${esc(c.message)}</p>` : ""}
        ${M.image ? `<div class="overflow-hidden"><img src="${esc(M.image)}" alt="${esc(M.nom)}" style="image-rendering:pixelated;height:7vh;width:auto"/></div>` : ""}
        <p class="text-[2.4vh] text-pierre">${esc(M.nom || c.materiel || "")}${M.places ? ` · ${(M.places.premiere || 0) + (M.places.seconde || 0) || ""} places` : ""}</p>
        <div class="arv-quai-suivants">${L.slice(1, 4)
          .map(
            (y) =>
              `<div class="flex items-center gap-[1.5vw]"><span class="arv-num w-[9vw] font-black">${P.hm(y.heure)}${P.libelleJour(y.heure, now) === "Demain" ? '<span class="block text-[1.6vh] font-bold uppercase text-pierre">demain</span>' : ""}</span>${P.etiquette(y.circulation, { taille: "l", sombre: true })}<span class="min-w-0 flex-1 truncate font-bold uppercase">${esc(
                P.nomGare(P.terminusReel(y.circulation))
              )}</span><span class="text-[2.6vh] text-pierre">${esc(P.statut(y, "depart", now).court)}</span></div>`
          )
          .join("")}</div>
      </div>
      <div class="arv-quai-voie"><span class="text-[3vh] font-bold uppercase tracking-[0.2em]">Voie</span><b>${esc(etat.voie)}</b></div>
    </div>`;
  };

  /* ---------- fil d'information (pied) ---------- */
  const rendreFil = async () => {
    const now = new Date();
    const msgs = [];
    const D = await ARV.donnees();
    const ici = D.circulations.filter((c) => c.message && c.arrets.some((a) => P.nomGare(a.gare) === etat.gare) && c.heureArrivee > now);
    for (const c of ici) msgs.push(`<b>${esc(ARV.libelle(c))}</b> : ${esc(c.message)}`);
    try {
      const T = await P.arretTCM(etat.gare);
      if (T && T.arret && T.lignes.length)
        msgs.push(`<span class="tcm">TCM</span> Correspondances bus et tram à l'arrêt ${esc(T.nom)} : lignes ${T.lignes.map((l) => esc(l)).join(", ")}`);
    } catch (e) {}
    msgs.push(`Correspondance minimale en gare de ${esc(etat.gare)} : ${ARV.correspondanceMin(etat.gare)} minutes`);
    msgs.push("Pour votre sécurité, ne vous approchez pas de la bordure des quais et ne laissez pas vos bagages sans surveillance");
    msgs.push("Arverne vous souhaite un agréable voyage");
    const txt = msgs.join('<span class="mx-[3vw] text-lave">◆</span>');
    const fil = $("#ecran-fil");
    if (fil.dataset.txt !== txt) {
      fil.dataset.txt = txt;
      fil.innerHTML = txt;
      fil.style.setProperty("--duree", Math.max(30, fil.textContent.length * 0.16) + "s");
    }
  };

  /* ---------- boucle ---------- */
  let tic = 0;
  const rendre = async () => {
    if (etat.vue === "quai") await rendreQuai();
    else {
      if (etat.vue === "alterne") etat.phase = Math.floor(tic / 2) % 2 ? "arrivee" : "depart";
      else etat.phase = etat.vue === "arrivees" ? "arrivee" : "depart";
      await rendreListe(etat.phase);
    }
  };
  P.surIncidents(() => {
    rendre();
    rendreFil();
  });
  await rendre();
  rendreFil();
  setInterval(() => {
    tic++;
    rendre();
  }, 10000);
  setInterval(rendreFil, 60000);
  setInterval(async () => {
    try {
      await P.donnees(true);
      rendre();
    } catch (e) {}
  }, 120000);
  addEventListener("resize", () => rendre());
  /* garde l'écran allumé quand le navigateur le permet */
  try {
    await navigator.wakeLock?.request("screen");
  } catch (e) {}
})();
