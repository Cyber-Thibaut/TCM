"""Test hors ligne de outils/maj_voies.py : graphe synthétique en Y (une branche inutile à ignorer)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import maj_voies as v

def way(ids, pts):
    return {"nodes": ids, "geometry": [{"lat": a, "lon": b} for a, b in pts]}
# A(0,0) → 1 → J → 2 → B ; branche J → 3 → C
W = [way([10, 11, 12], [(45.0, 3.0), (45.0, 3.01), (45.0, 3.02)]),
     way([12, 13, 14], [(45.0, 3.02), (45.002, 3.03), (45.0, 3.04)]),
     way([12, 15], [(45.0, 3.02), (45.05, 3.02)])]
t = v.tracer(W, (45.0001, 3.0), (45.0, 3.0401))
assert t and t[0] == [45.0001, 3.0] and t[-1] == [45.0, 3.0401], t
assert [45.05, 3.02] not in t
assert any(abs(p[0] - 45.002) < 1e-6 for p in t), "doit suivre la voie (bosse), pas la ligne droite"
assert v.tracer(W, (46, 3), (45.0, 3.04)) is None
print("ok", t)

# mode --geojson : lignes qui ne partagent pas exactement leurs extrémités (raccord < 40 m), branche inutile ignorée
import json, tempfile
gj = {"type": "FeatureCollection", "features": [
    {"type": "Feature", "geometry": {"type": "LineString", "coordinates": [[3.0, 45.0], [3.01, 45.0], [3.02, 45.0]]}},
    {"type": "Feature", "geometry": {"type": "LineString", "coordinates": [[3.02012, 45.00012], [3.03, 45.002], [3.04, 45.0]]}},
    {"type": "Feature", "geometry": {"type": "MultiLineString", "coordinates": [[[3.02, 45.0], [3.02, 45.05]]]}}]}
f = tempfile.NamedTemporaryFile("w", suffix=".geojson", delete=False); json.dump(gj, f); f.close()
g = v.graphe_geojson(f.name)
t = v.tracer(None, (45.0001, 3.0), (45.0, 3.0401), g)
assert t and any(abs(p[0] - 45.002) < 1e-3 for p in t) and [45.05, 3.02] not in t, t
assert v.tracer(None, (46, 3), (45.0, 3.04), g) is None
print("ok geojson", t)
