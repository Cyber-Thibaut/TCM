"""Génère data/arverne/grille.json : la grille horaire Arverne proposée (fil « grilles »).

Même format que data/arverne/demo.json (docs/arverne/CONTRAT.md, §5), sur deux jours.

- Les trains ne passent que par des gares et des lignes qui existent dans Train Empire :
  data/arverne/lignes_te.csv (export des lignes du jeu : départ, arrivée, distance, tension).
- Temps de marche : distance / (0,8 × min(vitesse du matériel, vitesse de la ligne)), arrondi
  à la minute. C'est une estimation à recaler sur le planificateur du jeu : il suffit de changer
  FACTEUR ou PLAFONDS puis de relancer.
- `materiel` porte le nom de la rame (table `rames` de data/arverne/materiel.json), calculé par
  un roulement glouton qui enchaîne les trains d'une même série.

    python outils/generer_grille_arverne.py
"""
import csv
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
SORTIE = RACINE / "data" / "arverne" / "grille.json"
LIGNES = RACINE / "data" / "arverne" / "lignes_te.csv"

FACTEUR = 0.8                 # vitesse moyenne réalisée / vitesse limite
PRIX_MIN = {"premiere": 0.16, "seconde": 0.12}   # barème de la démo, en €/min
SERVICE = {"express": "Express", "regio": "Régio", "navette": "Navette", "nuit": "Nuit"}
RETOURNEMENT = {"express": 20, "nuit": 20, "regio": 12, "navette": 8}

# Séries : vitesse maximale et préfixe du nom de rame saisi dans le jeu
SERIES = {
    "intercites": (200, "IC"), "prestige": (200, "ARVERNE"), "bimode": (160, "BIMODE"),
    "transversale": (160, "TRANSV"), "lunea": (160, "LUNEA"), "regiolis": (160, "RGL"),
    "cevenol": (160, "CEV"), "bgc": (160, "BGC"), "x73500": (140, "X"),
    "euroduplex": (320, "TGV"),
}

# Vitesse limite par ligne (km/h). Par défaut : 200 électrifiée, 140 non électrifiée.
MONTAGNE = 100
PLAFONDS = {
    ("Clermont-Ferrand", "Nevers"): 160,
    ("Clermont-Ferrand", "St-Étienne-Châteaucreux"): 110,
    ("St-Étienne-Châteaucreux", "Roanne"): 120,
    ("Lyon Perrache", "St-Étienne-Châteaucreux"): 140,
    ("Lyon Part-Dieu", "Lyon Perrache"): 60,
    ("Ambérieu", "Lyon Part-Dieu"): 160, ("Ambérieu", "Culoz"): 140,
    ("Culoz", "Bellegarde"): 120, ("Genève-Cornavin", "Bellegarde"): 140,
}
for a, b in [("Brioude", "St-Georges-d'Aurac"), ("St-Georges-d'Aurac", "Langogne"),
             ("Langogne", "La Bastide-St-Laurent-les-Bains"), ("La Bastide-St-Laurent-les-Bains", "Génolhac"),
             ("Génolhac", "Ste-Cécile-d'Andorge"), ("Ste-Cécile-d'Andorge", "Alès"),
             ("Arvant", "Massiac"), ("Massiac", "Neussargues"), ("Arvant", "Neussargues"),
             ("Neussargues", "St Flour-Chaudes-Aigues"), ("St Flour-Chaudes-Aigues", "St-Chély-d'Apcher"),
             ("St-Chély-d'Apcher", "Millau"), ("Millau", "Béziers"),
             ("Clermont-Ferrand", "Ussel"), ("Ussel", "Meymac"), ("Meymac", "Limoges-Bénédictins"),
             ("Ussel", "Brive-la-Gaillarde"), ("Volvic", "Laqueuille"),
             ("Laqueuille", "Eygurande-Merlines"), ("Eygurande-Merlines", "Ussel")]:
    PLAFONDS[(a, b)] = MONTAGNE


def charger_lignes():
    d = {}
    with open(LIGNES, encoding="utf-8") as f:
        for r in csv.DictReader(f, delimiter=";"):
            a, b = r["Depart"].replace("\\'", "'"), r["Arrivee"].replace("\\'", "'")
            if "LGV" in (r["Commentaire"] or ""):
                continue
            km = int(r["Distance"].split()[0])
            elec = not r["Tensions"].startswith("Non")
            for cle in ((a, b), (b, a)):
                if cle not in d or km < d[cle][0]:
                    d[cle] = (km, elec)
    return d


TRONCONS = charger_lignes()


