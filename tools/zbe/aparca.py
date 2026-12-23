#!/usr/bin/env python3
"""Aparcamientos justo fuera de cada ZBE que multa a la Voyager (genera zbe-aparca.js).

Uso: python3 tools/zbe/aparca.py [carpeta de descargas]     Se ejecuta después de build.py (lee zbe-datos.js).
Descarga de Overpass, por zona, los aparcamientos y las estaciones de alrededor (OpenStreetMap, ODbL). Lo ya bajado se reutiliza.

Cada aparcamiento: [lat, lon, nombre, 1 de pago / 2 gratis / 3 calle de pago / 0 no se sabe, estación cercana, metros hasta ella, 1 si es disuasorio, nota, extra]
Los comprobados a mano (con nota) están en COMPROBADOS; los que el mapa da por buenos y no lo son, en VETADOS.
"""
import json, math, os, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..', '..')
CACHE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '.aparca')
API = 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
# Para ir a Madrid en coche + tren. Investigado el 23/12/2026: crtm.es (Aparca+T), renfe.com, mowiz.eu, majadahonda.org, pozuelodealarcon.org y prensa local.
# extra: {'c': 1} = gratis solo con condiciones; {'z': 1} = cierra por la noche (llegando desde las 18 no da tiempo a las 5 horas); {'max': minutos} = tiempo máximo; {'s': 1} = de tierra, {'s': 2} = no se sabe el suelo. El Barrial, Aravaca y Ciudad Universitaria no valen: están en Madrid capital (ZBE).
APT = 'Gratis solo si lo dejas entre 5 y {} horas y haces un viaje con tarjeta de transporte (la de plástico, también la Multi) o billete Renfe&Tú. Valídalo en la máquina antes de sacar el coche. Un billete sencillo puede no valer.'
COMPROBADOS = {'Madrid': [
    [40.54758, -3.65547, 'Estación de Valdelasfuentes (Alcobendas)', 2, 'Tren C-4 Valdelasfuentes', 100, 1, 'Gratis sin condiciones, 431 plazas. No lo confundas con los de la Ciudad Deportiva, al lado: allí los lunes hay mercadillo y no se puede aparcar.'],
    [40.44814, -3.80071, 'Antiguo Matadero (Pozuelo)', 2, 'Tren C-7 y C-10 Pozuelo', 100, 1, APT.format(15) + ' Cierra de 0 a 6. Si no cumples: 1,56 € la hora, 17 € al día.', {'c': 1, 'z': 1}],
    [40.49460, -3.86837, 'Estación de Las Rozas', 2, 'Tren C-7 y C-10 Las Rozas', 50, 1, APT.format(16) + ' Si no cumples, se paga por minutos.', {'c': 1}],
    [40.52221, -3.88375, 'Estación de Pinar de Las Rozas', 2, 'Tren C-7 y C-10 Pinar', 100, 1, '890 plazas. ' + APT.format(16) + ' Si no cumples, se paga por minutos.', {'c': 1}],
    [40.55322, -3.89712, 'Estación de Las Matas', 2, 'Tren C-10 Las Matas', 100, 1, APT.format(16) + ' Si no cumples, se paga por minutos.', {'c': 1}],
    [40.47414, -3.84671, 'Estación de Majadahonda', 2, 'Tren C-7 y C-10 Majadahonda', 100, 1, APT.format(16) + ' Si no cumples: 2,10 € la hora, 21 € al día. Hay quejas de que es oscuro y poco seguro.', {'c': 1, 'mal': 1}],
    [40.64633, -3.77695, 'Estación de Colmenar Viejo', 2, 'Tren C-4 Colmenar Viejo', 150, 1, '1.837 plazas. ' + APT.format(15) + ' Si no cumples, se paga.', {'c': 1}],
    [40.62694, -4.00830, 'Estación de Villalba (Saba)', 1, 'Tren C-8 y C-10 Villalba', 100, 1, 'De pago: no está en el plan gratuito. Altura 2 m.'],
]}
VETADOS = [(40.55999, -3.60968, 120),   # solar junto al Hospital Infanta Sofía (Sanse): cerrado
           (40.55068, -3.64966, 90), (40.55234, -3.64979, 140),   # Ciudad Deportiva Valdelasfuentes: mercadillo los lunes
           (40.54057, -3.65725, 90)]   # Multiparking Alcobendas: sin datos de que sea público
