"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const config = require("../config");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("flotte")
    .setDescription("Matériel roulant des compagnies")
    .addStringOption((o) => {
      o.setName("compagnie").setDescription("Une compagnie (toutes par défaut)");
      for (const c of config.compagnies) o.addChoices({ name: c.nom, value: c.id });
      return o;
    }),
  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const cie = i.options.getString("compagnie");
    const liste = d.compagnies.filter((c) => !cie || c.id === cie);
    if (!liste.length) return i.editReply("Aucune compagnie configurée.");
    const flottes = await data.flottes(liste);
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle("Flotte");
    for (const co of liste) {
      const f = flottes[co.id];
      if (f.erreur) { e.addFields({ name: `🔴 ${co.nom}`, value: f.erreur }); continue; }
      const total = f.engins.reduce((s, x) => s + x.quantite, 0);
      const lignes = [...f.engins].sort((a, b) => b.quantite - a.quantite).map((x) => `${x.quantite ? "**" + x.quantite + "×** " : ""}${x.nom}`);
      let txt = lignes.join("\n");
      if (txt.length > 1000) txt = txt.slice(0, 990).replace(/\n[^\n]*$/, "") + "\n…";
      e.addFields({
        name: `${co.nom} · ${f.source === "api" ? `${total} engins, ${f.engins.length} modèles` : `${f.engins.length} rames en service`}`,
        value: txt || "Aucun engin.",
      });
    }
    if (liste.some((c) => flottes[c.id].source === "horaires")) e.setFooter({ text: "Sans accès direct à l'API de la compagnie : rames déduites des horaires (pas de quantité)" });
    await i.editReply({ embeds: [e] });
  },
};
