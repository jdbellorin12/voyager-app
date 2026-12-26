// Voyager en 3D (modelada con las fotos de Jesús; v84), paisaje, carretera que se mueve con la velocidad del GPS y tiempo de la zona.
import * as THREE from 'three';
import { Ciudad } from './escena/ciudad.js?v=105';
import { TXT, aparcada } from './escena/escenarios.js?v=105';
import { visto, funde, quita } from './escena/cosas.js?v=105';
import { detectRoad, ROAD_NAMES, classify, roundaboutScene, nearWall, settingFromMap, abierta, LENTAS } from './roads.js?v=105';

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
  entorno(g);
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
// v84: qué escenario del paisaje nuevo toca, con lo que se sabe del sitio: tipo de vía, ciudad, pueblo, campo o polígono,
// cultivos, tamaño de la rotonda, si la muralla va al lado y cómo está el asfalto.
const Sitio = { muro: false, mc: 0, ro: null, firme: 0, fc: 0, fn: 0, clave: 'carretera' };
function claveEscena() {
  const k = Road.kind, set = Fast.abre ? 'campo' : Road.env.setting || 'campo', land = Road.env.land;
  if (k === 'rotonda') { if (Sitio.roD == null) { Sitio.roD = Date.now() - (MapPts.mini || 0) < 8000 ? 0 : roSize(); Sitio.ro = roundaboutScene(set, Sitio.roD); } return Sitio.ro; }
  Sitio.ro = null; Sitio.roD = null;
  if (Sitio.muro && /^(casco|calle|avenida)$/.test(k)) return (k === 'casco' ? 'muralla' : 'muralla_as') + (Sitio.muro === 'der' ? '_der' : '');
  if (k === 'casco') return set === 'ciudad' ? 'casco' : set === 'pueblo' || set === 'campo' ? 'pueblo' : 'casco';
  if (set === 'poligono' && /^(calle|carretera)$/.test(k)) return 'poligono';
  return land && set === 'campo' && /^(carretera|autovia|tierra)$/.test(k) ? k + '@' + land : k;
}
function roSize() {   // metros de lado a lado de la rotonda en la que entras (o la que tienes delante)
  const T = window.VoyagerTurn, g = lastPos; if (!T || !T.roundabout || !g) return null;
  const q = T.ahead && lastFixFull ? T.ahead(lastFixFull, 45).find(p => p.k === 'rotonda' && p.way) : null, r = T.roundabout(q && q.lat != null ? q.lat : g.lat, q && q.lon != null ? q.lon : g.lon);
  return r ? r.d : null;
}
const FUERA = /^(tunel|garaje|parking|gasolinera|descanso)/;
function escenaAhora() {
  if (Ap.on) return;   // aparcada: no cambia nada hasta que se mueva de verdad
  let k = claveEscena(); const now = Date.now(), v0 = views[0];
  // v86: en Ávila, la calle de verdad; en túneles, garajes, sitios de aparcar y la circunvalación siguen los paisajes de siempre
  if (v0 && v0.ruta && !FUERA.test(Road.kind) && Road.kind !== 'autovia' && (Sitio.clave === 'ciudad' && v0.viva.size ? v0.ruta.vale() : v0.ciudadLista())) k = 'ciudad';
  if (k === Sitio.clave) return;
  // sin parpadeos: un escenario dura al menos 4 s, salvo que llegues a una rotonda o a un túnel
  if (now - (Sitio.t || 0) < 4000 && !/^(rotonda|tunel)/.test(k)) return;
  Sitio.clave = k; Sitio.t = now;
  const T = window.VoyagerTurn, li = T && T.limitInfo ? T.limitInfo() : null; TXT.lim = li && !li.guess && li.v <= 50 ? li.v : 0;
  const st = T && T.street && lastFixFull ? T.street(lastFixFull) : null; TXT.ref = ((st && st.tags && st.tags.ref) || '').split(';')[0].trim();
  views.forEach(v => v.cambia(k));
}
// Ciudad, pueblo o campo con el mapa que lleva la app. La consulta a internet (que además sabe de polígonos y cultivos)
// manda mientras sigas cerca de donde contestó; la mayoría de las veces no contesta.
const Urb = { cand: null, n: 0, at: null };
function urbano(g) {
  const T = window.VoyagerTurn; if (!T || !T.around || !T.mapReady || !T.mapReady()) return;
  if (Urb.at && distM(Urb.at, g) < 40) return; Urb.at = { lat: g.lat, lon: g.lon };
  if (Road.webAt && distM(Road.webAt, g) < 400) return;
  const s = settingFromMap(T.around(g.lat, g.lon), g.lat, g.lon); if (!s) return;
  if (s === Urb.cand) Urb.n++; else { Urb.cand = s; Urb.n = 1; }
  if (s !== (Road.env.setting || 'campo') && (Urb.n >= 3 || !Urb.ok)) setRoad(Road.kind, Road.name, { setting: s, land: null }, Road.town);
  else if (Road.env.land && Road.webAt && distM(Road.webAt, g) > 5000) setRoad(Road.kind, Road.name, { setting: s, land: null }, Road.town);
  Urb.ok = true;
}
// En cada posición: muralla al lado (dos veces seguidas) y estado del asfalto de este tramo (calles.js)
function entorno(g) {
  const T = window.VoyagerTurn, st = T && T.street && (!T.mapReady || T.mapReady()) ? T.street(g) : null;
  // el rumbo de la calle es más firme que el del GPS, pero el sentido lo pone hacia dónde vas (decide el lado de la muralla)
  let b = st && st.bear != null ? st.bear : g.heading; if (b != null && g.heading != null && Math.cos((b - g.heading) * Math.PI / 180) < 0) b = (b + 180) % 360;
  const m = nearWall(g.lat, g.lon, b); if (m === Sitio.muro) Sitio.mc = 0; else { if (m !== Sitio.mm) { Sitio.mm = m; Sitio.mc = 0; } if (++Sitio.mc >= 2) { Sitio.muro = m; Sitio.mc = 0; } }
  const R = window.VoyagerRoads, w = R && R.wear ? R.wear(g.lat, g.lon, st && st.d < 15 ? st.name : '', st && st.tags) : 0;
  if (w === Sitio.firme) Sitio.fn = 0; else { if (w !== Sitio.fc) { Sitio.fc = w; Sitio.fn = 0; } if (++Sitio.fn >= (w > Sitio.firme ? 2 : 4)) { Sitio.firme = w; Sitio.fn = 0; views.forEach(v => v.firme.set(w)); } }
  escenaAhora();
}
const LAND_NAMES = { cereal: 'cereal', olivar: 'olivar', vinedo: 'viñedo', pinar: 'pinar', dehesa: 'dehesa', agua: 'junto al agua', costa: 'costa' };
function setRoad(kind, name, env, town) {
  if (!kind || !ROAD_NAMES[kind]) return;
  env = env || Road.env;
  const changed = keyOf(kind, env) !== keyOf(Road.kind, Road.env);
  Road.kind = kind; Road.env = env; Road.name = name || ''; Road.town = town || ''; Road.nameT = Date.now();
  if (changed) escenaAhora();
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
const Fast = { abre: false, cand: null, n: 0, nameCand: '', nameN: 0, label: '', t: 0 };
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
    // a 80 no se va por una calle de barrio ni se da una rotonda: el GPS ha caído en la vía de al lado, sigue lo que había
    if (kmh > 65 && (st.ro || LENTAS.test(st.hw))) return { kind: null, label: Fast.label, road: null };
    Fast.abre = abierta(st.tags, kmh, Fast.abre);
    const urban = !Fast.abre && Road.env && Road.env.setting && Road.env.setting !== 'campo' ? 6 : 0;
    kind = classify([{ tags: st.tags }], urban, false, false);
    if (kind === 'calle' && cobbled(st, g)) kind = 'casco';
    road = kind;
    // lo que solo sabe la consulta grande (área de descanso, puerto de montaña) se respeta en carretera
    if (/^(descanso|puerto)$/.test(Road.heavy || '') && /^(carretera|autovia|tierra)$/.test(kind || '') && Date.now() - Road.heavyT < 60000) kind = Road.heavy;
  }
  if (!road && st) { const urban = !Fast.abre && Road.env && Road.env.setting && Road.env.setting !== 'campo' ? 6 : 0; road = classify([{ tags: st.tags }], urban, false, false); }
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
  CamH.g = g; urbano(g);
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
  if (r.kind === 'rotonda') MapPts.roT = Date.now();
  if (Date.now() - MapPts.roT < 2500 && g.speed < 60 && r.kind !== 'rotonda' && !/^(parking|garaje|tunel)$/.test(r.kind)) r.kind = 'rotonda';
  if (r.kind === Fast.cand) Fast.n++; else { Fast.cand = r.kind; Fast.n = 1; }
  const need = r.kind === 'rotonda' ? 1 : /^(parking|garaje|gasolinera)$/.test(r.kind) || /^(parking|garaje|gasolinera|casco|rotonda)$/.test(Road.kind) ? 2 : 3;
  if (Fast.n >= need && (r.kind !== Road.kind || (r.env && r.env.setting !== Road.env.setting))) setRoad(r.kind, Fast.label, r.env || Road.env, Road.town);
}
window.addEventListener('voyager-trip-end', () => { Fast.label = ''; Fast.cand = null; Fast.abre = false; showStreet(); });
// v40: pasos de cebra y semáforos del mapa, puestos a la distancia real a la que están (una vez cada uno);
// rotonda delante a menos de 30 m: el escenario de rotonda entra ya, sin esperar a estar dentro.
const MapPts = { done: {}, roT: 0 };
function mapPoints(g) {
  const T = window.VoyagerTurn; if (!T || !T.ahead || g.heading == null || (g.speed || 0) < 4) return;
  const now = Date.now();
  for (const p of T.ahead(g, 90)) {
    if (p.k === 'rotonda') { if (p.d < 30 && g.speed < 60) { MapPts.roT = now; MapPts.mini = p.way ? 0 : now; } if (p.way) continue; }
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
    const kind = r.kind || (Brake.ms > 26 ? 'autovia' : null), env = { setting: r.setting, land: r.land }; Road.webAt = here;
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

// ---------------------------------------------------------------- Escena (v84)
// El coche y el paisaje viven en escena/. Aquí se les dice a qué velocidad vas, por dónde, qué tiempo hace y qué luces llevas.
let lastFixFull = null;
// ---------------------------------------------------------------- Aparcada (v85)
// Al abrir la app la Voyager está quieta donde se dejó, con las luces apagadas, y el error del GPS no la mueve.
// Las luces se encienden cuando arranca el motor (revoluciones por OBD). Vuelve a la carretera cuando se mueve de verdad:
// con el motor en marcha, a 7 km/h dos veces; sin OBD, a 8 km/h dos veces y tras alejarse del sitio (así no
// cuenta ir andando hacia ella).
const AP_KEY = 'voyager.aparcada';
const Ap = { on: true, motor: false, bajas: 0, rpmT: 0, sale: 0, n: 0, stillT: 0, ini: null, savedT: 0, rec: null, t0: Date.now() };
try { Ap.rec = JSON.parse(localStorage.getItem(AP_KEY)); } catch {}
function apEscena() {   // el sitio guardado; si no hay, o ahora está en otra parte, lo que diga el mapa
  const p = lastFixFull, r = Ap.rec && !(p && p.acc < 50 && distM(Ap.rec, p) > 300) ? Ap.rec : null, k = r ? r.clave : claveEscena();
  const v = views[0], q = r || p; if (v && v.ruta && Ap.on && q && !FUERA.test(k)) {   // en Ávila, en su calle de verdad
    let cara = Rev.face; if (cara == null) try { const f = JSON.parse(localStorage.getItem(FACE_KEY)); if (f && distM(f, q) < 60) cara = f.face; } catch {}
    const [x, y] = v.ruta.xy(q.lat, q.lon); if (v.pide(x, y) && (Ap.en === q || v.ruta.aparca(q.lat, q.lon, cara))) { Ap.en = q; return 'ciudad'; }
  }
  return aparcada(k);
}
// al abrir: en cuanto está el trozo de ciudad donde se quedó, se cambia a su calle
function apCiudad(v, n = 0) { if (!Ap.on || Sitio.clave === 'ciudad' || n > 40) return; if (views.includes(v) && (Ap.rec || lastFixFull)) apFija(); setTimeout(() => apCiudad(v, n + 1), 400); }
// lo que ayuda a acertar en los cruces: la ruta del navegador, el intermitente y tus costumbres (lado: 1 derecha, -1 izquierda)
function pistas(e, x, y, d) {
  const T = window.VoyagerTurn, N = window.VoyagerNav && window.VoyagerNav._t.N, R = views[0].ruta, P = {};
  if (N && N.to && N.R && N.R.pts && d < 400) { if (Nav3.R !== N.R) { Nav3.R = N.R; Nav3.p = N.R.pts.map(p => R.xy(p[0], p[1])); }
    P.via = f => { const X = f.x + f.dx * Math.min(f.L, 12), Y = f.y + f.dy * Math.min(f.L, 12), L = Nav3.p; for (let i = 0; i + 1 < L.length; i++) { const [a, b] = L[i], c = L[i + 1][0] - a, g = L[i + 1][1] - b, l = c * c + g * g; if (!l || (c * f.dx + g * f.dy) < 0.6 * Math.sqrt(l)) continue; const t = Math.max(0, Math.min(1, ((X - a) * c + (Y - b) * g) / l)); if (Math.hypot(a + c * t - X, b + g * t - Y) < 9) return true; } return false; }; return P; }
  const b = T && T.active ? T.active() : {}; if (d < 90 && !b.hazard && (b.left || b.right)) { P.lado = b.right ? 1 : -1; return P; }
  const h = T && T.habit ? T.habit(R.lat + y / R.ky, R.lon + x / R.kx, (450 - e.h * 180 / Math.PI) % 360) : null; if (h && h.n >= 2 && !h.ro && Math.max(h.L, h.R) / h.n >= 0.7) { P.lado = h.R > h.L ? 1 : -1; P.k = 0.6; }
  return P;
}
const Nav3 = { R: null, p: [] };
function apPon(on) {
  Ap.on = on; Ap.en = null; Ap.n = 0; Ap.ini = null; Ap.stillT = 0; if (on) Ap.motor = false; else { Ap.motor = true; Ap.sale = Date.now(); }
  Sitio.t = 0; Ap.t0 = Date.now(); if (!on) views.forEach(v => { if (v.ruta) v.ruta.gracia = Date.now() + 8000; }); if (on) apFija(); else escenaAhora(); apLuces();
}
function apFija() { const k = apEscena(); if (k !== Sitio.clave) { Sitio.clave = k; views.forEach(v => v.cambia(k)); } }
function apLuces() { const off = Ap.on && !Ap.motor; views.forEach(v => { if (v.apagado !== off) { v.apagado = off; v.applyCar(); } }); }
window.addEventListener('voyager-obd', e => {
  const r = e.detail && e.detail.rpm; if (r == null) return;
  if (r > 400) { Ap.bajas = 0; Ap.rpmT = Date.now(); Ap.obd = true; if (Ap.on && !Ap.motor) { Ap.motor = true; apLuces(); } }
  // contacto dado y motor parado. El coche a veces contesta revoluciones falsas, así que hacen falta 5 lecturas seguidas y 20 s
  else if (r < 200 && Ap.motor && target < 2) { if (++Ap.bajas >= 5 && Date.now() - Ap.rpmT > 20000 && Ap.stillT && Date.now() - Ap.stillT > 20000) apPon(true); }
});
window.addEventListener('voyager-gps', e => {
  if (!e.detail) return; const g = { ...e.detail, speed: target }, now = Date.now();
  const v = g.speed || 0;
  if (Ap.on) {
    if (!Ap.ini) Ap.ini = { lat: g.lat, lon: g.lon };
    const obd = now - Ap.rpmT < 10000 || now - Ap.sale < 1800000, lejos = distM(Ap.ini, g) > Math.max(15, g.acc || 0); Ap.n = v >= (obd ? 7 : 8) ? Ap.n + 1 : v < 2 ? 0 : Ap.n;
    if (Ap.n >= 2 && (obd || lejos || v >= 20)) apPon(false);
    else if (!Ap.rec || distM(Ap.rec, g) > 300) { if (now - Ap.t0 < 20000) apFija(); }   // sin sitio guardado: unos segundos para que conteste el mapa, y ya no cambia
    return;
  }
  for (const w of views) if (w.ruta && !reverseOn()) { const [x, y] = w.ruta.xy(g.lat, g.lon); w.ruta.fix({ x, y, h: g.heading == null ? null : (90 - g.heading) * Math.PI / 180, v: v / 3.6, acc: g.acc }); }
  if (v >= 2) { Ap.stillT = 0; return; }
  if (!Ap.stillT) Ap.stillT = now;
  if (now - Ap.savedT > 5000) { Ap.savedT = now; Ap.rec = { clave: claveEscena(), lat: +g.lat.toFixed(6), lon: +g.lon.toFixed(6), t: now }; try { localStorage.setItem(AP_KEY, JSON.stringify(Ap.rec)); } catch {} }
});
// Vuelve a estar aparcada: parada 3 minutos sin saber nada del motor, o al terminar el recorrido
setInterval(() => { if (!Ap.on && Ap.stillT && target < 2 && Date.now() - Ap.stillT > 180000 && Date.now() - Ap.rpmT > 90000) apPon(true); }, 5000);
window.addEventListener('voyager-trip-end', () => { if (!Ap.on && target < 2 && Date.now() - Ap.rpmT > 5000) apPon(true); });
window.addEventListener('voyager-gps', e => { const p = lastFixFull, g = e.detail; lastFixFull = g; if (g && p && g.heading != null && p.heading != null && g.t > p.t && (g.speed || 0) > 10) { Giro.v = (((g.heading - p.heading + 540) % 360) - 180) / Math.max(0.5, (g.t - p.t) / 1000); Giro.t = Date.now(); } });
const Giro = { v: 0, t: 0 };   // grados por segundo según el GPS, por si no hay giroscopio
const views = [];
function camObjects(list) { views.forEach(v => v.objs(Ap.on ? [] : list || [])); }
const FPS = 30;   // 30 imágenes por segundo: se ve fluido y el iPhone, con la cámara y el GPS a la vez, se calienta bastante menos

class Vista extends Ciudad {
  constructor(el) {
    super(el, { hora: horaAhora(), esc: Ap.on ? Sitio.clave = apEscena() : Sitio.clave, dpr: 2 }); this.apagado = Ap.on && !Ap.motor;
    this.visible = false; this.kmh = 0; this.lastUser = 0; this.flash = 0; this.zoom = 1; this.pr = this.r.getPixelRatio(); this.nf = 0; this.tf = 0;
    this.firme.set(Sitio.firme, true); this.applyWeather(wxInfo()); this.dedos(); this.prepara().then(ok => { if (!ok) return; this.ruta.pista = pistas; apCiudad(this); });
    this.loaded.then(() => el.classList.add('loaded')).catch(e => { console.log(e); el.insertAdjacentHTML('beforeend', '<p class="hint" style="position:absolute;inset:auto 0 8px;text-align:center">No se pudo cargar el coche en 3D.</p>'); });
    new IntersectionObserver(es => { this.visible = es[0].isIntersecting; if (this.visible) { this.resize(); this.start(); } }).observe(el);
  }
  applyWeather(w) { const h = horaAhora(); if (h !== this.hora) { this.tiempo = w ? w.kind : this.tiempo; this.setHora(h); } else this.setTiempo(w ? w.kind : 'nubes'); }
  // Cambio de escenario con un fundido corto, que tapa el momento en que se construye
  cambia(k) {
    const c = this.r.domElement; this.prox = k; if (this.cambiando) return; if (!this.visible) { this.setEsc(k); return; }
    this.cambiando = true; c.style.transition = 'opacity .22s'; c.style.opacity = 0;
    setTimeout(() => { try { this.setEsc(this.prox); this.dentro = 0; } catch (e) { console.error('3D', e); if (this.prox === 'ciudad') this.sinCiudad(); } finally { this.cambiando = false; c.style.opacity = 1; } }, 240);
  }
  // Si la ciudad falla o el aparato no puede con ella, se vuelve a los paisajes de siempre hasta cerrar la app
  sinCiudad() { this.ruta = null; Sitio.clave = 'calle'; Sitio.t = 0; this.setEsc('calle'); }
  // Un dedo gira la vista, dos acercan o alejan, y a los 7 s vuelve sola
  dedos() {
    const c = this.r.domElement, P = new Map(); let d0 = 0; const toca = () => { this.lastUser = Date.now(); };
    c.addEventListener('pointerdown', e => { P.set(e.pointerId, [e.clientX, e.clientY]); d0 = 0; try { c.setPointerCapture(e.pointerId); } catch {} toca(); });
    c.addEventListener('pointermove', e => { const p = P.get(e.pointerId); if (!p) return; toca(); if (P.size === 1) { this.orb.a -= (e.clientX - p[0]) * 0.008; this.orb.e = Math.max(-0.35, Math.min(0.7, this.orb.e - (e.clientY - p[1]) * 0.004)); } P.set(e.pointerId, [e.clientX, e.clientY]);
      if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d0) this.zoom = Math.max(0.55, Math.min(1.5, this.zoom * d0 / d)); d0 = d; } });
    const fin = e => { P.delete(e.pointerId); d0 = 0; toca(); }; c.addEventListener('pointerup', fin); c.addEventListener('pointercancel', fin);
    c.addEventListener('wheel', e => { toca(); this.zoom = Math.max(0.55, Math.min(1.5, this.zoom * Math.exp(e.deltaY * 0.001))); }, { passive: true }); c.addEventListener('dblclick', () => { this.lastUser = 0; });
  }
  // Algo puntual (semáforo, paso de cebra...) que aparece a la distancia real y pasa con tu velocidad
  spawn(f, d) { if (!Ap.on) this.aparece(f, d || 70); }
  // Lo que ve la cámara (v39): coches, camiones, personas y bicis donde están de verdad, sin etiquetas. Se mueven suave
  // hacia la última posición y se van si dejan de verse.
  objs(list) {
    list = list.map(o => ({ ...o, x: o.x + 1.85 }));   // el mundo está en metros con la Voyager en x = 1,85
    const now = performance.now(), free = (this.cobj = this.cobj || []).slice();
    for (const o of list) {
      let best = null, bd = 1e9;
      // se empareja por la posición que da la cámara (no la ya colocada en su carril)
      for (const m of free) if (m.userData.k === o.k) { const U = m.userData;
        // dónde debería estar ahora según su velocidad (los de frente se acercan mucho entre imagen e imagen)
        const dp = U.vs == null ? -U.tz : U.d0 + (U.vs - this.v) * (now - U.t0) / 1000;
        const d = Math.hypot((U.rx ?? U.tx) - o.x, (dp - o.d) * (U.vs == null ? 0.5 : 1)); if (d < bd) { bd = d; best = m; } }
      // v48: si no encaja con uno que ya estaba (a menos de 4 m de donde debería), es otro: así no salta de sitio
      if (!best || bd > 4) { best = visto(o.k); best.position.set(o.x, 0, -o.d); Object.assign(best.userData, { k: o.k, d0: o.d, t0: now, vs: null }); this.s.add(best); this.cobj.push(best); }
      else free.splice(free.indexOf(best), 1);
      const u = best.userData;
      // Su velocidad = la tuya + lo que cambia la distancia. Parado (aparcado), en tu sentido o de frente.
      const dt = (now - u.t0) / 1000;
      if (dt > 0.6) { const vObj = this.v + (o.d - u.d0) / dt; u.vs = u.vs == null ? vObj : u.vs * 0.5 + vObj * 0.5; u.d0 = o.d; u.t0 = now; }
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
      if (/^(coche|camion|bici)$/.test(o.k)) best.rotation.y = u.vs != null && u.vs < -2.5 ? Math.PI : 0;
    }
    // v44: qué se dibuja. Nada aparcado (la cámara no los distingue bien de los parados); solo lo visto 3 veces
    // seguidas; como mucho 3 vehículos (los más cercanos que van delante o vienen de frente) y 2 personas.
    if (this.E.gira || this.E.giro) { this.cobj.forEach(m => { m.visible = false; m.userData.shown = false; }); return; }   // en la rotonda, o girando en la ciudad, no se sabe bien dónde van
    const slow = Math.abs(this.v) < 2.2, veh = [], per = [];
    // v48 (Jesús 5/12): sin fantasmas. Aparece solo tras verlo 6 veces seguidas en su sitio (unos 2 s) con mucha
    // seguridad; una vez a la vista no parpadea si la cámara lo pierde un momento (1,5 s), y entra y sale con fundido.
    for (const m of this.cobj) { const u = m.userData, keep = u.shown && now - u.t < 1500; m.visible = false;
      if (!keep && (now - u.t > 400 || (u.seen || 0) < 6)) { u.shown = false; continue; }
      if (u.k === 'persona') { per.push(m); continue; }
      const parked = !slow && u.vs != null && Math.abs(u.vs) < 2;
      if (parked) continue;
      if (slow && Math.abs((u.rx ?? 9) - 1.85) > 2.2) continue;          // parado: solo el que tienes justo delante
      veh.push(m); }
    const pick = (arr, n) => arr.sort((a, b) => (b.userData.shown - a.userData.shown) || (b.userData.tz - a.userData.tz)).slice(0, n)
      .forEach(m => { const u = m.userData; if (!u.shown) { u.shown = true; u.showT = now; } m.visible = true; });
    pick(veh, 3); pick(per, 2);
    for (const m of this.cobj) if (!m.visible) m.userData.shown = false;
    this.camLiveT = now;
  }
  // En qué sitio de la calzada va: nunca en la mediana ni fuera de la calle. De frente, en el carril contrario; en tu
  // sentido, en tu carril si está casi delante; las personas, en la acera.
  placeX(o, u) {
    const { L, R, C, mia, suya } = this.calzada(), cerca = (x, a) => a.reduce((p, c) => Math.abs(c - x) < Math.abs(p - x) ? c : p, a[0]);
    if (o.k === 'persona') return o.x < (L + R) / 2 ? Math.min(o.x, L - 0.8) : Math.max(o.x, R + 0.8);
    if (u.vs != null && u.vs < -2.5) return suya.length ? cerca(o.x, suya) : Math.max(L + 1.1, Math.min(C - 1.2, o.x));   // se acerca más deprisa de lo que tú avanzas
    return Math.abs(o.x - 1.85) < 1.6 ? 1.85 : cerca(o.x, mia);
  }
  start() {
    if (this.running) return; this.running = true; this.t0 = performance.now();
    const loop = now => {
      if (!this.visible || document.hidden) { this.running = false; return; }
      requestAnimationFrame(loop); const ms = now - this.t0; if (ms < 1000 / FPS - 4) return;
      const dt = Math.min(0.1, ms / 1000); this.t0 = now;
      // un fallo suelto no puede dejar la imagen congelada: se apunta y se sigue
      try { this.tick(dt, now / 1000); } catch (e) { if (!this.fallo) console.error('3D', e); this.fallo = (this.fallo || 0) + 1; if (this.esc === 'ciudad' && this.fallo > 5) this.sinCiudad(); try { this.step(dt, now / 1000); } catch {} }
      // si el aparato no llega, baja un poco la nitidez en vez de ir a tirones
      this.nf++; this.tf += ms; if (this.nf === 60) { this.lentas = this.esc === 'ciudad' && this.pr === 1 && this.tf / this.nf > 75 ? (this.lentas || 0) + 1 : 0; if (this.lentas >= 3) { this.lentas = 0; if (!(this.barrio && this.barrio.ligero())) this.sinCiudad(); } if (this.tf / this.nf > 1000 / FPS + 9 && this.pr > 1) { this.pr = Math.max(1, this.pr - 0.25); this.r.setPixelRatio(this.pr); this.resize(); } this.nf = this.tf = 0; }
    };
    requestAnimationFrame(loop);
  }
  tick(dt, t) {
    // Velocidad suave; si el GPS se calla más de 6 s, se va parando
    const silent = Date.now() - lastGpsT, atras = reverseOn() || !!window.__revTest;
    const goal = Ap.on ? 0 : silent < 6000 ? target : Road.lost && silent < 180000 ? tunnelSpeed() : 0;   // en túnel: sigue a la última velocidad
    this.kmh = Ap.on ? 0 : this.kmh + (goal - this.kmh) * Math.min(1, dt * 1.5); this.v = this.kmh / 3.6 * (atras ? -1 : 1);
    // La carretera se curva lo que gira el coche (giroscopio o, si no, rumbo del GPS)
    const T = window.VoyagerTurn, gr = T && T.turnRate ? T.turnRate() : null, w = gr != null ? gr : Date.now() - Giro.t < 2500 ? Giro.v : 0;
    this.curva = this.v > 2.5 ? w * Math.PI / 180 / this.v : 0;
    if (this.ruta && !Ap.on) this.ruta.anda(dt, this.v, gr);
    const lm = T ? T.lamps() : { left: 0, right: 0 };
    if (this.apagado) this.luces(dt, { izq: 0, der: 0 }, 0);
    else this.luces(dt, { freno: brakeOn() || window.__brakeTest, atras, izq: lm.left, der: lm.right }, window.__wiperTest || (window.VoyagerExtras ? window.VoyagerExtras.wipers() : 0));
    // Lo que ve la cámara: hacia su sitio, y entra y sale con fundido
    if (this.cobj && this.cobj.length) { const nw = performance.now(), k = Math.min(1, dt * 4);
      this.cobj = this.cobj.filter(o => { const u = o.userData, age = nw - u.t;
        if (age > 2200) { this.s.remove(o); try { quita(o); } catch {} return false; }
        o.position.x += (u.tx - o.position.x) * k * 0.4; o.position.z += (u.tz - o.position.z) * k * 0.6; const y0 = this.piso(o.position.x, o.position.z), px = o.position.x, pz = o.position.z; o.position.y = y0; o.rotation.x = u.k === 'persona' || !this.tr ? 0 : Math.atan((this.piso(px, pz - 1.5) - this.piso(px, pz + 1.5)) / 3);
        const op = Math.min(u.showT ? (nw - u.showT) / 400 : 1, age > 1500 ? 1 - (age - 1500) / 700 : 1); if (op !== u.op) { u.op = op; funde(o, op); }
        return true; }); }
    // Relámpagos
    if (this.tiempo === 'tormenta') {
      if (this.flash <= 0 && Math.random() < dt / 7 && !this.E.dentro) this.flash = 0.35;
      if (this.flash > 0) this.flash -= dt;
      const on = this.flash > 0.2 || (this.flash > 0.04 && this.flash < 0.12);
      if (on !== this.flashOn) { this.flashOn = on; this.r.domElement.style.filter = on ? 'brightness(2.2)' : ''; }
    } else if (this.flashOn) { this.flashOn = false; this.r.domElement.style.filter = ''; }
    // Vuelve sola a la vista de siempre si no la tocas en un rato
    if (Date.now() - this.lastUser > 7000) { const k = Math.exp(-dt * 1.4); this.orb.a *= k; this.orb.e *= k; this.zoom = 1 + (this.zoom - 1) * k; if (Math.abs(this.orb.a) + Math.abs(this.orb.e) < 0.002) this.orb.a = this.orb.e = 0; }
    this.step(dt, t);
  }
}
// Día, tarde (sol bajo) o noche, con la altura real del sol donde estás
function horaAhora() {
  const S = window.VoyagerSun, p = lastPos || (wx && { lat: wx.lat, lon: wx.lon });
  if (S && S.sunAlt && p) { const a = S.sunAlt(p.lat, p.lon, Date.now()); return a < -4 ? 'noche' : a < 13 ? 'tarde' : 'dia'; }
  const w = wxInfo(); if (w) return w.night ? 'noche' : 'dia'; const h = new Date().getHours(); return h < 8 || h > 20 ? 'noche' : 'dia';
}
setInterval(() => views.forEach(v => { if (horaAhora() !== v.hora) v.applyWeather(wxInfo()); }), 30000);
// El coche solo, para repetir un viaje en 3D (replay.js)
const loadCar = async () => { const v = views[0]; if (!v) throw new Error('sin escena'); await v.loaded; const scene = new THREE.Group(); [v.bodyG, ...v.car.children.filter(o => o.isGroup && o !== v.bodyG)].forEach(o => scene.add(o.clone(true))); return { scene }; };

