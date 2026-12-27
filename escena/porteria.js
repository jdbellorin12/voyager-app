// HECHO POR tools/ciudad/al_dia.py: no tocar a mano. Viene del modelo 3D de Ávila.
import * as THREE from 'three';
const rep = (n, a, d) => Array.from({ length: n }, (_, i) => a + i * d), cruz = (X, Z, f) => X.flatMap(x => Z.map(z => f(x, z)));
export const XV = p => p;
export const pon = (id, a, b, f, sal = .25) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y), L = +l.toFixed(2), n = [y / l * sal, -x / l * sal]; return { a: [a[0] + n[0], a[1] + n[1]], b: [b[0] + n[0], b[1] + n[1]], c: { id, s: [0, L], x: [0, L], fondo: .9, nit: .8, ...f(L) } }; };
const NAR = '#d68a68', NAR2 = '#b46c50', PAR = '#b0805c', ROS = '#b4715f', CRE = '#c9b79c', AMA = '#d8c8a2';
export const CHAPA = [];
const Z4 = rep(4, 4.95, 2.9), H4 = 16.5;
const lad = (col, h, o = {}) => ({ h, pared: col, mat: 'ladrillo', lado: col, ...o });
const w2 = L => lad(NAR, H4, { bajo: ['#e2d8c2', 3.8], alero: ['#d9d3c6', .7, .3], B: [[0, L, 3.8, 4.05, '#4a3a34', .12]],
  W: cruz([[4.6, 1.2], [7.2, .7], [8.8, 1.2], [14.2, 1], [15.6, 1.2]], Z4, ([x, w], z) => [x, z, w, 1.35, 'blancaM']), V: [[11, 13, 4.3, H4 - .2, .55, '#ecebe6', Z4.map(z => [.12, z - 4.2, 1.76, 1.4, 'blanca'])]],
  G: [[1, 1.4, 'reja'], [3.8, 1.4, 'reja'], [6.3, 1.7, 'puerta'], [8.2, 1.8, 'escap'], [10.8, 2.2, 'escap'], [14, 2.4, 'escap'], [17.6, 2, 'escap'], [20.2, 2, 'escap']], rot: [[10.6, 16.6, 3.2, .5, '#8c4a33', '']] });
const w2s = L => { const m = rep(6, 0, 16.6); return lad(NAR, H4, { nit: .55, bajo: ['#e2d8c2', 3.8], alero: ['#d9d3c6', .7, .3], B: [[0, L, 3.8, 4.05, '#4a3a34', .12]],
  W: cruz(m.flatMap(a => [[a + 1.6, 1.3], [a + 4.6, 1.3], [a + 8.8, .7], [a + 11.6, 2.4], [a + 15, 1.1]]).filter(([x, w]) => x + w < L - .4), Z4, ([x, w], z) => [x, z - (w > 2 ? .45 : 0), w, w > 2 ? 2.1 : 1.35, w > 2 ? 'hueco' : 'blancaM']),
  K: cruz(m.map(a => a + 11.1).filter(x => x + 3.4 < L), Z4, (x, z) => [x, z - .5, 3.4, 1, 'balc']), G: m.flatMap(a => [[a + 1, 4.2, 'escap'], [a + 6.6, 1.5, 'puerta'], [a + 9.6, 3, 'escap'], [a + 13.6, 2.4, 'cierre']]).filter(([x, w]) => x + w < L - .4) }); };
const w1n = L => lad('#cf8a68', H4, { nit: .6, bajo: ['#e4dccb', 4], alero: ['#d9d3c6', .8, .35], B: [[0, L, 3.95, 4.2, '#7a4a3a', .12]], W: cruz(rep(7, 1.8, 4.2), Z4, (x, z) => [x, z, 1.3, 1.4, 'blancaM']), G: [[1.4, 3, 'escap'], [6, 3, 'escap'], [11.6, 1.5, 'puerta'], [15, 3, 'escap'], [20, 3, 'cierre'], [25, 2.6, 'escap']] });
const w3e = L => lad(PAR, H4, { bajo: ['#94694c', 3.7, 'ladrillo'], alero: ['#7d5a44', .9, .35], B: [[0, L, 0, 1, '#a9a69e', .08], [0, L, 3.7, 4.25, '#8a5c41', .6], [3.8, 9.2, 3, 3.6, '#c5281f', .1]],
  W: cruz([[1.2, 1.2], [3.2, 1.2], [6.4, .7], [7.6, 1.2], [14.5, 1.2], [17, 1.2], [20.6, 1.6]], Z4, ([x, w], z) => [x, z, w, 1.35, 'alum']).concat(Z4.map((z, i) => [9.5, z - .4, 3, 2.1, i ? 'hueco' : 'blanca3'])), K: Z4.slice(1).map(z => [9.3, z - .5, 3.4, .7, 'gris']),
  G: [[1, 2, 'escap'], [4, 5, 'escap'], [9.6, 3.6, 'porton'], [14.2, 1.6, 'reja'], [16.4, 1.6, 'reja'], [18.6, 1.6, 'reja'], [21.2, 1.6, 'puerta']], rot: [[4.2, 8.8, 3.02, .55, '#c5281f', '']] });
