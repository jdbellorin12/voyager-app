# Peajes autonómicos y forales (tarifas 2026, ligeros / turismo, pago en efectivo o tarjeta).
# Fuentes:
#  - Bizkaia: Decreto Foral 147/2025 (BOB 30/12/2025), interbiak.bizkaia.eus (AP-8, Variante Sur, Artxanda).
#  - Gipuzkoa: Bidegi, «Tarifas vigentes a partir de 01.01.2026» (AP-8 / AP-1, incluye el tramo de Bizkaia).
#  - AP-68 País Vasco: desde el 11/11/2026 (fin de la concesión estatal) solo se paga en Bizkaia
#    (Interbiak) y Álava (Arabat, tabla «AP-68 Rates»). Burgos, La Rioja, Navarra y Aragón: gratis.
#  - Navarra: Audenasa, AP-15, tarifas 2026 (BON 258 de 30/12/2025): cuatro barreras.
#  - Cataluña: territori.gencat.cat, tarifas 2026. OJO: turismo = CATEGORÍA 2 (la 1 son motos).
#  - Galicia: autoestradas.com, AG-55 y AG-57 (2026).
import os
HERE = os.path.dirname(os.path.abspath(__file__))
F = lambda n: os.path.join(HERE, 'fuentes', n)

def bidegi():
    """Tabla de Bidegi (fuentes/bidegi_ap8_ap1_2026.txt): 17 estaciones, fila «Arinak / Ligeros»."""
    import re
    names = ['Bilbao (Galdakao)', 'Amorebieta', 'Iurreta', 'Abadiño', 'Ermua', 'Eibar', 'Bergara norte', 'Bergara sur', 'Arrasate',
             'Eskoriatza', 'Luko', 'Etxabarri-Ibiña', 'Elgoibar', 'Itziar', 'Zestoa-Zumaia', 'Zarautz', 'Donostia']
    L = [l for l in open(F('bidegi_ap8_ap1_2026.txt')) if l.strip()]
    rows = [l for l in L[:62] if 'Arinak / Ligeros' in l]
    assert len(rows) == 17, len(rows)
    ends = sorted({m.end() for r in rows for m in re.finditer(r'\d+,\d\d', r)}); cols = []
    for e in ends:
        if cols and e - cols[-1][-1] <= 4: cols[-1].append(e)
        else: cols.append([e])
    assert len(cols) == 17, len(cols)
    p = {}
    for i, r in enumerate(rows):
        for m in re.finditer(r'\d+,\d\d', r):
            j = next(k for k, c in enumerate(cols) if m.end() in c)
            if i == j: continue
            a, b = sorted([i, j]); key = names[a] + '|' + names[b]; v = float(m.group().replace(',', '.'))
            if key in p and abs(p[key] - v) > 0.001: print('  ojo Bidegi', key, p[key], v)
            p.setdefault(key, v)
    return p

SYSTEMS = []
# ---------------------------------------------------------------- AP-8 / AP-1 Bizkaia + Gipuzkoa (cerrado)
SYSTEMS.append(dict(n='AP-8 / AP-1 (Bizkaia y Gipuzkoa)', ref=['AP-8', 'AP-1'], band='unica', p=bidegi(), s={
    'Bilbao (Galdakao)': [43.2265, -2.8350], 'Amorebieta': [43.2240, -2.7330], 'Iurreta': [43.1850, -2.6380], 'Abadiño': [43.1530, -2.6000],
    'Ermua': [43.1830, -2.5050], 'Eibar': [43.1900, -2.4650], 'Bergara norte': [43.1250, -2.4200], 'Bergara sur': [43.1000, -2.4300],
    'Arrasate': [43.0600, -2.4900], 'Eskoriatza': [43.0200, -2.5200], 'Luko': [42.9400, -2.5900], 'Etxabarri-Ibiña': [42.8800, -2.6600],
    'Elgoibar': [43.2150, -2.4000], 'Itziar': [43.2750, -2.3200], 'Zestoa-Zumaia': [43.2700, -2.2400], 'Zarautz': [43.2750, -2.1700],
    'Donostia': [43.2900, -2.0100]}))
