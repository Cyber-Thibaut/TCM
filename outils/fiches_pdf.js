#!/usr/bin/env node
/* Fiches horaires PDF (A4, vectorielles) — TCM (bus, tram) et Arverne (trains).

   Les fiches sont dessinées par les pages du site elles-mêmes (fiche-horaire.html pour TCM,
   arverne-fiches.html pour Arverne) en mode « impression » ; ce script les ouvre dans Chromium
   sans serveur (les fichiers du dépôt sont servis directement) et les enregistre en PDF :
   texte, filets et logos restent vectoriels, polices embarquées.

     npm run fiches                 toutes les fiches
     npm run fiches -- tcm          seulement TCM          (ou : tcm A B 10)
     npm run fiches -- arverne      seulement Arverne      (ou : arverne 1 4)

   Sorties : pdf/tcm/<ligne>.pdf, pdf/arverne/axe-<n>.pdf, pdf/arverne/arverne-toutes-les-fiches.pdf
   et data/fiches_pdf.json (liste lue par les pages pour afficher les liens de téléchargement).

   Prérequis, une fois : npm install, puis npx playwright install chromium
   (ou CHROMIUM_PATH=/chemin/vers/chrome pour utiliser un Chromium déjà installé)
   À relancer quand data/reseau.json, data/plans_n6.json ou data/arverne/grille.json changent. */
"use strict";
const fs = require("fs");
const path = require("path");

const RACINE = path.resolve(__dirname, "..");
const HOTE = "http://fiches.local";
const SORTIE_TCM = path.join(RACINE, "pdf", "tcm");
const SORTIE_ARV = path.join(RACINE, "pdf", "arverne");
const INDEX = path.join(RACINE, "data", "fiches_pdf.json");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".csv": "text/csv; charset=utf-8",
};

function chargerPlaywright() {
  for (const nom of ["playwright", "playwright-core"]) {
    try {
      return require(nom);
    } catch (e) {}
  }
  console.error("Playwright est introuvable. Une seule fois : npm install, puis npx playwright install chromium");
  process.exit(1);
}

async function servir(route) {
  const url = route.request().url();
  if (url.startsWith(HOTE)) {
    let p = decodeURIComponent(new URL(url).pathname);
    if (p.endsWith("/")) p += "index.html";
    const f = path.join(RACINE, p);
    if (!f.startsWith(RACINE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { "content-type": TYPES[path.extname(f).toLowerCase()] || "application/octet-stream" } });
  }
  /* tout ce qui n'est pas dans le dépôt est coupé (feuille Google, polices distantes) : les PDF ne dépendent que des fichiers versionnés */
  return route.abort();
}

async function imprimer(navigateur, chemin, fichier) {
  const page = await navigateur.newPage({ viewport: { width: 1200, height: 1600 } });
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.route("**/*", servir);
  await page.goto(HOTE + chemin, { waitUntil: "load" });
  try {
    await page.waitForFunction(() => document.documentElement.dataset.fichesPretes === "1", null, { timeout: 30000 });
  } catch (e) {
    throw new Error(`${chemin} : la fiche ne s'est pas dessinée${erreurs.length ? " (" + erreurs.join(" ; ") + ")" : ""}`);
  }
  await page.evaluate(() => document.fonts.ready);
  const manquantes = await page.evaluate(() =>
    ["800 12px Archivo", "400 12px 'Citroen Type'", "900 12px 'Citroen Type'"].filter((f) => document.fonts.check(f) === false)
  );
  if (manquantes.length) console.warn(`  ! polices non chargées : ${manquantes.join(", ")}`);
  const debord = await page.evaluate(() => [...document.querySelectorAll("[data-feuille]")].map((f, i) => [i + 1, f.scrollHeight - f.clientHeight, f.scrollWidth - f.clientWidth]).filter(([, h, w]) => h > 1 || w > 1));
  if (debord.length) throw new Error(`${chemin} : la feuille ${debord.map((d) => d[0]).join(", ")} déborde de la page A4 (${debord.map((d) => `${d[1]} px en hauteur, ${d[2]} px en largeur`).join(" ; ")})`);
  const chevauche = await page.evaluate(() =>
    [...document.querySelectorAll("[data-feuille]")]
      .map((f, i) => {
        const t = f.querySelector("table, .fh-thermo, .fh-pied");
        const p = f.querySelector(".fa-pied");
        return t && p && t.getBoundingClientRect().bottom > p.getBoundingClientRect().top + 1 ? i + 1 : 0;
      })
      .filter(Boolean)
  );
  if (chevauche.length) throw new Error(`${chemin} : le tableau chevauche le pied de page (feuille ${chevauche.join(", ")})`);
  const titre = await page.title();
  fs.mkdirSync(path.dirname(fichier), { recursive: true });
  await page.pdf({ path: fichier, preferCSSPageSize: true, printBackground: true, displayHeaderFooter: false, tagged: true, outline: false });
  await page.close();
  await corrigerMetadonnees(fichier, titre);
  return fs.statSync(fichier).size;
}

