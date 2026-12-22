"use strict";
/* /direct : un message « tableau de bord » par salon, republié automatiquement (carte des trains en ligne +
   liste + retards). Les salons suivis sont mémorisés dans direct.json pour reprendre après un redémarrage. */
const fs = require("fs");
const path = require("path");
const { EmbedBuilder, AttachmentBuilder } = require("discord.js");
const data = require("./data");
const config = require("./config");
const trafic = require("./trafic");
const carte = require("./carte");
const { maintenant } = require("./temps");

const FICHIER = process.env.DIRECT_FILE || path.join(__dirname, "../direct.json");
const INTERVALLE_MS = Math.max(60, +process.env.DIRECT_INTERVAL_SECONDS || 180) * 1000;
const GAMMES = { express: "Express", regio: "Régio", navette: "Navette", nuit: "Nuit", autre: "Train" };

let suivis = [];
try { suivis = JSON.parse(fs.readFileSync(FICHIER, "utf8")); } catch { /* aucun salon suivi */ }
const sauver = () => { try { fs.writeFileSync(FICHIER, JSON.stringify(suivis, null, 1)); } catch (e) { console.error("[direct] sauvegarde :", e.message); } };

/* → { embeds, files } pour l'état actuel */
async function construire(compagnie) {
  const d = await data.charger();
  const now = maintenant();
  const trains = trafic.enLigne(d, now, { compagnie });
  const nom = compagnie ? (d.compagnies.find((c) => c.id === compagnie) || {}).nom : null;
  const e = new EmbedBuilder().setColor(0xc8461c).setTitle(`🔴 En direct${nom ? " · " + nom : ""}`);
  const maj = `Mis à jour <t:${Math.floor(Date.now() / 1000)}:R> · toutes les ${Math.round(INTERVALLE_MS / 60000 * 10) / 10} min`;
  const hs = d.compagnies.filter((c) => (!compagnie || c.id === compagnie) && !c.ok);
  const alerte = hs.length ? "\n🔴 API indisponible : " + hs.map((c) => c.nom).join(", ") : "";
  if (!trains.length) return { embeds: [e.setDescription("Aucun train en circulation pour le moment." + alerte + "\n\n" + maj)], files: [] };
  const retard = trains.filter((t) => t.circ.retard > 0).sort((a, b) => b.circ.retard - a.circ.retard);
  const lignes = trains.slice(0, 10).map((t) => {
    const c = t.circ;
    const ou = t.aQuai ? `à ${t.precedent.gare}` : `${t.precedent.gare} → ${t.suivant.gare}`;
    return `${c.retard > 0 ? "🟠" : "🟢"} **${GAMMES[c.gamme] || "Train"} ${c.numero}** · ${c.compagnie.nom} · vers ${c.arrets[c.arrets.length - 1].gare} · ${ou}${c.retard > 0 ? ` (+${c.retard} min)` : ""}`;
  });
  e.setDescription(`**${trains.length}** train${trains.length > 1 ? "s" : ""} en ligne · ${retard.length ? `🟠 ${retard.length} en retard (max ${retard[0].circ.retard} min)` : "🟢 tous à l'heure"}${alerte}\n\n${lignes.join("\n")}${trains.length > 10 ? `\n… et ${trains.length - 10} autres sur la carte` : ""}\n\n${maj}`);
  const { png } = await carte.rendreEnLigne(d, trains, { compagnie, now });
  e.setImage("attachment://direct.png");
  return { embeds: [e], files: [new AttachmentBuilder(png, { name: "direct.png" })] };
}

async function rafraichir(client, s) {
  const cle = s.compagnie || "";
  const salon = await client.channels.fetch(s.channelId).catch(() => null);
  if (!salon || !salon.messages) return false;
  const contenu = await construire(s.compagnie || null);
  try {
    await salon.messages.edit(s.messageId, { ...contenu, attachments: [] });
    return true;
  } catch (e) {
    if ([10008, 10003, 50001, 50013].includes(e.code)) return false; /* message ou salon supprimé, accès retiré */
    console.error("[direct]", cle, e.message);
    return true; /* erreur passagère : on réessaie au prochain tour */
  }
}

async function tour(client) {
  for (const s of [...suivis]) {
    let ok = true;
    try { ok = await rafraichir(client, s); } catch (e) { console.error("[direct]", e.message); }
    if (!ok) { suivis = suivis.filter((x) => x !== s); sauver(); }
  }
}

let minuteur = null;
function demarrer(client) {
  if (minuteur) return;
  minuteur = setInterval(() => tour(client).catch((e) => console.error("[direct]", e.message)), INTERVALLE_MS);
  minuteur.unref();
}

/* Poste le message vivant dans le salon (remplace celui du salon s'il existait) → message */
async function lancer(client, salon, compagnie) {
  const ancien = suivis.find((s) => s.channelId === salon.id);
  if (ancien) { await salon.messages.delete(ancien.messageId).catch(() => {}); suivis = suivis.filter((s) => s !== ancien); }
  const m = await salon.send(await construire(compagnie));
  suivis.push({ channelId: salon.id, messageId: m.id, compagnie: compagnie || null });
  sauver();
  demarrer(client);
  return m;
}

async function arreter(salonId) {
  const s = suivis.find((x) => x.channelId === salonId);
  if (!s) return false;
  suivis = suivis.filter((x) => x !== s);
  sauver();
  return true;
}

module.exports = { construire, lancer, arreter, demarrer, intervalleMs: INTERVALLE_MS, nombre: () => suivis.length };
