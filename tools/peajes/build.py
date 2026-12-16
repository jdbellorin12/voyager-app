# Genera peajes-datos.js (window.VOY_PEAJES) con las tarifas oficiales 2026 de ligeros (turismo).
# Fuentes (copiadas como texto en fuentes/):
#  - Ministerio de Transportes, «Peajes actuales» (12 PDF 2026):
#    https://cdnfomento.blob.core.windows.net/portal-web-transportes/carreteras/nuestrared/autopistaspeaje/...
#  - SEITT (radiales, AP-36, AP-41, M-12, AP-7 Cartagena-Vera; 8 PDF 2026):
#    https://cdnfomento.blob.core.windows.net/portal-web-seitt/media/document/...
#    De cada casilla se guarda el precio en efectivo o tarjeta (el telepeaje es un poco más barato).
#  - Resto de España, Portugal, Francia y Andorra: ver regional.py y extranjero.py.
# Situación de cada entrada, salida y barrera: puntos aproximados (salida de la autopista) que se
# ajustan a la cabina de peaje real más cercana de OpenStreetMap (cabinas.json) si la hay cerca.
#
# Formato de cada autopista:
#   n: nombre, ref: matrículas, band: franja (ver BANDS en peajes.js),
#   s: {estación: [lat, lon]}, p: {'A|B': precio o [precio por franja]}  (sistema cerrado: entrada-salida)
#   b: [{n, ll, p}]  barreras (se paga al pasar por ellas), k: 'b' si solo hay barreras.
import json, math, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from castellana import table as castellana_table
F = lambda n: os.path.join(HERE, 'fuentes', n)
num = re.compile(r'^\d+,\d\d$')
eu = lambda s: float(s.replace(',', '.'))

def pairs(path, start=None, stop=None, col=0, up=True):
    out = {}; on = start is None
    for line in open(path):
        if start and re.search(start, line): on = True; continue
        if stop and on and re.search(stop, line): break
        if not on: continue
        t = [x.strip() for x in re.split(r'\s{2,}', line.strip()) if x.strip()]
        ns = [x for x in t if num.match(x)]; names = [x for x in t if not num.match(x)]
        if not ns or not names: continue
        if len(names) == 1:
            if ' - ' in names[0]: names = names[0].split(' - ', 1)
            elif '-' in names[0]: names = names[0].split('-', 1)
            else: continue
        if len(names) != 2: continue
        out.setdefault((names[0].strip(), names[1].strip()), eu(ns[col]))   # la primera tabla es la general
    return out

def matrix(path, names, stop='Pesados 1'):
    """Tablas SEITT: fila = estación, en cada casilla telepeaje y efectivo/tarjeta. Devuelve efectivo."""
    out = {}; rows = 0
    for line in open(path):
        if re.search(stop, line) and rows: break
        for i, nm in enumerate(names):
            if line.strip().startswith(nm):
                vals = [eu(x) for x in re.findall(r'\d+,\d\d', line)]
                others = [x for j, x in enumerate(names) if j != i]
                if len(vals) != 2 * len(others): raise SystemExit(f'{path}: fila {nm} con {len(vals)} precios')
                for k, o in enumerate(others): out[(nm, o)] = vals[2 * k + 1]
                rows += 1; break
    return out

def tbl(d, rename=lambda x: x):
    p = {}
    for (a, b), v in d.items():
        a, b = rename(a), rename(b)
        if a == b: continue
        k, k2 = a + '|' + b, b + '|' + a
        if k2 in p:
            if abs(p[k2] - v) > 0.001: print('  ojo: precio distinto según sentido', k, v, p[k2])
            continue
        p[k] = v
    return p

S = []   # autopistas

