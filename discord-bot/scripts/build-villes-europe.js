"use strict";
/* Fabrique data/villes-europe.json : villes de plus de 150 000 habitants (Natural Earth 1:10m « populated places », domaine public)
   pour la vue « déserts ferroviaires ».
   Usage : node scripts/build-villes-europe.js <ne_10m_populated_places_simple.geojson>
   Source : https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_10m_populated_places_simple.geojson */
const fs = require("fs");
const path = require("path");
const fichier = process.argv[2] || "ne_10m_populated_places_simple.geojson";
const PAYS = new Set(["FR", "DE", "CH", "IT", "BE", "NL", "LU", "AT", "ES", "GB", "CZ", "PL", "DK", "PT", "SI", "HR", "HU"]);
/* noms français des grandes villes dont Natural Earth donne le nom local ou anglais */
const FR = { London: "Londres", Vienna: "Vienne", "The Hague": "La Haye", Brussels: "Bruxelles", Antwerp: "Anvers", Cologne: "Cologne", Munich: "Munich", Genève: "Genève", Geneva: "Genève", Zürich: "Zurich", Basel: "Bâle", Bern: "Berne", Rome: "Rome", Milano: "Milan", Torino: "Turin", Genova: "Gênes", Napoli: "Naples", Venezia: "Venise", Firenze: "Florence", Warsaw: "Varsovie", Prague: "Prague", Copenhagen: "Copenhague", Lisbon: "Lisbonne", Seville: "Séville", Saragossa: "Saragosse", Nuremberg: "Nuremberg", Hanover: "Hanovre", Dresden: "Dresde", Aix: "Aix-en-Provence", Edinburgh: "Édimbourg", Brighton: "Brighton", Luxembourg: "Luxembourg" };
const j = JSON.parse(fs.readFileSync(fichier, "utf8"));
const villes = j.features
  .filter((f) => PAYS.has(f.properties.iso_a2) && f.properties.pop_max >= 150000)
  .map((f) => ({ nom: FR[f.properties.name] || f.properties.name, pays: f.properties.iso_a2, la: Math.round(f.properties.latitude * 1000) / 1000, lo: Math.round(f.properties.longitude * 1000) / 1000, pop: f.properties.pop_max }))
  .sort((a, b) => b.pop - a.pop);
fs.writeFileSync(path.join(__dirname, "../data/villes-europe.json"), JSON.stringify({ _doc: "Villes > 150 000 hab. (Natural Earth 1:10m populated places, domaine public). Voir scripts/build-villes-europe.js.", villes }));
console.log(villes.length, "villes");
