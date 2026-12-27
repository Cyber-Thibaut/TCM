"use strict";
/* Test hors ligne de outils/proposer_grille.js (API Train Empire simulée, aucun appel réseau). Lancer : node outils/test_proposer.js */
const assert = require("assert");
const M0 = require("./grilles/moteur");
const API = require("./grilles/api_te");
const P = require("./grilles/propositions");

const S = M0.chargerProjet();
const M = M0.creer(S, M0.chargerDATA());

/* 1. le moteur retrouve les horaires de la plupart des trains du projet (les autres ont été retouchés à la main) */
let ok = 0, n = 0;
for (const t of S.trains) {
  if (t.arrets.length < 2) continue;
  n++;
  const c = JSON.parse(JSON.stringify(t));
  M.recalc(c);
  if (c.arrets.map((a) => a.a).join() === t.arrets.map((a) => a.a).join()) ok++;
}
assert(ok / n > 0.6, `moteur : ${ok}/${n} trains retrouvés`);
console.log(`ok moteur ${ok}/${n}`);

/* 2. tournée d'infrastructure : une tournée par jour, toutes les lignes couvertes, numéros uniques, horaires croissants */
const inf = P.planifierInfra(M, { ctx: { actif: false, trajets: [], engins: [] } });
assert.strictEqual(inf.plan.length, 7);
assert.strictEqual(inf.lignesCouvertes, inf.lignesTotal);
const sig = new Set(inf.plan.map((p) => p.lignes.map((l) => l.a + l.b).join()));
assert(sig.size > 1, "les tournées doivent différer d'un jour à l'autre");
const nums = inf.plan.flatMap((p) => p.trains.map((t) => t.numero));
assert.strictEqual(new Set(nums).size, nums.length, "numéros uniques");
nums.forEach((x) => assert(/^9\d{3}$/.test(x), "numéro 9AdD : " + x));
inf.plan.forEach((p) => {
  const [a, r] = p.trains;
  assert(+a.numero % 2 === 1 && +r.numero % 2 === 0, "impair au départ de la base, pair au retour");
  assert(M.tEnd(r) > M.tStart(r) && M.tStart(r) >= M.tEnd(a), "retour après l'aller");
  assert.strictEqual(a.arrets[0].g, "Clermont-Ferrand");
  assert.strictEqual(r.arrets[r.arrets.length - 1].g, "Clermont-Ferrand");
});
const grille = P.versGrille(M, inf, { date: "2026-12-21", nJours: 7 });
assert.strictEqual(grille.travaux.length, 14);
assert.strictEqual(grille.circulations.length, 0);
assert(grille.travaux.every((c) => c.materiel === inf.rame && c.filiale === "Arverne Forge"));
assert.strictEqual(grille.travaux[0].jours.replace(/-/g, "").length, 1);
console.log("ok infra", inf.rame, inf.plan.length, "jours");

/* 3. l'API : rame et numéros déjà pris sont évités, engins et gares lus */
const faux = (url) => {
  const s = String(url);
  const rep = s.includes("getCompanyEngines") ? [{ id: "158", name: "SNCF BB 75000 Infra", quant: "2" }]
    : s.includes("getTrajects") ? [{ innerID: "1", name: "9101", service: "Travaux", from: "Clermont-Ferrand", to: "Nevers", departure: "08:00", arrival: "09:44", trainset: "\u2013INFRA 01", type: "i", day: "0" }]
    : { FR: [{ id: "1", name: "Clermont-Ferrand" }, { id: "2", name: "St-Georges-d\\'Aurac" }] };
  return Promise.resolve({ ok: true, text: () => Promise.resolve(JSON.stringify(rep)) });
};
(async () => {
  const ctx = await API.contexte({ cle: "x", fetchFn: faux });
  assert.strictEqual(ctx.erreurs.length, 0);
  assert.deepStrictEqual(ctx.engins, [{ id: 158, nom: "SNCF BB 75000 Infra", quant: 2 }]);
  assert.strictEqual(ctx.trajets[0].rame, "INFRA 01");
  assert(ctx.gares.some((g) => g.nom === "St-Georges-d'Aurac"));
  const avecApi = P.planifierInfra(M0.creer(M0.chargerProjet(), M0.chargerDATA()), { ctx });
  assert.strictEqual(avecApi.rame, "INFRA 02", "INFRA 01 est déjà en service dans le jeu");
  assert(!avecApi.plan.flatMap((p) => p.trains).some((t) => t.numero === "9101"), "9101 déjà pris");
  /* sans clé : aucun appel */
  const vide = await API.contexte({ cle: undefined, fetchFn: () => assert.fail("pas d'appel sans clé") });
  assert.strictEqual(vide.actif, false);
  /* échec d'un endpoint : noté, les autres continuent */
  const casse = await API.contexte({ cle: "x", fetchFn: (u) => (String(u).includes("getTrajects") ? Promise.resolve({ ok: false, status: 500 }) : faux(u)) });
  assert.strictEqual(casse.erreurs.length, 1);
  assert.strictEqual(casse.engins.length, 1);
  console.log("ok api");

  /* 4. liaison cadencée : rames chaînées, numéros GADD, impair au départ de Clermont */
  const li = P.planifierLiaison(M0.creer(M0.chargerProjet(), M0.chargerDATA()), { de: "Clermont-Ferrand", a: "Nevers", gamme: "regio", serie: "regiolis", cadence: 120, premier: "06:30", dernier: "20:30" });
  assert.strictEqual(li.trains.length, 16);
  li.trains.forEach((t) => assert.strictEqual((+t.numero % 2 === 1), t.arrets[0].g === "Clermont-Ferrand"));
  li.rames.forEach((r) => assert(r.trains.length > 1));
  assert.throws(() => P.planifierLiaison(M, { de: "Nulle part", a: "Nevers" }), /Gare inconnue/);
  console.log("ok liaison", li.rames.length, "rames");
})().catch((e) => { console.error(e); process.exit(1); });
