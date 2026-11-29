// Parte de arriba del coche (techo, parabrisas, pilares y portón), dibujada aquí mismo para poder ajustarla.
// Silueta lateral sacada de tus fotos; anchura a la cintura sacada del escaneo; secciones curvas tipo
// "superelipse" (techo abombado y hombros redondos) con las proporciones de la generación anterior.
// Medidas en metros, con el morro hacia -Z y el suelo en y = 0.
import * as THREE from 'three';

const YB = 0.98;   // altura de la cintura (donde empiezan las ventanillas)
const PROF = [[-1.36, 1.03], [-1.30, 1.05], [-0.933, 1.267], [-0.6, 1.433], [-0.433, 1.517], [-0.267, 1.562], [0.0, 1.575],
  [1.0, 1.578], [1.533, 1.572], [1.633, 1.538], [1.70, 1.50], [1.749, 1.43], [1.83, 1.31], [1.90, 1.20], [1.95, 1.10]];
const Z0 = -1.36, DZ = 0.02;
const W = [0.823,0.837,0.855,0.873,0.892,0.909,0.925,0.941,0.956,0.97,0.967,0.961,0.954,0.943,0.931,0.917,0.901,0.886,0.872,0.859,0.847,0.834,0.822,0.824,0.827,0.83,0.832,0.834,0.836,0.838,0.84,0.843,0.846,0.848,0.85,0.852,0.854,0.856,0.858,0.859,0.861,0.862,0.864,0.865,0.866,0.867,0.868,0.869,0.87,0.871,0.872,0.873,0.874,0.876,0.877,0.878,0.879,0.881,0.882,0.883,0.884,0.886,0.888,0.89,0.891,0.892,0.893,0.894,0.896,0.898,0.899,0.9,0.9,0.901,0.902,0.903,0.903,0.902,0.902,0.902,0.903,0.903,0.902,0.902,0.902,0.901,0.901,0.9,0.899,0.9,0.901,0.903,0.904,0.905,0.905,0.905,0.903,0.902,0.901,0.9,0.899,0.897,0.896,0.893,0.891,0.888,0.885,0.882,0.881,0.88,0.88,0.879,0.88,0.88,0.881,0.881,0.883,0.885,0.887,0.888,0.891,0.892,0.894,0.894,0.896,0.897,0.899,0.899,0.898,0.896,0.893,0.89,0.887,0.884,0.882,0.88,0.879,0.876,0.874,0.871,0.87,0.872,0.874,0.876,0.879,0.882,0.884,0.886,0.887,0.888,0.889,0.89,0.889,0.888,0.886,0.882,0.876,0.868,0.859,0.847,0.83,0.812,0.795,0.779,0.762,0.746,0.731];

export const SHAPE_DEFAULT = { roof: 0, flat: 5, lean: 13, wrap: 20, wind: 100, gate: 100, corner: 10, rails: 64 };
// [clave, nombre, mínimo, máximo, paso, unidad]
export const SHAPE_SLIDERS = [
  ['roof', 'Altura del techo', -10, 10, 1, 'cm'],
  ['flat', 'Techo: abombado ↔ plano', 2.5, 9, 0.5, ''],
  ['lean', 'Costados inclinados hacia dentro', 0, 25, 1, '%'],
  ['wrap', 'Parabrisas envolvente', 0, 40, 1, 'cm'],
  ['wind', 'Parabrisas: recto ↔ curvo (de lado)', 0, 170, 5, '%'],
  ['gate', 'Portón: recto ↔ curvo (de lado)', 0, 170, 5, '%'],
  ['corner', 'Esquinas traseras redondeadas', 0, 25, 1, 'cm'],
  ['rails', 'Separación de las barras', 50, 80, 1, 'cm'],
];

const lerpTable = (x, t) => {
  if (x <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (x <= t[i][0]) { const [a, b] = [t[i - 1], t[i]]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); }
  return t[t.length - 1][1];
};
const clip01 = v => Math.max(0, Math.min(1, v));

function stations(s) {
  const zs = []; for (let i = 0; i <= 165; i++) zs.push(+(Z0 + i * DZ).toFixed(3)); zs.push(1.95);
  let H = zs.map(z => lerpTable(z, PROF));
  H = H.map((_, i) => { let a = 0; for (let k = -3; k <= 3; k++) a += H[Math.max(0, Math.min(H.length - 1, i + k))]; return a / 7; });
  const line = (z, a, b) => a[1] + (b[1] - a[1]) * (z - a[0]) / (b[0] - a[0]);
  const top = Math.max(...H), k = (top - YB + s.roof / 100) / (top - YB);
  H = H.map((h, i) => {
    const z = zs[i];
    if (z < -0.267) { const l = line(z, PROF[0], [-0.267, 1.562]); h = l + (h - l) * s.wind / 100; }
    if (z > 1.533) { const l = line(z, [1.533, 1.572], [1.95, 1.10]); h = l + (h - l) * s.gate / 100; }
    return YB + (h - YB) * k;
  });
  const Wz = zs.map((z, i) => i < W.length ? W[i] : W[W.length - 1]);
  return { zs, H, Wz };
}

