// Vehículos de Ávila para three.js. No descargan nada: la chapa se calcula aquí a partir de unas pocas curvas por modelo.
// Metros; morro hacia −Z, X a la derecha, suelo en y=0, origen en el centro entre ejes.
//   COCHES[id] = { nombre, largo, ancho, alto, centro, batalla, radio, detallado, colores, hazlo({ color, interior }) }   → THREE.Group
//     centro: z del medio del coche (para la caja de choque). colores: pinturas propuestas; `color` elige la pintura si el modelo la admite.
//   Dentro del grupo, por nombre:
//     carroceria                                   una malla, un material («chapa», el mismo para todos los coches; color en los vértices)
//     rotulos                                      calcomanías, solo si las lleva (un material con su textura)
//     rueda_di, rueda_dd, rueda_ti, rueda_td       origen en su eje: giran en X; para la dirección, en Y (orden de giro 'YXZ')
//     luz_faro, luz_freno, luz_int_i, luz_int_d, luz_azul_1, luz_azul_2, luz_ambar   mallas ocultas: encender es visible = true
//     interior                                     oculto; contiene habitaculo y volante (gira en Z). Ojos del conductor en userData.ojo
//   Desde dentro no hace falta esconder el exterior: la chapa y los cristales solo se ven por fuera.
//   sencillo(id) = lo mismo que COCHES[id] más { pintura, resto }: dos geometrías para InstancedMesh con materialesCoche().chapa
//     (`pintura` admite color por instancia; `resto` lleva ya el suyo y las ruedas).
import * as THREE from 'three';
const PI = Math.PI, TAU = PI * 2, NEGRO = 0x0b0c0e, GOMA = 0x141516, CRISTAL = 0x0c1216;
const kle = (v, a, b) => Math.min(b, Math.max(a, v)), mez = (a, b, t) => a + (b - a) * t;

// ---------- curvas ----------
// curva suave que pasa por los puntos sin pasarse de largo (Fritsch-Carlson)
export function curva(P) {
  if (typeof P === 'number') return () => P;
  const n = P.length, h = [], d = [], m = [];
  for (let i = 0; i < n - 1; i++) { h[i] = P[i + 1][0] - P[i][0]; d[i] = (P[i + 1][1] - P[i][1]) / h[i]; }
  for (let i = 0; i < n; i++) m[i] = i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 3 * (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / d[i - 1] + (h[i] + 2 * h[i - 1]) / d[i]);
  return z => { if (z <= P[0][0]) return P[0][1]; if (z >= P[n - 1][0]) return P[n - 1][1]; let i = 0; while (P[i + 1][0] < z) i++; const t = (z - P[i][0]) / h[i], u = 1 - t; return P[i][1] * u * u * (1 + 2 * t) + m[i] * h[i] * t * u * u + P[i + 1][1] * t * t * (3 - 2 * t) - m[i + 1] * h[i] * t * t * u; };
}