/* titre et auteur du PDF (Chromium met le <title> ; on fixe l'auteur et le producteur) */
async function corrigerMetadonnees(fichier, titre) {
  let PDFLib = null;
  try {
    PDFLib = require("pdf-lib");
  } catch (e) {
    return;
  }
  const doc = await PDFLib.PDFDocument.load(fs.readFileSync(fichier));
  doc.setTitle(titre);
  doc.setAuthor("Transport Clermont Métropole");
  doc.setCreator("outils/fiches_pdf.js");
  doc.setLanguage("fr-FR");
  fs.writeFileSync(fichier, await doc.save());
}

async function fusionner(fichiers, sortie, titre) {
  let PDFLib = null;
  try {
    PDFLib = require("pdf-lib");
  } catch (e) {
    console.warn("  (pdf-lib absent : pas de recueil Arverne en un seul fichier)");
    return null;
  }
  const doc = await PDFLib.PDFDocument.create();
  for (const f of fichiers) {
    const src = await PDFLib.PDFDocument.load(fs.readFileSync(f));
    for (const p of await doc.copyPages(src, src.getPageIndices())) doc.addPage(p);
  }
  doc.setTitle(titre);
  doc.setAuthor("Transport Clermont Métropole");
  doc.setCreator("outils/fiches_pdf.js");
  doc.setLanguage("fr-FR");
  fs.writeFileSync(sortie, await doc.save());
  return fs.statSync(sortie).size;
}

const lireJson = (f, defaut) => {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch (e) {
    return defaut;
  }
};
const fichierLigne = (id) => String(id).replace(/[^A-Za-z0-9_-]+/g, "_") + ".pdf";

(async () => {
  const args = process.argv.slice(2);
  const quoi = ["tcm", "arverne"].includes(args[0]) ? args.shift() : "tout";
  const choix = new Set(args);
  const { chromium } = chargerPlaywright();
  const navigateur = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const index = lireJson(INDEX, {});
  index._doc = "Fiches horaires PDF générées par outils/fiches_pdf.js (npm run fiches). Ne pas modifier à la main.";
  index.tcm = index.tcm || {};
  index.arverne = index.arverne || {};
  const maintenant = new Date().toISOString();
  let ok = 0;

  try {
    if (quoi !== "arverne") {
      const R = lireJson(path.join(RACINE, "data", "reseau.json"), { lignes: {} });
      const ids = Object.keys(R.lignes).filter((id) => !choix.size || choix.has(id));
      console.log(`TCM : ${ids.length} fiche(s)`);
      if (!choix.size) {
        for (const f of fs.existsSync(SORTIE_TCM) ? fs.readdirSync(SORTIE_TCM) : []) if (f.endsWith(".pdf")) fs.unlinkSync(path.join(SORTIE_TCM, f));
        index.tcm = {};
      }
      for (const id of ids) {
        const nom = fichierLigne(id);
        const octets = await imprimer(navigateur, `/fiche-horaire.html?l=${encodeURIComponent(id)}&impression=1`, path.join(SORTIE_TCM, nom));
        index.tcm[id] = { fichier: "/pdf/tcm/" + nom, octets, genere: maintenant };
        console.log(`  ${id.padEnd(5)} ${nom.padEnd(12)} ${(octets / 1024).toFixed(0)} Ko`);
        ok++;
      }
    }

    if (quoi !== "tcm") {
      const G = lireJson(path.join(RACINE, "data", "arverne", "grille.json"), { circulations: [] });
      const axes = [...new Set(G.circulations.map((c) => c.axe).filter((a) => a != null))]
        .sort((a, b) => a - b)
        .filter((a) => !choix.size || choix.has(String(a)));
      console.log(`Arverne : ${axes.length} fiche(s)`);
      const faits = [];
      for (const axe of axes) {
        const nom = `axe-${axe}.pdf`;
        const f = path.join(SORTIE_ARV, nom);
        const octets = await imprimer(navigateur, `/arverne-fiches.html?axe=${axe}&impression=1`, f);
        index.arverne[axe] = { fichier: "/pdf/arverne/" + nom, octets, genere: maintenant };
        faits.push(f);
        console.log(`  axe ${axe}  ${nom.padEnd(12)} ${(octets / 1024).toFixed(0)} Ko`);
        ok++;
      }
      if (!choix.size && faits.length) {
        const octets = await fusionner(faits, path.join(SORTIE_ARV, "arverne-toutes-les-fiches.pdf"), "Arverne — toutes les fiches horaires");
        if (octets) {
          index.arverne.tout = { fichier: "/pdf/arverne/arverne-toutes-les-fiches.pdf", octets, genere: maintenant };
          console.log(`  recueil      arverne-toutes-les-fiches.pdf ${(octets / 1024).toFixed(0)} Ko`);
        }
      }
    }
  } finally {
    await navigateur.close();
  }
  index.genere = maintenant;
  fs.writeFileSync(INDEX, JSON.stringify(index, null, 2) + "\n");
  console.log(`${ok} PDF écrits, index : data/fiches_pdf.json`);
})().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
