"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const stats = require("../stats");
const { maintenant } = require("../temps");
const { optCompagnie, barre } = require("./_stats");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("pointe")
    .setDescription("Le nombre de trains en ligne heure par heure sur les 24 prochaines heures")
    .addStringOption((o) => optCompagnie(o)),
  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const cie = i.options.getString("compagnie");
    const p = stats.pointe(d, maintenant(), { compagnie: cie });
    const max = Math.max(...p.map((x) => x.total));
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle("Heures de pointe" + (cie ? " · " + (d.compagnies.find((c) => c.id === cie) || {}).nom : ""));
    if (!max) return i.editReply({ embeds: [e.setDescription("Aucun train prévu dans les 24 prochaines heures.")] });
    const top = p.reduce((m, x) => (x.total > m.total ? x : m), p[0]);
    e.setDescription(`Trains en ligne à chaque heure pleine, d'après les horaires. **Pointe : ${String(Math.floor(top.t / 60) % 24).padStart(2, "0")} h avec ${top.total} trains.**\n\`\`\`\n${p.map((x) => `${String(Math.floor(x.t / 60) % 24).padStart(2, "0")} h ${barre(x.total, max, 24).padEnd(24)} ${x.total}`).join("\n")}\n\`\`\``);
    e.setFooter({ text: "Estimation d'après les horaires, retards non pris en compte" });
    await i.editReply({ embeds: [e] });
  },
};
