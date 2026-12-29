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

  /* ---- état, filtres, suivi (hash/URL : ?vue=&c=&e=&q=&t=&g=) ---- */
  const etatsActifs = new Set();
  let recherche = "", selId = null, mode = "departs";
  const LS = "rd-epingles", LSE = "rd-suivi-etat";
  const lire = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let epingles = lire(LS, { trains: [], gares: [] });
  const ARVetat = new Map(); /* numéro → { etat, message } d'après ARV.appliquerIncidents (INCIDENTS.md) */
  async function chargerIncidents() {
    if (!window.ARV || !ARV.donnees) return;
    try {
      const d = await ARV.donnees();
      ARVetat.clear();
      for (const c of d.circulations) if (c.etat && c.etat !== "prevu") ARVetat.set(String(c.numero), { etat: c.etat, message: c.message || "" });
      const inc = await ARV.incidents();
      const e = ARV.etatReseau(inc);
      const el = $("#rd-incidents");
      el.hidden = !e.nb;
      if (e.nb) el.innerHTML = `${esc(e.texte)} · ${e.nb} incident${e.nb > 1 ? "s" : ""} en cours · <a href="/arverne-trafic.html">Info trafic</a>`;
    } catch (err) {}
  }
  window.addEventListener("arverne:incidents", async () => { try { await ARV.donnees({ recharger: true }); } catch (e) {} await chargerIncidents(); maj(); if (!$("#rd-gare").hidden) panneau(); });
  /* partiel / supprime : jamais deviné, seulement lu depuis les incidents ; retard : champ du flux */
  const etatDe = (c) => {
    const a = ARVetat.get(String(c.numero));
    if (a && (a.etat === "supprime" || a.etat === "partiel")) return a.etat;
    return c.retard > 0 ? "retard" : "prevu";
  };
  const etatTxt = { retard: "Retard", partiel: "Parcours modifié", supprime: "Supprimé", prevu: "À l'heure" };
  const messageDe = (c) => (ARVetat.get(String(c.numero)) || {}).message || "";
  const motsDe = (c) => cleGare([c.numero, c.service, cie(c.cie).nom, ...c.arrets.map((a) => a.g)].join(" "));
  const passe = (c) => {
    if (!actives.has(c.cie)) return false;
    if (etatsActifs.size && !etatsActifs.has(etatDe(c))) return false;
    if (recherche) { const k = cleGare(recherche); if (!k.split(" ").every((m) => motsDe(c).includes(m))) return false; }
    return true;
  };
  function url() {
    const u = new URL(location.href);
    const set = (k, v) => (v ? u.searchParams.set(k, v) : u.searchParams.delete(k));
    set("c", D.compagnies.length && actives.size !== D.compagnies.length ? [...actives].join(",") : "");
    set("e", [...etatsActifs].join(","));
    set("q", recherche);
    set("t", selId);
    set("g", $("#rd-recherche").value);
    history.replaceState(null, "", u);
  }
  /* split-flap court : seuls les caractères qui changent se retournent */
  function flap(el, txt) {
    if (el.textContent === txt) return;
    const avant = el.textContent;
    el.innerHTML = [...txt].map((ch, i) => (ch !== avant[i] && avant ? `<em class="rd-flap go"><em>${esc(ch)}</em></em>` : esc(ch))).join("");
    el.setAttribute("aria-label", txt);
  }
  const lienBillet = (de, a, heure) => `/billets.html?${new URLSearchParams({ de, a, ...(heure != null ? { h: Math.floor((heure % 1440) / 60) } : {}) })}#/resultats`;

  /* ---- vues ---- */
  const VUES = ["carte", "gare", "suivi"];
  function vue(v) {
    document.querySelectorAll(".rd-onglets button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.vue === v)));
    for (const x of VUES) $("#rd-" + x).hidden = x !== v;
    if (v === "carte" && carte) setTimeout(() => carte.invalidateSize(), 50);
    const u = new URL(location.href);
    u.searchParams.set("vue", v);
    history.replaceState(null, "", u);
    if (v === "gare") panneau();
    if (v === "suivi") suivi();
  }
  document.querySelector(".rd-onglets").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-vue]");
    if (b) vue(b.dataset.vue);
  });
  $("#rd-imprimer").addEventListener("click", () => window.print());

  /* ---- carte ---- */
  let Lf, carte, marqueurs = new Map(), couche, coucheGares, coucheSillon, ajuste = false;
  async function initCarte() {
    Lf = await TCM.leaflet();
    carte = Lf.map("rd-map", { zoomControl: false }).setView([46.6, 2.5], 6);
    Lf.control.zoom({ position: "topright" }).addTo(carte);
    TCM.fondCarte(Lf, carte);
    coucheGares = Lf.layerGroup().addTo(carte);
    coucheSillon = Lf.layerGroup().addTo(carte);
    couche = Lf.layerGroup().addTo(carte);
  }
  function filtres() {
    $("#rd-filtres").innerHTML = D.compagnies.map((c) => `<button type="button" data-c="${esc(c.id)}" aria-pressed="${actives.has(c.id)}"><i class="pt" style="background:${esc(c.couleur)}"></i>${esc(c.nom)}</button>`).join("");
  }
  $("#rd-filtres").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-c]");
    if (!b) return;
    actives.has(b.dataset.c) ? actives.delete(b.dataset.c) : actives.add(b.dataset.c);
    filtres(); maj(); url();
  });
  $("#rd-etats").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-e]");
    if (!b) return;
    etatsActifs.has(b.dataset.e) ? etatsActifs.delete(b.dataset.e) : etatsActifs.add(b.dataset.e);
    b.setAttribute("aria-pressed", String(etatsActifs.has(b.dataset.e)));
    maj(); url();
  });
  $("#rd-q").addEventListener("input", (e) => { recherche = e.target.value; maj(); url(); });
  const icone = (c, co, e, sel) =>
    Lf.divIcon({ className: "", html: `<span class="ac-marqueur ${e === "retard" ? "retard" : ""} ${sel ? "sel" : ""}" style="background:${esc(co.couleur)}">${esc(c.numero)}</span>`, iconSize: null, iconAnchor: [19, 11] });
  const lib = (c) => `${esc(c.service || "Train")} ${esc(c.numero)}`;
  const trajet = (c) => `${esc(c.arrets[0].g)} → ${esc(c.arrets[c.arrets.length - 1].g)}`;
  const trainParId = (id) => D.circulations.find((c) => c.id === id);

  function dessinerGares() {
    if (!carte) return;
    coucheGares.clearLayers();
    const vues = new Map();
    for (const c of D.circulations) for (const a of c.arrets) if (a.lat != null && !vues.has(cleGare(a.g))) vues.set(cleGare(a.g), a);
    for (const a of vues.values())
      Lf.marker([a.lat, a.lon], { icon: Lf.divIcon({ className: "", html: '<span class="ac-gare"></span>', iconSize: [9, 9] }), keyboard: false })
        .bindTooltip(a.g, { direction: "top", offset: [0, -6] })
        .on("click", () => { $("#rd-recherche").value = a.g; vue("gare"); url(); })
        .addTo(coucheGares);
  }

  function maj() {
    const t = maintenant();
    flap($("#rd-heure"), hhmm(t));
    if (!carte) return;
    const vus = new Set(), liste = [], tous = [];
    for (const c of D.circulations) {
      if (!actives.has(c.cie)) continue;
      const p = position(c, t);
      const ll = p && latlon(p);
      if (!p || !ll) continue;
      tous.push({ c, p });
      if (!passe(c)) continue;
      const co = cie(c.cie), e = etatDe(c), sel = c.id === selId;
      vus.add(c.id);
      liste.push({ c, p, co, e });
      let m = marqueurs.get(c.id);
      if (!m) {
        m = Lf.marker(ll, { icon: icone(c, co, e, sel), keyboard: false, zIndexOffset: 500 }).addTo(couche);
        m.on("click", () => choisir(c.id, false));
        marqueurs.set(c.id, m);
      } else {
        m.setLatLng(ll);
        if (m._e !== e || m._s !== sel) m.setIcon(icone(c, co, e, sel));
      }
      m._e = e; m._s = sel;
    }
    for (const [id, m] of marqueurs) if (!vus.has(id)) (couche.removeLayer(m), marqueurs.delete(id));
    /* « En route » = entre deux gares ; « En gare » = à quai ; « En retard » = retard annoncé (hors filtres d'état et de recherche) */
    flap($("#rd-roulent"), String(tous.filter((x) => !x.p.quai).length));
    flap($("#rd-engare"), String(tous.filter((x) => x.p.quai).length));
    flap($("#rd-retards"), String(tous.filter((x) => x.c.retard > 0).length));
    liste.sort((a, b) => a.co.nom.localeCompare(b.co.nom) || String(a.c.numero).localeCompare(String(b.c.numero)));
    $("#rd-liste").innerHTML = liste.length
      ? liste
          .map(({ c, p, co, e }) => {
            const info = p.quai ? `En gare : ${esc(p.de.g)}` : `Prochain arrêt : ${esc(p.vers.g)} à ${hhmm(tA(p.vers) + (c.retard > 0 ? c.retard : 0))}`;
            const ep = epingles.trains.includes(c.id);
            return `<button type="button" class="ac-train" data-id="${esc(c.id)}" aria-current="${c.id === selId}"><span class="ac-num"><span class="pastille" style="background:${esc(co.couleur)}">${esc(c.numero)}</span></span><span class="ac-trajet">${trajet(c)}</span>${e === "prevu" ? '<span class="ac-etat ok">À l\'heure</span>' : `<span class="ac-etat ${e}">${e === "retard" ? "+" + c.retard + " min" : etatTxt[e]}</span>`}<span class="ac-info">${esc(co.nom)} · ${info}${theorique(c) ? " ≈" : ""}${ep ? " · épinglé" : ""}</span></button>`;
          })
          .join("")
      : '<p class="ac-vide">Aucun train ne correspond aux filtres.</p>';
    if (!ajuste && marqueurs.size) {
      ajuste = true;
      if (!selId) carte.fitBounds(Lf.latLngBounds([...marqueurs.values()].map((m) => m.getLatLng())).pad(0.15), { maxZoom: 9 });
    }
    if (selId) fiche(false);
  }

  /* ---- sélection croisée : liste ⇄ carte ⇄ fiche ---- */
  function choisir(id, voler = true) {
    selId = selId === id && !voler ? selId : id;
    tracer();
    maj();
    fiche(voler);
    url();
  }
  function tracer() {
    if (!carte) return;
    coucheSillon.clearLayers();
    const c = selId && trainParId(selId);
    if (!c) return;
    const pts = c.arrets.filter((a) => a.lat != null).map((a) => [a.lat, a.lon]);
    if (pts.length < 2) return;
    const inc = etatDe(c) !== "prevu";
    const l = Lf.polyline(pts, { color: inc ? "#C8461C" : "#E9E6E1", weight: 4, opacity: 0.95, className: "rd-sillon" + (inc ? " reg-incident" : "") }).addTo(coucheSillon);
    const el = l.getElement && l.getElement();
    if (el) el.setAttribute("pathLength", "1");
    for (const a of c.arrets) if (a.lat != null) Lf.circleMarker([a.lat, a.lon], { radius: 4, color: "#E9E6E1", weight: 2, fillColor: "#1E2229", fillOpacity: 1 }).bindTooltip(a.g).addTo(coucheSillon);
  }
  function fiche(voler) {
    const el = $("#rd-fiche");
    const c = selId && trainParId(selId);
    if (!c) { el.hidden = true; return; }
    const co = cie(c.cie), r = c.retard > 0 ? c.retard : 0, t = maintenant(), p = position(c, t), e = etatDe(c);
    const deb = c.arrets[0], fin = c.arrets[c.arrets.length - 1];
    const courant = p ? (p.quai ? p.de : p.vers) : null;
    const iNext = courant ? c.arrets.indexOf(courant) : 0;
    const orig = courant && !p.quai ? courant : courant || deb;
    const ep = epingles.trains.includes(c.id);
    const ARVgare = window.ARV && ARV.gare ? ARV.gare : null;
    const tcm = ARVgare && courant ? ARVgare(courant.g).tcm : null;
    const sup = e === "supprime";
    const od = (a, lbl, h) => `<div><small>${lbl}</small><b>${h == null ? "--:--" : hhmm(h + r)}</b>${esc(a.g)}</div>`;
    el.innerHTML = `<div class="hd"><b>${lib(c)} · ${esc(co.nom)}</b><button type="button" data-fermer aria-label="Fermer la fiche">×</button></div>
      <div class="bd">
        <div class="od">${od(deb, "Départ", tD(deb))}${od(fin, "Arrivée", tA(fin))}</div>
        ${e !== "prevu" ? `<p class="msg">${etatTxt[e]}${e === "retard" ? " : +" + c.retard + " min" : ""}${messageDe(c) ? " · " + esc(messageDe(c)) : ""}</p>` : ""}
        <ol>${c.arrets.map((a, i) => `<li class="${a === courant ? "cur" : ""} ${sup ? "sup" : ""}"><span><button type="button" data-gare="${esc(a.g)}">${esc(a.g)}</button></span><span>${hhmm(tD(a) + r)}</span><span class="vv">${esc(a.voie || "–")}</span></li>`).join("")}</ol>
        ${tcm ? `<span class="tcm">Correspondance TCM · ${esc(tcm)}</span>` : ""}
        ${theorique(c) ? '<p class="mention">Position selon l\'horaire : le jeu ne signale pas ce train en circulation.</p>' : ""}
        <div class="actions">
          ${sup ? "" : `<a class="p" href="${lienBillet(orig.g, fin.g, tD(orig) + r)}">Réserver ce tronçon</a>`}
          <a href="/arverne-train.html?n=${encodeURIComponent(c.numero)}">Fiche train</a>
          <a href="/itineraire.html">Calculer</a>
          <button type="button" data-epingle aria-pressed="${ep}">${ep ? "Épinglé" : "Épingler"}</button>
        </div>
        <p class="mention">Réservation fictive, sans paiement réel.</p>
      </div>`;
    el.hidden = false;
    const m = marqueurs.get(c.id);
    if (voler && m && carte) carte.flyTo(m.getLatLng(), Math.max(carte.getZoom(), 8), { duration: 0.6 });
  }
  $("#rd-fiche").addEventListener("click", (e) => {
    if (e.target.closest("[data-fermer]")) { selId = null; tracer(); maj(); url(); return; }
    const g = e.target.closest("[data-gare]");
    if (g) { $("#rd-recherche").value = g.dataset.gare; vue("gare"); url(); return; }
    if (e.target.closest("[data-epingle]")) basculerTrain(selId);
  });
  $("#rd-liste").addEventListener("click", (e) => {
    const b = e.target.closest(".ac-train");
    if (b) choisir(b.dataset.id, true);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && selId) { selId = null; tracer(); maj(); url(); } });

  /* ---- épinglés et suivi local ---- */
  function basculerTrain(id) {
    const i = epingles.trains.indexOf(id);
    i < 0 ? epingles.trains.push(id) : epingles.trains.splice(i, 1);
    ecrire(LS, epingles);
    maj();
    if (!$("#rd-suivi").hidden) suivi();
  }
  function basculerGare(nom) {
    const k = cleGare(nom), i = epingles.gares.findIndex((g) => cleGare(g) === k);
    i < 0 ? epingles.gares.push(nom) : epingles.gares.splice(i, 1);
    ecrire(LS, epingles);
    if (!$("#rd-gare").hidden) panneau();
    if (!$("#rd-suivi").hidden) suivi();
  }
  /* alerte visuelle : un train épinglé dont le retard ou l'état a changé depuis la dernière visite */
  function changements() {
    const avant = lire(LSE, {}), apres = {}, ch = {};
    for (const id of epingles.trains) {
      const c = trainParId(id);
      if (!c) continue;
      apres[id] = etatDe(c) + ":" + (c.retard || 0);
      if (avant[id] && avant[id] !== apres[id]) ch[id] = avant[id];
    }
    return { apres, ch };
  }
  function suivi() {
    const { apres, ch } = changements();
    const t = maintenant();
    const trains = epingles.trains.map(trainParId).filter(Boolean);
    const gares = epingles.gares;
    $("#rd-epingles").innerHTML =
      '<h2>Suivi</h2>' +
      (!trains.length && !gares.length ? '<p class="rd-vide">Épinglez un train depuis sa fiche, ou une gare depuis le panneau de gare. Le suivi reste sur cet appareil.</p>' : "") +
      trains.map((c) => {
        const e = etatDe(c), p = position(c, t), co = cie(c.cie);
        return `<div class="rd-ligne"><div class="h">${esc(c.numero)}</div><div class="dest">${trajet(c)}<small><span class="cie" style="background:${esc(co.couleur)}">${esc(co.nom)}</span>${p ? (p.quai ? "En gare : " + esc(p.de.g) : "Vers " + esc(p.vers.g)) : "Pas en circulation"}${ch[c.id] ? " · modifié depuis la dernière visite" : ""}</small></div><div class="st ${e}">${e === "retard" ? "+" + c.retard + " min" : etatTxt[e]}</div><div class="v"><button type="button" class="rd-pin" data-voir="${esc(c.id)}">Voir</button></div></div>`;
      }).join("") +
      gares.map((g) => `<div class="rd-ligne"><div class="h">Gare</div><div class="dest">${esc(g)}</div><div class="st"></div><div class="v"><button type="button" class="rd-pin" data-gare="${esc(g)}">Ouvrir</button></div></div>`).join("");
    ecrire(LSE, apres);
  }
  $("#rd-epingles").addEventListener("click", (e) => {
    const v = e.target.closest("[data-voir]"), g = e.target.closest("[data-gare]");
    if (v) { vue("carte"); choisir(v.dataset.voir, true); }
    if (g) { $("#rd-recherche").value = g.dataset.gare; vue("gare"); url(); }
  });

  /* ---- panneau de gare (compagnies mélangées) ---- */
  function gares() {
    const m = new Map();
    for (const c of D.circulations) for (const a of c.arrets) if (!m.has(cleGare(a.g))) m.set(cleGare(a.g), a.g);
    D._noms = m;
  }
  function trouver(texte) {
    const k = cleGare(texte);
    if (!k || !D._noms) return null;
    const ks = [...D._noms.keys()];
    const kk = ks.find((x) => x === k) || ks.find((x) => x.startsWith(k)) || ks.find((x) => x.includes(k));
    return kk ? D._noms.get(kk) : null;
  }
  function suggestions() {
    const k = cleGare($("#rd-recherche").value), box = $("#rd-sugg");
    if (!k || !D._noms) return void (box.hidden = true);
    const noms = [...D._noms.entries()].filter(([c]) => c.includes(k)).sort((a, b) => (b[0].startsWith(k) ? 1 : 0) - (a[0].startsWith(k) ? 1 : 0) || a[1].localeCompare(b[1], "fr")).slice(0, 8).map((x) => x[1]);
    box.hidden = !noms.length || (noms.length === 1 && cleGare(noms[0]) === k);
    box.innerHTML = noms.map((n) => `<button type="button" role="option" data-n="${esc(n)}">${esc(n)}</button>`).join("");
  }
  function panneau() {
    const nom = trouver($("#rd-recherche").value);
    const el = $("#rd-panneau");
    if (!nom) return void (el.innerHTML = '<p class="rd-vide">Saisissez le nom d\'une gare.</p>');
    const t = maintenant(), k = cleGare(nom), lignes = [];
    for (const c of D.circulations) {
      if (!actives.has(c.cie)) continue;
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
    const ep = epingles.gares.some((g) => cleGare(g) === k);
    el.innerHTML =
      `<h2>${esc(nom)} · ${mode === "departs" ? "Départs" : "Arrivées"} <button type="button" class="rd-pin" data-pin-gare="${esc(nom)}" aria-pressed="${ep}">${ep ? "Suivie" : "Suivre"}</button></h2>` +
      (lignes.length
        ? lignes
            .slice(0, 14)
            .map(({ c, a, prevu, reel, r, autre }) => {
              const co = cie(c.cie), e = etatDe(c), sup = e === "supprime";
              const billet = mode === "departs" ? lienBillet(nom, autre.g, reel) : lienBillet(autre.g, nom, c.arrets[0].dep + r);
              return `<div class="rd-ligne ${sup ? "sup" : ""}"><div class="h">${hhmm(reel)}${r ? `<s>${hhmm(prevu)}</s>` : ""}</div>
                <div class="dest">${esc(autre.g)}<small><span class="cie" style="background:${esc(co.couleur)}">${esc(co.nom)}</span>${lib(c)}${c.materiel ? " · " + esc(c.materiel) : ""}</small></div>
                <div class="st ${e}">${e === "retard" ? "+" + c.retard + " min" : etatTxt[e]}</div><div class="v">${esc(a.voie || "")}</div>
                <div class="act"><button type="button" data-train="${esc(c.id)}">Voir le train</button>${sup ? "" : `<a href="${billet}">Réserver ce tronçon</a>`}<a href="/itineraire.html">Calculer</a></div></div>`;
            })
            .join("")
        : '<p class="rd-vide">Aucun train dans les prochaines heures.</p>');
  }
  $("#rd-panneau").addEventListener("click", (e) => {
    const t = e.target.closest("[data-train]"), g = e.target.closest("[data-pin-gare]");
    if (t) { vue("carte"); choisir(t.dataset.train, true); }
    if (g) basculerGare(g.dataset.pinGare);
  });
  $("#rd-sugg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-n]");
    if (!b) return;
    $("#rd-recherche").value = b.dataset.n;
    $("#rd-sugg").hidden = true;
    panneau(); url();
  });
  $("#rd-recherche").addEventListener("input", () => { suggestions(); panneau(); });
  $("#rd-recherche").addEventListener("keydown", (e) => { if (e.key === "Enter") { const n = trouver($("#rd-recherche").value); if (n) $("#rd-recherche").value = n; $("#rd-sugg").hidden = true; panneau(); url(); } });
  $("#rd-recherche").addEventListener("change", () => { const n = trouver($("#rd-recherche").value); if (n) $("#rd-recherche").value = n; panneau(); url(); });
  document.querySelector(".rd-mode").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-mode]");
    if (!b) return;
    mode = b.dataset.mode;
    document.querySelectorAll(".rd-mode button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    panneau();
  });

  /* ---- démarrage ---- */
  const attendre = () => (window.TCM && window.ARV ? Promise.resolve() : new Promise((ok) => setTimeout(ok, 30)).then(attendre));
  await Promise.race([attendre(), new Promise((ok) => setTimeout(ok, 4000))]);
  const q = new URLSearchParams(location.search);
  if (q.get("g")) $("#rd-recherche").value = q.get("g");
  if (q.get("q")) { recherche = q.get("q"); $("#rd-q").value = recherche; }
  for (const e of (q.get("e") || "").split(",").filter(Boolean)) { etatsActifs.add(e); const b = document.querySelector(`#rd-etats [data-e="${e}"]`); if (b) b.setAttribute("aria-pressed", "true"); }
  try {
    await charger();
    if (q.get("c")) { const w = new Set(q.get("c").split(",")); actives.clear(); for (const c of D.compagnies) if (w.has(c.id)) actives.add(c.id); filtres(); }
  } catch (e) {
    $("#rd-liste").innerHTML = `<p class="rd-erreur">Données indisponibles : ${esc(e.message)}</p>`;
  }
  try {
    await Promise.race([initCarte(), new Promise((_, ko) => setTimeout(() => ko(new Error("délai")), 15000))]);
  } catch (e) {
    $("#rd-map").innerHTML = '<p class="rd-erreur">La carte ne peut pas se charger pour le moment.</p>';
  }
  $("#rd-note").textContent = "Positions estimées d'après les horaires et les retards (≈ quand le jeu ne signale pas le train en route), en ligne droite entre les gares. Données rafraîchies chaque minute.";
  await chargerIncidents();
  dessinerGares();
  if (q.get("t") && trainParId(q.get("t"))) selId = q.get("t");
  maj();
  tracer();
  fiche(!!selId);
  vue(["gare", "suivi"].includes(q.get("vue")) ? q.get("vue") : q.get("g") ? "gare" : "carte");
  setInterval(() => { maj(); if (!$("#rd-gare").hidden) panneau(); if (!$("#rd-suivi").hidden) suivi(); }, 5000);
  setInterval(async () => { try { await charger(); dessinerGares(); } catch (e) {} }, 60000);
})();