const T1 = 1.12;
const lin = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
const PARTS = [lin(0, T1, 10), lin(T1, Math.PI - T1, 24), lin(Math.PI - T1, Math.PI, 10)];   // izda (foto), techo, dcha (foto)

function point(t, w, h, z, s) {
  const b = Math.max(h - YB, 0.03), c = Math.cos(t), sn = Math.sin(t), n = 2 / s.flat;
  let x = -Math.sign(c) * Math.pow(Math.abs(c), n) * w;
  const y = YB + b * Math.pow(Math.abs(sn), n);
  x *= 1 - (s.lean / 100) * Math.pow((y - YB) / b, 1.6);              // costados que se inclinan hacia dentro
  const xn = Math.abs(x) / Math.max(w, 1e-3);
  let zz = z + (s.wrap / 100) * (Math.pow(xn, 3) - 1) * clip01((-0.45 - z) / 0.6);   // el centro del parabrisas va por delante
  zz -= (s.corner / 100) * Math.pow(xn, 4) * clip01((z - 1.45) / 0.5);             // esquinas traseras redondeadas
  return [x, y, zz];
}

const S = 300, RW = 1530, RH = 340, AH = 2 * RH + 40, VS = (2 * RH + 20) / AH;
function uvFor(p, part, z) {
  if (part === 1 || z > 1.64) return [(z < -0.30 || (z > 1.71 && part === 1)) ? 0.75 : 0.25, VS];   // techo / cristal
  const zc = Math.min(z, 1.62);
  return part === 0 ? [(zc + 2.7) * S / RW, (RH + (1.9 - p[1]) * S) / AH] : [(2.4 - zc) * S / RW, (1.9 - p[1]) * S / AH];
}

export function buildUpper(shape) {
  const s = Object.assign({}, SHAPE_DEFAULT, shape || {});
  const { zs, H, Wz } = stations(s);
  const pos = [], uv = [], idx = [];
  PARTS.forEach((ts, part) => {
    const base = pos.length / 3, nt = ts.length;
    zs.forEach((z, j) => ts.forEach(t => { const p = point(t, Wz[j], H[j], z, s); pos.push(...p); uv.push(...uvFor(p, part, z)); }));
    for (let j = 0; j < zs.length - 1; j++) for (let k = 0; k < nt - 1; k++) {
      const a = base + j * nt + k, b = a + nt;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  });
  // Cierre trasero
  const last = zs.length - 1, ring = PARTS.flat().map(t => point(t, Wz[last], H[last], zs[last], s));
  const cb = pos.length / 3, cen = ring.reduce((a, p) => a.map((v, i) => v + p[i] / ring.length), [0, 0, 0]);
  pos.push(...cen); uv.push(0.75, VS);
  ring.forEach(p => { pos.push(...p); uv.push(0.75, VS); });
  for (let k = 0; k < ring.length - 1; k++) idx.push(cb + 1 + k, cb, cb + 2 + k);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  smoothSeams(g);
  // Barras del techo apoyadas en la curva
  const sectionY = (z, x) => {
    const j = Math.round((z - Z0) / DZ), pts = PARTS[1].map(t => point(t, Wz[j], H[j], zs[j], s)).filter(p => p[0] >= 0).sort((a, b) => a[0] - b[0]);
    return lerpTable(x, pts.map(p => [p[0], p[1]]));
  };
  const rx = s.rails / 100;
  const rails = [-rx, rx].map(x => [-0.25, 0.2, 1.0, 1.5].map(z => [x, sectionY(z, Math.abs(x)) + 0.03, z]));
  const stop3 = [0, sectionY(1.77, 0) - 0.03, 1.79];
  return { geometry: g, rails, stop3 };
}

// Las costuras entre costado y techo comparten posición: igualar sus normales para que la curva se vea lisa
function smoothSeams(g) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, map = new Map();
  for (let i = 0; i < p.length; i += 3) {
    const key = Math.round(p[i] * 500) + ',' + Math.round(p[i + 1] * 500) + ',' + Math.round(p[i + 2] * 500);
    const e = map.get(key); if (e) e.push(i); else map.set(key, [i]);
  }
  for (const list of map.values()) {
    if (list.length < 2) continue;
    let x = 0, y = 0, z = 0; for (const i of list) { x += n[i]; y += n[i + 1]; z += n[i + 2]; }
    const l = Math.hypot(x, y, z) || 1; for (const i of list) { n[i] = x / l; n[i + 1] = y / l; n[i + 2] = z / l; }
  }
  g.attributes.normal.needsUpdate = true;
}
