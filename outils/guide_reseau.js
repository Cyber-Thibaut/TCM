#!/usr/bin/env node
/* Guide du réseau TCM en PDF : page de garde, sommaire cliquable, calendrier du réseau, puis toutes les fiches horaires
   (une par ligne, rangées par famille de lignes), avec signets (plan du PDF) et métadonnées.

   Les pages d'ouverture sont dessinées par Chromium (même charte que le site : Citroën Type, bleu TCM) ; les fiches sont
   celles de pdf/tcm/<ligne>.pdf, déjà vectorielles. Elles doivent donc exister : lancer d'abord « npm run fiches -- tcm ».

     npm run guide                         édition du jour
     npm run guide -- --edition 2027-01-04 édition datée (rentrée du 4 janvier)

   Sortie : pdf/tcm/guide-du-reseau.pdf, déclaré dans data/fiches_pdf.json (clé « guide »).
   Prérequis : npm install, puis npx playwright install chromium (ou CHROMIUM_PATH=/chemin/vers/chrome). */
"use strict";
const fs = require("fs");
const path = require("path");

const RACINE = path.resolve(__dirname, "..");
const HOTE = "http://guide.local";
const SORTIE = path.join(RACINE, "pdf", "tcm", "guide-du-reseau.pdf");
const INDEX = path.join(RACINE, "data", "fiches_pdf.json");
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dateLongue = (iso) => {
  const [a, m, j] = iso.slice(0, 10).split("-").map(Number);
  return `${j === 1 ? "1er" : j} ${MOIS[m - 1]} ${a}`;
};
const lireJson = (f, defaut) => {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch (e) {
    return defaut;
  }
};
const fichierLigne = (id) => String(id).replace(/[^A-Za-z0-9_-]+/g, "_") + ".pdf";
const couleurTexte = (hex) => {
  const h = String(hex || "#000").replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.299 * r + 0.587 * g + 0.114 * b > 0.6 ? "#0B1530" : "#FFFFFF";
};

function chargerOutils() {
  const sortie = {};
  for (const nom of ["playwright", "playwright-core"]) {
    try {
      sortie.chromium = require(nom).chromium;
      break;
    } catch (e) {}
  }
  try {
    sortie.PDFLib = require("pdf-lib");
  } catch (e) {}
  if (!sortie.chromium || !sortie.PDFLib) {
    console.error("Il faut playwright et pdf-lib. Une seule fois : npm install, puis npx playwright install chromium");
    process.exit(1);
  }
  return sortie;
}

