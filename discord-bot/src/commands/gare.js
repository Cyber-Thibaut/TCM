"use strict";
const { SlashCommandBuilder, AttachmentBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const data = require("../data");
const config = require("../config");
const panneau = require("../panneau");
const { cleGare, parseHeure, maintenant } = require("../temps");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("gare")
    .setDescription("Panneau de gare : prochains départs ou arrivées")
    .addStringOption((o) => o.setName("gare").setDescription("Nom de la gare").setRequired(true).setAutocomplete(true))
    .addStringOption((o) =>
      o.setName("type").setDescription("Départs (par défaut) ou arrivées").addChoices({ name: "Départs", value: "departs" }, { name: "Arrivées", value: "arrivees" })
    )
    .addStringOption((o) => {
      o.setName("compagnie").setDescription("Limiter à une compagnie");
      for (const c of config.compagnies) o.addChoices({ name: c.nom, value: c.id });
      return o;
    })
    .addIntegerOption((o) => o.setName("nombre").setDescription("Nombre de trains (1 à 12)").setMinValue(1).setMaxValue(12))
    .addStringOption((o) => o.setName("heure").setDescription("À partir de (HH:mm, par défaut maintenant)")),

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
    let depuis = null;
    const saisie = i.options.getString("heure");
    if (saisie) {
      const p = parseHeure(saisie);
      if (p == null) return i.editReply("Heure invalide : écrivez par exemple `08:30`.");
      depuis = p < maintenant() ? p + 1440 : p; /* heure passée = demain */
    }
    await i.editReply(await construire(d, { gare, mode: i.options.getString("type") || "departs", cie: i.options.getString("compagnie"), n: i.options.getInteger("nombre") || 8, depuis }));
  },

  /* Boutons sous le panneau : Départs / Arrivées / Actualiser */
  async bouton(i) {
    const [, mode, cle, cie, n, depuis] = i.customId.split("|");
    await i.deferUpdate();
    const d = await data.charger(true);
    const gare = data.trouverGare(d, cle);
    if (!gare) return i.followUp({ content: "Gare introuvable.", flags: 64 });
    await i.editReply(await construire(d, { gare, mode, cie: cie || null, n: +n || 8, depuis: depuis === "" ? null : +depuis }));
  },
};

async function construire(d, { gare, mode, cie, n, depuis }) {
  const { png, rows } = await panneau.rendre(d, gare, mode, { n, compagnie: cie, depuis: depuis ?? undefined });
  const e = new EmbedBuilder().setColor(0xc8461c).setImage("attachment://panneau.png");
  /* Qui dessert cette gare ? (toutes les compagnies, pas seulement celles du panneau) */
  const k = cleGare(gare);
  const lignes = d.compagnies
    .filter((c) => !cie || c.id === cie)
    .map((c) => {
      if (!c.ok) return `🔴 ${c.nom} : API indisponible`;
      const total = d.circulations.filter((x) => x.compagnie.id === c.id && x.arrets.some((a) => a.cle === k)).length;
      const affiches = rows.filter((r) => r.circ.compagnie.id === c.id).length;
      return total ? `🟢 ${c.nom} : ${affiches} affiché${affiches > 1 ? "s" : ""} sur ${total} circulations` : `⚪ ${c.nom} : ne dessert pas cette gare`;
    });
  if (lignes.length) e.setDescription(lignes.join("\n"));
  const id = (m) => ["gare", m, k, cie || "", n, depuis ?? ""].join("|").slice(0, 100);
  const boutons = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(id("departs")).setLabel("Départs").setEmoji("🚆").setStyle(mode === "departs" ? ButtonStyle.Primary : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(id("arrivees")).setLabel("Arrivées").setEmoji("🛬").setStyle(mode === "arrivees" ? ButtonStyle.Primary : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(id(mode) + "|r").setLabel("Actualiser").setEmoji("🔄").setStyle(ButtonStyle.Secondary)
  );
  return { embeds: [e], files: [new AttachmentBuilder(png, { name: "panneau.png" })], components: [boutons] };
}