# ---------------------------------------------------------------- AP-6 / AP-51 / AP-61 (Castellana)
S.append(dict(n='AP-6 / AP-51 / AP-61', ref=['AP-6', 'AP-51', 'AP-61'], band='castellana', p=castellana_table(), s={
    'Villalba': [40.634, -4.003], 'San Rafael': [40.7257, -4.1931], 'Villacastín': [40.771, -4.400], 'Adanero': [40.951, -4.609],
    'Ávila': [40.677, -4.635], 'Otero de Herreros': [40.786, -4.214], 'Ortigosa del Monte': [40.822, -4.178], 'Segovia': [40.905, -4.105]}))

# ---------------------------------------------------------------- Ministerio, sistemas cerrados
cap = lambda s: ' '.join(w if i and w in ('de', 'del', 'la', 'y') else w[:1].upper() + w[1:] for i, w in enumerate(s.lower().split()))
# AP-66
S.append(dict(n='AP-66 Campomanes–León', ref=['AP-66'], band='unica', p=tbl(pairs(F('ap-66_campomanes-leon.txt'), None, 'DESCUENTO|RECURRENCIA'), cap), s={
    'Campomanes': [43.112, -5.822], 'Oblanca': [42.9073, -5.8897], 'La Magdalena': [42.783, -5.7868], 'Leon': [42.628, -5.618]}))
# AP-71
S.append(dict(n='AP-71 León–Astorga', ref=['AP-71'], band='dianoche', s={
    'León': [42.585, -5.640], 'Villadangos': [42.522, -5.770], 'Hospital de Órbigo': [42.468, -5.872], 'Astorga': [42.470, -6.030]},
    p={'León|Villadangos': [0.70, 1.75], 'León|Hospital de Órbigo': [1.65, 4.05], 'León|Astorga': [2.50, 6.20],
       'Villadangos|Hospital de Órbigo': [1.00, 2.50], 'Villadangos|Astorga': [1.85, 4.65], 'Hospital de Órbigo|Astorga': [0.95, 2.35]}))
# AP-53
ap53 = tbl(pairs(F('ap-53_santiago-alto-de-santo-domingo.txt'), None, 'DESCUENTO|RECURRENCIA'), lambda x: 'Ribadulla' if x == 'Ribadull' else x)
S.append(dict(n='AP-53 Santiago–Alto de Santo Domingo', ref=['AP-53'], band='unica', p=ap53, s={
    'Santiago': [42.8179, -8.5714], 'Ribadulla': [42.7575, -8.4382], 'Bandeira': [42.7319, -8.3378], 'Silleda': [42.7081, -8.2299],
    'Lalín Oeste': [42.672, -8.150], 'Lalín Centro': [42.660, -8.110], 'Lalín Este': [42.650, -8.080], 'Alto de Santo Domingo': [42.620, -8.020]}))
# AP-68 (tarifa general; con telepeaje hay tramos gratis o a mitad en La Rioja)
ap68n = {'ARRIG.-BILBAO': None, 'BILBAO-A.SERV.': None, 'ALAGÓN pk 275': 'Alagón', 'ALAGÓN pk 272': 'Alagón', 'AUTOP.BURGOS': 'Enlace AP-1', 'AUTOP.NAVARRA': 'Enlace AP-15'}
raw68 = pairs(F('ap-68_bilbao-zaragoza.txt'), 'TARIFA GENERAL', 'DESCUENTO|RECURRENCIA')
ap68 = tbl({k: v for k, v in raw68.items() if ap68n.get(k[0], 1) is not None and ap68n.get(k[1], 1) is not None},
           lambda x: ap68n.get(x) or cap(x))