/* ------------------------------------------------------------------ pages d'ouverture */
const CSS = `
@font-face{font-family:"Citroen Type";font-weight:400;src:url(/assets/fonts/CitroenType-Regular.woff2) format("woff2")}
@font-face{font-family:"Citroen Type";font-weight:700;src:url(/assets/fonts/CitroenType-Bold.woff2) format("woff2")}
@font-face{font-family:"Citroen Type";font-weight:900;src:url(/assets/fonts/CitroenType-Black.woff2) format("woff2")}
@page{size:210mm 297mm;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html,body{font-family:"Citroen Type",Arial,sans-serif;color:#0B1530;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.feuille{position:relative;width:210mm;height:297mm;overflow:hidden;break-after:page;background:#fff}
.feuille:last-child{break-after:auto}
.garde{background:#0A1A4F;color:#fff}
.garde .fond{position:absolute;inset:0}
.garde .logo{position:absolute;left:22mm;top:22mm;width:30mm}
.garde .marque{position:absolute;left:58mm;top:27mm;font-size:8pt;font-weight:700;letter-spacing:.28em;text-transform:uppercase;line-height:1.6}
.garde .bloc{position:absolute;left:22mm;right:22mm;top:112mm}
.garde .sur{font-size:9.5pt;font-weight:700;letter-spacing:.3em;text-transform:uppercase;color:#10B4FF}
.garde h1{margin-top:6mm;font-size:54pt;line-height:.92;font-weight:900;text-transform:uppercase;letter-spacing:-.02em}
.garde .sous{margin-top:8mm;font-size:13pt;line-height:1.4;max-width:130mm;color:#C9D4F5}
.garde .chiffres{position:absolute;left:22mm;right:22mm;bottom:80mm;display:flex;gap:12mm}
.garde .chiffres b{display:block;font-size:30pt;font-weight:900;line-height:1}
.garde .chiffres span{display:block;margin-top:2mm;font-size:7pt;font-weight:700;letter-spacing:.22em;text-transform:uppercase;color:#8EA2E6}
.garde .pastilles{position:absolute;left:22mm;right:22mm;bottom:34mm;display:flex;flex-wrap:wrap;gap:1.6mm}
.garde .pastilles i{display:inline-block;min-width:7.4mm;height:7.4mm;padding:0 1.6mm;border-radius:1.4mm;font:900 7pt/7.4mm "Citroen Type",Arial,sans-serif;font-style:normal;text-align:center}
.garde .edition{position:absolute;left:22mm;right:22mm;bottom:15mm;display:flex;justify-content:space-between;font-size:7.5pt;letter-spacing:.14em;text-transform:uppercase;color:#8EA2E6;font-weight:700}
.page .tete{height:30mm;background:#0A1A4F;color:#fff;padding:0 16mm;display:flex;align-items:center;justify-content:space-between;border-bottom:1.6mm solid #204BFE}
.page .tete h2{font-size:21pt;font-weight:900;text-transform:uppercase;letter-spacing:-.01em;line-height:1}
.page .tete small{display:block;margin-bottom:2mm;font-size:7.5pt;font-weight:700;letter-spacing:.26em;color:#10B4FF}
.page .tete img{width:15mm}
.page .corps{position:absolute;left:16mm;right:16mm;top:38mm;bottom:20mm}
.page .pied{position:absolute;left:16mm;right:16mm;bottom:8mm;display:flex;justify-content:space-between;font-size:6.8pt;letter-spacing:.14em;text-transform:uppercase;color:#6B7691;font-weight:700;border-top:.3mm solid #E3E8F2;padding-top:2.4mm}
.fam{display:flex;align-items:center;gap:3mm;margin:0 0 2mm;padding-bottom:1.6mm;border-bottom:.5mm solid var(--c)}
.fam:not(:first-child){margin-top:5.5mm}
.fam i{width:3mm;height:7mm;background:var(--c);border-radius:.8mm}
.fam b{font-size:11.5pt;font-weight:900;text-transform:uppercase;letter-spacing:.01em}
.fam span{font-size:7.6pt;color:#4C5878;margin-left:auto}
.lg{position:relative;display:flex;align-items:center;gap:3.2mm;height:7.4mm;font-size:8.4pt}
.lg:nth-child(even){background:#F4F6FB}
.lg img{width:5.6mm;height:5.6mm;object-fit:contain;margin-left:1mm}
.lg .nom{width:30mm;font-weight:700;white-space:nowrap}
.lg .trajet{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#2B3555}
.lg .etat{font-size:6.6pt;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#204BFE;white-space:nowrap}
.lg .num{width:9mm;text-align:right;font-weight:900;padding-right:1.4mm;color:#204BFE}
.etape{display:grid;grid-template-columns:34mm 1fr;gap:6mm;padding:5mm 0;border-bottom:.3mm solid #E3E8F2}
.etape .d{font-size:10.5pt;font-weight:900;color:#204BFE;text-transform:uppercase;letter-spacing:.02em}
.etape h3{font-size:12pt;font-weight:900;margin-bottom:1.6mm}
.etape p{font-size:9.2pt;line-height:1.45;color:#2B3555}
.notes{margin-top:7mm;font-size:8pt;line-height:1.5;color:#4C5878}
`;

