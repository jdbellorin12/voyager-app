// Tipo de vía por la que vas (OpenStreetMap, gratis y sin clave) y escenarios para cada una.
import * as THREE from 'three';

export const ROAD_NAMES = { calle: 'Calle', avenida: 'Avenida', carretera: 'Carretera', autovia: 'Autovía', tierra: 'Camino de tierra', parking: 'Parking',
  tunel: 'Túnel', puente: 'Puente', gasolinera: 'Gasolinera' };

// ---------------------------------------------------------------- Detección
// Pregunta a OpenStreetMap qué vías hay a 25 m y si hay edificios o un aparcamiento cerca.
const OVERPASS = 'https://overpass-api.de/api/interpreter';
const UNPAVED = /^(unpaved|dirt|earth|ground|gravel|fine_gravel|compacted|grass|sand|mud|pebblestone|woodchips)$/;
const AVE = /^(avenida|avda\.?|av\.|paseo|gran v[ií]a|ronda|bulevar|boulevard|rambla)\b/i;

function distToWay(lat, lon, geom) {
  const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540;
  let best = Infinity;
  for (let i = 1; i < geom.length; i++) {
    const ax = (geom[i - 1].lon - lon) * kx, ay = (geom[i - 1].lat - lat) * ky, bx = (geom[i].lon - lon) * kx, by = (geom[i].lat - lat) * ky;
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

// Decide el escenario a partir de las etiquetas de OSM (función pura, para poder probarla)
export function classify(ways, buildings, parking, fuel = false) {
  if (!ways.length) return fuel ? 'gasolinera' : parking ? 'parking' : null;
  const w = ways[0].tags || {}, hw = w.highway || '';
  const urban = buildings >= 6;
  if (w.tunnel && w.tunnel !== 'no' && w.tunnel !== 'building_passage') return 'tunel';
  if (w.bridge && w.bridge !== 'no') return 'puente';
  if (fuel && /^(service|unclassified|residential)$/.test(hw)) return 'gasolinera';
  if (hw === 'service' && (w.service === 'parking_aisle' || parking)) return 'parking';
  if (/^(motorway|motorway_link)$/.test(hw)) return 'autovia';
  if (/^(trunk|trunk_link)$/.test(hw)) return urban && !/^(yes|true)$/.test(w.oneway || '') ? 'avenida' : 'autovia';
  if (hw === 'track' || UNPAVED.test(w.surface || '') || hw === 'path') return 'tierra';
  if (/^(primary|secondary|tertiary)(_link)?$/.test(hw)) {
    if (!urban) return 'carretera';
    return AVE.test(w.name || '') || +(w.lanes || 0) >= 3 ? 'avenida' : 'calle';
  }
  if (/^(residential|living_street|pedestrian|service)$/.test(hw)) return parking && hw === 'service' ? 'parking' : 'calle';
  if (hw === 'unclassified') return urban ? 'calle' : 'carretera';
  return urban ? 'calle' : 'carretera';
}

export async function detectRoad(lat, lon) {
  const q = `[out:json][timeout:8];(way(around:25,${lat},${lon})[highway][highway!~"footway|cycleway|steps|path|bridleway|corridor|platform|proposed|construction"];)->.r;`
    + `.r out tags geom;way(around:70,${lat},${lon})[building];out count;nwr(around:40,${lat},${lon})[amenity=parking];out count;nwr(around:35,${lat},${lon})[amenity=fuel];out count;`;
  const r = await fetch(OVERPASS, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  if (!r.ok) throw new Error('osm ' + r.status);
  const d = await r.json(), els = d.elements || [];
  const ways = els.filter(e => e.type === 'way' && e.geometry).map(e => ({ tags: e.tags, d: distToWay(lat, lon, e.geometry) })).sort((a, b) => a.d - b.d);
  const counts = els.filter(e => e.type === 'count').map(e => +(e.tags && e.tags.total) || 0);
  return { kind: classify(ways, counts[0] || 0, (counts[1] || 0) > 0, (counts[2] || 0) > 0), name: ways[0] && ways[0].tags && ways[0].tags.name || '' };
}

// ---------------------------------------------------------------- Escenarios
const cv = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const grain = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } };

// Textura del asfalto: marcas a lo ancho [posición 0..1, ancho px, 'solid' | 'dash']
function asphalt(marks, base = '#2b2f36') {
  return cv(256, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h); grain(g, w, h, 2500, 0.05);
    g.fillStyle = '#e8ebef';
    marks.forEach(([x, wd, kind]) => { const px = x * w - wd / 2; if (kind === 'dash') g.fillRect(px, 0, wd, 220); else g.fillRect(px, 0, wd, h); });
  });
}
const dirt = () => cv(256, 512, (g, w, h) => {
  g.fillStyle = '#8a7356'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 3000; i++) { const c = 90 + Math.random() * 60; g.fillStyle = `rgba(${c + 30},${c + 10},${c - 20},0.35)`; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
  g.fillStyle = 'rgba(70,55,40,0.45)'; g.fillRect(w * 0.18, 0, 34, h); g.fillRect(w * 0.68, 0, 34, h);   // rodadas
  g.fillStyle = 'rgba(110,140,70,0.5)'; g.fillRect(w * 0.44, 0, 24, h);                                  // hierba en medio
});
const parkingTex = () => cv(512, 512, (g, w, h) => {
  g.fillStyle = '#33373e'; g.fillRect(0, 0, w, h); grain(g, w, h, 4000, 0.05);
  g.fillStyle = '#e8ebef';
  for (const x0 of [0, w * 0.72]) { g.fillRect(x0 + (x0 ? 0 : w * 0.28 - 4), 0, 4, h); for (let y = 0; y < h; y += 128) g.fillRect(x0, y, w * 0.28, 4); }
});
const windowsTex = () => cv(64, 128, (g, w, h) => {
  g.fillStyle = '#b7aa98'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#4b5562'; for (let y = 8; y < h; y += 24) for (let x = 6; x < w; x += 20) g.fillRect(x, y, 10, 12);
});

