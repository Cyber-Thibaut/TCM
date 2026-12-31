"use strict";
const test = require("node:test");
const assert = require("node:assert");
const g = require("../src/flotte");

test("pages : aucune ligne perdue, chaque page sous la limite", () => {
  const lignes = Array.from({ length: 400 }, (_, i) => `**${i}×** Modèle numéro ${i} ${"x".repeat(30)}`);
  const p = g.pages(lignes, 3800);
  assert.ok(p.length > 1);
  assert.ok(p.every((x) => x.length <= 3800));
  assert.strictEqual(p.join("\n").split("\n").length, 400);
});

test("messages : jamais plus de 6000 caractères ni 10 embeds par message", () => {
  const els = [];
  for (let c = 0; c < 4; c++) for (const t of g.pages(Array.from({ length: 300 }, (_, i) => `${i}× Modèle ${i} ${"y".repeat(25)}`))) els.push({ embed: { data: { title: "Compagnie " + c, description: t } } });
  const m = g.messages(els);
  assert.ok(m.length > 1);
  for (const x of m) {
    assert.ok(x.embeds.length <= 10);
    assert.ok(x.embeds.reduce((s, e) => s + g.tailleEmbed(e), 0) <= 6000);
  }
  assert.strictEqual(m.reduce((s, x) => s + x.embeds.length, 0), els.length);
});