function pagesOuverture({ R, familles, pagesFiches, edition, debut, signets }) {
  const nbLignes = familles.reduce((n, f) => n + f.lignes.length, 0);
  const cap = 33; /* unités par page de sommaire : une ligne = 1, un titre de famille = 1,9 */
  const sommaire = [[]];
  let u = 0;
  for (const f of familles) {
    if (u + 1.9 + 2 > cap) {
      sommaire.push([]);
      u = 0;
    }
    sommaire[sommaire.length - 1].push({ titre: f });
    u += 1.9;
    for (const l of f.lignes) {
      if (u + 1 > cap) {
        sommaire.push([{ suite: f }]);
        u = 1.9;
      }
      sommaire[sommaire.length - 1].push({ ligne: l });
      u += 1;
    }
  }
  const totalFront = 1 + sommaire.length + 1;
  const logo = "/img/TCM-blanc.svg";
  const tete = (sur, titre) => `<div class="tete"><div><small>${esc(sur)}</small><h2>${esc(titre)}</h2></div><img src="${logo}" alt=""></div>`;
  const pied = (n) => `<div class="pied"><span>Transport Clermont Métropole · Guide du réseau</span><span>Édition du ${esc(dateLongue(edition))} · page ${n}/${debut.total}</span></div>`;
  const garde = `<section class="feuille garde" data-p="0">
    <svg class="fond" viewBox="0 0 210 297" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="g" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#0096DE"/><stop offset=".55" stop-color="#1071EE"/><stop offset="1" stop-color="#204BFE"/></linearGradient></defs>
      <polygon points="0,297 210,205 210,297" fill="url(#g)" opacity=".9"/><polygon points="0,297 210,236 210,297" fill="#0A1A4F" opacity=".55"/>
      <polygon points="150,0 210,0 210,60" fill="#204BFE" opacity=".55"/><polygon points="176,0 210,0 210,34" fill="#10B4FF" opacity=".7"/>
    </svg>
    <img class="logo" src="${logo}" alt="">
    <div class="marque">Transport<br>Clermont<br>Métropole</div>
    <div class="bloc"><div class="sur">Édition du ${esc(dateLongue(edition))}</div><h1>Guide<br>du réseau</h1>
      <p class="sous">Toutes les lignes, avec leur fiche horaire : arrêts, temps de parcours et fréquences, dans les deux sens.${R.mise_en_service ? ` Nouveau réseau en service depuis le ${esc(dateLongue(R.mise_en_service))}.` : ""}</p></div>
    <div class="chiffres"><div><b>${nbLignes}</b><span>lignes</span></div>${R.chiffres && R.chiffres.tram ? `<div><b>${R.chiffres.tram}</b><span>lignes de tram</span></div>` : ""}${R.chiffres && R.chiffres.electriques ? `<div><b>${R.chiffres.electriques}</b><span>lignes électriques</span></div>` : ""}<div><b>${familles.length}</b><span>familles de lignes</span></div></div>
    <div class="pastilles">${familles.flatMap((f) => f.lignes).map((l) => `<i style="background:${esc(l.couleur)};color:${couleurTexte(l.couleur)}">${esc(l.code)}</i>`).join("")}</div>
    <div class="edition"><span>tcm-mobilite.vercel.app</span><span>${totalFront + pagesFiches} pages</span></div>
  </section>`;
  const feuillesSomm = sommaire
    .map((items, i) => {
      const lignes = items
        .map((it) => {
          if (it.titre || it.suite) {
            const f = it.titre || it.suite;
            return `<div class="fam" style="--c:${esc(f.couleur)}"><i></i><b>${esc(f.nom)}${it.suite ? " (suite)" : ""}</b>${it.titre ? `<span>${esc(f.accroche || "")}</span>` : ""}</div>`;
          }
          const l = it.ligne;
          const etat = l.statut && l.statut.etat === "ouverture" ? `<span class="etat">ouverture le ${esc(dateLongue(l.statut.date))}</span>` : "";
          return `<div class="lg" data-ligne="${esc(l.id)}"><img src="${esc(l.logo || "")}" alt=""><span class="nom">${esc(l.nom)}</span><span class="trajet">${esc(l.depart)} ↔ ${esc(l.terminus)}</span>${etat}<span class="num">${signets[l.id]}</span></div>`;
        })
        .join("");
      return `<section class="feuille page" data-p="${1 + i}">${tete(i ? "Sommaire (suite)" : "Sommaire", "Les lignes du réseau")}<div class="corps">${lignes}</div>${pied(2 + i)}</section>`;
    })
    .join("");
  const etapes = (R.etapes || [])
    .map((e) => `<div class="etape"><div class="d">${esc(dateLongue(e.date))}</div><div><h3>${esc(e.titre)}</h3><p>${esc(e.texte)}</p></div></div>`)
    .join("");
  const calendrier = `<section class="feuille page" data-p="${1 + sommaire.length}">${tete("Le réseau évolue", "Calendrier")}<div class="corps">${etapes}<p class="notes">Les fiches horaires qui suivent indiquent l'intervalle moyen entre deux passages selon la période de l'année (scolaire ou vacances), le jour et l'heure. Pour préparer un trajet précis, l'itinéraire est calculé sur le site TCM.</p></div>${pied(totalFront)}</section>`;
  return { html: `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Guide du réseau TCM</title><style>${CSS}</style></head><body>${garde}${feuillesSomm}${calendrier}</body></html>`, totalFront };
}

