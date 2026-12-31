/* Arverne — page « Billets » : recherche, résultats, voyageurs et places, panier, paiement fictif, e-billet.
   Une seule page, plusieurs vues sélectionnées par le hash : #/ #/resultats #/options #/panier #/paiement
   #/confirmation/<réf> #/billets #/billets/<réf>. Logique métier : assets/js/arverne-reservation.js ; PDF : arverne-billet-pdf.js. */
(async function () {
  "use strict";
  const R = ARV.Resa;
  const esc = TCM.esc;
  const $ = (s, r = document) => r.querySelector(s);
  const app = $("#app");
  const euros = (n) => Number(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  const hm = (iso) => ARV.hm(new Date(iso));
  const dureeTxt = (min) => (min >= 60 ? Math.floor(min / 60) + " h " + String(min % 60).padStart(2, "0") : min + " min");
  const pad = (n) => String(n).padStart(2, "0");
  const isoJour = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const dateDe = (jour, heure) => {
    const [y, m, d] = jour.split("-").map(Number);
    return new Date(y, m - 1, d, heure || 0, 0, 0, 0);
  };
  const jourLong = (d) => {
    const s = new Date(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const jourCourt = (d) => new Date(d).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
  const aujourdhui = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  };
  const maxJour = () => isoJour(new Date(aujourdhui().getTime() + R.HORIZON_JOURS * 86400000));

  /* ---------- état de la recherche en cours (conservé pour la session) ---------- */
  const defaut = () => ({
    de: "",
    a: "",
    date: isoJour(aujourdhui()),
    heure: new Date().getHours(),
    retour: false,
    dateRetour: "",
    heureRetour: 8,
    voy: { adulte: 1, jeune: 0, senior: 0, enfant: 0, bebe: 0 },
    classe: "seconde",
    pref: "indifferent",
    choix: {},
    voyageurs: [],
    places: {},
    contact: "",
  });
  let S = defaut();
  const sauver = () => {
    try {
      sessionStorage.setItem("arv-resa", JSON.stringify(S));
    } catch (e) {}
  };
  try {
    const x = JSON.parse(sessionStorage.getItem("arv-resa"));
    if (x) S = Object.assign(defaut(), x);
  } catch (e) {}
  /* passerelle depuis « Réseau en direct » : ?de=<gare>&a=<gare>&h=<heure de départ> */
  try {
    const pq = new URLSearchParams(location.search);
    if (pq.get("de") && pq.get("a")) {
      S.de = pq.get("de");
      S.a = pq.get("a");
      S.date = isoJour(aujourdhui());
      if (pq.get("h") != null && !isNaN(+pq.get("h"))) S.heure = Math.max(0, Math.min(23, +pq.get("h")));
      history.replaceState(null, "", location.pathname + location.hash);
    }
  } catch (e) {}
  const nbVoy = () => Object.values(S.voy).reduce((a, b) => a + b, 0);
  const nbPlaces = () => nbVoy() - S.voy.bebe;
  const listeVoyageurs = () => Object.entries(S.voy).flatMap(([type, n]) => Array.from({ length: n }, () => ({ type })));

  /* ---------- navigation ---------- */
  const aller = (h) => (location.hash === h ? route() : (location.hash = h));
  const ETAPES = [
    ["Recherche", "recherche"],
    ["Aller", "resultats"],
    ["Retour", "retour"],
    ["Voyageurs", "options"],
    ["Panier", "panier"],
    ["Paiement", "paiement"],
  ];
  const etapes = (vue) => {
    const el = $("#b-etapes");
    const ordre = { recherche: 0, resultats: 1, retour: 2, options: 3, panier: 4, paiement: 5, confirmation: 6 };
    const k = ordre[vue];
    if (k == null) return (el.innerHTML = "");
    el.innerHTML = ETAPES.filter(([, v]) => v !== "retour" || S.retour)
      .map(([nom, v]) => {
        const i = ordre[v];
        const etat = i < k ? "fait" : i === k ? "en-cours" : "";
        return `<li class="bil-etape" data-etat="${etat}"${etat === "en-cours" ? ' aria-current="step"' : ""}><b>${etat === "fait" ? "✓" : i + 1 - (S.retour || i < 2 ? 0 : 1)}</b>${nom}</li>`;
      })
      .join("");
  };
  const badgePanier = () => {
    const n = R.panier().length;
    const b = $("#b-nb-panier");
    b.textContent = n;
    b.classList.toggle("hidden", !n);
  };
  const marquerLien = (vue) => {
    document.querySelectorAll(".bil-lien").forEach((a) => (a.dataset.vue === vue ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  };
  const alerte = (html, ton = "info") => {
    const el = $("#b-alerte");
    el.hidden = !html;
    el.innerHTML = html
      ? `<div class="tuile flex items-start gap-3 border px-4 py-3 text-sm ${ton === "erreur" ? "border-lave bg-lave/10" : "border-trait bg-carte"}" role="${ton === "erreur" ? "alert" : "status"}"><i class="fa-solid ${ton === "erreur" ? "fa-triangle-exclamation text-lave" : "fa-circle-info text-doux"} mt-0.5"></i><div>${html}</div></div>`
      : "";
  };
  const titre = (surtitre, h2, sous = "") =>
    `<div class="mb-6"><p class="arv-surtitre">${surtitre}</p><h2 class="arv-titre mt-2 text-3xl sm:text-4xl">${h2}</h2>${sous ? `<p class="mt-2 max-w-2xl text-doux">${sous}</p>` : ""}</div>`;
  const bouton = (cl = "") => `tuile inline-flex items-center justify-center gap-2 px-5 py-3 font-bold transition ${cl}`;
  const BTN = bouton("bg-lave text-white hover:bg-lave-vif");
  const BTN2 = bouton("border border-trait hover:border-encre");

  /* ======================================================================
     Vue 1 : recherche
     ====================================================================== */
  async function vueRecherche() {
    etapes("recherche");
    alerte("");
    const gares = await R.gares();
    const siege = gares.find((g) => g.siege) || gares[0];
    const opts = gares.map((g) => `<option value="${esc(g.nom)}">${esc(g.code ? g.code + " · " : "")}${esc(g.ville || "")}</option>`).join("");
    const heures = Array.from({ length: 24 }, (_, h) => `<option value="${h}">${pad(h)}h00</option>`).join("");
    const aujourd = isoJour(aujourdhui());
    const compteur = (type) => {
      const T = R.TYPES[type];
      return `<div class="flex items-center justify-between gap-4 py-3">
        <div><p class="font-bold">${T.nom}</p><p class="text-xs text-doux">${T.detail}</p></div>
        <div class="flex items-center gap-3">
          <button type="button" data-moins="${type}" class="tuile-s grid h-9 w-9 place-items-center border border-trait font-black hover:border-encre" aria-label="Un ${T.nom.toLowerCase()} de moins">−</button>
          <output id="c-${type}" class="arv-num w-5 text-center text-lg font-black" aria-live="polite">${S.voy[type]}</output>
          <button type="button" data-plus="${type}" class="tuile-s grid h-9 w-9 place-items-center border border-trait font-black hover:border-encre" aria-label="Un ${T.nom.toLowerCase()} de plus">+</button>
        </div></div>`;
    };
    app.innerHTML = `
      <div class="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <form id="f-recherche" class="min-w-0" autocomplete="off" novalidate>
          ${titre("Étape 1", "Où allez-vous ?", "Choisissez vos gares, la date et les voyageurs. Les correspondances entre trains Arverne sont calculées pour vous.")}
          <div class="mb-4 inline-flex gap-px bg-trait p-px" role="group" aria-label="Type de voyage">
            <button type="button" data-type="simple" class="px-4 py-2 text-sm font-bold ${!S.retour ? "bg-basalte text-calcaire" : "bg-carte"}" aria-pressed="${!S.retour}">Aller simple</button>
            <button type="button" data-type="ar" class="px-4 py-2 text-sm font-bold ${S.retour ? "bg-basalte text-calcaire" : "bg-carte"}" aria-pressed="${S.retour}">Aller-retour</button>
          </div>
          <div class="grid gap-px bg-trait md:grid-cols-[1fr_auto_1fr]">
            <div class="bil-champ"><label for="f-de">Départ</label><input id="f-de" list="l-gares" value="${esc(S.de)}" placeholder="Gare de départ" required /></div>
            <button type="button" id="f-echange" class="grid place-items-center bg-carte px-4 py-2 text-doux hover:text-lave md:py-0" aria-label="Inverser départ et arrivée"><i class="fa-solid fa-right-left"></i></button>
            <div class="bil-champ"><label for="f-a">Arrivée</label><input id="f-a" list="l-gares" value="${esc(S.a)}" placeholder="Gare d'arrivée" required /></div>
          </div>
          <datalist id="l-gares">${opts}</datalist>
          <div class="mt-px grid gap-px bg-trait sm:grid-cols-2">
            <div class="bil-champ"><label for="f-date">Aller le</label><input id="f-date" type="date" min="${aujourd}" max="${maxJour()}" value="${S.date}" required /></div>
            <div class="bil-champ"><label for="f-heure">À partir de</label><select id="f-heure">${heures}</select></div>
          </div>
          <div id="f-retour" class="mt-px grid gap-px bg-trait sm:grid-cols-2" ${S.retour ? "" : "hidden"}>
            <div class="bil-champ"><label for="f-dr">Retour le</label><input id="f-dr" type="date" min="${aujourd}" max="${maxJour()}" value="${S.dateRetour}" /></div>
            <div class="bil-champ"><label for="f-hr">À partir de</label><select id="f-hr">${heures}</select></div>
          </div>
          <fieldset class="mt-6">
            <legend class="text-[11px] font-bold uppercase tracking-[0.14em] text-doux">Classe souhaitée</legend>
            <div class="mt-2 inline-flex gap-px bg-trait p-px">
              ${Object.entries(R.CLASSES)
                .reverse()
                .map(([k, c]) => `<label class="cursor-pointer"><input type="radio" name="f-classe" value="${k}" class="peer sr-only" ${S.classe === k ? "checked" : ""} /><span class="block bg-carte px-5 py-2 text-sm font-bold peer-checked:bg-basalte peer-checked:text-calcaire peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-lave">${c.nom}</span></label>`)
                .join("")}
            </div>
          </fieldset>
          <p id="f-erreur" class="mt-5 hidden text-sm font-bold text-lave" role="alert"></p>
          <div class="mt-6 flex flex-wrap items-center gap-4">
            <button class="${BTN} text-lg" type="submit"><i class="fa-solid fa-magnifying-glass"></i>Rechercher des trains</button>
            <span class="text-xs text-doux">Réservation jusqu'à ${R.HORIZON_JOURS} jours à l'avance, ${R.MAX_VOYAGEURS} voyageurs maximum.</span>
          </div>
        </form>
        <aside class="min-w-0 self-start">
          <section class="tuile-m border border-trait bg-carte p-5" aria-labelledby="t-voy">
            <h3 id="t-voy" class="arv-surtitre">Voyageurs</h3>
            <div class="mt-2 divide-y divide-trait">${Object.keys(R.TYPES).map(compteur).join("")}</div>
            <p id="c-total" class="mt-3 border-t border-trait pt-3 text-sm text-doux"></p>
          </section>
          <section class="mt-6">
            <h3 class="arv-surtitre">Départs fréquents</h3>
            <div id="f-rapides" class="mt-3 flex flex-wrap gap-2"></div>
          </section>
        </aside>
      </div>`;
    $("#f-heure").value = S.heure;
    $("#f-hr").value = S.heureRetour;
    /* destinations rapides : les gares les plus desservies depuis le siège */
    const E = await R.environnement();
    const nb = {};
    for (const c of E.D.circulations) {
      if (!c.arrets.some((a) => ARV.gare(a.gare).siege)) continue;
      for (const a of c.arrets) nb[a.gare] = (nb[a.gare] || 0) + 1;
    }
    const top = Object.entries(nb)
      .filter(([g]) => !ARV.gare(g).siege)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 6)
      .map(([g]) => ARV.gare(g).nom || g);
    $("#f-rapides").innerHTML = top.map((g) => `<button type="button" data-rapide="${esc(g)}" class="tuile-s border border-trait bg-carte px-3 py-1.5 text-sm font-bold hover:border-lave">${esc(siege.nom)} → ${esc(g)}</button>`).join("");

    const majTotal = () => {
      for (const t of Object.keys(R.TYPES)) $("#c-" + t).textContent = S.voy[t];
      $("#c-total").textContent = nbVoy() + " voyageur" + (nbVoy() > 1 ? "s" : "") + (S.voy.bebe ? ", dont " + S.voy.bebe + " bébé sans place" : "");
    };
    majTotal();
    const lire = () => {
      S.de = $("#f-de").value.trim();
      S.a = $("#f-a").value.trim();
      S.date = $("#f-date").value;
      S.heure = +$("#f-heure").value;
      S.dateRetour = $("#f-dr").value;
      S.heureRetour = +$("#f-hr").value;
      S.classe = (document.querySelector("input[name=f-classe]:checked") || {}).value || "seconde";
    };
    const erreur = (m) => {
      const e = $("#f-erreur");
      e.hidden = !m;
      e.classList.toggle("hidden", !m);
      e.textContent = m || "";
      return !m;
    };
    app.querySelectorAll("[data-type]").forEach((b) =>
      b.addEventListener("click", () => {
        lire();
        S.retour = b.dataset.type === "ar";
        if (S.retour && !S.dateRetour) S.dateRetour = isoJour(new Date(dateDe(S.date).getTime() + 2 * 86400000));
        sauver();
        vueRecherche();
      })
    );
    $("#f-echange").addEventListener("click", () => {
      const d = $("#f-de").value;
      $("#f-de").value = $("#f-a").value;
      $("#f-a").value = d;
    });
    app.querySelectorAll("[data-moins],[data-plus]").forEach((b) =>
      b.addEventListener("click", () => {
        const t = b.dataset.moins || b.dataset.plus;
        const d = b.dataset.plus ? 1 : -1;
        const v = S.voy[t] + d;
        if (v < 0 || nbVoy() + d > R.MAX_VOYAGEURS) return;
        if (t === "bebe" && v > S.voy.adulte + S.voy.senior + S.voy.jeune) return erreur("Chaque bébé voyage avec un adulte, un jeune ou un senior.");
        S.voy[t] = v;
        if (nbPlaces() < 1) S.voy.adulte = 1;
        if (S.voy.bebe > S.voy.adulte + S.voy.senior + S.voy.jeune) S.voy.bebe = 0;
        erreur("");
        majTotal();
        sauver();
      })
    );
    app.querySelectorAll("[data-rapide]").forEach((b) =>
      b.addEventListener("click", () => {
        $("#f-de").value = siege.nom;
        $("#f-a").value = b.dataset.rapide;
        $("#f-a").focus();
      })
    );
    $("#f-recherche").addEventListener("submit", async (e) => {
      e.preventDefault();
      lire();
      const g0 = await R.trouverGare(S.de),
        g1 = await R.trouverGare(S.a);
      if (!g0) return erreur("Gare de départ inconnue. Choisissez une gare dans la liste.");
      if (!g1) return erreur("Gare d'arrivée inconnue. Choisissez une gare dans la liste.");
      if (g0.nom === g1.nom) return erreur("Le départ et l'arrivée sont identiques.");
      if (!S.date || S.date < isoJour(aujourdhui()) || S.date > maxJour()) return erreur("Choisissez une date d'aller comprise entre aujourd'hui et dans " + R.HORIZON_JOURS + " jours.");
      if (S.retour && (!S.dateRetour || S.dateRetour < S.date || S.dateRetour > maxJour())) return erreur("La date de retour doit être le jour de l'aller ou après, dans les " + R.HORIZON_JOURS + " jours.");
      S.de = g0.nom;
      S.a = g1.nom;
      S.choix = {};
      S.voyageurs = [];
      S.places = {};
      erreur("");
      sauver();
      aller("#/resultats");
    });
  }

  /* ======================================================================
     Vue 2 : résultats (aller, puis retour)
     ====================================================================== */
  const cache = {};
  const chercher = (de, a, apres) => {
    const k = de + ">" + a + "@" + apres.toISOString();
    return (cache[k] = cache[k] || R.rechercher({ de, a, apres }));
  };
  const carteTrajet = (t, sens, choisi) => {
    const prix = (cl) => euros(R.prixTrajet(t, cl) * 1); /* prix d'un adulte */
    const total = (cl) => {
      const lignes = listeVoyageurs().reduce((s, p) => s + R.prixTrajet(t, cl) * R.TYPES[p.type].coef, 0);
      return euros(Math.round(lignes * 100) / 100);
    };
    const n = nbVoy();
    const retards = t.legs.some((l) => l.retard > 0);
    return `
      <li class="bil-trajet tuile-m p-4 sm:p-5" ${choisi ? "data-choisi" : ""}>
        <div class="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div class="min-w-0">
            <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span class="bil-heure text-3xl">${hm(t.depart)}</span>
              <span class="text-doux" aria-hidden="true"><i class="fa-solid fa-arrow-right"></i></span>
              <span class="bil-heure text-3xl">${hm(t.arrivee)}</span>
              <span class="arv-num ml-1 text-sm font-bold text-doux">${dureeTxt(t.duree)}${new Date(t.arrivee).toDateString() !== new Date(t.depart).toDateString() ? " · arrivée le lendemain" : ""}</span>
            </div>
            <p class="mt-1 text-sm text-doux">${esc(t.de)} → ${esc(t.a)}</p>
            <div class="mt-3 flex flex-wrap items-center gap-2">
              ${t.legs.map((l) => ARV.P ? ARV.P.etiquette({ gamme: l.gamme, numero: l.numero }, { taille: "s" }) : `<span class="tuile-s bg-basalte px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">${esc(l.libelle)}</span>`).join('<i class="fa-solid fa-chevron-right text-[10px] text-doux" aria-hidden="true"></i>')}
              <span class="text-xs font-bold ${t.correspondances ? "text-lave" : "text-doux"}">${t.correspondances ? t.correspondances + " correspondance" + (t.correspondances > 1 ? "s" : "") : "Direct"}</span>
              ${retards ? '<span class="tuile-s bg-lave/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-lave">Retard annoncé</span>' : ""}
              ${t.theorique ? '<span class="tuile-s border border-trait px-1.5 py-0.5 text-[10px] font-bold uppercase text-doux" title="Le jeu ne publie les horaires qu\'à deux jours : ce train est reporté d\'après la grille du jour">Horaire théorique</span>' : ""}
            </div>
            <details class="mt-3 text-sm">
              <summary class="cursor-pointer font-bold text-doux hover:text-encre">Détail du trajet</summary>
              <ol class="mt-3 space-y-3 border-l-2 border-trait pl-4">
                ${t.legs
                  .map(
                    (l, k) => `
                  ${k ? `<li class="text-xs font-bold text-lave">Correspondance à ${esc(l.de)} · ${dureeTxt(Math.round((new Date(l.depart) - new Date(t.legs[k - 1].arrivee)) / 60000))}</li>` : ""}
                  <li><p class="font-bold"><span class="arv-num">${hm(l.depart)}</span> ${esc(l.de)}${l.voieDe ? ` <span class="text-doux">· voie ${esc(l.voieDe)}</span>` : ""}</p>
                  <p class="text-xs text-doux">${esc(l.libelle)} direction ${esc(l.terminus)} · ${dureeTxt(l.duree)}${l.arrets.length > 2 ? " · " + (l.arrets.length - 2) + " arrêt" + (l.arrets.length > 3 ? "s" : "") + " : " + esc(l.arrets.slice(1, -1).map((x) => x.gare).join(", ")) : ""}</p>
                  <p class="font-bold"><span class="arv-num">${hm(l.arrivee)}</span> ${esc(l.a)}</p></li>`
                  )
                  .join("")}
              </ol>
            </details>
          </div>
          <div class="flex flex-wrap gap-2 md:flex-col md:items-stretch" role="group" aria-label="Choisir une classe">
            <button class="bil-prix" data-choisir="${esc(t.cle)}" data-classe="seconde" data-sens="${sens}" ${t.legs.every((l) => R.classeDispo(l, "seconde")) ? "" : 'disabled title="Pas de 2de classe dans la rame prévue"'}>
              <span class="text-[10px] font-bold uppercase tracking-[0.14em] text-doux">2de classe</span>
              <span class="arv-num text-xl font-black">${n > 1 ? total("seconde") : prix("seconde")}</span>
              ${n > 1 ? `<span class="text-[11px] text-doux">pour ${n} voyageurs</span>` : ""}
            </button>
            <button class="bil-prix" data-premiere data-choisir="${esc(t.cle)}" data-classe="premiere" data-sens="${sens}" ${t.legs.every((l) => R.classeDispo(l, "premiere")) ? "" : 'disabled title="Pas de 1re classe dans la rame prévue"'}>
              <span class="text-[10px] font-bold uppercase tracking-[0.14em] opacity-70">1re classe</span>
              <span class="arv-num text-xl font-black">${n > 1 ? total("premiere") : prix("premiere")}</span>
              ${n > 1 ? `<span class="text-[11px] opacity-70">pour ${n} voyageurs</span>` : ""}
            </button>
          </div>
        </div>
      </li>`;
  };

  async function vueResultats(sens) {
    const retour = sens === "retour";
    if (!S.de || !S.a) return aller("#/");
    if (retour && !S.choix.aller) return aller("#/resultats");
    etapes(retour ? "retour" : "resultats");
    const de = retour ? S.a : S.de,
      a = retour ? S.de : S.a;
    const jour = retour ? S.dateRetour : S.date;
    const dep = retour ? S.heureRetour : S.heure;
    let apres = dateDe(jour, dep);
    /* aujourd'hui : pas de train déjà parti ; retour le même jour : après l'arrivée de l'aller */
    const now = new Date();
    if (apres < now) apres = new Date(now.getTime() - 60000);
    if (retour && S.choix.aller) {
      const mini = new Date(new Date(S.choix.aller.trajet.arrivee).getTime() + 30 * 60000);
      if (apres < mini) apres = mini;
    }
    app.innerHTML = `<p class="py-16 text-center text-doux"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Recherche des trains ${esc(de)} → ${esc(a)}…</p>`;
    let res;
    try {
      res = await chercher(de, a, apres);
    } catch (e) {
      console.error(e);
      app.innerHTML = `<p class="py-16 text-center">La recherche a échoué. <a class="font-bold text-lave underline" href="#/">Réessayer</a></p>`;
      return;
    }
    const lim = jour;
    const veille = isoJour(new Date(dateDe(lim).getTime() - 86400000)),
      lendemain = isoJour(new Date(dateDe(lim).getTime() + 86400000));
    const minJ = retour ? S.date : isoJour(aujourdhui());
    const choixAller = S.choix.aller;
    app.innerHTML = `
      ${titre(retour ? "Étape 3 · Retour" : "Étape 2 · Aller", `${esc(de)} <span class="text-lave">→</span> ${esc(a)}`)}
      ${choixAller && retour ? `<p class="mb-6 text-sm text-doux"><i class="fa-solid fa-circle-check mr-1 text-lave"></i>Aller choisi : ${jourCourt(choixAller.trajet.depart)}, ${hm(choixAller.trajet.depart)} → ${hm(choixAller.trajet.arrivee)}, ${esc(R.CLASSES[choixAller.classe].nom)}. <a href="#/resultats" class="font-bold underline">Modifier</a></p>` : ""}
      <div class="mb-5 flex flex-wrap items-center justify-between gap-3 border-y border-trait py-3">
        <div class="flex items-center gap-1">
          <button data-jour="${veille}" ${veille < minJ ? "disabled" : ""} class="tuile-s grid h-10 w-10 place-items-center border border-trait hover:border-encre disabled:opacity-30" aria-label="Jour précédent"><i class="fa-solid fa-chevron-left"></i></button>
          <p class="px-3 text-center font-bold">${jourLong(dateDe(lim))}</p>
          <button data-jour="${lendemain}" ${lendemain > maxJour() ? "disabled" : ""} class="tuile-s grid h-10 w-10 place-items-center border border-trait hover:border-encre disabled:opacity-30" aria-label="Jour suivant"><i class="fa-solid fa-chevron-right"></i></button>
        </div>
        <p class="text-sm text-doux">${nbVoy()} voyageur${nbVoy() > 1 ? "s" : ""} · ${res.trajets.length} trajet${res.trajets.length > 1 ? "s" : ""} · <a href="#/" class="font-bold underline">Modifier la recherche</a></p>
      </div>
      ${
        res.trajets.length
          ? `<ul class="space-y-4">${res.trajets.map((t) => carteTrajet(t, sens, S.choix[sens] && S.choix[sens].trajet.cle === t.cle)).join("")}</ul>`
          : `<div class="tuile-m border border-trait bg-carte p-8 text-center"><p class="arv-titre text-2xl">Aucun train</p><p class="mx-auto mt-3 max-w-md text-doux">Aucun train Arverne ne relie ${esc(de)} à ${esc(a)} ${apres > dateDe(lim) ? "après " + hm(apres.toISOString()) : "ce jour-là"}${retour ? " en respectant l'heure de votre aller" : ""}. Essayez un autre jour.</p></div>`
      }
      ${res.theorique ? `<p class="mt-5 text-xs text-doux"><i class="fa-solid fa-clock mr-1"></i>Les horaires de cette date sont théoriques (grille du jour reportée) et seront confirmés la veille du départ.</p>` : ""}`;
    app.querySelectorAll("[data-jour]").forEach((b) =>
      b.addEventListener("click", () => {
        if (retour) S.dateRetour = b.dataset.jour, S.heureRetour = 0;
        else (S.date = b.dataset.jour), (S.heure = 0);
        if (!retour && S.retour && S.dateRetour < S.date) S.dateRetour = S.date;
        sauver();
        vueResultats(sens);
      })
    );
    app.querySelectorAll("[data-choisir]").forEach((b) =>
      b.addEventListener("click", () => {
        const t = res.trajets.find((x) => x.cle === b.dataset.choisir);
        S.choix[sens] = { trajet: t, classe: b.dataset.classe };
        if (!retour) delete S.choix.retour;
        S.voyageurs = [];
        S.places = {};
        sauver();
        aller(S.retour && !retour ? "#/retour" : "#/options");
      })
    );
  }

  /* ======================================================================
     Vue 3 : voyageurs, places
     ====================================================================== */
  const sens_ = () => ["aller", "retour"].filter((s) => S.choix[s]);
  const clePlace = (p) => p.voiture + "-" + p.place;
  /* places en tableau aligné sur les voyageurs (null pour les bébés) */
  const aligner = (sieges, voy) => {
    let i = 0;
    return voy.map((p) => (R.TYPES[p.type].place ? sieges[i++] || null : null));
  };
  const sieges = (arr) => (arr || []).filter(Boolean);
  const autresDuPanier = (leg, sauf) => R.prisesPanier(leg, R.panier(), sauf);

  async function vueOptions() {
    if (!S.choix.aller) return aller("#/");
    if (S.retour && !S.choix.retour) return aller("#/retour");
    etapes("options");
    if (S.voyageurs.length !== nbVoy()) {
      const anc = S.voyageurs;
      S.voyageurs = listeVoyageurs().map((p, i) => Object.assign({ nom: "", prenom: "" }, anc[i] && anc[i].type === p.type ? anc[i] : {}, p));
    }
    /* places par défaut : automatique */
    for (const sens of sens_()) {
      const ch = S.choix[sens];
      ch.trajet.legs.forEach((l, k) => {
        const cle = sens + k;
        if (!S.places[cle] || sieges(S.places[cle]).length !== nbPlaces()) S.places[cle] = aligner(R.placerAuto(l, ch.classe, nbPlaces(), S.pref, autresDuPanier(l)), S.voyageurs);
      });
    }
    sauver();
    const total = () => R.detailPrix(voyage()).total;
    const voyage = () => ({
      voyageurs: S.voyageurs,
      aller: S.choix.aller && { trajet: S.choix.aller.trajet, classe: S.choix.aller.classe, places: S.choix.aller.trajet.legs.map((_, k) => S.places["aller" + k]) },
      retour: S.choix.retour && { trajet: S.choix.retour.trajet, classe: S.choix.retour.classe, places: S.choix.retour.trajet.legs.map((_, k) => S.places["retour" + k]) },
    });

    const recap = (sens) => {
      const ch = S.choix[sens];
      const t = ch.trajet;
      return `<div class="tuile border border-trait bg-carte p-4">
        <p class="arv-surtitre">${sens === "aller" ? "Aller" : "Retour"} · ${jourLong(t.depart)}</p>
        <p class="mt-1 font-bold">${esc(t.de)} → ${esc(t.a)}</p>
        <p class="arv-num text-sm text-doux">${hm(t.depart)} → ${hm(t.arrivee)} · ${esc(R.CLASSES[ch.classe].nom)} · ${t.legs.map((l) => esc(l.libelle)).join(" + ")}</p>
        <p class="mt-1 text-xs"><a class="font-bold underline" href="#/${sens === "aller" ? "resultats" : "retour"}">Changer de train</a></p></div>`;
    };
    const champsVoyageur = S.voyageurs
      .map(
        (p, i) => `
      <div class="grid gap-px bg-trait sm:grid-cols-[10rem_1fr_1fr]">
        <div class="flex items-center gap-2 bg-carte px-4 py-3 sm:py-0"><span class="tuile-s grid h-7 w-7 place-items-center bg-basalte text-xs font-black text-calcaire">${i + 1}</span><span class="text-sm font-bold">${R.TYPES[p.type].nom}</span></div>
        <div class="bil-champ !border-0"><label for="p-prenom-${i}">Prénom</label><input id="p-prenom-${i}" data-i="${i}" data-k="prenom" value="${esc(p.prenom)}" autocomplete="${i ? "off" : "given-name"}" maxlength="40" /></div>
        <div class="bil-champ !border-0"><label for="p-nom-${i}">Nom</label><input id="p-nom-${i}" data-i="${i}" data-k="nom" value="${esc(p.nom)}" autocomplete="${i ? "off" : "family-name"}" maxlength="40" /></div>
      </div>`
      )
      .join("");

    app.innerHTML = `
      <div class="grid gap-10 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div class="min-w-0">
          ${titre("Étape " + (S.retour ? 4 : 3), "Voyageurs et places", "Indiquez qui voyage, puis ajustez vos places si vous le souhaitez. Elles sont attribuées automatiquement sinon.")}
          <section class="mb-10" aria-labelledby="t-noms">
            <h3 id="t-noms" class="arv-surtitre mb-3">Qui voyage ?</h3>
            <div class="space-y-px border border-trait">${champsVoyageur}</div>
            <p class="mt-3 text-xs text-doux">Billets nominatifs : le nom figure sur le e-billet. Aucune pièce d'identité n'est demandée dans ce service fictif.</p>
          </section>
          <section class="mb-10" aria-labelledby="t-places">
            <div class="mb-3 flex flex-wrap items-end justify-between gap-3">
              <h3 id="t-places" class="arv-surtitre">Vos places</h3>
              <label class="flex items-center gap-2 text-sm"><span class="text-doux">Préférence</span>
                <select id="o-pref" class="tuile-s border border-trait bg-carte px-3 py-2 font-bold">
                  <option value="indifferent">Sans préférence</option><option value="fenetre">Côté fenêtre</option><option value="couloir">Côté couloir</option>
                </select></label>
            </div>
            <div id="o-places" class="space-y-6"></div>
          </section>
          <section class="mb-10" aria-labelledby="t-contact">
            <h3 id="t-contact" class="arv-surtitre mb-3">Votre e-mail <span class="font-normal normal-case tracking-normal text-doux">(facultatif)</span></h3>
            <div class="bil-champ max-w-md"><label for="o-mail">Adresse e-mail</label><input id="o-mail" type="email" autocomplete="email" value="${esc(S.contact)}" placeholder="vous@exemple.fr" /></div>
            <p class="mt-2 text-xs text-doux">Aucun e-mail n'est envoyé : l'adresse figure seulement sur la confirmation, dans ce navigateur.</p>
          </section>
          <p id="o-erreur" class="mb-4 hidden text-sm font-bold text-lave" role="alert"></p>
        </div>
        <aside class="min-w-0 self-start lg:sticky lg:top-24">
          <div class="tuile-m border border-trait bg-carte p-5">
            <p class="arv-surtitre">Votre voyage</p>
            <div class="mt-3 space-y-3">${sens_().map(recap).join("")}</div>
            <dl class="mt-5 space-y-1 border-t border-trait pt-4 text-sm" id="o-prix"></dl>
            <button id="o-ajouter" class="${BTN} mt-5 w-full"><i class="fa-solid fa-basket-shopping"></i>Ajouter au panier</button>
          </div>
        </aside>
      </div>`;
    $("#o-pref").value = S.pref;

    const majPrix = () => {
      const d = R.detailPrix(voyage());
      const par = {};
      for (const l of d.lignes) {
        const k = l.sens + l.type;
        par[k] = par[k] || { sens: l.sens, libelle: l.libelle, n: 0, prix: 0 };
        par[k].n++;
        par[k].prix += l.prix;
      }
      $("#o-prix").innerHTML =
        Object.values(par)
          .map((x) => `<div class="flex justify-between gap-3"><dt class="text-doux">${x.sens === "aller" ? "Aller" : "Retour"} · ${x.n} × ${x.libelle}</dt><dd class="arv-num font-bold">${euros(x.prix)}</dd></div>`)
          .join("") + `<div class="mt-3 flex items-baseline justify-between border-t border-trait pt-3"><dt class="font-bold">Total</dt><dd class="arv-num text-2xl font-black">${euros(d.total)}</dd></div>`;
    };
    majPrix();

    /* plans de places : un bloc par train et par sens */
    const blocPlaces = () => {
      const html = sens_()
        .map((sens) =>
          S.choix[sens].trajet.legs
            .map((l, k) => {
              const cle = sens + k;
              const pl = sieges(S.places[cle]);
              const libres = R.placesLibres(R.plan(l, S.choix[sens].classe, autresDuPanier(l)));
              return `<div class="tuile border border-trait bg-carte p-4" data-bloc="${cle}">
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <div class="min-w-0"><p class="text-xs font-bold uppercase tracking-[0.12em] text-doux">${sens === "aller" ? "Aller" : "Retour"} · ${esc(R.CLASSES[S.choix[sens].classe].nom)}</p>
                  <p class="font-bold">${esc(l.libelle)} <span class="arv-num text-doux">${hm(l.depart)}</span> ${esc(l.de)} → ${esc(l.a)}</p></div>
                  <button data-edit="${cle}" class="${BTN2} !px-3 !py-2 text-sm" aria-expanded="false">Choisir sur le plan</button>
                </div>
                <p class="mt-3 text-sm">${
                  nbPlaces() === 0
                    ? "Aucune place à attribuer."
                    : pl.length
                      ? pl.map((p) => `<span class="tuile-s mr-1.5 inline-block bg-basalte px-2 py-1 text-xs font-bold text-calcaire">Voiture ${p.voiture} · place ${p.place} <span class="opacity-60">${p.pos === "fenetre" ? "fenêtre" : "couloir"}</span></span>`).join("")
                      : '<span class="font-bold text-lave">Plus assez de places libres dans cette classe.</span>'
                }</p>
                <p class="mt-1 text-xs text-doux">${libres} place${libres > 1 ? "s" : ""} encore libre${libres > 1 ? "s" : ""} en ${esc(R.CLASSES[S.choix[sens].classe].court)}.</p>
                ${(() => {
                  const tot = R.placesClasse(l, S.choix[sens].classe);
                  return tot == null ? "" : `<p class="mt-1 text-xs text-doux">Rame ${esc(l.materiel || "")} : ${tot} places en ${esc(R.CLASSES[S.choix[sens].classe].court)}.</p>`;
                })()}
                <div class="bil-sc mt-4" data-plan="${cle}" hidden></div>
              </div>`;
            })
            .join("")
        )
        .join("");
      $("#o-places").innerHTML = html;
      app.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => ouvrirPlan(b)));
    };
    blocPlaces();

    const ouvrirPlan = (btn) => {
      const cle = btn.dataset.edit;
      const zone = app.querySelector(`[data-plan="${cle}"]`);
      const ouvert = !zone.hidden;
      app.querySelectorAll("[data-plan]").forEach((z) => (z.hidden = true));
      app.querySelectorAll("[data-edit]").forEach((b) => b.setAttribute("aria-expanded", "false"));
      if (ouvert) return;
      const sens = cle.replace(/\d+$/, ""),
        k = +cle.slice(sens.length);
      const ch = S.choix[sens];
      const leg = ch.trajet.legs[k];
      const need = nbPlaces();
      const autres = autresDuPanier(leg);
      const plan = R.plan(leg, ch.classe, autres);
      let voiture = (sieges(S.places[cle])[0] || {}).voiture || (plan.find((v) => R.placesLibres([v]) >= need) || plan[0]).voiture;
      zone.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      const dessiner = () => {
        const sel = new Set(sieges(S.places[cle]).map(clePlace));
        const v = plan.find((x) => x.voiture === voiture);
        zone.innerHTML = `
          <div class="mb-3 flex flex-wrap gap-2" role="tablist" aria-label="Voitures">
            ${plan.map((x) => `<button role="tab" data-voiture="${x.voiture}" aria-selected="${x.voiture === voiture}" class="tuile-s border px-3 py-1.5 text-sm font-bold ${x.voiture === voiture ? "border-basalte bg-basalte text-calcaire" : "border-trait"}">Voiture ${x.voiture} <span class="text-xs opacity-60">${R.placesLibres([x])} libres</span></button>`).join("")}
          </div>
          <p class="mb-2 text-xs text-doux">Sélectionnez ${need} place${need > 1 ? "s" : ""} (${sel.size} choisie${sel.size > 1 ? "s" : ""}). Les places grisées sont prises.</p>
          <div class="bil-rame" role="group" aria-label="Voiture ${v.voiture}">
            ${v.rangs
              .map(
                (rang, r) =>
                  `${v.niveaux && v.niveaux.some((n) => n.debut === r) ? `<p class="bil-niveau">${esc(v.niveaux.find((n) => n.debut === r).nom)}</p>` : ""}${v.plateformes && r === Math.floor(v.rangs.length / 2) ? '<p class="bil-plateforme">Plateforme d\'accès · sans sièges</p>' : ""}<div class="bil-rang${v.carres && r % 2 === 1 ? " bil-carre-fin" : ""}${v.carres && r % 2 === 0 ? " bil-carre-deb" : ""}"><span class="bil-rang-n">${r + 1}</span>${rang
                    .map((p) => (p ? `<button type="button" class="bil-place" data-place="${p.place}" data-voiture="${v.voiture}" ${p.occupe ? "disabled" : ""} aria-pressed="${sel.has(v.voiture + "-" + p.place)}" aria-label="Place ${p.place}, ${p.pos === "fenetre" ? "fenêtre" : "couloir"}${p.occupe ? ", occupée" : ""}">${p.place}</button>` : '<span class="bil-allee"></span>'))
                    .join("")}</div>`
              )
              .join("")}
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-4 text-xs text-doux">
            <span class="inline-flex items-center gap-1.5"><span class="bil-place !h-4 !w-4"></span>Libre</span>
            <span class="inline-flex items-center gap-1.5"><span class="bil-place !h-4 !w-4" aria-pressed="true"></span>Votre choix</span>
            <span class="inline-flex items-center gap-1.5"><span class="bil-place !h-4 !w-4" disabled></span>Occupée</span>
            <button type="button" data-auto class="ml-auto font-bold text-lave underline">Placement automatique</button>
          </div>`;
        zone.querySelectorAll("[data-voiture]:not(.bil-place)").forEach((b) => b.addEventListener("click", () => ((voiture = +b.dataset.voiture), dessiner())));
        zone.querySelectorAll(".bil-place[data-place]").forEach((b) =>
          b.addEventListener("click", () => {
            const p = v.rangs.flat().find((x) => x && x.place === +b.dataset.place);
            const cur = sieges(S.places[cle]);
            const i = cur.findIndex((x) => x.voiture === v.voiture && x.place === p.place);
            if (i >= 0) cur.splice(i, 1);
            else {
              cur.push({ voiture: v.voiture, place: p.place, pos: p.pos });
              while (cur.length > need) cur.shift();
            }
            S.places[cle] = aligner(cur, S.voyageurs);
            sauver();
            dessiner();
            majBloc(cle);
          })
        );
        zone.querySelector("[data-auto]").addEventListener("click", () => {
          S.places[cle] = aligner(R.placerAuto(leg, ch.classe, need, S.pref, autres), S.voyageurs);
          sauver();
          dessiner();
          majBloc(cle);
        });
      };
      dessiner();
    };
    /* met à jour la ligne de résumé d'un bloc sans refermer le plan */
    const majBloc = (cle) => {
      const bloc = app.querySelector(`[data-bloc="${cle}"]`);
      const p = bloc.querySelector("p.mt-3");
      const pl = sieges(S.places[cle]);
      p.innerHTML = pl.length ? pl.map((x) => `<span class="tuile-s mr-1.5 inline-block bg-basalte px-2 py-1 text-xs font-bold text-calcaire">Voiture ${x.voiture} · place ${x.place} <span class="opacity-60">${x.pos === "fenetre" ? "fenêtre" : "couloir"}</span></span>`).join("") : '<span class="font-bold text-lave">Aucune place choisie.</span>';
    };

    $("#o-pref").addEventListener("change", (e) => {
      S.pref = e.target.value;
      for (const sens of sens_()) S.choix[sens].trajet.legs.forEach((l, k) => (S.places[sens + k] = aligner(R.placerAuto(l, S.choix[sens].classe, nbPlaces(), S.pref, autresDuPanier(l)), S.voyageurs)));
      sauver();
      blocPlaces();
    });
    app.querySelectorAll("[data-k]").forEach((i) =>
      i.addEventListener("input", () => {
        S.voyageurs[+i.dataset.i][i.dataset.k] = i.value.trim();
        sauver();
      })
    );
    $("#o-mail").addEventListener("input", (e) => ((S.contact = e.target.value.trim()), sauver()));
    $("#o-ajouter").addEventListener("click", () => {
      const err = $("#o-erreur");
      const montrer = (m) => ((err.textContent = m), err.classList.remove("hidden"), err.scrollIntoView({ block: "center", behavior: "smooth" }));
      const vide = S.voyageurs.findIndex((p) => !p.nom || !p.prenom);
      if (vide >= 0) {
        montrer("Renseignez le prénom et le nom de chaque voyageur (voyageur " + (vide + 1) + ").");
        return $(`#p-${S.voyageurs[vide].prenom ? "nom" : "prenom"}-${vide}`).focus();
      }
      if (S.contact && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(S.contact)) return montrer("Cette adresse e-mail n'a pas la bonne forme.");
      for (const sens of sens_())
        for (const [k, l] of S.choix[sens].trajet.legs.entries()) {
          if (sieges(S.places[sens + k]).length !== nbPlaces()) return montrer(`Il manque des places sur ${l.libelle} (${l.de} → ${l.a}). Utilisez « Placement automatique » ou choisissez-les sur le plan.`);
          /* train pris entre-temps ? */
        }
      const panier = R.panier();
      panier.push(Object.assign(voyage(), { id: Date.now().toString(36), contact: S.contact }));
      R.enregistrerPanier(panier);
      /* nouvelle recherche vierge, mais mêmes gares et voyageurs pour enchaîner */
      S.choix = {};
      S.voyageurs = S.voyageurs.map((p) => p);
      S.places = {};
      sauver();
      badgePanier();
      aller("#/panier");
    });
  }

  /* ======================================================================
     Vue 4 : panier
     ====================================================================== */
  async function vuePanier() {
    etapes("panier");
    const P = R.panier();
    if (!P.length) {
      app.innerHTML = `${titre("Panier", "Votre panier est vide")}<p class="mb-6 text-doux">Cherchez un train pour ajouter un voyage.</p><a href="#/" class="${BTN}"><i class="fa-solid fa-magnifying-glass"></i>Rechercher un train</a>`;
      return;
    }
    const carte = (v, i) => {
      const d = R.detailPrix(v);
      const sensBloc = (sens) => {
        const s = v[sens];
        if (!s) return "";
        const t = s.trajet;
        const passe = new Date(t.depart) < new Date();
        return `<div class="py-4 first:pt-0">
          <p class="arv-surtitre">${sens === "aller" ? "Aller" : "Retour"} · ${jourLong(t.depart)}${passe ? ' <span class="text-lave">· train déjà parti</span>' : ""}</p>
          <p class="mt-1 text-lg font-bold">${esc(t.de)} → ${esc(t.a)} <span class="arv-num text-base text-doux">${hm(t.depart)} → ${hm(t.arrivee)}</span></p>
          <ul class="mt-2 space-y-1 text-sm text-doux">${t.legs
            .map((l, k) => {
              const pl = ((s.places || [])[k] || []).filter(Boolean);
              return `<li>${esc(l.libelle)} · ${esc(l.de)} ${hm(l.depart)} → ${esc(l.a)} ${hm(l.arrivee)}${l.voieDe ? " · voie " + esc(l.voieDe) : ""}<br /><span class="text-xs">${esc(R.CLASSES[s.classe].nom)}${pl.length ? " · " + pl.map((p) => "voiture " + p.voiture + " place " + p.place).join(", ") : ""}</span></li>`;
            })
            .join("")}</ul></div>`;
      };
      return `<article class="tuile-m overflow-hidden border border-trait bg-carte">
        <div class="flex items-center justify-between gap-4 bg-basalte px-5 py-3 text-calcaire">
          <p class="arv-surtitre !text-lave-vif">Voyage ${i + 1}</p>
          <div class="flex items-center gap-4 text-sm font-bold"><span class="arv-num text-lg">${euros(d.total)}</span>
            <button data-retirer="${i}" class="text-calcaire/70 hover:text-calcaire" aria-label="Retirer le voyage ${i + 1} du panier"><i class="fa-solid fa-trash-can"></i></button></div>
        </div>
        <div class="divide-y divide-trait px-5 py-5">${sensBloc("aller")}${sensBloc("retour")}
          <p class="pt-4 text-sm"><i class="fa-solid fa-users mr-1.5 text-doux"></i>${v.voyageurs.map((p) => `${esc(p.prenom)} ${esc(p.nom.toUpperCase())} <span class="text-doux">(${R.TYPES[p.type].nom.toLowerCase()})</span>`).join(", ")}</p></div>
      </article>`;
    };
    const total = R.totalPanier(P);
    const passes = P.some(R.parti);
    app.innerHTML = `
      <div class="grid gap-10 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div class="min-w-0">${titre("Étape " + (S.retour ? 5 : 4), "Votre panier")}<div class="space-y-5">${P.map(carte).join("")}</div>
          <a href="#/" id="p-autre" class="${BTN2} mt-6"><i class="fa-solid fa-plus"></i>Ajouter un autre voyage</a></div>
        <aside class="min-w-0 self-start lg:sticky lg:top-24">
          <div class="tuile-m border border-trait bg-carte p-5">
            <p class="arv-surtitre">Récapitulatif</p>
            <dl class="mt-3 space-y-1 text-sm">${P.map((v, i) => `<div class="flex justify-between gap-3"><dt class="text-doux">Voyage ${i + 1} · ${v.voyageurs.length} voyageur${v.voyageurs.length > 1 ? "s" : ""}</dt><dd class="arv-num font-bold">${euros(R.detailPrix(v).total)}</dd></div>`).join("")}</dl>
            <div class="mt-4 flex items-baseline justify-between border-t border-trait pt-4"><span class="font-bold">Total à payer</span><span class="arv-num text-3xl font-black">${euros(total)}</span></div>
            ${passes ? '<p class="mt-3 text-sm font-bold text-lave">Un train de votre panier est déjà parti : retirez-le pour continuer.</p>' : ""}
            <a href="${passes ? "#/panier" : "#/paiement"}" class="${BTN} mt-5 w-full ${passes ? "pointer-events-none opacity-40" : ""}">Passer au paiement<i class="fa-solid fa-arrow-right"></i></a>
          </div>
        </aside>
      </div>`;
    $("#p-autre").addEventListener("click", () => {
      S.choix = {};
      S.places = {};
      S.voyageurs = [];
      sauver();
    });
    app.querySelectorAll("[data-retirer]").forEach((b) =>
      b.addEventListener("click", () => {
        const p = R.panier();
        p.splice(+b.dataset.retirer, 1);
        R.enregistrerPanier(p);
        badgePanier();
        vuePanier();
      })
    );
  }

  /* ======================================================================
     Vue 5 : paiement fictif
     ====================================================================== */
  async function vuePaiement() {
    const P = R.panier();
    if (!P.length) return aller("#/panier");
    etapes("paiement");
    const total = R.totalPanier(P);
    const contact = (P.find((v) => v.contact) || {}).contact || S.contact || "";
    app.innerHTML = `
      <div class="grid gap-10 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <form id="pay" class="min-w-0" novalidate>
          ${titre("Dernière étape", "Paiement", "Aucun paiement réel : ce service est une démonstration. Ne saisissez aucune donnée bancaire, il n'y a de champ pour aucune.")}
          <div class="tuile-m border-2 border-dashed border-lave/60 bg-lave/5 p-5">
            <p class="font-bold"><i class="fa-solid fa-flask mr-2 text-lave"></i>Mode démonstration</p>
            <p class="mt-1 text-sm text-doux">Le bouton ci-dessous « confirme » la commande sans débit : vos billets sont créés tout de suite et enregistrés dans ce navigateur (rubrique « Mes billets »).</p>
          </div>
          <fieldset class="mt-8">
            <legend class="arv-surtitre mb-3">Moyen de paiement (fictif)</legend>
            <div class="grid gap-3 sm:grid-cols-3">
              ${[
                ["carte", "fa-credit-card", "Carte bancaire", "Simulation, sans saisie"],
                ["wallet", "fa-wallet", "Portefeuille Arverne", "Solde illimité de démonstration"],
                ["tcm", "fa-mobile-screen", "Appli TCM", "Simulation"],
              ]
                .map(([v, ic, nom, d], i) => `<label class="cursor-pointer"><input type="radio" name="mode" value="${v}" class="peer sr-only" ${i ? "" : "checked"} /><span class="tuile block border border-trait bg-carte p-4 peer-checked:border-lave peer-checked:ring-2 peer-checked:ring-lave/30 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-lave"><i class="fa-solid ${ic} text-xl text-lave"></i><span class="mt-2 block font-bold">${nom}</span><span class="text-xs text-doux">${d}</span></span></label>`)
                .join("")}
            </div>
          </fieldset>
          <div class="mt-8 space-y-3 text-sm">
            <label class="flex items-start gap-3"><input id="cgv" type="checkbox" class="mt-1 h-4 w-4 accent-[var(--color-lave)]" /><span>Je comprends que ce service est fictif et que les billets n'ont <strong>aucune valeur de transport</strong>.</span></label>
          </div>
          <p id="pay-erreur" class="mt-4 hidden text-sm font-bold text-lave" role="alert"></p>
          <div class="mt-6 flex flex-wrap gap-3">
            <button class="${BTN} text-lg" type="submit" id="pay-ok"><i class="fa-solid fa-lock"></i>Confirmer et payer ${euros(total)}</button>
            <a href="#/panier" class="${BTN2}">Retour au panier</a>
          </div>
        </form>
        <aside class="min-w-0 self-start lg:sticky lg:top-24">
          <div class="tuile-m border border-trait bg-carte p-5">
            <p class="arv-surtitre">Commande</p>
            <ul class="mt-3 space-y-3 text-sm">${P.map((v) => `<li><p class="font-bold">${esc(v.aller.trajet.de)} → ${esc(v.aller.trajet.a)}${v.retour ? " (A/R)" : ""}</p><p class="text-doux">${jourCourt(v.aller.trajet.depart)}${v.retour ? " · retour " + jourCourt(v.retour.trajet.depart) : ""} · ${v.voyageurs.length} voyageur${v.voyageurs.length > 1 ? "s" : ""} · <span class="arv-num">${euros(R.detailPrix(v).total)}</span></p></li>`).join("")}</ul>
            ${contact ? `<p class="mt-3 text-xs text-doux">Contact : ${esc(contact)}</p>` : ""}
            <div class="mt-4 flex items-baseline justify-between border-t border-trait pt-4"><span class="font-bold">Total</span><span class="arv-num text-3xl font-black">${euros(total)}</span></div>
          </div>
        </aside>
      </div>`;
    $("#pay").addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = $("#pay-erreur");
      if (!$("#cgv").checked) {
        err.textContent = "Cochez la case pour confirmer que vous avez compris le caractère fictif du service.";
        return err.classList.remove("hidden");
      }
      const btn = $("#pay-ok");
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>Validation en cours…';
      await new Promise((r) => setTimeout(r, 900));
      /* dernier contrôle : un train a pu partir pendant la réservation */
      const panier = R.panier();
      if (panier.some(R.parti)) {
        err.textContent = "Un train de votre panier est parti pendant la réservation. Retirez-le du panier.";
        err.classList.remove("hidden");
        btn.disabled = false;
        btn.innerHTML = `<i class="fa-solid fa-lock"></i>Confirmer et payer ${euros(total)}`;
        return;
      }
      const cmd = R.commander(panier, { email: contact, paiement: (document.querySelector("input[name=mode]:checked") || {}).value });
      R.enregistrerPanier([]);
      S = Object.assign(defaut(), { de: S.de, a: S.a, voy: S.voy, classe: S.classe, pref: S.pref });
      sauver();
      badgePanier();
      aller("#/confirmation/" + cmd.reference);
    });
  }

  /* ======================================================================
     Vue 6 : confirmation et vue d'une commande
     ====================================================================== */
  const sensDe = (cmd) => cmd.voyages.flatMap((v, iv) => ["aller", "retour"].filter((s) => v[s]).map((s) => ({ v, iv, sens: s })));
  async function ecranBillet(cmd, iv, sens, ip) {
    const v = cmd.voyages[iv];
    const s = v[sens];
    const t = s.trajet;
    const p = v.voyageurs[ip];
    const qr = await ARV.BilletPDF.qrSVG(R.contenuQR(cmd, iv, sens, ip), 150);
    const l0 = t.legs[0];
    return `<article class="bil-billet tuile-m grid md:grid-cols-[minmax(0,1fr)_14rem]">
      <div class="min-w-0 p-5 pl-7">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="arv-surtitre">${sens === "aller" ? "Aller" : "Retour"} · ${jourLong(t.depart)}</p>
          <p class="text-xs font-bold text-doux">${esc(R.CLASSES[s.classe].nom)}</p>
        </div>
        <p class="mt-2 text-lg font-bold">${esc(p.prenom)} ${esc(p.nom.toUpperCase())} <span class="text-sm font-normal text-doux">· ${R.TYPES[p.type].nom}</span></p>
        <div class="mt-3 flex flex-wrap items-baseline gap-x-3"><span class="bil-heure text-3xl">${hm(t.depart)}</span><i class="fa-solid fa-arrow-right text-doux"></i><span class="bil-heure text-3xl">${hm(t.arrivee)}</span><span class="text-sm text-doux">${dureeTxt(t.duree)}</span></div>
        <p class="mt-1 text-sm font-bold">${esc(t.de)} → ${esc(t.a)}</p>
        <ul class="mt-3 space-y-1 text-sm text-doux">${t.legs
          .map((l, k) => {
            const pl = ((s.places || [])[k] || [])[ip];
            return `<li><strong class="text-encre">${esc(l.libelle)}</strong> · ${esc(l.de)} ${hm(l.depart)}${l.voieDe ? ` (voie ${esc(l.voieDe)})` : ""} → ${esc(l.a)} ${hm(l.arrivee)}${pl ? ` · <strong class="text-encre">voiture ${pl.voiture}, place ${pl.place}</strong>` : R.TYPES[p.type].place ? "" : " · sans place"}${l.image ? `<img src="${esc(l.image)}" alt="Rame prévue : ${esc(l.materiel || "")}" title="Rame prévue : ${esc(l.materiel || "")}" class="mt-1.5 h-auto max-h-8 w-auto max-w-full" loading="lazy" onerror="this.remove()" />` : ""}</li>`;
          })
          .join("")}</ul>
      </div>
      <div class="bil-billet-talon flex flex-col items-center justify-center gap-2 p-5">
        <div class="bil-qr">${qr}</div>
        <p class="arv-num text-xs font-bold tracking-wider">${R.numeroBillet(cmd.reference, iv, sens, ip)}</p>
      </div></article>`;
  }

  async function vueCommande(ref, confirmation) {
    const cmd = R.commande(ref);
    if (!cmd) {
      etapes(null);
      app.innerHTML = `${titre("Billets", "Commande introuvable")}<p class="mb-6 text-doux">Aucune commande « ${esc(ref)} » dans ce navigateur. Les commandes ne sont conservées que sur l'appareil qui les a passées.</p><a href="#/billets" class="${BTN2}">Mes billets</a>`;
      return;
    }
    etapes(confirmation ? "confirmation" : null);
    const annulee = cmd.etat === "annulee";
    const peutAnnuler = !annulee && cmd.voyages.every((v) => !R.parti(v));
    const blocs = await Promise.all(sensDe(cmd).flatMap(({ v, iv, sens }) => v.voyageurs.map((_, ip) => ecranBillet(cmd, iv, sens, ip))));
    app.innerHTML = `
      <div class="${confirmation ? "tuile-m border-2 border-lave bg-lave/5 p-6" : ""}">
        ${confirmation && !annulee ? `<p class="arv-surtitre"><i class="fa-solid fa-circle-check mr-1"></i>Commande confirmée</p>` : ""}
        <h2 class="arv-titre mt-2 text-3xl sm:text-4xl">${annulee ? "Commande annulée" : confirmation ? "Bon voyage !" : "Commande " + esc(cmd.reference)}</h2>
        <div class="mt-4 flex flex-wrap items-center gap-x-8 gap-y-2 text-sm">
          <p><span class="text-doux">Référence</span> <strong class="arv-num ml-1 text-xl tracking-[0.15em]">${esc(cmd.reference)}</strong></p>
          <p><span class="text-doux">Total</span> <strong class="arv-num ml-1 text-xl">${euros(cmd.total)}</strong></p>
          <p class="text-doux">Émise le ${new Date(cmd.emise).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}</p>
        </div>
        <div class="no-print mt-5 flex flex-wrap gap-3">
          <button id="c-pdf" class="${BTN}"><i class="fa-solid fa-file-pdf"></i>Télécharger les billets (PDF)</button>
          <button id="c-imprimer" class="${BTN2}"><i class="fa-solid fa-print"></i>Imprimer</button>
          ${peutAnnuler ? `<button id="c-annuler" class="${BTN2}"><i class="fa-solid fa-ban"></i>Annuler la commande</button>` : ""}
          <a href="#/" class="${BTN2}">Réserver un autre voyage</a>
        </div>
        <p id="c-msg" class="mt-3 text-sm text-doux" role="status"></p>
      </div>
      <div class="mt-8 space-y-5">${blocs.join("")}</div>
      <p class="mt-6 text-xs text-doux">Billets nominatifs, valables dans les trains et à la date indiqués. Sans valeur de transport : service fictif. Échange et annulation sans frais jusqu'au départ.</p>`;
    $("#c-pdf").addEventListener("click", async (e) => {
      const b = e.currentTarget;
      const msg = $("#c-msg");
      b.disabled = true;
      msg.textContent = "Création du PDF…";
      try {
        const n = await ARV.BilletPDF.telecharger(cmd);
        msg.textContent = `PDF téléchargé : ${n} page${n > 1 ? "s" : ""} (confirmation + ${n - 1} billet${n > 2 ? "s" : ""}).`;
      } catch (err) {
        console.error(err);
        msg.textContent = "Le PDF n'a pas pu être créé : " + err.message;
      }
      b.disabled = false;
    });
    $("#c-imprimer").addEventListener("click", () => window.print());
    const ann = $("#c-annuler");
    if (ann)
      ann.addEventListener("click", () => {
        if (!ann.dataset.sur) {
          ann.dataset.sur = "1";
          ann.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i>Confirmer l\'annulation';
          return;
        }
        R.annuler(cmd.reference);
        vueCommande(ref, false);
      });
  }

  /* ======================================================================
     Vue 7 : mes billets
     ====================================================================== */
  async function vueMesBillets() {
    etapes(null);
    const C = R.commandes();
    app.innerHTML = `
      ${titre("Compte", "Mes billets", "Les commandes sont conservées sur cet appareil, dans ce navigateur.")}
      <form id="b-ref" class="mb-8 flex max-w-lg gap-px bg-trait" novalidate>
        <div class="bil-champ flex-1 !border-0"><label for="b-ref-i">Retrouver une commande</label><input id="b-ref-i" maxlength="6" placeholder="Référence à 6 caractères" class="uppercase" /></div>
        <button class="bg-basalte px-5 font-bold text-calcaire hover:bg-lave" aria-label="Ouvrir la commande"><i class="fa-solid fa-arrow-right"></i></button>
      </form>
      ${
        C.length
          ? `<ul class="space-y-4">${C.map((c) => {
              const v = c.voyages[0];
              const t = v.aller.trajet;
              const passe = c.voyages.every((x) => R.parti(x) && !x.retour) || (c.voyages.every((x) => new Date((x.retour || x.aller).trajet.arrivee) < new Date()));
              const etat = c.etat === "annulee" ? ["Annulée", "bg-lave/15 text-lave"] : passe ? ["Voyage effectué", "bg-trait text-doux"] : ["À venir", "bg-basalte text-calcaire"];
              return `<li><a href="#/billets/${c.reference}" class="bil-trajet tuile-m block p-4 transition hover:border-lave sm:p-5">
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <div class="min-w-0"><p class="text-xs text-doux">Réf. <span class="arv-num font-bold tracking-wider">${c.reference}</span> · ${c.voyages.length} voyage${c.voyages.length > 1 ? "s" : ""}</p>
                  <p class="mt-1 text-lg font-bold">${esc(t.de)} → ${esc(t.a)}${v.retour ? " · A/R" : ""}${c.voyages.length > 1 ? ` <span class="text-sm text-doux">+ ${c.voyages.length - 1} autre${c.voyages.length > 2 ? "s" : ""}</span>` : ""}</p>
                  <p class="text-sm text-doux">${jourLong(t.depart)} · ${hm(t.depart)} → ${hm(t.arrivee)}</p></div>
                  <div class="text-right"><span class="tuile-s inline-block px-2 py-1 text-[10px] font-bold uppercase tracking-[0.1em] ${etat[1]}">${etat[0]}</span><p class="arv-num mt-2 font-black">${euros(c.total)}</p></div>
                </div></a></li>`;
            }).join("")}</ul>`
          : `<div class="tuile-m border border-trait bg-carte p-8 text-center"><p class="arv-titre text-2xl">Aucune commande</p><p class="mt-3 text-doux">Vos billets apparaîtront ici après votre premier achat.</p><a href="#/" class="${BTN} mt-5">Rechercher un train</a></div>`
      }`;
    $("#b-ref").addEventListener("submit", (e) => {
      e.preventDefault();
      const r = $("#b-ref-i").value.trim().toUpperCase();
      if (r) aller("#/billets/" + r);
    });
  }

  /* ---------- routeur ---------- */
  let sansDonnees = false;
  async function route() {
    const h = location.hash.replace(/^#\/?/, "");
    const [vue, arg] = h.split("/");
    badgePanier();
    window.scrollTo({ top: 0 });
    const v = vue || "recherche";
    marquerLien(v === "billets" || v === "confirmation" ? "billets" : v === "panier" || v === "paiement" ? "panier" : v === "recherche" ? "recherche" : "");
    if (sansDonnees) return;
    try {
      if (v === "recherche") await vueRecherche();
      else if (v === "resultats") await vueResultats("aller");
      else if (v === "retour") await vueResultats("retour");
      else if (v === "options") await vueOptions();
      else if (v === "panier") await vuePanier();
      else if (v === "paiement") await vuePaiement();
      else if (v === "confirmation") await vueCommande(arg, true);
      else if (v === "billets") await (arg ? vueCommande(arg, false) : vueMesBillets());
      else aller("#/");
    } catch (e) {
      console.error(e);
      app.innerHTML = `<p class="py-16 text-center">Un problème est survenu. <a class="font-bold text-lave underline" href="#/">Revenir à la recherche</a></p>`;
    }
  }

  /* ---------- démarrage ---------- */
  try {
    const D = await ARV.donnees();
    if (!D.circulations.length) throw new Error("aucun train");
    if (ARV.horsLigne(D)) alerte(D.source === "grille" ? "Horaires théoriques de la grille publiée : le flux en direct du jeu n'est pas joignable pour le moment." : "Horaires de démonstration : le flux en direct du jeu n'est pas joignable pour le moment.");
  } catch (e) {
    sansDonnees = true;
    app.innerHTML = `<p class="py-16 text-center">Les horaires Arverne ne sont pas disponibles pour le moment. Réessayez dans quelques instants.</p>`;
    return;
  }
  window.addEventListener("hashchange", route);
  window.addEventListener("arverne:incidents", () => {
    for (const k in cache) delete cache[k];
  });
  route();
})();
