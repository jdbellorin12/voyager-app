// Tipo de vía por la que vas (OpenStreetMap, gratis y sin clave) y escenarios para cada una.
import * as THREE from 'three';

export const ROAD_NAMES = { calle: 'Calle', avenida: 'Avenida', carretera: 'Carretera', autovia: 'Autovía', tierra: 'Camino de tierra', parking: 'Parking',
  tunel: 'Túnel', puente: 'Puente', gasolinera: 'Gasolinera', rotonda: 'Rotonda', garaje: 'Garaje', descanso: 'Área de descanso',
  casco: 'Casco histórico', puerto: 'Puerto de montaña' };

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
  if (w.junction === 'roundabout' || w.junction === 'circular') return 'rotonda';
  if (w.bridge && w.bridge !== 'no') return 'puente';
  if (fuel && /^(service|unclassified|residential)$/.test(hw)) return 'gasolinera';
  if (hw === 'service' && (w.service === 'parking_aisle' || parking)) return 'parking';
  if (/^(motorway|motorway_link)$/.test(hw)) return 'autovia';
  if (/^(trunk|trunk_link)$/.test(hw)) return urban ? 'avenida' : 'autovia';   // dentro de la ciudad, una vía rápida se ve como avenida
  if (hw === 'track' || UNPAVED.test(w.surface || '') || hw === 'path') return 'tierra';
  if (/^(primary|secondary|tertiary)(_link)?$/.test(hw)) {
    if (!urban) return 'carretera';
    // Avenida: por el nombre, por tener 3 carriles o más, o por ser una calzada de 2 carriles en un solo sentido (vía desdoblada)
    return AVE.test(w.name || '') || +(w.lanes || 0) >= 3 || (+(w.lanes || 0) >= 2 && /^(yes|true)$/.test(w.oneway || '') && /^(primary|secondary)/.test(hw)) ? 'avenida' : 'calle';
  }
  if (/^(residential|living_street|pedestrian|service)$/.test(hw)) return parking && hw === 'service' ? 'parking' : 'calle';
  if (hw === 'unclassified') return urban ? 'calle' : 'carretera';
  return urban ? 'calle' : 'carretera';
}

// Ciudad, pueblo o campo: edificios a 150 m y el núcleo de población más cercano (con su "radio" típico)
const PLACE_R = { city: 7000, town: 3000, village: 1300, hamlet: 500 };
export function settingOf(b150, places) {
  const inside = places.filter(p => p.d < (PLACE_R[p.type] || 0)).map(p => p.type);
  if (b150 > 90 || (inside.includes('city') && b150 > 2) || (inside.includes('town') && b150 > 60)) return 'ciudad';
  if (b150 > 6 || inside.length) return 'pueblo';
  return 'campo';
}
// v84: qué rotonda se dibuja. El tamaño real (metros de lado a lado por el centro de la calzada; 0 si es una de las
// pintadas en el suelo) decide la isleta y el entorno decide lo que la rodea: 1 de cada 4 rotondas de Ávila es pequeña.
export const RO_SMALL = 22;
export function roundaboutScene(setting, d) {
  const small = d != null && d < RO_SMALL;
  if (setting === 'ciudad') return small ? 'rotonda_barrio' : 'rotonda_ciudad';
  if (setting === 'pueblo') return d != null && d >= 30 ? 'rotonda_ciudad' : 'rotonda_mini';
  return setting === 'poligono' ? 'rotonda_poligono' : 'rotonda';
}
// Lo que hay a los lados en el campo, según los usos del suelo cercanos
export function landOf(tags) {
  const has = f => tags.some(f);
  if (has(t => t.natural === 'coastline')) return 'costa';
  if (has(t => t.natural === 'water' || t.waterway === 'river' || t.landuse === 'reservoir' || t.water)) return 'agua';
  if (has(t => t.landuse === 'vineyard')) return 'vinedo';
  if (has(t => t.landuse === 'orchard' && /olive/.test(t.trees || t.crop || 'olive'))) return 'olivar';
  if (has(t => t.landuse === 'forest' || t.natural === 'wood')) return 'pinar';
  if (has(t => t.landuse === 'meadow' || t.natural === 'scrub' || t.natural === 'heath' || t.landuse === 'grass')) return 'dehesa';
  if (has(t => t.landuse === 'farmland')) return 'cereal';
  return null;
}

