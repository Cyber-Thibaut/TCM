/* Test du calculateur d'itinéraire sans navigateur : node outils/test_itineraire.js
   Charge site.js, arverne.js et le moteur avec un fetch qui lit les fichiers du dépôt
   (les relais /api/* répondent 503, comme sans clé), puis vérifie quelques trajets mixtes. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const racine = path.join(__dirname, "..");

const noop = () => {};
/* élément factice : toute méthode inconnue est une fonction qui ne fait rien */
const el = () => {
  const base = { querySelectorAll: () => [], querySelector: () => null, hasAttribute: () => false, getAttribute: () => null, style: {}, dataset: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, children: [] };
  return new Proxy(base, { get: (o, k) => (k in o ? o[k] : typeof k === "string" ? noop : undefined), set: (o, k, v) => ((o[k] = v), true) });
};
const doc = el();
Object.assign(doc, { documentElement: el(), body: el(), head: el(), getElementById: () => null, readyState: "complete", createElement: el });
const store = {};
const ctx = {
  console, setTimeout, clearTimeout, setInterval: () => 0, URL, URLSearchParams, Intl, Date, Math, JSON, Promise,
  document: doc,
  location: { search: "", pathname: "/itineraire.html", href: "http://local/itineraire.html" },
  localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)) },
  matchMedia: () => ({ matches: false, addEventListener: noop }),
  navigator: {},
  addEventListener: noop,
  dispatchEvent: noop,
  CustomEvent: function () {},
  BroadcastChannel: undefined,
  fetch: async (url) => {
    const u = String(url).split("?")[0];
    const f = path.join(racine, u);
    if (u.startsWith("/api/") || !fs.existsSync(f)) return { ok: false, status: u.startsWith("/api/") ? 503 : 404, headers: { get: () => "" }, json: async () => ({}) };
    const txt = fs.readFileSync(f, "utf8");
    return { ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => JSON.parse(txt), text: async () => txt };
  },
};
ctx.window = ctx;
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ["assets/js/site.js", "assets/js/arverne.js", "assets/js/arverne-incidents.js", "assets/js/itineraire-moteur.js", "assets/js/itineraire-arverne.js"]) {
  const p = path.join(racine, f);
  if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, "utf8"), ctx, { filename: f });
}
module.exports = ctx;

if (require.main === module)
  (async () => {
    const { TCM } = ctx;
    const env = await TCM.environnementItineraire();
    const id = (n) => {
      const a = env.I.arrets.find((x) => x.nom === n);
      if (!a) throw new Error("arrêt introuvable : " + n);
      return a.id;
    };
    /* un mercredi après la mise en service du nouveau réseau (trains en horaires théoriques au-delà de demain) */
    const jour = new Date(Math.max(Date.now(), TCM.date(env.R.mise_en_service).getTime()));
    jour.setHours(0, 0, 0, 0);
    while (jour.getDay() !== 3) jour.setDate(jour.getDate() + 1);
    const a = (h) => new Date(jour.getTime() + h * 3600000);
    let echecs = 0;
    const cas = async (titre, de, vers, h, verif) => {
      const M = await env.moteur(a(h));
      const res = M.alternatives(id(de), id(vers), a(h), {});
      console.log("\n## " + titre + " (" + h + " h)");
      for (const r of res) console.log("  " + TCM.resumeTexte(r, env));
      const ok = verif(res);
      if (!ok) echecs++;
      console.log(ok ? "  ✔" : "  ✘ ÉCHEC");
    };
    /* cas tirés des horaires Arverne (aucun nom de gare en dur), heure relative au jour testé */
    const X = env.exemplesTrain();
    const h = (x) => x.heure.getHours() + x.heure.getMinutes() / 60;
    const nomDe = (k) => env.I.arrets.find((x) => x.id === k).nom;
    const trainCas = async (titre, x, verif) => (x ? cas(titre, nomDe(x.de), nomDe(x.a), h(x), verif) : console.log("\n## " + titre + " : pas de cas dans les données"));
    await trainCas("Train direct depuis le siège", X.direct, (r) => r[0] && r[0].trains[0].circulation.numero === X.direct.circulation.numero);
    await trainCas("Train ↔ train au siège (temps minimum respecté)", X.trainTrain, (r) => {
      const t = r[0] && r[0].trains;
      if (!t || t.length !== 2) return false;
      const attente = (t[1].debut - t[0].fin) / 60000;
      return attente >= env.gares[t[0].vers].correspondance;
    });
    await trainCas("Arrêt TCM puis train", X.busTrain, (r) => r[0] && r[0].etapes[0].mode === "marche" && r[0].trains.length >= 1);
    await trainCas("Train puis bus", X.trainBus, (r) => r[0] && r[0].trains.length && r[0].etapes[r[0].etapes.length - 1].mode === "bus");
    await trainCas("Autre gare reliée au TCM", X.relie, (r) => r[0] && r[0].etapes[0].mode === "marche" && r[0].trains.length >= 1);
    await cas("Bus seul (inchangé)", "L'Attaque", "Pôle Tertiaire", 8, (r) => r[0] && !r[0].trains.length);
    console.log(echecs ? `\n${echecs} cas en échec` : "\nTous les cas passent");
    process.exit(echecs ? 1 : 0);
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
