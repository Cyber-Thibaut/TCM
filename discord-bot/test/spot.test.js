"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { analyser, avancement } = require("../src/spot");

const BASE = "https://train-empire.com/fr/";
/* Extrait réel de la page d'accueil (décembre 2026), avec un nom piégé (parenthèses dans le nom) */
const bloc = (imgs, strong, trajet) => `<hr/><div class="rames"><table class="compo">\r
\t<tr>\r\n\t\t<td class="rames" style="border: 0">${imgs.map((x) => `<img src="${x}" alt="">`).join("")}</td>\r\n\t</tr>\r
\t<tr>\r\n\t\t<td style="border: 0"><strong>${strong}</strong>${trajet}</td>\r\n\t</tr>\r
</table>\r\n</div>`;
const PAGE = `<html><body><fieldset class="inscription"><legend>Connexion</legend>(rien) départ de X à 10:00</fieldset>
<fieldset class="inscription">\r\n\t<legend>Trains en circulation</legend>\r\n` +
  bloc(["./matos/3025.png", "./matos/3025.png", "./matos/3025.png"], `115932 (omnibus) par <em><span class="gtx">Xavier TRUPHEMUS</span></em>`, ` - départ de L&#039;île-Rousse à 20:48 - arrivée à Ponte-Leccia à 22:07`) +
  bloc(["./matos/468.png"], `5997 (Intercités) par <em>LoCoExpress</em>`, ` - départ de Paris Gare de Lyon à 20:31 - arrivée à Clermont-Ferrand à 23:32`) +
  bloc(["./matos/co12/3.png"], `Ligne (A) Express (TGV InOui) par <em>Coco &amp; Co</em>`, ` - départ de Aéroport Charles de Gaulle ✈ à 23:50 - arrivée à Strasbourg-Ville à 01:10`) +
  `<hr/>\t\t</fieldset>\r\n<fieldset><legend>Autre</legend><div class="rames"><img src="./matos/1.png"></div></fieldset></body></html>`;

test("analyser : trois trains, composition complète, entités décodées", () => {
  const t = analyser(PAGE, BASE);
  assert.strictEqual(t.length, 3);
  assert.deepStrictEqual(t[0].compo, Array(3).fill("https://train-empire.com/fr/matos/3025.png"));
  assert.strictEqual(t[0].nom, "115932");
  assert.strictEqual(t[0].service, "omnibus");
  assert.strictEqual(t[0].joueur, "Xavier TRUPHEMUS");
  assert.deepStrictEqual(t[0].depart, { gare: "L'île-Rousse", heure: "20:48" });
  assert.deepStrictEqual(t[0].arrivee, { gare: "Ponte-Leccia", heure: "22:07" });
});

test("analyser : parenthèses dans le nom, & dans le joueur, encadré suivant ignoré", () => {
  const t = analyser(PAGE, BASE)[2];
  assert.strictEqual(t.nom, "Ligne (A) Express");
  assert.strictEqual(t.service, "TGV InOui");
  assert.strictEqual(t.joueur, "Coco & Co");
  assert.strictEqual(t.depart.gare, "Aéroport Charles de Gaulle ✈");
  assert.strictEqual(t.compo[0], "https://train-empire.com/fr/matos/co12/3.png");
});

test("analyser : encadré vide → aucun train ; encadré absent → erreur claire", () => {
  assert.deepStrictEqual(analyser(`<fieldset><legend>Trains en circulation</legend>\n</fieldset>`, BASE), []);
  assert.throws(() => analyser("<html>maintenance</html>", BASE), /introuvable/);
});

test("avancement : milieu de trajet et passage de minuit", () => {
  const a = avancement({ depart: { heure: "20:00" }, arrivee: { heure: "22:00" } }, 21 * 60);
  assert.strictEqual(a.p, 0.5);
  assert.strictEqual(a.reste, 60);
  const b = avancement({ depart: { heure: "23:50" }, arrivee: { heure: "01:10" } }, 0 * 60 + 30);
  assert.strictEqual(b.reste, 40);
  assert.strictEqual(avancement({ depart: null, arrivee: null }), null);
});