const w3c = L => lad(PAR, H4, { bajo: ['#94694c', 3.7, 'ladrillo'], alero: ['#7d5a44', .9, .35], B: [[0, L, 0, 1, '#a9a69e', .08], [0, L, 3.7, 4.25, '#8a5c41', .6]], W: Z4.map(z => [.5, z - .1, L - 1, 1.55, 'alum']), G: [[1, 1.3, 'puerta']], rot: [[.2, L - .2, 3.05, .5, '#e6dcc0', '']] });
const w3s = L => lad(PAR, H4, { nit: .6, bajo: ['#94694c', 3.7, 'ladrillo'], alero: ['#7d5a44', .9, .35], B: [[0, L, 0, 1, '#a9a69e', .08], [0, L, 3.7, 4.25, '#8a5c41', .6]], W: cruz([1.4, 4, 7.4, 10.4, 13], Z4, (x, z) => [x, z, 1.3, 1.35, 'alum']), G: [[1.2, 2.6, 'escap'], [5, 1.4, 'puerta'], [7.6, 2.6, 'reja'], [11.6, 2.8, 'escap']] });
const ros = (id, ban, bal, G, o = {}) => L => (bal.forEach(([x, w], i) => Z4.forEach((z, j) => CHAPA.push([id, x, z - .5, w, 0, 1, 7, (i * 2 + j * 3 + id.length) % 5 === 0]))), { h: H4, pared: ROS, lado: ROS, bajo: ['#a96656', 3.6], alero: ['#8d8378', .55, .3], B: ban.map(x => [x - .12, x + 1.32, 4.1, H4 - .3, CRE, .05]), W: cruz(ban, Z4, (x, z) => [x, z, 1.2, 1.35, 'pers']).concat(cruz(bal, Z4, ([x, w], z) => [x + .3, z - .45, w - .6, 2.1, 'blanca3'])), G, ...o });
const w4a = ros('v4a', [.8, 2.6], [[5, 3.4], [9.4, 3.2]], [[.8, 1.2, 'reja'], [2.6, 1.2, 'reja'], [5, 1.6, 'puerta'], [7.6, 1.2, 'reja'], [10, 1.2, 'reja'], [12, 1.2, 'reja']]);
const w4b = ros('v4b', [.9, 7.9], [[3.4, 3.4]], [[.8, 3.2, 'escap'], [4.6, 1.3, 'puerta'], [6.6, 3, 'cierre']], { fondo: 11, B: [[.78, 2.22, 4.1, H4 - .3, CRE, .05], [7.78, 9.22, 4.1, H4 - .3, CRE, .05], [6.2, 7, 2.9, 3.5, '#d8dad8', .4], [2.6, 3.4, 2.9, 3.5, '#d8dad8', .4]] });
const w4c = ros('v4c', [1.2, 3.4, 17.6, 19.8], [[6.4, 3.3], [12.4, 3.3]], [[1.2, 1.2, 'reja'], [3.4, 1.2, 'reja'], [6.6, 1.2, 'reja'], [10.4, 1.5, 'puerta'], [13, 1.2, 'reja'], [17.6, 1.2, 'reja'], [19.8, 1.2, 'reja']]);
const w4n = L => ({ ...ros('v4norte', [1.2, 14.6], [[5, 3], [9.6, 3]], [[1.2, 1.2, 'reja'], [5.6, 1.2, 'reja'], [8.4, 1.4, 'puerta'], [11, 1.2, 'reja'], [14.6, 1.2, 'reja']])(L), nit: .5 });
const E0 = 2.6, EP = 2.76, Z5 = rep(5, E0, EP), H5 = E0 + 5 * EP + .15, VU = .95;
const cu = [[0, 6.4], [9.4, 21.4], [24.4, 36.3], [39.4, 51.5], [54.6, 60.8]];
const vent = (x, w, k = 'blanca', a = 0) => [x, a, w, k];
const cuerpo = ([p, q], i) => { const w = q - p, lar = w > 8, ws = [], X = lar ? [[2, 1.7], [4.5, 4.2], [9.4, 1.8]] : [[1.6, 3.6]];
  Z5.forEach((z, j) => { for (const [x, l] of X) { const g = l > 3; ws.push([x + .25, z + .12 - E0, l - .5, g ? 2.35 : 2.2, g ? 'hueco' : 'blanca']); CHAPA.push(['e1chapas', p + x, z, l, VU, g ? .85 : .6, (i * 5 + j * 3 + x * 7 | 0) % 7, g && (i * 3 + j * 5) % 7 < 4]); } if (!lar) ws.push([5.45, z + .95 - E0, .7, 1.2, 'blanca']); });
  return [p, q, E0, H5, VU, NAR, ws, 'ladrillo']; };
