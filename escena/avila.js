// Las calles de Ávila medidas con la cámara del coche y la foto aérea: Paseo de Don Carmelo y su parque, Calle de la Sierpe
// y Calle de los Hornos Caleros. El suelo y el relieve van en ciudad/ (tools/ciudad/medidas.mjs); aquí se levantan las
// fachadas y se colocan coches, árboles y muebles. Se hace poco a poco al acercarse, para que no dé tirones.
import * as THREE from 'three';
import { mergeG, bend } from './comun.js?v=105';
import { materiales } from './escenarios.js?v=105';
import { SENAL, tex } from './cosas.js?v=105';
import { CASAS, SIERPE, TEJADO, casa, cercanas, situa, repinta } from './fachadas.js?v=105';
import { muebles, suelos } from './muebles.js?v=105';
import { HORNOS, XH, iglesia, casitas } from './hornos.js?v=105';
import { HORNOS2, XJ, HG2, SENAL2 } from './hornos2.js?v=105';
// suelos medidos: [altura, metros de la baldosa, color]
export const SUELO = { cep: [.12, 6], cei: [.17, 5], apc: [0, 4], apr: [.13, 4, 0xd6d0c6], los: [.005, 4], roj: [.13, 4], rop: [.13, 4], gra: [.15, 2], ado: [.17, 3], pas: [.125, 5], are: [.11, 5], cau: [.115, 5], gri: [.14, 4], agu: [.36, 4], bla: [.012, 1, 0xe6e4dc], ver: [.012, 1, 0x4f9a55], azu: [.01, 1, 0x4d7fae] };
export const suelosMedidos = (mat, M) => { const S = (o, n) => bend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, envMapIntensity: .4, ...o }), '', false, n), r = mat.raya, s = suelos(S); return { ...s, bla: r, ver: r, azu: r, agu: M.agua, cei: mat.isl, apr: s.apc }; };
Object.assign(SENAL, SENAL2, { lim30: g => { g.fillStyle = '#fff'; g.beginPath(); g.arc(128, 128, 122, 0, 7); g.fill(); g.lineWidth = 26; g.strokeStyle = '#c0151f'; g.beginPath(); g.arc(128, 128, 106, 0, 7); g.stroke(); g.fillStyle = '#17181a'; g.font = '700 118px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('30', 128, 136); }, prohibido: g => { g.fillStyle = '#b9141f'; g.beginPath(); g.arc(128, 128, 122, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(42, 104, 172, 48); }, minus: g => { g.fillStyle = '#174a9c'; g.fillRect(6, 6, 244, 244); g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 16; g.lineCap = 'round'; g.beginPath(); g.arc(112, 48, 17, 0, 7); g.fill(); g.beginPath(); g.moveTo(112, 78); g.lineTo(116, 138); g.lineTo(162, 138); g.lineTo(180, 190); g.moveTo(114, 102); g.lineTo(150, 102); g.stroke(); g.beginPath(); g.arc(120, 162, 48, .3, 3.7); g.stroke(); },
  glorieta: g => { g.fillStyle = '#fff'; g.beginPath(); g.arc(128, 128, 122, 0, 7); g.fill(); g.fillStyle = '#1452a8'; g.beginPath(); g.arc(128, 128, 114, 0, 7); g.fill(); g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 18; for (let i = 0; i < 3; i++) { const a = i * 2.094; g.beginPath(); g.arc(128, 128, 62, a, a + 1.35); g.stroke(); g.save(); g.translate(128 + Math.cos(a) * 62, 128 + Math.sin(a) * 62); g.rotate(a - Math.PI / 2 - .25); g.beginPath(); g.moveTo(34, 0); g.lineTo(-4, -26); g.lineTo(-4, 26); g.fill(); g.restore(); } } });
const P0 = [200.3929, 11.871], F = [0.93236, 0.36153], N = [-0.36153, 0.93236], eje = (P, A, B) => ([t, u]) => [P[0] + t * A[0] + u * B[0], P[1] + t * A[1] + u * B[1]];
// frente de cada casa en el mapa: s a lo largo del paseo, n hacia la calzada
const FR = { '00esquina': [-5.5, -11], '01moderno': [-11, -18], '02ladrillo': [-18, -19.4], '03mirador': [-19.4, -20], '04gris': [-18.9, -18.9], '05casona': [-18.9, -18.4], '06crema': [-18.4, -18.1], '07naranja': [-18.1, -18.4], '08piedra': [-18.4, -18.2], '09balcones': [-18.2, -18.1], '10pardo': [-18.1, -17.9], '11rojo': [-17.9, -17.7], '12blanco': [-17.7, -17.2], '13hotelA': [-17.2, -16.95], '14hotelB': [-16.95, -16.7] };
const XC = eje(P0, F, N), XT = eje([438.3, 163.9], [-0.45993, 0.88796], [-0.88796, -0.45993]);   // ejes de Don Carmelo y de la Sierpe
const CENTRO = [[210, 40], [330, 90], [390, 250], [250, -140], [380, -290], [500, -370], [610, -444], [720, -513]], CERCA = 700, VISTA = 330, MENUDO = 210, Z = 120;   // a cuántos metros se empieza a levantar y hasta dónde se pinta (MENUDO: coches, farolas y muebles)
const V = [2.6, 1.0];   // media Voyager

export class Barrio {
  constructor(ciudad, baja) { this.c = ciudad; this.baja = baja; this.G = null; this.L = []; this.quitados = []; this.nf = 0; ciudad.r.domElement.addEventListener('webglcontextrestored', repinta); }
  // cada fotograma: pide los datos al acercarse, levanta un poco y esconde lo que queda lejos
  paso(x, y, repasa) {
    if (this.mal) return; const d = Math.min(...CENTRO.map(p => Math.hypot(p[0] - x, p[1] - y)));
    if (!this.pide && d < CERCA && !(this.espera > Date.now())) this.pide = this.trae().catch(e => { console.log('barrio', e.message); this.pide = null; this.espera = Date.now() + 15000; });
    if (this.obra) try { const t = performance.now(); do { if (this.obra.next().done) { this.obra = null; this.repasa = true; } } while (this.obra && performance.now() - t < 5); } catch (e) { console.error('barrio', e); this.obra = null; this.mal = true; }
    if (!this.G) return; if (this.G.parent !== this.c.mundoG) { this.c.mundoG.add(this.G); this.repasa = true; } this.G.visible = d < CERCA;
    if (this.puestas && this.nf++ % 2 === 0) cercanas(this.c.r, x, -y, false, { lejos: this.corto ? 150 : 450, fuera: 1500, nitida: 0 });   // cada fachada se pinta una sola vez, al acercarse y a media resolución, y su lienzo se suelta
    if (repasa || this.repasa) { this.repasa = false; for (const m of this.G.children) { const s = m.userData.z || (m.userData.z = this.caja(m)); m.visible = Math.hypot(s.x - x, -s.z - y) < (m.isInstancedMesh && !m.material.map ? MENUDO : VISTA) * (this.corto ? .4 : 1) + s.r; } this.despeja(x, y, this.c.ruta.pos()[2]); }
  }
  caja(m) { const s = m.isInstancedMesh ? m.boundingSphere : new THREE.Box3().setFromObject(m).getBoundingSphere(new THREE.Sphere()); return { x: s.center.x, z: s.center.z, r: s.radius }; }
  // si el aparato va justo, se pinta solo lo cercano; devuelve false si ya estaba así
  ligero() { if (!this.G || !this.G.parent || !this.G.visible || this.corto) return false; return this.corto = true; }
  suelta() { if (this.G && this.G.parent) this.G.parent.remove(this.G); }   // lo levantado se guarda para la próxima vez
  async trae() {
    const K = await this.baja('medidas'), H = this.H = new Map(); await Promise.all(K.t.map(async k => { for (const c of await this.baja(k)) if (c.z3) H.set(c.x + '_' + c.y, new Int16Array(Uint8Array.from(atob(c.h), q => q.charCodeAt(0)).buffer)); }));
    this.K = K; this.obra = this.levanta();
  }
  altura(x, y) { const i = Math.floor(x / 120) * 120, j = Math.floor(y / 120) * 120, h = this.H.get(i + '_' + j); return h ? this.c.enRed(h, x - i, y - j) : this.c.altura(x, y); }
  // las casas son miles de cajitas: se juntan por material y por zona; lo liso, todo en uno con el color en cada punto
  *junta(L) {
    const M = new Map(), LISO = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, envMapIntensity: .5 }), liso = m => m.isMeshStandardMaterial && !m.map && !m.transparent && m.metalness <= .1 && m.side === THREE.FrontSide && !m.vertexColors && m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile;
    for (const h of L) { h.updateMatrixWorld(true); const p = new THREE.Box3().setFromObject(h).getCenter(new THREE.Vector3()), z = Math.floor(p.x / Z) + '_' + Math.floor(p.z / Z);
      const rep = []; h.traverse(o => { if (o.isInstancedMesh) rep.push(o); if (!o.isMesh || o.isInstancedMesh) return; const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(o.matrixWorld); let m = Array.isArray(o.material) ? o.material[0] : o.material; if (liso(m)) { for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a); const n = g.attributes.position.count, q = new Float32Array(n * 3); for (let i = 0; i < n; i++) { q[i * 3] = m.color.r; q[i * 3 + 1] = m.color.g; q[i * 3 + 2] = m.color.b; } g.setAttribute('color', new THREE.BufferAttribute(q, 3)); m = LISO; } const k = z + m.uuid + Object.keys(g.attributes).sort() + o.castShadow; if (!M.has(k)) M.set(k, [m, [], o.castShadow]); M.get(k)[1].push(g); }); for (const o of rep) this.G.add(o); yield; }
    for (const [m, gs, som] of M.values()) { const g = new THREE.BufferGeometry(); for (const a of Object.keys(gs[0].attributes)) { const n = gs[0].attributes[a].itemSize, f = new Float32Array(gs.reduce((s, q) => s + q.attributes[a].count * n, 0)); let i = 0; for (const q of gs) { f.set(q.attributes[a].array, i); i += q.attributes[a].array.length; } g.setAttribute(a, new THREE.BufferAttribute(f, n)); } const e = new THREE.Mesh(g, m); e.castShadow = som; e.receiveShadow = true; this.G.add(e); yield; }
  }
  *levanta() {
    const alt = (x, y) => this.altura(x, y), casas = [], pared = (A, B, f = 11) => { const l = Math.hypot(B[0] - A[0], B[1] - A[1]), x = -(B[1] - A[1]) / l * f, y = (B[0] - A[0]) / l * f; this.L.push([A, B], [A, [A[0] + x, A[1] + y]], [B, [B[0] + x, B[1] + y]]); };
    this.G = new THREE.Group();
    for (const c of CASAS) { const [s0, s1] = c.s, [n0, n1] = FR[c.id], at = (s, n) => XC([s, n]), A = at(s1, n1), B = at(s0, n0), g = casa(c, 'dibujo', { mergeG }), hs = [0, .25, .5, .75, 1].map(t => alt(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t)), h = hs.reduce((a, b) => a + b) / 5;
      g.position.set(A[0], h + .1, -A[1]); g.rotation.y = Math.atan2((B[1] - A[1]), (B[0] - A[0])); const L = Math.hypot(B[0] - A[0], B[1] - A[1]); g.scale.x = L / (s1 - s0); casas.push(g); pared(A, B); yield; }
    {  // costado de la casa gris, el que da al jardincillo
      const c = { id: '04lado', s: [0, 11], x: [0, 11], h: 19, pared: '#d9d6cb', lado: '#cbc7bc', bajo: ['#a9a8a2', 3.3], B: [0, 1, 2, 3, 4].map(i => [0, 11, 3.75 + i * 3.02, 4.9 + i * 3.02, '#8f9698', .05]).concat([[0, 11, 3.3, 3.75, '#2f3234', .02], [0, 1.1, 3.75, 19, '#6b6967', .06]]), W: [0, 1, 2, 3, 4].flatMap(i => [[2, 5.05 + i * 3.02, 1.7, 1.4, 'blanca'], [5.4, 5.05 + i * 3.02, 1.4, 1.3, 'pers'], [8.6, 5.05 + i * 3.02, 1.3, 1.3, 'pers']]), K: [0, 1, 2, 3, 4].map(i => [1.2, 3.9 + i * 3.02, 3, 1.1, 'gris']), G: [[.5, 4.6, 'escap'], [6, 4.2, 'escap']] };
      const s = 79.55, A = [P0[0] + s * F[0] - 18.95 * N[0], P0[1] + s * F[1] - 18.95 * N[1]], g = casa(c, 'dibujo', { mergeG }); g.position.set(A[0], alt(...A) + .1, -A[1]); g.rotation.y = Math.atan2(-N[1], -N[0]); casas.push(g); }
    casas.push(iglesia(alt)); yield; casas.push(HG2(alt)); yield; casas.push(casitas(alt)); yield;
    for (const [{ c, a, b }, XT_] of [...SIERPE.map(q => [q, XT]), ...HORNOS.map(q => [q, XH]), ...HORNOS2.map(q => [q, XJ])]) { const A = XT_(a), B = XT_(b), g = casa(c, 'dibujo', { mergeG }); g.position.set(A[0], Math.max(alt(...A), alt(...B)) + .1, -A[1]); g.rotation.y = Math.atan2(B[1] - A[1], B[0] - A[0]); casas.push(g); pared(A, B); yield; }
    { const q = TEJADO.p.map(XT), z = alt(...q[0]) + TEJADO.h, m = q.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0]), v = [], pt = (p, k, h) => [m[0] + (p[0] - m[0]) * k, z + h, -(m[1] + (p[1] - m[1]) * k)]; for (let i = 0; i < 4; i++) { const A = q[i], B = q[(i + 1) % 4], a = pt(A, 1.07, 0), b = pt(B, 1.07, 0), c = pt(B, .42, 3.4), d = pt(A, .42, 3.4), e = pt(A, .42, 3.4); v.push(...a, ...b, ...c, ...a, ...c, ...d, ...d, ...c, m[0], z + 3.4, -m[1], ...b, ...a, m[0], z, -m[1]); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); const M = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xb0603f, roughness: .9, envMapIntensity: .4, side: THREE.DoubleSide })); M.castShadow = true; casas.push(M); }
    for (const [a, b] of [[[145, -16], [164, -16]], [[164, -18], [184, -18]], [[145, -16], [145, -29]], [[195, -23.5], [218, -23.5]], [[218, -23.5], [218, -46]]]) this.L.push([XJ(a), XJ(b)]);
    for (const [a, b] of [[[230, 15.2], [242, 15.2]], [[230, 15.2], [230, 39.7]], [[242, 15.2], [242, 39.7]]]) this.L.push([XH(a), XH(b)]);
    situa(); this.puestas = true; yield* this.junta(casas); yield;
    const c = this.c, G = yield* muebles(this.K, alt, k => { const m = c['p_' + k] || (c['p_' + k] = materiales().cartel(tex(k, SENAL[k]))); m.alphaTest = .5; return m; }); G.updateMatrixWorld(true); yield;
    this.coches = [...this.K.coches, ...(this.K.policia || [])]; for (const m of [...G.children]) { this.G.add(m); yield; }
  }
  // ¿tapa la vista una fachada? igual que Ciudad.libre
  libre(x0, y0, x1, y1, t) { const dx = x1 - x0, dy = y1 - y0; for (const [A, B] of this.L) { const ex = B[0] - A[0], ey = B[1] - A[1], k = dx * ey - dy * ex; if (Math.abs(k) < 1e-6) continue; const u = ((A[0] - x0) * ey - (A[1] - y0) * ex) / k, v = ((A[0] - x0) * dy - (A[1] - y0) * dx) / k; if (u > 0 && u < t && v >= 0 && v <= 1) t = u; } return t; }
  // sitio aparcado más cercano, como diferencia con donde está: [x, y, giro]
  hueco(x, y, a) { let m = 22, r = null; for (const c of this.K.coches) { const d = Math.hypot(c[0] - x, c[1] - y); if (d < m) { m = d; const g = Math.atan2(Math.sin(c[2] - a), Math.cos(c[2] - a)); r = [c[0] - x, c[1] - y, Math.abs(g) > Math.PI / 2 ? g - Math.sign(g) * Math.PI : g]; } } return r; }
  // si la Voyager está aparcada o pasa donde hay un coche dibujado, ese coche se quita mientras tanto
  despeja(x, y, a) {
    if (!this.coches) return; const pisa = c => { const p = c[0] - x, q = c[1] - y; return Math.abs(p) < 7 && Math.abs(q) < 7 && Math.abs(p * Math.cos(a) + q * Math.sin(a)) < V[0] + 2.3 && Math.abs(-p * Math.sin(a) + q * Math.cos(a)) < V[1] + .85; };
    const N = this.coches.filter(pisa); if (N.length === this.quitados.length && N.every((c, i) => c === this.quitados[i].c)) return;
    for (const q of this.quitados) for (const [m, i, M] of q.L) { m.setMatrixAt(i, M); m.instanceMatrix.needsUpdate = true; } const O = new THREE.Matrix4().makeScale(0, 0, 0);
    this.quitados = N.map(c => { const L = []; for (const m of this.G.children) if (m.isInstancedMesh) for (let i = 0; i < m.count; i++) { const e = m.instanceMatrix.array, k = i * 16; if (Math.abs(e[k + 12] - c[0]) < .02 && Math.abs(-e[k + 14] - c[1]) < .02) { const M = new THREE.Matrix4(); m.getMatrixAt(i, M); L.push([m, i, M]); m.setMatrixAt(i, O); m.instanceMatrix.needsUpdate = true; } } return { c, L }; });
  }
}