def plafond(a, b, elec):
    return PLAFONDS.get((a, b)) or PLAFONDS.get((b, a)) or (200 if elec else 140)


def marche(a, b, vmax):
    if (a, b) not in TRONCONS:
        raise SystemExit(f"Pas de ligne {a} – {b} dans lignes_te.csv")
    km, elec = TRONCONS[(a, b)]
    v = FACTEUR * min(vmax, plafond(a, b, elec))
    return max(3, math.ceil(km / v * 60))


def hm(m):
    m %= 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def mn(s):
    h, m = s.split(":")
    return int(h) * 60 + int(m)


TRAINS = []


def horaire(gares, serie, depart, arret=2, attentes=None):
    """Heures d'arrivée/départ à chaque gare. attentes = {gare: minutes} d'arrêt prolongé."""
    vmax = SERIES[serie][0]
    t, arrets = depart, []
    for i, g in enumerate(gares):
        if i:
            t += marche(gares[i - 1], g, vmax)
        a = None if i == 0 else t
        if i == len(gares) - 1:
            d = None
        else:
            d = t if i == 0 else t + (attentes or {}).get(g, arret)
            t = d
        arrets.append({"gare": g, "_a": a, "_d": d})
    return arrets


def duree(gares, serie, arret=2, attentes=None):
    a = horaire(gares, serie, 0, arret, attentes)
    return a[-1]["_a"]


def train(numero, gamme, serie, gares, depart, arret=2, attentes=None):
    dep = mn(depart) if isinstance(depart, str) else depart
    TRAINS.append({"numero": str(numero), "gamme": gamme, "serie": serie,
                   "arrets": horaire(gares, serie, dep, arret, attentes)})


def aller(gares, gamme, serie, departs, premier, arret=2):
    """Trains au départ de Clermont (numéros impairs)."""
    for i, h in enumerate(departs):
        train(premier + 2 * i, gamme, serie, gares, h, arret)


def retour(gares, gamme, serie, arrivees, premier, arret=2):
    """Trains vers Clermont (numéros pairs), calés sur leur heure d'arrivée à Clermont."""
    inv = list(reversed(gares))
    d = duree(inv, serie, arret)
    for i, h in enumerate(arrivees):
        train(premier + 2 * i, gamme, serie, inv, (mn(h) - d) % 1440, arret)


