// Detecciones extra con el micrófono, los sensores y el GPS del iPhone/iPad:
// ruidos del motor, baches y suspensión, límite de velocidad, repostaje, dónde has aparcado y limpiaparabrisas.
// Todo lo que se guarda va a tus datos privados (nunca al código público).
(() => {
  const $ = s => document.querySelector(s);
  const NOW = () => Date.now();
  const DB = () => window.VoyagerDB;
  const db = () => DB() && DB().db();
  const save = () => DB() && DB().save();
  const T = () => window.VoyagerTurn;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const distM = (la1, lo1, la2, lo2) => { const r = Math.PI / 180, x = (lo2 - lo1) * r * Math.cos((la1 + la2) / 2 * r), y = (la2 - la1) * r; return Math.hypot(x, y) * 6371000; };
  const fmtN = (n, d = 0) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d });

  let gps = null, rpm = null, rpmT = 0;
  window.addEventListener('voyager-obd', e => { if (e.detail && e.detail.rpm != null) { rpm = e.detail.rpm; rpmT = NOW(); } });

  // ============================================================ Sonido (comparte el micrófono del intermitente)
  const A = { ctx: null, an: null, buf: null, bins: null, sr: 48000 };
  function analyser() {
    const au = T() && T().audio(); if (!au) { A.an = null; return null; }
    if (A.ctx !== au.ctx || !A.an) {
      A.ctx = au.ctx; A.an = au.ctx.createAnalyser(); A.an.fftSize = 4096; A.an.smoothingTimeConstant = 0;
      au.src.connect(A.an); A.buf = new Float32Array(A.an.frequencyBinCount); A.sr = au.ctx.sampleRate;
    }
    return A.an;
  }
  // 24 bandas de 60 Hz a 12 kHz (como las oye el oído) a partir de un espectro en dB
  const BANDS = Array.from({ length: 25 }, (_, i) => 60 * Math.pow(200, i / 24));
  function bandsOf(spec, sr) {
    const hz = sr / 2 / spec.length, out = [];
    for (let b = 0; b < 24; b++) {
      const i0 = Math.max(1, Math.floor(BANDS[b] / hz)), i1 = Math.max(i0 + 1, Math.ceil(BANDS[b + 1] / hz));
      let p = 0; for (let i = i0; i < i1 && i < spec.length; i++) p += Math.pow(10, spec[i] / 10);
      out.push(10 * Math.log10(p / (i1 - i0) + 1e-12));
    }
    return out;
  }
  // Pitido o chirrido: un tono que sobresale mucho de lo que tiene alrededor
  function tonalPeak(spec, sr, lo = 1500, hi = 10000, need = 15) {
    const hz = sr / 2 / spec.length; let best = null;
    for (let i = Math.floor(lo / hz); i < Math.min(spec.length - 40, hi / hz); i++) {
      if (spec[i] < spec[i - 1] || spec[i] < spec[i + 1]) continue;
      const around = []; for (let k = -40; k <= 40; k++) if (Math.abs(k) > 3) around.push(spec[i + k]);
      around.sort((a, b) => a - b);
      const prom = spec[i] - around[around.length >> 1];
      if (prom > need && (!best || prom > best.p)) best = { f: Math.round(i * hz), p: Math.round(prom) };
    }
    return best;
  }

  // ---------------------------------------------------------------- 1. Ruidos del motor al ralentí
  const N = { frames: [], peaks: [], lastSave: 0, sq: [] };
  function idleNow() {
    const fresh = NOW() - rpmT < 3000 && rpm > 550 && rpm < 1150;
    const still = !gps || gps.speed == null || (gps.speed < 2 && NOW() - gps.t < 10000);
    return fresh && still;
  }
  function noiseTick() {
    const an = analyser(); if (!an) { N.frames = []; return; }
    an.getFloatFrequencyData(A.buf);
    if (!isFinite(A.buf[10])) return;
    // Frenos que pitan: frenando despacio, un tono agudo que dura
    const v = gps && gps.speed;
    if (window.Car3D && window.Car3D.brakeOn && window.Car3D.brakeOn() && v != null && v > 3 && v < 40) {
      const pk = tonalPeak(A.buf, A.sr, 1500, 12000, 18);
      N.sq.push(pk ? pk.f : 0); if (N.sq.length > 6) N.sq.shift();
      const fs = N.sq.filter(Boolean).sort((x, y) => x - y), med = fs[fs.length >> 1];
      const hits = fs.filter(f => Math.abs(f - med) / med < 0.05).length;
      if (hits >= 4 && NOW() - (N.sqT || 0) > 30000) {
        N.sqT = NOW(); const d = db(); if (d) { d.car.brakeSqueal = [...(d.car.brakeSqueal || []), { t: NOW(), f: med }].slice(-30); save(); }
      }
    } else N.sq = [];
    if (T() && T().ear().hearing) return;                 // el tic-tac del intermitente estropea la muestra
    if (!idleNow()) { N.frames = []; N.peaks = []; return; }
    N.frames.push(bandsOf(A.buf, A.sr)); N.peaks.push(tonalPeak(A.buf, A.sr));
    if (N.frames.length < 60) return;                     // 6 segundos
    // la mediana de cada banda: así un golpe suelto (una puerta, una voz) no cuenta
    const med = Array.from({ length: 24 }, (_, b) => { const x = N.frames.map(f => f[b]).sort((p, q) => p - q); return Math.round(x[x.length >> 1] * 10) / 10; });
    const pks = N.peaks.filter(Boolean), pk = pks.length >= N.peaks.length * 0.6 ? pks.sort((a, b) => a.f - b.f)[pks.length >> 1] : null;
    N.frames = []; N.peaks = [];
    if (NOW() - N.lastSave < 10 * 60000) return;          // como mucho una muestra cada 10 minutos
    N.lastSave = NOW();
    const d = db(); if (!d) return;
    d.sounds = d.sounds || [];
    d.sounds.push({ id: 's' + NOW(), t: NOW(), rpm: Math.round(rpm), b: med, pk });
    if (d.sounds.length > 60) d.sounds = d.sounds.slice(-60);
    save(); render();
  }
  // Compara las últimas muestras con cómo sonaba al principio
  function noiseCheck() {
    const S = (db() && db().sounds) || [];
    if (S.length < 5) return { n: S.length, issues: [] };
    const base = S.slice(0, Math.min(5, S.length - 2)), rec = S.slice(-2);
    const avg = L => Array.from({ length: 24 }, (_, b) => L.reduce((s, x) => s + x.b[b], 0) / L.length);
    const B = avg(base), issues = [];
    // se descuenta el cambio general de volumen (radio, ventanilla, sitio del iPhone)
    const shift = r => { const d = r.b.map((x, i) => x - B[i]).sort((p, q) => p - q); return d[12]; };
    const rise = rec.map(r => { const sh = shift(r); return r.b.map((x, i) => x - B[i] - sh); });
    const both = i => rise.every(r => r[i] > 8);
    const hi = []; for (let i = 0; i < 24; i++) if (both(i)) hi.push(i);
    if (hi.some(i => BANDS[i] >= 1000)) issues.push(`Ruido agudo nuevo al ralentí (hacia ${fmtN(BANDS[hi.find(i => BANDS[i] >= 1000)] / 1000, 1)} kHz)`);
    if (hi.some(i => BANDS[i] < 500)) issues.push('Ruido grave o golpeteo nuevo al ralentí');
    const newPk = rec.every(r => r.pk) && !base.some(x => x.pk && Math.abs(x.pk.f - rec[1].pk.f) / rec[1].pk.f < 0.15);
    if (newPk) issues.push(`Chirrido nuevo al ralentí (~${fmtN(rec[1].pk.f)} Hz): puede ser una correa o un rodamiento`);
    const sq = (db().car.brakeSqueal || []), days = new Set(sq.map(x => new Date(x.t).toDateString()));
    if (days.size >= 3) issues.push(`Los frenos pitan al frenar despacio (${sq.length} veces en ${days.size} días)`);
    return { n: S.length, issues };
  }

  // ---------------------------------------------------------------- 2. Baches y suspensión
  const BP = { gUp: null, peak: 0, peakT: 0, lastHit: 0, ratios: [] };
  window.addEventListener('devicemotion', e => {
    const a = e.acceleration, g = e.accelerationIncludingGravity; if (!a || a.x == null || !g || g.x == null) return;
    const gx = g.x - a.x, gy = g.y - a.y, gz = g.z - a.z, n = Math.hypot(gx, gy, gz); if (n < 5) return;
    BP.gUp = BP.gUp ? BP.gUp.map((v, i) => v * 0.98 + [gx, gy, gz][i] / n * 0.02) : [gx / n, gy / n, gz / n];
    const av = Math.abs(a.x * BP.gUp[0] + a.y * BP.gUp[1] + a.z * BP.gUp[2]);
    if (!gps || gps.speed == null || gps.speed < 8 || NOW() - gps.t > 5000 || gps.acc > 25) return;
    const now = NOW();
    if (av > 3.5 && now - BP.lastHit > 700) { if (!BP.peakT) BP.peakT = now; BP.peak = Math.max(BP.peak, av); }
    if (BP.peakT && now - BP.peakT > 300) { bumpHit(BP.peak, gps); BP.lastHit = now; BP.peak = 0; BP.peakT = 0; }
  });
  const bumpKey = (lat, lon) => `${Math.round(lat / 0.00018)}_${Math.round(lon / 0.00024)}`;
  function bumpHit(peak, g) {
    const d = db(); if (!d) return;
    d.bumps = d.bumps || [];
    const k = bumpKey(g.lat, g.lon);
    let c = d.bumps.find(x => x.k === k);
    if (!c) { c = { id: 'b' + k, k, lat: +g.lat.toFixed(5), lon: +g.lon.toFixed(5), n: 0, s: 0, mx: 0, f3: [], first: NOW() }; d.bumps.push(c); }
    const p = Math.round(peak * 10) / 10;
    window.dispatchEvent(new CustomEvent('voyager-bump', { detail: { peak: p } }));   // para apuntar los baches gordos (dashcam)
    c.n++; c.s = Math.round((c.s + p) * 10) / 10; c.mx = Math.max(c.mx, p); c.last = NOW();
    // con las tres primeras pasadas se fija cómo es el bache; después se compara cuánto bota el coche
    if (c.f3.length < 3) c.f3.push(p); else BP.ratios.push(p / (c.f3.reduce((s, x) => s + x, 0) / 3));
    if (d.bumps.length > 600) { d.bumps.sort((a, b) => (b.last || 0) - (a.last || 0)); d.bumps.length = 600; }
    BP.dirty = true;
  }
  function suspClose() {
    const d = db(); if (!d) return;
    if (BP.ratios.length >= 5) {
      const r = BP.ratios.reduce((s, x) => s + x, 0) / BP.ratios.length;
      d.car.susp = [...(d.car.susp || []), { t: NOW(), r: Math.round(r * 100) / 100, n: BP.ratios.length }].slice(-60);
      BP.ratios = [];
    }
    if (BP.dirty) { BP.dirty = false; save(); render(); }
  }
  function suspCheck() {
    const S = (db() && db().car.susp) || [];
    if (S.length < 6) return null;
    const last = S.slice(-5), r = last.reduce((s, x) => s + x.r, 0) / last.length;
    return r > 1.25 ? `El coche bota un ${Math.round((r - 1) * 100)} % más que antes en los mismos baches: revisar amortiguadores` : null;
  }

  // ---------------------------------------------------------------- 3. Límite de velocidad (solo aviso visual)
  // v52 (punto 4 del plan, Jesús 9/12): la señal se ve siempre que se sabe la velocidad máxima (del mapa o de la
  // norma, con borde discontinuo si es supuesta); si te pasas, la velocidad se pone roja y la señal late.
  const LIM = { overT: 0, on: false };
  function limitTick() {
    const el = $('#dLimit'), sp = $('#dSpeed'); if (!el) return;
    const li = T() && T().limitInfo ? T().limitInfo() : (T() && T().limit && T().limit() ? { v: T().limit(), guess: false } : null);
    const lim = li && li.v, v = gps && NOW() - gps.t < 5000 ? gps.speed : null;
    let over = false;
    if (lim && v != null) {
      if (v > lim + 5) { if (!LIM.overT) LIM.overT = NOW(); over = NOW() - LIM.overT > 1500 || LIM.on; }
      else if (LIM.on && v > lim + 2) over = true;       // un poco de margen para que no parpadee
      else LIM.overT = 0;
    } else LIM.overT = 0;
    LIM.on = over;
    el.hidden = !lim; if (lim) { el.textContent = lim; el.title = li.guess ? 'Aprox.: el mapa no la dice, es la de la norma para esta calle' : 'Velocidad máxima del mapa'; }
    el.classList.toggle('guess', !!(li && li.guess)); el.classList.toggle('over', over);
    if (sp) sp.classList.toggle('over', over);
  }

  // ---------------------------------------------------------------- 4. Repostaje
  const FU = { at: null };
  const ASK = 'voyager.fuelAsk';
  function fuelTick(g) {
    if (!T() || !T().fuelNear || !g || g.acc > 40) return;
    const st = T().fuelNear(g.lat, g.lon, 45);
    if (st && (g.speed == null || g.speed < 4)) {
      if (!FU.at || distM(FU.at.lat, FU.at.lon, st.lat, st.lon) > 30) FU.at = { lat: st.lat, lon: st.lon, name: st.name, t0: g.t, t1: g.t };
      else FU.at.t1 = g.t;
    } else if (FU.at) {
      const far = distM(g.lat, g.lon, FU.at.lat, FU.at.lon) > 120;
      if (far) {
        if (FU.at.t1 - FU.at.t0 >= 3 * 60000 || (g.t - FU.at.t0 >= 4 * 60000 && FU.at.t1 - FU.at.t0 >= 60000)) {
          try { localStorage.setItem(ASK, JSON.stringify({ name: FU.at.name, t: FU.at.t1 })); } catch {}
          fuelAsk();
        }
        FU.at = null;
      }
    }
  }
  function fuelAsk() {
    let a = null; try { a = JSON.parse(localStorage.getItem(ASK)); } catch {}
    let box = $('#fuelAsk');
    if (!a || NOW() - a.t > 12 * 3600000) { if (box) box.remove(); return; }
    if (box) return;
    box = document.createElement('div'); box.id = 'fuelAsk'; box.className = 'fuel-ask';
    box.innerHTML = `<b>⛽ ¿Has repostado en ${esc(a.name)}?</b>
      <div class="row"><input id="faL" type="text" inputmode="decimal" placeholder="Litros"><input id="faE" type="text" inputmode="decimal" placeholder="€">
      <button id="faOk" class="primary">Guardar</button><button id="faNo">No</button></div>
      <label class="tiny"><input id="faFull" type="checkbox"> He llenado el depósito</label>`;
    document.body.appendChild(box);
    const close = () => { try { localStorage.removeItem(ASK); } catch {} box.remove(); };
    box.querySelector('#faNo').onclick = close;
    box.querySelector('#faOk').onclick = () => {
      const L = parseFloat(String(box.querySelector('#faL').value).replace(',', '.')), E = parseFloat(String(box.querySelector('#faE').value).replace(',', '.'));
      if (!(L > 0) && !(E > 0)) return;
      const d = db(); if (!d) return;
      const km = DB().km();
      d.log.push({ id: 'l' + NOW(), type: 'repostaje', date: DB().today(), km: km ? Math.round(km) : null, liters: L > 0 ? L : null, cost: E > 0 ? E : null, full: box.querySelector('#faFull').checked,
        station: a.name, notes: 'Apuntado al salir de la gasolinera (km aproximados)' });
      save(); close(); DB().render();
    };
  }

  // ---------------------------------------------------------------- 5. Dónde has aparcado
  // v94 (Jesús 23/12): el sitio bueno es donde el coche se PARÓ, no donde estabas al guardar: si te vas andando con la app
  // abierta, el coche no se mueve contigo. En un garaje sin GPS vale el último punto bueno (q: 1 = «aproximado»).
  const PK = { drove: false, stillT: 0, stop: null, good: null, last: 0, gap: false };
  const motorOn = () => { const V = window.VoyagerApp, o = V && V.obd(); return !!(o && o.ok && o.rpm > 400); };
  const mts = (a, b) => Math.hypot((a.lat - b.lat) * 110540, (a.lon - b.lon) * 111320 * Math.cos(a.lat * Math.PI / 180));
  function parkTick(g) {
    const v = g.speed, on = motorOn(), t = g.t || NOW();
    if (PK.drove && !PK.stop && PK.last && t - PK.last > 5 * 60000) PK.gap = true;   // la app no vio cómo aparcabas
    PK.last = t;
    if (v != null && (v > 20 || (on && v > 5))) { PK.drove = true; PK.gap = false; PK.stop = null; PK.stillT = 0; }
    else if (v != null && v >= 9) { PK.stop = null; PK.stillT = 0; }
    if (!PK.drove) return;
    if (g.acc <= 60) PK.good = g;
    if (v == null || v >= 2) { PK.stillT = 0; return; }
    if (!PK.stillT) PK.stillT = NOW();
    if (g.acc <= 60 && (!PK.stop || on || (mts(PK.stop, g) < 30 && g.acc < PK.stop.acc))) PK.stop = g;
    if (NOW() - PK.stillT > 3 * 60000) parkHere();
  }
  function parkHere() {
    const d = db(); if (!d) return;
    if (!PK.drove && d.car.parked) return;              // andando no se mueve el coche
    let g = PK.stop, q = PK.gap;
    if (!g && gps && NOW() - gps.t < 5 * 60000 && gps.acc <= 60) { if (gps.speed != null && gps.speed > 5) return; g = gps; }
    if (!g && PK.good && NOW() - PK.good.t < 15 * 60000 && !(gps && gps.speed > 5 && NOW() - gps.t < 60000)) { g = PK.good; q = true; }
    if (!g) return;
    setParked({ lat: +g.lat.toFixed(6), lon: +g.lon.toFixed(6), t: g.t || NOW(), acc: Math.round(g.acc), ...(q ? { q: 1 } : {}) });
    Object.assign(PK, { drove: false, stop: null, good: null, gap: false, stillT: 0 });
  }
  function setParked(p) {
    const d = db(), st = $('#dStreet'), name = st && !$('#dash').hidden ? st.textContent.trim() : '';
    if (name && !p.calle) p.calle = name.slice(0, 60);
    d.car.parked = p;
    save(); render(); window.dispatchEvent(new Event('voyager-parked'));
  }
  // Si la app se cerró sola al aparcar, el sitio sale del último recorrido: donde se paró después de la última vez que iba rápido
  function parkFromTrip() {
    const d = db(), T = d && (d.trips || [])[0], P = T && T.pts; if (!P || !P.length) return;
    const v = p => Math.max(p[3] ?? 0, p[4] ?? 0); let i = P.length - 1;
    while (i >= 0 && v(P[i]) < 12) i--;
    if (i < 0) return;
    let k = i; while (k + 1 < P.length && v(P[k]) >= 2 && P[k + 1][2] - P[i][2] < 120000) k++;
    const p = P[k], old = d.car.parked; if (!p || p[0] == null || (old && p[2] < Math.max(old.t, old.at || 0) + 120000)) return;
    setParked({ lat: +p[0].toFixed(6), lon: +p[1].toFixed(6), t: p[2], ...(v(p) >= 2 ? { q: 1 } : {}) });
  }
  window.addEventListener('voyager-trip-end', () => { parkHere(); parkFromTrip(); });
  window.addEventListener('voyager-handbrake', parkHere);   // freno de mano oído con el coche parado: aparcado aquí
  window.addEventListener('voyager-dash-close', () => { parkHere(); suspClose(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && !$('#dash').hidden) { parkHere(); suspClose(); } else fuelAsk(); });

  // ---------------------------------------------------------------- 6. Limpiaparabrisas
  // El ruido del limpia (barrido de ida y vuelta) se repite con un ritmo fijo entre 0,8 y 10 segundos.
  // Ojo: el volante al girar también hace un ruido que se repite (maniobrando, de un lado a otro).
  // Por eso: mientras giras no cuenta, y para encenderlo el ritmo tiene que salir igual varias veces
  // seguidas (más veces si el tiempo dice que no llueve).
  const W = { env: [], turn: [], on: false, period: 0, offT: 0, lastCalc: 0, hits: 0, lastR: 0 };
  function turningNow() {
    const tr = T() && T().turnRate ? T().turnRate() : null;
    if (tr != null && Math.abs(tr) > 6) return true;                 // girando más de 6° por segundo
    return !!(gps && gps.speed != null && gps.speed < 8 && tr == null && NOW() - gps.t < 5000 && W.slowTurn);
  }
  function wiperTick() {
    const an = A.an;
    if (!an) { W.env = []; W.on = false; return; }
    // energía de 300 a 3.000 Hz cada 50 ms
    const hz = A.sr / 2 / A.buf.length; let p = 0;
    for (let i = Math.floor(300 / hz); i < 3000 / hz; i++) p += Math.pow(10, A.buf[i] / 10);
    W.env.push(Math.log10(p + 1e-12)); if (W.env.length > 400) W.env.shift();
    W.turn.push(turningNow() ? 1 : 0); if (W.turn.length > 400) W.turn.shift();
    if (NOW() - W.lastCalc < 2000 || W.env.length < 200) return;
    W.lastCalc = NOW();
    const r = wiperRhythm(W.env, 0.05);
    const blink = T() && T().ear().hearing;
    const turnShare = W.turn.reduce((s, x) => s + x, 0) / W.turn.length;
    const w = window.Car3D && window.Car3D.weather && window.Car3D.weather();
    const wet = !!(w && /lluvia|tormenta|nieve|niebla/.test(w.kind));
    // Con el tiempo seco (sol, nubes) no se encienden por el micro: saltaban con ruidos que se repiten
    // (volante, embrague, la carretera). Solo si el tiempo no se sabe, y entonces con mucha exigencia.
    const dry = !!(w && !w.old && !wet);
    // ruidos del coche reconocidos (sounds.js) en los últimos 20 s: lo que se repite es eso, no el limpia
    const S = window.VoyagerSounds, carNoise = S ? S.count(['volante', 'embrague', 'cambio', 'freno', 'rotula'], 20000) : 0;
    const ok = r && !blink && !dry && carNoise < 2 && (turnShare < 0.2 || (W.on && turnShare < 0.6));
    // mismo ritmo (±20 %) que la vez anterior: una más seguida
    W.hits = ok ? (W.lastR && Math.abs(r - W.lastR) / W.lastR < 0.2 ? W.hits + 1 : 1) : 0; W.lastR = ok ? r : 0;
    if (ok && (W.on || W.hits >= (wet ? 2 : 6))) { W.on = true; W.period = r; W.offT = 0; }
    if (dry && W.on) W.on = false;
    else if (W.on) { if (!W.offT) W.offT = NOW(); if (NOW() - W.offT > Math.max(6000, W.period * 2500)) W.on = false; }
  }
  function wiperRhythm(env, dt) {
    const n = env.length, m = env.reduce((s, x) => s + x, 0) / n;
    const x = env.map(v => v - m), e0 = x.reduce((s, v) => s + v * v, 0); if (e0 <= 0) return null;
    const ac = lag => { let s = 0; for (let i = 0; i + lag < n; i++) s += x[i] * x[i + lag]; return s / e0 * n / (n - lag); };
    const lo = Math.round(0.8 / dt), hi = Math.min(Math.round(10 / dt), n / 2), R = [];
    for (let lag = lo - 1; lag <= hi + 1; lag++) R[lag] = ac(lag);
    let top = 0; for (let lag = lo; lag <= hi; lag++) top = Math.max(top, R[lag]);
    if (top < 0.45) return null;
    // el primer pico fuerte (los múltiplos del ritmo también salen altos)
    let best = null;
    for (let lag = lo; lag <= hi; lag++) if (R[lag] >= R[lag - 1] && R[lag] >= R[lag + 1] && R[lag] >= 0.85 * top) { best = { lag, r: R[lag] }; break; }
    if (!best) return null;
    if (2 * best.lag < n && ac(2 * best.lag) < 0.25) return null;   // tiene que repetirse de verdad
    return best.lag * dt;
  }
  function wipers() {
    if (W.on) return W.period;
    // sin micrófono: si el tiempo dice que llueve, se ponen solos
    const micOn = T() && T().ear().on;
    const w = window.Car3D && window.Car3D.weather && window.Car3D.weather();
    if (!micOn && w && /lluvia|tormenta|nieve/.test(w.kind) && gps && gps.speed > 3) return w.kind === 'tormenta' ? 1.2 : 2.2;
    return 0;
  }

  // ---------------------------------------------------------------- Bucles y GPS
  setInterval(() => { if (!$('#dash').hidden) noiseTick(); }, 100);
  setInterval(() => { if (!$('#dash').hidden && A.an) { A.an.getFloatFrequencyData(A.buf); wiperTick(); } }, 50);
  setInterval(limitTick, 500);
  setInterval(() => { if (BP.dirty || BP.ratios.length >= 20) suspClose(); }, 5 * 60000);
  window.addEventListener('voyager-gps', e => {
    const prev = gps; gps = e.detail; if (!gps) return;
    // sin giroscopio: despacio y cambiando de rumbo = maniobrando con el volante
    W.slowTurn = !!(prev && prev.heading != null && gps.heading != null && Math.abs(((gps.heading - prev.heading) % 360 + 540) % 360 - 180) > 10);
    fuelTick(gps); parkTick(gps);
  });

  // ---------------------------------------------------------------- Panel
  let bumpMap = null;
  function render() {
    const d = db(); if (!d) return;
    const ni = $('#noiseInfo');
    if (ni) {
      const c = noiseCheck();
      ni.innerHTML = c.issues.length ? c.issues.map(x => `<div class="warn">⚠ ${esc(x)}</div>`).join('')
        : c.n < 5 ? `<div>🎧 Ruido del motor: ${c.n} de 5 muestras para saber cómo suena normalmente.</div>` : `<div>🎧 Ruido del motor: suena como siempre (${c.n} muestras).</div>`;
    }
    const bi = $('#bumpInfo');
    if (bi) {
      const B = d.bumps || [], big = B.filter(x => x.n >= 2).length, s = suspCheck();
      bi.innerHTML = (s ? `<div class="warn">⚠ ${esc(s)}</div>` : '') +
        (B.length ? `<div>🕳️ ${B.length} baches apuntados (${big} de ellos los pisas a menudo). <button type="button" id="bumpShow">Ver en el mapa</button></div>` : '<div>🕳️ Aún no hay baches apuntados.</div>');
      const btn = $('#bumpShow'); if (btn) btn.onclick = showBumps;
    }
    // Rótula delantera derecha (sounds.js): golpes por semana, para ver si va a más
    const ki = $('#bumpInfo'), S = window.VoyagerSounds;
    if (ki && S && S.knocksByWeek) {
      const w = S.knocksByWeek(), now4 = w.slice(4).reduce((a, b) => a + b, 0), before4 = w.slice(0, 4).reduce((a, b) => a + b, 0);
      const trend = before4 >= 5 && now4 > before4 * 1.5 ? ' <b>Va a más</b>: díselo a Javi.' : '';
      ki.insertAdjacentHTML('beforeend', `<div>🔩 Golpe de la rótula (rueda delantera derecha): ${w[7]} esta semana, ${now4} en las últimas 4 (${before4} en las 4 anteriores).${trend}</div>`);
    }
  }
  function showBumps() {
    const el = $('#bumpMap'), B = (db() && db().bumps) || []; if (!el || !window.L || !B.length) return;
    el.hidden = false;
    if (!bumpMap) { bumpMap = L.map(el); L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(bumpMap); }
    else bumpMap.eachLayer(l => { if (l instanceof L.CircleMarker) bumpMap.removeLayer(l); });
    const pts = B.map(b => { const avg = b.s / b.n, col = avg > 8 ? '#d93025' : avg > 5.5 ? '#f29900' : '#f6c026';
      L.circleMarker([b.lat, b.lon], { radius: 4 + Math.min(6, b.n), color: col, fillColor: col, fillOpacity: 0.7, weight: 1 })
        .bindPopup(`${b.n} ${b.n === 1 ? 'vez' : 'veces'} · golpe medio ${fmtN(avg, 1)} m/s²`).addTo(bumpMap); return [b.lat, b.lon]; });
    bumpMap.fitBounds(pts, { padding: [20, 20], maxZoom: 16 }); setTimeout(() => bumpMap.invalidateSize(), 50);
  }
  // Para el informe de Javi
  function report() {
    const L = [...noiseCheck().issues]; const s = suspCheck(); if (s) L.push(s);
    return L;
  }

  window.VoyagerExtras = { render, report, wipers, aparca: parkHere, _t: { bandsOf, tonalPeak, wiperRhythm, noiseCheck, suspCheck, bumpHit, fuelTick, parkHere, parkTick, parkFromTrip, PK } };
  parkFromTrip(); render(); fuelAsk();
})();
