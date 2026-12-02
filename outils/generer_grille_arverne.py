"""Génère data/arverne/grille.json : la grille horaire Arverne proposée (fil « grilles »).

Même format que data/arverne/demo.json (voir docs/arverne/CONTRAT.md, §5), sur deux jours.
Chaque circulation porte dans `materiel` le nom de la rame qui l'assure (table `rames` de
data/arverne/materiel.json), calculé par un roulement glouton : on enchaîne les trains d'une
même série en respectant un temps de retournement minimum.

Les temps de parcours sont estimés (distances réelles, vitesse du matériel) : ils seront recalés
sur les temps du jeu. Pour modifier la grille, éditer les tables ci-dessous puis lancer :

    python outils/generer_grille_arverne.py
"""
import json
from collections import defaultdict
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
SORTIE = RACINE / "data" / "arverne" / "grille.json"

# Tarif de la démo : 0,12 €/min en seconde, 0,16 €/min en première.
PRIX_MIN = {"seconde": 0.12, "premiere": 0.16}
SERVICE = {"express": "Express", "regio": "Régio", "navette": "Navette", "nuit": "Nuit"}
RETOURNEMENT = {"express": 20, "nuit": 20, "regio": 12, "navette": 8}

# Série → préfixe du nom de rame saisi dans Train Empire (voir materiel.json)
PREFIXE = {
    "intercites": "IC", "prestige": "ARVERNE", "liner": "LINER", "transversale": "TRANSV",
    "regiolis": "RGL", "cevenol": "CEV", "lunea": "LUNEA", "regio2n": "2N",
    "agc": "AGC", "x73500": "X", "bibi": "BIBI",
}


def hm(m):
    m %= 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def mn(s):
    h, m = s.split(":")
    return int(h) * 60 + int(m)


def retour(trame, arret=2):
    """Trame du sens inverse : mêmes temps de marche, arrêts décalés."""
    total = trame[-1][1]
    return [(g, total - o - (0 if o in (0, total) else arret)) for g, o in reversed(trame)]


TRAINS = []


def train(numero, gamme, serie, trame, depart, arret=2):
    arrets = []
    for i, (gare, o) in enumerate(trame):
        a = None if i == 0 else depart + o
        d = None if i == len(trame) - 1 else (depart if i == 0 else depart + o + arret)
        arrets.append({"gare": gare, "_a": a, "_d": d})
    TRAINS.append({"numero": str(numero), "gamme": gamme, "serie": serie, "arrets": arrets})


def serie_de(trame, gamme, serie, departs, premier, arret=2):
    for i, h in enumerate(departs):
        train(premier + 2 * i, gamme, serie, trame, mn(h) if isinstance(h, str) else h, arret)


# ---------------------------------------------------------------- Axe 1 — Paris
PARIS = [("Clermont-Ferrand", 0), ("Riom-Châtel-Guyon", 11), ("Vichy", 31),
         ("Moulins-sur-Allier", 58), ("Nevers", 98), ("Paris Bercy", 195)]
serie_de(PARIS, "express", "intercites", [h * 60 for h in range(6, 21, 2)], 1101)
serie_de(retour(PARIS), "express", "intercites", [h * 60 + 35 for h in range(6, 21, 2)], 1102)

ARVERNE = [("Clermont-Ferrand", 0), ("Vichy", 28), ("Paris Gare de Lyon", 178)]
train(1151, "express", "prestige", ARVERNE, mn("06:30"))
train(1153, "express", "prestige", ARVERNE, mn("15:30"))
train(1154, "express", "prestige", retour(ARVERNE), mn("11:00"))
train(1152, "express", "prestige", retour(ARVERNE), mn("19:00"))

# ---------------------------------------------------------------- Axe 2 — Lyon
LYON = [("Clermont-Ferrand", 0), ("Vichy", 30), ("Roanne", 72), ("Lyon Part-Dieu", 125)]
for i, h in enumerate(range(7, 20, 2)):
    if h != 9:  # le 9 h 10 est le 1281 pour Genève
        train(1201 + 2 * i, "express", "liner", LYON, h * 60 + 10)
