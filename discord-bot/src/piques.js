"use strict";
/* Petites piques aléatoires au-dessus de certaines réponses (data/piques.json, probabilité PIQUES_PROBA). */
const fs = require("fs");
const path = require("path");
const { cleGare } = require("./temps");

function lire(f) {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, "../data", f), "utf8")); } catch { return {}; }
}
/* data/piques.json (dépôt) + data/piques.local.json (local, ignoré par Git) : les listes s'additionnent ;
   "remplacer": true dans le fichier local ne garde que ses phrases. */
function charger() {
  const base = lire("piques.json"), loc = lire("piques.local.json");
  if (loc.remplacer) return loc;
  const pour = { ...(base.pour || {}) };
  for (const [k, l] of Object.entries(loc.pour || {})) pour[k] = [...(pour[k] || []), ...l];
  return { generales: [...(base.generales || []), ...(loc.generales || [])], pour };
}
const choisir = (l) => (Array.isArray(l) && l.length ? l[Math.floor(Math.random() * l.length)] : null);

/* → texte ou null. `proba` : 0..1 (défaut PIQUES_PROBA ou 0,1). Les piques ciblées ont deux fois plus de chances (60 % pour la personne visée). */
function pique(i, proba = process.env.PIQUES_PROBA === undefined || process.env.PIQUES_PROBA === "" ? 0.35 : +process.env.PIQUES_PROBA) {
  if (!(proba > 0)) return null;
  const d = charger();
  const noms = [i.user && i.user.id, i.user && i.user.username, i.user && i.user.globalName, i.member && i.member.displayName]
    .filter(Boolean).map((n) => cleGare(String(n)));
  const pour = Object.entries(d.pour || {}).find(([k]) => noms.includes(cleGare(k)));
  if (pour && Math.random() < Math.min(1, proba * 2)) return choisir(pour[1]);
  return Math.random() < proba ? choisir(d.generales) : null;
}

/* Commandes jamais remplacées par une pique seule (administration) */
const PROTEGEES = new Set(["direct"]);

/* Parfois (PIQUES_SEUL, 0,08 par défaut) le bot ne fait pas la commande et répond seulement par une pique.
   → texte ou null. */
function seule(i, proba = process.env.PIQUES_SEUL === undefined || process.env.PIQUES_SEUL === "" ? 0.08 : +process.env.PIQUES_SEUL) {
  if (!(proba > 0) || PROTEGEES.has(i.commandName) || Math.random() >= proba) return null;
  return pique(i, 1);
}

/* Ajoute une pique au premier editReply d'une commande (si la réponse n'a pas déjà de texte). */
function brancher(i) {
  const original = i.editReply.bind(i);
  let fait = false;
  i.editReply = (opts) => {
    if (!fait && opts && typeof opts === "object" && opts.embeds && !opts.content) {
      fait = true;
      const p = pique(i);
      if (p) opts = { ...opts, content: "*" + p + "*" };
    }
    return original(opts);
  };
}

module.exports = { pique, seule, brancher };
