#!/usr/bin/env node
/* Génère les requêtes Overpass des codes nationaux de gares (tags railway:ref et ref:crs) à partir des requêtes de positions
   des gares du jeu (arverne/overpass/XX-n.overpassql) : même liste de noms, deux colonnes de plus.
     node scripts/overpass-codes.js <requêtes>.overpassql … [--out dossier]      (défaut : data/overpass-codes)
   Puis : node scripts/lancer-codes.js   (envoie les requêtes et remplit data/codes-nationaux.local.json) */
const fs = require("fs");
const path = require("path");
const args = process.argv.slice(2);
const io = args.indexOf("--out");
const dossier = io >= 0 ? args.splice(io, 2)[1] : path.join(__dirname, "../data/overpass-codes");
if (!args.length) { console.error("usage : node scripts/overpass-codes.js fichier.overpassql … [--out dossier]"); process.exit(1); }
fs.mkdirSync(dossier, { recursive: true });
const ENTETE = '[out:csv(::lat, ::lon, name, "name:fr", "name:nl", "name:de", alt_name, official_name, uic_ref, "railway:ref", "ref:crs", railway; true)][timeout:180];';
for (const f of args) {
  const q = fs.readFileSync(f, "utf8");
  if (!/^\[out:csv\([^\n]*\n/.test(q)) { console.error(`${f} : en-tête [out:csv(…)] introuvable, ignoré`); continue; }
  const sortie = path.join(dossier, path.basename(f).replace(/\.overpassql$/, "") + "-codes.overpassql");
  fs.writeFileSync(sortie, q.replace(/^\[out:csv\([^\n]*\n/, ENTETE + "\n"));
  console.log(sortie);
}
