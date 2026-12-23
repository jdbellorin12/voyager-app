// v93 (Jesús, 23/12/2026): TRÁFICO EN DIRECTO en el navegador. Tres fuentes, cada una por su lado (si una falla, siguen las otras):
// · DGT: incidencias de carretera (cortes, obras, accidentes, retenciones, nieve…), oficiales y gratis. España menos
//   Cataluña y País Vasco, que llevan su propio tráfico.
// · Cortes de Ávila: cortes.json del repositorio privado. No hay aviso oficial en directo: se revisa cada mañana la prensa
//   local, así que alguno se puede escapar.
// · TomTom: atascos y otra ruta más rápida. Hace falta una clave gratuita, que se queda SOLO en este aparato
//   (el código de la app es público: la clave nunca va aquí ni se copia a los datos).
// Este archivo solo sabe leer las fuentes y decir qué toca en una ruta; quien avisa y cambia la ruta es nav.js.
(() => {
  const NOW = () => Date.now(), rad = x => x * Math.PI / 180;
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  function distM(a, b, c, d) {
    const h = Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
  }
  const bearing = (a, b, c, d) => (Math.atan2(Math.sin(rad(d - b)) * Math.cos(rad(c)), Math.cos(rad(a)) * Math.sin(rad(c)) - Math.sin(rad(a)) * Math.cos(rad(c)) * Math.cos(rad(d - b))) * 180 / Math.PI + 360) % 360;
  const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

  // ============================================================ 1. DGT
  // La web de la DGT no deja que una página la lea, así que la lee GitHub cuando la app se lo pide (voyager-datos:
  // trafico.yml y herramientas/dgt.mjs) y deja dgt.json, ya en español y sin lo que solo afecta a camiones.
  // { t, l: [{ i, x: texto, n: importancia, v: carretera, a/b: [lat, lon, km], c: corte, p: pasajero, r: rumbo, d: dos sentidos, s, e }] }
  const P = p => p && { lat: p[0], lon: p[1], km: p[2] };
  function readDgt(j) {
    // lo pasajero (accidentes, atascos, coches parados) no vale si la lectura es vieja; las obras y los cortes, sí
    const old = NOW() - j.t > 40 * 60000;
    return j.l.filter(r => !(old && r.p)).map(r => ({ id: 'dgt' + r.i, txt: r.x, lvl: r.n, cut: !!r.c, road: r.v, a: P(r.a), b: P(r.b) || null, dir: r.r ?? null, both: !!r.d, start: r.s || 0, end: r.e || Infinity }));
  }

  // ============================================================ 2. Lo que se guarda y cada cuánto se pide
  const S = { dgt: { t: 0, list: [], err: '', every: 10 * 60000, at: 0, more: null }, avila: { t: 0, list: [], rev: 0, err: '', every: 3 * 3600000 } };
  const LOAD = {
    // primero lo último que haya (al momento) y, si tiene más de 6 min, se pide una lectura nueva, que llega en menos de un minuto
    async dgt() {
      const V = window.VoyagerPriv, s = S.dgt; if (!V || !V.on()) throw new Error('sin sincronizar');
      const read = async () => { const j = await V.file('dgt.json', 'trafico'); if (!j || !j.l) return 0; s.list = readDgt(j); s.at = j.t; return j.t; };
      const t0 = await read(); if (NOW() - t0 < 6 * 60000) return;
      if (!await V.ask('trafico').catch(() => false)) { if (!t0) throw new Error('no contesta'); return; }
      s.more = (async () => { for (let k = 0; k < 14; k++) { await new Promise(r => setTimeout(r, k < 2 ? 9000 : 6000)); try { if (await read() > t0) return true; } catch {} } return false; })().finally(() => { s.more = null; });
    },
    async avila() {
      const j = window.VoyagerPriv && await window.VoyagerPriv.file('cortes.json');
      if (!j) throw new Error('sin sincronizar'); S.avila.list = j.cortes || []; S.avila.rev = Date.parse(j.revisado) || 0;
      lsSet('voyager.cortes', { list: S.avila.list, rev: S.avila.rev });
    },
  };
  { const c = lsGet('voyager.cortes', null); if (c) { S.avila.list = c.list || []; S.avila.rev = c.rev || 0; } }
  function load(k) {
    const s = S[k]; if (s.p) return s.p;
    if (NOW() - s.t < s.every || NOW() - (s.tried || 0) < 60000) return Promise.resolve();
    s.tried = NOW();
    return s.p = LOAD[k]().then(() => { s.t = NOW(); s.err = ''; }, e => { s.err = String((e && e.message) || e); }).finally(() => { s.p = null; });
  }
  // Pone al día DGT y Ávila; espera como mucho «ms» (el cálculo de la ruta no se queda colgado por esto)
  const refresh = (ms = 6000) => Promise.race([Promise.all([load('dgt'), load('avila')]), new Promise(r => setTimeout(r, ms))]);

  // ============================================================ 3. Qué toca en una ruta
  const speedOf = R => (R.dur && R.total ? R.dur / R.total : 1 / 13) * 1.15 * (R.tf || 1);   // s por metro, como la hora de llegada
  const refs = s => String(s || '').toUpperCase().split(/[;,/]/).map(x => x.replace(/[^A-Z0-9]/g, '')).filter(Boolean);
  const stepAt = (R, d) => { let s = R.steps[0]; for (const x of R.steps) { if (x.at > d) break; s = x; } return s || {}; };
  // proyección en el tramo i de la ruta: distancia y metros desde la salida
  function proj(R, i, lat, lon) {
    const k = Math.cos(rad(lat)) * 111320, [la, lo] = R.pts[i - 1], [lb, ob] = R.pts[i];
    const ax = (lo - lon) * k, ay = (la - lat) * 110540, dx = (ob - lo) * k, dy = (lb - la) * 110540, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
    return { d: Math.hypot(ax + t * dx, ay + t * dy), at: R.cum[i - 1] + t * (R.cum[i] - R.cum[i - 1]), i };
  }
  function nearest(R, lat, lon, tol) {
    const dla = (tol + 5) / 110540, dlo = (tol + 5) / (Math.cos(rad(lat)) * 111320); let best = null;
    for (let i = 1; i < R.pts.length; i++) {
      const p = R.pts[i - 1], q = R.pts[i];
      if (Math.max(p[0], q[0]) < lat - dla || Math.min(p[0], q[0]) > lat + dla || Math.max(p[1], q[1]) < lon - dlo || Math.min(p[1], q[1]) > lon + dlo) continue;
      const c = proj(R, i, lat, lon); if (c.d <= tol && (!best || c.d < best.d)) best = c;
    }
    return best;
  }
  // rumbo de la ruta alrededor de un punto (±150 m, para que no mande una curva suelta)
  function headAt(R, at) {
    let i = 0; while (i < R.cum.length - 1 && R.cum[i] < at - 150) i++; let j = i; while (j < R.cum.length - 1 && R.cum[j] < at + 150) j++;
    if (i === j) i = Math.max(0, j - 1); return bearing(R.pts[i][0], R.pts[i][1], R.pts[j][0], R.pts[j][1]);
  }
  function onRoute(R, r) {
    const want = refs(r.road), same = at => { const s = refs(stepAt(R, at).ref); return !s.length || !want.length ? null : s.some(x => want.includes(x)); };
    const okDir = at => r.both || r.dir == null || angDiff(headAt(R, at), r.dir) <= 100;
    if (r.b) {
      // tramo de «a» a «b»: con el nombre de la carretera y yendo por dentro del tramo en el sentido afectado
      const L = distM(r.a.lat, r.a.lon, r.b.lat, r.b.lon);
      const A = nearest(R, r.a.lat, r.a.lon, 60), B = nearest(R, r.b.lat, r.b.lon, 60);
      if (A && B && Math.abs(A.at - B.at) >= L * 0.8 && same((A.at + B.at) / 2) !== false && (r.both || B.at >= A.at || (r.dir != null && okDir((A.at + B.at) / 2)))) return { at: Math.min(A.at, B.at), to: Math.max(A.at, B.at) };
      if (L > 100 && want.length) {
        // te incorporas a mitad del tramo o sales antes de que acabe
        const k = Math.cos(rad(r.a.lat)) * 111320, bx = (r.b.lon - r.a.lon) * k, by = (r.b.lat - r.a.lat) * 110540, l2 = bx * bx + by * by; let first = null, last = null;
        for (let i = 0; i < R.pts.length; i++) {
          const px = (R.pts[i][1] - r.a.lon) * k, py = (R.pts[i][0] - r.a.lat) * 110540, t = (px * bx + py * by) / l2;
          if (t < 0 || t > 1 || Math.abs(px * by - py * bx) / Math.sqrt(l2) > 150 + L * 0.2 || same(R.cum[i] + 1) !== true) continue;
          if (first == null) first = R.cum[i]; last = R.cum[i];
        }
        if (first != null && last - first > 80) {
          const h = headAt(R, (first + last) / 2), ab = bearing(r.a.lat, r.a.lon, r.b.lat, r.b.lon);
          if (r.both || angDiff(h, r.dir ?? ab) <= 90) return { at: first, to: last };
        }
      }
      if (L > 100) return null;
    }
    const n = nearest(R, r.a.lat, r.a.lon, 45); if (!n) return null;
    const s = same(n.at);
    if (s === true ? !okDir(n.at) : s === null ? n.d > 25 || !okDir(n.at)
      // otra carretera: seguramente un puente por encima; solo vale si coincide de lleno con tu sentido
      : n.d > 12 || r.dir == null || angDiff(headAt(R, n.at), r.dir) > 40) return null;
    return { at: n.at, to: n.at };
  }
  // ------------------------------------------------------------ Cortes de Ávila
  const day = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function activeCut(c, t) {
    const d = day(t), h = new Date(t).toTimeString().slice(0, 5);
    if ((c.desde && d < c.desde) || (c.hasta && d > c.hasta)) return false;
    if (c.dias && !c.dias.includes('DLMXJVS'[new Date(t).getDay()])) return false;
    return !c.horas || c.horas.some(([a, b]) => h >= a && h < b);
  }
  // c.lineas: [[[lat, lon], …], …]. Cuenta si vas POR la calle un trozo (cruzarla no cuenta)
  function cutOnRoute(R, c) {
    let len = 0, tot = 0, at = Infinity, to = 0;
    for (const L of c.lineas || []) for (let i = 1; i < L.length; i++) {
      const [a, b] = L[i - 1], [e, f] = L[i], d = distM(a, b, e, f), n = Math.max(1, Math.round(d / 12)), hd = bearing(a, b, e, f);
      for (let k = 0; k < n; k++) {
        const q = (k + .5) / n, p = nearest(R, a + (e - a) * q, b + (f - b) * q, 14); tot += d / n; if (!p) continue;
        const P = R.pts, x = angDiff(bearing(P[p.i - 1][0], P[p.i - 1][1], P[p.i][0], P[p.i][1]), hd);
        if (x > 35 && (x < 145 || c.sentido)) continue;
        len += d / n; at = Math.min(at, p.at); to = Math.max(to, p.at);
      }
    }
    return len >= Math.min(30, tot * .5) && len > 0 ? { at, to } : null;
  }
  // R: { pts, cum, total, dur, steps }. Todo lo que te toca, en orden de paso: [{ id, src, txt, where, lvl, cut, at, to, t, skip }]
  function forRoute(R, t0 = NOW(), from = 0) {
    if (!R || !R.pts || R.pts.length < 2) return [];
    let la0 = 90, la1 = -90, lo0 = 180, lo1 = -180; for (const [a, b] of R.pts) { if (a < la0) la0 = a; if (a > la1) la1 = a; if (b < lo0) lo0 = b; if (b > lo1) lo1 = b; }
    const v = speedOf(R), out = [], when = at => t0 + (at - from) * v * 1000;
    for (const r of S.dgt.list) {
      const pad = .002, b = r.b || r.a;
      if (Math.max(r.a.lat, b.lat) < la0 - pad || Math.min(r.a.lat, b.lat) > la1 + pad || Math.max(r.a.lon, b.lon) < lo0 - pad || Math.min(r.a.lon, b.lon) > lo1 + pad) continue;
      const h = onRoute(R, r); if (!h || h.to < from) continue;
      const t = when(Math.max(from, h.at)); if (r.start > t || r.end < t) continue;
      const km = [r.a.km, r.b && r.b.km].filter(Boolean).map(x => Math.round(+x)), kms = km.length ? (km.length > 1 && km[0] !== km[1] ? `km ${Math.min(...km)} a ${Math.max(...km)}` : `km ${km[0]}`) : '';
      out.push({ id: r.id, src: 'dgt', txt: r.txt, where: [r.road, kms].filter(Boolean).join(', '), lvl: r.lvl, cut: r.cut, at: h.at, to: h.to, t, skip: skipPts(R, h) });
    }
    for (const c of S.avila.list) {
      const h = cutOnRoute(R, c); if (!h || h.to < from) continue;
      const t = when(Math.max(from, h.at)); if (!activeCut(c, t)) continue;
      const cut = c.tipo === 'corte';
      out.push({ id: 'av' + c.id, src: 'avila', txt: cut ? 'Calle cortada' : c.tipo === 'previsto' ? 'Corte previsto, sin confirmar' : 'Obras', where: c.calle, nota: c.nota || '', lvl: cut ? 3 : 1, cut, at: h.at, to: h.to, t, skip: c.lineas.flat() });
    }
    // el mismo suceso puede venir en varios registros (uno por carril): se queda el más grave
    out.sort((a, b) => a.at - b.at || b.lvl - a.lvl); const uniq = [];
    for (const h of out) { const q = uniq.find(u => u.where === h.where && Math.abs(u.at - h.at) < 300); if (!q) uniq.push(h); else if (h.lvl > q.lvl) uniq[uniq.indexOf(q)] = h; }
    return uniq;
  }
  // puntos de la propia ruta dentro del corte: son los que se prohíben al pedir otra
  function skipPts(R, h) {
    const out = []; let last = -1e9;
    for (let i = 1; i < R.pts.length && out.length < 8; i++) {
      const m = (R.cum[i - 1] + R.cum[i]) / 2; if (R.cum[i] < h.at || R.cum[i - 1] > h.to) continue; if (m - last < 400) continue;
      out.push([(R.pts[i - 1][0] + R.pts[i][0]) / 2, (R.pts[i - 1][1] + R.pts[i][1]) / 2]); last = m;
    }
    return out;
  }

  // ============================================================ 4. TomTom (con tu clave, solo en este aparato)
  const KEY = 'voyager.tomtom', USE = 'voyager.tomtomUso', MAX = 15000;   // el plan gratis da 20.000 rutas al mes: se para antes
  const T = { err: '', t: 0 };
  const key = () => lsGet(KEY, '') || '';
  const month = () => day(NOW()).slice(0, 7);
  const used = () => { const u = lsGet(USE, null); return u && u.m === month() ? u.n : 0; };
  const thin = (pts, max) => { if (pts.length <= max) return pts; const k = (pts.length - 1) / (max - 1); return Array.from({ length: max }, (_, i) => pts[Math.round(i * k)]); };
  const JAM = { minor: 'Tráfico lento', moderate: 'Atasco', major: 'Atasco fuerte' };
  async function ask(k, body, ms = 12000) {
    if (used() >= MAX) throw new Error('uso del mes agotado');
    lsSet(USE, { m: month(), n: used() + 1 });
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), ms);
    try {
      const r = await fetch('https://api.tomtom.com/maps/orbis/routing/routes/calculate?apiVersion=3', { method: 'POST', signal: ac.signal,
        headers: { 'TomTom-Api-Key': k, 'Content-Type': 'application/json', Attributes: 'routes(summary, legs(path), sections(traffic))' }, body: JSON.stringify(body) });
      if (r.status === 401 || r.status === 403) throw new Error('TomTom no acepta la clave');
      if (r.status === 429) throw new Error('demasiadas consultas a TomTom');
      if (!r.ok) { let c = ''; try { c = (await r.json()).detailedError.code; } catch {} throw new Error('TomTom respondió ' + r.status + (c ? ' ' + c : '')); }
      return await r.json();
    } finally { clearTimeout(to); }
  }
  const pt = (lat, lon) => ({ type: 'Point', coordinates: [+(+lon).toFixed(6), +(+lat).toFixed(6)] });
  function readTT(r) {
    const s = r.summary || {}, pts = (r.legs || []).flatMap(l => ((l.path && l.path.coordinates) || []).map(([lon, lat]) => [lat, lon]));
    return { sec: s.travelDurationInSeconds, delay: s.trafficDelayDurationInSeconds || 0, m: s.lengthInMeters, pts, jams: (r.sections && r.sections.traffic) || [] };
  }
  // Tu ruta (desde «from» metros) con el tráfico de ahora. Devuelve { sec, delay, jams: [avisos como los de forRoute], alt: { sec, m, pts } | null }
  async function tomtom(R, from = 0, noToll = false) {
    const k = key(); if (!k) return null;
    let i = 0; while (i < R.cum.length - 2 && R.cum[i + 1] <= from) i++;
    const f = R.cum[i + 1] > R.cum[i] ? Math.max(0, Math.min(1, (from - R.cum[i]) / (R.cum[i + 1] - R.cum[i]))) : 0;
    const p0 = [R.pts[i][0] + (R.pts[i + 1][0] - R.pts[i][0]) * f, R.pts[i][1] + (R.pts[i + 1][1] - R.pts[i][1]) * f], pts = [p0, ...R.pts.slice(i + 1)];
    if (pts.length < 2 || R.total - from < 500) return null;
    const z = pts[pts.length - 1], body = { routePlanningLocations: { origin: pt(...p0), destination: pt(...z) }, path: { type: 'LineString', coordinates: thin(pts, 3000).map(p => pt(...p).coordinates) },
      maxPathAlternativeRoutes: 2, traffic: 'live', ...(noToll ? { avoids: ['tollRoads'] } : {}) };
    let j; try { j = await ask(k, body); T.err = ''; T.t = NOW(); } catch (e) { T.err = e.name === 'AbortError' ? 'TomTom no contesta' : String(e.message || e); throw e; }
    const all = (j.routes || []).map(readTT), me = all[0]; if (!me || !(me.sec > 0)) return null;
    const jams = [], rem = R.total - from;
    { // índices de TomTom → metros de tu ruta (las dos líneas son la misma: se reparte por longitud)
      const c = [0]; for (let q = 1; q < me.pts.length; q++) c.push(c[q - 1] + distM(...me.pts[q - 1], ...me.pts[q])); const tot = c[c.length - 1] || 1;
      for (const s of me.jams) {
        const d = s.delayDurationInSeconds || 0, closed = s.iconCategory === 'roadClosed'; if (!closed && d < 60) continue;
        const at = from + (c[s.startPathIndex] || 0) / tot * rem, to = from + (c[s.endPathIndex] || 0) / tot * rem;
        jams.push({ id: 'tt' + (s.eventId || s.startPathIndex), src: 'tomtom', txt: closed ? 'Cortado al tráfico' : (s.iconCategory === 'accident' ? 'Accidente' : s.iconCategory === 'roadWorks' ? 'Retención por obras' : JAM[s.delayMagnitude] || 'Tráfico lento'),
          where: stepAt(R, at).name || stepAt(R, at).ref || '', lvl: closed ? 3 : d >= 120 ? 2 : 1, cut: closed, delay: d, at, to, t: NOW() + at * speedOf(R) * 1000, skip: closed ? skipPts(R, { at, to }) : [] });
      }
    }
    // solo compensa cambiar si ahorra al menos 3 min y un 10 %
    const alt = all.slice(1).filter(a => a.sec > 0 && a.pts.length > 1 && me.sec - a.sec >= Math.max(180, me.sec * .1)).sort((a, b) => a.sec - b.sec)[0] || null;
    return { sec: me.sec, delay: me.delay, jams, alt };
  }
  // Prueba la clave con una ruta corta por Ávila (sitios públicos: estación de tren → plaza de Santa Teresa)
  async function testKey(k) { const j = await ask(k, { routePlanningLocations: { origin: pt(40.6577, -4.6836), destination: pt(40.6555, -4.6960) }, traffic: 'live' }); if (!(j.routes && j.routes[0] && j.routes[0].summary)) throw new Error('respuesta rara de TomTom'); return true; }
  const setKey = k => { T.err = ''; lsSet(KEY, k ? String(k).trim() : null); };

  window.VoyagerTrafico = { refresh, more: () => S.dgt.more || Promise.resolve(false), forRoute, tomtom, testKey, setKey, hasKey: () => !!key(),
    status: () => ({ dgt: { t: S.dgt.at, n: S.dgt.list.length, err: S.dgt.err }, avila: { t: S.avila.t, rev: S.avila.rev, err: S.avila.err }, tomtom: { on: !!key(), t: T.t, err: T.err, used: used(), max: MAX } }),
    avila: () => S.avila.list.filter(c => !c.hasta || c.hasta >= day(NOW())), activeCut,
    _t: { S, readDgt, onRoute, cutOnRoute, nearest } };
})();
