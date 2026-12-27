"use strict";
const test = require("node:test");
const assert = require("node:assert");
const piques = require("../src/piques");

test("piques : toujours une phrase à 100 %, jamais à 0 %", () => {
  const i = { commandName: "gare", user: { id: "1", username: "x" } };
  assert.ok(typeof piques.pique(i, 1) === "string");
  assert.strictEqual(piques.pique(i, 0), null);
});

test("piques : une personne visée reçoit ses propres phrases, et /direct n'est jamais remplacée", () => {
  const i = { commandName: "gare", user: { id: "1", username: "Feignasse", globalName: "Feignasse" } };
  const d = require("../data/piques.json");
  const vues = new Set();
  for (let k = 0; k < 50; k++) vues.add(piques.pique({ ...i, user: { id: "9", username: "cyrihack21" } }, 1));
  assert.ok([...vues].every((v) => d.pour.cyrihack21.includes(v)));
  assert.strictEqual(piques.seule({ commandName: "direct", user: i.user }, 1), null);
  assert.ok(piques.seule(i, 1));
});
