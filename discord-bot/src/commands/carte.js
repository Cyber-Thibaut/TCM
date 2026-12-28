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
    })
    .addStringOption((o) => {
      o.setName("region").setDescription("Limiter à une région ou un pays (carte zoomée)");
      for (const [id, r] of Object.entries(carte.REGIONS)) o.addChoices({ name: r.nom, value: id });
      return o;
    }),
  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const cie = i.options.getString("compagnie");
    const region = i.options.getString("region");
    const r = await carte.rendreReseau(d, { compagnie: cie, region, now: maintenant() });
    if (!r.gares) return i.editReply(region ? `Aucune gare des compagnies dans cette région (${carte.REGIONS[region].nom}).` : "Aucune gare à placer : les compagnies n'ont encore renvoyé aucun train.");
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle("Réseau des compagnies").setDescription("Clique sur l'image pour l'ouvrir en grand : toutes les gares y sont nommées. `region` donne une vue détaillée.").setImage("attachment://carte.png");
    if (r.sansPosition.length) e.setFooter({ text: `Position inconnue : ${r.sansPosition.slice(0, 6).join(", ")}${r.sansPosition.length > 6 ? "…" : ""}` });
    await i.editReply({ embeds: [e], files: [new AttachmentBuilder(r.png, { name: "carte.png" })] });
  },
};
