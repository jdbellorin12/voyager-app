// Conexión con el adaptador ELM327 Bluetooth LE (Web Bluetooth).
// En iPad solo funciona dentro del navegador Bluefy.
const OBD = (() => {
  // Servicios de los adaptadores ELM327 Bluetooth LE conocidos (clones, Vgate,
  // OBDLink, Veepeak, Konnwei, Allstric...). Hay que nombrarlos todos: si no,
  // el navegador no deja usarlos aunque el adaptador los tenga.
  const full = n => '0000' + n.toString(16).padStart(4, '0') + '-0000-1000-8000-00805f9b34fb';
  const SERVICES = [
    ...[0xfff0, 0xffe0, 0x18f0, 0xfee0, 0xffe5, 0xfee7, 0xae00, 0xae30, 0xbee0].map(full),
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2',          // Vgate / iCar
    '49535343-fe7d-4ae5-8fa9-9fafd205e455',          // OBDLink / Microchip
    '6e400001-b5a3-f393-e0a9-e50e24dcca9e',          // Nordic UART
  ];
  // Si el navegador no acepta la lista larga, se prueba con otras más cortas
  const SERVICE_LISTS = [
    SERVICES,
    [0xfff0, 0xffe0, 0x18f0, 0xfee0].map(full).concat('e7810a71-73ae-499d-8c15-faa9aef0c3f2'),
    [0xfff0, 0xffe0, 0x18f0].map(full),
    null,
  ];

  // El adaptador de la Voyager (Allstric, se anuncia como «OBDII»): servicio FFF0, escribir FFF2, leer FFF1
  const KNOWN = { service: full(0xfff0), write: full(0xfff2), read: full(0xfff1) };

  let device = null, writer = null, notifier = null;
  let buffer = '', pending = null;
  const queue = [];
  let busy = false;
  const listeners = new Set();
  const trace = [];   // diagnóstico visible en pantalla

  function emit(ev, data) { listeners.forEach(fn => fn(ev, data)); }
  function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  // cada línea lleva los segundos desde que pulsaste «Conectar», para ver qué paso tarda
  let t0 = Date.now();
  function log(msg) { msg = ((Date.now() - t0) / 1000).toFixed(1) + ' s · ' + msg; trace.push(msg); emit('log', msg); }
  function getLog() { return trace.slice(); }
  const short = u => String(u).replace(/^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/i, '$1');
  const props = p => ['read', 'write', 'writeWithoutResponse', 'notify', 'indicate'].filter(k => p[k]).join(',');

  function supported() { return !!(navigator.bluetooth && navigator.bluetooth.requestDevice); }

  function fail(stage, err) {
    const e = new Error(stage);
    e.stage = stage;
    e.detail = err ? ((err.name || 'Error') + ': ' + (err.message || err)) : '';
    if (e.detail) log('✗ ' + stage + ' → ' + e.detail);
    else log('✗ ' + stage);
    return e;
  }

  // ¿El navegador recuerda el adaptador de otras veces? Así se conecta sin enseñar la lista
  async function remembered() {
    try {
      if (!navigator.bluetooth.getDevices) return null;
      const list = await navigator.bluetooth.getDevices();
      return list.find(d => /^OBD/i.test(d.name || '')) || list[0] || null;
    } catch { return null; }
  }
  // Una sola conexión a la vez: si la app pide conectar dos veces seguidas (al abrir y al tocar el
  // botón, 2/12/2026), las dos preguntas se mezclaban en el adaptador y tardaba el triple.
  let connecting = null;
  function connect(opts = {}) {
    if (connecting) { log('Ya estaba conectando: espero a esa conexión'); return connecting; }
    connecting = connectOnce(opts).finally(() => { connecting = null; });
    return connecting;
  }
  async function connectOnce(opts = {}) {
    if (!supported()) throw new Error('NO_BT');
    trace.length = 0; t0 = Date.now();
    writer = notifier = null;
    device = null;
    let lastReqErr = null;
    const known = opts.noRemember ? null : await remembered();
    if (known) { device = known; log('Adaptador recordado, sin lista: ' + (known.name || '?')); }
    else if (opts.silent) { const e = new Error('NO_REMEMBERED'); e.name = 'NotFoundError'; throw e; }
    // Primero una lista que solo enseña el adaptador conocido; si no sale (o la cierras), la lista completa
    if (!device) try {
      device = await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'OBD' }, { services: [KNOWN.service] }], optionalServices: SERVICES });
      log('Lista corta (solo el adaptador conocido)');
    } catch (err) { log('Lista corta: ' + ((err && (err.name + ' ' + err.message)) || err)); }
    for (let i = 0; i < SERVICE_LISTS.length && !device; i++) {
      const list = SERVICE_LISTS[i];
      const opts = list ? { acceptAllDevices: true, optionalServices: list } : { acceptAllDevices: true };
      try { device = await navigator.bluetooth.requestDevice(opts); log('Lista abierta con la opción ' + (i + 1)); }
      catch (err) {
        if (err && err.name === 'NotFoundError') throw err;   // cerró la lista sin elegir
        lastReqErr = err;
        log('Opción ' + (i + 1) + ' para abrir la lista falló: ' + ((err && (err.name + ' ' + err.message)) || err));
      }
    }
    if (!device) throw fail('Elegir aparato', lastReqErr);
    log('Aparato elegido: ' + (device.name || '(sin nombre)'));
    if (!device._voyagerListen) { device._voyagerListen = true; device.addEventListener('gattserverdisconnected', () => { writer = notifier = null; ecuOk = false; log('✗ El adaptador se ha desconectado'); emit('disconnected'); }); }
    emit('status', 'Conectando con ' + (device.name || 'el adaptador') + '…');

    let server = null, lastErr = null;
    for (let i = 0; i < (opts.silent ? 2 : 3) && !server; i++) {
      try { server = await Promise.race([device.gatt.connect(), new Promise((_, rej) => setTimeout(() => rej(new Error('tarda demasiado')), 8000))]); }
      catch (err) { lastErr = err; log('Intento ' + (i + 1) + ' de conexión falló: ' + (err.message || err)); await new Promise(r => setTimeout(r, 800)); }
    }
    if (!server && known && !opts.silent) { log('El recordado no contesta: abro la lista'); return connectOnce({ noRemember: true }); }
    if (!server) throw fail('Conectar por Bluetooth', lastErr);
    log('Conectado por Bluetooth');

    // Camino rápido: ir directo al servicio y las partes conocidas, sin repasar todo el aparato
    try {
      const s = await server.getPrimaryService(KNOWN.service);
      writer = await s.getCharacteristic(KNOWN.write);
      notifier = await s.getCharacteristic(KNOWN.read);
      log('Adaptador conocido: escribir FFF2, leer FFF1');
    } catch (err) { writer = notifier = null; log('No es el adaptador conocido, busco sus partes…'); }
    if (!writer || !notifier) await discover(server);

    try { await notifier.startNotifications(); }
    catch (err) { throw fail('Activar avisos del adaptador', err); }
    if (!notifier._voyagerListen) { notifier.addEventListener('characteristicvaluechanged', onData); notifier._voyagerListen = true; }   // una sola vez: si no, cada letra llegaba repetida
    emit('status', 'Preparando el adaptador…');
    await init();
    emit('connected', device.name || 'Adaptador OBD');
  }

  async function discover(server) {
    // Buscar servicios: primero todos de golpe, y si no, uno a uno
    let services = [];
    try { services = await server.getPrimaryServices(); }
    catch (err) { log('Lista de servicios falló: ' + (err.message || err)); }
    if (!services.length) {
      for (const u of SERVICES) {
        try { services.push(await server.getPrimaryService(u)); } catch {}
      }
    }
    log('Servicios: ' + (services.map(s => short(s.uuid)).join(', ') || 'ninguno'));
    if (!services.length) throw fail('NO_SERVICES');

    // Elegir, si se puede, escritura y avisos dentro del mismo servicio
    const found = [];
    for (const s of services) {
      let chars = [];
      try { chars = await s.getCharacteristics(); }
      catch (err) { log('  ' + short(s.uuid) + ': no deja ver sus partes (' + (err.message || err) + ')'); continue; }
      for (const c of chars) log('  ' + short(s.uuid) + ' › ' + short(c.uuid) + ' [' + props(c.properties) + ']');
      const n = chars.find(c => c.properties.notify || c.properties.indicate);
      const w = chars.find(c => c.properties.writeWithoutResponse || c.properties.write);
      found.push({ s, n, w });
    }
    const both = found.find(f => f.n && f.w);
    notifier = both ? both.n : (found.find(f => f.n) || {}).n;
    writer = both ? both.w : (found.find(f => f.w) || {}).w;
    if (!writer || !notifier) throw fail('NO_CHAR');
    log('Uso: escribir ' + short(writer.uuid) + ', leer ' + short(notifier.uuid));
  }

  function disconnect() {
    if (device && device.gatt.connected) device.gatt.disconnect();
  }

  function isConnected() { return !!(device && device.gatt && device.gatt.connected && writer); }

  // Si una respuesta tarda más de la cuenta, el adaptador sigue trabajando en ella. Antes se le mandaba
  // la siguiente pregunta encima: el adaptador cortaba («STOPPED») y las respuestas llegaban
  // desplazadas (la de una pregunta se tomaba por la de la siguiente), y las rpm desaparecían un rato
  // (2/12/2026 15:40: 42 s sin rpm a 50 km/h). Ahora, tras un «no contesta», se espera a que el
  // adaptador acabe (su «>») antes de preguntar otra cosa, y esa respuesta tardía se tira.
  let late = null;   // { done, t } mientras se espera una respuesta tardía
  function onData(e) {
    buffer += new TextDecoder().decode(e.target.value);
    if (buffer.includes('>')) {
      const text = buffer.replace(/>/g, '').trim();
      buffer = '';
      if (pending) { const p = pending; pending = null; clearTimeout(p.t); p.resolve(text); }
      else if (late) { const l = late; late = null; clearTimeout(l.t); l.done(); }
    }
  }
  function waitLate() {
    if (!late) return null;
    return new Promise(res => {
      const prev = late.done;
      late.done = () => { prev(); res(); };
    });
  }

  let timeouts = 0;
  async function rawSend(cmd, timeout = 4000) {
    const w = waitLate(); if (w) await w;
    return new Promise((resolve, reject) => {
      pending = { resolve, t: setTimeout(() => {
        pending = null; buffer = ''; timeouts++;
        // Esperar como mucho 3 s a que el adaptador termine lo que estaba haciendo
        late = { done: () => {}, t: null };
        late.t = setTimeout(() => { if (late) { const l = late; late = null; l.done(); } }, 3000);
        reject(new Error('TIMEOUT'));
      }, timeout) };
      const data = new TextEncoder().encode(cmd + '\r');
      const p = writer.properties.writeWithoutResponse && writer.writeValueWithoutResponse
        ? writer.writeValueWithoutResponse(data) : writer.writeValue(data);
      p.catch(err => { if (pending) { clearTimeout(pending.t); pending = null; } reject(err); });
    });
  }

  // Cola: el ELM327 solo atiende un comando a la vez
  function send(cmd, timeout) {
    return new Promise((resolve, reject) => {
      queue.push({ cmd, timeout, resolve, reject });
      pump();
    });
  }
  async function pump() {
    if (busy) return;
    busy = true;
    while (queue.length) {
      const job = queue.shift();
      try { job.resolve(await rawSend(job.cmd, job.timeout)); } catch (e) { job.reject(e); }
    }
    busy = false;
  }

  let ecuOk = false;
  // «Sí, te entiendo» del coche: una línea que EMPIECE por 41 00 y siga con 4 bytes. Antes valía con que
  // apareciera «4100» en cualquier sitio, y una respuesta basura con otra forma de hablar (automático el
  // 30/11, J1850 el 1/12) se daba por buena: ese viaje entero se quedó sin rpm.
  const answered = r => String(r || '').toUpperCase().split(/[\r\n]+/).map(l => l.replace(/\s/g, '')).some(l => /^4100[0-9A-F]{8}$/.test(l));
  const BASE = ['ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATAT1'];
  // Formas de hablar a probar. La primera que conteste se recuerda para la próxima vez.
  const TRIES = [
    { id: 'kwp5', label: 'KWP rápido', cmds: ['ATSP5', 'ATKW0'] },
    { id: 'kwp5-10', label: 'KWP rápido (motor 10)', cmds: ['ATSP5', 'ATKW0', 'ATSH8110F1'] },
    { id: 'kwp5-15', label: 'KWP rápido (motor 15)', cmds: ['ATSP5', 'ATKW0', 'ATSH8115F1'] },
    { id: 'kwp4', label: 'KWP lento', cmds: ['ATSP4', 'ATKW0'] },
    { id: 'kwp4-st', label: 'KWP lento con espera larga', cmds: ['ATSP4', 'ATKW0', 'ATAT0', 'ATSTFF'] },
    { id: 'auto', label: 'automático', cmds: ['ATSP0'] },
    { id: 'vpw', label: 'J1850 VPW (Chrysler)', cmds: ['ATSP2'] },
    { id: 'iso', label: 'ISO 9141', cmds: ['ATSP3', 'ATKW0'] },
    // v55 (11/12/2026): el adaptador dice que, cuando por fin contesta, el coche habla «ISO 9141» (protocolo 3),
    // y Car Scanner conecta mucho más rápido con el mismo adaptador. Formas nuevas para probar y aprender:
    { id: 'auto3', label: 'automático empezando por ISO 9141', cmds: ['ATSPA3'] },
    // Igual que Car Scanner (sus ajustes, 11/12): reinicia el adaptador (ATZ y un respiro), KWP lento SIN quitar
    // la comprobación de palabras clave (nosotros siempre mandábamos ATKW0), espera de respuesta 96 (0,6 s).
    { id: 'kwp4-z', label: 'KWP lento como Car Scanner', cmds: ['ATSP4', 'ATST96'], reset: true },
  ];
  const KEEP = id => /^(kwp|iso$|auto3$)/.test(id);   // formas que se recuerdan para la próxima vez
  const SAVED = 'voyager.obdProto';
  async function tryProto(t) {
    try { await send('ATPC'); } catch {}
    try { await send('ATD'); } catch {}
    for (const c of BASE.concat(t.cmds)) { try { await send(c); } catch {} }
    let r = '';
    for (let i = 0; i < 2; i++) {   // la primera vez a veces solo despierta al coche
      try { r = await send('0100', 15000); } catch (e) { r = '(' + e.message + ')'; }
      if (answered(r)) break;
    }
    const ok = answered(r);
    log('Protocolo ' + t.label + ': ' + (ok ? 'responde ✓' : r.replace(/\s+/g, ' ').slice(0, 120)));
    return ok;
  }
  // Camino rápido: la Voyager habla ISO 14230-4 KWP (comprobado). Se va directo, sin reiniciar el
  // adaptador ni probar otras formas. Solo si no contesta se hace la búsqueda completa de antes.
  async function quick(t) {
    for (const c of ['ATD', ...BASE, ...t.cmds]) { try { await send(c, 1500); } catch {} }
    let r = '';
    for (let i = 0; i < 2; i++) {   // la primera a veces solo despierta al coche
      try { r = await send('0100', i ? 5000 : 8000); } catch (e) { r = '(' + e.message + ')'; }
      if (answered(r)) break;
    }
    const ok = answered(r);
    log('Directo ' + t.label + ': ' + (ok ? 'responde ✓' : r.replace(/\s+/g, ' ').slice(0, 120)));
    return ok;
  }
  // Pista de tus datos guardados (por si el iPad olvidó lo de la última vez)
  let hint = null;
  function setHint(h) { hint = h || null; }
  async function found(t) {
    ecuOk = true; raw._forma = t.id;
    let proto = ''; try { proto = (await send('ATDPN')).replace(/\s+/g, '').toUpperCase(); } catch {}
    // Solo se recuerda para la próxima vez una forma KWP (la que habla esta Voyager). Si contestó otra,
    // se usa ahora pero no se guarda: el 1/12 se quedó guardada «J1850» y la siguiente conexión fue más lenta.
    if (KEEP(t.id)) try { localStorage.setItem(SAVED, t.id); if (/^A?[1-9A-C]$/.test(proto)) localStorage.setItem(SAVED + 'Dpn', proto); } catch {}
    log('Protocolo final: ' + (proto || '?') + ' (forma ' + t.id + ')');
    emit('protocol', proto);
    emit('learned', { id: t.id, dpn: proto, secs: Math.round((Date.now() - t0) / 100) / 10, keep: KEEP(t.id) });
  }
  // v43 (4/12/2026): las conexiones del 3 y 4/12 tardaron 5-25 s y siempre fallaba el primer saludo
  // («BUS INIT: ...ERROR»), luego se perdía tiempo con KWP rápido (nunca ha funcionado en esta Voyager) y
  // reiniciando el adaptador. Ahora: 1) si el adaptador sigue hablando con el coche (no ha perdido la
  // corriente), basta con preguntar; 2) si no, KWP lento (el de siempre) dejando al coche 2,5 s de silencio
  // entre saludo y saludo, que es lo que necesita para aceptar uno nuevo; 3) solo si nada de eso contesta
  // en ~30 s, la búsqueda completa de antes.
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function askOnly() {
    let r = '';
    try { r = await send('0100', 4500); } catch (e) { r = '(' + e.message + ')'; }
    const ok = answered(r);
    log('Sin preparar nada: ' + (ok ? 'responde ✓' : r.replace(/\s+/g, ' ').slice(0, 80)));
    return ok;
  }
  // v46 (4/12/2026): el coche rechaza un número variable de saludos (10,6 s a mediodía; 29 y 23 s por la tarde).
  // Hay varias formas de saludar (espera normal o larga, y 2,5 o 5 s de silencio antes). Cada intento se apunta en
  // el aparato y en tus datos, y la siguiente vez se empieza por la que más veces ha funcionado.
  const SAL = 'voyager.obdSaludo';
  const VARS = [
    { id: 'n25', form: 'kwp4', pause: 2500, label: 'normal, 2,5 s' },
    { id: 's25', form: 'kwp4-st', pause: 2500, label: 'espera larga, 2,5 s' },
    { id: 'n5', form: 'kwp4', pause: 5000, label: 'normal, 5 s' },
    { id: 's5', form: 'kwp4-st', pause: 5000, label: 'espera larga, 5 s' },
    { id: 'i3', form: 'iso', pause: 2500, label: 'ISO 9141, 2,5 s' },
    { id: 'a3', form: 'auto3', pause: 2500, label: 'automático desde ISO 9141' },
    { id: 'z4', form: 'kwp4-z', pause: 1500, label: 'como Car Scanner', prior: 0.5 },
  ];
  const salStats = () => { try { return JSON.parse(localStorage.getItem(SAL)) || (hint && hint.sal) || {}; } catch { return {}; } };
  // v55: una forma nueva vale 0,25 al principio: se prueba antes que las de siempre (~1 de cada 10), y si falla
  // dos veces seguidas vuelve a la cola. Si acierta, se queda la primera.
  const salScore = (st, v) => { const x = st[v.id] || { n: 0, ok: 0 }; return (x.ok + 0.5 + (v.prior || 0)) / (x.n + 2); };   // «como Car Scanner» va la primera
  async function slowTries(first, maxN = 7) {
    const st = salStats();
    if (first && first.id === 'kwp4-st' && !Object.keys(st).length) st.s25 = { n: 1, ok: 1 };   // sin datos: lo último que funcionó
    let prev = null, lastR = '';
    for (let i = 0; i < maxN; i++) {
      const v = VARS.slice().sort((x, y) => salScore(st, y) - salScore(st, x))[0], t = TRIES.find(x => x.id === v.form);
      emit('status', 'Conectando con el coche' + (i ? ' (intento ' + (i + 1) + ')' : '') + '…');
      if (i) await sleep(/BUS\s*INIT|ERROR|UNABLE/i.test(lastR) ? v.pause : 800);   // silencio para que el coche acepte otro saludo
      if (t !== prev || t.reset) {
        if (t.reset) { try { await send('ATZ', 6000); } catch {} await sleep(1000); }
        for (const c of [...BASE, ...t.cmds]) { try { await send(c, 1500); } catch {} } prev = t;
      }
      let r = '';
      try { r = await send('0100', t.id === 'auto3' ? 12000 : t.id === 'kwp4-st' ? 9000 : 7000); } catch (e) { r = '(' + e.message + ')'; }
      const ok = answered(r), x = st[v.id] = st[v.id] || { n: 0, ok: 0 }; x.n++; if (ok) x.ok++;
      try { localStorage.setItem(SAL, JSON.stringify(st)); } catch {}
      if (ok) { log('Saludo ' + v.label + ', intento ' + (i + 1) + ': responde ✓'); emit('saludo', st); return t; }
      log('Saludo ' + v.label + ', intento ' + (i + 1) + ': ' + r.replace(/\s+/g, ' ').slice(0, 80));
      lastR = r;
    }
    emit('saludo', st);
    return null;
  }
  async function init() {
    ecuOk = false;
    let saved = null; try { saved = localStorage.getItem(SAVED); } catch {}
    if (!saved && hint && hint.id) saved = hint.id;
    const form = saved && TRIES.find(t => t.id === saved && KEEP(t.id) && t.id !== 'kwp5') || TRIES.find(t => t.id === 'kwp4');
    emit('status', 'Conectando con el coche…');
    // v55: preguntar sin preparar nada solo sirve si el adaptador sigue hablando con el coche (entonces dice que
    // está en el protocolo 3). Si dice otra cosa, esa pregunta falla seguro y eran 3 s perdidos en cada conexión.
    let dpn = ''; try { dpn = (await send('ATDPN', 1500)).replace(/\s+/g, '').toUpperCase(); } catch {}
    const alive = !dpn || /^A?3$/.test(dpn);
    log('El adaptador está en: ' + (dpn || '?') + (alive ? '' : ' → ya no habla con el coche, saludo directamente'));
    if (alive && await askOnly()) { for (const c of BASE) { try { await send(c, 1500); } catch {} } await found(TRIES.find(t => t.id === (saved && KEEP(saved) ? saved : 'kwp4'))); return; }
    const t = await slowTries(form);
    if (t) { await found(t); return; }
    log('KWP lento no ha contestado: búsqueda completa');
    try { log('ATZ → ' + (await send('ATZ', 6000)).replace(/\s+/g, ' ')); } catch (e) { log('ATZ sin respuesta (' + e.message + ')'); }
    for (const t of TRIES) {
      emit('status', 'Buscando cómo habla el coche (' + t.label + ')…');
      if (await tryProto(t)) { await found(t); return; }
      await sleep(1500);
    }
    let proto = '';
    try { proto = await send('ATDPN'); } catch {}
    log('Protocolo final: ' + (proto || '?'));
    emit('protocol', proto);
  }

  // El coche ha dejado de contestar con el Bluetooth aún conectado: volver a saludarle con la forma
  // que funcionó, sin cortar el Bluetooth (tarda unos 3-6 s en KWP lento)
  let reviving = null;
  function revive() {
    if (reviving) return reviving;
    reviving = (async () => {
      const id = raw._forma || 'kwp4';
      const t = TRIES.find(x => x.id === id && KEEP(x.id)) || TRIES.find(x => x.id === 'kwp4');
      log('El coche no contesta: vuelvo a saludarle (' + t.label + ')');
      // v47: el 5/12 se perdieron las rpm 1,5 y 2 min seguidos: se saludaba cada 6 s sin dejar al coche el
      // silencio que necesita. Ahora, primero preguntar sin más (a veces basta) y si no, los saludos con pausa.
      let ok = false;
      try { ok = answered(await send('0100', 4000)); } catch {}
      if (!ok) { const k = await slowTries(t, 4); ok = !!k; if (k) raw._forma = k.id; }
      ecuOk = ok;
      return ok;
    })().finally(() => { reviving = null; });
    return reviving;
  }

  // Devuelve los bytes de la respuesta a un "modo 01 PID"
  function parseBytes(text, header) {
    const clean = text.replace(/\s/g, '').toUpperCase();
    if (/NODATA|ERROR|UNABLE|STOPPED|\?/.test(clean)) return null;
    const i = clean.indexOf(header);
    if (i < 0) return null;
    const hex = clean.slice(i + header.length);
    const out = [];
    for (let j = 0; j + 1 < hex.length; j += 2) {
      const b = parseInt(hex.substr(j, 2), 16);
      if (isNaN(b)) break;
      out.push(b);
    }
    return out;
  }

  const PIDS = {
    rpm:      { pid: '0C', label: 'Revoluciones', unit: 'rpm', f: b => Math.round((b[0] * 256 + b[1]) / 4) },
    speed:    { pid: '0D', label: 'Velocidad', unit: 'km/h', f: b => b[0] },
    coolant:  { pid: '05', label: 'Temp. motor', unit: '°C', f: b => b[0] - 40 },
    load:     { pid: '04', label: 'Carga motor', unit: '%', f: b => Math.round(b[0] * 100 / 255) },
    intake:   { pid: '0F', label: 'Temp. aire admisión', unit: '°C', f: b => b[0] - 40 },
    map:      { pid: '0B', label: 'Presión admisión (turbo)', unit: 'kPa', f: b => b[0] },
    rail:     { pid: '23', label: 'Presión gasoil (rail)', unit: 'bar', f: b => Math.round((b[0] * 256 + b[1]) * 10 / 100) },
  };

  // Últimas respuestas en bruto de cada dato, para poder revisar lo que manda el coche
  const raw = {};
  function getRaw() { return Object.assign({}, raw); }

  // Arreglos para la Voyager 2.5 CRD (comprobados con el GPS el 29/11/2026):
  // - manda FF ("no lo sé") en velocidad y temperatura: eso no es un dato
  // - las revoluciones llegan divididas entre 4 (ralentí ~216 en vez de ~860)
  async function readPid(key) {
    const p = PIDS[key];
    try {
      const r = await send('01' + p.pid);
      raw[key] = r.replace(/\s+/g, ' ').trim().slice(0, 60);
      const b = parseBytes(r, '41' + p.pid);
      if (!b || !b.length) return null;
      const n = p.pid === '0C' || p.pid === '23' ? 2 : 1;
      if (b.length < n || b.slice(0, n).every(x => x === 0xff)) return null;
      let v = p.f(b);
      if (key === 'rpm') v *= 4;   // este coche manda las rpm reales sin el x4 del estándar
      return v;
    } catch { return null; }
  }

  // Convierte los bytes de un dato en su valor, con los mismos arreglos de este coche
  function decodePid(key, b) {
    const p = PIDS[key];
    if (!b || !b.length) return null;
    const n = p.pid === '0C' || p.pid === '23' ? 2 : 1;
    if (b.length < n || b.slice(0, n).every(x => x === 0xff)) return null;
    let v = p.f(b);
    if (key === 'rpm') v *= 4;
    return v;
  }

  // "Foto" que guarda el propio coche en el momento en que apunta una avería (modo 02).
  // Primero pregunta qué avería la causó; si no hay foto, no pregunta nada más.
  async function readFreeze() {
    try {
      const r = await send('020200', 5000);
      const b = parseBytes(r, '420200');
      if (!b || b.length < 2 || (b[0] === 0 && b[1] === 0)) return null;
      const out = { code: decodeDtc(b[0], b[1]), data: {} };
      for (const key of ['rpm', 'speed', 'coolant', 'load', 'map', 'intake', 'rail']) {
        try {
          const rr = await send('02' + PIDS[key].pid + '00', 4000);
          const v = decodePid(key, parseBytes(rr, '42' + PIDS[key].pid + '00'));
          if (v != null) out.data[key] = v;
        } catch {}
      }
      return out;
    } catch { return null; }
  }

  // Lectura a fondo: pregunta a la centralita del motor con su propio idioma (KWP2000),
  // que a veces enseña averías que la lectura normal no ve. Solo con los protocolos KWP.
  const ADDRS = ['10', '15', '11'];
  function headerOf(forma) {
    const t = TRIES.find(x => x.id === forma);
    const h = t && t.cmds.find(c => c.startsWith('ATSH'));
    return h ? h.slice(4) : 'C133F1';   // C1 33 F1 = cabecera normal del OBD en KWP
  }
  function parseKwpDtcs(text) {
    const clean = text.replace(/\s/g, '').toUpperCase();
    if (/NODATA|ERROR|UNABLE|STOPPED|\?/.test(clean)) return null;
    const i = clean.indexOf('58');
    if (i < 0) return null;
    const n = parseInt(clean.substr(i + 2, 2), 16);
    const hex = clean.slice(i + 4), out = [];
    for (let j = 0; j + 5 < hex.length && out.length < (isNaN(n) ? 40 : n); j += 6) {
      const a = parseInt(hex.substr(j, 2), 16), b = parseInt(hex.substr(j + 2, 2), 16), st = parseInt(hex.substr(j + 4, 2), 16);
      if (isNaN(a) || isNaN(b) || (a === 0 && b === 0)) continue;
      out.push({ code: decodeDtc(a, b), status: st });
    }
    return out;
  }
  async function readDtcsDeep() {
    const forma = raw._forma || '';
    if (!forma.startsWith('kwp')) return { ok: false, why: 'Tu coche no está usando KWP en esta conexión.' };
    const base = headerOf(forma);
    const mine = (base.match(/^81(1[0-9A-F])F1$/) || [])[1];
    const addrs = mine ? [mine, ...ADDRS.filter(a => a !== mine)] : ADDRS;
    let result = null, used = null;
    try {
      for (const a of addrs) {
        try { await send('ATSH81' + a + 'F1'); } catch { continue; }
        let r = '';
        try { r = await send('1802FF00', 5000); } catch { r = ''; }
        let codes = parseKwpDtcs(r);
        if (codes == null) { try { codes = parseKwpDtcs(await send('1800FF00', 5000)); } catch {} }
        log('Lectura a fondo en ' + a + ': ' + (r.replace(/\s+/g, ' ').slice(0, 80) || 'sin respuesta'));
        if (codes != null) { result = codes; used = a; break; }
      }
    } finally {
      // Volver siempre a la cabecera de antes para no estropear los datos en directo
      try { await send('ATSH' + base); } catch {}
      let back = '';
      try { back = await send('0100', 6000); } catch {}
      if (!answered(back)) {
        const t = TRIES.find(x => x.id === forma);
        if (t) { log('Tras la lectura a fondo el coche no contestaba: reconectando'); await tryProto(t); }
      }
    }
    if (result == null) return { ok: false, why: 'La centralita no contestó a la lectura a fondo.' };
    return { ok: true, addr: used, codes: result };
  }

  // ---- Solo lectura: ficha de la centralita y «fotos» de sus datos internos ----
  // Ninguna de estas preguntas cambia nada en el coche: 1A = «dime quién eres», 21 = «enséñame un bloque de datos».
  // Notas de lo que contesta el coche en cada pregunta, para poder copiarlas y ver por qué falla.
  let ecuNotes = [];
  const shortR = r => (r || '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'sin respuesta';
  async function ask(cmd, t) { let r = ''; try { r = await send(cmd, t || 4000); } catch (e) { r = '(' + e.message + ')'; } ecuNotes.push(cmd + ' → ' + shortR(r)); return r; }
  // v73 (15/12/2026): la Voyager acaba conectando en ISO 9141 (protocolo 3) casi siempre, y la ficha se negaba
  // con «no está usando KWP». Ahora: 1) se pregunta tal cual, con la conexión que haya; 2) si no contesta, se abre
  // una conversación aparte en KWP lento con la dirección del motor (10, 15 o 11), que es como hablan las máquinas
  // de diagnosis; 3) al terminar se vuelve a saludar al coche como siempre, para que sigan los datos en directo.
  async function withEcu(fn) {
    ecuNotes = [];
    const forma = raw._forma || '';
    let dpn = ''; try { dpn = (await send('ATDPN', 1500)).replace(/\s+/g, '').toUpperCase(); } catch {}
    ecuNotes.push('Conexión: forma ' + (forma || '?') + ', protocolo ' + (dpn || '?'));
    const kwp = forma.startsWith('kwp');
    const base = kwp ? headerOf(forma) : null;
    let touched = false, own = false;
    try {
      // 1) Tal cual
      ecuNotes.push('— con la conexión de ahora');
      let r = await fn(null);
      if (r) return Object.assign({ ok: true, addr: 'normal', notes: ecuNotes.slice() }, r);
      // 2) Cabecera directa al motor, sin volver a saludar (solo si ya estamos en KWP)
      if (kwp) {
        const mine = (base.match(/^81(1[0-9A-F])F1$/) || [])[1];
        for (const a of (mine ? [mine, ...ADDRS.filter(x => x !== mine)] : ADDRS)) {
          try { await send('ATSH81' + a + 'F1'); touched = true; } catch { continue; }
          ecuNotes.push('— dirección ' + a);
          r = await fn(a);
          if (!r && /50\s*81/i.test(await ask('1081'))) r = await fn(a);
          if (r) return Object.assign({ ok: true, addr: a, notes: ecuNotes.slice() }, r);
        }
      }
      // 3) Conversación aparte: saludo KWP lento dirigido a la centralita del motor
      for (const a of ADDRS) {
        own = touched = true;
        ecuNotes.push('— saludo aparte a la dirección ' + a);
        for (const c of ['ATPC', 'ATSP4', 'ATKW0', 'ATIIA' + a, 'ATSH81' + a + 'F1']) { try { await send(c, 1500); } catch {} }
        await sleep(2500);   // el coche necesita silencio antes de aceptar otro saludo
        const hi = await ask('1081', 12000);   // la primera pregunta hace el saludo
        if (/BUS\s*INIT|ERROR|UNABLE|NO\s*DATA|STOPPED|\(/i.test(hi) && !/50\s*81/i.test(hi)) continue;
        r = await fn(a);
        if (r) return Object.assign({ ok: true, addr: a + ' (saludo aparte)', notes: ecuNotes.slice() }, r);
      }
      return { ok: false, why: 'La centralita no contestó.', notes: ecuNotes.slice() };
    } finally {
      if (own) {
        // Dejar el adaptador como estaba y volver a saludar al coche de la forma de siempre
        for (const c of ['ATPC', 'ATIIA33', 'ATD']) { try { await send(c, 1500); } catch {} }
        ecuOk = false;
        log('Tras leer la centralita: vuelvo a saludar al coche');
        const t = TRIES.find(x => x.id === forma) || TRIES.find(x => x.id === 'kwp4');
        const k = await slowTries(t, 5);
        ecuOk = !!k; if (k) raw._forma = k.id;
      } else if (touched) {
        try { await send('ATSH' + base); } catch {}
        let back = '';
        try { back = await send('0100', 6000); } catch {}
        if (!answered(back)) {
          const t = TRIES.find(x => x.id === forma);
          if (t) { log('Tras leer la centralita el coche no contestaba: reconectando'); await tryProto(t); }
        }
      }
    }
  }
  function replyBytes(text, prefix) {
    const clean = text.replace(/\s/g, '').toUpperCase();
    if (/NODATA|ERROR|UNABLE|STOPPED|\?/.test(clean)) return null;
    const i = clean.indexOf(prefix);
    if (i < 0) return null;
    const hex = clean.slice(i + prefix.length), out = [];
    for (let j = 0; j + 1 < hex.length; j += 2) { const v = parseInt(hex.substr(j, 2), 16); if (!isNaN(v)) out.push(v); }
    return out;
  }
  const asText = b => b.map(x => (x >= 32 && x < 127) ? String.fromCharCode(x) : ' ').join('').replace(/\s+/g, ' ').trim();
  const asHex = b => b.map(x => x.toString(16).padStart(2, '0').toUpperCase()).join(' ');
  const ID_NAMES = { '80': 'Todo junto', '86': 'Fabricante de la centralita', '87': 'Número de pieza de Chrysler', '88': 'Número de pieza (otro)', '8A': 'Proveedor', '8C': 'Número de serie', '90': 'Bastidor (VIN)', '91': 'Pieza física', '92': 'Pieza del fabricante', '94': 'Programa', '97': 'Nombre del sistema', '99': 'Fecha de programación', '9A': 'Calibración', '9B': 'Versión' };
  async function readEcuId() {
    // Lo normal del OBD (modo 09): bastidor y número de calibración, si los da
    const std = [];
    for (const [pid, name] of [['02', 'Bastidor (VIN, OBD normal)'], ['04', 'Calibración (OBD normal)'], ['0A', 'Nombre de la centralita (OBD normal)']]) {
      let r = ''; try { r = await send('09' + pid, 4000); } catch {}
      const b = replyBytes(r, '49' + pid);
      if (b && b.length > 1) std.push({ id: '09' + pid, name, text: asText(b.slice(1)), hex: asHex(b) });
    }
    const d = await withEcu(async () => {
      const items = [];
      // Prueba rápida con dos preguntas; si ninguna contesta, no se pierde tiempo con el resto
      const quickIds = ['87', '9B', '80'];
      for (const id of Object.keys(ID_NAMES).sort((x, y) => (quickIds.includes(y) - quickIds.includes(x)))) {
        const r = await ask('1A' + id);
        const b = replyBytes(r, '5A' + id);
        if (b && b.length) items.push({ id, name: ID_NAMES[id], text: asText(b), hex: asHex(b) });
        if (!items.length && id === quickIds[quickIds.length - 1]) break;
      }
      return items.length ? { items } : null;
    });
    if (std.length) {
      if (d.ok) d.items = std.concat(d.items);
      else return { ok: true, addr: 'OBD normal', items: std, notes: d.notes, partial: d.why };
    }
    return d;
  }
  // Una «foto» de los bloques de datos internos (21 01 … 21 1F). Comparando una foto en reposo con otra
  // pisando el freno o pulsando un botón del volante se ve si la centralita se entera.
  async function snapshotBlocks() {
    return withEcu(async () => {
      const blocks = {};
      for (let n = 1; n <= 0x1F; n++) {
        const id = n.toString(16).padStart(2, '0').toUpperCase();
        const r = n <= 3 ? await ask('21' + id, 3000) : await send('21' + id, 3000).catch(() => '');
        const b = replyBytes(r, '61' + id);
        if (b && b.length) blocks[id] = b;
        if (n === 3 && !Object.keys(blocks).length) break;   // no enseña bloques: no esperar a los 31
      }
      log('Foto de bloques: ' + (Object.keys(blocks).join(',') || 'ninguno'));
      return Object.keys(blocks).length ? { blocks } : null;
    });
  }

  async function readVoltage() {
    try {
      const r = await send('ATRV');
      const m = r.match(/(\d+(\.\d+)?)\s*V/i);
      return m ? parseFloat(m[1]) : null;
    } catch { return null; }
  }

  // Estado del testigo de avería y número de códigos
  async function readMil() {
    try {
      const r = await send('0101');
      const b = parseBytes(r, '4101');
      if (!b || !b.length) return null;
      return { on: !!(b[0] & 0x80), count: b[0] & 0x7f };
    } catch { return null; }
  }

  function decodeDtc(a, b) {
    const letter = ['P', 'C', 'B', 'U'][a >> 6];
    return letter + ((a >> 4) & 3) + (a & 0xf).toString(16).toUpperCase()
      + (b >> 4).toString(16).toUpperCase() + (b & 0xf).toString(16).toUpperCase();
  }

  function parseDtcs(text, header) {
    const codes = new Set();
    const lines = text.toUpperCase().split(/[\r\n]+/).map(l => l.replace(/\s/g, '')).filter(Boolean);
    for (let line of lines) {
      if (/NODATA|ERROR|UNABLE|SEARCHING/.test(line)) continue;
      line = line.replace(/^\d:/, '');           // líneas numeradas (CAN multitrama)
      // La respuesta tiene que EMPEZAR por la cabecera (43/47); si aparece en medio
      // es otra respuesta mezclada o ruido, y salen códigos inventados
      if (!line.startsWith(header) || !/^[0-9A-F]+$/.test(line)) continue;
      let hex = line.slice(2);
      // En CAN viene un byte con el nº de códigos; si sobra un byte impar, lo quitamos
      if ((hex.length / 2) % 2 === 1) hex = hex.slice(2);
      for (let j = 0; j + 3 < hex.length; j += 4) {
        const a = parseInt(hex.substr(j, 2), 16), b = parseInt(hex.substr(j + 2, 2), 16);
        if (isNaN(a) || isNaN(b) || (a === 0 && b === 0)) continue;
        codes.add(decodeDtc(a, b));
      }
    }
    return [...codes];
  }

  async function readDtcs() {
    const stored = parseDtcs(await send('03', 8000), '43');
    let pendingCodes = [];
    try { pendingCodes = parseDtcs(await send('07', 8000), '47'); } catch {}
    return { stored, pending: pendingCodes.filter(c => !stored.includes(c)) };
  }

  async function clearDtcs() {
    const r = await send('04', 8000);
    return /44/.test(r.replace(/\s/g, ''));
  }

  // Monitores de preparación (lo que mira la ITV al leer el OBD)
  async function readReadiness() {
    try {
      const r = await send('0101');
      const b = parseBytes(r, '4101');
      if (!b || b.length < 4) return null;
      const names = ['Fallos de encendido', 'Sistema de combustible', 'Componentes'];
      const out = names.map((n, i) => ({
        name: n,
        supported: !!(b[1] & (1 << i)),
        ready: !(b[1] & (1 << (i + 4))),
      }));
      // Monitores de diésel (bit 3 de B = 1)
      const diesel = !!(b[1] & 0x08);
      const extra = diesel
        ? ['Catalizador NMHC', 'Catalizador NOx', '—', 'Presión turbo', '—', 'Sensor gases escape', 'Filtro partículas', 'EGR / VVT']
        : ['Catalizador', 'Catalizador calefactado', 'Sistema evaporativo', 'Aire secundario', 'Aire acondicionado', 'Sonda lambda', 'Calentador sonda', 'EGR'];
      extra.forEach((n, i) => {
        if (n === '—') return;
        out.push({ name: n, supported: !!(b[2] & (1 << i)), ready: !(b[3] & (1 << i)) });
      });
      return out.filter(m => m.supported);
    } catch { return null; }
  }

  return { supported, setHint, getLog, getRaw, revive, timeouts: () => timeouts, connecting: () => !!connecting, ecuOk: () => ecuOk, connect, disconnect, isConnected, on, send, readPid, readVoltage, readMil, readDtcs, readFreeze, readDtcsDeep, readEcuId, snapshotBlocks, clearDtcs, readReadiness, PIDS };
})();
