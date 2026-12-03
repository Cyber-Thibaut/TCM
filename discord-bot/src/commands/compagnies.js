"use strict";
const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require("discord.js");
const data = require("../data");
const config = require("../config");

module.exports = {
  data: new SlashCommandBuilder().setName("compagnies").setDescription("État des API des compagnies connectées"),
  async execute(i) {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const d = await data.charger(true);
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle("Compagnies connectées");
    if (!d.compagnies.length) e.setDescription("Aucune compagnie configurée : renseignez COMPANY_1_NAME / COMPANY_1_KEY dans le fichier .env.");
    for (const c of d.compagnies)
      e.addFields({
        name: `${c.ok ? "🟢" : "🔴"} ${c.nom}`,
        value: c.ok ? `${c.n} circulations` : `${c.erreur}${c.perime ? " (données précédentes conservées)" : ""}`,
        inline: true,
      });
    if (config.demo && !config.compagnies.length) e.setFooter({ text: "Mode démonstration" });
    await i.editReply({ embeds: [e] });
  },
};
