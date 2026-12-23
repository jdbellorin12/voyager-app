"""Altura del terreno en un punto (Copernicus GLO-30, © ESA, uso libre). Necesita rasterio.

El modelo incluye los edificios: se coge lo más bajo de los 3×3 cuadros de alrededor (unos 90 m), que suele ser la calle.
"""
import math, os
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import rasterio
from rasterio.windows import Window

os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_TIMEOUT='30', GDAL_HTTP_MAX_RETRY='3')


def _hoja(la, lo):
    n = f"Copernicus_DSM_COG_10_{'N' if la >= 0 else 'S'}{abs(la):02d}_00_{'E' if lo >= 0 else 'W'}{abs(lo):03d}_00_DEM"
    return f'/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/{n}/{n}.tif'


def alturas(pts):
    """Metros sobre el mar de cada (lat, lon)."""
    hojas = {}
    for i, (la, lo) in enumerate(pts):
        hojas.setdefault((math.floor(la), math.floor(lo)), []).append(i)
    out = [None] * len(pts)

    def lee(k):
        with rasterio.open(_hoja(*k)) as d:
            bloque = {}
            for i in hojas[k]:
                r, c = d.index(pts[i][1], pts[i][0])
                r, c = min(max(r, 1), d.height - 2), min(max(c, 1), d.width - 2)
                b = (r // 512, c // 512)
                if b not in bloque:   # con un cuadro de margen por cada lado
                    r0, c0 = max(0, b[0] * 512 - 1), max(0, b[1] * 512 - 1)
                    bloque[b] = r0, c0, d.read(1, window=Window(c0, r0, min(514, d.width - c0), min(514, d.height - r0)))
                r0, c0, m = bloque[b]
                out[i] = float(np.min(m[r - r0 - 1:r - r0 + 2, c - c0 - 1:c - c0 + 2]))

    with ThreadPoolExecutor(6) as ex:
        list(ex.map(lee, hojas))
    return out
