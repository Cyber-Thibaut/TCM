"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const config = require("../config");
const trafic = require("../trafic");
const { hhmm, maintenant } = require("../temps");

const GAMMES = { express: "Express", regio: "Régio", navette: "Navette", nuit: "Nuit", autre: "Train" };

module.exports = {
  data: new SlashCommandBuilder()
    .setName("retards")
    .setDescription("Trains en retard en ce moment, toutes compagnies")
    .addStringOption((o) => {
      o.setName("compagnie").setDescription("Limiter à une compagnie");
      for (const c of config.compagnies) o.addChoices({ name: c.nom, value: c.id });
      return o;
    })
    .addIntegerOption((o) => o.setName("minutes").setDescription("Retard minimum en minutes (1 par défaut)").setMinValue(1).setMaxValue(240)),

  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const now = maintenant();
    const cie = i.options.getString("compagnie");
    const liste = trafic.retards(d, now, { compagnie: cie, mini: i.options.getInteger("minutes") || 1 });
    const e = new EmbedBuilder().setColor(liste.length ? 0xe36b4a : 0x4caf50).setTitle("Retards");
    const pct = trafic.ponctualite(d, now).filter((p) => !cie || p.compagnie.id === cie);
    e.setDescription(
      pct.map((p) => (!p.compagnie.ok ? `🔴 **${p.compagnie.nom}** : API indisponible` : `${p.enRetard ? "🟠" : "🟢"} **${p.compagnie.nom}** : ${p.enRetard} train${p.enRetard > 1 ? "s" : ""} en retard sur ${p.enLigne} en ligne (${p.enRoute} en route, ${p.enGare} en gare)`)).join("\n") || "Aucune compagnie."
    );
    if (!liste.length) e.addFields({ name: "Tout est à l'heure", value: "Aucun train en retard pour le moment." });
    for (const co of d.compagnies.filter((c) => !cie || c.id === cie)) {
      const l = liste.filter((x) => x.circ.compagnie.id === co.id).slice(0, 8);
      if (!l.length) continue;
      e.addFields({
        name: co.nom,
        value: l
          .map((x) => {
            const prochain = x.position && !x.position.aQuai ? ` · vers ${x.position.suivant.gare}` : x.position && x.position.aQuai ? ` · à ${x.position.precedent.gare}` : "";
            return `**+${x.retard} min** · ${GAMMES[x.circ.gamme] || "Train"} ${x.circ.numero} → ${x.terminus.gare} (prévu ${hhmm(x.terminus.arr ?? x.terminus.dep)})${prochain}`;
          })
          .join("\n")
          .slice(0, 1020),
      });
    }
    e.setFooter({ text: "Retard mesuré à l'arrivée terminus (heure estimée du jeu)" });
    await i.editReply({ embeds: [e] });
  },
};
