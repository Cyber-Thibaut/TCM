"use strict";
const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require("discord.js");
const direct = require("../direct");
const config = require("../config");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("direct")
    .setDescription("Tableau des trains en ligne qui se met à jour tout seul dans ce salon")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .setDMPermission(false)
    .addSubcommand((s) =>
      s.setName("demarrer").setDescription("Poste le tableau dans ce salon").addStringOption((o) => {
        o.setName("compagnie").setDescription("Limiter à une compagnie");
        for (const c of config.compagnies) o.addChoices({ name: c.nom, value: c.id });
        return o;
      })
    )
    .addSubcommand((s) => s.setName("arreter").setDescription("Arrête la mise à jour automatique dans ce salon")),

  async execute(i) {
    if (i.options.getSubcommand() === "arreter") {
      const ok = await direct.arreter(i.channelId);
      return i.reply({ content: ok ? "Mise à jour arrêtée : le dernier message reste affiché." : "Aucun direct actif dans ce salon.", flags: MessageFlags.Ephemeral });
    }
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    await direct.lancer(i.client, i.channel, i.options.getString("compagnie"));
    await i.editReply(`Direct lancé : le tableau se met à jour toutes les ${Math.round((direct.intervalleMs / 60000) * 10) / 10} min.`);
  },
};
