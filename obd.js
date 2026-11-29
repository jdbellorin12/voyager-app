// Conexión con el adaptador ELM327 Bluetooth LE (Web Bluetooth).
// En iPad solo funciona dentro del navegador Bluefy.
const OBD = (() => {
  // Servicios habituales de los ELM327 BLE (clones, Vgate, OBDLink, Veepeak...)
  const SERVICES = [
    0xfff0, 0xffe0, 0x18f0, 0xfee0,
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    '0000ffe0-0000-1000-8000-00805f9b34fb',
  ];

  let device = null, writer = null, notifier = null;
  let buffer = '', pending = null;
  const queue = [];
  let busy = false;
  const listeners = new Set();

  function emit(ev, data) { listeners.forEach(fn => fn(ev, data)); }
  function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  function supported() { return !!(navigator.bluetooth && navigator.bluetooth.requestDevice); }

  async function connect() {
    if (!supported()) throw new Error('NO_BT');
    device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: SERVICES,
    });
    device.addEventListener('gattserverdisconnected', () => { writer = notifier = null; emit('disconnected'); });
    emit('status', 'Conectando con ' + (device.name || 'el adaptador') + '…');
    const server = await device.gatt.connect();
    const services = await server.getPrimaryServices();
    for (const s of services) {
      let chars = [];
      try { chars = await s.getCharacteristics(); } catch { continue; }
      for (const c of chars) {
        if (!notifier && (c.properties.notify || c.properties.indicate)) notifier = c;
        if (!writer && (c.properties.write || c.properties.writeWithoutResponse)) writer = c;
      }
      if (writer && notifier) break;
    }
    if (!writer || !notifier) throw new Error('NO_CHAR');
    await notifier.startNotifications();
    notifier.addEventListener('characteristicvaluechanged', onData);
    emit('status', 'Preparando el adaptador…');
    await init();
    emit('connected', device.name || 'Adaptador OBD');
  }

  function disconnect() {
    if (device && device.gatt.connected) device.gatt.disconnect();
  }

  function isConnected() { return !!(device && device.gatt && device.gatt.connected && writer); }

  function onData(e) {
    buffer += new TextDecoder().decode(e.target.value);
    if (buffer.includes('>')) {
      const text = buffer.replace(/>/g, '').trim();
      buffer = '';
      if (pending) { const p = pending; pending = null; clearTimeout(p.t); p.resolve(text); }
    }
  }

  function rawSend(cmd, timeout = 4000) {
    return new Promise((resolve, reject) => {
      pending = { resolve, t: setTimeout(() => { pending = null; buffer = ''; reject(new Error('TIMEOUT')); }, timeout) };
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

  async function init() {
    try { await send('ATZ', 6000); } catch {}
    for (const c of ['ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATAT1', 'ATSP0']) {
      try { await send(c); } catch {}
    }
    // Primera consulta: el adaptador busca el protocolo del coche (puede tardar)
    try { await send('0100', 15000); } catch {}
    let proto = '';
    try { proto = await send('ATDPN'); } catch {}
    emit('protocol', proto);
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

  async function readPid(key) {
    const p = PIDS[key];
    try {
      const r = await send('01' + p.pid);
      const b = parseBytes(r, '41' + p.pid);
      return b && b.length ? p.f(b) : null;
    } catch { return null; }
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
      let i = line.indexOf(header);
      if (i < 0) continue;
      let hex = line.slice(i + 2);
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

  return { supported, connect, disconnect, isConnected, on, send, readPid, readVoltage, readMil, readDtcs, clearDtcs, readReadiness, PIDS };
})();