S.append(dict(n='AP-68 Bilbao–Zaragoza', ref=['AP-68'], band='unica', p=ap68, s={
    'Bilbao': [43.232, -2.894], 'Arrigorriaga': [43.205, -2.889], 'Areta': [43.152, -2.953], 'Llodio': [43.130, -2.965],
    'Ziorraga': [43.080, -2.975], 'Altube': [42.995, -2.865], 'Subijana': [42.795, -2.845], 'Enlace AP-1': [42.735, -2.880],
    'Zambrana': [42.665, -2.880], 'Haro': [42.585, -2.835], 'Cenicero': [42.490, -2.625], 'Fuenmayor': [42.462, -2.555],
    'Logroño': [42.432, -2.455], 'Recajo': [42.410, -2.360], 'Agoncillo': [42.445, -2.290], 'Lodosa': [42.355, -2.070],
    'Calahorra': [42.300, -1.965], 'Alfaro': [42.170, -1.750], 'Enlace AP-15': [42.110, -1.620], 'Tudela': [42.050, -1.585],
    'Gallur': [41.870, -1.330], 'Alagón': [41.765, -1.120], 'Zaragoza': [41.700, -0.985]}))
# AP-9 (Ferrol–Tui). Vigo–O Morrazo y A Coruña–A Barcala, gratis.
ap9n = {'GUISAMO O STA MARTA': 'Guísamo', 'GUISAMO/STA MARTA': 'Guísamo', 'GUISAMO': 'Guísamo', 'A CORUÑA O A BARCALA': 'A Coruña',
        'SIGÜEIRO': 'Sigüeiro', 'SIGUEIRO': 'Sigüeiro', 'MIÑO': 'Miño', 'PADRON': 'Padrón', 'PORRIÑO': 'O Porriño', 'TUI': 'Tui',
        'VIGO / PUXEIROS': 'Vigo', 'PUXEIROS': 'Vigo', 'MORRAZO': 'Morrazo', 'RANDE': 'Rande'}
raw9 = pairs(F('ap-9_ferrol-frontera-portuguesa.txt'), None, 'DESCUENTOS POR RECURRENCIA')
ap9 = tbl(raw9, lambda x: ap9n.get(x.strip()) or cap(x))
ap9.update({'A Coruña|A Barcala': 0.0, 'Morrazo|Vigo': 0.0, 'Rande|Vigo': 1.25})
S.append(dict(n='AP-9', ref=['AP-9'], band='unica', p=ap9, s={
    'Fene': [43.458, -8.165], 'Cabanas': [43.418, -8.170], 'Miño': [43.347, -8.205], 'Guísamo': [43.312, -8.297], 'A Coruña': [43.336, -8.397],
    'A Barcala': [43.318, -8.358], 'Macenda': [43.288, -8.383], 'Ordes': [43.080, -8.420], 'Sigüeiro': [42.968, -8.447],
    'Santiago': [42.900, -8.520], 'Padrón': [42.745, -8.640], 'Carracedo': [42.622, -8.675], 'Caldas de Reis': [42.600, -8.640],
    'Curro': [42.500, -8.640], 'Pontevedra': [42.440, -8.620], 'Vilaboa': [42.360, -8.640], 'Morrazo': [42.330, -8.660],
    'Rande': [42.290, -8.660], 'Vigo': [42.200, -8.668], 'O Porriño': [42.160, -8.620], 'Tui': [42.050, -8.630]}))

# ---------------------------------------------------------------- Ministerio, barreras (sistema abierto)
S.append(dict(n='AP-46 Málaga–Alto de las Pedrizas', ref=['AP-46'], band='ap46', k='b', b=[
    {'n': 'Casabermeja', 'll': [36.90251, -4.45773], 'p': [4.35, 6.60], 'ok': 1}]))
S.append(dict(n='AP-7 Málaga–Estepona', ref=['AP-7'], band='verano', k='b', b=[
    {'n': 'Calahonda', 'll': [36.50582, -4.71783], 'p': [5.70, 9.25], 'ok': 1}, {'n': 'acceso Calahonda', 'll': [36.50662, -4.67641], 'p': [3.55, 5.75], 'r': 35, 'ok': 1},
    {'n': 'San Pedro', 'll': [36.49931, -5.00875], 'p': [3.85, 6.25], 'ok': 1}, {'n': 'acceso San Pedro', 'll': [36.49873, -5.00202], 'p': [2.20, 3.60], 'r': 35, 'ok': 1}]))