export async function detectRoad(lat, lon, extra = {}) {
  const a = (r, sel) => `${sel}(around:${r},${lat},${lon})`;
  const q = `[out:json][timeout:10];(${a(25, 'way')}[highway][highway!~"footway|cycleway|steps|path|bridleway|corridor|platform|proposed|construction"];)->.r;`
    + `.r out tags geom;${a(70, 'way')}[building];out count;${a(40, 'nwr')}[amenity=parking];out count;${a(35, 'nwr')}[amenity=fuel];out count;`
    + `${a(150, 'way')}[building];out count;${a(7000, 'node')}[place~"^(city|town|village|hamlet)$"];out;`
    + `(${a(180, 'way')}[landuse];${a(180, 'way')}[natural~"^(water|wood|scrub|heath|coastline)$"];${a(200, 'way')}[waterway=river];);out tags 25;`
    + `${a(40, 'nwr')}[amenity=parking][parking~"underground|multi-storey"];out count;`
    + `(${a(70, 'node')}[highway~"^(traffic_signals|crossing)$"];${a(90, 'node')}[railway=level_crossing];${a(160, 'nwr')}[barrier=toll_booth];`
    + `${a(150, 'nwr')}[amenity=school];${a(90, 'way')}[highway=construction];${a(120, 'nwr')}[highway~"^(rest_area|services)$"];`
    + `${a(4000, 'node')}[mountain_pass=yes];);out tags center 30;`
    + `way${a(80, '')}[amenity=parking];out tags geom 6;`;
  let d;
  if (window.VoyagerOSM) d = await window.VoyagerOSM.post(q, 12000);   // v45: con servidor de reserva
  else { const r = await fetch(OVERPASS, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    if (!r.ok) throw new Error('osm ' + r.status); d = await r.json(); }
  return interpret(d.elements || [], lat, lon, extra);
}

function insidePoly(lat, lon, g) {
  let inside = false;
  for (let i = 0, j = g.length - 1; i < g.length; j = i++) {
    const a = g[i], b = g[j];
    if ((a.lat > lat) !== (b.lat > lat) && lon < (b.lon - a.lon) * (lat - a.lat) / (b.lat - a.lat) + a.lon) inside = !inside;
  }
  return inside;
}
// Interpreta la respuesta del mapa (separado para poder probarlo con datos guardados)
export function interpret(els, lat, lon, extra = {}) {
  const ways = els.filter(e => e.type === 'way' && e.geometry && e.tags && e.tags.highway).map(e => ({ tags: e.tags, d: distToWay(lat, lon, e.geometry) })).sort((a, b) => a.d - b.d);
  const counts = els.filter(e => e.type === 'count').map(e => +(e.tags && e.tags.total) || 0);
  const kx = 111320 * Math.cos(lat * Math.PI / 180);
  const places = els.filter(e => e.type === 'node' && e.tags && e.tags.place).map(e => ({ type: e.tags.place, name: e.tags.name, d: Math.hypot((e.lon - lon) * kx, (e.lat - lat) * 110540) }));
  const tagsAll = els.filter(e => e.tags && !e.geometry && e.type !== 'count').map(e => e.tags);
  // ¿Estás dentro del dibujo de un aparcamiento? (muchos parkings de súper no tienen sus pasillos en el mapa)
  const lots = els.filter(e => e.type === 'way' && e.geometry && e.tags && e.tags.amenity === 'parking');
  const inLot = lots.find(e => insidePoly(lat, lon, e.geometry));
  const land = landOf(tagsAll.filter(t => t.landuse || t.natural || t.waterway));
  let setting = settingOf(counts[3] || 0, places);
  // Polígono: suelo industrial cerca y nada residencial ni comercial alrededor
  const lu = tagsAll.map(t => t.landuse).filter(Boolean);
  const homeSt = ways[0] && /^(residential|living_street)$/.test(ways[0].tags.highway || '');   // en una calle de viviendas no es un polígono
  if (lu.includes('industrial') && !lu.some(x => /^(residential|retail|commercial)$/.test(x)) && (counts[3] || 0) < 40 && !homeSt) setting = 'poligono';
  const town = places.filter(p => p.d < (PLACE_R[p.type] || 0)).sort((x, y) => x.d - y.d)[0];
  // Cosas puntuales cerca
  const f = new Set();
  tagsAll.forEach(t => {
    if (t.highway === 'traffic_signals') f.add('semaforo');
    else if (t.highway === 'crossing' && !/^(no|unmarked)$/.test(t.crossing || '')) f.add('paso');
    if (t.railway === 'level_crossing') f.add('tren');
    if (t.barrier === 'toll_booth') f.add('peaje');
    if (t.amenity === 'school') f.add('colegio');
    if (t.highway === 'construction') f.add('obras');
  });
  if (f.has('semaforo')) f.delete('paso');
  let kind = classify(ways, Math.max(counts[0] || 0, setting === 'campo' ? 0 : 6), (counts[1] || 0) > 0, (counts[2] || 0) > 0);
  const w0 = (ways[0] && ways[0].tags) || {};
  const svc = !w0.highway || /^(service|rest_area|services|unclassified)$/.test(w0.highway);
  // Dentro de un parking, despacio y sin una calle de verdad pegada: escenario de parking
  const slow = extra.ms == null || extra.ms < 25 / 3.6;
  const realRoadClose = ways[0] && ways[0].d < 6 && !/^(service|unclassified)$/.test(w0.highway || '');
  if (inLot && slow && !realRoadClose) kind = /underground|multi-storey/.test(inLot.tags.parking || '') ? 'garaje' : 'parking';
  else if (!inLot && (counts[1] || 0) > 0 && slow && (!ways[0] || ways[0].d > 12) && kind !== 'gasolinera') kind = 'parking';
  if ((counts[4] || 0) > 0 && svc) kind = 'garaje';
  else if (svc && tagsAll.some(t => /^(rest_area|services)$/.test(t.highway || ''))) kind = 'descanso';
  else if (kind === 'calle' && /^(sett|cobblestone|unhewn_cobblestone|paving_stones)$/.test(w0.surface || '')) kind = 'casco';
  else if ((kind === 'carretera' || kind === 'tierra') && setting === 'campo' && (Math.abs(extra.slope || 0) > 0.05 || tagsAll.some(t => t.mountain_pass === 'yes'))) kind = 'puerto';
  return { kind, tags: w0, name: w0.name || w0.ref || '', setting, land, town: town ? town.name : '', features: [...f] };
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

const cobbles = () => cv(256, 256, (g, w, h) => {   // adoquines
  g.fillStyle = '#5d5850'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 16) for (let x = (y / 16) % 2 ? -10 : 0; x < w; x += 22) {
    const c = 120 + Math.random() * 40; g.fillStyle = `rgb(${c},${c - 6},${c - 16})`; g.fillRect(x + 1, y + 1, 20, 14); }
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
  garaje: { width: 16, cx: 0, ground: '#2a2c30', tex: parkingTex, tile: 12, props: ['garage'], dark: true },
  descanso: { width: 7, cx: -1, ground: '#6d8a5a', tex: () => asphalt([[0.04, 4, 'solid'], [0.96, 4, 'solid']], '#33373e'), props: ['picnic'] },
  casco: { width: 5.6, cx: -0.6, ground: '#a39a8c', tex: () => cobbles(), tile: 6, props: ['oldtown'] },
  puerto: { width: 7, cx: -1.7, tex: () => asphalt([[0.04, 5, 'solid'], [0.5, 4, 'solid'], [0.96, 5, 'solid']]), props: ['mountain', 'posts'] },
  rotonda: { width: 8, cx: 0, ground: '#9a9ca0', tex: () => asphalt([[0.5, 4, 'dash']]), props: [] },
};

const box = (w, h, d, color) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color }));

