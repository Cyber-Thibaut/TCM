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

const vues = require("../src/vues");
const { octilineaire } = require("../src/metro");
const cg = require("../src/temps").cleGare;
const arr = (g, a, dp) => ({ gare: g, cle: cg(g), arr: a, dep: dp });
test("atteignable : correspondance respectée, délai de correspondance exigé", () => {
  const d = { circulations: [
    { arrets: [arr("A", null, 100), arr("B", 130, 131)] },
    { arrets: [arr("B", null, 133), arr("C", 160, null)] }, /* 2 min : trop court avec 6 min de correspondance */
    { arrets: [arr("B", null, 140), arr("D", 170, null)] },
  ] };
  const t = vues.atteignables(d, cg("A"), 100, 300, () => 6);
  assert.equal(t.get(cg("B")), 130);
  assert.equal(t.has(cg("C")), false);
  assert.equal(t.get(cg("D")), 170);
});
test("plan de métro : tracé à angles de 45° ou droits", () => {
  const p = octilineaire([0, 0], [100, 40]);
  for (let i = 1; i < p.length; i++) {
    const dx = Math.abs(p[i][0] - p[i - 1][0]), dy = Math.abs(p[i][1] - p[i - 1][1]);
    assert.ok(dx === 0 || dy === 0 || dx === dy);
  }
  assert.deepEqual(p[p.length - 1], [100, 40]);
});

test("un train qui roule aujourd'hui et demain n'est compté qu'une fois", () => {
  const { reseau, nbTrains } = require("../src/carte");
  const cie = { id: "a", nom: "A", couleur: "#fff" };
  const c = (jour, numero) => ({ id: numero + "-" + jour, numero, jour, compagnie: cie, gamme: "regio", arrets: [
    { gare: "Paris Gare de Lyon", cle: cg("Paris Gare de Lyon"), arr: null, dep: 600 + jour * 1440 }, { gare: "Dijon-Ville", cle: cg("Dijon-Ville"), arr: 700 + jour * 1440, dep: null }] });
  const d = { circulations: [c(0, "1001"), c(1, "1001"), c(1, "1002")] };
  assert.equal(nbTrains(d.circulations), 2);
  const r = reseau(d, {});
  assert.equal([...r.gares.values()].find((g) => g.nom === "Dijon-Ville").n, 2);
  assert.equal(r.aretes.reduce((s, a) => s + a.n, 0), 2);
});

test("arrêts intermédiaires : les gares à tiret dans leur nom ne sont plus coupées", () => {
  const { decouper } = require("../src/te");
  assert.deepEqual(decouper("Évry - Châtelet - Les Halles - Gare du Nord"), ["Évry", "Châtelet - Les Halles", "Gare du Nord"]);
  assert.deepEqual(decouper("Dijon; Les Arcs - Draguignan"), ["Dijon", "Les Arcs - Draguignan"]);
});
