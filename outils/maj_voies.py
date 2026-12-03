#!/usr/bin/env python3
"""Génère data/arverne/voies.json : le tracé de la vraie voie ferrée entre gares voisines.

Pour chaque paire de gares consécutives (lue dans data/arverne/grille.json, demo.json et, en option,
un enregistrement de /api/arverne), on télécharge les voies OpenStreetMap (railway=rail, Overpass),
on construit le graphe, on cherche le plus court chemin entre les deux gares et on stocke la polyligne
simplifiée. La carte (arverne-carte.html) place alors les trains le long de cette polyligne.

Usage :
  python outils/maj_voies.py                       # paires de la grille et de la démo
  python outils/maj_voies.py --api flux.json       # + paires d'un enregistrement de /api/arverne
  python outils/maj_voies.py --pairs "Neussargues|St Flour-Chaudes-Aigues"   # ajoute une paire
Les paires déjà présentes dans voies.json sont conservées (--refaire pour tout recalculer).
Dépendances : Python 3 standard uniquement. Données © les contributeurs OpenStreetMap (ODbL).
"""
import argparse, heapq, json, math, os, sys, time, urllib.parse, urllib.request

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SORTIE = os.path.join(RACINE, "data/arverne/voies.json")
MIROIRS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"]


def dist(a, b):
    """Distance en mètres entre deux points (lat, lon)."""
    p = math.pi / 180
    x = (b[1] - a[1]) * p * math.cos((a[0] + b[0]) / 2 * p)
    y = (b[0] - a[0]) * p
    return 6371000 * math.hypot(x, y)


def simplifier(pts, tol):
    """Douglas-Peucker (tol en mètres), itératif."""
    if len(pts) < 3:
        return pts
    garde = [False] * len(pts)
    garde[0] = garde[-1] = True
    pile = [(0, len(pts) - 1)]
    while pile:
        i, j = pile.pop()
        a, b = pts[i], pts[j]
        dmax, k = 0, None
        for m in range(i + 1, j):
            d = ecart(pts[m], a, b)
            if d > dmax:
                dmax, k = d, m
        if k is not None and dmax > tol:
            garde[k] = True
            pile += [(i, k), (k, j)]
    return [p for p, g in zip(pts, garde) if g]


def ecart(p, a, b):
    la = math.cos(math.radians(a[0]))
    ax, ay, bx, by, px, py = a[1] * la, a[0], b[1] * la, b[0], p[1] * la, p[0]
    dx, dy = bx - ax, by - ay
    t = 0 if dx == dy == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return dist(p, (ay + t * dy, (ax + t * dx) / la))


def graphe(ways):
    """ways : éléments Overpass (nodes + geometry). Retourne (coords{id:(lat,lon)}, adj{id:[(id,m)]})."""
    coords, adj = {}, {}
    for w in ways:
        ids, geo = w.get("nodes", []), w.get("geometry", [])
        if len(ids) != len(geo):
            continue
        for i, g in zip(ids, geo):
            if g:
                coords[i] = (g["lat"], g["lon"])
        for a, b in zip(ids, ids[1:]):
            if a in coords and b in coords:
                d = dist(coords[a], coords[b])
                adj.setdefault(a, []).append((b, d))
                adj.setdefault(b, []).append((a, d))
    return coords, adj


def plus_proche(coords, adj, p, rayon=2500):
    best, bd = None, rayon
    for i in adj:
        d = dist(coords[i], p)
        if d < bd:
            best, bd = i, d
    return best


def chemin(coords, adj, dep, arr):
    """Plus court chemin (Dijkstra) entre deux nœuds ; liste de nœuds ou None."""
    D, prec, file = {dep: 0}, {}, [(0, dep)]
    while file:
        d, u = heapq.heappop(file)
        if u == arr:
            out = [u]
            while u in prec:
                u = prec[u]
                out.append(u)
            return out[::-1]
        if d > D.get(u, 1e18):
            continue
        for v, w in adj.get(u, []):
            if d + w < D.get(v, 1e18):
                D[v], prec[v] = d + w, u
                heapq.heappush(file, (d + w, v))
    return None


