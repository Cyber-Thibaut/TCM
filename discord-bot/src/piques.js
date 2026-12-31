"use strict";
/* Petites piques aléatoires au-dessus de certaines réponses (data/piques.json, probabilité PIQUES_PROBA). */
const fs = require("fs");
const path = require("path");
const { cleGare, maintenant } = require("./temps");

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
  const contexte = { ...(base.contexte || {}) };
  for (const [k, l] of Object.entries(loc.contexte || {})) contexte[k] = [...(contexte[k] || []), ...l];
  return { generales: [...(base.generales || []), ...(loc.generales || [])], pour, contexte };
}
/* jamais deux fois de suite la même phrase (globalement) */
let derniere = null;
function choisir(l) {
  if (!Array.isArray(l) || !l.length) return null;
  const autres = l.length > 1 ? l.filter((x) => x !== derniere) : l;
  derniere = autres[Math.floor(Math.random() * autres.length)];
  return derniere;
}

/* quel groupe de piques selon la commande et l'heure (Paris) */
const CONTEXTE_COMMANDE = { gare: "gare", correspondances: "gare", carte: "carte", "en-ligne": "carte", itineraire: "itineraire", retards: "retards" };
function contextes(i, force) {
  if (force) return [force];
  const out = [];
  const h = Math.floor(maintenant() / 60) % 24;
  if (h >= 23 || h < 5) out.push("nuit");
  if (CONTEXTE_COMMANDE[i.commandName]) out.push(CONTEXTE_COMMANDE[i.commandName]);
  return out;
}

/* → texte ou null. `proba` : 0..1 (défaut PIQUES_PROBA ou 0,1). Les piques ciblées ont deux fois plus de chances (60 % pour la personne visée). */
function pique(i, proba = process.env.PIQUES_PROBA === undefined || process.env.PIQUES_PROBA === "" ? 0.35 : +process.env.PIQUES_PROBA, contexte = null) {
  if (!(proba > 0)) return null;
  const d = charger();
  const noms = [i.user && i.user.id, i.user && i.user.username, i.user && i.user.globalName, i.member && i.member.displayName]
    .filter(Boolean).map((n) => cleGare(String(n)));
  const pour = Object.entries(d.pour || {}).find(([k]) => noms.includes(cleGare(k)));
  if (pour && Math.random() < Math.min(1, proba * 2)) return choisir(pour[1]);
  if (!(Math.random() < proba)) return null;
  /* une fois sur deux, une pique liée au contexte (commande, heure tardive) si on en a */
  const pools = contextes(i, contexte).map((c) => (d.contexte || {})[c]).filter((l) => l && l.length);
  if (pools.length && (contexte || Math.random() < 0.5)) return choisir(pools[Math.floor(Math.random() * pools.length)]);
  return choisir(d.generales);
}

/* Commandes jamais remplacées par une pique seule (administration) */
const PROTEGEES = new Set(["direct"]);

/* Désactivé par défaut : une commande donne toujours son résultat (la pique s'ajoute au-dessus). Mettre PIQUES_SEUL=0.08 dans .env
   pour que le bot, parfois, réponde seulement par une pique à la place de la commande. → texte ou null. */
function seule(i, proba = +process.env.PIQUES_SEUL || 0) {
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
