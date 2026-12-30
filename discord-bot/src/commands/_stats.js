"use strict";
/* Éléments communs aux commandes statistiques */
const config = require("../config");
const data = require("../data");

const optCompagnie = (o, nom = "compagnie", desc = "Limiter à une compagnie") => {
  o.setName(nom).setDescription(desc);
  for (const c of config.compagnies) o.addChoices({ name: c.nom, value: c.id });
  return o;
};
const optGare = (o, nom, desc) => o.setName(nom).setDescription(desc).setRequired(true).setAutocomplete(true);
async function autoGare(i) {
  const d = data.instantane();
  const q = i.options.getFocused().toLowerCase();
  const noms = data.nomsDeGares(d).filter((n) => n.toLowerCase().includes(q) || data.trouverGare(d, q) === n);
  await i.respond(noms.slice(0, 25).map((n) => ({ name: n, value: n })));
}
const barre = (n, max, larg = 18) => "█".repeat(max ? Math.max(n ? 1 : 0, Math.round((n / max) * larg)) : 0);
const jour = (t) => (t >= 1440 ? " (+1 j)" : "");

module.exports = { optCompagnie, optGare, autoGare, barre, jour };
