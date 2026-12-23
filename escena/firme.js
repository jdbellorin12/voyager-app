// Asfalto en mal estado. Va encima del firme de cada escenario, con dos capas que aparecen y desaparecen poco a poco:
// 1 = gastado (grietas selladas y parches viejos), 2 = roto (baches, piel de cocodrilo y gravilla suelta).
import * as THREE from 'three';
import { LEN, rng, canvasTex, bend } from './comun.js?v=101';

const AN = 12, LA = 30, W = 1024, H = 2048, X0 = -6;      // la baldosa: 12 m de ancho por 30 m de largo (LA divide a LEN)
const TAU = Math.PI * 2;

// Dibuja lo mismo en el lienzo de color y en el de relieve, repetido arriba y abajo para que la baldosa case
function pintar(nivel) {
  const R = rng(nivel * 40 + 3), ops = [];
  const poli = (x, y, rx, ry, n, irr) => { const f = R() * 7, p = Array.from({ length: n }, (_, i) => { const a = i / n * TAU, k = 1 - irr / 2 + irr * R() + 0.1 * Math.sin(a * 3 + f); return [x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k]; }); return p; };
  const curva = (g, p) => { g.beginPath(); for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; i ? g.quadraticCurveTo(a[0], a[1], m[0], m[1]) : g.moveTo(m[0], m[1]); } const a = p[0], b = p[1]; g.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); g.closePath(); };
  const linea = (g, p) => { g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); };
  const suave = (g, p) => { g.beginPath(); g.moveTo(...p[0]); for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); };
  const motas = (p, n, r0, r1) => { const c = p.reduce((a, b) => [a[0] + b[0] / p.length, a[1] + b[1] / p.length], [0, 0]); return Array.from({ length: n }, () => { const i = (R() * p.length) | 0, u = p[i], w = p[(i + 1) % p.length], f = R(), q = [u[0] + (w[0] - u[0]) * f, u[1] + (w[1] - u[1]) * f], k = Math.sqrt(R()); return [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k, r0 + R() * (r1 - r0), R()]; }); };
  const parche = (x, y, w, h, tono) => { const e = () => (R() - 0.5) * 0.12, p = [[x - w / 2 + e(), y - h / 2 + e()], [x + e(), y - h / 2 + e()], [x + w / 2 + e(), y - h / 2 + e()], [x + w / 2 + e(), y + h / 2 + e()], [x + e(), y + h / 2 + e()], [x - w / 2 + e(), y + h / 2 + e()]], m = motas(p, 420 * w * h, 0.006, 0.018);
    ops.push((g, z) => { linea(g, p); g.closePath(); g.fillStyle = z ? '#a0a0a0' : tono; g.fill(); if (!z) for (const [a, b, r, k] of m) { g.fillStyle = k < 0.5 ? 'rgba(150,148,142,.35)' : 'rgba(18,18,20,.4)'; g.fillRect(a, b, r * 1.6, r * 1.6); } g.lineJoin = 'round'; g.lineWidth = 0.05; g.strokeStyle = z ? '#606060' : 'rgba(24,24,26,.7)'; g.stroke(); }); };
  const grieta = (x, y, largo, dir, sellada) => { const p = [[x, y]]; for (let s = 0; s < largo; s += 0.28) { x += Math.cos(dir) * 0.28 + (R() - 0.5) * 0.26; y += Math.sin(dir) * 0.28 + (R() - 0.5) * 0.16; p.push([x, y]); }
    ops.push((g, z) => { (sellada ? suave : linea)(g, p); g.lineJoin = g.lineCap = 'round'; if (sellada) { g.lineWidth = 0.085; g.strokeStyle = z ? '#8c8c8c' : 'rgba(22,22,24,.86)'; g.stroke(); } else { g.lineWidth = 0.055; g.strokeStyle = z ? '#909090' : 'rgba(150,146,138,.28)'; g.stroke(); g.lineWidth = 0.022; g.strokeStyle = z ? '#101010' : 'rgba(14,14,15,.95)'; g.stroke(); } }); };
  const cocodrilo = (x, y, rx, ry) => { const S = []; for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) { const a = [i * 0.17 + (j & 1) * 0.085 + (R() - 0.5) * 0.1, j * 0.15 + (R() - 0.5) * 0.09]; S.push([a, i, j]); }
    const at = (i, j) => S[(j + 8) * 17 + i + 8], L = []; for (const [a, i, j] of S) for (const [u, v] of [[1, 0], [j & 1 ? 0 : -1, 1], [j & 1 ? 1 : 0, 1]]) { if (Math.abs(i + u) > 8 || j + v > 8) continue; const b = at(i + u, j + v)[0], k = ((a[0] + b[0]) / 2 / rx) ** 2 + ((a[1] + b[1]) / 2 / ry) ** 2; if (k < 0.7 + R() * 0.45 && R() < 0.86) L.push([a, b, k]); }
    ops.push((g, z) => { const gr = g.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry)); if (!z) { gr.addColorStop(0, 'rgba(40,39,38,.42)'); gr.addColorStop(1, 'rgba(40,39,38,0)'); g.fillStyle = gr; g.fillRect(x - 3, y - 3, 6, 6); } g.lineCap = 'round'; g.strokeStyle = z ? '#303030' : 'rgba(17,17,18,.8)'; for (const [a, b, k] of L) { g.lineWidth = 0.019 - 0.009 * Math.min(1, k); g.beginPath(); g.moveTo(x + a[0], y + a[1]); g.lineTo(x + b[0], y + b[1]); g.stroke(); } }); };
  const bache = (x, y, r) => { const n = 13, base = poli(x, y, r, r * (1 + R() * 0.35), n, 0.42), c = k => base.map(([a, b]) => [x + (a - x) * k, y + (b - y) * k]), fuera = c(1.16), dentro = c(0.8), suelta = motas(c(1.9), 90 + 190 * r, 0.006, 0.02), fondo = motas(dentro, 500 * r, 0.008, 0.028);
    ops.push((g, z) => {
      if (z) { [[fuera, '#787878'], [base, '#505050'], [c(0.92), '#303030'], [dentro, '#101010']].forEach(([p, k]) => { curva(g, p); g.fillStyle = k; g.fill(); }); return; }
      curva(g, fuera); g.fillStyle = 'rgba(124,120,112,.62)'; g.fill(); curva(g, base); g.fillStyle = '#4a4640'; g.fill();
      g.save(); curva(g, base); g.clip(); g.fillStyle = '#25221f'; curva(g, c(0.97)); g.fill(); g.translate(0.03, 0.075); curva(g, dentro); g.fillStyle = '#47413a'; g.fill(); g.restore();
      for (const [a, b, q, k] of fondo) { g.fillStyle = ['#635c50', '#37322d', '#7a7264', '#453f38'][(k * 4) | 0]; g.beginPath(); g.arc(a + 0.02, b + 0.05, q, 0, 7); g.fill(); }
      curva(g, base); g.lineWidth = 0.025; g.strokeStyle = 'rgba(16,15,14,.9)'; g.stroke();
      for (const [a, b, q, k] of suelta) { g.fillStyle = k < 0.5 ? 'rgba(138,133,122,.7)' : 'rgba(40,38,35,.8)'; g.beginPath(); g.arc(a, b, q, 0, 7); g.fill(); } }); };

  if (nivel === 1) {
    parche(2.6, 4.5, 1.3, 3.4, '#38383a'); parche(0.75, 15.5, 1.05, 2.1, '#434344'); parche(-2.4, 11, 1.7, 2.6, '#3b3b3d'); parche(-1.2, 24.5, 2.3, 1.2, '#414143'); parche(4.6, 21, 1.1, 2.4, '#3d3d3f'); parche(-4.6, 3.5, 1.2, 2.8, '#404042');
    for (const [x, y, l, d] of [[1.7, 1, 9, 1.55], [0.4, 20, 7, 1.62], [-1.6, 3, 7, 1.5], [-3.4, 15, 9, 1.6], [3.4, 11, 8, 1.5], [5, 5, 9, 1.57]]) grieta(x, y, l, d, true);
    for (const y of [8.6, 19, 27.5]) grieta(-5.6, y, 11, 0.02, y === 19);
    for (let k = 0; k < 16; k++) grieta(-5.5 + R() * 11, R() * LA, 1 + R() * 2.6, R() * 7, false); cocodrilo(0.85, 9.5, 0.5, 0.95); cocodrilo(-2.7, 21, 0.6, 0.9);
  } else {
    for (const [x, y, a, b] of [[0.9, 5, 0.9, 1.15], [2.9, 12.5, 0.8, 1.15], [1, 20, 0.7, 1.1], [2.8, 26.5, 0.9, 1.1], [-1, 9, 0.9, 1.1], [-2.8, 17.5, 0.9, 1.1], [-1, 27, 0.8, 1], [4.8, 7.5, 0.7, 1], [-4.8, 23, 0.8, 1.1]]) cocodrilo(x, y, a, b);
    parche(1.9, 16.2, 1.5, 1.3, '#353537'); parche(-1.7, 22.6, 1.5, 1.8, '#39393b'); for (let k = 0; k < 22; k++) grieta(-5.5 + R() * 11, R() * LA, 1.2 + R() * 3.4, R() * 7, false);
    for (const [x, y, r] of [[0.85, 5.1, 0.42], [1.35, 6.3, 0.2], [2.95, 12.6, 0.5], [2.45, 13.7, 0.19], [0.9, 20.2, 0.33], [2.75, 26.7, 0.46], [3.3, 25.6, 0.22], [1.7, 0.9, 0.24], [-1.05, 9.2, 0.45], [-2.75, 17.6, 0.5], [-1.9, 18.9, 0.24], [-1, 27, 0.36], [4.8, 7.6, 0.4], [-4.8, 23, 0.42], [-3.6, 3.2, 0.3]]) bache(x, y, r);
  }
  const lienzo = z => canvasTex(z ? W / 2 : W, z ? H / 2 : H, (g, w, h) => { if (z) { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); } for (const d of [-LA, 0, LA]) { g.setTransform(w / AN, 0, 0, h / LA, -X0 * w / AN, d * h / LA); ops.forEach(f => { g.save(); f(g, z); g.restore(); }); } }, { repeat: true, srgb: !z, aniso: z ? 4 : 16 });
  return bend(new THREE.MeshStandardMaterial({ map: lienzo(0), bumpMap: lienzo(1), bumpScale: nivel === 2 ? 5 : 2, transparent: true, depthWrite: false, roughness: 0.92, envMapIntensity: 0.4, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), '', false, 0.35);
}

