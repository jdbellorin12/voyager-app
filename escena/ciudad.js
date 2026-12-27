// Ávila de verdad en 3D (v86): calles, curvas, cruces, rotondas, muralla y edificios de OpenStreetMap, en su sitio y a su
// tamaño (las fachadas son inventadas). La Voyager se queda quieta y es la ciudad la que gira y se mueve a su alrededor.
// Las cuestas también son las de verdad (relieve láser MDT05 del IGN): el mundo sube y baja, y el coche se inclina con la calle.
// Las calles medidas con vídeo (celdas con z3) llevan el suelo punto a punto; sus fachadas, coches y árboles los pone avila.js.
// Los datos están en ciudad/ (hechos con tools/ciudad) y se bajan por trozos; ruta.js dice por qué calle vas.
import * as THREE from 'three';
import { Mundo, CAMS } from './mundo.js?v=117';
import { rng, canvasTex, bend, mergeG } from './comun.js?v=117';
import { Obra, materiales, adoquin, asfalto, GRIS, farola, coches, PINT } from './escenarios.js?v=117';
import { SENAL, tex, quita } from './cosas.js?v=117';
import { Ruta } from './ruta.js?v=117';
import { monumentos } from './monumentos.js?v=117';
import { Barrio, SUELO, suelosMedidos } from './avila.js?v=117';
import { Pie } from './pie.js?v=117';

const DATOS = 11;   // súbelo al rehacer la carpeta ciudad/
const PI = Math.PI, ENT = { urb: true, ciudad: true, veg: [0, 0, 0, 0, 0, 0], bend: 0, niebla: 0.0042 }, VER = 300, OLV = 420, CX = 1.85, Q = 15, NQ = 9;   // Q: el suelo son triángulos de 15 m, 8 × 8 por cuadrado (9 × 9 alturas)
// altura en un cuadrado, a x, y metros de su esquina (tools/ciudad corta los suelos por esos mismos triángulos)
const enRed = (h, x, y) => { const N = Math.sqrt(h.length), q = Q * (NQ - 1) / (N - 1), i = Math.min(N - 2, Math.max(0, Math.floor(x / q))), j = Math.min(N - 2, Math.max(0, Math.floor(y / q))), u = x / q - i, v = y / q - j, k = j * N + i, a = h[k], d = h[k + N + 1], b = u >= v ? h[k + 1] : h[k + N]; return (u >= v ? a + u * (b - a) + v * (d - b) : a + v * (b - a) + u * (d - b)) / 100; };
const i16 = b => new Int16Array(Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer), u16 = b => new Uint16Array(Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer);
// los datos se guardan en el aparato: la segunda vez no hacen falta ni datos ni cobertura
async function baja(f) {
  const u = `ciudad/${f}.json?v=${DATOS}`; let c = null; try { c = await caches.open('ciudad-' + DATOS); const r = await c.match(u); if (r) return r.json(); } catch {}
  const r = await fetch(u); if (!r.ok) throw new Error(f + ' ' + r.status); if (c) try { await c.put(u, r.clone()); } catch {} return r.json();
}
// paredes de una casa: [principio, fin, medianera]. X (casas del Catastro) = { r: dónde acaba cada contorno, o: paredes que no se ven, m: medianeras, n: tono }
const lados = (P, X) => { const L = [], o = new Set(X && X.o), m = new Set(X && X.m); let a = 0; for (const b of (X && X.r) || [P.length / 2]) { for (let i = a; i < b; i++) if (!o.has(i)) L.push([i, i + 1 < b ? i + 1 : a, m.has(i)]); a = b; } return L; };
const tono = (X, n, R) => { const r = R(); return X && X.n != null ? X.n % n : (r * n) | 0; };
// altura de cada suelo, metros de cada baldosa
const CAPA = { asf: [0, 9], adq: [0, 5], tie: [0, 7.5], ace: [0.13, 2], pav: [0.125, 4], ces: [0.12, 5], sue: [-0.03, 7.5], isl: [0.17, 5], ...SUELO };