// ---------- casco ----------
// Sección a sección a lo largo del coche: bajos, costado, cintura, cristales y techo. Devuelve triángulos sueltos [x,y,z,nx,ny,nz]×3.
function casco(E, nz, fino) {
  const top = curva(E.top), cin = curva(E.cin), bajo = curva(E.bajo), z0 = E.top[0][0], z1 = E.top.at(-1)[0], W = E.ancho / 2, pl = curva(E.planta || [[z0, .80], [z0 + .05, .87], [z0 + .18, .945], [z0 + .55, 1], [z1 - .6, 1], [z1 - .16, .955], [z1 - .04, .91], [z1, .85]]);
  const nG = fino ? 5 : 2, nT = fino ? 8 : 3, H = Math.max(...E.top.map(p => p[1])), tum = E.tumba ?? .13, arD = E.arco?.[0] ?? .16, arT = E.arco?.[1] ?? .09;
  const Z = new Set(E.top.map(p => +p[0].toFixed(4))); for (let j = 0; j <= nz; j++) Z.add(+mez(z0, z1, j / nz).toFixed(4)); if (fino) for (const e of [.015, .035, .07, .12]) { Z.add(+(z0 + e).toFixed(4)); Z.add(+(z1 - e).toFixed(4)); }
  const zs = [...Z].sort((a, b) => a - b).filter((z, i, A) => !i || z - A[i - 1] > .008 || i === A.length - 1);
  const media = z => { const t = top(z), c = Math.min(cin(z), t - .012), b = bajo(z), w = W * pl(z), wc = w - (E.hombro ?? .035), g = kle((t - c) / (H - c), 0, 1), cr = Math.min(E.bombeo ?? .075, (t - c) * .6), yt = t - cr, wt = wc - .03 - tum * g, R = [[w - .07, b], [w - .022, b + .05], [w - .008, b + (c - b) * .3], [w, b + (c - b) * .56], [w - .006, c - .13 * (c - b) / .7], [w - .018, c - .04], [wc, c]];
    for (let i = 1; i <= nG; i++) { const q = i / nG; R.push([mez(wc - .006, wt, q) + .028 * g * Math.sin(PI * q), mez(c + .004, yt, q)]); }
    for (let i = 1; i <= nT; i++) { const a = PI / 2 * i / nT; R.push([wt * Math.cos(a), yt + cr * Math.sin(a) ** (E.cuadrado ?? .8)]); } return R; };
  const S = zs.map(media), m = S[0].length, p = [], ix = [], comba = (x, z) => { const q = (x / W) ** 2, l = z1 - z0; return z + arD * q * kle(1 - (z - z0) / (l * .5), 0, 1) ** 1.2 - arT * q * kle(1 - (z1 - z) / (l * .4), 0, 1) ** 1.2; };
  const pon = (x, y, z) => { p.push(x, y, comba(x, z)); return p.length / 3 - 1; };
  const D = zs.map((z, j) => S[j].map(([x, y]) => pon(x, y, z))), I = zs.map((z, j) => S[j].map(([x, y], i) => i === m - 1 ? D[j][i] : pon(-x, y, z)));
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < m - 1; i++) { ix.push(D[j][i], D[j][i + 1], D[j + 1][i], D[j + 1][i], D[j][i + 1], D[j + 1][i + 1]); ix.push(I[j][i], I[j + 1][i], I[j][i + 1], I[j + 1][i], I[j + 1][i + 1], I[j][i + 1]); }
  const nx = fino ? 8 : 4; for (const j of [0, zs.length - 1]) { let an = null; for (let i = 0; i < m; i++) { const [x, y] = S[j][i], f = i === m - 1 ? Array(nx + 1).fill(D[j][i]) : Array.from({ length: nx + 1 }, (_, k) => k === 0 ? I[j][i] : k === nx ? D[j][i] : pon(mez(-x, x, k / nx), y, zs[j])); if (an) for (let k = 0; k < nx; k++) j ? ix.push(an[k], an[k + 1], f[k], f[k], an[k + 1], f[k + 1]) : ix.push(an[k], f[k], an[k + 1], f[k], f[k + 1], an[k + 1]); an = f; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); const n = g.attributes.normal.array, T = [];
  for (let i = 0; i < ix.length; i += 3) { const t = []; for (let k = 0; k < 3; k++) { const a = ix[i + k] * 3; t.push([p[a], p[a + 1], p[a + 2], n[a], n[a + 1], n[a + 2]]); } const [A, B, C] = t; if (Math.hypot((B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) > 1e-9) T.push(t); }
  return T;
}

// ---------- recortes ----------
// Una zona es un trozo convexo del espacio: planos [a,b,c,d] con a·x+b·y+c·z+d ≥ 0 dentro.
const convexo = (P, f) => { let s = 0; P.forEach(([x, y], i) => { const [u, v] = P[(i + 1) % P.length]; s += x * v - u * y; }); const Q = s < 0 ? [...P].reverse() : P; return Q.map(([x, y], i) => { const [u, v] = Q[(i + 1) % Q.length], l = Math.hypot(u - x, v - y) || 1, a = -(v - y) / l, b = (u - x) / l; return f(a, b, -(a * x + b * y)); }); };
export const lado = (s, P, xm = .25) => [...convexo(P, (a, b, d) => [0, b, a, d]), [s, 0, 0, -xm]];             // puntos [z,y]; s = 1 derecha, −1 izquierda
export const frente = (P, z = 0) => [...convexo(P, (a, b, d) => [a, b, 0, d]), [0, 0, -1, z]];                    // puntos [x,y], por delante de z
export const detras = (P, z = 0) => [...convexo(P, (a, b, d) => [a, b, 0, d]), [0, 0, 1, -z]];
export const cima = (P, y) => [...convexo(P, (a, b, d) => [a, 0, b, d]), [0, 1, 0, -y]];                          // puntos [x,z], por encima de y
const raya = (A, w) => A.slice(1).map((b, i) => { const a = A[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = -(b[1] - a[1]) / l * w / 2, y = (b[0] - a[0]) / l * w / 2, u = (b[0] - a[0]) / l * w / 3, v = (b[1] - a[1]) / l * w / 3; return [[a[0] + x - u, a[1] + y - v], [b[0] + x + u, b[1] + y + v], [b[0] - x + u, b[1] - y + v], [a[0] - x - u, a[1] - y - v]]; });
const dist = (q, v) => q[0] * v[0] + q[1] * v[1] + q[2] * v[2] + q[3];
function parte(T, Q) {   // separa los triángulos: los de dentro de la zona y los de fuera
  const den = [], fue = [], abanico = (P, L) => { for (let i = 1; i < P.length - 1; i++) L.push([P[0], P[i], P[i + 1]]); };
  for (const t of T) { if (Q.some(q => t.every(v => dist(q, v) <= 1e-6))) { fue.push(t); continue; } let P = t;
    for (const q of Q) { const D = P.map(v => dist(q, v)); if (D.every(d => d >= -1e-6)) continue; const si = [], no = []; P.forEach((v, i) => { const k = (i + 1) % P.length, w = P[k], a = D[i], b = D[k]; if (a >= 0) si.push(v); if (a <= 0) no.push(v); if (a * b < 0) { const h = a / (a - b), c = v.map((e, j) => e + (w[j] - e) * h); si.push(c); no.push(c); } }); if (no.length > 2) abanico(no, fue); P = si; if (P.length < 3) break; }
    if (P.length > 2) abanico(P, den); }
  return [den, fue];
}

// ---------- taller: acumula triángulos por material ----------
class Taller {
  constructor() { this.L = {}; }
  tri(m, t, c) { const L = this.L[m] = this.L[m] || { p: [], n: [], c: [], u: [] }; const k = new THREE.Color(c ?? 0xffffff); for (const v of t) { L.p.push(v[0], v[1], v[2]); L.n.push(v[3], v[4], v[5]); L.c.push(k.r, k.g, k.b); L.u.push(v[6] ?? 0, v[7] ?? 0); } }
  geo(m, g, c, M) { if (M) g.applyMatrix4(M); const G = g.index ? g.toNonIndexed() : g, p = G.attributes.position, n = G.attributes.normal; for (let i = 0; i < p.count; i += 3) this.tri(m, [0, 1, 2].map(k => [p.getX(i + k), p.getY(i + k), p.getZ(i + k), n.getX(i + k), n.getY(i + k), n.getZ(i + k)]), c); }
  caja(m, x, y, z, w, h, d, c, rx = 0, ry = 0) { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, z); this.geo(m, g, c); }
  bola(m, x, y, z, a, b, d, c, n = 10) { const g = new THREE.SphereGeometry(1, n, Math.ceil(n * .7)); g.scale(a, b, d); g.computeVertexNormals(); g.translate(x, y, z); this.geo(m, g, c); }
  tubo(m, a, b, r, c, n = 6) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), n); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); const h = A.add(B).multiplyScalar(.5); g.translate(h.x, h.y, h.z); this.geo(m, g, c); }
  geometria(m) { const L = this.L[m], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(L.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(L.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(L.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(L.u, 2)); return g; }
}
class Chapa {   // el casco, que se va repartiendo entre pintura, cristal, luces…
  constructor(T, t) { this.T = T; this.t = t; this.hecho = []; }
  a(Q, m, c, de) { const src = de ? de.t : this.t, [d, f] = parte(src, Q); if (de) de.t = f; else this.t = f; const h = { m, c, t: d }; this.hecho.push(h); return h; }
  lados(P, m, c, xm, de) { return [1, -1].map((s, i) => this.a(lado(s, P, xm), m, c, de && de[i])); }
  raya(P, w, m = 'resto', c = 0x07080a) { for (const q of raya(P, w)) this.lados(q, m, c); }
  quita(Q) { this.t = parte(this.t, Q)[1]; }
  pega(Q, m, uv, e = .003) { const [d] = parte(this.todo(), Q); for (const t of d) this.T.tri(m, t.map(v => [v[0] + v[3] * e, v[1] + v[4] * e, v[2] + v[5] * e, v[3], v[4], v[5], ...uv(v)])); }   // calcomanía
  todo() { return [this.t, ...this.hecho.map(h => h.t)].flat(); }
  fin(c) { for (const t of this.t) this.T.tri('pintura', t, c); for (const h of this.hecho) for (const t of h.t) this.T.tri(h.m, t, h.c); }
}

// ---------- ruedas ----------
function rueda(T, m, r, an, tipo, fino, s, cx = 0, cy = 0, cz = 0, col = 0xb9bdc1) {   // s: hacia dónde mira la cara buena
  const n = fino ? 32 : 10, M = new THREE.Matrix4().makeTranslation(cx, cy, cz), gira = P => { const g = new THREE.LatheGeometry(P.map(([a, b]) => new THREE.Vector2(a, b)), n); g.rotateZ(-PI / 2 * s); return g; }, h = an / 2, l = r * (tipo === 'camion' ? .62 : .69);
  T.geo(m, gira(fino ? [[l, -h], [r - .03, -h], [r - .006, -h + .015], [r, -h + .035], [r, h - .035], [r - .006, h - .015], [r - .03, h], [l + .012, h + .004], [l, h - .008]] : [[l, -h], [r, -h + .02], [r, h - .02], [l, h]]), GOMA, M);
  if (!fino) { T.geo(m, gira([[l, h - .012], [l * .93, h - .035], [.001, h - .03]]), tipo === 'chapa' ? 0x6f7376 : 0x8c9196, M); for (let i = 0; i < 5; i++) { const g = new THREE.PlaneGeometry(l * .3, l * .42); g.rotateY(PI / 2 * s); g.translate(s * (h - .024), l * .56, 0); g.rotateX(i * TAU / 5); T.geo(m, g, 0x1b1d1f, M); } return; }
  T.geo(m, gira([[l, h - .008], [l * .955, h - .012], [l * .93, h - .05], [l * .9, -h + .06]]), col, M); T.geo(m, gira([[l * .92, -h + .08], [.001, -h + .08]]), 0x17191b, M);
  { const g = new THREE.CylinderGeometry(l * .72, l * .72, .02, 24); g.rotateZ(PI / 2); g.translate(s * (-h + .10), 0, 0); T.geo(m, g, 0x55585b, M); }
  const R = tipo === 'chapa' ? 8 : tipo === 'camion' ? 8 : tipo === 'diez' ? 10 : 5;
  if (tipo === 'chapa' || tipo === 'camion') { const d = tipo === 'camion' ? -.07 : 0; T.geo(m, gira([[l * .93, h - .05], [l * .8, h - .035 + d], [l * .62, h - .02 + d], [l * .42, h - .05 + d], [.001, h - .045 + d]]), col, M); for (let i = 0; i < R; i++) { const g = new THREE.CircleGeometry(l * .085, 10); g.rotateY(PI / 2 * s); g.translate(s * (h - .024 + d), l * .71, 0); g.rotateX((i + .5) * TAU / R); T.geo(m, g, 0x0c0d0e, M); } if (tipo === 'camion') T.geo(m, gira([[l * .24, h - .1], [l * .22, h + .01], [.001, h + .015]]), 0x4c4f52, M); }
  else for (let i = 0; i < R; i++) { const a = R === 10 ? .055 : .12, q = new THREE.Shape([[-a * .55, .13], [-a, .93], [a, .93], [a * .55, .13]].map(([x, y]) => new THREE.Vector2(x * l, y * l))), g = new THREE.ExtrudeGeometry(q, { depth: .022, bevelEnabled: true, bevelThickness: .007, bevelSize: .006, bevelSegments: 1 }); g.rotateY(PI / 2 * s); g.translate(s * (h - .055), 0, 0); g.rotateX(i * TAU / R); T.geo(m, g, col, M); }
  { const g = new THREE.CylinderGeometry(l * .19, l * .21, .04, 16); g.rotateZ(-PI / 2 * s); g.translate(s * (h - .04), 0, 0); T.geo(m, g, col, M); } { const g = new THREE.CylinderGeometry(l * .11, l * .11, .044, 14); g.rotateZ(-PI / 2 * s); g.translate(s * (h - .036), 0, 0); T.geo(m, g, 0x2b2e31, M); }
  for (let i = 0; i < 5; i++) { const g = new THREE.CylinderGeometry(.009, .009, .012, 6); g.rotateZ(PI / 2); g.translate(s * (h - .018), l * .155, 0); g.rotateX((i + .5) * TAU / 5); T.geo(m, g, 0x606468, M); }
}
const aro = (z, r, n = 14, y0 = 0) => { const P = []; for (let i = 0; i <= n; i++) { const a = PI * i / n; P.push([z + r * Math.cos(a), r * Math.sin(a) + y0]); } P.push([z - r, -.2], [z + r, -.2]); return P; };

// ---------- montaje ----------
// Un modelo: ver MODELOS. Las piezas que se repiten en todos (pasos de rueda, juntas, bajos, retrovisores) salen solas.
function monta(E, fino) {
  const T = new Taller(), C = new Chapa(T, casco(E, fino ? 64 : 4, fino)), W = E.ancho / 2, b = E.batalla / 2, z0 = E.top[0][0], z1 = E.top.at(-1)[0], ra = E.radio + (E.paso ?? .055), yr = E.radio, bajo = curva(E.bajo), cin = curva(E.cin);
  for (const z of E.pasos || [-b, b]) for (const s of [1, -1]) { const A = aro(z, ra, fino ? 22 : 6, yr); if (E.aletin) C.a(lado(s, aro(z, ra + E.aletin, fino ? 22 : 6, yr), W * .55), 'resto', 0x1d1f21), C.hecho.at(-1).t = parte(C.hecho.at(-1).t, lado(s, A, W * .55))[1]; C.quita(lado(s, A, W * .55));
    // hueco oscuro de la rueda
    const n = fino ? 16 : 6, g = new THREE.CylinderGeometry(ra + .004, ra + .004, .34, n, 1, true, 0, PI); g.rotateY(-PI / 2); g.rotateZ(PI / 2); g.rotateX(0); const p = []; for (let i = 0; i <= n; i++) { const a = PI * i / n; p.push([z + (ra + .004) * Math.cos(a), yr + (ra + .004) * Math.sin(a)]); } p.unshift([p[0][0], Math.min(yr, bajo(p[0][0]) + .02)]); p.push([p.at(-1)[0], Math.min(yr, bajo(p.at(-1)[0]) + .02)]); const xe = s * (W - .018), xi = s * (W - .42);
    for (let i = 0; i < n + 2; i++) { const [a, h] = p[i], [c, k] = p[i + 1], N = (q, y) => [0, (yr - y) / ra, (z - q) / ra], v = (x, q, y) => [x, y, q, ...N(q, y)], q = [v(xe, a, h), v(xi, a, h), v(xi, c, k), v(xe, c, k)]; const cara = s > 0 ? [[0, 1, 2], [0, 2, 3]] : [[0, 2, 1], [0, 3, 2]]; for (const f of cara) T.tri('resto', f.map(j => q[j]), 0x08090a); }
    const tapa = p.map(([q, y]) => [xi, y, q, s, 0, 0]); for (let i = 1; i < tapa.length - 1; i++) T.tri('resto', s > 0 ? [tapa[0], tapa[i], tapa[i + 1]].reverse() : [tapa[0], tapa[i], tapa[i + 1]], 0x060708); }
  E.pinta(C, T, fino);
  C.fin(E.base ?? 0xffffff); T.chapa = C;
  // bajos
  if (E.camion) return T; const yb = bajo(0) + .03; T.caja('resto', 0, yb + .09, (z0 + z1) / 2, W * 2 - .34, .1, z1 - z0 - .5, 0x08090a);
  T.caja('resto', 0, yb + .13, 0, W * 2 - .16, .2, E.batalla - ra * 2 - .04, 0x08090a);
  // retrovisores
  if (E.retro) for (const s of [1, -1]) { const [z, y, k = 1] = E.retro, x = s * (W + .07 * k); if (fino) { T.bola(E.retroNegro ? 'resto' : 'pintura', x, y, z, .105 * k, .072 * k, .06 * k, E.retroNegro ? 0x17191b : E.colRetro ?? E.base ?? 0xffffff, 14); T.caja('espejo', x, y, z + .056 * k, .155 * k, .1 * k, .02, 0x9fb0ba); T.caja('resto', s * (W - .03), y - .05 * k, z, .14 * k, .035, .06, 0x121315); } else T.caja('resto', x - s * .01, y, z, .17 * k, .12 * k, .08, 0x1a1c1e); }
  // matrículas en blanco, sin número
  for (const [z, y, s] of [[...(E.matD ?? [z0 - .012, .42]), -1], [...(E.matT ?? [z1 + .012, .6]), 1]]) { T.caja('resto', 0, y, z, .52, .115, .014, 0xe9e9e4); if (fino) T.caja('resto', -s * .241, y, z + s * .004, .034, .107, .012, 0x1f4aa8); }
  return T;
}
const RUEDAS = [['rueda_di', -1, -1], ['rueda_dd', 1, -1], ['rueda_ti', -1, 1], ['rueda_td', 1, 1]];

// ---------- materiales ----------
// Un solo material para casi todo el coche: el color va en los vértices y el brillo, en una textura de 8 casillas.
const TIPOS = { pintura: [.27, .15], resto: [.66, .05], metal: [.28, .8], espejo: [.05, 1], cristal: [.05, .3], lente: [.12, .1] };
let MAT = null; const MR = {};
const lienzo = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
export function materialesCoche() {
  if (MAT) return MAT; const K = Object.keys(TIPOS), br = lienzo(64, 4, g => K.forEach((k, i) => { g.fillStyle = `rgb(0,${Math.round(TIPOS[k][0] * 255)},${Math.round(TIPOS[k][1] * 255)})`; g.fillRect(i * 8, 0, 8, 4); })); br.colorSpace = THREE.NoColorSpace; br.generateMipmaps = false; br.minFilter = br.magFilter = THREE.NearestFilter;
  const L = (n, c, i = 3) => Object.assign(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: c, emissiveIntensity: i, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { name: n });
  return MAT = { chapa: Object.assign(new THREE.MeshStandardMaterial({ vertexColors: true, roughnessMap: br, metalnessMap: br, roughness: 1, metalness: 1 }), { name: 'chapa' }),
    luz_faro: L('luz_faro', 0xfff0d4), luz_freno: L('luz_freno', 0xff1408), luz_int_i: L('luz_int_i', 0xff7a00), luz_int_d: L('luz_int_d', 0xff7a00), luz_azul_1: L('luz_azul_1', 0x1f5cff, 5), luz_azul_2: L('luz_azul_2', 0x1f5cff, 5), luz_ambar: L('luz_ambar', 0xff8a00, 5) };
}
// junta varias listas del taller en una geometría del material común
function funde(T, L, tinte) {
  const p = [], n = [], c = [], u = [], K = Object.keys(TIPOS), k = tinte != null && new THREE.Color(tinte);
  for (const m of L) { const l = T.L[m]; if (!l) continue; const q = (K.indexOf(m in TIPOS ? m : 'lente') * 8 + 4) / 64; for (const v of l.p) p.push(v); for (const v of l.n) n.push(v); for (let i = 0; i < l.c.length; i += 3) { if (k && m === 'pintura') c.push(l.c[i] * k.r, l.c[i + 1] * k.g, l.c[i + 2] * k.b); else c.push(l.c[i], l.c[i + 1], l.c[i + 2]); u.push(q, .5); } }
  return suelda(p, n, c, u);
}
function suelda(p, n, c, u) {   // quita vértices repetidos
  const M = new Map(), ix = [], P = [], N = [], C = [], U = []; for (let i = 0; i < p.length / 3; i++) { const a = i * 3, b = i * 2, k = `${p[a].toFixed(4)},${p[a + 1].toFixed(4)},${p[a + 2].toFixed(4)},${n[a].toFixed(2)},${n[a + 1].toFixed(2)},${n[a + 2].toFixed(2)},${c[a].toFixed(3)},${c[a + 1].toFixed(3)},${c[a + 2].toFixed(3)},${u[b].toFixed(4)},${u[b + 1].toFixed(4)}`; let j = M.get(k); if (j === undefined) { j = P.length / 3; M.set(k, j); P.push(p[a], p[a + 1], p[a + 2]); N.push(n[a], n[a + 1], n[a + 2]); C.push(c[a], c[a + 1], c[a + 2]); U.push(u[b], u[b + 1]); } ix.push(j); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(ix); return g;
}
const deTaller = (T, m) => { const l = T.L[m]; return suelda(l.p, l.n, l.c, l.u); };

function hazGrupo(id, E, { color, interior = true } = {}) {
  const fino = !E.sencillo, T = monta(E, fino), G = new THREE.Group(), M = materialesCoche(), pon = (g, m, n, padre = G) => { const o = new THREE.Mesh(g, m); o.name = n; o.castShadow = o.receiveShadow = !n.startsWith('luz_') && n !== 'rotulos'; padre.add(o); return o; }; G.name = id;
  const luces = Object.keys(T.L).filter(n => n.startsWith('luz_'));
  pon(funde(T, [...Object.keys(TIPOS), ...luces], color ?? E.color), M.chapa, 'carroceria');
  // cada luz encendida es una malla aparte, oculta: apagada no cuesta nada
  for (const n of luces) pon(deTaller(T, n), M[n], n).visible = false;
  if (T.L.rotulos) pon(deTaller(T, 'rotulos'), Object.assign(new THREE.MeshStandardMaterial({ map: E.rotulos(), transparent: true, alphaTest: .03, roughness: .4, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), { name: 'rotulos' }), 'rotulos');
  const gr = {}; for (const [n, s, d] of E.ruedas || RUEDAS.map(([n, s, d]) => [n, s, d * E.batalla / 2])) { const dob = E.gemelas && d > 0, k = s + (dob ? 'g' : ''); if (!gr[k]) { const R = new Taller(); rueda(R, 'resto', E.radio, E.goma ?? .2, E.llanta, fino, s, 0, 0, 0, E.colLlanta); if (dob) rueda(R, 'resto', E.radio, E.goma, E.llanta, false, s, -s * (E.goma + .04)); gr[k] = funde(R, ['resto']); } pon(gr[k], M.chapa, n).position.set(s * (E.ancho / 2 - (E.goma ?? .2) / 2 - (E.mete ?? .025)), E.radio, d); }
  if (interior && E.dentro) { const I = new THREE.Group(), O = new Taller(), V = new Taller(); I.name = 'interior'; I.visible = false; E.dentro(O, T.chapa, E); pon(funde(O, Object.keys(TIPOS)), M.chapa, 'habitaculo', I);
    const [x, y, z, inc, r] = E.volante; { const g = new THREE.TorusGeometry(r, .015, 8, 28); V.geo('resto', g, 0x131416); V.caja('resto', 0, -.01, -.02, r * .75, .11, .045, 0x1b1d20); V.caja('resto', 0, 0, -.008, r * 1.9, .035, .018, 0x1b1d20); V.caja('resto', 0, -r * .5, -.008, .035, r * .95, .018, 0x1b1d20); }
    const v = pon(funde(V, ['resto']), M.chapa, 'volante', new THREE.Group()); const eje = v.parent; eje.name = 'eje_volante'; eje.position.set(x, y, z); eje.rotation.x = -inc; I.add(eje); G.add(I); G.userData.ojo = E.ojo; }
  return G;
}

// ---------- detalles que comparten los modelos ----------
// luces, juntas de puertas y tiradores a partir de unas pocas medidas
function comun(C, T, fino, E, o) {
  const y = curva(E.cin), W = E.ancho / 2;
  // cristales del costado: marco negro y dentro los vidrios
  const M = C.lados(o.marco, 'resto', NEGRO, W * .4); for (const v of o.vidrios) C.lados(v, 'cristal', CRISTAL, W * .4, M);
  if (o.marco2) for (const q of o.marco2) { const N = C.lados(q[0], 'resto', NEGRO, W * .4); C.lados(q[1], 'cristal', CRISTAL, W * .4, N); }
  // parabrisas y luneta, vistos desde arriba [x, z]
  for (const [P, h, k] of o.lunas) { if (fino) { const N = C.a(cima(P(k ?? .03), h), 'resto', NEGRO); C.a(cima(P(0), h), 'cristal', CRISTAL, N); } else C.a(cima(P(.01), h), 'cristal', CRISTAL); }
  if (fino) { for (const j of o.juntas || []) C.raya(j, .0085); for (const [z, h, c, l = .19] of o.tiradores || []) for (const s of [1, -1]) { const x = s * (W - .012); T.caja(c === 'n' ? 'resto' : 'pintura', x, h, z, .035, .03, l, c === 'n' ? 0x17191b : c ?? E.base ?? 0xffffff); T.caja('resto', x - s * .008, h - .012, z, .03, .045, l * .7, 0x0c0d0f); } }
}
// escobillas y antena
const limpias = (T, z, y, w, sub = .3) => { for (const x of [-.12, w * .52]) { T.tubo('resto', [x, y + .012, z], [x - .5 * w, y + .06, z + .05], .008, 0x0b0c0d, 4); } };

// interior: el casco visto por dentro (pilares, techo y puertas) y salpicadero, asientos y suelo
function interior(O, C, E, { espejoZ, z0, z1, ys, tab, col = 0x24272a, techo = 0x8f8d86, yt }) {
  const c = curva(E.cin); for (const t of [C.t, ...C.hecho.filter(h => h.m !== 'cristal' && !h.m.startsWith('luz_')).map(h => h.t)].flat()) { const m = (t[0][2] + t[1][2] + t[2][2]) / 3, y = (t[0][1] + t[1][1] + t[2][1]) / 3; if (m < z0 || m > z1 || y < .45) continue; O.tri('resto', [t[0], t[2], t[1]].map(v => [v[0] - v[3] * .03, v[1] - v[4] * .03, v[2] - v[5] * .03, -v[3], -v[4], -v[5]]), t[0][4] > .35 || y > c(m) + .16 ? techo : col); }
  const W = E.ancho / 2 - .1, [zt, yt0, fon] = tab;   // salpicadero: borde de atrás, altura y fondo
  O.caja('resto', 0, yt0 - .09, zt - fon / 2, W * 2, .18, fon, 0x1c1e21, .06); O.caja('resto', 0, yt0 - .3, zt - fon / 2 - .06, W * 2, .3, fon - .1, 0x232629); O.caja('resto', 0, yt0 - .38, zt - .02, .26, .5, .3, 0x1a1c1f);
  O.caja('cristal', 0, yt0 - .1, zt + .012, .22, .13, .02, 0x10181f, -.1); for (const s of [-1, 1]) O.caja('resto', s * (W - .14), yt0 - .09, zt + .008, .17, .08, .02, 0x0c0d0e);
  const [vx, vy, vz] = E.volante; O.caja('resto', vx, vy + .03, vz - .22, .36, .15, .16, 0x141619); O.caja('cristal', vx, vy + .05, vz - .135, .28, .09, .01, 0x0d1a22, -.2); O.tubo('resto', [vx, vy - .02, vz - .02], [vx, vy - .1, vz - .3], .035, 0x141618, 8);
  O.caja('resto', 0, ys - .33, (z0 + z1) / 2, W * 2, .04, z1 - z0, 0x1a1b1d);
  for (const s of [-1, 1]) for (const z of E.asientos || [.35]) { const x = s * Math.abs(vx); O.caja('resto', x, ys - .08, z - .05, .48, .2, .5, 0x2b2e33, .06); O.caja('resto', x, ys + .27, z + .26, .46, .62, .14, 0x2b2e33, .2); O.caja('resto', x, ys + .66, z + .36, .26, .18, .09, 0x2b2e33, .2); }
  O.caja('resto', 0, yt, z0 + espejoZ, .2, .06, .02, 0x101113);
}
export const _int = { monta, hazGrupo, comun, interior, limpias, lienzo, curva, lado, frente, detras, cima, rueda, Taller, casco, mez, kle, NEGRO, CRISTAL };

// ---------- modelos ----------
const M = {};
const luna = (a, za, b, zb) => k => [[-(a + k), za - k], [a + k, za - k], [b + k, zb + k], [-(b + k), zb + k]];
// calcomanía de texto en los dos costados; [z0, z1, y0, y1] en el coche y [u0, u1, v0, v1] en la lámina
const calca = (C, [a, b, c, d], [u0, u1, v0, v1]) => { for (const s of [1, -1]) C.pega(lado(s, [[a, c], [b, c], [b, d], [a, d]], .4), 'rotulos', v => [mez(u0, u1, s > 0 ? (b - v[2]) / (b - a) : (v[2] - a) / (b - a)), mez(v0, v1, (v[1] - c) / (d - c))]); };

// Policía Nacional: monovolumen compacto tipo Prius+, como el que está siempre en Hornos Caleros
M.policia = { nombre: 'Policía Nacional', ancho: 1.775, batalla: 2.78, radio: .326, goma: .205, llanta: 'diez', colLlanta: 0xc3c7ca, base: 0x0c1430, hombro: .04, tumba: .14, arco: [.2, .1], paso: .05,
  top: [[-2.33, .64], [-2.27, .74], [-2.05, .845], [-1.6, .96], [-1.2, 1.045], [-.78, 1.25], [-.36, 1.445], [.05, 1.545], [.5, 1.575], [1.2, 1.545], [1.72, 1.475], [2.0, 1.41], [2.06, 1.36], [2.16, 1.12], [2.23, .96], [2.285, .84]],
  cin: [[-2.33, .58], [-2.1, .735], [-1.6, .885], [-1.1, .955], [0, 1.0], [1.2, 1.055], [2.0, 1.1], [2.16, 1.0], [2.285, .8]], bajo: [[-2.33, .27], [-2.22, .2], [-1.8, .165], [1.7, .185], [2.15, .24], [2.285, .33]],
  retro: [-.72, 1.06], matD: [-2.352, .4], matT: [2.292, .74], volante: [-.37, .93, -.42, .42, .18], ojo: [-.37, 1.22, .12], asientos: [.42, 1.25],
  rotulos: () => lienzo(1024, 512, (g, w, h) => { g.fillStyle = '#f4f6f7'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 118px Arial, Helvetica, sans-serif'; g.fillText('POLICÍA', 330, 78, 520); g.fillText('NACIONAL', 330, 192, 620); g.font = '800 150px Arial'; g.fillText('POLICÍA', 330, 390, 620); g.font = '800 120px Arial'; g.fillText('091', 850, 420);
    // escudo sencillo
    g.save(); g.translate(850, 170); g.fillStyle = '#c9a43a'; g.beginPath(); for (let i = 0; i < 32; i++) { const a = i * PI / 16, r = i % 2 ? 78 : 118; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); g.fillStyle = '#1b2f6b'; g.beginPath(); g.ellipse(0, 4, 58, 68, 0, 0, TAU); g.fill(); g.fillStyle = '#c4202b'; g.fillRect(-34, -30, 68, 18); g.fillStyle = '#f2b705'; g.fillRect(-34, -12, 68, 26); g.fillStyle = '#c4202b'; g.fillRect(-34, 14, 68, 18); g.fillStyle = '#c9a43a'; g.fillRect(-26, -78, 52, 26); g.restore(); }),
  pinta(C, T, fino) {
    const E = M.policia, bl = 0xeef0f1;
    comun(C, T, fino, E, { marco: [[-1.12, .985], [-.75, 1.215], [-.3, 1.405], [.2, 1.478], [.75, 1.487], [1.35, 1.452], [1.8, 1.375], [1.98, 1.16], [1.9, 1.125]],
      vidrios: [[[-1.0, 1.015], [-.72, 1.2], [-.72, 1.03]], [[-.67, 1.03], [-.67, 1.225], [-.28, 1.388], [.1, 1.447], [.3, 1.46], [.3, 1.062]], [[.38, 1.066], [.38, 1.464], [.75, 1.468], [1.16, 1.446], [1.24, 1.105]], [[1.31, 1.109], [1.23, 1.44], [1.75, 1.35], [1.9, 1.155]]],
      lunas: [[luna(.7, -1.16, .575, -.36), 1.0], [luna(.6, 2.075, .67, 2.165), 1.1]],
      juntas: [[[-.8, .3], [-.86, .7], [-.8, 1.0]], [[.34, .28], [.34, 1.06]], [[1.13, .62], [1.22, .85], [1.27, 1.09]], [[-.8, .3], [.86, .31]], [[.86, .31], [1.0, .56], [1.13, .62]], [[-1.42, .77], [-1.62, .87]]], tiradores: [[.17, .93], [1.02, .965]] });
    // techo y remate de atrás blancos
    C.a(cima([[-1, -.42], [1, -.42], [1, 2.12], [-1, 2.12]], 1.38), 'pintura', bl); C.lados([[1.5, 1.42], [1.8, 1.40], [2.0, 1.16], [1.92, 1.1], [2.4, 1.1], [2.4, 1.5], [1.5, 1.6]].slice(3).concat([[1.86, 1.36]]), 'pintura', bl, .3);
    // banda de la bandera
    for (const [a, l, c] of [[-.74, .075, 0xb9131f], [-.665, .17, 0xf2b200], [-.495, .075, 0xb9131f]]) C.lados([[a, .24], [a + l, .24], [a + l - .3, .985], [a - .3, .985]], 'pintura', c);
    // morro: faros, rejilla y toma de aire
    C.lados([[-2.5, .605], [-2.5, .69], [-2.1, .79], [-1.7, .895], [-1.78, .81], [-2.05, .67]], 'luz_faro', 0x8e989e, .47); C.a(frente([[-.4, .645], [.4, .645], [.42, .695], [-.42, .695]], -2), 'resto', NEGRO); C.a(frente([[-.52, .29], [.52, .29], [.44, .52], [-.44, .52]], -2), 'resto', NEGRO);
    for (const s of [1, -1]) { C.a(frente([[s * .62, .34], [s * .78, .36], [s * .77, .48], [s * .6, .46]], -1.9), 'resto', NEGRO); C.a(lado(s, [[-2.02, .72], [-1.76, .845], [-1.72, .88], [-1.98, .8]], .4), s > 0 ? 'luz_int_d' : 'luz_int_i', 0xb07a48); }
    // zaga: pilotos verticales, portón y paragolpes
    for (const s of [1, -1]) { C.a([...lado(s, [[1.99, .93], [2.02, 1.1], [2.13, 1.19], [2.4, 1.12], [2.4, .84], [2.12, .84]], .56)], 'luz_freno', 0x8f1014); C.a([...lado(s, [[2.09, .79], [2.09, .835], [2.4, .835], [2.4, .79]], .62)], s > 0 ? 'luz_int_d' : 'luz_int_i', 0x9a5a30); }
    C.a(detras([[-.5, .3], [.5, .3], [.46, .42], [-.46, .42]], 2), 'resto', 0x141517); C.lados([[1.86, .43], [2.4, .43], [2.4, .447], [1.86, .447]], 'resto', NEGRO);
    if (!fino) return;
    for (const s of [1, -1]) { T.bola('metal', s * .6, .73, -2.13, .052, .05, .05, 0xdfe5e8, 12); T.bola('metal', s * .72, .765, -2.0, .04, .04, .04, 0xdfe5e8, 12); }
    T.caja('resto', 0, 1.415, 2.05, 1.12, .022, .14, bl, .12); T.caja('luz_freno', 0, 1.4, 2.122, .3, .016, .02, 0x7a0d10); limpias(T, -1.17, 1.055, .62);
    // puente de luces, bajo y azul
    T.caja('resto', 0, 1.588, .12, 1.16, .03, .2, 0x15171a); for (const s of [1, -1]) { T.caja(s > 0 ? 'luz_azul_2' : 'luz_azul_1', s * .39, 1.632, .12, .4, .062, .2, 0x1746b8); T.caja('resto', s * .165, 1.63, .12, .04, .056, .19, 0x101215); } T.caja('lente', 0, 1.628, .12, .28, .05, .17, 0x9aa2a8);
    T.tubo('resto', [.2, 1.545, 1.3], [.2, 1.86, 1.42], .006, 0x0c0d0e, 5);
    for (const s of [1, -1]) T.bola('metal', s * .69, .4, -2.2, .035, .035, .03, 0xc8ccd0, 8);
    calca(C, [.02, .98, .5, .86], [.01, .63, .535, 1]);
    C.pega(detras([[-.36, .86], [.36, .86], [.36, 1.0], [-.36, 1.0]], 2.1), 'rotulos', v => [mez(.01, .63, (v[0] + .36) / .72), mez(.08, .4, (v[1] - .86) / .14)]);
    C.pega(cima([[-.42, -2.0], [.42, -2.0], [.42, -1.72], [-.42, -1.72]], .7), 'rotulos', v => [mez(.63, .01, (v[0] + .42) / .84), mez(.08, .4, (v[2] + 2.0) / .28) ]); },
  dentro(O, C, E) { interior(O, C, E, { z0: -1.15, z1: 1.9, ys: .62, tab: [-.55, .98, .62], yt: 1.38, espejoZ: .78 }); } };

// ---------- sencillos: aparcados y tráfico ----------
const recorta = (P, a, b) => { for (const [s, k] of [[1, a], [-1, b]]) { const R = []; P.forEach((p, i) => { const q = P[(i + 1) % P.length], u = s * (p[0] - k), v = s * (q[0] - k); if (u >= 0) R.push(p); if (u * v < 0) { const t = u / (u - v); R.push([mez(p[0], q[0], t), mez(p[1], q[1], t)]); } }); P = R; } return P; };
const envuelve = P => { const Q = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]), f = L => { const R = []; for (const p of L) { while (R.length > 1 && (R.at(-1)[0] - R.at(-2)[0]) * (p[1] - R.at(-2)[1]) - (R.at(-1)[1] - R.at(-2)[1]) * (p[0] - R.at(-2)[0]) <= 1e-9) R.pop(); R.push(p); } R.pop(); return R; }; return [...f(Q), ...f(Q.reverse())]; };
// v: [inicio, techo delante, techo detrás, final] de los cristales; pil: pilares; lunas: [x, z, x, z, y] del parabrisas y la luneta
function facil(nombre, o) {
  const E = { nombre, sencillo: 1, llanta: 'cinco', goma: .2, retro: [o.v[0] + .3, curva(o.cin)(o.v[0]) + .08], colores: [0xe9e9e6, 0x1b1d20, 0x8b9196, 0x54595e, 0x7d1c1c, 0x24406b], color: 0xdfe0de, ...o };
  E.pinta = (C, T) => { const W = E.ancho / 2, top = curva(E.top), cin = curva(E.cin), z0 = E.top[0][0], z1 = E.top.at(-1)[0], [a, b, c, d] = E.v, cr = E.bombeo ?? .075, gr = 0x25282a;
    const caja = k => envuelve([[a + k * 1.7, cin(a) + .03 + k], [b + k * .4, top(b) - cr - .03 - k], ...[.33, .66].map(t => [mez(b, c, t), top(mez(b, c, t)) - cr - .03 - k]), [c - k * .4, top(c) - cr - .03 - k], [d - k * 1.7, cin(d) + .03 + k]]);
    const M = C.lados(caja(0), 'resto', NEGRO, W * .4), P = [-9, ...E.pil, 9]; for (let i = 0; i < P.length - 1; i++) { if (E.ciego && i >= E.ciego) break; const q = recorta(caja(.032), P[i] + .03, P[i + 1] - .03); if (q.length > 2) C.lados(q, 'cristal', CRISTAL, W * .4, M); }
    if (E.ciego) { }
    for (const [x, za, u, zb, h] of E.lunas) C.a(cima(luna(x, za, u, zb)(0), h), 'cristal', CRISTAL);
    const yn = top(z0 + .06), [f0, f1] = E.faro ?? [.15, .02], fl = E.fl ?? .42; C.lados([[z0 - .3, yn - f0], [z0 - .3, yn - f1], [z0 + fl, top(z0 + fl) - .075], [z0 + fl * .75, top(z0 + fl) - .075 - (f0 - f1) * .6]], 'lente', 0xaab4b9, W * (E.fx ?? .52));
    C.a(frente([[-W * .5, yn - f0 + .01], [W * .5, yn - f0 + .01], [W * .5, yn - f1 - .03], [-W * .5, yn - f1 - .03]], z0 + .3), 'resto', NEGRO); C.a(frente([[-W * .62, .3], [W * .62, .3], [W * .5, .46], [-W * .5, .46]], z0 + .3), 'resto', NEGRO);
    const [p0, p1, px = .6, pz = .22] = E.piloto; C.lados([[z1 - pz, p0 + .03], [z1 - pz, p1], [z1 + .3, p1], [z1 + .3, p0]], 'lente', 0x8c0f13, W * px);
    if (E.bajos) { C.lados([[z0 - 1, 0], [z1 + 1, 0], [z1 + 1, E.bajos], [z0 - 1, E.bajos]], 'resto', gr); C.a(frente([[-1, 0], [1, 0], [1, E.bajos + .04], [-1, E.bajos + .04]], z0 + .3), 'resto', gr); C.a(detras([[-1, 0], [1, 0], [1, E.bajos + .08], [-1, E.bajos + .08]], z1 - .3), 'resto', gr); }
    if (E.techoN) C.a(cima([[-1, b - .25], [1, b - .25], [1, z1], [-1, z1]], top((b + c) / 2) - .16), 'resto', 0x121416);
    if (E.barras) for (const s of [1, -1]) T.caja("resto", s * (W - .24), top((b + c) / 2) - .02, (b + c) / 2 + .1, .04, .06, (c - b) * .72, 0x2b2e31); if (E.extra) E.extra(T, W); };
  return E;
}
const BJ = (z0, z1, y = .19) => [[z0, y + .1], [z0 + .14, y + .02], [z0 + .5, y], [z1 - .5, y], [z1 - .1, y + .06], [z1, y + .13]];
M.ciudad = facil('Coche de ciudad', { ancho: 1.63, batalla: 2.32, radio: .295, tumba: .15, bombeo: .1, top: [[-1.78, .66], [-1.72, .8], [-1.5, .92], [-1.12, 1.0], [-.62, 1.32], [-.25, 1.46], [.25, 1.49], [.9, 1.45], [1.25, 1.34], [1.5, 1.05], [1.68, .84], [1.76, .64]], cin: [[-1.78, .6], [-1.5, .84], [-1, .93], [.9, .98], [1.5, .9], [1.76, .6]], bajo: BJ(-1.78, 1.76), v: [-1.0, -.3, .75, 1.22], pil: [.42], lunas: [[.6, -1.07, .5, -.36, .95], [.5, 1.26, .58, 1.5, 1.0]], faro: [.17, .02], fl: .3, fx: .55, piloto: [.7, .9, .66], colores: [0xe9e9e6, 0xb9d3cf, 0xa8231c, 0xe6d9b0, 0x1b1d20] });
M.utilitario = facil('Utilitario', { ancho: 1.73, batalla: 2.55, radio: .31, top: [[-2.05, .62], [-1.98, .76], [-1.7, .88], [-1.12, 1.0], [-.5, 1.32], [-.1, 1.43], [.4, 1.455], [1.1, 1.42], [1.55, 1.32], [1.78, 1.05], [1.92, .9], [1.99, .66]], cin: [[-2.05, .56], [-1.7, .8], [-1, .93], [.8, 1.0], [1.7, .99], [1.99, .6]], bajo: BJ(-2.05, 1.99), v: [-.98, -.15, 1.0, 1.55], pil: [.32, 1.12], lunas: [[.65, -1.06, .54, -.24, .95], [.52, 1.55, .6, 1.76, 1.05]], piloto: [.78, .97, .55] });
M.compacto = facil('Compacto', { ancho: 1.79, batalla: 2.63, radio: .32, top: [[-2.15, .6], [-2.09, .74], [-1.8, .87], [-1.18, .99], [-.5, 1.32], [-.08, 1.43], [.45, 1.455], [1.2, 1.425], [1.72, 1.33], [1.94, 1.04], [2.07, .9], [2.13, .66]], cin: [[-2.15, .54], [-1.8, .79], [-1, .91], [.8, .96], [1.85, .97], [2.13, .6]], bajo: BJ(-2.15, 2.13, .17), v: [-1.02, -.12, 1.15, 1.66], pil: [.34, 1.22], lunas: [[.67, -1.12, .55, -.22, .94], [.54, 1.72, .62, 1.93, 1.04]], faro: [.13, .02], piloto: [.8, .93, .42], colores: [0x1b1d20, 0xe9e9e6, 0x7d1c1c, 0x24406b, 0x8b9196] });
M.tres = facil('Tres puertas de los noventa', { ancho: 1.61, batalla: 2.44, radio: .285, llanta: 'chapa', goma: .165, hombro: .02, top: [[-1.86, .62], [-1.81, .74], [-1.6, .82], [-1.02, .93], [-.45, 1.27], [-.12, 1.37], [.4, 1.4], [1.0, 1.375], [1.3, 1.29], [1.62, .96], [1.78, .84], [1.86, .62]], cin: [[-1.86, .56], [-1.6, .76], [-.9, .87], [1.4, .91], [1.7, .84], [1.86, .56]], bajo: BJ(-1.86, 1.86, .2), v: [-.86, -.16, .92, 1.36], pil: [.42], lunas: [[.6, -.97, .52, -.22, .9], [.5, 1.32, .56, 1.6, .97]], fl: .24, piloto: [.68, .84, .6], bajos: .34, colores: [0x7d1c1c, 0xe9e9e6, 0x2f5a78, 0x8b9196, 0x3d5a3f] });
M.berlina = facil('Berlina', { ancho: 1.82, batalla: 2.72, radio: .325, top: [[-2.26, .58], [-2.2, .72], [-1.9, .85], [-1.18, .97], [-.45, 1.31], [-.02, 1.42], [.45, 1.44], [.95, 1.39], [1.72, 1.08], [2.0, 1.06], [2.22, 1.02], [2.3, .84], [2.34, .62]], cin: [[-2.26, .52], [-1.9, .77], [-1.1, .89], [.8, .95], [1.9, .98], [2.2, .92], [2.34, .56]], bajo: BJ(-2.26, 2.34, .16), v: [-1.0, -.08, .8, 1.5], pil: [.36, 1.14], lunas: [[.68, -1.12, .55, -.18, .92], [.52, 1.0, .63, 1.66, 1.02]], piloto: [.8, .96, .5], colores: [0x1b1d20, 0xe9e9e6, 0x54595e, 0x8b9196, 0x1f2f4a] });
M.clasica = facil('Berlina de los noventa', { ancho: 1.69, batalla: 2.54, radio: .295, llanta: 'chapa', goma: .18, hombro: .02, bombeo: .05, cuadrado: .65, arco: [.07, .04], top: [[-2.1, .62], [-2.06, .76], [-1.8, .82], [-1.0, .93], [-.4, 1.28], [-.08, 1.375], [.4, 1.4], [.88, 1.36], [1.38, 1.02], [1.6, 1.0], [2.02, .97], [2.09, .86], [2.12, .62]], cin: [[-2.1, .56], [-1.8, .77], [-.9, .88], [1.3, .93], [2.0, .9], [2.12, .56]], bajo: BJ(-2.1, 2.12, .2), v: [-.86, -.12, .74, 1.2], pil: [.3, 1.02], lunas: [[.63, -.95, .55, -.19, .9], [.53, .93, .6, 1.35, .98]], fl: .12, fx: .5, piloto: [.72, .9, .5], bajos: .36, colores: [0x8b9196, 0xe9e9e6, 0x5b1a22, 0x24406b, 0xb8a98a] });
M.familiar = facil('Familiar', { ancho: 1.8, batalla: 2.68, radio: .32, top: [[-2.2, .6], [-2.14, .74], [-1.85, .86], [-1.18, .98], [-.48, 1.31], [-.05, 1.42], [.5, 1.455], [1.5, 1.43], [2.0, 1.36], [2.2, 1.06], [2.31, .92], [2.36, .66]], cin: [[-2.2, .54], [-1.85, .78], [-1, .9], [1.0, .95], [2.1, .98], [2.36, .6]], bajo: BJ(-2.2, 2.36, .17), v: [-1.0, -.1, 1.62, 2.02], pil: [.35, 1.2], lunas: [[.67, -1.12, .55, -.2, .93], [.55, 2.0, .62, 2.19, 1.04]], piloto: [.8, 1.0, .55], barras: 1, colores: [0x54595e, 0x1f2f4a, 0xe9e9e6, 0x8b9196] });
M.crossover = facil('Todocamino', { ancho: 1.84, batalla: 2.65, radio: .355, hombro: .045, top: [[-2.18, .74], [-2.12, .9], [-1.85, 1.02], [-1.2, 1.13], [-.58, 1.46], [-.15, 1.59], [.4, 1.625], [1.2, 1.59], [1.7, 1.49], [1.95, 1.17], [2.1, 1.0], [2.18, .72]], cin: [[-2.18, .66], [-1.85, .94], [-1, 1.05], [.8, 1.1], [1.85, 1.12], [2.18, .66]], bajo: BJ(-2.18, 2.18, .27), v: [-1.02, -.18, 1.1, 1.66], pil: [.32, 1.2], lunas: [[.69, -1.14, .57, -.3, 1.08], [.56, 1.71, .64, 1.94, 1.17]], faro: [.13, .02], piloto: [.93, 1.1, .5], bajos: .42, aletin: .055, barras: 1, colores: [0xe9e9e6, 0x1b1d20, 0x54595e, 0x7d1c1c, 0x3a4a3a] });
M.campero = facil('Todocamino pequeño', { ancho: 1.78, batalla: 2.6, radio: .335, top: [[-2.05, .7], [-1.99, .85], [-1.72, .97], [-1.12, 1.07], [-.55, 1.4], [-.15, 1.52], [.4, 1.555], [1.1, 1.52], [1.55, 1.42], [1.8, 1.12], [1.96, .96], [2.03, .7]], cin: [[-2.05, .62], [-1.72, .89], [-1, 1.0], [.8, 1.06], [1.7, 1.08], [2.03, .64]], bajo: BJ(-2.05, 2.03, .24), v: [-.98, -.18, .98, 1.5], pil: [.32, 1.1], lunas: [[.66, -1.06, .55, -.28, 1.02], [.54, 1.57, .61, 1.79, 1.12]], piloto: [.86, 1.05, .52], bajos: .38, aletin: .05, techoN: 1, colores: [0xc4632a, 0xe9e9e6, 0x7d1c1c, 0x2f5a78, 0xb3aa92] });
M.todoterreno = facil('Todoterreno', { ancho: 1.86, batalla: 2.75, radio: .39, goma: .25, hombro: .02, tumba: .09, bombeo: .05, cuadrado: .55, arco: [.05, .02], top: [[-2.2, .8], [-2.17, 1.02], [-2.0, 1.08], [-1.05, 1.16], [-.72, 1.56], [-.45, 1.76], [0, 1.82], [1.6, 1.81], [2.1, 1.77], [2.19, 1.6], [2.23, 1.1], [2.25, .8]], cin: [[-2.2, .74], [-2.0, 1.03], [-1, 1.1], [2.1, 1.12], [2.25, .74]], bajo: BJ(-2.2, 2.25, .36), v: [-.92, -.5, 1.9, 2.05], pil: [.25, 1.15], lunas: [[.72, -1.02, .67, -.56, 1.14]], fl: .1, fx: .55, faro: [.24, .06], piloto: [.86, 1.12, .8, .08], bajos: .5, aletin: .06, barras: 1, extra: T => { const g = new THREE.CylinderGeometry(.36, .36, .22, 14); g.rotateX(PI / 2); g.translate(-.12, 1.13, 2.34); T.geo('resto', g, GOMA); const q = new THREE.CylinderGeometry(.24, .24, .23, 12); q.rotateX(PI / 2); q.translate(-.12, 1.13, 2.345); T.geo('resto', q, 0x8c9196); T.caja('cristal', 0, 1.5, 2.2, 1.24, .32, .03, CRISTAL, -.08); }, colores: [0x3d4a38, 0xe9e9e6, 0x8b9196, 0x24303c] });
M.mono = facil('Monovolumen', { ancho: 1.82, batalla: 2.75, radio: .325, top: [[-2.15, .68], [-2.09, .83], [-1.8, .98], [-1.4, 1.1], [-.8, 1.42], [-.3, 1.6], [.35, 1.665], [1.2, 1.64], [1.85, 1.53], [2.08, 1.18], [2.2, .98], [2.26, .7]], cin: [[-2.15, .6], [-1.8, .88], [-1.2, 1.0], [.8, 1.06], [2.0, 1.1], [2.26, .64]], bajo: BJ(-2.15, 2.26, .19), v: [-1.25, -.38, 1.42, 1.86], pil: [-.72, .38, 1.28], lunas: [[.69, -1.34, .56, -.44, 1.03], [.57, 1.86, .64, 2.07, 1.17]], piloto: [.9, 1.2, .66, .16], colores: [0x8b9196, 0x24406b, 0xe9e9e6, 0x5b1a22] });
M.ludo = facil('Furgoneta de pasajeros', { ancho: 1.83, batalla: 2.72, radio: .32, llanta: 'chapa', hombro: .03, tumba: .085, bombeo: .07, cuadrado: .62, arco: [.16, .03], top: [[-2.18, .74], [-2.12, .9], [-1.85, 1.04], [-1.4, 1.14], [-.78, 1.55], [-.4, 1.75], [.1, 1.82], [1.5, 1.82], [1.98, 1.78], [2.08, 1.62], [2.15, 1.1], [2.2, .78]], cin: [[-2.18, .66], [-1.85, .95], [-1.2, 1.05], [1.9, 1.09], [2.2, .72]], bajo: BJ(-2.18, 2.2, .22), v: [-1.22, -.46, 1.68, 1.96], pil: [.3, 1.26], lunas: [[.73, -1.32, .66, -.5, 1.07]], piloto: [.84, 1.34, .78, .1], bajos: .4, extra: T => T.caja('cristal', 0, 1.42, 2.1, 1.3, .42, .03, CRISTAL, -.13), colores: [0xe9e9e6, 0x8b9196, 0x7d1c1c, 0x54595e] });
M.furgoneta = { ...M.ludo, nombre: 'Furgoneta cerrada' }; M.furgoneta = facil('Furgoneta cerrada', { ...M.ludo, nombre: 'Furgoneta cerrada', pinta: undefined, v: [-1.22, -.46, .1, .3], pil: [], color: 0xe9e9e6, colores: [0xe9e9e6, 0xe9e9e6, 0x8b9196, 0x24406b] });
M.furgon = facil('Furgón grande', { ancho: 2.02, batalla: 3.3, radio: .34, llanta: 'chapa', goma: .22, hombro: .025, tumba: .11, bombeo: .08, cuadrado: .55, arco: [.15, .02], top: [[-2.62, .84], [-2.56, 1.02], [-2.3, 1.2], [-1.98, 1.32], [-1.4, 1.92], [-1.1, 2.24], [-.7, 2.42], [-.1, 2.47], [2.5, 2.47], [2.76, 2.42], [2.82, 2.2], [2.86, 1.2], [2.88, .82]], cin: [[-2.62, .76], [-2.3, 1.1], [-1.8, 1.22], [2.6, 1.26], [2.88, .78]], bajo: BJ(-2.62, 2.88, .26), v: [-1.78, -1.28, -.95, -.72], pil: [], lunas: [[.82, -1.92, .74, -1.24, 1.27]], piloto: [.9, 1.5, .86, .08], bajos: .5, matT: [2.895, .7], colores: [0xe9e9e6, 0xe9e9e6, 0xe9e9e6, 0x24406b, 0x8b9196] });

export const COCHES = {};
const alta = (id, detallado) => { const E = M[id]; COCHES[id] = { nombre: E.nombre, largo: +((E.fin ?? E.top.at(-1)[0]) - E.top[0][0]).toFixed(2), ancho: E.ancho, alto: E.alto || Math.max(...E.top.map(p => p[1])), centro: +(((E.fin ?? E.top.at(-1)[0]) + E.top[0][0]) / 2).toFixed(3), batalla: E.batalla, radio: E.radio, detallado, colores: E.colores, hazlo: o => hazGrupo(id, E, o) }; };
for (const id of ['policia']) alta(id, true);
export const SENCILLOS = Object.keys(M).filter(k => M[k].sencillo); for (const id of SENCILLOS) alta(id, false);
// las dos geometrías de un modelo ligero, para repetirlo con InstancedMesh: `pintura` admite color por instancia y `resto` no
export function sencillo(id) { const E = M[id], T = monta(E, false), R = RUEDAS.map(([n, s, d]) => rueda(T, 'resto', E.radio, E.goma ?? .2, E.llanta, false, s, s * (E.ancho / 2 - (E.goma ?? .2) / 2 - (E.mete ?? .025)), E.radio, d * E.batalla / 2)); return { ...COCHES[id], pintura: funde(T, ['pintura']), resto: funde(T, ['resto', 'metal', 'espejo', 'cristal', 'lente', ...Object.keys(T.L).filter(n => n.startsWith('luz_'))]) }; }
