"use strict";
/* dotenv est facultatif : sur Vercel (api/reseau.js) les variables viennent de l'environnement */
try { require("dotenv").config(); } catch { /* pas de fichier .env */ }

const TE_BASE = "https://train-empire.com/api/";

/* Couleurs par défaut, bien distinctes sur fond sombre : utilisées quand COMPANY_n_COLOR est absent,
   invalide ou déjà prise par une autre compagnie. */
const PALETTE = ["#C8461C", "#2E9BC4", "#7BB33A", "#E3B023", "#A56BD6", "#E0568F", "#35B8A8", "#E0813A"];
const HEX = /^#[0-9a-f]{6}$/i;

function lireCompagnies() {
  const out = [];
  const prises = new Set();
  for (let i = 1; i <= 8; i++) {
    const nom = (process.env[`COMPANY_${i}_NAME`] || "").trim();
    const cle = (process.env[`COMPANY_${i}_KEY`] || "").trim();
    const url = (process.env[`COMPANY_${i}_URL`] || "").trim();
    if (!nom || (!cle && !url)) continue;
    out.push({
      id: nom.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-"),
      nom,
      cle,
      url: url || null,
      couleur: choisirCouleur((process.env[`COMPANY_${i}_COLOR`] || "").trim(), prises, out.length),
    });
  }
  return out;
}

function choisirCouleur(voulue, prises, rang) {
  let c = HEX.test(voulue) && voulue.toLowerCase() !== "#888888" ? voulue.toLowerCase() : null;
  if (!c || prises.has(c)) c = PALETTE.find((p) => !prises.has(p.toLowerCase()) ) ;
  if (!c) c = PALETTE[rang % PALETTE.length];
  prises.add(c.toLowerCase());
  return c;
}

module.exports = {
  TE_BASE,
  token: process.env.DISCORD_TOKEN,
  clientId: process.env.DISCORD_CLIENT_ID,
  guildId: process.env.DISCORD_GUILD_ID || null,
  demo: process.env.DEMO === "1",
  cacheMs: (+process.env.CACHE_SECONDS || 120) * 1000,
  compagnies: lireCompagnies(),
  /* Accès local pour Jarvis (src/jarvis.js) */
  jarvis: {
    actif: process.env.JARVIS !== "0",
    port: +process.env.JARVIS_PORT || 7455,
    jeton: (process.env.JARVIS_TOKEN || "").trim() || null,
    guildId: (process.env.JARVIS_GUILD_ID || process.env.DISCORD_GUILD_ID || "").trim() || null,
  },
  spot: {
    url: process.env.SPOT_URL || "https://mylines.fr/luca/spot",
    width: +process.env.SPOT_WIDTH || 1200,
    height: +process.env.SPOT_HEIGHT || 484,
    /* /spot : page d'accueil de Train Empire (encadré « Trains en circulation »), lue directement */
    source: process.env.SPOT_SOURCE || "https://train-empire.com/fr/",
    cacheMs: (+process.env.SPOT_CACHE_SECONDS || 60) * 1000,
  },
};
