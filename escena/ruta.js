// Por qué calle vas, en directo (v86): junta las posiciones del GPS con el mapa de calles y da el camino que se dibuja.
// Coordenadas en metros desde el centro de Ávila: x hacia el este, y hacia el norte. Los ángulos van en radianes (0 = este).
// En un cruce no se sabe por dónde vas a salir: se supone lo más probable y, si te vas por otro lado, se corrige sin salto.
const PI = Math.PI, mod = a => { a = (a + PI) % (2 * PI); return (a < 0 ? a + 2 * PI : a) - PI; };
const DETRAS = 90, DELANTE = 170;   // metros de camino dibujado por detrás y por delante

export class Ruta {
  constructor(D) {
    this.kx = 111320 * Math.cos(D.lat * PI / 180); this.ky = 110540; this.lat = D.lat; this.lon = D.lon;
    this.X = D.n.filter((_, i) => i % 2 === 0).map(v => v / 10); this.Y = D.n.filter((_, i) => i % 2).map(v => v / 10);
    this.W = D.w.map(w => ({ hw: w[0], an: w[1] / 10, one: w[2], car: w[3], ro: w[4] & 1, tun: w[4] & 2, zona: w[4] & 4, ramal: w[4] & 8, n: D.nm[w[5]] })); this.nm = D.nm; this.O = D.o || {};
    this.E = []; this.sale = this.X.map(() => []); this.H = new Map();
    D.w.forEach((w, k) => { const p = w.slice(6); for (let i = 0; i + 1 < p.length; i++) { let f = -1, b = -1; if (w[2] >= 0) f = this.arco(p[i], p[i + 1], k); if (w[2] <= 0) b = this.arco(p[i + 1], p[i], k); if (f >= 0 && b >= 0) { this.E[f].rev = b; this.E[b].rev = f; } } });
    this.S = null; this.plan = []; this.s = 0; this.er = [0, 0, 0]; this.corr = 0; this.lejos = 9; this.lado = 0; this.val = 0; this.yaw = []; this.fijo = 0;
  }
  arco(a, b, w) {
    const x = this.X[a], y = this.Y[a], dx = this.X[b] - x, dy = this.Y[b] - y, L = Math.hypot(dx, dy); if (L < 0.05) return -1;
    const k = this.E.push({ a, b, w: this.W[w], x, y, dx: dx / L, dy: dy / L, L, h: Math.atan2(dy, dx), rev: -1, o: this.O[a + '_' + b] }) - 1; this.sale[a].push(k);
    const n = Math.ceil(L / 30), c = new Set(); for (let i = 0; i <= n; i++) c.add(Math.floor((x + dx * i / n) / 60) + '_' + Math.floor((y + dy * i / n) / 60)); for (const q of c) { if (!this.H.has(q)) this.H.set(q, []); this.H.get(q).push(k); } return k;
  }
  xy(lat, lon) { return [(lon - this.lon) * this.kx, (lat - this.lat) * this.ky]; }
  // a cuánto queda el carril de la derecha de la línea central de la calle
  carril(e) { return e.o ?? this.off(e.w); }   // en las calles medidas, el carril que va por el asfalto de verdad
  off(w) { return w.ro ? (w.car > 1 ? 0.6 : 0) : w.one ? (w.car > 1 ? w.an / 4 : 0) : w.an > 4.4 ? w.an / 4 : 0; }
  cerca(x, y, r) {
    const L = new Map(), i = Math.floor(x / 60), j = Math.floor(y / 60); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const k of this.H.get((i + a) + '_' + (j + b)) || []) { if (L.has(k)) continue; const e = this.E[k], t = Math.max(0, Math.min(e.L, (x - e.x) * e.dx + (y - e.y) * e.dy)), o = this.carril(e), d = Math.hypot(e.x + e.dx * t + e.dy * o - x, e.y + e.dy * t - e.dx * o - y); if (d < r) L.set(k, { k, t, d }); }
    return [...L.values()].sort((a, b) => a.d - b.d).slice(0, 14);
  }
  // camino más corto desde el final de un tramo, hasta lim metros: a qué distancia queda el principio de cada tramo
  desde(k0, lim) {
    const e0 = this.E[k0], D = new Map([[e0.b, 0]]), P = new Map([[e0.b, k0]]), Q = [[0, e0.b]]; while (Q.length) { let m = 0; for (let i = 1; i < Q.length; i++) if (Q[i][0] < Q[m][0]) m = i; const [d, u] = Q.splice(m, 1)[0]; if (d > D.get(u)) continue;
      for (const k of this.sale[u]) { const e = this.E[k], p = P.get(u); if (this.E[p].rev === k) continue; const q = d + e.L; if (q < lim && q < (D.get(e.b) ?? 1e9)) { D.set(e.b, q); P.set(e.b, k); Q.push([q, e.b]); } } }
    return { D, P };
  }
  // una posición nueva: { x, y, h (rumbo o null), v (m/s), acc }
  fix(g) {
    const u = this.ult; if (u && this.S && Math.hypot(g.x - u.x, g.y - u.y) < 3 && g.v < 1.5) return; this.ult = g;
    const r = Math.max(28, Math.min(45, (g.acc || 8) * 2)), sg = Math.max(5, Math.min(14, (g.acc || 8) * 0.7)), C = this.cerca(g.x, g.y, r); this.lejos = C.length ? C[0].d : 99; if (!C.length) { this.S = null; this.fuera = (this.fuera || 0) + 1; return; }
    const S = [], dm = u ? Math.hypot(g.x - u.x, g.y - u.y) : 0, T = this.S && dm < 400 ? this.S.map(p => this.desde(p.k, dm + 90)) : null;
    for (const c of C) { const e = this.E[c.k]; let em = (c.d / sg) ** 2 / 2; if (g.h != null && g.v > 1.8) em += Math.min(9, (Math.abs(mod(g.h - e.h)) / 0.42) ** 2 / 2); if (e.w.hw === 8) em += 0.8;
      let mejor = null; if (T) this.S.forEach((p, i) => { let dr, cam = null; if (p.k === c.k && c.t >= p.t - 6) { dr = c.t - p.t; cam = p.cam; } else if (e.rev === p.k) { dr = 25 + Math.abs(e.L - c.t - p.t); cam = [...p.cam, c.k]; } else { const d = T[i].D.get(e.a); if (d == null || (e.rev >= 0 && T[i].P.get(e.a) === e.rev)) return; dr = this.E[p.k].L - p.t + d + c.t; }
        const q = p.q + Math.min(9, Math.abs(dr - dm) / (4 + dm * 0.12)); if (!mejor || q < mejor.q) { if (!cam) { const L = [c.k]; let n = e.a; for (let z = 0; z < 60 && n !== this.E[p.k].b; z++) { const k = T[i].P.get(n); L.unshift(k); n = this.E[k].a; } cam = [...p.cam, ...L]; } mejor = { q, cam }; } });
      S.push({ k: c.k, t: c.t, q: (mejor ? mejor.q : T ? 14 : 0) + em, cam: (mejor ? mejor.cam : [c.k]).slice(-40), roto: T && !mejor }); }
    S.sort((a, b) => a.q - b.q); const m = S[0].q; S.forEach(s => { s.q -= m; }); this.S = S.filter(s => s.q < 14).slice(0, 7); this.fuera = this.lejos > 22 ? (this.fuera || 0) + 1 : 0;
    const b = this.S[0]; this.n = (this.n || 0) + 1; this.b = b; this.sigue(b, g);
  }
  sigue(b, g) {
    const ahora = g.now ?? Date.now();
    // ¿el camino dibujado ya pasa por ese tramo, cerca de donde está el coche?
    let i = -1, q = 1e9; this.plan.forEach((p, j) => { if (p.k !== b.k) return; const d = Math.abs(p.s + b.t - this.s); if (d < q) { q = d; i = j; } });
    if (i >= 0 && q < 70) { this.corr = this.plan[i].s + b.t + g.v * 0.5 - this.s; this.mal = 0; this.alarga(Math.max(i, this.donde())); return; }
    // otro camino: se espera a la segunda posición que lo confirme, salvo que ya sea evidente
    this.mal = (this.mal || 0) + 1; if (this.plan.length && ahora < this.fijo) return; if (this.plan.length && this.mal < 2 && (this.S[1] || { q: 9 }).q < 1.5) return; this.mal = 0;
    this.pon(b.cam, b.k, b.t + g.v * 0.5);
  }
  donde() { let i = 0; while (i + 1 < this.plan.length && this.plan[i + 1].s <= this.s) i++; return i; }
  // cambia el camino por la lista de tramos L y coloca el coche en el último tramo k, a t metros; lo que salte se reparte
  pon(L, k, t) {
    const antes = this.X1 ? this.pos() : null; this.monta(L.slice(0, L.lastIndexOf(k) + 1)); const i = this.plan.length - 1; this.s = this.plan[i].s + t; this.alarga(i, true); this.corr = 0;
    if (antes) { const p = this.pos(0); this.er = [antes[0] - p[0], antes[1] - p[1], mod(antes[2] - p[2])]; if (Math.hypot(this.er[0], this.er[1]) > 45) this.er = [0, 0, 0]; }
  }
  monta(L) { let s = 0; this.plan = L.map(k => { const p = { k, s }; s += this.E[k].L; return p; }); }
  // por dónde seguirá: la ruta del navegador, el intermitente, tus costumbres y, si no hay nada, de frente
  elige(k, d) {
    const e = this.E[k], O = this.sale[e.b].filter(j => j !== e.rev); if (O.length < 2) return O[0]; const P = this.pista ? this.pista(e, this.X[e.b], this.Y[e.b], d) : null;
    let m = null, q = 1e9; for (const j of O) { const f = this.E[j], g = mod(f.h - e.h); let c = Math.abs(g) * 2; if (f.w.n && f.w.n === e.w.n) c -= 0.7; if (f.w.hw === 8 && e.w.hw !== 8) c += 1.2; if (f.w.hw > e.w.hw) c += 0.15 * Math.min(3, f.w.hw - e.w.hw);
      if (e.w.ro) { c = f.w.ro ? 1.2 : Math.abs(mod(f.h - (this.entra ?? f.h))) * 1.6; if (f.w.hw === 8) c += 1; } else if (f.w.ro) c -= 3;
      if (P) { if (P.via && P.via(f)) c -= 6; if (P.lado && Math.sign(-g) === P.lado && Math.abs(g) > 0.4) c -= 4 * (P.k || 1); } if (c < q) { q = c; m = j; } } return m;
  }
  alarga(i, ya) {
    // el tramo i se queda; de ahí en adelante se vuelve a pensar
    const L = this.plan.slice(0, i + 1).map(p => p.k), v0 = this.plan.map(p => p.k).join(); let s = this.plan[i].s + this.E[L[i]].L, ini = 0; const base = this.plan[0].s;
    for (let j = i; j >= 0; j--) if (!this.E[L[j]].w.ro) { this.entra = this.E[L[j]].h; break; }
    const visto = new Set(); while (s < this.s + DELANTE && L.length < 200) { const k = this.elige(L[L.length - 1], s - this.s); if (k == null || visto.has(k)) break; visto.add(k); if (!this.E[k].w.ro) this.entra = this.E[k].h; L.push(k); s += this.E[k].L; }
    while (ini < i && this.plan[ini].s + this.E[L[ini]].L < this.s - DETRAS) ini++;
    if (!ya && L.join() === v0 && ini === 0) return; const corte = this.plan[ini].s - base; const p0 = !ya && this.X1 ? this.pos() : null; this.monta(L.slice(ini)); this.s -= corte + base; this.traza(); if (this.cu != null) this.cu -= corte + base;
    if (p0) { const p = this.pos(0); const d = [p0[0] - p[0], p0[1] - p[1], mod(p0[2] - p[2])]; this.er = d; }
  }
  // línea por la que va el coche, metro a metro: el carril derecho, con las esquinas redondeadas
  traza() {
    const N0 = this.plan.length, fin = this.plan[N0 - 1].s + this.E[this.plan[N0 - 1].k].L, N = Math.max(3, Math.floor(fin) + 1), x = new Float64Array(N), y = new Float64Array(N), o = new Float64Array(N); let j = 0;
    for (let i = 0; i < N; i++) { while (j + 1 < N0 && this.plan[j + 1].s <= i) j++; const p = this.plan[j], e = this.E[p.k], t = Math.min(e.L, i - p.s); x[i] = e.x + e.dx * t; y[i] = e.y + e.dy * t; o[i] = this.carril(e); }
    const gs = (a, s) => { const n = Math.ceil(3.2 * s), K = []; let z = 0; for (let k = -n; k <= n; k++) { const g = Math.exp(-k * k / 2 / s / s); K.push(g); z += g; } return Float64Array.from(a, (_, i) => { let q = 0; for (let k = -n; k <= n; k++) q += K[k + n] * a[Math.max(0, Math.min(N - 1, i + k))]; return q / z; }); };
    const o2 = gs(o, 6), a = gs(x, 2.2), b = gs(y, 2.2), c = new Float64Array(N), d = new Float64Array(N); for (let i = 0; i < N; i++) { const p = Math.max(0, i - 1), q = Math.min(N - 1, i + 1), tx = a[q] - a[p], ty = b[q] - b[p], l = Math.hypot(tx, ty) + 1e-9; c[i] = a[i] + ty / l * o2[i]; d[i] = b[i] - tx / l * o2[i]; }
    this.X1 = gs(c, 2.2); this.Y1 = gs(d, 2.2); this.N = N; const A = this.A1 = new Float64Array(N); let h0 = 0; for (let i = 0; i < N; i++) { const p = Math.max(0, i - 1), q = Math.min(N - 1, i + 1), h = Math.atan2(this.Y1[q] - this.Y1[p], this.X1[q] - this.X1[p]); h0 = i ? h0 + mod(h - h0) : h; A[i] = h0; }
  }
  at(A, s) { s = Math.max(0, Math.min(this.N - 1.001, s)); const i = s | 0; return A[i] + (A[i + 1] - A[i]) * (s - i); }
  rumbo(s) { return (this.at(this.A1, s - 1.5) + this.at(this.A1, s) + this.at(this.A1, s + 1.5)) / 3; }
  pos(k = 1) { const a = this.rumbo(this.s) , l = this.lado; return [this.at(this.X1, this.s) + Math.sin(a) * l + this.er[0] * k, this.at(this.Y1, this.s) - Math.cos(a) * l + this.er[1] * k, a + this.er[2] * k]; }
  // avanza dt segundos a v m/s (negativo = marcha atrás); w = lo que gira el coche, en grados por segundo (+ derecha) o null
  anda(dt, v, w, ahora = Date.now()) {
    if (!this.X1) return; const m = v * dt; if (v > 0 && v < 4 && this.corr < -12) { this.s -= m; this.corr += m; }   // despacio y el GPS se queda atrás: está maniobrando hacia atrás
    else if (v > 0.6) { const c = Math.max(-m * 0.6, Math.min(m * 0.9, this.corr * Math.min(1, dt * 1.3))); this.s += m + c; this.corr -= c; } else this.s += m; this.s = Math.max(0, Math.min(this.N - 2, this.s));
    if (Math.abs(v) > 0.3) { const k = Math.exp(-dt * 1.9); this.er = this.er.map(q => q * k); if (this.lado) { const n = Math.max(0, Math.abs(this.lado) - Math.abs(m) * 0.25); this.lado = Math.sign(this.lado) * n; } }
    if (w != null && v > 1) { this.yaw.push([ahora, w * dt]); while (this.yaw.length && ahora - this.yaw[0][0] > 2200) this.yaw.shift(); if (ahora - (this.yt || 0) > 200) { this.yt = ahora; this.giro(this.yaw.reduce((a, b) => a + b[1], 0), ahora); } } else this.yaw.length = 0;
  }
  // el coche empieza a girar en un cruce: se toma ya esa calle, sin esperar al GPS
  giro(g, ahora) {
    if (Math.abs(g) < 16 || ahora < this.fijo) return; const r = -g * PI / 180;
    for (let i = 0; i + 1 < this.plan.length; i++) { const s = this.plan[i + 1].s; if (s < this.s - 14 || s > this.s + 9) continue; const e = this.E[this.plan[i].k], act = mod(this.E[this.plan[i + 1].k].h - e.h); if (e.w.ro || (Math.sign(act) === Math.sign(r) && Math.abs(act) > 0.35)) continue;
      const O = this.sale[e.b].filter(j => j !== e.rev).map(j => [j, mod(this.E[j].h - e.h)]).filter(o => Math.sign(o[1]) === Math.sign(r) && Math.abs(o[1]) > 0.5).sort((a, b) => Math.abs(a[1]) - Math.abs(b[1])); if (!O.length) continue;
      const L = this.plan.slice(0, i + 1).map(p => p.k); L.push(O[0][0]); this.pon(L, O[0][0], Math.max(0, this.s - s)); this.fijo = ahora + 2600; this.giros = (this.giros || 0) + 1; return; }
  }
  // La coloca aparcada junto al bordillo derecho de la calle más cercana. cara = hacia dónde miraba (rumbo de brújula) o null
  aparca(lat, lon, cara) {
    const [x, y] = this.xy(lat, lon), h = cara == null ? null : (90 - cara) * PI / 180; let m = null, q = 1e9; for (const c of this.cerca(x, y, 32)) { const e = this.E[c.k]; if (!e.w.zona || e.w.tun || e.w.ro) continue; const p = c.d + (h == null ? 0 : (1 - Math.cos(h - e.h)) * 8) + (e.L < 6 ? 3 : 0); if (p < q) { q = p; m = c; } } if (!m) return false;
    // un trozo de calle por detrás, para que la vista tenga de dónde venir
    const L = [m.k]; let l = 0; while (l < 30) { const e = this.E[L[0]], k = this.E.findIndex((f, i) => f.b === e.a && i !== e.rev && Math.abs(mod(f.h - e.h)) < 0.8); if (k < 0 || L.includes(k)) break; L.unshift(k); l += this.E[k].L; }
    this.S = null; this.er = [0, 0, 0]; this.lado = 0; this.X1 = null; this.pon(L, m.k, m.t);
    const J = this.cruces(), lib = s => J.every(j => Math.abs(j - s) > 11) && s > 4 && s < this.N - 4, s0 = this.s; for (let d = 0; d < 45; d++) { const s = [s0 + d, s0 - d].find(lib); if (s != null) { this.s = s; break; } }
    const e = this.E[this.plan[this.donde()].k], w = e.w; this.n = 0; this.lado = Math.max(0, w.an / 2 - 1.02 - this.carril(e)); this.vecinos = [-5.9, 5.9].filter(d => J.every(j => Math.abs(j - this.s - d) > 5)).map(d => { const s = this.s + d, a = this.rumbo(s), l = this.lado; return [this.at(this.X1, s) + Math.sin(a) * l, this.at(this.Y1, s) - Math.cos(a) * l, a]; }); return true;
  }
  cruces() { return this.plan.slice(1).filter(p => this.sale[this.E[p.k].a].length > 2).map(p => p.s); }
  via() { return this.plan.length ? this.E[this.plan[this.donde()].k].w : null; }
  // ¿se puede enseñar la calle de verdad? hace falta estar en una calle de la zona con edificios
  vale() { const w = this.via(); if (w && Date.now() < (this.gracia || 0)) return true;   // recién salida de donde estaba aparcada
     return !!(w && this.S && this.n >= 2 && this.b && this.E[this.b.k].w.zona && !this.E[this.b.k].w.tun && (this.fuera || 0) < 3); }
}
