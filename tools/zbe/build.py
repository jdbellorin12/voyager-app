# Genera zbe-datos.js (window.VOY_ZBE) con el contorno de cada ZBE (OpenStreetMap) y su regla para la Voyager
# (reglas.py). Uso: python3 build.py [--fetch]
#   --fetch  vuelve a bajar los contornos de OpenStreetMap (Overpass, maps.mail.ru); si no, usa cache/osm.json.
import json, math, os, sys, time, urllib.parse, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from reglas import Z, REVISADO
CACHE = os.path.join(HERE, 'cache', 'osm.json')
API = 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'

def fetch():
    ids = [i for z in Z for i in z.get('osm', [])]
    w = ','.join(i[1:] for i in ids if i[0] == 'w'); r = ','.join(i[1:] for i in ids if i[0] == 'r')
    ql = f'[out:json][timeout:300];(way(id:{w});relation(id:{r}););out geom;'
    for k in range(6):
        try:
            j = json.loads(urllib.request.urlopen(urllib.request.Request(API, data=urllib.parse.urlencode({'data': ql}).encode()), timeout=300).read())
            os.makedirs(os.path.dirname(CACHE), exist_ok=True); json.dump(j, open(CACHE, 'w')); return j
        except Exception as e: print('reintento', e); time.sleep(20)
    raise SystemExit('OpenStreetMap no contesta')

def rings_of(e):
    if e['type'] == 'way': return [[(p['lat'], p['lon']) for p in e['geometry']]]
    # relación: se cosen los trozos «outer» (y sin papel) en anillos cerrados
    segs = [[(p['lat'], p['lon']) for p in m['geometry']] for m in e.get('members', []) if m['type'] == 'way' and m.get('geometry') and m.get('role') in ('outer', '')]
    rings = []
    while segs:
        cur = segs.pop(0)
        while cur[0] != cur[-1]:
            for i, s in enumerate(segs):
                if s[0] == cur[-1]: cur += s[1:]; break
                if s[-1] == cur[-1]: cur += s[::-1][1:]; break
                if s[-1] == cur[0]: cur = s + cur[1:]; break
                if s[0] == cur[0]: cur = s[::-1] + cur[1:]; break
            else: break
            segs.pop(i)
        if len(cur) > 3: rings.append(cur)
    return rings

def simplify(pts, tol=12.0):   # Douglas-Peucker en metros
    if len(pts) < 4: return pts
    k = 111320 * math.cos(math.radians(pts[0][0]))
    P = [((p[1]) * k, p[0] * 111320) for p in pts]
    keep = [False] * len(P); keep[0] = keep[-1] = True; st = [(0, len(P) - 1)]
    while st:
        a, b = st.pop(); (x1, y1), (x2, y2) = P[a], P[b]; dx, dy = x2 - x1, y2 - y1; L = math.hypot(dx, dy) or 1e-9
        best, bi = -1, -1
        for i in range(a + 1, b):
            d = abs(dy * (P[i][0] - x1) - dx * (P[i][1] - y1)) / L if L > 1e-6 else math.hypot(P[i][0] - x1, P[i][1] - y1)
            if d > best: best, bi = d, i
        if best > tol: keep[bi] = True; st += [(a, bi), (bi, b)]
    return [p for p, k2 in zip(pts, keep) if k2]

def circle(c, r, n=24):
    k = 111320 * math.cos(math.radians(c[0]))
    return [(c[0] + r * math.cos(2 * math.pi * i / n) / 111320, c[1] + r * math.sin(2 * math.pi * i / n) / k) for i in range(n + 1)]

osm = fetch() if '--fetch' in sys.argv or not os.path.exists(CACHE) else json.load(open(CACHE))
E = {e['type'][0] + str(e['id']): e for e in osm['elements']}
out, bad = [], 0
for z in Z:
    rings = []
    if 'c' in z: rings = [circle(z['c'], z['r'])]
    if 'pts' in z: rings = [z['pts'] + z['pts'][:1]]
    for i in z.get('osm', []):
        if i not in E: print('  falta en OpenStreetMap:', z['n'], i); bad += 1; continue
        rings += rings_of(E[i])
    if not rings: print('  sin contorno:', z['n']); bad += 1; continue
    def diag(r):
        la = [p[0] for p in r]; lo = [p[1] for p in r]
        return math.hypot((max(la) - min(la)) * 111320, (max(lo) - min(lo)) * 111320 * math.cos(math.radians(la[0])))
    # cada anillo con el detalle que pide su tamaño (las zonas grandes, menos detalle; los huecos de las autovías se respetan)
    rings = [[[round(a, 5), round(b, 5)] for a, b in simplify(r, min(40.0, max(8.0, diag(r) / 250)))] for r in rings]
    la = [p[0] for r in rings for p in r]; lo = [p[1] for r in rings for p in r]
    o = {'n': z['n'], 'st': z['st'], 'h': z.get('h'), 'nota': z['nota'], 'bb': [min(la), min(lo), max(la), max(lo)], 'poly': rings}
    if z.get('desde'): o['desde'] = z['desde']
    if z.get('ok'): o['ok'] = z['ok']
    if 'c' in z or 'pts' in z: o['aprox'] = 1
    out.append(o)
if bad: print(bad, 'zonas con problemas')
js = '// Zonas de bajas emisiones para la Voyager (sin pegatina), generado por tools/zbe/build.py. No editar a mano.\nwindow.VOY_ZBE = ' + json.dumps({'v': REVISADO, 'z': out}, ensure_ascii=False, separators=(',', ':')) + ';\n'
open(os.path.join(HERE, '..', '..', 'zbe-datos.js'), 'w').write(js)
print(len(out), 'zonas,', sum(len(r) for z in out for r in z['poly']), 'puntos,', len(js) // 1024, 'KB')
