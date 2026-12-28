"use strict";
const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const data = require("../data");
const piques = require("../piques");
const { creerPlanificateur } = require("../planner");
const { prixTrajet, euros } = require("../prix");
const { hhmm, duree, parseHeure, maintenant, cleGare } = require("../temps");

const HORIZON_H = 72; /* un trajet long avec correspondances de nuit dépasse vite 48 h */
const GAMMES = { express: "Express", regio: "Régio", navette: "Navette", nuit: "Nuit", autre: "Train" };

async function autoGares(i) {
  const d = data.instantane();
  const q = i.options.getFocused().toLowerCase();
  const noms = data.nomsDeGares(d).filter((n) => n.toLowerCase().includes(q) || data.trouverGare(d, q) === n);
  await i.respond(noms.slice(0, 25).map((n) => ({ name: n, value: n })));
}

function decrire(j) {
  const lignes = [];
  let prec = null;
  for (const l of j.legs) {
    if (l.type === "pied") {
      lignes.push(`🚶 Correspondance à pied : ${l.min} min`);
      continue;
    }
    if (prec && prec.type === "train") lignes.push(`⏱ Correspondance à **${l.de.gare}** : ${l.de.d - prec.vers.a} min`);
    lignes.push(
      `**${l.de.estime ? "≈" : ""}${hhmm(l.de.d)}** ${l.de.gare}\n┃ ${GAMMES[l.c.gamme] || "Train"} ${l.c.numero} · *${l.c.compagnie.nom}*\n**${l.vers.estime ? "≈" : ""}${hhmm(l.vers.a)}** ${l.vers.gare}`
    );
    prec = l;
  }
  return lignes.join("\n");
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName("itineraire")
    .setDescription("Rechercher un trajet en mêlant les compagnies")
    .addStringOption((o) => o.setName("depart").setDescription("Gare de départ").setRequired(true).setAutocomplete(true))
    .addStringOption((o) => o.setName("arrivee").setDescription("Gare d'arrivée").setRequired(true).setAutocomplete(true))
    .addStringOption((o) => o.setName("heure").setDescription("Partir à partir de (HH:mm, par défaut maintenant)")),

  autocomplete: autoGares,

  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const de = data.trouverGare(d, i.options.getString("depart"));
    const vers = data.trouverGare(d, i.options.getString("arrivee"));
    if (!de || !vers) return i.editReply("Gare de départ ou d'arrivée introuvable.");
    if (cleGare(de) === cleGare(vers)) return i.editReply("Le départ et l'arrivée sont identiques.");
    const saisie = i.options.getString("heure");
    let depuis = maintenant();
    if (saisie) {
      const p = parseHeure(saisie);
      if (p == null) return i.editReply("Heure invalide : écrivez par exemple `08:30`.");
      depuis = p;
      if (p < maintenant()) depuis = p + 1440; /* demain */
    }
    const plan = creerPlanificateur(d.circulations, {
      correspondanceMin: data.correspondanceMin,
      aPied: data.gares.a_pied || [],
      repeter: { depuis, jusqua: depuis + HORIZON_H * 60 },
    });
    const res = plan.chercher(de, vers, depuis, 3);
    if (!res.length) {
      /* aide au diagnostic : un des deux côtés n'est peut-être desservi par aucun train */
      const kd = cleGare(de), kv = cleGare(vers);
      const part = d.circulations.filter((c) => c.arrets.some((a, n) => a.cle === kd && n < c.arrets.length - 1)).length;
      const arrive = d.circulations.filter((c) => c.arrets.some((a, n) => a.cle === kv && n > 0)).length;
      const indice = !part ? `\nAucun train ne part de **${de}** dans les horaires connus.` : !arrive ? `\nAucun train n'arrive à **${vers}** dans les horaires connus.` : `\n${part} train(s) partent de **${de}** et ${arrive} arrivent à **${vers}**, mais aucune combinaison ne les relie (correspondances impossibles ou trop longues).`;
      return i.editReply(`Aucun trajet trouvé de **${de}** à **${vers}** dans les prochaines ${HORIZON_H} heures.${indice}${(() => { const p = piques.pique(i, 0.6, "introuvable"); return p ? `\n*${p}*` : ""; })()}`);
    }
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle(`${de} → ${vers}`);
    if (res.some((j) => j.legs.some((l) => l.type === "train" && (l.de.estime || l.vers.estime))))
      e.setDescription("≈ heure estimée : l'API ne donne pas l'horaire de cet arrêt intermédiaire.");
    res.forEach((j, n) => {
      const cies = [...new Set(j.legs.filter((l) => l.type === "train").map((l) => l.c.compagnie.nom))];
      e.addFields({
        name: `${n + 1}. ${hhmm(j.depart)} → ${hhmm(j.arrivee)} · ${duree(j.arrivee - j.depart)} · ${j.correspondances ? j.correspondances + " corresp." : "direct"}`,
        value: (decrire(j) + `\n💶 2de **${euros(prixTrajet(j).seconde)}** · 1re ${euros(prixTrajet(j).premiere)}\n_${cies.join(" + ")}_`).slice(0, 1020),
      });
    });
    const absentes = d.compagnies.filter((c) => !c.ok);
    if (absentes.length) e.setFooter({ text: "API indisponible : " + absentes.map((c) => c.nom).join(", ") });
    await i.editReply({ embeds: [e] });
  },
};
