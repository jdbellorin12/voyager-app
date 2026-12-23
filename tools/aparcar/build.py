#!/usr/bin/env python3
"""Zonas de aparcamiento por colores y parkings (genera aparcar-datos.js) a partir de reglas.py y OpenStreetMap (ODbL).

Uso: python3 tools/aparcar/build.py [carpeta de descargas]     Lo ya bajado se reutiliza; bórralo para actualizar.
Las calles que no aparecen en OpenStreetMap se avisan por pantalla: nunca se inventan.
"""
import json, math, os, re, sys, time, unicodedata, urllib.parse, urllib.request
from alturas import alturas
from reglas import AVISOS, CASCO, CIUDADES, FESTIVOS, PARKINGS, PROHIBIDAS, FUERA, VETADOS

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '.cache')
API = 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'


def norm(s):
    s = ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if unicodedata.category(c) != 'Mn')
    s = re.sub(r'\b(calle|de|del|la|las|los|el|y|d)\b', ' ', re.sub(r'[^a-z0-9 ]', ' ', s))
    return ' '.join(s.split())


# Lo que separa barrios (© OpenStreetMap): ríos, vías de tren, autopistas y murallas. vueltas.js no manda a buscar sitio al otro lado
def muros(k, c):
    path = os.path.join(CACHE, f'muros_{k}.json')
    if not os.path.exists(path):
        la, lo = c['c']
        d = .022
        q = f'[out:json][timeout:50][bbox:{la - d},{lo - d * 1.5},{la + d},{lo + d * 1.5}];(way[waterway=river][!tunnel];way[railway=rail][!tunnel][!service];way[highway=motorway][!tunnel];way[barrier=city_wall];);out tags geom;'
        for _ in range(12):
            try:
                r = urllib.request.Request(API, urllib.parse.urlencode({'data': q}).encode(), {'User-Agent': 'Mozilla/5.0'})
                j = json.load(urllib.request.urlopen(r, timeout=55))
                if not j.get('remark'):
                    json.dump(j, open(path, 'w'))
                    break
            except Exception:
                time.sleep(4)
        else:
            sys.exit(f'sin ríos ni vías de {k}: prueba más tarde')
    out = []
    for e in json.load(open(path))['elements']:
        p = [(round(a * 1e5), round(b * 1e5)) for a, b in simple(geom(e), 6)]
        if len(p) > 1:
            out.append([*p[0], *(v for a, b in zip(p, p[1:]) for v in (b[0] - a[0], b[1] - a[1]))])
    return out


def fetch(k, c):
    path = os.path.join(CACHE, f'osm_{k}.json')
    if os.path.exists(path):
        return json.load(open(path))['elements']
    la, lo = c['c']
    d = .022
    q = f'[out:json][timeout:50][bbox:{la - d},{lo - d * 1.5},{la + d},{lo + d * 1.5}];(nwr[amenity=parking];way[highway][name];);out tags geom;'
    if 'area' in c:   # solo dentro del municipio: el de al lado repite nombres de calles
        q = f'[out:json][timeout:50];area[name="{c["area"]}"][admin_level=8]->.a;(nwr(area.a)[amenity=parking];way(area.a)[highway][name];);out tags geom;'
    for _ in range(12):
        try:
            r = urllib.request.Request(API, urllib.parse.urlencode({'data': q}).encode(), {'User-Agent': 'Mozilla/5.0'})
            j = json.load(urllib.request.urlopen(r, timeout=55))
            if j['elements'] and not j.get('remark'):
                os.makedirs(CACHE, exist_ok=True)
                json.dump(j, open(path, 'w'))
                return j['elements']
        except Exception:
            time.sleep(4)
    sys.exit(f'sin datos de {k}: prueba más tarde')


def dist(a, b):
    return math.hypot((a[0] - b[0]) * 110540, (a[1] - b[1]) * 111320 * math.cos(math.radians(a[0])))


def simple(p, tol=2.5):
    """Quita puntos que no cambian la forma (Douglas-Peucker, en metros)."""
    if len(p) < 3:
        return p
    k = math.cos(math.radians(p[0][0]))
    a, b = p[0], p[-1]
    dx, dy = (b[1] - a[1]) * 111320 * k, (b[0] - a[0]) * 110540
    n = math.hypot(dx, dy) or 1e-9
    best, i = 0, 0
    for j in range(1, len(p) - 1):
        x, y = (p[j][1] - a[1]) * 111320 * k, (p[j][0] - a[0]) * 110540
        d = abs(x * dy - y * dx) / n if n > 1 else math.hypot(x, y)
        if d > best:
            best, i = d, j
    return simple(p[:i + 1], tol)[:-1] + simple(p[i:], tol) if best > tol else [a, b]


