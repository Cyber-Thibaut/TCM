"use strict";
const { Client, GatewayIntentBits, ActivityType, Events, MessageFlags } = require("discord.js");
const config = require("./config");
const commandes = require("./commands");
const { erreurEmbed } = require("./erreurs");
const browser = require("./browser");
const data = require("./data");
const direct = require("./direct");
const jarvis = require("./jarvis");

if (!config.token) {
  console.error("DISCORD_TOKEN manquant : copiez .env.example en .env et remplissez-le.");
  process.exit(1);
}
const parNom = new Map(commandes.map((c) => [c.data.name, c]));
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });

client.once(Events.ClientReady, (c) => {
  console.log(`Connecté en tant que ${c.user.tag} · ${config.compagnies.length} compagnie(s)${config.demo ? " · démo" : ""}`);
  c.user.setActivity("les trains", { type: ActivityType.Watching });
  if (direct.nombre()) direct.demarrer(c); /* reprise des salons en direct après un redémarrage */
  jarvis.demarrer(client, config.jarvis);
  /* Premier chargement des horaires dès le démarrage (les API lentes ne bloquent pas les commandes ensuite) */
  data.charger().then((d) => console.log("Horaires chargés : " + d.compagnies.map((x) => `${x.nom} ${x.ok ? x.n : "✗ " + x.erreur}`).join(" · "))).catch((e) => console.error("[horaires]", e.message));
});

client.on(Events.InteractionCreate, async (i) => {
  const cmd = i.isButton() ? parNom.get(i.customId.split("|")[0]) : parNom.get(i.commandName);
  if (!cmd) return;
  try {
    if (i.isAutocomplete()) return await cmd.autocomplete(i);
    if (i.isChatInputCommand()) return await cmd.execute(i);
    if (i.isButton() && cmd.bouton) return await cmd.bouton(i);
  } catch (e) {
    if (i.isAutocomplete()) return;
    const msg = { embeds: [erreurEmbed(e)] };
    if (i.deferred || i.replied) await i.editReply(msg).catch(() => {});
    else await i.reply({ ...msg, flags: MessageFlags.Ephemeral }).catch(() => {});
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
