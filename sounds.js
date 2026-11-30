// Sonidos de la conducción con el micrófono: volante, embrague, cambio de marcha y freno.
// Es un coche viejo y cada cosa suena. La app aprende cómo suena cada una en TU coche:
//  1) Oye un golpe de sonido corto (algo que sobresale del ruido de fondo).
//  2) Mira qué estaba pasando en ese momento con los otros sensores: girando (giroscopio),
//     cambiando de marcha (vueltas del motor), saliendo desde parado, frenando (GPS).
//  3) Si lo sabe, apunta cómo suena (su «huella») para esa cosa. Con unas cuantas huellas,
//     reconoce el sonido solo, aunque los otros sensores no se enteren, y lo usa como pista.
// Las huellas van a tus datos privados (db.car.soundPrints), nunca al código público.
(() => {
  const $ = s => document.querySelector(s);
  const NOW = () => Date.now();
  const T = () => window.VoyagerTurn;
  const DB = () => window.VoyagerDB;
  const KINDS = { volante: '🔊 volante', embrague: '🔊 embrague', cambio: '🔊 cambio de marcha', freno: '🔊 freno' };
  const NB = 24, BANDS = Array.from({ length: NB + 1 }, (_, i) => 60 * Math.pow(200, i / NB));

  // ---------------------------------------------------------------- Lo que dicen los otros sensores
  const ctx = { rpm: [], gps: null, gpsT: 0, stopT: 0, movedT: 0 };
  window.addEventListener('voyager-obd', e => {
    const d = e.detail; if (!d || d.rpm == null) return;
    ctx.rpm.push({ t: NOW(), rpm: d.rpm }); if (ctx.rpm.length > 40) ctx.rpm.shift();
  });
  window.addEventListener('voyager-gps', e => {
    const g = e.detail; if (!g) return;
    const kmh = g.speed != null ? g.speed : 0;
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
  function context(t) {
    const tr = T() && T().turnRate ? T().turnRate() : null;
    if (tr != null && Math.abs(tr) > 8 && kmhNow() < 30) return 'volante';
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
    if (!$('#dash') || $('#dash').hidden) return;
    const an = analyser(); if (!an) return;
    an.getFloatFrequencyData(A.buf); if (!isFinite(A.buf[5])) return;
    const b = bands();
    if (!A.bg) { A.bg = b.slice(); return; }
    const ex = b.map((x, i) => Math.max(0, x - A.bg[i]));
    const strong = ex.filter(x => x > 6).length, total = ex.reduce((s, x) => s + x, 0);
    const blink = T() && T().ear().hearing;                   // el tic-tac del intermitente no cuenta
    if (A.ev) {
      A.ev.n++; A.ev.sum = A.ev.sum.map((s, i) => s + ex[i]);
      if (A.ev.n >= 6 || strong < 2) { finish(A.ev); A.ev = null; }
    } else if (!blink && strong >= 4 && total > 45) {
      A.ev = { t: NOW(), n: 1, sum: ex.slice() };
    }
    // el fondo se adapta despacio (≈ 3 s) y no se deja arrastrar por los golpes
    const k = A.ev ? 0.005 : 0.03;
    A.bg = A.bg.map((x, i) => x + (b[i] - x) * k);
  }
  function prints() { const d = DB() && DB().db(); if (!d) return null; d.car.soundPrints = d.car.soundPrints || {}; return d.car.soundPrints; }
  function classify(v) {
    const P = prints(); if (!P) return null;
    let best = null, second = 0;
    for (const [k, p] of Object.entries(P)) {
      if (!KINDS[k] || p.n < 8) continue;
      const s = cos(v, p.v);
      if (!best || s > best.s) { second = best ? best.s : second; best = { k, s }; } else second = Math.max(second, s);
    }
    return best && best.s > 0.9 && best.s - second > 0.04 ? best.k : null;
  }
  function learn(k, v) {
    const P = prints(); if (!P) return;
    const p = P[k] || (P[k] = { n: 0, v: v.map(() => 0) });
    const w = 1 / Math.min(p.n + 1, 50);                     // media que sigue aprendiendo poco a poco
    p.v = norm(p.v.map((x, i) => x + (v[i] - x) * w)).map(x => Math.round(x * 1000) / 1000); p.n++;
    if (++A.learned % 10 === 0) DB().save();
  }
  function finish(ev) {
    const v = norm(ev.sum.map(x => x / ev.n));
    const decide = (tries) => {
      const c = context(ev.t);
      if (c === undefined && tries < 4) return setTimeout(() => decide(tries + 1), 1000);   // esperar a las vueltas del motor
      const guess = classify(v);
      if (c) learn(c, v);
      const kind = c || guess;
      if (!kind) return;
      const e = { t: ev.t, k: kind, heard: !c };             // heard = lo ha reconocido solo por el sonido
      A.recent.push(e); A.recent = A.recent.filter(x => NOW() - x.t < 60000);
      window.dispatchEvent(new CustomEvent('voyager-sound', { detail: e }));
      showLabel(kind);
    };
    decide(0);
  }
  let labelT = 0;
  function showLabel(kind) {
    const el = $('#dSound'); if (!el) return;
    el.textContent = KINDS[kind]; el.hidden = false; labelT = NOW();
    setTimeout(() => { if (NOW() - labelT >= 1900) el.hidden = true; }, 2000);
  }
  setInterval(tick, 50);

  window.VoyagerSounds = {
    // cuántos sonidos de estas clases en los últimos ms
    count: (kinds, ms) => A.recent.filter(x => NOW() - x.t < ms && kinds.includes(x.k)).length,
    last: () => A.recent[A.recent.length - 1] || null,
    learnedOf: () => { const P = prints() || {}; const o = {}; for (const k of Object.keys(KINDS)) o[k] = P[k] ? P[k].n : 0; return o; },
    _t: { norm, cos, classify, KINDS },
  };
})();
