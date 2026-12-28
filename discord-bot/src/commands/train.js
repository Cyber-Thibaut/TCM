"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const { hhmm, maintenant } = require("../temps");
const carte = require("../carte");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("train")
    .setDescription("Fiche d'un train : arrêts et horaires")
    .addStringOption((o) => o.setName("numero").setDescription("Numéro du train, ex. 1101").setRequired(true)),
  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const num = i.options.getString("numero").trim();
    const now = maintenant();
    const liste = d.circulations.filter((c) => c.numero === num || c.nom === num);
    if (!liste.length) return i.editReply(`Train **${num}** introuvable.`);
    /* prochaine circulation à venir, sinon la première */
    const fin = (c) => c.arrets[c.arrets.length - 1].arr ?? 0;
    /* en cours (déjà parti, pas encore arrivé) d'abord, sinon la prochaine ; « fin » dépasse 1440 pour un train passé minuit */
    const c = liste.filter((x) => fin(x) >= now).sort((a, b) => fin(a) - fin(b))[0] || liste[0];
    const e = new EmbedBuilder()
      .setColor(parseInt(c.compagnie.couleur.replace("#", ""), 16) || 0xc8461c)
      .setTitle(`${c.service || "Train"} ${c.numero} · ${c.compagnie.nom}`)
      .setDescription(c.arrets.map((a) => { const m = a.arr ?? a.dep; return `\`${hhmm(m)}\`${m >= 1440 ? " *(+1 j)*" : ""} ${a.gare}`; }).join("\n").slice(0, 4000));
    const infos = [];
    if (c.materiel) infos.push("Matériel : " + c.materiel);
    if (c.prix && c.prix.seconde) infos.push(`2de ${c.prix.seconde.toFixed(2)} € · 1re ${c.prix.premiere.toFixed(2)} €`);
    if (c.retard > 0) infos.push(`Retard ${c.retard} min`);
    try {
      const pc = carte.parcours(c);
      if (pc) e.addFields({ name: "Parcours", value: pc.lgv ? `≈ ${pc.km} km, par la ligne à grande vitesse (${pc.kmClassique} km par la ligne classique, soit ${pc.kmClassique - pc.km} km de plus)` : `≈ ${pc.km} km par la ligne classique` });
    } catch { /* distance facultative */ }
    if (infos.length) e.setFooter({ text: infos.join(" · ") });
    await i.editReply({ embeds: [e] });
  },
};