S.append(dict(n='AP-7 Estepona–Guadiaro', ref=['AP-7'], band='verano', k='b', b=[
    {'n': 'Manilva', 'll': [36.37641, -5.26492], 'p': [2.45, 4.05], 'ok': 1}, {'n': 'acceso Manilva', 'll': [36.38032, -5.26544], 'p': [1.20, 2.00], 'r': 35, 'ok': 1}]))
S.append(dict(n='AP-7 Alicante–Cartagena', ref=['AP-7'], band='verano', k='b', b=[
    {'n': 'Los Montesinos', 'll': [38.00865, -0.78251], 'p': [2.85, 5.10], 'ok': 1}, {'n': 'La Zenia', 'll': [37.92063, -0.74182], 'p': [2.85, 5.10], 'ok': 1},
    {'n': 'acceso La Zenia', 'll': [37.92598, -0.73743], 'p': [2.85, 5.10], 'r': 35, 'ok': 1}]))

# ---------------------------------------------------------------- SEITT (gratis de 0 a 6)
r2 = {('Ajalvir', 'Alcalá'): 0.95, ('Ajalvir', 'Meco'): 2.00, ('Ajalvir', 'Cabanillas'): 3.20, ('Ajalvir', 'Guadalajara Norte'): 4.35, ('Ajalvir', 'Taracena'): 5.20,
      ('Alcalá', 'Meco'): 1.05, ('Alcalá', 'Cabanillas'): 2.25, ('Alcalá', 'Guadalajara Norte'): 3.45, ('Alcalá', 'Taracena'): 4.25,
      ('Meco', 'Cabanillas'): 1.25, ('Meco', 'Guadalajara Norte'): 2.45, ('Meco', 'Taracena'): 3.20,
      ('Cabanillas', 'Guadalajara Norte'): 1.20, ('Cabanillas', 'Taracena'): 2.00, ('Guadalajara Norte', 'Taracena'): 0.0}
S.append(dict(n='R-2', ref=['R-2'], band='noche6', p=tbl(r2), s={
    'Ajalvir': [40.535, -3.475], 'Alcalá': [40.545, -3.385], 'Meco': [40.575, -3.310], 'Cabanillas': [40.620, -3.240],
    'Guadalajara Norte': [40.655, -3.175], 'Taracena': [40.660, -3.110]}, b=[
    {'n': 'barrera de Madrid', 'll': [40.50349, -3.60644], 'p': 0.60, 'ok': 1}, {'n': 'barrera de Alcobendas', 'll': [40.53159, -3.58669], 'p': 0.60, 'ok': 1}]))
r3 = {('Madrid', 'M-45'): 0.50, ('Madrid', 'M-50'): 0.95, ('Madrid', 'M-208'): 0.95, ('Madrid', 'M-300'): 2.40, ('Madrid', 'A-3'): 3.40,
      ('M-45', 'M-50'): 0.50, ('M-45', 'M-208'): 0.50, ('M-45', 'M-300'): 1.95, ('M-45', 'A-3'): 2.95,
      ('M-50', 'M-300'): 1.45, ('M-50', 'A-3'): 2.45, ('M-208', 'M-300'): 1.45, ('M-208', 'A-3'): 2.45}
S.append(dict(n='R-3', ref=['R-3'], band='noche6', p=tbl(r3), s={
    'Madrid': [40.408, -3.612], 'M-45': [40.400, -3.570], 'M-50': [40.392, -3.530], 'M-208': [40.385, -3.500],
    'M-300': [40.330, -3.440], 'A-3': [40.300, -3.370]}))
