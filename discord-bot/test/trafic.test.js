"use strict";
const test = require("node:test");
const assert = require("node:assert");
const trafic = require("../src/trafic");
const { cleGare } = require("../src/temps");

const H = (h, m = 0) => h * 60 + m;
const co = (id) => ({ id, nom: id, couleur: "#000", ok: true });
const train = (cie, numero, arrets, extra = {}) => ({
  numero, compagnie: co(cie), jour: 0, gamme: "regio", retard: null, en_circulation: false,
  arrets: arrets.map(([gare, arr, dep]) => ({ gare, cle: cleGare(gare), arr, dep })), ...extra,
});
const A = train("a", "2101", [["Clermont", null, H(8)], ["Riom", H(8, 20), H(8, 22)], ["Gannat", H(8, 50), null]], { retard: 6 });
const B = train("b", "7003", [["Gannat", null, H(9, 5)], ["Vichy", H(9, 25), null]]);
const C = train("a", "2103", [["Gannat", null, H(9, 5)], ["Clermont", H(9, 50), null]]); /* demi-tour : exclu */
const d = { circulations: [A, B, C], compagnies: [co("a"), co("b")] };

test("position : interpolée entre deux arrêts, retard pris en compte", () => {
  const p = trafic.position(A, H(8, 11)); /* retard 6 → 8:05 dans l'horaire */
  assert.strictEqual(p.precedent.gare, "Clermont");
  assert.strictEqual(p.suivant.gare, "Riom");
  assert.ok(Math.abs(p.avance - 5 / 20) < 1e-9);
  assert.strictEqual(trafic.position(A, H(7)), null);
  assert.strictEqual(trafic.position(A, H(11)), null);
});

test("position : à quai pendant l'arrêt", () => {
  const p = trafic.position(A, H(8, 28)); /* 8:22 dans l'horaire = fin d'arrêt à Riom */
  assert.strictEqual(p.aQuai, true);
  assert.strictEqual(p.precedent.gare, "Riom");
});

test("en ligne et retards", () => {
  assert.strictEqual(trafic.enLigne(d, H(8, 30)).length, 1);
  const r = trafic.retards(d, H(8, 30));
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].retard, 6);
  assert.strictEqual(trafic.retards(d, H(8, 30), { compagnie: "b" }).length, 0);
  assert.strictEqual(trafic.retards(d, H(12)).length, 0); /* déjà arrivé */
  const pct = trafic.ponctualite(d, H(8, 30));
  assert.deepStrictEqual([pct[0].enLigne, pct[0].enRetard, pct[1].enLigne], [1, 1, 0]);
});

test("correspondances entre compagnies, avec retard et sans demi-tour", () => {
  const r = trafic.correspondances(d, "Gannat", H(8, 30), { mini: () => 6 });
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].arrivee.heure, H(8, 56)); /* 8:50 + 6 */
  assert.deepStrictEqual(r[0].correspondances.map((x) => x.c.numero), ["7003"]); /* 2103 = demi-tour et même compagnie */
  assert.strictEqual(r[0].correspondances[0].attente, 9); /* 9:05 - 8:56 */
  /* trop juste (8:56 → 9:00 = 4 min < 6) : pas de correspondance */
  const juste = { ...d, circulations: [A, train("b", "7001", [["Gannat", null, H(9)], ["Vichy", H(9, 20), null]])] };
  assert.strictEqual(trafic.correspondances(juste, "Gannat", H(8, 30), { mini: () => 6 }).length, 0);
});

