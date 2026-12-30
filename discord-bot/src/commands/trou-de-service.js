"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const stats = require("../stats");
const { maintenant, hhmm, duree } = require("../temps");
const { optCompagnie } = require("./_stats");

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
    if (!liste.length) return i.editReply({ embeds: [e.setDescription(`Aucune gare desservie n'attend plus de ${h} h pendant la journée de service ${(maintenant() >= 1380) ? "de demain" : "d'aujourd'hui"} (6 h → 23 h).`)] });
    const quand = liste[0].ws >= 1440 ? "de demain" : "d'aujourd'hui";
    const ligne = (x) => {
      const p = `${x.passages} passage${x.passages > 1 ? "s" : ""}`;
      if (x.debutOuvert && x.finOuverte) return `**${x.nom}** · aucun train de 6 h à 23 h`;
      if (x.finOuverte) return `**${x.nom}** · plus de train après ${hhmm(x.de)} : au moins ${duree(x.duree)} sans train jusqu'à 23 h (${p})`;
      if (x.debutOuvert) return `**${x.nom}** · pas de train avant ${hhmm(x.a)} : au moins ${duree(x.duree)} sans train depuis 6 h (${p})`;
      return `**${x.nom}** · ${duree(x.duree)} sans train (${hhmm(x.de)} → ${hhmm(x.a)}), ${p}`;
    };
    e.setDescription(`Gares desservies qui passent plus de ${h} h sans train pendant la journée de service ${quand} (6 h → 23 h). **${liste.length}** gare${liste.length > 1 ? "s" : ""}.\n\n` +
      liste.slice(0, 15).map(ligne).join("\n"));
    e.setFooter({ text: "D'après les horaires publiés par les compagnies" + (cie ? "" : " · toutes compagnies") });
    await i.editReply({ embeds: [e] });
  },
};