const e1 = L => lad(NAR, H5, { bajo: [NAR2, 2.5, 'ladrillo'], alero: ['#9a5238', 1.5, .3], V: cu.map(cuerpo), B: cu.flatMap(([p, q]) => [[p, p + 1.3, E0, H5, '#c87653', VU + .3]]), W: cruz([[6.9, .9], [8.2, .9], [21.9, .9], [23.2, .9], [36.9, .9], [38.1, .9], [52, .9], [53.3, .9]], Z5, ([x, w], z) => [x, z + .9, w, 1.3, 'blanca']).concat(cu.flatMap(([p, q]) => rep(Math.floor((q - p) / 3), p + 1, 3).map(x => [x, .9, 1.4, .9, 'reja']))),
  G: [[7.2, 1.4, 'puerta'], [22.2, 1.4, 'puerta'], [37.2, 1.4, 'puerta'], [52.3, 1.4, 'puerta']] });
const e1s = k => L => { const X = [[.5, 1.8], [3, 1.8], [8.6, 1.8]].filter(([x, w]) => x + w < L); Z5.forEach((z, j) => X.forEach(([x, l], i) => CHAPA.push([k, x, z, l, 0, .75, (i * 3 + j * 2) % 7, (i + j) % 4 === 0])));
  return lad(NAR, H5, { nit: .6, bajo: [NAR2, 2.5, 'ladrillo'], alero: ['#9a5238', .7, .3], B: [[5.4, 6.4, E0, H5, '#c87653', .3]], W: cruz(X, Z5, ([x, w], z) => [x + .2, z + .1, w - .4, 2.2, 'blanca']).concat(Z5.map(z => [6.9, z + .95, .9, 1.2, 'blanca'])), G: [[1, 1.4, 'reja'], [3.4, 2.6, 'porton'], [8.8, 1.4, 'reja']] }); };
