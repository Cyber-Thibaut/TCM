"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const stats = require("../stats");
const { maintenant, hhmm, cleGare } = require("../temps");
const { optCompagnie, optGare, autoGare, jour } = require("./_stats");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("prochains-departs")
    .setDescription("Le prochain départ d'une gare vers chaque destination")
    .addStringOption((o) => optGare(o, "gare", "Nom de la gare"))
    .addStringOption((o) => optCompagnie(o)),
  autocomplete: autoGare,
  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const gare = data.trouverGare(d, i.options.getString("gare"));
    if (!gare) return i.editReply("Gare introuvable. Commencez à taper son nom pour voir les suggestions.");
    const now = maintenant();
    const liste = stats.prochains(d, cleGare(gare), now, { compagnie: i.options.getString("compagnie") });
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle(`Départs de ${gare}`);
    if (!liste.length) return i.editReply({ embeds: [e.setDescription("Aucun départ à venir.")] });
    e.setDescription(liste.map((x) => `**${hhmm(x.t)}**${jour(x.t)} vers **${x.vers}** · ${x.c.compagnie.nom} ${x.c.numero}${x.n > 1 ? ` · ${x.n} départs` : ""}`).join("\n"));
    e.setFooter({ text: "Un seul départ par destination ; /gare pour le panneau complet" });
    await i.editReply({ embeds: [e] });
  },
};