// Crea la carretera y lo de alrededor. Devuelve { group, tex, tile, movers, mats }
export const SETTING_NAMES = { ciudad: 'ciudad', pueblo: 'pueblo', campo: 'campo' };
const LAND = { cereal: '#c4ae66', olivar: '#a8925f', vinedo: '#8f7d57', pinar: '#56683f', dehesa: '#b3a465', agua: '#6d8a5a', costa: '#c9b98f' };
const OPEN = { carretera: 1, autovia: 1, tierra: 1, puerto: 1, descanso: 1 };

export function buildBiome(kind, roadLen, env = {}) {
  const setting = env.setting || (OPEN[kind] ? 'campo' : 'ciudad'), land = env.land || null;
  const b = BIOMES[kind] || BIOMES.carretera, group = new THREE.Group(), movers = [], mats = [];
  const props = OPEN[kind] ? [...b.props, 'scenery'] : b.props;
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
  // pseudoaleatorio estable (mismo escenario, mismas casas)
  const rnd = i => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
  // Casa de pueblo: paredes encaladas o de piedra, tejado de teja, ventanas pequeñas
  const wallCols = [0xf3efe6, 0xe9e1d0, 0xd8c7a6, 0xf6f3ec, 0xc9b28a], roofM = new THREE.MeshBasicMaterial({ color: 0xa4553a }), winM = new THREE.MeshBasicMaterial({ color: 0x3d4650 });
  mats.push(roofM, winM);
  const stoneCols = [0xb9a888, 0xa89a80, 0xc8b894, 0x9e9077];
  function houseAt(x, i, side, old = false) {
    const g = new THREE.Group(); if (!old && rnd(i + 11) < 0.15) return g;      // algún hueco entre casas
    const h = (old ? 5.6 : 4.5) + Math.floor(rnd(i) * 3) * 2.8, w = 6, d = old ? 9 : 8 + rnd(i + 2) * 3;
    const wm = new THREE.MeshBasicMaterial({ color: (old ? stoneCols : wallCols)[i % (old ? 4 : 5)] }); mats.push(wm);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wm); body.position.set(x, h / 2, 0);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, w * 0.8, 1.8, 4, 1), roofM); roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, d / w); roof.position.set(x, h + 0.9, 0);
    g.add(body, roof);
    const fx = x + (side ? -w / 2 - 0.02 : w / 2 + 0.02);
    for (let f = 0; f < Math.round(h / 2.8); f++) for (const z of [-d / 4, d / 4]) { const wi = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.1, 0.9), winM); wi.position.set(fx, 1.6 + f * 2.8, z); g.add(wi); }
    return g;
  }
  const leafM = new THREE.MeshBasicMaterial({ color: 0x4f7a3a }), pineM = new THREE.MeshBasicMaterial({ color: 0x2f4f2c }), oakM = new THREE.MeshBasicMaterial({ color: 0x5d6e3a }),
    oliveM = new THREE.MeshBasicMaterial({ color: 0x8a9a6a }), trunkM = new THREE.MeshBasicMaterial({ color: 0x5a4632 }), vineM = new THREE.MeshBasicMaterial({ color: 0x5c7a35 });
  mats.push(leafM, pineM, oakM, oliveM, trunkM, vineM);
  function tree(type, x) {
    const g = new THREE.Group(), t = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, type === 'pine' ? 4 : 2.2, 5), trunkM);
    t.position.set(x, type === 'pine' ? 2 : 1.1, 0); g.add(t);
    if (type === 'pine') { const c = new THREE.Mesh(new THREE.SphereGeometry(2.2, 7, 5), pineM); c.scale.set(1.2, 0.55, 1.2); c.position.set(x, 4.6, 0); g.add(c); }
    else if (type === 'oak') { const c = new THREE.Mesh(new THREE.SphereGeometry(2.6, 8, 6), oakM); c.scale.set(1.3, 0.6, 1.3); c.position.set(x, 3, 0); g.add(c); }
    else { const c = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), leafM); c.position.set(x, 3.1, 0); g.add(c); }
    return g;
  }
  // n árboles cada gap metros, entre "near" y "far" metros de la carretera; one = solo a la derecha
  function trees(n, gap, type, near = 5, far = 30, one = 0) {
    repeat(n, gap, i => { const g = new THREE.Group(); const sides = one ? [1] : [-1, 1];
      sides.forEach(sd => { if (rnd(i * 2 + sd) < 0.25) return; const off = near + rnd(i * 3 + sd) * (far - near);
        g.add(tree(type, sd > 0 ? right + off : left - off)); }); return g; });
  }
  function naves(near) {   // polígono industrial: naves grandes con franja de color y valla
    const navCols = [0xc9ccd0, 0xe3e5e8, 0xa9b4bf, 0xd6d0c4], band = [0x2b6cb0, 0xc53030, 0x2f855a, 0xd69e2e];
    [left - near, right + near].forEach((x0, side) => repeat(6, 40, i => { const g = new THREE.Group(); if (rnd(i + side * 7) < 0.15) return g;
      const h = 7 + rnd(i) * 3, w = 18, x = x0 + (side ? 6 + w / 2 : -6 - w / 2);
      const n = track(box(w, h, 32, navCols[(i + side) % 4])); n.position.set(x, h / 2, 0);
      const s2 = track(box(w + 0.05, 1, 32.05, band[(i * 3 + side) % 4])); s2.position.set(x, h - 1.2, 0);
      const door = track(box(0.1, 4.5, 5, 0x6b7280)); door.position.set(x + (side ? -w / 2 - 0.05 : w / 2 + 0.05), 2.25, 4); g.add(n, s2, door); return g; }));
  }
  function olives() {   // olivos en marco real a los dos lados
    repeat(22, 7, () => { const g = new THREE.Group();
      for (let k = 0; k < 6; k++) for (const sd of [-1, 1]) { const x = sd > 0 ? right + 5 + k * 7 : left - 5 - k * 7;
        const t = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, 1.2, 5), trunkM); t.position.set(x, 0.6, 0);
        const c = new THREE.Mesh(new THREE.SphereGeometry(1.5, 7, 5), oliveM); c.scale.set(1, 0.75, 1); c.position.set(x, 1.9, 0); g.add(t, c); }
      return g; });
  }
  function vines() {   // espalderas paralelas a la carretera
    for (let k = 0; k < 10; k++) for (const sd of [-1, 1]) { const x = sd > 0 ? right + 4 + k * 2.6 : left - 4 - k * 2.6;
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, roadLen), vineM); r.position.set(x, 0.45, -roadLen / 2 + 20); group.add(r); }
  }
  for (const p of props) {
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
    if (p === 'buildings') {   // fachadas a los dos lados: edificios altos en ciudad, casas bajas con tejado en un pueblo
      const near = kind === 'calle' ? 3.4 : 3.6;
      if (setting === 'poligono') { naves(near); }
      else if (setting === 'ciudad') {
        const wt = windowsTex(); wt.wrapS = wt.wrapT = THREE.RepeatWrapping;
        [left - near, right + near].forEach((x0, side) => {
          repeat(12, 16, i => { const h = 14 + Math.floor(rnd(i * 3 + side) * 6) * 4, d = 14;
            const t = wt.clone(); t.repeat.set(d / 4, h / 3); t.needsUpdate = true;
            const shade = [0xe8ddd0, 0xd9cbbb, 0xf0e6da, 0xcfc4b6, 0xc9ccd0][(i + side) % 5];
            const m = new THREE.MeshBasicMaterial({ map: t, color: shade }); m.userData.windows = true; mats.push(m);
            const o = new THREE.Mesh(new THREE.BoxGeometry(6, h, d), m); o.position.set(x0 + (side ? 3 : -3), h / 2, 0); return o; });
        });
      } else {
        [left - near, right + near].forEach((x0, side) => repeat(14, 11, i => houseAt(x0 + (side ? 3 : -3), i * 2 + side, side)));
      }
    }
    if (p === 'scenery') {   // lo que se ve más allá de la carretera
      if (setting === 'poligono') naves(8);
      else if (setting === 'ciudad') {
        const cols = [0xcfc4b6, 0xb9bcc0, 0xe0d6c8, 0x9ea6ae, 0xd8cbb8];
        const wt = windowsTex(); wt.wrapS = wt.wrapT = THREE.RepeatWrapping;
        [[left - 22, -1], [right + 20, 1]].forEach(([x0, sd], side) => repeat(10, 26, i => {
          const h = 18 + rnd(i * 5 + side) * 30, w = 10 + rnd(i + 9) * 8; const t = wt.clone(); t.repeat.set(w / 4, h / 3); t.needsUpdate = true;
          const m = new THREE.MeshBasicMaterial({ map: t, color: cols[(i + side) % cols.length] }); mats.push(m);
          const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, 14), m); o.position.set(x0 + sd * (w / 2 + rnd(i * 7) * 12), h / 2, 0); return o; }));
        if (kind === 'autovia') {   // pantallas acústicas y farolas
          const pm = new THREE.MeshBasicMaterial({ color: 0x9fc0cf, transparent: true, opacity: 0.55 }); mats.push(pm);
          const scr = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3, roadLen), pm); scr.position.set(right + 2.2, 1.5, -roadLen / 2 + 20); group.add(scr);
          const lm = new THREE.MeshBasicMaterial({ color: 0x5d636b }), hm = new THREE.MeshBasicMaterial({ color: 0xfff3d0 }); mats.push(lm); hm.userData.lamp = true;
          repeat(8, 35, () => { const g = new THREE.Group(); const pole = new THREE.Mesh(new THREE.BoxGeometry(0.15, 10, 0.15), lm); pole.position.set(left - 1.6, 5, 0);
            const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.12), lm); arm.position.set(left - 0.4, 10, 0);
            const head = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.15, 0.35), hm); head.position.set(left + 0.8, 9.9, 0); g.add(pole, arm, head); return g; });
        }
      } else if (setting === 'pueblo') {
        repeat(9, 26, i => { const g = new THREE.Group(); const side = i % 2 ? 1 : -1, x = side > 0 ? right + 8 + rnd(i) * 10 : left - 8 - rnd(i) * 10;
          g.add(houseAt(x, i, side > 0 ? 1 : 0)); if (rnd(i + 3) > 0.5) g.add(houseAt(x + side * 9, i + 40, side > 0 ? 1 : 0)); return g; });
        trees(10, 18, 'round');
      } else {
        if (land === 'olivar') olives();
        else if (land === 'vinedo') vines();
        else if (land === 'pinar') trees(26, 6, 'pine', 4);
        else if (land === 'dehesa') trees(16, 14, 'oak', 6, 40);
        else if (land === 'agua' || land === 'costa') { const wm = new THREE.MeshBasicMaterial({ color: 0x3f6f8f }); mats.push(wm);
          const w = new THREE.Mesh(new THREE.PlaneGeometry(200, roadLen), wm); w.rotation.x = -Math.PI / 2; w.position.set(left - 8 - 100, 0.02, -roadLen / 2 + 20); group.add(w);
          trees(8, 25, 'round', 6, 20, 1); }
        else if (land === 'cereal') trees(4, 60, 'round', 15, 40);
        else trees(10, 20, 'round', 6, 30);
      }
    }
    if (p === 'parked') {   // coches aparcados en la acera de la derecha
      const cols = [0x7a8794, 0x9b2d2d, 0xd8dadd, 0x2d3a55, 0x3c3f44];
      repeat(10, 7, i => { const g = new THREE.Group(); g.userData.near = true; g.userData.fakeParked = true; if (i % 3 === 2) return g;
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
    if (p === 'garage') {   // garaje subterráneo: techo bajo, columnas y fluorescentes
      const cm = new THREE.MeshBasicMaterial({ color: 0x55585e, side: THREE.DoubleSide }), col = new THREE.MeshBasicMaterial({ color: 0xb9b4a6 }), lm = new THREE.MeshBasicMaterial({ color: 0xe8f4ff });
      mats.push(cm, col); lm.userData.lamp = true;
      const c = new THREE.Mesh(new THREE.PlaneGeometry(40, roadLen), cm); c.rotation.x = Math.PI / 2; c.position.set(0, 4.4, -roadLen / 2 + 20); group.add(c);
      const cols = [0x7a8794, 0x9b2d2d, 0xd8dadd, 0x2d3a55, 0x3c3f44];
      repeat(16, 6, i => { const g = new THREE.Group();
        for (const x of [-4.2, 4.2]) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.4, 0.6), col); k.position.set(x, 2.2, 0); g.add(k); }
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 1.4), lm); l.position.set(0, 4.36, 0); g.add(l);
        [-6.5, 6.5].forEach((x, sd) => { if (rnd(i * 3 + sd) < 0.3) return; const car = track(box(4.2, 0.75, 1.8, cols[(i + sd) % cols.length])); car.position.set(x, 0.55, 1.5);
          const cab = track(box(2.2, 0.6, 1.6, 0x1e2329)); cab.position.set(x + (sd ? 0.3 : -0.3), 1.2, 1.5); g.add(car, cab); });
        return g; });
    }
    if (p === 'picnic') {   // área de descanso: mesas, árboles y un aseo
      const wood = new THREE.MeshBasicMaterial({ color: 0x8a6a45 }); mats.push(wood);
      repeat(8, 18, i => { const g = new THREE.Group(); const x = right + 6 + rnd(i) * 4;
        const top = new THREE.Mesh(new THREE.BoxGeometry(1, 0.08, 2), wood); top.position.set(x, 0.75, 0);
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 2), wood); b1.position.set(x - 0.7, 0.45, 0); const b2 = b1.clone(); b2.position.x = x + 0.7;
        g.add(top, b1, b2, tree('round', x + 3)); if (i % 4 === 0) { const hut = track(box(3, 2.6, 3, 0xe4dccb)); hut.position.set(x + 7, 1.3, 0); g.add(hut); } return g; });
      trees(8, 20, 'round', 4, 18);
    }
    if (p === 'oldtown') {   // casco histórico: casas antiguas de piedra pegadas a la calle
      [left - 0.6, right + 0.6].forEach((x0, side) => repeat(16, 9, i => houseAt(x0 + (side ? 3 : -3), i * 2 + side + 100, side, true)));
    }
    if (p === 'mountain') {   // puerto: talud de roca a un lado, valle y montañas al otro, nieve en las cunetas si hace frío
      const rock = new THREE.MeshBasicMaterial({ color: 0x8b8378 }), far = new THREE.MeshBasicMaterial({ color: 0x6f7a6a }), snow = new THREE.MeshBasicMaterial({ color: 0xf2f5f8 });
      mats.push(rock, far, snow);
      const slope = new THREE.Mesh(new THREE.PlaneGeometry(roadLen, 14), rock); slope.rotation.set(0, -Math.PI / 2, 0); slope.rotateX(-0.6);
      slope.position.set(right + 5, 5, -roadLen / 2 + 20); group.add(slope);
      repeat(6, 45, i => { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.ConeGeometry(30 + rnd(i) * 25, 30 + rnd(i + 1) * 35, 6), far); m.position.set(left - 70 - rnd(i + 2) * 60, 10, 0); g.add(m);
        if (env.cold) { const cap = new THREE.Mesh(new THREE.ConeGeometry(12, 13, 6), snow); cap.position.set(m.position.x, 10 + m.geometry.parameters.height / 2 - 6, 0); g.add(cap); } return g; });
      if (env.cold) { strip(left - 0.8, 1.6, '#eef2f6', 0.03); strip(right + 0.8, 1.6, '#eef2f6', 0.03); }
      const gm = new THREE.MeshBasicMaterial({ color: 0xb8bec6 }); mats.push(gm);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, roadLen), gm); rail.position.set(left - 0.5, 0.6, -roadLen / 2 + 20); group.add(rail);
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
  // Rotonda: anillo alrededor de una isleta a la izquierda; el conjunto gira mientras avanzas
  let spin = null;
  if (kind === 'rotonda') {
    road.visible = false;
    const R = 9, piv = new THREE.Group(); piv.position.set(-R, 0, 0); group.add(piv);
    const ringT = asphalt([], '#30343a'); const rm = new THREE.MeshBasicMaterial({ map: ringT }); mats.push(rm);
    const ring = new THREE.Mesh(new THREE.RingGeometry(R - 4.2, R + 4.2, 64), rm); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; piv.add(ring);
    const dm = new THREE.MeshBasicMaterial({ color: 0xe8ebef }); mats.push(dm);
    for (let k = 0; k < 24; k += 2) { const a0 = k / 24 * Math.PI * 2; const d = new THREE.Mesh(new THREE.RingGeometry(R - 0.08, R + 0.08, 6, 1, a0, Math.PI / 24), dm); d.rotation.x = -Math.PI / 2; d.position.y = 0.02; piv.add(d); }
    const im = new THREE.MeshBasicMaterial({ color: 0x5f8a4a }), km = new THREE.MeshBasicMaterial({ color: 0xd9dcdf }); mats.push(im, km);
    const kerb = new THREE.Mesh(new THREE.CylinderGeometry(R - 4.2, R - 4.2, 0.18, 48), km); kerb.position.y = 0.09; piv.add(kerb);
    const isl = new THREE.Mesh(new THREE.CylinderGeometry(R - 4.5, R - 4.5, 0.25, 48), im); isl.position.y = 0.12; piv.add(isl);
    const t = tree('round', 0); t.scale.set(1.3, 1.3, 1.3); piv.add(t);
    for (let k = 0; k < 4; k++) { const a0 = k * Math.PI / 2 + 0.4; const arm = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 40), rm); arm.rotation.set(-Math.PI / 2, 0, -a0);
      arm.position.set(Math.cos(a0) * (R + 22), 0.008, -Math.sin(a0) * (R + 22)); piv.add(arm); }
    for (let k = 0; k < 8; k++) { const a0 = k / 8 * Math.PI * 2 + Math.PI / 4 + 0.4, rr = R + 24 + rnd(k) * 8;   // entre las salidas
      const o = tree(k % 2 ? 'round' : 'pine', 0); o.position.set(Math.cos(a0) * rr, 0, -Math.sin(a0) * rr); o.rotation.y = a0; piv.add(o); }
    spin = { obj: piv, r: R };
  }
  const ground = OPEN[kind] ? (setting === 'ciudad' ? '#8a8e86' : setting === 'pueblo' ? '#8e9466' : LAND[land] || null) : b.ground;
  return { group, tex, tile, movers, mats, spin, cx: b.cx, width: b.width, ground: ground || null, groundY: b.groundY ?? -0.02, dark: !!b.dark };
}

