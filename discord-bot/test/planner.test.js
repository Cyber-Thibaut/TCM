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
  assert.strictEqual(data.voie("Brioude", { axe: 3, sens: "vers_clermont", numero: "2302", compagnie: { nom: "Arverne" } }), "1");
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

test("positions : noms du jeu avec pays, pictogrammes ou suffixes", () => {
  const data = require("../src/data");
  for (const n of ["Essen (BE)", "Bruxelles-Aéroport-Zaventem ✈", "Kontich-Lint", "Hove (BE)", "Berlin Hbf-Lehrter", "Frankfurt am Main Hbf"])
    assert.ok(data.coordonnees(n), "position manquante : " + n);
  /* le pays entre parenthèses départage les homonymes */
  assert.ok(Math.abs(data.coordonnees("Essen (BE)")[1] - 4.451) < 0.01);
  assert.ok(Math.abs(data.coordonnees("Hove (BE)")[0] - 51.1531) < 0.01);
  assert.ok(Math.abs(data.coordonnees("Essen Hbf")[1] - 7.0148) < 0.01);
});

test("itinéraire : on garde l'option sans correspondance même si plus lente, et les trains roulent chaque jour", () => {
  const c = [
    train("A", "1", [["X", null, H(8)], ["Y", H(8, 30), null]]),
    train("B", "2", [["Y", null, H(8, 45)], ["Z", H(9, 10), null]]),
    train("C", "3", [["X", null, H(8)], ["Z", H(10), null]]),
  ];
  const r = creerPlanificateur(c).chercher("X", "Z", H(7, 50), 3);
  assert.ok(r.some((j) => j.correspondances === 0 && j.arrivee === H(10)));
  assert.ok(r.some((j) => j.correspondances === 1 && j.arrivee === H(9, 10)));
  /* tard le soir : sans répétition rien, avec répétition le train du lendemain */
  assert.deepStrictEqual(creerPlanificateur(c).chercher("X", "Z", H(22)), []);
  const l = creerPlanificateur(c, { repeter: { depuis: H(22), jusqua: H(22) + 2880 } }).chercher("X", "Z", H(22), 1);
  assert.strictEqual(l[0].depart, H(8) + 1440);
});

test("gares du jeu : positions OSM prioritaires, requête Overpass et rapprochement du CSV", () => {
  const { requetes, rapprocher, lireCsv } = require("../src/gares-jeu");
  const data = require("../src/data");
  const jeu = { BE: [{ id: "1", name: "Essen (BE)" }, { id: "2", name: "Kontich-Lint" }], DB: [{ id: "3", name: "Berlin Hbf-Lehrter" }] };
  const q = requetes(jeu).map((x) => x.texte).join("\n");
  assert.match(q, /area\["ISO3166-1"="BE"\]/);
  assert.match(q, /Kontich.\{1,3\}Lint/);
  assert.match(q, /Berlin.\{1,3\}Hbf.\{1,3\}Lehrter/);
  assert.ok(!q.includes("(BE)"));
  const csv = "@lat\t@lon\tname\tname:fr\tname:nl\tname:de\talt_name\tofficial_name\tuic_ref\twikidata\trailway\n51.4626\t4.451\tEssen\t\t\t\t\t\t8\tQ1\tstation\n51.1342\t4.4766\tKontich\t\t\t\t\t\t9\tQ2\tstation\n";
  const r = rapprocher(jeu, lireCsv(csv), {}, { approx: true });
  assert.deepStrictEqual(r.gares[cleGare("Essen (BE)")].slice(0, 3), [51.4626, 4.451, "osm"]);
  assert.ok(r.gares[cleGare("Kontich-Lint")]);
  assert.ok(data.positionConnue("Essen (BE)") && !data.positionConnue("Gare Imaginaire"));
});
