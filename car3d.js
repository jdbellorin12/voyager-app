// Voyager en 3D (escaneo propio), carretera que se mueve con la velocidad del GPS y tiempo de la zona.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildUpper, SHAPE_DEFAULT, SHAPE_SLIDERS } from './carshape.js?v=23';
import { buildBiome, detectRoad, makeFeature, ROAD_NAMES, classify } from './roads.js?v=42';
import { addWipers } from './wipers.js?v=23';

// ---------------------------------------------------------------- Tiempo (Open-Meteo, gratis y sin clave)
const WX_KEY = 'voyager.wx';
const WX_TEXT = c =>
  c === 0 ? ['sol', 'Despejado'] : c <= 2 ? ['nubes', 'Poco nuboso'] : c === 3 ? ['nublado', 'Nublado'] :
  c <= 48 ? ['niebla', 'Niebla'] : c <= 57 ? ['lluvia', 'Llovizna'] : c <= 67 ? ['lluvia', 'Lluvia'] :
  c <= 77 ? ['nieve', 'Nieve'] : c <= 82 ? ['lluvia', 'Chubascos'] : c <= 86 ? ['nieve', 'Chubascos de nieve'] : ['tormenta', 'Tormenta'];
const WX_ICON = { sol: ['☀️', '🌙'], nubes: ['⛅', '☁️'], nublado: ['☁️', '☁️'], niebla: ['🌫️', '🌫️'], lluvia: ['🌧️', '🌧️'], nieve: ['🌨️', '🌨️'], tormenta: ['⛈️', '⛈️'] };

let wx = null, wxBusy = false, lastPos = null;
try { wx = JSON.parse(localStorage.getItem(WX_KEY)) || null; } catch { wx = null; }

