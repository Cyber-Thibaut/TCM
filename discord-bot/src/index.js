"use strict";
const { Client, GatewayIntentBits, ActivityType, Events } = require("discord.js");
const config = require("./config");
const commandes = require("./commands");
const { erreurEmbed } = require("./erreurs");
const browser = require("./browser");

if (!config.token) {
  console.error("DISCORD_TOKEN manquant : copiez .env.example en .env et remplissez-le.");
  process.exit(1);
}
const parNom = new Map(commandes.map((c) => [c.data.name, c]));
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, (c) => {
  console.log(`Connecté en tant que ${c.user.tag} · ${config.compagnies.length} compagnie(s)${config.demo ? " · démo" : ""}`);
  c.user.setActivity("les trains", { type: ActivityType.Watching });
});

client.on(Events.InteractionCreate, async (i) => {
  const cmd = parNom.get(i.commandName);
  if (!cmd) return;
  try {
    if (i.isAutocomplete()) return await cmd.autocomplete(i);
    if (i.isChatInputCommand()) return await cmd.execute(i);
  } catch (e) {
    if (i.isAutocomplete()) return;
    const msg = { embeds: [erreurEmbed(e)] };
    if (i.deferred || i.replied) await i.editReply(msg).catch(() => {});
    else await i.reply({ ...msg, ephemeral: true }).catch(() => {});
  }
});

for (const s of ["SIGINT", "SIGTERM"])
  process.on(s, async () => {
    await browser.fermer();
    client.destroy();
    process.exit(0);
  });
process.on("unhandledRejection", (e) => console.error("[rejet]", e));

client.login(config.token);
