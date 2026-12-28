"use strict";
/* Panneau de gare départs / arrivées : sélection des circulations + rendu HTML → PNG. */
const { hhmm, maintenant } = require("./temps");
const { cleGare } = require("./temps");
const { voie, fiche, infosQuais } = require("./data");
const { capture } = require("./browser");
const { position } = require("./trafic");

const GAMMES = { express: "Express", regio: "Régio", navette: "Navette", nuit: "Nuit", autre: "Train" };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/* → lignes triées [{ heure, reelle, circ, arret, voie, contre, via[] }] */
function lignes(d, gare, mode, { n = 8, compagnie = null, depuis = maintenant() } = {}) {
  const k = cleGare(gare);
  const out = [];
  for (const c of d.circulations) {
    if (compagnie && c.compagnie.id !== compagnie) continue;
    const i = c.arrets.findIndex((a) => a.cle === k);
    if (i < 0) continue;
    const a = c.arrets[i];
    const heure = mode === "departs" ? a.dep : a.arr;
    if (heure == null) continue;
    if (mode === "departs" && i === c.arrets.length - 1) continue;
    if (mode === "arrivees" && i === 0) continue;
    const retard = c.retard > 0 ? c.retard : 0;
    const reelle = heure + retard;
    if (reelle < depuis - 1) continue;
    const contre = mode === "departs" ? c.arrets[c.arrets.length - 1] : c.arrets[0];
    const via = mode === "departs" ? c.arrets.slice(i + 1, -1) : c.arrets.slice(1, i);
    out.push({ heure, reelle, retard, circ: c, arret: a, voie: voie(a.gare, c, d), contre: contre.gare, via: via.map((x) => x.gare), n: c.numero });
  }
  out.sort((x, y) => x.reelle - y.reelle);
  /* un même train (compagnie + numéro + heure) peut exister aujourd'hui et demain : on ne garde que le premier */
  const vus = new Set();
  const uniques = out.filter((r) => {
    const cle = `${r.circ.compagnie.id}|${r.n}|${Math.round(r.heure) % 1440}`;
    if (vus.has(cle)) return false;
    vus.add(cle);
    return true;
  });
  return panacher(uniques, n);
}

/* Prend les n premiers trains, mais garantit à chaque compagnie présente à la gare au moins 2 lignes
   (sinon une compagnie très fréquente occupe tout le panneau et les autres semblent absentes). */
function panacher(tous, n) {
  const choisis = tous.slice(0, n);
  const cies = [...new Set(tous.map((r) => r.circ.compagnie.id))];
  if (cies.length < 2) return choisis;
  const quota = Math.max(1, Math.min(2, Math.floor(n / cies.length)));
  for (const id of cies) {
    const deLui = (l) => l.filter((r) => r.circ.compagnie.id === id);
    while (deLui(choisis).length < Math.min(quota, deLui(tous).length)) {
      const ajout = tous.find((r) => r.circ.compagnie.id === id && !choisis.includes(r));
      /* on retire le dernier train de la compagnie la plus représentée (au-dessus de son quota) */
      const compte = (c) => choisis.filter((r) => r.circ.compagnie.id === c).length;
      const gros = [...cies].sort((a, b) => compte(b) - compte(a))[0];
      if (compte(gros) <= quota) break;
      const dernier = [...choisis].reverse().find((r) => r.circ.compagnie.id === gros);
      choisis.splice(choisis.indexOf(dernier), 1, ajout);
    }
  }
  return choisis.sort((x, y) => x.reelle - y.reelle);
}

