// Sonidos de la conducción con el micrófono: volante, embrague, cambio de marcha, freno y el golpe de la
// rótula delantera derecha (medio suelta; Javi dice que no merece arreglarla: se cuenta para ver si va a más).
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
    if ((!$('#dash') || $('#dash').hidden) && !Teach.on) { A.warm = 0; return; }   // fuera del salpicadero solo durante la clase
    const an = analyser(); if (!an) { A.warm = 0; return; }
    if (!A.warm) A.warm = NOW();
    an.getFloatFrequencyData(A.buf); if (!isFinite(A.buf[5])) return;
    const b = bands();
    if (!A.bg) { A.bg = b.slice(); return; }
    // v38: los primeros 8 s (y otros 8 s tras un cambio fuerte de fondo: aire acondicionado, ventilador,
    // radio) solo se aprende el ruido de fondo, deprisa, sin contar nada
    if (!Teach.on && NOW() - A.warm < 8000) { A.ev = null; A.bg = A.bg.map((x, i) => x + (b[i] - x) * 0.15); return; }
    const ex = b.map((x, i) => Math.max(0, x - A.bg[i]));
    const strong = ex.filter(x => x > 6).length, total = ex.reduce((s, x) => s + x, 0);
    const blink = T() && T().ear().hearing;                   // el tic-tac del intermitente no cuenta
    if (A.ev) {
      A.ev.n++; A.ev.sum = A.ev.sum.map((s, i) => s + ex[i]); A.ev.peak = A.ev.peak.map((x, i) => Math.max(x, ex[i])); A.ev.total = Math.max(A.ev.total, total);
      if (A.ev.n >= 6 && strong >= 4 && !Teach.on) { A.ev = null; A.bg = b.slice(); A.warm = NOW(); }   // no se acaba: ha cambiado el fondo (aire, ventilador)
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
    if (Teach.on) { Teach.heard(v, ev); return; }        // en la clase de sonidos no se adivina nada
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
      showLabel(kind);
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

  // ---------------------------------------------------------------- Clase de sonidos (🎙)
  // Con el coche parado y el motor en marcha, la app pide cada acción, la oye 3 veces y se queda con
  // cómo suena de verdad. Esa huella sustituye a la aprendida sola (que puede venir mezclada).
  const LESSONS = [
    { k: 'mano', say: 'Sube y baja el freno de mano' },
    { k: 'embrague', say: 'Pisa el embrague a fondo y suéltalo' },
    { k: 'cambio', say: 'Con el embrague pisado, mete una marcha y vuelve a punto muerto' },
    { k: 'freno', say: 'Pisa el freno con fuerza y suéltalo' },
    { k: 'volante', say: 'Gira el volante hasta el tope y vuelve' },
  ];
  const Teach = { on: false, i: 0, got: [], t0: 0, timer: null, done: [] };
  function speak(t) { try { if (window.speechSynthesis) { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'es-ES'; speechSynthesis.speak(u); } } catch {} }
  function teachBox() {
    let el = $('#soundTeach');
    if (!el) {
      el = document.createElement('div'); el.id = 'soundTeach';
      el.style.cssText = 'position:fixed;left:50%;top:14%;transform:translateX(-50%);z-index:80;background:#16181c;width:min(92vw,520px);box-sizing:border-box;color:#fff;border:1px solid #ffb43a;border-radius:14px;padding:16px 18px;max-width:min(92vw,520px);font-size:20px;line-height:1.35;text-align:center';
      document.body.append(el);
    }
    return el;
  }
  function teachShow(main, sub, buttons) {
    const el = teachBox(); el.replaceChildren();
    const p = document.createElement('div'); p.textContent = main; el.append(p);
    if (sub) { const s2 = document.createElement('div'); s2.style.cssText = 'font-size:15px;opacity:.8;margin-top:6px'; s2.textContent = sub; el.append(s2); }
    const row = document.createElement('div'); row.style.cssText = 'margin-top:12px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap';
    for (const [txt, fn] of buttons) { const b = document.createElement('button'); b.textContent = txt; b.style.cssText = 'font-size:17px;padding:8px 14px;border-radius:10px'; b.onclick = fn; row.append(b); }
    el.append(row); el.hidden = false;
  }
  function teachStep() {
    clearTimeout(Teach.timer);
    if (!Teach.on) return;
    const L = LESSONS[Teach.i];
    if (!L) { teachEnd(); return; }
    Teach.got = []; Teach.t0 = NOW();
    const msg = `${L.say}. Tres veces, despacio.`;
    teachShow(`${Teach.i + 1}/${LESSONS.length} · ${L.say}`, 'Tres veces, con una pausa entre cada una. Te aviso al oír cada una.', [['Saltar', () => { Teach.i++; teachStep(); }], ['Terminar', teachEnd]]);
    speak(msg);
    Teach.timer = setTimeout(() => teachSave(true), 30000);   // si en 30 s no oye las 3, se queda con lo que tenga
  }
  Teach.heard = (v, ev) => {
    if (NOW() - Teach.t0 < 1500 || Teach.got.length >= 3) return;   // lo que suena mientras habla la app no cuenta
    if (Teach.got.length && ev.t - Teach.got[Teach.got.length - 1].t < 900) return;   // el mismo movimiento
    Teach.got.push({ v, t: ev.t });
    const L = LESSONS[Teach.i];
    teachShow(`${Teach.i + 1}/${LESSONS.length} · ${L.say}`, `Oído ${Teach.got.length} de 3.`, [['Saltar', () => { Teach.i++; teachStep(); }], ['Terminar', teachEnd]]);
    if (Teach.got.length >= 3) setTimeout(() => teachSave(false), 600);
  };
  function teachSave(timeout) {
    clearTimeout(Teach.timer);
    const L = LESSONS[Teach.i]; if (!L) return;
    const P = prints();
    if (P && Teach.got.length >= 2) {
      const n = Teach.got.length, v = norm(Teach.got[0].v.map((_, j) => Teach.got.reduce((s2, g) => s2 + g.v[j], 0) / n));
      P[L.k] = { n: 20, v: v.map(x => Math.round(x * 1000) / 1000), guided: Date.now() };
      Teach.done.push(L.k); DB().save();
      speak('Aprendido');
    } else if (timeout) speak('No lo he oído bien. Paso al siguiente');
    Teach.i++; if (Teach.i >= LESSONS.length) teachEnd(); else setTimeout(teachStep, 1200);
  }
  function teachEnd() {
    clearTimeout(Teach.timer); Teach.on = false;
    if (!Teach.earWas && T() && ($('#dash') || {}).hidden !== false) T().earStop();   // el micro se apaga si lo encendió la clase
    const P = prints() || {}, ks = Object.keys(P).filter(k => KINDS[k]);
    // Qué tal se distinguen ahora: el par que más se parece
    let worst = null;
    for (const a of ks) for (const b of ks) if (a < b) { const s2 = cos(P[a].v, P[b].v); if (!worst || s2 > worst.s) worst = { a, b, s: s2 }; }
    const learned = Teach.done.map(k => KINDS[k].replace(/^\S+ /, '')).join(', ');
    teachShow(Teach.done.length ? `Aprendido: ${learned}.` : 'No he aprendido nada nuevo.',
      worst ? `Lo que más se parece entre sí: ${KINDS[worst.a].replace(/^\S+ /, '')} y ${KINDS[worst.b].replace(/^\S+ /, '')} (${Math.round(worst.s * 100)} %).` : '',
      [['Cerrar', () => { $('#soundTeach').hidden = true; }]]);
    Teach.done = [];
  }
  async function teachStart() {
    if (kmhNow() > 3) { alert('Esto se hace con el coche parado y el motor en marcha.'); return; }
    const T0 = T(); if (!T0) return;
    Teach.earWas = T0.ear().on;
    if (!T0.ear().on && !await T0.earStart(false)) { alert((T0.ear().err || 'Sin micrófono') + '.'); return; }
    if (!analyser()) { alert('No llega el sonido del micrófono.'); return; }
    Teach.on = true; Teach.i = 0; Teach.done = [];
    teachShow('Clase de sonidos', 'Coche parado, motor en marcha y freno de mano puesto. Te iré diciendo qué hacer.', [['Empezar', teachStep], ['Cancelar', () => { teachEnd(); $('#soundTeach').hidden = true; }]]);
  }
  document.addEventListener('click', e => { if (e.target && e.target.id === 'dashTeach') teachStart(); });
  // Si el coche se mueve en plena clase, se para
  setInterval(() => { if (Teach.on && kmhNow() > 5) { teachEnd(); speak('Clase parada: el coche se mueve'); } }, 1000);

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

  // ---------------------------------------------------------------- Corrección al terminar el viaje
  // Al acabar un viaje con sonidos contados, la app pregunta por cada uno: «bien» o «demasiados».
  // «Demasiados» hace más exigente ese sonido para los siguientes viajes; «bien» lo relaja un poco.
  window.addEventListener('voyager-trip-end', () => setTimeout(() => {
    const d = DB() && DB().db(), t = d && d.trips && d.trips[0];
    if (!t || !t.snd || NOW() - (t.start || 0) > 12 * 3600000 || t.sndOk) return;
    const ks = Object.keys(t.snd).filter(k => KINDS[k] && k !== 'rotula' && t.snd[k] > 0); if (!ks.length) return;
    const el = teachBox(); el.replaceChildren();
    const h = document.createElement('div'); h.textContent = 'Sonidos de este viaje: ¿cuadran?'; el.append(h);
    const sub = document.createElement('div'); sub.style.cssText = 'font-size:15px;opacity:.8;margin:6px 0 4px'; sub.textContent = 'Si alguno salió muchas más veces de las que pasó, toca «Demasiados» y la app será más exigente con él.'; el.append(sub);
    for (const k of ks) {
      const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;align-items:center;justify-content:space-between;margin-top:8px;font-size:17px';
      const name = document.createElement('span'); name.style.cssText = 'flex:1;text-align:left'; name.textContent = `${KINDS[k].replace(/^\S+ /, '')}: ${t.snd[k]}`; row.append(name);
      const box = document.createElement('span'); box.style.cssText = 'display:flex;gap:6px';
      for (const [txt, dv] of [['Bien', -0.5], ['Demasiados', 1]]) {
        const b = document.createElement('button'); b.textContent = txt; b.style.cssText = 'font-size:15px;padding:6px 10px;border-radius:10px';
        b.onclick = () => { const S = d.car.soundStrict = d.car.soundStrict || {}; S[k] = Math.min(4, Math.max(0, (S[k] || 0) + dv)); row.style.opacity = '.4'; box.replaceChildren(document.createTextNode(dv > 0 ? 'apuntado ✓' : 'bien ✓')); DB().save(); };
        box.append(b);
      }
      row.append(box); el.append(row);
    }
    const end = document.createElement('div'); end.style.cssText = 'margin-top:12px';
    const c = document.createElement('button'); c.textContent = 'Cerrar'; c.style.cssText = 'font-size:16px;padding:8px 14px;border-radius:10px';
    c.onclick = () => { el.hidden = true; t.sndOk = 1; DB().save(); }; end.append(c); el.append(end); el.hidden = false;
  }, 800));

  window.VoyagerSounds = {
    // cuántos sonidos de estas clases en los últimos ms
    count: (kinds, ms) => A.recent.filter(x => NOW() - x.t < ms && kinds.includes(x.k)).length,
    last: () => A.recent[A.recent.length - 1] || null,
    knocksByWeek,
    learnedOf: () => { const P = prints() || {}; const o = {}; for (const k of Object.keys(KINDS)) o[k] = P[k] ? P[k].n : 0; return o; },
    _t: { norm, cos, classify, KINDS },
  };
})();