// Cada escenario: ancho y centro del firme, textura, color del suelo alrededor y objetos que pasan al lado
const BIOMES = {
  carretera: { width: 7.4, cx: -1.75, tex: () => asphalt([[0.04, 5, 'solid'], [0.5, 4, 'dash'], [0.96, 5, 'solid']]), props: ['posts'] },
  autovia: { width: 11, cx: -2.2, tex: () => asphalt([[0.1, 5, 'solid'], [0.5, 5, 'dash'], [0.84, 5, 'solid']]), props: ['guard', 'posts', 'farRoad'] },
  avenida: { width: 14.4, cx: -5.4, ground: '#9a9ca0', tex: () => asphalt([[0.02, 4, 'solid'], [0.27, 4, 'dash'], [0.5, 10, 'solid'], [0.73, 4, 'dash'], [0.98, 4, 'solid']]),
    props: ['sidewalks', 'trees', 'lamps', 'buildings'] },
  calle: { width: 7.6, cx: -0.7, ground: '#9a9ca0', tex: () => asphalt([[0.38, 4, 'dash'], [0.8, 3, 'solid']], '#30343a'), props: ['sidewalks', 'parked', 'lamps', 'buildings'] },
  tierra: { width: 4.2, cx: 0, ground: '#6f8550', tex: dirt, props: ['bushes', 'fence'] },
  parking: { width: 26, cx: 0, ground: '#9a9ca0', tex: parkingTex, tile: 12, props: ['bays', 'lamps'] },
  tunel: { width: 8, cx: -1.75, ground: '#2a2c30', tex: () => asphalt([[0.04, 5, 'solid'], [0.5, 4, 'solid'], [0.96, 5, 'solid']], '#26292e'), props: ['tunnel'], dark: true },
  puente: { width: 7.4, cx: -1.75, ground: '#3f6f8f', groundY: -12, tex: () => asphalt([[0.04, 5, 'solid'], [0.5, 4, 'dash'], [0.96, 5, 'solid']]), props: ['bridge'] },
  gasolinera: { width: 9, cx: -1.5, ground: '#9a9ca0', tex: () => asphalt([], '#3a3e45'), props: ['fuel', 'lamps'] },
};

