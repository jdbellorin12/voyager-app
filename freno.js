// Menos coche (v66): un poco de freno antes de coger la Voyager para trayectos que se pueden hacer de otra forma.
// Reglas pedidas por Jesús (14/12/2026):
//  - Andando hasta ~3 km, pero nunca más de 1 hora andando al día (cansancio).
//  - El coche está justificado con carga, si llevas a alguien, si estás malo o si llueve fuerte (lo mira la app sola).
//  - «Estoy muy cansado» y «Otro motivo» cuentan como viaje libre. Máximo 10 libres por semana; si te pasas, solo un aviso.
//  - Las rutinas (días y sitios en los que siempre hace falta el coche) no cuentan y no preguntan.
//  - Alternativas: bus, andando, bici normal y, cuando la tenga, bici eléctrica. Lo que no se gasta va a una hucha.
//  - Una planta que crece cuando eliges bien y se marchita (sin morir nunca) si usas el coche sin motivo.
// Las rutinas, el bus y todo lo apuntado van SOLO a tus datos privados (db.freno), nunca al código.
(() => {
  const $ = s => document.querySelector(s);
  const DB = () => window.VoyagerDB;
  const APP = () => window.VoyagerApp;
  const db = () => DB() && DB().db();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eur = n => Number(n || 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
  const fmt = (n, d = 1) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d });
  const DAYN = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const DAYS = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
  const OK_WHY = { carga: '📦 Carga', coche: '⛽ Cosas del coche', gente: '👥 Llevo a alguien', malo: '🤒 Estoy malo', lluvia: '🌧️ Llueve fuerte', taller: '🔧 Taller o ITV', andar1h: '🥾 Andando pasaría de tu hora diaria' };
  const FREE_WHY = { cansado: '😮‍💨 Muy cansado', otro: '🙋 Otro motivo', '': 'Sin contestar' };
  const ALT = { bus: '🚌 Bus', andar: '🥾 Andando', bici: '🚲 Bici', ebici: '⚡ Bici eléctrica' };
  const DEF = { quota: 10, walkMaxMin: 60, walkKm: 3, walkKmh: 5, busPrice: 0.7, busMonthly: 22, hasBono: false, ebikePrice: 1200, hasEbike: false };

  function F() {
    const d = db(); if (!d) return null;
    const f = d.freno || (d.freno = {});
    f.cfg = Object.assign({}, DEF, f.cfg || {});
    if (!f.since) f.since = Date.now();   // lo de antes de estrenar esto no cuenta
    f.routines = f.routines || []; f.why = f.why || {}; f.alt = f.alt || []; f.walk = f.walk || {}; f.split = f.split || {};
    return f;
  }
  const save = (touch) => { const f = F(); if (touch && f) f.updated = Date.now(); DB().save(); };
  const ymd = (t = Date.now()) => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const mins = hhmm => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
  const nowMin = (t = Date.now()) => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };
  const weekStart = (t = Date.now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
  const distKm = (a, b) => { const R = 6371, r = Math.PI / 180, dl = (b[0] - a[0]) * r, dn = (b[1] - a[1]) * r;
    const x = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
  // Coste del coche que de verdad te ahorras al no cogerlo: gasoil de un viaje corto (~10 L/100) + desgaste.
  // El seguro y los impuestos se pagan igual, así que no cuentan.
  const offL = () => { try { return APP().officialFuel().l100 || 8.5; } catch { return 8.5; } };
  const perKm = () => { let p = 1.5; try { p = APP().fuelPrice().p || p; } catch {} return p * offL() / 100 + 0.07; };

  // ---------------------------------------------------------------- Rutinas
  const inWindow = (r, t) => { const d = new Date(t).getDay(); if (r.days && !r.days.includes(d)) return false;
    const m = nowMin(t); return m >= mins(r.from || '00:00') && m <= mins(r.to || '23:59'); };
  // Rutinas de trabajo (work: true en tus datos): no valen en vacaciones, festivos ni días sin trabajo (Jesús 27/12)
  const offDay = t => { const f = F(); if (!f) return false; const d = new Date(t).getDay();
    return (f.cfg.offDays || []).includes(ymd(t)) || !(f.cfg.workDays || [1, 2, 3, 4, 5]).includes(d); };
  const routines = (t) => (F() ? F().routines.filter(r => r.on !== false && !(r.work && t != null && offDay(t))) : []);
  const autoRoutine = t => routines(t).find(r => r.mode === 'auto' && inWindow(r, t));
  const askRoutines = t => routines(t).filter(r => (r.mode === 'ask' || r.mode === 'place') && inWindow(r, t));
  const splitRoutine = t => routines(t).find(r => r.mode === 'split' && inWindow(r, t));
  const placeRoutine = ll => ll && routines().find(r => r.mode === 'place' && r.place && distKm(ll, r.place) * 1000 <= (r.r || 300));
  const rName = id => { const r = (F() ? F().routines : []).find(x => x.id === id); return r ? (r.icon ? r.icon + ' ' : '') + r.name : 'Rutina'; };

  // ¿Justifica el motivo el viaje? Rutinas y motivos «buenos», sí. Cansado, otro o sin contestar = viaje libre.
  // Motivos propios (p. ej. recoger a alguien): se guardan SOLO en tus datos privados (cfg.whyExtra), nunca en el código.
  // Al quitar uno se queda guardado como apagado (off), para que los viajes ya marcados sigan contando bien.
  const allExtras = () => ((F() || {}).cfg || {}).whyExtra || [];
  const extras = () => allExtras().filter(e => !e.off);
  const extra = w => w && w.startsWith('x:') ? allExtras().find(e => e.id === w.slice(2)) : null;
  const extraLabel = e => (e.icon || '📝') + ' ' + e.name;
  const justified = w => !!w && (w === 'antes' || w.startsWith('rutina:') || w.startsWith('alt:') || w in OK_WHY || (!!extra(w) && extra(w).ok !== false));
  const whyLabel = w => !w ? FREE_WHY[''] : w === 'antes' ? 'Antes de estrenar esto' : w.startsWith('rutina:') ? '🔁 ' + rName(w.slice(7)) : w.startsWith('alt:') ? ALT[w.slice(4)] || w : extra(w) ? extraLabel(extra(w)) : OK_WHY[w] || FREE_WHY[w] || w;

  // ---------------------------------------------------------------- A dónde vas (adivinado por tus viajes)
  // Mira los viajes que salieron cerca de aquí el mismo día de la semana a una hora parecida y se queda con el destino más repetido.
  function guessDest(here, t = Date.now()) {
    const d = db(); if (!d || !here) return null;
    const dow = new Date(t).getDay(), m = nowMin(t), cand = [];
    for (const x of d.diary || []) {
      const L = x.line; if (!L || L.length < 2 || !x.start) continue;
      const a = L[0], b = L[L.length - 1];
      if (distKm(here, a) > 0.4 || distKm(a, b) < 0.3) continue;
      const dm = Math.abs(nowMin(x.start) - m), sameDay = new Date(x.start).getDay() === dow;
      if (dm > (sameDay ? 120 : 75)) continue;
      cand.push({ b, w: (sameDay ? 2 : 1) });
    }
    if (!cand.length) return null;
    let best = null;
    for (const c of cand) { const s = cand.filter(o => distKm(o.b, c.b) < 0.3).reduce((a, o) => a + o.w, 0); if (!best || s > best.s) best = { ll: c.b, s }; }
    const km = distKm(here, best.ll);
    const pr = placeRoutine(best.ll);
    return { ll: best.ll, km, walkMin: Math.round(km * 1.3 / F().cfg.walkKmh * 60), name: pr ? rName(pr.id) : null, sure: best.s >= 3 };
  }
  const walkedToday = () => (F() ? F().walk[ymd()] || 0 : 0);

  // ---------------------------------------------------------------- Lluvia fuerte (open-meteo, como el tiempo del 3D)
  let wx = null;
  async function rainNow(here) {
    if (!here) return null;
    if (wx && Date.now() - wx.t < 15 * 60e3) return wx;
    try {
      const ctl = new AbortController(); setTimeout(() => ctl.abort(), 4000);
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${here[0].toFixed(3)}&longitude=${here[1].toFixed(3)}&current=precipitation,weather_code,temperature_2m&hourly=precipitation&forecast_hours=4&timezone=auto`;
      const j = await (await fetch(u, { signal: ctl.signal })).json();
      const c = j.current || {}, code = c.weather_code;
      const hard = (c.precipitation || 0) >= 2 || [63, 65, 66, 67, 81, 82, 95, 96, 99].includes(code);
      const dryH = ((j.hourly || {}).precipitation || []).findIndex(p => p > 0.2);
      wx = { t: Date.now(), hard, rain: c.precipitation || 0, temp: c.temperature_2m, dryHours: dryH < 0 ? 4 : dryH };
      return wx;
    } catch { return null; }
  }
  const here = () => { try { const g = APP().gps(); return g && g.lat != null ? [g.lat, g.lon] : null; } catch { return null; } };
  const speed = () => { try { const g = APP().gps(); return (g && g.speed) || 0; } catch { return 0; } };

  // ---------------------------------------------------------------- Cuentas de la semana
  function weekTrips(ws = weekStart()) {
    const d = db(), f = F(); if (!d || !f) return [];
    return (d.diary || []).filter(x => x.start >= ws && x.start < ws + 7 * 864e5).map(x => ({ ...x, why: f.why[x.id] || (x.start < f.since ? 'antes' : '') }));
  }
  function weekAlts(ws = weekStart()) { const f = F(); return f ? f.alt.filter(a => a.t >= ws && a.t < ws + 7 * 864e5) : []; }
  const libres = ws => weekTrips(ws).filter(x => !justified(x.why)).length;

  // Días sostenibles: días de trabajo ya terminados en los que no hubo ningún viaje en coche (Jesús abre la app
  // siempre que coge el coche, así que fue andando, en bus o en bici). Los días sin clase van en cfg.offDays.
  // v69: si hay historial del iPhone ese día, además tiene que haber ido al trabajo (si se quedó en casa, no cuenta).
  function susDays(from, to = Date.now()) {
    const f = F(), d = db(); if (!f || !d) return [];
    const work = f.cfg.workDays || [1, 2, 3, 4, 5], off = new Set(f.cfg.offDays || []), out = [];
    const car = new Set((d.diary || []).map(x => ymd(x.start)));
    const t0 = new Date(Math.max(from, f.since || 0)); t0.setHours(0, 0, 0, 0);
    const today0 = new Date(to); today0.setHours(0, 0, 0, 0);
    for (let t = t0.getTime(); t < today0.getTime(); t += 864e5) {
      const k = ymd(t + 12 * 3600e3), dow = new Date(t + 12 * 3600e3).getDay();
      if (work.includes(dow) && !off.has(k) && !car.has(k) && (!ubiCovers(k) || atWork(k))) out.push(k);   // con historial del iPhone: solo si fuiste al trabajo
    }
    return out;
  }
  // ---------------------------------------------------------------- Idas y vueltas del iPhone (v69)
  // El atajo «Mi ubicación auto» del iPhone apunta en iCloud cada vez que sales o llegas a casa, al trabajo, a Nexia…
  // Cada noche la revisión lo convierte en ubicacion.json del repositorio privado; aquí solo se lee (nunca va al código).
  const UBI_KEY = 'voyager.ubi', LEGN = { casa: 'Casa', trabajo: 'Trabajo', nexia: 'Nexia', banda: 'Banda', compras: 'Compras' };
  let ubi = null; try { ubi = JSON.parse(localStorage.getItem(UBI_KEY) || 'null'); } catch {}
  let ubiT = 0;
  async function loadUbi() {
    if (Date.now() - ubiT < 3 * 3600e3) return; ubiT = Date.now();
    try { const j = window.VoyagerPriv && await window.VoyagerPriv.file('ubicacion.json');
      if (j && !j.missing && j.legs) { delete j.pts; ubi = j; try { localStorage.setItem(UBI_KEY, JSON.stringify(j)); } catch {} render(); } } catch {}
  }
  // ¿Hay historial de ese día? Desde que el atajo guarda historial hasta la última vez que se leyó.
  const ubiCovers = k => !!(ubi && ubi.desde && k >= ubi.desde && k <= ymd(ubi.updated));
  const atWork = k => !!(ubi && ubi.days && (ubi.days[k] || []).includes('trabajo'));
  // Cómo hiciste un trayecto: coche si ese rato hay un viaje de la Voyager; si apuntaste bus/andando/bici, eso;
  // bus si saliste de casa al trabajo justo para el bus de tu línea; si no, andando.
  function legMode(l) {
    const d = db(), f = F(); if (!d || !f) return '?';
    if ((d.diary || []).some(x => x.start >= l.t0 - 10 * 60e3 && x.start <= l.t1 && (x.km || 0) >= 0.3)) return 'coche';
    const a = f.alt.find(y => y.t >= l.t0 - 30 * 60e3 && y.t <= l.t1);
    if (a) return a.k === 'andar' ? 'andando' : a.k;
    const b = f.cfg.bus;
    if (b && b.time && l.from === 'casa' && l.to === 'trabajo' && (!b.days || b.days.includes(new Date(l.t0).getDay()))) {
      const bt = new Date(l.t0); bt.setHours(...b.time.split(':').map(Number), 0, 0);
      if (l.t0 >= bt - ((b.stopMin || 0) + 15) * 60e3 && l.t0 <= bt.getTime() && l.t1 > bt.getTime()) return 'bus';
    }
    return 'andando';
  }
  const MODE = { andando: '🥾 Andando', bus: '🚌 Bus', coche: '🚐 Coche', bici: '🚲 Bici', ebici: '⚡ Bici eléctrica' };
  // Trayectos casa ⇄ trabajo (o entre dos sitios cualesquiera) entre dos fechas
  function legs(from = 0, to = Date.now(), pair = ['casa', 'trabajo']) {
    if (!ubi || !ubi.legs) return [];
    return ubi.legs.filter(l => l.t0 >= from && l.t0 < to && (!pair || (pair.includes(l.from) && pair.includes(l.to)))).map(l => ({ ...l, mode: legMode(l) }));
  }
  const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
  function legStats(L) {
    const by = {}; L.forEach(l => { (by[l.mode] = by[l.mode] || []).push(l.min); });
    return Object.entries(by).map(([m, v]) => ({ mode: m, n: v.length, min: median(v) })).sort((a, b) => b.n - a.n);
  }
  const legLine = (L, txt) => { const S = legStats(L); return S.length ? `<div class="fsub">📍 ${txt}: ${S.map(s => `${MODE[s.mode] || s.mode} ${s.n} (${s.min} min)`).join(' · ')}</div>` : ''; };

  // Planta: crece con bus, andando y bici; los viajes sin motivo le quitan hojas; nunca se muere.
  function plant() {
    const f = F(); if (!f) return { level: 1, pts: 0 };
    const now = Date.now(), from = Math.max(weekStart(now) - 3 * 7 * 864e5, weekStart(f.since)); let pts = 0;
    const altDays = new Set(f.alt.filter(a => a.t >= from).map(a => ymd(a.t)));
    pts += f.alt.filter(a => a.t >= from).length;
    pts += susDays(from).filter(k => !altDays.has(k)).length;   // día de trabajo sin coche (sin apuntar cómo fuiste)
    for (let w = from; w <= weekStart(now); w += 7 * 864e5) {
      const L = libres(w), q = f.cfg.quota, done = w < weekStart(now);
      pts -= L * 0.25 + Math.max(0, L - q);
      if (done && weekTrips(w).some(x => x.why !== 'antes') && L <= q) pts += 2;      // semana dentro del cupo
    }
    const level = Math.max(1, Math.min(6, 1 + Math.floor(pts / 2)));
    return { level, pts, wilt: libres() > f.cfg.quota };
  }
  function plantSvg(p, size = 150) {
    const L = p.level, wilt = p.wilt, g = wilt ? '#b5a642' : '#4fb35c', g2 = wilt ? '#c9b85a' : '#6ad478';
    const top = 150 - L * 17, bend = wilt ? 14 : 0;
    let leaves = '';
    for (let i = 0; i < L; i++) { const y = 148 - (i + 1) * 15, s = i % 2 ? 1 : -1, w = 22 + i * 2;
      leaves += `<path d="M${115 + bend * i / 6} ${y} C${115 + s * w * .6} ${y - 4} ${115 + s * w} ${y - 14} ${115 + s * w} ${y - 22} C${115 + s * w * .4} ${y - 18} ${116} ${y - 10} ${115 + bend * i / 6} ${y}Z" fill="${i % 2 ? g2 : g}"/>`; }
    const flower = L >= 6 && !wilt ? `<circle cx="${115 + bend}" cy="${top - 6}" r="10" fill="#f2c94c"/><circle cx="${115 + bend}" cy="${top - 6}" r="4.5" fill="#e08a1e"/>`
      : L >= 5 && !wilt ? `<ellipse cx="${115 + bend}" cy="${top - 4}" rx="5" ry="8" fill="#9bd18f"/>` : '';
    return `<svg width="${size}" height="${size}" viewBox="40 ${Math.min(30, top - 24)} 150 ${210 - Math.min(30, top - 24)}" aria-hidden="true">
      <ellipse cx="115" cy="212" rx="62" ry="8" fill="rgba(0,0,0,.35)"/>
      <path d="M75 168 L155 168 L146 212 L84 212 Z" fill="#b5653a"/><rect x="69" y="160" width="92" height="13" rx="4" fill="#c97445"/>
      <path d="M115 162 Q${115 + bend * .4} ${(162 + top) / 2} ${115 + bend} ${top}" stroke="${wilt ? '#8a8a3a' : '#3f8f4a'}" stroke-width="5" fill="none" stroke-linecap="round"/>
      ${leaves}${flower}</svg>`;
  }
  const PLANT_TXT = ['', 'Una semillita que asoma', 'Brote con dos hojas', 'Planta pequeña', 'Planta crecida', 'Le sale un capullo', '¡Ha florecido!'];

  // Hucha de la bici eléctrica
  function savings() { const f = F(); return f ? f.alt.reduce((a, x) => a + (x.eur || 0), 0) : 0; }
  // ¿Compensa el abono de bus (30 días ilimitados)? Cada «Voy en bus» es ida y vuelta (2 viajes). Los viajes libres en coche
  // de días con bus podrían haber sido 2 viajes más en bus.
  // El abono de 30 días (22 €, viajes ilimitados): se miran los últimos 30 días (o desde que empezó esto).
  function busMonth(t = Date.now()) {
    const f = F(), d = db(); if (!f || !d) return null;
    const from = Math.max(t - 30 * 864e5, f.since || 0), to = t;
    const busAlt = f.alt.filter(a => a.k === 'bus' && a.t >= from && a.t <= to), busDays = new Set(busAlt.map(a => ymd(a.t)));
    const auto = legs(from, to).filter(l => l.mode === 'bus' && !busDays.has(ymd(l.t0))).length;   // v69: los que vio el iPhone sin apuntar
    const rides = busAlt.length * 2 + auto;
    const days = (f.cfg.bus && f.cfg.bus.days) || [1, 2, 3, 4, 5];
    const could = (d.diary || []).filter(x => x.start >= from && x.start <= to && !justified(f.why[x.id] || '') && days.includes(new Date(x.start).getDay())).length;
    const per = f.cfg.busPrice || 0.7, flat = f.cfg.busMonthly || 22;
    const daysGone = Math.max(1, (to - from) / 864e5);
    const proj = Math.round(rides / daysGone * 30);
    return { rides, auto, eur: rides * per, could, eurMax: (rides + could) * per, flat, per, need: Math.ceil(flat / per), proj, projEur: proj * per, days: Math.round(daysGone) };
  }
  const busHtml = () => { const b = busMonth(); if (!b || !F().cfg.bus) return '';
    const ok = b.projEur >= b.flat;
    return `<div class="fsub">🚌 <b>${b.days < 30 ? 'En ' + b.days + ' día' + (b.days > 1 ? 's' : '') : 'Últimos 30 días'}: ${b.rides} viajes en bus</b> = ${eur(b.eur)} con el bono de ${eur(b.per)} · abono de 30 días ${eur(b.flat)}.
      ${b.rides ? `Al ritmo de ahora, unos ${b.proj} en 30 días (${eur(b.projEur)}): ${ok ? '<b class="ok">te compensaría el abono</b>' : 'aún no compensa el abono'}.` : ''}
      ${b.auto ? `(${b.auto} visto${b.auto > 1 ? 's' : ''} por el iPhone.) ` : ''}El abono compensa desde ${b.need} viajes en 30 días.${b.could ? ` Además, ${b.could} viaje${b.could > 1 ? 's' : ''} libre${b.could > 1 ? 's' : ''} en coche en días de bus (${eur(b.eurMax)} si hubieran sido en bus).` : ''}</div>`; };
  function bikeCalc() {
    const d = db(), f = F(); if (!d || !f) return null;
    const from = Date.now() - 28 * 864e5, T = (d.diary || []).filter(x => x.start >= from);
    if (!T.length) return null;
    const short = T.filter(x => (x.km || 0) <= 5);
    const weeks = Math.max(1, (Date.now() - Math.min(...T.map(x => x.start))) / (7 * 864e5));
    const kmWeek = short.reduce((a, x) => a + (x.km || 0), 0) / weeks;
    const yearEur = kmWeek * 0.5 * perKm() * 52;
    const s = savings(), price = f.cfg.ebikePrice || 1200;
    return { pct: Math.round(short.length / T.length * 100), kmWeek, yearEur, saved: s, price, months: yearEur > 0 ? Math.max(0, Math.round((price - s) / (yearEur / 12))) : null };
  }

  // ---------------------------------------------------------------- Lo que pasa al arrancar
  const sheet = document.createElement('div'); sheet.id = 'frenoSheet'; sheet.hidden = true; document.body.append(sheet);
  const bar = document.createElement('div'); bar.id = 'frenoBar'; bar.hidden = true; document.body.append(bar);
  function toast(html, ms = 7000) { bar.innerHTML = html; bar.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { bar.hidden = true; }, ms); }
  bar.addEventListener('click', e => { const k = e.target.dataset.bus; if (k) busAnswer(k); bar.hidden = true; });

  let cur = null;   // { id, t, here, dest, rain }
  function setWhy(id, w, note) {
    const f = F(); if (!f || !id) return;
    const was = f.why[id]; f.why[id] = w; if (f.auto) delete f.auto[id];
    if (f.qa && f.qa[id] && f.qa[id].w !== w) f.qa[id] = { w, t: Date.now(), by: 'app' };   // cambiado a mano: manda lo último
    save();
    if (was === w) { render(); return; }
    if (note !== false) {
      const L = libres() + (justified(w) ? 0 : (isSaved(id) ? 0 : 1)), q = f.cfg.quota;
      if (justified(w)) toast(`<b>${esc(whyLabel(w))}</b> · no cuenta`, 4500);
      else if (isSaved(id)) costToast(id);
      else if (L > q) toast(`<b class="warn">⚠️ ${L} de ${q} viajes libres</b><span>Te has pasado esta semana. Solo te aviso: el contador vuelve a 0 el lunes.</span>`, 9000);
      else toast(`<b>${esc(whyLabel(w))}</b> · viaje libre ${L} de ${q}`, 5000);
    }
    render();
  }
  const isSaved = id => !!((db() || {}).diary || []).find(x => x.id === id);

  // Motor en frío (idea de Jesús, 14/12): un viaje corto con el motor frío es el que más gasta (unos 12 L/100 frente
  // a 8,5 de media) y el que más ensucia el motor. Frío = lleva 3 horas o más parado (o es el primero del día).
  const COLD_H = 3, COLD_KM = 3;
  function coldShort(t0, dest, w) {
    if (!dest || !(dest.km > 0) || dest.km > COLD_KM) return null;
    const prev = ((db() || {}).diary || []).find(x => x.start < t0 - 60e3);
    const h = prev ? (t0 - (prev.start + (prev.mins || 0) * 60e3)) / 3.6e6 : 99;
    if (h < COLD_H) return null;
    return { h: Math.round(h), temp: w && w.temp != null ? Math.round(w.temp) : null };
  }
  const coldHtml = c => !c ? '' : `<div class="fcold">❄️ <b>Motor frío${c.h < 24 ? ' (parado ' + c.h + ' h)' : ''} y viaje corto.</b> Es cuando más gasta (bastante más que tu consumo oficial de ${String((Math.round(offL() * 10) / 10)).replace('.', ',')} L/100) y cuando más ensucia el motor.${c.temp != null && c.temp <= 8 ? ' Y hoy hace ' + c.temp + ' °C.' : ''}</div>`;

  // Lo que te ha costado un viaje (el gasoil y lo que se lleva el coche por cada km), para verlo al aparcar
  const tripEur = x => x ? (x.eur != null ? x.eur : (x.km || 0) * perKm()) : 0;
  function costToast(id) {
    if (!ASK_IN_APP) return;
    const f = F(), x = ((db() || {}).diary || []).find(y => y.id === id); if (!f || !x) return;
    const ws = weekStart(x.start), L = weekTrips(ws).filter(y => !justified(y.why)), q = f.cfg.quota;
    const sum = L.reduce((a, y) => a + tripEur(y), 0);
    toast(`<b>💸 Este viaje: ${eur(tripEur(x))}</b><span>${fmt(x.km || 0)} km sin motivo. Esta semana, en viajes libres: ${eur(sum)} (${L.length} de ${q}).</span>${L.length > q ? '<span class="warn">⚠️ Te has pasado del cupo. Solo te aviso.</span>' : ''}`, 10000);
  }

  async function onStart() {
    const f = F(); if (!f) return;
    const t0 = Date.now(), tr = APP().trip(); if (!tr) return;
    const id = 't' + tr.start;
    if (f.why[id]) return;
    // Si está a la vista el aviso de la ITV, espera a que lo contestes
    for (let i = 0; i < 120 && $('#itvLockModal') && !$('#itvLockModal').hidden; i++) await new Promise(r => setTimeout(r, 1000));
    try { const ok = JSON.parse(localStorage.getItem('voyager.itvLockOk') || 'null'); if (ok && /taller|itv/.test(ok.k) && Date.now() - ok.t < 15 * 60e3) return setWhy(id, 'taller'); } catch {}
    const r = autoRoutine(t0);
    if (r) return setWhy(id, 'rutina:' + r.id);
    const sp = splitRoutine(t0);
    if (sp) { const half = nowMin(t0) < 14 * 60 + 30 ? 'm' : 't', k = ymd(t0);
      if (!f.split[k]) { f.split[k] = half; save(); }
      if (f.split[k] === half) return setWhy(id, 'rutina:' + sp.id); }
    let h = here();
    for (let i = 0; i < 8 && !h; i++) { await new Promise(r => setTimeout(r, 1000)); h = here(); }
    const w = await rainNow(h);
    if (w && w.hard) return setWhy(id, 'lluvia');
    const dest = guessDest(h, t0);
    if (dest && dest.sure && dest.km > 0.3 && dest.walkMin * 2 > Math.max(0, f.cfg.walkMaxMin - walkedToday())) return setWhy(id, 'andar1h');
    cur = { id, t: t0, here: h, dest, rain: w, cold: coldShort(t0, dest, w) };
    if (speed() > 8) { cur.late = true; return; }       // ya vas conduciendo: te pregunto al llegar
    ask();
  }
  // v81 (Jesús 21/12): la app ya no pregunta «¿para qué sales?» ni enseña el precio al aparcar: lo pregunta el panel
  // «La Voyager en datos» al abrirlo. Aquí solo se marcan solas las rutinas, la lluvia, el taller, etc.
  const ASK_IN_APP = false;
  function ask(late) {
    const f = F(); if (!cur || !f || !ASK_IN_APP) return;
    const L = libres(), q = f.cfg.quota, d = new Date(cur.t);
    const asks = askRoutines(cur.t);
    const opt = (k, ic, t, s) => `<button class="fopt" data-w="${k}"><span class="i">${ic}</span><span><b>${esc(t)}</b><small>${esc(s)}</small></span></button>`;
    const wxl = cur.rain ? `${cur.rain.rain > 0 ? '🌦️ Llovizna, no fuerte' : '🌤️ No llueve'}${cur.rain.temp != null ? ' · ' + Math.round(cur.rain.temp) + ' °C' : ''} · ` : '';
    sheet.innerHTML = `<div class="fs"><div class="grab"></div>
      <div class="fhead"><b>${late ? '¿Para qué has salido?' : '¿Para qué sales?'}</b><span class="pill">Libres: ${L} de ${q}</span></div>
      <div class="fsub">${DAYN[d.getDay()][0].toUpperCase() + DAYN[d.getDay()].slice(1)}, ${d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}${cur.dest && cur.dest.name ? ' · Parece que vas a <b>' + esc(cur.dest.name) + '</b>' : ''}</div>
      <div class="fsub small">${wxl}Hoy andando: ${walkedToday()} de ${f.cfg.walkMaxMin} min</div>
      ${late ? '' : coldHtml(cur.cold)}
      ${asks.map(r => opt('rutina:' + r.id, r.icon || '🔁', r.name, r.note || 'Rutina · no cuenta')).join('')}
      ${opt('carga', '📦', 'Llevo carga', 'Instrumentos, compra grande… · no cuenta')}
      ${opt('coche', '⛽', 'Cosas del coche', 'Repostar, lavarlo, taller… · no cuenta')}
      ${extras().map(e => opt('x:' + e.id, e.icon || '📝', e.name, e.ok === false ? 'Cuenta como viaje libre' : 'No cuenta')).join('')}
      ${opt('cansado', '😮‍💨', 'Estoy muy cansado', late ? 'Cuenta como libre' : 'Te propongo el bus · cuenta como libre')}
      ${opt('malo', '🤒', 'Estoy malo', 'No cuenta')}
      ${opt('otro', '🙋', 'Otro motivo', 'Cuenta como viaje libre')}
      <button class="flink" data-w="later">Ahora no</button></div>`;
    sheet.hidden = false; sheet.dataset.late = late ? '1' : '';
  }
  function alternatives(w) {
    const f = F(), c = cur; if (!f || !c) return;
    const now = Date.now(), dest = c.dest, out = [];
    const bus = f.cfg.bus;
    if (bus && bus.time && (!bus.days || bus.days.includes(new Date(now).getDay()))) {
      const left = mins(bus.time) - nowMin(now) - (bus.stopMin || 0);
      if (left >= -1 && left <= 25) out.push(`<div class="fbus"><b>🚌 ${bus.line ? 'Línea ' + esc(bus.line) + ' · ' : ''}${esc(bus.time)}</b><span class="pill">${left <= 0 ? 'sal ya' : 'sal en ' + left + ' min'}</span><small>Parada a ${bus.stopMin || 0} min andando · ${eur(f.cfg.busPrice)} la ida</small></div>`
        + `<button class="primary wide" data-a="bus">Voy en bus</button>`);
    }
    const walkLeft = f.cfg.walkMaxMin - walkedToday();
    if (dest && dest.km <= f.cfg.walkKm) {
      const carEur = dest.km * 2 * perKm();
      out.unshift(`<div class="fnums"><div><b>${fmt(dest.km)}</b><small>km</small></div><div><b class="ok">${dest.walkMin}</b><small>min andando</small></div><div><b class="warn">${fmt(carEur, 2)}</b><small>€ ida y vuelta en coche</small></div></div>`);
      if (dest.walkMin * 2 <= walkLeft) out.push(`<button class="okbtn wide" data-a="andar">Voy andando</button>`);
      else out.push(`<p class="fsub small">Andando, ida y vuelta (${dest.walkMin * 2} min), pasarías de tu hora diaria.</p>`);
    } else out.push(`<button class="okbtn wide" data-a="andar">Voy andando</button>`);
    out.push(`<button class="wide" data-a="bici">🚲 Voy en bici</button>`);
    out.push(`<button class="wide${f.cfg.hasEbike ? '' : ' dim'}" data-a="ebici">⚡ Voy en bici eléctrica${f.cfg.hasEbike ? '' : ' (cuando la tengas)'}</button>`);
    sheet.innerHTML = `<div class="fs"><div class="grab"></div><div class="fhead"><b>¿Y si no vas en coche?</b></div>
      <div class="fsub">${esc(whyLabel(w))}${dest && dest.name ? ' · a ' + esc(dest.name) : ''}</div>
      ${coldHtml(c.cold)}
      ${c.rain && c.rain.dryHours >= 2 ? `<div class="fsub small">🌤️ Sin lluvia en las próximas ${c.rain.dryHours} horas</div>` : ''}
      ${out.join('')}<button class="wide" data-a="coche">Voy en coche igualmente</button></div>`;
    sheet.dataset.w = w;
  }
  function chooseAlt(k) {
    const f = F(), c = cur; if (!f || !c) return;
    const km = c.dest ? c.dest.km : 2.5;
    const e = Math.max(0, km * 2 * perKm() - (k === 'bus' && !f.cfg.hasBono ? f.cfg.busPrice * 2 : 0));   // con el abono, el bus ya está pagado
    f.alt.push({ id: 'a' + Date.now(), t: Date.now(), k, km: Math.round(km * 10) / 10, eur: Math.round(e * 100) / 100 });
    if (f.alt.length > 1500) f.alt.splice(0, f.alt.length - 1500);
    if (k === 'andar' && c.dest) { const d = ymd(); f.walk[d] = (f.walk[d] || 0) + c.dest.walkMin * 2; }
    f.why[c.id] = 'alt:' + k; save();
    sheet.hidden = true; cur = null;
    // El coche no se mueve: el recorrido se descarta solo
    try { APP().stopTrip(); } catch {}
    toast(`<b>${ALT[k]} 🌱</b><span>Tu planta lo agradece. A la hucha: ${eur(e)}${k === 'andar' ? ' · y ganas en salud' : ''}.</span>`, 7000);
    render();
  }
  sheet.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !cur) return;
    if (b.dataset.w) {
      const w = b.dataset.w;
      if (w === 'later') { sheet.hidden = true; return; }
      if ((w === 'cansado' || w === 'otro') && !sheet.dataset.late) { setWhy(cur.id, w, false); alternatives(w); return; }
      setWhy(cur.id, w); sheet.hidden = true; cur = null; return;
    }
    if (b.dataset.a === 'coche') { const w = sheet.dataset.w; sheet.hidden = true; setWhy(cur.id, w); cur = null; return; }
    if (b.classList.contains('dim')) return;
    if (b.dataset.a) chooseAlt(b.dataset.a);
  });
  window.addEventListener('voyager-trip-start', () => { onStart().catch(() => {}); });
  window.addEventListener('voyager-trip-end', () => {
    const f = F(); if (!f) return;
    const d = db(), last = (d.diary || [])[0];
    if (last && Date.now() - endT(last) < 5 * 60e3) onEnd(last).catch(() => {});
    if (last && last.id === stationTrip && !justified(f.why[last.id])) { if (cur && cur.id === last.id) { cur = null; sheet.hidden = true; } setWhy(last.id, 'coche'); stationTrip = null; render(); return; }
    if (last && Date.now() - (last.start + (last.mins || 0) * 60e3) < 5 * 60e3) {
      const end = last.line && last.line.length ? last.line[last.line.length - 1] : null, pr = placeRoutine(end);
      if (pr && !justified(f.why[last.id])) setWhy(last.id, 'rutina:' + pr.id);
      else if (cur && cur.id === last.id && cur.late && !f.why[last.id]) ask(true);
      else if (last.start >= f.since && !justified(f.why[last.id]) && (last.km || 0) >= 0.3) costToast(last.id);
    }
    if (!sheet.hidden && cur && !isSaved(cur.id) && !sheet.dataset.late) {}   // sigue abierto: puede que no saliera
    render();
  });
  // Cosas del coche solas (Jesús 16/12): si durante el viaje (o hasta 20 min después de aparcar) apuntas un repostaje,
  // o el coche se queda parado 2 minutos o más en una gasolinera, el viaje pasa a «Cosas del coche» sin preguntarte.
  let stationT = 0, stationTrip = null;
  window.addEventListener('voyager-gps', e => {
    const v = (e.detail && e.detail.speed) || 0, tr = APP().trip && APP().trip();
    let atSt = false; try { atSt = window.Car3D && window.Car3D.road && window.Car3D.road() === 'gasolinera'; } catch {}
    if (!tr || !atSt || v >= 3) { stationT = 0; return; }
    if (!stationT) stationT = Date.now();
    else if (Date.now() - stationT > 120e3) stationTrip = 't' + tr.start;
  });
  function autoCoche() {
    const f = F(), d = db(); if (!f || !d) return;
    const fills = (d.log || []).filter(l => l.type === 'repostaje' && /^l\d{12,}$/.test(l.id || '')).map(l => +l.id.slice(1));
    let n = 0;
    for (const x of (d.diary || []).slice(0, 60)) {
      if (x.start < f.since || justified(f.why[x.id])) continue;
      const end = x.start + (x.mins || 0) * 60e3;
      if (x.id === stationTrip || fills.some(t => t >= x.start && t <= end + 20 * 60e3)) { f.why[x.id] = 'coche'; n++; }
    }
    if (n) save();
    return n;
  }

  // ---------------------------------------------------------------- Dónde aparcas (Jesús 16/12)
  //  · Rutinas con «arrive» (p. ej. la Jam): llegar cerca de ese sitio, ese día y a esa hora = rutina, sin preguntar.
  //  · Lavadero = «Cosas del coche». Taller con 30 min o más parado = «Taller».
  //  · Súper con 20 min o más parado y viaje fuera de la ciudad: NO se marca. Queda como pregunta (f.q) para la app
  //    y el panel, con el sitio y la hora; la respuesta va a f.qa y de ahí al motivo.
  const PK = 'voyager.placeKind';
  const endLL = x => x && x.line && x.line.length ? x.line[x.line.length - 1] : null;
  const startLL = x => x && x.line && x.line.length ? x.line[0] : null;
  const endT = x => x.start + (x.mins || 0) * 60e3;
  async function placeKind(ll) {
    if (!ll) return null;
    const key = ll[0].toFixed(3) + ',' + ll[1].toFixed(3);
    let c = {}; try { c = JSON.parse(localStorage.getItem(PK) || '{}'); } catch {}
    if (c[key] && Date.now() - c[key].t < 60 * 864e5) return c[key];
    if (!window.VoyagerOSM) return null;
    const [a, b] = ll.map(v => Number(v).toFixed(5)), A = `${a},${b}`;
    const j = await window.VoyagerOSM.post(`[out:json][timeout:10];(nwr(around:70,${A})[amenity=car_wash];nwr(around:70,${A})[shop=car_repair];nwr(around:160,${A})[shop~"^(supermarket|wholesale|department_store)$"];);out tags 8;`, 10000);
    const els = (j && j.elements) || [], tg = e => e.tags || {};
    const r = { t: Date.now(), wash: els.some(e => tg(e).amenity === 'car_wash'), repair: els.some(e => tg(e).shop === 'car_repair') };
    const sh = els.find(e => /^(supermarket|wholesale|department_store)$/.test(tg(e).shop || '')); if (sh) r.shop = tg(sh).name || tg(sh).brand || 'el súper';
    c[key] = r; const ks = Object.keys(c); if (ks.length > 300) delete c[ks[0]];
    try { localStorage.setItem(PK, JSON.stringify(c)); } catch {}
    return r;
  }
  function arriveRoutine(x) {
    const ll = endLL(x); if (!ll) return null; const t = endT(x), m = nowMin(t);
    return routines().find(r => r.arrive && r.arrive.place && distKm(ll, r.arrive.place) * 1000 <= (r.arrive.r || 300)
      && (!r.days || r.days.includes(new Date(t).getDay())) && m >= mins(r.arrive.from || '00:00') && m <= mins(r.arrive.to || '23:59'));
  }
  async function onEnd(x) {
    const f = F(); if (!f || !x || x.start < f.since) return;
    const ar = arriveRoutine(x);
    if (ar) { if (!justified(f.why[x.id])) { if (cur && cur.id === x.id) { cur = null; sheet.hidden = true; } setWhy(x.id, 'rutina:' + ar.id); } return; }
    const k = await placeKind(endLL(x)).catch(() => null); if (!k) return;
    const g = F(); g.place = g.place || {}; g.place[x.id] = { wash: !!k.wash, repair: !!k.repair, shop: k.shop || null };
    if (g.place[x.id].wash && !justified(g.why[x.id])) { setWhy(x.id, 'coche'); return; }
    save(); render();
  }
  function addQ(x, k, extra) {
    const f = F(); f.q = f.q || {}; f.qa = f.qa || {};
    if (f.q[x.id] || f.qa[x.id] || justified(f.why[x.id])) return 0;
    f.q[x.id] = Object.assign({ k, t: x.start, end: endT(x), ll: endLL(x), from: startLL(x), km: x.km || 0 }, extra || {}); return 1;
  }
  // Dónde compras (Jesús 16/12: «que la app se vaya dando cuenta de dónde compro y por cuánto tiempo»).
  // Cada parada en un súper se apunta en f.shops (solo en tus datos). Con tus respuestas aprende cuánto dura en ese
  // súper una compra grande: a partir de 2 «sí», solo pregunta cuando estás un tiempo parecido (antes, desde 20 min).
  const shopKey = ll => ll[0].toFixed(3) + ',' + ll[1].toFixed(3);
  const ans = id => { const f = F(); return f && f.qa && f.qa[id] && f.qa[id].by !== 'pareja' ? f.qa[id].w : null; };
  function shopStats(S) {
    const V = Object.entries(S.v || {}).map(([id, v]) => ({ ...v, id, a: ans(id) || ans(v.back) }));
    const yes = V.filter(v => v.a === 'carga').map(v => v.stop), no = V.filter(v => v.a && v.a !== 'carga').map(v => v.stop);
    const med = a => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
    const days = V.reduce((o, v) => { const d = new Date(v.t).getDay(); o[d] = (o[d] || 0) + 1; return o; }, {});
    return { n: V.length, yes, no, med: med(V.map(v => v.stop)), medYes: med(yes), days };
  }
  function shopTh(S) {
    const st = shopStats(S); if (st.yes.length < 2) return 20;
    const lo = Math.min(...st.yes), bad = st.no.filter(x => x < lo);
    return Math.max(8, bad.length ? Math.round((Math.max(...bad) + lo) / 2) : lo - 5);
  }
  const shopUsual = S => { const st = shopStats(S); return st.medYes || null; };

  // Mira los viajes recientes: paradas largas (entre que aparcas y vuelves a arrancar en el mismo sitio) y viajes lejos de casa.
  function checkStops() {
    const f = F(), d = db(); if (!f || !d) return 0;
    f.place = f.place || {}; f.q = f.q || {}; f.qa = f.qa || {}; f.shops = f.shops || {};
    let n = 0;
    for (const [id, a] of Object.entries(f.qa)) if (a && a.w && f.why[id] !== a.w) { f.why[id] = a.w; n++; }   // respuestas (app o panel)
    const T = (d.diary || []).slice(0, 80).filter(x => x.start >= f.since).sort((x, y) => x.start - y.start);
    const home = f.cfg.home, far = f.cfg.awayKm || 10;
    // Rutinas que no se marcaron al salir (app cerrada, otro aparato): se miran después. Nunca en viajes largos.
    const LONG = f.cfg.longKm || 30, auto = f.auto = f.auto || {};
    T.forEach((x, i) => {
      const w = f.why[x.id];
      if (w && w.startsWith('rutina:') && !f.qa[x.id] && (x.km || 0) > LONG) { const r = f.routines.find(y => 'rutina:' + y.id === w);
        if (r && r.mode !== 'place') { delete f.why[x.id]; delete auto[x.id]; n++; } }
      if (!f.why[x.id] && (x.km || 0) <= LONG) {
        const r = autoRoutine(x.start) || placeRoutine(endLL(x)) || (arriveRoutine(x) || null);
        if (r) { f.why[x.id] = 'rutina:' + r.id; auto[x.id] = 'rutina'; n++; }
      }
    });
    // Lo que te ha enseñado: sitios donde has contestado 2 veces o más el mismo motivo justificado
    const learned = [];
    for (const x of (d.diary || []).slice(0, 400)) { const w = f.why[x.id], ll = endLL(x);
      if (!ll || !justified(w) || w === 'antes' || w.startsWith('alt:') || auto[x.id]) continue;
      let L = learned.find(p => distKm(p.ll, ll) < 0.15); if (!L) learned.push(L = { ll, c: {} }); L.c[w] = (L.c[w] || 0) + 1; }
    T.forEach((x, i) => {
      if (f.why[x.id] || (x.km || 0) > LONG) return;
      const ll = endLL(x), L = ll && learned.find(p => distKm(p.ll, ll) < 0.15);
      if (L) { const [w, c] = Object.entries(L.c).sort((a, b) => b[1] - a[1])[0], tot = Object.values(L.c).reduce((a, b) => a + b, 0);
        if (c >= 2 && c / tot >= 0.75) { f.why[x.id] = w; auto[x.id] = 'lugar'; n++; return; } }
      // La vuelta va con la ida: vuelves a casa desde donde te llevó un viaje justificado el mismo día
      const pv = T[i - 1];
      if (pv && home && ll && distKm(ll, home) < 0.4 && endLL(pv) && startLL(x) && distKm(startLL(x), home) > 0.4 && distKm(endLL(pv), startLL(x)) < 0.3
        && x.start - endT(pv) < 12 * 3.6e6 && ymd(x.start) === ymd(pv.start) && justified(f.why[pv.id]) && !/^(antes|alt:)/.test(f.why[pv.id])) {
        f.why[x.id] = f.why[pv.id]; auto[x.id] = 'vuelta'; n++; }
    });
    T.forEach((x, i) => {
      if (home && ((endLL(x) && distKm(endLL(x), home) > far) || (startLL(x) && distKm(startLL(x), home) > far))) {
        // Ida y vuelta de un mismo viaje fuera: se contestan una vez (la vuelta empieza donde acabó la ida)
        const pr = [T[i - 1], T[i + 1]].find(y => y && endLL(y) && startLL(y) && (distKm(endLL(x), startLL(y)) < 1 || distKm(endLL(y), startLL(x)) < 1)
          && ((endLL(y) && distKm(endLL(y), home) > far) || (startLL(y) && distKm(startLL(y), home) > far)));
        n += addQ(x, 'fuera', pr ? { pair: pr.id } : null);
        if (pr && f.q[x.id] && !f.q[x.id].pair) f.q[x.id].pair = pr.id;
      }
      const nx = T[i + 1], p = f.place[x.id]; if (!nx || !p) return;
      const gap = (nx.start - endT(x)) / 60e3, same = endLL(x) && startLL(nx) && distKm(endLL(x), startLL(nx)) < 0.25;
      if (!same) return;
      if (p.repair && gap >= 30) [x, nx].forEach(y => { if (!justified(f.why[y.id])) { f.why[y.id] = 'taller'; n++; } });
      else if (p.shop && gap >= 4 && gap <= 180) {
        const sk = shopKey(endLL(x)), S = f.shops[sk] || (f.shops[sk] = { name: p.shop, ll: endLL(x), v: {} });
        if (!S.v[x.id]) { S.v[x.id] = { t: endT(x), stop: Math.round(gap), back: nx.id }; n++; }
        const th = shopTh(S);
        if (gap >= th) [[x, nx], [nx, x]].forEach(([y, z]) => { n += addQ(y, 'compra', { name: p.shop, stop: Math.round(gap), usual: shopUsual(S), pair: z.id }); });
      }
    });
    // La ida y la vuelta de una misma compra: lo que contestes en una vale para la otra
    for (const [id, q] of Object.entries(f.q)) if (q.pair && f.qa[q.pair] && !f.qa[id]) { f.qa[id] = { ...f.qa[q.pair], by: 'pareja' }; if (f.why[id] !== f.qa[id].w) f.why[id] = f.qa[id].w; n++; }
    for (const id of Object.keys(f.q)) if (Date.now() - f.q[id].t > 45 * 864e5) delete f.q[id];
    if (n) save();
    return n;
  }
  const pendingQ = () => { const f = F(); return f && f.q ? Object.entries(f.q).filter(([id]) => !(f.qa || {})[id] && !justified(f.why[id])).sort((a, b) => b[1].t - a[1].t) : []; };
  const Q_TXT = {
    compra: q => [`${q.stop} min parado en ${q.name}${q.usual ? ' (tu compra grande allí: unos ' + q.usual + ' min)' : ''}`, '¿Llevabas compra grande?', [['carga', '📦 Sí, compra grande'], ['otro', 'No, cuenta como libre']]],
    duda: q => [q.what || 'Viaje', q.ask || '¿Para qué fue?', q.opts || [['carga', '📦 Llevaba algo'], ['otro', '🙋 Porque quise']]],
    fuera: q => [`Viaje de ${fmt(q.km)} km fuera de Ávila`, '¿Llevabas algo o fuiste porque quisiste?', [['carga', '📦 Llevaba algo'], ['otro', '🙋 Porque quise']]],
  };
  function qHtml() {
    const P = pendingQ(); if (!P.length) return '';
    return `<div class="fq"><b>❓ ${P.length === 1 ? 'Una pregunta' : P.length + ' preguntas'} sobre tus viajes</b>${P.slice(0, 6).map(([id, q]) => { const [a, b, opts] = (Q_TXT[q.k] || Q_TXT.fuera)(q), d = new Date(q.t);
      return `<div class="fqi"><small>${d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' })} ${d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} · ${esc(a)}</small><span>${esc(b)}</span><span class="btns">${opts.map(([w, l]) => `<button data-qid="${esc(id)}" data-qw="${w}">${esc(l)}</button>`).join('')}</span></div>`; }).join('')}</div>`;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-qid]'); if (!b) return;
    const f = F(); f.qa = f.qa || {}; f.qa[b.dataset.qid] = { w: b.dataset.qw, t: Date.now(), by: 'app' };
    setWhy(b.dataset.qid, b.dataset.qw);
  });

  // Si ibas conduciendo al empezar, te pregunto cuando pares un rato
  let stopT = 0;
  window.addEventListener('voyager-gps', e => { const v = (e.detail && e.detail.speed) || 0;
    if (!cur || !cur.late || !sheet.hidden) return;
    if (v < 3) { if (!stopT) stopT = Date.now(); else if (Date.now() - stopT > 20000) { cur.late = false; ask(true); } } else stopT = 0; });

  // ---------------------------------------------------------------- Aviso del bus con la app abierta
  function busAnswer(k) { const f = F(); if (!f) return; f.busSeen = ymd(); save();
    if (k === 'bus') { cur = cur || { id: 'nobus' + Date.now(), t: Date.now(), here: here(), dest: guessDest(here()) }; chooseAlt('bus'); } }
  setInterval(() => {
    const f = F(); if (!f || !f.cfg.bus || f.busSeen === ymd()) return;
    const b = f.cfg.bus, now = Date.now(), dow = new Date(now).getDay();
    if (b.days && !b.days.includes(dow)) return;
    if (autoRoutine(mins(b.time) * 60e3 + new Date(new Date(now).setHours(0, 0, 0, 0)).getTime())) return;   // ese día vas en coche por rutina
    const left = mins(b.time) - nowMin(now) - (b.stopMin || 0);
    if (left > 8 || left < 0 || speed() > 5) return;
    f.busSeen = ymd(); save();
    toast(`<b>🚌 Tu bus pasa a las ${esc(b.time)}</b><span>${b.line ? 'Línea ' + esc(b.line) + '. ' : ''}Sal en ${left} min para llegar a la parada.</span><span class="btns"><button data-bus="bus">Voy en bus</button><button data-bus="no">Hoy no</button></span>`, 120000);
  }, 30000);

  // ---------------------------------------------------------------- Pantallas: Viajes (tu semana) y Coche (rutinas)
  function weekHtml(ws, title) {
    const f = F(), T = weekTrips(ws), A = weekAlts(ws), q = f.cfg.quota;
    const L = T.filter(x => !justified(x.why)), km = T.reduce((a, x) => a + (x.km || 0), 0), cost = T.reduce((a, x) => a + (x.eur || 0), 0);
    const by = {}; T.filter(x => justified(x.why) && x.why !== 'antes').forEach(x => { const k = x.why.startsWith('rutina:') ? 'Rutina' : extra(x.why) ? extra(x.why).name : (OK_WHY[x.why] || '').replace(/^\S+\s/, ''); by[k] = (by[k] || 0) + 1; });
    const perDay = Array.from({ length: 7 }, (_, i) => T.filter(x => (new Date(x.start).getDay() + 6) % 7 === i).length);
    const mx = Math.max(3, ...perDay), saved = A.reduce((a, x) => a + (x.eur || 0), 0);
    const shortFree = L.filter(x => (x.km || 0) <= f.cfg.walkKm);
    return `<div class="fweek"><div class="fnums big3"><div><b>${T.length}</b><small>viajes</small></div><div><b>${Math.round(km)}</b><small>km</small></div><div><b class="warn">${Math.round(cost)} €</b><small>coste</small></div></div>
      <div class="row2"><b>Viajes libres</b><b class="${L.length > q ? 'bad' : L.length > q * .7 ? 'warn' : 'ok'}">${L.length} de ${q}</b></div>
      <div class="fbar"><i style="width:${Math.min(100, L.length / q * 100)}%;background:${L.length > q ? 'var(--bad)' : L.length > q * .7 ? 'var(--warn)' : 'var(--ok)'}"></i></div>
      <div class="fsub small">${Object.entries(by).map(([k, n]) => esc(k) + ' ' + n).join(' · ') || 'Aún sin viajes justificados'}${L.length ? ' · Libres ' + L.length : ''}</div>
      <div class="fdays">${perDay.map((n, i) => `<div><i style="height:${Math.round(n / mx * 60) + 3}px;background:${n ? 'var(--accent)' : 'var(--ok)'}"></i>${'LMXJVSD'[i]}</div>`).join('')}</div>
      ${L.length ? `<div class="fsub">💸 Viajes libres: <b>${eur(L.reduce((a, x) => a + tripEur(x), 0))}</b> esta semana</div>` : ''}
      ${(() => { const S = susDays(ws, Math.min(Date.now(), ws + 7 * 864e5)); return S.length ? `<div class="fsub">🌿 ${S.length} día${S.length > 1 ? 's' : ''} de trabajo sin coche (${S.map(k => 'LMXJVSD'[(new Date(k + 'T12:00').getDay() + 6) % 7] + (atWork(k) ? '✓' : '')).join(' ')})${S.some(atWork) ? ' · ✓ = lo confirma el iPhone' : ''}</div>` : ''; })()}
      ${legLine(legs(ws, ws + 7 * 864e5), 'Casa ⇄ trabajo')}
      ${A.length ? `<div class="fsub">🌱 ${A.length} veces sin coche (${Object.entries(A.reduce((o, a) => (o[a.k] = (o[a.k] || 0) + 1, o), {})).map(([k, n]) => (ALT[k] || k).split(' ')[0] + ' ' + n).join(' · ')}) · ahorrado ${eur(saved)}</div>` : ''}
      ${shortFree.length ? `<div class="fsub">🥾 ${shortFree.length} viaje${shortFree.length > 1 ? 's' : ''} libre${shortFree.length > 1 ? 's' : ''} de menos de ${f.cfg.walkKm} km: ${eur(shortFree.reduce((a, x) => a + (x.km || 0) * 2 * perKm(), 0) / 2)} y unos ${Math.round(shortFree.reduce((a, x) => a + (x.km || 0) * 1.3 / f.cfg.walkKmh * 60, 0))} min de paseo.</div>` : ''}</div>`;
  }
  function render() {
    const f = F(); if (!f) return;
    autoCoche(); checkStops();
    let box = $('#frenoWeek');
    const vt = $('#tab-viajes');
    if (!box && vt) { box = document.createElement('div'); box.id = 'frenoWeek'; vt.prepend(box); }
    if (box) {
      const p = plant(), T = weekTrips().filter(x => x.why !== 'antes').sort((a, b) => b.start - a.start);
      box.innerHTML = `<h2>Menos coche</h2><div class="card fcard">
        <div class="fplant">${plantSvg(p, 120)}<div><b>${p.wilt ? 'Tu planta está mustia' : PLANT_TXT[p.level]}</b><div class="fsub small">Nivel ${p.level} de 6 · crece con bus, andando, bici y días de trabajo sin coche</div>
        <div class="fsub small">Hucha de la bici: <b>${eur(savings())}</b></div></div></div>
        ${qHtml()}
        ${weekHtml(weekStart(), 'Esta semana')}
        ${busHtml()}
        ${T.length ? `<details class="fwhy"><summary>Motivo de cada viaje (${T.filter(x => !x.why).length} sin contestar)</summary>${T.slice(0, 40).map(x => `<div class="fwrow"><span>${new Date(x.start).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' })} ${new Date(x.start).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} · ${fmt(x.km || 0)} km${(F().auto || {})[x.id] ? ` · <small title="${esc((F().autoNote || {})[x.id] || '')}">🤖 deducido</small>` : ''}</span>
          <select data-trip="${x.id}">${['', 'otro', 'cansado', 'carga', 'coche', ...extras().map(e => 'x:' + e.id), 'malo', 'lluvia', 'taller', ...routines().map(r => 'rutina:' + r.id)].map(k => `<option value="${k}"${k === x.why ? ' selected' : ''}>${esc(k ? whyLabel(k) : '— sin contestar —')}</option>`).join('')}${x.why && !['', 'otro', 'cansado', 'carga', 'coche', 'malo', 'lluvia', 'taller'].includes(x.why) && !x.why.startsWith('rutina:') && !extra(x.why) ? `<option selected value="${esc(x.why)}">${esc(whyLabel(x.why))}</option>` : ''}</select></div>`).join('')}</details>` : ''}
        <p class="hint">Rutinas, cupo y bici en Coche › Menos coche.</p></div>`;
    }
    renderCfg();
  }
  document.addEventListener('change', e => {
    const s = e.target.closest('#frenoWeek select[data-trip]'); if (s) { setWhy(s.dataset.trip, s.value, false); return; }
    const c = e.target.closest('#frenoCfg [data-cfg]'); if (c) { const f = F(), k = c.dataset.cfg;
      f.cfg[k] = c.type === 'checkbox' ? c.checked : Number(String(c.value).replace(',', '.')) || DEF[k]; save(true); render(); return; }
    const r = e.target.closest('#frenoCfg [data-rt]'); if (r) { const f = F(), x = f.routines.find(y => y.id === r.dataset.rt); if (x) { x.on = r.checked; save(true); render(); } }
  });
  document.addEventListener('click', e => {
    const f = F(); if (!f) return;
    const a = e.target.closest('#frenoCfg [data-xadd]'), d = e.target.closest('#frenoCfg [data-xdel]');
    if (a) { const n = ($('#frenoXName').value || '').trim(); if (!n) return;
      const id = n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) || 'm' + Date.now();
      const L = [...allExtras().filter(x => x.id !== id), { id, icon: '📝', name: n, ok: true }]; F().cfg.whyExtra = L; save(true); render(); }
    if (d) { const L = allExtras().map(x => x.id === d.dataset.xdel ? { ...x, off: true } : x); F().cfg.whyExtra = L; save(true); render(); }
  });
  function renderCfg() {
    const box = $('#frenoCfg'), f = F(); if (!box || !f) return;
    const dd = r => (r.days || []).map(d => DAYS[d]).join(' ');
    const modeTxt = { auto: 'No pregunta', ask: 'Lo marcas al salir', split: 'Coche en una de las dos mitades del día', place: 'Al llegar allí no cuenta' };
    const b = bikeCalc(), bus = f.cfg.bus;
    box.innerHTML = `<div class="card"><h3>Tus rutinas</h3><p class="hint" style="margin-top:0">Viajes que no cuentan y en los que no te pregunta.</p>
      ${f.routines.length ? f.routines.map(r => `<label class="frt"><span><b>${esc((r.icon || '🔁') + ' ' + r.name)}</b><small>${esc([dd(r), r.from && r.to && !(r.from === '00:00' && r.to === '23:59') ? r.from + '–' + r.to : '', modeTxt[r.mode] || ''].filter(Boolean).join(' · '))}${r.note ? ' · ' + esc(r.note) : ''}</small></span><input type="checkbox" class="tog" data-rt="${esc(r.id)}"${r.on !== false ? ' checked' : ''}></label>`).join('')
        : '<p class="hint">Aún no hay rutinas guardadas. Se guardan en tus datos privados.</p>'}
      ${(() => { const L = legs(Date.now() - 60 * 864e5), S = legStats(L); return S.length ? `<div class="frt"><span><b>📍 Casa ⇄ trabajo (últimos 60 días)</b><small>${S.map(x => `${MODE[x.mode] || x.mode}: ${x.min} min (${x.n} vez${x.n > 1 ? 'es' : ''})`).join(' · ')} · lo ve el iPhone al salir y llegar</small></span></div>` : ''; })()}
      ${bus ? `<div class="frt"><span><b>🚌 Tu bus</b><small>${bus.line ? 'Línea ' + esc(bus.line) + ' · ' : ''}${(bus.days || []).map(d => DAYS[d]).join(' ')} ${esc(bus.time)} · parada a ${bus.stopMin || 0} min · ${eur(f.cfg.busPrice)} la ida</small></span></div>` : ''}</div>
      ${(() => { const L = Object.values(f.shops || {}).map(S => ({ S, st: shopStats(S) })).filter(x => x.st.n).sort((a, b) => b.st.n - a.st.n);
        return L.length ? `<div class="card"><h3>Dónde compras</h3><p class="hint" style="margin-top:0">Lo aprende la app de tus paradas y de tus respuestas.</p>${L.slice(0, 8).map(({ S, st }) => `<div class="frt"><span><b>🛒 ${esc(S.name)}</b><small>${st.n} ${st.n === 1 ? 'vez' : 'veces'} · sueles estar ${st.med} min${st.medYes ? ' · compra grande: ~' + st.medYes + ' min' : ''} · ${Object.entries(st.days).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([d]) => DAYN[d]).join(', ')} · pregunta desde ${shopTh(S)} min</small></span></div>`).join('')}</div>` : ''; })()}
      <div class="card"><h3>Tus motivos</h3><p class="hint" style="margin-top:0">Motivos tuyos que salen al preguntarte «¿para qué sales?». No cuentan como viaje libre.</p>
      ${extras().map(e => `<div class="frt"><span><b>${esc(extraLabel(e))}</b></span><button class="flink" data-xdel="${esc(e.id)}">Quitar</button></div>`).join('') || '<p class="hint">Aún no tienes motivos propios.</p>'}
      <div class="frow"><input id="frenoXName" placeholder="Por ejemplo: recoger a alguien" maxlength="40" style="flex:1"><button data-xadd="1">Añadir</button></div></div>
      <div class="card"><h3>Reglas</h3>
      <label class="frow">Viajes libres por semana<input type="number" min="1" max="50" data-cfg="quota" value="${f.cfg.quota}"></label>
      <label class="frow">Andando, máximo al día (min)<input type="number" min="0" max="300" data-cfg="walkMaxMin" value="${f.cfg.walkMaxMin}"></label>
      <label class="frow">Andando si es menos de (km)<input type="number" min="0" max="20" step="0.5" data-cfg="walkKm" value="${f.cfg.walkKm}"></label>
      <label class="frow">Bus, precio de la ida (€)<input type="number" min="0" max="10" step="0.05" data-cfg="busPrice" value="${f.cfg.busPrice}"></label>
      <label class="frow">Tengo el abono<input type="checkbox" class="tog" data-cfg="hasBono"${f.cfg.hasBono ? ' checked' : ''}></label>
      <label class="frow">Abono 30 días ilimitado (€)<input type="number" min="0" max="200" step="1" data-cfg="busMonthly" value="${f.cfg.busMonthly}"></label>
      ${busHtml()}</div>
      <div class="card"><h3>¿Me compro la bici eléctrica?</h3>
      ${b ? `<div class="fnums"><div><b>${b.pct} %</b><small>de tus viajes son de menos de 5 km</small></div><div><b class="ok">${eur(Math.round(b.yearEur))}</b><small>al año si haces la mitad en bici</small></div></div>
        <div class="fbar" style="height:14px"><i style="width:${Math.min(100, b.saved / b.price * 100)}%;background:var(--ok)"></i></div>
        <div class="row2 fsub small"><span>Llevas ${eur(b.saved)} en la hucha</span><span>${b.months != null ? 'pagada en ~' + b.months + ' meses' : ''}</span></div>`
        : '<p class="hint">Cuando haya viajes de las últimas 4 semanas, aquí verás cuánto te ahorraría.</p>'}
      <div class="fsub small">${Object.entries(f.alt.reduce((o, a) => (o[a.k] = (o[a.k] || 0) + (a.eur || 0), o), {})).map(([k, v]) => esc(ALT[k] || k) + ' +' + eur(v)).join(' · ')}</div>
      <label class="frow">Precio de la bici (€)<input type="number" min="0" max="10000" step="50" data-cfg="ebikePrice" value="${f.cfg.ebikePrice}"></label>
      <label class="frow">Ya la tengo<input type="checkbox" class="tog" data-cfg="hasEbike"${f.cfg.hasEbike ? ' checked' : ''}></label>
      <p class="hint">Lo ahorrado = gasoil y desgaste del viaje en coche (unos ${fmt(perKm(), 2)} €/km; el seguro y los impuestos se pagan igual), menos el bus si vas en bus.</p></div>`;
  }

  sheet.addEventListener('click', e => { if (e.target.dataset.close) sheet.hidden = true; });

  // Para el panel de datos y para probar
  window.VoyagerFreno = { render, busMonth, susDays, legs, legStats, loadUbi, weekTrips, libres, plant, savings, bikeCalc, guessDest, ask: o => { cur = Object.assign(cur || { id: 'prueba', t: Date.now(), here: here(), dest: guessDest(here()) }, o || {}); ask(); }, coldShort, costToast, pendingQ, checkStops, onEnd, placeKind };
  const boot = () => { if (!db()) return setTimeout(boot, 500); render(); setTimeout(() => loadUbi(), 6000); };
  boot();
  window.addEventListener('voyager-tab', () => { render(); loadUbi(); });
})();
