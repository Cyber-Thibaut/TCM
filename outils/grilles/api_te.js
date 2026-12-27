"use strict";
/* Client de l'API Train Empire (https://train-empire.com/api/doc/, v1.2.4).
   La clé vient de la variable d'environnement TE_API_KEY : jamais écrite dans un fichier ni dans le dépôt.
   Endpoints utilisés : getCompanyEngines (engins et quantités), getTrajects (circulations en cours :
   rames et numéros déjà pris), getCompanyStations (gares desservies), getCompanyDestinations. */
const { net, nomRame } = require("../../api/arverne.js");

const BASE = "https://train-empire.com/api/";

async function appeler(script, params, { cle, fetchFn = fetch } = {}) {
  if (!cle) throw new Error("TE_API_KEY absente");
  const u = new URL(script + ".php", BASE);
  u.searchParams.set("auth", cle);
  for (const [k, v] of Object.entries(params || {})) u.searchParams.set(k, v);
  const r = await fetchFn(u, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`Train Empire ${script} : HTTP ${r.status}`);
  const txt = await r.text();
  try {
    return JSON.parse(txt);
  } catch (e) {
    throw new Error(`Train Empire ${script} : réponse illisible`);
  }
}

/* Contexte de la compagnie : engins possédés, rames et numéros déjà utilisés, gares desservies.
   Chaque appel qui échoue est noté dans `erreurs` sans arrêter les autres. */
async function contexte(opts) {
  const ctx = { actif: false, engins: [], trajets: [], gares: [], erreurs: [] };
  if (!opts.cle) return ctx;
  ctx.actif = true;
  const essai = async (nom, f) => {
    try { return await f(); } catch (e) { ctx.erreurs.push(`${nom} : ${e.message}`); return null; }
  };
  const [engins, trajets, gares] = await Promise.all([
    essai("getCompanyEngines", () => appeler("getCompanyEngines", { noPic: 1 }, opts)),
    essai("getTrajects", () => appeler("getTrajects", { limit: 1000 }, opts)),
    essai("getCompanyStations", () => appeler("getCompanyStations", {}, opts)),
  ]);
  if (Array.isArray(engins)) ctx.engins = engins.map((e) => ({ id: +e.id, nom: net(e.name), quant: +e.quant || 0 }));
  if (Array.isArray(trajets))
    ctx.trajets = trajets.map((t) => ({ nom: net(t.name), type: t.type || "v", de: net(t.from), vers: net(t.to), depart: t.departure, arrivee: t.arrival, rame: nomRame(t.trainset), jour: +t.day || 0 }));
  if (gares && typeof gares === "object")
    for (const [pays, l] of Object.entries(gares)) for (const g of l || []) ctx.gares.push({ id: +g.id, nom: net(g.name), pays });
  return ctx;
}

async function destinations(idGare, opts) {
  const r = await appeler("getCompanyDestinations", { from: idGare }, opts);
  const out = [];
  for (const [pays, l] of Object.entries(r || {})) for (const g of l || []) out.push({ id: +g.id, nom: net(g.name), pays });
  return out;
}

module.exports = { appeler, contexte, destinations };
