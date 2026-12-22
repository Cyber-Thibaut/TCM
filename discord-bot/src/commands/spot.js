"use strict";
/* /spot : trains en circulation sur Train Empire, lus directement sur le site du jeu (plus de page PHP intermédiaire). */
const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const config = require("../config");
const spot = require("../spot");
const data = require("../data");
const trafic = require("../trafic");
const planche = require("../spot-gare");
const { cleGare, maintenant, hhmm } = require("../temps");
const { erreurEmbed } = require("../erreurs");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("spot")
    .setDescription("Trains en circulation sur Train Empire, ou de nos compagnies dans une gare")
    .addStringOption((o) =>
      o
        .setName("taille")
        .setDescription("Taille des rames sur l'image (normale par défaut)")
        .addChoices({ name: "Rame entière (réduite pour tout voir)", value: "entiere" }, { name: "Normale", value: "normale" }, { name: "Grande (gros plan)", value: "grande" })
    )
    .addStringOption((o) => o.setName("gare").setDescription("Trains de NOS compagnies à quai ou attendus dans cette gare").setAutocomplete(true))
    .addStringOption((o) => {
      o.setName("compagnie").setDescription("Avec une gare : limiter à une compagnie");
      for (const c of config.compagnies) o.addChoices({ name: c.nom, value: c.id });
      return o;
    }),

  async autocomplete(i) {
    const d = data.instantane();
    const q = i.options.getFocused().toLowerCase();
    const noms = data.nomsDeGares(d).filter((n) => n.toLowerCase().includes(q) || data.trouverGare(d, q) === n);
    await i.respond(noms.slice(0, 25).map((n) => ({ name: n, value: n })));
  },

  async execute(i) {
    await i.deferReply();
    const saisie = i.options.getString("gare");
    if (saisie) return i.editReply(await construireGare(saisie, i.options.getString("compagnie")));
    await i.editReply(await construire(false, i.options.getString("taille") || "normale"));
  },

  /* Bouton « Actualiser » sous le message (garde la taille choisie) */
  async bouton(i) {
    await i.deferUpdate();
    await i.editReply(await construire(true, i.customId.split("|")[2] || "normale"));
  },
};

async function construire(forcer, taille) {
  const bouton = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("spot|r|" + taille).setLabel("Actualiser").setEmoji("🔄").setStyle(ButtonStyle.Secondary));
  let r;
  try {
    r = await spot.lire(forcer);
  } catch (e) {
    return { embeds: [erreurEmbed(e)], files: [], attachments: [], components: [bouton] };
  }
  const e = new EmbedBuilder()
    .setColor(0xc8461c)
    .setTitle("🚆 Trains en circulation")
    .setURL(config.spot.source)
    .setTimestamp(r.quand);
  if (!r.trains.length) {
    e.setDescription("Aucun train en circulation sur Train Empire pour le moment.");
    return { embeds: [e], files: [], attachments: [], components: [bouton] };
  }

  /* Texte : lisible même si l'image ne charge pas, et cherchable dans Discord */
  e.setDescription(
    r.trains
      .map((t) => {
        const av = spot.avancement(t);
        const tete = `**${t.nom}**${t.service ? ` · ${t.service}` : ""}${t.joueur ? ` · par *${t.joueur}*` : ""}`;
        const trajet = t.depart && t.arrivee ? `${t.depart.gare} ${t.depart.heure} → ${t.arrivee.gare} ${t.arrivee.heure}${av && av.reste ? ` · arrivée dans ${av.reste} min` : ""}` : t.brut;
        return `🟢 ${tete}\n${trajet}`;
      })
      .join("\n\n")
      .slice(0, 4000)
  );
  const notes = ["Source : Train Empire"];
  if (r.vieux) notes.push("⚠ site injoignable, dernière lecture affichée");
  e.setFooter({ text: notes.join(" · ") });

  const files = [];
  try {
    files.push(new AttachmentBuilder(await spot.rendre(r.trains, taille), { name: "spot.png" }));
    e.setImage("attachment://spot.png");
  } catch (err) {
    console.error("[spot] carte :", err.message); /* le texte suffit */
  }
  return { embeds: [e], files, attachments: [], components: [bouton] };
}

/* Mode « gare » : uniquement les trains de nos compagnies (données de l'API), avec l'image du matériel de chacun */
async function construireGare(saisie, cie) {
  const d = await data.charger();
  const gare = data.trouverGare(d, saisie);
  if (!gare) return { content: "Gare introuvable. Commencez à taper son nom pour voir les suggestions." };
  const L = trafic.spot(d, cleGare(gare), maintenant(), { compagnie: cie });
  const e = new EmbedBuilder().setColor(0xc8461c).setTitle(`Spot · ${gare}`);
  if (!L.length) return { embeds: [e.setDescription("Aucun train de nos compagnies à quai ni attendu dans les 45 prochaines minutes.")] };
  const GAMMES = { express: "Express", regio: "Régio", navette: "Navette", nuit: "Nuit", autre: "Train" };
  const texte = L.slice(0, 15)
    .map((x) => {
      const c = x.circ;
      const quand = x.etat === "quai" ? `à quai jusqu'à ${hhmm(x.dep)}` : `arrive à ${hhmm(x.arr)} (dans ${x.dans} min)`;
      return `${c.retard > 0 ? "🟠" : "🟢"} **${GAMMES[c.gamme] || "Train"} ${c.numero}** · ${c.compagnie.nom} · vers ${c.arrets[c.arrets.length - 1].gare} · ${quand}${c.retard > 0 ? ` (+${c.retard} min)` : ""}`;
    })
    .join("\n") + (L.length > 15 ? `\n… et ${L.length - 15} autres` : "");
  try {
    const cies = d.compagnies.filter((c) => L.some((x) => x.circ.compagnie.id === c.id));
    const png = await planche.rendre(gare, L, await data.flottes(cies));
    e.setDescription(L.length > 8 ? texte.split("\n").slice(8).join("\n") : null).setImage("attachment://spot-gare.png");
    return { embeds: [e], files: [new AttachmentBuilder(png, { name: "spot-gare.png" })] };
  } catch (err) {
    console.error("[spot] planche :", err.message);
    return { embeds: [e.setDescription(texte)] };
  }
}
