"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const stats = require("../stats");
const config = require("../config");
const { maintenant } = require("../temps");

const choix = (o, nom) => { o.setName(nom).setDescription(nom === "premiere" ? "Première compagnie" : "Deuxième compagnie").setRequired(true); for (const c of config.compagnies) o.addChoices({ name: c.nom, value: c.id }); return o; };

module.exports = {
  data: new SlashCommandBuilder()
    .setName("duel")
    .setDescription("Deux compagnies face à face : trains, gares, ponctualité, flotte")
    .addStringOption((o) => choix(o, "premiere"))
    .addStringOption((o) => choix(o, "deuxieme")),
  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const A = d.compagnies.find((c) => c.id === i.options.getString("premiere")), B = d.compagnies.find((c) => c.id === i.options.getString("deuxieme"));
    if (!A || !B || A.id === B.id) return i.editReply("Choisissez deux compagnies différentes.");
    const now = maintenant();
    const ra = stats.resume(d, A.id, now), rb = stats.resume(d, B.id, now);
    let fa = null, fb = null;
    try { const f = await data.flottes([A, B]); const n = (x) => (x && x.engins ? x.engins.reduce((s, e) => s + (e.quantite || e.nombre || e.qty || 1), 0) : null); fa = n(f[A.id]); fb = n(f[B.id]); } catch { /* flotte facultative */ }
    const pc = (r) => (r.enLigne ? Math.round(((r.enLigne - r.retards) / r.enLigne) * 100) + " %" : "—");
    const lignes = [
      ["Trains au programme", ra.trains, rb.trains],
      ["Gares desservies", ra.gares, rb.gares],
      ["En ligne maintenant", ra.enLigne, rb.enLigne],
      ["À l'heure", pc(ra), pc(rb)],
      ["Modèles de rames en service", ra.materiels, rb.materiels],
      ...(fa != null || fb != null ? [["Engins en flotte", fa ?? "—", fb ?? "—"]] : []),
    ];
    const num = (x) => (typeof x === "number" ? x : -1);
    let pa = 0, pb = 0;
    const fmt = (v, w, l) => (l ? `**${v}**` : String(v));
    const L = lignes.map(([nom, a, b]) => { const gagne = num(a) > num(b) ? 1 : num(b) > num(a) ? 2 : 0; if (gagne === 1) pa++; if (gagne === 2) pb++; return `**${nom}**\n${fmt(a, 0, gagne === 1)}  ·  ${fmt(b, 0, gagne === 2)}`; });
    const e = new EmbedBuilder().setColor(parseInt(String(A.couleur).replace("#", ""), 16) || 0xc8461c).setTitle(`${A.nom}  ⚔️  ${B.nom}`).setDescription(L.join("\n\n"));
    e.addFields({ name: "Verdict", value: pa === pb ? `Match nul (${pa} – ${pb})` : `**${pa > pb ? A.nom : B.nom}** l'emporte ${Math.max(pa, pb)} – ${Math.min(pa, pb)}` });
    e.setFooter({ text: `${A.nom} · ${B.nom} dans cet ordre, le meilleur en gras` });
    await i.editReply({ embeds: [e] });
  },
};
