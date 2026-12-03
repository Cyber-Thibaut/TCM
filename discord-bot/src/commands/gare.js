"use strict";
const { SlashCommandBuilder, AttachmentBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const config = require("../config");
const panneau = require("../panneau");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("gare")
    .setDescription("Panneau de gare : prochains départs ou arrivées")
    .addStringOption((o) => o.setName("gare").setDescription("Nom de la gare").setRequired(true).setAutocomplete(true))
    .addStringOption((o) =>
      o.setName("type").setDescription("Départs (par défaut) ou arrivées").addChoices({ name: "Départs", value: "departs" }, { name: "Arrivées", value: "arrivees" })
    )
    .addStringOption((o) => {
      o.setName("compagnie").setDescription("Limiter à une compagnie");
      for (const c of config.compagnies) o.addChoices({ name: c.nom, value: c.id });
      return o;
    })
    .addIntegerOption((o) => o.setName("nombre").setDescription("Nombre de trains (1 à 12)").setMinValue(1).setMaxValue(12)),

  async autocomplete(i) {
    const d = await data.charger();
    const q = i.options.getFocused().toLowerCase();
    const noms = data.nomsDeGares(d).filter((n) => n.toLowerCase().includes(q) || data.trouverGare(d, q) === n);
    await i.respond(noms.slice(0, 25).map((n) => ({ name: n, value: n })));
  },

  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const gare = data.trouverGare(d, i.options.getString("gare"));
    if (!gare) return i.editReply("Gare introuvable. Commencez à taper son nom pour voir les suggestions.");
    const mode = i.options.getString("type") || "departs";
    const { png, rows } = await panneau.rendre(d, gare, mode, {
      n: i.options.getInteger("nombre") || 8,
      compagnie: i.options.getString("compagnie"),
    });
    const fichier = new AttachmentBuilder(png, { name: "panneau.png" });
    const absentes = d.compagnies.filter((c) => !c.ok);
    const e = new EmbedBuilder().setColor(0xc8461c).setImage("attachment://panneau.png");
    if (absentes.length) e.setFooter({ text: "API indisponible : " + absentes.map((c) => c.nom).join(", ") });
    await i.editReply({ embeds: [e], files: [fichier] });
  },
};