for i, h in enumerate(range(6, 19, 2)):
    if h != 16:  # remplacé par le 1282 venant de Genève
        train(1202 + 2 * i, "express", "liner", retour(LYON), h * 60 + 40)

GENEVE = [("Clermont-Ferrand", 0), ("Vichy", 30), ("Roanne", 72), ("Lyon Part-Dieu", 125),
          ("Ambérieu-en-Bugey", 160), ("Culoz", 205), ("Bellegarde", 222), ("Genève Cornavin", 250)]
train(1281, "express", "liner", GENEVE, mn("09:10"), 3)
train(1282, "express", "liner", retour(GENEVE, 3), mn("15:40"), 3)

THIERS_LYON = [("Clermont-Ferrand", 0), ("Vertaizon", 14), ("Thiers", 38), ("Roanne", 92),
               ("Lyon Part-Dieu", 168)]
serie_de(THIERS_LYON, "regio", "regiolis", ["06:15", "12:15", "17:15"], 2201)
serie_de(retour(THIERS_LYON), "regio", "regiolis", ["07:15", "13:15", "18:15"], 2202)

# ---------------------------------------------------------------- Axe 3 — Le Puy, Cévenol
LE_PUY = [("Clermont-Ferrand", 0), ("Issoire", 27), ("Arvant", 45), ("Brioude", 58),
          ("Saint-Georges-d'Aurac", 80), ("Le Puy-en-Velay", 128)]
serie_de(LE_PUY, "regio", "regiolis", ["06:05", "08:05", "12:05", "17:05", "19:05"], 2301)
serie_de(retour(LE_PUY), "regio", "regiolis", ["05:42", "07:42", "11:42", "15:42", "17:42"], 2302)

CEVENOL = [("Clermont-Ferrand", 0), ("Issoire", 25), ("Brioude", 53), ("Langeac", 80),
           ("Langogne", 145), ("La Bastide-Saint-Laurent-les-Bains", 165), ("Villefort", 190),
           ("Alès", 250), ("Nîmes", 285)]
serie_de(CEVENOL, "express", "cevenol", ["08:10", "14:10"], 1381)
serie_de(retour(CEVENOL), "express", "cevenol", ["07:05", "13:35"], 1382)

# ---------------------------------------------------------------- Axe 4 — Aurillac, Aubrac
AURILLAC = [("Clermont-Ferrand", 0), ("Issoire", 27), ("Arvant", 45), ("Massiac-Blesle", 58),
            ("Neussargues", 85), ("Murat", 97), ("Le Lioran", 113), ("Vic-sur-Cère", 128),
            ("Aurillac", 145)]
serie_de(AURILLAC, "regio", "agc", ["06:35", "09:35", "12:35", "16:35", "18:35"], 2401)
serie_de(retour(AURILLAC), "regio", "agc", ["05:30", "08:30", "12:30", "15:30", "17:30"], 2402)

AUBRAC = [("Clermont-Ferrand", 0), ("Issoire", 23), ("Arvant", 40), ("Massiac-Blesle", 52),
          ("Neussargues", 78), ("Saint-Flour-Chaudes-Aigues", 100), ("Marvejols", 165),
          ("Millau", 235), ("Béziers", 345)]
train(1481, "express", "cevenol", AUBRAC, mn("07:10"))
train(1482, "express", "cevenol", retour(AUBRAC), mn("14:05"))

NUIT_ALLER = [("Paris Bercy", 0), ("Nevers", 115), ("Moulins-sur-Allier", 155), ("Vichy", 190),
              ("Clermont-Ferrand", 405), ("Neussargues", 490), ("Murat", 502), ("Le Lioran", 518),
              ("Vic-sur-Cère", 533), ("Aurillac", 550)]
NUIT_RETOUR = [("Aurillac", 0), ("Vic-sur-Cère", 17), ("Le Lioran", 32), ("Murat", 48),
               ("Neussargues", 60), ("Clermont-Ferrand", 148), ("Vichy", 360),
               ("Moulins-sur-Allier", 392), ("Nevers", 432), ("Paris Bercy", 530)]
train(4491, "nuit", "lunea", NUIT_ALLER, mn("22:10"), 3)
train(4492, "nuit", "lunea", NUIT_RETOUR, mn("21:30"), 3)

