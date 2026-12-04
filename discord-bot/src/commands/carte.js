"use strict";
const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder } = require("discord.js");
const data = require("../data");
const config = require("../config");
const carte = require("../carte");
const { maintenant } = require("../temps");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("carte")
    .setDescription("Carte du réseau des compagnies")
    .addStringOption((o) => {
      o.setName("compagnie").setDescription("Limiter à une compagnie");
      for (const c of config.compagnies) o.addChoices({ name: c.nom, value: c.id });
      return o;
    }),
  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const cie = i.options.getString("compagnie");
    const r = await carte.rendreReseau(d, { compagnie: cie, now: maintenant() });
    if (!r.gares) return i.editReply("Aucune gare à placer : les compagnies n'ont encore renvoyé aucun train.");
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle("Réseau des compagnies").setImage("attachment://carte.png");
    if (r.sansPosition.length) e.setFooter({ text: `Position inconnue : ${r.sansPosition.slice(0, 6).join(", ")}${r.sansPosition.length > 6 ? "…" : ""}` });
    await i.editReply({ embeds: [e], files: [new AttachmentBuilder(r.png, { name: "carte.png" })] });
  },
};
