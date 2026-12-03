"use strict";
/* Équivalent du dépôt SpoTE (main.py) : /spot ouvre la page, la capture en 1200×484 et poste l'image. */
const { SlashCommandBuilder, AttachmentBuilder } = require("discord.js");
const config = require("../config");
const { capture } = require("../browser");
const { erreurEmbed } = require("../erreurs");

module.exports = {
  data: new SlashCommandBuilder().setName("spot").setDescription("Capture de la page SPOT"),
  async execute(i) {
    await i.deferReply();
    try {
      const png = await capture({ url: config.spot.url, width: config.spot.width, height: config.spot.height, attente: 1500, rogner: true });
      await i.editReply({ files: [new AttachmentBuilder(png, { name: "spot.png" })] });
    } catch (e) {
      await i.editReply({ embeds: [erreurEmbed(e)] });
    }
  },
};
