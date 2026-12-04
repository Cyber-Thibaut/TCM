"use strict";
const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder } = require("discord.js");
const galerie = require("../flotte");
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
    const embeds = [], fichiers = [];
    for (const co of liste) {
      const f = flottes[co.id];
      const e = new EmbedBuilder().setColor(parseInt(String(co.couleur).replace("#", ""), 16) || 0xc8461c);
      if (f.erreur) { embeds.push(e.setTitle(`🔴 ${co.nom}`).setDescription(f.erreur)); continue; }
      const total = f.engins.reduce((s, x) => s + x.quantite, 0);
      const perso = f.engins.filter((x) => x.perso).length;
      e.setTitle(f.source === "api" ? `${co.nom} · ${total} engins, ${f.engins.length} modèles${perso ? `, ${perso} en livrée perso` : ""}` : `${co.nom} · ${f.engins.length} rames en service`);
      const lignes = [...f.engins].sort((a, b) => b.quantite - a.quantite).map((x) => `${x.quantite ? "**" + x.quantite + "×** " : ""}${x.nom}${x.perso ? " 🎨" : ""}`);
      let txt = lignes.join("\n");
      if (txt.length > 3800) txt = txt.slice(0, 3790).replace(/\n[^\n]*$/, "") + "\n…";
      e.setDescription(txt || "Aucun engin.");
      if (f.engins.some((x) => x.img) && embeds.length < 10) {
        try {
          const png = await galerie.rendre(co, f.engins);
          const nom = `flotte-${co.id}.png`;
          fichiers.push(new AttachmentBuilder(png, { name: nom }));
          e.setImage("attachment://" + nom);
        } catch (err) {
          console.error("[flotte] galerie :", err.message);
        }
      }
      embeds.push(e);
    }
    if (liste.some((c) => flottes[c.id].source === "horaires")) embeds[embeds.length - 1].setFooter({ text: "Sans accès direct à l'API de la compagnie : rames déduites des horaires (pas de quantité ni d'image)" });
    await i.editReply({ embeds: embeds.slice(0, 10), files: fichiers });
  },
};
