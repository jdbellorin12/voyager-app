// Cosas sueltas sobre la carretera: lo que aparece delante según el mapa (paso de cebra, semáforo, stop…) y los
// coches y personas que ve la cámara. Medidas en metros; la Voyager va en x = 1,85 y mira hacia −Z.
import * as THREE from 'three';
import { canvasTex, bend, rng } from './comun.js?v=100';
import { Obra, materiales, coches, camion, PINT } from './escenarios.js?v=100';

const tx = new Map(); export const tex = (k, f) => { if (!tx.has(k)) tx.set(k, canvasTex(256, 256, f)); return tx.get(k); };
const poli = (g, n, r, a0, c) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2; g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } g.fill(); };
export const SENAL = {
  paso: g => { g.fillStyle = '#0b4fa0'; g.fillRect(6, 6, 244, 244); poli(g, 3, 104, -Math.PI / 2, '#fff'); g.translate(0, 14); g.fillStyle = '#111'; g.beginPath(); g.arc(128, 92, 11, 0, 7); g.fill(); g.lineWidth = 13; g.lineCap = 'round'; g.beginPath(); g.moveTo(128, 108); g.lineTo(126, 136); g.lineTo(108, 162); g.moveTo(126, 136); g.lineTo(148, 160); g.moveTo(106, 128); g.lineTo(128, 114); g.lineTo(148, 130); g.stroke(); },
  stop: g => { poli(g, 8, 126, Math.PI / 8, '#fff'); poli(g, 8, 114, Math.PI / 8, '#b9141f'); g.fillStyle = '#fff'; g.font = '700 82px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('STOP', 128, 133); },
  ceda: g => { poli(g, 3, 126, Math.PI / 2, '#b9141f'); poli(g, 3, 82, Math.PI / 2, '#fff'); },
  ninos: g => { poli(g, 3, 126, -Math.PI / 2, '#b9141f'); poli(g, 3, 88, -Math.PI / 2, '#fff'); g.strokeStyle = g.fillStyle = '#111'; g.lineWidth = 9; g.lineCap = 'round'; for (const [x, k] of [[108, 1], [146, 0.82]]) { g.beginPath(); g.arc(x, 118 + (1 - k) * 40, 9, 0, 7); g.fill(); g.beginPath(); g.moveTo(x, 130); g.lineTo(x, 150); g.lineTo(x - 11, 168); g.moveTo(x, 150); g.lineTo(x + 11, 168); g.stroke(); } },
  obras: g => { poli(g, 3, 126, -Math.PI / 2, '#b9141f'); poli(g, 3, 88, -Math.PI / 2, '#f2c21a'); g.fillStyle = '#111'; g.beginPath(); g.moveTo(92, 168); g.lineTo(164, 168); g.lineTo(138, 134); g.fill(); g.lineWidth = 9; g.strokeStyle = '#111'; g.beginPath(); g.moveTo(112, 112); g.lineTo(104, 150); g.stroke(); },
};

// f: semaforo, paso, stop, ceda, colegio, obras, tren o peaje · c: calzada { L, R, C } en metros del mundo
export function cosa(f, c) {
  const G = new THREE.Group(), M = materiales(), o = new Obra(M), { L, R, C } = c, W = R - L;
  const plano = (w, l, x, z, col, ry = 0) => { const g = new THREE.PlaneGeometry(w, l, 1, 3); g.rotateX(-Math.PI / 2); if (ry) g.rotateY(ry); g.translate(x, 0.024, z); o.add('mate', g, col); };
  const cebra = () => { for (let x = L + 0.5; x < R - 0.2; x += 1) plano(0.5, 3.4, x, 0, 0xe6e4dc); };
  const placa = (k, x, y = 2.3, z = 0) => { o.cyl('metal', x, 0, z - 0.05, 0.035, 0.035, y + 0.35, 0x9a9da0, 8); const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), M.cartel(tex(k, SENAL[k]))); m.material.transparent = true; m.position.set(x, y, z); m.frustumCulled = false; G.add(m); };
  if (f === 'paso') { cebra(); placa('paso', R + 0.75); }
  if (f === 'semaforo') { cebra(); plano(W - 0.6, 0.4, C, 3.2, 0xe6e4dc); for (const x of [L - 0.7, R + 0.7]) { o.cyl('metal', x, 0, 0, 0.06, 0.06, 2.5, 0x2b2e30); o.box('prop', x, 2.4, 0, 0.34, 1.0, 0.26, 0x17191b); [[3.2, 0xff4433], [2.9, 0xffb02e], [2.6, 0x2fe08a]].forEach(([y, col], i) => { const q = new THREE.CircleGeometry(0.105, 16); q.translate(x, y, 0.14); o.add('prop', q, i === 0 ? 0x5a1c17 : i === 1 ? 0x54401a : 0x17472f); }); } }
  if (f === 'stop') { placa('stop', R + 0.75); plano(R - C, 0.4, (C + R) / 2, 0, 0xe6e4dc); }
  if (f === 'ceda') { placa('ceda', R + 0.75); for (let x = C + 0.45; x < R - 0.2; x += 0.9) plano(0.5, 0.35, x, 0, 0xe6e4dc); }
  if (f === 'colegio') { cebra(); placa('ninos', R + 0.75, 2.3, 14); }
  if (f === 'obras') { placa('obras', R + 0.75, 1.5, 6); for (let k = 0; k < 14; k++) { const x = R - 0.25 + 0.4 * Math.min(1, k / 5) * -0.2, z = -k * 3; o.box('prop', x, 0.02, z, 0.36, 0.05, 0.36, 0x1b1c1d); o.cyl('prop', x, 0.06, z, 0.15, 0.035, 0.62, 0xe8501c, 12); o.cyl('prop', x, 0.3, z, 0.105, 0.075, 0.14, 0xf0efea, 12); } }
  if (f === 'tren') { for (const z of [-0.75, 0.75]) { o.box('metal', C, 0.005, z, W + 26, 0.05, 0.09, 0xb9bdc0); } o.box('hormigon', C, -0.03, 0, W + 1, 0.05, 3.2, 0xb7b2a6, { uv: 3 }); for (let x = L - 12; x < R + 12; x += 0.65) if (x < L - 0.5 || x > R + 0.5) o.box('prop', x, -0.04, 0, 0.24, 0.07, 2.5, 0x6b5a45);
    for (const [x, s] of [[L - 0.9, 1], [R + 0.9, -1]]) { o.cyl('metal', x, 0, 3, 0.05, 0.05, 2.7, 0x9a9da0); for (const a of [0.7, -0.7]) o.box('prop', x, 2.45, 3.05, 1.15, 0.13, 0.03, 0xf0efea, { rz: a }); o.box('prop', x + s * 0.3, 0, 2.2, 0.4, 1.1, 0.4, 0xd8d5cc); for (let k = 0; k < 7; k++) o.box('prop', x + s * 0.3, 1.1 + k * 0.6, 2.2, 0.09, 0.6, 0.09, k % 2 ? 0xf0efea : 0xb9141f); } }
  if (f === 'peaje') { o.box('pint', C, 5.2, 0, W + 20, 0.8, 9, 0xf1f1ec); o.box('pint', C, 5.35, 0, W + 20.1, 0.3, 9.1, 0x0b4fa0); for (let k = -3; k <= 3; k++) { const x = 1.85 + (k + 0.5) * 4.4; o.box('hormigon', x, 0, 0, 1.3, 0.22, 11, 0xd8d4ca, { uv: 3 }); o.box('pint', x, 0.2, 0, 1.15, 1.0, 2.8, 0xe9e8e2); o.box('cristal', x, 1.2, 0, 1.1, 1.1, 2.7, 0x46565d); o.box('pint', x, 2.3, 0, 1.25, 0.2, 3, 0xd9a520); o.cyl('metal', x, 2.5, 0, 0.12, 0.12, 2.7, 0x9a9da0); } for (let k = -2; k <= 2; k++) { const x = 1.85 + k * 4.4; o.box('luz', x, 5.12, 4.4, 0.7, 0.05, 0.5, 0xeaf6ff); } }
  o.fin(G); return G;
}
export const quita = G => G.traverse(m => { if (m.geometry && !m.userData.comun) m.geometry.dispose(); if (m.userData.propio && m.material) m.material.dispose(); });

