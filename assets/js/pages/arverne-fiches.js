/* Fiches horaires Arverne : arverne-fiches.html?axe=<1..8>
   Une feuille A4 paysage par sens de circulation : trains en colonnes, gares en lignes.
   Données : data/arverne/grille.json (grille proposée), gares.json, materiel.json.
   Mode PDF (?impression=1) : utilisé par outils/fiches_pdf.js (npm run fiches). */
(async function () {
  "use strict";
  const ARV = window.ARV;
  const P = ARV.P;
  const $ = (s) => document.querySelector(s);
  const esc = P.esc;
  const IMPRESSION = P.param("impression") === "1";
  const SITE = IMPRESSION ? "https://tcm-mobilite.vercel.app" : location.origin;
  if (IMPRESSION) document.documentElement.classList.add("fa-impr");

  const [G, , , , index] = await Promise.all([
    fetch("/data/arverne/grille.json", { cache: "no-cache" }).then((r) => r.json()),
    ARV.chargerGares(),
    ARV.chargerMateriel(),
    ARV.chargerAxes(),
    fetch("/data/fiches_pdf.json", { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({})),
  ]);
  const circ = G.circulations.filter((c) => (c.jour || 0) === 0 && c.axe != null);
  const axes = [...new Set(circ.map((c) => c.axe))].sort((a, b) => a - b);
  ARV.nommerAxes(circ);
  let axe = +P.param("axe");
  if (!axes.includes(axe)) axe = axes[0];
  const edition = /^\d{4}-\d{2}-\d{2}$/.test(P.param("edition") || "") ? P.param("edition") : new Date().toISOString().slice(0, 10);
  const dateFr = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  const mn = (h) => (h ? +h.slice(0, 2) * 60 + +h.slice(3, 5) : null);
  const MAX_COLONNES = 18;

  /* ---------- ordre des gares : on fusionne les parcours tant que l'ordre reste sans ambiguïté ---------- */
  function fusion(chaine, seq) {
    const noeuds = [...new Set([...chaine, ...seq])];
    const succ = new Map(noeuds.map((n) => [n, new Set()]));
    for (const l of [chaine, seq]) for (let i = 0; i + 1 < l.length; i++) succ.get(l[i]).add(l[i + 1]);
    const deg = new Map(noeuds.map((n) => [n, 0]));
    for (const s of succ.values()) for (const n of s) deg.set(n, deg.get(n) + 1);
    const ordre = [];
    let libres = noeuds.filter((n) => !deg.get(n));
    while (libres.length === 1) {
      const n = libres[0];
      ordre.push(n);
      libres = [];
      for (const m of succ.get(n)) {
        deg.set(m, deg.get(m) - 1);
        if (!deg.get(m)) libres.push(m);
      }
    }
    return ordre.length === noeuds.length ? ordre : null;
  }

  /* un parcours orienté « aller » (le sens des trains depuis_clermont) */
  const oriente = (c) => (c.sens === "vers_clermont" ? [...c.arrets].reverse() : c.arrets).map((a) => a.gare);
  function corridors(liste) {
    const tries = [...liste].sort((a, b) => b.arrets.length - a.arrets.length);
    const out = [];
    for (const c of tries) {
      const seq = oriente(c);
      let ok = false;
      for (const k of out) {
        const f = fusion(k.chaine, seq);
        if (f) {
          k.chaine = f;
          k.trains.push(c);
          ok = true;
          break;
        }
      }
      if (!ok) out.push({ chaine: seq, trains: [c] });
    }
    return out;
  }

  /* ---------- feuilles de l'axe ---------- */
  const heureMin = (c) => mn(c.arrets[0].depart || c.arrets[0].arrivee);
  function feuillesDeLAxe(a) {
    const out = [];
    const liste = circ.filter((c) => c.axe === a);
    const cors = corridors(liste);
    cors.forEach((k, ki) => {
      for (const sens of ["depuis_clermont", "vers_clermont"]) {
        const trains = k.trains.filter((c) => (c.sens === "vers_clermont") === (sens === "vers_clermont"));
        if (!trains.length) continue;
        const aller = sens === "depuis_clermont";
        let gares = aller ? k.chaine : [...k.chaine].reverse();
        /* on retire les gares que personne ne dessert dans ce sens */
        gares = gares.filter((g) => trains.some((c) => c.arrets.some((x) => x.gare === g)));
        trains.sort((x, y) => heureMin(x) - heureMin(y) || x.numero.localeCompare(y.numero));
        const morceaux = Math.ceil(trains.length / MAX_COLONNES);
        const par = Math.ceil(trains.length / morceaux);
        for (let m = 0; m < morceaux; m++) {
          out.push({ axe: a, corridor: ki, nbCorridors: cors.length, sens, aller, gares, trains: trains.slice(m * par, (m + 1) * par), partie: m + 1, parties: morceaux });
        }
      }
    });
    return out;
  }

  /* ---------- une colonne : heures, passage de minuit ---------- */
  function colonne(c, gares) {
    let prec = null;
    let jour = 0;
    const par = {};
    const note = (h) => {
      const m = mn(h);
      if (m == null) return null;
      while (prec != null && m + jour * 1440 < prec) jour++;
      prec = m + jour * 1440;
      return { h, j: jour };
    };
    for (const a of c.arrets) {
      const arr = note(a.arrivee);
      const dep = note(a.depart);
      par[a.gare] = { arr, dep };
    }
    const premier = c.arrets[0].gare;
    const dernier = c.arrets[c.arrets.length - 1].gare;
    const traverse = ![premier, dernier].includes(ARV.SIEGE) && c.arrets.some((x) => x.gare === ARV.SIEGE);
    return { c, par, premier, dernier, traverse };
  }
  const cellule = (o) => {
    if (!o) return `<td class="fa-vide" aria-label="pas de desserte">·</td>`;
    const { arr, dep } = o;
    const j = (x) => (x && x.j ? `<sup class="fa-jour">+${x.j}</sup>` : "");
    if (arr && dep && arr.h !== dep.h) return `<td class="fa-h"><span class="fa-arr">${arr.h}${j(arr)}</span><b>${dep.h}${j(dep)}</b></td>`;
    const x = dep || arr;
    return `<td class="fa-h"><b>${x.h}${j(x)}</b></td>`;
  };

  /* ---------- correspondances TCM aux gares reliées au réseau urbain ---------- */
  const picto = (l) =>
    l.logo
      ? `<img src="${esc(l.logo)}" alt="${esc(l.nom)}" class="fa-logo" loading="eager" decoding="sync">`
      : `<span class="fa-logo fa-logo-txt" style="background:${esc(l.couleur)}">${esc(l.id)}</span>`;
  async function correspondances(gares) {
    const out = [];
    for (const g of gares) {
      if (!ARV.gare(g).tcm) continue;
      const r = await P.arretTCM(g).catch(() => null);
      if (r && r.lignes && r.lignes.length) out.push({ gare: g, arret: r.arret ? r.arret.nom : r.nom, lignes: r.lignes.map((id) => r.L[id]).filter(Boolean) });
    }
    return out;
  }

  /* ---------- rendu d'une feuille ---------- */
  const NOTES = {
    nuit: "Train de nuit : couchettes et sièges inclinables.",
    prestige: "L'Arverne, rame de prestige avec voiture-bar.",
    traverse: "Train traversant Clermont-Ferrand, sans changement.",
  };
  const abreg = (s) => s.replace("Clermont-Ferrand", "Clermont-Fd");
  const axesDe = ARV.axesParGare(G.circulations);
  function feuille(f, numero, total, corr) {
    const cols = f.trains.map((c) => colonne(c, f.gares));
    const gammes = [...new Set(f.trains.map((c) => c.gamme))];
    const notes = [];
    const marque = (cle) => {
      let i = notes.indexOf(cle);
      if (i < 0) i = notes.push(cle) - 1;
      return "ABCDEF"[i];
    };
    const marquesDe = cols.map((k) => {
      const m = [];
      if (k.c.gamme === "nuit") m.push(marque("nuit"));
      if (ARV.materiel(k.c).cle === "prestige") m.push(marque("prestige"));
      if (k.traverse) m.push(marque("traverse"));
      return m.join("");
    });
    const debut = f.gares[0];
    const fin = f.gares[f.gares.length - 1];
    const axeNom = ARV.AXES[f.axe] || "";
    const voie = (g) => {
      const v = ARV.gare(g).voies || {};
      return v[String(f.axe)] || v["*"] || "";
    };
    const rames = [];
    for (const k of cols) {
      const m = ARV.materiel(k.c);
      if (!m.cle) continue;
      let r = rames.find((x) => x.cle === m.cle);
      if (!r) rames.push((r = { cle: m.cle, nom: m.nom, image: m.image, trains: [] }));
      r.trains.push(k.c.numero);
    }
    const lignes = f.gares
      .map((g) => {
        const gr = ARV.gare(g);
        const terminus = g === debut || g === fin;
        const siege = g === ARV.SIEGE;
        return `<tr class="${siege ? "fa-siege" : ""} ${terminus ? "fa-terminus" : ""}">
          <th scope="row" class="fa-gare"><span class="fa-nom">${esc(gr.nom || g)}</span>${gr.code ? `<span class="fa-code">${esc(gr.code)}</span>` : ""}${gr.tcm ? `<span class="fa-tcm" title="Correspondance avec le réseau TCM">TCM</span>` : ""}${(() => { const ax = axesDe(g, f.axe); return ax.length ? `<span class="fa-ax" title="Correspondance avec les axes ${ax.join(", ")}">${ax.length > 3 ? "↔ " + ax.length + " axes" : "↔ axe" + (ax.length > 1 ? "s " : " ") + ax.join("·")}</span>` : ""; })()}</th>
          <td class="fa-voie">${esc(voie(g))}</td>${cols.map((k) => cellule(k.par[g])).join("")}</tr>`;
      })
      .join("");
    const entete = `<tr class="fa-num"><th scope="row" colspan="2">Train n°</th>${cols
      .map((k, i) => `<th scope="col">${esc(k.c.numero)}${marquesDe[i] ? `<sup class="fa-note">${marquesDe[i]}</sup>` : ""}</th>`)
      .join("")}</tr>
      <tr class="fa-gamme"><th scope="row" colspan="2">Gamme</th>${cols
        .map((k) => {
          const g = ARV.GAMMES[k.c.gamme] || ARV.GAMMES.autre;
          return `<td><span class="fa-pastille" style="background:${g.couleur};color:${g.texte}">${esc(g.nom)}</span></td>`;
        })
        .join("")}</tr>
      ${cols.some((k) => k.c.jours) ? `<tr class="fa-jours"><th scope="row" colspan="2">Circule</th>${cols.map((k) => `<td>${esc(k.c.jours || "Tous les jours")}</td>`).join("")}</tr>` : ""}`;
    const dirTitre = `${esc(debut)} <span class="fa-fleche">→</span> ${esc(fin)}`;
    const largeur = Math.min(16, 216 / Math.max(cols.length, 1));
    const url = `${SITE}/arverne-fiches.html?axe=${f.axe}`;
    return `<article class="fa-feuille" data-feuille>
      <header class="fa-bande">
        <div class="fa-marque"><img src="/img/arverne-blanc.svg" alt="" width="46" height="46"><span class="fa-marque-nom">Arverne</span></div>
        <div class="fa-titre">
          <p class="fa-sur">Fiche horaire · Axe ${f.axe}${axeNom ? " · " + esc(axeNom) : ""}</p>
          <h2 class="${(debut + fin).length > 40 ? "fa-long" : ""}">${dirTitre}</h2>
          <p class="fa-sous">${f.aller ? "Aller" : "Retour"}${f.nbCorridors > 1 ? ` · relation ${f.corridor + 1} sur ${f.nbCorridors}` : ""}${f.parties > 1 ? ` · trains ${f.partie} sur ${f.parties}` : ""} · ${cols.length} train${cols.length > 1 ? "s" : ""} par jour</p>
        </div>
        <div class="fa-validite"><span class="fa-chip">Tous les jours</span><p>Édition du ${dateFr(edition)}</p></div>
      </header>
      <div class="fa-corps">
        <table class="fa-table${cols.length > 14 ? " fa-dense" : ""}" style="--col:${largeur.toFixed(2)}mm;--rh:${Math.min(18, Math.max(7.6, 86 / f.gares.length)).toFixed(2)}mm">
          <colgroup><col class="fa-c-gare"><col class="fa-c-voie">${cols.map(() => "<col>").join("")}</colgroup>
          <thead>${entete}</thead>
          <tbody>${lignes}</tbody>
        </table>
      </div>
      <div class="fa-pied">
        <section class="fa-legende" aria-label="Légende">
          <h3>Légende</h3>
          <ul>
            ${gammes
              .map((g) => {
                const x = ARV.GAMMES[g] || ARV.GAMMES.autre;
                return `<li><span class="fa-ex"><span class="fa-pastille" style="background:${x.couleur};color:${x.texte}">${esc(x.nom)}</span></span><span>${esc(x.accroche || "")}</span></li>`;
              })
              .join("")}
            <li><span class="fa-ex"><span class="fa-arr">07:18</span><b>07:20</b></span><span>Deux heures : arrivée (haut), départ (bas). Une seule : départ de la gare d'origine ou arrivée au terminus.</span></li>
            <li><span class="fa-ex fa-vide">·</span><span>Le train ne dessert pas cette gare. <sup class="fa-jour">+1</sup> : arrivée ou départ le lendemain.</span></li>
            <li><span class="fa-ex"><span class="fa-ax">↔ axes 4·8</span></span><span>Correspondance possible avec un train d'un autre axe Arverne (voir sa fiche). Au-delà de trois axes, seul leur nombre est indiqué.</span></li>
            <li><span class="fa-voie-ex">Voie</span><span>Voie prévue, susceptible d'être modifiée. Les panneaux en gare font foi.</span></li>
            ${notes.map((n, i) => `<li><span class="fa-voie-ex"><sup class="fa-note">${"ABCDEF"[i]}</sup></span><span>${esc(NOTES[n])}</span></li>`).join("")}
          </ul>
        </section>
        <section class="fa-rames-bloc" aria-label="Matériel prévu">
          ${
            rames.length
              ? `<h3>Matériel prévu</h3><ul class="fa-rames">${rames
                  .map(
                    (r) =>
                      `<li>${r.image ? `<img src="/${esc(r.image.replace(/^\//, ""))}" alt="" class="fa-rame" loading="eager" decoding="sync">` : ""}<span><b>${esc(r.nom)}</b> · ${r.trains.map(esc).join(", ")}</span></li>`
                  )
                  .join("")}</ul>`
              : ""
          }
        </section>
        <section class="fa-corr" aria-label="Correspondances avec le réseau TCM">
          <h3>Correspondances TCM</h3>
          ${
            corr.length
              ? corr
                  .map(
                    (x) =>
                      `<div class="fa-corr-g"><p><b>${esc(x.gare)}</b><span> · arrêt « ${esc(x.arret)} »</span></p><div class="fa-corr-l">${x.lignes.map(picto).join("")}</div></div>`
                  )
                  .join("")
              : `<p class="fa-corr-vide">Aucune gare de cet axe n'est reliée à un arrêt du réseau urbain.</p>`
          }
          <p class="fa-corr-min">Compter ${ARV.correspondanceMin(ARV.SIEGE)} minutes minimum pour changer à Clermont-Ferrand, ${ARV.correspondanceMin("")} ailleurs. Le trajet train + bus se calcule sur le site.</p>
        </section>
        <section class="fa-qr-bloc">
          <div class="fa-qr" data-url="${esc(url)}"></div>
          <p>Les horaires en direct<br><span>${esc(SITE.replace(/^https?:\/\//, ""))}</span></p>
        </section>
      </div>
      <footer class="fa-bas"><span><b>Arverne</b>, la compagnie ferroviaire de TCM · Clermont-Ferrand</span><span>Horaires prévisionnels, sous réserve de modification. Voir les incidents sur le site.</span><span class="fa-page">${numero} / ${total}</span></footer>
    </article>`;
  }

  /* ---------- QR vectoriel ---------- */
  function qrs() {
    document.querySelectorAll(".fa-qr").forEach((el) => {
      if (!window.qrcode) return el.parentNode.remove();
      const q = window.qrcode(0, "M");
      q.addData(el.dataset.url);
      q.make();
      el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
      const svg = el.firstElementChild;
      svg.setAttribute("width", "100%");
      svg.setAttribute("height", "100%");
      svg.setAttribute("aria-hidden", "true");
      svg.querySelectorAll("rect,path").forEach((n) => n.getAttribute("fill") !== "white" && n.setAttribute("fill", "#1E2229"));
    });
  }

  /* ---------- page ---------- */
  const echelle = () => {
    document.querySelectorAll(".fa-zoom").forEach((z) => {
      const f = z.firstElementChild;
      const dispo = Math.min(z.parentNode.clientWidth, 1180);
      const k = Math.min(1, dispo / f.offsetWidth);
      z.style.transform = `scale(${k})`;
      z.style.width = f.offsetWidth + "px";
      z.parentNode.style.height = f.offsetHeight * k + "px";
      z.parentNode.style.width = f.offsetWidth * k + "px";
    });
  };

  async function rendre() {
    const fs = feuillesDeLAxe(axe);
    const gares = [...new Set(fs.flatMap((f) => f.gares))];
    const corr = await correspondances(gares);
    const html = fs.map((f, i) => {
      const cg = corr.filter((x) => f.gares.includes(x.gare));
      const h = feuille(f, i + 1, fs.length, cg);
      return IMPRESSION ? h : `<div class="fa-cadre"><div class="fa-zoom">${h}</div></div>`;
    });
    $("#fa-pile").innerHTML = html.join("");
    document.title = `Fiche horaire Arverne, axe ${axe} · ${ARV.AXES[axe] || ""}`;
    if (!IMPRESSION) {
      $("#fa-axe").value = axe;
      const lien = $("#fa-pdf");
      const e = (index.arverne || {})[axe];
      if (e) {
        lien.href = e.fichier;
        lien.hidden = false;
        lien.querySelector("span").textContent = `PDF de l'axe ${axe} (${Math.round(e.octets / 1024)} Ko)`;
      } else lien.hidden = true;
      history.replaceState(null, "", `?axe=${axe}`);
    }
    qrs();
    await Promise.all([...document.images].map((i) => (i.complete ? 0 : i.decode().catch(() => 0))));
    requestAnimationFrame(echelle);
    if (IMPRESSION) {
      await document.fonts.ready;
      requestAnimationFrame(() => (document.documentElement.dataset.fichesPretes = "1"));
    }
  }

  if (!IMPRESSION) {
    $("#fa-axe").innerHTML = axes.map((a) => `<option value="${a}">Axe ${a} · ${esc(ARV.AXES[a] || "")}</option>`).join("");
    $("#fa-axe").addEventListener("change", (e) => {
      axe = +e.target.value;
      rendre();
    });
    $("#fa-imprimer").addEventListener("click", () => window.print());
    const tout = (index.arverne || {}).tout;
    if (tout) {
      const a = $("#fa-tout");
      a.href = tout.fichier;
      a.hidden = false;
    }
    addEventListener("resize", echelle);
  }
  await rendre();
})();
