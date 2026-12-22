// Ávila de verdad en 3D (v86): calles, curvas, cruces, rotondas, muralla y edificios de OpenStreetMap, en su sitio y a su
// tamaño (las fachadas son inventadas). La Voyager se queda quieta y es la ciudad la que gira y se mueve a su alrededor.
// Los datos están en ciudad/ (hechos con tools/ciudad) y se bajan por trozos; ruta.js dice por qué calle vas.
import * as THREE from 'three';
import { Mundo, CAMS } from './mundo.js?v=88';
import { rng, canvasTex, bend, mergeG } from './comun.js?v=88';
import { Obra, materiales, adoquin, asfalto, GRIS, farola, coches, PINT } from './escenarios.js?v=88';
import { SENAL, tex, quita } from './cosas.js?v=88';
import { Ruta } from './ruta.js?v=88';

const DATOS = 1;   // súbelo al rehacer la carpeta ciudad/
const PI = Math.PI, ENT = { urb: true, ciudad: true, veg: [0, 0, 0, 0, 0, 0], bend: 0, niebla: 0.0042 }, VER = 300, OLV = 420, CX = 1.85;
const i16 = b => new Int16Array(Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer), u16 = b => new Uint16Array(Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer);
// los datos se guardan en el aparato: la segunda vez no hacen falta ni datos ni cobertura
async function baja(f) {
  const u = `ciudad/${f}.json?v=${DATOS}`; let c = null; try { c = await caches.open('ciudad-' + DATOS); const r = await c.match(u); if (r) return r.json(); } catch {}
  const r = await fetch(u); if (!r.ok) throw new Error(f + ' ' + r.status); if (c) try { await c.put(u, r.clone()); } catch {} return r.json();
}
// altura de cada suelo, metros de cada baldosa
const CAPA = { asf: [0, 9], adq: [0, 5], tie: [0, 7.5], ace: [0.13, 2], pav: [0.125, 4], ces: [0.12, 5], sue: [-0.03, 7.5], isl: [0.17, 5] };

