"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { regrouper } = require("../src/te");

const seg = (day, from, to, departure, arrival, extra = {}) => ({
  innerID: Math.random(), name: "1101", service: "Express", from, to, intermediate: "direct",
  departure, arrival, arrivalR: arrival, trainset: "X", type: "v", price1: "10", price2: "6", ongoing: "0", day, ...extra,
});

test("un train à cheval sur minuit (day 0 puis day 1) est recollé en une circulation", () => {
  const c = regrouper([seg(0, "Clermont", "Riom", "23:10", "23:50"), seg(1, "Riom", "Gannat", "00:05", "00:40")]);
  assert.strictEqual(c.length, 1);
  assert.deepStrictEqual(c[0].arrets.map((a) => a.gare), ["Clermont", "Riom", "Gannat"]);
});

test("un même train quotidien (day 0 et day 1) reste deux circulations", () => {
  const c = regrouper([seg(0, "Clermont", "Gannat", "08:00", "09:00"), seg(1, "Clermont", "Gannat", "08:00", "09:00")]);
  assert.strictEqual(c.length, 2);
});

test("deux trains de même nom sans lien horaire ne sont pas fusionnés", () => {
  const c = regrouper([seg(0, "Clermont", "Riom", "08:00", "08:30"), seg(1, "Riom", "Gannat", "14:00", "14:40")]);
  assert.strictEqual(c.length, 2);
});

const { sansRestesMinuit } = require("../src/trafic");
const { cleGare } = require("../src/temps");
const circ = (numero, jour, arrets) => ({
  numero, jour, compagnie: { id: "a", nom: "A" },
  arrets: arrets.map(([gare, arr, dep]) => ({ gare, cle: cleGare(gare), arr, dep })),
});

test("le reste d'après minuit d'un train quotidien (19206, 2706) n'est pas compté deux fois", () => {
  const complet = circ("19206", 0, [["Strasbourg", null, 1379], ["Bâle", 1441, 1444], ["Zürich", 1494, null]]);
  const reste = circ("19206", 1, [["Bâle", null, 1444], ["Zürich", 1494, null]]);
  const demain = circ("19206", 1, [["Strasbourg", null, 2819], ["Bâle", 2881, 2884], ["Zürich", 2934, null]]);
  assert.deepStrictEqual(sansRestesMinuit([complet, reste, demain]), [complet, demain]);
  const rgl = circ("2706", 0, [["Brive", null, 1234], ["Volvic", 1442, 1444], ["Clermont", 1467, null]]);
  const reste2 = circ("2706", 1, [["Volvic", null, 1444], ["Clermont", 1467, null]]);
  assert.deepStrictEqual(sansRestesMinuit([rgl, reste2]), [rgl]);
});

test("un tronçon de même numéro à une autre heure n'est pas un reste", () => {
  const a = circ("5", 0, [["A", null, 100], ["B", 150, 155], ["C", 200, null]]);
  const b = circ("5", 1, [["B", null, 1595], ["C", 1640, null]]);
  assert.strictEqual(sansRestesMinuit([a, b]).length, 2);
});