test("flotte : galerie avec livrée perso, images relatives résolues", async () => {
  const { html } = require("../src/flotte");
  const h = html({ nom: "Arverne", couleur: "#C8461C" }, [
    { nom: "BB 26000", quantite: 3, img: "https://www.train-empire.com/fr/matos/518.png", perso: false },
    { nom: "Z 55500", quantite: 2, img: "https://www.train-empire.com/fr/matos/co20649/537.png", perso: true },
  ]);
  assert.match(h, /co20649\/537\.png/);
  assert.strictEqual((h.match(/livrée perso/g) || []).length, 1);
  /* résolution des URL relatives comme dans te.js */
  const abs = (u) => new URL(u, "https://www.train-empire.com/fr/matos/").href;
  assert.strictEqual(abs("/fr/matos/co20649/537.png"), "https://www.train-empire.com/fr/matos/co20649/537.png");
  assert.strictEqual(abs("518.png"), "https://www.train-empire.com/fr/matos/518.png");
  assert.ok(/\/matos\/co\d+\//.test(abs("co20649/537.png")));
});

test("gares européennes : positions, homonymes départagés par le voisinage", () => {
  const data = require("../src/data");
  /* gare hors réseau Arverne et hors liste SNCF */
  const g = data.coordonnees("Genève-Cornavin");
  assert.ok(g && Math.abs(g[0] - 46.21) < 0.1 && Math.abs(g[1] - 6.14) < 0.1);
  const m = data.coordonnees("Millau");
  assert.ok(m && Math.abs(m[0] - 44.1) < 0.1);
  assert.strictEqual(data.coordonnees("Gare Imaginaire Du Néant"), null);
  assert.ok(data.pointsFond().length > 5000);
});

test("couleurs des compagnies : distinctes par défaut, couleur valide conservée", () => {
  process.env.COMPANY_1_NAME = "A"; process.env.COMPANY_1_KEY = "k";
  process.env.COMPANY_2_NAME = "B"; process.env.COMPANY_2_KEY = "k";
  process.env.COMPANY_3_NAME = "C"; process.env.COMPANY_3_KEY = "k"; process.env.COMPANY_3_COLOR = "#123456";
  process.env.COMPANY_4_NAME = "D"; process.env.COMPANY_4_KEY = "k"; process.env.COMPANY_4_COLOR = "#123456"; /* doublon */
  delete require.cache[require.resolve("../src/config")];
  const { compagnies } = require("../src/config");
  const couleurs = compagnies.map((c) => c.couleur);
  assert.strictEqual(new Set(couleurs).size, 4);
  assert.ok(couleurs.every((c) => /^#[0-9a-f]{6}$/i.test(c) && c !== "#888888"));
  assert.strictEqual(compagnies[2].couleur, "#123456");
  for (const i of [1, 2, 3, 4]) { delete process.env[`COMPANY_${i}_NAME`]; delete process.env[`COMPANY_${i}_KEY`]; delete process.env[`COMPANY_${i}_COLOR`]; }
  delete require.cache[require.resolve("../src/config")];
});

test("flotte : les livrées perso passent en premier", () => {
  const { trier } = require("../src/flotte");
  const t = trier([
    { nom: "A", quantite: 9, perso: false },
    { nom: "B", quantite: 1, perso: true },
    { nom: "C", quantite: 5, perso: true },
    { nom: "D", quantite: 7, perso: false },
  ]);
  assert.deepStrictEqual(t.map((x) => x.nom), ["C", "B", "A", "D"]);
});

test("spot : à quai et trains attendus, filtrés par compagnie", () => {
  /* A à Riom 8:20-8:22 +6 min de retard → à quai à 8:27 */
  let r = trafic.spot(d, cleGare("Riom"), H(8, 27));
  assert.deepStrictEqual(r.map((x) => [x.circ.numero, x.etat]), [["2101", "quai"]]);
  /* Gannat à 8:30 : A arrive à 8:56 (retard compris), B et C partent à 9:05 (hors fenêtre de 45 min pour B/C : 9:05 > 9:15 ? non, dans la fenêtre) */
  r = trafic.spot(d, cleGare("Gannat"), H(8, 30), { fenetre: 30 });
  assert.deepStrictEqual(r.map((x) => [x.circ.numero, x.etat, x.dans]), [["2101", "arrive", 26]]);
  assert.strictEqual(trafic.spot(d, cleGare("Gannat"), H(8, 30), { compagnie: "b", fenetre: 30 }).length, 0);
  assert.strictEqual(trafic.spot(d, cleGare("Riom"), H(8, 27), { compagnie: "b" }).length, 0);
});

test("spot : image du matériel retrouvée dans la flotte", () => {
  const { imageDe } = require("../src/spot-gare");
  const engins = [{ nom: "BB 26000", img: "https://x/a.png" }, { nom: "Autorail X", img: null }];
  assert.strictEqual(imageDe("BB 26000", engins), "https://x/a.png");
  assert.strictEqual(imageDe("Rame BB26000 + 4 voitures", engins), "https://x/a.png");
  assert.strictEqual(imageDe("Autorail X", engins), null);
  assert.strictEqual(imageDe(null, engins), null);
});

test("spot : rame Arverne → série → engin de la flotte, sinon livrée locale", () => {
  const { imageDe } = require("../src/spot-gare");
  const opt = { rames: new Map([["rgl01", "regiolis"], ["ic01", "intercites"]]), series: { regiolis: { id_te: 9, engin_te: "Regiolis B84500" }, intercites: { id_te: 176, engin_te: "SNCF BB 26000" } }, locale: (c) => (c === "intercites" ? "data:local" : null) };
  const engins = [{ id: 9, nom: "Régiolis B 84500", img: "https://x/r.png" }, { id: 176, nom: "SNCF BB 26000", img: null }];
  assert.strictEqual(imageDe("RGL 01", engins, opt), "https://x/r.png");
  assert.strictEqual(imageDe("IC 01", engins, opt), "data:local");
  assert.strictEqual(imageDe("TGV 01", engins, opt), null);
});

test("carte : un direct longue distance suit les liaisons connues si le détour est raisonnable", () => {
  const { tracerChemins } = require("../src/carte");
  const P = [45.18, 0.72], L = [45.83, 1.27], C = [45.78, 3.08], Y = [45.76, 4.86], N = [48.85, 2.37];
  const e = (a, b) => ({ a, b });
  const ch = tracerChemins([e(P, L), e(L, C), e(C, Y), e(P, Y), e(N, Y), e(N, C)]);
  const p = ch.get(P.join(",") + "|" + Y.join(","));
  assert.deepStrictEqual(p, [P, L, C, Y]); /* Périgueux → Limoges → Clermont → Lyon */
  assert.ok(!ch.has(N.join(",") + "|" + Y.join(","))); /* Paris–Lyon : pas de détour raisonnable, reste droit */
});

test("rails : un trajet Périgueux → Lyon suit les voies (par Clermont) et reste raisonnable", () => {
  const rails = require("../src/rails");
  assert.ok(rails.disponible());
  const c = rails.chemin([45.1835, 0.7218], [45.7606, 4.8597]);
  assert.ok(c && c.length > 20);
  assert.ok(c.some(([la, lo]) => Math.abs(la - 45.78) < 0.15 && Math.abs(lo - 3.1) < 0.2), "passe près de Clermont-Ferrand");
  assert.strictEqual(rails.chemin([0, 0], [1, 1]), null); /* hors réseau */
});

test("quais : une gare hors liste SNCF reçoit une estimation étiquetée, proportionnelle au trafic", () => {
  const d = require("../src/data");
  const circ = [];
  for (let i = 0; i < 60; i++) circ.push(train("a", String(3000 + i), [["Zzz Hbf", null, H(8)], ["Yyy-Dorf", H(9), null]]));
  circ.forEach((c, i) => (c.id = "t" + i));
  d.estimerVoies(circ);
  const grande = d.fiche("Zzz Hbf"), petite = d.fiche("Yyy-Dorf");
  assert.strictEqual(grande.estime, true);
  assert.strictEqual(grande.voies_quai, petite.voies_quai); /* même trafic : mêmes voies */
  assert.ok(grande.voies_quai >= 5 && grande.voies_quai <= 7); /* 1 + √(60/2) ≈ 6 */
  assert.match(d.infosQuais("Zzz Hbf"), /estimé/);
  const n = d.voie("Zzz Hbf", { numero: "3007", axe: null });
  assert.ok(+n >= 1 && +n <= grande.voies_quai);
  d.estimerVoies([]); /* ne pas polluer les autres tests */
});

test("rails : Paris-Est → Strasbourg est plus court par la LGV que par la ligne classique", () => {
  const rails = require("../src/rails");
  const PE = [48.8788, 2.3592], SXB = [48.5853, 7.7339];
  const lgv = rails.longueur(rails.chemin(PE, SXB, { grandeVitesse: true }));
  const classique = rails.longueur(rails.chemin(PE, SXB, { grandeVitesse: false }));
  assert.ok(lgv < classique - 20, `LGV ${Math.round(lgv)} km, classique ${Math.round(classique)} km`);
});

test("carte : modeTroncon suit la liste LGV du jeu et la vitesse", () => {
  const { modeTroncon } = require("../src/carte");
  const { cleGare } = require("../src/temps");
  const PE = cleGare("Paris Est"), SXB = cleGare("Strasbourg-Ville");
  assert.strictEqual(modeTroncon(null, null, 480, 590, PE, SXB), "g"); /* 502 km classique en 1 h 50 : impossible */
  assert.strictEqual(modeTroncon(null, null, 480, 780, PE, SXB), ""); /* 5 h : ligne classique */
  assert.strictEqual(modeTroncon([46.9885, 3.1527], [45.7786, 3.1006], 0, 60, "nevers", "clermont ferrand"), ""); /* pas de LGV */
});

test("carte : pas de LGV sans tracé LGV (Nevers → Clermont-Ferrand)", () => {
  const { modeTroncon } = require("../src/carte");
  assert.strictEqual(modeTroncon([46.9885, 3.1527], [45.7786, 3.1006], 0, 40), "");
});

test("iata : OpenStreetMap, désaccord Wikidata, aéroport et gare sans code", () => {
  const iata = require("../src/iata");
  assert.strictEqual(iata.code("Bruxelles-Midi").code, "ZYR");
  assert.strictEqual(iata.code("Lyon Part-Dieu").code, "XYD");
  assert.strictEqual(iata.code("Zürich HB").code, "ZLP"); /* Hauptbahnhof = HB */
  const m = iata.code("Mannheim Hbf");
  assert.ok(m.source === "OpenStreetMap" && m.autre && m.autre.source === "Wikidata" && m.autre.code !== m.code);
  assert.ok(iata.parCode("zyr").length >= 1);
  assert.strictEqual(iata.code("Gare qui n'existe pas"), null);
  assert.ok(require("../data/iata-osm.json").aeroports.includes("FCO")); /* codes d'aéroports signalés */
});

test("iata : trigramme SNCF (code interne) et recherche inverse", () => {
  const iata = require("../src/iata");
  assert.strictEqual(iata.trigramme("Paris Nord"), "PNO");
  assert.strictEqual(iata.trigramme("Lyon Part-Dieu"), "LYD");
  assert.ok(iata.parTrigramme("pno").includes("paris nord"));
  assert.strictEqual(iata.trigramme("Bruxelles-Midi"), null); /* gare étrangère : pas de trigramme SNCF */
});

test("iata : code national d'une gare étrangère (OpenStreetMap)", () => {
  const iata = require("../src/iata");
  assert.deepStrictEqual(iata.codeNational("Bruxelles-Midi"), { code: "FBMZ", pays: "BE" }); /* railway:ref, pas le CRS BXS */
  assert.strictEqual(iata.codeNational("Lyon Part-Dieu"), null); /* France : trigramme SNCF */
  assert.strictEqual(iata.codeNational("Mannheim Hbf").code, "RM");
  assert.strictEqual(iata.codeNational("Gare qui n'existe pas"), null);
});

test("voies : deux trains simultanés n'ont pas la même voie, la voie configurée ne vaut que pour Arverne", () => {
  const data = require("../src/data");
  const { cleGare } = require("../src/temps");
  const G = "Paris Gare de Lyon";
  const mk = (id, cie, dep) => ({ id, numero: id, axe: 1, compagnie: { id: cie, nom: cie }, arrets: [{ gare: G, cle: cleGare(G), arr: null, dep }, { gare: "Lyon Part-Dieu", cle: cleGare("Lyon Part-Dieu"), arr: dep + 120, dep: null }] });
  const d = { circulations: [mk("a1", "Arverne", 240), mk("r1", "R'Mobilité", 240), mk("r2", "R'Mobilité", 240), mk("r3", "R'Mobilité", 242), mk("a2", "Arverne", 270)] };
  const v = (id) => data.voie(G, d.circulations.find((c) => c.id === id), d);
  assert.strictEqual(v("a1"), "M"); /* Arverne : voie configurée */
  assert.strictEqual(v("a2"), "M"); /* 30 min plus tard : libre */
  const simultanes = ["a1", "r1", "r2", "r3"].map(v);
  assert.strictEqual(new Set(simultanes).size, 4, simultanes.join(","));
  assert.ok(/^\d+$/.test(v("r1"))); /* autre compagnie : voie numérotée */
});

test("carte : une région ne garde que ses gares et les liaisons qui y entrent", () => {
  const { reseau, REGIONS } = require("../src/carte");
  const { cleGare } = require("../src/temps");
  const mk = (id, gares) => ({ id, numero: id, compagnie: { id: "a", nom: "A", couleur: "#c8461c" }, arrets: gares.map(([g, t]) => ({ gare: g, cle: cleGare(g), arr: t, dep: t })) });
  const d = { circulations: [mk("1", [["Rennes", 0], ["Paris Montparnasse", 120]]), mk("2", [["Lyon Part-Dieu", 0], ["Marseille St Charles", 100]])], compagnies: [] };
  const tout = reseau(d, {});
  const bretagne = reseau(d, { region: "bretagne" });
  assert.ok(tout.gares.size >= 4 && tout.aretes.length === 2);
  assert.deepStrictEqual([...bretagne.gares.values()].map((g) => g.nom), ["Rennes"]);
  assert.strictEqual(bretagne.aretes.length, 1); /* Rennes → Paris entre dans la région, Lyon → Marseille non */
  assert.ok(Object.keys(REGIONS).length <= 25); /* limite des choix Discord */
});

test("un train signalé en cours par le jeu mais dont l'horaire tombe le lendemain est recalé sur aujourd'hui", () => {
  const mk = (jour, ec) => ({ retard: 0, en_circulation: ec, arrets: [{ arr: null, dep: jour * 1440 + 1215 }, { arr: jour * 1440 + 1455, dep: null }] });
  const p = require("../src/trafic").position(mk(1, true), 1246);
  assert.ok(p && !p.attente && p.avance > 0 && p.avance < 1);
  assert.equal(require("../src/trafic").position(mk(1, false), 1246), null);
});

test("enLigne : un train du jeu « en cours » hors de son horaire n'est compté qu'avec `attente`", () => {
  const X = train("a", "2201", [["Clermont", null, H(8)], ["Riom", H(8, 30), null]], { en_circulation: true });
  const dd = { circulations: [X], compagnies: [co("a")] };
  assert.strictEqual(trafic.enLigne(dd, H(7, 50)).length, 0);
  assert.strictEqual(trafic.enLigne(dd, H(7, 50), { attente: true }).length, 1);
  assert.strictEqual(trafic.enLigne(dd, H(8, 10)).length, 1);
});

test("enLigne : le même train (aujourd'hui + demain) n'est compté qu'une fois", () => {
  const X = train("a", "2202", [["Clermont", null, H(8)], ["Riom", H(8, 30), null]], { en_circulation: true });
  const Y = { ...X, jour: 1 };
  const dd = { circulations: [X, Y], compagnies: [co("a")] };
  assert.strictEqual(trafic.enLigne(dd, H(8, 10)).length, 1);
  assert.strictEqual(trafic.enLigne(dd, H(7, 50), { attente: true }).length, 1);
});