def heures(debut, fin, pas=60, minute=0):
    return [hm(h * 60 + minute) for h in range(debut, fin + 1, pas // 60 or 1)] if pas >= 60 else []


def toutes(h0, h1, minute, pas=1):
    return [f"{h:02d}:{minute:02d}" for h in range(h0, h1 + 1, pas)]


CF = "Clermont-Ferrand"

# ---------------------------------------------------------------- Axe 1 — Paris (par Nevers)
PARIS = [CF, "Nevers", "Paris Gare de Lyon"]
aller(PARIS, "express", "intercites", toutes(6, 20, 0, 2), 1101)
retour(PARIS, "express", "intercites", toutes(9, 23, 50, 2), 1102)
ARVERNE = [CF, "Paris Gare de Lyon"]          # ligne directe de 400 km, sans arrêt
aller(ARVERNE, "express", "prestige", ["06:30", "15:30"], 1151)
retour(ARVERNE, "express", "prestige", ["13:40", "21:40"], 1152)

# ---------------------------------------------------------------- Axe 2 — Lyon (par St-Étienne), Genève
LYON = [CF, "St-Étienne-Châteaucreux", "Lyon Perrache", "Lyon Part-Dieu"]
aller(LYON, "express", "bimode", ["07:10", "11:10", "13:10", "15:10", "17:10", "19:10"], 1201)
retour(LYON, "express", "bimode", ["08:45", "10:45", "12:45", "14:45", "16:45", "20:45"], 1202)
GENEVE = LYON + ["Ambérieu", "Culoz", "Bellegarde", "Genève-Cornavin"]
aller(GENEVE, "express", "bimode", ["09:10"], 1281, 3)
retour(GENEVE, "express", "bimode", ["18:45"], 1282, 3)
ROANNE = [CF, "St-Étienne-Châteaucreux", "Roanne"]
aller(ROANNE, "regio", "regiolis", ["06:15", "12:15", "17:15"], 2201)
retour(ROANNE, "regio", "regiolis", ["09:50", "15:50", "20:50"], 2202)

# ---------------------------------------------------------------- Axe 3 — Brioude, Cévennes
BRIOUDE = [CF, "Issoire", "Arvant", "Brioude", "St-Georges-d'Aurac"]
aller(BRIOUDE, "regio", "regiolis", ["06:05", "08:05", "12:05", "17:05", "19:05"], 2301)
retour(BRIOUDE, "regio", "regiolis", ["07:50", "09:50", "13:50", "17:50", "19:50"], 2302)
CEVENOL = [CF, "Issoire", "Arvant", "Brioude", "St-Georges-d'Aurac", "Langogne",
           "La Bastide-St-Laurent-les-Bains", "Génolhac", "Ste-Cécile-d'Andorge", "Alès", "Nîmes"]
aller(CEVENOL, "express", "cevenol", ["08:10", "14:10"], 1381)
retour(CEVENOL, "express", "cevenol", ["11:50", "18:50"], 1382)

# ---------------------------------------------------------------- Axe 4 — Cantal, Aubrac
CANTAL = [CF, "Issoire", "Arvant", "Massiac", "Neussargues", "St Flour-Chaudes-Aigues"]
aller(CANTAL, "regio", "regiolis", ["06:35", "09:35", "12:35", "16:35", "18:35"], 2401)
retour(CANTAL, "regio", "regiolis", ["07:55", "10:55", "14:55", "17:55", "19:55"], 2402)
AUBRAC = [CF, "Issoire", "Arvant", "Neussargues", "St Flour-Chaudes-Aigues", "St-Chély-d'Apcher",
          "Millau", "Béziers"]
aller(AUBRAC, "express", "cevenol", ["07:10"], 1481)
retour(AUBRAC, "express", "cevenol", ["20:50"], 1482)
NUIT = ["Paris Gare de Lyon", "Nevers", CF, "Issoire", "Arvant", "Neussargues", "St Flour-Chaudes-Aigues",
        "St-Chély-d'Apcher", "Millau", "Béziers"]
train(4491, "nuit", "lunea", NUIT, "22:10", 3, {CF: 150})
train(4492, "nuit", "lunea", list(reversed(NUIT)), "20:30", 3, {CF: 150})

# ---------------------------------------------------------------- Axe 5 — Riom, St-Germain des Fossés
GERMAIN = [CF, "Riom-Châtel-Guyon", "Gannat", "St-Germain des Fossés"]
aller(GERMAIN, "navette", "bgc", toutes(6, 21, 30), 3501, 1)
retour(GERMAIN, "navette", "bgc", toutes(6, 21, 52), 3502, 1)

# ---------------------------------------------------------------- Axe 6 — Ussel, Limousin, Transversale
LIMOGES = [CF, "Ussel", "Meymac", "Limoges-Bénédictins"]
aller(LIMOGES, "regio", "regiolis", ["07:40", "12:40", "17:40"], 2601)
retour(LIMOGES, "regio", "regiolis", ["10:50", "15:50", "20:50"], 2602)
TRANSV = ["Lyon Part-Dieu", "Lyon Perrache", "St-Étienne-Châteaucreux", CF, "Ussel", "Meymac",
          "Limoges-Bénédictins", "Périgueux", "Bordeaux St-Jean"]
train(1691, "express", "transversale", TRANSV, "06:40", 3, {CF: 5})
train(1692, "express", "transversale", list(reversed(TRANSV)), "11:10", 3, {CF: 5})

# ---------------------------------------------------------------- Axe 7 — Volvic, Laqueuille, Brive
VOLVIC = [CF, "Volvic"]
aller(VOLVIC, "navette", "x73500", ["06:50", "07:50", "08:50", "12:50", "16:50", "17:50", "18:50"], 3701, 1)
retour(VOLVIC, "navette", "x73500", ["07:40", "08:40", "09:40", "13:40", "17:40", "18:40", "19:40"], 3702, 1)
BRIVE = [CF, "Volvic", "Laqueuille", "Eygurande-Merlines", "Ussel", "Brive-la-Gaillarde"]
aller(BRIVE, "regio", "regiolis", ["06:40", "11:40", "16:40"], 2701)
retour(BRIVE, "regio", "regiolis", ["12:48", "17:48", "21:48"], 2702)

# ---------------------------------------------------------------- Axe 8 — Issoire
ISSOIRE = [CF, "Vic-le-Comte", "Issoire"]
aller(ISSOIRE, "navette", "bgc", sorted(toutes(6, 21, 20) + ["07:50", "17:50"]), 3801, 1)
retour(ISSOIRE, "navette", "bgc", sorted(toutes(6, 21, 44) + ["08:14", "18:14"]), 3802, 1)


# ---------------------------------------------------------------- Roulements
# ---------------------------------------------------------------- Arverne Dôme — TGV Euroduplex
# Hors Clermont : Paris Gare de Lyon – Lyon Part-Dieu par la LGV, 4 allers-retours calés sur l'axe 2 (outils/grille_euroduplex.py).
# Numéros 85xx : hors convention GADD (axe et sens nuls dans la grille).
sys.path.insert(0, str(Path(__file__).resolve().parent))
import grille_euroduplex as tgv  # noqa: E402

_nom, _route, _arrets = tgv.OPTIONS["lyon"]
for _n, _sens, _p in tgv.roulement_cale(_route, _arrets, tgv.LYON_CALE):
    TRAINS.append({"numero": str(_n), "gamme": "express", "serie": "euroduplex", "tgv": True,
                   "arrets": [{"gare": g, "_a": a, "_d": d} for g, a, d in _p]})


def roulements():
    par_serie = defaultdict(list)
    for t in TRAINS:
        par_serie[t["serie"]].append(t)
    rames = {}
    for serie, trains in par_serie.items():
        trains.sort(key=lambda t: t["arrets"][0]["_d"])
        chaines = []  # [gare, libre_a, [trains]]
        for t in trains:
            o, d = t["arrets"][0], t["arrets"][-1]
            libres = [c for c in chaines if c[0] == o["gare"] and c[1] + RETOURNEMENT[t["gamme"]] <= o["_d"]]
            c = max(libres, key=lambda c: c[1]) if libres else None
            if c is None:
                c = [o["gare"], -10 ** 6, []]
                chaines.append(c)
            c[0], c[1] = d["gare"], d["_a"]
            c[2].append(t)
        chaines.sort(key=lambda c: c[2][0]["arrets"][0]["_d"])
        prefixe = SERIES[serie][1]
        for n, c in enumerate(chaines, 1):
            nom = prefixe if prefixe == "ARVERNE" else f"{prefixe} {n:02d}"
            rames[nom] = {"serie": serie, "trains": [t["numero"] for t in c[2]]}
            for t in c[2]:
                t["rame"] = nom
    return rames


def filiale(gamme, axe):
    """Filiale par standing (data/arverne/filiales.json)."""
    if gamme == "express":
        return "Arverne Dôme" if axe == 1 else "Arverne Sancy"
    return {"nuit": "Arverne Obsidienne"}.get(gamme, "Arverne Limagne")


def circulation(t, jour):
    num = t["numero"]
    minutes = t["arrets"][-1]["_a"] - t["arrets"][0]["_d"]
    hors = t.get("tgv")  # TGV Euroduplex : hors convention GADD, filiale Dôme
    return {
        "id": f"{num}-{jour}", "numero": num, "nom": num, "gamme": t["gamme"],
        "service": SERVICE[t["gamme"]], "axe": None if hors else int(num[1]),
        "sens": None if hors else ("depuis_clermont" if int(num) % 2 else "vers_clermont"),
        "jour": jour, "materiel": t["rame"],
        "filiale": "Arverne Dôme" if hors else filiale(t["gamme"], int(num[1])),
        "prix": {k: round(v * minutes, 2) for k, v in PRIX_MIN.items()},
        "en_circulation": False, "retard": None,
        "arrets": [{"gare": a["gare"],
                    "arrivee": None if a["_a"] is None else hm(a["_a"]),
                    "depart": None if a["_d"] is None else hm(a["_d"])} for a in t["arrets"]],
    }


def main():
    rames = roulements()
    TRAINS.sort(key=lambda t: (t["arrets"][0]["_d"] % 1440, t["numero"]))
    entete = {
        "_doc": "Grille horaire Arverne proposée (fil grilles), générée par outils/generer_grille_arverne.py "
                "à partir des lignes du jeu (lignes_te.csv). Même format que demo.json ; heures valables pour "
                "aujourd'hui (jour 0) et demain (jour 1). materiel = nom de la rame (materiel.json). "
                "Temps de marche estimés, à recaler sur le planificateur Train Empire.",
        "genere": None, "source": "grille", "date": None,
    }
    lignes = [f' "{k}": {json.dumps(v, ensure_ascii=False)},' for k, v in entete.items()]
    lignes.append(' "roulements": {')
    lignes.append(",\n".join(f"  {json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False)}"
                             for k, v in rames.items()))
    lignes.append(" },")
    lignes.append(' "circulations": [')
    lignes.append(",\n".join("  " + json.dumps(circulation(t, j), ensure_ascii=False)
                             for j in (0, 1) for t in TRAINS))
    lignes.append(" ]")
    SORTIE.write_text("{\n" + "\n".join(lignes) + "\n}\n", encoding="utf-8")
    print(f"{len(TRAINS)} trains par jour, {len(rames)} rames → {SORTIE.relative_to(RACINE)}")


if __name__ == "__main__":
    main()