TIERRA = ('unpaved', 'dirt', 'ground', 'earth', 'sand', 'gravel', 'fine_gravel', 'compacted', 'grass', 'mud', 'pebblestone')
HEIGHT = 1.85   # la Voyager mide 1,75 m


def fetch(i, z):
    path = os.path.join(CACHE, f'{i}.json')
    if os.path.exists(path):
        return json.load(open(path))['elements']
    b = z['bb']
    m = .025 if b[2] - b[0] < .2 else .035
    bb = f'{b[0] - m:.4f},{b[1] - m * 1.3:.4f},{b[2] + m:.4f},{b[3] + m * 1.3:.4f}'
    q = (f'[out:json][timeout:50][bbox:{bb}];nwr[amenity=parking][access!~"^(private|no|customers|permit)$"]'
         '[parking!~"^(street_side|lane|on_kerb|half_on_kerb)$"];out tags bb center;'
         '(node[railway~"^(station|halt|tram_stop)$"];node[public_transport=station];);out tags center;'
         'way[highway][~"^parking:(both|left|right):fee(:conditional)?$"~"^yes"];out tags center;'
         'nwr[amenity=parking][fee=yes][parking~"^(street_side|lane)$"][access!~"^(private|no|customers|permit)$"];out tags center;')
    for _ in range(6):
        try:
            req = urllib.request.Request(API, urllib.parse.urlencode({'data': q}).encode(), {'User-Agent': 'Mozilla/5.0'})
            d = json.load(urllib.request.urlopen(req, timeout=60))
            if d['elements'] and not d.get('remark'):
                os.makedirs(CACHE, exist_ok=True)
                json.dump(d, open(path, 'w'))
                return d['elements']
        except Exception:
            time.sleep(8)
    print('  sin datos:', z['n'])
    return []


def dist(a, b):
    return math.hypot((a[0] - b[0]) * 111320, (a[1] - b[1]) * 111320 * math.cos(math.radians(a[0])))


def inside(z, p):
    c = False
    for r in z['poly']:
        for (ya, xa), (yb, xb) in zip(r, r[-1:] + r[:-1]):
            if (ya > p[0]) != (yb > p[0]) and p[1] < (xb - xa) * (p[0] - ya) / (yb - ya) + xa:
                c = not c
    return c


def border(z, p):
    k = math.cos(math.radians(p[0]))
    best = 1e9
    for r in z['poly']:
        for a, b in zip(r, r[1:] + r[:1]):
            ax, ay = (a[1] - p[1]) * 111320 * k, (a[0] - p[0]) * 111320
            dx, dy = (b[1] - a[1]) * 111320 * k, (b[0] - a[0]) * 111320
            n = dx * dx + dy * dy
            t = max(0, min(1, -(ax * dx + ay * dy) / n)) if n else 0
            best = min(best, math.hypot(ax + t * dx, ay + t * dy))
    return best


def score(m, s):
    """Orden de preferencia (la misma cuenta que stopsFor en nav.js): cerca; y si no se va a ir andando, con estación y conocido."""
    return m + (0 if m <= 1500 else (2 * s['trm'] + (1200 if s['tr'].startswith('Tranvía') else 0) if s['tr'] else 2500) + (0 if s['name'] else 2000) - (2000 if s['park'] else 0))


