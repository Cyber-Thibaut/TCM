#!/usr/bin/env node
"use strict";
/* Propose des grilles (trajets, horaires, rame) selon un besoin, avec le moteur de l'Atelier de grilles.
   Usage : node outils/proposer_grille.js <infra|liaison|api> [options]   (voir --aide)
   L'API Train Empire est interrogée si la variable TE_API_KEY est définie (jamais en dur) : rames et numéros
   déjà pris, engins possédés, gares desservies. Sans clé, le script travaille sur le projet de l'atelier seul. */
const fs = require("fs");
const path = require("path");
const M0 = require("./grilles/moteur");
const API = require("./grilles/api_te");
const P = require("./grilles/propositions");

const AIDE = `Propositions de grilles Arverne

  node outils/proposer_grille.js infra   [options]   rame d'infrastructure : une tournée différente chaque jour
  node outils/proposer_grille.js liaison --de GARE --a GARE [options]   relation cadencée et rames nécessaires
  node outils/proposer_grille.js api     diagnostic de l'API Train Empire (engins, rames en service, gares)

Communes
  --projet FICHIER      export « Projet » de l'atelier (défaut data/arverne/atelier-projet.json)
  --date AAAA-MM-JJ     premier jour de la grille (défaut : date du projet)
  --jours LMMJVSD       jours concernés, « - » pour un jour sans service (défaut : tous)
  --nb-jours N          nombre de jours exportés dans la grille (défaut 7)
  --sortie FICHIER      écrit la grille au format grille.json (import dans l'atelier)
  --projet-sortie FICHIER  écrit le projet complet augmenté des trains proposés
  --json                affiche la grille en JSON au lieu du tableau
  --hors-ligne          n'appelle pas l'API même si TE_API_KEY est définie

infra
  --rame NOM            rame (défaut : prochain « INFRA nn » libre)
  --prefixe INFRA       préfixe des noms de rame
  --engin NOM           engin Train Empire (défaut : premier engin « Infra » de la compagnie)
  --base GARE           gare d'attache (défaut Clermont-Ferrand)
  --fenetre 08:00-20:00 plage de service (22:00-05:00 accepté)
  --travail 45          minutes passées au bout de chaque ligne inspectée
  --vmax 120            vitesse de l'engin (km/h)
  --chantiers "A-B;C-D" limite aux lignes citées (noms de gares, fragments acceptés)

liaison
  --de GARE --a GARE [--via G1,G2]   --gamme regio|express|navette|nuit   --serie CLE
  --premier 06:30 --dernier 21:30 --cadence 60   --filiale CLE   --rame NOM (si une seule rame)
`;

function lireArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      if (["json", "hors-ligne", "aide"].includes(k)) o[k] = true;
      else o[k] = argv[++i];
    } else o._.push(a);
  }
  return o;
}

async function principal(argv, env = process.env) {
  const a = lireArgs(argv);
  const cmd = a._[0];
  if (!cmd || a.aide || !["infra", "liaison", "api"].includes(cmd)) { console.log(AIDE); return cmd ? 0 : 1; }
  const cle = a["hors-ligne"] ? null : env.TE_API_KEY;
  const ctx = await API.contexte({ cle });
  if (cmd === "api") {
    if (!cle) { console.error("TE_API_KEY absente : rien à interroger."); return 1; }
    console.log(`Engins de la compagnie : ${ctx.engins.length}`);
    ctx.engins.forEach((e) => console.log(`  ${e.quant} × ${e.nom}`));
    console.log(`Circulations en cours : ${ctx.trajets.length} (rames : ${[...new Set(ctx.trajets.map((t) => t.rame).filter(Boolean))].length})`);
    console.log(`Gares desservies : ${ctx.gares.length}`);
    ctx.erreurs.forEach((e) => console.error("Erreur API — " + e));
    return ctx.erreurs.length ? 2 : 0;
  }
  const S = M0.chargerProjet(a.projet);
  const DATA = M0.chargerDATA();
  const M = M0.creer(S, DATA);
  const date = a.date || S.params.date;
  const jours = a.jours ? M0.jParse(String(a.jours).padEnd(7, "-")) : [1, 1, 1, 1, 1, 1, 1];
  let res;
  if (cmd === "infra") {
    let engin = a.engin;
    if (!engin && ctx.engins.length) engin = (ctx.engins.find((e) => /infra/i.test(e.nom)) || {}).nom;
    res = P.planifierInfra(M, {
      ctx, rame: a.rame, prefixe: a.prefixe, engin, base: a.base, fenetre: a.fenetre, travail: a.travail != null ? +a.travail : undefined,
      vmax: a.vmax ? +a.vmax : undefined, chantiers: a.chantiers ? a.chantiers.split(";") : null, jours: jours.map((x, i) => (x ? i : -1)).filter((i) => i >= 0),
    });
    if (ctx.actif && !engin) res.avertissements.push("Aucun engin « Infra » dans getCompanyEngines : la compagnie n'a peut-être pas de rame d'infrastructure.");
    if (ctx.actif && engin) { const e = ctx.engins.find((x) => x.nom === engin); if (e) res.avertissements.push(`Engin ${engin} : ${e.quant} exemplaire(s) possédé(s).`); }
  } else {
    res = P.planifierLiaison(M, {
      ctx, de: a.de, a: a.a, via: a.via ? a.via.split(",") : [], gamme: a.gamme, serie: a.serie, filiale: a.filiale, rame: a.rame,
      premier: a.premier, dernier: a.dernier, cadence: a.cadence ? +a.cadence : undefined, jours,
    });
  }
  if (ctx.actif) {
    ctx.erreurs.forEach((e) => res.avertissements.push("API Train Empire — " + e));
    const noms = new Set(ctx.gares.map((g) => M0.norm(g.nom)));
    if (noms.size) {
      const gs = new Set((res.mode === "infra" ? res.plan.flatMap((p) => p.trains) : res.trains).flatMap((t) => t.arrets.map((x) => x.g)));
      const absentes = [...gs].filter((g) => !noms.has(M0.norm(g)));
      if (absentes.length) res.avertissements.push(`Gares absentes de getCompanyStations (aucun départ de la compagnie aujourd'hui, ou nom différent) : ${absentes.join(", ")}.`);
    }
  } else if (!a["hors-ligne"]) res.avertissements.push("TE_API_KEY absente : rames et numéros déjà pris dans Train Empire non vérifiés.");
  const grille = P.versGrille(M, res, { date, nJours: a["nb-jours"] ? +a["nb-jours"] : 7 });
  if (a.sortie) fs.writeFileSync(a.sortie, JSON.stringify(grille, null, 1) + "\n");
  if (a["projet-sortie"]) fs.writeFileSync(a["projet-sortie"], JSON.stringify(P.versProjet(M, res), null, 1) + "\n");
  console.log(a.json ? JSON.stringify(grille, null, 1) : P.texte(M, res));
  return 0;
}

if (require.main === module) principal(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error("Erreur : " + e.message); process.exit(1); });
module.exports = { principal, lireArgs };