def tracer(ways, a, b):
    """Polyligne [[lat, lon], …] de la gare a (lat, lon) à la gare b, ou None."""
    coords, adj = graphe(ways)
    na, nb = plus_proche(coords, adj, a), plus_proche(coords, adj, b)
    if na is None or nb is None:
        return None
    ids = chemin(coords, adj, na, nb)
    if not ids:
        return None
    pts = [a] + [coords[i] for i in ids] + [b]
    return [[round(p[0], 5), round(p[1], 5)] for p in simplifier(pts, 15)]


def overpass(bbox):
    s, w, n, e = bbox
    # voies ferrées principales et secondaires ; on écarte voies de service, industrielles, musées, etc.
    q = f'[out:json][timeout:120];way["railway"="rail"]["service"!~"."]["usage"!~"industrial|military|test|tourism"]({s:.4f},{w:.4f},{n:.4f},{e:.4f});out body geom;'
    derniere = None
    for tour in range(3):
        for url in MIROIRS:
            try:
                req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "tcm-maj-voies/1.0"})
                with urllib.request.urlopen(req, timeout=180) as r:
                    return json.load(r)["elements"]
            except Exception as e:
                derniere = e
                print("   ", url.split("/")[2], "→", e, file=sys.stderr)
        time.sleep(10 * (tour + 1))
    raise SystemExit(f"Overpass injoignable : {derniere}")


def paires(args):
    P = set()
    for f in ["data/arverne/grille.json", "data/arverne/demo.json"] + ([args.api] if args.api else []):
        chemin_f = f if os.path.isabs(f) or os.path.exists(f) else os.path.join(RACINE, f)
        if not os.path.exists(chemin_f):
            continue
        for c in json.load(open(chemin_f, encoding="utf-8")).get("circulations", []):
            g = [a["gare"] for a in c["arrets"]]
            P |= {(x, y) for x, y in zip(g, g[1:]) if x != y}
    for p in args.pairs or []:
        x, y = p.split("|")
        P.add((x.strip(), y.strip()))
    return P


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--api", help="enregistrement JSON de /api/arverne dont on lit les paires de gares")
    ap.add_argument("--pairs", action="append", help='paire « Gare A|Gare B » (répétable)')
    ap.add_argument("--refaire", action="store_true", help="recalcule aussi les paires déjà présentes")
    ap.add_argument("--marge", type=float, default=0.06, help="marge (degrés) autour de la boîte des deux gares")
    args = ap.parse_args()

    gares = json.load(open(os.path.join(RACINE, "data/arverne/gares.json"), encoding="utf-8"))["gares"]
    pos = {k: (v["lat"], v["lon"]) for k, v in gares.items() if "lat" in v}
    out = {}
    if os.path.exists(SORTIE) and not args.refaire:
        out = json.load(open(SORTIE, encoding="utf-8")).get("voies", {})
    cache = {}  # un téléchargement par boîte
    faits = echecs = 0
    for a, b in sorted(paires(args)):
        cle = f"{a}|{b}"
        if cle in out or f"{b}|{a}" in out:
            continue
        if a not in pos or b not in pos:
            print(f"- {cle} : gare sans coordonnées, ignorée", file=sys.stderr)
            continue
        m = args.marge
        bbox = (min(pos[a][0], pos[b][0]) - m, min(pos[a][1], pos[b][1]) - m, max(pos[a][0], pos[b][0]) + m, max(pos[a][1], pos[b][1]) + m)
        print(f"- {cle} …", flush=True)
        if bbox not in cache:
            cache[bbox] = overpass(bbox)
            time.sleep(2)
        t = tracer(cache[bbox], pos[a], pos[b])
        if t is None:
            echecs += 1
            print("   aucun tracé continu trouvé (trou dans OSM ou boîte trop petite) : ligne droite conservée", file=sys.stderr)
            continue
        out[cle] = t
        faits += 1
        # on enregistre au fil de l'eau : une interruption ne perd rien
        json.dump({"_doc": DOC, "voies": out}, open(SORTIE, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"{faits} tracés calculés, {echecs} échecs, {len(out)} au total → {os.path.relpath(SORTIE, RACINE)}")


DOC = "Tracés de voie ferrée entre gares voisines (clé « Gare A|Gare B », polyligne [lat, lon]). Généré par outils/maj_voies.py à partir d'OpenStreetMap (© contributeurs OpenStreetMap, ODbL). Une paire absente est tracée en ligne droite."

if __name__ == "__main__":
    main()
