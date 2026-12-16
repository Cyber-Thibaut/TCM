"use strict";
const { SlashCommandBuilder, PermissionFlagsBits, AttachmentBuilder, MessageFlags } = require("discord.js");
const data = require("../data");
const { requeteNoms } = require("../gares-jeu");

/* À lancer après chaque mise à jour du jeu : liste les gares sans position sûre (ni manuelle, ni OpenStreetMap,
   ni gares.json / liste SNCF) et fournit la requête Overpass pour ces gares uniquement. */
module.exports = {
  data: new SlashCommandBuilder()
    .setName("gares-controle")
    .setDescription("Contrôle des positions de gares (administrateurs)")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  async execute(i) {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const d = await data.charger();
    const noms = data.nomsDeGares(d);
    const sures = noms.filter((n) => data.positionConnue(n));
    const approx = noms.filter((n) => !data.positionConnue(n) && data.coordonnees(n));
    const sans = noms.filter((n) => !data.coordonnees(n));
    const liste = (a) => (a.length ? a.slice(0, 40).join(", ") + (a.length > 40 ? ` … (+${a.length - 40})` : "") : "aucune");
    const aVerifier = [...sans, ...approx];
    const texte = [
      `**${noms.length}** gares · **${sures.length}** positions sûres · **${approx.length}** approximatives · **${sans.length}** inconnues`,
      `Inconnues : ${liste(sans)}`,
      `Approximatives : ${liste(approx)}`,
      aVerifier.length ? "Requête Overpass jointe : collez-la dans https://overpass-turbo.eu/, exportez le CSV, puis `node scripts/gares-jeu-import.js gares.json export.csv`." : "Rien à corriger.",
    ].join("\n");
    const files = aVerifier.length ? [new AttachmentBuilder(Buffer.from(requeteNoms(aVerifier)), { name: "gares-overpass.txt" })] : [];
    await i.editReply({ content: texte.slice(0, 1990), files });
  },
};