function html(gare, mode, rows, now) {
  const f = fiche(gare);
  const titre = mode === "departs" ? "Départs" : "Arrivées";
  const bientot = rows.length && rows[0].reelle > now + 60
    ? `<div class="vide bientot">${mode === "departs" ? "Aucun départ" : "Aucune arrivée"} dans l'heure · prochain${mode === "departs" ? "" : "e"} à ${hhmm(rows[0].reelle)}${rows[0].reelle >= 1440 ? " (demain)" : ""}</div>`
    : "";
  const corps = bientot + (rows.length
    ? rows
        .map((r) => {
          const via = r.via.length > 4 ? [...r.via.slice(0, 3), "…"] : r.via;
          const etat = r.retard > 0 ? `<span class="retard">Retard ${r.retard} min</span>` : (() => { const p = r.circ.en_circulation && position(r.circ, now); return p && !p.attente ? `<span class="ok">En route</span>` : ""; })();
          return `<div class="ligne">
  <div class="heure">${r.arret.estime ? "≈" : ""}${hhmm(r.heure)}${r.retard > 0 ? `<small>${hhmm(r.reelle)}</small>` : r.heure >= 1440 ? "<small class=\"dem\">demain</small>" : ""}</div>
  <div class="dest"><b>${esc(r.contre)}</b><span>${esc(via.join(" · ")) || (mode === "departs" ? "Direct" : "")}</span></div>
  <div class="train"><i style="background:${esc(r.circ.compagnie.couleur)}"></i><div><b>${esc(GAMMES[r.circ.gamme] || "Train")} ${esc(r.n)}</b><span>${esc(r.circ.compagnie.nom)}</span></div></div>
  <div class="etat">${etat}</div>
  <div class="voie">${r.voie ? `<small>Voie</small><b>${esc(r.voie)}</b>` : ""}</div>
</div>`;
        })
        .join("")
    : `<div class="vide">Aucun train prévu pour le moment</div>`);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:1100px;background:#14171c;color:#E9E6E1;font-family:"Helvetica Neue",Arial,sans-serif}
.tete{display:flex;align-items:center;justify-content:space-between;padding:22px 32px;background:#1E2229;border-bottom:4px solid #C8461C}
.tete h1{font-size:34px;font-weight:800;letter-spacing:.04em;text-transform:uppercase}
.tete h1 small{display:block;font-size:14px;font-weight:600;color:#8A8F98;letter-spacing:.14em;margin-top:4px}
.tete .mode{font-size:26px;font-weight:800;text-transform:uppercase;color:#C8461C;letter-spacing:.08em}
.tete .horloge{font-size:44px;font-weight:800;font-variant-numeric:tabular-nums;margin-left:28px}
.cols,.ligne{display:grid;grid-template-columns:130px 1fr 250px 150px 90px;gap:18px;align-items:center;padding:0 32px}
.cols{height:34px;font-size:12px;color:#8A8F98;text-transform:uppercase;letter-spacing:.14em;border-bottom:1px solid #2a2f37}
.ligne{height:72px;border-bottom:1px solid #232830}.ligne:nth-child(even){background:#181c22}
.heure{font-size:38px;font-weight:800;color:#F2B544;font-variant-numeric:tabular-nums;line-height:1}
.heure small.dem{color:#8A8F98}.heure small{display:block;font-size:15px;color:#E36B4A;margin-top:3px}
.dest{min-width:0}.dest b{display:block;font-size:26px;text-transform:uppercase;letter-spacing:.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dest span{font-size:14px;color:#8A8F98;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;max-width:100%}
.train{display:flex;align-items:center;gap:12px}.train i{width:8px;height:44px;border-radius:4px}
.train b{display:block;font-size:19px}.train span{font-size:13px;color:#8A8F98}
.etat span{font-size:15px;font-weight:700}.retard{color:#E36B4A}.ok{color:#7fbf7f}
.voie{text-align:center}.voie small{display:block;font-size:11px;color:#8A8F98;text-transform:uppercase;letter-spacing:.14em}
.voie b{display:inline-block;min-width:46px;padding:4px 10px;background:#E9E6E1;color:#14171c;font-size:28px;border-radius:6px 0 6px 0}
.vide{padding:60px;text-align:center;font-size:24px;color:#8A8F98}
.vide.bientot{padding:16px;font-size:20px;color:#e0a030;border-bottom:1px solid #2a2f38}
.pied{padding:12px 32px;font-size:12px;color:#5d636d;letter-spacing:.06em}
</style></head><body>
<div class="tete"><h1>${esc(f.nom)}${[f.ville && f.ville !== f.nom ? f.ville : null, infosQuais(gare)].filter(Boolean).length ? `<small>${esc([f.ville && f.ville !== f.nom ? f.ville : null, infosQuais(gare)].filter(Boolean).join(" · "))}</small>` : ""}</h1><div style="display:flex;align-items:center"><div class="mode">${titre}</div><div class="horloge">${hhmm(now)}</div></div></div>
<div class="cols"><div>Heure</div><div>${mode === "departs" ? "Destination" : "Provenance"}</div><div>Train</div><div>Information</div><div style="text-align:center">Voie</div></div>
${corps}
<div class="pied">Horaires issus des API des compagnies · TCM Bot</div>
</body></html>`;
}

async function rendre(d, gare, mode, opts = {}) {
  const now = opts.depuis ?? maintenant();
  const rows = lignes(d, gare, mode, { ...opts, depuis: now });
  const png = await capture({ html: html(gare, mode, rows, now), width: 1100, height: 400, fullPage: true });
  return { png, rows };
}

module.exports = { lignes, rendre, html, panacher };