// ---------------------------------------------------------------- Cosas puntuales que aparecen delante y pasan
// f: 'semaforo' | 'paso' | 'colegio' | 'obras' | 'tren' | 'peaje'. b: el escenario actual (ancho y centro).
export function makeFeature(f, b) {
  const g = new THREE.Group(), cx = b ? b.cx : -1.75, W = b ? b.width : 7.4, L = cx - W / 2, R = cx + W / 2;
  const M = c => new THREE.MeshBasicMaterial({ color: c });
  const add = (geo, c, x, y, z = 0) => { const m = new THREE.Mesh(geo, M(c)); m.position.set(x, y, z); g.add(m); return m; };
  const zebra = () => { for (let x = L + 0.4; x < R - 0.3; x += 1.0) { const m = add(new THREE.PlaneGeometry(0.5, 3.5), 0xeef0f2, x, 0.02); m.rotation.x = -Math.PI / 2; } };
  const pole = (x, h = 3) => add(new THREE.BoxGeometry(0.1, h, 0.1), 0x5d636b, x, h / 2);
  const sign = (x, color, tri) => { pole(x, 2.6); const s = add(tri ? new THREE.CircleGeometry(0.45, 3) : new THREE.PlaneGeometry(0.7, 0.7), color, x, 2.5, 0.06); if (tri) s.rotation.z = Math.PI / 2; return s; };
  if (f === 'semaforo') {
    zebra();
    for (const x of [L - 0.6, R + 0.6]) { pole(x, 3.2); add(new THREE.BoxGeometry(0.35, 1, 0.3), 0x1f2328, x, 3.3);
      add(new THREE.CircleGeometry(0.11, 12), 0xff3b30, x, 3.62, 0.16); add(new THREE.CircleGeometry(0.11, 12), 0x3a2a10, x, 3.3, 0.16); add(new THREE.CircleGeometry(0.11, 12), 0x103a1a, x, 2.98, 0.16); }
  }
  if (f === 'paso') { zebra(); sign(R + 0.8, 0x2b6cb0); }
  if (f === 'stop') {   // octógono rojo con borde blanco y línea de detención
    pole(R + 0.8, 2.6); const o = add(new THREE.CircleGeometry(0.42, 8), 0xffffff, R + 0.8, 2.5, 0.06); o.rotation.z = Math.PI / 8;
    const i = add(new THREE.CircleGeometry(0.37, 8), 0xc8102e, R + 0.8, 2.5, 0.07); i.rotation.z = Math.PI / 8;
    const l = add(new THREE.PlaneGeometry(W / 2, 0.4), 0xeef0f2, cx + W / 4, 0.02); l.rotation.x = -Math.PI / 2;
  }
  if (f === 'ceda') {   // triángulo hacia abajo, borde rojo, y la línea de dientes en el suelo
    pole(R + 0.8, 2.6); const o = add(new THREE.CircleGeometry(0.5, 3), 0xc8102e, R + 0.8, 2.5, 0.06); o.rotation.z = -Math.PI / 2;
    const i = add(new THREE.CircleGeometry(0.32, 3), 0xffffff, R + 0.8, 2.47, 0.07); i.rotation.z = -Math.PI / 2;
    for (let x = cx + 0.3; x < R - 0.3; x += 0.9) { const t = add(new THREE.CircleGeometry(0.3, 3), 0xeef0f2, x, 0.02); t.rotation.set(-Math.PI / 2, 0, Math.PI / 2); }
  }
  if (f === 'colegio') { zebra(); sign(R + 0.8, 0xd62d2d, true); const s = sign(L - 0.8, 0xd62d2d, true); s.position.z = 0.06;
    for (let k = 0; k < 3; k++) { const p = add(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 6), 0xf2c94c, R + 1.6 + k * 0.4, 0.55, -3 - k); } }
  if (f === 'obras') {   // conos que cierran el carril de la izquierda y una valla
    for (let z = 0; z > -45; z -= 3) { add(new THREE.ConeGeometry(0.2, 0.7, 10), 0xff6a13, cx + 0.2 * Math.max(0, (z + 45) / 45) - 0.1, 0.35, z); }
    add(new THREE.BoxGeometry(2.2, 0.35, 0.08), 0xffd400, cx - 1.8, 0.9, -46); sign(L - 0.8, 0xffd400, true);
  }
  if (f === 'tren') {   // paso a nivel: vías cruzando, cruz de San Andrés y barreras levantadas
    for (const dz of [-0.75, 0.75]) add(new THREE.BoxGeometry(W + 10, 0.08, 0.1), 0x9aa0a6, cx, 0.04, dz);
    for (let k = -6; k < 6; k++) add(new THREE.BoxGeometry(0.25, 0.04, 2.2), 0x6b5a45, cx + k * 0.9, 0.02);
    for (const x of [L - 0.8, R + 0.8]) { pole(x, 2.8); const a = add(new THREE.BoxGeometry(1.1, 0.12, 0.05), 0xffffff, x, 2.6, 0.06); a.rotation.z = 0.7;
      const b2 = a.clone(); b2.rotation.z = -0.7; g.add(b2); const arm = add(new THREE.BoxGeometry(0.1, 3.5, 0.1), 0xd62d2d, x + (x < cx ? 0.3 : -0.3), 2.8, -2); }
  }
  if (f === 'peaje') {   // marquesina con cabinas a lo ancho
    add(new THREE.BoxGeometry(W + 14, 0.6, 7), 0xf2f3f5, cx, 5.4); add(new THREE.BoxGeometry(W + 14.1, 0.3, 7.1), 0x2b6cb0, cx, 5.05);
    for (let x = L - 6; x <= R + 6; x += 4.2) if (Math.abs(x) > 1.6) { add(new THREE.BoxGeometry(1.2, 2.4, 3), 0xdfe3e8, x, 1.2); add(new THREE.BoxGeometry(1.3, 0.25, 3.1), 0xffc400, x, 2.5); }
  }
  return g;
}
