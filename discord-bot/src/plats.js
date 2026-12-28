"use strict";
/* Style « gastronomie » : les noms de villes sont remplacés par une spécialité ou une invention locale.
   Table = ville → spécialité (faits connus et vérifiables : origine de la recette ou de l'invention).
   Gare sans entrée : recette inventée, clairement fantaisiste, tirée de façon stable du nom de la gare (« Gratin de X »). */
const { cleGare } = require("./temps");

/* clé = début du nom de gare normalisé (sans accents, minuscules) ; les plus précises d'abord */
const PLATS = [
  ["clermont", "Pascaline"], /* machine à calculer de Blaise Pascal, inventée à Clermont en 1642 */
  ["paris", "Paris-Brest"], ["lyon", "Quenelle de brochet"], ["marseille", "Bouillabaisse"], ["nice", "Salade niçoise"],
  ["toulouse", "Cassoulet"], ["bordeaux", "Cannelé"], ["nantes", "Petit-beurre"], ["rennes", "Galette-saucisse"],
  ["caen", "Tripes à la mode de Caen"], ["lille", "Carbonnade flamande"], ["amiens", "Macaron d'Amiens"], ["reims", "Biscuit rose"],
  ["nancy", "Macaron de Nancy"], ["metz", "Tarte à la mirabelle"], ["strasbourg", "Choucroute"], ["colmar", "Kougelhopf"], ["mulhouse", "Tarte flambée"],
  ["dijon", "Moutarde"], ["besancon", "Cancoillotte"], ["vichy", "Pastille de Vichy"], ["nevers", "Négus de Nevers"], ["tours", "Rillettes de Tours"],
  ["orleans", "Cotignac"], ["poitiers", "Broyé du Poitou"], ["limoges", "Clafoutis"], ["angers", "Quernon d'ardoise"], ["le mans", "Rillettes du Mans"],
  ["rouen", "Canard à la rouennaise"], ["quimper", "Crêpe dentelle"], ["la rochelle", "Mouclade"], ["perigueux", "Foie gras"], ["montpellier", "Grisette"],
  ["nimes", "Brandade de morue"], ["avignon", "Papaline d'Avignon"], ["grenoble", "Gratin dauphinois"], ["chambery", "Vermouth"], ["annecy", "Tartiflette"],
  ["valence", "Suisse de Valence"], ["montelimar", "Nougat"], ["aix en provence", "Calisson"], ["perpignan", "Rousquille"], ["bayonne", "Jambon de Bayonne"],
  ["pau", "Poule au pot"], ["st-jean-de-luz", "Macaron de Saint-Jean-de-Luz"], ["st jean de luz", "Macaron de Saint-Jean-de-Luz"], ["st-etienne", "Rapée stéphanoise"], ["saint-etienne", "Rapée stéphanoise"],
  ["bourg-en-bresse", "Poulet de Bresse"], ["aurillac", "Truffade"], ["le puy", "Lentille verte"],
  ["bruxelles", "Gaufre de Bruxelles"], ["antwerpen", "Handje d'Anvers"], ["liege", "Gaufre de Liège"], ["gent", "Waterzooi"],
  ["gouda", "Stroopwafel"], ["amsterdam", "Bitterballen"], ["rotterdam", "Kapsalon"], ["den haag", "Haagse bluf"],
  ["berlin", "Currywurst"], ["frankfurt", "Sauce verte de Francfort"], ["koln", "Kölsch"], ["munchen", "Weißwurst"], ["hamburg", "Labskaus"],
  ["stuttgart", "Spätzle"], ["nurnberg", "Lebkuchen"], ["dresden", "Stollen"], ["leipzig", "Leipziger Allerlei"], ["mannheim", "Mannheimer Dreck"],
  ["freiburg am", "Forêt-Noire"], ["heidelberg", "Studentenkuss"], ["erfurt", "Bratwurst de Thuringe"], ["mainz", "Spundekäs"], ["aachen", "Aachener Printen"], ["dusseldorf", "Altbier"],
  ["zurich", "Émincé zurichois"], ["bern", "Berner Platte"], ["geneve", "Cardon genevois"], ["lausanne", "Papet vaudois"], ["basel", "Läckerli de Bâle"], ["bale", "Läckerli de Bâle"],
  ["luzern", "Chügelipastete"], ["sion", "Raclette"], ["fribourg", "Fondue fribourgeoise"],
  ["torino", "Gianduiotto"], ["milano", "Risotto milanais"], ["verona", "Pandoro"], ["roma", "Carbonara"], ["napoli", "Pizza napolitaine"],
  ["bologna", "Tortellini"], ["firenze", "Bistecca alla fiorentina"], ["venezia", "Cicchetti"], ["genova", "Pesto"], ["novara", "Paniscia"],
  ["london", "Pie and mash"], ["luxembourg", "Judd mat Gaardebounen"],
];
const RECETTES = ["Gratin", "Tarte", "Velouté", "Fricassée", "Brioche", "Pot-au-feu", "Clafoutis", "Terrine", "Soufflé", "Fondue", "Croquette", "Mille-feuille"];

const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const net = (n) => n.replace(/\s*\(.*?\)\s*/g, " ").replace(/\b(gare|hbf|hb|centraal|centrale|central|ville|ville-?)\b/gi, "").replace(/\s+/g, " ").trim();

function nomPlat(nom) {
  const k = cleGare(nom).replace(/-/g, " ");
  for (const [cle, plat] of PLATS) { const c = cle.replace(/-/g, " "); if (k === c || k.startsWith(c + " ")) return plat; }
  const base = net(nom) || nom;
  return `${RECETTES[hash(k) % RECETTES.length]} ${/^[aeiouyhàâéèêîôû]/i.test(base) ? "d'" : "de "}${base}`;
}
module.exports = { nomPlat, PLATS };
