/* Test de la réservation de billets sans navigateur : node outils/test_reservation.js
   Reprend le contexte de test_itineraire.js (site.js, arverne.js, moteur), charge arverne-reservation.js
   et vérifie recherche, prix, places et commande sur les horaires du dépôt (aucun nom de gare en dur). */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ctx = require("./test_itineraire.js");
const f = "assets/js/arverne-reservation.js";
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx, { filename: f });

(async () => {
  const R = ctx.ARV.Resa;
  let echecs = 0;
  const ok = (titre, v) => {
    console.log((v ? "  ✔ " : "  ✘ ÉCHEC ") + titre);
    if (!v) echecs++;
  };
  const E = await R.environnement();
  const D = E.D;
  const demain = new Date();
  demain.setDate(demain.getDate() + 1);
  demain.setHours(0, 0, 0, 0);

  /* cas 1 : un direct depuis le siège (premier train du jour vers son terminus) */
  const C = D.circulations.filter((c) => (c.jour || 0) === 0 && c.etat !== "supprime");
  const c0 = C.find((c) => c.origine === ctx.ARV.SIEGE && c.arrets.length > 2) || C[0];
  console.log(`\n## Direct ${c0.origine} → ${c0.terminus}`);
  const r1 = await R.rechercher({ de: c0.origine, a: c0.terminus, apres: demain });
  for (const t of r1.trajets.slice(0, 6)) console.log("  " + t.depart.slice(11, 16) + " → " + t.arrivee.slice(11, 16) + " " + t.legs.map((l) => l.libelle).join(" + ") + " " + R.prixTrajet(t, "seconde") + " € / " + R.prixTrajet(t, "premiere") + " €");
  ok("plusieurs départs dans la journée", r1.trajets.length >= 2);
  ok("triés par heure de départ", r1.trajets.every((t, i, a) => !i || a[i - 1].depart <= t.depart));
  const direct = r1.trajets.find((t) => t.legs.length === 1 && t.legs[0].numero === c0.numero);
  ok("le train " + c0.numero + " est proposé", !!direct);
  if (direct) ok("prix plein sur le parcours complet", R.prixTrajet(direct, "seconde") === Math.round(c0.prix.seconde * 10) / 10 || !c0.prix.seconde);

  /* cas 2 : tronçon partiel (gare intermédiaire) plus cher en 1re, moins cher que le plein */
  const ci = C.find((c) => c.arrets.length >= 4 && c.prix && c.prix.seconde > 5);
  if (ci) {
    const g = ci.arrets[1].gare;
    console.log(`\n## Tronçon ${ci.origine} → ${g} (${ci.numero})`);
    const r2 = await R.rechercher({ de: ci.origine, a: g, apres: demain });
    const t = r2.trajets.find((x) => x.legs.length === 1 && x.legs[0].numero === ci.numero);
    ok("trouvé", !!t);
    if (t) {
      const p2 = R.prixTrajet(t, "seconde"),
        p1 = R.prixTrajet(t, "premiere");
      console.log("  " + p2 + " € / " + p1 + " € (plein " + ci.prix.seconde + " €)");
      ok("prorata ≤ plein et ≥ plancher", p2 <= ci.prix.seconde && p2 >= 2.5);
      ok("1re ≥ 2de", p1 >= p2);
    }
  }

  /* cas 3 : correspondance au siège */
  const X = (await ctx.TCM.environnementItineraire()).exemplesTrain().trainTrain;
  if (X) {
    const [a1, a2] = X.attendu;
    console.log(`\n## Correspondance ${a1.origine} → ${a2.terminus}`);
    const r3 = await R.rechercher({ de: a1.origine, a: a2.terminus, apres: demain });
    for (const t of r3.trajets.slice(0, 4)) console.log("  " + t.depart.slice(11, 16) + " → " + t.arrivee.slice(11, 16) + " " + t.legs.map((l) => l.libelle + " " + l.de + ">" + l.a).join(" + "));
    const avec = r3.trajets.find((t) => t.legs.length === 2);
    ok("au moins un trajet avec correspondance", !!avec);
    if (avec) ok("temps de correspondance respecté", (new Date(avec.legs[1].depart) - new Date(avec.legs[0].arrivee)) / 60000 >= E.gares[E.idGare(avec.legs[0].a)].correspondance);
  }

  /* places et commande */
  console.log("\n## Places et commande");
  const leg = direct ? direct.legs[0] : r1.trajets[0].legs[0];
  const plan = R.plan(leg, "seconde");
  ok("plan 2de non vide (" + R.placesLibres(plan) + " places libres)", plan.length > 0 && R.placesLibres(plan) > 0);
  ok("plan stable d'un appel à l'autre", JSON.stringify(plan) === JSON.stringify(R.plan(leg, "seconde")));
  const pl = R.placerAuto(leg, "seconde", 3, "fenetre");
  console.log("  placement auto ×3 : " + pl.map((p) => "V" + p.voiture + " " + p.place + " " + p.pos).join(", "));
  ok("3 places distinctes", new Set(pl.map((p) => p.voiture + "-" + p.place)).size === 3);
  const t0 = direct || r1.trajets[0];
  const voyage = { voyageurs: [{ type: "adulte", nom: "Test", prenom: "A" }, { type: "enfant", nom: "Test", prenom: "B" }, { type: "bebe", nom: "Test", prenom: "C" }], aller: { trajet: t0, classe: "seconde", places: [R.placerAuto(t0.legs[0], "seconde", 2)] } };
  const d = R.detailPrix(voyage);
  const b = R.prixTrajet(t0, "seconde");
  ok("adulte + enfant −50 % + bébé gratuit = " + d.total + " €", Math.abs(d.total - Math.round(b * 1.5 * 100) / 100) < 0.011);
  const cmd = R.commander([voyage]);
  ok("référence " + cmd.reference, /^[A-Z2-9]{6}$/.test(cmd.reference));
  ok("commande retrouvée", R.commande(cmd.reference.toLowerCase()) && R.commande(cmd.reference).total === d.total);
  const pris = voyage.aller.places[0][0];
  ok("place vendue marquée occupée", R.plan(leg, "seconde").find((v) => v.voiture === pris.voiture).rangs.flat().find((x) => x && x.place === pris.place).occupe);
  console.log("  QR : " + R.contenuQR(cmd, 0, "aller", 0));

  console.log(echecs ? `\n${echecs} vérification(s) en échec` : "\nToutes les vérifications passent");
  process.exit(echecs ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
