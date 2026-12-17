// Peajes: cuánto cuesta la ruta según por dónde y A QUÉ HORA pasas. Nada se estima.
// Las tarifas oficiales están en peajes-datos.js (window.VOY_PEAJES), sacadas de los documentos de cada
// administración u operador. Un tramo de peaje que no está guardado sale «sin precio guardado».
//
// Cómo se calcula:
// 1. La ruta marca qué pasos son de peaje (el mapa los etiqueta «toll») y su carretera (AP-6, R-2…).
// 2. Cada paso se asigna a una autopista guardada (por la carretera o, si no la dice, por cercanía).
// 3. Autopistas «cerradas» (pagas según entrada y salida): la entrada es la estación más cercana al
//    principio del tramo y la salida, la más cercana al final. Autopistas «abiertas» (pagas en cada
//    barrera): se suman las barreras por las que pasa la línea de la ruta.
// 4. La franja (noche, punta, temporada alta…) sale de la hora a la que llegas a ese tramo.
(function () {
  'use strict';
  const D2R = Math.PI / 180;
  const dist = (a, b, c, d) => { const x = Math.sin((c - a) * D2R / 2), y = Math.sin((d - b) * D2R / 2); return 12742000 * Math.asin(Math.sqrt(x * x + Math.cos(a * D2R) * Math.cos(c * D2R) * y * y)); };
  function segDist(p, a, b) {   // metros de p al segmento a-b
    const k = Math.cos(p[0] * D2R), ax = (a[1] - p[1]) * k, ay = a[0] - p[0], bx = (b[1] - p[1]) * k, by = b[0] - p[0];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy) * 111195;
  }

  // ---------------------------------------------------------------- Calendario
  function easter(y) {   // domingo de Pascua (gregoriano)
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
      h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, mo - 1, da);
  }
  const fromEaster = d => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - easter(d.getFullYear())) / 864e5);
  // Sábados, domingos y festivos nacionales (más los de Cataluña, que es donde se usa)
  function festivo(d) {
    const wd = d.getDay(); if (wd === 0 || wd === 6) return true;
    const md = (d.getMonth() + 1) * 100 + d.getDate(), e = fromEaster(d);
    return [101, 106, 501, 624, 815, 911, 1012, 1101, 1206, 1208, 1225, 1226].includes(md) || e === -2 || e === 1;
  }
  const ss17 = d => { const x = fromEaster(d); return x >= -9 && x <= 7; };   // Viernes de Dolores … domingo siguiente a Pascua

  // Franjas: cada función devuelve la posición del precio en la tabla, o -1 si a esa hora es gratis.
  // n: cómo se llama cada franja en pantalla.
  const BANDS = {
    unica: { f: () => 0, n: [''] },
    // SEITT (radiales, M-12, AP-36, AP-41, AP-7 Cartagena-Vera): gratis de 0 a 6
    noche6: { f: d => d.getHours() < 6 ? -1 : 0, n: [''] },
    // AP-51 y AP-61: valle 23-7; punta 16/6-15/9, viernes desde las 15, sábados, domingos, Lunes Santo-Lunes de Pascua
    castellana: { f: d => { const h = d.getHours(), md = (d.getMonth() + 1) * 100 + d.getDate(), wd = d.getDay(), e = fromEaster(d);
      if (h < 7 || h >= 23) return 0;
      if ((md >= 616 && md <= 915) || wd === 0 || wd === 6 || (wd === 5 && h >= 15) || (e >= -6 && e <= 1)) return 2;
      return 1; }, n: ['tarifa valle (noche)', 'tarifa normal', 'tarifa punta'] },
    // AP-71: nocturna 23-7, diurna 7-23
    dianoche: { f: d => { const h = d.getHours(); return h < 7 || h >= 23 ? 0 : 1; }, n: ['tarifa nocturna', 'tarifa diurna'] },
    // AP-46: gratis 0-6; alta de mayo a octubre, sábados, domingos y 17 días de Semana Santa
    ap46: { f: d => { if (d.getHours() < 6) return -1; const m = d.getMonth() + 1, wd = d.getDay(); return (m >= 5 && m <= 10) || wd === 0 || wd === 6 || ss17(d) ? 1 : 0; }, n: ['temporada baja', 'temporada alta'] },
    // Laborable / sábado, domingo o festivo (C-16 Sant Vicenç y Manresa)
    laborable: { f: d => festivo(d) ? 1 : 0, n: ['laborable', 'sábado, domingo o festivo'] },
    // Túneles de Vallvidrera: punta de lunes a viernes laborables 7:30-10:30 y 17-21
    vallvidrera: { f: d => { const m = d.getHours() * 60 + d.getMinutes(); return !festivo(d) && ((m >= 450 && m < 630) || (m >= 1020 && m < 1260)) ? 1 : 0; }, n: ['hora valle', 'hora punta'] },
    // AP-7 Costa del Sol y Alicante-Cartagena: alta/especial de junio a septiembre y 17 días de Semana Santa
    verano: { f: d => { const m = d.getMonth() + 1; return (m >= 6 && m <= 9) || ss17(d) ? 1 : 0; }, n: ['temporada baja', 'temporada alta'] },
  };

  // ---------------------------------------------------------------- Datos
  const SYS = () => ((window.VOY_PEAJES && window.VOY_PEAJES.sys) || []);
  const normRef = r => String(r).trim().toUpperCase().replace(/\s+/g, '');
  function refMatch(sys, ref) {
    if (!ref || !sys.ref) return false;
    return String(ref).split(/[;,/]/).some(r => sys.ref.includes(normRef(r)));
  }
  function near(sys, p, max) {   // metros a la estación o barrera más cercana de esta autopista (o null si pasa de max)
    let best = Infinity;
    for (const k in sys.s || {}) { const q = sys.s[k]; best = Math.min(best, dist(p[0], p[1], q[0], q[1])); }
    for (const b of sys.b || []) best = Math.min(best, dist(p[0], p[1], b.ll[0], b.ll[1]));
    return best < max ? best : null;
  }
  function nearestStation(sys, p) {
    let best = null, bd = sys.rr || 9000;   // rr: radio más corto donde los enlaces están muy juntos (Lisboa)
    for (const k in sys.s) { const q = sys.s[k], d = dist(p[0], p[1], q[0], q[1]); if (d < bd) { bd = d; best = k; } }
    return best;
  }
  // red de tramos (Portugal: el precio entre dos enlaces es la suma de los «lanços» oficiales): el camino más barato
  function chain(sys, a, z) {
    const g = {}; for (const [x, y, v] of sys.e) { (g[x] = g[x] || []).push([y, v]); (g[y] = g[y] || []).push([x, v]); }
    const best = { [a]: 0 }, todo = [a];
    while (todo.length) {
      todo.sort((p, q) => best[q] - best[p]); const x = todo.pop();
      if (x === z) return Math.round(best[x] * 100) / 100;
      for (const [y, v] of g[x] || []) if (best[y] == null || best[x] + v < best[y] - 1e-9) { best[y] = best[x] + v; todo.push(y); }
    }
    return null;
  }
  const priceAt = (v, band) => v == null ? null : typeof v === 'number' ? v : (v[band] ?? v[v.length - 1]);

  // ---------------------------------------------------------------- Una ruta
  // route: lo que devuelve parseRoute (pts, cum, steps con toll, ref, at, dist, t). t0: hora de salida (ms).
  function forRoute(route, t0) {
    const none = { eur: 0, km: 0, items: [], hasToll: false };
    if (!route || !route.steps) return none;
    // los pasos largos (una autopista entera puede ser un solo paso) se trocean en tramos de ~5 km,
    // para que cada trozo vaya a su autopista (p. ej. AP-8 Bilbao-Donostia y Donostia-Irun)
    const steps = [];
    for (const s of route.steps) {
      if (!s.toll || s.dist <= 30) continue;
      const n = Math.max(1, Math.round(s.dist / 5000)), d = s.dist / n, v = s.dur && s.dist ? s.dur / s.dist : null;
      for (let i = 0; i < n; i++) steps.push(Object.assign({}, s, { at: s.at + i * d, dist: d, t: (s.t || 0) + (v ? v * i * d : 0) }));
    }
    if (!steps.length) return none;
    const ptsOf = s => { const o = []; for (let i = 0; i < route.pts.length; i++) { if (route.cum[i] < s.at - 1) continue; if (route.cum[i] > s.at + s.dist + 1) break; o.push(route.pts[i]); } return o.length ? o : [route.pts[0]]; };
    // 1) cada paso, a su autopista
    const tagged = steps.map(s => {
      const pts = ptsOf(s), mid = pts[Math.floor(pts.length / 2)]; let sys = null, bd = Infinity;
      // por la matrícula (si hay varias con la misma, como la AP-7, la que está más cerca)
      for (const x of SYS()) if (refMatch(x, s.ref)) { const d = near(x, mid, 60000); if (d != null && d < bd) { bd = d; sys = x; } }
      if (!sys) {   // sin matrícula (o desconocida): la autopista guardada más cercana
        const every = Math.max(1, Math.floor(pts.length / 40));
        for (let i = 0; i < pts.length; i += every) for (const x of SYS()) { const d = near(x, pts[i], 4000); if (d != null && d < bd) { bd = d; sys = x; } }
      }
      return { s, pts, sys };
    });
    // trozos sin autopista clara (lejos de toda estación): heredan la del trozo vecino del mismo tramo
    for (let pass = 0; pass < 2; pass++) {
      const idx = pass ? [...tagged.keys()].reverse() : [...tagged.keys()];
      let prev = null;
      for (const i of idx) {
        const x = tagged[i];
        if (prev && Math.abs(x.s.at - prev.s.at) - (pass ? x.s.dist : prev.s.dist) > 1500) prev = null;
        if (!x.sys && prev && prev.sys && !(x.s.ref && !refMatch(prev.sys, x.s.ref))) x.sys = prev.sys;
        prev = x;
      }
    }
    // 2) tramos seguidos de la misma autopista
    const runs = [];
    for (const { s, pts, sys } of tagged) {
      const r = runs[runs.length - 1];
      if (r && r.sys === sys && s.at - r.end < 1500) { r.end = s.at + s.dist; r.pts.push(...pts); }
      else runs.push({ sys, start: s.at, end: s.at + s.dist, t: s.t, pts: pts.slice() });
    }
    // 3) precio de cada tramo
    const items = []; let km = 0; const paid = new Set();
    // barreras (autopistas abiertas o ramales de pago): se miran en TODOS los tramos de peaje, sea cual sea la
    // autopista que les haya tocado (en la frontera la matrícula cambia: AP-8, E 05, A63…)
    const barriers = r => {
      let hit = false;
      for (const sys of SYS()) {
        if (!sys.b || sys.free) continue;
        const B = BANDS[sys.band] || BANDS.unica, band = B.f(new Date(t0 + (r.t || 0) * 1000));
        let beur = 0; const names = [];
        for (const b of sys.b) {
          if (paid.has(b)) continue;
          const lim = b.r || 120;   // las cabinas de las salidas, muy pegadas: la ruta tiene que pasar justo por ellas
          let md = Infinity, mi = 1; for (let i = 1; i < r.pts.length && md > lim; i++) { const d = segDist(b.ll, r.pts[i - 1], r.pts[i]); if (d < md) { md = d; mi = i; } }
          if (md <= lim && b.h != null) {   // se paga solo en un sentido (puentes de Lisboa)
            const a = r.pts[mi - 1], c = r.pts[mi], brg = (Math.atan2((c[1] - a[1]) * Math.cos(a[0] * D2R), c[0] - a[0]) / D2R + 360) % 360;
            if (Math.abs(((brg - b.h + 540) % 360) - 180) > 70) continue;
          }
          if (md <= lim) { paid.add(b); names.push(b.n); beur += band < 0 ? 0 : priceAt(b.p, band); }
        }
        if (names.length) { hit = true; items.push({ txt: `${sys.n} (${names.join(', ')})`, eur: Math.round(beur * 100) / 100, band: band >= 0 ? B.n[band] || '' : 'gratis a esta hora' }); }
      }
      return hit;
    };
    const nearOpen = r => SYS().some(x => x.k === 'b' && r.pts.some((p, i) => i % 10 === 0 && near(x, p, 15000) != null));
    for (const r of runs) {
      const k = (r.end - r.start) / 1000; km += k;
      if (r.sys && r.sys.free) { items.push({ txt: `${r.sys.n}: ${r.sys.free}`, eur: 0 }); continue; }
      const hit = barriers(r);
      if (!r.sys) { if (k > 0.5 && !hit && !nearOpen(r)) items.push({ txt: `${Math.round(k)} km de peaje`, eur: null }); continue; }
      const sys = r.sys, B = BANDS[sys.band] || BANDS.unica, band = B.f(new Date(t0 + (r.t || 0) * 1000));
      const label = band >= 0 ? B.n[band] || '' : 'gratis a esta hora';
      if (sys.k === 'b') continue;
      // entrada: la primera estación que aparece al recorrer el tramo desde el principio; salida, desde el final
      const firstSt = rev => { const n = r.pts.length, every = Math.max(1, Math.floor(n / 60));
        for (let j = 0; j < n; j += every) { const k = nearestStation(sys, r.pts[rev ? n - 1 - j : j]); if (k) return k; } return null; };
      const a = firstSt(false), z = firstSt(true);
      if (!a || !z) { items.push({ txt: `${sys.n}: no sé por dónde entras o sales`, eur: null }); continue; }
      if (a === z) continue;   // entras y sales por el mismo sitio: tramo de paso sin cobro
      const pr = (x, y) => (sys.p || {})[x + '|' + y] ?? (sys.p || {})[y + '|' + x];
      const v = pr(a, z) ?? (sys.e ? chain(sys, a, z) : null);
      if (v != null || sys.e) { items.push({ txt: `${sys.n} ${a}–${z}`, eur: v == null ? null : band < 0 ? 0 : priceAt(v, band), band: label }); continue; }
      // sin precio de punta a punta: la autopista va por trozos (A64 en Francia: barrera de Urt, Sames–Lestelle, Martres…).
      // Se recorren las estaciones por orden y se cobra cada trozo con su tarifa oficial, del más largo posible.
      const seq = [a]; { const n = r.pts.length, every = Math.max(1, Math.floor(n / 300));
        for (let j = 0; j < n; j += every) { const k = nearestStation(sys, r.pts[j]); if (k && !seq.includes(k)) seq.push(k); } if (!seq.includes(z)) seq.push(z); }
      let i = 0, sum = 0; const parts = [];
      while (i < seq.length - 1) {
        let j = seq.length - 1; while (j > i && pr(seq[i], seq[j]) == null) j--;
        if (j === i) { i++; continue; }   // desde aquí no se paga (trozo gratis o sin cabina)
        sum += priceAt(pr(seq[i], seq[j]), band); parts.push(`${seq[i]}–${seq[j]}`); i = j;
      }
      items.push(parts.length ? { txt: `${sys.n} ${parts.join(', ')}`, eur: band < 0 ? 0 : Math.round(sum * 100) / 100, band: label } : { txt: `${sys.n} ${a}–${z}`, eur: null });
    }
    const eur = Math.round(items.reduce((s, x) => s + (x.eur || 0), 0) * 100) / 100;
    return { eur, km, items, hasToll: true, missing: items.some(x => x.eur == null) };
  }

  window.VoyagerPeajes = { forRoute, BANDS, _t: { easter, nearestStation, refMatch } };
})();
