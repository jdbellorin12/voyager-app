// Tipo de vía por la que vas (OpenStreetMap, gratis y sin clave) y escenarios para cada una.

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

// ¿Vas por carretera abierta, aunque haya casas cerca? Lo dice el límite de la vía y, si no lo tiene puesto o no cuadra,
// tu velocidad; antes = lo que se decidió en la posición anterior (así no cambia por ir un poco más rápido o más lento)
export function abierta(tags, kmh, antes) {
  const t = tags || {}, lim = +(String(t.maxspeed || '').match(/^\d+/) || [0])[0];
  if (/^motorway/.test(t.highway || '') || lim >= 70) return true;
  if (kmh == null) return !!antes && !(lim && lim <= 50);
  if (lim && lim <= 50) return kmh > (antes ? 62 : 72);
  return kmh > (antes ? 50 : 65);
}
// Calles por las que no se va deprisa: si el mapa dice que vas a 80 por una, es que la tuya es la de al lado
export const LENTAS = /^(residential|living_street|pedestrian|service|track|path)$/;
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
  if (hw === 'trunk_link') return urban ? 'avenida' : 'carretera';
  // dentro de la ciudad, una vía rápida se ve como avenida; fuera, es autovía solo si lleva dos carriles para cada lado (la N-110 no)
  if (hw === 'trunk') return urban ? 'avenida' : /^(yes|true)$/.test(w.oneway || '') && +(w.lanes || 2) >= 2 ? 'autovia' : 'carretera';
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
// v84: lo mismo sin preguntar a internet, con el mapa que lleva la app (turn.js around). Las ciudades van por su sitio,
// porque un pueblo grande y un barrio de las afueras tienen parecidas calles alrededor.
const CIUDADES = [[40.656, -4.690, 4.2], [40.965, -5.663, 5.5], [40.943, -4.115, 4], [41.652, -4.728, 6.5], [40.425, -3.690, 14], [39.862, -4.025, 4.5], [42.341, -3.700, 5.5], [41.504, -5.745, 3.5], [42.010, -4.530, 3.5], [40.633, -3.165, 4]];
export function settingFromMap(a, lat, lon) {
  if (!a) return null;
  const kx = 111.32 * Math.cos(lat * Math.PI / 180), city = CIUDADES.some(c => Math.hypot((lon - c[1]) * kx, (lat - c[0]) * 110.54) < c[2]);
  if (city && (a.res > 60 || a.names >= 60)) return 'ciudad';
  return a.res < 250 ? 'campo' : a.names >= 230 ? 'ciudad' : 'pueblo';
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
  const abre = abierta(ways[0] && ways[0].tags, extra.ms == null ? null : extra.ms * 3.6);
  let kind = classify(ways, abre ? 0 : Math.max(counts[0] || 0, setting === 'campo' ? 0 : 6), (counts[1] || 0) > 0, (counts[2] || 0) > 0);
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

// ---------------------------------------------------------------- Muralla
// La muralla de Ávila (OpenStreetMap, simplificada a 9 m). Solo cuenta si va al lado de la calle: a menos de 40 m y en
// la misma dirección, así una calle que solo cruza una puerta no saca la muralla. Devuelve de qué lado queda según hacia
// dónde vas: 'izq', 'der' o false.
const MURALLA = [[40.65553,-4.69695],[40.65448,-4.69739],[40.65395,-4.69737],[40.6548,-4.7025],[40.65575,-4.70569],[40.65573,-4.70629],[40.65624,-4.70747],[40.657,-4.70741],[40.65882,-4.70658],[40.6585,-4.70361],[40.65872,-4.70247],[40.65856,-4.70212],[40.6586,-4.70148],[40.65829,-4.69981],[40.65817,-4.69731],[40.65702,-4.69717],[40.65665,-4.69676],[40.65604,-4.69686],[40.65553,-4.69695]];
export function nearWall(lat, lon, bear) {
  if (bear == null || Math.abs(lat - 40.6564) > 0.004 || Math.abs(lon + 4.7022) > 0.007) return false;
  const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540, h = bear * Math.PI / 180; let min = 40, lado = false;
  for (let i = 0; i + 1 < MURALLA.length; i++) {
    const a = MURALLA[i], b = MURALLA[i + 1], bx = (b[1] - a[1]) * kx, by = (b[0] - a[0]) * ky, px = (lon - a[1]) * kx, py = (lat - a[0]) * ky, L = bx * bx + by * by;
    const t = Math.max(0, Math.min(1, (px * bx + py * by) / L)), wx = t * bx - px, wy = t * by - py, w = Math.hypot(wx, wy); if (w > min) continue;
    const d = Math.abs(((bear - Math.atan2(bx, by) * 180 / Math.PI) % 180 + 270) % 180 - 90); if (d < 32) { min = w; lado = wx * Math.cos(h) - wy * Math.sin(h) > 0 ? 'der' : 'izq'; }
  }
  return lado;
}