function km(a, b) {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371;
}
async function updateWeather(pos) {
  if (!pos || wxBusy) return;
  const fresh = wx && Date.now() - wx.t < 15 * 60000 && km(wx, pos) < 4;
  if (fresh) return;
  wxBusy = true;
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${pos.lat.toFixed(3)}&longitude=${pos.lon.toFixed(3)}`
      + '&current=temperature_2m,weather_code,is_day,precipitation,wind_speed_10m,cloud_cover&timezone=auto';
    const j = await (await fetch(u)).json();
    const c = j.current;
    wx = { t: Date.now(), lat: pos.lat, lon: pos.lon, code: c.weather_code, day: !!c.is_day, temp: c.temperature_2m,
      rain: c.precipitation, wind: c.wind_speed_10m, clouds: c.cloud_cover };
    try { localStorage.setItem(WX_KEY, JSON.stringify(wx)); } catch {}
    showWeather();
  } catch {} finally { wxBusy = false; }
}
function wxInfo() {
  if (!wx) return null;
  const [kind, text] = WX_TEXT(wx.code);
  const night = !wx.day;
  return { kind, night, text: night && kind === 'sol' ? 'Despejado' : (kind === 'sol' ? 'Soleado' : text),
    icon: WX_ICON[kind][night ? 1 : 0], temp: Math.round(wx.temp), old: Date.now() - wx.t > 60 * 60000 };
}
function wxLabel() {
  const w = wxInfo(); if (!w) return '';
  return `${w.icon} ${w.text} · ${w.temp} °C`;
}
function showWeather() {
  const w = wxInfo();
  document.querySelectorAll('.wx-chip').forEach(el => { el.textContent = wxLabel(); el.hidden = !w; });
  const p = document.getElementById('pWx');
  if (p) p.innerHTML = w ? `<b>${w.icon} ${w.text}, ${w.temp} °C</b><br><span class="hint">Viento ${Math.round(wx.wind)} km/h · nubes ${wx.clouds} %`
    + `${wx.rain ? ' · ' + String(wx.rain).replace('.', ',') + ' mm' : ''} · ${new Date(wx.t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</span>`
    : '<span class="hint">Buscando el tiempo de tu zona…</span>';
  views.forEach(v => v.applyWeather(w));
}
function askPosition() {
  if (lastPos || !navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(p => { lastPos = { lat: p.coords.latitude, lon: p.coords.longitude }; updateWeather(lastPos); },
    () => { const p = document.getElementById('pWx'); if (p && !wx) p.innerHTML = '<span class="hint">Sin ubicación: no puedo saber el tiempo.</span>'; },
    { enableHighAccuracy: false, timeout: 20000, maximumAge: 10 * 60000 });
}

// ---------------------------------------------------------------- Velocidad (viene del GPS de la app)
let target = 0, lastGpsT = 0, prevFix = null;
// Despacio, el iPad muchas veces no da la velocidad (sale vacía) y antes se quedaba con la última que tuvo:
// si ibas a 15 km/h al entrar al parking, para la app seguías a 15 y la marcha atrás no se miraba nunca.
// Ahora, sin velocidad, se calcula con lo que se ha movido entre dos posiciones.
function fillSpeed(g) {
  const t = g.t || Date.now(), p = prevFix; prevFix = { lat: g.lat, lon: g.lon, t, acc: g.acc };
  if (g.ms != null || g.speed != null) return g;
  let ms = 0;
  if (p && t > p.t) {
    const d = km(p, g) * 1000, dt = (t - p.t) / 1000, noise = Math.max(3, ((g.acc || 10) + (p.acc || 10)) / 4);
    ms = dt < 10 && d > noise ? d / dt : 0;
  }
  return Object.assign({}, g, { ms, speed: Math.round(ms * 3.6) });
}
window.addEventListener('voyager-gps', e => {
  let g = e.detail; if (!g) return;
  g = fillSpeed(g);
  lastPos = { lat: g.lat, lon: g.lon };
  target = g.speed != null ? g.speed : 0; lastGpsT = Date.now();
  brakeFromGps(g);
  revFromGps(g);
  fastFromGps(e.detail);
  mapPoints(g);
  roadFromGps(g);
  updateWeather(lastPos);
});

// ---------------------------------------------------------------- Luces de freno
// La Voyager no da el pedal de freno por OBD, así que se adivina con tres pistas:
//  1) GPS: la velocidad baja deprisa.
//  2) Motor (OBD): con una marcha metida las rpm bajan al mismo ritmo que el coche frena.
//  3) Movimiento del iPad/iPhone: aprende hacia dónde es "adelante" mientras el GPS ve
//     acelerar o frenar, y luego nota los frenazos al instante.
// Al pararse después de frenar se quedan encendidas, como al esperar en un semáforo.
const Brake = { until: 0, hold: false, gpsAcc: 0, gpsAccT: 0, ms: 0, prev: null, rpm: null,
  fwd: null, fwdN: 0, a: [0, 0, 0], motionAsked: false };
// Lo aprendido de cómo va puesto el iPad (hacia dónde es «adelante» y la brújula) se recuerda entre viajes:
// antes se perdía al cerrar la app y, al salir de un parking recién abierta, no sabía nada.
const SENSE_KEY = 'voyager.sense';
try { const k = JSON.parse(localStorage.getItem(SENSE_KEY)); if (k && Date.now() - k.t < 30 * 864e5) { if (k.fwd) { Brake.fwd = k.fwd; Brake.fwdN = 9; } } } catch {}
let senseSaveT = 0;
function senseSave() {
  if (Date.now() - senseSaveT < 20000) return; senseSaveT = Date.now();
  try { localStorage.setItem(SENSE_KEY, JSON.stringify({ t: Date.now(), fwd: Brake.fwdN >= 8 ? Brake.fwd : null, off: Rev.offN >= 5 ? Rev.offset : null })); } catch {}
}
const brakeHit = ms => { Brake.until = Math.max(Brake.until, Date.now() + ms); };
export const brakeOn = () => Date.now() < Brake.until || Brake.hold;
function brakeFromGps(g) {
  const ms = g.ms != null ? g.ms : (g.speed != null ? g.speed / 3.6 : null), t = g.t || Date.now();
  if (ms == null) return;
  const p = Brake.prev; Brake.prev = { ms, t }; Brake.ms = ms;
  if (p) {
    const dt = (t - p.t) / 1000;
    if (dt > 0.3 && dt < 4) {
      const acc = (ms - p.ms) / dt; Brake.gpsAcc = acc; Brake.gpsAccT = Date.now();
      if (acc < -1.2 && p.ms > 1.5) brakeHit(1300);
      // Si el GPS ya ve que no frena (o acelera), se apagan enseguida
      else if (acc > -0.4 && ms > 1.2) Brake.until = Math.min(Brake.until, Date.now() + 250);
    }
  }
  if (ms < 0.6 && Date.now() < Brake.until + 2500) Brake.hold = true;   // parado tras frenar
  if (ms > 1.2) Brake.hold = false;                                    // arranca: se apagan
}
window.addEventListener('voyager-obd', e => {
  const d = e.detail; if (!d || d.rpm == null) return;
  const now = Date.now(), p = Brake.rpm; Brake.rpm = { rpm: d.rpm, t: now };
  if (!p || p.rpm < 1000 || d.rpm < 900 || Brake.ms < 3) return;
  const dt = (now - p.t) / 1000; if (dt < 0.15 || dt > 2) return;
  // Solo vale con una marcha metida antes y después: al pisar el embrague para cambiar
  // las rpm también caen de golpe y eso NO es frenar (encendía las luces en cada cambio)
  const G = window.VoyagerGear; if (!G) return;
  const kmh = Brake.ms * 3.6, g0 = G.gearOf(kmh, p.rpm), g1 = G.gearOf(kmh, d.rpm);
  if (!g0 || g0 !== g1) return;
  if (Date.now() - Brake.gpsAccT < 2000 && Brake.gpsAcc > 0.2) return;   // el GPS ve que acelera
  // deceleración ≈ velocidad × (lo que caen las rpm por segundo / rpm)
  const dec = Brake.ms * ((p.rpm - d.rpm) / dt) / p.rpm;
  if (dec > 1.6) brakeHit(900);
});
// Sonido del freno reconocido por el micro (sounds.js): enciende las luces si el GPS no ve que aceleres
window.addEventListener('voyager-sound', e => {
  const s = e.detail; if (!s || s.k !== 'freno' || !s.heard || Brake.ms < 1) return;
  if (Date.now() - Brake.gpsAccT < 2000 && Brake.gpsAcc > 0.2) return;
  brakeHit(900);
});
function onMotion(e) {
  const a = e.acceleration; if (!a || a.x == null) return;
  const ts = e.timeStamp || performance.now(), dtm = Brake.mT ? Math.min(0.5, Math.max(0.001, (ts - Brake.mT) / 1000)) : 0.016; Brake.mT = ts;
  const k = 1 - Math.exp(-dtm / 0.06), v = Brake.a; v[0] += (a.x - v[0]) * k; v[1] += (a.y - v[1]) * k; v[2] += (a.z - v[2]) * k;   // suavizado (~0,06 s)
  const mag = Math.hypot(v[0], v[1], v[2]);
  // Aprender "adelante": cuando el GPS ve acelerar o frenar claramente
  if (Date.now() - Brake.gpsAccT < 2500 && Math.abs(Brake.gpsAcc) > 0.8 && mag > 0.6 && Brake.ms > 3 && !Rev.on) {
    const s = Math.sign(Brake.gpsAcc) / mag, f = Brake.fwd || [0, 0, 0];
    Brake.fwd = f.map((c, i) => c * 0.9 + v[i] * s * 0.1); Brake.fwdN++;
    const n = Math.hypot(...Brake.fwd) || 1; Brake.fwd = Brake.fwd.map(c => c / n);
    if (Brake.fwdN >= 8) senseSave();
  }
  if (Brake.fwd && Brake.fwdN > 8 && Brake.ms > 2) {
    const along = v[0] * Brake.fwd[0] + v[1] * Brake.fwd[1] + v[2] * Brake.fwd[2];
    const gpsAccel = Date.now() - Brake.gpsAccT < 2000 && Brake.gpsAcc > 0.3;
    if (along < -1.8 && !gpsAccel) brakeHit(700);
  }
  revFromMotion(v, e.timeStamp);
}

// ---------------------------------------------------------------- Marcha atrás
// Tampoco hay señal por OBD. Se deduce al maniobrar casi parado:
//  1) Movimiento del iPad/iPhone: ya sabe dónde es "adelante" (lo aprende al conducir). Al arrancar desde
//     parado mira hacia dónde empuja el coche el primer segundo: si es hacia atrás, marcha atrás.
//  2) Brújula + GPS: compara hacia dónde mira el coche (brújula) con hacia dónde se mueve (GPS).
//     Si van en sentidos contrarios, vas marcha atrás.
//  3) GPS solo (no necesita nada aprendido): recuerda hacia dónde miraba el coche al pararse (yendo hacia
//     delante) y, al volver a moverse, si se aleja hacia el lado contrario es marcha atrás. Lo de «hacia
//     dónde mira» se guarda al aparcar, así funciona también al abrir la app en el parking.
// Se apaga al ir hacia delante, al pasar de 12 km/h o tras 20 s parado.
const Rev = { on: false, decided: true, v: 0, lastT: 0, stopT: 0, compass: null, offset: null, offN: 0, votes: 0,
  face: null, anchor: null, fvotes: 0 };
const FACE_KEY = 'voyager.face';
try { const k = JSON.parse(localStorage.getItem(SENSE_KEY)); if (k && k.off != null && Date.now() - k.t < 30 * 864e5) { Rev.offset = k.off; Rev.offN = 5; } } catch {}
function bearing(a, b) {
  const r = Math.PI / 180, y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r),
    x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
function faceSave(g) { try { localStorage.setItem(FACE_KEY, JSON.stringify({ lat: g.lat, lon: g.lon, face: Rev.face, t: Date.now() })); } catch {} }
function faceFromGps(g) {
  const ms = Brake.ms, here = { lat: g.lat, lon: g.lon };
  // Al principio (app recién abierta), si estás donde aparcaste, ya sabe hacia dónde mira el coche
  if (Rev.face == null && !Rev.faceTried) {
    Rev.faceTried = true;
    try { const k = JSON.parse(localStorage.getItem(FACE_KEY)); if (k && Date.now() - k.t < 14 * 864e5 && km(k, here) * 1000 < 30) Rev.face = k.face; } catch {}
  }
  const mov = g.heading != null && ms > 1.2 ? g.heading : null;   // rumbo del GPS = hacia dónde te mueves
  // Rápido (> 15 km/h) siempre es hacia delante: el coche mira hacia donde va
  if (mov != null && ms > 15 / 3.6) { Rev.face = mov; Rev.anchor = null; Rev.fvotes = 0; return; }
  if (ms < 0.4) {   // parado: punto de partida para ver hacia dónde sale
    if (!Rev.anchor || km(Rev.anchor, here) * 1000 > 4) Rev.anchor = { lat: g.lat, lon: g.lon, acc: g.acc || 10 };
    if (Rev.face != null) faceSave(g);
    return;
  }
  if (Rev.face == null) return;
  // Moviéndose despacio: comparar hacia dónde se aleja con hacia dónde mira el coche
  let dir = mov;
  if (dir == null && Rev.anchor) {
    const d = km(Rev.anchor, here) * 1000;
    if (d > Math.max(4, ((g.acc || 10) + Rev.anchor.acc) / 3)) dir = bearing(Rev.anchor, here);
  }
  if (dir == null) return;
  const rel = Math.abs(angDiff(dir, Rev.face));
  Rev.fvotes = rel > 130 ? Math.min(3, Math.max(Rev.fvotes, 0) + 1) : rel < 50 ? Math.max(-3, Math.min(Rev.fvotes, 0) - 1) : Rev.fvotes;
  if (Rev.fvotes >= 2) setRev(true, 'gps');
  else if (Rev.fvotes <= -2) setRev(false, 'gps');
  // El coche sigue mirando al revés de por donde va si vas marcha atrás
  Rev.face = Rev.on ? (dir + 180) % 360 : rel < 50 ? dir : Rev.face;
  if (Rev.anchor && km(Rev.anchor, here) * 1000 > 6) Rev.anchor = { lat: g.lat, lon: g.lon, acc: g.acc || 10 };
}
export const reverseOn = () => Rev.on;
const setRev = (on, why) => { if (Rev.on !== on) { Rev.on = on; Rev.why = why; } };
function revFromMotion(v, ts) {
  const dt = Rev.lastT ? Math.min(0.1, (ts - Rev.lastT) / 1000) : 0; Rev.lastT = ts;
  if (!Brake.fwd || Brake.fwdN < 8 || Brake.ms > 2.5) return;
  const along = v[0] * Brake.fwd[0] + v[1] * Brake.fwd[1] + v[2] * Brake.fwd[2];
  // Quieto más de 1,2 s: listo para ver hacia dónde sale
  if (Rev.stopT && Date.now() - Rev.stopT > 1200 && Math.abs(along) < 0.15) { if (!Rev.quietT) Rev.quietT = ts; if (ts - Rev.quietT > 400) { Rev.decided = false; Rev.v = 0; } }
  else Rev.quietT = 0;
  if (Rev.decided) return;
  if (Math.abs(along) < 0.08 && Math.abs(Rev.v) < 0.02) return;      // ruido estando quieto
  Rev.v = Rev.v * 0.985 + along * dt;                               // velocidad estimada hacia delante
  if (Rev.v < -0.12) { setRev(true, 'motion'); Rev.decided = true; }
  else if (Rev.v > 0.12) { setRev(false, 'motion'); Rev.decided = true; }
}
const angDiff = (a, b) => { let d = ((a - b) % 360 + 540) % 360 - 180; return d; };
function revFromGps(g) {
  const ms = Brake.ms, now = Date.now();
  if (ms < 0.4) {                     // parado: preparar la próxima salida
    if (!Rev.stopT) Rev.stopT = now;
    if (now - Rev.stopT > 1200) { Rev.decided = false; Rev.v = 0; }
    if (now - Rev.stopT > 20000) setRev(false, 'parado');
  } else Rev.stopT = 0;
  if (ms > 12 / 3.6) { setRev(false, 'rápido'); Rev.decided = true; Rev.fvotes = 0; }
  faceFromGps(g);
  // Brújula: aprender la diferencia entre la brújula y el rumbo del GPS yendo hacia delante (> 20 km/h)
  if (Rev.compass == null || g.heading == null) return;
  const d = angDiff(g.heading, Rev.compass);
  if (ms > 20 / 3.6) { Rev.offset = Rev.offset == null ? d : Rev.offset + angDiff(d, Rev.offset) * 0.1; Rev.offN++; if (Rev.offN >= 5) senseSave(); return; }
  if (Rev.offN < 5 || ms < 1.5 / 3.6) return;
  const rel = Math.abs(angDiff(d, Rev.offset));
  Rev.votes = rel > 135 ? Math.min(3, Math.max(Rev.votes, 0) + 1) : rel < 45 ? Math.max(-3, Math.min(Rev.votes, 0) - 1) : Rev.votes;
  if (Rev.votes >= 2) setRev(true, 'brújula'); else if (Rev.votes <= -2) setRev(false, 'brújula');
}
function onOrientation(e) {
  const h = e.webkitCompassHeading != null ? e.webkitCompassHeading : (e.absolute && e.alpha != null ? 360 - e.alpha : null);
  if (h != null) Rev.compass = h;
}
function startMotion() {
  if (Brake.motionAsked || typeof DeviceMotionEvent === 'undefined') return; Brake.motionAsked = true;
  Brake.motionPending = typeof DeviceMotionEvent.requestPermission === 'function';
  const go = () => { Brake.motionPending = false; Brake.motionOk = true; window.addEventListener('devicemotion', onMotion); };
  const goO = () => { window.addEventListener('deviceorientation', onOrientation); window.addEventListener('deviceorientationabsolute', onOrientation); };
  if (typeof DeviceMotionEvent.requestPermission === 'function')   // iOS: hay que pedirlo al tocar
    DeviceMotionEvent.requestPermission().then(r => { if (r === 'granted') go(); else Brake.motionPending = false; }).catch(() => { Brake.motionPending = false; Brake.motionAsked = false; });
  else go();
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function')
    DeviceOrientationEvent.requestPermission().then(r => { if (r === 'granted') goO(); }).catch(() => {});
  else goO();
}
// v55: el permiso de movimiento lo pide INICIALIZAR (ui.js), no al abrir el salpicadero

// ---------------------------------------------------------------- Tipo de vía (OpenStreetMap)
// Pregunta como mucho cada 15 s y solo si te has movido más de 80 m. Cambia de escenario cuando
// dos respuestas seguidas coinciden (así un cruce no lo hace saltar).
const Road = { kind: 'carretera', env: { setting: 'campo', land: null }, name: '', town: '', lastQ: 0, lastPos: null, pending: null, busy: false, seen: {}, first: true, lastFix: null };
function distM(a, b) { const k = Math.PI / 180, x = (b.lon - a.lon) * k * Math.cos((a.lat + b.lat) * k / 2), y = (b.lat - a.lat) * k; return Math.hypot(x, y) * 6371000; }
const keyOf = (kind, env) => kind + '|' + (env.setting || '') + '|' + (env.land || '');
const LAND_NAMES = { cereal: 'cereal', olivar: 'olivar', vinedo: 'viñedo', pinar: 'pinar', dehesa: 'dehesa', agua: 'junto al agua', costa: 'costa' };
function setRoad(kind, name, env, town) {
  if (!kind || !ROAD_NAMES[kind]) return;
  env = env || Road.env;
  const changed = keyOf(kind, env) !== keyOf(Road.kind, Road.env);
  Road.kind = kind; Road.env = env; Road.name = name || ''; Road.town = town || ''; Road.nameT = Date.now();
  if (changed) views.forEach(v => v.setBiome && v.setBiome(kind));
  const where = Road.town ? Road.town : env.setting === 'campo' ? 'campo' + (env.land ? ' (' + LAND_NAMES[env.land] + ')' : '') : env.setting;
  document.querySelectorAll('.road-chip').forEach(el => { el.textContent = [ROAD_NAMES[kind], where].filter(Boolean).join(' · '); el.hidden = false; });
  showStreet();
}
// Arriba a la derecha del salpicadero: SOLO el nombre de la calle (sin «Calle ·» ni el tipo de vía).
// Sin nombre: el de la gasolinera o el parking, o el pueblo.
function showStreet() {
  const el = document.getElementById('dStreet'); if (!el) return;
  // v43: el nombre de la consulta grande solo vale un minuto: si el mapa deja de contestar no se queda pegado
  const fresh = Date.now() - (Road.nameT || 0) < 60000;
  const t = Fast.label || (fresh ? Road.name : '') || Road.town || '';
  if (el.textContent !== t) el.textContent = t;
}

// ---------------------------------------------------------------- Escenario rápido (v37)
// Con el mapa de los alrededores ya cargado (turn.js lo baja por delante del coche), en cada posición del GPS
// se mira en el propio aparato: la calle que lleva tu dirección (nombre al momento), si estás dentro del
// dibujo de un aparcamiento y si hay una gasolinera pegada. Así se ENTRA y se SALE del parking, la
// gasolinera y el casco histórico en 1-2 segundos, sin esperar a otra consulta (antes se quedaban pegados).
const Fast = { cand: null, n: 0, nameCand: '', nameN: 0, label: '', t: 0 };
const COBBLE = /^(sett|cobblestone|unhewn_cobblestone|paving_stones)$/;
// v84: adoquín según lo que tú digas, el mapa o lo que la app ha aprendido por la vibración (calles.js)
const cobbled = (st, g) => window.VoyagerRoads && VoyagerRoads.cobble ? VoyagerRoads.cobble(st, g.lat, g.lon) : COBBLE.test((st.tags || {}).surface || '');
function fastKind(g) {
  const T = window.VoyagerTurn; if (!T || !T.street || !T.mapReady()) return null;
  const kmh = g.speed != null ? g.speed : (Brake.ms || 0) * 3.6;
  const st = T.street(g), lot = T.lot(g.lat, g.lon), fuel = T.fuelNear(g.lat, g.lon, 40);
  const realRoad = st && st.d < 7 && !/^(service|unclassified)$/.test(st.hw);
  let kind = null, label = st ? st.name : '', road = null;
  if (fuel && kmh < 20 && !(realRoad && kmh > 8)) { kind = 'gasolinera'; label = fuel.name; }
  else if (lot && kmh < 25 && !realRoad) { kind = /underground|multi-storey/.test(lot.parking || '') ? 'garaje' : 'parking'; label = lot.name || (st && st.d < 10 ? st.name : '') || 'Parking'; }
  else if (st) {
    const urban = Road.env && Road.env.setting && Road.env.setting !== 'campo' ? 6 : 0;
    kind = classify([{ tags: st.tags }], urban, false, false);
    if (kind === 'calle' && cobbled(st, g)) kind = 'casco';
    road = kind;
    // lo que solo sabe la consulta grande (área de descanso, puerto de montaña) se respeta en carretera
    if (/^(descanso|puerto)$/.test(Road.heavy || '') && /^(carretera|autovia|tierra)$/.test(kind || '') && Date.now() - Road.heavyT < 60000) kind = Road.heavy;
  }
  if (!road && st) { const urban = Road.env && Road.env.setting && Road.env.setting !== 'campo' ? 6 : 0; road = classify([{ tags: st.tags }], urban, false, false); }
  return { kind, label, road };
}
// «Manda la cámara» (camera.js): túnel, garaje y parking los decide la imagen si contradice al mapa;
// «fuera» = carretera abierta, así que no puede ser parking, garaje ni túnel.
const CamH = { hint: null, t: 0, g: null };
// v45: tipo de vía que parece por la cámara (camera.js camRoad); solo manda cuando no hay mapa de esa zona
const CamR = { kind: null, setting: null, t: 0 };
function camRoad(kind, setting) { CamR.kind = kind; CamR.setting = setting; CamR.t = Date.now(); }
function camHint(h) {
  const was = CamH.hint; CamH.hint = h; CamH.t = Date.now();
  if (h !== was && CamH.g) fastFromGps(CamH.g, true);
}
function fastFromGps(g, fromCam) {
  if (Road.lost) return;                                   // en un túnel sin GPS manda el túnel
  CamH.g = g;
  let r = fastKind(g);
  const ch = Date.now() - CamH.t < 5000 ? CamH.hint : null;
  // v43: sin mapa de esta zona, la calle de antes se borra a los 8 s (antes se quedaba pegada todo el viaje)
  if (!r && Fast.label && Date.now() - Fast.t > 8000) { Fast.label = ''; Fast.nameCand = ''; showStreet(); }
  // v45: sin mapa, el tipo de vía lo dice la cámara (y el entorno: ciudad o campo)
  if (!r && CamR.kind && Date.now() - CamR.t < 8000) {
    const env = CamR.setting && CamR.setting !== Road.env.setting && !(CamR.setting === 'ciudad' && Road.env.setting === 'pueblo')
      ? Object.assign({}, Road.env, { setting: CamR.setting, land: CamR.setting === 'ciudad' ? null : Road.env.land }) : null;
    r = { kind: CamR.kind, label: '', road: CamR.kind, env };
  }
  if (!r && ch) r = { kind: null, label: Fast.label, road: null };
  if (!r) return;
  if (ch && ch !== 'fuera') r.kind = ch;
  else if (ch === 'fuera' && /^(parking|garaje|tunel)$/.test(r.kind || Road.kind)) r.kind = r.road || (Road.env.setting === 'campo' ? 'carretera' : 'calle');
  if (fromCam && r.kind && r.kind !== Road.kind) { Fast.cand = r.kind; Fast.n = 3; setRoad(r.kind, Fast.label, Road.env, Road.town); return; }
  Fast.t = Date.now();
  // nombre: cambia en cuanto dos posiciones seguidas coinciden (o una, si vas pegado a esa calle)
  if (r.label !== Fast.label) {
    if (r.label === Fast.nameCand) Fast.nameN++; else { Fast.nameCand = r.label; Fast.nameN = 1; }
    if (Fast.nameN >= 2 || (r.label && r.kind && r.kind !== 'parking' && r.kind !== 'gasolinera' && Fast.nameN >= 1 && g.speed > 15)) { Fast.label = r.label; showStreet(); }
  } else Fast.nameN = 0;
  if (!r.kind) return;
  if (Date.now() - MapPts.roT < 4000 && r.kind !== 'rotonda' && Road.kind !== 'rotonda' && !/^(parking|garaje|tunel)$/.test(r.kind)) r.kind = 'rotonda';
  if (r.kind === Fast.cand) Fast.n++; else { Fast.cand = r.kind; Fast.n = 1; }
  const need = r.kind === 'rotonda' ? 1 : /^(parking|garaje|gasolinera)$/.test(r.kind) || /^(parking|garaje|gasolinera|casco|rotonda)$/.test(Road.kind) ? 2 : 3;
  if (Fast.n >= need && (r.kind !== Road.kind || (r.env && r.env.setting !== Road.env.setting))) setRoad(r.kind, Fast.label, r.env || Road.env, Road.town);
}
window.addEventListener('voyager-trip-end', () => { Fast.label = ''; Fast.cand = null; showStreet(); });
// v40: pasos de cebra y semáforos del mapa, puestos a la distancia real a la que están (una vez cada uno);
// rotonda delante a menos de 30 m: el escenario de rotonda entra ya, sin esperar a estar dentro.
const MapPts = { done: {}, roT: 0 };
function mapPoints(g) {
  const T = window.VoyagerTurn; if (!T || !T.ahead || g.heading == null || (g.speed || 0) < 4) return;
  const now = Date.now();
  for (const p of T.ahead(g, 90)) {
    if (p.k === 'rotonda') { if (p.d < 30) MapPts.roT = now; if (p.way) continue; }
    if (p.d < 18 || MapPts.done[p.id]) continue;
    MapPts.done[p.id] = now; Road.seen[p.k] = now;   // que la cámara no ponga otro igual encima
    views.forEach(v => v.spawn && v.spawn(p.k === 'rotonda' ? 'paso' : p.k, p.d));
  }
  for (const id in MapPts.done) if (now - MapPts.done[id] > 10 * 60000) delete MapPts.done[id];
}
// Cosas puntuales (semáforo, paso de cebra, colegio, obras, paso a nivel, peaje): aparecen delante y pasan
function spawnFeatures(list) {
  const now = Date.now();
  (list || []).forEach(f => { if (now - (Road.seen[f] || 0) < 60000) return; Road.seen[f] = now; views.forEach(v => v.spawn && v.spawn(f)); });
}
async function roadFromGps(g) {
  const now = Date.now(), here = { lat: g.lat, lon: g.lon };
  Road.lastFix = { lat: g.lat, lon: g.lon, acc: g.acc, alt: g.alt };
  // v46: la consulta grande (entorno, pueblo, cosas puntuales) cada 40 s y 250 m como mínimo: la calle y el escenario
  // ya salen del mapa de calles; preguntar cada 15 s hacía que los servidores gratuitos nos cortaran
  if (Road.busy || now - Road.lastQ < 40000 || (Road.lastPos && distM(Road.lastPos, here) < 250 && Road.pending == null)) return;
  if (g.acc != null && g.acc > 60) return;
  // v43: no preguntar a la vez que el mapa de calles (el servidor gratuito corta si le llegan dos preguntas juntas)
  if (window.VoyagerTurn && VoyagerTurn.mapBusy && VoyagerTurn.mapBusy()) return;
  Road.busy = true; Road.lastQ = now; Road.lastPos = here;
  try {
    const r = await detectRoad(g.lat, g.lon, { alt: g.alt, slope: slopeNow(), ms: Brake.ms });
    if (/^(calle|casco)$/.test(r.kind)) r.kind = cobbled({ name: r.name, tags: r.tags }, g) ? 'casco' : 'calle';
    const kind = r.kind || (Brake.ms > 26 ? 'autovia' : null), env = { setting: r.setting, land: r.land };
    spawnFeatures(r.features);
    Road.heavy = kind; Road.heavyT = Date.now();
    if (Date.now() - Fast.t < 15000 && Fast.cand) {
      const k2 = keyOf(Road.kind, env);
      if (k2 !== keyOf(Road.kind, Road.env) || r.town !== Road.town) setRoad(Road.kind, Road.name, env, r.town);
      Road.first = false; Road.pending = null; return;
    }
    const k = kind && keyOf(kind, env);
    // La primera respuesta (al arrancar) se pone ya: parado en un parking no hay una segunda posición que la confirme
    if (kind && (k === Road.pending || Road.first)) { Road.first = false; setRoad(kind, r.name, env, r.town); }
    else if (k === keyOf(Road.kind, Road.env)) setRoad(kind, r.name, env, r.town);
    Road.pending = !kind || k === keyOf(Road.kind, Road.env) ? null : k;
    if (Road.pending) Road.lastQ = now - 30000;    // confirmar pronto
  } catch (e) {
    Road.lastQ = now + 20000; Road.lastPos = null;   // el mapa no contestó: volver a preguntar en unos segundos (más si dice «demasiadas»)
    if (Brake.ms > 26) setRoad('autovia', '');      // sin conexión: a más de 95 km/h, autovía
  } finally { Road.busy = false; }
}
// Parado, el iPad apenas manda posiciones: se vuelve a mirar el mapa con la última (para confirmar o reintentar)
setInterval(() => { const f = Road.lastFix; if (f && (Road.pending != null || Road.lastPos == null)) roadFromGps(f); }, 5000);
// Cuesta: altitud del GPS en los últimos ~300 m (la usa el escenario de puerto de montaña)
const altHist = [];
window.addEventListener('voyager-gps', e => { const g = e.detail; if (!g || g.alt == null || (g.altAcc != null && g.altAcc > 15)) return;
  altHist.push({ lat: g.lat, lon: g.lon, alt: g.alt }); if (altHist.length > 60) altHist.shift(); });
function slopeNow() {
  if (altHist.length < 2) return 0;
  const last = altHist[altHist.length - 1];
  for (let i = altHist.length - 2; i >= 0; i--) { const d = distM(altHist[i], last); if (d > 250) return (last.alt - altHist[i].alt) / d; }
  return 0;
}
Road.pending = undefined;   // la primera respuesta se aplica directamente

// Túnel sin cobertura: si el GPS se calla yendo a más de 20 km/h, se supone túnel y se sigue a la misma
// velocidad (si hay OBD, ajustada con las rpm: misma marcha, misma proporción). Al volver el GPS, se pregunta otra vez.
function tunnelSpeed() {
  const r0 = Road.lost && Road.lost.rpm, r = Brake.rpm && Date.now() - Brake.rpm.t < 3000 ? Brake.rpm.rpm : null;
  const k = r0 && r ? Math.max(0.4, Math.min(1.6, r / r0)) : 1;
  return Road.lost.speed * k;
}
setInterval(() => {
  const silent = Date.now() - lastGpsT;
  if (lastGpsT && !Road.lost && silent > 8000 && silent < 180000 && target > 20) {
    Road.lost = { speed: target, rpm: Brake.rpm && Brake.rpm.rpm, before: Road.kind };
    if (Road.kind !== 'tunel') setRoad('tunel', '');
  }
  if (Road.lost && silent > 180000) Road.lost = null;
  showStreet();
}, 1000);
window.addEventListener('voyager-gps', () => {
  if (!Road.lost) return;
  if (Road.kind === 'tunel' && Road.lost.before !== 'tunel') setRoad(Road.lost.before, '');   // vuelve a lo de antes; el mapa lo afina
  Road.lost = null; Road.lastQ = 0; Road.lastPos = null; Road.pending = undefined;   // salir del túnel: preguntar ya
});

// ---------------------------------------------------------------- Escena
const loader = new GLTFLoader();
let carPromise = null;
const loadCar = () => carPromise || (carPromise = loader.loadAsync('models/voyager.glb?v=9').then(g => { prepareCar(g.scene); return g; }));

// Pasa el modelo a coordenadas reales y le calcula normales suaves (el escaneo tiene costuras de textura)
function prepareCar(root) {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  root.traverse(o => {
    if (!o.isMesh) return;
    const src = o.geometry, p = src.attributes.position, n = p.count;
    const pos = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { v.fromBufferAttribute(p, k).applyMatrix4(o.matrixWorld); pos.set([v.x, v.y, v.z], k * 3); }
    const uvA = src.attributes.uv, uv = new Float32Array(n * 2);
    for (let k = 0; k < n; k++) { uv[k * 2] = uvA.getX(k); uv[k * 2 + 1] = uvA.getY(k); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(src.index);
    // Normales: se suman por celdas de 3 cm para que no se noten las costuras ni el ruido del escaneo
    const idx = src.index.array, acc = new Map(), fn = new Float32Array(n * 3);
    const key = k => Math.round(pos[k * 3] / 0.08) + ',' + Math.round(pos[k * 3 + 1] / 0.08) + ',' + Math.round(pos[k * 3 + 2] / 0.08);
    const keys = new Array(n); for (let k = 0; k < n; k++) keys[k] = key(k);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let t = 0; t < idx.length; t += 3) {
      a.fromArray(pos, idx[t] * 3); b.fromArray(pos, idx[t + 1] * 3); c.fromArray(pos, idx[t + 2] * 3);
      b.sub(a); c.sub(a); b.cross(c);
      for (let q = 0; q < 3; q++) { const kk = keys[idx[t + q]]; let s = acc.get(kk); if (!s) acc.set(kk, s = [0, 0, 0]); s[0] += b.x; s[1] += b.y; s[2] += b.z; }
    }
    for (let k = 0; k < n; k++) { const s = acc.get(keys[k]); v.set(s[0], s[1], s[2]).normalize(); fn.set([v.x, v.y, v.z], k * 3); }
    geo.setAttribute('normal', new THREE.BufferAttribute(fn, 3));
    o.geometry = geo; o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1);
    let p2 = o.parent; while (p2 && p2 !== root) { p2.position.set(0, 0, 0); p2.quaternion.identity(); p2.scale.set(1, 1, 1); p2 = p2.parent; }
  });
  root.updateMatrixWorld(true);
}

// Faros y pilotos medidos en el escaneo (metros; el morro mira hacia -Z)
const HEAD = [[-0.58, 0.65, -2.33], [0.58, 0.65, -2.33]];
const TAIL = [[-0.77, 0.88, 1.88], [0.77, 0.88, 1.88]];
const STOP3 = [0, 1.47, 1.77];   // tercera luz de freno, arriba en el portón
const REV = [[-0.79, 0.94, 1.9], [0.79, 0.94, 1.9]];   // luces de marcha atrás: la parte blanca de cada piloto (foto de atrás)
const BLINK = [[0.8, 0.62, -2.28], [0.86, 0.72, 1.86]];   // intermitentes, lado derecho (+x); el izquierdo es el espejo

function glowTexture(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, inner); r.addColorStop(0.25, outer); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function roadTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#2b2f36'; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`; g.fillRect(Math.random() * 256, Math.random() * 512, 2, 2); }
  g.fillStyle = '#e8ebef';
  g.fillRect(6, 0, 5, 512); g.fillRect(245, 0, 5, 512);        // líneas de los bordes
  g.fillRect(126, 0, 4, 220);                                   // línea discontinua del centro
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function skyTexture(top, bottom) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d'), l = g.createLinearGradient(0, 0, 0, 256);
  l.addColorStop(0, top); l.addColorStop(1, bottom); g.fillStyle = l; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const SKY = {
  sol: ['#4a90d9', '#bcd8f0', '#6d8a5a'], nubes: ['#6f93b8', '#c9d5df', '#66795a'], nublado: ['#7d8590', '#b9bec4', '#5d6658'],
  niebla: ['#a9aeb3', '#c8cbce', '#7d827d'], lluvia: ['#555d66', '#8d949b', '#4c5650'], nieve: ['#9aa3ad', '#dfe3e7', '#e9edf0'],
  tormenta: ['#3a3f47', '#6c727a', '#41483f'], noche: ['#05070c', '#1a2230', '#0d1210'],
};
const ROAD_LEN = 240, TILE = 12;   // metros

const views = [];
// Formas sencillas para lo que ve la cámara (v39), mirando hacia delante como tú
const CAM_COL = [0x9aa3ad, 0xd8dbe0, 0x2f3b4a, 0x8c2f2f, 0x3d5a80, 0x5a5f66];
function camObj(k) {
  const g = new THREE.Group(), M = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.1 });
  const box = (w, h, l, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), M(c)); m.position.set(x, y, z); g.add(m); return m; };
  if (k === 'coche' || k === 'camion') {
    const big = k === 'camion', col = big ? 0xe4e6ea : CAM_COL[Math.floor(Math.random() * CAM_COL.length)];
    const W = big ? 2.4 : 1.75, L = big ? 9 : 4.2, H = big ? 2.8 : 0.75;
    box(W, H, L, col, 0, 0.35 + H / 2, 0);
    if (!big) box(W * 0.88, 0.55, L * 0.5, 0x1d232b, 0, 1.0 + 0.27, 0.15);
    else box(W, 1.2, 2, col, 0, 1.2, -L / 2 - 1);
    for (const x of [-W / 2 + 0.2, W / 2 - 0.2]) { const t = box(0.3, 0.14, 0.05, 0xff2a20, x, big ? 0.9 : 0.85, L / 2 + 0.02); t.material.emissive = new THREE.Color(0xff2a20); t.material.emissiveIntensity = 0.8; }
    for (const x of [-W / 2 + 0.1, W / 2 - 0.1]) for (const z of [-L / 2 + 0.8, L / 2 - 0.8]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 12), M(0x15171a)); w.rotation.z = Math.PI / 2; w.position.set(x, 0.33, z); g.add(w); }
  } else if (k === 'persona') {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 1.3, 10), M(0x4a6fa5)); b.position.y = 0.65 + 0.1; g.add(b);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), M(0xe0b896)); h.position.y = 1.62; g.add(h);
  } else {   // bici o moto
    box(0.12, 0.9, 1.7, 0x2b2f35, 0, 0.5, 0);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.8, 8), M(0x3a7d44)); b.position.set(0, 1.3, 0.1); g.add(b);
  }
  return g;
}
// v42: carriles. Tu Voyager va en el carril de la derecha; al cambiar de carril (intermitente + giro suave
// del giroscopio, o un desvío claro aunque no lo pongas) se mueve la calle para que la veas en el otro carril.
const LANE_W = 3.6;
const Lane = { idx: 0, psi: 0, lat: 0, t0: 0, side: null, lastT: 0, headT: 0, head: null };
function laneCount(kind) { return /^(avenida|autovia)$/.test(kind || '') ? 2 : /^(carretera|puente)$/.test(kind || '') ? 2 : 1; }   // carretera: el 2.º es el de adelantar
// v44 (4/12/2026, Jesús): el GPS se equivoca más que el ancho de un carril y el cambio de carril saltaba
// solo. Tu Voyager va siempre en el centro; esto queda apagado.
const LANE_MOVE = false;
function laneTick(dt) {
  if (!LANE_MOVE) { Lane.idx = 0; Lane.lat = 0; Lane.psi = 0; return; }
  const T = window.VoyagerTurn, g = lastFixFull; if (!T || !g) return;
  const kmh = Brake.ms * 3.6, now = Date.now();
  const n = laneCount(Road.kind); if (Lane.idx >= n) Lane.idx = n - 1;
  if (kmh < 15 || Road.kind === 'rotonda' || (T.inRoundabout && T.inRoundabout())) { Lane.lat = 0; Lane.psi = 0; return; }
  // giro: con giroscopio (fino) o, si no, con el rumbo del GPS respecto a la calle
  const rate = T.turnRate ? T.turnRate() : null;
  if (rate != null) Lane.psi += rate * dt; else { const st = T.street && T.street(g); if (st && st.bear != null && g.heading != null) { let d = ((g.heading - st.bear + 540) % 360) - 180; Lane.psi = Math.abs(d) < 20 ? d : 0; } }
  Lane.psi *= Math.exp(-dt / 6);   // el giroscopio se va desviando poco a poco: se olvida despacio
  if (Math.abs(Lane.psi) > 25) { Lane.lat = 0; Lane.psi = 0; Lane.idx = 0; return; }   // eso es girar en un cruce: vuelves al carril derecho
  Lane.lat += Brake.ms * Math.sin(Lane.psi * Math.PI / 180) * dt;   // + = hacia la derecha
  Lane.lat *= Math.exp(-dt / 8);
  const bl = T.active ? T.active() : {}; if (bl.left && !bl.hazard) { Lane.side = 'left'; Lane.lastT = now; } else if (bl.right && !bl.hazard) { Lane.side = 'right'; Lane.lastT = now; }
  const withBlink = now - Lane.lastT < 7000, need = withBlink ? 1.8 : 3.0;
  const cross = T.ahead ? T.ahead(g, 35).some(p => p.k === 'cruce' || p.k === 'rotonda') : false;
  if (cross && !withBlink) return;
  if (Lane.lat <= -need && Lane.idx < n - 1 && (!withBlink || Lane.side === 'left')) { Lane.idx++; Lane.lat = 0; Lane.psi = 0; Lane.lastT = 0; }
  else if (Lane.lat >= need && Lane.idx > 0 && (!withBlink || Lane.side === 'right')) { Lane.idx--; Lane.lat = 0; Lane.psi = 0; Lane.lastT = 0; }
}
let lastFixFull = null;
window.addEventListener('voyager-gps', e => { lastFixFull = e.detail; });
window.addEventListener('voyager-trip-end', () => { Lane.idx = 0; });
function camObjects(list) { views.forEach(v => v.objs && v.objs(list || [])); }

