/* Régions Arverne (arverne-regions.html) : liste des régions, puis page d'une région (?r=cle).
   Données : data/arverne/regions.json (regroupement des axes), ARV.donnees() (trains en service, flux du jeu)
   et ARV.chargerGrille() (grille publiée : trains prévus). Un train est « en service » s'il est dans le flux. */
(async function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const esc = TCM.esc;
  const SIGLES = { dome: "AD", sancy: "SA", limagne: "LI", obsidienne: "OB", arvernepariou: "PA", arverne: "AR", forge: "FO" };
  const json = (u) => fetch(u).then((r) => (r.ok ? r.json() : Promise.reject(new Error(u))));
  let R, D, G, AX;
  try {
    [R, D, G, AX] = await Promise.all([json("/data/arverne/regions.json"), ARV.donnees(), ARV.chargerGrille(), ARV.chargerAxes()]);
  } catch (e) {
    $("#rg-corps").innerHTML = '<p class="rg-vide">Les données du réseau ne sont pas disponibles pour le moment.</p>';
    return;
  }
  const regions = R.regions;
  const hors = ARV.horsLigne(D); /* flux du jeu indisponible : horaires de la grille publiée, rien n'est « en service » */

  /* axe d'un numéro de train : 85xx = axe 9 ; GADD (4 chiffres) = chiffre 2 ; GAADD (5 chiffres) = chiffres 2 et 3 ; G0xxx = dépannage, sans axe */
  const axeDe = (c) => {
    if (c.axe != null) return Number(c.axe);
    const n = String(c.numero || "");
    if (/^85\d\d$/.test(n)) return 9;
    if (/^\d{5}$/.test(n)) return Number(n.slice(1, 3));
    if (/^\d{4}$/.test(n) && n[1] !== "0") return Number(n[1]);
    return null;
  };
  const nomAxe = (k) => (R.noms_axes && R.noms_axes[k]) || ARV.AXES[k] || "Axe " + k;
  const libelleAxe = (k) => (ARV.HORS_CLERMONT[k] || k >= 10 ? nomAxe(k) : k === 9 ? nomAxe(k) : "Clermont ⇄ " + nomAxe(k));
  const hm = (s) => (typeof s === "string" ? s : "");

  /* trains en service : ceux du flux du jeu ; trains prévus : grille, absents du flux */
  const enService = new Set(hors ? [] : D.circulations.map((c) => c.numero));
  const parAxe = {};
  const classer = (liste, service) => {
    for (const c of liste) {
      const k = axeDe(c);
      if (k == null) continue;
      const a = (parAxe[k] = parAxe[k] || { service: new Map(), prevu: new Map(), gares: new Set(), premier: null, dernier: null, filiales: new Set() });
      const cible = service ? a.service : a.prevu;
      if (!cible.has(c.numero)) cible.set(c.numero, c);
    }
  };
  if (!hors) classer(D.circulations.filter((c) => c.jour === 0), true);
  classer(G.circulations.filter((c) => (c.jour || 0) === 0 && !enService.has(c.numero) && c.gamme !== "travaux"), false);
  for (const [k, a] of Object.entries(parAxe)) {
    for (const c of [...a.service.values(), ...a.prevu.values()]) {
      for (const ar of c.arrets || []) a.gares.add(ar.gare);
      const f = ARV.filiale(c);
      if (f && f.type !== "infra") a.filiales.add(f.cle);
      const h = c.heureDepart instanceof Date ? ARV.hm(c.heureDepart) : hm(c.arrets && c.arrets[0] && c.arrets[0].depart);
      if (h && (!a.premier || h < a.premier)) a.premier = h;
      if (h && (!a.dernier || h > a.dernier)) a.dernier = h;
    }
  }
  /* gares d'un axe : celles de ses trains, complétées par data/arverne/axes.json */
  for (const [k, v] of Object.entries(AX.axes || {})) {
    const a = parAxe[k];
    if (a) for (const g of v.gares || []) a.gares.add(g);
  }

  /* axes présents dans les données mais dans aucune région : regroupés, jamais perdus */
  const connus = new Set(regions.flatMap((r) => r.axes));
  const autres = Object.keys(parAxe).map(Number).filter((k) => !connus.has(k)).sort((a, b) => a - b);
  if (autres.length) regions.push({ cle: "autres", nom: "Autres lignes", pole: "Réseau Arverne", sigle: "··", axes: autres, accroche: "Lignes publiées qui ne sont pas encore rattachées à une région." });

  const resume = (r) => {
    const axes = r.axes.map((k) => parAxe[k] || { service: new Map(), prevu: new Map(), gares: new Set(), filiales: new Set() });
    const gares = new Set();
    axes.forEach((a) => a.gares.forEach((g) => gares.add(g)));
    return {
      axes,
      gares,
      service: axes.reduce((n, a) => n + a.service.size, 0),
      prevu: axes.reduce((n, a) => n + a.prevu.size, 0),
      filiales: [...new Set(axes.flatMap((a) => [...a.filiales]))],
    };
  };
  const sigles = (fs) => fs.map((k) => `<span class="rg-sigle" title="${esc((ARV.FILIALES().find((f) => f.cle === k) || {}).nom || k)}">${esc(SIGLES[k] || String(k).slice(0, 2).toUpperCase())}</span>`).join("");
  const pluriel = (n, un, plus) => n + " " + (n > 1 ? plus : un);
  const chiffre = (n, l) => `<div><dt>${l}</dt><dd class="arv-chiffres">${n}</dd></div>`;

  const avis = hors
    ? '<p class="rg-vide" role="status"><b>Le flux du jeu ne répond pas pour le moment.</b> Les trains ci-dessous sont ceux de la grille publiée : aucun n\'est indiqué « en service ».</p>'
    : "";
  /* ---------- liste ---------- */
  function vueListe() {
    document.title = "Régions — Arverne";
    $("#rg-fil").innerHTML = '<a href="/arverne.html" class="hover:text-calcaire">Arverne</a> <span class="mx-2">/</span> <span class="text-calcaire">Régions</span>';
    $("#rg-accroche").textContent = "Le réseau Arverne se découpe en régions. Pour chacune : ses lignes, ses gares, les trains déjà en service dans le jeu et ceux qui sont encore prévus.";
    $("#rg-corps").innerHTML = avis + `<div class="rg-liste">${regions
      .map((r) => {
        const s = resume(r);
        return `<a class="rg-carte" href="/arverne-regions.html?r=${encodeURIComponent(r.cle)}">
          <span class="rg-bloc" aria-hidden="true">${esc(r.sigle)}</span>
          <span class="rg-nom">${esc(r.nom)}</span>
          <span class="rg-pole">Pôle · ${esc(r.pole)}</span>
          <span class="rg-txt">${esc(r.accroche)}</span>
          <span class="rg-bas arv-chiffres"><span>${pluriel(r.axes.length, "ligne", "lignes")}</span><span>${pluriel(s.service, "train en service", "trains en service")}</span><span class="${s.prevu ? "" : "rg-faible"}">${pluriel(s.prevu, "prévu", "prévus")}</span></span>
        </a>`;
      })
      .join("")}</div>`;
  }

  /* ---------- une région ---------- */
  function vueRegion(r) {
    const s = resume(r);
    document.title = r.nom + " — Régions — Arverne";
    $("#rg-fil").innerHTML = `<a href="/arverne.html" class="hover:text-calcaire">Arverne</a> <span class="mx-2">/</span> <a href="/arverne-regions.html" class="hover:text-calcaire">Régions</a> <span class="mx-2">/</span> <span class="text-calcaire">${esc(r.nom)}</span>`;
    $("#rg-surtitre").textContent = "Région · pôle " + r.pole;
    $("#rg-titre").textContent = r.nom;
    $("#rg-accroche").textContent = r.accroche;
    const ch = $("#rg-chiffres");
    ch.hidden = false;
    ch.innerHTML = chiffre(r.axes.length, "Lignes") + chiffre(s.gares.size, "Gares") + chiffre(s.service, "Trains en service") + chiffre(s.prevu, "Trains prévus");

    const lignes = r.axes
      .map((k, i) => {
        const a = s.axes[i];
        const total = a.service.size + a.prevu.size;
        const etat = a.service.size ? (a.prevu.size ? "mixte" : "service") : total ? "prevu" : "vide";
        const lib = { service: "En service", mixte: "En service, extension prévue", prevu: "Prévue", vide: "Aucun train publié" }[etat];
        const gares = [...a.gares].sort((x, y) => x.localeCompare(y, "fr")).map((g) => esc(ARV.gare(g).nom || g)).join(" · ");
        return `<article class="rg-ligne">
          <span class="rg-axe arv-chiffres">${esc(String(k))}</span>
          <div class="rg-ligne-t"><h3>${esc(libelleAxe(k))}</h3><p class="rg-ligne-m arv-chiffres">${a.premier ? esc(a.premier) + " → " + esc(a.dernier) + " · " : ""}${pluriel(a.service.size, "train en service", "trains en service")}${a.prevu.size ? " · " + pluriel(a.prevu.size, "prévu", "prévus") : ""}</p></div>
          <span class="rg-statut rg-${etat}">${lib}</span>
          <div class="rg-sig">${sigles([...a.filiales])}</div>
          ${gares ? `<details class="rg-gares"><summary>${pluriel(a.gares.size, "gare", "gares")}</summary><p>${gares}</p></details>` : ""}
        </article>`;
      })
      .join("");

    const maintenant = new Date();
    const prochains = D.circulations
      .filter((c) => c.jour === 0 && r.axes.includes(axeDe(c)) && (c.heureDepartReelle || c.heureDepart) >= new Date(maintenant.getTime() - 60000))
      .sort((x, y) => x.heureDepart - y.heureDepart)
      .slice(0, 10);
    const etatTxt = { retard: "Retard", partiel: "Parcours modifié", supprime: "Supprimé" };
    const lignesDep = prochains
      .map((c) => {
        const e = c.etat && etatTxt[c.etat] ? `<span class="rg-etat ${esc(c.etat)}">${etatTxt[c.etat]}${c.etat === "retard" && c.retard ? " +" + c.retard + " min" : ""}</span>` : '<span class="rg-etat">À l\'heure</span>';
        return `<li><a href="/arverne-train.html?n=${encodeURIComponent(c.id)}"><span class="arv-chiffres rg-h">${ARV.hm(c.heureDepart)}</span><span class="rg-num arv-chiffres">${esc(c.numero)}</span><span class="rg-trj">${esc(ARV.gare(c.origine).nom)} → ${esc(ARV.gare(c.terminus).nom)}</span>${e}</a></li>`;
      })
      .join("");

    const prevus = r.axes.flatMap((k, i) => [...s.axes[i].prevu.values()].map((c) => ({ k, c })));
    $("#rg-corps").innerHTML = avis + `
      <section aria-labelledby="rg-t-lignes"><p class="arv-surtitre">Réseau</p><h2 id="rg-t-lignes" class="arv-titre mt-2 text-3xl">Lignes</h2>
        <div class="rg-lignes">${lignes}</div></section>
      <section class="mt-14" aria-labelledby="rg-t-dep"><p class="arv-surtitre">En direct</p><h2 id="rg-t-dep" class="arv-titre mt-2 text-3xl">Prochains départs en service</h2>
        ${lignesDep ? `<ul class="rg-deps">${lignesDep}</ul>` : '<p class="rg-vide">Aucun départ en service à venir aujourd\'hui dans cette région.</p>'}</section>
      <section class="mt-14" aria-labelledby="rg-t-prevu"><p class="arv-surtitre">En préparation</p><h2 id="rg-t-prevu" class="arv-titre mt-2 text-3xl">Trains prévus</h2>
        <p class="mt-3 max-w-3xl text-doux">Ces trains figurent dans la grille publiée mais ne circulent pas encore dans le jeu. Leurs horaires peuvent changer avant la mise en service.</p>
        ${prevus.length ? `<div class="rg-prevus"><table><thead><tr><th>Départ</th><th>Train</th><th>Ligne</th><th>Parcours</th></tr></thead><tbody>${prevus
          .sort((x, y) => hm(x.c.arrets[0].depart).localeCompare(hm(y.c.arrets[0].depart)))
          .slice(0, 40)
          .map(({ k, c }) => `<tr><td class="arv-chiffres">${esc(hm(c.arrets[0].depart))}</td><td class="arv-chiffres">${esc(c.numero)}</td><td class="arv-chiffres">${esc(String(k))}</td><td>${esc(ARV.gare(c.arrets[0].gare).nom)} → ${esc(ARV.gare(c.arrets[c.arrets.length - 1].gare).nom)}</td></tr>`)
          .join("")}</tbody></table>${prevus.length > 40 ? `<p class="rg-faible mt-2">${prevus.length - 40} autres trains prévus : voir les <a class="lien" href="/arverne-fiches.html">fiches horaires</a>.</p>` : ""}</div>` : '<p class="rg-vide">Aucun train prévu en attente dans cette région : tout ce qui est publié circule déjà.</p>'}</section>
      <p class="mt-12 text-sm text-doux"><a class="lien" href="/arverne-regions.html"><i class="fa-solid fa-arrow-left mr-2"></i>Toutes les régions</a> · <a class="lien" href="/arverne-fiches.html">Fiches horaires A4</a> · <a class="lien" href="/arverne-carte.html">Carte des trains</a></p>`;
  }

  const cle = new URLSearchParams(location.search).get("r");
  const r = regions.find((x) => x.cle === cle);
  if (r) vueRegion(r);
  else vueListe();
})();
