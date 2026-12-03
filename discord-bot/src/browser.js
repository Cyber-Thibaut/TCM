"use strict";
/* Un seul Chromium partagé (panneaux de gare et /spot).
   Il est refermé après INACTIF_MS sans capture, pour rendre la RAM au reste du Pi. */
const { chromium } = require("playwright");
const INACTIF_MS = (+process.env.CHROMIUM_IDLE_SECONDS || 300) * 1000;
let navigateur = null;
let enCours = 0;
let minuterie = null;

async function ouvrir() {
  if (!navigateur || !navigateur.isConnected()) {
    navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  }
  return navigateur;
}

function planifierFermeture() {
  clearTimeout(minuterie);
  minuterie = setTimeout(() => {
    if (enCours === 0) fermer();
  }, INACTIF_MS);
  minuterie.unref();
}

/* Rend un HTML (ou une URL) en PNG */
async function capture({ html, url, width, height, fullPage = false, attente = 0 }) {
  enCours++;
  clearTimeout(minuterie);
  try {
    const b = await ouvrir();
    const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
    try {
      const page = await ctx.newPage();
      if (url) await page.goto(url, { waitUntil: "networkidle", timeout: 30000 });
      else await page.setContent(html, { waitUntil: "load" });
      if (attente) await page.waitForTimeout(attente);
      return await page.screenshot({ type: "png", fullPage });
    } finally {
      await ctx.close();
    }
  } finally {
    enCours--;
    planifierFermeture();
  }
}

async function fermer() {
  clearTimeout(minuterie);
  const b = navigateur;
  navigateur = null;
  if (b) await b.close().catch(() => {});
}

module.exports = { capture, fermer };