# Donostia - Irun (barreras de la parte este; la tabla de Bidegi las da desde Donostia-Este)
SYSTEMS.append(dict(n='AP-8 Donostia–Irun', ref=['AP-8'], band='unica', p={
    'Donostia este|Oiartzun': 1.61, 'Donostia este|Irun': 2.24, 'Donostia este|Oñaurre': 2.47, 'Donostia este|Behobia': 3.15,
    'Oiartzun|Irun': 2.24, 'Oiartzun|Oñaurre': 2.47, 'Oiartzun|Behobia': 3.15, 'Irun|Oñaurre': 0.50, 'Irun|Behobia': 1.17}, s={
    'Donostia este': [43.2980, -1.9400], 'Oiartzun': [43.3006, -1.8987], 'Irun': [43.31858, -1.83500], 'Oñaurre': [43.3420, -1.7750],
    'Behobia': [43.3480, -1.7600]}))
# Variante Sur Metropolitana (Supersur), Bizkaia
SYSTEMS.append(dict(n='AP-8 Variante Sur (Supersur)', ref=['AP-8'], band='unica', p={
    'Arrigorriaga|Bilbao Sur': 1.20, 'Arrigorriaga|Ortuella': 1.85, 'Arrigorriaga|Santurtzi': 2.05, 'Bilbao Este|Bilbao Sur': 0.75,
    'Bilbao Este|Ortuella': 1.50, 'Bilbao Este|Santurtzi': 1.85, 'Bilbao Sur|Ortuella': 0.75, 'Bilbao Sur|Santurtzi': 1.20}, s={
    'Arrigorriaga': [43.2150, -2.8950], 'Bilbao Este': [43.2350, -2.9050], 'Bilbao Sur': [43.2400, -2.9650], 'Ortuella': [43.3000, -3.0500],
    'Santurtzi': [43.3200, -3.0350]}))
SYSTEMS.append(dict(n='Túneles de Artxanda', ref=[], band='unica', k='b', b=[{'n': 'Artxanda', 'll': [43.2740, -2.9370], 'p': 1.55}]))
# AP-68 desde el 11/11/2026: Bizkaia (Interbiak) + Álava (Arabat). Tabla de Arabat.
ap68 = {}
def row(a, vals):
    for b, v in vals.items(): ap68[a + '|' + b] = v
row('Bilbao', {'Arrigorriaga': 0.85, 'Arrankudiaga': 1.70, 'Orozko': 2.05, 'Altube': 4.25, 'Subijana': 5.35, 'Ribabellosa': 6.20, 'Zambrana': 6.45, 'Límite La Rioja': 6.70})
row('Arrigorriaga', {'Arrankudiaga': 1.70, 'Orozko': 2.05, 'Altube': 4.25, 'Subijana': 5.35, 'Ribabellosa': 6.20, 'Zambrana': 6.45, 'Límite La Rioja': 6.70})
row('Orozko', {'Altube': 2.50, 'Subijana': 3.60, 'Ribabellosa': 4.45, 'Zambrana': 4.70, 'Límite La Rioja': 4.95})
row('Ziorraga', {'Altube': 0.50, 'Subijana': 1.60, 'Ribabellosa': 2.45, 'Zambrana': 2.70, 'Límite La Rioja': 3.00})
row('Altube', {'Subijana': 1.10, 'Ribabellosa': 2.05, 'Zambrana': 2.25, 'Límite La Rioja': 2.55})
row('Subijana', {'Ribabellosa': 0.95, 'Zambrana': 1.20, 'Límite La Rioja': 1.45})
row('Ribabellosa', {'Zambrana': 0.30, 'Límite La Rioja': 0.60})
row('Zambrana', {'Límite La Rioja': 0.35})
SYSTEMS.append(dict(n='AP-68 Bilbao–Álava', ref=['AP-68'], band='unica', p=ap68, s={
    'Bilbao': [43.2320, -2.8940], 'Arrigorriaga': [43.2050, -2.8890], 'Arrankudiaga': [43.1700, -2.9300], 'Orozko': [43.1300, -2.9650],
    'Ziorraga': [43.0750, -2.9750], 'Altube': [42.9950, -2.8650], 'Subijana': [42.7950, -2.8450], 'Ribabellosa': [42.7150, -2.8900],
    'Zambrana': [42.6650, -2.8800], 'Límite La Rioja': [42.6250, -2.8600]}))
# AP-68 gratis desde el 11/11/2026 (Burgos, La Rioja, Navarra, Aragón): el mapa puede seguir marcándola de pago.
SYSTEMS.append(dict(n='AP-68 La Rioja–Zaragoza', ref=['AP-68'], free='gratis desde el 11/11/2026', s={
    'Haro': [42.585, -2.835], 'Logroño': [42.432, -2.455], 'Calahorra': [42.300, -1.965], 'Tudela': [42.050, -1.585], 'Gallur': [41.870, -1.330], 'Zaragoza': [41.700, -0.985]}))
