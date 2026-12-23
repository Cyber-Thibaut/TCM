"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ChannelType, PermissionFlagsBits } = require("discord.js");
const { creerServeur, lireJeton } = require("../src/jarvis");

/* Faux client Discord : rien ne sort d'ici. */
function fauxClient() {
  const envoyes = [];
  const droits = (ok) => () => ({ has: (p) => ok || p === PermissionFlagsBits.ViewChannel });
  const salon = (id, name, type, rawPosition, ok = true) => [id, {
    id, name, type, rawPosition, permissionsFor: droits(ok), send: async (m) => { envoyes.push({ id, ...m }); },
  }];
  const membre = (displayName, bot = false) => ({ displayName, user: { bot } });
  const guild = (id, name, channels, voix) => [id, {
    id, name, channels: { cache: new Map(channels) }, voiceStates: { cache: new Map(voix.map((v) => [v.id, v])) },
    members: { me: {}, fetch: async (x) => { if (x === "9") return membre("Retrouvé"); throw new Error("inconnu"); } },
  }];
  return {
    envoyes, user: { username: "TCM" }, isReady: () => true,
    guilds: { cache: new Map([
      guild("1", "TCM", [
        salon("12", "annonces", ChannelType.GuildText, 2, false), salon("11", "général", ChannelType.GuildText, 1),
        salon("21", "Salon jeu", ChannelType.GuildVoice, 3), salon("22", "AFK", ChannelType.GuildVoice, 4),
      ], [
        { id: "5", channelId: "21", member: membre("Lucas"), selfMute: true },
        { id: "6", channelId: "21", member: membre("DJ", true) },
        { id: "9", channelId: "21", member: null }, { id: "8", channelId: null, member: membre("Parti") },
      ]),
      guild("2", "Autre", [salon("31", "privé", ChannelType.GuildText, 1)], []),
    ]) },
  };
}

async function avecServeur(options, f) {
  const client = fauxClient();
  const s = creerServeur(client, { jeton: "secret", ...options });
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${s.address().port}`;
  const appel = async (url, corps, jeton = "secret") => {
    const r = await fetch(base + url, { method: corps === undefined ? "GET" : "POST", headers: { Authorization: "Bearer " + jeton },
      body: corps === undefined ? undefined : typeof corps === "string" ? corps : JSON.stringify(corps) });
    return { code: r.status, json: await r.json() };
  };
  try { await f(appel, client); } finally { s.closeAllConnections(); await new Promise((r) => s.close(r)); }
}

test("état : vocaux, membres, salons où le bot peut écrire", () => avecServeur({ guildId: "1" }, async (appel) => {
  const { code, json } = await appel("/etat");
  assert.strictEqual(code, 200);
  assert.strictEqual(json.serveurs.length, 1);
  const [jeu, afk] = json.serveurs[0].vocaux;
  assert.deepStrictEqual(jeu.membres.map((m) => [m.nom, m.bot, m.muet]), [["Lucas", false, true], ["DJ", true, false], ["Retrouvé", false, false]]);
  assert.deepStrictEqual(afk.membres, []);
  assert.deepStrictEqual(json.serveurs[0].salons, [{ id: "11", nom: "général" }]);
}));

test("sans serveur choisi : tous les serveurs du bot", () => avecServeur({}, async (appel) => {
  assert.strictEqual((await appel("/etat")).json.serveurs.length, 2);
}));

test("message : auteur en gras, aucune mention possible", () => avecServeur({ guildId: "1" }, async (appel, client) => {
  const r = await appel("/message", { salon: "11", texte: " J'arrive @everyone ", auteur: "Thi*baut" });
  assert.deepStrictEqual(r, { code: 200, json: { ok: true, salon: "général", serveur: "TCM" } });
  assert.deepStrictEqual(client.envoyes, [{ id: "11", content: "**Thi\\*baut** : J'arrive @everyone", allowedMentions: { parse: [] } }]);
}));

test("message refusé : jeton, droits, autre serveur, vocal, vide, JSON, débit", () => avecServeur({ guildId: "1" }, async (appel, client) => {
  assert.strictEqual((await appel("/etat", undefined, "faux")).code, 401);
  assert.strictEqual((await appel("/message", { salon: "11", texte: "x" }, "faux")).code, 401);
  assert.strictEqual((await appel("/message", "{")).code, 400);
  assert.strictEqual((await appel("/message", "x".repeat(20000))).code, 413);
  assert.strictEqual((await appel("/message", { salon: "12", texte: "x" })).code, 403);
  assert.strictEqual((await appel("/message", { salon: "31", texte: "x" })).code, 404);
  assert.strictEqual((await appel("/message", { salon: "21", texte: "x" })).code, 404);
  assert.strictEqual((await appel("/message", { salon: "11", texte: "  " })).code, 400);
  assert.strictEqual((await appel("/message", { salon: "11", texte: "x" })).code, 200);
  assert.strictEqual((await appel("/message", { salon: "11", texte: "x" })).code, 429);
  assert.strictEqual(client.envoyes.length, 1);
}));

test("jeton : créé une fois, lisible par l'utilisateur seul, puis relu", () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "jarvis-"));
  const fichier = path.join(dossier, "a", "discord.token");
  const t = lireJeton({ fichier });
  assert.match(t, /^[0-9a-f]{64}$/);
  assert.strictEqual(lireJeton({ fichier }), t);
  if (process.platform !== "win32") assert.strictEqual(fs.statSync(fichier).mode & 0o777, 0o600);
  assert.strictEqual(lireJeton({ jeton: "du-env", fichier }), "du-env");
  fs.rmSync(dossier, { recursive: true });
});