function mount(id) {
  const el = document.getElementById(id);
  if (!el || el.dataset.ready) return;
  el.dataset.ready = '1';
  // Crea la escena solo cuando se ve por primera vez (ahorra batería y datos)
  const io = new IntersectionObserver(es => {
    if (!es[0].isIntersecting) return;
    io.disconnect();
    try { views.push(new Vista(el)); } catch (e) { console.log(e); el.innerHTML = '<p class="hint">Este aparato no puede mostrar 3D.</p>'; }
    askPosition();
  });
  io.observe(el);
}
mount('d3d');
showWeather();
askPosition();
setInterval(() => updateWeather(lastPos), 5 * 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { updateWeather(lastPos); views.forEach(v => v.visible && v.start()); } });
new MutationObserver(() => views.forEach(v => v.visible && v.start())).observe(document.body, { attributes: true, attributeFilter: ['class'] });
window.Car3D = { aparcada: () => Ap.on, loadCar, camHint, camRoad, camObjects, setting: () => Road.env && Road.env.setting, startMotion, motion: () => ({ asked: Brake.motionAsked, ok: !!Brake.motionOk }), views, weather: () => wxInfo(), brakeOn, reverseOn, setRoad, spawnFeatures, road: () => Road.kind, scene: () => ({ ...Sitio }), _motion: onMotion, debug: () => ({ asked: Brake.motionAsked, fwdN: Brake.fwdN, fwd: Brake.fwd, ms: Brake.ms, rev: { ...Rev } }) };
