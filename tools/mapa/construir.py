#!/usr/bin/env python3
"""Convierte descargas de Overpass (OpenStreetMap) en los trozos de mapa que usa turn.js (carpeta mapa/).

Uso: python3 -I tools/mapa/construir.py <carpeta con *.json de Overpass> <carpeta de salida>

Cada descarga cubre 0,2° x 0,2° y se llama <lat>_<lon>.json (o <lat>_<lon>_0.1.json si es de 0,1° x 0,1°). Consulta: calles y carreteras (motorway … living_street y sus enlaces), aparcamientos y
gasolineras, con `out body` de las vías y sus nodos. Datos © colaboradores de OpenStreetMap, licencia ODbL.

Cada trozo cubre 0,1° x 0,1° y se llama <lat*10>_<lon*10>.json (por la esquina de abajo a la izquierda):
  T  juegos de etiquetas distintos
  W  vías: [id, n.º de juego de etiquetas, lat, lon, dlat, dlon, …] en millonésimas de grado, cada punto respecto al anterior
  P  puntos con etiqueta: [lat, lon, n.º de juego de etiquetas]
"""
import json, math, os, sys
from collections import defaultdict

STEP = 0.1
WAY = ('highway', 'name', 'ref', 'oneway', 'junction', 'maxspeed', 'maxspeed:forward', 'maxspeed:backward', 'lanes',
       'surface', 'smoothness', 'tunnel', 'amenity', 'parking')
POINT = {'traffic_signals', 'crossing', 'mini_roundabout', 'stop', 'give_way'}


def cell(v):
    return math.floor(v / STEP + 1e-9)


def main(src, out):
    nodes, tagged, ways, fuel, region = {}, {}, {}, {}, set()
    for name in sorted(os.listdir(src)):
        if not name.endswith('.json'):
            continue
        a, o, size = map(float, (name[:-5] + '_0.2').split('_')[:3])
        side = range(round(size / STEP))
        region |= {(cell(a) + i, cell(o) + j) for i in side for j in side}
        with open(os.path.join(src, name)) as f:
            els = json.load(f)['elements']
        for e in els:
            t = e.get('tags') or {}
            if t.get('amenity') == 'fuel':
                p = e.get('center') or e
                fuel[e['type'], e['id']] = (p['lat'], p['lon'], {k: t[k] for k in ('amenity', 'brand', 'name') if k in t})
            elif e['type'] == 'node':
                nodes[e['id']] = (round(e['lat'] * 1e6), round(e['lon'] * 1e6))
                if t.get('highway') in POINT:
                    tagged[e['id']] = {'highway': t['highway']}
            elif e['type'] == 'way' and e.get('nodes'):
                ways[e['id']] = (e['nodes'], {k: t[k] for k in WAY if k in t})
    blocks = defaultdict(lambda: {'T': [], 'W': [], 'P': [], 'ix': {}})

    def tag(b, t):
        key = json.dumps(t, sort_keys=True, ensure_ascii=False)
        if key not in b['ix']:
            b['ix'][key] = len(b['T'])
            b['T'].append(t)
        return b['ix'][key]

    for wid, (ids, t) in sorted(ways.items()):
        pts = [nodes[i] for i in ids if i in nodes]
        if len(pts) < 2:
            continue
        flat, prev = [], (0, 0)
        for p in pts:
            flat += [p[0] - prev[0], p[1] - prev[1]]
            prev = p
        la, lo = [p[0] / 1e6 for p in pts], [p[1] / 1e6 for p in pts]
        for i in range(cell(min(la)), cell(max(la)) + 1):
            for j in range(cell(min(lo)), cell(max(lo)) + 1):
                if (i, j) in region:
                    b = blocks[i, j]
                    b['W'].append([wid, tag(b, t)] + flat)
    points = [(nodes[i][0], nodes[i][1], t) for i, t in sorted(tagged.items()) if i in nodes]
    points += [(round(a * 1e6), round(o * 1e6), t) for a, o, t in fuel.values()]
    for a, o, t in points:
        k = cell(a / 1e6), cell(o / 1e6)
        if k in region:
            b = blocks[k]
            b['P'].append([a, o, tag(b, t)])
    os.makedirs(out, exist_ok=True)
    total = 0
    for (i, j) in sorted(region):
        b = blocks[i, j]
        text = json.dumps({'T': b['T'], 'W': b['W'], 'P': b['P']}, ensure_ascii=False, separators=(',', ':'))
        total += len(text.encode())
        with open(os.path.join(out, f'{i}_{j}.json'), 'w') as f:
            f.write(text)
    with open(os.path.join(out, 'hay.json'), 'w') as f:
        json.dump(sorted(f'{i}_{j}' for i, j in region), f, separators=(',', ':'))
    print(len(region), 'trozos,', round(total / 1e6, 1), 'MB')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