/* ------------------------------------------------------------------ assemblage */
async function main() {
  const args = process.argv.slice(2);
  const i = args.indexOf("--edition");
  const edition = i >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(args[i + 1] || "") ? args[i + 1] : new Date().toISOString().slice(0, 10);
  const { chromium, PDFLib } = chargerOutils();
  const R = lireJson(path.join(RACINE, "data", "reseau.json"), null);
  if (!R) throw new Error("data/reseau.json introuvable");
  const familles = R.familles
    .map((f) => ({ ...f, lignes: f.lignes.map((id) => R.lignes[id]).filter(Boolean) }))
    .filter((f) => f.lignes.length);
  const fiches = [];
  for (const f of familles) for (const l of f.lignes) {
    const fichier = path.join(RACINE, "pdf", "tcm", fichierLigne(l.id));
    if (!fs.existsSync(fichier)) throw new Error(`${path.relative(RACINE, fichier)} manque : lancer d'abord « npm run fiches -- tcm »`);
    const src = await PDFLib.PDFDocument.load(fs.readFileSync(fichier));
    fiches.push({ famille: f, ligne: l, src, n: src.getPageCount() });
  }
  const pagesFiches = fiches.reduce((n, x) => n + x.n, 0);

  const navigateur = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const servir = (html) => async (route) => {
      const url = route.request().url();
      if (!url.startsWith(HOTE)) return route.abort();
      let p = decodeURIComponent(new URL(url).pathname);
      if (p === "/guide.html") return route.fulfill({ status: 200, body: html, headers: { "content-type": TYPES[".html"] } });
      const f = path.join(RACINE, p);
      if (!f.startsWith(RACINE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { "content-type": TYPES[path.extname(f).toLowerCase()] || "application/octet-stream" } });
    };
    /* deux passes : le nombre de pages d'ouverture fixe les numéros du sommaire, qui ne changent pas leur nombre */
    let total = 4, rendu = null;
    for (let passe = 0; passe < 3; passe++) {
      const signets = {};
      let page = total; /* pages d'ouverture : les fiches commencent à la suivante */
      for (const x of fiches) {
        signets[x.ligne.id] = page + 1;
        page += x.n;
      }
      const { html, totalFront } = pagesOuverture({ R, familles: familles.map((f) => ({ ...f })), pagesFiches, edition, debut: { total: totalFront0(total, pagesFiches) }, signets });
      if (totalFront !== total) {
        total = totalFront;
        continue;
      }
      const onglet = await navigateur.newPage({ viewport: { width: 794, height: 1123 } });
      await onglet.route("**/*", servir(html));
      await onglet.goto(HOTE + "/guide.html", { waitUntil: "load" });
      await onglet.evaluate(() => document.fonts.ready);
      await onglet.evaluate(() => Promise.all([...document.images].map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; })))));
      const debord = await onglet.evaluate(() => [...document.querySelectorAll(".feuille")].map((f, i) => [i + 1, f.scrollHeight - f.clientHeight]).filter(([, h]) => h > 1));
      if (debord.length) throw new Error(`Les pages d'ouverture débordent (page ${debord.map((d) => d[0]).join(", ")})`);
      const zones = await onglet.evaluate(() =>
        [...document.querySelectorAll(".lg")].map((e) => {
          const f = e.closest(".feuille"), a = e.getBoundingClientRect(), b = f.getBoundingClientRect();
          return { id: e.dataset.ligne, p: +f.dataset.p, x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height };
        })
      );
      const buf = await onglet.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true });
      await onglet.close();
      rendu = { buf, zones };
      break;
    }
    if (!rendu) throw new Error("Le nombre de pages d'ouverture ne se stabilise pas");

    const doc = await PDFLib.PDFDocument.create();
    const ouverture = await PDFLib.PDFDocument.load(rendu.buf);
    const nbOuv = ouverture.getPageCount();
    for (const p of await doc.copyPages(ouverture, ouverture.getPageIndices())) doc.addPage(p);
    const debutFiche = {};
    for (const x of fiches) {
      debutFiche[x.ligne.id] = doc.getPageCount();
      for (const p of await doc.copyPages(x.src, x.src.getPageIndices())) doc.addPage(p);
    }
    const { PDFName, PDFString, PDFHexString, PDFNumber } = PDFLib;
    const ctx = doc.context, pages = doc.getPages();
    /* liens cliquables du sommaire (px CSS -> points : 0,75) */
    for (const z of rendu.zones) {
      const cible = pages[debutFiche[z.id]];
      const hp = pages[z.p].getHeight();
      const lien = ctx.obj({
        Type: "Annot", Subtype: "Link", Border: [0, 0, 0],
        Rect: [z.x * 0.75, hp - (z.y + z.h) * 0.75, (z.x + z.w) * 0.75, hp - z.y * 0.75],
        Dest: [cible.ref, PDFName.of("Fit")],
      });
      pages[z.p].node.addAnnot(ctx.register(lien));
    }
    dedoublonner(doc, PDFLib);
    /* signets : Garde, Sommaire, Calendrier, puis famille > ligne */
    const noeuds = [];
    const feuille = (titre, ref) => ({ titre, ref, enfants: [] });
    noeuds.push(feuille("Page de garde", pages[0].ref), feuille("Sommaire", pages[1].ref), feuille("Calendrier du réseau", pages[nbOuv - 1].ref));
    for (const f of familles) {
      const n = feuille(f.nom, pages[debutFiche[f.lignes[0].id]].ref);
      for (const l of f.lignes) n.enfants.push(feuille(`${l.nom} · ${l.depart} – ${l.terminus}`, pages[debutFiche[l.id]].ref));
      noeuds.push(n);
    }
    const construire = (liste, parent) => {
      const refs = liste.map(() => ctx.nextRef());
      liste.forEach((n, k) => {
        const d = { Title: PDFHexString.fromText(n.titre), Parent: parent, Dest: [n.ref, PDFName.of("Fit")] };
        if (k) d.Prev = refs[k - 1];
        if (k < liste.length - 1) d.Next = refs[k + 1];
        if (n.enfants.length) {
          const sous = construire(n.enfants, refs[k]);
          d.First = sous[0]; d.Last = sous[sous.length - 1]; d.Count = PDFNumber.of(-n.enfants.length);
        }
        ctx.assign(refs[k], ctx.obj(d));
      });
      return refs;
    };
    const racine = ctx.nextRef();
    const top = construire(noeuds, racine);
    ctx.assign(racine, ctx.obj({ Type: "Outlines", First: top[0], Last: top[top.length - 1], Count: noeuds.length }));
    doc.catalog.set(PDFName.of("Outlines"), racine);
    doc.catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));
    doc.setTitle(`Guide du réseau TCM — édition du ${dateLongue(edition)}`);
    doc.setAuthor("Transport Clermont Métropole");
    doc.setSubject("Toutes les lignes du réseau et leurs fiches horaires");
    doc.setKeywords(["TCM", "Clermont-Ferrand", "horaires", "guide du réseau"]);
    doc.setCreator("outils/guide_reseau.js");
    doc.setProducer("TCM");
    doc.setLanguage("fr-FR");
    fs.mkdirSync(path.dirname(SORTIE), { recursive: true });
    fs.writeFileSync(SORTIE, await doc.save());
    const octets = fs.statSync(SORTIE).size;
    const index = lireJson(INDEX, {});
    index.guide = { fichier: "/pdf/tcm/guide-du-reseau.pdf", octets, pages: doc.getPageCount(), edition, genere: new Date().toISOString() };
    fs.writeFileSync(INDEX, JSON.stringify(index, null, 2) + "\n");
    console.log(`Guide du réseau : ${doc.getPageCount()} pages (${nbOuv} d'ouverture + ${pagesFiches} de fiches), ${(octets / 1048576).toFixed(1)} Mo`);
  } finally {
    await navigateur.close();
  }
}
/* Les logos de ligne et les pictogrammes reviennent d'une fiche à l'autre : chaque fiche les embarque à nouveau, ce qui
   donne 27 Mo d'images pour 2 Mo d'images distinctes. On garde un seul exemplaire de chaque flux identique : images, masques, profils de couleur, polices (sans perte).
   Les profils de couleur et les masques passent en premier (passes successives), car l'image qui les référence ne devient identique qu'ensuite. */
