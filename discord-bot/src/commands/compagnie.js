"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const config = require("../config");
const trafic = require("../trafic");
const { maintenant } = require("../temps");

const GAMMES = { express: "Express", regio: "Régio", navette: "Navette", nuit: "Nuit", autre: "Autres" };

module.exports = {
  data: new SlashCommandBuilder()
    .setName("compagnie")
    .setDescription("Fiche d'une compagnie : trains, retards, gares, flotte")
    .addStringOption((o) => {
      o.setName("compagnie").setDescription("La compagnie (la première par défaut)");
      for (const c of config.compagnies) o.addChoices({ name: c.nom, value: c.id });
      return o;
    }),

  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const id = i.options.getString("compagnie");
    const co = d.compagnies.find((c) => c.id === id) || d.compagnies[0];
    if (!co) return i.editReply("Aucune compagnie configurée : renseignez COMPANY_1_NAME / COMPANY_1_KEY dans le fichier .env.");
    const now = maintenant();
    const e = new EmbedBuilder().setColor(parseInt(String(co.couleur).replace("#", ""), 16) || 0xc8461c).setTitle(co.nom);
    if (!co.ok) return i.editReply({ embeds: [e.setDescription(`🔴 API indisponible : ${co.erreur}${co.perime ? "\nDonnées précédentes conservées." : ""}`)] });

    const toutes = d.circulations.filter((c) => c.compagnie.id === co.id);
    /* un train qui roule aujourd'hui et demain n'est compté qu'une fois */
    const vus = new Set();
    const circ = toutes.filter((c) => { const k = trafic.cleTrain(c); if (vus.has(k)) return false; vus.add(k); return true; });
    const enLigne = trafic.enLigne(d, now, { compagnie: co.id });
    const retards = trafic.retards(d, now, { compagnie: co.id });
    const gares = new Set(), termini = new Map(), gammes = new Map();
    for (const c of circ) {
      for (const a of c.arrets) gares.add(a.cle);
      const t = c.arrets[c.arrets.length - 1].gare;
      termini.set(t, (termini.get(t) || 0) + 1);
      gammes.set(c.gamme, (gammes.get(c.gamme) || 0) + 1);
    }
    const top = [...termini].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([g, n]) => `${g} (${n})`).join(" · ");
    const moy = retards.length ? Math.round(retards.reduce((s, x) => s + x.retard, 0) / retards.length) : 0;

    e.addFields(
      { name: "Trains au programme", value: `**${circ.length}** trains${toutes.length > circ.length ? ` (${toutes.length} circulations aujourd'hui + demain)` : ""}\n` + ([...gammes].sort((a, b) => b[1] - a[1]).map(([g, n]) => `${GAMMES[g] || g} ${n}`).join(" · ") || "—"), inline: true },
      { name: "En ligne maintenant", value: `**${enLigne.length}**\n${retards.length ? `🟠 ${retards.length} en retard (moy. ${moy} min, max ${retards[0].retard})` : "🟢 tous à l'heure"}`, inline: true },
      { name: "Réseau", value: `**${gares.size}** gares desservies` , inline: true }
    );
    if (top) e.addFields({ name: "Terminus les plus fréquents", value: top });
    try {
      const f = (await data.flottes([co]))[co.id];
      if (f && !f.erreur && f.source === "api") {
        const total = f.engins.reduce((s, x) => s + x.quantite, 0);
        const perso = f.engins.filter((x) => x.perso).length;
        e.addFields({ name: "Flotte", value: `**${total}** engins · ${f.engins.length} modèles${perso ? ` · ${perso} en livrée perso` : ""}\nDétail : \`/flotte\`` });
      }
    } catch { /* flotte facultative */ }
    await i.editReply({ embeds: [e] });
  },
};