const box = (w, h, d, color) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color }));

// Crea la carretera y lo de alrededor. Devuelve { group, tex, tile, movers, mats }
export function buildBiome(kind, roadLen) {
  const b = BIOMES[kind] || BIOMES.carretera, group = new THREE.Group(), movers = [], mats = [];
  const tile = b.tile || 12, tex = b.tex(); tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, roadLen / tile);
  const roadMat = new THREE.MeshBasicMaterial({ map: tex }); mats.push(roadMat);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(b.width, roadLen), roadMat);
  road.rotation.x = -Math.PI / 2; road.position.set(b.cx, 0, -roadLen / 2 + 20); group.add(road);
  const L = b.width / 2, left = b.cx - L, right = b.cx + L;
  const strip = (x, w, color, h = 0.01) => { const m = new THREE.MeshBasicMaterial({ color }); mats.push(m);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, roadLen), m); p.rotation.x = -Math.PI / 2; p.position.set(x, h, -roadLen / 2 + 20); group.add(p); };
  // Objetos que se repiten cada "gap" metros y pasan hacia atrás con la velocidad
  const repeat = (n, gap, make) => { for (let i = 0; i < n; i++) { const o = make(i); o.position.z += 20 - i * gap; o.userData.period = n * gap; group.add(o); movers.push(o); } };
  const track = m => { mats.push(m.material); return m; };
  for (const p of b.props) {
    if (p === 'posts') {
      const pg = new THREE.BoxGeometry(0.12, 1, 0.12), pm = new THREE.MeshBasicMaterial({ color: 0xe9ecef }), rg = new THREE.BoxGeometry(0.13, 0.12, 0.13), rm = new THREE.MeshBasicMaterial({ color: 0xff7a1a });
      mats.push(pm, rm);
      const xs = kind === 'autovia' ? [right + 0.8] : [left - 0.6, right + 0.6];
      repeat(16, 15, () => { const g = new THREE.Group(); xs.forEach(x => { const a = new THREE.Mesh(pg, pm); a.position.set(x, 0.5, 0); const r = new THREE.Mesh(rg, rm); r.position.set(x, 0.85, 0); g.add(a, r); }); return g; });
    }
    if (p === 'guard') {   // mediana con bionda y la calzada contraria
      strip(left - 1.6, 3, '#55704a'); const gm = new THREE.MeshBasicMaterial({ color: 0xb8bec6 }); mats.push(gm);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, roadLen), gm); rail.position.set(left - 1.6, 0.6, -roadLen / 2 + 20); group.add(rail);
      const pm = new THREE.MeshBasicMaterial({ color: 0x8a9099 }); mats.push(pm);
      repeat(40, 4, () => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.7, 0.1), pm); m.position.set(left - 1.6, 0.35, 0); return m; });
    }
    if (p === 'farRoad') strip(left - 3.1 - 5.5, 11, '#2b2f36', 0.005);
    if (p === 'sidewalks') { strip(left - 1.6, 3.2, '#b9bcc0', 0.06); strip(right + 1.6, 3.2, '#b9bcc0', 0.06);
      const km = new THREE.MeshBasicMaterial({ color: 0xd9dcdf }); mats.push(km);
      for (const x of [left, right]) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, roadLen), km); k.position.set(x, 0.07, -roadLen / 2 + 20); group.add(k); } }
    if (p === 'trees') {   // árboles en la mediana
      const tm = new THREE.MeshBasicMaterial({ color: 0x5a4632 }), lm = new THREE.MeshBasicMaterial({ color: 0x4f7a3a }); mats.push(tm, lm);
      repeat(14, 12, () => { const g = new THREE.Group(); const t = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 2.4, 6), tm); t.position.set(b.cx, 1.2, 0);
        const l = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 6), lm); l.position.set(b.cx, 3.2, 0); g.add(t, l); return g; });
    }
    if (p === 'lamps') {
      const m = new THREE.MeshBasicMaterial({ color: 0x5d636b }), hm = new THREE.MeshBasicMaterial({ color: 0xfff3d0 }); mats.push(m); hm.userData.lamp = true;
      const xs = kind === 'parking' ? [-6.5, 6.5] : [left - 0.5, right + 0.5];
      repeat(8, 30, () => { const g = new THREE.Group(); xs.forEach(x => { const pole = new THREE.Mesh(new THREE.BoxGeometry(0.12, 6, 0.12), m); pole.position.set(x, 3, 0);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.15, 0.3), hm); head.position.set(x + (x < b.cx ? 0.4 : -0.4), 6, 0); g.add(pole, head); }); return g; });
    }
    if (p === 'buildings') {   // fachadas a los dos lados
      const wt = windowsTex(); wt.wrapS = wt.wrapT = THREE.RepeatWrapping;
      const near = kind === 'calle' ? 3.4 : 3.6;
      [left - near, right + near].forEach((x0, side) => {
        repeat(12, 16, i => { const h = 8 + ((i * 7 + side * 5) % 5) * 3, d = 14;
          const t = wt.clone(); t.repeat.set(d / 4, h / 3); t.needsUpdate = true;
          const shade = [0xe8ddd0, 0xd9cbbb, 0xf0e6da, 0xcfc4b6][(i + side) % 4];
          const m = new THREE.MeshBasicMaterial({ map: t, color: shade }); m.userData.windows = true; mats.push(m);
          const o = new THREE.Mesh(new THREE.BoxGeometry(6, h, d), m); o.position.set(x0 + (side ? 3 : -3), h / 2, 0); return o; });
      });
    }
    if (p === 'parked') {   // coches aparcados en la acera de la derecha
      const cols = [0x7a8794, 0x9b2d2d, 0xd8dadd, 0x2d3a55, 0x3c3f44];
      repeat(10, 7, i => { const g = new THREE.Group(); if (i % 3 === 2) return g;
        const c = track(box(1.75, 0.75, 4.1, cols[i % cols.length])); c.position.set(right - 1.05, 0.55, 0);
        const cab = track(box(1.55, 0.6, 2.2, 0x1e2329)); cab.position.set(right - 1.05, 1.2, 0.2); g.add(c, cab); return g; });
    }
    if (p === 'bushes') {
      const lm = new THREE.MeshBasicMaterial({ color: 0x4d6b35 }), tm = new THREE.MeshBasicMaterial({ color: 0x5a4632 }); mats.push(lm, tm);
      repeat(18, 9, i => { const g = new THREE.Group(); const s = i % 2 ? 1 : -1, x = s * (3.5 + (i * 37 % 7));
        if (i % 4 === 0) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 2.8, 6), tm); t.position.set(x, 1.4, 0); const l = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), lm); l.position.set(x, 3.6, 0); g.add(t, l); }
        else { const l = new THREE.Mesh(new THREE.SphereGeometry(0.7 + (i % 3) * 0.2, 7, 5), lm); l.position.set(x, 0.4, 0); g.add(l); }
        return g; });
    }
    if (p === 'fence') {
      const fm = new THREE.MeshBasicMaterial({ color: 0x7b6650 }); mats.push(fm);
      repeat(30, 5, () => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 0.1), fm); m.position.set(right + 1.2, 0.55, 0); return m; });
    }
    if (p === 'tunnel') {   // paredes, techo y una fila de luces que pasan por arriba
      const wm = new THREE.MeshBasicMaterial({ color: 0xa8a49a, side: THREE.DoubleSide }), cm = new THREE.MeshBasicMaterial({ color: 0x3a3c40, side: THREE.DoubleSide }); mats.push(wm, cm);
      for (const x of [left - 0.6, right + 0.6]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(roadLen, 6), wm); w.rotation.y = Math.PI / 2; w.position.set(x, 3, -roadLen / 2 + 20); group.add(w); }
      const c = new THREE.Mesh(new THREE.PlaneGeometry(b.width + 1.2, roadLen), cm); c.rotation.x = Math.PI / 2; c.position.set(b.cx, 6, -roadLen / 2 + 20); group.add(c);
      strip(left - 0.3, 0.6, '#6d6f73', 0.12); strip(right + 0.3, 0.6, '#6d6f73', 0.12);
      const lm = new THREE.MeshBasicMaterial({ color: 0xffc46b }); lm.userData.lamp = true;
      repeat(24, 8, () => { const g = new THREE.Group(); const l = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 2.4), lm); l.position.set(b.cx + 1.6, 5.95, 0);
        const l2 = l.clone(); l2.position.x = b.cx - 1.6; g.add(l, l2); return g; });
    }
    if (p === 'bridge') {   // pretiles de hormigón y barandilla, con el agua abajo
      const cm = new THREE.MeshBasicMaterial({ color: 0xc9c6bd }), rm = new THREE.MeshBasicMaterial({ color: 0x8b929b }); mats.push(cm, rm);
      for (const x of [left - 0.25, right + 0.25]) {
        const k = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8, roadLen), cm); k.position.set(x, 0.4, -roadLen / 2 + 20); group.add(k);
        const r = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, roadLen), rm); r.position.set(x, 1.15, -roadLen / 2 + 20); group.add(r);
        const deck = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, roadLen), cm); deck.position.set(x + (x < b.cx ? 0.1 : -0.1), -0.7, -roadLen / 2 + 20); group.add(deck);
      }
      repeat(30, 3, () => { const g = new THREE.Group(); [left - 0.25, right + 0.25].forEach(x => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.05), rm); m.position.set(x, 0.95, 0); g.add(m); }); return g; });
      repeat(4, 60, () => { const pil = track(box(3, 12, 3, 0xb3b0a8)); pil.position.set(b.cx, -6.5, 0); return pil; });
    }
    if (p === 'fuel') {   // marquesina con surtidores
      const roof = new THREE.MeshBasicMaterial({ color: 0xf2f3f5 }), band = new THREE.MeshBasicMaterial({ color: 0xd2312d }), pm = new THREE.MeshBasicMaterial({ color: 0xbfc4ca }), sm = new THREE.MeshBasicMaterial({ color: 0x2b6cb0 });
      mats.push(roof, band, pm, sm);
      repeat(2, 80, () => { const g = new THREE.Group();
        const r = new THREE.Mesh(new THREE.BoxGeometry(14, 0.5, 16), roof); r.position.set(b.cx, 5.2, 0); const s2 = new THREE.Mesh(new THREE.BoxGeometry(14.1, 0.25, 16.1), band); s2.position.set(b.cx, 4.95, 0);
        g.add(r, s2);
        for (const x of [b.cx - 5, b.cx + 4.5]) for (const z of [-5, 5]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5, 0.4), pm); c.position.set(x, 2.5, z); g.add(c); }
        for (const z of [-4, 0, 4]) { const pu = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.7, 1.1), sm); pu.position.set(b.cx + 4.2, 0.85, z); g.add(pu); }
        return g; });
    }
    if (p === 'bays') {   // coches aparcados en batería a los dos lados
      const cols = [0x7a8794, 0x9b2d2d, 0xd8dadd, 0x2d3a55, 0x3c3f44, 0xb9a27a];
      repeat(16, 3, i => { const g = new THREE.Group();
        [-9.6, 9.6].forEach((x, s) => { if ((i * 5 + s * 3) % 7 < 2) return;
          const c = track(box(4.2, 0.75, 1.8, cols[(i + s * 2) % cols.length])); c.position.set(x, 0.55, 0);
          const cab = track(box(2.2, 0.6, 1.6, 0x1e2329)); cab.position.set(x + (s ? 0.3 : -0.3), 1.2, 0); g.add(c, cab); });
        return g; });
    }
  }
  mats.forEach(m => { m.userData.base = m.color.clone(); });
  return { group, tex, tile, movers, mats, ground: b.ground || null, groundY: b.groundY ?? -0.02, dark: !!b.dark };
}
