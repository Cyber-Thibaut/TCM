"use strict";
/* node scripts/gares-jeu-requete.js gares.json  →  requête Overpass (stdout) pour toutes les gares du jeu */
const fs = require("fs");
const { requete } = require("../src/gares-jeu");
console.log(requete(JSON.parse(fs.readFileSync(process.argv[2], "utf8"))));
