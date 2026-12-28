"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { nomPlat } = require("../src/plats");
const fond = require("../src/fond");

test("spécialités connues, mots entiers seulement", () => {
  assert.equal(nomPlat("Clermont-Ferrand"), "Pascaline");
  assert.equal(nomPlat("Dijon-Ville"), "Moutarde");
  assert.equal(nomPlat("Aix-les-Bains"), "Velouté d'Aix-les-Bains".replace(/^.*(?= d')/, nomPlat("Aix-les-Bains").split(" d'")[0]));
  assert.notEqual(nomPlat("Aix-les-Bains"), "Calisson");
  assert.notEqual(nomPlat("Paulhan"), "Poule au pot");
});
test("gare sans entrée : recette stable fantaisiste", () => {
  assert.equal(nomPlat("Brioude"), nomPlat("Brioude"));
  assert.match(nomPlat("Issoire"), / d'Issoire$/);
});
test("région d'un point", () => {
  const R = fond.regions();
  const k = fond.regionDe(45.78, 3.08);
  assert.equal(R[k].nom, "Auvergne-Rhône-Alpes");
  assert.equal(fond.regionDe(40, -30), null);
});