export class Ciudad extends Mundo {
  // Se baja el mapa de calles; mientras tanto (o si falla) siguen los paisajes de siempre
  prepara() { this.trozo = new Map(); this.viva = new Map(); return this.lista = baja('calles').then(D => { this.hay = new Set(D.t); this.C = D.C; this.B = D.B; this.ruta = new Ruta(D); return true; }).catch(e => { console.log('ciudad', e.message); return false; }); }
  // los trozos de alrededor de un punto; devuelve true si los más cercanos ya están
  pide(x, y) {
    const L = this.C * this.B; let ok = true; for (const [dx, dy] of [[0, 0], [-VER, 0], [VER, 0], [0, -VER], [0, VER], [-VER, -VER], [VER, VER], [-VER, VER], [VER, -VER]]) { const k = Math.floor((x + dx) / L) + '_' + Math.floor((y + dy) / L); if (!this.hay.has(k)) continue; const t = this.trozo.get(k);
      if (!t || (t.mal && Date.now() - t.mal > 15000)) { const q = { c: null }; this.trozo.set(k, q); baja(k).then(c => { q.c = c; }, () => { q.mal = Date.now(); }); if (!dx && !dy) ok = false; } else if (!t.c && !dx && !dy) ok = false; }
    if (this.trozo.size > 16) for (const k of this.trozo.keys()) { const [i, j] = k.split('_').map(Number); if (Math.hypot((i + 0.5) * L - x, (j + 0.5) * L - y) > 1300) this.trozo.delete(k); } return ok;
  }
  // ¿se puede enseñar ya la calle de verdad donde estás?
  ciudadLista() { const R = this.ruta; if (!R || !R.vale() || !R.X1) return false; const [x, y] = R.pos(); return this.pide(x, y); }
  setEsc(n) {
    const c = n === 'ciudad'; if (this.viva) this.viva.clear(); this.vec = null; for (const m of this.mtn) { if (!m.children.length) { const k = m.clone(); k.scale.z = -1; m.add(k); } m.children[0].visible = c; m.rotation.y = 0; } this.sky.rotation.y = 0;
    if (!c) return super.setEsc(n); (this.cosas || []).forEach(o => { this.s.remove(o); quita(o); }); this.cosas = [];
    if (this.mundoG) { this.s.remove(this.mundoG); this.mundoG.traverse(o => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); }); }
    this.E = ENT; this.esc = n; this.rot = null; this.ch = []; this.dist = 0; this.sky.visible = true; this.mtn.forEach(m => { m.scale.y = 1; m.position.y = 0; }); this.s.add(this.mundoG = new THREE.Group()); this.suelos(); this.firme.busca(this.mundoG); this.setHora(this.hora); this.lag = null; this.des = null; this.zl = null; this.cam0 = null; this.nf0 = 0; this.cerca(9);
  }
  suelos() {
    if (!this.mat) { const M = materiales(), S = (o, n) => bend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, envMapIntensity: 0.45, ...o }), '', false, n), T = (w, f, s) => canvasTex(w, w, (g, a, b) => f(g, a, b, rng(s), a / 5, b / 5), { repeat: true, aniso: 16 });
    this.mat = { asf: S({ map: canvasTex(1024, 1024, (g, w, h) => asfalto(GRIS, [], 0)(g, w, h, rng(7), w / 9, h / 9), { repeat: true, aniso: 16 }) }, 0.3), adq: S({ map: T(1024, adoquin(['#8f897d', '#a09a8c', '#7d776c', '#aaa292', '#8a8172'], 0.2, 0.125, '#57524a'), 7), roughness: 0.8 }, 0.3), tie: this.matT, ace: M.acera, pav: M.hormigon, ces: M.cesped, sue: this.matT, isl: M.cesped,
      raya: S({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.7 }, 0.4) }; }
    const base = new THREE.PlaneGeometry(9000, 9000); base.rotateX(-PI / 2); base.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12).fill(0.92), 3)); const u = base.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, u.getX(i) * 1200, u.getY(i) * 1200);
    const m = new THREE.Mesh(base, this.matT); m.position.y = -0.5; m.receiveShadow = false; this.mundoG.add(m);
  }
  // --- construye un cuadrado de 120 m
  celda(c) {
    const M = { ...materiales(), ...Object.fromEntries(Object.entries(this.mat).map(([k, m]) => ['s_' + k, m])) }, o = new Obra(M), R = rng((c.x * 7 + c.y * 13) | 0), G = new THREE.Group();
    const geo = (p, n, u, ix) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix); return g; };
    const up = (P, I, y, k, x0 = c.x, y0 = c.y) => { const n = P.length / 2, p = [], nn = [], u = [], ix = []; for (let i = 0; i < n; i++) { const e = P[i * 2] / 100, f = P[i * 2 + 1] / 100; p.push(e, y, -f); nn.push(0, 1, 0); u.push((x0 + e) / k, (y0 + f) / k); }
      for (let i = 0; i < I.length; i += 3) { const [a, b, d] = [I[i], I[i + 1], I[i + 2]], z = (P[b * 2] - P[a * 2]) * (P[d * 2 + 1] - P[a * 2 + 1]) - (P[b * 2 + 1] - P[a * 2 + 1]) * (P[d * 2] - P[a * 2]); z > 0 ? ix.push(a, b, d) : ix.push(a, d, b); } return geo(p, nn, u, ix); };
    for (const k in c.l) { const [y, t] = CAPA[k]; o.add('s_' + k, up(i16(c.l[k][0]), u16(c.l[k][1]), y, t), k === 'tie' ? 0xd8c9ae : k === 'pav' ? 0xd9d6cd : k === 'sue' ? 0xf1ecdc : 0xffffff); }
    // bordillos
    { const p = [], n = [], u = [], ix = []; for (const L of c.c) for (let i = 0; i + 3 < L.length; i += 2) { const [a, b, d, e] = L.slice(i, i + 4).map(q => q / 100), l = Math.hypot(d - a, e - b); if (l < 0.02) continue; const w = 0.09, nx = -(e - b) / l * w, ny = (d - a) / l * w;
        for (const s of [1, -1]) { const q = p.length / 3; p.push(a + nx * s, -0.05, -(b + ny * s), d + nx * s, -0.05, -(e + ny * s), d + nx * s, 0.16, -(e + ny * s), a + nx * s, 0.16, -(b + ny * s)); for (let k = 0; k < 4; k++) n.push(nx * s / w, 0, -ny * s / w); u.push(0, 0, l, 0, l, 0.2, 0, 0.2); s > 0 ? ix.push(q, q + 2, q + 1, q, q + 3, q + 2) : ix.push(q, q + 1, q + 2, q, q + 2, q + 3); }
        const q = p.length / 3; p.push(a - nx, 0.16, -(b - ny), d - nx, 0.16, -(e - ny), d + nx, 0.16, -(e + ny), a + nx, 0.16, -(b + ny)); for (let k = 0; k < 4; k++) n.push(0, 1, 0); u.push(0, 0, l, 0, l, 0.2, 0, 0.2); ix.push(q, q + 1, q + 2, q, q + 2, q + 3); } if (p.length) o.add('hormigon', geo(p, n, u, ix), 0xe4e0d6); }
    // rayas
    { const p = [], n = [], u = [], ix = []; for (let i = 0; i < c.m.length; i += 5) { const x = c.m[i] / 100, y = c.m[i + 1] / 100, a = c.m[i + 2] / 1000, L = c.m[i + 3] / 200, w = c.m[i + 4] / 200, ca = Math.cos(a), sa = Math.sin(a), q = p.length / 3; for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(x + ca * L * s - sa * w * t, 0.014, -(y + sa * L * s + ca * w * t)); n.push(0, 1, 0); u.push(0, 0); } ix.push(q, q + 1, q + 2, q, q + 2, q + 3); } if (p.length) o.add('s_raya', geo(p, n, u, ix), 0xe2e0d8); }
    // paredes de un contorno
    const pared = (mat, P, y0, y1, col, uu, vv, x = (i) => 0) => { const p = [], n = [], u = [], ix = [], N = P.length / 2; for (let i = 0; i < N; i++) { const j = (i + 1) % N, a = P[i * 2] / 100, b = P[i * 2 + 1] / 100, d = P[j * 2] / 100, e = P[j * 2 + 1] / 100, l = Math.hypot(d - a, e - b); if (l < 0.05) continue; const q = p.length / 3, U = uu ? (l < 2.2 ? 0 : Math.max(1, Math.round(l / 3)) / 4) : l / 12, o0 = uu ? 0 : (a + b) / 12; p.push(a, y0, -b, d, y0, -e, d, y1, -e, a, y1, -b); const nx = (e - b) / l, nz = (d - a) / l; for (let k = 0; k < 4; k++) n.push(nx, 0, nz); u.push(o0, 0, o0 + U, 0, o0 + U, vv, o0, vv); ix.push(q, q + 1, q + 2, q, q + 2, q + 3); } if (p.length) o.add(mat, geo(p, n, u, ix), col); };
    const COL = { revoco: [0xe9d9b4, 0xf1ead9, 0xdcc49a, 0xe6cfa9, 0xd9b48c, 0xefe3cb], piso: [0xffffff, 0xf0ddd0, 0xe6cbb8, 0xfff0e2, 0xd9c2b2], piedra: [0xf3e6c8, 0xe9dcc2], chapa: [0xe9ebec, 0xcfd6da, 0xd8d2c4] };
    for (const [k, f, P, I, t] of c.b) { const col = COL[k][(R() * COL[k].length) | 0]; let H;
      if (k === 'chapa') { H = 6.5; pared('chapa', P, 0, H, col, 0, 1); } else { const b = f || k === 'piso' ? 3.4 : 2.9; H = b + f * 3; pared(k + 'B', P, 0, b, col, 1, 1); if (f) pared(k === 'piedra' ? 'piedraV' : k, P, b, H, col, 1, f / 4); }
      if (t) { const g0 = o.L.teja ? o.L.teja.length : 0; o.tejado(0, 0, 0, t[4] + 0.7, t[3] + 0.5, 0.9 + t[4] * 0.2, [0xffffff, 0xf0e0d4, 0xe2cbbd][(R() * 3) | 0]); const g = o.L.teja[g0]; g.rotateY(t[2] - PI / 2); g.translate(t[0] - c.x, H - 0.06, -(t[1] - c.y)); o.add(k + 'B', up(P, I, H - 0.08, 400), 0x9a8a78); }
      else { o.add(k === 'chapa' || k === 'piso' ? 'hormigon' : 'teja', up(P, I, H, 4), k === 'piso' ? 0xb9b2a6 : 0xffffff); if (k !== 'chapa') pared('hormigon', P, H - 0.05, H + (k === 'piso' ? 0.75 : 0.15), k === 'piso' ? 0xd8cfc2 : 0xb08060, 0, 0.1); } }
    // muralla: el contorno es el del mapa, con sus cubos; en las puertas queda el paso abierto por debajo
    for (const [puerta, RS, P, I] of c.w) { const y0 = puerta ? 5.4 : -0.3, H = 11.5; o.add('piedra', up(P, I, H, 12), 0xd9ccb0); if (puerta) { const g = up(P, I, y0, 12), ix = g.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; o.add('piedra', g, 0x8f8672); }
      for (const Q of RS) { pared('piedra', Q, y0, H, 0xf3e6c8, 0, (H - y0) / 12); for (let i = 0; i < Q.length; i += 2) { const j = (i + 2) % Q.length, a = Q[i] / 100, b = Q[i + 1] / 100, d = Q[j] / 100, e = Q[j + 1] / 100, l = Math.hypot(d - a, e - b), borde = [0, this.C].some(z => (Math.abs(a - z) < 0.05 && Math.abs(d - z) < 0.05) || (Math.abs(b - z) < 0.05 && Math.abs(e - z) < 0.05)); if (borde || l < 0.9) continue; const n = Math.max(1, Math.round(l / 1.9)); for (let k = 0; k < n; k++) { const f = (k + 0.5) / n, nx = (e - b) / l * 0.3, ny = -(d - a) / l * 0.3; o.box('piedra', a + (d - a) * f - nx, H, -(b + (e - b) * f - ny), Math.min(1.05, l / n * 0.6), 1.3, 0.55, 0xf3e6c8, { uv: 12, ry: Math.atan2(e - b, d - a) }); } } } }
    // vegetación, farolas y señales
    const por = [[], [], [], []]; for (const [x, y, k] of c.t) por[k].push([x - c.x, 0, -(y - c.y), (k === 3 ? 0.75 : 0.85) + R() * 0.4, R() * 7]); por.forEach((l, i) => { if (l.length) { const t = this.arb[i]; o.inst(t.trunk, t.tm, l); o.inst(t.leaf, t.lm, l); } });
    const girar = (x, y, d, f) => { const n = {}; for (const k in o.L) n[k] = o.L[k].length; f(); for (const k in o.L) for (const g of o.L[k].slice(n[k] || 0)) { g.rotateY(d - PI / 2); g.translate(x - c.x, 0, -(y - c.y)); } };
    for (const [x, y, a, fina] of c.f) girar(x, y, a, () => farola(o, 0, 0, -1, 7, !!fina));
    const pl = {}; for (const [k, x, y, d, off, uno] of c.s) for (const dd of uno ? [d] : [d, d + PI]) girar(x, y, dd, () => { o.cyl('metal', off, 0, -0.05, 0.035, 0.035, k === 'semaforo' ? 2.5 : 2.65, 0x9a9da0, 8);
      if (k === 'semaforo') { o.box('prop', off, 2.4, 0, 0.34, 1.0, 0.26, 0x17191b); [[3.2, 0x5a1c17], [2.9, 0x54401a], [2.6, 0x35e08a]].forEach(([yy, q]) => { const g = new THREE.CircleGeometry(0.105, 16); g.translate(off, yy, 0.14); o.add('prop', g, q); }); }
      else { const g = new THREE.PlaneGeometry(0.72, 0.72); g.translate(off, 2.3, 0); (o.L['p_' + k] = o.L['p_' + k] || []); o.add('p_' + k, g); pl[k] = 1; const b = g.clone(); b.index.array.reverse(); b.translate(0, 0, -0.012); o.add('metal', b, 0x8c8f92); } });
    for (const k in pl) { M['p_' + k] = this['p_' + k] || (this['p_' + k] = (() => { const m = materiales().cartel(tex(k, SENAL[k])); m.alphaTest = 0.5; return m; })()); }
    o.fin(G); G.traverse(m => { if (m.isMesh) { m.frustumCulled = true; m.castShadow = m.castShadow && !Object.values(this.mat).includes(m.material); if (m.isInstancedMesh) m.computeBoundingSphere(); } }); if (c.l.asf) this.firme.pon(G, up(i16(c.l.asf[0]), u16(c.l.asf[1]), 0, 1)); G.position.set(c.x, 0, -c.y); return G;
  }
  // cuadrados cerca de donde vas: cada vez se construyen n, los más próximos primero
  cerca(n) {
    const R = this.ruta, C = this.C, s = R.s + 45, x = R.at(R.X1, s), y = R.at(R.Y1, s), L = [], d2 = c => Math.hypot(Math.max(c.x - x, 0, x - c.x - C), Math.max(c.y - y, 0, y - c.y - C)); this.pide(x, y); let c0 = 0;
    for (const [c, g] of this.viva) if (d2(c) > OLV) { this.mundoG.remove(g); g.traverse(m => { if (m.isInstancedMesh) m.dispose(); else if (m.isMesh) m.geometry.dispose(); }); this.viva.delete(c); c0 = 1; }
    for (const t of this.trozo.values()) if (t.c) for (const c of t.c) if (!this.viva.has(c)) { const d = d2(c); if (d < VER) L.push([d, c]); } L.sort((a, b) => a[0] - b[0]);
    for (const [, c] of L.slice(0, n)) { const g = this.celda(c); this.viva.set(c, g); this.mundoG.add(g); c0 = 1; } if (c0) this.firme.busca(this.mundoG); return L.length;
  }
  // los dos coches entre los que está aparcada
  vecinos() {
    const R = this.ruta; if (R.vecinos && R.vecinos.length && Math.hypot(R.vecinos[0][0] - R.pos()[0], R.vecinos[0][1] - R.pos()[1]) > 110) R.vecinos = null;
    const V = R.vecinos; if (V === this.vec) return; if (this.vecG) { this.vecG.parent && this.vecG.parent.remove(this.vecG); this.vecG = null; } this.vec = V; if (!V || !V.length) return;
    const c = coches(), o = new Obra(materiales()), L = V.map(([x, y, a]) => [x, 0, -y, 1, a - PI / 2]), k = V[0][0] | 0, P = V.map((_, i) => PINT[Math.abs(k + i * 5) % PINT.length]); o.inst(c.body, c.bm, L, P); o.inst(c.rest, c.rm, L); this.vecG = new THREE.Group(); o.fin(this.vecG); this.vecG.traverse(m => { m.frustumCulled = false; }); this.mundoG.add(this.vecG);
  }
  // ¿se mete la cámara en un edificio? devuelve hasta dónde llega la vista (0..1)
  libre(x0, y0, x1, y1) {
    let t = 1; const C = this.C; for (const c of this.viva.keys()) { if (Math.max(x0, x1) < c.x - 30 || Math.min(x0, x1) > c.x + C + 30 || Math.max(y0, y1) < c.y - 30 || Math.min(y0, y1) > c.y + C + 30) continue;
      const mira = P => { for (let i = 0, n = P.length; i < n; i += 2) { const j = (i + 2) % n, ax = P[i] / 100 + c.x, ay = P[i + 1] / 100 + c.y, bx = P[j] / 100 + c.x, by = P[j + 1] / 100 + c.y, dx = x1 - x0, dy = y1 - y0, ex = bx - ax, ey = by - ay, k = dx * ey - dy * ex; if (Math.abs(k) < 1e-6) continue; const u = ((ax - x0) * ey - (ay - y0) * ex) / k, v = ((ax - x0) * dy - (ay - y0) * dx) / k; if (u > 0 && u < t && v >= 0 && v <= 1) t = u; } };
      for (const b of c.b) mira(b[2]); for (const w of c.w) if (!w[0]) w[1].forEach(mira); } return t;
  }
  calzada() { if (this.esc !== 'ciudad') return super.calzada(); const w = this.ruta.via(); if (!w) return { L: -3.5, R: 3.5, C: 0, mia: [CX], suya: [] }; const o = this.ruta.off(w), c = CX - o; return { L: c - w.an / 2, R: c + w.an / 2, C: c, mia: [CX], suya: w.one ? [] : [c - o] }; }
  aparece(f, d) { if (this.esc !== 'ciudad') super.aparece(f, d); }   // en la ciudad las señales ya están en su sitio
  step(dt, t) {
    if (this.esc !== 'ciudad') return super.step(dt, t);
    const R = this.ruta; this.nf0 = (this.nf0 + 1) % 5; if (!this.nf0) this.cerca(1); this.vecinos(); const [x, y, a] = R.pos(), s = R.s;
    const g = this.mundoG, th = PI / 2 - a, c = Math.cos(th), q = Math.sin(th); g.rotation.y = th; g.position.set(CX - (x * c - y * q), 0, -(-x * q - y * c));
    this.sky.rotation.y = th; this.mtn.forEach(m => { m.rotation.y = th; }); const h = this.sky.material.uniforms.sunDir.value; this.sd = h.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), th);
    // la cámara mira hacia donde va la calle un poco más adelante: así la curva se ve venir
    let m = 0, w = 0; for (let d = -6; d <= 20; d += 2) { m += R.at(R.A1, s + d); w++; } const obj = m / w - R.rumbo(s), gira = Math.abs(R.at(R.A1, s + 26) - R.at(R.A1, s)) > 0.3; this.lag = this.lag == null || this.still ? obj : this.lag + (obj - this.lag) * Math.min(1, dt * 3);
    this.lag = THREE.MathUtils.clamp(this.lag, -0.42, 0.42);
    // si detrás hay una casa, busca otro ángulo desde el que se vea bien el coche; y si no lo hay, se acerca un poco
    const ve = d => { const b = a + this.lag + this.orb.a + d; return this.libre(x, y, x - Math.cos(b) * 13.6, y - Math.sin(b) * 13.6); };
    let lib = 1, des = 0; if (this.view === 'detras') { let mejor = -9; for (const d of [0, 0.18, -0.18, 0.36, -0.36, 0.54, -0.54]) { const l = ve(d), n = l - Math.abs(d) * 0.35 - Math.abs(d - (this.des || 0)) * 0.12; if (n > mejor) { mejor = n; des = d; lib = l; } if (l === 1 && !d) break; } }
    this.des = this.des == null || this.still ? des : this.des + (des - this.des) * Math.min(1, dt * 2.5); const lagV = this.lag + this.des;
    const k = Math.max(0.64, lib === 1 ? 1 : lib * 0.96); this.zl = this.zl == null || this.still ? k : this.zl + (k - this.zl) * Math.min(1, dt * (k < this.zl ? 5 : 1.5));
    // gira alrededor del coche (no de un punto de delante), y si hay una pared detrás se acerca y sube
    const V = CAMS.detras, j = this.zl, r = ([X, Y, Z], alto) => { const c1 = Math.cos(lagV), s1 = Math.sin(lagV); return [(X * c1 + Z * s1) * j, Y + alto, (-X * s1 + Z * c1) * j]; }; this.E = { ...ENT, giro: gira, cam: { ...V, p: r(V.p, (1 - j) * 2), l: r(V.l, 0), pt: r(V.pt, (1 - j) * 2.4), lt: r(V.lt, (j - 1) * 0.9) } };
    super.step(dt, t);
  }
}