export class Firme {
  constructor() { this.meta = 0; this.val = [0, 0]; this.mat = []; this.m = [[], []]; }
  // geo: geometría en metros, pegada al suelo; añade a G las dos capas. Las texturas solo se dibujan si hacen falta.
  pon(G, geo) { const p = geo.attributes.position, u = geo.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (p.getX(i) - X0) / AN, p.getZ(i) / LA); for (const k of [0, 1]) { const m = new THREE.Mesh(geo, this.mat[k] || Firme.vacio); m.position.y = 0.005 + k * 0.002; m.renderOrder = -0.9 + k * 0.1; m.receiveShadow = true; m.frustumCulled = false; m.visible = false; m.userData.firme = k; G.add(m); } }
  busca(G) { this.m = [[], []]; G.traverse(o => { if (o.userData.firme != null) this.m[o.userData.firme].push(o); }); this.aplica(); }
  // nivel: 0 bueno, 1 gastado, 2 roto
  set(nivel, ya) { this.meta = nivel; for (let k = 0; k < nivel; k++) if (!this.mat[k]) { this.mat[k] = pintar(k + 1); } if (ya) this.val = [+(nivel > 0), +(nivel > 1)]; this.aplica(); }
  aplica() { for (const k of [0, 1]) for (const o of this.m[k]) { o.visible = this.val[k] > 0.01 && !!this.mat[k]; if (this.mat[k]) { o.material = this.mat[k]; this.mat[k].opacity = this.val[k]; } } }
  step(dt) { let c = 0; for (const k of [0, 1]) { const q = this.meta > k ? 1 : 0, v = this.val[k]; if (v !== q) { c = 1; this.val[k] = q > v ? Math.min(q, v + dt / 1.2) : Math.max(q, v - dt / 1.2); } } if (c) this.aplica(); }
  // sacudida del coche para que se note lo que pisa
  bote(dist, v) { const a = (this.val[0] * 0.004 + this.val[1] * 0.012) * Math.min(1, v / 6); return a ? [a * (Math.sin(dist * 1.9) * 0.6 + Math.sin(dist * 4.3 + 1) * 0.4), a * 0.45 * Math.sin(dist * 2.7 + 2)] : [0, 0]; }
}
Firme.vacio = new THREE.MeshBasicMaterial({ visible: false });
