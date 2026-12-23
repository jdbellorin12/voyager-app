#!/usr/bin/env python3
"""Escaleras y rampas mecánicas y ascensores de calle que salvan una cuesta, en toda España (genera escaleras.js).

Uso: python3 tools/aparcar/escaleras.py [carpeta de descargas]     Lo ya bajado se reutiliza; bórralo para actualizar.
Salen de OpenStreetMap (ODbL); la altura, de Copernicus GLO-30. Se quitan las de metros, estaciones, centros comerciales y hospitales,
y las que no salvan al menos 8 metros. Las que no están bien en el mapa van a mano en MANO, con su fuente.
"""
import json, math, os, re, sys, time, urllib.parse, urllib.request
from alturas import alturas

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '.cache')
API = 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
ESP = '[out:json][timeout:160];area["ISO3166-1"="ES"][admin_level=2]->.a;'
Q = {
    'esc': 'way(area.a)[highway=steps][conveying][conveying!=no];out tags geom;',
    'asc': '(node(area.a)[highway=elevator];way(area.a)[highway=elevator];);out tags center;',
    'fun': '(way(area.a)[railway=funicular];way(area.a)[highway=footway][conveying][conveying!=no];);out tags geom;',
    'est': 'node(area.a)[railway~"^(station|halt|subway_entrance)$"];out skel;',
    'mall': '(way(area.a)[shop~"^(mall|department_store|supermarket)$"];way(area.a)[amenity~"^(hospital|university)$"];way(area.a)[aeroway=terminal];);out ids bb;',
}
MIN_DZ, JUNTAS = 8, 45

# A mano: [lat, lon] de abajo y de arriba, metros que salva y horario por día [días, abre, cierra] (más de 24 = madrugada). None = no publicado
MANO = [
    # avilared.com 27/11/2026: une Deán Castor Robledo con la plaza del Ejército, más de 20 m en unos 100 m, reversibles
    dict(b=(40.65302, -4.69490), t=(40.65390, -4.69477), dz=20, k='e', n='escaleras mecánicas de la Cuesta Antigua'),
    # toledo.es, «Remontes mecánicos» (consultado el 23/12/2026)
    dict(b=(39.86149, -4.02755), t=(39.86093, -4.02860), dz=36, k='e', n='escaleras mecánicas de Recaredo', h=[['LMXJ', 7, 23], ['V', 7, 26], ['S', 8, 26], ['D', 8, 23]]),
    dict(b=(39.86157, -4.02003), t=(39.86096, -4.02103), dz=30, k='e', n='escaleras mecánicas de Safont', h=[['LMXJD', 7, 24], ['VS', 7, 26]]),
]


def baja(k):
    path = os.path.join(CACHE, k + '.json')
    if not os.path.exists(path):
        for _ in range(8):
            try:
                r = urllib.request.Request(API, urllib.parse.urlencode({'data': ESP + Q[k]}).encode(), {'User-Agent': 'Mozilla/5.0'})
                j = json.load(urllib.request.urlopen(r, timeout=170))
                if j['elements'] and not j.get('remark'):
                    os.makedirs(CACHE, exist_ok=True)
                    json.dump(j, open(path, 'w'))
                    break
            except Exception:
                time.sleep(5)
        else:
            sys.exit(f'sin datos de {k}: prueba más tarde')
    return json.load(open(path))['elements']


def dist(a, b):
    return math.hypot((a[0] - b[0]) * 110540, (a[1] - b[1]) * 111320 * math.cos(math.radians(a[0])))


def mueve(p, m, g):
    return p[0] + m * math.cos(g) / 110540, p[1] + m * math.sin(g) / (111320 * math.cos(math.radians(p[0])))


class Rejilla:
    """Para buscar puntos cercanos sin comparar todos con todos."""
    def __init__(self, pts):
        self.c = {}
        for i, p in enumerate(pts):
            self.c.setdefault((int(p[0] * 500), int(p[1] * 400)), []).append((p, i))

    def cerca(self, q, r):
        a, b = int(q[0] * 500), int(q[1] * 400)
        return [i for x in (a - 1, a, a + 1) for y in (b - 1, b, b + 1) for p, i in self.c.get((x, y), ()) if dist(p, q) < r]