# ---------------------------------------------------------------- Axe 5 — Vichy, Moulins
VICHY = [("Clermont-Ferrand", 0), ("Gerzat", 5), ("Riom-Châtel-Guyon", 10), ("Vichy", 32)]
serie_de(VICHY, "navette", "regio2n", [h * 60 + 30 for h in range(6, 23)], 3501, 1)
serie_de(retour(VICHY, 1), "navette", "regio2n", [h * 60 + 20 for h in range(5, 22)], 3502, 1)

MOULINS = [("Clermont-Ferrand", 0), ("Riom-Châtel-Guyon", 10), ("Vichy", 31),
           ("Saint-Germain-des-Fossés", 41), ("Varennes-sur-Allier", 54), ("Moulins-sur-Allier", 70)]
serie_de(MOULINS, "regio", "regio2n", ["07:15", "12:15", "17:15", "18:45"], 2501)
serie_de(retour(MOULINS), "regio", "regio2n", ["06:10", "08:40", "13:40", "18:40"], 2502)

# ---------------------------------------------------------------- Axe 6 — Thiers
THIERS = [("Clermont-Ferrand", 0), ("Pont-du-Château", 9), ("Vertaizon", 14), ("Lezoux", 24),
          ("Pont-de-Dore", 33), ("Thiers", 40)]
serie_de(THIERS, "navette", "x73500",
         ["06:45", "07:45", "08:45", "11:45", "13:45", "16:45", "17:45", "18:45", "19:45"], 3601, 1)
serie_de(retour(THIERS, 1), "navette", "x73500",
         ["06:05", "07:05", "08:05", "12:35", "14:35", "17:05", "18:05", "19:05", "20:35"], 3602, 1)

# ---------------------------------------------------------------- Axe 7 — Volvic, Montluçon, Transversale
MONTLUCON = [("Clermont-Ferrand", 0), ("Royat-Chamalières", 7), ("Volvic", 24), ("Lapeyrouse", 55),
             ("Commentry", 72), ("Montluçon-Ville", 94)]
serie_de(MONTLUCON, "regio", "regiolis", ["06:40", "09:40", "12:40", "16:40", "18:40"], 2701)
serie_de(retour(MONTLUCON), "regio", "regiolis", ["06:14", "08:14", "12:14", "16:14", "18:14"], 2702)

VOLVIC = [("Clermont-Ferrand", 0), ("Royat-Chamalières", 7), ("Durtol-Nohanent", 13), ("Volvic", 24)]
serie_de(VOLVIC, "navette", "bibi", ["07:10", "08:10", "12:10", "16:10", "17:10", "18:10"], 3701, 1)
serie_de(retour(VOLVIC, 1), "navette", "bibi", ["06:35", "07:40", "08:40", "12:40", "17:40", "18:40"], 3702, 1)

TRANSV_ALLER = [("Lyon Part-Dieu", 0), ("Roanne", 53), ("Vichy", 95), ("Clermont-Ferrand", 125),
                ("Volvic", 159), ("Montluçon-Ville", 222), ("Guéret", 287),
                ("Limoges-Bénédictins", 342), ("Périgueux", 412), ("Bordeaux Saint-Jean", 490)]
TRANSV_RETOUR = [("Bordeaux Saint-Jean", 0), ("Périgueux", 75), ("Limoges-Bénédictins", 145),
                 ("Guéret", 200), ("Montluçon-Ville", 265), ("Volvic", 326), ("Clermont-Ferrand", 352),
                 ("Vichy", 385), ("Roanne", 427), ("Lyon Part-Dieu", 480)]
train(1791, "express", "transversale", TRANSV_ALLER, mn("07:40"), 3)
train(1792, "express", "transversale", TRANSV_RETOUR, mn("12:10"), 3)

# ---------------------------------------------------------------- Axe 8 — Issoire
ISSOIRE = [("Clermont-Ferrand", 0), ("Sarliève-Cournon", 6), ("Le Cendre-Orcet", 10),
           ("Les Martres-de-Veyre", 16), ("Vic-le-Comte", 20), ("Issoire", 29)]
serie_de(ISSOIRE, "navette", "agc",
         sorted([f"{h:02d}:20" for h in range(6, 22)] + ["07:50", "17:50"]), 3801, 1)
