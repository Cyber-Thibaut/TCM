/* Carte des trains Arverne en circulation : position estimée d'après les horaires (ARV.position),
   retards et incidents déjà appliqués par ARV.donnees(). Pas de position GPS : le jeu ne la fournit pas. */
(async function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const esc = (x) => (window.TCM && TCM.esc ? TCM.esc(x) : String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]));
  const attendre = () => (window.ARV && window.TCM ? Promise.resolve() : new Promise((ok) => setTimeout(ok, 30)).then(attendre));
  await attendre();

  let Lf;
  try {
    Lf = await TCM.leaflet();
  } catch (e) {
    $("#ac-carte").innerHTML = '<p style="display:grid;height:100%;place-items:center;padding:2rem;text-align:center">La carte ne peut pas se charger pour le moment.</p>';
    return;
  }
  let D = await ARV.donnees();

  const carte = Lf.map("ac-carte", { zoomControl: false, preferCanvas: false }).setView([45.5, 3.1], 7);
  Lf.control.zoom({ position: "topright" }).addTo(carte);
  TCM.fondCarte(Lf, carte);

  const hm = ARV.hm;
  const lien = (c) => "/arverne-train.html?n=" + encodeURIComponent(c.numero) + (c.jour ? "&j=" + c.jour : "");
  const tous = () => [...D.circulations, ...(D.travaux || [])];
  const gamme = (c) => ARV.GAMMES[c.gamme] || ARV.GAMMES.autre;
  const actives = new Set(Object.keys(ARV.GAMMES));
  const marqueurs = new Map(); // id -> marker
  let choisi = null;
  let traceChoisie = null;

  /* ---------- réseau et gares ---------- */
  const coucheReseau = Lf.layerGroup().addTo(carte);
  const coucheGares = Lf.layerGroup().addTo(carte);
  const coucheTrains = Lf.layerGroup().addTo(carte);
  function dessinerReseau() {
    coucheReseau.clearLayers();
    coucheGares.clearLayers();
    const aretes = new Set(),
      gares = new Map();
    for (const c of D.circulations) {
      if (c.etat === "supprime") continue;
      let prec = null;
      for (const a of c.arrets) {
        const g = ARV.gare(a.gare);
        if (typeof g.lat !== "number") continue;
        gares.set(g.nom, g);
        if (prec && prec.nom !== g.nom) {
          const k = [prec.nom, g.nom].sort().join("|");
          if (!aretes.has(k)) {
            aretes.add(k);
            Lf.polyline(ARV.trace(prec.nom, g.nom).pts, { color: "#8A8F98", weight: 3, opacity: 0.55 }).addTo(coucheReseau);
          }
        }
        prec = g;
      }
    }
    for (const g of gares.values()) {
      Lf.marker([g.lat, g.lon], { icon: Lf.divIcon({ className: "", html: '<span class="ac-gare"></span>', iconSize: [9, 9] }), keyboard: false })
        .bindTooltip(g.nom, { direction: "top", offset: [0, -6] })
        .bindPopup(`<div class="ac-pop"><b>${esc(g.nom)}</b><p><a href="/arverne-gare.html?g=${encodeURIComponent(g.nom)}">Départs et arrivées →</a></p></div>`)
        .addTo(coucheGares);
    }
    /* projets à venir : tracé en pointillés, sans train */
    for (const p of ARV.PROJETS().filter((x) => x.statut !== "en_service")) {
      const gs = (p.gares || []).map((n) => ARV.gare(n)).filter((g) => typeof g.lat === "number");
      for (let i = 1; i < gs.length; i++)
        Lf.polyline(ARV.trace(gs[i - 1].nom, gs[i].nom).pts, { color: p.couleur || "#C8461C", weight: 4, opacity: 0.8, dashArray: "3 9" })
          .bindTooltip(`${p.nom} : projet à venir`, { sticky: true })
          .addTo(coucheReseau);
      for (const g of gs)
        if (!gares.has(g.nom))
          Lf.marker([g.lat, g.lon], { icon: Lf.divIcon({ className: "", html: '<span class="ac-gare"></span>', iconSize: [9, 9] }), keyboard: false })
            .bindTooltip(g.nom + " (projet)", { direction: "top", offset: [0, -6] })
            .addTo(coucheGares);
    }
    const pts = [...gares.values()].map((g) => [g.lat, g.lon]);
    if (pts.length && !dessinerReseau.fait) {
      carte.fitBounds(Lf.latLngBounds(pts).pad(0.1));
      dessinerReseau.fait = true;
    }
  }

  /* ---------- filtres ---------- */
  function dessinerFiltres() {
    $("#ac-filtres").innerHTML = Object.entries(ARV.GAMMES)
      .filter(([k]) => k !== "autre")
      .map(([k, g]) => `<button type="button" data-g="${k}" aria-pressed="${actives.has(k)}"><i class="pt" style="background:${g.couleur}"></i>${esc(g.nom)}</button>`)
      .join("");
    $("#ac-filtres").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-g]");
      if (!b) return;
      const k = b.dataset.g;
      actives.has(k) ? actives.delete(k) : actives.add(k);
      if (!actives.has("autre")) actives.add("autre");
      b.setAttribute("aria-pressed", actives.has(k));
      maj();
    });
  }

  /* ---------- mise à jour des positions ---------- */
  const perturbe = (c) => c.etat === "retard" || c.etat === "partiel" || c.etat === "supprime" || (c.retard || 0) > 0;
  const badge = (c) => {
    if (c.etat === "supprime") return '<span class="ac-etat supprime">Supprimé</span>';
    if (c.etat === "partiel") return '<span class="ac-etat partiel">Parcours modifié</span>';
    if ((c.retard || 0) > 0) return `<span class="ac-etat retard">+${c.retard} min</span>`;
    return '<span class="ac-etat ok">À l\'heure</span>';
  };
  const pastille = (c) => `<span class="pastille" style="background:${gamme(c).couleur};color:${gamme(c).texte}">${esc(c.numero)}</span>`;
  const popup = (c, p) => {
    if (c.gamme === "travaux")
      return `<div class="ac-pop"><b>Train de travaux ${esc(c.numero)}</b><p>${esc(c.origine)} → ${esc(c.terminus)}</p><p>${esc(ARV.filiale(c).nom)} · ${esc(c.materiel || "")}</p><p style="opacity:.6">Ne transporte aucun voyageur</p></div>`;
    const prochain = p.etat === "arret" ? p.de : p.vers;
    const h = prochain && (p.etat === "arret" ? prochain.arret.heureDepartReelle : prochain.arret.heureArriveeReelle);
    const ligne =
      p.etat === "arret"
        ? `En gare à ${esc(p.de.gare)}${h ? ", départ " + hm(h) : ""}`
        : p.etat === "roule"
          ? `Prochain arrêt : ${esc(p.vers.gare)}${h ? " à " + hm(h) : ""}`
          : "Départ de " + esc(p.de.gare) + (p.de.de ? " à " + hm(p.de.de) : "");
    return `<div class="ac-pop"><b>${esc(ARV.libelle(c))}</b><p>${esc(c.origine)} → ${esc(c.terminus)}</p><p>${ligne}</p>
      <p>${badge(c)}${c.message ? " " + esc(c.message) : ""}</p>
      <p style="opacity:.6">Position estimée d'après les horaires</p><p><a href="${lien(c)}">Fiche du train →</a></p></div>`;
  };
  const icone = (c, p) =>
    Lf.divIcon({
      className: "",
      html: `<span class="ac-marqueur ${c.etat === "partiel" ? "partiel" : perturbe(c) ? "retard" : ""} ${p.etat === "avant" ? "attente" : ""}" style="background:${gamme(c).couleur};color:${gamme(c).texte}">${esc(c.numero)}</span>`,
      iconSize: null,
      iconAnchor: [19, 11],
    });

  function maj() {
    const now = new Date();
    $("#ac-heure").textContent = hm(now);
    const vus = new Set();
    const enRoute = [],
      bientot = [],
      chantiers = [];
    for (const c of tous()) {
      if (!actives.has(c.gamme)) continue;
      const p = ARV.position(c, now);
      if (!p) continue;
      if (p.etat === "roule" || p.etat === "arret") {
        (c.gamme === "travaux" ? chantiers : enRoute).push({ c, p });
        vus.add(c.id);
        let m = marqueurs.get(c.id);
        if (!m) {
          m = Lf.marker([p.lat, p.lon], { icon: icone(c, p), keyboard: false, zIndexOffset: 500 });
          m.bindPopup("", { minWidth: 220 });
          m.on("popupopen", () => m.setPopupContent(popup(c, ARV.position(c, new Date()) || p)));
          m.on("click", () => choisir(c.id, false));
          marqueurs.set(c.id, m);
          m.addTo(coucheTrains);
        } else {
          m.setLatLng([p.lat, p.lon]);
          if (m._etat !== c.etat + (c.retard || 0)) m.setIcon(icone(c, p));
        }
        m._etat = c.etat + (c.retard || 0);
      } else if (p.etat === "avant" && p.de.de - now < 30 * 60000 && c.gamme !== "travaux") bientot.push({ c, p });
    }
    for (const [id, m] of marqueurs)
      if (!vus.has(id)) {
        coucheTrains.removeLayer(m);
        marqueurs.delete(id);
      }
    $("#ac-roulent").textContent = enRoute.length;
    $("#ac-retards").textContent = enRoute.filter((x) => perturbe(x.c)).length;
    liste(enRoute, bientot, now, chantiers);
  }

  function ligneListe({ c, p }, now) {
    const prochain = p.etat === "arret" ? p.de : p.vers;
    const info =
      p.etat === "arret"
        ? `En gare : ${esc(p.de.gare)}`
        : `Prochain arrêt : ${esc(p.vers.gare)} dans ${Math.max(0, Math.round((p.vers.ar - now) / 60000))} min`;
    const dep = p.etat === "avant" ? `Départ ${hm(p.de.de)}` : "";
    return `<button type="button" class="ac-train" data-id="${esc(c.id)}"${c.id === choisi ? ' aria-current="true"' : ""}>
      <span class="ac-num">${pastille(c)}</span>
      <span class="ac-trajet">${esc(c.origine)} → ${esc(c.terminus)}</span>${badge(c)}
      <span class="ac-info">${p.etat === "avant" ? dep + " · " + esc(c.origine) : info}</span></button>`;
  }
  function ligneChantier({ c, p }, now) {
    const info = p.etat === "arret" ? `En gare : ${esc(p.de.gare)}` : `Prochain arrêt : ${esc(p.vers.gare)} dans ${Math.max(0, Math.round((p.vers.ar - now) / 60000))} min`;
    return `<button type="button" class="ac-train" data-id="${esc(c.id)}"${c.id === choisi ? ' aria-current="true"' : ""}>
      <span class="ac-num">${pastille(c)}</span><span class="ac-trajet">${esc(c.origine)} → ${esc(c.terminus)}</span><span class="ac-etat ok">Travaux</span>
      <span class="ac-info">${info} · pas de voyageurs</span></button>`;
  }
  function liste(enRoute, bientot, now, chantiers = []) {
    enRoute.sort((a, b) => a.c.terminus.localeCompare(b.c.terminus, "fr") || a.c.numero.localeCompare(b.c.numero));
    bientot.sort((a, b) => a.p.de.de - b.p.de.de);
    $("#ac-liste").innerHTML =
      (enRoute.length ? `<h2>En circulation (${enRoute.length})</h2>` + enRoute.map((x) => ligneListe(x, now)).join("") : '<p class="ac-vide">Aucun train en circulation pour le moment.</p>') +
      (bientot.length ? `<h2>Départs dans la demi-heure (${bientot.length})</h2>` + bientot.map((x) => ligneListe(x, now)).join("") : "") +
      (chantiers.length ? `<h2>Trains de travaux (${chantiers.length})</h2>` + chantiers.map((x) => ligneChantier(x, now)).join("") : "");
  }
  $("#ac-liste").addEventListener("click", (e) => {
    const b = e.target.closest(".ac-train");
    if (b) choisir(b.dataset.id, true);
  });

  /* ---------- sélection d'un train : tracé de son parcours ---------- */
  function choisir(id, centrer) {
    choisi = choisi === id && centrer ? null : id;
    if (traceChoisie) (coucheReseau.removeLayer(traceChoisie), (traceChoisie = null));
    const c = tous().find((x) => x.id === choisi);
    if (c) {
      const ar = c.arrets.filter((a) => !a.supprime && typeof ARV.gare(a.gare).lat === "number");
      const pts = [];
      for (let i = 1; i < ar.length; i++) pts.push(...ARV.trace(ar[i - 1].gare, ar[i].gare).pts);
      traceChoisie = Lf.polyline(pts, { color: gamme(c).couleur, weight: 5, opacity: 0.9, dashArray: "8 6" }).addTo(coucheReseau);
      const m = marqueurs.get(c.id);
      if (m && centrer) {
        carte.flyTo(m.getLatLng(), Math.max(carte.getZoom(), 9), { duration: 0.8 });
        m.openPopup();
      }
    }
    maj();
  }

  /* ---------- démarrage ---------- */
  dessinerFiltres();
  dessinerReseau();
  $("#ac-note").textContent =
    (D.source === "demo" ? "Données de démonstration. " : "") +
    (ARV.PROJETS().some((p) => p.statut !== "en_service") ? "Les pointillés montrent les projets à venir (" + ARV.PROJETS().filter((p) => p.statut !== "en_service").map((p) => p.nom).join(", ") + ") : aucun train n'y circule encore. " : "") +
    "Positions estimées d'après les horaires et les retards connus, le long de la voie ferrée quand son tracé est connu, en ligne droite sinon. Mise à jour toutes les 5 secondes.";
  maj();
  setInterval(maj, 5000);
  /* rechargement des horaires, des retards et des incidents toutes les 2 minutes */
  setInterval(async () => {
    try {
      D = await ARV.donnees({ recharger: true });
      dessinerReseau();
      maj();
    } catch (e) {}
  }, 120000);
})();
