// Intermitentes sin cables: el tic-tac por el micrófono dice CUÁNDO, y la ruta, el mapa,
// tus costumbres y el giro del coche dicen HACIA DÓNDE. Lo que aprende va a tus datos privados.
(() => {
  const NOW = () => Date.now();
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const angDiff = (a, b) => ((a - b + 540) % 360) - 180;          // b → a, de -180 a 180 (+ = derecha)
  const distM = (la1, lo1, la2, lo2) => {
    const x = rad(lo2 - lo1) * Math.cos(rad((la1 + la2) / 2)), y = rad(la2 - la1);
    return Math.hypot(x, y) * 6371000;
  };
  const bearing = (la1, lo1, la2, lo2) => {
    const y = Math.sin(rad(lo2 - lo1)) * Math.cos(rad(la2));
    const x = Math.cos(rad(la1)) * Math.sin(rad(la2)) - Math.sin(rad(la1)) * Math.cos(rad(la2)) * Math.cos(rad(lo2 - lo1));
    return (deg(Math.atan2(y, x)) + 360) % 360;
  };
  const store = () => window.VoyagerTurnStore || null;
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  // ============================================================ 0. Tic-tac por el micrófono
  // El relé del intermitente hace un "clic" seco 2 veces por ciclo (tic al encender, tac al apagar),
  // entre 60 y 120 ciclos por minuto. Se buscan golpes cortos que se repiten con ese ritmo exacto.
  const Ear = {
    on: false, err: '', ctx: null, stream: null, onsets: [], env: 0, bg: 1e-6, lastOn: 0, rhythmUntil: 0, period: null,
    beatT: 0, level: 0, dev: 1e-6, nOn: 0, nBlk: 0, sumBg: 0, maxBg: 0, nLow: 0,
  };
  // Lógica del ritmo aparte (se puede probar sin micrófono)
  function rhythm(onsets, learned) {
    const t = onsets.slice(-8);
    if (t.length < 4) return null;
    const ok = (ps, lo, hi, tol) => {
      if (ps.length < 2) return null;
      const m = ps.reduce((s, x) => s + x, 0) / ps.length;
      if (m < lo || m > hi) return null;
      if (learned && Math.abs(m - learned) / learned > 0.12) return null;
      return ps.every(p => Math.abs(p - m) / m < tol) ? m : null;
    };
    // tic-tac: cada dos golpes es un ciclo
    const p2 = []; for (let i = 2; i < t.length; i++) p2.push(t[i] - t[i - 2]);
    let m = ok(p2.slice(-3), 0.55, 1.1, 0.08);
    if (m) {
      // los dos golpes de un ciclo no deben estar pegados (eso es otra cosa, p. ej. un bache)
      const i1 = t[t.length - 1] - t[t.length - 2];
      if (i1 > 0.18 * m && i1 < 0.82 * m) return m;
    }
    // relés que solo suenan una vez por ciclo
    const p1 = []; for (let i = 1; i < t.length; i++) p1.push(t[i] - t[i - 1]);
    m = ok(p1.slice(-3), 0.55, 1.1, 0.07);
    return m || null;
  }
  function onsetAt(tSec) {
    const gap = tSec - (Ear.lastOn || 0), P = Ear.period || 0.7;
    if (Blink.on && Blink.src === 'sonido' && Ear.lastOn && gap > P * 0.95 && gap < P * 2.2) Blink.gapT = NOW();
    Ear.onsets.push(tSec); if (Ear.onsets.length > 16) Ear.onsets.shift();
    Ear.lastOn = tSec;
    const s = store(), learned = s && s.car().blinkPeriod || null;
    const m = rhythm(Ear.onsets, learned);
    if (m) {
      const was = blinking();
      Ear.period = m; Ear.rhythmUntil = tSec + m * 1.6;
      const ph = Ear.beatT ? ((NOW() - Ear.beatT) % (m * 1000)) / (m * 1000) : 0;
      if (!was || !Ear.beatT || ph < 0.25 || ph > 0.75) Ear.beatT = NOW();   // el «tac» (a media vuelta) no mueve la fase
      if (!was) blinkStart('sonido');
      // aprende el ritmo de TU intermitente para no confundirse con otras cosas
      if (s) { const c = s.car(); if (!c.blinkPeriod) Ear.newPeriod = m; else Ear.newPeriod = c.blinkPeriod * 0.9 + m * 0.1; }
    }
  }
  // Se enciende solo al abrir el salpicadero, salvo que lo hayas apagado tú con 🎧
  const earWanted = () => lsGet('voyager.ear', 1) !== 0;
  async function earStart(byUser) {
    if (byUser) lsSet('voyager.ear', 1);
    if (Ear.on) return true;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nomic');
      Ear.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = Ear.ctx = new AC();
      const src = ctx.createMediaStreamSource(Ear.stream);
      // Fuera el ruido grave del motor y de la carretera: el clic tiene mucho agudo
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
      const hp2 = ctx.createBiquadFilter(); hp2.type = 'highpass'; hp2.frequency.value = 1800;
      const proc = ctx.createScriptProcessor(512, 1, 1);
      const block = 128; let tBase = 0;
      proc.onaudioprocess = e => {
        const x = e.inputBuffer.getChannelData(0), sr = e.inputBuffer.sampleRate;
        for (let b = 0; b < x.length; b += block) {
          let s = 0; for (let i = b; i < b + block; i++) s += x[i] * x[i];
          const en = s / block, t = tBase + b / sr;
          Ear.level = Ear.level * 0.95 + en * 0.05;
          // golpe: sube mucho por encima del fondo de golpe, y hace rato del anterior.
          // v47 (4/12/2026): con el aire o el ventilador puestos el fondo es un soplido alto pero MUY constante, y el
          // clic ya no llegaba a 7 veces el fondo: no salía ningún intermitente. Ahora se mide también cuánto baila el
          // fondo (dev): si es constante, basta con que el golpe destaque claramente sobre ese baile (mínimo 3 veces el
          // fondo). El ritmo exacto del tic-tac (rhythm) sigue filtrando los golpes sueltos.
          const thr = Math.max(Ear.bg * 3, Math.min(Ear.bg * 7, Ear.bg + Ear.dev * 8));
          if (en > thr && en > 2e-7 && t - Ear.lastOn > 0.12) { onsetAt(t); Ear.nOn++; }
          if (en <= thr) Ear.dev = Ear.dev * 0.995 + Math.abs(en - Ear.bg) * 0.005;
          Ear.bg = Math.max(1e-8, en < Ear.bg ? Ear.bg * 0.9 + en * 0.1 : Ear.bg * 0.995 + en * 0.005);
          Ear.nBlk++; Ear.sumBg += Ear.bg; if (Ear.bg > Ear.maxBg) Ear.maxBg = Ear.bg; if (thr < Ear.bg * 6.9) Ear.nLow++;
        }
        tBase += x.length / sr;
        Ear.clock = tBase;
      };
      src.connect(hp); hp.connect(hp2); hp2.connect(proc);
      const mute = ctx.createGain(); mute.gain.value = 0; proc.connect(mute); mute.connect(ctx.destination);
      Ear.proc = proc; Ear.src = src; Ear.on = true; Ear.err = '';
      return true;
    } catch (e) {
      Ear.err = e && e.name === 'NotAllowedError' ? 'Sin permiso para el micrófono' : 'Este navegador no deja usar el micrófono';
      Ear.on = false; return false;
    }
  }
  function earStop(byUser) {
    if (byUser) lsSet('voyager.ear', 0);
    try { Ear.stream && Ear.stream.getTracks().forEach(t => t.stop()); Ear.ctx && Ear.ctx.close(); } catch {}
    Ear.on = false; Ear.stream = Ear.ctx = null;
  }
  // Al volver de Waze, iOS suele dejar el micrófono en pausa: se reanuda al volver o al primer toque
  async function earRevive() {
    if (!Ear.on) return;
    const dead = !Ear.stream || Ear.stream.getAudioTracks().every(t => t.readyState === 'ended');
    if (dead) { earStop(); await earStart(); return; }
    try { if (Ear.ctx && Ear.ctx.state !== 'running') await Ear.ctx.resume(); } catch {}
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) earRevive(); });
  document.addEventListener('touchend', earRevive, { passive: true });
  document.addEventListener('click', earRevive);
  // v47: ruido de fondo y golpes oídos, guardados en el recorrido para comprobar el micro con el aire puesto
  setInterval(() => {
    if (!Ear.on || !Ear.nBlk) return;
    const tr = window.VoyagerApp && VoyagerApp.trip && VoyagerApp.trip(); if (!tr) return;
    const e = tr.ear || (tr.ear = { bg: 0, maxBg: 0, onsets: 0, blinks: 0, low: 0, n: 0 });
    e.n++; e.bg = Math.round(((e.bg * (e.n - 1)) + Ear.sumBg / Ear.nBlk * 1e9) / e.n); e.maxBg = Math.max(e.maxBg, Math.round(Ear.maxBg * 1e9));
    e.onsets += Ear.nOn; e.low += Math.round(Ear.nLow / Ear.nBlk * 100) > 50 ? 1 : 0; e.blinks = (tr.blinkN || 0);
    Ear.nOn = Ear.nBlk = Ear.sumBg = Ear.maxBg = Ear.nLow = 0;
  }, 30000);
  const earBlinking = () => Ear.on && Ear.clock != null && Ear.clock < Ear.rhythmUntil;

  // ============================================================ Giroscopio: hacia dónde gira el coche
  // Con el iPhone/iPad sujeto, el giro alrededor de la vertical dice izquierda o derecha (también en
  // cambios de carril). El signo se aprende solo comparando con el GPS en las curvas claras.
  const Gyro = { yaw: 0, t: 0, asked: false, gUp: null, rate: 0 };
  function onMotion(e) {
    const r = e.rotationRate, g = e.accelerationIncludingGravity; if (!r || r.alpha == null || !g || g.x == null) return;
    const a = e.acceleration || { x: 0, y: 0, z: 0 };
    const gx = g.x - (a.x || 0), gy = g.y - (a.y || 0), gz = g.z - (a.z || 0), n = Math.hypot(gx, gy, gz); if (n < 5) return;
    Gyro.gUp = Gyro.gUp ? Gyro.gUp.map((v, i) => v * 0.98 + [gx, gy, gz][i] / n * 0.02) : [gx / n, gy / n, gz / n];
    // alpha = giro sobre z, beta = sobre x, gamma = sobre y (grados por segundo)
    const w = r.beta * Gyro.gUp[0] + r.gamma * Gyro.gUp[1] + r.alpha * Gyro.gUp[2];
    const now = NOW(), dt = Gyro.t ? Math.min(0.2, (now - Gyro.t) / 1000) : 0; Gyro.t = now;
    const s = store(), sign = s && s.car().gyroSign || -1;          // + = derecha tras aplicar el signo
    Gyro.rate = w * sign;
    Gyro.yaw += Gyro.rate * dt;
    Gyro.calYaw = (Gyro.calYaw || 0) + w * dt;
  }
  // En iPhone/iPad el permiso de movimiento solo se puede pedir al tocar la pantalla: sin toque no se
  // gasta el intento (antes se pedía con el GPS, fallaba siempre y el giroscopio nunca se encendía).
  function gyroStart(byTouch) {
    if (Gyro.asked || typeof DeviceMotionEvent === 'undefined') return;
    if (typeof DeviceMotionEvent.requestPermission === 'function' && !byTouch) return;
    Gyro.asked = true;
    const go = () => window.addEventListener('devicemotion', onMotion);
    if (typeof DeviceMotionEvent.requestPermission === 'function') DeviceMotionEvent.requestPermission().then(p => p === 'granted' && go()).catch(() => {});
    else go();
  }
  const gyroLive = () => NOW() - Gyro.t < 1500;

  // ============================================================ 1. Ruta (cuando abres Waze desde la app)
  // Waze no comparte su ruta, así que se calcula una parecida con OSRM (gratis, mapa de OpenStreetMap).
  // v60 (Jesús, 13/12/2026): RUTAS APAGADAS. Con destino los intermitentes y la app se volvían locos; sin destino
  // van mejor. El lado sale solo del mapa, del giro y de la costumbre. El código de la ruta se queda para cuando
  // se arregle la navegación (meta: usar la app como navegador fiable); para volver a probarla, ROUTES = true.
  const ROUTES = false;
  const Route = { r: ROUTES ? lsGet('voyager.route', null) : null, busy: false, lastTry: 0, off: 0 };
  if (!ROUTES) lsSet('voyager.route', null);   // olvida una ruta vieja que se quedara guardada
  const GEO = 'voyager.geo';
  async function geocode(q) {
    const m = String(q).match(/^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/);
    if (m) return { lat: +m[1], lon: +m[2] };
    const cache = lsGet(GEO, {}); if (cache[q]) return cache[q];
    const res = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=es&q=' + encodeURIComponent(q));
    const j = await res.json(); if (!j[0]) return null;
    const p = { lat: +j[0].lat, lon: +j[0].lon }; cache[q] = p;
    const keys = Object.keys(cache); if (keys.length > 60) delete cache[keys[0]];
    lsSet(GEO, cache); return p;
  }
  // Al tocar un enlace de Waze se apunta el destino (la página se va a segundo plano enseguida)
  document.addEventListener('click', e => {
    if (!ROUTES) return;
    const a = e.target.closest && e.target.closest('a[href*="waze.com/ul"]'); if (!a) return;
    const u = new URL(a.href), ll = u.searchParams.get('ll'), q = u.searchParams.get('q');
    Route.r = { dest: ll ? { q: ll } : { q }, t: NOW(), steps: null }; Route.lastTry = 0; lsSet('voyager.route', Route.r);
    // el nombre del destino (tus destinos privados) no sale de aquí: solo se guarda en este aparato
  }, true);
  function stepsFromOsrm(j) {
    const leg = j && j.routes && j.routes[0] && j.routes[0].legs[0]; if (!leg) return null;
    const out = [];
    for (const s of leg.steps) {
      const m = s.maneuver; if (!m || m.type === 'depart') continue;
      out.push({ lat: m.location[1], lon: m.location[0], type: m.type, mod: m.modifier || '', exit: m.exit || null,
        bi: m.bearing_before, bo: m.bearing_after, name: s.name || '' });
    }
    return out;
  }
  // La línea de la ruta (un punto cada ~25 m) para saber si sigues por ella
  function lineFromOsrm(j) {
    const c = j && j.routes && j.routes[0] && j.routes[0].geometry && j.routes[0].geometry.coordinates; if (!c) return null;
    const out = []; let last = null;
    for (const [lon, lat] of c) if (!last || distM(lat, lon, last[0], last[1]) > 25) { last = [+lat.toFixed(5), +lon.toFixed(5)]; out.push(last); }
    return out;
  }
  // Distancia (m) de tu posición a la línea de la ruta
  function offLine(g, line) {
    if (!line || line.length < 2) return 0;
    const kx = 111320 * Math.cos(g.lat * Math.PI / 180), ky = 110540; let best = Infinity;
    for (let i = 1; i < line.length; i++) {
      const ax = (line[i - 1][1] - g.lon) * kx, ay = (line[i - 1][0] - g.lat) * ky, bx = (line[i][1] - g.lon) * kx, by = (line[i][0] - g.lat) * ky;
      const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
    return best;
  }
  async function routeFetch(g) {
    const R = Route.r; if (!R || Route.busy || NOW() - Route.lastTry < 60000) return;
    Route.busy = true; Route.lastTry = NOW();
    try {
      if (!R.to) R.to = await geocode(R.dest.q);
      if (!R.to) { Route.r = null; lsSet('voyager.route', null); return; }
      const url = `https://router.project-osrm.org/route/v1/driving/${g.lon.toFixed(5)},${g.lat.toFixed(5)};${R.to.lon.toFixed(5)},${R.to.lat.toFixed(5)}?steps=true&overview=full&geometries=geojson`;
      const j = await (await fetch(url)).json(), st = stepsFromOsrm(j);
      if (st) { R.steps = st; R.line = lineFromOsrm(j); R.i = 0; R.got = NOW(); Route.off = 0; lsSet('voyager.route', R); }
    } catch {} finally { Route.busy = false; }
  }
  // Próxima maniobra que queda por delante
  function routeNext(g) {
    const R = Route.r; if (!R || !R.steps) return null;
    if (R.to && distM(g.lat, g.lon, R.to.lat, R.to.lon) < 120) { Route.r = null; lsSet('voyager.route', null); return null; }
    while (R.i < R.steps.length) {
      const s = R.steps[R.i], d = distM(g.lat, g.lon, s.lat, s.lon);
      // ya pasada: muy cerca y ahora vamos en la dirección de salida, o la siguiente está más cerca que esta y hemos pasado por aquí
      const passed = d < 30 && g.heading != null && Math.abs(angDiff(g.heading, s.bo)) < 35 && Math.abs(angDiff(s.bo, s.bi)) > 20;
      const skip = R.steps[R.i + 1] && d > 60 && s.near && distM(g.lat, g.lon, R.steps[R.i + 1].lat, R.steps[R.i + 1].lon) < d;
      if (d < 40) s.near = true;
      if (passed || (s.near && d > 70) || skip) { R.i++; continue; }
      break;
    }
    const s = R.steps[R.i]; if (!s) return null;
    return Object.assign({ dist: distM(g.lat, g.lon, s.lat, s.lon) }, s);
  }
  // Lado del intermitente que pide esa maniobra (en España las rotondas giran hacia la izquierda)
  function routeSide(s) {
    if (!s) return null;
    if (s.type === 'roundabout' || s.type === 'rotary' || s.type === 'roundabout turn') return { side: s.exit === 1 ? 'right' : 'left', ro: true, exit: s.exit };
    if (s.type === 'exit roundabout' || s.type === 'exit rotary') return { side: 'right', ro: true };
    if (s.type === 'arrive') return null;
    if (/left/.test(s.mod)) return { side: 'left' };
    if (/right/.test(s.mod)) return { side: 'right' };
    if (s.type === 'off ramp') return { side: 'right' };
    if (s.type === 'fork' || s.type === 'merge') return null;
    return null;
  }
  const ARROW = { left: '↰', 'slight left': '↖', 'sharp left': '↰', right: '↱', 'slight right': '↗', 'sharp right': '↱', uturn: '↶', straight: '↑' };
  function routeLabel(s) {
    if (!s) return '';
    const d = s.dist < 1000 ? Math.round(s.dist / 10) * 10 + ' m' : (s.dist / 1000).toFixed(1).replace('.', ',') + ' km';
    if (/roundabout|rotary/.test(s.type) && s.exit) return `⟲ ${s.exit}ª salida en ${d}`;
    if (s.type === 'arrive') return `🏁 llegas en ${d}`;
    return `${ARROW[s.mod] || '↑'} en ${d}`;
  }

  // ============================================================ 2. Mapa (OpenStreetMap): ¿hacia dónde se puede girar?
  const Map = { ways: [], nodes: {}, adj: {}, at: null, busy: false, lastT: 0 };
  const HW = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link';
  // v37: se pide un poco por delante (según rumbo y velocidad) para que el nombre de la calle no llegue tarde,
  // y trae también los aparcamientos (para entrar y salir del escenario de parking al momento).
  // v43 (4/12/2026): el mapa se guarda en el aparato por trozos. Si el servidor del mapa (gratuito y muchas
  // veces saturado) no contesta, se usa lo guardado de otras veces: por tus calles de siempre ya no hace falta
  // conexión, y la app no se queda sin calle ni escenario en todo el viaje. Lo guardado se renueva al mes.
  const MapDB = (() => {
    let p = null;
    const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open('voyager-map', 2);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('cells')) d.createObjectStore('cells'); if (!d.objectStoreNames.contains('tiles')) d.createObjectStore('tiles'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
    const tx = async (mode, fn, st = 'cells') => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(st, mode), q = fn(t.objectStore(st)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
    return {
      tileGet: k => tx('readonly', s => s.get(k), 'tiles').catch(() => null),
      tilePut: (k, v) => tx('readwrite', s => s.put(v, k), 'tiles').catch(() => {}),
      tileKeys: () => tx('readonly', s => s.getAllKeys(), 'tiles').catch(() => []),
      get: k => tx('readonly', s => s.get(k)).catch(() => null),
      put: (k, v) => tx('readwrite', s => s.put(v, k)).then(async () => { const ks = await tx('readonly', s => s.getAllKeys()); if (ks.length > 600) { const all = await Promise.all(ks.map(async x => [x, ((await tx('readonly', s => s.get(x))) || {}).t || 0])); all.sort((x, y) => x[1] - y[1]); for (const [x] of all.slice(0, ks.length - 600)) await tx('readwrite', s => s.delete(x)); } }).catch(() => {}),
    };
  })();
  // v45 (4/12/2026): dos servidores del mapa. El principal (overpass-api.de) falló 8 veces en cada viaje del
  // 4/12 («502»); si falla, se pregunta al de reserva (overpass.private.coffee) y, durante 2 minutos, se va
  // directo al que funciona. Lo usan el mapa de calles y la consulta grande del escenario (roads.js).
  const OSM = { list: ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'], bad: [0, 0], last: '' };
  async function osmPost(q, ms = 14000) {
    // v46: no insistir: se salta el servidor que ha fallado hace poco (5 min); si fallan los dos, solo se prueba uno
    let order = [0, 1].filter(i => OSM.bad[i] <= NOW());
    if (!order.length) order = [OSM.bad[0] <= OSM.bad[1] ? 0 : 1];
    let err = null;
    for (const i of order) {
      const ac = typeof AbortController !== 'undefined' ? new AbortController() : null, to = ac && setTimeout(() => ac.abort(), ms);
      try {
        const res = await fetch(OSM.list[i], { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ac ? ac.signal : undefined });
        if (!res.ok) throw new Error('mapa ' + res.status);
        // v47: saturado, a veces contesta con una página de aviso en vez de datos («The string did not match…» en el iPhone)
        const txt = await res.text(); let j;
        try { j = JSON.parse(txt); } catch { throw new Error('mapa ocupado'); }
        if (!(j.elements || []).length && j.remark) throw new Error('mapa vacío (' + String(j.remark).slice(0, 30) + ')');
        OSM.bad[i] = 0; OSM.last = i ? 'reserva' : 'principal';
        if (i) mapStat('alt');
        return j;
      } catch (e) { err = e.name === 'AbortError' ? new Error('mapa tarda') : e; OSM.bad[i] = NOW() + 300000; }
      finally { if (to) clearTimeout(to); }
    }
    throw err || new Error('mapa');
  }
  window.VoyagerOSM = { post: osmPost, last: () => OSM.last };
  const CELL = 0.003;   // trozos de unos 330 × 250 m
  const cellOf = (lat, lon) => Math.round(lat / CELL) + ':' + Math.round(lon / CELL);
  const mapStat = k => { try { const tr = window.VoyagerApp && VoyagerApp.trip(); if (!tr) return; const m = tr.map || (tr.map = { ok: 0, cache: 0, fail: 0, alt: 0, err: '' }); m[k] = (m[k] || 0) + 1; m.zonaBajada = Zone.done + '/' + Zone.todo; } catch {} };
  async function fromCache(c, maxAge) {
    const [i, j] = cellOf(c.lat, c.lon).split(':').map(Number);
    let best = null;
    for (const di of [0, -1, 1]) for (const dj of [0, -1, 1]) {
      const v = await MapDB.get((i + di) + ':' + (j + dj)); if (!v || NOW() - v.t > maxAge) continue;
      const d = distM(c.lat, c.lon, v.at.lat, v.at.lon); if (d < 260 && (!best || d < best.d)) best = { v, d };
      if (best && !di && !dj) break;
    }
    return best && best.v;
  }
  // v46 (4/12/2026): el mapa de tu zona entero en el aparato. Por la tarde del 4/12 la app preguntó unas 36 veces
  // por viaje y solo le contestaron 4-5 (los servidores gratuitos cortan a quien pregunta mucho). Ahora, con la
  // app abierta y sin viaje en marcha, se baja poco a poco (un trozo de ~2 km cada 8 s) todo lo que hay a 6 km
  // de casa (o de donde estés) y se guarda en el aparato; se renueva a los 2 meses. Conduciendo por esa zona
  // no se pregunta a nadie: la calle, los pasos de cebra, los ceda y los parkings salen de lo guardado.
  const TILE = 0.02, ZONE_KM = 6;
  const tileOf = (lat, lon) => [Math.floor(lat / TILE), Math.floor(lon / TILE)];
  const Zone = { have: new Set(), busy: false, center: null, done: 0, todo: 0, loadedKey: '', tiles: {} };
  MapDB.tileKeys().then(ks => (ks || []).forEach(k => Zone.have.add(k)));
  async function zoneCenter() {
    try { const db = window.VoyagerDB && VoyagerDB.db(), h = db && (db.destinations || []).find(x => /\bcasa\b/i.test(x.name)); if (h) { const p = await geocode(h.query); if (p) return p; } } catch {}
    const c = store() && store().car(); if (c && c.parked && c.parked.lat) return { lat: c.parked.lat, lon: c.parked.lon };
    return lastGps ? { lat: lastGps.lat, lon: lastGps.lon } : null;
  }
  function zoneList(c) {
    const out = [], dLat = ZONE_KM / 111, dLon = ZONE_KM / (111 * Math.cos(rad(c.lat)));
    const [i0, j0] = tileOf(c.lat - dLat, c.lon - dLon), [i1, j1] = tileOf(c.lat + dLat, c.lon + dLon);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) out.push(i + ':' + j);
    // primero los más cercanos al centro
    const [ci, cj] = tileOf(c.lat, c.lon); return out.sort((a, b) => { const [ai, aj] = a.split(':').map(Number), [bi, bj] = b.split(':').map(Number); return Math.hypot(ai - ci, aj - cj) - Math.hypot(bi - ci, bj - cj); });
  }
  async function zoneTick() {
    if (Zone.busy || document.hidden || !navigator.onLine) return;
    // conduciendo, no (deja el servidor para el mapa de calles): solo parado más de 30 s o sin GPS
    if (lastGps && NOW() - lastGps.t < 30000 && (lastGps.speed || 0) > 4) { Zone.movingT = NOW(); return; }
    if (NOW() - (Zone.movingT || 0) < 30000) return;
    Zone.busy = true;
    try {
      if (!Zone.center) Zone.center = await zoneCenter(); if (!Zone.center) return;
      const list = zoneList(Zone.center); Zone.todo = list.length;
      let next = null;
      for (const k of list) { if (!Zone.have.has(k)) { next = k; break; }
        const v = Zone.tiles[k] || await MapDB.tileGet(k); if (v && NOW() - v.t > 60 * 86400000) { next = k; break; } }
      Zone.done = list.filter(k => Zone.have.has(k)).length;
      if (!next) return;
      const [i, j] = next.split(':').map(Number), bb = `${(i * TILE).toFixed(4)},${(j * TILE).toFixed(4)},${((i + 1) * TILE).toFixed(4)},${((j + 1) * TILE).toFixed(4)}`;
      const q = `[out:json][timeout:60][bbox:${bb}];(way[highway~"^(${HW})$"];way[amenity=parking];);(._;>;);out body;nwr[amenity=fuel];out center tags;`;
      const j2 = await osmPost(q, 70000);
      const els = (j2.elements || []).map(e => e.type === 'node' ? (e.tags ? { type: 'node', id: e.id, lat: e.lat, lon: e.lon, tags: e.tags } : { type: 'node', id: e.id, lat: e.lat, lon: e.lon }) : e);
      await MapDB.tilePut(next, { t: NOW(), j: { elements: els } }); Zone.have.add(next); Zone.done++;
    } catch { Zone.wait = NOW() + 60000; } finally { Zone.busy = false; }
  }
  setInterval(() => { if (!Zone.wait || NOW() > Zone.wait) zoneTick(); }, 8000);
  // Mapa a partir de los trozos guardados que cubren 600 m alrededor de c (null si falta alguno)
  async function fromTiles(c) {
    const dLat = 0.6 / 111, dLon = 0.6 / (111 * Math.cos(rad(c.lat)));
    const keys = new Set();
    for (const a of [-dLat, 0, dLat]) for (const b of [-dLon, 0, dLon]) { const [i, j] = tileOf(c.lat + a, c.lon + b); keys.add(i + ':' + j); }
    for (const k of keys) if (!Zone.have.has(k)) return null;
    const key = [...keys].sort().join('|');
    if (Zone.loadedKey === key) return 'same';
    const seen = new Set(), elements = [];
    for (const k of keys) { const v = Zone.tiles[k] || (Zone.tiles[k] = await MapDB.tileGet(k)); if (!v) return null;
      for (const e of v.j.elements) { const id = e.type[0] + e.id; if (seen.has(id)) continue; seen.add(id); elements.push(e); } }
    for (const k of Object.keys(Zone.tiles)) if (!keys.has(k)) delete Zone.tiles[k];   // memoria: solo los de ahora
    Zone.loadedKey = key;
    return { elements };
  }
  // v83 (22/12/2026): el mapa de fuera de Ávila. En los 6 viajes de más de 30 km, los servidores gratuitos fallaron 258
  // veces y contestaron 3. Ahora la zona por la que se mueve (de Salamanca a Madrid, y de la sierra de Gredos a Segovia)
  // va dentro de la propia app, en trozos de 0,1° (carpeta mapa/, hecha con tools/mapa): se bajan solos según avanzas y se
  // quedan guardados. Más lejos, al elegir destino se pide de una vez el mapa del camino, y vale para todo el viaje.
  const BK = 0.1, BLK_V = 1;
  const Blk = { mem: new globalThis.Map(), have: null, haveP: null, wait: {} };
  const blkOf = (lat, lon) => Math.floor(lat / BK + 1e-9) + '_' + Math.floor(lon / BK + 1e-9);
  function blkHave() {
    return Blk.have ? Promise.resolve(Blk.have) : Blk.haveP || (Blk.haveP = (async () => {
      let l = null;
      try { const r = await fetch('mapa/hay.json?v=' + BLK_V); if (r.ok) l = await r.json(); } catch {}
      if (l) MapDB.tilePut('hay', { t: NOW(), l }); else l = ((await MapDB.tileGet('hay')) || {}).l;
      Blk.haveP = null; return l ? (Blk.have = new Set(l)) : new Set();
    })());
  }
  async function block(k, keep = true) {
    if (Blk.mem.has(k)) return Blk.mem.get(k);
    const db = 'b' + BLK_V + ':' + k; let j = ((await MapDB.tileGet(db)) || {}).j;
    if (!j) {
      if (Blk.wait[k] > NOW()) return null;
      Blk.wait[k] = NOW() + 30000;
      try { const r = await fetch(`mapa/${k}.json?v=${BLK_V}`); if (!r.ok) return null; j = await r.json(); } catch { return null; }
      MapDB.tilePut(db, { t: NOW(), j }); delete Blk.wait[k];
    }
    if (!keep) return j;
    for (const w of j.W) { let a = 0, o = 0, a0 = 1e9, a1 = -1e9, o0 = 1e9, o1 = -1e9;   // caja de cada calle, para coger solo las cercanas
      for (let i = 2; i < w.length; i += 2) { a += w[i]; o += w[i + 1]; if (a < a0) a0 = a; if (a > a1) a1 = a; if (o < o0) o0 = o; if (o > o1) o1 = o; } w.box = [a0, a1, o0, o1]; }
    Blk.mem.set(k, j); while (Blk.mem.size > 6) Blk.mem.delete(Blk.mem.keys().next().value);
    return j;
  }
  // Mapa de ~1,5 km alrededor de c sacado de los trozos de la app (null si está fuera de la zona o no se pudo bajar)
  async function fromBlocks(c) {
    const la = Math.round(c.lat * 100) / 100, lo = Math.round(c.lon * 100) / 100, m = 0.014, key = 'B' + la + ':' + lo;
    const ks = new Set([[-m, -m], [-m, m], [m, -m], [m, m]].map(([a, b]) => blkOf(la + a, lo + b))), have = await blkHave(), in0 = [...ks].filter(k => have.has(k));
    if (!have.has(blkOf(c.lat, c.lon))) return null;
    if (Zone.loadedKey === key) return 'same';
    const elements = [], ways = new Set(), nodes = new Set(), a0 = (la - m) * 1e6, a1 = (la + m) * 1e6, o0 = (lo - m) * 1e6, o1 = (lo + m) * 1e6;
    // el número de cada punto sale de su sitio: así las calles que comparten un cruce siguen unidas aunque vengan de trozos distintos
    const node = (a, o, tags) => { const id = (a - 35e6) * 25e6 + o + 12e6; if (tags) elements.push({ type: 'node', id, lat: a / 1e6, lon: o / 1e6, tags }); else if (!nodes.has(id)) { nodes.add(id); elements.push({ type: 'node', id, lat: a / 1e6, lon: o / 1e6 }); } return id; };
    for (const k of in0) {
      const b = await block(k); if (!b) { if (k === blkOf(c.lat, c.lon)) return null; continue; }
      for (const w of b.W) { const x = w.box; if (ways.has(w[0]) || x[1] < a0 || x[0] > a1 || x[3] < o0 || x[2] > o1) continue; ways.add(w[0]);
        let a = 0, o = 0; const ids = []; for (let i = 2; i < w.length; i += 2) { a += w[i]; o += w[i + 1]; ids.push(node(a, o)); }
        elements.push({ type: 'way', id: w[0], nodes: ids, tags: b.T[w[1]] }); }
      for (const p of b.P) if (p[0] > a0 && p[0] < a1 && p[1] > o0 && p[1] < o1) node(p[0], p[1], b.T[p[2]]);
    }
    Zone.loadedKey = key;
    return { elements };
  }
  // Bajar por adelantado los trozos de un camino (o de lo que hay por delante) para que ya estén al llegar
  async function blocksAlong(pts) { const have = await blkHave(), ks = [...new Set(pts.map(p => blkOf(p[0], p[1])))].filter(k => have.has(k)); for (const k of ks.slice(0, 60)) if (!Blk.mem.has(k)) await block(k, false); }
  // Fuera de la zona: el mapa del camino, en tramos de unos 40 km, pedido una sola vez al empezar la ruta
  const Corr = { list: [], id: 0 };
  MapDB.tileGet('camino').then(v => { if (v && NOW() - v.t < 2 * 86400000 && !Corr.list.length) Corr.list = v.l; });
  async function corridor(line) {
    const id = ++Corr.id; if (!line || line.length < 2) return;
    blocksAlong(line);
    const have = await blkHave(), segs = []; let cur = null, len = 0, last = null;
    for (const p of line) {
      if (have.has(blkOf(p[0], p[1])) || Corr.list.some(q => q.pts.some(x => distM(p[0], p[1], x[0], x[1]) < 250))) { cur = null; continue; }
      if (last && cur && distM(p[0], p[1], last[0], last[1]) < 200) continue;
      if (!cur || len > 40000) { segs.push(cur = []); len = 0; } else len += distM(p[0], p[1], last[0], last[1]);
      cur.push([+p[0].toFixed(4), +p[1].toFixed(4)]); last = p;
    }
    for (const pts of segs) for (let n = 0; n < 3; n++) {
      if (id !== Corr.id) return;   // otra ruta: esta ya no hace falta
      try {
        const j = await osmPost(`[out:json][timeout:60];way(around:180,${pts.map(p => p.join(',')).join(',')})[highway~"^(${HW})$"];(._;>;);out body;`, 70000);
        const els = (j.elements || []).map(e => e.type === 'node' && !e.tags ? { type: 'node', id: e.id, lat: e.lat, lon: e.lon } : e);
        if (els.length) { Corr.list.push({ pts, els }); Corr.list = Corr.list.slice(-25); MapDB.tilePut('camino', { t: NOW(), l: Corr.list }); }
        break;
      } catch { await new Promise(r => setTimeout(r, 60000 * (n + 1))); }
    }
  }
  function fromCorridor(c) {
    const i = Corr.list.findIndex(q => q.pts.some(p => distM(c.lat, c.lon, p[0], p[1]) < 260)); if (i < 0) return null;
    const key = 'C' + Corr.list[i].pts[0].join(); if (Zone.loadedKey === key) return 'same';
    Zone.loadedKey = key; return { elements: Corr.list[i].els };
  }
  async function mapFetch(g) {
    if (Map.busy || NOW() - Map.lastT < 12000) return;
    const v = g.speed || 0, ahead = g.heading != null && v > 25 ? Math.min(250, v / 3.6 * 12) : 0;
    const c = ahead ? move(g.lat, g.lon, g.heading, ahead) : { lat: g.lat, lon: g.lon };
    if (Map.at && distM(g.lat, g.lon, Map.at.lat, Map.at.lon) < (ahead ? 180 : 220)) return;
    Map.busy = true; Map.lastT = NOW();
    try {
      // 0) el mapa de tu zona, ya descargado: sin preguntar a nadie
      const z = await fromTiles(c) || await fromBlocks(c) || fromCorridor(c);
      if (g.heading != null && v > 40) { const f = move(g.lat, g.lon, g.heading, 6000); blocksAlong([[f.lat, f.lon]]); }
      if (z) { if (z !== 'same') mapLoad(z); Map.at = { lat: c.lat, lon: c.lon }; Map.gotT = NOW(); mapStat('zona'); return; }
      Zone.loadedKey = '';
      // 1) lo guardado en el aparato (menos de un mes): al momento y sin conexión
      const saved = await fromCache(c, 30 * 86400000);
      if (saved) { mapLoad(saved.j); Map.at = saved.at; Map.gotT = NOW(); mapStat('cache'); return; }
      // 2) el servidor del mapa
      const at = `around:500,${c.lat.toFixed(5)},${c.lon.toFixed(5)}`;
      const q = `[out:json][timeout:15];(way(${at})[highway~"^(${HW})$"];way(${at})[amenity=parking];);(._;>;);out body;nwr(${at})[amenity=fuel];out center tags;`;
      let j = null;
      try {
        j = await osmPost(q);
        // saturado, a veces contesta «bien» pero vacío y con una nota de error: eso no es un mapa
        if (!(j.elements || []).some(e => e.type === 'way')) throw new Error('mapa vacío' + (j.remark ? ' (' + String(j.remark).slice(0, 30) + ')' : ''));
      } catch (e) {
        mapStat('fail'); try { VoyagerApp.trip().map.err = String(e.message || e).slice(0, 40); } catch {}
        // 3) sin servidor: lo guardado aunque sea viejo
        const old = await fromCache(c, 365 * 86400000);
        if (old) { mapLoad(old.j); Map.at = old.at; Map.gotT = NOW(); mapStat('cache'); return; }
        // si el servidor dice «demasiadas peticiones», esperar más antes de volver a preguntar
        // v46: cuanto más falla, más se espera (6 s, 15 s, 30 s, 1 min): preguntar sin parar hacía que cortaran más
        Map.fails = (Map.fails || 0) + 1; Map.lastT = NOW() - 12000 + [6000, 15000, 30000, 60000][Math.min(3, Map.fails - 1)];
        return;
      }
      const els = (j.elements || []);
      mapLoad(j); Map.at = { lat: c.lat, lon: c.lon }; Map.gotT = NOW(); mapStat('ok'); Map.fails = 0; Zone.loadedKey = '';
      MapDB.put(cellOf(c.lat, c.lon), { t: NOW(), at: Map.at, j: { elements: els } });
    } catch { Map.lastT = NOW() - 6000; } finally { Map.busy = false; }
  }
  function move(lat, lon, head, m) {
    const r = rad(head);
    return { lat: lat + Math.cos(r) * m / 110540, lon: lon + Math.sin(r) * m / (111320 * Math.cos(rad(lat))) };
  }
  function mapLoad(j) {
    const nodes = {}, ways = [], adj = {}, lots = [];
    const pts = [];
    for (const e of j.elements || []) if (e.type === 'node') { nodes[e.id] = [e.lat, e.lon];
      // v40: pasos de peatones, semáforos y minirrotondas del mapa (para que salgan en el 3D justo cuando llegas)
      const h = e.tags && e.tags.highway, k = h === 'traffic_signals' ? 'semaforo' : h === 'crossing' ? 'paso' : h === 'mini_roundabout' ? 'rotonda' : h === 'stop' ? 'stop' : h === 'give_way' ? 'ceda' : null;
      if (k) pts.push({ id: e.id, k, lat: e.lat, lon: e.lon }); }
    for (const e of j.elements || []) if (e.type === 'way' && e.nodes) {
      const t = e.tags || {}, hw = t.highway || '';
      if (t.amenity === 'parking') { const g = e.nodes.map(id => nodes[id]).filter(Boolean); if (g.length > 2) lots.push({ g, tags: t }); continue; }
      const ro = t.junction === 'roundabout' || t.junction === 'circular';
      let one = t.oneway === 'yes' || t.oneway === '1' ? 1 : t.oneway === '-1' ? -1 : 0;
      if (!one && (ro || hw === 'motorway' || hw === 'motorway_link')) one = t.oneway === 'no' ? 0 : 1;
      if (!hw) continue;
      const w = { id: e.id, n: e.nodes.filter(id => nodes[id]), hw, one, ro, t, name: t.name || t.ref || '',
        ms: speedOf(t.maxspeed, hw), msF: speedOf(t['maxspeed:forward']), msB: speedOf(t['maxspeed:backward']) };
      ways.push(w);
      w.n.forEach((id, i) => (adj[id] = adj[id] || []).push([w, i]));
    }
    Map.nodes = nodes; Map.ways = ways; Map.adj = adj; Map.lots = lots; Map.pts = pts;
    Map.fuel = (j.elements || []).filter(e => e.tags && e.tags.amenity === 'fuel').map(e => ({ lat: e.lat ?? (e.center && e.center.lat), lon: e.lon ?? (e.center && e.center.lon),
      name: [e.tags.brand, e.tags.name].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' · ') || 'Gasolinera' })).filter(f => f.lat != null);
  }
  // v83: la rotonda que hay en un punto, tal como está en el mapa: su anillo (puede tener cualquier forma y venir en
  // varios trozos) y las calles que salen de él (hasta ~90 m). null si no está en el mapa cargado.
  function roundaboutAt(lat, lon) {
    let first = null, bd = 20;
    for (const w of Map.ways) if (w.ro) for (const id of w.n) { const n = Map.nodes[id], d = distM(lat, lon, n[0], n[1]); if (d < bd) { bd = d; first = w; } }
    if (!first) return null;
    const set = new Set([first]), todo = [first];
    while (todo.length) for (const id of todo.pop().n) for (const [x] of Map.adj[id] || []) if (x.ro && !set.has(x)) { set.add(x); todo.push(x); }
    const ids = new Set([...set].flatMap(w => w.n)), arms = [];
    for (const id of ids) for (const [w, i] of Map.adj[id] || []) {
      if (set.has(w) || w.hw === 'service') continue;
      for (const st of [1, -1]) {
        const o = [Map.nodes[id]]; let len = 0;
        for (let k = i + st; k >= 0 && k < w.n.length && len < 90; k += st) { const p = Map.nodes[w.n[k]], q = o[o.length - 1]; len += distM(q[0], q[1], p[0], p[1]); o.push(p); if (ids.has(w.n[k])) break; }
        if (o.length > 1) arms.push(o);
      }
    }
    const la = [...ids].map(id => Map.nodes[id][0]), lo = [...ids].map(id => Map.nodes[id][1]);
    const d = Math.max((Math.max(...la) - Math.min(...la)) * 110540, (Math.max(...lo) - Math.min(...lo)) * 111320 * Math.cos(rad(lat)));   // de lado a lado, en metros
    return { d, ring: [...set].map(w => w.n.map(id => Map.nodes[id])), arms };
  }
  // Calle por la que voy: el tramo más cercano que lleva mi dirección
  function mapWhere(g) {
    if (g.heading == null || !Map.ways.length) return null;
    let best = null;
    for (const w of Map.ways) for (let i = 0; i + 1 < w.n.length; i++) {
      const a = Map.nodes[w.n[i]], b = Map.nodes[w.n[i + 1]];
      const d = segDist(g.lat, g.lon, a, b); if (d > 30) continue;
      const br = bearing(a[0], a[1], b[0], b[1]);
      const fwd = Math.abs(angDiff(g.heading, br)) < 40, back = Math.abs(angDiff(g.heading, br + 180)) < 40;
      if (!fwd && !back) continue;
      if ((fwd && w.one === -1) || (back && w.one === 1)) continue;
      if (!best || d < best.d) best = { w, i, d, dir: fwd ? 1 : -1 };
    }
    return best;
  }
  // Para el nombre de la calle y el escenario: con rumbo, el tramo que lleva tu dirección; sin rumbo
  // (parado o muy despacio), el más cercano si está muy pegado.
  // v84: cómo de urbano es el sitio según el mapa guardado: metros de calles de barrio a menos de 300 m y cuántas calles
  // con nombre hay a poco más de 1 km. Funciona sin conexión.
  const URB = /^(residential|living_street)$/;
  function aroundAt(lat, lon) {
    if (!Map.ways.length) return null;
    const kx = 111320 * Math.cos(rad(lat)), names = new Set(); let res = 0;
    for (const w of Map.ways) {
      const u = URB.test(w.hw); if (!u && w.hw !== 'tertiary') continue;
      let min = 1e9, p = null;
      for (const id of w.n) {
        const n = Map.nodes[id], q = [(n[1] - lon) * kx, (n[0] - lat) * 110540]; min = Math.min(min, Math.hypot(q[0], q[1]));
        if (u && p) { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), k = Math.max(1, Math.round(L / 20)); for (let i = 0; i < k; i++) { const f = (i + 0.5) / k; if (Math.hypot(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f) < 300) res += L / k; } }
        p = q;
      }
      const nm = w.t && w.t.name; if (nm && min < 1100) names.add(nm);
    }
    return { res, names: names.size };
  }
  function streetAt(g) {
    if (!Map.ways.length) return null;
    let w = g.heading != null && (g.speed == null || g.speed >= 4) ? mapWhere(g) : null;
    if (!w) {
      let best = null;
      for (const x of Map.ways) for (let i = 0; i + 1 < x.n.length; i++) {
        const d = segDist(g.lat, g.lon, Map.nodes[x.n[i]], Map.nodes[x.n[i + 1]]);
        if (d < 14 && (!best || d < best.d)) best = { w: x, i, d };
      }
      w = best;
    }
    if (!w || w.d > 25) return null;
    const a = Map.nodes[w.w.n[w.i]], b = Map.nodes[w.w.n[w.i + 1]], br = a && b ? bearing(a[0], a[1], b[0], b[1]) : null;
    return { name: w.w.name, hw: w.w.hw, ro: w.w.ro, tags: w.w.t || {}, d: w.d, bear: br == null ? null : w.dir === -1 ? (br + 180) % 360 : br };
  }
  // Puntos del mapa a los que se llega siguiendo tu vía hasta maxD metros. Una rotonda que pasa por encima o por debajo de
  // la autovía está cerca, pero no se llega a ella: no cuenta.
  function alcanza(m, g, maxD) {
    const D = {}, Q = [], va = (id, d) => { if (d <= maxD && !(D[id] <= d)) { D[id] = d; Q.push(id); } };
    const id0 = m.w.n[m.dir === 1 ? m.i + 1 : m.i], p0 = Map.nodes[id0]; va(id0, distM(g.lat, g.lon, p0[0], p0[1])); if (m.w.ro) va(m.w.n[m.i], 0);
    while (Q.length) { const id = Q.shift(), a = Map.nodes[id], d = D[id];
      for (const [w, i] of Map.adj[id] || []) for (const s of [1, -1]) { if (w.one === -s || (id === id0 && w === m.w && s !== m.dir)) continue; const q = w.n[i + s], b = Map.nodes[q]; if (b) va(q, d + distM(a[0], a[1], b[0], b[1])); } }
    return D;
  }
  // v40: lo que tienes delante en el mapa (pasos, semáforos, rotondas) a menos de maxD metros, en tu dirección
  function pointsAhead(g, maxD = 90) {
    if (g.heading == null || !Map.nodes) return [];
    const here = mapWhere(g), llega = here && here.d < 20 ? alcanza(here, g, maxD * 1.4 + 20) : null;
    const out = [], cone = (lat, lon) => { const d = distM(g.lat, g.lon, lat, lon); if (d > maxD || d < 4) return null;
      const off = Math.abs(angDiff(g.heading, bearing(g.lat, g.lon, lat, lon))); return off < 28 && d * Math.sin(rad(off)) < 14 ? d : null; };
    // los pasos y semáforos no siempre están pegados a la calle: solo yendo deprisa se exige que sean de la tuya
    for (const p of Map.pts || []) { const d = cone(p.lat, p.lon); if (d != null && !(llega && (p.k === 'rotonda' || g.speed > 60) && llega[p.id] == null)) out.push({ id: p.id, k: p.k, d }); }
    let ro = null;
    for (const w of Map.ways || []) if (w.ro) for (const id of w.n) { if (llega && llega[id] == null) continue; const n = Map.nodes[id]; const d = n && cone(n[0], n[1]); if (d != null && (!ro || d < ro.d)) ro = { id: 'ro' + w.id, k: 'rotonda', d, way: true, lat: n[0], lon: n[1] }; }
    if (ro) out.push(ro);
    // v42: cruces (un nudo donde se juntan dos calles o más), para anticipar frenadas
    const mine = here && here.w;
    let cr = null;
    if (mine) for (const id of mine.n) { const ws = Map.adj[id]; if (!ws || new Set(ws.map(x => x[0].id)).size < 2) continue;
      const n = Map.nodes[id]; const d = n && cone(n[0], n[1]); if (d != null && d > 8 && (!cr || d < cr.d)) cr = { id: 'x' + id, k: 'cruce', d }; }
    if (cr) out.push(cr);
    return out.sort((a, b) => a.d - b.d);
  }
  function lotAt(lat, lon) {
    for (const L of Map.lots || []) {
      let inside = false; const g = L.g;
      for (let i = 0, k = g.length - 1; i < g.length; k = i++) {
        const a = g[i], b = g[k];
        if ((a[0] > lat) !== (b[0] > lat) && lon < (b[1] - a[1]) * (lat - a[0]) / (b[0] - a[0]) + a[1]) inside = !inside;
      }
      if (inside) return L.tags;
    }
    return null;
  }
  function segDist(la, lo, a, b) {
    const k = Math.cos(rad(la)) * 111320, m = 110540;
    const px = (lo - a[1]) * k, py = (la - a[0]) * m, bx = (b[1] - a[1]) * k, by = (b[0] - a[0]) * m;
    const L = bx * bx + by * by, t = L ? Math.max(0, Math.min(1, (px * bx + py * by) / L)) : 0;
    return Math.hypot(px - t * bx, py - t * by);
  }
  // El próximo cruce por delante y a qué lados se puede salir de él
  // Límite de velocidad (OpenStreetMap). Si la vía no lo tiene puesto, solo se supone en autopista/autovía.
  function speedOf(v, hw) {
    if (v) {
      const z = { 'ES:urban': 50, 'ES:rural': 90, 'ES:motorway': 120, 'ES:trunk': 100, 'ES:living_street': 20, 'ES:zone30': 30, 'ES:zone20': 20 }[v];
      if (z) return z;
      const m = String(v).match(/^(\d+)\s*(mph)?/); if (m) return Math.round(+m[1] * (m[2] ? 1.609 : 1));
      return null;
    }
    return hw === 'motorway' ? 120 : null;
  }
  function mapAhead(g) {
    const here = mapWhere(g); Map.here = here && here.d < 20 ? here : null; if (!here) return null;
    let { w, dir } = here, i = dir === 1 ? here.i + 1 : here.i, prev = dir === 1 ? here.i : here.i + 1;
    let dist = distM(g.lat, g.lon, Map.nodes[w.n[i]][0], Map.nodes[w.n[i]][1]);
    const out = { onRo: w.ro, motorway: /^(motorway|trunk)$/.test(w.hw), hw: w.hw };
    for (let guard = 0; guard < 40 && dist < 220; guard++) {
      const id = w.n[i], at = Map.nodes[id], from = Map.nodes[w.n[prev]];
      const hin = bearing(from[0], from[1], at[0], at[1]);
      const branches = [];
      for (const [w2, j] of Map.adj[id] || []) for (const k of [j - 1, j + 1]) {
        if (k < 0 || k >= w2.n.length) continue;
        if (w2 === w && k === prev) continue;
        if ((w2.one === 1 && k < j) || (w2.one === -1 && k > j)) continue;   // contramano
        const to = Map.nodes[w2.n[k]], rel = angDiff(bearing(at[0], at[1], to[0], to[1]), hin);
        branches.push({ rel, ro: w2.ro, link: /_link$/.test(w2.hw) && !/_link$/.test(w.hw), w: w2, j, k });
      }
      if (branches.length >= 2) {
        const sides = { left: false, right: false, ro: false, link: null };
        for (const b of branches) {
          if (b.ro && !w.ro) sides.ro = true;
          if (b.rel < -25) sides.left = true; else if (b.rel > 25) sides.right = true;
          if (b.link) sides.link = b.rel < 0 ? 'left' : 'right';
        }
        return Object.assign(out, sides, { dist, lat: at[0], lon: at[1] });
      }
      if (!branches.length) break;                     // fin de la calle
      // la calle sigue (a veces con otro nombre o en otro tramo): se continúa por ella
      const b = branches[0]; w = b.w; prev = b.j; i = b.k; dir = b.k > b.j ? 1 : -1;
      const nx = Map.nodes[w.n[i]]; dist += distM(at[0], at[1], nx[0], nx[1]);
    }
    return out;
  }
  function mapSide(a) {
    if (!a || a.dist == null || a.dist > 160) return null;
    if (a.motorway) return a.link ? { side: a.link } : null;     // en autovía el intermitente suele ser cambio de carril
    if (a.ro) return null;                                          // rotonda delante: se decide dentro
    if (a.left && !a.right) return { side: 'left' };
    if (a.right && !a.left) return { side: 'right' };
    return null;
  }

  // ============================================================ Tus costumbres (datos privados)
  // Cada sitio (~40 m) y dirección de llegada guarda cuántas veces giras a cada lado y si pones el intermitente.
  const cellKey = (lat, lon, head) => `${Math.round(lat / 0.00036)}_${Math.round(lon / 0.00048)}_${Math.round(((head || 0) + 360) % 360 / 45) % 8}`;
  const turns = () => { const s = store(); return s ? s.turns() : []; };
  function habitAt(lat, lon, head) {
    const L = turns(); if (!L.length) return null;
    const base = cellKey(lat, lon, head).split('_');
    let best = null;
    // mira la celda y las de alrededor (por si el GPS baila)
    for (const r of L) {
      if (r.h !== +base[2]) continue;
      const [a, b] = r.k.split('_').map(Number);
      if (Math.abs(a - base[0]) > 1 || Math.abs(b - base[1]) > 1) continue;
      if (!best || r.n > best.n) best = r;
    }
    return best;
  }
  function habitAhead(g) {
    if (g.heading == null) return null;
    // mira 30, 60 y 90 m por delante
    for (const d of [30, 60, 90]) {
      const la = g.lat + d * Math.cos(rad(g.heading)) / 110540, lo = g.lon + d * Math.sin(rad(g.heading)) / (111320 * Math.cos(rad(g.lat)));
      const h = habitAt(la, lo, g.heading);
      if (h && h.n >= 2) {
        const side = h.L >= h.R ? 'left' : 'right', share = Math.max(h.L, h.R) / h.n;
        if (h.ro) return { ro: true, h };
        if (share >= 0.7) return { side, share, h, dist: d };
      }
    }
    return null;
  }
  function learn(ev) {
    const s = store(); if (!s) return;
    const L = s.turns(), k = cellKey(ev.lat, ev.lon, ev.hin);
    let r = L.find(x => x.k === k);
    if (!r) { r = { id: 't' + k, k, lat: +ev.lat.toFixed(4), lon: +ev.lon.toFixed(4), h: +k.split('_')[2], n: 0, L: 0, R: 0, sig: 0, lead: 0 }; L.push(r); }
    r.n++; r[ev.side === 'left' ? 'L' : 'R']++; if (ev.heard) r.hn = (r.hn || 0) + 1;
    if (ev.ro) { r.ro = 1; r.exits = r.exits || {}; r.exits[ev.exit || '?'] = (r.exits[ev.exit || '?'] || 0) + 1; r.roL = (r.roL || 0) + (ev.roL ? 1 : 0); }
    if (ev.signaled) { r.sig++; r.lead = Math.round(((r.lead || 0) * (r.sig - 1) + ev.lead) / r.sig * 10) / 10; }
    r.last = NOW();
    const st = s.car();
    st.turnStats = st.turnStats || { n: 0, hn: 0, sig: 0, lead: 0, ro: 0, roHeard: 0, roRight: 0, roLeft: 0 };
    const T = st.turnStats; T.n++; if (ev.heard) T.hn = (T.hn || 0) + 1;
    if (ev.signaled) { T.sig++; T.lead = Math.round(((T.lead || 0) * (T.sig - 1) + ev.lead) / T.sig * 10) / 10; }
    if (ev.ro) { T.ro++; if (ev.heard) { T.roHeard = (T.roHeard || 0) + 1; if (ev.roRight) T.roRight++; if (ev.roL) T.roLeft++; } }
    // los 400 sitios más recientes
    if (L.length > 400) { L.sort((a, b) => (b.last || 0) - (a.last || 0)); L.length = 400; }
    s.save();
  }

  // ============================================================ Seguimiento de giros (para aprender y para el lado)
  const G = { hist: [], last: null };
  const Blink = { on: false, t0: 0, side: null, src: '', why: '', yaw0: 0, head0: null, pred: false, ro: null };
  const blinking = () => Blink.on;
  function blinkStart(src) {
    try { const tr = window.VoyagerApp && VoyagerApp.trip(); if (tr && src === 'sonido') tr.blinkN = (tr.blinkN || 0) + 1; } catch {}
    Blink.on = true; Blink.t0 = NOW(); Blink.src = src; Blink.side = null; Blink.why = ''; Blink.hazard = false;
    Blink.yaw0 = Gyro.yaw; Blink.head0 = G.last && G.last.heading;
    Blink.atLat = G.last && G.last.lat; Blink.atLon = G.last && G.last.lon;
    Blink.ro = RO.in ? { phase: RO.turned } : null;
  }
  function blinkEnd() {
    if (!Blink.on) return;
    G.recentBlink = { t0: Blink.t0, t1: NOW(), side: Blink.side, src: Blink.src, ro: Blink.ro, hazard: Blink.hazard };
    Blink.on = false; Blink.side = null; Blink.hazard = false;
  }

  // Rotondas: dentro, el coche siempre gira a la izquierda, así que el giro NO dice el lado.
  // Regla en España: intermitente derecho para salir; izquierdo al entrar si no sales por la primera.
  const RO = { in: false, t0: 0, turned: 0, head0: null, lastHead: null };
  function roundaboutTick(g, ahead) {
    const step = Route.r && Route.r.steps && Route.r.steps[Route.r.i];
    const onRo = (ahead && ahead.onRo) || (step && /^(roundabout|rotary)/.test(step.type) && distM(g.lat, g.lon, step.lat, step.lon) < 35);
    if (!RO.in && onRo && g.heading != null) {
      // rumbo de llegada = el de antes de empezar a girar para entrar
      const before = G.hist.find(p => g.t - p.t <= 8000);
      RO.in = true; RO.t0 = NOW(); RO.head0 = before ? before.h : g.heading; RO.lastHead = g.heading;
      RO.turned = angDiff(g.heading, RO.head0); RO.sig = { L: false, R: false }; RO.lat = g.lat; RO.lon = g.lon;
    }
    if (RO.in && g.heading != null) {
      RO.turned += angDiff(g.heading, RO.lastHead); RO.lastHead = g.heading;
      if (Blink.on && Blink.side) RO.sig[Blink.side === 'left' ? 'L' : 'R'] = true;
      if (!onRo && NOW() - RO.t0 > 3000) {
        // salida por lo que ha girado en total: +90° (derecha) = 1.ª, 0° = 2.ª, -90° = 3.ª, -180° = 4.ª
        const exit = Math.max(1, Math.min(6, Math.round(1 + (90 - RO.turned) / 90)));
        const rb = G.recentBlink && NOW() - G.recentBlink.t1 < 8000 && G.recentBlink.src === 'sonido' && !G.recentBlink.hazard;
        const heard = Ear.on;
        learn({ lat: RO.lat, lon: RO.lon, hin: RO.head0, side: exit === 1 ? 'right' : 'left', ro: true, exit, heard,
          roL: heard && RO.sig.L, roRight: heard && (RO.sig.R || (rb && G.recentBlink.side === 'right')), signaled: heard && (RO.sig.L || RO.sig.R || !!rb), lead: 0 });
        RO.in = false;
      }
    }
  }
  // Giro normal terminado (más de 50° en pocos segundos, fuera de rotondas)
  function turnTick(g) {
    if (g.heading == null || g.speed == null || g.speed < 6) return;
    G.hist.push({ t: g.t, h: g.heading, lat: g.lat, lon: g.lon, cy: Gyro.calYaw || 0 });
    while (G.hist.length && g.t - G.hist[0].t > 20000) G.hist.shift();
    if (!G.hist.length || RO.in) return;
    // rumbo estable de hace un rato = rumbo de llegada
    const old = G.hist.find(p => g.t - p.t <= 14000) || G.hist[0];
    const ch = angDiff(g.heading, old.h);
    if (Math.abs(ch) > 55 && (!G.turnT || g.t - G.turnT > 15000)) {
      // ¿estable ahora? (los dos últimos puntos con rumbo parecido)
      const p = G.hist[G.hist.length - 2];
      if (p && Math.abs(angDiff(g.heading, p.h)) < 12) {
        G.turnT = g.t;
        const side = ch < 0 ? 'left' : 'right';
        const mid = G.hist.reduce((best, q) => Math.abs(Math.abs(angDiff(q.h, old.h)) - Math.abs(ch) / 2) < Math.abs(Math.abs(angDiff(best.h, old.h)) - Math.abs(ch) / 2) ? q : best, old);
        const rb = Blink.on ? { t0: Blink.t0 } : (G.recentBlink && g.t - G.recentBlink.t1 < 12000 ? G.recentBlink : null);
        const heard = Ear.on;     // solo se sabe si lo puso cuando el micrófono escucha
        const sig = !!(rb && rb.src === 'sonido' && !rb.hazard);
        learn({ lat: mid.lat, lon: mid.lon, hin: old.h, side, heard: heard || sig, signaled: sig, lead: sig ? Math.max(0, (mid.t - rb.t0) / 1000) : 0 });
        // calibrar el giroscopio con este giro claro
        const dy = (Gyro.calYaw || 0) - old.cy;
        if (gyroLive() && Math.abs(dy) > 25) {
          const s = store(); if (s) { const c = s.car(), want = Math.sign(ch) * Math.sign(dy); if (want && c.gyroSign !== want) { c.gyroSign = want; s.save(); } }
        }
      }
    }
  }

  // ============================================================ Decidir el lado
  let lastGps = null, info = { next: null, ahead: null, habit: null };
  function decideSide() {
    if (Blink.on && RO.in && Blink.side === 'left' && !Blink.hazard) {
      const s = info.next, rs = routeSide(s);
      const target = rs && rs.ro && rs.exit ? 90 - (rs.exit - 1) * 90 : null;
      if ((Blink.gapT && Blink.gapT > Blink.t0 + 800 && NOW() - Blink.gapT < 3000) || (s && /^exit/.test(s.type) && s.dist < 40)
        || (target != null && RO.turned - target < 40)) { Blink.side = 'right'; Blink.why = 'rotonda'; return; }
    }
    if (!Blink.on || Blink.side || Blink.hazard) return;
    const g = lastGps, el = (NOW() - Blink.t0) / 1000;
    const s = info.next, rs = routeSide(s), h = info.habit, ah = info.ahead;
    if (RO.in) {
      // Dentro de la rotonda el coche siempre gira a la izquierda: el giro no sirve.
      // Regla (Jesús, 2/12/2026): dentro de la rotonda el intermitente es para SALIR, a la derecha.
      // Solo si lo pusiste antes de entrar (o nada más entrar) puede ser el izquierdo de «no salgo por la primera».
      if (rs && rs.ro && /^exit/.test(s.type)) return setSide('right', 'rotonda');
      const atEntry = Blink.t0 < RO.t0 + 1500;
      if (atEntry) {
        if (rs && rs.ro && rs.exit) return setSide(rs.exit > 1 ? 'left' : 'right', 'rotonda');
        if (h && h.ro && h.h.hn >= 2) return setSide((h.h.roL || 0) / h.h.hn > 0.5 ? 'left' : 'right', 'rotonda');
        if (Blink.gapT && Blink.gapT > Blink.t0 + 800) return setSide('right', 'rotonda');   // cambiaste la palanca dentro: es para salir
        return;
      }
      if (el > 0.4) return setSide('right', 'rotonda');   // puesto ya dentro: es para salir
      return;
    }
    // Llegando a una rotonda: el giro de entrada es a la derecha aunque vayas a la 3.ª, así que tampoco sirve
    const roAhead = (ah && ah.ro && ah.dist < 70) || (rs && rs.ro && s.dist < 70);
    if (roAhead) {
      if (rs && rs.ro && rs.exit) return setSide(rs.exit > 1 ? 'left' : 'right', 'rotonda');
      if (h && h.ro && h.h.hn >= 2) return setSide((h.h.roL || 0) / h.h.hn > 0.5 ? 'left' : 'right', 'rotonda');
      return;
    }
    // 1) la ruta, si el giro está ya encima
    if (rs && s.dist < 80) return setSide(rs.side, 'ruta');
    // 2) el mapa: el cruce que viene solo deja girar a un lado
    const ms = mapSide(ah); if (ms && ah.dist < 70) return setSide(ms.side, 'mapa');
    // 3) el coche ya se mueve hacia un lado (giroscopio o GPS): sirve también para cambios de carril
    const yaw = Gyro.yaw - Blink.yaw0;
    if (gyroLive() && Math.abs(yaw) > 5) return setSide(yaw < 0 ? 'left' : 'right', 'giro');
    if (g && g.heading != null && Blink.head0 != null && g.speed > 8) {
      const d = angDiff(g.heading, Blink.head0); if (Math.abs(d) > 15) return setSide(d < 0 ? 'left' : 'right', 'giro');
    }
    // 4) más lejos: ruta, mapa y lo que sueles hacer aquí
    if (rs && s.dist < 220) return setSide(rs.side, 'ruta');
    if (ms) return setSide(ms.side, 'mapa');
    if (h && h.side) return setSide(h.side, 'costumbre');
    // si no, siguen los dos hasta que el coche se mueva
  }
  function setSide(side, why) { Blink.side = side; Blink.why = why; }

  // Sin micrófono: el coche pone el intermitente solo cuando la ruta (o tu costumbre) dice que viene un giro
  function predictTick(g) {
    if (Ear.on && Ear.clock != null) return;     // con micrófono manda el sonido
    const s = info.next, rs = routeSide(s), v = g.speed || 0;
    let want = null, why = '';
    const lead = Math.max(45, v / 3.6 * 5);      // ~5 segundos antes
    if (rs && s.dist < lead && !(rs.ro && RO.in && rs.side === 'left')) { want = rs.side; why = rs.ro ? 'rotonda' : 'ruta'; }
    else if (RO.in && s && /exit/.test(s.type) && s.dist < 40) { want = 'right'; why = 'rotonda'; }
    else if (!Route.r && info.habit && info.habit.side && info.habit.share >= 0.8 && info.habit.h.n >= 3 && v < 40 && v > 3 && (info.habit.h.sig || 0) / Math.max(1, info.habit.h.hn || 0) >= 0.5) { want = info.habit.side; why = 'costumbre'; }
    if (want) {
      if (!Blink.on) { blinkStart('previsto'); Blink.pred = true; }
      if (Blink.pred) setSide(want, why);
    } else if (Blink.on && Blink.pred) {
      // se apaga al acabar el giro (rumbo estable) o si ya no toca
      if (NOW() - Blink.t0 > 2500 && Math.abs(Gyro.rate) < 4) { blinkEnd(); Blink.pred = false; }
    }
  }

  window.addEventListener('voyager-gps', e => {
    const g = e.detail; if (!g) return;
    if (G.last && G.last.heading != null && (!g.heading || g.speed < 5)) G.headBefore = G.last.heading;
    lastGps = g; G.last = g;
    gyroStart();
    if (ROUTES && Route.r && !Route.r.steps) routeFetch(g);
    if (Route.r && Route.r.t && NOW() - Route.r.t > 4 * 3600000) { Route.r = null; lsSet('voyager.route', null); }
    // ¿Sigues por la ruta? Si te sales (más de 50 m de la línea), deja de usarla enseguida (ni nombres de
    // calles ni lado del intermitente) y la recalcula desde donde estás, como hace Waze.
    const R = Route.r, dOff = R && R.steps ? (R.line ? offLine(g, R.line) : (info.next ? info.next.dist : 0)) : 0;
    const far = R && R.steps && (R.line ? dOff > 50 + Math.min(40, g.acc || 0) : dOff > 1500);
    if (far) { Route.off++; if (Route.off >= 3 && NOW() - R.got > 15000) { R.steps = null; R.line = null; Route.lastTry = 0; } } else Route.off = 0;
    info.next = Route.off ? null : routeNext(g);
    mapFetch(g);
    info.ahead = mapAhead(g);
    info.habit = habitAhead(g);
    roundaboutTick(g, info.ahead);
    turnTick(g);
    predictTick(g);
  });

  // Bucle corto: apaga el intermitente cuando se calla el tic-tac y decide el lado
  setInterval(() => {
    if (Blink.on && Blink.src === 'sonido' && !earBlinking()) {
      blinkEnd();
      const s = store(); if (s && Ear.newPeriod) { s.car().blinkPeriod = Math.round(Ear.newPeriod * 1000) / 1000; Ear.newPeriod = null; s.save(); }
    }
    if (Blink.on && Blink.src === 'sonido' && Blink.pred) Blink.pred = false;
    hazardCheck();
    decideSide();
  }, 100);
  // Cuatro intermitentes: suena el tic-tac con el coche parado un rato y donde no hay un giro que esperar
  // (ni cruce ni rotonda delante, ni giro de la ruta, ni un sitio donde sueles girar).
  function hazardCheck() {
    const g = lastGps;
    if (g && g.speed != null && g.speed < 3) { if (!G.stopT) G.stopT = NOW(); } else if (g && g.speed != null) G.stopT = 0;
    if (!Blink.on || Blink.hazard || Blink.src !== 'sonido' || !G.stopT) return;
    const still = (NOW() - G.stopT) / 1000, ringing = (NOW() - Blink.t0) / 1000;
    if (still < 8 || ringing < 8) return;
    const ah = info.ahead, nx = info.next;
    const turnHere = RO.in || (ah && ah.dist != null && ah.dist < 40 && (ah.left || ah.right || ah.ro)) || (nx && nx.type !== 'arrive' && nx.dist < 50) || (info.habit && info.habit.dist <= 30);
    // en un cruce esperando para girar es normal estar parado con el intermitente; si lleva más de 1 minuto, también son los cuatro
    if (!turnHere || (ringing > 60 && still > 60)) { Blink.hazard = true; Blink.side = null; Blink.why = 'emergencia'; }
  }

  // Lo que pinta el coche 3D: 0..1 en cada lado, al ritmo de tu intermitente
  function lamps() {
    if (window.__turnTest) { const on = (NOW() % 700) < 380 ? 1 : 0; return { left: window.__turnTest !== 'right' ? on : 0, right: window.__turnTest !== 'left' ? on : 0 }; }
    if (!Blink.on || (!Blink.side && !Blink.hazard)) return { left: 0, right: 0 };   // con dudas, no se enciende nada
    const P = (Ear.period || (store() && store().car().blinkPeriod) || 0.7) * 1000;
    const ph = Blink.src === 'sonido' ? (NOW() - Ear.beatT) % P : (NOW() - Blink.t0) % P;
    const on = ph < P * 0.52 ? 1 : 0;
    if (Blink.hazard) return { left: on, right: on };
    return { left: Blink.side === 'left' ? on : 0, right: Blink.side === 'right' ? on : 0 };
  }
  // Texto corto para el salpicadero
  const WHY = { giro: 'por el giro', ruta: 'por la ruta', mapa: 'por el mapa', costumbre: 'por costumbre', rotonda: 'rotonda' };
  function label() {
    const parts = [];
    if (Blink.on && Blink.hazard) parts.push('⚠ cuatro intermitentes');
    else if (Blink.on && Blink.side) parts.push((Blink.side === 'left' ? '⬅ ' : '➡ ') + (WHY[Blink.why] || ''));
    else if (Blink.on) parts.push('🎧 intermitente: ¿lado?');
    if (info.next) parts.push(routeLabel(info.next));
    else if (RO.in) parts.push('⟲ rotonda');
    return parts.join(' · ');
  }
  function stats() {
    const s = store(); if (!s) return null;
    const T = s.car().turnStats, L = s.turns();
    return { T, places: L.length, often: L.filter(r => r.n >= 3).length, period: s.car().blinkPeriod || null };
  }

  // Al terminar el recorrido se olvida la ruta: si no, el próximo viaje usaba la de antes (otras calles)
  window.addEventListener('voyager-trip-end', () => { Route.r = null; Route.off = 0; lsSet('voyager.route', null); info.next = null; });
  window.VoyagerTurn = {
    around: aroundAt,
    corridor,
    audio: () => Ear.on && Ear.ctx ? { ctx: Ear.ctx, src: Ear.src } : null,
    limit: () => { const h = Map.here; if (!h) return null; const w = h.w; return (h.dir === 1 ? w.msF : w.msB) || w.ms || null; },
    // v52: velocidad máxima de la calle: la del mapa o, si el mapa no la dice, la que manda la norma en España
    // (desde 2021: 30 en calles de un carril por sentido, 50 con dos o más; 20 en calles de prioridad peatonal;
    // fuera de poblado 90 en carreteras y 120 en autovías). Las supuestas llevan «aprox.».
    limitInfo: () => { const h = Map.here; if (!h) return null; const w = h.w, m = (h.dir === 1 ? w.msF : w.msB) || w.ms;
      if (m && !(w.hw === 'motorway' && !w.t.maxspeed)) return { v: m, guess: false };
      const t = w.t || {}, hw = w.hw, town = !(window.Car3D && window.Car3D.setting && window.Car3D.setting() === 'campo');
      const lanes = +t.lanes || 0, perDir = t.oneway === 'yes' ? lanes : lanes / 2;
      let v = null;
      if (hw === 'living_street') v = 20;
      else if (/^(motorway|trunk)$/.test(hw)) v = town && hw === 'trunk' ? 50 : 120;
      else if (town && /^(residential|unclassified|tertiary|secondary|primary|service)$/.test(hw)) v = perDir >= 2 || (!lanes && /^(primary|secondary)$/.test(hw)) ? 50 : 30;
      else if (!town && /^(primary|secondary|tertiary|unclassified)$/.test(hw)) v = 90;
      return v ? { v, guess: true } : null; },
    fuelNear: (lat, lon, r = 45) => { let best = null; for (const f of Map.fuel || []) { const d = distM(lat, lon, f.lat, f.lon); if (d < r && (!best || d < best.d)) best = Object.assign({ d }, f); } return best; },
    // lado encendido ahora (para el registro de los vídeos de la dashcam)
    active: () => ({ left: !!(Blink.on && (Blink.hazard || Blink.side === 'left')), right: !!(Blink.on && (Blink.hazard || Blink.side === 'right')), hazard: !!(Blink.on && Blink.hazard) }),
    // grados por segundo que gira el coche ahora (null si el giroscopio no está activo)
    habit: (lat, lon, head) => habitAt(lat, lon, head),   // v86: hacia dónde sueles girar aquí
    turnRate: () => gyroLive() ? Gyro.rate : null,
    inRoundabout: () => RO.in, gyroStart, gyroOn: () => gyroLive(),
    // v37: calle en la que estás (nombre, tipo y etiquetas del mapa), aparcamiento en el que estás y si el mapa está cargado
    roundabout: (lat, lon) => roundaboutAt(lat, lon),
    street: g => streetAt(g), ahead: (g, m) => pointsAhead(g, m), lot: (lat, lon) => lotAt(lat, lon), // v43: listo si el mapa cargado cubre donde estás (antes caducaba a los 15 min aunque siguieras en la zona,
    // y entonces la calle se quedaba pegada, como «Hornos Caleros»)
    mapReady: () => !!(Map.gotT && Map.at && (!lastGps || distM(lastGps.lat, lastGps.lon, Map.at.lat, Map.at.lon) < 480)),
    mapBusy: () => Map.busy,
    zone: () => ({ done: Zone.done, todo: Zone.todo, busy: Zone.busy }),
    geocode: q => geocode(q),
    lamps, label, stats, earStart, earStop, earWanted, ear: () => ({ on: Ear.on, err: Ear.err, hearing: earBlinking() }),
    // para pruebas
    _t: { Ear, onsetAt, rhythm, stepsFromOsrm, routeSide, mapLoad, mapAhead, mapSide, cellKey, angDiff, learn, habitAt },
  };
  // Si lo tenías encendido, se vuelve a pedir al tocar la pantalla (el navegador exige un toque)
})();
