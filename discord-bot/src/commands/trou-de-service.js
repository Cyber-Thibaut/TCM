"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const stats = require("../stats");
const { maintenant, hhmm, duree } = require("../temps");
const { optCompagnie, jour } = require("./_stats");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("trou-de-service")
    .setDescription("Les gares restées longtemps sans train, entre 6 h et 23 h")
    .addIntegerOption((o) => o.setName("heures").setDescription("Trou minimum en heures (3 par défaut)").setMinValue(1).setMaxValue(12))
    .addStringOption((o) => optCompagnie(o)),
  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const now = maintenant(), h = i.options.getInteger("heures") || 3, cie = i.options.getString("compagnie");
    const liste = stats.trous(d, now, { mini: h * 60, compagnie: cie });
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle("Trous de service");
    if (!liste.length) return i.editReply({ embeds: [e.setDescription(`Aucune gare desservie n'attend plus de ${h} h dans les 24 prochaines heures.`)] });
    e.setDescription(`Gares desservies qui passent plus de ${h} h sans train dans les 24 prochaines heures (entre 6 h et 23 h). **${liste.length}** gare${liste.length > 1 ? "s" : ""}.\n\n` +
      liste.slice(0, 15).map((x) => `**${x.nom}** · ${duree(x.duree)} sans train (${hhmm(x.de)}${jour(x.de)} → ${hhmm(x.a)}${jour(x.a)}), ${x.passages} passage${x.passages > 1 ? "s" : ""}`).join("\n"));
    e.setFooter({ text: "D'après les horaires publiés par les compagnies" + (cie ? "" : " · toutes compagnies") });
    await i.editReply({ embeds: [e] });
  },
};
