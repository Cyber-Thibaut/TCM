"use strict";
/* Accès local pour Jarvis (l'assistant du Pi) : qui est en vocal, et envoyer un message.
   Écoute sur 127.0.0.1 seulement, avec un jeton partagé : rien n'est joignable depuis le réseau.
     GET  /etat     → { v, pret, bot, serveurs: [{ id, nom, vocaux: [{ id, nom, membres }], salons: [{ id, nom }] }] }
     POST /message  { salon, texte, auteur } → { ok, salon, serveur } */
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { ChannelType, PermissionFlagsBits } = require("discord.js");

const TEXTE_MAX = 1800;
const CORPS_MAX = 16 * 1024;
const DEBIT = { messages: 5, ms: 30000 };

class Refus extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/* Jeton : celui du .env, sinon un fichier créé au premier démarrage, que Jarvis lit tout seul
   (même utilisateur sur le Pi). */
function lireJeton({ jeton, fichier }) {
  if (jeton) return jeton;
  try {
    const t = fs.readFileSync(fichier, "utf8").trim();
    if (t.length >= 16) return t;
  } catch (e) { if (e.code !== "ENOENT") throw e; }
  const t = crypto.randomBytes(32).toString("hex");
  fs.mkdirSync(path.dirname(fichier), { recursive: true });
  fs.writeFileSync(fichier, t + "\n", { mode: 0o600 });
  fs.chmodSync(fichier, 0o600);
  return t;
}
const FICHIER_JETON = path.join(os.homedir(), ".config", "jarvis", "discord.token");

const VOCAUX = [ChannelType.GuildVoice, ChannelType.GuildStageVoice];
const parPosition = (a, b) => (a.rawPosition ?? 0) - (b.rawPosition ?? 0);

function peutEcrire(salon, guild) {
  const moi = guild.members.me;
  const p = moi && salon.permissionsFor(moi);
  return !!p && p.has(PermissionFlagsBits.ViewChannel) && p.has(PermissionFlagsBits.SendMessages);
}

function serveursVus(client, guildId) {
  const tous = [...client.guilds.cache.values()].filter((g) => g.available !== false);
  return guildId ? tous.filter((g) => g.id === guildId) : tous;
}

async function etat(client, guildId) {
  const serveurs = [];
  for (const g of serveursVus(client, guildId)) {
    const salons = [...g.channels.cache.values()].sort(parPosition);
    const vocaux = [];
    for (const s of salons.filter((c) => VOCAUX.includes(c.type))) {
      const membres = [];
      for (const v of g.voiceStates.cache.values()) {
        if (v.channelId !== s.id) continue;
        /* Discord joint les membres en vocal ; sinon une seule requête, puis le cache. */
        const m = v.member || (await g.members.fetch(v.id).catch(() => null));
        membres.push({
          id: v.id,
          nom: m ? m.displayName : "quelqu'un",
          bot: !!(m && m.user.bot),
          muet: !!(v.selfMute || v.serverMute),
          sourd: !!(v.selfDeaf || v.serverDeaf),
          stream: !!v.streaming,
        });
      }
      vocaux.push({ id: s.id, nom: s.name, membres });
    }
    serveurs.push({
      id: g.id,
      nom: g.name,
      vocaux,
      salons: salons.filter((c) => c.type === ChannelType.GuildText && peutEcrire(c, g)).map((c) => ({ id: c.id, nom: c.name })),
    });
  }
  return { v: 1, pret: client.isReady(), bot: client.user ? client.user.username : "", serveurs };
}

const sansMarkdown = (s) => s.replace(/([\\*_~`|>\[\]])/g, "\\$1");

async function envoyer(client, guildId, { salon, texte, auteur } = {}) {
  if (typeof salon !== "string" || typeof texte !== "string") throw new Refus(400, "salon et texte attendus");
  const contenu = texte.trim();
  if (!contenu) throw new Refus(400, "message vide");
  if (contenu.length > TEXTE_MAX) throw new Refus(400, "message trop long");
  const guild = serveursVus(client, guildId).find((g) => g.channels.cache.has(salon));
  const cible = guild && guild.channels.cache.get(salon);
  if (!cible || cible.type !== ChannelType.GuildText) throw new Refus(404, "salon introuvable");
  if (!peutEcrire(cible, guild)) throw new Refus(403, `le bot n'a pas le droit d'écrire dans #${cible.name}`);
  const nom = typeof auteur === "string" ? auteur.trim().slice(0, 40) : "";
  await cible.send({
    content: nom ? `**${sansMarkdown(nom)}** : ${contenu}` : contenu,
    /* Texte dicté : ni @everyone ni mention, même si la phrase en contient. */
    allowedMentions: { parse: [] },
  });
  return { ok: true, salon: cible.name, serveur: guild.name };
}

function lireCorps(req) {
  return new Promise((res, rej) => {
    let n = 0;
    const morceaux = [];
    req.on("data", (d) => {
      n += d.length;
      if (n > CORPS_MAX) { rej(new Refus(413, "requête trop grosse")); req.resume(); return; }
      morceaux.push(d);
    });
    req.on("end", () => {
      try { res(JSON.parse(Buffer.concat(morceaux).toString("utf8"))); } catch { rej(new Refus(400, "JSON invalide")); }
    });
    req.on("error", rej);
  });
}

function autorise(req, jeton) {
  const h = (x) => crypto.createHash("sha256").update(x).digest();
  return crypto.timingSafeEqual(h(req.headers.authorization || ""), h("Bearer " + jeton));
}

function creerServeur(client, { jeton, guildId = null }) {
  let envois = [];
  return http.createServer(async (req, res) => {
    const repondre = (code, obj) => {
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(obj));
    };
    try {
      if (!autorise(req, jeton)) throw new Refus(401, "jeton refusé");
      if (req.method === "GET" && req.url === "/etat") return repondre(200, await etat(client, guildId));
      if (req.method === "POST" && req.url === "/message") {
        const corps = await lireCorps(req);
        if (!client.isReady()) throw new Refus(503, "le bot n'est pas connecté à Discord");
        const t = Date.now();
        envois = envois.filter((x) => t - x < DEBIT.ms);
        if (envois.length >= DEBIT.messages) throw new Refus(429, "trop de messages d'affilée");
        envois.push(t);
        return repondre(200, await envoyer(client, guildId, corps || {}));
      }
      throw new Refus(404, "inconnu");
    } catch (e) {
      if (!(e instanceof Refus)) console.error("[jarvis]", e.message);
      repondre(e instanceof Refus ? e.code : 502, { ok: false, erreur: e instanceof Refus ? e.message : "Discord a refusé le message" });
    }
  });
}

/* Un souci ici (port pris, dossier illisible) ne doit jamais empêcher le bot de tourner. */
function demarrer(client, { actif, port, jeton, guildId }) {
  if (!actif) return null;
  try {
    const s = creerServeur(client, { jeton: lireJeton({ jeton, fichier: FICHIER_JETON }), guildId });
    s.on("error", (e) => console.error("[jarvis] accès local indisponible :", e.message));
    s.listen(port, "127.0.0.1", () => console.log(`Accès Jarvis : 127.0.0.1:${port}`));
    return s;
  } catch (e) {
    console.error("[jarvis] accès local indisponible :", e.message);
    return null;
  }
}

module.exports = { demarrer, creerServeur, etat, envoyer, lireJeton, FICHIER_JETON };