// Lo que ve la cámara, sin etiquetas. Cada uno lleva su propio material para poder aparecer y desaparecer poco a poco.
let PER = null; const az = rng(77);
export function visto(k) {
  const G = new THREE.Group(), pon = (g, m, comun) => { const x = new THREE.Mesh(g, m); x.castShadow = true; x.frustumCulled = false; x.userData.comun = comun; x.userData.propio = true; G.add(x); return x; };
  const mat = (o = {}) => bend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, envMapIntensity: 0.6, ...o }));
  if (k === 'coche') { const c = coches(); pon(c.body, bend(new THREE.MeshPhysicalMaterial({ color: PINT[(az() * PINT.length) | 0], roughness: 0.35, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.9 })), true); pon(c.rest, bend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, envMapIntensity: 0.9 })), true); return G; }
  const o = new Obra({ x: mat() }), junta = () => { const L = Object.values(o.L).flat(); o.L = { x: L }; o.fin(G); G.traverse(m => { m.userData.propio = true; }); return G; };
  if (k === 'camion') { camion(o, 0, 0, 0xe9e8e2, [0xb23a26, 0x4d6f8c, 0x3c5a45][(az() * 3) | 0]); return junta(); }
  const cuerpo = (y, z, col) => { const esf = (r, x, yy, zz, c, sx = 1, sy = 1, sz = 1) => { const g = new THREE.SphereGeometry(r, 14, 10); g.scale(sx, sy, sz); g.translate(x, yy, zz); o.add('x', g, c); }; esf(0.115, 0, y + 1.62, z, 0xc99a7c, 0.88, 1.1, 1); esf(0.12, 0, y + 1.66, z + 0.015, 0x3a2a20, 0.92, 0.95, 1); esf(0.2, 0, y + 1.2, z, col, 1, 1.5, 0.62); esf(0.17, 0, y + 0.93, z, 0x2b3240, 1, 0.8, 0.7); for (const s of [-1, 1]) esf(0.055, s * 0.225, y + 1.13, z + 0.03, col, 1, 4.6, 1); };
  const cols = [0x4a6fa5, 0x8c3b34, 0x4d6b4a, 0x35383d, 0xb58a3a];
  if (k === 'persona') { cuerpo(0, 0, cols[(az() * 5) | 0]); for (const s of [-1, 1]) { o.cyl('x', s * 0.09, 0.05, s * 0.09, 0.055, 0.085, 0.82, 0x2b3240, 8); o.box('x', s * 0.09, 0, s * 0.09 - 0.05, 0.09, 0.07, 0.25, 0x1b1c1e); } return junta(); }
  cuerpo(-0.12, 0.1, cols[(az() * 5) | 0]); for (const z of [-0.55, 0.55]) { const g = new THREE.TorusGeometry(0.31, 0.035, 8, 22); g.rotateY(Math.PI / 2); g.translate(0, 0.345, z); o.add('x', g, 0x17181a); } o.box('x', 0, 0.42, 0, 0.09, 0.4, 0.75, 0x7a2b26); o.box('x', 0, 0.98, -0.45, 0.55, 0.04, 0.04, 0x1b1c1e); for (const s of [-1, 1]) o.box('x', s * 0.12, 0.35, 0.02, 0.1, 0.5, 0.14, 0x2b3240); return junta();
}
export function funde(G, op) { G.traverse(m => { if (m.material) { m.material.transparent = op < 1; m.material.opacity = op; m.material.depthWrite = op > 0.6; } }); }

