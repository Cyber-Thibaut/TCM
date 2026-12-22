"use strict";
/* /spot : trains en circulation sur Train Empire (encadré « Trains en circulation » de la page d'accueil).
   Remplace la page PHP intermédiaire : on lit la page du jeu directement, on la découpe en trains
   (composition, numéro, service, joueur, trajet) puis on dessine une carte aux couleurs du bot. */
const config = require("./config");
const { maintenant, parseHeure, hhmm } = require("./temps");

const DELAI_MS = (+process.env.API_TIMEOUT_SECONDS || 45) * 1000;

/* ---------- Lecture du HTML ---------- */

const ENTITES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", eacute: "é", egrave: "è", ecirc: "ê", agrave: "à", ccedil: "ç", ocirc: "ô", icirc: "î", ucirc: "û" };
const decoder = (s) =>
  String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITES[e.toLowerCase()] ?? m;
  });
/* Texte lisible d'un fragment : balises retirées, entités décodées, espaces resserrés */
const texte = (frag) => decoder(String(frag || "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

/* « NOM (SERVICE) » : le service est la DERNIÈRE parenthèse, le nom peut lui-même en contenir */
function nomEtService(s) {
  const m = /^(.*)\(([^()]*)\)\s*$/.exec(s);
  return m ? { nom: m[1].trim() || s, service: m[2].trim() || null } : { nom: s, service: null };
}

/* → [{ nom, service, joueur, depart: { gare, heure }, arrivee: { gare, heure }, compo: [url…], brut }]
   Lève une erreur si l'encadré n'existe plus (page du jeu modifiée) : mieux qu'une image vide. */
function analyser(html, base = config.spot.source) {
  const debut = /<legend[^>]*>\s*Trains en circulation\s*<\/legend>/i.exec(html);
  if (!debut) throw new Error("Encadré « Trains en circulation » introuvable : la page Train Empire a peut-être changé.");
  const reste = html.slice(debut.index + debut[0].length);
  const fin = reste.search(/<\/fieldset>/i);
  const section = fin < 0 ? reste : reste.slice(0, fin);

  const trains = [];
  /* Chaque train = un <div class="rames">…</div>, séparés par des <hr/> */
  for (const bloc of section.split(/<div[^>]*class=["'][^"']*\brames\b[^"']*["'][^>]*>/i).slice(1)) {
    const compo = [];
    for (const m of bloc.matchAll(/<img[^>]*\bsrc=["']([^"']+)["']/gi)) {
      try { compo.push(new URL(decoder(m[1]), base).href); } catch { /* URL illisible */ }
    }
    const fort = /<strong[^>]*>([\s\S]*?)<\/strong>([\s\S]*?)<\/td>/i.exec(bloc);
    if (!fort) { if (compo.length) trains.push({ nom: "Train", service: null, joueur: null, depart: null, arrivee: null, compo, brut: texte(bloc) }); continue; }

    /* En-tête : « 5997 (Intercités) par <em>LoCoExpress</em> » */
    const em = /<em[^>]*>([\s\S]*?)<\/em>/i.exec(fort[1]);
    const joueur = em ? texte(em[1]) : null;
    const tete = texte(em ? fort[1].slice(0, em.index) : fort[1]).replace(/\s*\bpar\s*$/i, "");
    const { nom, service } = nomEtService(tete);

    /* Trajet : « - départ de Paris Gare de Lyon à 20:31 - arrivée à Clermont-Ferrand à 23:32 » */
    const trajet = texte(fort[2]);
    const dep = /départ de\s+(.+?)\s+à\s+(\d{1,2}[:h]\d{2})/i.exec(trajet);
    const arr = /arrivée à\s+(.+?)\s+à\s+(\d{1,2}[:h]\d{2})/i.exec(trajet);
    const h = (x) => x.replace("h", ":").padStart(5, "0");
    trains.push({
      nom, service, joueur, compo,
      depart: dep ? { gare: dep[1], heure: h(dep[2]) } : null,
      arrivee: arr ? { gare: arr[1], heure: h(arr[2]) } : null,
      brut: trajet.replace(/^[-–\s]+/, ""),
    });
  }
  return trains;
}

/* Avancement 0…1 selon l'heure de Paris (gère le passage de minuit) ; null si horaires inconnus */
function avancement(t, now = maintenant()) {
  const d = parseHeure(t.depart && t.depart.heure), a = parseHeure(t.arrivee && t.arrivee.heure);
  if (d == null || a == null) return null;
  const duree = (a - d + 1440) % 1440 || 1440;
  const ecoule = (now - d + 1440) % 1440;
  if (ecoule > duree + 60) return null; /* incohérent (retard énorme ou horloge du jeu décalée) */
  return { p: Math.min(1, ecoule / duree), reste: Math.max(0, duree - ecoule), duree };
}

/* ---------- Téléchargement avec cache ---------- */

let cache = null; /* { quand, trains } */
let enVol = null; /* requête en cours, partagée entre les appels simultanés */

async function telecharger() {
  const r = await fetch(config.spot.source, { headers: { "user-agent": "TCM-Discord-Bot (/spot)", accept: "text/html" }, signal: AbortSignal.timeout(DELAI_MS) });
  if (!r.ok) throw new Error(`Train Empire répond HTTP ${r.status}`);
  return analyser(await r.text(), r.url || config.spot.source);
}

/* → { trains, quand (ms), vieux: true si le site est tombé et qu'on sert la dernière lecture réussie } */
async function lire(forcer = false) {
  if (!forcer && cache && Date.now() - cache.quand < config.spot.cacheMs) return { ...cache, vieux: false };
  if (!enVol)
    enVol = telecharger()
      .then((trains) => (cache = { quand: Date.now(), trains }))
      .finally(() => { enVol = null; });
  try {
    return { ...(await enVol), vieux: false };
  } catch (e) {
    /* Site lent ou en panne : la dernière lecture de moins de 15 min vaut mieux qu'une erreur */
    if (cache && Date.now() - cache.quand < 15 * 60 * 1000) return { ...cache, vieux: true, erreur: e.message };
    throw e;
  }
}

/* ---------- Carte (même style que /flotte) ---------- */

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/* Taille des rames sur la carte : hauteur des images et, pour « entiere », réduction jusqu'à voir tout le train */
const TAILLES = { entiere: 56, normale: 56, grande: 96 };

function html(trains, now = maintenant(), taille = "normale") {
  const h = TAILLES[taille] || TAILLES.normale;
  const cartes = trains
    .map((t) => {
      const av = avancement(t, now);
      const compo = t.compo.map((u) => `<img src="${esc(u)}" alt="" onerror="this.remove()">`).join("");
      return `<div class="c">
  <div class="rame"><div>${compo}</div></div>
  <div class="l1"><b>${esc(t.nom)}</b>${t.service ? `<i>${esc(t.service)}</i>` : ""}${t.joueur ? `<span>par <em>${esc(t.joueur)}</em></span>` : ""}</div>
  ${t.depart && t.arrivee
    ? `<div class="tr"><div><small>${esc(t.depart.heure)}</small>${esc(t.depart.gare)}</div>
  <div class="barre">${av ? `<u style="width:${(av.p * 100).toFixed(1)}%"></u><s style="left:${(av.p * 100).toFixed(1)}%"></s>` : ""}</div>
  <div class="d"><small>${esc(t.arrivee.heure)}</small>${esc(t.arrivee.gare)}</div></div>
  <div class="et">${av ? (av.reste ? `arrivée dans ${av.reste} min` : "à l'approche du terminus") : ""}</div>`
    : `<div class="et">${esc(t.brut)}</div>`}
</div>`;
    })
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:1100px;background:#14171c;color:#E9E6E1;font-family:"Helvetica Neue",Arial,sans-serif}
.t{display:flex;align-items:center;gap:14px;padding:18px 28px;background:#1E2229;border-bottom:4px solid #C8461C}
.t i{width:10px;height:34px;border-radius:5px;background:#C8461C}
.t h1{font-size:28px;font-weight:800;letter-spacing:.04em;text-transform:uppercase}.t small{margin-left:auto;color:#8A8F98;font-size:14px}
.g{display:flex;flex-direction:column;gap:14px;padding:18px 28px 24px}
.c{background:#1b1f26;border:1px solid #2a2f37;border-radius:12px 0 12px 0;padding:14px 18px 16px;display:flex;flex-direction:column;gap:10px}
.rame{display:flex;align-items:center;overflow:hidden;height:${h + 8}px;background:#171a20;border-radius:6px;padding:4px 8px}
.rame>div{display:flex;align-items:flex-end;flex:none}
.rame img{height:${h}px;width:auto;flex:none}
.l1{display:flex;align-items:center;gap:10px;min-width:0}
.l1 b{font-size:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.l1 i{font-style:normal;font-size:12px;font-weight:700;color:#E9E6E1;background:#C8461C;border-radius:4px;padding:3px 7px;text-transform:uppercase;letter-spacing:.06em;white-space:nowrap}
.l1 span{margin-left:auto;color:#8A8F98;font-size:14px;white-space:nowrap}.l1 em{color:#7BB33A;font-style:normal;font-weight:700}
.tr{display:grid;grid-template-columns:1fr 2fr 1fr;align-items:center;gap:16px;font-size:16px;font-weight:700}
.tr small{display:block;color:#F2B544;font-size:18px;font-weight:800}.tr .d{text-align:right}
.barre{position:relative;height:6px;background:#2a2f37;border-radius:3px}
.barre u{position:absolute;left:0;top:0;bottom:0;background:#C8461C;border-radius:3px}
.barre s{position:absolute;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:#E9E6E1;border:3px solid #C8461C}
.et{color:#8A8F98;font-size:13px;text-align:center;min-height:0}.et:empty{display:none}
</style></head><body>
<div class="t"><i></i><h1>Trains en circulation</h1><small>Train Empire · ${hhmm(now)}</small></div>
<div class="g">${cartes}</div>${taille === "entiere" ? `<script>
/* Les images sont chargées (événement load) : on réduit chaque rame trop longue pour qu'elle tienne en entier */
addEventListener("load", () => { for (const r of document.querySelectorAll(".rame")) { const d = r.firstElementChild, place = r.clientWidth - 16; if (d.scrollWidth > place) d.style.zoom = place / d.scrollWidth; } });
</script>` : ""}</body></html>`;
}

/* → Buffer PNG */
async function rendre(trains, taille) {
  const { capture } = require("./browser"); /* chargé à la demande : l'analyse se teste sans Playwright */
  return capture({ html: html(trains, undefined, taille), width: 1100, height: 200, fullPage: true });
}

module.exports = { lire, analyser, avancement, html, rendre };