r4 = {('M-50', 'Pinto-Parla'): 0.60, ('M-50', 'Valdemoro'): 1.40, ('M-50', 'Seseña'): 2.55, ('M-50', 'Villaseca'): 3.40, ('M-50', 'Aranjuez'): 3.70, ('M-50', 'Ocaña'): 6.25,
      ('Pinto-Parla', 'Valdemoro'): 0.60, ('Pinto-Parla', 'Seseña'): 1.75, ('Pinto-Parla', 'Villaseca'): 2.60, ('Pinto-Parla', 'Aranjuez'): 2.90, ('Pinto-Parla', 'Ocaña'): 5.45,
      ('Valdemoro', 'Seseña'): 1.15, ('Valdemoro', 'Villaseca'): 2.00, ('Valdemoro', 'Aranjuez'): 2.30, ('Valdemoro', 'Ocaña'): 4.75,
      ('Aranjuez', 'Ocaña'): 2.30, ('Ontígola', 'Ocaña'): 1.80}
S.append(dict(n='R-4', ref=['R-4'], band='noche6', p=tbl(r4), s={
    'M-50': [40.300, -3.660], 'Pinto-Parla': [40.240, -3.670], 'Valdemoro': [40.190, -3.660], 'Seseña': [40.100, -3.650],
    'Villaseca': [40.035, -3.630], 'Aranjuez': [40.030, -3.570], 'Ontígola': [39.990, -3.550], 'Ocaña': [39.960, -3.480]}))
r5 = {('M-40', 'M-50'): 1.05, ('M-40', 'AP-41'): 1.05, ('M-40', 'M-413'): 2.30, ('M-40', 'M-404'): 3.65, ('M-40', 'A-5'): 3.65,
      ('M-50', 'M-413'): 1.25, ('M-50', 'M-404'): 2.60, ('M-50', 'A-5'): 2.60, ('AP-41', 'M-413'): 1.25, ('AP-41', 'M-404'): 2.60, ('AP-41', 'A-5'): 2.60,
      ('M-413', 'M-404'): 1.25, ('M-413', 'A-5'): 1.25}
S.append(dict(n='R-5', ref=['R-5'], band='noche6', p=tbl(r5), s={
    'M-40': [40.360, -3.790], 'M-50': [40.330, -3.860], 'AP-41': [40.310, -3.890], 'M-413': [40.270, -3.920],
    'M-404': [40.240, -3.990], 'A-5': [40.250, -4.030]}))
n41 = ['R5', 'Serranillos', 'Carranque', 'Illescas', 'Numancia', 'Villaluenga', 'Villaseca', 'Toledo']
S.append(dict(n='AP-41 Madrid–Toledo', ref=['AP-41'], band='noche6', p=tbl(matrix(F('precios_web_ap41_2026.txt'), n41), lambda x: 'R-5' if x == 'R5' else x), s={
    'R-5': [40.300, -3.895], 'Serranillos': [40.200, -3.890], 'Carranque': [40.170, -3.910], 'Illescas': [40.120, -3.880],
    'Numancia': [40.080, -3.900], 'Villaluenga': [40.030, -3.920], 'Villaseca': [39.970, -3.930], 'Toledo': [39.900, -3.960]}))
S.append(dict(n='M-12 Eje Aeropuerto', ref=['M-12'], band='noche6', k='b', b=[
    {'n': 'Barajas', 'll': [40.47594, -3.60162], 'p': 1.00, 'r': 250, 'ok': 1}, {'n': 'Alcobendas', 'll': [40.50969, -3.60328], 'p': 0.55, 'r': 40, 'ok': 1}]))
n36 = ['Troncal Corral Almaguer', 'Lateral Corral Almaguer', 'Quintanar Orden', 'Mota Cuervo', 'Pedernoso', 'Troncal San Clemente']
r36 = {'Troncal Corral Almaguer': 'Corral de Almaguer', 'Lateral Corral Almaguer': 'Corral de Almaguer (lateral)', 'Quintanar Orden': 'Quintanar de la Orden',
       'Mota Cuervo': 'Mota del Cuervo', 'Troncal San Clemente': 'San Clemente'}
