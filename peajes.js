// Peajes: cuánto cuesta la ruta según por dónde y A QUÉ HORA pasas.
// - AP-6, AP-51 y AP-61 (Castellana de Autopistas): tarifas oficiales 2026 para turismos (ligeros),
//   publicadas por el Ministerio de Transportes, vigentes desde el 01/01/2026.
//   La AP-6 tiene precio único; la AP-51 y la AP-61 cambian por franjas (valle, normal, punta).
// - El resto (Madrid, España, Portugal y Francia): estimación por km de peaje según el país,
//   marcada como aproximada. Los tramos de peaje salen del mapa (la ruta los marca como «toll»).
(function () {
  'use strict';
  const R = (a, b, c, d) => { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2); return 12742000 * Math.asin(Math.sqrt(x * x + Math.cos(a * r) * Math.cos(c * r) * y * y)); };

  // ---------------------------------------------------------------- Franjas horarias (AP-51 y AP-61)
  // Valle: todos los días de 23:00 a 7:00. Punta: del 16 de junio al 15 de septiembre (7-23 h),
  // viernes de 15:00 a 23:00, sábados y domingos (7-23 h) y de Lunes Santo a Lunes de Pascua (7-23 h).
  // Normal: el resto.
  function easter(y) {   // domingo de Pascua (calendario gregoriano)
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
      h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, mo - 1, da);
  }
  function band(t) {
    const d = new Date(t), h = d.getHours(), md = (d.getMonth() + 1) * 100 + d.getDate(), wd = d.getDay();
    if (h < 7 || h >= 23) return 'valle';
    if (md >= 616 && md <= 915) return 'punta';
    if (wd === 0 || wd === 6) return 'punta';
    if (wd === 5 && h >= 15) return 'punta';
    const e = easter(d.getFullYear()), day = new Date(d.getFullYear(), d.getMonth(), d.getDate()), diff = Math.round((day - e) / 864e5);
    if (diff >= -6 && diff <= 1) return 'punta';   // Lunes Santo … Lunes de Pascua
    return 'normal';
  }
  const BAND_TXT = { valle: 'tarifa valle (noche)', normal: 'tarifa normal', punta: 'tarifa punta' };

  // ---------------------------------------------------------------- AP-6, AP-51, AP-61
  // Enlaces (aprox., a nivel de km; sacados en parte de tus viajes a El Espinar). Solo sirven para saber
  // por qué enlace entras y sales: la carretera la dice la propia ruta (AP-6, AP-51, AP-61).
  const J = {
    V: [40.640, -4.010], S: [40.730, -4.200], C: [40.778, -4.425], A: [40.940, -4.600],      // AP-6: Villalba, San Rafael, Villacastín (y AP-51), Adanero
    W: [40.770, -4.430], K: [40.690, -4.630],                                                // AP-51: enlace AP-6, Vicolozano/Ávila
    E: [40.735, -4.205], O: [40.800, -4.210], M: [40.845, -4.175], H: [40.925, -4.120],      // AP-61: enlace AP-6 (El Espinar), Otero, Ortigosa, Hontoria/Segovia
  };
  // Cada autopista como una línea: [punto, enlace o null]
  const CHAIN = {
    'AP-6': [[J.V, 'V'], [[40.670, -4.075]], [[40.705, -4.130]], [J.S, 'S'], [[40.745, -4.270]], [[40.766, -4.354]], [J.C, 'C'], [[40.840, -4.500]], [[40.890, -4.580]], [J.A, 'A']],
    'AP-51': [[J.W, 'W'], [[40.735, -4.500]], [J.K, 'K']],
    'AP-61': [[J.E, 'E'], [J.O, 'O'], [J.M, 'M'], [J.H, 'H']],
  };
  const REF = { 'AP-6': /\bAP-6(?!\d)/, 'AP-51': /\bAP-51\b/, 'AP-61': /\bAP-61\b/ };
  // AP-6 (precio único, ligeros 2026)
  const AP6 = { 'V-S': 5.65, 'V-C': 10.10, 'V-A': 15.70, 'S-C': 3.20, 'S-A': 9.05, 'C-A': 4.65 };
  const AP6_ORD = ['V', 'S', 'C', 'A'];
  // AP-51 [valle, normal, punta]: desde la AP-6 o desde el acceso de Villacastín. Vicolozano–Ávila es gratis.
  const AP51 = { conAP6: [1.05, 1.75, 2.90], solo: [1.10, 1.75, 2.95] };
  // AP-61 [valle, normal, punta] por pares. 'E' = entrando desde la AP-6; 'S' = desde San Rafael (sin AP-6). H = Hontoria/Segovia.
  const AP61 = {
    'E-O': [0.55, 0.85, 1.40], 'E-M': [0.95, 1.45, 2.40], 'E-H': [1.95, 2.95, 4.80],
    'S-O': [0.60, 0.95, 1.50], 'S-M': [1.00, 1.55, 2.50], 'S-H': [2.00, 3.05, 4.95],
    'O-M': [0.50, 0.75, 1.20], 'O-H': [1.45, 2.20, 3.60], 'M-H': [1.05, 1.60, 2.65],
  };
  const BI = { valle: 0, normal: 1, punta: 2 };
  const NAME = { V: 'Villalba', S: 'San Rafael', C: 'Villacastín', A: 'Adanero', W: 'AP-6', K: 'Ávila', E: 'San Rafael', O: 'Otero de Herreros', M: 'Ortigosa', H: 'Segovia' };

  function segDist(p, a, b) {   // metros de p al segmento a-b (plano local, vale para distancias de km)
    const k = Math.cos(p[0] * Math.PI / 180), ax = (a[1] - p[1]) * k, ay = a[0] - p[0], bx = (b[1] - p[1]) * k, by = b[0] - p[0];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy) * 111195;
  }
  const dKm = (a, b) => Math.hypot((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 111.195;
  // proyecta p sobre la línea de una autopista: { d: metros a la línea, at: km desde el principio }
  function proj(road, p) {
    const C = CHAIN[road]; let best = { d: Infinity, at: 0 }, run = 0;
    for (let i = 1; i < C.length; i++) {
      const a = C[i - 1][0], b = C[i][0], L = dKm(a, b), d = segDist(p, a, b);
      if (d < best.d) best = { d, at: run + Math.sqrt(Math.max(0, dKm(a, p) ** 2 - (d / 1000) ** 2)) };
      run += L;
    }
    return best;
  }
  function jAt(road, km) {   // enlace más cercano a ese km de la autopista
    const C = CHAIN[road]; let run = 0, best = null, bd = Infinity;
    for (let i = 0; i < C.length; i++) { if (i) run += dKm(C[i - 1][0], C[i][0]); if (C[i][1] && Math.abs(run - km) < bd) { bd = Math.abs(run - km); best = C[i][1]; } }
    return best;
  }
  function roadOf(p, ref) {
    for (const r of Object.keys(REF)) if (REF[r].test(ref || '')) return proj(r, p).d < 8000 ? r : null;
    let best = null, bd = 3000;   // sin matrícula en la ruta: la autopista más cercana
    for (const r of Object.keys(CHAIN)) { const d = proj(r, p).d; if (d < bd) { bd = d; best = r; } }
    return best;
  }
  // Precio de la zona de Ávila-Segovia-Madrid. use = { 'AP-6': [km, km, …], … } (km recorridos por cada una)
  function local(use, t) {
    const b = BI[band(t)], len = r => use[r] ? use[r].len : 0;
    const on6 = len('AP-6') > 1.5, on51 = len('AP-51') > 1.5, on61 = len('AP-61') > 1.5;
    if (!on6 && !on51 && !on61) return null;
    let eur = 0; const parts = [];
    if (on6) {
      const ix = [AP6_ORD.indexOf(jAt('AP-6', use['AP-6'].lo)), AP6_ORD.indexOf(jAt('AP-6', use['AP-6'].hi))];
      if (on51) ix.push(2);   // la AP-51 entra a la AP-6 en Villacastín
      if (on61) ix.push(1);   // la AP-61 sale de la AP-6 en San Rafael / El Espinar
      const lo = Math.min(...ix), hi = Math.max(...ix);
      if (hi > lo) { eur += AP6[AP6_ORD[lo] + '-' + AP6_ORD[hi]]; parts.push(`AP-6 ${NAME[AP6_ORD[lo]]}–${NAME[AP6_ORD[hi]]}`); }
    }
    if (on51) { eur += (on6 ? AP51.conAP6 : AP51.solo)[b]; parts.push('AP-51 (Ávila)'); }
    if (on61) {
      const ord = ['E', 'O', 'M', 'H'], i1 = ord.indexOf(jAt('AP-61', use['AP-61'].lo)), i2 = ord.indexOf(jAt('AP-61', use['AP-61'].hi));
      const lo = Math.min(i1, i2), hi = Math.max(i1, i2), from = lo === 0 ? (on6 ? 'E' : 'S') : ord[lo];
      if (hi > lo && AP61[from + '-' + ord[hi]]) { eur += AP61[from + '-' + ord[hi]][b]; parts.push(`AP-61 ${lo === 0 ? 'San Rafael' : NAME[ord[lo]]}–${NAME[ord[hi]]}`); }
    }
    return { eur: Math.round(eur * 100) / 100, parts, band: band(t), exact: true };
  }

  // ---------------------------------------------------------------- Resto: estimación por país
  // €/km de autopista de peaje para turismos (media aproximada 2026). En Portugal la Voyager podría ser «clase 2» (más cara).
  const RATE = { ES: 0.12, FR: 0.11, PT: 0.10 };
  // frontera de Portugal (lat, lon) de norte a sur, para saber si un punto cae en Portugal
  const PTB = [[42.15, -8.20], [41.95, -6.60], [41.55, -6.20], [41.00, -6.90], [40.30, -6.85], [39.65, -7.50], [39.00, -7.05], [38.20, -7.30], [37.20, -7.40]];
  function country(lat, lon) {
    if ((lon > -1.80 && lat > 43.35) || (lon > -0.70 && lat > 42.90) || (lon > 1.40 && lat > 42.60) || (lon > 2.00 && lat > 42.45)) return 'FR';
    if (lat < 42.15 && lat > 36.9 && lon < -6.1) {
      for (let i = 1; i < PTB.length; i++) { const [a1, o1] = PTB[i - 1], [a2, o2] = PTB[i]; if (lat <= a1 && lat >= a2) { const bl = o1 + (o2 - o1) * (lat - a1) / (a2 - a1); return lon < bl ? 'PT' : 'ES'; } }
      if (lat < 37.2 && lon < -7.4) return 'PT';
    }
    return 'ES';
  }

  // ---------------------------------------------------------------- Cuánto cuesta una ruta
  // route: lo que devuelve parseRoute (pts, cum, steps con toll, at, t). t0: hora de salida (ms).
  function forRoute(route, t0) {
    if (!route || !route.steps) return { eur: 0, km: 0, items: [], hasToll: false };
    const tollSteps = route.steps.filter(s => s.toll);
    if (!tollSteps.length) return { eur: 0, km: 0, items: [], hasToll: false };
    const use = {}, other = {}; let km = 0, firstT = null;
    for (const s of tollSteps) {
      km += s.dist / 1000;
      // los puntos de la línea que caen en este paso: ¿en qué autopista y en qué km?
      const a = s.at, b = s.at + s.dist; let hit = false;
      for (let i = 1; i < route.pts.length; i++) {
        if (route.cum[i] < a) continue; if (route.cum[i - 1] > b) break;
        const p = route.pts[i], r = roadOf(p, s.ref); if (!r) continue;
        const at = proj(r, p).at, u = use[r] || (use[r] = { lo: at, hi: at, len: 0 });
        u.lo = Math.min(u.lo, at); u.hi = Math.max(u.hi, at); u.len += (route.cum[i] - route.cum[i - 1]) / 1000; hit = true;
        if (firstT == null) firstT = s.t;
      }
      if (!hit) { const p = route.pts[Math.min(route.pts.length - 1, route.cum.findIndex(c => c >= a + s.dist / 2))] || route.pts[0], c = country(p[0], p[1]); other[c] = (other[c] || 0) + s.dist / 1000; }
    }
    const items = [];
    const loc = local(use, t0 + (firstT || 0) * 1000);
    if (loc) items.push({ txt: loc.parts.join(' + '), eur: loc.eur, band: loc.band, exact: true });
    for (const [c, k] of Object.entries(other)) if (k > 0.5) items.push({ txt: `Peajes en ${c === 'FR' ? 'Francia' : c === 'PT' ? 'Portugal' : 'España'} (${Math.round(k)} km)`, eur: Math.round(k * RATE[c] * 20) / 20, exact: false, pt: c === 'PT' });
    const eur = Math.round(items.reduce((a, x) => a + x.eur, 0) * 100) / 100;
    return { eur, km, items, hasToll: true, exact: items.every(x => x.exact) };
  }

  window.VoyagerPeajes = { band, BAND_TXT, forRoute, country, _t: { local, roadOf, proj, jAt, easter, CHAIN, J } };
})();
