"use strict";
require("dotenv").config();

const TE_BASE = "https://train-empire.com/api/";

function lireCompagnies() {
  const out = [];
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
      couleur: (process.env[`COMPANY_${i}_COLOR`] || "#888888").trim(),
    });
  }
  return out;
}

module.exports = {
  TE_BASE,
  token: process.env.DISCORD_TOKEN,
  clientId: process.env.DISCORD_CLIENT_ID,
  guildId: process.env.DISCORD_GUILD_ID || null,
  demo: process.env.DEMO === "1",
  cacheMs: (+process.env.CACHE_SECONDS || 120) * 1000,
  compagnies: lireCompagnies(),
  spot: {
    url: process.env.SPOT_URL || "https://mylines.fr/luca/spot",
    width: +process.env.SPOT_WIDTH || 1200,
    height: +process.env.SPOT_HEIGHT || 484,
  },
};
