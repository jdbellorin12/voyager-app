// App del Chrysler Grand Voyager 2.5 CRD
(() => {
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtKm = n => n == null || isNaN(n) ? '—' : Math.round(n).toLocaleString('es-ES') + ' km';
  const fmtEur = n => n == null || isNaN(n) ? '' : Number(n).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
  const fmtDate = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const ymd = t => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
  const addMonths = (d, m) => { const x = new Date(d + 'T12:00:00'); x.setMonth(x.getMonth() + m); return x.toISOString().slice(0, 10); };

  // ---------- Datos ----------
  const KEY = 'voyager.v1';
  const DEFAULTS = {
    car: {
      model: 'Chrysler Grand Voyager 2.5 CRD LX', plate: '', fuel: 'Diésel turbo',
      year: 2002, firstReg: '2005-07-10', tank: 65, kmPerMonth: 1580,
      itvDue: '2027-01-07', insurer: '', insuranceDue: '2027-02-28',
      opacityLimit: 3.0,
    },
    maint: [
      { id: 'aceite', name: 'Aceite y filtro de aceite', km: 15000, months: 12, last: null },
      { id: 'gasoil', name: 'Filtro de gasoil', km: 20000, months: 24, last: null },
      { id: 'aire', name: 'Filtro de aire', km: 20000, months: 24, last: null },
      { id: 'habitaculo', name: 'Filtro de habitáculo', km: 20000, months: 12, last: null },
      { id: 'frenos', name: 'Líquido de frenos', km: null, months: 24, last: null },
      { id: 'anticongelante', name: 'Anticongelante', km: null, months: 48, last: null },
      { id: 'distribucion', name: 'Correa de distribución', km: null, months: null, last: null, note: 'Preguntar a Javi el intervalo y cuándo se cambió.' },
    ],
    log: [
    ],
    dtcHistory: [],
    dtcEvents: [],
    battery: [],
    trips: [],
    itvChecks: {},
    destinations: [],
    savedRoutes: {},
    parkingEdits: {},
    turns: [],
    bumps: [],
    sounds: [],
    diary: [],
  };

  let db;
  try { db = JSON.parse(localStorage.getItem(KEY)) || null; } catch { db = null; }
  if (!db) db = structuredClone(DEFAULTS);
  // Rellenar campos nuevos si la copia guardada es antigua
  for (const k of Object.keys(DEFAULTS)) if (db[k] == null) db[k] = structuredClone(DEFAULTS[k]);
  // Javi: aceite cada 15.000 km o cada año (antes ponía 10.000)
  { const o = db.maint.find(m => m.id === 'aceite'); if (o && o.km === 10000) o.km = 15000; }
  let onSaved = () => {};
  // v83 (22/12/2026): el hueco que el iPhone da a una web (unos 2,6 millones de letras) estaba casi lleno, y más de la
  // mitad eran los tramos medidos de las calles. Ahora esos tramos viven en el almacén grande del aparato (IndexedDB) y
  // aquí queda el resto. Solo se quitan de aquí cuando ya consta que se han guardado allí. Al sincronizar van juntos.
  const Big = (() => {
    let p = null;
    const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open('voyager-big', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
    const tx = async (mode, f) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error); }); };
    return { get: k => tx('readonly', o => o.get(k)), put: (k, v) => tx('readwrite', o => o.put(v, k)), del: k => tx('readwrite', o => o.delete(k)) };
  })();
  let roadsSafe = false, roadsTimer = null, fullT = 0;
  const persistDb = () => {
    try { localStorage.setItem(KEY, JSON.stringify(roadsSafe ? { ...db, roads: undefined } : db)); setFull(false); return true; }
    catch { setFull(true); spare(); return false; }
  };
  const save = (opts = {}) => { if (!opts.keepTime) db.updated = Date.now(); persistDb(); onSaved(); };
  // Si aun así no cupiera: se avisa (antes la app callaba) y se guarda una copia de todo en el almacén grande
  function setFull(on) {
    if (!on && !fullT) return;
    fullT = on ? Date.now() : 0; let el = document.getElementById('fullBar');
    if (!el) { el = document.createElement('div'); el.id = 'fullBar'; el.textContent = 'La memoria de la app está llena. Guardo una copia de reserva: avisa a Claude.'; document.body.append(el); }
    el.hidden = !on;
  }
  let spareTimer = null;
  function spare() { clearTimeout(spareTimer); spareTimer = setTimeout(() => { Big.put('reserva', { t: Date.now(), db: { ...db, roads: undefined }, trip }).catch(() => {}); }, 1500); }
  // Tramos de calles: de cada uno se queda la copia con más pasadas; como mucho MAXROADS (sobran antes los de una sola pasada y más viejos)
  const MAXROADS = 15000;
  function joinRoads(other) {
    const R = db.roads = db.roads || {}; let ch = false;
    for (const [k, c] of Object.entries(other || {})) { const m = R[k]; if (!m || (c.n || 0) > (m.n || 0)) { R[k] = c; ch = true; } }
    return pruneRoads() || ch;
  }
  function pruneRoads() {
    const R = db.roads || {}, ks = Object.keys(R); if (ks.length <= MAXROADS) return false;
    const w = k => (R[k].n > 1 ? 1e12 : 0) + (R[k].t || 0);
    ks.sort((a, b) => w(a) - w(b) || (a < b ? -1 : 1)).slice(0, ks.length - MAXROADS).forEach(k => delete R[k]);
    return true;
  }
  function saveRoads(now) {
    clearTimeout(roadsTimer);
    const go = () => Big.put('roads', db.roads || {}).then(() => { roadsSafe = true; }, () => { if (roadsSafe) { roadsSafe = false; persistDb(); } });
    if (now) return go(); roadsTimer = setTimeout(go, 3000);
  }
  const roadsReady = (async () => {
    try { joinRoads(await Big.get('roads')); await saveRoads(true); if (roadsSafe) persistDb(); window.dispatchEvent(new Event('voyager-shape')); } catch {}
    try { const r = await Big.get('reserva'); if (r && r.db) {
      mergeData(r.db); if (r.trip && !db.trips.some(x => x.id === 't' + r.trip.start) && (!trip || !tripMoved(trip) || (trip.start === r.trip.start && trip.pts.length < r.trip.pts.length))) { trip = r.trip; persistTrip(); }
      if (persistDb()) await Big.del('reserva'); } } catch {}
  })();
  // Ajustes de la forma del coche en 3D (car3d.js); viajan con el resto de datos al sincronizar
  window.VoyagerShape = { get: () => db.car.shape || null, set: v => { db.car.shape = v || null; save(); } };
  // Intermitentes (turn.js): cruces y costumbres aprendidos; viajan solo con tus datos privados
  window.VoyagerTurnStore = { turns: () => db.turns, car: () => db.car, save: () => { save(); renderTurnInfo(); } };
  // Detecciones extra (extras.js): ruidos, baches, repostaje, aparcamiento; todo a tus datos privados
  window.VoyagerDB = { db: () => db, save: () => save(), saveRoads: () => { pruneRoads(); saveRoads(); save(); }, render: () => render(), km: () => estimatedKm(), today: () => today(),
    addEntry: f => addEntry(f), addDest: (name, query) => { db.destinations.push({ id: 'd' + Date.now(), name, query }); save(); renderDest(); renderDash(); }, maint: () => db.maint.map(m => ({ m, s: maintStatus(m) })), report: () => makeReport() };
  const markDeleted = id => { db.deleted = [...(db.deleted || []), id].slice(-500); };

  function lastKm() {
    const withKm = db.log.filter(e => e.km).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.km - a.km);
    if (!withKm[0]) return null;
    const e = withKm[0], m = /^l(\d{12,})$/.exec(e.id || '');
    // Hora de la lectura: la del apunte si se sabe; si no, el final de ese día
    const t = m ? +m[1] : new Date(e.date + 'T23:59:59').getTime();
    return { km: +e.km, date: e.date, t };
  }
  // Km al mes: si hay reparto por meses (más en verano), se usa; si no, el ritmo fijo
  const monthKm = m => (db.car.kmByMonth && db.car.kmByMonth.length === 12 ? db.car.kmByMonth[m] : db.car.kmPerMonth) || 0;
  const kmYear = () => Array.from({ length: 12 }, (_, m) => monthKm(m)).reduce((a, b) => a + b, 0) || 18000;
  // Km actuales = última lectura real del cuentakilómetros + km de los recorridos hechos después
  function tripsSinceKm() {
    const l = lastKm(); if (!l) return { km: 0, n: 0 };
    const t = db.trips.filter(x => (x.start || 0) > l.t);
    let km = t.reduce((a, x) => a + (+x.km || 0), 0);
    if (trip && trip.start > l.t) km += tripKm(trip);
    return { km, n: t.length + (trip && trip.start > l.t ? 1 : 0) };
  }
  function estimatedKm() {
    const l = lastKm(); if (!l) return null;
    return l.km + tripsSinceKm().km;
  }

  // ---------- Pestañas (v37): Conducir · Viajes · Colección · Coche ----------
  // Dentro de «Coche» van las secciones de antes (Estado, Averías, Libro, Pre-ITV…).
  // v75: cada una va plegada en una línea con resumen (como Colección); showSub(k, true) la abre.
  const SUBS = ['panel', 'dtc', 'tendencias', 'guia', 'libro', 'itv', 'gas', 'informe', 'freno'];
  const FOLD_OF = { panel: 'directo', freno: 'frenocfg' };
  let curTab = null;
  function showSub(k, open) {
    if (!SUBS.includes(k)) k = 'panel';
    $$('#tab-coche .sub').forEach(t => t.classList.toggle('active', t.id === 'tab-' + k));
    if (k === 'dtc') { $$('[data-sub="dtc"], .tabs button[data-tab="coche"]').forEach(b => b.classList.remove('alert')); }
    try { localStorage.setItem('voyager.sub', k); } catch {}
    if (k === 'tendencias' && window.VoyagerTrends) window.VoyagerTrends.render();
    if (open) { const f = $(`#tab-coche details.fold[data-fold="${FOLD_OF[k] || k}"]`); if (f && !f.open) f.open = true; }
  }
  function showTab(t, opts = {}) {
    if (SUBS.includes(t)) { showSub(t, true); t = 'coche'; }
    // v81 (Jesús 21/12): la app es solo para conducir y navegar; Viajes y Colección pasan al panel «La Voyager en datos».
    // Coche se queda como menú pequeño (averías por OBD, ruedas y apuntar repostaje o taller).
    if (!['conducir', 'coche'].includes(t)) t = 'conducir';
    const was = curTab; curTab = t;
    $$('.tabs button').forEach(x => x.classList.toggle('active', x.dataset.tab === t));
    $$('main > .tab').forEach(x => x.classList.toggle('active', x.id === 'tab-' + t));
    document.body.dataset.tab = t;
    try { localStorage.setItem('voyager.tab', t); } catch {}
    if (t === 'conducir') { if (was !== 'conducir') openDash(); }
    else if (!$('#dash').hidden) closeDash();
    if (!opts.keepScroll) window.scrollTo(0, 0);
    render();
    window.dispatchEvent(new CustomEvent('voyager-tab', { detail: t }));
  }
  $$('.tabs button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));

  // ---------- Bluetooth ----------
  const status = msg => { const s = $('#btStatus'); s.hidden = !msg; s.style.whiteSpace = 'pre-line'; s.textContent = msg || ''; };
  OBD.on((ev, data) => {
    if (ev === 'status') status(data);
    // Lo que funcionó se guarda también en tus datos (por si el iPad borra lo suyo) con lo que tardó
    if (ev === 'saludo') { db.car.obdProto = Object.assign({}, db.car.obdProto, { sal: data }); }   // v46: qué saludo funciona (también en tus datos)
    if (ev === 'learned' && data.keep !== false) { db.car.obdProto = { id: data.id, dpn: data.dpn, t: Date.now(), sal: (db.car.obdProto || {}).sal }; db.car.obdLog = [{ t: Date.now(), secs: data.secs, log: OBD.getLog() }, ...(db.car.obdLog || [])].slice(0, 20); /* 20 para ver qué hace que el coche acepte el saludo */ save(); }
    if (ev === 'connected') { const secs = (OBD.getLog().slice(-1)[0] || '').split(' s')[0]; status(OBD.ecuOk() ? `Conectado en ${String(secs).replace('.', ',')} s.\n\nDetalles para Claude:\n${OBD.getLog().join('\n')}` : 'El adaptador está conectado, pero el coche no contesta. ¿Está el motor arrancado o el contacto puesto?\n\nDetalles para Claude:\n' + OBD.getLog().join('\n')); $('#btConnect').textContent = 'Conectado ✓'; $('#btConnect').classList.add('on'); startLive(); }
    if (ev === 'disconnected') { $('#btConnect').textContent = 'Conectar OBD'; $('#btConnect').classList.remove('on'); stopLive(); if (bat.run) batteryClose(); status('Adaptador desconectado.'); obdEvent('desc'); if (!obdByHand) autoReconnect(); }
  });
  // Lo que le pasa al OBD durante un viaje (cortes, vueltas, desconexiones, pausas de la app), para
  // poder ver después por qué se fueron las rpm. Va en el recorrido como obdEv: [segundo, qué, detalle].
  function obdEvent(k, x) {
    if (!trip) return;
    const ev = trip.obdEv || (trip.obdEv = []);
    if (ev.length < 300) ev.push([Math.round((Date.now() - trip.start) / 100) / 10, k, x ?? null]);
  }
  // Si el Bluetooth se cae en marcha, volver a conectar solo (sin lista), cada 5 s durante un minuto
  let obdByHand = false, reconnecting = false, lastHard = 0;
  async function autoReconnect() {
    if (reconnecting || !OBD.supported() || !(trip || !$('#dash').hidden)) return;
    reconnecting = true;
    try {
      for (let i = 0; i < 12 && !OBD.isConnected(); i++) {
        await new Promise(r => setTimeout(r, i || Date.now() - lastHard > 10000 ? 5000 : 2500));
        if (OBD.isConnected() || obdByHand) break;
        try { status('Reconectando el OBD…'); OBD.setHint(db.car.obdProto); await OBD.connect({ silent: true }); obdEvent('reconecta', i + 1); }
        catch { obdEvent('reconecta-fallo', i + 1); }
      }
    } finally { reconnecting = false; }
  }
  $('#btConnect').addEventListener('click', async () => {
    if (OBD.isConnected()) { if (confirm('¿Desconectar el adaptador?')) { obdByHand = true; OBD.disconnect(); } return; }
    obdByHand = false;
    if (!OBD.supported()) { $('#btHelp').showModal(); return; }
    OBD.setHint(db.car.obdProto);
    try { await OBD.connect(); }
    catch (e) {
      if (e && e.name === 'NotFoundError') { status(''); return; } // canceló la ventana
      const head = e.message === 'NO_CHAR' || e.message === 'NO_SERVICES'
        ? 'Ese aparato no parece un adaptador OBD. Prueba a elegir otro de la lista.'
        : 'No se pudo conectar (paso: ' + (e.stage || e.name || '?') + ').';
      const detail = e.detail || (e.stage ? '' : ((e.name || '') + ': ' + (e.message || e)));
      status(head + (detail ? '\n' + detail : '') + '\n\nDetalles para Claude:\n' + OBD.getLog().join('\n'));
    }
  });
  async function needObd() {
    if (OBD.isConnected()) return true;
    if (!OBD.supported()) { $('#btHelp').showModal(); return false; }
    status('Primero pulsa «Conectar OBD».');
    return false;
  }

  // ---------- Panel en directo ----------
  const LIVE = ['rpm', 'coolant', 'load', 'map', 'intake', 'rail'];   // la velocidad del coche no es fiable en esta Voyager: se usa el GPS
  const live = {};
  let liveOn = false, unsupported = new Set();
  function renderGauges() {
    const keys = LIVE.filter(k => !unsupported.has(k));
    const g = keys.map(k => {
      const p = OBD.PIDS[k], v = live[k];
      let cls = '';
      if (k === 'coolant' && v != null) cls = v >= 105 ? 'bad' : v >= 98 ? 'warn' : '';
      return `<div class="gauge ${cls}"><div class="label">${p.label}</div><span class="v">${v ?? '—'}</span><span class="u">${p.unit}</span></div>`;
    });
    const volt = live.volt;
    g.push(`<div class="gauge ${volt != null && (volt < 12 || volt > 14.8) ? 'warn' : ''}"><div class="label">Batería</div><span class="v">${volt != null ? volt.toFixed(1).replace('.', ',') : '—'}</span><span class="u">V</span></div>`);
    $('#gauges').innerHTML = g.join('');
    $('#liveHint').hidden = OBD.isConnected();
    renderDash();
  }
  async function startLive() {
    if (liveOn) return; liveOn = true; unsupported = new Set(deadPids()); vigReset();
    const misses = {};
    let tick = 0, rpmGoneAt = 0, lastRevive = 0;
    while (liveOn && OBD.isConnected()) {
      // Rápidos siempre; lentos cada 5 vueltas
      // Motor parado: se lee la batería muy seguido (unas 10 veces por segundo) durante 2,5 s
      // y solo luego las rpm, para pillar la bajada de tensión justo al arrancar.
      const off = !(live.rpm > 500) && !(live.volt >= 13.3);
      if (off) {
        const t0 = Date.now();
        while (liveOn && OBD.isConnected() && Date.now() - t0 < 2500) {
          const vv = await OBD.readVoltage(); if (vv == null) break;
          live.volt = vv; batteryTrack(vv);
          if (vv >= 13.3) break;                     // ya carga el alternador: ha arrancado
        }
      }
      const slow = !off && tick % 5 === 0;
      if (tick % 600 === 599) unsupported = new Set();   // de vez en cuando, volver a probar lo que no contestó
      const keys = slow ? LIVE : ['rpm'];
      for (const k of keys) {
        if (unsupported.has(k)) continue;
        const v = await OBD.readPid(k);
        if (k === 'rpm') {
          // Vigilante de las rpm: si el motor iba en marcha y dejan de llegar, se apunta y se vuelve a
          // saludar al coche sin esperar (antes se quedaba sin rpm hasta que volvía por casualidad)
          const running = (live.rpm > 500) || live.volt >= 13.3 || (gps && Date.now() - gps.t < 5000 && gps.speed > 5);
          if (v == null && running && !rpmGoneAt) { rpmGoneAt = Date.now(); obdEvent('corte', (OBD.getRaw().rpm || '').slice(0, 30)); }
          if (v != null && rpmGoneAt) { obdEvent('vuelve', Math.round((Date.now() - rpmGoneAt) / 100) / 10); rpmGoneAt = 0; }
          if (v == null && rpmGoneAt && Date.now() - rpmGoneAt > 2500 && Date.now() - lastRevive > 8000) {
            lastRevive = Date.now(); obdEvent('saludo');
            const ok = await OBD.revive(); obdEvent(ok ? 'saludo-ok' : 'saludo-fallo');
            // v83: si el coche no acepta el saludo, no se insiste (el 17 y el 21/12 se quedó sin rpm hasta el final):
            // se corta el Bluetooth y se vuelve a conectar de cero, reiniciando el adaptador. Como mucho, una vez por minuto.
            if (!ok && Date.now() - lastHard > 60000) { lastHard = Date.now(); obdEvent('reinicio'); OBD.hardReset(); break; }
            if (!ok) await new Promise(r => setTimeout(r, 3000));   // v47: silencio antes de volver a preguntar
          }
          if (v != null) live.rpmT = Date.now();
        }
        if (v == null) { if (k === 'rpm') live.rpm = null; misses[k] = (misses[k] || 0) + 1; if (misses[k] >= 3 && k !== 'rpm') { unsupported.add(k); deadPids(k, true); } }   // las rpm siempre: sin ellas no se sabe si el motor arranca
        else { misses[k] = 0; live[k] = v; deadPids(k, false); }
      }
      // Batería: con el motor parado se lee en cada vuelta para pillar la bajada al arrancar
      const engineOn = live.rpm != null && live.rpm > 500;
      if (slow || (!engineOn && !off)) { const vv = await OBD.readVoltage(); if (vv != null) live.volt = vv; batteryTrack(vv); }
      else if (off) batteryTrack(null);
      if (live.rpm != null) window.dispatchEvent(new CustomEvent('voyager-obd', { detail: { rpm: live.rpm } }));
      tripTick();
      vigRing();
      if (!slow) await vigTick();   // en las vueltas rápidas, para no alargar las lentas
      renderGauges();
      tick++;
      await new Promise(r => setTimeout(r, off ? 20 : 300));
    }
    liveOn = false;
  }
  // Datos que este coche no da (se recuerdan para no perder segundos preguntándolos en cada conexión)
  function deadPids(k, dead) {
    let s = []; try { s = JSON.parse(localStorage.getItem('voyager.obdDead')) || []; } catch {}
    if (k == null) return s;
    const n = dead ? [...new Set([...s, k])] : s.filter(x => x !== k);
    if (n.length !== s.length) try { localStorage.setItem('voyager.obdDead', JSON.stringify(n)); } catch {}
    return n;
  }
  function stopLive() { liveOn = false; vig.on = false; renderGauges(); renderVig(); }

  // ---------- Recorridos (OBD + GPS) ----------
  const TRIP_KEY = 'voyager.trip';
  let trip = null, geoWatch = null, gps = null, gpsError = '';
  try { trip = JSON.parse(localStorage.getItem(TRIP_KEY)) || null; } catch { trip = null; }
  const persistTrip = () => { try { trip ? localStorage.setItem(TRIP_KEY, JSON.stringify(trip)) : localStorage.removeItem(TRIP_KEY); } catch { setFull(true); spare(); } };
  const fmt1 = n => (Math.round(n * 10) / 10).toLocaleString('es-ES');

  function startGps() {
    if (!navigator.geolocation || geoWatch != null) return;
    geoWatch = navigator.geolocation.watchPosition(p => {
      const c = p.coords;
      gpsError = '';
      gps = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, t: p.timestamp, ms: c.speed != null && c.speed >= 0 ? c.speed : null,
        speed: c.speed != null && c.speed >= 0 ? Math.round(c.speed * 3.6) : null,
        heading: c.heading != null && !isNaN(c.heading) && c.heading >= 0 ? c.heading : null, alt: c.altitude != null ? c.altitude : null, altAcc: c.altitudeAccuracy };
      onGps();
      window.dispatchEvent(new CustomEvent('voyager-gps', { detail: gps }));
    }, err => {
      gps = null;
      gpsError = err && err.code === 1 ? 'Sin permiso de ubicación' : 'Sin señal GPS';
      renderTrip(); renderDash();
    }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
  }
  function stopGps() { if (geoWatch != null) navigator.geolocation.clearWatch(geoWatch); geoWatch = null; }

  // ---------- Consumo estimado ----------
  // El coche no da caudal de gasoil por OBD, así que se calcula con física sencilla:
  // gasoil para mover la furgoneta (peso, rozamiento, aire, acelerones) + gasto del motor por vueltas.
  // Se puede afinar con fuelFactor comparando con repostajes de lleno a lleno.
  const FUEL = { mass: 2215, crr: 0.011, cda: 1.0, rho: 1.2, eff: 0.30, jPerL: 36e6, idleLh: 0.9, idleRpm: 860 };
  const fuel = { lastT: null, lastV: null, lh: 0, push: null, lastPush: null };
  // Consumo OFICIAL (Jesús 19/12: «cada vez me das un número diferente»): litros echados ÷ km del cuentakilómetros,
  // sumando todos los tramos de depósito lleno a depósito lleno. Es la misma cuenta que el panel «La Voyager en datos».
  // cal = cuánto hay que multiplicar los litros que estima la app en cada viaje para que cuadren con lo repostado.
  function officialFuel() {
    // Antes de la v80 no se apuntaba si era lleno: el del 1/12/2026 (80 € en Alcampo) no lo fue (Jesús 20/12).
    const OLD_NOT_FULL = ['l1796134428110'];
    // Entre dos repostajes llenos se suman TODOS los litros echados, también los de a medias (Jesús 20/12: no siempre puede llenar).
    const isFull = l => l.km && l.liters && l.full !== false && !OLD_NOT_FULL.includes(l.id);
    const ALL = db.log.filter(l => l.type === 'repostaje' && (l.liters > 0 || l.cost > 0))
      .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.km || 0) - (b.km || 0));
    const R = ALL.filter(isFull);
    const day = ms => { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    let km = 0, l = 0, kmE = 0, lE = 0, from = null, to = null;
    for (let i = 1; i < R.length; i++) {
      const a = R[i - 1], b = R[i], k = b.km - a.km; if (k < 50 || k > 3000) continue;
      const pr = b.cost && b.liters ? b.cost / b.liters : a.cost && a.liters ? a.cost / a.liters : 1.6;
      km += k; l += ALL.slice(ALL.indexOf(a) + 1, ALL.indexOf(b) + 1).reduce((s, x) => s + (x.liters > 0 ? x.liters : x.cost / pr), 0);
      from = from || a.date; to = b.date;
      const tt = (db.trips || []).filter(t => t.start && t.fuelL != null && day(t.start) > a.date && day(t.start) <= b.date);
      const ke = tt.reduce((s, t) => s + (t.km || 0), 0);
      if (ke > 20) { kmE += k; lE += tt.reduce((s, t) => s + t.fuelL, 0) * k / ke; }
    }
    const ref = (db.car.fuelRef && db.car.fuelRef.l100) || 8.5;
    if (!km) return { l100: ref, real: false, cal: 1 };
    const cal = lE > 0 ? (l * kmE / km) / lE : 1;
    return { l100: l / km * 100, real: true, km, from, to, cal: cal > 0.5 && cal < 1.6 ? cal : 1 };
  }
  function fuelPrice() {
    if (db.car.fuelPrice) return { p: db.car.fuelPrice, src: 'tu precio' };
    const r = db.log.filter(l => l.type === 'repostaje' && l.liters > 0 && l.cost > 0).sort((a, b) => (b.date > a.date ? 1 : -1))[0];
    if (r) return { p: r.cost / r.liters, src: 'tu último repostaje' };
    if (db.car.fuelPriceNear) return { p: db.car.fuelPriceNear, src: 'gasolinera más barata cerca' };
    return { p: 1.45, src: 'precio medio aproximado' };
  }
  // Lo que cuesta el coche por km además del gasoil: taller, piezas, ITV... desde que es tuyo, más el seguro
  function otherPerKm() {
    const buy = db.log.find(l => l.type === 'compra');
    const since = buy ? buy.date : null;
    const kms = db.log.map(l => l.km).filter(k => k > 0);
    const kmNow = Math.max(estimatedKm() || 0, ...kms);
    // Km el día de la compra: si no se apuntó, se calcula hacia atrás desde la primera lectura posterior
    let km0 = buy && buy.km ? buy.km : null;
    if (km0 == null && buy) {
      const after = db.log.filter(l => l.km > 0 && l.date >= buy.date).sort((x, y) => x.date < y.date ? -1 : 1)[0];
      if (after) {
        let back = 0; const d = new Date(buy.date + 'T12:00:00'), end = new Date(after.date + 'T12:00:00');
        while (d < end) { back += monthKm(d.getMonth()) / 30.4; d.setDate(d.getDate() + 1); }
        km0 = after.km - back;
      }
    }
    if (km0 == null) km0 = Math.min(...kms);
    const driven = kmNow - km0;
    const spent = db.log.filter(l => l.cost > 0 && l.type !== 'repostaje' && l.type !== 'compra' && (!since || l.date >= since))
      .reduce((s, l) => s + l.cost, 0);
    const yearly = (db.car.insuranceCost || 0) / kmYear();
    const shop = driven > 500 ? spent / driven : 0;
    // Lo que se "gasta" del precio de compra: se reparte entre los km que se piensa hacer con ella
    const buyPrice = db.car.purchasePrice || 0, years = db.car.keepYears || 4, resale = db.car.resaleValue || 0;
    const loss = buyPrice > 0 ? Math.max(0, buyPrice - resale) / (kmYear() * years) : 0;
    // Si hay cuentas reales (Money Lover): lo que cuesta usarlo sin el gasoil, por km, desde la compra
    const ref = db.car.costRef;
    if (ref && ref.km > 1000 && ref.nonFuel > 0) {
      const real = ref.nonFuel / ref.km;
      return { perKm: real + loss, shop: real, yearly: 0, loss, driven: ref.km, spent: ref.nonFuel, km0, src: 'Money Lover ' + ref.date };
    }
    return { perKm: shop + yearly + loss, shop, yearly, loss, driven, spent, km0 };
  }
  function fuelStep() {
    if (!gps || gps.ms == null) return;
    const t = gps.t, v = gps.ms;
    const dt = fuel.lastT ? (t - fuel.lastT) / 1000 : 0;
    const vPrev = fuel.lastV;
    fuel.lastT = t; fuel.lastV = v;
    if (!(dt > 0.3 && dt < 10) || vPrev == null) return;
    const a = Math.max(-3, Math.min(3, (v - vPrev) / dt));
    const vm = (v + vPrev) / 2;
    fuel.acc = (fuel.acc || 0) * 0.5 + a * 0.5; fuel.accT = t;
    driveEvents(a, dt);
    const rpm = OBD.isConnected() && live.rpm ? live.rpm : (vm > 0.5 ? 1600 : FUEL.idleRpm);
    const force = FUEL.mass * a + FUEL.mass * 9.81 * FUEL.crr + 0.5 * FUEL.rho * FUEL.cda * vm * vm;
    const watts = Math.max(0, force * vm);
    let lh = FUEL.idleLh * rpm / FUEL.idleRpm + watts / (FUEL.eff * FUEL.jPerL) * 3600;
    if (force < 0 && rpm > 1100) lh = 0;            // frenando con marcha metida: el diésel corta la inyección
    lh *= db.car.fuelFactor || 1;
    const liters = lh * dt / 3600;
    fuel.lh = fuel.lh * 0.6 + lh * 0.4;             // suavizado para que no baile
    if (trip) { trip.fuelL = (trip.fuelL || 0) + liters; }
    // Acelerón: mientras se gana velocidad con ganas
    if (a > 0.4 && vm > 1) {
      if (!fuel.push) fuel.push = { L: 0, t0: t, v0: vPrev };
      fuel.push.L += liters;
    } else if (fuel.push) {
      if (t - fuel.push.t0 > 1500) fuel.lastPush = { L: fuel.push.L, eur: fuel.push.L * fuelPrice().p, from: Math.round(fuel.push.v0 * 3.6), to: Math.round(vPrev * 3.6) };
      fuel.push = null;
    }
  }

  // v83: el viaje se cierra solo. Antes, si aparcabas y dejabas la app abierta, seguía contando (hasta 21 horas) y juntaba
  // dos viajes en uno. Ahora, tras 20 min sin moverse, se cierra a la hora en que paraste y el siguiente empieza aparte.
  const STILL = 20 * 60000;
  function lastMove(t) {
    const P = t.pts || []; if (!P.length) return t.start;
    let i = P.length - 1; const e = P[i]; while (i > 0 && distKm(P[i - 1][0], P[i - 1][1], e[0], e[1]) < 0.08) i--;
    return P[i][2];
  }
  function autoEnd() {
    if (!trip) return;
    const last = Math.max(trip.start, trip.movT || lastMove(trip));
    if (Date.now() - last < STILL) return;
    stopTrip(last + 60000); if (!$('#dash').hidden) startTrip(true);
  }
  // Minutos de verdad de un viaje ya guardado: sin los ratos de más de 20 min en el mismo sitio
  function realMins(t) {
    const P = (t.pts || []).filter(p => p[2]), end = t.start + t.mins * 60000; if (P.length < 2) return t.mins;
    let a = P[0], out = Math.max(0, a[2] - t.start > STILL ? a[2] - t.start : 0);
    for (const p of P) if (distKm(a[0], a[1], p[0], p[1]) > 0.08) { if (p[2] - a[2] > STILL) out += p[2] - a[2]; a = p; }
    if (end - a[2] > STILL) out += end - a[2];
    return Math.max(1, Math.round(t.mins - out / 60000));
  }

  function onGps() {
    fuelStep();
    if (trip && ((gps && gps.speed > 5 && gps.acc <= 60) || live.speed > 5)) trip.movT = Date.now();   // también si el GPS se pierde pero el coche dice que anda
    if (trip && gps && gps.acc <= 60) {
      const last = trip.pts[trip.pts.length - 1];
      const d = last ? distKm(last[0], last[1], gps.lat, gps.lon) : 0;
      if (!last || d >= 0.025 || gps.t - last[2] >= 15000) {
        if (last && d < 3) trip.gpsDist += d;          // descarta saltos raros
        trip.pts.push([+gps.lat.toFixed(5), +gps.lon.toFixed(5), gps.t, gps.speed, live.speed ?? null, live.rpm ?? null, live.volt ?? null, gps.alt != null ? Math.round(gps.alt) : null]);
        persistTrip();
      }
    }
    renderTrip(); renderDash();
  }

  function tripAnHtml(an) {
    if (!an) return '';
    const L = [];
    if (an.idleMin >= 0.5) L.push(`Parado con el motor en marcha ${fmt1(an.idleMin)} min (${an.idleEur.toFixed(2).replace('.', ',')} €)`
      + (an.idleRpm ? ` · ralentí ${an.idleRpm} rpm ${an.idleSd != null && an.idleSd > 40 ? '<b>que baila</b>' : 'estable'}` : ''));
    const e = an.ev || {};
    const evs = [e.brake ? `${e.brake} frenazo${e.brake > 1 ? 's' : ''}` : '', e.accel ? `${e.accel} acelerón${e.accel > 1 ? 'es' : ''}` : '', e.corner ? `${e.corner} curva${e.corner > 1 ? 's' : ''} fuerte${e.corner > 1 ? 's' : ''}` : ''].filter(Boolean);
    L.push(evs.length ? evs.join(' · ') : 'Conducción suave');
    if (an.climb || an.descent) L.push(`Subidas ${an.climb} m · bajadas ${an.descent} m`);
    if (an.upMin >= 0.5) L.push(`${fmt1(an.upMin)} min con la marcha corta (subir antes ahorra)`);
    if (an.lugMin >= 0.5) L.push(`${fmt1(an.lugMin)} min con la marcha larga y el motor muy bajo`);
    const slip = clutchSlip(an);
    if (slip) L.push(`<b>Ojo:</b> en ${slip}.ª, al acelerar, el motor sube más de lo que avanza el coche. Si se repite, puede ser el embrague.`);
    if (an.vib != null) L.push(`Vibración parado: ${String(an.vib).replace('.', ',')}`);
    return L.map(x => `<div class="hint">${x}</div>`).join('');
  }
  const fmtV = v => v.toFixed(1).replace('.', ',') + ' V';
  // ---------- Batería ----------
  // Reposo (motor parado), bajada al arrancar y carga en marcha. Una entrada por arranque en db.battery.
  const bat = { off: [], run: null, startT: null };
  function batteryTrack(v) {
    // En marcha si hay rpm o si el alternador ya carga (más de 13,3 V)
    const now = Date.now(), on = (live.rpm != null && live.rpm > 500) || (v != null && v >= 13.3) || (v == null && live.volt >= 13.3);
    bat.offN = on ? 0 : (bat.offN || 0) + 1;
    if (!on) {
      if (bat.run && bat.offN < 4) return;          // una lectura mala de rpm no es que se haya parado
      if (bat.run) batteryClose();
      if (v != null) { bat.off.push([now, v]); bat.off = bat.off.filter(x => now - x[0] < 120000); }
      return;
    }
    if (!bat.run) {
      const recent = bat.off.filter(x => now - x[0] < 15000);
      const before = bat.off.filter(x => now - x[0] >= 4000);
      bat.run = {
        id: 'b' + now, date: today(), t: now,
        // Reposo: la mejor lectura antes de arrancar (los calentadores y la luz bajan la tensión un rato)
        rest: before.length ? Math.max(...before.map(x => x[1])) : null,
        samples: recent.length,
        crank: recent.length ? Math.min(...recent.map(x => x[1])) : null,
        sum: 0, n: 0, min: null, max: null,
      };
      bat.off = [];
      return;
    }
    // En marcha: se cuenta a partir de 30 s, cuando el alternador ya carga
    if (v != null && now - bat.run.t > 30000) {
      const r = bat.run; r.sum += v; r.n++;
      r.min = r.min == null ? v : Math.min(r.min, v); r.max = r.max == null ? v : Math.max(r.max, v);
      if (r.n % 20 === 0) batterySave(false);
    }
  }
  function batterySave(final) {
    const r = bat.run; if (!r) return;
    const e = { id: r.id, date: r.date, t: r.t, rest: r.rest, crank: r.crank,
      run: r.n ? Math.round(r.sum / r.n * 100) / 100 : null, runMin: r.min, runMax: r.max, mins: Math.round((Date.now() - r.t) / 60000) };
    db.battery = (db.battery || []).filter(x => x.id !== e.id);
    db.battery.unshift(e); db.battery = db.battery.slice(0, 120);
    if (trip) trip.bat = e;
    if (final) save();
  }
  // Prueba guiada: con el contacto puesto y el motor parado, se pulsa y se arranca
  let batTest = null;
  function batTestVerdict(e, charge) {
    const L = [], fv = x => x.toFixed(1).replace('.', ',') + ' V';
    let worst = 'ok';
    const mark = c => { if (c === 'bad' || (c === 'warn' && worst === 'ok')) worst = c; };
    if (e.rest != null) { const c = e.rest >= 12.4 ? 'ok' : e.rest >= 12.0 ? 'warn' : 'bad'; mark(c); L.push(`Parado: ${fv(e.rest)} ${c === 'ok' ? '(bien cargada)' : c === 'warn' ? '(algo descargada)' : '(descargada)'}`); }
    if (e.crank != null) { const c = e.crank >= 10.0 ? 'ok' : e.crank >= 9.6 ? 'warn' : 'bad'; mark(c); L.push(`Al arrancar bajó a ${fv(e.crank)} ${c === 'ok' ? '(bien)' : c === 'warn' ? '(justa: vigilar)' : '(floja: cambiarla pronto)'}`); }
    else L.push('No pude medir la bajada al arrancar: prueba otra vez.');
    if (charge != null) { const c = charge >= 13.5 && charge <= 14.8 ? 'ok' : 'warn'; mark(c); L.push(`En marcha carga ${fv(charge)} ${c === 'ok' ? '(alternador bien)' : '(que miren el alternador)'}`); }
    const head = worst === 'ok' ? '✅ Batería bien' : worst === 'warn' ? '⚠️ Batería justa' : '❌ Batería floja';
    return `<p class="${worst === 'ok' ? '' : worst}"><b>${head}</b></p><ul>${L.map(x => `<li>${x}</li>`).join('')}</ul>`;
  }
  $('#batTest') && $('#batTest').addEventListener('click', () => {
    const out = $('#batTestResult');
    if (!OBD.isConnected()) { out.innerHTML = '<p class="warn">Primero conecta el OBD con la llave en contacto.</p>'; return; }
    if (live.rpm > 500 || live.volt >= 13.3) { out.innerHTML = '<p class="warn">El motor ya está en marcha. Apágalo, deja la llave en contacto unos segundos y vuelve a pulsar.</p>'; return; }
    batTest = { t0: Date.now() };
    out.innerHTML = '<p><b>Arranca ahora</b> (espera a que se apague el testigo de los calentadores). Tienes 30 segundos.</p>';
    const poll = setInterval(() => {
      if (!batTest) { clearInterval(poll); return; }
      const r = bat.run;
      if (r && r.t > batTest.t0 && Date.now() - r.t > 12000) {
        const charge = live.volt; clearInterval(poll); batTest = null;
        out.innerHTML = batTestVerdict(r, charge);
      } else if (!r && Date.now() - batTest.t0 > 30000) { clearInterval(poll); batTest = null; out.innerHTML = '<p class="warn">No he visto arrancar el motor. Vuelve a probar.</p>'; }
      else if (r && r.t > batTest.t0) out.innerHTML = '<p>Arrancado. Midiendo la carga unos segundos…</p>';
    }, 500);
  });
  function batteryClose() { batterySave(true); bat.run = null; }

  // ---------- Marcha, ralentí, embrague y conducción ----------
  // Velocidad "de ahora": el GPS llega con algo de retraso, así que se adelanta con la aceleración
  function speedNow() {
    if (!gps || gps.speed == null) return null;
    const dt = Math.max(0, Math.min(2, (Date.now() - gps.t) / 1000));
    return Math.max(0, gps.speed + (fuel.acc || 0) * 3.6 * dt);
  }
  // La marcha no cambia por una sola lectura, y si un momento no cuadra (embrague pisado) se mantiene 2,5 s
  const gearSt = { g: null, cand: null, candN: 0, lastT: 0 };
  function updateGear() {
    const g = gearOf(speedNow(), OBD.isConnected() ? live.rpm : null), now = Date.now();
    if (g) {
      if (g === gearSt.g) { gearSt.lastT = now; gearSt.candN = 0; }
      else {
        if (g === gearSt.cand) gearSt.candN++; else { gearSt.cand = g; gearSt.candN = 1; }
        if (gearSt.candN >= 2 || gearSt.g == null) { gearSt.g = g; gearSt.lastT = now; gearSt.candN = 0; }
      }
    } else if (now - gearSt.lastT > 2500) gearSt.g = null;
    return gearSt.g;
  }
  const newStats = () => ({ idleS: 0, idle: { n: 0, sum: 0, sq: 0, min: null, max: null }, gearS: {}, upS: 0, lugS: 0,
    gr: {}, ev: { brake: 0, accel: 0, corner: 0 }, climb: 0, descent: 0, altRef: null, vib: { n: 0, sq: 0 }, evT: {} });
  function statTick(dt) {
    if (!trip) return;
    const st = trip.st || (trip.st = newStats());
    const rpm = live.rpm, v = speedNow();
    if (rpm == null || rpm < 500 || v == null) return;
    if (v < 2 && rpm < 1100) {                       // parado con el motor en marcha
      st.idleS += dt; const i = st.idle;
      i.n++; i.sum += rpm; i.sq += rpm * rpm; i.min = i.min == null ? rpm : Math.min(i.min, rpm); i.max = i.max == null ? rpm : Math.max(i.max, rpm);
      return;
    }
    const g = gearSt.g; if (!g) return;
    st.gearS[g] = (st.gearS[g] || 0) + dt;
    if (shiftHint(g, rpm, v) === 'up') st.upS += dt;
    if (shiftHint(g, rpm, v) === 'down') st.lugS += dt;
    // Embrague: km/h por cada 1.000 rpm al ir constante y al acelerar. Si al acelerar sale menos, patina.
    const k = v / (rpm / 1000), acc = fuel.acc || 0, gr = st.gr[g] || (st.gr[g] = { c: [0, 0], a: [0, 0] });
    if (Math.abs(acc) < 0.15 && rpm > 1300) { gr.c[0] += k; gr.c[1]++; }
    else if (acc > 0.5 && rpm > 1700) { gr.a[0] += k; gr.a[1]++; }
  }
  function shiftHint(g, rpm, v) {
    if (!g || rpm == null) return null;
    if (g < 5 && rpm > 2300 && rpm * GEARS[g - 1] / GEARS[g] >= 1300) return 'up';
    if (g > 1 && rpm < 1150 && v > 15) return 'down';
    return null;
  }
  // Frenazos, acelerones y curvas fuertes (con el GPS) y subida acumulada
  function driveEvents(a, dt) {
    if (!trip || !gps) return;
    const st = trip.st || (trip.st = newStats()), now = Date.now();
    const hit = (k, cond) => { if (cond && now - (st.evT[k] || 0) > 5000) { st.ev[k]++; st.evT[k] = now; if (k === 'brake') addMark('frenazo'); } };
    hit('brake', a < -3.0); hit('accel', a > 2.0);
    if (gps.heading != null && fuel.lastHead != null && gps.ms > 8) {
      let dh = gps.heading - fuel.lastHead; dh = ((dh + 540) % 360) - 180;
      hit('corner', Math.abs(gps.ms * dh * Math.PI / 180 / dt) > 4.5);
    }
    fuel.lastHead = gps.heading;
    if (gps.alt != null && (gps.altAcc == null || gps.altAcc < 15)) {
      if (st.altRef == null) st.altRef = gps.alt;
      else if (gps.alt - st.altRef > 4) { st.climb += gps.alt - st.altRef; st.altRef = gps.alt; }
      else if (st.altRef - gps.alt > 4) { st.descent += st.altRef - gps.alt; st.altRef = gps.alt; }
    }
  }
  // Vibración con el coche parado y el motor en marcha (sensores del iPhone/iPad, si van sujetos)
  window.addEventListener('devicemotion', e => {
    const a = e.acceleration; if (!trip || !a || a.x == null) return;
    if (!(live.rpm > 500) || !gps || gps.speed == null || gps.speed > 1) return;
    const st = trip.st || (trip.st = newStats());
    st.vib.n++; st.vib.sq += a.x * a.x + a.y * a.y + a.z * a.z;
  });
  function tripAnalysis(st) {
    if (!st) return null;
    const i = st.idle, r1 = x => Math.round(x * 10) / 10;
    const idleAvg = i.n ? i.sum / i.n : null;
    const gr = {};
    for (const [g, x] of Object.entries(st.gr)) gr[g] = { cruise: x.c[1] >= 5 ? r1(x.c[0] / x.c[1]) : null, accel: x.a[1] >= 5 ? r1(x.a[0] / x.a[1]) : null, nc: x.c[1], na: x.a[1] };
    const gearMin = {}; for (const [g, sec] of Object.entries(st.gearS)) gearMin[g] = r1(sec / 60);
    return {
      idleMin: r1(st.idleS / 60), idleEur: Math.round(FUEL.idleLh * st.idleS / 3600 * fuelPrice().p * 100) / 100,
      idleRpm: idleAvg != null ? Math.round(idleAvg) : null,
      idleSd: i.n > 3 ? Math.round(Math.sqrt(Math.max(0, i.sq / i.n - idleAvg * idleAvg))) : null, idleMinRpm: i.min, idleMaxRpm: i.max,
      gearMin, upMin: r1(st.upS / 60), lugMin: r1(st.lugS / 60), gearRatio: gr,
      ev: st.ev, climb: Math.round(st.climb), descent: Math.round(st.descent),
      vib: st.vib.n > 50 ? Math.round(Math.sqrt(st.vib.sq / st.vib.n) * 100) / 100 : null,
    };
  }
  // Embrague: en alguna marcha, al acelerar el coche avanza menos de lo que debería por las vueltas
  function clutchSlip(an) {
    if (!an || !an.gearRatio) return null;
    for (const [g, x] of Object.entries(an.gearRatio))
      if (x.cruise && x.accel && x.na >= 15 && x.accel < x.cruise * 0.94) return g;
    return null;
  }

  // Lo llama el bucle del OBD en cada vuelta
  function tripTick() {
    const nowT = Date.now(), dtT = trip && trip.lastT ? Math.min(3, (nowT - trip.lastT) / 1000) : 0;
    updateGear();
    if (!trip) return;
    statTick(dtT);
    const now = nowT, v = live.speed;
    if (v != null && trip.lastT && now - trip.lastT < 10000) trip.obdDist += v * (now - trip.lastT) / 3600000;
    trip.lastT = now;
    if (v != null) trip.maxSpeed = Math.max(trip.maxSpeed, v);
    if (live.rpm != null) trip.maxRpm = Math.max(trip.maxRpm, live.rpm);
    if (live.coolant != null) trip.maxTemp = Math.max(trip.maxTemp, live.coolant);
    trip.usedObd = true;
    trip.raw = OBD.getRaw();
    if (!gps && now - (trip.savedT || 0) > 10000) { trip.savedT = now; persistTrip(); }
    renderTrip(); renderDash();
  }

  // Si el cuentakilómetros del coche no cuadra con el GPS, manda el GPS
  function tripKm(t) {
    if (t.obdDist > 0.2 && !(t.gpsDist > 0.5 && (t.obdDist > t.gpsDist * 1.3 || t.obdDist < t.gpsDist * 0.7))) return t.obdDist;
    return t.gpsDist || t.obdDist;
  }

  // Un «recorrido» en el que el coche no se ha movido (pruebas en casa) no se guarda
  // v94: ni andar con la app abierta (ir a por el coche): hace falta haber pasado de 10 km/h, o que lo diga el OBD
  const tripMoved = t => {
    const vs = (t.pts || []).map(p => p[3]).filter(v => v != null), top = vs.reduce((a, b) => Math.max(a, b), t.maxSpeed || 0);
    return top >= 15 || (t.obdDist || 0) >= 0.3 || ((t.gpsDist || 0) >= 0.3 && (top >= 10 || !vs.length));
  };
  let tripNote = '';
  function startTrip(auto) {
    tripNote = '';
    trip = { start: Date.now(), auto: auto === true, lastT: null, obdDist: 0, gpsDist: 0, maxSpeed: 0, maxRpm: 0, maxTemp: -99, pts: [], usedObd: false, st: newStats() };
    persistTrip(); startGps(); renderTrip(); renderDash();
    window.dispatchEvent(new Event('voyager-trip-start'));   // v66: «¿para qué sales?» (freno.js)
  }
  function stopTrip(endT) {
    if (!trip) return;
    const end = typeof endT === 'number' ? Math.min(Date.now(), endT) : Date.now();
    if (end < Date.now() - 1000) { trip.pts = trip.pts.filter(p => p[2] <= end); if (trip.vl) trip.vl = trip.vl.filter(x => trip.start + x[0] * 1000 <= end); }
    if (bat.run) batterySave(true);
    if (!tripMoved(trip)) {
      tripNote = 'El último recorrido no se ha guardado: el coche no se movió (parecía una prueba).';
      trip = null; persistTrip(); if ($('#dash').hidden) stopGps(); render();
      window.dispatchEvent(new Event('voyager-trip-end'));
      return;
    }
    const mins = Math.max(1, Math.round((end - trip.start) / 60000));
    let pts = trip.pts;
    if (pts.length > 500) { const step = pts.length / 500; pts = Array.from({ length: 500 }, (_, i) => trip.pts[Math.floor(i * step)]); pts.push(trip.pts[trip.pts.length - 1]); }
    const speeds = trip.pts.map(p => p[3] ?? p[4]).filter(v => v != null);
    db.trips.unshift({
      id: 't' + trip.start, date: ymd(end), start: trip.start, mins, mf: 1,
      km: Math.round(tripKm(trip) * 10) / 10, obdKm: Math.round(trip.obdDist * 10) / 10, gpsKm: Math.round(trip.gpsDist * 10) / 10,
      maxSpeed: Math.max(trip.maxSpeed, ...speeds, 0), maxRpm: trip.maxRpm || null,
      maxTemp: trip.maxTemp > -99 ? trip.maxTemp : null, pts, raw: trip.raw || null, bat: trip.bat || null, an: tripAnalysis(trip.st),
      fuelL: trip.fuelL ? Math.round(trip.fuelL * 100) / 100 : null, fuelEur: trip.fuelL ? Math.round(trip.fuelL * fuelPrice().p * 100) / 100 : null,
      totalEur: Math.round(((trip.fuelL || 0) * fuelPrice().p + tripKm(trip) * otherPerKm().perKm) * 100) / 100,
      marks: trip.marks && trip.marks.length ? trip.marks : undefined, snd: trip.snd || undefined, sndHeard: trip.sndHeard || undefined, vlog: trip.vl && trip.vl.length > 5 ? trip.vl.length : undefined, obdEv: trip.obdEv && trip.obdEv.length ? trip.obdEv : undefined, obdTo: OBD.timeouts() || undefined, cam: trip.cam || undefined, pred: trip.pred || undefined, map: trip.map || undefined, nav: trip.nav || undefined, ear: trip.ear || undefined, rough: trip.rough || undefined,
    });
    if (trip.vl && trip.vl.length > 5 && window.VoyagerVlog) VoyagerVlog.save('t' + trip.start, { id: 't' + trip.start, start: trip.start, pts: trip.vl, marks: trip.marks || [], obdEv: trip.obdEv || [], map: trip.map || null, nav: trip.nav || null });
    diaryAdd(db.trips[0], trip.pts);
    db.trips = db.trips.slice(0, 30);
    save(); trip = null; persistTrip(); stopGps(); render();
    window.dispatchEvent(new Event('voyager-trip-end'));
  }

  // Cuánto se desvía la velocidad del coche respecto al GPS (con ambas por encima de 30 km/h)
  function speedCompare(pts) {
    const pairs = (pts || []).filter(p => p[3] >= 30 && p[4] >= 30);
    if (pairs.length < 5) return null;
    const ratio = pairs.reduce((s, p) => s + p[4] / p[3], 0) / pairs.length;
    return Math.round((ratio - 1) * 1000) / 10;
  }

  function renderTrip() {
    const info = $('#tripInfo');
    if (!trip) {
      info.textContent = 'Sin recorrido en marcha.' + (tripNote ? ' ' + tripNote : '');
      $('#tripStart').hidden = false; $('#tripStop').hidden = true;
    } else {
      const mins = Math.round((Date.now() - trip.start) / 60000);
      const src = trip.obdDist > 0.2 ? 'OBD' : 'GPS';
      info.innerHTML = `<b>${fmt1(tripKm(trip))} km</b> (${src}) · ${mins} min · máx. ${trip.maxSpeed || '—'} km/h`
        + `<div class="hint">${gps ? `GPS ±${Math.round(gps.acc)} m${gps.speed != null ? ' · ' + gps.speed + ' km/h' : ''}` : (gpsError || 'Buscando GPS…')} · ${OBD.isConnected() ? 'OBD conectado' : 'sin OBD'}</div>`;
      $('#tripStart').hidden = true; $('#tripStop').hidden = false;
    }
    const list = $('#tripList');
    if (!list) return;
    list.innerHTML = db.trips.length ? `<table>${db.trips.slice(0, 10).map(t => `
      <tr><td>${fmtDate(t.date)}${t.start ? ' · ' + new Date(t.start).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : ''}</td>
      <td class="num">${fmt1(t.km)} km</td><td class="num">${t.mins} min</td>
      <td>${t.pts && t.pts.length > 1 ? `<button class="link" data-trip="${t.id}">Ver mapa</button>` : ''}</td></tr>`).join('')}</table>`
      : '<p class="hint">Aún no hay recorridos guardados.</p>';
  }
  $('#tripStart').addEventListener('click', () => startTrip());
  setInterval(autoEnd, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoEnd(); });
  // 1.10 (Jesús 27/12, por los datos de uso: pulsaba «Terminar recorrido» casi en cada viaje): el recorrido se termina
  // solo al apagar el motor y quedarte parado. Motor apagado = el OBD no da vueltas y la batería ya no carga (menos de
  // 13 V) durante 15 s; si el Bluetooth se cae, hace falta estar parado más rato (puede ser solo un corte). Sin OBD en
  // todo el viaje: al salir de la app llevando 2 min parado. Si dudas, sigue el aviso de los 20 min de siempre.
  let engOffT = 0;
  function engineOff() {
    if (!OBD.isConnected()) { engOffT = 0; return trip && trip.usedObd ? 'desc' : null; }
    const off = !(live.rpm > 500) && live.volt != null && live.volt < 13;
    if (!off) { engOffT = 0; return null; }
    if (!engOffT) engOffT = Date.now();
    return Date.now() - engOffT >= 15000 ? 'apagado' : null;
  }
  function quickEnd(leaving) {
    if (!trip || !tripMoved(trip)) return;
    if (gps && Date.now() - gps.t < 10000 && gps.speed > 5) return;      // aún te mueves
    const still = Date.now() - Math.max(trip.start, trip.movT || lastMove(trip)), off = engineOff();
    const offNow = OBD.isConnected() && !(live.rpm > 500) && live.volt != null && live.volt < 13;   // al salir de la app no se espera a los 15 s
    const end = ((off === 'apagado' || (leaving && offNow)) && still >= 30000) || (off === 'desc' && still >= 90000)
      || (leaving && !off && !trip.usedObd && !OBD.isConnected() && still >= 120000);
    if (!end) return;
    obdEvent('fin-solo', off || 'salir');
    stopTrip(); if (!leaving && !$('#dash').hidden) startTrip(true);
  }
  setInterval(() => quickEnd(false), 10000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') quickEnd(true); });
  $('#tripStop').addEventListener('click', stopTrip);
  if (trip) startGps();

  let map = null, mapLayer = null;
  function showTripMap(id) {
    const t = db.trips.find(x => x.id === id);
    const box = $('#tripMapCard');
    if (!t || !window.L) { box.hidden = false; $('#tripMapInfo').textContent = 'No se pudo cargar el mapa (¿sin conexión?).'; return; }
    box.hidden = false;
    if (!map) {
      map = L.map('tripMap', { zoomControl: true, attributionControl: true });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    }
    if (mapLayer) mapLayer.remove();
    const ll = t.pts.map(p => [p[0], p[1]]);
    mapLayer = L.layerGroup([
      L.polyline(ll, { color: '#1f6feb', weight: 5 }),
      L.circleMarker(ll[0], { radius: 7, color: '#1a7f37', fillOpacity: 1 }).bindTooltip('Salida'),
      L.circleMarker(ll[ll.length - 1], { radius: 7, color: '#c62828', fillOpacity: 1 }).bindTooltip('Llegada'),
      ...(t.marks || []).filter(m => m.lat != null).map(m => L.circleMarker([m.lat, m.lon], { radius: 6, color: '#e3a008', fillOpacity: 1 }).bindTooltip(`${MARK[m.k]} · ${hhmmss(m.t)}`)),
    ]).addTo(map);
    setTimeout(() => { map.invalidateSize(); map.fitBounds(L.latLngBounds(ll), { padding: [20, 20] }); }, 50);
    const cmp = speedCompare(t.pts);
    $('#tripMapInfo').innerHTML = `<b>${fmtDate(t.date)}</b> · ${fmt1(t.km)} km en ${t.mins} min · máx. ${t.maxSpeed || '—'} km/h`
      + (t.maxRpm ? ` · hasta ${t.maxRpm} rpm` : '') + (t.maxTemp != null ? ` · motor hasta ${t.maxTemp} °C` : '')
      + tripAnHtml(t.an) + (window.VoyagerTripCam ? window.VoyagerTripCam.html(t) : '') + marksHtml(t)
      + `<div class="row" style="margin-top:8px"><a class="button" href="video.html#${esc(t.id)}">🎬 Vídeo de la dashcam con estos datos</a></div>`
      + (t.bat ? `<div class="hint">Batería: ${[t.bat.rest != null ? `parado ${fmtV(t.bat.rest)}` : '', t.bat.crank != null ? `al arrancar ${fmtV(t.bat.crank)}` : '', t.bat.run != null ? `en marcha ${fmtV(t.bat.run)}` : ''].filter(Boolean).join(' · ')}</div>` : '')
      + (t.obdKm && t.gpsKm ? `<div class="hint">Distancia según el coche ${fmt1(t.obdKm)} km · según el GPS ${fmt1(t.gpsKm)} km</div>` : '')
      + (cmp != null ? `<div class="hint">El coche marca un ${Math.abs(cmp).toLocaleString('es-ES')} % ${cmp >= 0 ? 'más' : 'menos'} de velocidad que el GPS.</div>` : '');
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  document.addEventListener('click', e => { const id = e.target.dataset && e.target.dataset.trip; if (id) showTripMap(id); });

  // ---------- Destinos frecuentes (Waze) ----------
  const wazeQuery = q => {
    const m = String(q).match(/^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/);   // coordenadas "lat, lon"
    return m ? `https://waze.com/ul?ll=${(+m[1]).toFixed(6)},${(+m[2]).toFixed(6)}&navigate=yes` : `https://waze.com/ul?q=${encodeURIComponent(q)}&navigate=yes`;
  };
  const wazeLL = (lat, lon) => `https://waze.com/ul?ll=${lat},${lon}&navigate=yes`;
  function destHtml(editable) {
    if (!db.destinations.length) return '<p class="hint">Añade tus destinos frecuentes para abrirlos en Waze con un toque.</p>';
    return `<div class="dests">${db.destinations.map(d => `<span class="dest"><a class="button" href="${wazeQuery(d.query)}" target="_blank" rel="noopener">🧭 ${esc(d.name)}</a>${editable ? `<button class="del" data-deldest="${d.id}" title="Quitar">✕</button>` : ''}</span>`).join('')}</div>`;
  }
  function renderDest() { $('#destList').innerHTML = destHtml(true); }
  $('#destForm').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#destName').value.trim(), query = $('#destQuery').value.trim();
    if (!name || !query) return;
    db.destinations.push({ id: 'd' + Date.now(), name, query }); save();
    $('#destName').value = ''; $('#destQuery').value = ''; renderDest(); renderDash();
  });
  $('#destList').addEventListener('click', e => {
    const id = e.target.dataset.deldest; if (!id) return;
    if (!confirm('¿Quitar este destino?')) return;
    db.destinations = db.destinations.filter(d => d.id !== id); markDeleted(id); save(); renderDest(); renderDash();
  });

  // ---------- Modo salpicadero ----------
  let wakeLock = null;
  async function keepAwake() {
    try { if ('wakeLock' in navigator && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock.request('screen'); } catch {}
  }
  document.addEventListener('visibilitychange', () => { if (!$('#dash').hidden) keepAwake(); });
  let earGranted = false;   // v55: el micrófono ya tuvo permiso en esta apertura de la app
  function openDash() {
    $('#dash').hidden = false; document.body.classList.add('dash-on');
    keepAwake(); startGps();
    if (!trip) startTrip(true);   // al abrir el salpicadero el recorrido empieza solo
    renderDash();
    // v55: ya no se enciende el micrófono solo al abrir (pedía permiso sin avisar): lo hace INICIALIZAR.
    // Si ya tenía permiso de antes en esta apertura (volver de Datos), se reanuda sin preguntar.
    const T = window.VoyagerTurn; if (T && T.earWanted() && earGranted) T.earStart().then(renderDash);
  }
  function closeDash() {
    if (trip && trip.auto && !tripMoved(trip)) stopTrip();   // abierto y cerrado sin moverse: no era un viaje
    $('#dash').hidden = true; document.body.classList.remove('dash-on');
    try { wakeLock && wakeLock.release(); } catch {} wakeLock = null;
    if (!trip) stopGps();
    if (window.VoyagerTurn) { if (window.VoyagerTurn.ear().on) earGranted = true; window.VoyagerTurn.earStop(); }
    window.dispatchEvent(new Event('voyager-dash-close'));
  }
  // ---------- Momentos para la dashcam (frenazos fuertes, baches y marcas a mano) ----------
  const MARK = { frenazo: 'Frenazo fuerte', bache: 'Bache', manual: 'Marcado a mano', averia: 'Avería o chivato' };
  const hhmmss = t => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  let markToast = null;
  // Bache gordo: golpe vertical fuerte con el coche en marcha (lo detecta extras.js; el aparato tiene que ir sujeto)
  window.addEventListener('voyager-bump', e => { if (e.detail && e.detail.peak >= 6) addMark('bache'); });
  function addMark(k) {
    if (!trip) return;
    const now = Date.now(), m = trip.marks || (trip.marks = []), last = m[m.length - 1];
    if (last && now - last.t < 4000 && k !== 'manual') return;
    m.push({ t: now, k, v: gps ? gps.speed : null, lat: gps ? +gps.lat.toFixed(5) : null, lon: gps ? +gps.lon.toFixed(5) : null });
    if (m.length > 200) m.shift();
    persistTrip();
    const el = $('#dMark');
    if (el) { el.textContent = `📌 ${MARK[k]} · ${hhmmss(now)}`; el.hidden = false; clearTimeout(markToast); markToast = setTimeout(() => { el.hidden = true; }, 5000); }
  }
  const marksHtml = t => !(t.marks && t.marks.length) ? '' : `<div class="hint"><b>Momentos para buscar en la dashcam:</b> ${t.marks.map(m => `${hhmmss(m.t)} ${MARK[m.k].toLowerCase()}${m.v != null ? ` a ${m.v} km/h` : ''}`).join(' · ')}</div>`;

  // ---------- Registro fino para los vídeos de la dashcam (un dato por segundo) ----------
  setInterval(() => {
    if (!trip) return;
    const now = Date.now(), fresh = gps && now - gps.t < 5000, ok = OBD.isConnected();
    if (!fresh && !ok) return;
    const T = window.VoyagerTurn && window.VoyagerTurn.active ? window.VoyagerTurn.active() : {}, C = window.Car3D;
    const f = (C && C.brakeOn && C.brakeOn() ? 1 : 0) | (T.hazard ? 8 : (T.left ? 2 : 0) | (T.right ? 4 : 0));
    const vl = trip.vl || (trip.vl = []);
    // Si han pasado más de 5 s desde el último dato, la app estuvo parada (pantalla apagada o el
    // navegador en segundo plano): se apunta para no echarle la culpa al OBD
    const lastS = vl.length ? vl[vl.length - 1][0] : null, nowS = (now - trip.start) / 1000;
    if (lastS != null && nowS - lastS > 5) obdEvent('pausa', Math.round(nowS - lastS));
    vl.push([Math.round((now - trip.start) / 100) / 10, fresh ? +gps.lat.toFixed(5) : null, fresh ? +gps.lon.toFixed(5) : null, fresh ? gps.speed : null,
      ok ? live.speed ?? null : null, ok && now - (live.rpmT || 0) < 3000 ? live.rpm ?? null : null, gearSt.g || null, f]);
    if (vl.length > 14400) vl.shift();              // como mucho 4 horas
    if (now - (trip.vlSaved || 0) > 10000) { trip.vlSaved = now; persistTrip(); }
  }, 1000);

  // ---------- Diario de viajes ----------
  // De cada recorrido se guarda un resumen pequeño para siempre (aunque el recorrido completo se borre al pasar de 30)
  // 1.5: además, el final del viaje con todo detalle (los últimos 600 m a la redonda de donde aparcaste): de ahí aprende
  // vueltas.js en qué calles sueles encontrar sitio. Enteros en cienmilésimas de grado: el primer punto y luego diferencias
  function finDe(P) {
    const n = P.length; if (n < 2) return; const e = P[n - 1], lejos = p => Math.hypot((p[0] - e[0]) * 110540, (p[1] - e[1]) * 111320 * Math.cos(e[0] * Math.PI / 180));
    let i = n - 1; while (i > 0 && lejos(P[i - 1]) < 600) i--;
    const L = P.slice(i), q = [L[0]]; for (let k = 1; k < L.length; k++) { const a = q[q.length - 1]; if (k === L.length - 1 || Math.hypot((L[k][0] - a[0]) * 110540, (L[k][1] - a[1]) * 84000) >= 12) q.push(L[k]); }
    const z = q.slice(-250).map(p => [Math.round(p[0] * 1e5), Math.round(p[1] * 1e5)]);
    return [...z[0], ...z.slice(1).flatMap((p, k) => [p[0] - z[k][0], p[1] - z[k][1]])];
  }
  function diaryAdd(t, todos) {
    if (!t || !t.id) return; const ya = db.diary.find(x => x.id === t.id); if (ya && (ya.fin || !(t.pts || []).length)) return;
    const fin = finDe((Array.isArray(todos) ? todos : t.pts || []).filter(p => p[0] != null && p[1] != null)); if (ya) { if (fin) ya.fin = fin; return !!fin; }
    const pts = (t.pts || []).filter(p => p[0] != null && p[1] != null);
    const n = Math.min(40, pts.length);
    const line = n > 1 ? Array.from({ length: n }, (_, i) => pts[Math.round(i * (pts.length - 1) / (n - 1))]).map(p => [p[0], p[1]]) : [];
    const cells = [...new Set(pts.map(p => Math.round(p[0] * 100) + ':' + Math.round(p[1] * 100)))];
    db.diary.push({ id: t.id, start: t.start, date: t.date, km: t.km, mins: t.mins, eur: t.totalEur ?? null, fuelEur: t.fuelEur ?? null, line, cells, ...(fin ? { fin } : {}) });
    db.diary.sort((x, y) => (y.start || 0) - (x.start || 0));
    if (db.diary.length > 1500) db.diary.length = 1500;
  }
  { const n0 = db.diary.length; let ch = 0; for (const t of db.trips) if (diaryAdd(t)) ch++;
    // v83: se corrigen los viajes guardados que siguieron contando con el coche aparcado
    for (const t of db.trips) if (!t.mf) { t.mf = 1; ch++; const m = realMins(t); if (m < t.mins - 10) { t.mins = m; const x = db.diary.find(y => y.id === t.id); if (x) x.mins = m; } }
    if (db.diary.length !== n0 || ch) save({ keepTime: true }); }
  const COLORS = ['#1f6feb', '#e3a008', '#1a7f37', '#c62828', '#8250df', '#0aa5a5', '#d1478b', '#7a5c00'];
  const ymOf = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const monthName = ym => { const s = new Date(ym + '-15T12:00:00').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1); };
  let diaryMonth = null, diaryMap = null, diaryLayer = null, diaryVisible = false, diaryNow = null;
  function renderDiary() {
    const head = $('#diaryHead'); if (!head) return;
    const months = [...new Set(db.diary.map(x => ymOf(x.start)))].sort().reverse();
    if (!months.length) {
      head.innerHTML = '<p class="hint" style="margin:0">Cuando termines recorridos, aquí verás el mapa y el resumen de cada mes.</p>';
      $('#diaryList').innerHTML = ''; $('#diaryMap').hidden = true; return;
    }
    $('#diaryMap').hidden = false;
    if (!diaryMonth || !months.includes(diaryMonth)) diaryMonth = months[0];
    const i = months.indexOf(diaryMonth);
    const list = db.diary.filter(x => ymOf(x.start) === diaryMonth).sort((a, b) => a.start - b.start);
    const seen = new Set(); db.diary.filter(x => ymOf(x.start) < diaryMonth).forEach(x => (x.cells || []).forEach(c => seen.add(c)));
    const fresh = new Set(); list.forEach(x => (x.cells || []).forEach(c => { if (!seen.has(c)) fresh.add(c); }));
    const sum = k => list.reduce((s, x) => s + (x[k] || 0), 0);
    const km = sum('km'), mins = sum('mins'), eur = sum('eur'), fuelEur = sum('fuelEur');
    const prev = months[i + 1] ? db.diary.filter(x => ymOf(x.start) === months[i + 1]).reduce((s, x) => s + (x.km || 0), 0) : null;
    const tile = (v, l) => `<div class="dtile"><b>${v}</b><span>${l}</span></div>`;
    head.innerHTML = `<div class="row diary-nav"><button data-dm="${months[i + 1] || ''}" ${months[i + 1] ? '' : 'disabled'} aria-label="Mes anterior">‹</button>
      <b>${monthName(diaryMonth)}</b><button data-dm="${months[i - 1] || ''}" ${i > 0 ? '' : 'disabled'} aria-label="Mes siguiente">›</button></div>
      <div class="dtiles">${tile(list.length, list.length === 1 ? 'viaje' : 'viajes')}${tile(fmt1(km), 'km')}${tile(mins >= 60 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min', 'al volante')}
      ${tile(fmtEur(eur), fuelEur ? `en total (${fmtEur(fuelEur)} de gasoil)` : 'en total')}${tile(fresh.size, fresh.size === 1 ? 'lugar nuevo' : 'lugares nuevos')}</div>
      ${prev != null && prev > 0 ? `<p class="hint">${km >= prev ? '+' : '−'}${fmt1(Math.abs(km - prev))} km que el mes anterior.</p>` : ''}
      <p class="hint">Lugares nuevos: zonas de 1 km por las que no habías pasado antes con la app${i === months.length - 1 ? ' (este es el primer mes con datos, así que todo cuenta como nuevo)' : ''}. En verde en el mapa.</p>`;
    $('#diaryList').innerHTML = `<table>${list.slice().reverse().map((x, j) => `<tr><td><span class="swatch" style="background:${COLORS[(list.length - 1 - j) % COLORS.length]}"></span>
      ${new Date(x.start).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' })} · ${new Date(x.start).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</td>
      <td class="num">${fmt1(x.km || 0)} km</td><td class="num">${x.mins} min</td><td class="num">${x.eur != null ? fmtEur(x.eur) : ''}</td></tr>`).join('')}</table>`;
    diaryNow = { list, fresh };
    drawDiaryMap();
  }
  function drawDiaryMap() {
    if (!diaryVisible || !diaryNow || !window.L || $('#diaryMap').hidden) return;
    if (!diaryMap) {
      diaryMap = L.map('diaryMap', { zoomControl: true });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(diaryMap);
    }
    if (diaryLayer) diaryLayer.remove();
    const layers = [], all = [];
    diaryNow.list.forEach((x, j) => { if (x.line && x.line.length > 1) { layers.push(L.polyline(x.line, { color: COLORS[j % COLORS.length], weight: 4, opacity: 0.85 })
      .bindTooltip(`${new Date(x.start).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} · ${fmt1(x.km || 0)} km`)); all.push(...x.line); } });
    diaryNow.fresh.forEach(c => { const [a, b] = c.split(':').map(Number); layers.push(L.circleMarker([a / 100, b / 100], { radius: 5, color: '#1a7f37', fillOpacity: 0.7, weight: 1 })); });
    diaryLayer = L.layerGroup(layers).addTo(diaryMap);
    setTimeout(() => { diaryMap.invalidateSize(); if (all.length) diaryMap.fitBounds(L.latLngBounds(all), { padding: [20, 20] }); else diaryMap.setView([40.656, -4.7], 11); }, 50);
  }
  $('#diaryHead').addEventListener('click', e => { const b = e.target.closest('[data-dm]'); if (b && b.dataset.dm) { diaryMonth = b.dataset.dm; renderDiary(); } });
  // El mapa se carga solo cuando lo ves (ahorra datos)
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && !diaryVisible) { diaryVisible = true; drawDiaryMap(); } }).observe($('#diaryMap'));
  else diaryVisible = true;

  // Altura del sol en grados (cálculo astronómico sencillo, sin internet)
  function sunAlt(lat, lon, t) {
    const r = Math.PI / 180, d = t / 86400000 - 10957.5;
    const g = (357.529 + 0.98560028 * d) * r, q = 280.459 + 0.98564736 * d;
    const Lm = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * r, e = (23.439 - 0.00000036 * d) * r;
    const ra = Math.atan2(Math.cos(e) * Math.sin(Lm), Math.cos(Lm)), dec = Math.asin(Math.sin(e) * Math.sin(Lm));
    const gmst = (18.697374558 + 24.06570982441908 * d) % 24, H = (gmst * 15 + lon) * r - ra;
    return Math.asin(Math.sin(lat * r) * Math.sin(dec) + Math.cos(lat * r) * Math.cos(dec) * Math.cos(H)) / r;
  }
  $('#dashMark').addEventListener('click', () => trip ? addMark('manual') : alert('Empieza un recorrido para poder marcar momentos.'));
  window.VoyagerSun = { sunAlt };

  // Sonidos del coche (sounds.js): se cuentan en el recorrido para ver cuánto suena cada cosa
  window.addEventListener('voyager-sound', e => { const s = e.detail; if (!trip || !s || s.k !== 'mano') return; const c = trip.snd || (trip.snd = {}); c[s.k] = (c[s.k] || 0) + 1; if (s.heard) { const h = trip.sndHeard || (trip.sndHeard = {}); h[s.k] = (h[s.k] || 0) + 1; } }); 
  $('#dTrip').addEventListener('click', () => trip ? stopTrip() : startTrip());
  $('#dashObd').addEventListener('click', () => $('#btConnect').click());
  $('#dashMic').addEventListener('click', async () => {
    const T = window.VoyagerTurn; if (!T) return;
    if (T.ear().on) T.earStop(true);
    else if (!await T.earStart(true)) alert(T.ear().err + '.\n\nSin micrófono, el coche pone el intermitente solo cuando tu costumbre dice que viene un giro.');
    renderDash();
  });
  setInterval(() => { if (!$('#dash').hidden && window.VoyagerTurn) { const l = window.VoyagerTurn.label(), el = $('#dTurn'); if (el.textContent !== l) { el.textContent = l; el.hidden = !l; } } }, 500);
  // km/h por cada 1.000 rpm en cada marcha (2.ª y 3.ª medidas con GPS el 29/11/2026; el resto calculadas)
  const GEARS = [9.3, 16.2, 24.2, 34.8, 44];
  window.VoyagerGear = { gearOf: (s, r) => gearOf(s, r), current: () => gearSt.g };
  function gearOf(speed, rpm) {
    if (speed == null || rpm == null || speed < 5 || rpm < 600) return null;
    const k = speed / (rpm / 1000);
    let best = null, err = 1;
    GEARS.forEach((g, i) => { const e = Math.abs(Math.log(k / g)); if (e < err) { err = e; best = i + 1; } });
    return err < 0.12 ? best : null;   // si no cuadra con ninguna, está con el embrague pisado o en punto muerto
  }
  // Escala de vueltas (v84): rayas finas hasta 5.000, en rojo desde 4.200 (el 2.5 CRD corta poco después)
  const TACH = { n: 46, max: 5000, red: 4200 };
  function drawTach(rpm, g) {
    const s = $('#dTach'), b = $('#dGearBox');
    b.hidden = !g; b.textContent = g || '';
    s.toggleAttribute('hidden', rpm == null); if (rpm == null) return;
    if (!s.firstChild) s.innerHTML = Array.from({ length: TACH.n }, (_, i) => `<rect x="${(i * 4.7).toFixed(1)}" y="${i % 9 ? 5 : 0}" width="2" height="${i % 9 ? 12 : 17}" rx="1"${i / (TACH.n - 1) * TACH.max >= TACH.red ? ' class="red"' : ''}/>`).join('')
      + [1, 2, 3, 4, 5].map(k => `<text x="${(k * 42.3 + 1).toFixed(1)}" y="31">${k}</text>`).join('');
    const on = Math.round(rpm / TACH.max * (TACH.n - 1));
    s.querySelectorAll('rect').forEach((r, i) => r.classList.toggle('on', i <= on));
  }
  function renderDash() {
    const d = $('#dash'); if (!d || d.hidden) return;
    const quieta = window.Car3D && window.Car3D.aparcada && window.Car3D.aparcada();   // v85: aparcada, el error del GPS no cuenta
    const speed = gps && gps.speed != null ? (quieta && gps.speed < 8 ? 0 : gps.speed) : null;
    $('#dSpeed').textContent = speed ?? '—';
    $('#dSpeed').classList.toggle('empty', speed == null);
    $('#dSpeedSrc').textContent = speed != null ? 'km/h · GPS' : 'km/h';
    const set = (id, v, cls) => { const el = $(id); el.textContent = v ?? '—'; el.parentElement.classList.remove('warn', 'bad'); if (cls) el.parentElement.classList.add(cls); };
    const ok = OBD.isConnected();
    const rpm = ok ? live.rpm : null;
    set('#dRpm', rpm != null ? rpm.toLocaleString('es-ES') : null, rpm > 3500 ? 'bad' : rpm > 2500 ? 'warn' : '');
    // Marcha estimada con revoluciones y velocidad GPS (relaciones medidas en esta Voyager)
    const g = ok ? gearSt.g : null, sh = shiftHint(g, rpm, speedNow() || 0);
    let hint = 'marcha';
    if (sh === 'up') hint = '↑ sube marcha';
    else if (sh === 'down') hint = '↓ baja marcha';
    else if (ok && rpm > 500 && speed != null && speed < 2 && trip && trip.st && trip.st.idleS > 60) hint = `parado ${Math.round(trip.st.idleS / 60)} min`;
    set('#dGear', g ? g + 'ª' : null, hint !== 'marcha' ? 'warn' : '');
    $('#dGearHint').textContent = hint;
    // Temperaturas (v60): la del motor avisa si pasa de 100 °C (de 105, mal); la del aire que entra, si pasa de 60 °C
    const ct = ok ? live.coolant : null, it = ok ? live.intake : null;
    set('#dCoolant', ct != null ? Math.round(ct) : null, ct > 105 ? 'bad' : ct > 100 ? 'warn' : '');
    set('#dIntake', it != null ? Math.round(it) : null, it > 60 ? 'warn' : '');
    // Si la centralita no contesta a ese dato (apuntado en voyager.obdDead), el recuadro no se enseña
    const dead = deadPids();
    $('#dCoolant').parentElement.classList.toggle('nodata', dead.includes('coolant') && ct == null);
    $('#dIntake').parentElement.classList.toggle('nodata', dead.includes('intake') && it == null);
    // Neumáticos (v62): presión ESTIMADA de la rueda más baja desde la última vez que las hinchaste (tyre.js)
    const te = window.VoyagerTyre && window.VoyagerTyre.estimate && window.VoyagerTyre.estimate();
    if (te) {
      const days = Math.round(te.days), lowK = Object.keys(te.w).find(k => te.w[k] === te.low);
      set('#dTyre', '≈' + te.low.toFixed(1).replace('.', ',') + ' bar', te.low < 2.25 ? 'bad' : days > 21 ? 'warn' : '');
      $('#dTyreU').textContent = `ruedas (estimada, ${{ fl: 'del. izq.', fr: 'del. dcha.', rl: 'tras. izq.', rr: 'tras. dcha.' }[lowK]}) · hace ${days} d`;
    } else { set('#dTyre', null, 'warn'); $('#dTyreU').textContent = 'ruedas · sin apuntar'; }
    // Consumo y dinero
    const price = fuelPrice().p;
    const moving = speed != null && speed > 5;
    if (moving) { set('#dFuelNow', fmt1(fuel.lh / speed * 100), fuel.lh / speed * 100 > 15 ? 'warn' : ''); $('#dFuelNowU').textContent = 'L/100 ahora'; }
    else { set('#dFuelNow', speed != null ? fmt1(fuel.lh) : null); $('#dFuelNowU').textContent = 'L/hora parado'; }
    const other = otherPerKm().perKm;
    set('#dEurNow', moving ? Math.round(fuel.lh / speed * price * 100 + other * 100) : null);
    const km = trip ? tripKm(trip) : 0;
    set('#dFuelAvg', trip && km > 0.3 && trip.fuelL ? fmt1(trip.fuelL / km * 100) : null);
    const lp = fuel.push ? { eur: fuel.push.L * price, live: true } : fuel.lastPush;
    set('#dPush', lp ? lp.eur.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : null, fuel.push ? 'warn' : '');
    $('#dPushU').textContent = fuel.push ? '€ este acelerón…' : lp && lp.from != null ? `€ acelerón ${lp.from}→${lp.to} km/h` : '€ último acelerón';
    set('#dTripEur', trip && (trip.fuelL || km > 0.05) ? ((trip.fuelL || 0) * price + km * other).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : null);
    $('#dTripKm').textContent = trip ? fmt1(tripKm(trip)) : '—';
    $('#dTripMin').textContent = trip ? Math.round((Date.now() - trip.start) / 60000) : '—';
    $('#dTrip').textContent = trip ? '■ Terminar recorrido' : '● Empezar recorrido';
    $('#dTrip').classList.toggle('danger', !!trip);
    $('#dashObd').textContent = ok ? 'OBD ✓' : 'OBD';
    $('#dashObd').classList.toggle('on', ok);
    $('#dGps').textContent = (gps ? `GPS ±${Math.round(gps.acc)} m` : (gpsError || 'Buscando GPS…')) + (ok && live.volt != null ? ' · ' + live.volt.toFixed(1).replace('.', ',') + ' V' : '')
      + (db.maint.some(m => maintStatus(m).cls === 'bad') ? ' · ⚠ toca: ' + db.maint.filter(m => maintStatus(m).cls === 'bad').map(m => m.name.split(' ')[0].toLowerCase()).join(', ') : '');
    $('#dTripEurU').textContent = trip && trip.fuelL ? `€ recorrido (gasoil ${((trip.fuelL || 0) * price).toFixed(2).replace('.', ',')})` : '€ recorrido (todo)';
    const TT = window.VoyagerTurn;
    if (TT) { const l = TT.label(), el = $('#dTurn'); el.textContent = l; el.hidden = !l;
      const ea = TT.ear(), mb = $('#dashMic'); mb.classList.toggle('on', ea.on); mb.textContent = ea.on ? (ea.hearing ? '🎧 tic-tac' : '🎧 ✓') : '🎧'; mb.title = ea.err || 'Escuchar el intermitente'; }
    $('#dClock').textContent = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    // Debajo de la velocidad: marcha y vueltas (como en la maqueta: «3ª · 2.100 rpm»)
    $('#dSpeedSrc').textContent = 'km/h';
    // v84: la marcha va en su recuadro y las vueltas en la escala de rayas; debajo solo queda el aviso, si lo hay
    drawTach(ok ? rpm : null, g);
    $('#dSub').textContent = hint !== 'marcha' ? hint : ok ? '' : 'OBD sin conectar';
    $('#dSub').classList.toggle('warn', hint !== 'marcha' && hint !== '');
    if ($('#dClock2')) $('#dClock2').textContent = $('#dClock').textContent;
  }
  setInterval(renderDash, 5000);

  // ---------- Resumen ----------
  function maintStatus(m) {
    const now = estimatedKm();
    if (!m.last) return { text: m.note || 'Sin dato: ¿cuándo se hizo por última vez?', cls: 'warn', sort: 1 };
    const parts = []; let cls = 'ok', sort = 3;
    if (m.km && m.last.km != null && now != null) {
      const left = m.last.km + m.km - now;
      parts.push(left <= 0 ? `pasado ${fmtKm(-left)}` : `faltan ${fmtKm(left)}`);
      if (left <= 0) { cls = 'bad'; sort = 0; } else if (left < 1500 && cls !== 'bad') { cls = 'warn'; sort = Math.min(sort, 2); }
    }
    if (m.months) {
      const due = addMonths(m.last.date, m.months), d = daysBetween(today(), due);
      parts.push(d < 0 ? `caducado hace ${-d} días` : `antes del ${fmtDate(due)}`);
      if (d < 0) { cls = 'bad'; sort = 0; } else if (d < 45 && cls !== 'bad') { cls = 'warn'; sort = Math.min(sort, 2); }
    }
    return { text: `Hecho ${fmtDate(m.last.date)}${m.last.km ? ' a ' + fmtKm(m.last.km) : ''} · ${parts.join(' · ')}`, cls, sort };
  }

  // Última ITV: si salió desfavorable, manda el plazo para volver
  function itvBad(c) { const r = c.itvResult; return r && r.result === 'desfavorable' && r.deadline ? r : null; }
  function itvDueOf(c) { const r = itvBad(c); return r ? r.deadline : c.itvDue; }

  function renderSummary() {
    $('#carSub').textContent = ['2.5 CRD', db.car.plate].filter(Boolean).join(' · ');
    const c = db.car, l = lastKm(), est = estimatedKm();
    const itvDays = daysBetween(today(), itvDueOf(c)), itvR = itvBad(c);
    const insDays = daysBetween(today(), c.insuranceDue);
    const ms = db.maint.map(m => ({ m, s: maintStatus(m) }));
    const urgent = ms.filter(x => x.s.cls === 'bad').length, soon = ms.filter(x => x.s.cls === 'warn' && x.m.last);
    const since = tripsSinceKm();
    // Solo se enseña lo que pide atención: ITV o seguro cerca, o mantenimiento pasado o a punto
    const cards = [`
      <div class="card"><div class="label">Kilómetros</div><div class="big">${fmtKm(est)}</div>
        <div class="hint">lectura ${fmtKm(l?.km)} el ${fmtDate(l?.date)}${since.n ? ` + ${fmt1(since.km)} km de ${since.n} recorrido${since.n > 1 ? 's' : ''}` : ''}</div></div>`];
    if (itvDays < 45) cards.push(`
      <div class="card"><div class="label">${itvR ? 'ITV desfavorable: volver' : 'ITV'}</div><div class="big ${itvDays < 0 ? 'bad' : itvDays < 30 ? 'warn' : ''}">${itvDays < 0 ? 'Caducada' : itvDays + ' días'}</div>
        <div class="hint">límite ${fmtDate(itvDueOf(c))}${itvR ? ` · ${(itvR.defects || []).length} defectos por arreglar` : ''}</div></div>`);
    if (insDays < 30) cards.push(`
      <div class="card"><div class="label">Seguro${c.insurer ? ' (' + esc(c.insurer) + ')' : ''}</div><div class="big ${insDays < 30 ? 'warn' : ''}">${insDays} días</div>
        <div class="hint">vence ${fmtDate(c.insuranceDue)}${c.assistPhone ? ` · asistencia <a href="tel:${esc(c.assistPhone.replace(/\s/g, ''))}">${esc(c.assistPhone)}</a>` : ''}</div></div>`);
    if (urgent || soon.length) cards.push(`
      <div class="card"><div class="label">Mantenimiento</div><div class="big ${urgent ? 'bad' : 'warn'}">${urgent ? urgent + ' pasado' + (urgent > 1 ? 's' : '') : 'Pronto'}</div>
        <div class="hint">${ms.filter(x => x.s.cls === 'bad' || (x.s.cls === 'warn' && x.m.last)).map(x => esc(x.m.name)).join(' · ')}</div></div>`);
    const tw = window.VoyagerTyre ? window.VoyagerTyre.warnings() : [];
    if (tw.length) cards.push(`
      <div class="card"><div class="label">Rueda delantera derecha</div><div class="big warn">Mirar</div>
        <div class="hint">${tw.map(esc).join(' · ')}</div></div>`);
    if (cards.length === 1) cards.push(`<div class="card"><div class="label">Avisos</div><div class="big">Todo en orden</div><div class="hint">ITV, seguro y mantenimiento sin nada pendiente</div></div>`);
    $('#summary').innerHTML = cards.join('');
  }

  // ---------- Pre-ITV ----------
  const ITV_ITEMS = [
    ['brake', 'Testigo BRAKE apagado con el freno de mano quitado', 'Si se enciende, mirar el nivel del líquido de frenos.'],
    ['testigos', 'Ningún testigo encendido con el motor en marcha', 'Motor, ABS, airbag, aceite, batería.'],
    ['luces', 'Todas las luces funcionan', 'Cruce, largas, antiniebla, intermitentes, freno (las 3), marcha atrás, matrícula.'],
    ['neumaticos', 'Neumáticos con más de 1,6 mm y sin cortes', 'También el de repuesto. Misma medida en cada eje.'],
    ['frenos', 'Frenos sin ruidos y el coche no se va a un lado', ''],
    ['freno_mano', 'El freno de mano sujeta en cuesta', ''],
    ['humos', 'Sin humo negro al acelerar a fondo en parado', `Prueba de opacidad: límite orientativo ${DEFAULTS.car.opacityLimit.toFixed(1).replace('.', ',')} m⁻¹. Llevar el motor caliente y haber hecho un viaje por autovía antes.`, 'opacity'],
    ['fugas', 'Sin fugas de aceite, gasoil o agua debajo', ''],
    ['escape', 'Escape sin agujeros ni ruidos', ''],
    ['parabrisas', 'Parabrisas sin grietas en la zona del conductor y escobillas bien', 'Y líquido limpiaparabrisas lleno.'],
    ['claxon', 'El claxon funciona', ''],
    ['cinturones', 'Cinturones abrochan y recogen bien', 'Todas las plazas.'],
    ['chaleco', 'Chalecos y triángulos / baliza V16 en el coche', 'Desde 2026 la baliza V16 conectada sustituye a los triángulos.'],
    ['papeles', 'Llevar permiso de circulación, ficha técnica y seguro', 'Y el informe de la ITV anterior.'],
  ];
  function renderItv() {
    const c = db.car, r = c.itvResult, bad = itvBad(c), due = itvDueOf(c), d = daysBetween(today(), due);
    const from = addMonths(c.itvDue, -1);
    const n2 = v => String(v).replace('.', ',');
    let last = '';
    if (r && r.date) {
      const defs = (r.defects || []).map(x => `<li><b class="${x.level === 'grave' ? 'bad' : 'warn'}">${x.level === 'grave' ? 'Grave' : 'Leve'}</b> ${esc(x.text || '')}${x.code ? ` <small>(${esc(x.code)})</small>` : ''}</li>`).join('');
      const P = r.prev || {}, extra = [r.km ? fmtKm(r.km) : '', r.opacity ? `opacidad ${n2(r.opacity)} m⁻¹` : P.opacity && P.date ? `opacidad ${n2(P.opacity)} m⁻¹ (medida el ${fmtDate(P.date)})` : '', r.cost === 0 ? 'gratis' : '', r.station ? esc(r.station) : '', r.report ? 'informe ' + esc(r.report) : ''].filter(Boolean).join(' · ');
      last = `<div class="label" style="margin-top:12px">Última ITV · ${fmtDate(r.date)}</div>
        <div class="big ${bad ? 'bad' : ''}">${bad ? 'Desfavorable' : r.result === 'favorable' ? 'Favorable' : esc(r.result || '')}</div>
        ${r.note ? `<p class="hint">${esc(r.note)}</p>` : ''}
        ${defs ? `<ul class="itvDefs">${defs}</ul>` : ''}
        ${extra ? `<p class="hint">${extra}</p>` : ''}
        ${bad ? '<button class="button" id="itvPassed">✅ Ya he pasado la ITV (favorable)</button>' : ''}`;
    }
    $('#itvInfo').innerHTML = `<div class="label">${bad ? 'Plazo para volver a la ITV' : 'Fecha límite'}</div>
      <div class="big ${d < 0 ? 'bad' : d < 30 ? 'warn' : ''}">${fmtDate(due)} · ${d < 0 ? 'caducada' : 'quedan ' + d + ' días'}</div>
      <p class="hint">${bad ? 'Arreglar los defectos y volver a la misma estación antes de esa fecha (la segunda inspección suele ser gratis o más barata).' : `Se puede pasar desde el ${fmtDate(from)} sin perder la fecha. Periodicidad anual. Presupuesto previsto: 60 €.`}</p>${last}`;
    $('#itvList').innerHTML = ITV_ITEMS.map(([id, t, h, extra]) => { if (extra === 'opacity' && db.car.lastOpacity) h += ` Última medida: ${String(db.car.lastOpacity).replace('.', ',')} m⁻¹.`; return `<li><label><input type="checkbox" data-id="${id}" ${db.itvChecks[id] ? 'checked' : ''}><span>${esc(t)}${h ? `<small>${esc(h)}</small>` : ''}</span></label></li>`; }).join('');
  }
  $('#itvList').addEventListener('change', e => { const id = e.target.dataset.id; if (id) { db.itvChecks[id] = e.target.checked; save(); } });
  $('#itvInfo').addEventListener('click', e => {
    if (e.target.id !== 'itvPassed') return;
    if (e.target.dataset.sure !== '1') { e.target.dataset.sure = '1'; e.target.textContent = '¿Seguro que la ITV salió favorable? Toca otra vez'; return; }
    const r = db.car.itvResult || {};
    db.car.itvResult = { date: today(), result: 'favorable', prev: { date: r.date, result: r.result, deadline: r.deadline } };
    // Si se pasa dentro del mes antes de la fecha límite (o con la segunda visita de una desfavorable), se conserva el día: +1 año desde la fecha límite
    const due0 = db.car.itvDue, keep = due0 && today() >= addMonths(due0, -1) && today() <= (r.deadline || due0);
    db.car.itvDue = addMonths(keep ? due0 : today(), 12); db.car.updated = Date.now();
    save(); render(); if (window.VoyagerItvLock) window.VoyagerItvLock.paint();
  });
  $('#itvReset').addEventListener('click', () => { db.itvChecks = {}; save(); renderItv(); });

  let lastScan = null;
  $('#itvScan').addEventListener('click', async () => {
    if (!(await needObd())) return;
    const out = $('#itvResult'); out.innerHTML = '<p class="hint">Comprobando… (unos segundos)</p>';
    const mil = await OBD.readMil();
    let codes = { stored: [], pending: [] };
    try { codes = await OBD.readDtcs(); } catch {}
    const ready = await OBD.readReadiness();
    const volt = await OBD.readVoltage();
    const temp = await OBD.readPid('coolant');
    lastScan = { date: today(), mil, codes, ready, volt, temp };
    recordDtcs(codes);
    const notReady = (ready || []).filter(m => !m.ready);
    const okAll = mil && !mil.on && !codes.stored.length && !notReady.length;
    const items = [];
    items.push(mil == null ? `<li class="warn">No se pudo leer el testigo de avería.</li>`
      : mil.on ? `<li class="bad">Testigo de avería del motor ENCENDIDO. En la ITV es defecto grave.</li>`
      : `<li class="ok">Testigo de avería del motor apagado.</li>`);
    items.push(codes.stored.length ? `<li class="bad">${codes.stored.length} avería(s) guardada(s): ${codes.stored.join(', ')}. Mira la pestaña Averías.</li>` : `<li class="ok">Sin averías guardadas.</li>`);
    if (codes.pending.length) items.push(`<li class="warn">Averías en observación: ${codes.pending.join(', ')}.</li>`);
    if (ready == null) items.push(`<li class="warn">El coche no informa de los autodiagnósticos (normal en algunos diésel de esta época).</li>`);
    else if (notReady.length) items.push(`<li class="warn">Autodiagnósticos sin terminar: ${notReady.map(m => m.name).join(', ')}. Si se han borrado averías hace poco, conduce unos días (ciudad y carretera) antes de la ITV.</li>`);
    else items.push(`<li class="ok">Autodiagnósticos completos.</li>`);
    if (volt != null) items.push(`<li class="${volt < 12.2 ? 'warn' : 'ok'}">Batería: ${volt.toFixed(1).replace('.', ',')} V ${volt < 12.2 ? '(baja con el motor parado; revisar)' : ''}</li>`);
    if (temp != null) items.push(`<li class="${temp < 70 ? 'warn' : 'ok'}">Motor a ${temp} °C ${temp < 70 ? '(para la prueba de humos conviene llegar caliente)' : ''}</li>`);
    out.innerHTML = `<h3 class="${okAll ? 'ok' : 'warn'}" style="margin-top:14px">${okAll ? 'Todo bien para la ITV por la parte del OBD' : 'Hay cosas que revisar'}</h3><ul>${items.join('')}</ul>`;
  });

  // ---------- Averías ----------
  function recordDtcs(codes) {
    const all = [...codes.stored, ...codes.pending];
    all.forEach(code => {
      const ex = db.dtcHistory.find(h => h.code === code);
      if (ex) { ex.last = today(); ex.times = (ex.times || 1) + 1; }
      else db.dtcHistory.unshift({ code, first: today(), last: today(), times: 1 });
    });
    save();
  }
  const dtcHtml = (code, extra = '') => {
    const d = DTC.describe(code);
    return `<div class="dtc"><b>${esc(d.code)}</b><span class="pill ${d.level}">${{ alta: 'Importante', media: 'Revisar', baja: 'Leve' }[d.level]}</span>${extra}
      <div>${esc(d.title)}</div><div class="hint">${esc(d.advice)}</div></div>`;
  };
  $('#dtcRead').addEventListener('click', async () => {
    if (!(await needObd())) return;
    const out = $('#dtcResult'); out.innerHTML = '<p class="hint">Leyendo…</p>';
    try {
      const codes = await OBD.readDtcs();
      recordDtcs(codes);
      lastScan = Object.assign(lastScan || {}, { date: today(), codes });
      if (!codes.stored.length && !codes.pending.length) out.innerHTML = '<p class="ok"><b>No hay averías guardadas en el motor.</b></p><p class="hint">Este adaptador solo ve el motor (y a veces el cambio). Airbag o ABS necesitan equipo de taller.</p>';
      else out.innerHTML = codes.stored.map(c => dtcHtml(c)).join('') + codes.pending.map(c => dtcHtml(c, ' <span class="pill">En observación</span>')).join('');
      renderDtcHistory();
    } catch { out.innerHTML = '<p class="bad">No respondió el coche. Pon el contacto y vuelve a probar.</p>'; }
  });
  $('#dtcClear').addEventListener('click', async () => {
    if (!(await needObd())) return;
    if (!confirm('Borrar averías apaga el testigo, pero no arregla nada. Además, la ITV puede notar que se han borrado hace poco. ¿Borrar de todas formas? (Mejor hacerlo con el motor parado y el contacto puesto)')) return;
    try {
      const ok = await OBD.clearDtcs();
      $('#dtcResult').innerHTML = ok ? '<p class="ok">Averías borradas. Si vuelven a salir, el problema sigue ahí.</p>' : '<p class="warn">El coche no confirmó el borrado.</p>';
    } catch { $('#dtcResult').innerHTML = '<p class="bad">No respondió el coche.</p>'; }
  });
  const lookup = () => { const v = $('#dtcInput').value.trim(); $('#dtcLookupResult').innerHTML = v ? dtcHtml(v) : ''; };
  $('#dtcLookup').addEventListener('click', lookup);
  $('#dtcInput').addEventListener('keydown', e => { if (e.key === 'Enter') lookup(); });
  function renderDtcHistory() {
    $('#dtcHistory').innerHTML = db.dtcHistory.length
      ? db.dtcHistory.map(h => dtcHtml(h.code, ` <span class="hint">visto ${h.times} vez/veces · último ${fmtDate(h.last)}</span>`)).join('')
      : '<p class="hint">Todavía no se ha leído ninguna avería.</p>';
  }

  // ---------- Vigilante de averías ----------
  // Mientras el OBD está conectado mira cada poco si el coche apunta una avería nueva.
  // En cuanto aparece, guarda la hora, el sitio, la "foto" del coche y el último minuto de datos, y avisa.
  // Para no estorbar a los datos en directo hace como mucho una pregunta extra en cada vuelta.
  const VIG = { MIL_EVERY: 10000, CODES_EVERY: 30000, RING_MS: 90000 };
  const vig = { on: false, start: 0, lastMil: 0, lastCodes: 0, checks: 0, mil: null, seen: new Set(), first: true, hurryUntil: 0, ring: [], lastErr: '', busy: false };
  function vigReset() { Object.assign(vig, { on: false, start: Date.now(), lastMil: 0, lastCodes: 0, checks: 0, mil: null, first: true, hurryUntil: 0, ring: [], lastErr: '' }); vig.seen = new Set(); }
  function vigRing() {
    const now = Date.now();
    vig.ring.push({ t: now, rpm: live.rpm ?? null, coolant: live.coolant ?? null, load: live.load ?? null, map: live.map ?? null, intake: live.intake ?? null, rail: live.rail ?? null, volt: live.volt ?? null, speed: gps && now - gps.t < 5000 ? gps.speed : null });
    while (vig.ring.length && now - vig.ring[0].t > VIG.RING_MS) vig.ring.shift();
  }
  // Resumen del último minuto y medio: valor más bajo, más alto y el último de cada dato
  function ringSummary() {
    const keys = ['rpm', 'speed', 'coolant', 'load', 'map', 'intake', 'rail', 'volt'], out = {};
    keys.forEach(k => {
      const v = vig.ring.map(r => r[k]).filter(x => x != null);
      if (v.length) out[k] = { min: Math.min(...v), max: Math.max(...v), last: v[v.length - 1] };
    });
    return out;
  }
  // Una sola pregunta al coche por vuelta del panel en directo
  async function vigTick() {
    if (!OBD.isConnected() || !OBD.ecuOk() || vig.busy) return;
    const now = Date.now();
    vig.on = true;
    const hurry = now < vig.hurryUntil;
    vig.busy = true;
    try {
      if (vig.first || now - vig.lastCodes >= (hurry ? VIG.MIL_EVERY : VIG.CODES_EVERY)) { vig.lastCodes = now; await vigCodes(); }
      else if (now - vig.lastMil >= VIG.MIL_EVERY) {
        vig.lastMil = now;
        const m = await OBD.readMil();
        if (m) {
          const changed = vig.mil && (m.on !== vig.mil.on || m.count !== vig.mil.count);
          vig.mil = m;
          if (changed) vig.lastCodes = 0;   // ha cambiado algo: mirar los códigos ya en la siguiente vuelta
        }
      }
    } finally { vig.busy = false; }
    renderVig();
  }
  async function vigCodes() {
    let codes;
    try { codes = await OBD.readDtcs(); vig.checks++; vig.lastErr = ''; }
    catch { vig.lastErr = 'El coche no contestó a la última comprobación.'; return; }
    // Un código nuevo solo cuenta si sale también en una segunda lectura: al arrancar o con
    // la conexión a medias llegan respuestas basura que parecen averías
    const all = [...codes.stored, ...codes.pending];
    if (all.some(c => !vig.seen.has(c))) {
      let again;
      try { await new Promise(r => setTimeout(r, 1500)); again = await OBD.readDtcs(); } catch { return; }
      const ok = new Set([...again.stored, ...again.pending]);
      codes = { stored: codes.stored.filter(c => ok.has(c)), pending: codes.pending.filter(c => ok.has(c)) };
    }
    found([...codes.stored, ...codes.pending], 'normal', null, codes);
  }
  async function found(list, how, deepInfo, codes) {
    const fresh = list.filter(c => !vig.seen.has(c));
    const wasFirst = vig.first;
    vig.first = false;
    if (!fresh.length) return;
    fresh.forEach(c => vig.seen.add(c));
    if (codes) recordDtcs(codes); else recordDtcs({ stored: fresh, pending: [] });
    const freeze = await OBD.readFreeze();
    const ev = makeEvent(wasFirst && how === 'normal' ? 'conectar' : 'nueva', fresh, freeze);
    if (codes) ev.pending = fresh.filter(c => codes.pending.includes(c));
    if (deepInfo) ev.deep = deepInfo.filter(d => fresh.includes(d.code)).map(d => ({ code: d.code, st: d.status.toString(16).padStart(2, '0').toUpperCase() }));
    saveEvent(ev);
    // Lo que ya estaba guardado al conectar se apunta, pero solo se avisa en voz alta de lo nuevo
    alertEvent(ev, ev.kind === 'nueva');
  }
  function makeEvent(kind, codes, freeze) {
    const now = Date.now(), fresh = gps && now - gps.t < 15000;
    return {
      id: 'e' + now, t: now, kind, codes, mil: vig.mil ? { ...vig.mil } : null,
      lat: fresh ? +gps.lat.toFixed(5) : null, lon: fresh ? +gps.lon.toFixed(5) : null,
      now: { rpm: live.rpm ?? null, speed: fresh ? gps.speed : null, coolant: live.coolant ?? null, load: live.load ?? null, map: live.map ?? null, intake: live.intake ?? null, rail: live.rail ?? null, volt: live.volt ?? null },
      before: ringSummary(), freeze: freeze || null, trip: trip ? trip.start : null,
    };
  }
  function saveEvent(ev) {
    db.dtcEvents = [ev, ...(db.dtcEvents || [])].slice(0, 200);
    save();
    // Sin GPS en marcha: pedir el sitio una vez para saber dónde pasó
    if (ev.lat == null && navigator.geolocation) navigator.geolocation.getCurrentPosition(p => {
      ev.lat = +p.coords.latitude.toFixed(5); ev.lon = +p.coords.longitude.toFixed(5); save(); renderVig();
    }, () => {}, { enableHighAccuracy: true, maximumAge: 60000, timeout: 20000 });
    if (trip) {   // también como momento para buscar en la dashcam
      const m = trip.marks || (trip.marks = []);
      m.push({ t: ev.t, k: 'averia', v: ev.now.speed, lat: ev.lat, lon: ev.lon });
      persistTrip();
    }
    renderVig(); renderDtcHistory();
  }
  // Aviso: pitido, voz y cartel en el salpicadero
  function alertEvent(ev, loud) {
    const txt = ev.kind === 'chivato'
      ? (ev.codes.length ? 'Apuntado. El coche tiene ' + ev.codes.join(', ') : 'Apuntado el momento. Sigo mirando un par de minutos')
      : (ev.kind === 'conectar' ? 'Avería guardada de antes: ' : '¡Avería nueva pillada! ') + ev.codes.join(', ');
    const el = $('#dAlert');
    if (el) { el.textContent = '⚠ ' + txt + ' · ' + hhmmss(ev.t); el.hidden = false; clearTimeout(alertEvent.tm); alertEvent.tm = setTimeout(() => { el.hidden = true; }, 60000); }
    $$('[data-sub="dtc"], .tabs button[data-tab="coche"]').forEach(b => b.classList.add('alert'));
    if (!loud) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext, ctx = alertEvent.ctx || (alertEvent.ctx = new AC());
      [0, 0.25, 0.5].forEach(d => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880; g.gain.value = 0.25; o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.15); });
    } catch {}
    try {
      if (window.speechSynthesis) {
        const say = ev.kind === 'chivato' ? txt : 'Avería nueva. Código ' + ev.codes.map(c => c.split('').join(' ')).join(', y ') + '. Queda guardada para Javi.';
        const u = new SpeechSynthesisUtterance(say); u.lang = 'es-ES'; speechSynthesis.speak(u);
      }
    } catch {}
  }
  // Botón «Lo veo encendido»: apunta el momento aunque el coche no dé ningún código
  async function sawLight() {
    const ev = makeEvent('chivato', [], null);
    if (OBD.isConnected() && OBD.ecuOk()) {
      const wait = Date.now() + 8000;
      while (vig.busy && Date.now() < wait) await new Promise(r => setTimeout(r, 200));
      vig.busy = true;
      try {
        ev.mil = await OBD.readMil();
        try { const c = await OBD.readDtcs(); ev.codes = [...c.stored, ...c.pending]; ev.pending = c.pending; recordDtcs(c); ev.codes.forEach(x => vig.seen.add(x)); } catch {}
        if (ev.codes.length) ev.freeze = await OBD.readFreeze();
      } finally { vig.busy = false; }
      vig.hurryUntil = Date.now() + 120000;   // los dos minutos siguientes, mirar más a menudo
    }
    saveEvent(ev);
    alertEvent(ev, true);
  }
  const VAL = { rpm: ['rpm', ''], speed: ['km/h', ''], coolant: ['°C motor', ''], load: ['% carga', ''], map: ['kPa turbo', ''], intake: ['°C aire', ''], rail: ['bar gasoil', ''], volt: ['V batería', ''] };
  const vigFmt = (k, v) => k === 'volt' ? v.toFixed(1).replace('.', ',') : Math.round(v).toLocaleString('es-ES');
  const valsText = o => Object.keys(VAL).filter(k => o && o[k] != null).map(k => vigFmt(k, o[k]) + ' ' + VAL[k][0]).join(' · ');
  const rangeText = o => Object.keys(VAL).filter(k => o && o[k]).map(k => `${VAL[k][0]} ${vigFmt(k, o[k].min)}–${vigFmt(k, o[k].max)}`).join(' · ');
  const KIND = { nueva: 'Avería nueva mientras conducías', conectar: 'Ya estaba guardada al conectar', chivato: 'Marcaste «lo veo encendido»' };
  const fmtDT = t => new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  function eventText(ev) {
    const L = [`${fmtDT(ev.t)} · ${KIND[ev.kind] || ''}`];
    L.push(ev.codes.length ? 'Códigos: ' + ev.codes.map(c => `${c}${(ev.pending || []).includes(c) ? ' (en observación)' : ''} (${DTC.describe(c).title})`).join(', ') : 'El coche no dio ningún código en ese momento.');
    if (ev.mil) L.push(`Testigo de avería del motor según el coche: ${ev.mil.on ? 'encendido' : 'apagado'}${ev.mil.count ? ', ' + ev.mil.count + ' código(s)' : ''}`);
    if (ev.deep && ev.deep.length) L.push('Lectura a fondo: ' + ev.deep.map(d => d.code + ' (estado ' + d.st + ')').join(', '));
    if (ev.lat != null) L.push(`Sitio: https://maps.google.com/?q=${ev.lat},${ev.lon}`);
    const nv = valsText(ev.now); if (nv) L.push('En ese momento: ' + nv);
    const bv = rangeText(ev.before); if (bv) L.push('Minuto y medio antes (mín–máx): ' + bv);
    if (ev.freeze) { const fv = valsText(ev.freeze.data); L.push(`Foto que guardó el coche (por ${ev.freeze.code})${fv ? ': ' + fv : ''}`); }
    return L;
  }
  function renderVig() {
    const box = $('#vigState'); if (!box) return;
    const ok = OBD.isConnected() && OBD.ecuOk();
    const ago = vig.lastCodes ? Math.round((Date.now() - vig.lastCodes) / 1000) : null;
    box.innerHTML = ok
      ? `<p class="ok"><b>Vigilando.</b> Miro el testigo cada 10 s y los códigos cada 30 s. ${vig.checks} comprobaciones${ago != null ? ', la última hace ' + ago + ' s' : ''}.${vig.mil ? ' Testigo del motor: ' + (vig.mil.on ? '<b class="bad">encendido</b>' : 'apagado') + '.' : ''}</p>${vig.lastErr ? `<p class="warn">${esc(vig.lastErr)}</p>` : ''}`
      : '<p class="hint">Conecta el OBD y vigilo solo mientras conduces. Deja la app abierta (por ejemplo en el salpicadero): con la pantalla apagada o en otra app no puedo mirar.</p>';
    const list = db.dtcEvents || [];
    $('#vigEvents').innerHTML = list.length
      ? list.slice(0, 30).map(ev => `<div class="dtc vigev"><b>${esc(fmtDT(ev.t))}</b> <span class="pill ${ev.kind === 'nueva' ? 'alta' : ev.kind === 'chivato' ? 'media' : 'baja'}">${esc(KIND[ev.kind] || '')}</span>
          ${eventText(ev).slice(1).map(l => `<div class="hint">${l.startsWith('Sitio: ') ? `Sitio: <a href="${esc(l.slice(7))}" target="_blank" rel="noopener">ver en el mapa</a>` : esc(l)}</div>`).join('')}
          <button class="link" data-del="${esc(ev.id)}">Quitar</button></div>`).join('')
      : '<p class="hint">Todavía no se ha pillado nada.</p>';
  }
  $('#vigEvents').addEventListener('click', e => {
    const id = e.target.dataset.del; if (!id || !confirm('¿Quitar este apunte?')) return;
    db.dtcEvents = (db.dtcEvents || []).filter(x => x.id !== id); markDeleted(id); save(); renderVig();
  });
  $('#vigSaw').addEventListener('click', sawLight);
  setInterval(() => { if ($('#tab-dtc').classList.contains('active')) renderVig(); }, 5000);


  // ---------- Libro ----------
  const TYPE_LABEL = { compra: 'Compra', repostaje: 'Repostaje', km: 'Km', mantenimiento: 'Mantenimiento', reparacion: 'Reparación', recorrido: 'Recorrido', otro: 'Otro' };
  const form = $('#entryForm');
  function syncForm() {
    const t = form.type.value;
    form.querySelectorAll('[data-for]').forEach(l => l.hidden = l.dataset.for !== t);
  }
  form.type.addEventListener('change', syncForm);
  $('#maintSelect').innerHTML = db.maint.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
  form.date.value = today();
  syncForm();
  // Un apunte del libro: lo usan el formulario y JuLIÁn (julian.js)
  function addEntry(f) {
    const entry = { id: 'l' + Date.now(), type: f.type, date: f.date, km: f.km ? +f.km : null, cost: f.cost ? +f.cost : null, notes: f.notes || '' };
    if (f.type === 'repostaje') { entry.liters = f.liters ? +f.liters : null; entry.station = f.station || ''; entry.full = !!f.full; }
    if (f.type === 'mantenimiento') {
      const m = db.maint.find(x => x.id === f.maintId);
      entry.maintId = f.maintId; entry.notes = (m ? m.name : '') + (f.notes ? ' · ' + f.notes : '');
      if (m && (!m.last || m.last.date <= f.date)) m.last = { date: f.date, km: entry.km };
    }
    db.log.push(entry); save();
    render();
  }
  form.addEventListener('submit', e => {
    e.preventDefault();
    addEntry(Object.fromEntries(new FormData(form)));
    form.reset(); form.date.value = today(); syncForm();
  });
  function consumption() { const o = officialFuel(); return o.real ? o.l100 : null; }
  function renderLibro() {
    $('#maint').innerHTML = `<table>${db.maint.map(m => {
      const s = maintStatus(m);
      const every = [m.km ? fmtKm(m.km) : '', m.months ? m.months + ' meses' : ''].filter(Boolean).join(' / ');
      return `<tr><td><b>${esc(m.name)}</b><div class="hint">${every ? 'cada ' + every : ''}</div></td><td class="${s.cls}">${esc(s.text)}</td></tr>`;
    }).join('')}</table><p class="hint">Intervalos orientativos: confírmalos con Javi. Para marcar uno como hecho, apúntalo abajo como «Mantenimiento».</p>`;
    const rows = [...db.log].sort((a, b) => a.date < b.date ? 1 : -1);
    const cons = consumption();
    const fuelCost = db.log.filter(e => e.type === 'repostaje' && e.cost).reduce((s, e) => s + e.cost, 0);
    $('#log').innerHTML = (cons ? `<p><b>Consumo oficial:</b> ${cons.toFixed(1).replace('.', ',')} L/100 km (de depósito lleno a depósito lleno) · gastado en gasoil: ${fmtEur(fuelCost)}</p>` : '<p class="hint">Apunta dos repostajes seguidos llenando el depósito, con los km del cuadro, para ver el consumo oficial.</p>')
      + `<table><tr><th>Fecha</th><th>Qué</th><th class="num">Km</th><th class="num">€</th><th></th></tr>${rows.map(e => `
      <tr><td>${fmtDate(e.date)}</td><td><b>${TYPE_LABEL[e.type] || e.type}</b>${e.liters ? ` · ${String(e.liters).replace('.', ',')} L` : ''}${e.station ? ' · ' + esc(e.station) : ''}<div class="hint">${esc(e.notes)}</div></td>
      <td class="num">${e.km ? Math.round(e.km).toLocaleString('es-ES') : ''}</td><td class="num">${fmtEur(e.cost)}</td>
      <td><button class="del" data-del="${e.id}" title="Borrar">✕</button></td></tr>`).join('')}</table>`;
  }
  $('#log').addEventListener('click', e => {
    const id = e.target.dataset.del; if (!id) return;
    if (!confirm('¿Borrar esta anotación?')) return;
    db.log = db.log.filter(x => x.id !== id); markDeleted(id); save(); render();
  });
  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  $('#csvExport').addEventListener('click', () => {
    const head = ['fecha', 'tipo', 'km', 'litros', 'gasolinera', 'importe_eur', 'notas'];
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [...db.log].sort((a, b) => a.date < b.date ? -1 : 1).map(e => [e.date, TYPE_LABEL[e.type] || e.type, e.km ?? '', e.liters ?? '', e.station ?? '', e.cost ?? '', e.notes ?? ''].map(q).join(';'));
    download(`voyager_libro_${today()}.csv`, '﻿' + [head.join(';'), ...lines].join('\r\n'), 'text/csv');
  });
  $('#backupExport').addEventListener('click', () => download(`voyager_copia_${today()}.json`, JSON.stringify(db, null, 2), 'application/json'));
  // Junta dos copias sin perder nada: listas por id, mantenimiento por la fecha más reciente
  function mergeData(data) {
    const byId = (mine, theirs, key = 'id') => {
      const out = [...(mine || [])], seen = new Set(out.map(x => x[key]));
      (theirs || []).forEach(x => { if (!seen.has(x[key])) { out.push(x); seen.add(x[key]); } });
      return out;
    };
    const newer = (data.updated || 0) > (db.updated || 0), mineDash = db.car && db.car.dash, mineParked = db.car && db.car.parked;
    db.car = newer ? Object.assign({}, db.car, data.car) : Object.assign({}, data.car, db.car);
    for (const k of Object.keys(data.car || {})) if (db.car[k] == null || db.car[k] === '') db.car[k] = data.car[k];
    // ITV: manda siempre el resultado más reciente (y a igual fecha, el favorable; y a igualdad, el que trae el informe escaneado), venga de donde venga
    { const a = (data.car || {}).itvResult, b = db.car.itvResult, rank = r => r && r.date ? r.date + (r.result === 'favorable' ? '1' : '0') + (r.report ? '1' : '0') : '';
      if (a && rank(a) > rank(b)) { db.car.itvResult = a; if (data.car.itvDue) db.car.itvDue = data.car.itvDue; } }
    // v117 coste por km: manda el costRef con la fecha más nueva (la revisión del domingo lo actualiza en tus datos y el aparato lo pisaba)
    { const a = (data.car || {}).costRef, b = db.car.costRef, d = r => (r && r.date) || ''; if (a && d(a) > d(b)) db.car.costRef = a; }
    // v94 dónde está aparcada: manda el sitio más nuevo, venga del iPhone o del iPad
    { const a = (data.car || {}).parked, when = p => p ? Math.max(p.t || 0, p.at || 0) : 0; if (when(a) > when(db.car.parked)) db.car.parked = a; else if (when(mineParked) > when(db.car.parked)) db.car.parked = mineParked; }
    // Disposición del salpicadero: de iPhone y de iPad, cada una se queda con la más reciente
    { const a = (newer ? mineDash : (data.car || {}).dash) || {}, b = (newer ? (data.car || {}).dash : mineDash) || {}, out = Object.assign({}, a);
      for (const k of Object.keys(b)) if (!out[k] || (b[k] && (b[k].t || 0) > (out[k].t || 0))) out[k] = b[k];
      if (Object.keys(out).length) db.car.dash = out; }
    db.deleted = [...new Set([...(db.deleted || []), ...(data.deleted || [])])].slice(-500);
    const gone = new Set(db.deleted);
    db.log = byId(db.log, data.log).filter(x => !gone.has(x.id));
    db.trips = byId(db.trips, data.trips).filter(x => !gone.has(x.id)).sort((x, y) => (y.start || 0) - (x.start || 0)).slice(0, 30);
    const fin = {}; for (const x of [...(data.diary || []), ...(db.diary || [])]) if (x.fin) fin[x.id] = x.fin;   // un aparato con la app anterior no lo trae: no se pierde
    db.diary = byId(db.diary, data.diary).filter(x => !gone.has(x.id)).sort((x, y) => (y.start || 0) - (x.start || 0)).slice(0, 1500);
    for (const x of db.diary) if (!x.fin && fin[x.id]) x.fin = fin[x.id];
    db.destinations = byId(db.destinations, data.destinations).filter(x => !gone.has(x.id));
    // Rutas privadas: último cambio por ruta, no por el documento entero.
    for (const [k,x] of Object.entries(data.savedRoutes || {})) { const m=(db.savedRoutes=db.savedRoutes||{})[k]; if(x && x.id===k && /^[A-Za-z0-9-]{1,100}$/.test(k) && Number.isFinite(x.t) && (!m||x.t>(m.t||0))) db.savedRoutes[k]=x; }
    // Correcciones de aparcamiento: conservar la última observación por id, incluida la restauración del dato base.
    for (const [k, x] of Object.entries(data.parkingEdits || {})) { const m = (db.parkingEdits = db.parkingEdits || {})[k]; if (x && typeof x.t === 'number' && (!m || x.t > (m.t || 0))) db.parkingEdits[k] = x; }
    // 1.1: toques en tus sitios (qué destinos usas de verdad) y sitios que no quieres que se propongan
    db.destGo = byId(db.destGo, data.destGo).sort((x, y) => (x.t || 0) - (y.t || 0)).slice(-300);
    for (const [k, x] of Object.entries(data.destPin || {})) { const m = (db.destPin = db.destPin || {})[k]; if (!m || (x.t || 0) > (m.t || 0)) db.destPin[k] = x; }
    db.destNo = [...new Set([...(db.destNo || []), ...(data.destNo || [])])].slice(-50);
    // cruces aprendidos: de cada sitio se queda la copia con más pasadas
    const tm = new Map((db.turns || []).map(x => [x.id, x]));
    (data.turns || []).forEach(x => { const m = tm.get(x.id); if (!m || (x.n || 0) > (m.n || 0)) tm.set(x.id, x); });
    db.turns = [...tm.values()].sort((x, y) => (y.last || 0) - (x.last || 0)).slice(0, 400);
    const bm = new Map((db.bumps || []).map(x => [x.id, x]));
    (data.bumps || []).forEach(x => { const m = bm.get(x.id); if (!m || (x.n || 0) > (m.n || 0)) bm.set(x.id, x); });
    db.bumps = [...bm.values()].sort((x, y) => (y.last || 0) - (x.last || 0)).slice(0, 600);
    // v50 calles: de cada tramo se queda la copia con más pasadas
    if (data.roads && joinRoads(data.roads)) saveRoads();
    // v76: calles que tú marcaste como de adoquín (o no): manda lo último que dijiste
    if (data.roadSurf && (data.roadSurfT || 0) > (db.roadSurfT || 0)) { db.roadSurf = data.roadSurf; db.roadSurfT = data.roadSurfT; }
    // v53 colección y recuerdos: álbum, postales, por dónde pasó cada viaje, nombres de viajes y premios
    db.album = byId(db.album, data.album).filter(x => !gone.has(x.id)).sort((x, y) => (x.t || 0) - (y.t || 0)).slice(-800);
    (data.album || []).forEach(x => { if (x.chk) { const m = db.album.find(y => y.id === x.id); if (m) m.chk = 1; } });   // v56: pegatinas ya comprobadas
    if (data.places) { db.places = db.places || {}; for (const [k, p] of Object.entries(data.places)) { if (gone.has('place:' + k)) { delete db.places[k]; continue; } const m = db.places[k];
      if (!m) db.places[k] = p; else { m.first = Math.min(m.first || Infinity, p.first || Infinity); m.n = Math.max(m.n || 0, p.n || 0); if (m.fact === undefined && p.fact !== undefined) Object.assign(m, { fact: p.fact, wiki: p.wiki, img: p.img });
        if (p.c && !m.c) m.c = p.c; if (m.est && p.est === undefined && p.first <= m.first) { delete m.est; delete m.via; } } } }   // v57: país y «viaje de antes»
    // v91: vídeos de la dashcam ya guardados o borrados (recordar.js)
    if (data.dashcam) db.dashcam = { ...data.dashcam, ...db.dashcam, h: byId((db.dashcam || {}).h, data.dashcam.h).sort((x, y) => (x.t || 0) - (y.t || 0)).slice(-400) };
    if (data.tripGeo) { const mine = db.tripGeo || {}; db.tripGeo = Object.assign({}, data.tripGeo, mine);
      // v57: de los viajes de antes se queda la copia más avanzada (la que miró más puntos)
      for (const [k, g] of Object.entries(data.tripGeo)) if (/^old:/.test(k) && mine[k] && (g.done || (g.i || 0) > (mine[k].i || 0)) && !mine[k].done) db.tripGeo[k] = g; }
    if (data.memo) { db.memo = db.memo || {}; for (const [k, m] of Object.entries(data.memo)) if (!db.memo[k] || (m.t || 0) > (db.memo[k].t || 0)) db.memo[k] = m; }
    // v78 uso de la app: cada aparato solo suma lo suyo, así que de cada día y cosa se queda el número mayor
    if (data.uso) { db.uso = db.uso || {}; for (const [dv, u] of Object.entries(data.uso)) { const m = db.uso[dv];
      if (!m) { db.uso[dv] = u; continue; } m.since = Math.min(m.since || Infinity, u.since || Infinity); if (!m.names && u.names) m.names = u.names;
      m.days = m.days || {}; for (const [d, o] of Object.entries(u.days || {})) { const md = m.days[d] || (m.days[d] = {}); for (const [k, n] of Object.entries(o)) if ((n || 0) > (md[k] || 0)) md[k] = n; } } }
    if (data.awards) { db.awards = db.awards || {}; for (const [k, t] of Object.entries(data.awards)) db.awards[k] = Math.min(db.awards[k] || Infinity, t); }
    db.sounds = byId(db.sounds, data.sounds).sort((x, y) => (x.t || 0) - (y.t || 0)).slice(-60);
    db.dtcHistory = byId(db.dtcHistory, data.dtcHistory, 'code').filter(x => !gone.has('dtc:' + x.code));   // códigos falsos borrados
    db.dtcEvents = byId(db.dtcEvents, data.dtcEvents).filter(x => !gone.has(x.id)).sort((x, y) => (y.t || 0) - (x.t || 0)).slice(0, 200);
    db.battery = byId(db.battery, data.battery).sort((x, y) => (y.t || 0) - (x.t || 0)).slice(0, 120);
    db.itvChecks = newer ? Object.assign({}, db.itvChecks, data.itvChecks) : Object.assign({}, data.itvChecks, db.itvChecks);
    (data.maint || []).forEach(m => {
      const mine = db.maint.find(x => x.id === m.id);
      if (!mine) db.maint.push(m);
      else if (m.last && (!mine.last || m.last.date > mine.last.date)) mine.last = m.last;
    });
    // v66 menos coche: reglas y rutinas, la copia más reciente; motivos, alternativas y paseos, todo junto
    if (data.freno) { const a = db.freno || {}, b = data.freno, nw = (b.updated || 0) > (a.updated || 0);
      db.freno = Object.assign({}, nw ? a : b, nw ? b : a);
      db.freno.why = Object.assign({}, b.why, a.why); db.freno.walk = Object.assign({}, b.walk, a.walk); db.freno.split = Object.assign({}, b.split, a.split);
      db.freno.alt = byId(a.alt, b.alt).sort((x, y) => (x.t || 0) - (y.t || 0)).slice(-1500);
      db.freno.seenWeek = Math.max(a.seenWeek || 0, b.seenWeek || 0);
      // v73: preguntas sobre viajes (q), sus respuestas (qa: gana la más nueva, venga de la app o del panel) y sitios (place)
      db.freno.auto = Object.assign({}, b.auto, a.auto); db.freno.q = Object.assign({}, b.q, a.q); db.freno.place = Object.assign({}, b.place, a.place);
      db.freno.shops = Object.assign({}, b.shops, a.shops); for (const [k, v] of Object.entries(b.shops || {})) if ((a.shops || {})[k]) db.freno.shops[k] = { ...v, v: Object.assign({}, v.v, a.shops[k].v) };
      db.freno.qa = Object.assign({}, b.qa, a.qa); for (const [k, v] of Object.entries(b.qa || {})) if (!(a.qa || {})[k] || ((v && v.t) || 0) > ((a.qa[k] && a.qa[k].t) || 0)) db.freno.qa[k] = v; }
    db.updated = Math.max(db.updated || 0, data.updated || 0);
    window.dispatchEvent(new Event('voyager-shape'));
  }
  $('#backupImport').addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data.car || !data.log) throw 0;
      if (confirm('¿Combinar la copia con lo que ya hay en este aparato? (recomendado: así pasas recorridos del iPhone al iPad)\n\nAceptar = combinar · Cancelar = otras opciones')) {
        mergeData(data);
      } else {
        if (!confirm('¿Sustituir TODOS los datos de este aparato por los de la copia?')) return;
        db = data; for (const k of Object.keys(DEFAULTS)) if (db[k] == null) db[k] = structuredClone(DEFAULTS[k]);
      }
      save(); render(); alert('Copia recuperada.');
    } catch { alert('Ese archivo no es una copia de esta app.'); }
    e.target.value = '';
  });


  // ---------- Sincronización automática (repositorio privado de GitHub) ----------
  const SYNC_KEY = 'voyager.sync';
  let syncCfg = {}; try { syncCfg = JSON.parse(localStorage.getItem(SYNC_KEY)) || {}; } catch {}
  let syncTimer = null, syncing = false, syncState = '';
  const b64enc = s => btoa(unescape(encodeURIComponent(s)));
  const b64dec = s => decodeURIComponent(escape(atob(s.replace(/\s/g, ''))));
  const syncOn = () => !!(syncCfg.repo && syncCfg.token);
  const apiUrl = () => `https://api.github.com/repos/${syncCfg.repo}/contents/voyager.json`;
  const ghHeaders = () => ({ Authorization: 'Bearer ' + syncCfg.token, Accept: 'application/vnd.github+json' });
  // GitHub no manda el contenido de archivos de más de 1 MB (content vacío, encoding "none"): pedirlo en bruto
  async function ghText(j, name) {
    if (j.content && j.encoding === 'base64') return b64dec(j.content);
    const r = await fetch(`https://api.github.com/repos/${syncCfg.repo}/contents/${encodeURIComponent(name)}?t=${Date.now()}`,
      { headers: { ...ghHeaders(), Accept: 'application/vnd.github.raw' }, cache: 'no-store' });
    if (!r.ok) throw new Error('GitHub respondió ' + r.status);
    return await r.text();
  }
  // v57: otros archivos del repositorio privado (p. ej. viajes_antiguos.json con los viajes largos de antes de la app)
  window.VoyagerPriv = { on: syncOn, file: async (name, ref) => {
    if (!syncOn() || !navigator.onLine) return null;
    const r = await fetch(`https://api.github.com/repos/${syncCfg.repo}/contents/${encodeURIComponent(name)}?t=${Date.now()}${ref ? '&ref=' + ref : ''}`, { headers: ghHeaders(), cache: 'no-store' });
    if (r.status === 404) return { missing: true };
    if (!r.ok) throw new Error('GitHub respondió ' + r.status);
    return JSON.parse(await ghText(await r.json(), name));
  },
  // v93: pide a GitHub que haga una tarea ya (p. ej. «trafico»: leer las incidencias de la DGT)
  ask: async type => {
    if (!syncOn() || !navigator.onLine) return false;
    const r = await fetch(`https://api.github.com/repos/${syncCfg.repo}/dispatches`, { method: 'POST', headers: { ...ghHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ event_type: type }) });
    return r.ok;
  } };
  function setSyncState(msg) { syncState = msg; const el = $('#syncState'); if (el) el.textContent = msg; }

  async function pullRemote() {
    const r = await fetch(apiUrl() + '?t=' + Date.now(), { headers: ghHeaders(), cache: 'no-store' });
    if (r.status === 404) return { data: null, sha: null };
    if (r.status === 401 || r.status === 403) throw new Error('La clave no vale o no tiene permiso');
    if (!r.ok) throw new Error('GitHub respondió ' + r.status);
    const j = await r.json();
    return { data: JSON.parse(await ghText(j, 'voyager.json')), sha: j.sha };
  }
  // Dos copias son iguales aunque el orden de los datos cambie (antes se subía todo sin haber cambiado nada)
  const canon = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(q => [q, v[q]])) : v);
  // v83: conduciendo no se sube nada; se guarda en el aparato y se sube todo una vez al terminar el viaje.
  const driving = () => !!(trip && tripMoved(trip));
  let lastSync = 0, forced = false;
  async function syncNow(reason) {
    if (driving()) return;
    await roadsReady;
    if (!syncOn() || syncing || !navigator.onLine) { if (syncOn() && !navigator.onLine) setSyncState('Sin conexión: se sincronizará luego'); return; }
    syncing = true; forced = false; lastSync = Date.now(); setSyncState('Sincronizando…');
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const { data, sha } = await pullRemote();
        const before = canon(db);
        if (data && data.car) { mergeData(data); }
        const now = canon(db);
        if (now !== before) { persistDb(); render(); }
        if (data && canon(data) === now) break;  // ya iguales
        const body = JSON.stringify(db);         // sin espacios de adorno: menos de la mitad de tamaño
        const put = await fetch(apiUrl(), { method: 'PUT', headers: ghHeaders(), body: JSON.stringify({
          message: 'Datos Voyager ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + (reason ? ' · ' + reason : ''),
          content: b64enc(body), ...(sha ? { sha } : {}) }) });
        if (put.status === 409 || put.status === 422) continue;     // otro aparato guardó a la vez: repetir
        if (!put.ok) throw new Error('GitHub respondió ' + put.status);
        break;
      }
      syncCfg.last = Date.now(); try { localStorage.setItem(SYNC_KEY, JSON.stringify(syncCfg)); } catch {}
      setSyncState('Sincronizado ' + new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }));
    } catch (e) { setSyncState('Error al sincronizar: ' + (e.message || 'sin conexión')); }
    syncing = false;
  }
  // Al terminar un viaje, enseguida; el resto de cambios, como mucho una vez cada 2 minutos
  onSaved = () => { if (!syncOn()) return; clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(), forced ? 4000 : Math.max(4000, 120000 - (Date.now() - lastSync))); };
  window.addEventListener('voyager-trip-end', () => { forced = true; onSaved(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  window.addEventListener('online', () => syncNow());
  // Por defecto, el repo de datos va con el mismo usuario que publica la app (usuario.github.io)
  const defaultRepo = () => location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] + '/voyager-datos' : '';
  function renderSync() {
    $('#syncRepo').value = syncCfg.repo || defaultRepo();
    $('#syncToken').value = syncCfg.token ? '••••••••' : '';
    $('#syncOff').hidden = !syncOn();
    setSyncState(syncOn() ? (syncState || 'Activada') : 'Desactivada: los datos solo están en este aparato');
  }
  $('#syncForm').addEventListener('submit', async e => {
    e.preventDefault();
    const repo = ($('#syncRepo').value.trim() || defaultRepo()).replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, '');
    const tok = $('#syncToken').value.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { setSyncState('Escribe el repositorio como usuario/nombre'); return; }
    if (!tok && !syncCfg.token) { setSyncState('Falta pegar la clave de GitHub'); return; }
    syncCfg.repo = repo; if (tok && !tok.startsWith('••')) syncCfg.token = tok;
    try { localStorage.setItem(SYNC_KEY, JSON.stringify(syncCfg)); } catch {}
    renderSync(); await syncNow('primera vez');
  });
  $('#syncOff').addEventListener('click', () => {
    if (!confirm('¿Desactivar la sincronización en este aparato? Los datos se quedan aquí.')) return;
    syncCfg = {}; try { localStorage.removeItem(SYNC_KEY); } catch {} syncState = ''; renderSync();
  });

  // Copia a iCloud con el menú de compartir (Guardar en Archivos)
  $('#icloudSave').addEventListener('click', async () => {
    const text = JSON.stringify(db, null, 2);
    const name = 'voyager_datos.json';
    try {
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Datos Voyager' }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    download(name, text, 'application/json');
  });

  // ---------- Gasolineras ----------
  const API = 'https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/';
  let gasCache = null;
  const num = s => s ? parseFloat(String(s).replace(',', '.')) : NaN;
  function distKm(a, b, c, d) {
    const R = 6371, r = x => x * Math.PI / 180;
    const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function discount(name, price) {
    const n = (name || '').toUpperCase();
    if (n.includes('CARREFOUR')) return { price: price * 0.92, why: 'Club Carrefour −8 %' };
    if (n.includes('ALCAMPO')) return { price: price - 0.01, why: 'Alcampo −1 cént.' };
    if (n.includes('REPSOL')) return { price, why: 'Paga con Waylet: te devuelve saldo' };
    return { price, why: '' };
  }
  $('#gasFind').addEventListener('click', async () => {
    const out = $('#gasResult');
    out.innerHTML = '<div class="card"><p class="hint">Buscando tu ubicación…</p></div>';
    let pos;
    try {
      pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 }));
    } catch { out.innerHTML = '<div class="card"><p class="bad">No tengo permiso para saber dónde estás. Actívalo en Ajustes › Privacidad › Localización.</p></div>'; return; }
    const { latitude: lat, longitude: lon } = pos.coords;
    try {
      if (!gasCache || Date.now() - gasCache.t > 30 * 60000) {
        out.innerHTML = '<div class="card"><p class="hint">Descargando precios del Ministerio… (la primera vez tarda unos segundos)</p></div>';
        const r = await fetch(API, { headers: { Accept: 'application/json' } });
        if (!r.ok) throw new Error('HTTP');
        const j = await r.json();
        gasCache = { t: Date.now(), list: j.ListaEESSPrecio || [], fecha: j.Fecha };
      }
      const radius = +$('#gasRadius').value;
      const list = gasCache.list.map(s => {
        const p = num(s['Precio Gasoleo A']);
        const d = distKm(lat, lon, num(s['Latitud']), num(s['Longitud (WGS84)']));
        const disc = discount(s['Rótulo'], p);
        return { name: s['Rótulo'], addr: s['Dirección'], town: s['Municipio'], hours: s['Horario'], p, d, final: disc.price, why: disc.why, lat: num(s['Latitud']), lon: num(s['Longitud (WGS84)']) };
      }).filter(s => !isNaN(s.p) && s.d <= radius).sort((a, b) => a.final - b.final).slice(0, 15);
      if (!list.length) { out.innerHTML = `<div class="card"><p>No hay gasolineras con gasoil a menos de ${radius} km. Prueba con más distancia.</p></div>`; return; }
      db.car.fuelPriceNear = Math.round(list[0].final * 1000) / 1000; save();
      const full = db.car.tank;
      out.innerHTML = `<p class="hint">Precios del ${esc(gasCache.fecha || '')}. Ordenadas por precio final (con tus descuentos).</p>` + list.map((s, i) => `
        <div class="card station"><div><b>${i === 0 ? '🏆 ' : ''}${esc(s.name)}</b><div class="hint">${esc(s.addr)}, ${esc(s.town)} · a ${s.d.toFixed(1).replace('.', ',')} km</div>
          <div class="hint">${esc(s.hours)}</div>
          <a href="${wazeLL(s.lat, s.lon)}" target="_blank" rel="noopener">Ir con Waze</a> · <a href="https://maps.apple.com/?daddr=${s.lat},${s.lon}" target="_blank" rel="noopener">Mapas</a></div>
        <div class="price">${s.final.toFixed(3).replace('.', ',')} €<small>${s.why ? esc(s.why) + (s.final !== s.p ? ' · antes ' + s.p.toFixed(3).replace('.', ',') : '') : 'gasóleo A'}</small>
          <small>Lleno (~${full} L): ${fmtEur(s.final * full)}</small></div></div>`).join('');
    } catch {
      out.innerHTML = `<div class="card"><p class="bad">No se pudieron descargar los precios.</p><p class="hint">Puede ser la cobertura. También puedes mirarlos en <a href="https://geoportalgasolineras.es" target="_blank" rel="noopener">geoportalgasolineras.es</a>.</p></div>`;
    }
  });

  // ---------- Informe para Javi ----------
  function makeReport() {
    const c = db.car, l = lastKm();
    const L = [];
    L.push(`INFORME DEL COCHE · ${fmtDate(today())}`);
    L.push([c.model, c.plate, c.fuel].filter(Boolean).join(' · '));
    L.push(`Km: ${fmtKm(l?.km)} (lectura del ${fmtDate(l?.date)}), ahora aprox. ${fmtKm(estimatedKm())}`);
    const ir = itvBad(c);
    L.push(ir ? `ITV DESFAVORABLE el ${fmtDate(ir.date)}: volver antes del ${fmtDate(ir.deadline)}` : `ITV hasta: ${fmtDate(c.itvDue)}`);
    if (ir) (ir.defects || []).forEach(x => L.push(`  - ${x.level === 'grave' ? 'GRAVE' : 'leve'}: ${x.text}`));
    L.push('');
    const notes = $('#reportNotes').value.trim();
    if (notes) { L.push('LO QUE LE NOTO:'); L.push(notes); L.push(''); }
    if (lastScan) {
      L.push(`LECTURA OBD (${fmtDate(lastScan.date)}):`);
      if (lastScan.mil) L.push(`- Testigo de avería: ${lastScan.mil.on ? 'ENCENDIDO' : 'apagado'}`);
      const cs = lastScan.codes || { stored: [], pending: [] };
      if (!cs.stored.length && !cs.pending.length) L.push('- Sin códigos de avería');
      cs.stored.forEach(code => L.push(`- ${code}: ${DTC.describe(code).title}`));
      cs.pending.forEach(code => L.push(`- ${code} (en observación): ${DTC.describe(code).title}`));
      if (lastScan.volt) L.push(`- Batería: ${lastScan.volt.toFixed(1).replace('.', ',')} V`);
      L.push('');
    } else if (db.dtcHistory.length) {
      L.push('CÓDIGOS VISTOS ANTES:');
      db.dtcHistory.slice(0, 10).forEach(h => L.push(`- ${h.code} (${fmtDate(h.last)}): ${DTC.describe(h.code).title}`));
      L.push('');
    }
    const evs = (db.dtcEvents || []).slice(0, 8);
    if (evs.length) {
      L.push('AVERÍAS Y CHIVATO PILLADOS AL CONDUCIR:');
      evs.forEach(ev => { const t = eventText(ev); L.push('- ' + t[0]); t.slice(1).forEach(x => L.push('    ' + x)); });
      L.push('');
    }
    const ex = window.VoyagerExtras ? window.VoyagerExtras.report() : [];
    if (ex.length) { L.push('LO QUE HA NOTADO LA APP:'); ex.forEach(x => L.push('- ' + x)); L.push(''); }
    L.push('MANTENIMIENTO:');
    db.maint.forEach(m => L.push(`- ${m.name}: ${maintStatus(m).text}`));
    L.push('');
    const rep = db.log.filter(e => ['reparacion', 'mantenimiento'].includes(e.type)).sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 8);
    if (rep.length) { L.push('ÚLTIMOS TRABAJOS:'); rep.forEach(e => L.push(`- ${fmtDate(e.date)}${e.km ? ' · ' + fmtKm(e.km) : ''}: ${e.notes}${e.cost ? ' (' + fmtEur(e.cost) + ')' : ''}`)); L.push(''); }
    L.push('PREGUNTAS:');
    L.push('- ¿Cada cuánto toca la correa de distribución y cuándo se cambió?');
    L.push('- ¿Qué valor de opacidad trae la placa del fabricante?');
    L.push('- ¿Cuándo se cambió el líquido de frenos y el anticongelante?');
    L.push('- ¿Qué aceite y cuántos litros le pones? ¿Y qué presión de ruedas recomiendas?');
    L.push('- ¿Cada cuánto cambiamos el filtro de gasoil y lo purgamos de agua?');
    L.push('- ¿El cuadro tiene testigo de agua en el gasoil?');
    return L.join('\n');
  }
  $('#reportMake').addEventListener('click', () => { $('#reportText').textContent = makeReport(); });
  $('#reportShare').addEventListener('click', async () => {
    const text = $('#reportText').textContent || makeReport(); $('#reportText').textContent = text;
    if (navigator.share) { try { await navigator.share({ title: 'Informe Voyager', text }); } catch {} }
    else { await navigator.clipboard?.writeText(text); alert('Copiado. Pégalo en WhatsApp para Javi.'); }
  });
  $('#reportCopy').addEventListener('click', async () => {
    const text = $('#reportText').textContent || makeReport(); $('#reportText').textContent = text;
    try { await navigator.clipboard.writeText(text); status('Informe copiado.'); setTimeout(() => status(''), 2000); } catch { alert('No se pudo copiar.'); }
  });
  $('#reportNotes').value = (() => { try { return localStorage.getItem('voyager.notes') || ''; } catch { return ''; } })();
  $('#reportNotes').addEventListener('input', e => { try { localStorage.setItem('voyager.notes', e.target.value); } catch {} });

  // ---------- Pintar ----------
  function renderTurnInfo() {
    const el = $('#turnInfo'); if (!el) return;
    const T = db.car.turnStats, places = (db.turns || []).filter(r => r.n >= 3).length, pct = (a, b) => b ? Math.round(a / b * 100) + ' %' : '—';
    if (!T || !T.n) { el.innerHTML = '<p class="hint">Aún no ha aprendido nada: aprende sola al conducir con el salpicadero abierto.</p>'; return; }
    const L = [`<b>${T.n}</b> giros vistos · <b>${places}</b> cruces por los que pasas a menudo`];
    if (T.hn) L.push(`Pones el intermitente en el <b>${pct(T.sig, T.hn)}</b> de los giros${T.sig ? `, unos <b>${String(T.lead).replace('.', ',')} s</b> antes` : ''}`);
    else L.push('Para saber cuándo pones el intermitente, activa 🎧 en el salpicadero.');
    if (T.ro) L.push(`Rotondas: ${T.ro}${T.roHeard ? ` · intermitente derecho al salir en el ${pct(T.roRight, T.roHeard)} · izquierdo al entrar en el ${pct(T.roLeft, T.roHeard)}` : ''}`);
    if (db.car.blinkPeriod) L.push(`Tu intermitente hace un ciclo cada ${String(db.car.blinkPeriod.toFixed(2)).replace('.', ',')} s`);
    el.innerHTML = L.map(x => `<div>${x}</div>`).join('');
  }
  function render() {
    renderTurnInfo(); if (window.VoyagerExtras) window.VoyagerExtras.render(); if (window.VoyagerTyre) window.VoyagerTyre.render(); renderSummary(); renderGauges(); renderTrip(); renderDiary(); renderDest(); renderItv(); renderDtcHistory(); renderVig(); renderLibro();
    if (window.VoyagerItvLock) window.VoyagerItvLock.paint();
    if (window.VoyagerFreno) window.VoyagerFreno.render();
  }
  render(); $('#appV').textContent = window.APP_N;
  renderSync();
  syncNow('al abrir');

  // ---------- Aviso de ITV desfavorable: no conducir salvo taller o ITV ----------
  (function itvLock() {
    const on = () => !!itvBad(db.car);
    const msg = () => { const r = itvBad(db.car); const d = daysBetween(today(), r.deadline);
      return `<b>ITV DESFAVORABLE · NO CONDUZCAS</b><span>Solo para ir al taller o a pasar la ITV. Nada más. ${d >= 0 ? `Volver antes del ${fmtDate(r.deadline)} (${d} días).` : 'El plazo ha vencido.'}</span>`; };
    const bar = document.createElement('div'); bar.id = 'itvLockBar'; document.body.prepend(bar);
    const modal = document.createElement('div'); modal.id = 'itvLockModal'; document.body.append(modal);
    function show() {
      if (!on()) { modal.hidden = true; return; }
      const r = itvBad(db.car);
      modal.innerHTML = `<div class="box"><div class="lockic">⛔</div><h2>No conduzcas</h2>
        <p>La ITV del ${fmtDate(r.date)} salió <b>desfavorable</b>. Hasta pasarla, la Voyager <b>solo</b> puede ir al <b>taller</b> o a <b>pasar la ITV</b>.</p>
        <p>Cualquier otro viaje es arriesgarse a una multa (y el seguro puede ponerte pegas).</p>
        <p class="hint">Plazo para volver: ${fmtDate(r.deadline)}.</p>
        <button class="button" data-ok="taller">Voy al taller</button>
        <button class="button" data-ok="itv">Voy a pasar la ITV</button>
        <button class="button ghost" data-ok="no">No salgo</button></div>`;
      modal.hidden = false;
    }
    modal.addEventListener('click', e => { const k = e.target.dataset.ok; if (!k) return; modal.hidden = true;
      try { localStorage.setItem('voyager.itvLockOk', JSON.stringify({ k, t: Date.now() })); } catch {} });
    function paint() { bar.hidden = !on(); if (on()) bar.innerHTML = msg(); document.body.classList.toggle('itvLock', on()); }
    paint(); show();
    // Si te pones en marcha tras 10 min parado, vuelve a preguntar
    let stillSince = Date.now(), moving = false;
    window.addEventListener('voyager-gps', e => { const v = (e.detail && e.detail.speed) || 0; const kmh = v;
      if (kmh < 3) { if (moving) { moving = false; stillSince = Date.now(); } return; }
      if (!moving && kmh > 10) { moving = true; if (on() && Date.now() - stillSince > 10 * 60e3) show(); } });
    window.VoyagerItvLock = { paint, show };
  })();
  // La app se abre siempre en «Conducir» (el salpicadero). El resto, en la barra de abajo.
  try { showSub(localStorage.getItem('voyager.sub') || 'panel'); } catch { showSub('panel'); }
  window.VoyagerApp = { officialFuel: () => officialFuel(), showTab, showSub, openDash, closeDash, gps: () => gps, destHtml, wazeQuery, wazeLL, discount, distKm, fuelPrice: () => fuelPrice(),
    obd: () => ({ ok: OBD.isConnected(), rpm: OBD.isConnected() && Date.now() - (live.rpmT || 0) < 4000 ? live.rpm : null }),
    live: () => live, trip: () => trip, stopTrip: () => stopTrip(),
    walkDone: () => { if (trip && trip.auto && !tripMoved(trip)) { stopTrip(); if (!$('#dash').hidden) startTrip(true); } },   // v94: lo andado hasta el coche no cuenta como viaje
    tripKm: t => tripKm(t || trip), gear: () => gearSt.g, status };
  showTab('conducir');
  autoEnd();   // un viaje que se quedó abierto al aparcar
  // Y si el navegador recuerda el adaptador, se conecta solo, sin tocar nada
  // v43: si al abrir ya había un viaje a medias, la app se ha recargado (se apunta para saber cuántas veces pasa)
  if (trip) obdEvent('recarga');
  if (OBD.supported()) { OBD.setHint(db.car.obdProto); OBD.connect({ silent: true }).catch(() => status('')); }
})();

