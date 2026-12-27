"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const iata = require("../iata");
const { cleGare } = require("../temps");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("iata")
    .setDescription("Code AITA (IATA) d'une gare, ou la gare d'un code")
    .addStringOption((o) => o.setName("gare").setDescription("Nom de la gare, ou code à 3 lettres (ex. XPG)").setRequired(true).setAutocomplete(true)),

  async autocomplete(i) {
    const d = data.instantane();
    const q = i.options.getFocused().toLowerCase();
    const noms = data.nomsDeGares(d).filter((n) => n.toLowerCase().includes(q) || data.trouverGare(d, q) === n);
    await i.respond(noms.slice(0, 25).map((n) => ({ name: n, value: n })));
  },

  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const saisie = i.options.getString("gare");
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle("Code AITA");
    if (/^[A-Za-z]{3}$/.test(saisie.trim())) {
      const gares = iata.parCode(saisie);
      if (gares.length) {
        const noms = gares.map((k) => data.nomsDeGares(d).find((n) => cleGare(n) === k) || k);
        return i.editReply({ embeds: [e.setDescription(`**${saisie.trim().toUpperCase()}** : ${noms.join(" · ")}`)] });
      }
    }
    const gare = data.trouverGare(d, saisie);
    if (!gare) return i.editReply("Gare introuvable. Commencez à taper son nom pour voir les suggestions.");
    const r = iata.code(gare);
    if (!r) return i.editReply({ embeds: [e.setDescription(`**${gare}** : **aucun code AITA connu** (ni dans OpenStreetMap ni dans Wikidata ; beaucoup de gares n'en ont pas).`)] });
    let txt = `**${gare}** : **${r.code}**`;
    if (r.aeroport) txt += `\n⚠️ Ce code est celui de l'aéroport voisin, pas un code de gare.`;
    if (r.autre) txt += `\n⚠️ Désaccord : ${r.source} donne **${r.code}**, ${r.autre.source} donne **${r.autre.code}**.`;
    e.setDescription(txt).setFooter({ text: r.source === "OpenStreetMap" ? "Source : © contributeurs OpenStreetMap (ODbL)" : r.source === "Wikidata" ? "Source : Wikidata (CC0)" : "Source : saisie manuelle" });
    return i.editReply({ embeds: [e] });
  },
};
