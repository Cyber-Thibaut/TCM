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
    const elements = [];
    for (const co of liste) {
      const f = flottes[co.id];
      const couleur = parseInt(String(co.couleur).replace("#", ""), 16) || 0xc8461c;
      const e = new EmbedBuilder().setColor(couleur);
      if (f.erreur) { elements.push({ embed: e.setTitle(`🔴 ${co.nom}`).setDescription(f.erreur.slice(0, 3800)) }); continue; }
      const total = f.engins.reduce((s, x) => s + x.quantite, 0);
      const perso = f.engins.filter((x) => x.perso).length;
      const titre = f.source === "api" ? `${co.nom} · ${total} engins, ${f.engins.length} modèles${perso ? `, ${perso} en livrée perso` : ""}` : `${co.nom} · ${f.engins.length} rames en service`;
      const lignes = galerie.trier(f.engins).map((x) => `${x.quantite ? "**" + x.quantite + "×** " : ""}${x.nom}${x.perso ? " 🎨" : ""}`);
      const pages = galerie.pages(lignes);
      if (!pages.length) pages.push("Aucun engin.");
      let fichier = null;
      if (f.engins.some((x) => x.img)) {
        try {
          const nom = `flotte-${co.id}.png`;
          fichier = new AttachmentBuilder(await galerie.rendre(co, f.engins), { name: nom });
          e.setImage("attachment://" + nom);
        } catch (err) {
          console.error("[flotte] galerie :", err.message);
        }
      }
      // Une flotte longue tient sur plusieurs embeds (et plusieurs messages) : rien n'est tronqué.
      pages.forEach((p, n) => {
        const em = n === 0 ? e : new EmbedBuilder().setColor(couleur);
        em.setTitle(n === 0 ? titre : `${co.nom} · suite (${n + 1}/${pages.length})`).setDescription(p);
        elements.push({ embed: em, fichier: n === 0 ? fichier : null });
      });
    }
    if (liste.some((c) => flottes[c.id].source === "horaires")) elements[elements.length - 1].embed.setFooter({ text: "Sans accès direct à l'API de la compagnie : rames déduites des horaires (pas de quantité ni d'image)" });
    const msgs = galerie.messages(elements);
    await i.editReply(msgs[0]);
    for (const m of msgs.slice(1)) await i.followUp(m);
  },
};
