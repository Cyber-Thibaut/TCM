"use strict";
const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder } = require("discord.js");
const data = require("../data");
const config = require("../config");
const carte = require("../carte");
const { maintenant } = require("../temps");
const { STYLES } = require("../fond");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("carte")
    .setDescription("Carte du réseau des compagnies")
    .addStringOption((o) => {
      o.setName("compagnie").setDescription("Limiter à une compagnie");
      for (const c of config.compagnies) o.addChoices({ name: c.nom, value: c.id });
      return o;
    })
    .addStringOption((o) => {
      o.setName("region").setDescription("Limiter à une région ou un pays (carte zoomée)");
      for (const [id, r] of Object.entries(carte.REGIONS)) o.addChoices({ name: r.nom, value: id });
      return o;
    })
    .addStringOption((o) => {
      o.setName("style").setDescription("Style visuel de la carte");
      for (const [id, st] of Object.entries(STYLES)) o.addChoices({ name: st.nom, value: id });
      return o;
    })
    .addStringOption((o) => o.setName("vue").setDescription("Réseau (défaut) ou compagnie dominante par région").addChoices({ name: "Réseau des compagnies", value: "reseau" }, { name: "Compagnie dominante par région", value: "dominante" }))
    .addStringOption((o) => o.setName("noms").setDescription("Noms des gares (défaut) ou spécialités et inventions locales").addChoices({ name: "Noms des gares", value: "gares" }, { name: "Spécialités et inventions (gastronomie)", value: "plats" }))
    .addBooleanOption((o) => o.setName("details").setDescription("Envoyer aussi les vues détaillées (non par défaut)")),
  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const cie = i.options.getString("compagnie");
    const region = i.options.getString("region");
    const r = await carte.rendreReseau(d, { compagnie: cie, region, now: maintenant(), style: i.options.getString("style") || "classique", noms: i.options.getString("noms") === "plats", dominance: i.options.getString("vue") === "dominante", details: i.options.getBoolean("details") === true });
    if (!r.gares) return i.editReply(region ? `Aucune gare des compagnies dans cette région (${carte.REGIONS[region].nom}).` : "Aucune gare à placer : les compagnies n'ont encore renvoyé aucun train.");
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle("Réseau des compagnies").setImage("attachment://carte.png");
    const det = r.details || [];
    e.setDescription(
      "Clique sur l'image pour l'ouvrir en grand." +
        (det.length ? `\nVues détaillées dans les messages suivants (${det.length}) : ` + det.map((x, k) => `${k + 1} · ${x.ville || "zone"}`).join(" · ") : "")
    );
    const pied = [];
    if (r.sansPosition.length) pied.push(`Position inconnue : ${r.sansPosition.slice(0, 6).join(", ")}${r.sansPosition.length > 6 ? "…" : ""}`);
    if (r.sansNom && r.sansNom.length) pied.push(`${r.sansNom.length} gare(s) trop proches pour être nommées`);
    if (pied.length) e.setFooter({ text: pied.join(" · ") });
    await i.editReply({ embeds: [e], files: [new AttachmentBuilder(r.png, { name: "carte.png" })] });
    /* vues détaillées : messages séparés, regroupés pour rester sous la limite de poids de Discord (≈ 10 Mo par message) */
    let lot = [], poids = 0, n = 0;
    const envoyer = async () => {
      if (!lot.length) return;
      await i.followUp({ content: `Vues détaillées ${n - lot.length + 1}-${n} sur ${det.length}`, files: lot });
      lot = []; poids = 0;
    };
    for (const x of det.slice(0, 20)) {
      n++;
      if (lot.length >= 10 || (lot.length && poids + x.png.length > 8 * 1024 * 1024)) { n--; await envoyer(); n++; }
      lot.push(new AttachmentBuilder(x.png, { name: `detail-${n}.png` }));
      poids += x.png.length;
    }
    await envoyer();
  },
};