class View {
  constructor(el, mode) {
    this.el = el; this.mode = mode; this.visible = false; this.speed = 0; this.lastUser = 0; this.flash = 0;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(r.domElement);
    const s = this.scene = new THREE.Scene();
    this.pmrem = new THREE.PMREMGenerator(r);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.2); this.sun.position.set(-4, 8, -3); s.add(this.sun, new THREE.AmbientLight(0xffffff, 0.25));
    const cam = this.camera = new THREE.PerspectiveCamera(mode === 'drive' ? 50 : 35, 1, 0.1, 400);
    this.home = mode === 'drive' ? new THREE.Vector3(0, 2.7, 7.6) : new THREE.Vector3(4.0, 1.9, -4.6);
    this.look = mode === 'drive' ? new THREE.Vector3(0, 0.6, -3) : new THREE.Vector3(0, 0.75, 0);
    cam.position.copy(this.home);
    const c = this.controls = new OrbitControls(cam, r.domElement);
    c.target.copy(this.look); c.enableDamping = true; c.enablePan = false;
    c.minDistance = 4; c.maxDistance = mode === 'drive' ? 14 : 11; c.maxPolarAngle = Math.PI * 0.49;
    c.autoRotate = mode === 'show'; c.autoRotateSpeed = 0.6;
    c.addEventListener('start', () => { this.lastUser = Date.now(); c.autoRotate = false; });
    c.addEventListener('end', () => { this.lastUser = Date.now(); });
    r.domElement.addEventListener('dblclick', () => { this.lastUser = 0; });
    s.fog = new THREE.Fog(0xbcd8f0, 30, mode === 'drive' ? 160 : 60);