const E3 = rep(4, 3.7, 2.95), HE = 3.7 + 4 * 2.95 + .2;
const e2 = (k, X, n) => L => { E3.forEach((z, j) => X.forEach((x, i) => CHAPA.push([k, x - .15, z, 1.7, 0, .65, (i * 2 + j * 3) % 7, false]))); return lad(NAR, HE, { bajo: [NAR2, 3.5, 'ladrillo'], alero: ['#9a5238', .8, .3], W: cruz(X, E3, (x, z) => [x, z + .1, 1.4, 2.2, 'blanca']).concat(n.flatMap(x => E3.map(z => [x, z + 1, .8, 1.2, 'blanca'])), X.map(x => [x + .1, 1.6, 1.2, .8, 'reja'])) }); };
const e2h = L => lad(NAR, HE, { bajo: [NAR2, 3.5, 'ladrillo'], alero: ['#9a5238', .8, .3], W: E3.map(z => [.4, z + .1, L - .8, 2.2, 'hueco']), K: E3.map(z => [0, z, L, .9, 'hierro']) });
const e2s = L => (E3.forEach((z, j) => { CHAPA.push(['e2portal', -.7, z, 4.8, 0, 1.1, j % 2, false]); [6.2, 13.4].forEach((x, i) => CHAPA.push(['e2portal', x, z, 1.8, 0, .65, (i + j) % 7, false])); }), lad(NAR, HE, { nit: .6, bajo: [NAR2, 3.5, 'ladrillo'], alero: ['#9a5238', .8, .3], W: cruz([[.4, 3.2], [6.4, 1.4], [10, 1.4], [13.6, 1.4], [17.4, 1.4]], E3, ([x, w], z) => [x, z + .1, w, 2.2, w > 3 ? 'blanca3' : 'blanca']), G: [[2, 1.8, 'reja'], [6.4, 1.4, 'reja'], [10, 1.4, 'puerta'], [14, 1.4, 'reja'], [17.6, 1.4, 'reja']] }));
const F4 = [4.3, 7.2, 10.1], n1_ = k => L => ({ h: 12.12, pared: AMA, lado: AMA, nit: k, bajo: ['#cfae90', 3.1], alero: ['#f1efe8', .7, .2], teja: 0, B: [[0, L, 0, .9, '#a8a49a', .05], [10.05, 11.15, 4, 11.8, '#b9c3c4', .04]],
  W: cruz([1, 3.2, 5.6, 15.3, 17.6].filter(x => x < L - 1.2), F4, (x, z) => [x, z, 1.05, 1.25, 'pers']).concat(cruz([7.9, 12.7], F4, (x, z) => [x, z - .75, 1.1, 2.1, 'blanca']), rep(9, 4.1, .85).map(z => [10.2, z, .8, .75, 'alum'])), K: cruz([7.5, 12.3], F4, (x, z) => [x, z - .8, 1.9, .8, 'hierro']),
  G: [[.4, 1.6, 'porton'], [5.6, 1.1, 'reja'], [7.9, 1.1, 'reja'], [10, 1.3, 'puerta'], [12.8, 1.1, 'reja'], [15.4, 1.1, 'reja'], [17.7, 1.1, 'reja']].filter(([x, w]) => x + w < L), rot: [[2.2, 4, .4, 2.3, '#a4452f', '']] });
export const n1 = n1_;
export const anexo = L => ({ h: 3.6, pared: '#ecebe5', lado: '#e2e0d8', nit: .5, fondo: 7, bajo: ['#ecebe5', 3.4], alero: ['#d9d3c6', .3, .2], G: [[1, 1.2, 'reja'], [3.6, 1.2, 'reja'], [6.2, 1.2, 'reja']] });
export const PORTERIA = [
  pon('v1plaza', [362.2, 324], [331.9, 325.3], w1n),
  pon('v2norte', [361.5, 343.1], [361.5, 365.9], w2), pon('v2plaza', [259.6, 349.4], [360.9, 343.1], w2s),
  pon('v3tiendas', [360.8, 380.4], [360, 404.4], w3e), pon('v3chaflan', [358.4, 378], [360.8, 380.4], w3c), pon('v3lateral', [342.5, 379.1], [358.4, 378], w3s),
  pon('v4a', [360, 404.5], [359.6, 417.9], w4a), pon('v4b', [359.6, 417.9], [359.4, 428.5], w4b), pon('v4c', [359.4, 428.5], [358.9, 452.6], w4c), pon('v4norte', [358.9, 452.6], [341.1, 452.3], w4n),
  pon('e1chapas', [379.75, 415.7], [380, 355], e1), pon('e1sur', [380.4, 355], [392, 355.1], e1s('e1sur')), pon('e1sur2', [395.1, 355.2], [405.5, 355.4], e1s('e1sur2')),
  pon('e2norte', [378.8, 451.1], [378.8, 440.6], e2('e2norte', [1.9, 6, 8.6], [4.4])), pon('e2hueco', [379.45, 440.6], [379.45, 437.1], e2h), pon('e2sur', [378.8, 437.1], [378.7, 425.8], e2('e2sur', [2, 6.5], [4.6])), pon('e2portal', [378.7, 425.8], [399.9, 425.9], e2s),
  pon('n1oeste', [320.3, 465.5], [339.3, 465.6], n1(.55)), pon('n1medio', [339.3, 465.6], [358.4, 465.7], n1(.8)), pon('n1este', [358.4, 465.7], [377.6, 465.8], n1(.8)), pon('n2', [386.6, 465.8], [406, 465.9], n1(.55)), pon('n2este', [406, 465.9], [425, 465.9], n1(.45)), pon('nanexo', [377.7, 466.2], [386.5, 466.2], anexo)];
