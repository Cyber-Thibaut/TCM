"use strict";
/* Galerie de la flotte d'une compagnie : image de chaque engin (livrée personnalisée si la compagnie en a une). */
const { capture } = require("./browser");

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function html(compagnie, engins) {
  const cartes = engins
    .map(
      (e) => `<div class="c">
  ${e.img ? `<img src="${esc(e.img)}" alt="" onerror="this.style.visibility='hidden'">` : `<div class="vide"></div>`}
  <b>${esc(e.nom)}</b>
  <span>${e.quantite ? "× " + e.quantite : ""}${e.perso ? `<i>livrée perso</i>` : ""}</span>
</div>`
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:1100px;background:#14171c;color:#E9E6E1;font-family:"Helvetica Neue",Arial,sans-serif}
.t{display:flex;align-items:center;gap:14px;padding:18px 28px;background:#1E2229;border-bottom:4px solid ${esc(compagnie.couleur)}}
.t i{width:10px;height:34px;border-radius:5px;background:${esc(compagnie.couleur)}}
.t h1{font-size:28px;font-weight:800;letter-spacing:.04em;text-transform:uppercase}.t small{margin-left:auto;color:#8A8F98;font-size:14px}
.g{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;padding:18px 28px 24px}
.c{background:#1b1f26;border:1px solid #2a2f37;border-radius:12px 0 12px 0;padding:12px 14px 14px;display:flex;flex-direction:column;gap:4px;min-width:0}
.c img,.c .vide{width:100%;height:92px;object-fit:contain}.c .vide{background:#232830;border-radius:6px}
.c b{font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.c span{font-size:14px;color:#F2B544;font-weight:800;display:flex;align-items:center;gap:8px;min-height:18px}
.c i{font-style:normal;font-size:11px;font-weight:700;color:#E9E6E1;background:#C8461C;border-radius:4px;padding:2px 6px;text-transform:uppercase;letter-spacing:.06em}
</style></head><body>
<div class="t"><i></i><h1>${esc(compagnie.nom)}</h1><small>${engins.length} modèle${engins.length > 1 ? "s" : ""} affiché${engins.length > 1 ? "s" : ""}</small></div>
<div class="g">${cartes}</div></body></html>`;
}

/* Livrées perso d'abord, puis les plus nombreux */
const trier = (engins) => [...engins].sort((a, b) => !!b.perso - !!a.perso || b.quantite - a.quantite || a.nom.localeCompare(b.nom, "fr"));

/* → Buffer PNG (12 modèles au plus : les livrées perso en priorité) */
async function rendre(compagnie, engins) {
  const top = trier(engins).slice(0, 12);
  return capture({ html: html(compagnie, top), width: 1100, height: 300, fullPage: true });
}

/* Découpe des lignes en pages de `max` caractères au plus (aucune ligne perdue). */
function pages(lignes, max = 3800) {
  const out = [];
  let cur = "";
  for (const l of lignes) {
    const ligne = l.length > max ? l.slice(0, max - 1) + "…" : l;
    if (cur && cur.length + 1 + ligne.length > max) { out.push(cur); cur = ""; }
    cur += (cur ? "\n" : "") + ligne;
  }
  if (cur) out.push(cur);
  return out;
}

/* Taille comptée par Discord pour un embed (titre, description, pied, champs, auteur). */
const tailleEmbed = (e) => {
  const d = e.data || e;
  return (d.title || "").length + (d.description || "").length + (d.footer?.text || "").length + (d.author?.name || "").length +
    (d.fields || []).reduce((s, f) => s + f.name.length + f.value.length, 0);
};

/* Répartit des éléments { embed, fichier? } en messages respectant les limites Discord :
   10 embeds et 6000 caractères au total par message (marge : 5800). */
function messages(elements, maxEmbeds = 10, maxCar = 5800) {
  const out = [];
  let cur = { embeds: [], files: [] }, car = 0;
  for (const el of elements) {
    const t = tailleEmbed(el.embed);
    if (cur.embeds.length && (cur.embeds.length >= maxEmbeds || car + t > maxCar)) { out.push(cur); cur = { embeds: [], files: [] }; car = 0; }
    cur.embeds.push(el.embed);
    if (el.fichier) cur.files.push(el.fichier);
    car += t;
  }
  if (cur.embeds.length) out.push(cur);
  return out;
}

module.exports = { rendre, html, trier, pages, tailleEmbed, messages };
