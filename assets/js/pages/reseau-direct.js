/* Page cachée « réseau en direct » : carte temps réel et panneau de gare, toutes compagnies mélangées.
   Données : /api/reseau (clés API côté serveur uniquement). Position d'un train = interpolation entre ses deux
   arrêts encadrants (même logique que discord-bot/src/trafic.js : position()), heures en minutes depuis minuit Paris. */
(async function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const esc = (x) => String(x == null ? "" : x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const hhmm = (m) => (m == null ? "--:--" : String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, "0") + ":" + String(Math.round(((m % 60) + 60) % 60)).padStart(2, "0"));
  const cleGare = (s) =>
    String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\bsaint\b/g, "st").replace(/\bsainte\b/g, "ste").trim();
  /* minutes (décimales) depuis minuit à Paris */
  const maintenant = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    return (+p.hour % 24) * 60 + +p.minute + +p.second / 60;
  };

  let D = { compagnies: [], circulations: [] };
  const cie = (id) => D.compagnies.find((c) => c.id === id) || { nom: id, couleur: "#888" };
  const actives = new Set();

  async function charger() {
    const r = await fetch("/api/reseau");
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erreur || "HTTP " + r.status);
    D = j;
    for (const c of D.compagnies) if (!actives.has(c.id) && !D._vu) actives.add(c.id);
    D._vu = true;
    $("#rd-cies").innerHTML = D.compagnies.map((c) => `<span class="${c.ok ? "" : "hs"}" title="${c.ok ? c.n + " trains" : "API indisponible"}"><i style="background:${esc(c.couleur)}"></i>${esc(c.nom)}</span>`).join("");
    filtres();
    gares();
  }

  /* ---- position ---- */
  const tA = (a) => a.arr ?? a.dep;
  const tD = (a) => a.dep ?? a.arr;
  function position(c, t) {
    const st = c.arrets.filter((a) => tA(a) != null);
    if (st.length < 2) return null;
    const x = t - (c.retard > 0 ? c.retard : 0);
    const premier = tD(st[0]), dernier = tA(st[st.length - 1]);
    if (!(x >= premier && x <= dernier) && !c.en_circulation) return null;
    if (x < premier) return { de: st[0], vers: st[0], k: 0, quai: true };
    if (x >= dernier) return { de: st[st.length - 1], vers: st[st.length - 1], k: 1, quai: true };
    for (let i = 0; i < st.length; i++) {
      const s = st[i], n = st[i + 1];
      if (x >= tA(s) && x <= tD(s)) return { de: s, vers: n || s, k: 0, quai: true };
      if (n && x > tD(s) && x < tA(n)) return { de: s, vers: n, k: (x - tD(s)) / Math.max(1, tA(n) - tD(s)), quai: false };
    }
    return null;
  }
  function latlon(p) {
    const a = p.de, b = p.vers;
    if (a.lat == null && b.lat == null) return null;
    if (a.lat == null) return [b.lat, b.lon];
    if (b.lat == null || p.quai) return [a.lat, a.lon];
    return [a.lat + (b.lat - a.lat) * p.k, a.lon + (b.lon - a.lon) * p.k];
  }
  /* position fiable seulement si le jeu annonce le train en circulation, sinon « théorique » */
  const theorique = (c) => !c.en_circulation;

  /* ---- vues ---- */
  function vue(v) {
    document.querySelectorAll(".rd-onglets button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.vue === v)));
    $("#rd-carte").hidden = v !== "carte";
    $("#rd-gare").hidden = v !== "gare";
    if (v === "carte" && carte) setTimeout(() => carte.invalidateSize(), 50);
    const u = new URL(location.href);
    u.searchParams.set("vue", v);
    history.replaceState(null, "", u);
    if (v === "gare") panneau();
  }
  document.querySelector(".rd-onglets").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-vue]");
    if (b) vue(b.dataset.vue);
  });

  /* ---- carte ---- */
  let Lf, carte, marqueurs = new Map(), couche, coucheGares, ajuste = false;
  async function initCarte() {
    Lf = await TCM.leaflet();
    carte = Lf.map("rd-map", { zoomControl: false }).setView([46.6, 2.5], 6);
    Lf.control.zoom({ position: "topright" }).addTo(carte);
    TCM.fondCarte(Lf, carte);
    coucheGares = Lf.layerGroup().addTo(carte);
    couche = Lf.layerGroup().addTo(carte);
  }
  function filtres() {
    $("#rd-filtres").innerHTML = D.compagnies.map((c) => `<button type="button" data-c="${esc(c.id)}" aria-pressed="${actives.has(c.id)}"><i class="pt" style="background:${esc(c.couleur)}"></i>${esc(c.nom)}</button>`).join("");
  }
  $("#rd-filtres").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-c]");
    if (!b) return;
    actives.has(b.dataset.c) ? actives.delete(b.dataset.c) : actives.add(b.dataset.c);
    filtres();
    maj();
  });
  const icone = (c, co, retard) =>
    Lf.divIcon({ className: "", html: `<span class="ac-marqueur ${retard ? "retard" : ""}" style="background:${esc(co.couleur)}">${esc(c.numero)}</span>`, iconSize: null, iconAnchor: [19, 11] });
  const lib = (c) => `${esc(c.service || "Train")} ${esc(c.numero)}`;
  const trajet = (c) => `${esc(c.arrets[0].g)} → ${esc(c.arrets[c.arrets.length - 1].g)}`;

  function dessinerGares() {
    if (!carte) return;
    coucheGares.clearLayers();
    const vues = new Map();
    for (const c of D.circulations) for (const a of c.arrets) if (a.lat != null && !vues.has(cleGare(a.g))) vues.set(cleGare(a.g), a);
    for (const a of vues.values())
      Lf.marker([a.lat, a.lon], { icon: Lf.divIcon({ className: "", html: '<span class="ac-gare"></span>', iconSize: [9, 9] }), keyboard: false })
        .bindTooltip(a.g, { direction: "top", offset: [0, -6] })
        .on("click", () => { $("#rd-recherche").value = a.g; vue("gare"); })
        .addTo(coucheGares);
  }

  function maj() {
    const t = maintenant();
    $("#rd-heure").textContent = hhmm(t);
    if (!carte) return;
    const vus = new Set(), liste = [];
    for (const c of D.circulations) {
      if (!actives.has(c.cie)) continue;
      const p = position(c, t);
      const ll = p && latlon(p);
      if (!p || !ll) continue;
      const co = cie(c.cie), retard = c.retard > 0;
      vus.add(c.id);
      liste.push({ c, p, co });
      let m = marqueurs.get(c.id);
      if (!m) {
        m = Lf.marker(ll, { icon: icone(c, co, retard), keyboard: false, zIndexOffset: 500 }).addTo(couche);
        m.bindPopup("", { minWidth: 220 });
        m.on("popupopen", () => m.setPopupContent(popup(c, co)));
        marqueurs.set(c.id, m);
      } else {
        m.setLatLng(ll);
        if (m._r !== retard) m.setIcon(icone(c, co, retard));
      }
      m._r = retard;
    }
    for (const [id, m] of marqueurs) if (!vus.has(id)) (couche.removeLayer(m), marqueurs.delete(id));
    /* « En route » = trains qui roulent entre deux gares ; « En gare » = à quai (arrêt ou départ proche) */
    $("#rd-roulent").textContent = liste.filter((x) => !x.p.quai).length;
    $("#rd-engare").textContent = liste.filter((x) => x.p.quai).length;
    $("#rd-retards").textContent = liste.filter((x) => x.c.retard > 0).length;
    liste.sort((a, b) => a.co.nom.localeCompare(b.co.nom) || String(a.c.numero).localeCompare(String(b.c.numero)));
    $("#rd-liste").innerHTML = liste.length
      ? liste
          .map(({ c, p, co }) => {
            const info = p.quai ? `En gare : ${esc(p.de.g)}` : `Prochain arrêt : ${esc(p.vers.g)} à ${hhmm(tA(p.vers) + (c.retard > 0 ? c.retard : 0))}`;
            return `<button type="button" class="ac-train" data-id="${esc(c.id)}"><span class="ac-num"><span class="pastille" style="background:${esc(co.couleur)}">${esc(c.numero)}</span></span><span class="ac-trajet">${trajet(c)}</span>${c.retard > 0 ? `<span class="ac-etat retard">+${c.retard} min</span>` : '<span class="ac-etat ok">À l\'heure</span>'}<span class="ac-info">${esc(co.nom)} · ${info}${theorique(c) ? " ≈" : ""}</span></button>`;
          })
          .join("")
      : '<p class="ac-vide">Aucun train en circulation pour le moment.</p>';
    if (!ajuste && marqueurs.size) {
      ajuste = true;
      carte.fitBounds(Lf.latLngBounds([...marqueurs.values()].map((m) => m.getLatLng())).pad(0.15), { maxZoom: 9 });
    }
  }
  function popup(c, co) {
    const p = position(c, maintenant());
    const ou = !p ? "" : p.quai ? `En gare à ${esc(p.de.g)}` : `${esc(p.de.g)} → ${esc(p.vers.g)}`;
    return `<div class="ac-pop"><b>${lib(c)}</b><p>${esc(co.nom)}</p><p>${trajet(c)}</p><p>${ou}${c.retard > 0 ? ` · +${c.retard} min` : ""}</p>${c.materiel ? `<p>${esc(c.materiel)}</p>` : ""}${theorique(c) ? '<p style="opacity:.6">≈ position selon l\'horaire : le jeu ne signale pas ce train en circulation</p>' : ""}</div>`;
  }
  $("#rd-liste").addEventListener("click", (e) => {
    const b = e.target.closest(".ac-train");
    const m = b && marqueurs.get(b.dataset.id);
    if (m) (carte.flyTo(m.getLatLng(), Math.max(carte.getZoom(), 9), { duration: 0.8 }), m.openPopup());
  });

  /* ---- panneau de gare (compagnies mélangées) ---- */
  let mode = "departs";
  function gares() {
    const m = new Map();
    for (const c of D.circulations) for (const a of c.arrets) if (!m.has(cleGare(a.g))) m.set(cleGare(a.g), a.g);
    $("#rd-gares").innerHTML = [...m.values()].sort((a, b) => a.localeCompare(b, "fr")).map((n) => `<option value="${esc(n)}">`).join("");
    D._noms = m;
  }
  function trouver(texte) {
    const k = cleGare(texte);
    if (!k || !D._noms) return null;
    const ks = [...D._noms.keys()];
    const kk = ks.find((x) => x === k) || ks.find((x) => x.startsWith(k)) || ks.find((x) => x.includes(k));
    return kk ? D._noms.get(kk) : null;
  }
  function panneau() {
    const nom = trouver($("#rd-recherche").value);
    const el = $("#rd-panneau");
    if (!nom) return void (el.innerHTML = '<p class="rd-vide">Saisissez le nom d\'une gare.</p>');
    const t = maintenant(), k = cleGare(nom), lignes = [];
    for (const c of D.circulations) {
      const i = c.arrets.findIndex((a) => cleGare(a.g) === k);
      if (i < 0) continue;
      const a = c.arrets[i], r = c.retard > 0 ? c.retard : 0;
      const prevu = mode === "departs" ? (i < c.arrets.length - 1 ? a.dep : null) : i > 0 ? a.arr : null;
      if (prevu == null) continue;
      const reel = prevu + r;
      if (reel < t - 1 || reel > t + 12 * 60) continue;
      lignes.push({ c, a, prevu, reel, r, autre: mode === "departs" ? c.arrets[c.arrets.length - 1] : c.arrets[0] });
    }
    lignes.sort((x, y) => x.reel - y.reel);
    el.innerHTML =
      `<h2>${esc(nom)} · ${mode === "departs" ? "Départs" : "Arrivées"}</h2>` +
      (lignes.length
        ? lignes
            .slice(0, 14)
            .map(({ c, a, prevu, reel, r, autre }) => {
              const co = cie(c.cie);
              return `<div class="rd-ligne"><div class="h">${hhmm(reel)}${r ? `<s>${hhmm(prevu)}</s>` : ""}</div>
                <div class="dest">${esc(autre.g)}<small><span class="cie" style="background:${esc(co.couleur)}">${esc(co.nom)}</span>${lib(c)}${c.materiel ? " · " + esc(c.materiel) : ""}</small></div>
                <div class="st ${r ? "retard" : "ok"}">${r ? "+" + c.retard + " min" : "À l'heure"}</div><div class="v">${esc(a.voie || "")}</div></div>`;
            })
            .join("")
        : '<p class="rd-vide">Aucun train dans les prochaines heures.</p>');
  }
  $("#rd-recherche").addEventListener("input", panneau);
  $("#rd-recherche").addEventListener("change", () => { const n = trouver($("#rd-recherche").value); if (n) $("#rd-recherche").value = n; panneau(); });
  document.querySelector(".rd-mode").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-mode]");
    if (!b) return;
    mode = b.dataset.mode;
    document.querySelectorAll(".rd-mode button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    panneau();
  });

  /* ---- démarrage ---- */
  const attendre = () => (window.TCM ? Promise.resolve() : new Promise((ok) => setTimeout(ok, 30)).then(attendre));
  await attendre();
  const q = new URLSearchParams(location.search);
  if (q.get("g")) $("#rd-recherche").value = q.get("g");
  try {
    await charger();
  } catch (e) {
    $("#rd-liste").innerHTML = `<p class="rd-erreur">Données indisponibles : ${esc(e.message)}</p>`;
  }
  try {
    await Promise.race([initCarte(), new Promise((_, ko) => setTimeout(() => ko(new Error("délai")), 15000))]);
  } catch (e) {
    $("#rd-map").innerHTML = '<p class="rd-erreur">La carte ne peut pas se charger pour le moment.</p>';
  }
  $("#rd-note").textContent = "Positions estimées d'après les horaires et les retards (≈ quand le jeu ne signale pas le train en route), en ligne droite entre les gares. Données rafraîchies chaque minute.";
  dessinerGares();
  maj();
  vue(q.get("vue") === "gare" || q.get("g") ? "gare" : "carte");
  setInterval(() => { maj(); if (!$("#rd-gare").hidden) panneau(); }, 5000);
  setInterval(async () => { try { await charger(); dessinerGares(); } catch (e) {} }, 60000);
})();
