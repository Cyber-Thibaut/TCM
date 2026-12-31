/* Espace « La Cour des Miracles » : recherche de trajets, gares, trains en route, compagnies.
   Données : /api/cour. Aucune clé ni dépendance au reste du site. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const esc = (x) => String(x == null ? "" : x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const hhmm = (m) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(x / 60)).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0"); };
  /* jours d'écart avec le jour demandé */
  const jourPlus = (m) => { const n = Math.floor(m / 1440) - ((resultat && resultat.jour) || 0); return n > 0 ? `<small>J+${n}</small>` : n < 0 ? "<small>la veille</small>" : ""; };
  const duree = (m) => (m >= 60 ? Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") : m + " min");
  const euros = (x) => x.toFixed(2).replace(".", ",") + " €";
  const lire = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
  const ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage refusé */ } };

  const form = $("#recherche"), champs = form.elements;
  let accueil = null, resultat = null, gareVue = null;

  async function api(params) {
    const r = await fetch("/api/cour" + (params ? "?" + new URLSearchParams(params) : ""), { headers: { accept: "application/json" } });
    const j = await r.json().catch(() => null);
    if (!j) throw new Error("Service indisponible (HTTP " + r.status + ").");
    if (!r.ok) throw new Error(j.erreur || "HTTP " + r.status);
    return j;
  }
  const alerte = (t) => { $("#alerte").textContent = t || ""; $("#alerte").hidden = !t; };

  const cie = (id) => (accueil && accueil.compagnies.find((c) => c.id === id)) || { nom: id, couleur: "#777" };
  const couleur = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : "#777777");
  const badge = (id) => `<span class="badge" style="background:${couleur(cie(id).couleur)}">${esc(cie(id).nom)}</span>`;
  const point = (id) => `<i class="pt" style="background:${couleur(cie(id).couleur)}"></i>`;
  const lienGare = (g) => `<button type="button" class="lien" data-gare="${esc(g)}">${esc(g)}</button>`;

  /* ---- accueil, rafraîchi chaque minute ---- */
  async function charger() {
    accueil = await api();
    alerte(accueil.compagnies.filter((c) => !c.ok).map((c) => `${c.nom} ne répond pas${c.perime ? " : derniers horaires connus affichés" : " : ses trains manquent"}.`).join(" "));
    $("#liste-gares").innerHTML = accueil.gares.map((g) => `<option value="${esc(g)}">`).join("");
    const decoches = new Set([...document.querySelectorAll("#choix-cies input:not(:checked)")].map((x) => x.value));
    $("#choix-cies").innerHTML = "<legend>Compagnies</legend>" + accueil.compagnies.map((c) => `<label class="puce"><input type="checkbox" value="${esc(c.id)}" ${decoches.has(c.id) ? "" : "checked"}>${point(c.id)}${esc(c.nom)}</label>`).join("");
    alliance();
    direct();
  }

  function alliance() {
    const c = accueil.compagnies, somme = (k) => c.reduce((s, x) => s + x[k], 0);
    $("#chiffres").innerHTML = [["compagnies", c.length], ["trains aujourd'hui", somme("trains")], ["en route", somme("enRoute")], ["gares desservies", accueil.gares.length]]
      .map(([t, n]) => `<div class="carte"><b>${n}</b><span>${t}</span></div>`).join("");
    $("#compagnies").innerHTML = c.map((x) => `<article class="carte membre" style="border-top-color:${couleur(x.couleur)}"><h3>${esc(x.nom)}</h3><dl>
      <dt>Trains aujourd'hui</dt><dd>${x.trains}</dd><dt>En route</dt><dd>${x.enRoute}</dd><dt>En retard</dt><dd class="${x.retards ? "retard" : ""}">${x.retards}</dd><dt>Gares</dt><dd>${x.gares}</dd></dl></article>`).join("");
    $("#poles").innerHTML = accueil.poles.length
      ? accueil.poles.map((p) => `<article class="carte"><h3>${lienGare(p.gare)}</h3><div class="badges">${p.compagnies.map(badge).join("")}</div></article>`).join("")
      : '<p class="vide">Aucune gare n\'est partagée pour le moment.</p>';
  }

  function direct() {
    if (!accueil) return;
    const q = norm($("#filtre-direct").value);
    const L = accueil.enRoute.filter((t) => !q || norm([t.numero, t.service, t.de, t.vers, t.materiel, t.prochain && t.prochain.gare, cie(t.cie).nom].join(" ")).includes(q));
    $("#direct").innerHTML = L.length
      ? `<div class="carte">` + L.map((t) => `<div class="rang"><div class="h">${t.prochain ? hhmm(t.prochain.heure) : "--:--"}</div>
          <div>${point(t.cie)} <b>${esc(t.de)} → ${esc(t.vers)}</b><small>${esc(cie(t.cie).nom)} · ${esc(t.service || "Train")} ${esc(t.numero)}${t.materiel ? " · " + esc(t.materiel) : ""}${t.prochain ? " · prochain arrêt " + lienGare(t.prochain.gare) : ""}</small></div>
          <div class="${t.retard ? "retard" : "ok"}">${t.retard ? "+" + t.retard + " min" : "à l'heure"}</div></div>`).join("") + "</div>"
      : '<p class="vide">Aucun train en route ne correspond.</p>';
  }

  /* ---- recherche ---- */
  function parametres() {
    const p = {};
    for (const k of ["de", "vers", "via", "jour", "sens", "heure", "corr", "marge"]) p[k] = champs[k].value.trim();
    const toutes = [...document.querySelectorAll("#choix-cies input")], oui = toutes.filter((x) => x.checked);
    if (oui.length < toutes.length) p.cies = oui.map((x) => x.value).join(",") || "aucune";
    const defauts = { via: "", jour: "0", sens: "depart", heure: "", corr: "4", marge: "0" };
    for (const k in defauts) if (p[k] === defauts[k]) delete p[k];
    return p;
  }
  function remplir(p) {
    for (const k of ["de", "vers", "via", "jour", "sens", "heure", "corr", "marge"]) champs[k].value = p[k] || { jour: "0", sens: "depart", corr: "4", marge: "0" }[k] || "";
    const oui = p.cies ? new Set(p.cies.split(",")) : null;
    document.querySelectorAll("#choix-cies input").forEach((x) => (x.checked = !oui || oui.has(x.value)));
  }

  let demande = 0;
  async function chercher() {
    const p = parametres(), n = ++demande;
    history.replaceState(null, "", "#trajets?" + new URLSearchParams(p));
    $("#barre").hidden = true;
    $("#resultats").innerHTML = '<p class="vide">Recherche en cours…</p>';
    try {
      const r = await api(p);
      if (n !== demande) return;
      resultat = r;
      const h = [{ de: r.de, vers: r.vers }, ...lire("cour-trajets", []).filter((x) => x.de !== r.de || x.vers !== r.vers)].slice(0, 5);
      ecrire("cour-trajets", h);
      habitudes();
      resultats();
    } catch (e) {
      if (n !== demande) return;
      resultat = null;
      $("#resultats").innerHTML = `<p class="alerte">${esc(e.message)}</p>`;
    }
  }

  function etape(e, i, L) {
    if (e.type === "pied") return `<li class="attente">À pied : ${e.min} min</li>`;
    const avant = L[i - 1];
    const attente = avant && avant.type === "train" ? `<li class="attente">Correspondance à ${esc(e.de)} : ${duree(e.dep - avant.arr)}</li>` : "";
    return `${attente}<li style="border-left-color:${couleur(cie(e.cie).couleur)}">
      <div><span class="h">${e.depEstime ? "≈" : ""}${hhmm(e.dep)}</span>${lienGare(e.de)}</div>
      <div class="infos">${badge(e.cie)} ${esc(e.service || "Train")} ${esc(e.numero)}${e.materiel ? " · " + esc(e.materiel) : ""} · ${duree(e.arr - e.dep)}${e.retard ? ` · <span class="retard">retard +${e.retard} min</span>` : ""}
      ${e.arrets.length ? `<details><summary>${e.arrets.length} arrêt${e.arrets.length > 1 ? "s" : ""}</summary>${e.arrets.map(esc).join(" · ")}</details>` : ""}</div>
      <div><span class="h">${e.arrEstime ? "≈" : ""}${hhmm(e.arr)}</span>${lienGare(e.vers)}</div></li>`;
  }

  function classes() {
    const k = $("#tri").value;
    const v = { depart: (j) => j.depart, duree: (j) => j.duree, prix: (j) => j.prix.seconde, correspondances: (j) => j.correspondances }[k];
    return [...resultat.trajets].sort((a, b) => v(a) - v(b) || a.depart - b.depart);
  }
  function resultats() {
    if (!resultat) return;
    const L = classes();
    $("#barre").hidden = !L.length;
    $("#compte").textContent = `${L.length} trajet${L.length > 1 ? "s" : ""} · ${resultat.de} → ${resultat.vers}${resultat.reporte ? " · heure passée, horaires de demain" : resultat.jour ? " · demain" : ""}`;
    if (!L.length) return void ($("#resultats").innerHTML = `<p class="vide">${esc(resultat.message)}</p>`);
    const vite = Math.min(...L.map((j) => j.duree)), eco = Math.min(...L.map((j) => j.prix.seconde));
    $("#resultats").innerHTML = L.map((j, n) => `<article class="carte trajet">
      <div class="trajet-tete">
        <div class="heures">${hhmm(j.depart)}${jourPlus(j.depart)} → ${hhmm(j.arrivee)}${jourPlus(j.arrivee)}</div>
        <div class="resume">${duree(j.duree)} · ${j.correspondances ? j.correspondances + " correspondance" + (j.correspondances > 1 ? "s" : "") : "direct"}
          ${L.length > 1 && j.duree === vite ? ' · <span class="ok">le plus rapide</span>' : ""}${L.length > 1 && j.prix.seconde === eco ? ' · <span class="ok">le moins cher</span>' : ""}
          <div class="badges">${j.compagnies.map(badge).join("")}</div></div>
        <div class="prix">${euros(j.prix.seconde)}<small>1re ${euros(j.prix.premiere)}</small></div>
      </div>
      <details ${n === 0 ? "open" : ""}><summary>Détail</summary>
        <ol class="etapes">${j.etapes.map(etape).join("")}</ol>
        <div class="actions"><button type="button" data-copier="${n}">Copier pour Discord</button></div>
      </details></article>`).join("");
  }

  function texteTrajet(j) {
    return [`**${resultat.de} → ${resultat.vers}** · ${duree(j.duree)} · ${euros(j.prix.seconde)}`,
      ...j.etapes.map((e) => (e.type === "pied" ? `À pied ${e.min} min` : `${hhmm(e.dep)} ${e.de} → ${hhmm(e.arr)} ${e.vers} (${cie(e.cie).nom} ${e.numero})`))].join("\n");
  }

  function habitudes() {
    $("#habitudes").innerHTML = lire("cour-trajets", []).map((x) => `<button type="button" data-de="${esc(x.de)}" data-vers="${esc(x.vers)}">${esc(x.de)} → ${esc(x.vers)}</button>`).join("");
  }

  /* ---- gare ---- */
  async function afficherGare(nom) {
    const z = $("#gare");
    gareVue = nom;
    $("#form-gare").elements.gare.value = nom;
    if (!z.dataset.nom || z.dataset.nom !== nom) z.innerHTML = '<p class="vide">Chargement…</p>';
    try {
      const g = await api({ gare: nom });
      if (gareVue !== nom) return;
      z.dataset.nom = nom;
      const tableau = (titre, L, mot) => `<div class="carte"><h3>${titre}</h3>${L.length ? L.map((l) => `<div class="rang">
          <div class="h">${hhmm(l.reel)}${l.retard ? `<small><s>${hhmm(l.prevu)}</s></small>` : ""}</div>
          <div>${point(l.cie)} <b>${mot} ${esc(l.autre)}</b><small>${esc(cie(l.cie).nom)} · ${esc(l.service || "Train")} ${esc(l.numero)}${l.materiel ? " · " + esc(l.materiel) : ""}${l.retard ? ` · <span class="retard">+${l.retard} min</span>` : ""}</small></div>
          <div class="voie" title="Voie estimée">${esc(l.voie || "–")}</div></div>`).join("") : '<p class="vide">Rien dans les 12 prochaines heures.</p>'}</div>`;
      z.innerHTML = `<h2>${esc(g.gare)}</h2>${g.quais ? `<p class="intro">${esc(g.quais)}</p>` : ""}
        <div class="panneaux">${tableau("Départs", g.departs, "vers")}${tableau("Arrivées", g.arrivees, "de")}</div>
        <h2>Sans changer de train</h2><p class="intro">Cliquez une destination pour lancer la recherche.</p>
        <div class="directs">${g.directs.map((x) => `<button type="button" data-de="${esc(g.gare)}" data-vers="${esc(x.gare)}" title="dès ${duree(x.duree)}">${x.cies.map(point).join("")} ${esc(x.gare)} · ${duree(x.duree)}</button>`).join("") || '<span class="vide">Aucun départ.</span>'}</div>`;
    } catch (e) {
      z.innerHTML = `<p class="alerte">${esc(e.message)}</p>`;
    }
  }

  /* ---- navigation par ancre : #trajets?de=…, #gares?gare=…, #direct, #compagnies ---- */
  function route() {
    const [vue, query] = location.hash.slice(1).split("?");
    const active = ["trajets", "gares", "direct", "compagnies"].includes(vue) ? vue : "trajets";
    document.querySelectorAll("main > section").forEach((s) => (s.hidden = s.dataset.vue !== active));
    document.querySelectorAll("nav a").forEach((a) => (a.hash === "#" + active ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
    const p = Object.fromEntries(new URLSearchParams(query || ""));
    if (active === "trajets" && p.de && p.vers) { remplir(p); chercher(); }
    if (active === "gares" && p.gare) afficherGare(p.gare);
  }
  const aller = (h) => { if (location.hash === h) route(); else location.hash = h; };

  form.addEventListener("submit", (e) => { e.preventDefault(); chercher(); });
  $("#inverser").addEventListener("click", () => {
    [champs.de.value, champs.vers.value] = [champs.vers.value, champs.de.value];
    if (champs.de.value && champs.vers.value) chercher();
  });
  $("#tri").addEventListener("change", resultats);
  $("#filtre-direct").addEventListener("input", direct);
  $("#form-gare").addEventListener("submit", (e) => { e.preventDefault(); aller("#gares?" + new URLSearchParams({ gare: e.target.elements.gare.value.trim() })); });
  document.addEventListener("click", async (e) => {
    const g = e.target.closest("[data-gare]");
    if (g) return aller("#gares?" + new URLSearchParams({ gare: g.dataset.gare }));
    const t = e.target.closest("[data-de]");
    if (t) return aller("#trajets?" + new URLSearchParams({ de: t.dataset.de, vers: t.dataset.vers }));
    const c = e.target.closest("[data-copier]");
    if (c && resultat) {
      try { await navigator.clipboard.writeText(texteTrajet(classes()[c.dataset.copier])); c.textContent = "Copié"; } catch { c.textContent = "Copie impossible"; }
    }
  });
  window.addEventListener("hashchange", route);

  habitudes();
  charger().catch((e) => alerte(e.message)).finally(route);
  setInterval(() => {
    if (document.hidden) return;
    charger().catch(() => {});
    if (gareVue && !$("#v-gares").hidden) afficherGare(gareVue);
  }, 60000);
})();
