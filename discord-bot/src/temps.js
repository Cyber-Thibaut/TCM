"use strict";
/* Les heures sont des minutes depuis minuit (Paris) du jour 0. 1440 = demain 00:00. */

const sansAccent = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
/* Clé de rapprochement des gares : sans accents ni ponctuation, « Saint(e) » = « St(e) »,
   pour que « Saint-Germain-des-Fossés » (une compagnie) = « St-Germain des Fossés » (une autre). */
const cleGare = (s) =>
  sansAccent(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bsaint\b/g, "st")
    .replace(/\bsainte\b/g, "ste")
    .trim();

const hhmm = (m) => {
  if (m == null) return "--:--";
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return String(Math.floor(x / 60)).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0");
};
const duree = (m) => (m >= 60 ? Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") : m + " min");
const parseHeure = (s) => {
  const m = /^(\d{1,2})[:h](\d{2})$/.exec(String(s || "").trim());
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
};

/* Minutes écoulées depuis minuit à Paris (jour 0 = aujourd'hui) */
function maintenant(t = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false })
      .formatToParts(t)
      .map((x) => [x.type, x.value])
  );
  return (+p.hour % 24) * 60 + +p.minute;
}

module.exports = { sansAccent, cleGare, hhmm, duree, parseHeure, maintenant };
