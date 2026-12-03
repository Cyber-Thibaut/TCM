"use strict";
/* npm run deploy : enregistre les commandes slash (par serveur si DISCORD_GUILD_ID est défini, sinon globales). */
const { REST, Routes } = require("discord.js");
const config = require("./config");
const commandes = require("./commands");

(async () => {
  if (!config.token || !config.clientId) throw new Error("DISCORD_TOKEN et DISCORD_CLIENT_ID sont requis dans .env");
  const rest = new REST().setToken(config.token);
  const corps = commandes.map((c) => c.data.toJSON());
  const route = config.guildId ? Routes.applicationGuildCommands(config.clientId, config.guildId) : Routes.applicationCommands(config.clientId);
  await rest.put(route, { body: corps });
  console.log(`${corps.length} commandes enregistrées (${config.guildId ? "serveur " + config.guildId : "globales"}).`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