    // Suelo / carretera
    const ground = this.ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), new THREE.MeshBasicMaterial({ color: 0x6d8a5a }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; s.add(ground);
    if (mode === 'drive') {
      this.setBiome(Road.kind);
    } else {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(4.2, 64), new THREE.MeshBasicMaterial({ color: 0x23272e }));
      disc.rotation.x = -Math.PI / 2; disc.position.y = -0.01; s.add(disc); this.disc = disc;
    }
    // Sombra suave bajo el coche
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.4), new THREE.MeshBasicMaterial({ map: glowTexture('rgba(0,0,0,0.75)', 'rgba(0,0,0,0.6)'), transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.set(0, 0.005, -0.15); s.add(sh);

    // Luces: faros, pilotos y haz de luz en el suelo
    const hTex = glowTexture('rgba(255,255,245,1)', 'rgba(255,240,200,0.5)'), tTex = glowTexture('rgba(255,60,50,1)', 'rgba(255,0,0,0.45)');
    this.heads = HEAD.map(p => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: hTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      sp.position.set(...p); const k = mode === 'drive' ? 0.9 : 0.45; sp.scale.set(k, k, 1); s.add(sp); return sp; });
    this.tails = TAIL.map(p => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      sp.position.set(...p); const k = mode === 'drive' ? 0.6 : 0.35; sp.scale.set(k, k, 1); s.add(sp); return sp; });
    this.tailK = mode === 'drive' ? 0.6 : 0.35; this.brakeK = 0;
    const st = this.stop3 = new THREE.Sprite(new THREE.SpriteMaterial({ map: tTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    st.position.set(...STOP3); st.scale.set(this.tailK * 1.4, this.tailK * 0.45, 1); s.add(st);
    const wTex = glowTexture('rgba(255,255,255,1)', 'rgba(230,240,255,0.5)'); this.revK = 0;
    this.revs = REV.map(p => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: wTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
      sp.position.set(...p); const k = this.tailK * 0.8; sp.scale.set(k, k, 1); s.add(sp); return sp; });
    // Intermitentes (turn.js): delante y detrás, en las esquinas; [izquierdo, derecho]
    const aTex = glowTexture('rgba(255,190,60,1)', 'rgba(255,140,0,0.5)');
    this.blinkers = [-1, 1].map(sd => BLINK.map(p => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: aTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
      sp.position.set(p[0] * sd, p[1], p[2]); const k = mode === 'drive' ? 0.75 : 0.42; sp.scale.set(k, k, 1); s.add(sp); return sp; }));
    const beam = this.beam = new THREE.Mesh(new THREE.PlaneGeometry(5, 14), new THREE.MeshBasicMaterial({
      map: glowTexture('rgba(255,245,210,0.55)', 'rgba(255,240,200,0.25)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    beam.rotation.x = -Math.PI / 2; beam.position.set(0, 0.02, -8.5); s.add(beam);

    // Lluvia y nieve
    const N = 1400, pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) { const x = (Math.random() - 0.5) * 30, y = Math.random() * 14, z = (Math.random() - 0.5) * 40 - 6;
      pos.set([x, y, z, x, y - 0.35, z + 0.05], i * 6); }
    const rg2 = new THREE.BufferGeometry(); rg2.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(rg2, new THREE.LineBasicMaterial({ color: 0xc8d4e0, transparent: true, opacity: 0.45 }));
    this.rain.frustumCulled = false; s.add(this.rain);
    const sp = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) sp.set([(Math.random() - 0.5) * 30, Math.random() * 14, (Math.random() - 0.5) * 40 - 6], i * 3);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.9, depthWrite: false }));
    this.snow.frustumCulled = false; s.add(this.snow);

    this.wipers = addWipers(s);
    this.addCar();
    this.applyWeather(wxInfo());
    new ResizeObserver(() => this.resize()).observe(el);
    new IntersectionObserver(es => { this.visible = es[0].isIntersecting; if (this.visible) { this.resize(); this.start(); } }).observe(el);
    this.resize();
  }
  async addCar() {
    try {
      const g = await loadCar();
      const car = this.car = g.scene.clone(true);
      // Zona de arriba del escaneo que no se dibuja (la sustituye la parte de arriba hecha con tus fotos)
      this.cut = { value: new THREE.Vector4(1.07, -1.62, 1.97, 0.97) };
      this.carMats = [];
      car.traverse(o => {
        if (!o.isMesh) return;
        const body = !/upper/.test(o.name + (o.parent ? o.parent.name : '') + (o.material.name || ''));
        // Las fotos y el escaneo ya traen su luz: se usan casi tal cual y encima van reflejos suaves del cielo
        const m = new THREE.MeshStandardMaterial({ map: o.material.map, emissiveMap: o.material.map, emissive: 0xffffff, emissiveIntensity: 0.8,
          color: 0x666666, side: THREE.DoubleSide, roughness: body ? 0.3 : 0.16, metalness: 0, envMapIntensity: 0.7 });
        m.userData.upper = !body;   // arriba: menos luz propia y más reflejo, para que se note la curva
        if (body) m.onBeforeCompile = sh => {
          sh.uniforms.uCut = this.cut;
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;\nuniform vec4 uCut;')
            .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (vP.y > uCut.x && vP.z > uCut.y && vP.z < uCut.z && abs(vP.x) < uCut.w) discard;')
            .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n if (!gl_FrontFacing) gl_FragColor.rgb *= 0.12;\n float rg = smoothstep(1.66, 1.74, vP.z) * smoothstep(1.06, 1.12, vP.y) * (1.0 - smoothstep(1.48, 1.54, vP.y)) * (1.0 - smoothstep(0.56, 0.64, abs(vP.x)));\n gl_FragColor.rgb *= 1.0 - 0.7 * rg;');
        };
        o.material = m; this.carMats.push(m);
        if (!body) this.upper = o;
      });
      this.scene.add(car);
      this.railMat = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.35, metalness: 0.3 });
      this.applyShape(getShape());
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 3.6), new THREE.MeshBasicMaterial({ color: 0x08090b }));
      floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.45, 0.15); this.scene.add(floor);
      this.applyWeather(wxInfo());
      this.el.classList.add('loaded');
    } catch (e) {
      console.log(e);
      this.el.insertAdjacentHTML('beforeend', '<p class="hint" style="position:absolute;inset:auto 0 8px;text-align:center">No se pudo cargar el coche en 3D.</p>');
    }
  }
  // Escenario según el tipo de vía
  setBiome(kind) {
    if (this.mode !== 'drive') return;
    if (this.biome) { this.scene.remove(this.biome.group); this.biome.group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); this.biome.mats.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); }
    (this.shots || []).forEach(o => this.scene.remove(o)); this.shots = [];
    if (kind !== this.biomeKind) Lane.idx = 0;
    this.biome = buildBiome(kind, ROAD_LEN, Object.assign({ cold: (wxInfo() || {}).temp < 3 || (wxInfo() || {}).kind === 'nieve' }, Road.env)); this.biomeKind = kind;
    this.scene.add(this.biome.group); this.ground.position.y = this.biome.groundY;
    if (this.kind) this.applyWeather(wxInfo());
  }
  // Lo que ve la cámara (v39): coches, camiones, personas y bicis donde están de verdad, con formas
  // sencillas y sin etiquetas. Se mueven suave hacia la última posición y se van si dejan de verse.
  objs(list) {
    if (this.mode !== 'drive') return;
    const now = performance.now(), free = (this.cobj = this.cobj || []).slice();
    for (const o of list) {
      let best = null, bd = 1e9;
      // se empareja por la posición que da la cámara (no la ya colocada en su carril)
      for (const m of free) if (m.userData.k === o.k) { const U = m.userData;
        // dónde debería estar ahora según su velocidad (los de frente se acercan mucho entre imagen e imagen)
        const dp = U.vs == null ? -U.tz : U.d0 + (U.vs - this.speed / 3.6) * (now - U.t0) / 1000;
        const d = Math.hypot((U.rx ?? U.tx) - o.x, (dp - o.d) * (U.vs == null ? 0.5 : 1)); if (d < bd) { bd = d; best = m; } }
      // v48: si no encaja con uno que ya estaba (a menos de 4 m de donde debería), es otro: así no salta de sitio
      if (!best || bd > 4) { best = camObj(o.k); best.position.set(o.x, 0, -o.d); Object.assign(best.userData, { k: o.k, d0: o.d, t0: now, vs: null }); this.scene.add(best); this.cobj.push(best); }
      else free.splice(free.indexOf(best), 1);
      const u = best.userData;
      // Su velocidad = la tuya + lo que cambia la distancia. Parado (aparcado), en tu sentido o de frente.
      const dt = (now - u.t0) / 1000;
      if (dt > 0.6) { const vObj = this.speed / 3.6 + (o.d - u.d0) / dt; u.vs = u.vs == null ? vObj : u.vs * 0.5 + vObj * 0.5; u.d0 = o.d; u.t0 = now; }
      u.rx = o.x; u.asp = u.asp == null ? o.asp : u.asp * 0.7 + (o.asp || u.asp) * 0.3;
      // v48: visto seguido y en su sitio (sin saltos de más de 2,5 m) cuenta; un salto vuelve a empezar la cuenta
      u.seen = bd > 2.5 && bd <= 4 ? 1 : (u.seen || 0) + 1;
      // v44: el sitio de lado solo cambia si la cámara lo confirma 3 veces seguidas (antes saltaba de carril en carril)
      const x0 = this.placeX(o, u);
      if (u.tx == null || Math.abs(x0 - u.tx) < 0.8) { u.xc = null; u.xn = 0; u.tx = u.tx == null ? x0 : u.tx * 0.6 + x0 * 0.4; }
      else if (u.xc != null && Math.abs(x0 - u.xc) < 0.8) { if (++u.xn >= 3) { u.tx = x0; u.xc = null; u.xn = 0; } }
      else { u.xc = x0; u.xn = 1; }
      // la distancia también se suaviza (el recuadro de la cámara baila de una imagen a otra)
      u.tz = u.tz == null || u.seen < 2 ? -o.d : u.tz * 0.75 - o.d * 0.25; u.t = now;
      const x = u.tx;
      if (/^(coche|camion|bici)$/.test(o.k)) best.rotation.y = u.bat ? (x < (this.laneX || 0) ? Math.PI / 2 : -Math.PI / 2) * (u.diag ? 0.6 : 1) : u.vs != null && u.vs < -2.5 ? Math.PI : 0;
    }
    // v44: qué se dibuja. Nada aparcado (la cámara no los distingue bien de los parados); solo lo visto 3 veces
    // seguidas; como mucho 3 vehículos (los más cercanos que van delante o vienen de frente) y 2 personas.
    const slow = this.speed < 8, veh = [], per = [];
    // v48 (Jesús 5/12): sin fantasmas. Aparece solo tras verlo 6 veces seguidas en su sitio (unos 2 s) con mucha
    // seguridad; una vez a la vista no parpadea si la cámara lo pierde un momento (1,5 s), y entra y sale con fundido.
    for (const m of this.cobj) { const u = m.userData, keep = u.shown && now - u.t < 1500; m.visible = false;
      if (!keep && (now - u.t > 400 || (u.seen || 0) < 6)) { u.shown = false; continue; }
      if (u.k === 'persona') { per.push(m); continue; }
      const parked = !slow && u.vs != null && Math.abs(u.vs) < 2;
      if (parked || u.bat) continue;
      if (slow && Math.abs(u.rx ?? 9) > 2.2) continue;          // parado: solo el que tienes justo delante
      veh.push(m); }
    const pick = (arr, n) => arr.sort((a, b) => (b.userData.shown - a.userData.shown) || (b.userData.tz - a.userData.tz)).slice(0, n)
      .forEach(m => { const u = m.userData; if (!u.shown) { u.shown = true; u.showT = now; } m.visible = true; });
    pick(veh, 3); pick(per, 2);
    for (const m of this.cobj) if (!m.visible) m.userData.shown = false;
    this.camLiveT = now;
  }
  // En qué sitio de la calzada va: nunca en la mediana ni fuera de la calle. Aparcados, pegados al bordillo;
  // de frente, en el carril contrario; en tu sentido, en tu carril si está casi delante.
  placeX(o, u) {
    const b = this.biome, off = this.laneX || 0, cx = (b ? b.cx : -1.75) + off, W = b ? b.width : 7.4, L = cx - W / 2, R = cx + W / 2;
    // centros de carril (en tu sentido: el derecho y, si hay, el izquierdo; enfrente, simétricos)
    const n = laneCount(this.biomeKind), mine = [], theirs = [];
    for (let k = 0; k < Math.max(1, /^(carretera|puente)$/.test(this.biomeKind || '') ? 1 : n); k++) mine.push(off - k * LANE_W);
    if (this.biomeKind === 'calle') theirs.push(off - 3.0); else if (/^(carretera|puente)$/.test(this.biomeKind || '')) theirs.push(2 * cx - off); else if (this.biomeKind === 'avenida') mine.forEach(x => theirs.push(2 * cx - x));
    const snap = (x, arr) => arr.reduce((a, c) => Math.abs(c - x) < Math.abs(a - x) ? c : a, arr[0]);
    if (o.k === 'persona') return o.x < cx ? Math.min(o.x, L - 0.8) : Math.max(o.x, R + 0.8);   // en la acera
    // De frente: se acerca más deprisa de lo que tú avanzas (vale también si tú vas parado)
    const parked = this.speed > 8 && u.vs != null && Math.abs(u.vs) < 2, oncoming = u.vs != null && u.vs < -2.5;
    u.bat = false; u.diag = false;
    if (parked && o.k !== 'bici') {
      // ¿En batería o en línea? Lo dice el mapa si lo sabe; si no, la forma (de lado = en batería)
      const left = o.x < cx, st = window.VoyagerTurn && lastFixFull && window.VoyagerTurn.street ? window.VoyagerTurn.street(lastFixFull) : null, tg = (st && st.tags) || {};
      const side = left ? 'left' : 'right', ori = tg['parking:' + side + ':orientation'] || tg['parking:both:orientation'] || tg['parking:lane:' + side] || tg['parking:lane:both'] || '';
      u.bat = /perpendicular|diagonal/.test(ori) || (!/parallel/.test(ori) && (u.asp || 0) > 2.1 && o.d < 35);
      u.diag = /diagonal/.test(ori);
      if (u.bat) return left ? L - 1.6 : R + 1.6;   // en batería: el coche entra en la acera/aparcamiento, de lado
      return left ? L + 1.1 : R - 1.1;
    }
    if (oncoming) return theirs.length ? snap(o.x, theirs) : Math.max(L + 1.1, Math.min(cx - 1.2, o.x));
    if (Math.abs(o.x) < 1.6) return 0;
    // En su carril: los de tu sentido en uno de tus carriles (nunca en la mediana ni en el de enfrente)
    if (/^(avenida|carretera|autovia|puente|tunel)$/.test(this.biomeKind || '')) return snap(o.x, mine.length > 1 ? mine : [0, ...theirs].filter(x => Math.abs(x - o.x) < 2.5).concat([0]));
    return Math.max(L + 1.1, Math.min(R - 1.1, o.x));
  }
  // Algo puntual (semáforo, paso de cebra...) que aparece a 70 m y pasa con tu velocidad
  spawn(f, d) {
    if (this.mode !== 'drive' || !this.biome || this.biome.spin || this.biome.dark) return;
    const o = makeFeature(f, this.biome); o.position.z = -(d || 70); this.scene.add(o); (this.shots = this.shots || []).push(o);
  }
  // Techo, parabrisas, portón y barras, según tus ajustes
  applyShape(shape) {
    if (!this.upper) return;
    const u = buildUpper(shape);
    this.upper.geometry.dispose(); this.upper.geometry = u.geometry;
    if (this.rails) this.rails.forEach(r => { this.scene.remove(r); r.geometry.dispose(); });
    this.rails = u.rails.map(pts => {
      const r = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 30, 0.018, 8), this.railMat);
      this.scene.add(r); return r;
    });
    if (this.stop3) this.stop3.position.set(...u.stop3);
  }
  applyWeather(w) {
    const kind = w ? w.kind : 'nubes', night = w ? w.night : false;
    this.kind = kind; this.night = night;
    const [top, bottom, grass] = night ? SKY.noche : SKY[kind];
    this.scene.background = skyTexture(top, bottom);
    // Reflejos: el cielo y el suelo de ese momento (en la pintura y los cristales)
    const env = new THREE.Scene();
    const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: skyTexture(top, bottom) }));
    const gnd = new THREE.Mesh(new THREE.CircleGeometry(49, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(grass).multiplyScalar(0.5) }));
    gnd.rotation.x = -Math.PI / 2; gnd.position.y = -1; env.add(sky, gnd);
    const old = this.scene.environment; this.scene.environment = this.pmrem.fromScene(env, 0.02).texture; if (old) old.dispose();
    this.scene.fog.color.set(bottom);
    this.scene.fog.near = kind === 'niebla' ? 4 : kind === 'lluvia' || kind === 'nieve' || kind === 'tormenta' ? 18 : 30;
    this.scene.fog.far = kind === 'niebla' ? 35 : this.mode === 'drive' ? (kind === 'lluvia' || kind === 'tormenta' ? 90 : 160) : 60;
    const urbanGround = this.biome && this.biome.ground;
    this.ground.material.color.set(kind === 'nieve' ? (night ? '#3b4250' : SKY.nieve[2]) : urbanGround ? new THREE.Color(urbanGround).multiplyScalar(night ? 0.35 : 1) : grass);
    if (this.biome) {   // de noche y con lluvia todo se ve más apagado; las farolas siguen encendidas
      const k = night ? 0.4 : kind === 'lluvia' || kind === 'tormenta' ? 0.75 : kind === 'niebla' ? 0.9 : 1;
      this.biome.mats.forEach(m => { if (m.userData.base) m.color.copy(m.userData.base).multiplyScalar(m.userData.lamp ? 1 : k); });
    }
    const tint = night ? 0.35 : kind === 'sol' ? 1.1 : kind === 'nubes' ? 1 : kind === 'niebla' ? 0.85 : 0.82;
    (this.carMats || []).forEach(m => { const up = m.userData.upper; m.envMapIntensity = (up ? 1.3 : 0.7) * tint; m.emissiveIntensity = (up ? 0.5 : 0.8) * tint; }); this.sun.intensity = night ? 0.15 : kind === 'sol' ? 2.2 : 1.1;   // la luz del entorno cambia con el tiempo
    // Faros y pilotos siempre encendidos; el haz en el suelo se nota más cuando hay poca luz
    const dim = night || kind === 'niebla' || kind === 'lluvia' || kind === 'nieve' || kind === 'tormenta';
    this.beam.visible = this.mode === 'drive';
    this.beam.material.opacity = dim ? 1 : 0.35;
    const inside = this.biome && this.biome.dark;   // en un túnel no llueve ni se ve el cielo
    this.rain.visible = !inside && (kind === 'lluvia' || kind === 'tormenta');
    this.snow.visible = !inside && kind === 'nieve';
    if (inside) { this.scene.fog.color.set(0x2a2622); this.scene.fog.near = 10; this.scene.fog.far = 120; }
  }
  resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight; if (!w || !h) return;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h;
    // En pantallas estrechas, la cámara un poco más lejos para que quepa el coche
    this.camera.fov = (this.mode === 'drive' ? 50 : 35) * Math.min(1.6, Math.max(1, Math.sqrt(1.3 / this.camera.aspect)));
    this.camera.updateProjectionMatrix();
  }
  start() {
    if (this.running) return; this.running = true; this.t0 = performance.now();
    const loop = now => {
      if (!this.visible || document.hidden || (this.mode === 'show' && document.body.classList.contains('dash-on'))) { this.running = false; return; }
      const dt = Math.min(0.1, (now - this.t0) / 1000); this.t0 = now;
      this.tick(dt, now / 1000); this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  tick(dt, t) {
    // Velocidad suave; si el GPS se calla más de 6 s, se va parando
    const silent = Date.now() - lastGpsT;
    const goal = silent < 6000 ? target : Road.lost && silent < 180000 ? tunnelSpeed() : 0;   // en túnel: sigue a la última velocidad
    this.speed += (goal - this.speed) * Math.min(1, dt * 1.5);
    const ms = this.mode === 'drive' ? this.speed / 3.6 * (reverseOn() || window.__revTest ? -1 : 1) : 0;
    // Luces de freno: se encienden rápido y se apagan un poco más despacio
    const bk = brakeOn() || window.__brakeTest ? 1 : 0;
    this.brakeK += (bk - this.brakeK) * Math.min(1, dt * (bk ? 14 : 6));
    const tk = this.tailK * (1 + 0.9 * this.brakeK);
    this.tails.forEach(sp => { sp.scale.set(tk, tk, 1); sp.material.opacity = 0.75 + 0.25 * this.brakeK; });
    this.stop3.material.opacity = this.brakeK;
    const lm = window.VoyagerTurn ? window.VoyagerTurn.lamps() : { left: 0, right: 0 };
    [lm.left, lm.right].forEach((v, i) => this.blinkers[i].forEach(sp => { sp.material.opacity += (v - sp.material.opacity) * Math.min(1, dt * 25); }));
    this.wipers.update(dt, window.__wiperTest || (window.VoyagerExtras ? window.VoyagerExtras.wipers() : 0));
    if (this.biome) {
      const b = this.biome;
      b.tex.offset.y = ((b.tex.offset.y + ms * dt / b.tile) % 1 + 1) % 1;
      const real = performance.now() - (this.camLiveT || -1e9) < 4000;
      b.movers.forEach(p => { p.position.z += ms * dt; if (p.userData.fakeParked) p.visible = !real; const per = p.userData.period;
        const lim = p.userData.near ? -3 : 12; if (p.position.z > lim) p.position.z -= per; else if (p.position.z < lim - per) p.position.z += per; });
    }
    if (this.biome && this.biome.spin) this.biome.spin.obj.rotation.y -= ms * dt / this.biome.spin.r;   // rotonda
    if (this.mode === 'drive' && views[0] === this) laneTick(dt);
    this.laneX = (this.laneX || 0) + ((this.mode === 'drive' ? Lane.idx * LANE_W : 0) - (this.laneX || 0)) * Math.min(1, dt * 1.8);
    if (this.biome) this.biome.group.position.x = this.laneX;
    (this.shots || []).forEach(o => { o.position.x = this.laneX; });
    if (this.cobj && this.cobj.length) { const nw = performance.now(), k = Math.min(1, dt * 4);
      this.cobj = this.cobj.filter(o => { const u = o.userData, age = nw - u.t;
        if (age > 2200) { this.scene.remove(o); o.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); return false; }
        o.position.x += (u.tx - o.position.x) * k * 0.4; o.position.z += (u.tz - o.position.z) * k * 0.6;
        const op = Math.min(u.showT ? (nw - u.showT) / 400 : 1, age > 1500 ? 1 - (age - 1500) / 700 : 1); o.traverse(m => { if (m.material) { m.material.transparent = op < 1; m.material.opacity = op; } });
        return true; }); }
    if (this.shots && this.shots.length) this.shots = this.shots.filter(o => { o.position.z += ms * dt;
      if (o.position.z > 16 || o.position.z < -120) { this.scene.remove(o); o.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); return false; } return true; });
    // Luces de marcha atrás
    const rk = reverseOn() || window.__revTest ? 1 : 0;
    this.revK += (rk - this.revK) * Math.min(1, dt * 10);
    this.revs.forEach(sp => { sp.material.opacity = this.revK; });
    // Lluvia y nieve
    if (this.rain.visible) {
      const a = this.rain.geometry.attributes.position, v = a.array;
      for (let i = 0; i < v.length; i += 6) {
        v[i + 1] -= 14 * dt; v[i + 4] -= 14 * dt; v[i + 2] += ms * dt; v[i + 5] += ms * dt;
        if (v[i + 1] < 0 || v[i + 2] > 14) { const y = 12 + Math.random() * 2, z = v[i + 2] > 14 ? v[i + 2] - 40 : v[i + 2];
          v[i + 1] = y; v[i + 4] = y - 0.35 - ms * 0.02; v[i + 2] = z; v[i + 5] = z + 0.05 + ms * 0.025; }
      }
      a.needsUpdate = true;
    }
    if (this.snow.visible) {
      const a = this.snow.geometry.attributes.position, v = a.array;
      for (let i = 0; i < v.length; i += 3) {
        v[i + 1] -= 1.1 * dt; v[i] += Math.sin(t + i) * 0.3 * dt; v[i + 2] += ms * dt;
        if (v[i + 1] < 0) v[i + 1] = 13 + Math.random();
        if (v[i + 2] > 14) v[i + 2] -= 40;
      }
      a.needsUpdate = true;
    }
    // Relámpagos
    if (this.kind === 'tormenta') {
      if (this.flash <= 0 && Math.random() < dt / 7 && !(this.biome && this.biome.dark)) this.flash = 0.35;
      if (this.flash > 0) this.flash -= dt;
      const on = this.flash > 0.2 || (this.flash > 0.04 && this.flash < 0.12);
      if (on !== this.flashOn) { this.flashOn = on; this.renderer.domElement.style.filter = on ? 'brightness(2.2)' : ''; }
    }
    // Vuelve sola a la vista de siempre si no la tocas en un rato
    if (Date.now() - this.lastUser > 7000) {
      if (this.mode === 'drive') { this.camera.position.lerp(this.home, Math.min(1, dt * 1.2)); this.controls.target.lerp(this.look, Math.min(1, dt * 1.2)); }
      else this.controls.autoRotate = true;
    }
    this.controls.update();
  }
}

