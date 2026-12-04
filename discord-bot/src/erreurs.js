"use strict";
const { EmbedBuilder } = require("discord.js");

/* Comme printerror de SpoTE : journal console (fichier:ligne) + embed rouge. */
function erreurEmbed(e) {
  const ligne = ((e && e.stack) || "").split("\n").find((l) => l.includes("src")) || "";
  console.error("[erreur]", ligne.trim(), e && e.message);
  return new EmbedBuilder().setColor(0xff0000).setTitle("Erreur").setDescription("```" + String((e && e.message) || e).slice(0, 1500) + "```");
}
module.exports = { erreurEmbed };