rnd = lambda p: [[round(a, 5), round(b, 5)] for a, b in p]
geom = lambda e: [(g['lat'], g['lon']) for g in e.get('geometry', []) if g]


def clip(p, b):
    out, cur = [], []
    for q in p:
        if b[0] <= q[0] <= b[2] and b[1] <= q[1] <= b[3]:
            cur.append(q)
        else:
            if len(cur) > 1:
                out.append(cur)
            cur = []
    return out + ([cur] if len(cur) > 1 else [])


def center(e):
    if 'lat' in e:
        return e['lat'], e['lon'], 0
    b = e['bounds']
    return (b['minlat'] + b['maxlat']) / 2, (b['minlon'] + b['maxlon']) / 2, dist((b['minlat'], b['minlon']), (b['maxlat'], b['maxlon']))


def cruce(a, b):
    """Dónde se tocan dos calles: el punto de `a` más cercano a `b` (None si no se acercan a 60 m)."""
    d, p = min(((dist(p, q), p) for u in a for p in fino(geom(u)) for v in b for q in geom(v)), default=(1e9, None))
    return p if d < 60 else None


def fino(p, paso=8):
    out = p[:1]
    for a, b in zip(p, p[1:]):
        n = max(1, int(dist(a, b) // paso))
        out += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(1, n + 1)]
    return out


def streets(k, c, els):
    idx = {z['id']: i for i, z in enumerate(c['z'])}
    ways = {}
    for e in els:
        t = e['tags']
        if t.get('highway') and t['highway'] not in ('pedestrian', 'footway', 'steps', 'path', 'cycleway', 'construction'):
            ways.setdefault(norm(t['name']), []).append(e)
    out, done = [], set()
    for z, names in (c.get('calles') or {}).items():
        for n in names:
            ws = ways.get(norm(c.get('otras', {}).get(n, n)))
            if not ws:
                print(f'  {k}: no está «{n}»')
                continue
            if n in c.get('entre', {}):   # solo el trozo entre dos calles
                for a, b in c['entre'][n]:
                    p, q = (cruce(ws, ways.get(norm(x), [])) for x in (a, b))
                    if not p or not q:
                        print(f'  {k}: «{n}» no cruza con {a if not p else b}')
                        continue
                    m = .00012
                    caja = [min(p[0], q[0]) - m, min(p[1], q[1]) - m, max(p[0], q[0]) + m, max(p[1], q[1]) + m]
                    for w in ws:
                        out += [[idx[z], w['tags']['name'], rnd(simple(g))] for g in clip(fino(geom(w)), caja)]
                continue
            box = c.get('tramos', {}).get(f'{z}:{n}') or c.get('tramos', {}).get(n)
            for w in ws:
                if w['id'] in done:
                    continue
                if f'{z}:{n}' not in c.get('tramos', {}):
                    done.add(w['id'])
                for p in (clip(geom(w), box) if box else [geom(w)]):
                    if dist(p[0], c['c']) < c['r']:
                        out.append([idx[z], w['tags']['name'], rnd(simple(p))])
    for z, l in (c.get('bolsas') or {}).items():
        for n, la, lo in l:
            e = min((e for e in els if e['tags'].get('amenity') == 'parking' and len(geom(e)) > 2), key=lambda e: dist(center(e), (la, lo)))
            a, b = max(((a, b) for a in geom(e) for b in geom(e)), key=lambda x: dist(*x))
            out.append([idx[z], n, rnd([a, b])])
    # en OpenStreetMap: calles con hora de pago (Salamanca) y plazas de pago junto a la acera (Segovia, Toledo, Zamora)
    for e in els:
        t = e['tags']
        if t.get('highway') and k == 'salamanca' and e['id'] not in done:
            stay = [v for a, v in t.items() if re.fullmatch(r'parking:\w+:maxstay:conditional', a)]
            if stay and any(re.fullmatch(r'parking:\w+:fee:conditional', a) and v.startswith('yes') for a, v in t.items()):
                out.append([idx['azul' if stay[0].startswith('2') else 'verde'], t['name'], rnd(simple(geom(e)))])
        elif c.get('osm') and t.get('amenity') == 'parking' and t.get('fee') == 'yes' and t.get('access') != 'customers' and (t.get('parking') in ('street_side', 'lane') or (k == 'segovia' and t.get('charge', '').startswith('0.60'))):
            g = geom(e)
            if len(g) > 1:   # el lado largo de la plaza, como una línea
                a, b = max(((a, b) for a in g for b in g), key=lambda x: dist(*x))
                out.append([idx[c['osm']], t.get('name', ''), rnd([a, b])])
    return out


def parkings(k, c, els, calles):
    bolsas = [(la, lo) for l in (c.get('bolsas') or {}).values() for _, la, lo in l]
    roads = [(t, geom(e)) for e in els if (t := e['tags'].get('name')) and e['tags'].get('highway')]
    mine = [dict(p) for p in PARKINGS.get(k, [])]
    free = []
    for e in els:
        t = e['tags']
        if t.get('amenity') != 'parking' or t.get('access') in ('private', 'no', 'customers', 'permit') or re.search(FUERA, t.get('name', '') + ' ' + t.get('operator', '')):
            continue
        la, lo, size = center(e)
        kind, name = t.get('parking', 'surface'), re.sub(r'^Apac', 'Aparc', t.get('name', ''))
        cap = int(re.match(r'\d*', t.get('capacity', '')).group() or 0)
        if any(dist((la, lo), q['p']) < 90 for q in mine) or any(dist((la, lo), b) < 60 for b in bolsas):
            continue
        if any(dist((la, lo), v[:2]) < v[2] for v in VETADOS):
            continue
        h = re.match(r'\d+(\.\d+)?', t.get('maxheight', ''))
        if t.get('fee') == 'yes' and kind in ('underground', 'multi-storey', 'surface') and not t.get('charge', '').startswith('0.60'):
            if not name and not t.get('charge'):
                continue
            q = dict(n=name or 'Parking de pago', p=(la, lo))
            m = re.match(r'([\d.]+) EUR/hour', t.get('charge', ''))
            if m:
                q.update(h1=float(m.group(1)), osm=1)
            if h:
                q['alto'] = round(float(h.group()) * 100)
            mine.append(q)
        elif t.get('fee') == 'no' and kind in ('surface', 'street_side') and (cap >= 30 or size >= 60 or t.get('park_ride') == 'yes'):
            if 'area' in c and any(dist((la, lo), q) < 60 for x in calles for q in fino(x[2])):   # pegado a una calle de pago: el mapa puede estar viejo
                continue
            s = t.get('surface', '')
            free.append((-(size + cap), dict(n=name, p=(la, lo), g=1, m=1, **({'tierra': 1} if s in TIERRA or (not s and kind == 'surface' and re.search(r'(?i)descampado|solar|explanada', name)) else {} if s or kind == 'street_side' else {'tierra': 2}))))
    keep = []
    for _, q in sorted(free, key=lambda x: x[0]):
        if all(dist(q['p'], r['p']) > 120 for r in keep) and len(keep) < 40:
            keep.append(q)
    for q in mine + keep:
        if q['n'] in ('', 'Parking de pago'):   # sin nombre en el mapa: el de la calle más cercana
            d, n = min((dist(q['p'], g), n) for n, gs in roads for g in gs)
            q['n'] = ('Gratis' if q.get('g') else 'Parking') + (f' junto a {n}' if d < 200 else '')
        q['p'] = [round(v, 5) for v in q['p']]
    return mine + keep


def avisos(k, els):
    ways = {}
    for e in els:
        if e['tags'].get('highway'):
            ways.setdefault(norm(e['tags'].get('name', '')), []).append(e)
    out = []
    for a in AVISOS.get(k, []):
        o = {x: a[x] for x in ('n', 'd', 'n1', 'f', 'desde', 'hasta', 'h', 'duda', 'nota', 'c') if x in a}
        for n in a.get('calles', []):
            ws = ways.get(norm(n), [])
            if not ws:
                print(f'  {k}, {a["n"]}: no está «{n}»')
            for w in ws:
                o.setdefault('l', []).extend(rnd(simple(g)) for g in (clip(fino(geom(w)), a['caja']) if 'caja' in a else [geom(w)]))
        out.append(o)
    return out


TIERRA = ('unpaved', 'dirt', 'ground', 'earth', 'sand', 'gravel', 'fine_gravel', 'compacted', 'grass', 'mud', 'pebblestone')


# Calles por las que tiene sentido dar vueltas buscando sitio (vueltas.js), con lo probable que es que se pueda aparcar (de 1 a 10).
# El mapa casi nunca dice si se puede aparcar: es una suposición por el tipo de calle y la app lo avisa.
TIPO = {'residential': 10, 'tertiary': 6, 'unclassified': 5, 'living_street': 4, 'secondary': 3}


def buscables(els, c, k, pago):
    casco, out = CASCO.get(k), []
    for e in els:
        t = e['tags']
        w = TIPO.get(t.get('highway'))
        if not w or t.get('junction') or t.get('tunnel') or t.get('bridge') or t.get('access') in ('private', 'no', 'permit', 'customers', 'destination') or t.get('motor_vehicle') in ('no', 'private', 'destination', 'permit'):
            continue
        if re.match(r'(?i)carretera|autov|ronda norte|ronda sur|camino', t['name']) or int(re.match(r'\d*', t.get('maxspeed', '')).group() or 0) > 50:
            continue
        lado = {x: next((t[q] for q in (f'parking:{x}', 'parking:both', f'parking:lane:{x}', 'parking:lane:both') if q in t), None) for x in ('left', 'right')}
        no = [v in ('no', 'no_parking', 'no_stopping', 'separate') for v in lado.values()]
        if all(no):
            continue
        w = 5 if any(no) else 13 if any(lado.values()) else w
        g = geom(e)
        if casco and any(casco[0] < a < casco[2] and casco[1] < b < casco[3] for a, b in g) and not any(lado.values()):
            w = min(w, 3)   # en un casco antiguo hay muy poco sitio (Jesús, 23/12)
        if dist(g[0], c['c']) > c['r'] or sum(dist(a, b) for a, b in zip(g, g[1:])) < 35:
            continue
        if casco and any(casco[0] < a < casco[2] and casco[1] < b < casco[3] for a, b in g) and t['name'] not in pago:
            continue   # dentro del casco antiguo hay calles con cámaras: solo las que tienen zona de pago
        p = [(round(a * 1e5), round(b * 1e5)) for a, b in simple(g, 4)]   # el primer punto y luego diferencias
        out.append([w, t['name'], [*p[0], *(v for a, b in zip(p, p[1:]) for v in (b[0] - a[0], b[1] - a[1]))], [g[0], g[-1]]])
    H = alturas([p for x in out for p in x[3]])   # la altura de cada punta: aparcar 20 m más abajo cansa más que andar 100 de más
    for i, x in enumerate(out):
        x[3] = [round(v) for v in H[2 * i:2 * i + 2]]
    return out


def main():
    out, calles = {}, {}
    for k, c in CIUDADES.items():
        els = fetch(k, c) if k in PARKINGS else []
        o = {a: c[a] for a in ('n', 'r', 'c', 'apps', 'src', 'nota', 'z', 'veto', 'aprox') if a in c}
        o.update(FESTIVOS.get(k, {}))
        o['s'] = streets(k, c, els)
        o['p'] = parkings(k, c, els, o['s'])
        if k in PROHIBIDAS:
            o['np'] = PROHIBIDAS[k]
        if k in AVISOS:
            o['x'] = avisos(k, els)
        out[k] = o
        if els:
            calles[k] = {'c': buscables(els, c, k, {s[1] for s in o['s']}), 'b': muros(k, c)}
        print(k, len(o['s']), 'tramos,', len(o['p']), 'parkings')
    js = ('// Zonas de aparcamiento y parkings, generado por tools/aparcar/build.py (calles y parkings: © OpenStreetMap, ODbL). No editar a mano.\n'
          'window.VOY_APARCAR = ' + json.dumps({'v': '2026-12-23', 'c': out}, ensure_ascii=False, separators=(',', ':')) + ';\n')
    open(os.path.join(HERE, '..', '..', 'aparcar-datos.js'), 'w').write(js)
    print(len(js) // 1024, 'KB')
    os.makedirs(os.path.join(HERE, '..', '..', 'vueltas'), exist_ok=True)   # un archivo por ciudad: la app solo baja el que hace falta
    for k, v in calles.items():
        cs = json.dumps(v, ensure_ascii=False, separators=(',', ':'))
        open(os.path.join(HERE, '..', '..', 'vueltas', k + '.json'), 'w').write(cs)
        print('  vueltas', k, len(v['c']), 'calles,', len(v['b']), 'límites,', len(cs) // 1024, 'KB')


main()