# ---------------------------------------------------------------- Navarra, AP-15 (barreras)
SYSTEMS.append(dict(n='AP-15 Autopista de Navarra', ref=['AP-15'], band='unica', k='b', b=[
    {'n': 'Sarasa', 'll': [42.86769, -1.74844], 'p': 2.65, 'ok': 1}, {'n': 'Tiebas', 'll': [42.71013, -1.62813], 'p': 4.55, 'ok': 1},
    {'n': 'Marcilla', 'll': [42.33121, -1.72630], 'p': 6.85, 'ok': 1}, {'n': 'Marcilla enlace', 'll': [42.33138, -1.72318], 'p': 3.45, 'r': 35, 'ok': 1}]))
# ---------------------------------------------------------------- Cataluña (turismo = categoría 2)
SYSTEMS.append(dict(n='C-16 Túnel del Cadí', ref=['C-16'], band='unica', k='b', b=[{'n': 'Cadí', 'll': [42.34017, 1.83916], 'p': 14.56, 'ok': 1}]))
SYSTEMS.append(dict(n='C-16 Túneles de Vallvidrera', ref=['C-16'], band='vallvidrera', k='b', b=[{'n': 'Vallvidrera', 'll': [41.43720, 2.07530], 'p': [4.70, 5.28], 'ok': 1}]))
SYSTEMS.append(dict(n='C-16 Sant Cugat–Manresa', ref=['C-16'], band='laborable', k='b', b=[
    {'n': 'Les Fonts', 'll': [41.51790, 2.03010], 'p': 3.19, 'ok': 1},   # el precio rebajado de laborable solo es con Via-T
    {'n': 'Sant Vicenç de Castellet', 'll': [41.65170, 1.86470], 'p': [2.92, 4.90], 'ok': 1},
    {'n': 'Manresa', 'll': [41.7000, 1.8500], 'p': [5.81, 9.76]}]))
SYSTEMS.append(dict(n='C-32 Castelldefels–El Vendrell', ref=['C-32'], band='unica', k='b', b=[
    {'n': 'Vallcarca', 'll': [41.24490, 1.85201], 'p': 8.42, 'ok': 1}, {'n': 'Cubelles', 'll': [41.20812, 1.65175], 'p': 5.03, 'ok': 1},
    {'n': 'acceso Cubelles', 'll': [41.20627, 1.65882], 'p': 2.69, 'r': 35, 'ok': 1}, {'n': 'Calafell', 'll': [41.20857, 1.56897], 'p': 0.79, 'r': 60, 'ok': 1}]))
# ---------------------------------------------------------------- Galicia
SYSTEMS.append(dict(n='AG-55 A Coruña–Carballo', ref=['AG-55'], band='unica', p={
    'A Coruña|Arteixo': 0.55, 'Arteixo|Paiosaco': 0.75, 'Arteixo|A Laracha': 1.30, 'Arteixo|Carballo': 2.05, 'Paiosaco|A Laracha': 0.55,
    'Paiosaco|Carballo': 1.35, 'A Laracha|Carballo': 0.85, 'Porto Exterior|Arteixo': 0.25}, s={
    'A Coruña': [43.3300, -8.4250], 'Arteixo': [43.3000, -8.5050], 'Paiosaco': [43.2750, -8.5700], 'A Laracha': [43.2500, -8.5900],
    'Carballo': [43.2200, -8.6800], 'Porto Exterior': [43.3450, -8.5300]}))
SYSTEMS.append(dict(n='AG-57 Puxeiros–Val Miñor', ref=['AG-57'], band='unica', p={
    'Vigo|Vincios': 0.40, 'Vigo|Gondomar': 0.90, 'Vigo|Nigrán': 1.20, 'Vigo|A Ramallosa': 1.05, 'Vigo|Baiona': 1.75, 'Vincios|Gondomar': 0.55,
    'Vincios|Nigrán': 0.85, 'Vincios|A Ramallosa': 0.70, 'Vincios|Baiona': 1.40, 'A Ramallosa|Baiona': 0.70, 'Nigrán|Baiona': 1.20, 'Nigrán|A Ramallosa': 0.35}, s={
    'Vigo': [42.2000, -8.6800], 'Vincios': [42.1700, -8.7000], 'Gondomar': [42.1250, -8.7550], 'Nigrán': [42.1400, -8.8000],
    'A Ramallosa': [42.1250, -8.8200], 'Baiona': [42.1200, -8.8400]}))
