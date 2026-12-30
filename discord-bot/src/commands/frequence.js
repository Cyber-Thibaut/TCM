"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const stats = require("../stats");
const { maintenant, hhmm, cleGare, duree } = require("../temps");
const { optCompagnie, optGare, autoGare, barre } = require("./_stats");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("frequence")
    .setDescription("Combien de trains par heure entre deux gares")
    .addStringOption((o) => optGare(o, "depart", "Gare de départ"))
    .addStringOption((o) => optGare(o, "arrivee", "Gare d'arrivée"))
    .addStringOption((o) => optCompagnie(o)),
  autocomplete: autoGare,
  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const a = data.trouverGare(d, i.options.getString("depart")), b = data.trouverGare(d, i.options.getString("arrivee"));
    if (!a || !b) return i.editReply("Gare introuvable. Commencez à taper son nom pour voir les suggestions.");
    const now = maintenant();
    const f = stats.frequence(d, cleGare(a), cleGare(b), now, 24, i.options.getString("compagnie"));
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle(`${a} → ${b}`);
    if (!f.deps.length) return i.editReply({ embeds: [e.setDescription("Aucun train direct dans les 24 prochaines heures (sans correspondance). Essayez `/itineraire`.")] });
    const parH = new Map();
    for (const x of f.deps) { const h = Math.floor(x.t / 60); parH.set(h, (parH.get(h) || 0) + 1); }
    const max = Math.max(...parH.values());
    const lignes = [...parH.entries()].sort((x, y) => x[0] - y[0]).map(([h, n]) => `${String(h % 24).padStart(2, "0")} h ${barre(n, max).padEnd(18)} ${n}`);
    const dm = Math.round(f.deps.reduce((s, x) => s + x.duree, 0) / f.deps.length);
    e.setDescription(`**${f.deps.length} train${f.deps.length > 1 ? "s" : ""}** directs dans les 24 h · durée moyenne ${duree(dm)}${f.moyen ? `\nUn train toutes les **${f.moyen} min** en moyenne, au plus ${f.maxEcart} min d'attente` : ""}\nPremier ${hhmm(f.deps[0].t)} · dernier ${hhmm(f.deps[f.deps.length - 1].t)}\n\`\`\`\n${lignes.join("\n")}\n\`\`\``);
    e.addFields({ name: "Prochains départs", value: f.deps.slice(0, 5).map((x) => `**${hhmm(x.t)}** → ${hhmm(x.arr)} · ${x.c.compagnie.nom} ${x.c.numero}`).join("\n") });
    await i.editReply({ embeds: [e] });
  },
};
