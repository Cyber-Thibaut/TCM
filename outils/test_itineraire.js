/* Test du calculateur d'itinéraire sans navigateur : node outils/test_itineraire.js
   Charge site.js, arverne.js et le moteur avec un fetch qui lit les fichiers du dépôt
   (les relais /api/* répondent 503, comme sans clé), puis vérifie quelques trajets mixtes. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const racine = path.join(__dirname, "..");

const noop = () => {};
const el = () => ({ addEventListener: noop, setAttribute: noop, querySelectorAll: () => [], querySelector: () => null, style: {}, dataset: {}, classList: { add: noop, remove: noop, toggle: noop } });
const doc = Object.assign(el(), { documentElement: el(), body: el(), getElementById: () => null, readyState: "complete", createElement: el });
const store = {};
const ctx = {
  console, setTimeout, clearTimeout, setInterval: () => 0, URL, URLSearchParams, Intl, Date, Math, JSON, Promise,
  document: doc,
  location: { search: "", pathname: "/itineraire.html", href: "http://local/itineraire.html" },
  localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)) },
  matchMedia: () => ({ matches: false, addEventListener: noop }),
  navigator: {},
  addEventListener: noop,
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
    await cas("Train direct", "Clermont-Ferrand", "Paris Bercy", 5.5, (r) => r[0] && r[0].trains[0].circulation.numero === "1101");
    await cas("Train ↔ train à Clermont (8 min mini)", "Le Puy-en-Velay", "Montluçon-Ville", 6, (r) =>
      r[0] && r[0].trains.length === 2 && r[0].trains[1].circulation.numero !== "3703"
    );
    await cas("Bus puis train", "Aéroport Clermont-Ferrand Auvergne", "Lyon Part-Dieu", 11, (r) => r[0] && r[0].etapes.some((e) => e.mode === "bus") && r[0].trains.length >= 1);
    await cas("Train puis bus", "Paris Bercy", "Aéroport Clermont-Ferrand Auvergne", 6.5, (r) => r[0] && r[0].trains.length && r[0].etapes[r[0].etapes.length - 1].mode === "bus");
    await cas("Arrêt TCM d'Issoire puis train", "Issoire - Gare routière", "Le Puy-en-Velay", 11.5, (r) => r[0] && r[0].etapes[0].mode === "marche" && r[0].trains.length >= 1);
    await cas("Bus seul (inchangé)", "L'Attaque", "Pôle Tertiaire", 8, (r) => r[0] && !r[0].trains.length);
    console.log(echecs ? `\n${echecs} cas en échec` : "\nTous les cas passent");
    process.exit(echecs ? 1 : 0);
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