const COL = [0xa3aca4, 0x94a3a6, 0xb7bdb6, 0x8f9c8e, 0xc9cdc9, 0x9aa79b, 0xa9b6ba, 0xece9e2, 0x59636b, 0x4b545b];
export function chapas(alt, mas = []) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 16; i++) { const q = g.createLinearGradient(i * 16, 0, i * 16 + 16, 0); q.addColorStop(0, '#fff'); q.addColorStop(.5, '#e4e4e4'); q.addColorStop(.8, '#a4a4a4'); q.addColorStop(1, '#fff'); g.fillStyle = q; g.fillRect(i * 16, 0, 16, 224); } g.fillStyle = '#ccc'; g.fillRect(0, 0, 256, 12);
  for (let i = 0; i < 4; i++) { const x = 256 + i * 64, q = g.createLinearGradient(x, 0, x + 40, 224); q.addColorStop(0, '#9fb0b9'); q.addColorStop(.5, '#5d6d76'); q.addColorStop(1, '#3d4950'); g.fillStyle = q; g.fillRect(x, 0, 64, 224); if (i % 3 === 1) { g.fillStyle = '#e9e4d6b0'; g.fillRect(x, 0, 64, 90); } g.strokeStyle = '#f4f4f1'; g.lineWidth = 9; g.strokeRect(x + 3, 4, 58, 216); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const p = [], n = [], u = [], k = [], cara = Object.fromEntries([...PORTERIA, ...mas].map(q => [q.c.id, q])), tint = new THREE.Color(), O = new Map();
  const base = f => { if (!O.has(f)) { const { a, b } = cara[f], l = Math.hypot(b[0] - a[0], b[1] - a[1]); O.set(f, [a, (b[0] - a[0]) / l, (b[1] - a[1]) / l, Math.max(alt(...a), alt(...b)) + .1]); } return O.get(f); };
  const cua = (f, Q, r, col) => { const [a, dx, dy, y0] = base(f), P = Q.map(([x, z, d]) => [a[0] + dx * x + dy * d, y0 + z, -(a[1] + dy * x - dx * d)]), A = new THREE.Vector3().subVectors(new THREE.Vector3(...P[1]), new THREE.Vector3(...P[0])), B = new THREE.Vector3().subVectors(new THREE.Vector3(...P[2]), new THREE.Vector3(...P[0])).cross(A).negate().normalize(), U = [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]; tint.set(col); for (const i of [0, 1, 2, 0, 2, 3]) { p.push(...P[i]); n.push(B.x, B.y, B.z); u.push(...U[i]); k.push(tint.r, tint.g, tint.b); } };
  const LI = [.004, .02, .008, .06], pl = (f, x0, x1, d0, d1, z, arriba, col) => cua(f, arriba ? [[x0, z, d1], [x1, z, d1], [x1, z, d0], [x0, z, d0]] : [[x0, z, d0], [x1, z, d0], [x1, z, d1], [x0, z, d1]], LI, col);
  for (const [f, x, z, w, d0, v, i, vid] of CHAPA) { const x1 = x + w, d = d0 + v, col = COL[i], on = Math.min(.5, w / 9), ol = v / 9;
    const caras = (z0, z1, rf, rl, cc) => { cua(f, [[x, z0, d], [x1, z0, d], [x1, z1, d], [x, z1, d]], rf, cc); cua(f, [[x, z0, d0], [x, z0, d], [x, z1, d], [x, z1, d0]], rl, cc); cua(f, [[x1, z0, d], [x1, z0, d0], [x1, z1, d0], [x1, z1, d]], rl, cc); };
    caras(z - .14, z + 1.02, [0, .13, on, 1], [0, .13, ol, 1], col); pl(f, x, x1, d0, d, z - .14, false, 0xb5aea2); if (!vid) { pl(f, x, x1, d0, d, z + .02, true, 0xa39c90); cua(f, [[x1, z, d - .02], [x, z, d - .02], [x, z + 1.02, d - .02], [x1, z + 1.02, d - .02]], [0, .13, on, 1], 0x8b918c); }
    else { caras(z + 1.02, z + 2.5, [.5, .13, 1, 1], [.5, .13, .625, 1], 0xffffff); pl(f, x, x1, d0, d, z + 2.5, true, 0xdedcd6); } }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); G.setAttribute('color', new THREE.Float32BufferAttribute(k, 3));
  const m = new THREE.Mesh(G, new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: .7, envMapIntensity: .5 })); m.castShadow = m.receiveShadow = true; return m;
}
