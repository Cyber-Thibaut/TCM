"use strict";
/* Un seul Chromium partagé (panneaux de gare et /spot). */
const { chromium } = require("playwright");
let navigateur = null;

async function ouvrir() {
  if (!navigateur || !navigateur.isConnected()) {
    navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  }
  return navigateur;
}

/* Rend un HTML (ou une URL) en PNG */
async function capture({ html, url, width, height, fullPage = false, attente = 0 }) {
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
}

async function fermer() {
  if (navigateur) await navigateur.close().catch(() => {});
  navigateur = null;
}

module.exports = { capture, fermer };
