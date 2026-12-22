// Sonidos de la conducción con el micrófono: volante, embrague, cambio de marcha, freno y el golpe de la
// rótula delantera derecha (medio suelta; Javi dice que no merece arreglarla: se cuenta para ver si va a más).
// Es un coche viejo y cada cosa suena. La app aprende cómo suena cada una en TU coche:
//  1) Oye un golpe de sonido corto (algo que sobresale del ruido de fondo).
//  2) Mira qué estaba pasando en ese momento con los otros sensores: girando (giroscopio),
//     cambiando de marcha (vueltas del motor), saliendo desde parado, frenando (GPS).
//  3) Si lo sabe, apunta cómo suena (su «huella») para esa cosa. Con unas cuantas huellas,
//     reconoce el sonido solo, aunque los otros sensores no se enteren, y lo usa como pista.
// v83 (Jesús 22/12/2026): volante, embrague, cambio y freno ya no se cuentan ni se preguntan (no servían para decidir
// nada). Se siguen distinguiendo por dentro solo para que no se confundan con el limpiaparabrisas. Se queda el freno de mano.
// Las huellas van a tus datos privados (db.car.soundPrints), nunca al código público.
(() => {
  const $ = s => document.querySelector(s);
  const NOW = () => Date.now();
  const T = () => window.VoyagerTurn;
  const DB = () => window.VoyagerDB;
  const KINDS = { mano: '🅿️ freno de mano', rotula: '🔊 golpe de rótula', volante: '🔊 volante', embrague: '🔊 embrague', cambio: '🔊 cambio de marcha', freno: '🔊 freno' };
  const NB = 24, BANDS = Array.from({ length: NB + 1 }, (_, i) => 60 * Math.pow(200, i / NB));

  // ---------------------------------------------------------------- Lo que dicen los otros sensores
  const ctx = { rpm: [], gps: null, gpsT: 0, stopT: 0, movedT: 0, bumpT: 0, loud: [] };
  window.addEventListener('voyager-bump', e => { ctx.bumpT = NOW(); ctx.bumpPeak = e.detail && e.detail.peak != null ? e.detail.peak : null; });
  window.addEventListener('voyager-obd', e => {
    const d = e.detail; if (!d || d.rpm == null) return;
    ctx.rpm.push({ t: NOW(), rpm: d.rpm }); if (ctx.rpm.length > 40) ctx.rpm.shift();
  });
  window.addEventListener('voyager-gps', e => {
    const g = e.detail; if (!g) return;
    const kmh = g.speed != null ? g.speed : 0;
    // v38: cuánto gira el coche según el rumbo del GPS (por si el giroscopio no está encendido)
    if (g.heading != null && kmh >= 3 && ctx.gps && ctx.gps.heading != null && NOW() - ctx.gpsT < 3000) {
      const dh = ((g.heading - ctx.gps.heading + 540) % 360) - 180, dt = (NOW() - ctx.gpsT) / 1000;
      ctx.headRate = dt > 0.3 ? dh / dt : ctx.headRate; ctx.headRateT = NOW();
    }
    if (kmh < 2) ctx.stopT = NOW(); else if (NOW() - ctx.stopT < 6000 && kmh >= 4) ctx.movedT = NOW();   // sale desde parado
    ctx.gps = g; ctx.gpsT = NOW();
  });
  const kmhNow = () => ctx.gps && NOW() - ctx.gpsT < 5000 && ctx.gps.speed != null ? ctx.gps.speed : 0;
  // ¿Ha cambiado de marcha alrededor de este momento? (antes y después, con las vueltas del motor)
  function gearChangeNear(t) {
    const G = window.VoyagerGear; if (!G) return false;
    const v = kmhNow(); if (v < 8) return false;
    const before = ctx.rpm.filter(x => x.t < t - 300 && x.t > t - 3000), after = ctx.rpm.filter(x => x.t > t + 500 && x.t < t + 3500);
    if (!before.length || !after.length) return null;   // aún no se sabe: mirar más tarde
    const g0 = G.gearOf(v, before[before.length - 1].rpm), g1 = G.gearOf(v, after[after.length - 1].rpm);
    return !!(g0 && g1 && g0 !== g1);
  }
  // Qué está pasando ahora según los otros sensores (null = no se sabe)
  // Golpe fuerte: mucho más fuerte que los golpes normales de este coche y sobre todo en graves (un «clonc»)
  function loudKnock(ev) {
    const L = ctx.loud.slice().sort((a, b) => a - b), med = L.length >= 10 ? L[L.length >> 1] : 60;
    const low = ev.peak.slice(0, 10).reduce((s, x) => s + x, 0), high = ev.peak.slice(14).reduce((s, x) => s + x, 0);
    return ev.total > Math.max(90, med * 2) && low > high;
  }
  function context(t, ev) {
    let tr = T() && T().turnRate ? T().turnRate() : null;
    if (tr == null && NOW() - (ctx.headRateT || 0) < 3000) tr = ctx.headRate;   // sin giroscopio: el rumbo del GPS
    const turning = tr != null && Math.abs(tr) > 8;
    // La rótula. Cualquier bache normal ya da un golpe fuerte y grave en todos los coches, así que un
    // golpe en un bache NO es la rótula. Solo cuenta: un «clonc» fuerte al girar sin bache, o uno
    // fuerte en un bache pequeño (el bache casi no se nota en el iPhone pero suena mucho).
    if (ev && loudKnock(ev)) {
      const bump = Math.abs(NOW() - ctx.bumpT) < 1500;
      if (!bump && turning) {
        // 6/12/2026: los 5 «golpes» de la semana fueron al girar en cruces a 17-36 km/h, justo cuando se pisa el
        // embrague o se cambia de marcha, y la huella aprendida se parece un 97 % a la del embrague. Si a la vez
        // hay cambio de marcha o embrague, es el pedal o la caja, no la rótula.
        const gc = gearChangeNear(t);
        if (gc === null) return undefined;
        const pedal = gc || Math.abs(NOW() - ctx.movedT) < 3000 || A.recent.some(x => (x.k === 'embrague' || x.k === 'cambio') && Math.abs(ev.t - x.t) < 2500);
        return pedal ? 'pedal' : 'rotula';
      }
      if (bump && ctx.bumpPeak != null && ctx.bumpPeak < 3) return 'rotula';
      if (bump) return 'bache';                                // el golpe del propio bache: ni se aprende ni se cuenta
    }
    if (turning && kmhNow() < 30) return 'volante';
    const gc = gearChangeNear(t);
    if (gc === null) return undefined;                        // esperar a ver las vueltas de después
    if (gc) return 'cambio';
    if (Math.abs(NOW() - ctx.movedT) < 3000) return 'embrague';
    if (window.Car3D && window.Car3D.brakeOn && window.Car3D.brakeOn() && kmhNow() > 3) return 'freno';
    return null;
  }

  // ---------------------------------------------------------------- Oído
  const A = { ctx: null, an: null, buf: null, bg: null, ev: null, recent: [], learned: 0 };
  function analyser() {
    const au = T() && T().audio(); if (!au) { A.an = null; return null; }
    if (A.ctx !== au.ctx || !A.an) {
      A.ctx = au.ctx; A.an = au.ctx.createAnalyser(); A.an.fftSize = 2048; A.an.smoothingTimeConstant = 0;
      au.src.connect(A.an); A.buf = new Float32Array(A.an.frequencyBinCount); A.bg = null;
    }
    return A.an;
  }
  function bands() {
    const hz = A.ctx.sampleRate / 2 / A.buf.length, out = new Array(NB);
    for (let b = 0; b < NB; b++) {
      const i0 = Math.max(1, Math.floor(BANDS[b] / hz)), i1 = Math.max(i0 + 1, Math.ceil(BANDS[b + 1] / hz));
      let p = 0; for (let i = i0; i < i1 && i < A.buf.length; i++) p += Math.pow(10, A.buf[i] / 10);
      out[b] = 10 * Math.log10(p / (i1 - i0) + 1e-12);
    }
    return out;
  }
  // Huella: cuánto sobresale cada banda del fondo, normalizada (así da igual lo fuerte que suene)
  function norm(v) { const n = Math.hypot(...v) || 1; return v.map(x => x / n); }
  const cos = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

  function tick() {
    if (!$('#dash') || $('#dash').hidden) { A.warm = 0; return; }
    const an = analyser(); if (!an) { A.warm = 0; return; }
    if (!A.warm) A.warm = NOW();
    an.getFloatFrequencyData(A.buf); if (!isFinite(A.buf[5])) return;
    const b = bands();
    if (!A.bg) { A.bg = b.slice(); return; }
    // v38: los primeros 8 s (y otros 8 s tras un cambio fuerte de fondo: aire acondicionado, ventilador,
    // radio) solo se aprende el ruido de fondo, deprisa, sin contar nada
    if (NOW() - A.warm < 8000) { A.ev = null; A.bg = A.bg.map((x, i) => x + (b[i] - x) * 0.15); return; }
    const ex = b.map((x, i) => Math.max(0, x - A.bg[i]));
    const strong = ex.filter(x => x > 6).length, total = ex.reduce((s, x) => s + x, 0);
    const blink = T() && T().ear().hearing;                   // el tic-tac del intermitente no cuenta
    if (A.ev) {
      A.ev.n++; A.ev.sum = A.ev.sum.map((s, i) => s + ex[i]); A.ev.peak = A.ev.peak.map((x, i) => Math.max(x, ex[i])); A.ev.total = Math.max(A.ev.total, total);
      if (A.ev.n >= 6 && strong >= 4) { A.ev = null; A.bg = b.slice(); A.warm = NOW(); }   // no se acaba: ha cambiado el fondo (aire, ventilador)
      else if (A.ev.n >= 6 || strong < 2) { finish(A.ev); A.ev = null; }
    } else if (!blink && strong >= 4 && total > 45) {
      A.ev = { t: NOW(), n: 1, sum: ex.slice(), peak: ex.slice(), total };
    }
    // el fondo se adapta despacio (≈ 3 s) y no se deja arrastrar por los golpes
    const k = A.ev ? 0.005 : 0.03;
    A.bg = A.bg.map((x, i) => x + (b[i] - x) * k);
  }
  function prints() {
    const d = DB() && DB().db(); if (!d) return null;
    d.car.soundPrints = d.car.soundPrints || {};
    // v2 (30/11/2026): la huella de la rótula y sus golpes se aprendieron de baches normales: se borran
    // v3 (6/12/2026): la huella de la rótula se aprendió de golpes de pedal al girar: se borra otra vez
    if ((d.car.soundPrintsV || 1) === 2) { delete d.car.soundPrints.rotula; d.car.soundPrintsV = 3; DB().save(); }
    if ((d.car.soundPrintsV || 1) < 2) {
      delete d.car.soundPrints.rotula;
      if (d.car.knocks) d.car.knocks = d.car.knocks.filter(k => k.why !== 'bache');
      d.car.soundPrintsV = 2; DB().save();
    }
    return d.car.soundPrints;
  }
  function classify(v) {
    const P = prints(); if (!P) return null;
    let best = null, second = 0;
    for (const [k, p] of Object.entries(P)) {
      if (!KINDS[k] || k === 'mano' || p.n < 8) continue;   // el freno de mano se reconoce por su ritmo, no por la huella
      const s = cos(v, p.v);
      if (!best || s > best.s) { second = best ? best.s : second; best = { k, s }; } else second = Math.max(second, s);
    }
    const pb = window.VoyagerPredict ? window.VoyagerPredict.boost(best && best.k) : 0;   // v42: si espero ese sonido, un poco más fácil
    return best && best.s > 0.9 + 0.02 * strict(best.k) - pb && best.s - second > 0.04 ? best.k : null;
  }
  // Lo que dijiste al terminar el viaje («demasiados») sube la exigencia de ese sonido (0 a 4)
  function strict(k) { const d = DB() && DB().db(); return Math.min(4, Math.max(0, ((d && d.car.soundStrict) || {})[k] || 0)); }
  function learn(k, v) {
    const P = prints(); if (!P) return;
    const p = P[k] || (P[k] = { n: 0, v: v.map(() => 0) });
    const w = p.guided ? 1 / 50 : 1 / Math.min(p.n + 1, 50);   // lo enseñado a mano pesa más que lo adivinado                     // media que sigue aprendiendo poco a poco
    p.v = norm(p.v.map((x, i) => x + (v[i] - x) * w)).map(x => Math.round(x * 1000) / 1000); p.n++;
    if (++A.learned % 10 === 0) DB().save();
  }
  function finish(ev) {
    const v = norm(ev.sum.map(x => x / ev.n));
    ctx.loud.push(ev.total); if (ctx.loud.length > 60) ctx.loud.shift();
    const decide = (tries) => {
      if (tries === 0 && loudKnock(ev)) return setTimeout(() => decide(1), 1200);   // el bache lo notan los sensores un poco después
      const c = context(ev.t, ev);
      if (c === undefined && tries < 4) return setTimeout(() => decide(tries + 1), 1000);   // esperar a las vueltas del motor
      if (c === 'bache' || c === 'pedal') return;
      const guess = classify(v);
      // Un mismo frenazo o cambio da varios golpes de sonido seguidos: se cuenta (y se aprende) una vez
      const k0 = c || guess, dup = k0 && A.recent.some(x => x.k === k0 && ev.t - x.t < 2500 && ev.t >= x.t);
      if (dup) return;
      if (c) learn(c, v);
      let kind = k0;
      if (kind === 'rotula' && !c && !loudKnock(ev)) kind = null;   // por la huella sola, solo si además es fuerte
      if (!kind) return;
      if (kind === 'rotula') knockLog(ev, !c);
      const e = { t: ev.t, k: kind, heard: !c };             // heard = lo ha reconocido solo por el sonido
      A.recent.push(e); A.recent = A.recent.filter(x => NOW() - x.t < 60000);
      window.dispatchEvent(new CustomEvent('voyager-sound', { detail: e }));
    };
    decide(0);
  }
  // Registro de los golpes de rótula (privado): para ver si van a más con los meses
  function knockLog(ev, heard) {
    const d = DB() && DB().db(); if (!d) return;
    const g = ctx.gps && NOW() - ctx.gpsT < 5000 ? ctx.gps : null;
    const why = Math.abs(NOW() - ctx.bumpT) < 1500 ? 'bache' : heard ? 'oído' : 'volante';
    d.car.knocks = [...(d.car.knocks || []), { t: ev.t, why, loud: Math.round(ev.total), kmh: g ? g.speed : null,
      lat: g ? +g.lat.toFixed(5) : null, lon: g ? +g.lon.toFixed(5) : null }].slice(-1000);
    DB().save();
  }
  // Golpes por semana (las últimas 8), para la pantalla de tendencias o para Javi
  function knocksByWeek() {
    const d = DB() && DB().db(), K = (d && d.car.knocks) || [], W = 7 * 864e5, now = NOW();
    return Array.from({ length: 8 }, (_, i) => K.filter(k => now - k.t >= (7 - i) * W && now - k.t < (8 - i) * W).length);
  }
  let labelT = 0;
  function showLabel(kind) {
    const el = $('#dSound'); if (!el) return;
    el.textContent = KINDS[kind]; el.hidden = false; labelT = NOW();
    setTimeout(() => { if (NOW() - labelT >= 1900) el.hidden = true; }, 2000);
  }
  setInterval(tick, 50);

  // ---------------------------------------------------------------- Freno de mano
  // Al subirlo hace «ra-ca-ca-ca»: chasquidos secos muy seguidos (cada 30–130 ms) durante medio segundo o
  // más, con el coche parado. Se buscan esos chasquidos en la onda del sonido (no en el espectro).
  const HB = { buf: null, lastT: 0, clicks: [], bgE: 0, firedT: 0 };
  function hbTick() {
    if (!$('#dash') || $('#dash').hidden || !A.an || !A.ctx) return;
    if (kmhNow() > 2) { HB.clicks = []; return; }
    if (!A.warm || NOW() - A.warm < 20000) { HB.clicks = []; return; }   // v38: al arrancar (motor, aire, ventilador) daba falsos
    const an = A.an, n = an.fftSize; if (!HB.buf || HB.buf.length !== n) HB.buf = new Float32Array(n);
    an.getFloatTimeDomainData(HB.buf);
    const sr = A.ctx.sampleRate, tEnd = A.ctx.currentTime, tStart = tEnd - n / sr, B = Math.round(sr * 0.002);
    const E = [];
    for (let i = B; i + B <= n; i += B) { let e = 0; for (let j = i; j < i + B; j++) { const d = HB.buf[j] - HB.buf[j - 1]; e += d * d; } E.push(e / B); }
    const sorted = E.slice().sort((a, b) => a - b), med = sorted[sorted.length >> 1] || 0;
    HB.bgE = HB.bgE ? HB.bgE * 0.95 + med * 0.05 : med;
    for (let k = 0; k < E.length; k++) {
      const t = tStart + (k + 1) * B / sr;
      if (t <= HB.lastT) continue;                       // ya mirado en la vuelta anterior
      const last = HB.clicks[HB.clicks.length - 1];
      if (E[k] > (12 + 3 * strict('mano')) * Math.max(HB.bgE, med) && E[k] > 1e-6 && (!last || t - last > 0.025)) HB.clicks.push(t);
    }
    HB.lastT = tEnd;
    HB.clicks = HB.clicks.filter(t => tEnd - t < 1.6);
    const C = HB.clicks; if (C.length < 5) return;
    const gaps = C.slice(1).map((t, i) => t - C[i]).filter(g => g < 0.2), ok = gaps.filter(g => g >= 0.03 && g <= 0.13);
    if (gaps.length < 4 || ok.length < gaps.length * 0.8) return;
    const m = ok.reduce((s, x) => s + x, 0) / ok.length, sd = Math.sqrt(ok.reduce((s, x) => s + (x - m) * (x - m), 0) / ok.length);
    if (sd > m * 0.45 || NOW() - HB.firedT < 8000) return;   // ritmo de carraca: bastante regular
    HB.firedT = NOW(); HB.clicks = [];
    const e = { t: NOW(), k: 'mano', heard: true };
    A.recent.push(e);
    window.dispatchEvent(new CustomEvent('voyager-sound', { detail: e }));
    window.dispatchEvent(new CustomEvent('voyager-handbrake', { detail: { t: NOW() } }));
    showLabel('mano');
  }
  setInterval(hbTick, 30);

  window.VoyagerSounds = {
    // cuántos sonidos de estas clases en los últimos ms
    count: (kinds, ms) => A.recent.filter(x => NOW() - x.t < ms && kinds.includes(x.k)).length,
    last: () => A.recent[A.recent.length - 1] || null,
    knocksByWeek,
    learnedOf: () => { const P = prints() || {}; const o = {}; for (const k of Object.keys(KINDS)) o[k] = P[k] ? P[k].n : 0; return o; },
    _t: { norm, cos, classify, KINDS },
  };
})();
