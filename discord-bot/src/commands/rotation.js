"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const stats = require("../stats");
const { maintenant, hhmm, duree } = require("../temps");
const { jour } = require("./_stats");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("rotation")
    .setDescription("La journée d'une rame : tous ses trains, ses repos et ses ruptures")
    .addStringOption((o) => o.setName("rame").setDescription("Nom de la rame, ex. RGL 27").setRequired(true).setAutocomplete(true)),
  async autocomplete(i) {
    const d = data.instantane();
    const q = i.options.getFocused().toLowerCase();
    const noms = [...new Set(d.circulations.map((c) => c.materiel).filter(Boolean))].filter((n) => n.toLowerCase().includes(q)).sort();
    await i.respond(noms.slice(0, 25).map((n) => ({ name: n, value: n })));
  },
  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const r = stats.rotation(d, i.options.getString("rame").trim(), maintenant() - 120);
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle(`Rotation · ${r.nom}`);
    if (!r.lignes.length) return i.editReply({ embeds: [e.setDescription("Aucun train pour cette rame (nom exact du matériel, ex. `RGL 27`).")] });
    const rup = r.lignes.filter((x) => x.rupture).length;
    const L = r.lignes.slice(0, 18).map((x) => `${x.rupture ? `⚠️ *arrivée précédente à ${x.rupture}*\n` : x.repos > 0 ? `· repos ${duree(x.repos)}\n` : ""}**${hhmm(x.t)}${jour(x.t)}** ${x.depuis} → ${x.vers} (${hhmm(x.tFin)}) · ${x.c.compagnie.nom} ${x.c.numero}`);
    e.setDescription(`**${r.lignes.length}** train${r.lignes.length > 1 ? "s" : ""} à venir${rup ? ` · ⚠️ **${rup} rupture${rup > 1 ? "s" : ""}** : la rame ne peut pas enchaîner` : " · enchaînement cohérent"}\n\n${L.join("\n")}${r.lignes.length > 18 ? `\n… et ${r.lignes.length - 18} autres` : ""}`.slice(0, 4000));
    await i.editReply({ embeds: [e] });
  },
};