S.append(dict(n='AP-36 Ocaña–La Roda', ref=['AP-36'], band='noche6', p=tbl(matrix(F('tarifas_ap36_2026_v1.txt'), n36), lambda x: r36.get(x, x)), s={
    'Corral de Almaguer': [39.770, -3.150], 'Corral de Almaguer (lateral)': [39.755, -3.165], 'Quintanar de la Orden': [39.590, -3.050],
    'Mota del Cuervo': [39.510, -2.870], 'Pedernoso': [39.480, -2.750], 'San Clemente': [39.420, -2.400]}))
n7 = ['Vera', 'Cuevas del Almanzora', 'Pulpí', 'Águilas', 'Cabo Cope', 'Ramonete', 'Mazarrón', 'Las Palas', 'Cartagena']
S.append(dict(n='AP-7 Cartagena–Vera', ref=['AP-7'], band='noche6', p=tbl(matrix(F('tarifas_ap7cv_2026.txt'), n7)), s={
    'Vera': [37.240, -1.870], 'Cuevas del Almanzora': [37.300, -1.850], 'Pulpí': [37.400, -1.730], 'Águilas': [37.430, -1.600],
    'Cabo Cope': [37.480, -1.500], 'Ramonete': [37.550, -1.430], 'Mazarrón': [37.600, -1.300], 'Las Palas': [37.650, -1.180], 'Cartagena': [37.64187, -1.04185]}))

# ---------------------------------------------------------------- Resto (País Vasco, Navarra, Cataluña, Galicia, Portugal, Francia, Andorra)
for extra in ('regional', 'extranjero'):
    if os.path.exists(os.path.join(HERE, extra + '.py')):
        S.extend(__import__(extra).SYSTEMS)

# ---------------------------------------------------------------- Ajuste a las cabinas reales de OpenStreetMap
def dist(a, b):
    r = math.pi / 180; x = math.sin((b[0] - a[0]) * r / 2); y = math.sin((b[1] - a[1]) * r / 2)
    return 12742000 * math.asin(math.sqrt(x * x + math.cos(a[0] * r) * math.cos(b[0] * r) * y * y))
cab = os.path.join(HERE, 'cabinas.json')
if os.path.exists(cab):
    C = json.load(open(cab))   # [[lat, lon, nº de cabinas, nombre], ...]
    for s in S:
        for k, ll in (s.get('s') or {}).items():
            best = min(C, key=lambda c: dist(ll, c), default=None)
            if best and dist(ll, best) < 2500 and best[2] >= 2: s['s'][k] = [round(best[0], 5), round(best[1], 5)]
        for b in s.get('b') or []:
            best = min(C, key=lambda c: dist(b['ll'], c), default=None)
            if b.get('ok'): continue   # ya situada a mano con su cabina de OpenStreetMap
            if best and dist(b['ll'], best) < 4000: b['ll'] = [round(best[0], 5), round(best[1], 5)]
            else: print('  sin cabina cerca:', s['n'], b['n'])

# ---------------------------------------------------------------- Comprobaciones y salida
bad = 0
for s in S:
    for k in s.get('p', {}):
        a, b = k.split('|')
        for x in (a, b):
            if x not in s['s']: print('  falta situar', s['n'], repr(x)); bad += 1
    s['ref'] = [r.upper().replace(' ', '') for r in s.get('ref', [])]
if bad: raise SystemExit('estaciones sin situar')
for s in S:
    for b in s.get('b') or []: b.pop('ok', None)
out = {'v': '2026-12-16', 'sys': S}
js = '// Tarifas de peaje (ligeros) generadas por tools/peajes/build.py. No editar a mano.\nwindow.VOY_PEAJES = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n'
open(os.path.join(HERE, '..', '..', 'peajes-datos.js'), 'w').write(js)
print(len(S), 'autopistas,', sum(len(s.get('p', {})) for s in S), 'recorridos,', sum(len(s.get('b', [])) for s in S), 'barreras,', len(js) // 1024, 'KB')