serie_de(retour(ISSOIRE, 1), "navette", "agc",
         sorted([f"{h:02d}:15" for h in range(6, 22)] + ["06:45", "16:45"]), 3802, 1)


# ---------------------------------------------------------------- Roulements
def roulements():
    """Affecte une rame à chaque train : enchaînement glouton par série."""
    par_serie = defaultdict(list)
    for t in TRAINS:
        par_serie[t["serie"]].append(t)
    rames = {}
    for serie, trains in par_serie.items():
        trains.sort(key=lambda t: t["arrets"][0]["_d"])
        chaines = []  # [gare, libre_a, [trains]]
        for t in trains:
            o, d = t["arrets"][0], t["arrets"][-1]
            libres = [c for c in chaines
                      if c[0] == o["gare"] and c[1] + RETOURNEMENT[t["gamme"]] <= o["_d"]]
            c = max(libres, key=lambda c: c[1]) if libres else None
            if c is None:
                c = [o["gare"], -10 ** 6, []]
                chaines.append(c)
            arrivee = d["_a"] if d["_a"] >= o["_d"] else d["_a"] + 1440
            c[0], c[1] = d["gare"], arrivee
            c[2].append(t)
        chaines.sort(key=lambda c: c[2][0]["arrets"][0]["_d"])
        for n, c in enumerate(chaines, 1):
            nom = PREFIXE[serie] if serie == "prestige" else f"{PREFIXE[serie]} {n:02d}"
            rames[nom] = {"serie": serie, "trains": [t["numero"] for t in c[2]]}
            for t in c[2]:
                t["rame"] = nom
    return rames


def circulation(t, jour):
    num = t["numero"]
    dep, arr = t["arrets"][0]["_d"], t["arrets"][-1]["_a"]
    duree = arr - dep if arr >= dep else arr + 1440 - dep
    return {
        "id": f"{num}-{jour}",
        "numero": num,
        "nom": num,
        "gamme": t["gamme"],
        "service": SERVICE[t["gamme"]],
        "axe": int(num[1]),
        "sens": "depuis_clermont" if int(num) % 2 else "vers_clermont",
        "jour": jour,
        "materiel": t["rame"],
        "filiale": "Arverne",
        "prix": {k: round(v * duree, 2) for k, v in (("premiere", PRIX_MIN["premiere"]), ("seconde", PRIX_MIN["seconde"]))},
        "en_circulation": False,
        "retard": None,
        "arrets": [{"gare": a["gare"],
                    "arrivee": None if a["_a"] is None else hm(a["_a"]),
                    "depart": None if a["_d"] is None else hm(a["_d"])} for a in t["arrets"]],
    }


def main():
    rames = roulements()
    TRAINS.sort(key=lambda t: (t["arrets"][0]["_d"], t["numero"]))
    sortie = {
        "_doc": "Grille horaire Arverne proposée (fil grilles), générée par outils/generer_grille_arverne.py. "
                "Même format que demo.json ; les heures valent pour aujourd'hui (jour 0) et demain (jour 1). "
                "materiel = nom de la rame (table rames de materiel.json). Temps de parcours estimés, à recaler sur le jeu.",
        "genere": None,
        "source": "grille",
        "date": None,
        "roulements": rames,
        "circulations": [circulation(t, j) for j in (0, 1) for t in TRAINS],
    }
    # une circulation par ligne : fichier lisible et diffs courts
    lignes = [f' "{k}": {json.dumps(v, ensure_ascii=False)},' for k, v in sortie.items() if k not in ("roulements", "circulations")]
    lignes.append(' "roulements": {')
    lignes.append(",\n".join(f"  {json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False)}" for k, v in rames.items()))
    lignes.append(" },")
    lignes.append(' "circulations": [')
    lignes.append(",\n".join("  " + json.dumps(c, ensure_ascii=False) for c in sortie["circulations"]))
    lignes.append(" ]")
    SORTIE.write_text("{\n" + "\n".join(lignes) + "\n}\n", encoding="utf-8")
    print(f"{len(TRAINS)} trains par jour, {len(rames)} rames → {SORTIE.relative_to(RACINE)}")


if __name__ == "__main__":
    main()
