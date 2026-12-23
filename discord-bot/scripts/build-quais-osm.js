"use strict";
/* Lit des exports Overpass JSON (voir overpass-quais.js) et complète data/quais-extra.json avec, pour chaque gare,
   les voies et quais relevés dans OpenStreetMap :
     node scripts/build-quais-osm.js export1.json export2.json …
   Voies = numéros distincts trouvés dans railway:track_ref / ref / local_ref des quais et des voies autour de la gare ;
   quais = nombre de quais distincts. Une gare sans aucun numéro n'est pas ajoutée (l'estimation reste en secours).
   Les valeurs déjà saisies à la main dans quais-extra.json ne sont jamais écrasées. */
const fs = require("fs");
const path = require("path");

const SORTIE = path.join(__dirname, "../data/quais-extra.json");
const km = (a, b) => Math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.2 * Math.cos((a[0] * Math.PI) / 180));
const centre = (e) => (e.center ? [e.center.lat, e.center.lon] : e.lat != null ? [e.lat, e.lon] : null);
const numeros = (v) => String(v || "").split(/[;,\/]/).map((x) => x.trim()).filter((x) => /^[0-9]{1,2}[a-z]?$/i.test(x)).map((x) => x.toLowerCase());

const existant = JSON.parse(fs.readFileSync(SORTIE, "utf8"));
const out = { ...existant };
let ajoutees = 0, sansDonnee = 0;
for (const f of process.argv.slice(2)) {
  const els = JSON.parse(fs.readFileSync(f, "utf8")).elements || [];
  const gares = els.filter((e) => e.tags && /^(station|halt)$/.test(e.tags.railway || "") && (e.tags.name || "") && centre(e));
  const autres = els.filter((e) => !gares.includes(e) && e.tags && centre(e));
  const parNom = new Map();
  for (const g of gares) { const n = g.tags.name; if (!parNom.has(n)) parNom.set(n, []); parNom.get(n).push(g); }
  for (const [nom, gs] of parNom) {
    if (existant[nom] && !existant[nom]._osm) continue; /* saisie manuelle prioritaire */
    const pts = gs.map(centre);
    const proches = autres.filter((e) => pts.some((p) => km(p, centre(e)) <= 0.4));
    const voies = new Set(), quais = new Set();
    for (const e of proches) {
      const t = e.tags;
      const refs = [...numeros(t["railway:track_ref"]), ...numeros(t.ref), ...numeros(t.local_ref)];
      if (t.railway === "platform" || t.public_transport === "platform") {
        quais.add(e.type + e.id);
        refs.forEach((r) => voies.add(r));
      } else if (t.railway === "rail") refs.forEach((r) => voies.add(r));
    }
    if (!voies.size) { sansDonnee++; continue; }
    out[nom] = { voies_quai: voies.size, ...(quais.size ? { quais: quais.size } : {}), _osm: true };
    ajoutees++;
  }
}
fs.writeFileSync(SORTIE, JSON.stringify(out, null, 1) + "\n");
console.log(`${ajoutees} gares ajoutées · ${sansDonnee} sans numéro de voie dans OSM → ${SORTIE}`);