function mount(id, mode) {
  const el = document.getElementById(id);
  if (!el || el.dataset.ready) return;
  el.dataset.ready = '1';
  // Crea la escena solo cuando se ve por primera vez (ahorra batería y datos)
  const io = new IntersectionObserver(es => {
    if (!es[0].isIntersecting) return;
    io.disconnect();
    try { views.push(new View(el, mode)); } catch (e) { el.innerHTML = '<p class="hint">Este aparato no puede mostrar 3D.</p>'; }
    askPosition();
  });
  io.observe(el);
}
mount('p3d', 'show');
mount('d3d', 'drive');
showWeather();
askPosition();
setInterval(() => updateWeather(lastPos), 5 * 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { updateWeather(lastPos); views.forEach(v => v.visible && v.start()); } });
new MutationObserver(() => views.forEach(v => v.visible && v.start())).observe(document.body, { attributes: true, attributeFilter: ['class'] });
window.Car3D = { loadCar, camHint, camRoad, camObjects, lane: () => ({ idx: Lane.idx, lat: Lane.lat, psi: Lane.psi }), _lane: Lane, setting: () => Road.env && Road.env.setting, startMotion, motion: () => ({ asked: Brake.motionAsked, ok: !!Brake.motionOk }), views, weather: () => wxInfo(), brakeOn, reverseOn, setRoad, spawnFeatures, road: () => Road.kind, _motion: onMotion, debug: () => ({ asked: Brake.motionAsked, fwdN: Brake.fwdN, fwd: Brake.fwd, ms: Brake.ms, rev: { ...Rev } }) };

