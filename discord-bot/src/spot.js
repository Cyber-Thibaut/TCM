"use strict";
/* Planche « spot » d'une gare : une ligne par train de nos compagnies, avec l'image de son matériel
   (image de l'engin de la flotte, livrée perso comprise) quand le nom du matériel correspond à un engin. */
const { capture } = require("./browser");

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const hhmm = (m) => String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, "0") + ":" + String(Math.round(((m % 60) + 60) % 60)).padStart(2, "0");
const GAMMES = { express: "Express", regio: "Régio", navette: "Navette", nuit: "Nuit", autre: "Train" };

/* Matériel Arverne : nom de rame saisi dans le jeu (trainset) → série → engin TE et livrée locale.
   Fichier facultatif : sans lui, seule la correspondance par nom d'engin s'applique. */
const fs = require("fs");
const path = require("path");
let MAT = { rames: {}, series: {} };
try { MAT = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "data", "arverne", "materiel.json"), "utf8")); } catch { /* pas de données Arverne */ }
const RAMES = new Map(Object.entries(MAT.rames || {}).map(([k, v]) => [norm(k), v]));
const livreeLocale = (cle) => {
  try {
    return "data:image/png;base64," + fs.readFileSync(path.join(__dirname, "..", "..", "img", "arverne", "livrees", cle + ".png")).toString("base64");
  } catch { return null; }
};

/* Image du matériel d'une circulation : 1) engin de la flotte de la série (id puis nom), 2) livrée Arverne locale,
   3) engin de la flotte dont le nom est égal ou contenu dans celui du matériel. */
function imageDe(materiel, engins, { rames = RAMES, series = MAT.series || {}, locale = livreeLocale } = {}) {
  const m = norm(materiel);
  if (!m) return null;
  const cle = rames.get(m);
  const serie = cle && series[cle];
  if (serie) {
    const e = engins.find((x) => x.img && ((serie.id_te != null && String(x.id) === String(serie.id_te)) || (serie.engin_te && norm(x.nom) === norm(serie.engin_te))));
    if (e) return e.img;
    const l = locale(cle);
    if (l) return l;
  }
  const e = engins.find((x) => x.img && norm(x.nom) && (norm(x.nom) === m || m.includes(norm(x.nom)) || norm(x.nom).includes(m)));
  return e ? e.img : null;
}

function html(gare, lignes, flottes) {
  const corps = lignes
    .map((x) => {
      const c = x.circ;
      const img = imageDe(c.materiel, (flottes[c.compagnie.id] && flottes[c.compagnie.id].engins) || []);
      const quand = x.etat === "quai" ? `<b class="q">À quai</b><span>jusqu'à ${hhmm(x.dep)}</span>` : `<b>${hhmm(x.arr)}</b><span>dans ${x.dans} min</span>`;
      return `<div class="l">
  <div class="im">${img ? `<img src="${esc(img)}" alt="" onerror="this.style.visibility='hidden'">` : ""}</div>
  <i style="background:${esc(c.compagnie.couleur)}"></i>
  <div class="tr"><b>${esc(GAMMES[c.gamme] || "Train")} ${esc(c.numero)}</b><span>${esc(c.compagnie.nom)} · vers ${esc(c.arrets[c.arrets.length - 1].gare)}${c.materiel ? " · " + esc(c.materiel) : ""}</span></div>
  <div class="qd">${quand}</div>
  <div class="rt">${c.retard > 0 ? `+${c.retard} min` : ""}</div>
</div>`;
    })
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:1100px;background:#14171c;color:#E9E6E1;font-family:"Helvetica Neue",Arial,sans-serif}
.t{padding:18px 28px;background:#1E2229;border-bottom:4px solid #C8461C}.t h1{font-size:28px;font-weight:800;letter-spacing:.04em;text-transform:uppercase}.t small{color:#8A8F98;font-size:14px}
.g{padding:10px 28px 20px}
.l{display:flex;align-items:center;gap:16px;padding:8px 0;border-bottom:1px solid #2a2f37}
.im{width:230px;height:72px;flex:none}.im img{width:100%;height:100%;object-fit:contain}
.l>i{width:6px;height:46px;border-radius:3px;flex:none}
.tr{flex:1;min-width:0}.tr b{display:block;font-size:20px}.tr span{font-size:14px;color:#8A8F98;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.qd{width:130px;text-align:right}.qd b{display:block;font-size:22px;color:#F2B544}.qd b.q{color:#7BB33A}.qd span{font-size:13px;color:#8A8F98}
.rt{width:80px;text-align:right;color:#E3813A;font-weight:800}
.v{padding:30px 0;text-align:center;color:#8A8F98}
</style></head><body>
<div class="t"><h1>Spot · ${esc(gare)}</h1><small>Trains de nos compagnies à quai ou attendus dans les 45 prochaines minutes</small></div>
<div class="g">${corps || '<div class="v">Aucun train pour le moment.</div>'}</div></body></html>`;
}

async function rendre(gare, lignes, flottes) {
  return capture({ html: html(gare, lignes.slice(0, 8), flottes), width: 1100, height: 200, fullPage: true });
}

module.exports = { rendre, html, imageDe };
