"use strict";
const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder } = require("discord.js");
const data = require("../data");
const config = require("../config");
const carte = require("../carte");
const { maintenant, parseHeure } = require("../temps");
const trafic = require("../trafic");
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
    .addStringOption((o) =>
      o.setName("vue").setDescription("Ce que la carte raconte (réseau par défaut)").addChoices(
        { name: "Réseau des compagnies", value: "reseau" }, { name: "Compagnie dominante par région", value: "dominante" },
        { name: "Conquête des régions (Risk)", value: "risk" }, { name: "Carte de chaleur", value: "chaleur" },
        { name: "Jusqu'où en N heures ? (gare de départ)", value: "atteignable" }, { name: "Déserts ferroviaires", value: "deserts" },
        { name: "Météo des rails", value: "meteo" }, { name: "Trains en direct (positions estimées)", value: "direct" }, { name: "Plan de métro", value: "metro" }, { name: "Tournoi des 6 Nations", value: "tournoi" }, { name: "Voyageurs transportés (estimation)", value: "voyageurs" }
      )
    )
    .addStringOption((o) => o.setName("gare").setDescription("Gare de départ (vue « Jusqu'où en N heures ? »)").setAutocomplete(true))
    .addIntegerOption((o) => o.setName("heures").setDescription("Durée du trajet en heures, 1 à 12 (vue « Jusqu'où… », 3 par défaut)").setMinValue(1).setMaxValue(12))
    .addStringOption((o) => o.setName("heure").setDescription("Heure de départ HH:mm (vue « Jusqu'où… », maintenant par défaut)"))
    .addStringOption((o) => o.setName("noms").setDescription("Noms des gares (défaut) ou spécialités et inventions locales").addChoices({ name: "Noms des gares", value: "gares" }, { name: "Spécialités et inventions (gastronomie)", value: "plats" }))
    .addBooleanOption((o) => o.setName("details").setDescription("Envoyer aussi les vues détaillées (non par défaut)")),
  async autocomplete(i) {
    const d = data.instantane();
    const q = i.options.getFocused().toLowerCase();
    const noms = data.nomsDeGares(d).filter((n) => n.toLowerCase().includes(q) || data.trouverGare(d, q) === n);
    await i.respond(noms.slice(0, 25).map((n) => ({ name: n, value: n })));
  },
  async execute(i) {
    await i.deferReply();
    const d = await data.charger();
    const cie = i.options.getString("compagnie");
    const region = i.options.getString("region");
    const vue = i.options.getString("vue") || "reseau";
    const style = i.options.getString("style") || "classique";
    const noms = i.options.getString("noms") === "plats";
    const now = maintenant();
    let gare = null, t0 = null;
    if (vue === "atteignable") {
      gare = data.trouverGare(d, i.options.getString("gare") || "");
      if (!gare) return i.editReply("Pour « Jusqu'où en N heures ? », indique la gare de départ dans l'option `gare` (commence à taper son nom pour voir les suggestions).");
      const h = i.options.getString("heure");
      t0 = h ? parseHeure(h) : now;
      if (t0 == null) return i.editReply("Heure invalide : écris par exemple `08:30`.");
      if (h && t0 < now - 30) t0 += 1440; /* heure passée = demain */
    }
    if (vue === "direct") {
      const trains = trafic.enLigne(d, now, { compagnie: cie });
      const rr = await carte.rendreEnLigne(d, trains, { compagnie: cie, region, now, style, noms });
      const e = new EmbedBuilder().setColor(0xc8461c).setTitle("Trains en direct").setDescription("Positions **estimées d'après les horaires** (pas de GPS) ; contour rouge = train en retard.").setImage("attachment://carte.png");
      return i.editReply({ embeds: [e], files: [new AttachmentBuilder(rr.png, { name: "carte.png" })] });
    }
    if (vue === "metro") {
      const rr = await require("../metro").rendre(d, { compagnie: cie, region, now, style, noms });
      if (!rr) return i.editReply("Aucune gare à placer.");
      const e = new EmbedBuilder().setColor(0xc8461c).setTitle("Plan de métro du réseau").setImage("attachment://carte.png");
      return i.editReply({ embeds: [e], files: [new AttachmentBuilder(rr.png, { name: "carte.png" })] });
    }
    const r = await carte.rendreReseau(d, { compagnie: cie, region, now, style, noms, vue, gare, t0, heures: i.options.getInteger("heures") || 3, details: i.options.getBoolean("details") === true });
    if (!r.gares) return i.editReply(region ? `Aucune gare des compagnies dans cette région (${carte.REGIONS[region].nom}).` : "Aucune gare à placer : les compagnies n'ont encore renvoyé aucun train.");
    const e = new EmbedBuilder().setColor(0xc8461c).setTitle({ reseau: "Réseau des compagnies", dominante: "Compagnie dominante par région", risk: "Conquête des régions", chaleur: "Carte de chaleur", atteignable: `Jusqu'où en ${i.options.getInteger("heures") || 3} h depuis ${gare} ?`, deserts: "Déserts ferroviaires", meteo: "Météo des rails", tournoi: "Tournoi des 6 Nations", voyageurs: "Voyageurs transportés (estimation)" }[vue] || "Carte").setImage("attachment://carte.png");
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
