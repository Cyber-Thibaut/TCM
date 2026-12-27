#!/usr/bin/env node
/* Diagnostic d'un train : ce que dit l'API du jeu et où le bot le place.
   Usage : node scripts/diag-train.js "INT - 006"     (nom ou numéro, partie du nom suffit) */
const data = require("../src/data");
const { hhmm, maintenant } = require("../src/temps");
const { position } = require("../src/trafic");
(async () => {
  const motif = (process.argv[2] || "").toLowerCase();
  if (!motif) { console.log('Usage : node scripts/diag-train.js "INT - 006"'); process.exit(1); }
  const d = await data.charger();
  const now = maintenant();
  console.log("maintenant (minutes depuis minuit du jour 0) :", now, "=", hhmm(now % 1440));
  let n = 0;
  for (const c of d.circulations) {
    if (!`${c.nom} ${c.numero}`.toLowerCase().includes(motif)) continue;
    n++;
    const a = c.arrets;
    const p = position(c, now);
    console.log(`\n${c.compagnie.nom} · ${c.nom} (n° ${c.numero}) · jour API = ${c.jour} · en_circulation = ${c.en_circulation} · retard = ${c.retard}`);
    for (const s of a) console.log(`   ${String(s.gare).padEnd(28)} arr ${s.arr ?? "-"} (${s.arr != null ? hhmm(s.arr % 1440) : "-"})  dép ${s.dep ?? "-"} (${s.dep != null ? hhmm(s.dep % 1440) : "-"})${s.estime ? " [estimé]" : ""}`);
    console.log("   position du bot :", p ? JSON.stringify({ ...p, precedent: p.precedent && p.precedent.gare, suivant: p.suivant && p.suivant.gare }) : "aucune (ne roule pas)");
  }
  if (!n) console.log("Aucune circulation ne correspond à", motif);
  await require("../src/browser").fermer().catch(() => {});
  process.exit(0);
})();
