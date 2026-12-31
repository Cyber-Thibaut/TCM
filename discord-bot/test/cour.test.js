"use strict";
const test = require("node:test");
const assert = require("node:assert");
const cour = require("../src/cour");
const { cleGare } = require("../src/temps");

const co = (nom) => ({ id: nom.toLowerCase(), nom, couleur: "#000", ok: true });
const train = (compagnie, id, arrets, extra = {}) => ({
  id, numero: id, compagnie: co(compagnie), jour: 0, retard: null, prix: { seconde: 10, premiere: 14 },
  arrets: arrets.map(([gare, arr, dep]) => ({ gare, cle: cleGare(gare), arr, dep })), ...extra,
});
const H = (h, m = 0) => h * 60 + m;
const d = {
  compagnies: [co("Arverne"), co("Rhone")],
  circulations: [
    train("Arverne", "2101", [["Clermont", null, H(8)], ["Riom", H(8, 15), H(8, 16)], ["Gannat", H(8, 40), null]]),
    train("Rhone", "7003", [["Gannat", null, H(8, 50)], ["Vichy", H(9, 11), null]]),
    train("Arverne", "2103", [["Clermont", null, H(10)], ["Riom", H(10, 15), H(10, 16)], ["Vichy", H(10, 45), null]]),
    train("Arverne", "2105", [["Clermont", null, H(17)], ["Vichy", H(17, 45), null]]),
  ],
};
const q = (x) => ({ de: "Clermont", vers: "Vichy", heure: "07:00", ...x });
const num = (j) => j.etapes.filter((e) => e.type === "train").map((e) => e.numero);

test("accueil : compagnies, gares partagées et trains en route", () => {
  const a = cour.accueil(d, H(8, 20));
  assert.strictEqual(a.nom, "La Cour des Miracles");
  assert.deepStrictEqual(a.compagnies.map((c) => [c.id, c.trains, c.enRoute]), [["arverne", 3, 1], ["rhone", 1, 0]]);
  assert.deepStrictEqual(a.poles.map((p) => p.gare).sort(), ["Gannat", "Vichy"]);
  assert.strictEqual(a.enRoute[0].prochain.gare, "Gannat");
});

test("trajets : correspondance entre compagnies, puis direct", () => {
  const r = cour.trajets(d, q(), H(7));
  assert.deepStrictEqual(num(r.trajets[0]), ["2101", "7003"]);
  assert.strictEqual(r.trajets[0].correspondances, 1);
  assert.ok(r.trajets[0].prix.seconde > 0);
  assert.deepStrictEqual(r.trajets[0].etapes[0].arrets, ["Riom"]);
});

test("trains directs seulement, compagnie exclue, marge de correspondance", () => {
  assert.deepStrictEqual(num(cour.trajets(d, q({ corr: "0" }), H(7)).trajets[0]), ["2103"]);
  assert.deepStrictEqual(num(cour.trajets(d, q({ cies: "arverne" }), H(7)).trajets[0]), ["2103"]);
  assert.deepStrictEqual(num(cour.trajets(d, q({ marge: "15" }), H(7)).trajets[0]), ["2103"]);
});

test("arriver avant : les départs les plus tardifs qui tiennent l'heure", () => {
  const r = cour.trajets(d, q({ sens: "arrivee", heure: "11:00" }), H(7));
  assert.ok(r.trajets.every((j) => j.arrivee <= H(11)));
  assert.deepStrictEqual(num(r.trajets.at(-1)), ["2103"]);
});

test("passer par une gare : un train qui continue n'est pas une correspondance", () => {
  const r = cour.trajets(d, q({ via: "Riom", heure: "09:00" }), H(7));
  assert.strictEqual(r.trajets[0].correspondances, 0);
  assert.deepStrictEqual(num(r.trajets[0]), ["2103"]);
});

test("saisies invalides", () => {
  assert.match(cour.trajets(d, q({ de: "Nulle part" }), 0).erreur, /inconnue/);
  assert.match(cour.trajets(d, q({ vers: "Clermont" }), 0).erreur, /identiques/);
  assert.match(cour.gare(d, {}, 0).erreur, /Indiquez/);
});

test("gare : départs et destinations directes", () => {
  const g = cour.gare(d, { gare: "clermont" }, H(7));
  assert.strictEqual(g.departs.length, 3);
  assert.deepStrictEqual(g.directs.map((x) => x.gare), ["Gannat", "Riom", "Vichy"]);
});

test("aucun train déjà parti : heure passée reportée à demain ou refusée", () => {
  const r = cour.trajets(d, q(), H(20));
  assert.strictEqual(r.reporte, true);
  assert.ok(r.trajets.every((j) => j.depart >= 1440));
  assert.match(cour.trajets(d, q({ sens: "arrivee", heure: "11:00" }), H(20)).erreur, /passée/);
  const a = cour.trajets(d, q({ sens: "arrivee", heure: "18:00" }), H(12));
  assert.ok(a.trajets.length && a.trajets.every((j) => j.depart >= H(12) && j.arrivee <= H(18)));
});