def main():
    est = Rejilla([(e['lat'], e['lon']) for e in baja('est')])
    cajas = {}
    for e in baja('mall'):
        b = e['bounds']
        if b['maxlat'] - b['minlat'] < .02:
            for x in range(int(b['minlat'] * 100), int(b['maxlat'] * 100) + 1):
                for y in range(int(b['minlon'] * 100) - 1, int(b['maxlon'] * 100) + 1):
                    cajas.setdefault((x, y), []).append(b)
    dentro = lambda p: any(b['minlat'] <= p[0] <= b['maxlat'] and b['minlon'] <= p[1] <= b['maxlon'] for x in (-1, 0) for b in cajas.get((int(p[0] * 100), int(p[1] * 100) + x), ()))
    calle = lambda t: t.get('access') not in ('private', 'no', 'customers', 'permit', 'residents') and t.get('indoor') in (None, 'no') and not t.get('amenity') and not t.get('disused') and not t.get('abandoned')
    publico = lambda t: t.get('operator:type') in ('government', 'public') or re.search(r'(?i)ayuntamiento|udala|ajuntament|concello|municipal|bilbao|donostia', t.get('operator', '') + t.get('owner', ''))
    A = []   # tipo, puntos, nombre y si es una escalera al aire libre con el sentido de la subida apuntado (de abajo a arriba)
    for k in ('esc', 'fun'):
        for e in baja(k):
            t, g = e['tags'], [(p['lat'], p['lon']) for p in e['geometry']]
            if not calle(t) or dentro(g[0]) or (t.get('railway') and t.get('fee') != 'no') or dist(g[0], g[-1]) > 500:
                continue
            sube = k == 'esc' and t.get('incline') in ('up', 'down') and not any(x in t for x in ('layer', 'tunnel', 'level')) and dist(g[0], g[-1]) >= 25
            A.append(('e' if k == 'esc' else 'a' if t.get('railway') else 'r', [g[0], g[-1]][::-1 if sube and t['incline'] == 'down' else 1], t.get('name:es') or t.get('name', ''), sube))
    L = []
    for e in baja('asc'):
        t, p = e['tags'], (e['lat'], e['lon']) if 'lat' in e else (e['center']['lat'], e['center']['lon'])
        if calle(t) and t.get('railway') is None and not t.get('parking') and not dentro(p) and (publico(t) or not est.cerca(p, 80)):
            L.append((p, t.get('name:es') or t.get('name', '')))
    # un ascensor es un punto: para saber si salva una cuesta se mira la altura a su alrededor en 8 direcciones
    H = alturas([mueve(p, 40, i * math.pi / 4) for p, _ in L for i in range(8)])
    for i, (p, n) in enumerate(L):
        h = H[i * 8:i * 8 + 8]
        dz, j = max((h[j] - h[(j + 4) % 8], j) for j in range(8))
        if dz >= MIN_DZ:
            g = j * math.pi / 4
            A.append(('a', [mueve(p, -15, g), mueve(p, 15, g)], n, False))
    # tramos seguidos (o el de subir y el de bajar) son una sola cosa
    pts = [p for a in A for p in a[1]]
    R, padre = Rejilla(pts), list(range(len(A)))

    def raiz(i):
        while padre[i] != i:
            i = padre[i]
        return i
    for i, p in enumerate(pts):
        for j in R.cerca(p, JUNTAS):
            padre[raiz(i // 2)] = raiz(j // 2)
    G = {}
    for i in range(len(A)):
        G.setdefault(raiz(i), []).append(A[i])
    H = dict(zip(pts, alturas(pts)))
    out = []
    for g in G.values():
        P = [p for a in g for p in a[1]]
        b, t = min(P, key=H.get), max(P, key=H.get)
        dz, d = H[t] - H[b], dist(b, t)
        # en las cuestas cortas el modelo de alturas se queda corto: unas escaleras mecánicas suben al menos 35 m por cada 100
        if dz >= 5 and d >= 25 and all(a[0] == 'e' for a in g):
            dz = max(dz, .35 * d)
        elif dz < MIN_DZ and any(a[3] for a in g):
            b, t = max((a[1] for a in g if a[3]), key=lambda q: dist(*q))
            d = dist(b, t)
            dz = .35 * d
        if dz < MIN_DZ or d < 12 or d > 600 or dz / d > 1.2 or any(dist(m[x], p) < 150 for m in MANO for x in 'bt' for p in (b, t)):
            continue
        if any(a[0] == 'e' for a in g) and all(est.cerca(p, 40) for p in (b, t)):   # las del metro
            continue
        tipos = {a[0] for a in g}
        nombre = next((a[2] for a in sorted(g, key=lambda a: -len(a[2])) if a[2]), '')
        out.append(dict(b=b, t=t, dz=round(dz), k='e' if 'e' in tipos else 'r' if 'r' in tipos else 'a', n=nombre))
    out += MANO
    filas = [[*(round(v, 5) for v in (*o['b'], *o['t'])), o['dz'], o['k'], o['n'], *([o['h']] if o.get('h') else [])] for o in out]
    filas.sort()
    js = ('// Escaleras y rampas mecánicas y ascensores de calle que salvan una cuesta, generado por tools/aparcar/escaleras.py. No editar a mano.\n'
          '// © OpenStreetMap (ODbL); alturas: Copernicus GLO-30, © ESA. [abajo lat, lon, arriba lat, lon, metros, tipo (e escaleras, r rampa, a ascensor), nombre, horario]\n'
          'window.VOY_ESCALERAS = ' + json.dumps(filas, ensure_ascii=False, separators=(',', ':')) + ';\n')
    open(os.path.join(HERE, '..', '..', 'escaleras.js'), 'w').write(js)
    print(len(filas), 'sitios,', len(js) // 1024, 'KB')


if __name__ == '__main__':
    main()