def calles(z, streets, stations, zones):
    """Calles de pago fuera de la zona (OpenStreetMap): una cada 200 m, con su tiempo máximo si lo pone."""
    out = []
    for p, t in streets:
        if re.search(r'(?i)\bT[1-4]\b|aerop|express', t.get('name', '')) or any(inside(q, p) or border(q, p) < (150 if q.get('aprox') else 40) for q in zones if dist(p, (q['bb'][0], q['bb'][1])) < 60000) or any(dist(p, s['p']) < 200 for s in out):
            continue
        ms = next((v for k, v in t.items() if re.fullmatch(r'(parking:(both|left|right):)?maxstay(:conditional)?', k)), '')
        m = re.match(r'(\d+(?:\.\d+)?) ?(h|min|m)', ms)
        near = min(((dist(p, q), q[2]) for q in stations), default=(1e9, ''))
        out.append({'p': p, 'park': False, 'name': t.get('name', ''), 'fee': 3, 'tr': near[1] if near[0] < 900 else '', 'trm': round(near[0]) if near[0] < 900 else 0, 'max': round(float(m.group(1)) * (60 if m.group(2) == 'h' else 1)) if m else 0})
    return out


def spots(z, els, zones):
    stations, out, streets = [], [], []
    for e in els:
        t, c = e.get('tags') or {}, e.get('center') or e
        if t.get('highway') or t.get('parking') in ('street_side', 'lane'):
            streets.append(((c['lat'], c['lon']), t))
            continue
        if t.get('amenity') != 'parking':
            if t.get('name'):
                kind = 'Metro' if t.get('station') == 'subway' or t.get('subway') == 'yes' else 'Tranvía' if t.get('railway') == 'tram_stop' or t.get('station') == 'light_rail' else 'Tren' if t.get('railway') in ('station', 'halt') else 'Estación'
                stations.append((c['lat'], c['lon'], f"{kind} {t['name']}"))
            continue
        p, b = (c['lat'], c['lon']), e.get('bounds')
        if any(dist(p, v[:2]) < v[2] for v in VETADOS) or any(dist(p, q[:2]) < 250 for q in COMPROBADOS.get(z['n'], [])):
            continue
        size = dist((b['minlat'], b['minlon']), (b['maxlat'], b['maxlon'])) if b else 0
        cap = int(re.match(r'\d*', t.get('capacity', '')).group() or 0)
        h = re.match(r'\d+(\.\d+)?', t.get('maxheight', '').replace(',', '.'))
        if (size < 40 and cap < 15 and not t.get('name')) or (h and float(h.group()) < HEIGHT) or t.get('motorcar') == 'no':
            continue
        if re.search(r'(?i)motos|bicis|autocar|camion|resident|emplead|personal|client|minusv|hotel|hostal|garaj|edific|oficin|\bwtc\b|capitan|colegi|universi|facult|cementer|hospital|tanator|mercadona|carrefour|lidl|aldi|alcampo|corte ingl|privat|privad|taxi|busos|para autobuses|escol|escuela|estudiant|\bb\.o\.|residenc|caprabo|comercial|ceip|sostinguda|sanitas|terminal [a-d]\b|agencia trib|alquiler de|estrato|jutjat|guardia civil|urg[èe]nci|personnel|garage|visiteur|restaurant|sushi|pizz|truck|hipercor|consum\b|condis|\bikea|maxi dia|tien21|memora|loueur|kiss|autobuses$|\bCAP\b|reina sof|ecole|école|cimeti|informal|club |razel|aparca&go|web\b|mercolleida|demave|cementiri|aeropo|aeropu|\bT[1-4]\b', t.get('name', '')):
            continue
        # fuera de todas las zonas y con margen: más si el contorno es aproximado
        if any(inside(q, p) or border(q, p) < (150 if q.get('aprox') else 40) for q in zones if dist(p, (q['bb'][0], q['bb'][1])) < 60000):
            continue
        # se ve que es público: lo dice el acceso, tiene tarifa puesta, es disuasorio o se llama «parking» / «aparcamiento»
        park = t.get('park_ride', 'no') != 'no' or re.search(r'(?i)disuas|dissuas|p ?\+ ?r|park.{0,3}ride', t.get('name', ''))
        good = park or t.get('access') in ('yes', 'public', 'permissive') or t.get('fee') in ('yes', 'no') or re.search(r'(?i)parki|aparca', t.get('name', ''))
        if not good:
            continue
        name = t.get('name', '').replace('Apacamiento', 'Aparcamiento')
        name = name if len(name) > 2 else ''   # «A», «C»… no dicen nada en el cartel
        out.append({'p': p, 'park': bool(park), 'name': name, 'fee': {'yes': 1, 'no': 2}.get(t.get('fee'), 0), 's': 1 if t.get('surface', '') in TIERRA else 0 if t.get('surface') or t.get('parking') in ('underground', 'multi-storey', 'rooftop') or t.get('fee') == 'yes' else 2, 'w': size + cap / 2 + (60 if t.get('name') else 0)})
    out.sort(key=lambda s: (not s['park'], -s['w']))
    keep = []
    for s in out:
        if all(dist(s['p'], q['p']) > 150 for q in keep):
            keep.append(s)
    for s in keep:
        near = min(((dist(s['p'], q), q[2]) for q in stations), default=(1e9, ''))
        s['tr'], s['trm'] = (near[1], round(near[0])) if near[0] < 900 else ('', 0)
    keep = [s for s in keep if not re.search(r'(?i)aeropuerto|aeropo|\bT4\b', s['tr'])]   # los de aeropuerto son carísimos por horas
    keep += calles(z, streets, stations, zones)
    # solo los que saldrían elegidos para algún destino de la zona
    b, chosen = z['bb'], {}
    n = 24 if b[2] - b[0] > .1 else 10
    for i in range(n):
        for j in range(n):
            d = (b[0] + (b[2] - b[0]) * (i + .5) / n, b[1] + (b[3] - b[1]) * (j + .5) / n)
            if inside(z, d):
                far = lambda s: score(dist(d, s['p']), s)
                # de cada clase (gratis, calle de pago, parking de pago, sin datos) los mejores: la app propone por ese orden
                for f, k in ((2, 4), (3, 2), (1, 2), (0, 2)):
                    for s in sorted((s for s in keep if s['fee'] == f), key=far)[:k]:
                        chosen[s['p']] = s
    return COMPROBADOS.get(z['n'], []) + [[round(s['p'][0], 5), round(s['p'][1], 5), s['name'], s['fee'], s['tr'], s['trm'], int(s['park'])] + (['', {k: s[k] for k in ('max', 's') if s.get(k)}] if s.get('max') or s.get('s') else []) for s in chosen.values()]


def main():
    src = open(os.path.join(ROOT, 'zbe-datos.js')).read()
    zones = [z for z in json.loads(src[src.index('{'):src.rindex('}') + 1])['z']]
    fines = [z for z in zones if z['st'] in ('multa', 'cuidado', 'pronto')]
    out = {}
    with ThreadPoolExecutor(3) as ex:   # primero se baja todo, de tres en tres
        list(ex.map(lambda x: fetch(*x), [(z['n'].replace('/', '-'), z) for z in fines]))
    for i, z in enumerate(zones):
        if z in fines:
            out[z['n']] = spots(z, fetch(z['n'].replace('/', '-'), z), fines)
            if len(out[z['n']]) < 2:
                print('  pocos:', z['n'], len(out[z['n']]))
    js = ('// Aparcamientos justo fuera de cada ZBE, generado por tools/zbe/aparca.py con datos de OpenStreetMap. No editar a mano.\n'
          'window.VOY_ZBE_P = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
    open(os.path.join(ROOT, 'zbe-aparca.js'), 'w').write(js)
    print(len(out), 'zonas,', sum(map(len, out.values())), 'aparcamientos,', len(js) // 1024, 'KB')


main()
