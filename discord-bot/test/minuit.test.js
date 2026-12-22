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
