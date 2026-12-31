/* Relais de l'espace « La Cour des Miracles » (cour-des-miracles/). Mêmes variables COMPANY_n_* que api/reseau.js ;
   les clés restent sur le serveur.
   GET /api/cour                      → accueil : compagnies, gares, pôles, trains en route
   GET /api/cour?de=&vers=&…          → recherche de trajets (voir discord-bot/src/cour.js)
   GET /api/cour?gare=                → panneau départs/arrivées et destinations directes */
"use strict";

const config = require("../discord-bot/src/config");
const data = require("../discord-bot/src/data");
const cour = require("../discord-bot/src/cour");
const { maintenant } = require("../discord-bot/src/temps");

module.exports = async function handler(req, res) {
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("x-robots-tag", "noindex, nofollow");
  const repondre = (code, corps) => { res.statusCode = code; res.end(JSON.stringify(corps)); };
  if (!config.compagnies.length && !config.demo)
    return repondre(503, { erreur: "Aucune compagnie configurée : renseigner COMPANY_1_NAME et COMPANY_1_KEY dans les variables d'environnement Vercel." });
  try {
    const q = req.query || Object.fromEntries(new URL(req.url, "http://x").searchParams);
    const d = await data.charger();
    const t = maintenant();
    const out = q.de !== undefined || q.vers !== undefined ? cour.trajets(d, q, t)
      : q.gare !== undefined ? cour.gare(d, q, t)
      : cour.accueil(d, t);
    if (out.erreur) return repondre(400, out);
    res.setHeader("cache-control", "s-maxage=60, stale-while-revalidate=300");
    repondre(200, out);
  } catch (e) {
    console.error(e);
    repondre(502, { erreur: "Les horaires sont momentanément indisponibles." });
  }
};
