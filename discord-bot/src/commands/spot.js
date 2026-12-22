"use strict";
/* /spot gare:… [compagnie:…] : trains de nos compagnies à quai ou attendus dans la gare (données du jeu).
   Sans gare : ancien comportement (équivalent du dépôt SpoTE), capture en 1200×484 de la page SPOT_URL. */
const { SlashCommandBuilder, AttachmentBuilder, EmbedBuilder } = require("discord.js");
const config = require("../config");
const data = require("../data");
const trafic = require("../trafic");
const planche = require("../spot");
const { capture } = require("../browser");
const { erreurEmbed } = require("../erreurs");
const { cleGare, maintenant } = require("../temps");
const GAMMES = { express: "Express", regio: "Régio", navette: "Navette", nuit: "Nuit", autre: "Train" };

const hhmm = (m) => String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, "0") + ":" + String(Math.round(((m % 60) + 60) % 60)).padStart(2, "0");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("spot")
    .setDescription("Trains de nos compagnies à quai ou attendus dans une gare")
    .addStringOption((o) => o.setName("gare").setDescription("Nom de la gare (sans gare : capture de la page SPOT)").setAutocomplete(true))
    .addStringOption((o) => {
      o.setName("compagnie").setDescription("Limiter à une compagnie");
      for (const c of config.compagnies) o.addChoices({ name: c.nom, value: c.id });
      return o;
    }),

  async autocomplete(i) {
    const d = data.instantane();
    const q = i.options.getFocused().toLowerCase();
    const noms = data.nomsDeGares(d).filter((n) => n.toLowerCase().includes(q) || data.trouverGare(d, q) === n);
    await i.respond(noms.slice(0, 25).map((n) => ({ name: n, value: n })));
  },

  async execute(i) {
    await i.deferReply();
    const saisie = i.options.getString("gare");
    if (!saisie) {
      try {
        const png = await capture({ url: config.spot.url, width: config.spot.width, height: config.spot.height, attente: 1500, rogner: true });
        return await i.editReply({ files: [new AttachmentBuilder(png, { name: "spot.png" })] });
      } catch (e) {
        return await i.editReply({ embeds: [erreurEmbed(e)] });
      }
    }
    const d = await data.charger();
    const gare = data.trouverGare(d, saisie);
    if (!gare) return i.editReply("Gare introuvable. Commencez à taper son nom pour voir les suggestions.");
    const cie = i.options.getString("compagnie");
    const L = trafic.spot(d, cleGare(gare), maintenant(), { compagnie: cie });
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle(`Spot · ${gare}`);
    if (!L.length) return i.editReply({ embeds: [e.setDescription("Aucun train de nos compagnies à quai ni attendu dans les 45 prochaines minutes.")] });
    const texte = L.slice(0, 15)
      .map((x) => {
        const c = x.circ;
        const quand = x.etat === "quai" ? `à quai jusqu'à ${hhmm(x.dep)}` : `arrive à ${hhmm(x.arr)} (dans ${x.dans} min)`;
        return `${c.retard > 0 ? "🟠" : "🟢"} **${GAMMES[c.gamme] || "Train"} ${c.numero}** · ${c.compagnie.nom} · vers ${c.arrets[c.arrets.length - 1].gare} · ${quand}${c.retard > 0 ? ` (+${c.retard} min)` : ""}`;
      })
      .join("\n") + (L.length > 15 ? `\n… et ${L.length - 15} autres` : "");
    try {
      const cies = d.compagnies.filter((c) => L.some((x) => x.circ.compagnie.id === c.id));
      const png = await planche.rendre(gare, L, await data.flottes(cies));
      e.setDescription(L.length > 8 ? texte.split("\n").slice(8).join("\n") : null).setImage("attachment://spot.png");
      return await i.editReply({ embeds: [e], files: [new AttachmentBuilder(png, { name: "spot.png" })] });
    } catch (err) {
      console.error("[spot] planche :", err.message);
      return await i.editReply({ embeds: [e.setDescription(texte)] });
    }
  },
};