// ---------------------------------------------------------------- Ajustar el coche (deslizadores)
function getShape() {
  let saved = null; try { saved = window.VoyagerShape && window.VoyagerShape.get(); } catch {}
  return Object.assign({}, SHAPE_DEFAULT, saved || {});
}
function shapeForm() {
  const box = document.getElementById('shapeForm'); if (!box) return;
  const cur = getShape();
  const fmt = (v, u, k) => (k === 'roof' && v > 0 ? '+' : '') + String(v).replace('.', ',') + (u ? ' ' + u : '');
  box.innerHTML = SHAPE_SLIDERS.map(([k, name, min, max, step, u]) =>
    `<label class="shape-row"><span>${name} <b data-v="${k}">${fmt(cur[k], u, k)}</b></span>`
    + `<input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${cur[k]}"></label>`).join('');
  let t = 0;
  const read = () => { const s = {}; box.querySelectorAll('input[data-k]').forEach(i => { s[i.dataset.k] = +i.value; }); return s; };
  box.oninput = e => {
    const i = e.target; if (!i.dataset.k) return;
    const sl = SHAPE_SLIDERS.find(x => x[0] === i.dataset.k);
    box.querySelector(`[data-v="${i.dataset.k}"]`).textContent = fmt(+i.value, sl[5], sl[0]);
    const s = read(); cancelAnimationFrame(t); t = requestAnimationFrame(() => views.forEach(v => v.applyShape(s)));
  };
  box.onchange = () => { try { window.VoyagerShape && window.VoyagerShape.set(read()); } catch {} };
  const reset = document.getElementById('shapeReset');
  if (reset) reset.onclick = () => { try { window.VoyagerShape && window.VoyagerShape.set(null); } catch {} shapeForm(); views.forEach(v => v.applyShape(getShape())); };
}
shapeForm();
// Si llegan ajustes de otro aparato (sincronización), redibujar
window.addEventListener('voyager-shape', () => { shapeForm(); views.forEach(v => v.applyShape(getShape())); });
