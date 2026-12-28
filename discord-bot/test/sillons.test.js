"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { tracer } = require("../src/sillons");
const { cleGare } = require("../src/temps");

const arret = (g, arr, dep) => ({ gare: g, cle: cleGare(g), arr, dep });
test("un train n'est tracé que sur la partie de l'axe qu'il parcourt", () => {
  const axe = { nom: "t", gares: ["A", "B", "C", "D"] };
  const d = { circulations: [{ numero: 1, compagnie: { id: "x" }, arrets: [arret("Z", null, 100), arret("B", 110, 112), arret("C", 130, 130), arret("Q", 150, null)] }] };
  const r = tracer(d, axe, { debut: 0, fin: 1440 });
  assert.equal(r.trains.length, 1);
  assert.deepEqual(r.trains[0].pts.map((p) => p.i), [1, 1, 2]);
});
test("hors fenêtre ou une seule gare de l'axe : ignoré", () => {
  const axe = { nom: "t", gares: ["A", "B"] };
  const d = { circulations: [
    { numero: 1, compagnie: { id: "x" }, arrets: [arret("A", null, 600), arret("B", 650, null)] },
    { numero: 2, compagnie: { id: "x" }, arrets: [arret("A", null, 100), arret("Q", 150, null)] }] };
  assert.equal(tracer(d, axe, { debut: 0, fin: 300 }).trains.length, 0);
});
test("train direct Paris GdL → Lyon Part-Dieu de demain sur l'axe Paris–Marseille", () => {
  const axe = require("../src/sillons").axes().find((a) => a.id === "paris-marseille");
  const d = { circulations: [{ numero: 8503, compagnie: { id: "arv" }, arrets: [arret("Paris Gare de Lyon", null, 1440 + 568), arret("Lyon Part-Dieu", 1440 + 700, null)] }] };
  assert.equal(tracer(d, axe, { debut: 1440 + 480, fin: 1440 + 840 }).trains.length, 1);
  assert.equal(tracer(d, axe, { debut: 480, fin: 840 }).trains.length, 0);
});
test("train qui continue au-delà de l'axe (Part-Dieu puis Perrache) : tracé jusqu'à Part-Dieu", () => {
  const axe = require("../src/sillons").axes().find((a) => a.id === "paris-marseille");
  const d = { circulations: [{ numero: "PLY-LPR 7", compagnie: { id: "rm" }, arrets: [arret("Paris Gare de Lyon", null, 1440 + 533), arret("Lyon Part-Dieu", 1440 + 700, 1440 + 704), arret("Lyon Perrache", 1440 + 712, null)] }] };
  const r = tracer(d, axe, { debut: 1440 + 480, fin: 1440 + 840 });
  assert.equal(r.trains.length, 1);
  assert.deepEqual([...new Set(r.trains[0].pts.map((p) => p.i))], [0, 1]);
});
