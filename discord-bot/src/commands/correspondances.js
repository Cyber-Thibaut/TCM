"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const trafic = require("../trafic");
const { hhmm, maintenant } = require("../temps");

const GAMMES = { express: "Express", regio: "Régio", navette: "Navette", nuit: "Nuit", autre: "Train" };
const lib = (c) => `${GAMMES[c.gamme] || "Train"} ${c.numero} (${c.compagnie.nom})`;

module.exports = {
  data: new SlashCommandBuilder()
    .setName("correspondances")
    .setDescription("Correspondances à une gare entre les compagnies")
    .addStringOption((o) => o.setName("gare").setDescription("Nom de la gare").setRequired(true).setAutocomplete(true))
    .addIntegerOption((o) => o.setName("attente").setDescription("Attente maximale en minutes (45 par défaut)").setMinValue(5).setMaxValue(180))
    .addBooleanOption((o) => o.setName("meme_compagnie").setDescription("Inclure aussi les correspondances au sein d'une même compagnie")),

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
    const now = maintenant();
    const max = i.options.getInteger("attente") || 45;
    const toutes = !!i.options.getBoolean("meme_compagnie");
    const res = trafic.correspondances(d, gare, now, { max, toutes, mini: data.correspondanceMin });
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle(`Correspondances à ${gare}`);
    const info = data.infosQuais(gare);
    e.setDescription(`${toutes ? "Toutes les correspondances" : "Correspondances entre compagnies différentes"} · attente de ${data.correspondanceMin(require("../temps").cleGare(gare))} à ${max} min${info ? "\n" + info : ""}`);
    if (!res.length) {
      e.addFields({ name: "Aucune", value: toutes ? "Aucune correspondance dans les prochaines heures." : "Aucune correspondance entre compagnies. Essayez `meme_compagnie` ou augmentez l'attente." });
    }
    for (const r of res.slice(0, 8)) {
      const a = r.arrivee;
      e.addFields({
        name: `${hhmm(a.heure)}${a.heure > a.prevu ? ` (prévu ${hhmm(a.prevu)})` : ""} · ${lib(a.c)} de ${a.origine.gare}`.slice(0, 250),
        value: r.correspondances
          .slice(0, 4)
          .map((x) => {
            const v = data.voie(gare, x.c, d);
            return `➜ **${hhmm(x.heure)}** ${lib(x.c)} vers ${x.contre.gare} · ${x.attente} min${v ? ` · voie ${v}` : ""}`;
          })
          .join("\n")
          .slice(0, 1020),
      });
    }
    if (res.length > 8) e.setFooter({ text: `${res.length - 8} arrivée(s) de plus non affichée(s)` });
    await i.editReply({ embeds: [e] });
  },
};