function dedoublonner(doc, PDFLib) {
  const { PDFRef, PDFDict, PDFArray, PDFName, PDFRawStream, PDFStream } = PDFLib;
  const ctx = doc.context;
  const signature = (obj) => {
    const dict = obj.dict;
    const cles = [...dict.keys()].map((k) => k.asString()).sort();
    return cles.map((k) => k + "=" + String(dict.get(PDFName.of(k.slice(1)))) ).join("|") + "#" + Buffer.from(obj.contents).toString("latin1");
  };
  const remplacer = (n, table) => {
    const parcours = (v) => {
      if (v instanceof PDFDict) {
        for (const [k, w] of v.entries()) {
          if (w instanceof PDFRef) {
            const c = table.get(w.tag);
            if (c) v.set(k, c);
          } else parcours(w);
        }
      } else if (v instanceof PDFArray) {
        for (let i = 0; i < v.size(); i++) {
          const w = v.get(i);
          if (w instanceof PDFRef) {
            const c = table.get(w.tag);
            if (c) v.set(i, c);
          } else parcours(w);
        }
      } else if (v instanceof PDFStream) parcours(v.dict);
    };
    for (const [, obj] of ctx.enumerateIndirectObjects()) parcours(obj);
    parcours(doc.catalog);
  };
  let supprimes = 0;
  for (let passe = 0; passe < 8; passe++) {
    const vus = new Map(), table = new Map();
    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFRawStream)) continue;
      const sig = signature(obj);
      if (vus.has(sig)) table.set(ref.tag, vus.get(sig));
      else vus.set(sig, ref);
    }
    if (!table.size) break;
    remplacer(null, table);
    for (const [ref] of [...ctx.enumerateIndirectObjects()]) if (table.has(ref.tag)) ctx.delete(ref);
    supprimes += table.size;
  }
  console.log(`  ${supprimes} flux en double retirés`);
}

const totalFront0 = (front, pagesFiches) => front + pagesFiches;

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
