"use strict";
const test = require("node:test");
const assert = require("node:assert");
const s = require("../src/stats");
const { cleGare } = require("../src/temps");

const H = (h, m = 0) => h * 60 + m;
const co = (id) => ({ id, nom: id, couleur: "#000" });
const train = (cie, numero, arrets, extra = {}) => ({
  numero, compagnie: co(cie), jour: 0, gamme: "regio", retard: null, materiel: null,
  arrets: arrets.map(([gare, arr, dep]) => ({ gare, cle: cleGare(gare), arr, dep })), ...extra,
});
const d = {
  circulations: [
    train("a", "1", [["Clermont", null, H(8)], ["Riom", H(8, 20), H(8, 22)], ["Gannat", H(8, 50), null]], { materiel: "RGL 01" }),
    train("b", "2", [["Gannat", null, H(9, 5)], ["Vichy", H(9, 25), null]]),
    train("b", "3", [["Vichy", null, H(9, 0)], ["Gannat", H(9, 20), null]]),
    train("a", "4", [["Riom", null, H(12)], ["Clermont", H(12, 20), null]], { materiel: "RGL 01" }),
  ],
  compagnies: [co("a"), co("b")],
};

test("hubs : correspondance Gannat entre deux compagnies", () => {
  const h = s.hubs(d, H(8));
  assert.strictEqual(h[0].nom, "Gannat");
  assert.ok(h[0].n >= 1);
});

test("frequence : trains de A vers B dans l'ordre seulement", () => {
  const f = s.frequence(d, cleGare("Clermont"), cleGare("Gannat"), H(7));
  assert.strictEqual(f.deps.length, 1);
  assert.strictEqual(s.frequence(d, cleGare("Gannat"), cleGare("Clermont"), H(7)).deps.length, 0);
});

test("trous : un grand creux entre 8h22 et 23h pour Riom ressort", () => {
  const t = s.trous(d, H(7), { mini: 180 });
  const riom = t.find((x) => x.nom === "Riom");
  assert.ok(riom && riom.duree >= 180);
});

test("rotation : rupture si la rame repart d'une autre gare", () => {
  const r = s.rotation(d, "rgl 01");
  assert.strictEqual(r.lignes.length, 2);
  assert.strictEqual(r.lignes[1].rupture, "Gannat");
  assert.strictEqual(r.lignes[1].repos, H(12) - H(8, 50));
});

test("pointe : 24 points, trains comptés une fois", () => {
  const p = s.pointe(d, H(8));
  assert.strictEqual(p.length, 24);
  assert.strictEqual(p[0].total, 1);
});

test("prochains : un départ par destination", () => {
  const p = s.prochains(d, cleGare("Gannat"), H(9));
  assert.strictEqual(p.length, 1);
  assert.strictEqual(p[0].vers, "Vichy");
});

test("rotation : deux compagnies avec une rame du même nom ne sont pas mélangées", () => {
  const dd = {
    circulations: [
      train("a", "1", [["Paris", null, H(8)], ["Lyon", H(10), null]], { materiel: "TGV 002" }),
      train("b", "9", [["Lille", null, H(9)], ["Paris", H(10), null]], { materiel: "TGV 002" }),
    ],
    compagnies: [co("a"), co("b")],
  };
  const amb = s.rotation(dd, "TGV 002");
  assert.ok(amb.ambigu && amb.ambigu.length === 2 && !amb.lignes.length);
  const a = s.rotation(dd, "a::TGV 002");
  assert.strictEqual(a.lignes.length, 1);
  assert.strictEqual(a.lignes[0].c.numero, "1");
  assert.strictEqual(a.lignes.filter((x) => x.rupture).length, 0);
});

test("trous : une journée de service complète, indépendante de l'heure de la commande ; un trou ouvert est un minimum", () => {
  const dd = {
    circulations: [
      train("a", "1", [["Riom", null, H(10)], ["Gannat", H(10, 30), null]]),
      train("a", "2", [["Riom", null, H(11)], ["Gannat", H(11, 30), null]]),
      train("a", "3", [["Riom", null, H(11, 30)], ["Gannat", H(18), null]]),
    ],
    compagnies: [co("a")],
  };
  const matin = s.trous(dd, H(7), { mini: 180 }), soir = s.trous(dd, H(22, 33), { mini: 180 });
  assert.deepStrictEqual(matin.map((x) => [x.nom, x.duree]), soir.map((x) => [x.nom, x.duree]));
  const riom = soir.find((x) => x.nom === "Riom");
  assert.strictEqual(riom.finOuverte, true);
  assert.strictEqual(riom.debutOuvert, false);
  assert.strictEqual(riom.de, H(11, 30));
  assert.strictEqual(riom.a, H(23));
  const gannat = soir.find((x) => x.nom === "Gannat");
  assert.strictEqual(gannat.finOuverte, false);
  assert.deepStrictEqual([gannat.de, gannat.a], [H(11, 30), H(18)]);
  /* après 23 h : la journée de demain (les trains de demain n'existent pas dans ce jeu d'essai, donc plus aucun passage) */
  assert.strictEqual(s.trous(dd, H(23, 30), { mini: 180 })[0].ws, 1440 + 360);
});

test("repartition : relations distinctes par compagnie (deux sens = une relation), trains comptés une fois", () => {
  const dedans = (cle) => ["clermont", "riom", "gannat"].includes(cle);
  const dd = {
    circulations: [
      train("a", "1", [["Clermont", null, H(8)], ["Gannat", H(9), null]]),
      train("a", "2", [["Gannat", null, H(10)], ["Clermont", H(11), null]]),
      { ...train("a", "2", [["Gannat", null, H(10)], ["Clermont", H(11), null]]), jour: 1 },
      train("a", "3", [["Clermont", null, H(12)], ["Riom", H(12, 20), null]]),
      train("b", "9", [["Riom", null, H(8)], ["Lyon", H(11), null]]),
      train("b", "10", [["Lille", null, H(8)], ["Paris", H(11), null]]),
    ],
    compagnies: [co("a"), co("b")],
  };
  const r = s.repartition(dd, dedans);
  const a = r.find((x) => x.id === "a"), b = r.find((x) => x.id === "b");
  assert.strictEqual(a.relations, 2);
  assert.strictEqual(a.trains, 3);
  assert.strictEqual(a.internes, 2);
  assert.strictEqual(b.relations, 1);
  assert.strictEqual(b.traversent, 1);
  assert.strictEqual(r.length, 2);
});
