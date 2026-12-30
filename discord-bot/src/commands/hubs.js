"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const stats = require("../stats");
const { maintenant, hhmm } = require("../temps");
const { optCompagnie } = require("./_stats");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("hubs")
    .setDescription("Les gares où l'on change le plus facilement de compagnie")
    .addIntegerOption((o) => o.setName("heures").setDescription("Fenêtre d'observation en heures (3 par défaut)").setMinValue(1).setMaxValue(12))
    .addIntegerOption((o) => o.setName("attente").setDescription("Attente maximale d'une correspondance en minutes (30 par défaut)").setMinValue(10).setMaxValue(90)),
  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const now = maintenant(), h = i.options.getInteger("heures") || 3, att = i.options.getInteger("attente") || 30;
    const liste = stats.hubs(d, now, { fenetre: h * 60, attenteMax: att }).slice(0, 12);
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle("Les plus gros hubs");
    if (!liste.length) return i.editReply({ embeds: [e.setDescription("Aucune correspondance entre compagnies dans cette fenêtre.")] });
    e.setDescription(`Correspondances possibles entre compagnies différentes, de ${hhmm(now)} à ${hhmm(now + h * 60)} (attente de 6 à ${att} min).\n\n` +
      liste.map((x, k) => `**${k + 1}. ${x.nom}** · ${x.n} correspondance${x.n > 1 ? "s" : ""} · ${x.cies.length} compagnie${x.cies.length > 1 ? "s" : ""}`).join("\n"));
    await i.editReply({ embeds: [e] });
  },
};
