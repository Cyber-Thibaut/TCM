/* Relais « réseau multi-compagnies » : lit les compagnies du bot Discord (variables COMPANY_1_NAME / COMPANY_1_KEY …
   COMPANY_4_*, mêmes noms que discord-bot/.env.example) avec la logique du bot (discord-bot/src/data.js + te.js),
   et renvoie des circulations fusionnées avec les positions des gares. Les clés restent sur le serveur :
   elles ne figurent jamais dans la réponse.
   GET /api/reseau → { genere, minutes, compagnies:[{id,nom,couleur,ok,n}], circulations:[…] } (heures = minutes depuis minuit Paris du jour 0) */
"use strict";

const config = require("../discord-bot/src/config");
const data = require("../discord-bot/src/data");
const { maintenant } = require("../discord-bot/src/temps");

function compact(c) {
  let ref = null;
  const arrets = c.arrets.map((a) => {
    const xy = data.coordonnees(a.gare, ref);
    if (xy) ref = xy;
    return {
      g: a.gare,
      arr: a.arr,
      dep: a.dep,
      estime: a.estime || undefined,
      lat: xy ? xy[0] : null,
      lon: xy ? xy[1] : null,
      voie: data.voie(a.gare, c) || undefined,
    };
  });
  return {
    id: c.compagnie.id + ":" + c.id,
    cie: c.compagnie.id,
    numero: c.numero,
    gamme: c.gamme,
    service: c.service,
    materiel: c.materiel || null,
    retard: c.retard,
    en_circulation: !!c.en_circulation,
    jour: c.jour,
    arrets,
  };
}

module.exports = async function handler(req, res) {
  res.setHeader("content-type", "application/json; charset=utf-8");
  if (!config.compagnies.length) {
    res.statusCode = 503;
    return res.end(JSON.stringify({ erreur: "Aucune compagnie configurée : renseigner COMPANY_1_NAME et COMPANY_1_KEY (jusqu'à COMPANY_4_*) dans les variables d'environnement Vercel." }));
  }
  try {
    const d = await data.charger();
    const out = {
      genere: new Date(d.genere).toISOString(),
      minutes: maintenant(),
      compagnies: d.compagnies.map((c) => ({ id: c.id, nom: c.nom, couleur: c.couleur, ok: c.ok, n: c.n, perime: c.perime || undefined })),
      circulations: d.circulations.map(compact),
    };
    res.setHeader("cache-control", "s-maxage=60, stale-while-revalidate=300");
    res.end(JSON.stringify(out));
  } catch (e) {
    res.statusCode = 502;
    res.end(JSON.stringify({ erreur: String(e.message || e) }));
  }
};
