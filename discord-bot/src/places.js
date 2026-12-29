"use strict";
/* Voyageurs estimés d'un train sur une liaison = places de la rame × taux de remplissage.
   L'API Train Empire ne donne ni passagers ni places : data/places-materiel.json (à compléter) fait le lien nom de rame → places. */
let table = null;
function charger() {
  if (table) return table;
  try { table = require("../data/places-materiel.json"); } catch { table = { rames: {}, gammes: {}, defaut: 250 }; }
  return table;
}
const net = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
const tauxDe = (c) => {
  if (+process.env.TAUX_REMPLISSAGE) return Math.min(1.2, Math.max(0.1, +process.env.TAUX_REMPLISSAGE));
  const t = charger().taux || {};
  const nom = net(c && c.compagnie && c.compagnie.nom);
  for (const [cle, v] of Object.entries(t)) if (nom && nom.includes(net(cle))) return v;
  return 0.85;
};
const TAUX = () => (+process.env.TAUX_REMPLISSAGE ? tauxDe(null) : 0.85);

function places(c) {
  const t = charger();
  const m = net(c.materiel);
  if (m) for (const [cle, n] of Object.entries(t.rames || {})) if (m.includes(net(cle))) return n;
  return (t.gammes && t.gammes[c.gamme]) || t.defaut || 250;
}
const voyageurs = (c) => Math.round(places(c) * tauxDe(c));
module.exports = { places, voyageurs, TAUX, tauxDe };
