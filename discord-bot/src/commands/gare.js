"use strict";
const { SlashCommandBuilder, AttachmentBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const config = require("../config");
const panneau = require("../panneau");
const { cleGare } = require("../temps");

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
    const d = data.instantane();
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
    /* Qui dessert cette gare ? (toutes les compagnies, pas seulement celles du panneau) */
    const k = cleGare(gare);
    const filtre = i.options.getString("compagnie");
    const lignes = d.compagnies
      .filter((c) => !filtre || c.id === filtre)
      .map((c) => {
        if (!c.ok) return `🔴 ${c.nom} : API indisponible`;
        const n = d.circulations.filter((x) => x.compagnie.id === c.id && x.arrets.some((a) => a.cle === k)).length;
        const affiches = rows.filter((r) => r.circ.compagnie.id === c.id).length;
        return n ? `🟢 ${c.nom} : ${affiches} affiché${affiches > 1 ? "s" : ""} sur ${n} circulations` : `⚪ ${c.nom} : ne dessert pas cette gare`;
      });
    if (lignes.length) e.setDescription(lignes.join("\n"));
    await i.editReply({ embeds: [e], files: [fichier] });
  },
};
