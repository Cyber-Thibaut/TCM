"use strict";
/* npm run purge : supprime TOUTES les commandes slash du bot (globales et, si DISCORD_GUILD_ID est défini, celles du serveur).
   À lancer quand le token vient d'un ancien projet dont les commandes traînent, puis `npm run deploy` pour remettre les bonnes. */
const { REST, Routes } = require("discord.js");
const config = require("../src/config");

(async () => {
  if (!config.token || !config.clientId) throw new Error("DISCORD_TOKEN et DISCORD_CLIENT_ID sont requis dans .env");
  const rest = new REST().setToken(config.token);
  await rest.put(Routes.applicationCommands(config.clientId), { body: [] });
  console.log("Commandes globales supprimées.");
  if (config.guildId) {
    await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body: [] });
    console.log(`Commandes du serveur ${config.guildId} supprimées.`);
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
