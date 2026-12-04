"use strict";
/* Même règle que le site (assets/js/arverne-reservation.js, docs/arverne/BILLETS.md) :
   prix plein du train ; un tronçon partiel paie au prorata du temps de trajet
   (plancher 30 %, minimum 2,50 €) ; avec correspondance, on additionne les tronçons. */
const PLANCHER = 0.3;
const PRIX_MINI = 2.5;
const REPLI = { seconde: 0.16, premiere: 0.22 }; /* €/min quand le jeu ne donne aucun prix */

function prixTroncon(leg, classe) {
  const c = leg.c;
  const plein = (c.prix || {})[classe] || 0;
  const debut = c.arrets.find((a) => (a.dep ?? a.arr) != null);
  const fin = [...c.arrets].reverse().find((a) => (a.arr ?? a.dep) != null);
  const total = Math.max(1, (fin.arr ?? fin.dep) - (debut.dep ?? debut.arr));
  const duree = leg.vers.a - leg.de.d;
  const part = Math.max(PLANCHER, Math.min(1, duree / total));
  let p = plein > 0 ? plein * part : REPLI[classe] * duree;
  p = plein > 0 ? Math.min(plein, Math.max(p, PRIX_MINI)) : Math.max(p, PRIX_MINI);
  return Math.round(p * 10) / 10;
}

/* → { seconde, premiere } en euros */
function prixTrajet(journey) {
  const out = {};
  for (const classe of ["seconde", "premiere"])
    out[classe] = Math.round(journey.legs.filter((l) => l.type === "train").reduce((s, l) => s + prixTroncon(l, classe), 0) * 100) / 100;
  return out;
}

const euros = (x) => x.toFixed(2).replace(".", ",") + " €";

module.exports = { prixTroncon, prixTrajet, euros };