export class Ciudad extends Mundo {
  // Se baja el mapa de calles; mientras tanto (o si falla) siguen los paisajes de siempre
  prepara() { this.trozo = new Map(); this.viva = new Map(); try { caches.keys().then(L => L.filter(k => /^ciudad-/.test(k) && k !== 'ciudad-' + DATOS).forEach(k => caches.delete(k)), () => {}); } catch {} return this.lista = baja('calles').then(D => { this.hay = new Set(D.t); this.C = D.C; this.B = D.B; this.lej = D.lejos; this.zonas = D.z; this.ruta = new Ruta(D); this.barrio = new Barrio(this, baja); this.pie = new Pie(this, baja, D.d); return true; }).catch(e => { console.log('ciudad', e.message); return false; }); }
  // los trozos de alrededor de un punto; devuelve true si los más cercanos ya están
  pide(x, y) {
    const L = this.C * this.B; let ok = true; for (const [dx, dy] of [[0, 0], [-VER, 0], [VER, 0], [0, -VER], [0, VER], [-VER, -VER], [VER, VER], [-VER, VER], [VER, -VER]]) { const k = Math.floor((x + dx) / L) + '_' + Math.floor((y + dy) / L); if (!this.hay.has(k)) continue; const t = this.trozo.get(k);
      if (!t || (t.mal && Date.now() - t.mal > 15000)) { const q = { c: null }; this.trozo.set(k, q); baja(k).then(c => { for (const v of c) if (v.z3) v.h = i16(v.h); q.h = new Map(c.map(v => [v.x + '_' + v.y, v.h])); q.c = c; }, () => { q.mal = Date.now(); }); if (!dx && !dy) ok = false; } else if (!t.c && !dx && !dy) ok = false; }
    if (this.trozo.size > 16) for (const k of this.trozo.keys()) { const [i, j] = k.split('_').map(Number); if (Math.hypot((i + 0.5) * L - x, (j + 0.5) * L - y) > 1300) this.trozo.delete(k); } return ok;
  }
  // metros de altura del suelo (sobre la cota de los datos) en un punto de la ciudad
  altura(x, y, solo) {   // solo = true: null si ahí no hay calles bajadas
    const C = this.C, i = Math.floor(x / C) * C, j = Math.floor(y / C) * C, t = this.trozo.get(Math.floor(x / C / this.B) + '_' + Math.floor(y / C / this.B)), h = t && t.h && t.h.get(i + '_' + j); if (h) return enRed(h, x - i, y - j); if (solo) return null;
    const L = this.lej; if (!L) return 0; const n = L.n, m = L.h.length / n, u = THREE.MathUtils.clamp((x - L.x) / L.d, 0, n - 1.001), v = THREE.MathUtils.clamp((y - L.y) / L.d, 0, m - 1.001), a = Math.floor(u), b = Math.floor(v), p = u - a, q = v - b, k = b * n + a; return (L.h[k] * (1 - p) + L.h[k + 1] * p) * (1 - q) + (L.h[k + n] * (1 - p) + L.h[k + n + 1] * p) * q;
  }
  enRed(h, x, y) { return enRed(h, x, y); }
  // altura del suelo en un punto de la escena, contando desde los pies del coche
  piso(X, Z) { if (this.esc !== 'ciudad' || !this.tr) return 0; const [c, s, px, pz, h] = this.tr, x = X - px, z = Z - pz; return this.altura(x * c - z * s, -(x * s + z * c)) - h; }
  // ¿se puede enseñar ya la calle de verdad donde estás?
  ciudadLista() { const R = this.ruta; if (!R || !R.vale() || !R.X1) return false; const [x, y] = R.pos(); return this.enZona(x, y) && this.pide(x, y); }
  enZona(x, y) { const L = this.C * this.B; return this.hay.has(Math.floor(x / L) + '_' + Math.floor(y / L)); }   // ¿hay datos de ese trozo?
  setEsc(n) {
    const c = n === 'ciudad'; this.tr = null; this.cuesta = null; if (this.car) { this.car.rotation.x = this.car.rotation.z = 0; this.contact.position.y = c ? 0.05 : 0.012; } if (this.viva) this.viva.clear(); this.vec = null; for (const m of this.mtn) { if (!m.children.length) { const k = m.clone(); k.scale.z = -1; m.add(k); } m.children[0].visible = c; m.rotation.y = 0; this.bruma(m, c); } this.sky.rotation.y = 0;
    if (!c) return super.setEsc(n); (this.cosas || []).forEach(o => { this.s.remove(o); quita(o); }); this.cosas = [];
    if (this.barrio) this.barrio.suelta(); if (this.pie) this.pie.suelta(); if (this.mundoG) { this.s.remove(this.mundoG); this.mundoG.traverse(o => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); }); }
    this.E = ENT; this.esc = n; this.rot = null; this.ch = []; this.dist = 0; this.sky.visible = true; this.mtn.forEach(m => { m.scale.y = 1; m.position.y = 0; }); this.s.add(this.mundoG = new THREE.Group()); this.suelos(); this.firme.busca(this.mundoG); this.setHora(this.hora); this.lag = null; this.des = null; this.zl = null; this.cam0 = null; this.nf0 = 0; this.cerca(9);
  }
  // en la ciudad se puede mirar hacia abajo: las montañas se deshacen en la bruma por el pie, para que no se vea dónde acaban
  bruma(m, si) {
    const g = m.geometry, n = g.attributes.position.count; if (si && !g.attributes.color) { const c = new Float32Array(n * 4).fill(1); for (let i = 0; i < n; i += 2) c[i * 4 + 3] = 0; g.setAttribute('color', new THREE.BufferAttribute(c, 4)); }
    if (m.material.vertexColors !== si) { m.material.vertexColors = si; m.material.transparent = si; m.material.needsUpdate = true; }
  }
  suelos0() {
    if (!this.mat) { const M = materiales(), S = (o, n) => bend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, envMapIntensity: 0.45, ...o }), '', false, n), T = (w, f, s) => canvasTex(w, w, (g, a, b) => f(g, a, b, rng(s), a / 5, b / 5), { repeat: true, aniso: 16 });
    this.mat = { asf: S({ map: canvasTex(1024, 1024, (g, w, h) => asfalto(GRIS, [], 0)(g, w, h, rng(7), w / 9, h / 9), { repeat: true, aniso: 16 }) }, 0.3), adq: S({ map: T(1024, adoquin(['#8f897d', '#a09a8c', '#7d776c', '#aaa292', '#8a8172'], 0.2, 0.125, '#57524a'), 7), roughness: 0.8 }, 0.3), tie: this.matT, ace: M.acera, pav: M.hormigon, ces: M.cesped, sue: this.matT, isl: M.cesped,
      raya: S({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.7 }, 0.4) }; }
  }
  suelos() {
    this.suelos0();
    // suelo de lejos, siempre algo por debajo del de cerca
    const L = this.lej, m0 = L.h.length / L.n, p = [], u = [], ix = []; for (let j = 0; j < m0; j++) for (let i = 0; i < L.n; i++) { const x = L.x + i * L.d, y = L.y + j * L.d, k = j * L.n + i; p.push(x, L.h[k] - 0.8, -y); u.push(x / 7.5, y / 7.5); if (i + 1 < L.n && j + 1 < m0) ix.push(k, k + 1, k + L.n + 1, k, k + L.n + 1, k + L.n); }
    const base = new THREE.BufferGeometry(); base.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); base.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); base.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.length).fill(0.92), 3)); base.setIndex(ix); base.computeVertexNormals();
    const m = new THREE.Mesh(base, this.matT); m.receiveShadow = false; m.frustumCulled = false; this.mundoG.add(m);
  }
  // --- construye un cuadrado de 120 m
  celda(c) {
    if (c.z3 && !this.mat.roj) Object.assign(this.mat, suelosMedidos(this.mat, materiales()));
    const M = { ...materiales(), ...Object.fromEntries(Object.entries(this.mat).map(([k, m]) => ['s_' + k, m])) }, o = new Obra(M), R = rng((c.x * 7 + c.y * 13) | 0), G = new THREE.Group();
    const geo = (p, n, u, ix) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix); return g; };
    // altura y pendiente del suelo; e, f en metros desde la esquina del cuadrado
    const H0 = c.h || new Array(NQ * NQ).fill(0), hc = (e, f) => enRed(H0, e, f), nor = (e, f, n) => { const q = c.z3 ? 2 : Q / 2, a = Math.min(C0 - q, Math.max(q, e)), b = Math.min(C0 - q, Math.max(q, f)), x = -(hc(a + q, f) - hc(a - q, f)) / q / 2, z = (hc(e, b + q) - hc(e, b - q)) / q / 2, l = Math.hypot(x, 1, z); n.push(x / l, 1 / l, z / l); }, C0 = this.C;
    // P: contorno en cm; y: altura fija, o sobre el suelo si va suelo = true
    const up = (P, I, y, k, suelo, S = 2) => { const x0 = c.x, y0 = c.y; const n = P.length / S, p = [], nn = [], u = [], ix = []; for (let i = 0; i < n; i++) { const e = P[i * S] / 100, f = P[i * S + 1] / 100; p.push(e, S === 3 ? y + P[i * 3 + 2] / 100 : suelo ? y + hc(e, f) : y, -f); if (suelo) nor(e, f, nn); else nn.push(0, 1, 0); u.push((x0 + e) / k, (y0 + f) / k); }
      for (let i = 0; i < I.length; i += 3) { const [a, b, d] = [I[i], I[i + 1], I[i + 2]], z = (P[b * S] - P[a * S]) * (P[d * S + 1] - P[a * S + 1]) - (P[b * S + 1] - P[a * S + 1]) * (P[d * S] - P[a * S]); z > 0 ? ix.push(a, b, d) : ix.push(a, d, b); } return geo(p, nn, u, ix); };
    for (const k0 in c.l) { const k = k0.split('#')[0], [y, t, cc] = CAPA[k]; o.add('s_' + k, up(i16(c.l[k0][0]), u16(c.l[k0][1]), y, t, true, c.z3 ? 3 : 2), cc ? cc : k === 'tie' ? 0xd8c9ae : k === 'pav' ? 0xd9d6cd : k === 'sue' ? 0xf1ecdc : 0xffffff); }
    // bordillos
    { const p = [], n = [], u = [], ix = [], tramo = (a, b, d, e, l) => { const w = 0.09, nx = -(e - b) / l * w, ny = (d - a) / l * w, A = hc(a, b), D = hc(d, e);
        for (const s of [1, -1]) { const q = p.length / 3; p.push(a + nx * s, A - 0.05, -(b + ny * s), d + nx * s, D - 0.05, -(e + ny * s), d + nx * s, D + 0.16, -(e + ny * s), a + nx * s, A + 0.16, -(b + ny * s)); for (let k = 0; k < 4; k++) n.push(nx * s / w, 0, -ny * s / w); u.push(0, 0, l, 0, l, 0.2, 0, 0.2); s > 0 ? ix.push(q, q + 2, q + 1, q, q + 3, q + 2) : ix.push(q, q + 1, q + 2, q, q + 2, q + 3); }
        const q = p.length / 3; p.push(a - nx, A + 0.16, -(b - ny), d - nx, D + 0.16, -(e - ny), d + nx, D + 0.16, -(e + ny), a + nx, A + 0.16, -(b + ny)); for (let k = 0; k < 4; k++) n.push(0, 1, 0); u.push(0, 0, l, 0, l, 0.2, 0, 0.2); ix.push(q, q + 1, q + 2, q, q + 2, q + 3); };
      for (const L of c.c) for (let i = 0; i + 3 < L.length; i += 2) { const [a, b, d, e] = L.slice(i, i + 4).map(q => q / 100), l = Math.hypot(d - a, e - b), m = Math.ceil(l / 4); if (l >= 0.02) for (let k = 0; k < m; k++) tramo(a + (d - a) * k / m, b + (e - b) * k / m, a + (d - a) * (k + 1) / m, b + (e - b) * (k + 1) / m, l / m); }
      if (p.length) o.add('hormigon', geo(p, n, u, ix), 0xe4e0d6); }
    // rayas
    { const p = [], n = [], u = [], ix = []; for (let i = 0; i < c.m.length; i += 5) { const a = c.m[i + 2] / 1000, l = c.m[i + 3] / 100, w = c.m[i + 4] / 200, ca = Math.cos(a), sa = Math.sin(a), m = Math.ceil(l / 2.1), q = p.length / 3;
        for (let k = 0; k <= m; k++) { const d = l * (k / m - 0.5), x = c.m[i] / 100 + ca * d, y = c.m[i + 1] / 100 + sa * d; for (const t of [-w, w]) { const e = x - sa * t, f = y + ca * t; p.push(e, hc(e, f) + 0.014, -f); nor(e, f, n); u.push(0, 0); } if (k) { const j = q + k * 2; ix.push(j - 2, j, j + 1, j - 2, j + 1, j - 1); } } }
      if (p.length) o.add('s_raya', geo(p, n, u, ix), 0xe2e0d8); }
    // paredes de un contorno; con suelo = true las alturas se cuentan desde el terreno
    const pared = (mat, P, y0, y1, col, uu, vv, suelo, X, med) => { const p = [], n = [], u = [], ix = []; for (const [i, j, m] of lados(P, X)) { if (med != null && m !== med) continue; const a = P[i * 2] / 100, b = P[i * 2 + 1] / 100, d = P[j * 2] / 100, e = P[j * 2 + 1] / 100, l = Math.hypot(d - a, e - b); if (l < 0.05) continue; const q = p.length / 3, U = uu ? (l < 2.2 ? 0 : Math.max(1, Math.round(l / 3)) / 4) : l / 12, o0 = uu ? 0 : (a + b) / 12; const ha = suelo ? hc(a, b) : 0, hd = suelo ? hc(d, e) : 0; p.push(a, y0 + ha, -b, d, y0 + hd, -e, d, y1 + hd, -e, a, y1 + ha, -b); const nx = (e - b) / l, nz = (d - a) / l; for (let k = 0; k < 4; k++) n.push(nx, 0, nz); u.push(o0, 0, o0 + U, 0, o0 + U, vv, o0, vv); ix.push(q, q + 1, q + 2, q, q + 2, q + 3); } if (p.length) o.add(mat, geo(p, n, u, ix), col); };
    const COL = { revoco: [0xe9d9b4, 0xf1ead9, 0xdcc49a, 0xe6cfa9, 0xd9b48c, 0xefe3cb], piso: [0xffffff, 0xf0ddd0, 0xe6cbb8, 0xfff0e2, 0xd9c2b2], piedra: [0xf3e6c8, 0xe9dcc2], chapa: [0xe9ebec, 0xcfd6da, 0xd8d2c4] };
    // cada edificio va a nivel, a la altura media de su suelo; por el lado bajo asoma un zócalo
    for (const [k, f, P, I, t, [z0, zm] = [0, 0], X] of c.b) { const col = COL[k][tono(X, COL[k].length, R)], S = z0 / 100; let H; if (z0 - zm > 5) pared('hormigon', P, zm / 100 - 0.4, S, 0xb5ada0, 0, 0.1, false, X);
      if (k === 'chapa') { H = S + 6.5; pared('chapa', P, S, H, col, 0, 1, false, X); } else { const b = f || k === 'piso' ? 3.4 : 2.9; H = S + b + f * 3; pared(k + 'B', P, S, S + b, col, 1, 1, false, X, false); if (f) pared(k === 'piedra' ? 'piedraV' : k, P, S + b, H, col, 1, f / 4, false, X, false); if (X && X.m) pared(k === 'piedra' ? 'piedra' : 'hormigon', P, S, H, k === 'piso' ? 0xd2b8a4 : col, 0, (H - S) / 12, false, X, true); }
      if (t) { const g0 = o.L.teja ? o.L.teja.length : 0; o.tejado(0, 0, 0, t[4] + 0.7, t[3] + 0.5, 0.9 + t[4] * 0.2, [0xffffff, 0xf0e0d4, 0xe2cbbd][(R() * 3) | 0]); const g = o.L.teja[g0]; g.rotateY(t[2] - PI / 2); g.translate(t[0] - c.x, H - 0.06, -(t[1] - c.y)); o.add(k + 'B', up(P, I, H - 0.08, 400), 0x9a8a78); }
      else { o.add(k === 'chapa' || k === 'piso' ? 'hormigon' : 'teja', up(P, I, H, 4), k === 'piso' ? 0xb9b2a6 : 0xffffff); if (k !== 'chapa') pared('hormigon', P, H - 0.05, H + (k === 'piso' ? 0.75 : 0.15), k === 'piso' ? 0xd8cfc2 : 0xb08060, 0, 0.1, false, X); } }
    // muralla: el contorno es el del mapa, con sus cubos; en las puertas queda el paso abierto por debajo
    for (const [puerta, RS, P, I] of c.w) { const y0 = puerta ? 5.4 : -2, H = 11.5; o.add('piedra', up(P, I, H, 12, true), 0xd9ccb0); if (puerta) { const g = up(P, I, y0, 12, true), ix = g.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; o.add('piedra', g, 0x8f8672); }
      for (const Q of RS) { pared('piedra', Q, y0, H, 0xf3e6c8, 0, (H - y0) / 12, true); for (let i = 0; i < Q.length; i += 2) { const j = (i + 2) % Q.length, a = Q[i] / 100, b = Q[i + 1] / 100, d = Q[j] / 100, e = Q[j + 1] / 100, l = Math.hypot(d - a, e - b), borde = [0, this.C].some(z => (Math.abs(a - z) < 0.05 && Math.abs(d - z) < 0.05) || (Math.abs(b - z) < 0.05 && Math.abs(e - z) < 0.05)); if (borde || l < 0.9) continue; const n = Math.max(1, Math.round(l / 1.9)), ha = hc(a, b), hd = hc(d, e); for (let k = 0; k < n; k++) { const f = (k + 0.5) / n, nx = (e - b) / l * 0.3, ny = -(d - a) / l * 0.3; o.box('piedra', a + (d - a) * f - nx, H + ha + (hd - ha) * f, -(b + (e - b) * f - ny), Math.min(1.05, l / n * 0.6), 1.3, 0.55, 0xf3e6c8, { uv: 12, ry: Math.atan2(e - b, d - a) }); } } } }
    // vegetación, farolas y señales
    const por = [[], [], [], []]; for (const [x, y, k] of c.t) por[k].push([x - c.x, hc(x - c.x, y - c.y), -(y - c.y), (k === 3 ? 0.75 : 0.85) + R() * 0.4, R() * 7]); por.forEach((l, i) => { if (l.length) { const t = this.arb[i]; o.inst(t.trunk, t.tm, l); o.inst(t.leaf, t.lm, l); } });
    const girar = (x, y, d, f) => { const n = {}; for (const k in o.L) n[k] = o.L[k].length; f(); for (const k in o.L) for (const g of o.L[k].slice(n[k] || 0)) { g.rotateY(d - PI / 2); g.translate(x - c.x, hc(x - c.x, y - c.y), -(y - c.y)); } };
    for (const [x, y, a, fina] of c.f) girar(x, y, a, () => farola(o, 0, 0, -1, 7, !!fina));
    const pl = {}; for (const [k, x, y, d, off, uno] of c.s) for (const dd of uno ? [d] : [d, d + PI]) girar(x, y, dd, () => { o.cyl('metal', off, 0, -0.05, 0.035, 0.035, k === 'semaforo' ? 2.5 : 2.65, 0x9a9da0, 8);
      if (k === 'semaforo') { o.box('prop', off, 2.4, 0, 0.34, 1.0, 0.26, 0x17191b); [[3.2, 0x5a1c17], [2.9, 0x54401a], [2.6, 0x35e08a]].forEach(([yy, q]) => { const g = new THREE.CircleGeometry(0.105, 16); g.translate(off, yy, 0.14); o.add('prop', g, q); }); }
      else { const g = new THREE.PlaneGeometry(0.72, 0.72); g.translate(off, 2.3, 0); (o.L['p_' + k] = o.L['p_' + k] || []); o.add('p_' + k, g); pl[k] = 1; const b = g.clone(); b.index.array.reverse(); b.translate(0, 0, -0.012); o.add('metal', b, 0x8c8f92); } });
    for (const k in pl) { M['p_' + k] = this['p_' + k] || (this['p_' + k] = (() => { const m = materiales().cartel(tex(k, SENAL[k])); m.alphaTest = 0.5; return m; })()); }
    o.fin(G); G.traverse(m => { if (m.isMesh) { m.frustumCulled = true; m.castShadow = m.castShadow && !Object.values(this.mat).includes(m.material); if (m.isInstancedMesh) m.computeBoundingSphere(); } }); { const q = c.l.asf || c.l['asf#0']; if (q) this.firme.pon(G, up(i16(q[0]), u16(q[1]), 0, 1, true, c.z3 ? 3 : 2)); } G.position.set(c.x, 0, -c.y);
    if (c.e) { const g = monumentos(c.e, (x, y) => this.altura(x, y)); g.position.set(-c.x, 0, c.y); G.add(g); } return G;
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
    if (R.vecinos && R.vecinos.length && this.barrio.K) { const h = this.barrio.hueco(...R.pos()); if (h) { R.er = R.er.map((v, i) => v + h[i]); R.vecinos = []; } }   // en una calle medida ocupa el sitio de uno de los coches aparcados
    const V = R.vecinos; if (V === this.vec) return; if (this.vecG) { this.vecG.parent && this.vecG.parent.remove(this.vecG); this.vecG = null; } this.vec = V; if (!V || !V.length) return;
    const c = coches(), o = new Obra(materiales()), [x0, y0] = R.pos(), L = V.map(([x, y, a]) => [x - x0, 0, -(y - y0), 1, a - PI / 2]), k = V[0][0] | 0, P = V.map((_, i) => PINT[Math.abs(k + i * 5) % PINT.length]); o.inst(c.body, c.bm, L, P); o.inst(c.rest, c.rm, L); this.vecG = new THREE.Group(); o.fin(this.vecG); this.vecG.traverse(m => { m.frustumCulled = false; }); this.mundoG.add(this.vecG);
    const E = 2, h = (x, y) => this.altura(x0 + x, y0 + y), n = new THREE.Vector3(-(h(E, 0) - h(-E, 0)) / 2 / E, 1, (h(0, E) - h(0, -E)) / 2 / E).normalize(); this.vecG.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); this.vecG.position.set(x0, (h(E, 0) + h(-E, 0) + h(0, E) + h(0, -E)) / 4, -y0);   // apoyados en la misma cuesta que la Voyager
  }
  // ¿se mete la cámara en un edificio? devuelve hasta dónde llega la vista (0..1)
  libre(x0, y0, x1, y1) {
    let t = 1; const C = this.C; for (const c of this.viva.keys()) { if (Math.max(x0, x1) < c.x - 30 || Math.min(x0, x1) > c.x + C + 30 || Math.max(y0, y1) < c.y - 30 || Math.min(y0, y1) > c.y + C + 30) continue;
      const mira = (P, X) => { for (const [i0, j0] of lados(P, X)) { const i = i0 * 2, j = j0 * 2, ax = P[i] / 100 + c.x, ay = P[i + 1] / 100 + c.y, bx = P[j] / 100 + c.x, by = P[j + 1] / 100 + c.y, dx = x1 - x0, dy = y1 - y0, ex = bx - ax, ey = by - ay, k = dx * ey - dy * ex; if (Math.abs(k) < 1e-6) continue; const u = ((ax - x0) * ey - (ay - y0) * ex) / k, v = ((ax - x0) * dy - (ay - y0) * dx) / k; if (u > 0 && u < t && v >= 0 && v <= 1) t = u; } };
      for (const b of c.b) mira(b[2], b[6]); for (const e of c.e || []) if (e.z[0] < 3) mira(e.p || (e.p = e.r[0].map((v, i) => (v - (i % 2 ? c.y : c.x)) * 100))); for (const w of c.w) if (!w[0]) w[1].forEach(q => mira(q)); } if (this.barrio) t = this.barrio.libre(x0, y0, x1, y1, t); return t;
  }
  calzada() { if (this.esc !== 'ciudad') return super.calzada(); const w = this.ruta.via(); if (!w) return { L: -3.5, R: 3.5, C: 0, mia: [CX], suya: [] }; const o = this.ruta.off(w), c = CX - o; return { L: c - w.an / 2, R: c + w.an / 2, C: c, mia: [CX], suya: w.one ? [] : [c - o] }; }
  aparece(f, d) { if (this.esc !== 'ciudad') super.aparece(f, d); }   // en la ciudad las señales ya están en su sitio
  step(dt, t) {
    if (this.esc !== 'ciudad') return super.step(dt, t);
    const R = this.ruta; this.nf0 = (this.nf0 + 1) % 5; if (!this.nf0) this.cerca(1); this.vecinos(); const [x, y, a] = R.pos(), s = R.s; this.barrio.paso(x, y, !this.nf0); if (this.nf0 === 2) this.pie.paso(x, y);
    const g = this.mundoG, th = PI / 2 - a, c = Math.cos(th), q = Math.sin(th); 
    // la cuesta: altura bajo cada eje y a cada lado; el coche se apoya en las cuatro ruedas y todo lo demás sube o baja
    const ca = Math.cos(a), sa = Math.sin(a), hs = [[1.515, 0], [-1.515, 0], [0, 0.85], [0, -0.85]].map(([d, l]) => this.altura(x + ca * d + sa * l, y + sa * d - ca * l, true)), k0 = this.cuesta == null || this.still ? 1 : Math.min(1, dt * 8), va = (v, o) => v + (o - v) * k0;
    // en el borde del mapa, o si un trozo aún no ha llegado, sigue llano y sin saltos
    let h = (hs[0] + hs[1]) / 2; if (hs.includes(null)) { const o = this.altura(x, y); h = this.tr ? this.tr[4] + (o - this.tr[4]) * (this.enZona(x, y) ? 0 : Math.min(1, dt * 0.7)) : o; hs.fill(0); }
    this.cuesta = va(this.cuesta || 0, Math.atan((hs[0] - hs[1]) / 3.03)); this.ladeo = k0 === 1 ? Math.atan((hs[2] - hs[3]) / 1.7) : va(this.ladeo || 0, Math.atan((hs[2] - hs[3]) / 1.7)); if (this.car) { this.car.rotation.x = this.cuesta; this.car.rotation.z = this.ladeo; }
    g.rotation.y = th; g.position.set(CX - (x * c - y * q), -h, -(-x * q - y * c)); this.tr = [c, q, g.position.x, g.position.z, h];
    this.sky.rotation.y = th; this.mtn.forEach(m => { m.rotation.y = th; }); const sol = this.sky.material.uniforms.sunDir.value; this.sd = sol.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), th);
    // la cámara mira hacia donde va la calle un poco más adelante: así la curva se ve venir
    let m = 0, w = 0; for (let d = -6; d <= 20; d += 2) { m += R.at(R.A1, s + d); w++; } const obj = m / w - R.rumbo(s), gira = Math.abs(R.at(R.A1, s + 26) - R.at(R.A1, s)) > 0.3; this.lag = this.lag == null || this.still ? obj : this.lag + (obj - this.lag) * Math.min(1, dt * 3);
    this.lag = THREE.MathUtils.clamp(this.lag, -0.42, 0.42);
    // si detrás hay una casa, busca otro ángulo desde el que se vea bien el coche; y si no lo hay, se acerca un poco
    const ve = d => { const b = a + this.lag + this.orb.a + d; return this.libre(x, y, x - Math.cos(b) * 13.6, y - Math.sin(b) * 13.6); };
    let lib = 1, des = 0; if (this.view === 'detras') { let mejor = -9; for (const d of [0, 0.18, -0.18, 0.36, -0.36, 0.54, -0.54]) { const l = ve(d), n = l - Math.abs(d) * 0.35 - Math.abs(d - (this.des || 0)) * 0.12; if (n > mejor) { mejor = n; des = d; lib = l; } if (l === 1 && !d) break; } }
    this.des = this.des == null || this.still ? des : this.des + (des - this.des) * Math.min(1, dt * 2.5); const lagV = this.lag + this.des;
    const k = Math.max(0.64, lib === 1 ? 1 : lib * 0.96); this.zl = this.zl == null || this.still ? k : this.zl + (k - this.zl) * Math.min(1, dt * (k < this.zl ? 5 : 1.5));
    // gira alrededor del coche (no de un punto de delante), y si hay una pared detrás se acerca y sube
    const V = CAMS.detras, j = this.zl, r = ([X, Y, Z], alto) => { const c1 = Math.cos(lagV), s1 = Math.sin(lagV); const Z1 = (-X * s1 + Z * c1) * j; return [(X * c1 + Z * s1) * j, Y + alto - Z1 * pen, Z1]; }, pen = Math.tan(this.cuesta) * 0.75;   // la cámara acompaña a la cuesta, sin igualarla del todo para que se note
     this.E = { ...ENT, giro: gira, cam: { ...V, p: r(V.p, (1 - j) * 2), l: r(V.l, 0), pt: r(V.pt, (1 - j) * 2.4), lt: r(V.lt, (j - 1) * 0.9) } };
    super.step(dt, t);
  }
}
