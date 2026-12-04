"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { creerPlanificateur } = require("../src/planner");
const { cleGare } = require("../src/temps");

const co = (nom) => ({ id: nom, nom, couleur: "#000" });
const train = (compagnie, numero, arrets) => ({
  numero, compagnie: co(compagnie), jour: 0, gamme: "regio",
  arrets: arrets.map(([gare, arr, dep]) => ({ gare, cle: cleGare(gare), arr, dep })),
});
const H = (h, m = 0) => h * 60 + m;

const circ = [
  train("A", "2101", [["Clermont", null, H(8)], ["Riom", H(8, 15), H(8, 16)], ["Gannat", H(8, 40), null]]),
  train("B", "7001", [["Gannat", null, H(8, 44)], ["Vichy", H(9, 5), null]]),   /* corr. 4 min : refusée (6 min mini) */
  train("B", "7003", [["Gannat", null, H(8, 50)], ["Vichy", H(9, 11), null]]),  /* corr. 10 min : acceptée */
  train("A", "2103", [["Clermont", null, H(10)], ["Vichy", H(10, 45), null]]),  /* direct, plus tard */
];

test("correspondance entre deux compagnies avec temps mini respecté", () => {
  const p = creerPlanificateur(circ, { correspondanceMin: () => 6 });
  const r = p.chercher("Clermont", "Vichy", H(7, 50), 2);
  assert.strictEqual(r.length, 2);
  assert.strictEqual(r[0].depart, H(8));
  assert.strictEqual(r[0].arrivee, H(9, 11));
  assert.strictEqual(r[0].correspondances, 1);
  assert.deepStrictEqual(r[0].legs.map((l) => l.c.numero), ["2101", "7003"]);
  assert.strictEqual(r[1].correspondances, 0);
});

test("rien après la dernière circulation", () => {
  const p = creerPlanificateur(circ);
  assert.deepStrictEqual(p.chercher("Clermont", "Vichy", H(11)), []);
});

test("liaison à pied entre deux gares", () => {
  const c = [
    train("A", "1101", [["Clermont", null, H(6)], ["Paris Gare de Lyon", H(9), null]]),
    train("B", "9001", [["Paris Nord", null, H(9, 40)], ["Lille", H(10, 40), null]]),
  ];
  const p = creerPlanificateur(c, { aPied: [["Paris Gare de Lyon", "Paris Nord", 25]] });
  const r = p.chercher("Clermont", "Lille", H(5));
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].legs[1].type, "pied");
  assert.strictEqual(r[0].arrivee, H(10, 40));
});

test("prix : prorata du tronçon, minimum 2,50 € et somme des tronçons", () => {
  const { prixTrajet } = require("../src/prix");
  const a = train("A", "1101", [["Clermont", null, H(8)], ["Nevers", H(9), H(9, 2)], ["Paris", H(10), null]]);
  a.prix = { seconde: 30, premiere: 40 };
  const b = train("B", "9001", [["Paris", null, H(10, 20)], ["Lille", H(11, 20), null]]);
  b.prix = { seconde: 20, premiere: 25 };
  const p = creerPlanificateur([a, b]);
  const [j] = p.chercher("Nevers", "Lille", H(8));
  /* Nevers→Paris = 58 min sur 120 : 30 × 0,483 = 14,5 ; Paris→Lille = train entier : 20 */
  assert.strictEqual(j.correspondances, 1);
  assert.strictEqual(prixTrajet(j).seconde, 34.5);
  const [k] = p.chercher("Clermont", "Paris", H(8));
  assert.strictEqual(prixTrajet(k).seconde, 30);
});

test("voies à quai : voie configurée gardée si elle existe, sinon voie plausible", () => {
  process.env.DEMO = "1";
  const data = require("../src/data");
  /* voie configurée et existante : conservée */
  assert.strictEqual(data.voie("Brioude", { axe: 3, sens: "vers_clermont", numero: "2302" }), "1");
  const v = data.voie("Clermont-Ferrand", { axe: 1, sens: "depuis_clermont", numero: "1101" });
  assert.ok(+v >= 1 && +v <= 8);
  assert.match(data.infosQuais("Clermont-Ferrand"), /8 voies à quai · 4 quais · quai max 498 m/);
});

test("gares : « Saint » = « St » entre compagnies, et quais réels pour toute gare", () => {
  const data = require("../src/data");
  assert.strictEqual(cleGare("Saint-Germain-des-Fossés"), cleGare("St-Germain des Fossés"));
  /* gare absente de gares.json : voies et quais viennent de la liste SNCF */
  const f = data.fiche("Mont-sur-Meurthe");
  assert.strictEqual(f.voies_quai, 2);
  assert.strictEqual(f.longueur_quai_max, 206);
  /* sans voie configurée : une voie qui existe à quai */
  const v = data.voie("Mont-sur-Meurthe", { axe: null, sens: null, numero: "7345" });
  assert.ok(+v >= 1 && +v <= 2);
  assert.strictEqual(data.fiche("Paris Nord").voies_quai > 0, true);
});

test("panneau : chaque compagnie présente garde des lignes", () => {
  const { panacher } = require("../src/panneau");
  const r = (cie, t) => ({ circ: { compagnie: { id: cie } }, reelle: t });
  const tous = [...Array.from({ length: 10 }, (_, i) => r("a", i)), r("b", 50), r("b", 60), r("c", 70)];
  const sel = panacher(tous, 8);
  assert.strictEqual(sel.length, 8);
  assert.ok(sel.filter((x) => x.circ.compagnie.id === "b").length >= 2);
  assert.ok(sel.some((x) => x.circ.compagnie.id === "c"));
  assert.deepStrictEqual(sel.map((x) => x.reelle), [...sel.map((x) => x.reelle)].sort((x, y) => x - y));
});
