"use strict";
const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder } = require("discord.js");
const data = require("../data");
const config = require("../config");
const sillons = require("../sillons");
const { maintenant, parseHeure, hhmm } = require("../temps");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("sillons")
    .setDescription("Graphique des sillons d'un axe : temps en abscisse, gares en ordonnée, tous les trains")
    .addStringOption((o) => {
      o.setName("axe").setDescription("Axe à tracer").setRequired(true);
      for (const a of sillons.axes().slice(0, 25)) o.addChoices({ name: a.nom.slice(0, 100), value: a.id });
      return o;
    })
    .addStringOption((o) => o.setName("heure").setDescription("Heure de début, ex. 08:00 (par défaut : l'heure actuelle)"))
    .addIntegerOption((o) => o.setName("duree").setDescription("Durée en heures (6 par défaut)").setMinValue(1).setMaxValue(24))
    .addStringOption((o) => o.setName("jour").setDescription("Aujourd'hui (par défaut) ou demain").addChoices({ name: "Aujourd'hui", value: "0" }, { name: "Demain", value: "1" }))
    .addStringOption((o) => {
      o.setName("compagnie").setDescription("Limiter à une compagnie");
      for (const c of config.compagnies) o.addChoices({ name: c.nom, value: c.id });
      return o;
    }),
  async execute(i) {
    await i.deferReply();
    const axe = sillons.axes().find((a) => a.id === i.options.getString("axe"));
    if (!axe) return i.editReply("Axe inconnu.");
    const saisie = i.options.getString("heure");
    const h = saisie ? parseHeure(saisie) : null;
    if (saisie && h == null) return i.editReply("Heure illisible : écris par exemple `08:00`.");
    const choixJour = i.options.getString("jour");
    const mnt = maintenant();
    const base = h != null ? h : Math.max(0, Math.floor((mnt - 30) / 60) * 60);
    /* Sans jour précisé : une heure déjà passée aujourd'hui = demain (comme /gare) */
    const jour = choixJour != null ? +choixJour : h != null && h < mnt - 30 ? 1 : 0;
    const debut = base + jour * 1440;
    const duree = (i.options.getInteger("duree") || 6) * 60;
    const fin = Math.min(debut + duree, 2 * 1440);
    const quand = jour ? "demain" : "aujourd'hui";
    const d = await data.charger();
    const r = await sillons.rendre(d, axe, { debut, fin, compagnie: i.options.getString("compagnie"), jour });
    if (!r.trains) {
      const autre = jour ? null : await sillons.rendre(d, axe, { debut: debut + 1440 - (debut % 1440), fin: debut + 1440 - (debut % 1440) + 1440, compagnie: i.options.getString("compagnie") }).catch(() => null);
      const dem = autre && autre.trains ? ` Il y en a ${autre.trains} demain : relance avec \`jour\` = Demain.` : "";
      return i.editReply(`Aucun train des compagnies sur « ${axe.nom} » ${quand} entre ${hhmm(debut)} et ${hhmm(fin)}.${dem} Sinon essaie une plage plus large avec \`duree\`.`);
    }
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle(`Sillons · ${axe.nom} · ${quand}`).setImage("attachment://sillons.png");
    if (r.manquantes.length) e.setFooter({ text: `Gares de l'axe sans aucun train : ${r.manquantes.slice(0, 6).join(", ")}${r.manquantes.length > 6 ? "…" : ""}` });
    await i.editReply({ embeds: [e], files: [new AttachmentBuilder(r.png, { name: "sillons.png" })] });
  },
};
