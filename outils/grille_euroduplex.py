"""Roulement d'une rame TGV Euroduplex au départ de Paris Montparnasse (Train Empire, époque VI).

Temps : relevés du planificateur du jeu sur la LGV (MESURES), sinon distance / (0,8 × vitesse) ; vmax 320 km/h
(SNCF TGV Euroduplex, id 505), 320 sur LGV, 200 sur ligne classique électrifiée. Les gares et les
distances viennent de data/arverne/lignes_te.csv (arêtes LGV comprises) ; Poitiers et Angoulême sont
déduites des arêtes LGV Bordeaux–Poitiers (223 km) et Bordeaux–Angoulême (114 km).

    python outils/grille_euroduplex.py [option] [premier départ HH:MM]
"""
import math
import sys

FACTEUR, VMAX = 0.8, 320
PRIX_MIN = {"seconde": 0.12, "premiere": 0.16}     # €/min, barème de la démo
# Temps relevés dans le planificateur du jeu (3 décembre 2026), en minutes, entre deux gares LGV ;
# les gares intermédiaires se partagent le temps au prorata des kilomètres.
MESURES = {("Paris Montparnasse", "St Pierre des Corps"): 51, ("St Pierre des Corps", "Bordeaux St-Jean"): 75}
RETOURNEMENT, ARRET = 20, 2                         # minutes : terminus ; gare intermédiaire

# (gare, km depuis Paris Montparnasse, vitesse limite du tronçon qui y mène)
BORDEAUX = [("Paris Montparnasse", 0, 0), ("St Pierre des Corps", 213, 320), ("Poitiers", 332, 320),
            ("Angoulême", 441, 320), ("Bordeaux St-Jean", 555, 320)]
TOULOUSE = BORDEAUX + [("Toulouse-Matabiau", 811, 200)]    # Bordeaux–Toulouse : 256 km, 1,5 kVcc
RENNES = [("Paris Montparnasse", 0, 0), ("Le Mans", 202, 320), ("Rennes", 347, 320)]

OPTIONS = {
    "bordeaux": ("Paris – Bordeaux, direct", BORDEAUX, ()),
    "bordeaux4": ("Paris – Bordeaux, 3 arrêts", BORDEAUX, ("St Pierre des Corps", "Poitiers", "Angoulême")),
    "toulouse": ("Paris – Toulouse, 4 arrêts", TOULOUSE, ("St Pierre des Corps", "Poitiers", "Angoulême", "Bordeaux St-Jean")),
    "rennes": ("Paris – Rennes via Le Mans", RENNES, ("Le Mans",)),
}


def hm(m):
    m %= 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def minutes(route, a, b):
    """Temps de marche entre les points d'indice a < b (somme tronçon par tronçon)."""
    total = 0
    for i in range(a + 1, b + 1):
        total += _tronçon(route, i)
    return total


def _tronçon(route, i):
    g0, g1 = route[i - 1][0], route[i][0]
    # tronçon contenu dans une relation mesurée ?
    for (d, f), mn in MESURES.items():
        noms = [r[0] for r in route]
        if d in noms and f in noms and noms.index(d) <= i - 1 and i <= noms.index(f):
            i0, i1 = noms.index(d), noms.index(f)
            k0, k1 = route[i0][1], route[i1][1]
            cum = lambda j: round(mn * (route[j][1] - k0) / (k1 - k0))
            return cum(i) - cum(i - 1)
    return math.ceil((route[i][1] - route[i - 1][1]) / (FACTEUR * min(VMAX, route[i][2])) * 60)


def parcours(route, arrets, depart, sens=1):
    idx = [i for i in range(len(route)) if i in (0, len(route) - 1) or route[i][0] in arrets]
    seq = idx if sens > 0 else idx[::-1]
    t, out = depart, []
    for k, i in enumerate(seq):
        if k:
            j = seq[k - 1]
            t += minutes(route, min(i, j), max(i, j))
        a = None if k == 0 else t
        d = None if k == len(seq) - 1 else (t if k == 0 else t + ARRET)
        out.append([route[i][0], a, d])
        t = d if d is not None else t
    return out


def roulement(route, arrets, premier, fin=24 * 60 + 30, numero=8501):
    """Enchaîne aller-retour tant que la rame rentre à Paris avant `fin` (minutes depuis 00:00)."""
    t, sens, trains = premier, 1, []
    while True:
        p = parcours(route, arrets, t, sens)
        trains.append([numero + len(trains), sens, p])
        t = p[-1][1] + RETOURNEMENT
        sens = -sens
        if p[-1][1] > fin * 2:
            break
    while trains and (trains[-1][1] > 0 or trains[-1][2][-1][1] > fin):
        trains.pop()
    return trains


def bilan(trains, route):
    minu = sum(p[-1][1] - p[0][2] for _, _, p in trains)
    return {"trains": len(trains), "km": len(trains) * route[-1][1], "minutes": minu,
            "seconde": round(minu * PRIX_MIN["seconde"], 2), "premiere": round(minu * PRIX_MIN["premiere"], 2)}


if __name__ == "__main__":
    cle = sys.argv[1] if len(sys.argv) > 1 else None
    for k, (nom, route, arr) in OPTIONS.items():
        if cle and k != cle:
            continue
        print(nom, "· aller", hm(parcours(route, arr, 0)[-1][1]))
        for dep in range(4 * 60 + 30, 8 * 60, 30):
            tr = roulement(route, arr, dep)
            if tr:
                print("  1er départ", hm(dep), bilan(tr, route), "· rentrée", hm(tr[-1][2][-1][1]))