// Lluvia y nieve alrededor del coche
export class Cielo {
  constructor(s) {
    const N = 1300, p = new Float32Array(N * 6), q = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const x = 1.85 + (Math.random() - 0.5) * 30, y = Math.random() * 14, z = (Math.random() - 0.5) * 40 - 6; p.set([x, y, z, x, y - 0.35, z + 0.05], i * 6); q.set([x, y, z], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.lluvia = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xcfdae6, transparent: true, opacity: 0.4, fog: false }));
    const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.BufferAttribute(q, 3)); const t = canvasTex(32, 32, c => { const r = c.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(0.4, 'rgba(255,255,255,.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, 32, 32); });
    this.nieve = new THREE.Points(h, new THREE.PointsMaterial({ map: t, color: 0xffffff, size: 0.13, transparent: true, opacity: 0.95, depthWrite: false, fog: false }));
    for (const o of [this.lluvia, this.nieve]) { o.frustumCulled = false; o.visible = false; s.add(o); }
  }
  step(dt, t, v) {
    if (this.lluvia.visible) { const a = this.lluvia.geometry.attributes.position, p = a.array; for (let i = 0; i < p.length; i += 6) { p[i + 1] -= 14 * dt; p[i + 4] -= 14 * dt; p[i + 2] += v * dt; p[i + 5] += v * dt; if (p[i + 1] < 0 || p[i + 2] > 14 || p[i + 2] < -27) { const y = p[i + 1] < 0 ? 12 + Math.random() * 2 : p[i + 1], z = p[i + 2] > 14 ? p[i + 2] - 40 : p[i + 2] < -27 ? p[i + 2] + 40 : p[i + 2]; p[i + 1] = y; p[i + 4] = y - 0.35 - Math.abs(v) * 0.02; p[i + 2] = z; p[i + 5] = z + 0.05 + v * 0.025; } } a.needsUpdate = true; }
    if (this.nieve.visible) { const a = this.nieve.geometry.attributes.position, p = a.array; for (let i = 0; i < p.length; i += 3) { p[i + 1] -= 1.1 * dt; p[i] += Math.sin(t + i) * 0.3 * dt; p[i + 2] += v * dt; if (p[i + 1] < 0) p[i + 1] = 13 + Math.random(); if (p[i + 2] > 14) p[i + 2] -= 40; else if (p[i + 2] < -27) p[i + 2] += 40; } a.needsUpdate = true; }
  }
}
