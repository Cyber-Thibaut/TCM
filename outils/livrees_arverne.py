"""Peint les livrées Arverne (DA « Basalte ») sur les gabarits blancs du catalogue Citadis.

Gabarits : https://github.com/Citadis/catalogue_te (licence GPL-3.0), dossier res/img/trains.
Les images produites (img/arverne/livrees/<série>.png) sont des œuvres dérivées sous la même licence.

    python outils/livrees_arverne.py <chemin vers catalogue_te/res/img/trains>

Principe : les pixels clairs et peu saturés (la caisse blanche du gabarit) reçoivent la couleur
de la livrée, en gardant leur ombrage ; vitres, bogies et détails sombres restent tels quels.
La caisse est découpée en bandes horizontales (en proportion de sa hauteur) pour poser les
bandeaux.
"""
import sys
from pathlib import Path

from PIL import Image

RACINE = Path(__file__).resolve().parent.parent
SORTIE = RACINE / "img" / "arverne" / "livrees"

BASALTE = (0x1E, 0x22, 0x29)
LAVE = (0xC8, 0x46, 0x1C)
PIERRE = (0x8A, 0x8F, 0x98)
CALCAIRE = (0xE9, 0xE6, 0xE1)

# Bandes : liste de (fin en fraction de hauteur de caisse, couleur), du haut vers le bas
EXPRESS = [(0.62, BASALTE), (0.66, CALCAIRE), (0.78, LAVE), (1.0, BASALTE)]
PRESTIGE = [(0.70, BASALTE), (0.73, LAVE), (1.0, BASALTE)]
SPECIALE = [(0.55, LAVE), (0.60, CALCAIRE), (1.0, BASALTE)]
NUIT = [(0.66, BASALTE), (0.70, CALCAIRE), (1.0, BASALTE)]
REGIO = [(0.66, CALCAIRE), (0.74, LAVE), (1.0, BASALTE)]
CEVENOL = [(0.60, CALCAIRE), (0.66, LAVE), (1.0, PIERRE)]
NAVETTE = [(0.72, CALCAIRE), (0.80, LAVE), (1.0, PIERRE)]

# Série → (bandes, gabarits mis bout à bout)
SERIES = {
    "intercites": (EXPRESS, ["BB26000.png", "VTU A10-B11.png", "VTU A10-B11.png"]),
    "prestige": (PRESTIGE, ["BB26000.png", "VTU 1ere Bar.png", "VTU A10-B11.png"]),
    "bimode": (EXPRESS, ["LoBi/BB_BB_99000.png", "VTU A10-B11.png", "VTU A10-B11.png"]),
    "transversale": (SPECIALE, ["LoBi/BB_BB_99000.png", "VTU A10-B11.png", "VTU A10-B11.png"]),
    "lunea": (NUIT, ["LoBi/BB_BB_99000.png", "VU A9c.png", "VU B10cx.png"]),
    "regiolis": (REGIO, ["AmBi/B84500_4c.png"]),
    "cevenol": (CEVENOL, ["AmBi/regiolis_6c.png"]),
    "bgc": (NAVETTE, ["AmBi/B82500_4c.png"]),
    "x73500": (NAVETTE, ["x73500.png"]),
}


def caisse(im):
    """Lignes haute et basse de la caisse : celles qui contiennent beaucoup de pixels clairs."""
    px = im.load()
    w, h = im.size
    rangs = [y for y in range(h)
             if sum(1 for x in range(w) if clair(px[x, y])) > w * 0.25]
    return (min(rangs), max(rangs)) if rangs else (0, h - 1)


def clair(p):
    r, g, b, a = p
    return a > 200 and min(r, g, b) > 185 and max(r, g, b) - min(r, g, b) < 24


def peindre(im, bandes):
    im = im.convert("RGBA")
    haut, bas = caisse(im)
    px = im.load()
    w, h = im.size
    for y in range(h):
        f = (y - haut) / max(1, bas - haut)
        couleur = next((c for fin, c in bandes if f <= fin), bandes[-1][1]) if f >= 0 else bandes[0][1]
        for x in range(w):
            p = px[x, y]
            if clair(p):
                k = (sum(p[:3]) / 3) / 255  # ombrage du gabarit
                px[x, y] = tuple(min(255, int(c * (0.55 + 0.45 * k) / 1.0)) for c in couleur) + (p[3],)
    return im


def composer(images, ecart=2):
    h = max(i.height for i in images)
    w = sum(i.width for i in images) + ecart * (len(images) - 1)
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    x = 0
    for i in images:
        out.paste(i, (x, h - i.height), i)
        x += i.width + ecart
    return out


def main(dossier):
    dossier = Path(dossier)
    SORTIE.mkdir(parents=True, exist_ok=True)
    for cle, (bandes, gabarits) in SERIES.items():
        vues = [peindre(Image.open(dossier / g), bandes) for g in gabarits]
        composer(vues).save(SORTIE / f"{cle}.png", optimize=True)
        print(f"img/arverne/livrees/{cle}.png")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
