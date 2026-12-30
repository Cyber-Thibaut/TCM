"use strict";
const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder } = require("discord.js");
const data = require("../data");
const config = require("../config");
const trafic = require("../trafic");
const carte = require("../carte");
const { hhmm, maintenant } = require("../temps");

const GAMMES = { express: "Express", regio: "Régio", navette: "Navette", nuit: "Nuit", autre: "Train" };

module.exports = {
  data: new SlashCommandBuilder()
    .setName("en-ligne")
    .setDescription("Trains en circulation, placés sur une carte")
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
    const now = maintenant();
    const cie = i.options.getString("compagnie");
    const region = i.options.getString("region");
    const trains = carte.trainsDeRegion(trafic.enLigne(d, now, { compagnie: cie, attente: true }), region);
    if (!trains.length) return i.editReply(region ? `Aucun train en circulation dans cette région (${carte.REGIONS[region].nom}).` : "Aucun train en circulation pour le moment.");
    const { png, sansPosition } = await carte.rendreEnLigne(d, trains, { compagnie: cie, region, now });
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle("Trains en ligne").setImage("attachment://en-ligne.png");
    /* « en attente » : le jeu signale le train, mais il est avant son premier départ ou après son terminus */
    const nAttente = trains.filter((t) => t.attente).length;
    const nGare = trains.filter((t) => t.aQuai && !t.attente).length;
    trains.sort((a, b) => (a.attente ? 1 : 0) - (b.attente ? 1 : 0));
    e.setDescription(
      `**${trains.length - nGare - nAttente} en route** · **${nGare} à quai (arrêt)**${nAttente ? ` · **${nAttente} en attente**` : ""}\n` +
      trains
        .slice(0, 12)
        .map((t) => {
          const c = t.circ;
          const ou = t.attente === "depart" ? `en attente à ${t.precedent.gare}, départ ${hhmm(t.heure)}` : t.attente === "arrive" ? `arrivé à ${t.precedent.gare}` : t.aQuai ? `à ${t.precedent.gare}` : `${t.precedent.gare} → ${t.suivant.gare}`;
          return `${c.retard > 0 ? "🟠" : "🟢"} **${GAMMES[c.gamme] || "Train"} ${c.numero}** · ${c.compagnie.nom} · vers ${c.arrets[c.arrets.length - 1].gare} · ${ou}${c.retard > 0 ? ` (+${c.retard} min)` : ""}${t.theorique ? " ≈" : ""}`;
        })
        .join("\n") + (trains.length > 12 ? `\n… et ${trains.length - 12} autres sur la carte` : "")
    );
    const notes = ["≈ position selon l'horaire : le jeu ne signale pas ce train en circulation"];
    if (sansPosition.length) notes.push(`${sansPosition.length} gare(s) sans position connue`);
    e.setFooter({ text: notes.join(" · ") });
    await i.editReply({ embeds: [e], files: [new AttachmentBuilder(png, { name: "en-ligne.png" })] });
  },
};
