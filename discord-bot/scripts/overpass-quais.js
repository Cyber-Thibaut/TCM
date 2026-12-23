"use strict";
/* Génère les requêtes Overpass qui renvoient les quais et les voies autour des gares étrangères du jeu.
   Entrée : les requêtes de positions existantes (arverne/overpass/IT-1.overpassql…), dont on reprend le pays et la
   liste de noms. Sortie : un fichier <PAYS>-quais.overpassql par entrée, à coller dans https://overpass-turbo.eu
   (Exporter → données brutes OSM → « télécharger en JSON ») ou à envoyer à l'API Overpass.
     node scripts/overpass-quais.js ../../arverne/overpass/IT-1.overpassql … [--out dossier]
   Puis : node scripts/build-quais-osm.js export1.json export2.json …  */
const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
const io = args.indexOf("--out");
const dossier = io >= 0 ? args.splice(io, 2)[1] : ".";
if (!args.length) { console.error("usage : node scripts/overpass-quais.js fichier.overpassql … [--out dossier]"); process.exit(1); }
fs.mkdirSync(dossier, { recursive: true });

for (const f of args) {
  const q = fs.readFileSync(f, "utf8");
  const iso = /\["ISO3166-1"="([A-Z]{2})"\]/.exec(q);
  const noms = /\[name~"(\^\([^"]+\)\$)"/.exec(q);
  if (!iso || !noms) { console.error(`${f} : pays ou liste de noms introuvable, ignoré`); continue; }
  const sortie = path.join(dossier, path.basename(f).replace(/\.overpassql$/, "") + "-quais.overpassql");
  fs.writeFileSync(
    sortie,
    `/* Quais et voies autour des gares de ${path.basename(f)} (pays ${iso[1]}) */
[out:json][timeout:240];
area["ISO3166-1"="${iso[1]}"]["admin_level"="2"]->.z;
nwr(area.z)[railway~"^(station|halt)$"][name~"${noms[1]}",i]->.g;
(
  .g;
  nwr(around.g:400)[railway=platform];
  nwr(around.g:400)[public_transport=platform][train=yes];
  way(around.g:400)[railway=rail]["railway:track_ref"];
  way(around.g:400)[railway=rail][service!~"."]["ref"~"^[0-9]+[a-z]?$"];
);
out tags center;
`
  );
  console.log("→ " + sortie);
}
