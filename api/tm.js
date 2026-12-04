/* Relais Transport Manager (API v2, lecture seule) : la clé reste sur le serveur.
   Variables Vercel : TM_API_KEY (obligatoire), TM_API_BASE (facultatif,
   https://transport-manager.net/api/v2 par défaut ; https://project.transport-manager.net/api/v2 pour la préproduction).
   GET /api/tm?p=lignes&limit=200   → https://…/api/v2/lignes?limit=200
   Seuls les points d'entrée utiles au site public sont relayés (pas de compta, salariés, banque…).
   Limite de l'API : 60 requêtes par minute et par clé, d'où le cache partagé de 2 minutes. */
"use strict";

const PERMIS = {
  lignes: 120,
  affectations: 120,
  vehicules: 600,
  parkings_relais: 60,
  velos: 60,
  stations_velo: 60,
  depots: 600,
};
const PARAMS = ["id", "ligne", "limit", "page", "parc", "typev", "tram_train", "station", "statut", "motorisation", "type"];

module.exports = async function handler(req, res) {
  res.setHeader("content-type", "application/json; charset=utf-8");
  const cle = process.env.TM_API_KEY;
  const base = (process.env.TM_API_BASE || "https://transport-manager.net/api/v2").replace(/\/+$/, "");
  const q = req.query || Object.fromEntries(new URL(req.url, "http://x").searchParams);
  const p = String(q.p || "");
  if (!PERMIS[p]) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ erreur: "Point d'entrée non relayé. Permis : " + Object.keys(PERMIS).join(", ") }));
  }
  if (!cle) {
    res.statusCode = 503;
    return res.end(JSON.stringify({ erreur: "TM_API_KEY absente : le site utilise ses fichiers JSON." }));
  }
  const u = new URL(base + "/" + p);
  for (const k of PARAMS) if (q[k] != null && q[k] !== "") u.searchParams.set(k, String(q[k]));
  try {
    const r = await fetch(u, { headers: { authorization: "Bearer " + cle, accept: "application/json" } });
    const txt = await r.text();
    res.statusCode = r.status;
    if (r.status === 429 && r.headers.get("retry-after")) res.setHeader("retry-after", r.headers.get("retry-after"));
    if (r.ok) res.setHeader("cache-control", `s-maxage=${PERMIS[p]}, stale-while-revalidate=${PERMIS[p] * 5}`);
    return res.end(txt);
  } catch (e) {
    res.statusCode = 502;
    return res.end(JSON.stringify({ erreur: "Transport Manager injoignable : " + String(e.message || e) }));
  }
};
