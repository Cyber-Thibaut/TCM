/* Heures de passage des gares sans heure dans le flux : la grille publiée prime sur l'interpolation.
   node outils/test_combler.js */
"use strict";
const fs = require("fs");
const path = require("path");
const ctx = require("./test_itineraire.js");
const G = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data/arverne/grille.json"), "utf8")).circulations;
let echecs = 0;
const ok = (t, v) => (console.log((v ? "  ✔ " : "  ✘ ÉCHEC ") + t), v || echecs++);
for (const num of ["21104", "2223"]) {
  const ref = G.find((c) => c.numero === num);
  /* flux incomplet : départ et arrivée seulement, comme le donne parfois le jeu */
  const A = ref.arrets;
  const flux = Object.assign({}, ref, { arrets: A.map((a, i) => (i === 0 || i === A.length - 1 ? a : { gare: a.gare, arrivee: null, depart: null })) });
  const r = ctx.ARV.combler(flux, ref);
  ok(num + " : toutes les heures de la grille retrouvées", r.arrets.every((a, i) => a.arrivee === A[i].arrivee && a.depart === A[i].depart));
  /* décalé de 10 min (le jeu a recalé le train) : même durée, heures décalées */
  const m = (h) => (h == null ? null : (x => String(Math.floor(x / 60) % 24).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0"))(+h.slice(0, 2) * 60 + +h.slice(3) + 10));
  const f2 = Object.assign({}, ref, { arrets: A.map((a, i) => (i === 0 ? Object.assign({}, a, { depart: m(a.depart) }) : i === A.length - 1 ? Object.assign({}, a, { arrivee: m(a.arrivee) }) : { gare: a.gare, arrivee: null, depart: null })) });
  const r2 = ctx.ARV.combler(f2, ref);
  ok(num + " : recalé sur le départ décalé", r2.arrets.every((a, i) => i === 0 || i === A.length - 1 || (a.depart === m(A[i].depart) && a.arrivee === m(A[i].arrivee))));
  /* grille périmée (durée très différente) : on n'y touche pas */
  const vieille = Object.assign({}, ref, { arrets: A.map((a, i) => (i === A.length - 1 ? Object.assign({}, a, { arrivee: m(m(m(m(m(a.arrivee)))))}) : a)) });
  ok(num + " : grille périmée ignorée", ctx.ARV.combler(flux, vieille) === flux);
}
console.log(echecs ? "\n" + echecs + " échec(s)" : "\nToutes les vérifications passent");
process.exit(echecs ? 1 : 0);
