"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const stats = require("../stats");
const carte = require("../carte");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("repartition")
    .setDescription("Combien de relations, de trains et de gares chaque compagnie a dans une région")
    .addStringOption((o) => {
      o.setName("region").setDescription("Région ou pays").setRequired(true);
      for (const [id, r] of Object.entries(carte.REGIONS)) o.addChoices({ name: r.nom, value: id });
      return o;
    }),
  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const id = i.options.getString("region"), nom = carte.REGIONS[id].nom;
    /* position de chaque gare (une fois), puis test d'appartenance à la région */
    const pos = new Map();
    for (const c of d.circulations) for (const a of c.arrets) if (!pos.has(a.cle)) pos.set(a.cle, data.coordonnees(a.gare, null));
    const dedans = (cle) => carte.dansLaRegion(id, pos.get(cle));
    const liste = stats.repartition(d, dedans);
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle(`Répartition des services · ${nom}`);
    if (!liste.length) return i.editReply({ embeds: [e.setDescription("Aucun train des compagnies ne dessert cette région.")] });
    const tot = liste.reduce((s, x) => s + x.relations, 0);
    e.setDescription(
      liste.map((x) => `**${x.nom}** · **${x.relations}** relation${x.relations > 1 ? "s" : ""} (${tot ? Math.round((100 * x.relations) / tot) : 0} %) · ${x.trains} train${x.trains > 1 ? "s" : ""} · ${x.gares} gare${x.gares > 1 ? "s" : ""}\n` +
        `　dont ${x.internes} dans la région, ${x.traversent} qui en sortent ou la traversent`).join("\n\n") +
      "\n\n*Relation = liaison origine ↔ terminus d'un train (les deux sens comptent pour une). Un train qui dessert plusieurs régions compte dans chacune. Total : " + tot + " (une même liaison proposée par deux compagnies est comptée pour chacune).*"
    );
    e.setFooter({ text: "D'après les horaires publiés par les compagnies · aujourd'hui + demain, chaque numéro de train compté une fois" });
    await i.editReply({ embeds: [e] });
  },
};
