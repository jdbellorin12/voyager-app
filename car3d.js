// Voyager en 3D (escaneo propio), carretera que se mueve con la velocidad del GPS y tiempo de la zona.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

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
let target = 0, lastGpsT = 0;
window.addEventListener('voyager-gps', e => {
  const g = e.detail; if (!g) return;
  lastPos = { lat: g.lat, lon: g.lon };
  target = g.speed != null ? g.speed : 0; lastGpsT = Date.now();
  updateWeather(lastPos);
});

// ---------------------------------------------------------------- Escena
const loader = new GLTFLoader();
let carPromise = null;
const loadCar = () => carPromise || (carPromise = loader.loadAsync('models/voyager.glb?v=2').then(g => { prepareCar(g.scene); return g; }));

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
    const key = k => Math.round(pos[k * 3] / 0.06) + ',' + Math.round(pos[k * 3 + 1] / 0.06) + ',' + Math.round(pos[k * 3 + 2] / 0.06);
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

// Parte de arriba: dónde van los pilares y los cristales, medidos en tus fotos de perfil (metros a lo largo del coche)
const UP = { aBelt: -1.15, aRoof: -0.78, b: [-0.28, -0.19], c: [0.68, 0.75], d: 1.56, uSide: 0.133, uRoof: 0.36 };
const zToY = (z, H) => (z + 2.6) / 4.9 * H;
// Dos dibujos: el color y el "acabado" (verde = rugosidad, azul = metal), para que el cristal brille y la chapa no tanto
function upperTextures() {
  const W = 256, H = 1024;
  const col = document.createElement('canvas'), fin = document.createElement('canvas');
  col.width = fin.width = W; col.height = fin.height = H;
  const c = col.getContext('2d'), f = fin.getContext('2d');
  const GLASS = '#4a525c', PAINT = '#111316', gF = 'rgb(0,8,250)', pF = 'rgb(0,95,40)';
  const fill = (x0, y0, x1, y1, color, fc) => { c.fillStyle = color; c.fillRect(x0, y0, x1 - x0, y1 - y0); f.fillStyle = fc; f.fillRect(x0, y0, x1 - x0, y1 - y0); };
  // Todo chapa negra de base (techo y marcos)
  fill(0, 0, W, H, PAINT, pF);
  const yA = u => { const t = Math.min(u, UP.uRoof) / UP.uRoof; return zToY(UP.aBelt + (UP.aRoof - UP.aBelt) * t, H); };
  for (let x = 0; x < W; x++) {
    const u = Math.min(x / W, 1 - x / W);            // los dos lados son iguales
    const ya = yA(u);
    // Parabrisas: todo lo que queda por delante del pilar A
    fill(x, 0, x + 1, ya - 6, GLASS, gF);
    // Ventanillas laterales: entre la cintura y el marco de arriba
    if (u < UP.uSide) {
      fill(x, ya + 8, x + 1, zToY(UP.b[0], H), GLASS, gF);
      fill(x, zToY(UP.b[1], H), x + 1, zToY(UP.c[0], H), GLASS, gF);
      fill(x, zToY(UP.c[1], H), x + 1, zToY(UP.d, H), GLASS, gF);
    }
  }
  // Estrías del techo (cuatro, como en las fotos)
  for (const u of [0.43, 0.47, 0.53, 0.57]) { c.fillStyle = '#08090b'; c.fillRect(u * W - 1.5, zToY(-0.6, H), 3, zToY(1.75, H) - zToY(-0.6, H));
    c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(u * W + 1.5, zToY(-0.6, H), 1, zToY(1.75, H) - zToY(-0.6, H)); }
  const t1 = new THREE.CanvasTexture(col), t2 = new THREE.CanvasTexture(fin);
  t1.colorSpace = THREE.SRGBColorSpace; t1.anisotropy = t2.anisotropy = 4;
  return [t1, t2];
}

// Faros y pilotos medidos en el escaneo (metros; el morro mira hacia -Z)
const HEAD = [[-0.58, 0.65, -2.33], [0.58, 0.65, -2.33]];
const TAIL = [[-0.8, 0.88, 1.98], [0.8, 0.88, 1.98]];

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

// Parte de arriba (cristales y techo): el escaneo la dejó rota, así que se rehace siguiendo la silueta real del coche
function buildCap(car) {
  const DZ = 0.05, Z0 = -2.6, NZ = 98, YB = 0.98;
  const top = Array.from({ length: NZ }, () => []), belt = Array.from({ length: NZ }, () => []);
  const v = new THREE.Vector3();
  car.traverse(o => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position;
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k);
      const j = Math.floor((v.z - Z0) / DZ); if (j < 0 || j >= NZ) continue;
      if (v.y > 1.05 && Math.abs(v.x) < 0.95) top[j].push(v.y);
      if (v.y > 0.93 && v.y < 1.05) belt[j].push(Math.abs(v.x));
    }
  });
  const pct = (a, q) => { if (a.length < 8) return null; a.sort((x, y) => x - y); return a[Math.floor((a.length - 1) * q)]; };
  let H = top.map(a => pct(a, 0.97)), W = belt.map(a => pct(a, 0.9));
  // Suavizado a lo largo del coche
  const smooth = (arr, r) => arr.map((x, j) => { if (x == null) return null; let s = 0, n = 0;
    for (let k = -r; k <= r; k++) { const y = arr[j + k]; if (y != null) { s += y; n++; } } return s / n; });
  W = smooth(smooth(W, 4), 4);
  // Techo recto como el de verdad (altura medida en el escaneo) y parabrisas inclinado como en las fotos
  const mid = []; H.forEach((h, j) => { const z = Z0 + (j + 0.5) * DZ; if (h != null && z > 0 && z < 1.5) mid.push(h); });
  const roofH = Math.min(1.68, pct(mid, 0.7) || 1.62), zBase = -1.5, zTop = UP.aRoof + 0.05;
  H = H.map((h, j) => { if (h == null) return null; const z = Z0 + (j + 0.5) * DZ;
    if (z >= zTop) return roofH - 0.012 - Math.max(0, (z - 1.45) / 0.37) ** 2 * 0.09;
    if (z <= zBase) return null;
    const t = (z - zBase) / (zTop - zBase); return YB + (roofH - YB) * Math.sin(t * Math.PI / 2) ** 0.8 - 0.012; });
  const rows = [];
  // Hasta donde empieza el portón: la luna trasera del escaneo está bien y se queda
  for (let j = 0; j < NZ; j++) if (H[j] != null && W[j] != null && H[j] > YB + 0.12 && Z0 + (j + 0.5) * DZ < 1.82) rows.push(j);
  // Perfil de cada sección: del borde del cristal (cintura) al techo, con las esquinas redondeadas
  const prof = (w, h) => {
    const wt = w * 0.86, r = 0.12, pts = [];
    pts.push([-w, YB], [-(w * 0.93), YB + (h - YB) * 0.5], [-wt, h - r]);
    for (let k = 1; k <= 3; k++) { const t = k / 4 * Math.PI / 2; pts.push([-wt + r - r * Math.cos(t), h - r + r * Math.sin(t)]); }
    pts.push([-wt + r, h], [-wt * 0.35, h + 0.015], [wt * 0.35, h + 0.015], [wt - r, h]);
    for (let k = 3; k >= 1; k--) { const t = k / 4 * Math.PI / 2; pts.push([wt - r + r * Math.cos(t), h - r + r * Math.sin(t)]); }
    pts.push([wt, h - r], [w * 0.93, YB + (h - YB) * 0.5], [w, YB]);
    return pts;
  };
  const P = prof(1, 2).length;
  const glass = { pos: [], uv: [], idx: [] };
  rows.forEach((j, r) => {
    const z = Z0 + (j + 0.5) * DZ, w = W[j] + 0.012, h = H[j] + 0.012, pts = prof(w, h);
    pts.forEach(([x, y], k) => {
      glass.pos.push(x, y, z); glass.uv.push(k / (P - 1), 1 - (z + 2.6) / 4.9);
    });
    if (r === 0 || rows[r - 1] !== j - 1) return;
    const a0 = (r - 1) * P, b0 = r * P;
    for (let k = 0; k < P - 1; k++) {
      const quad = [a0 + k, b0 + k, a0 + k + 1, a0 + k + 1, b0 + k, b0 + k + 1];
      glass.idx.push(...quad);
    }
  });
  const mk = (d, uv) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3));
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv, 2)); g.setIndex(d.idx); g.computeVertexNormals(); return g; };
  // Barras del techo
  const rails = [[], []];
  rows.forEach(j => { const z = Z0 + (j + 0.5) * DZ; if (z < -0.3 || z > 1.5) return;
    const x = (W[j] + 0.012) * 0.86 - 0.07, y = H[j] + 0.03;
    rails[0].push(new THREE.Vector3(-x, y, z)); rails[1].push(new THREE.Vector3(x, y, z)); });
  // Gomas de la cintura (tapan la unión con la chapa)
  const belts = [[], []];
  rows.forEach(j => { const z = Z0 + (j + 0.5) * DZ, x = W[j] + 0.012;
    belts[0].push(new THREE.Vector3(-x, YB + 0.005, z)); belts[1].push(new THREE.Vector3(x, YB + 0.005, z)); });
  // Cierre trasero (luna de atrás), por detrás queda la luna real del escaneo
  const last = rows.length - 1, base = last * P, cz = glass.pos.length / 3;
  let cx = 0, cy = 0; for (let k = 0; k < P; k++) { cx += glass.pos[(base + k) * 3]; cy += glass.pos[(base + k) * 3 + 1]; }
  glass.pos.push(cx / P, cy / P, glass.pos[base * 3 + 2]); glass.uv.push(0.5, 1 - (glass.pos[base * 3 + 2] + 2.6) / 4.9);
  for (let k = 0; k < P - 1; k++) glass.idx.push(base + k, cz, base + k + 1);
  const zFront = Z0 + (rows[0] + 0.5) * DZ, zBack = Z0 + (rows[last] + 0.5) * DZ;
  return { upper: mk(glass, true), rails, belts, zFront, zBack, yb: YB };
}

class View {
  constructor(el, mode) {
    this.el = el; this.mode = mode; this.visible = false; this.speed = 0; this.lastUser = 0; this.flash = 0;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(r.domElement);
    const s = this.scene = new THREE.Scene();
    this.pmrem = new THREE.PMREMGenerator(r);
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
      this.roadTex = roadTexture(); this.roadTex.repeat.set(1, ROAD_LEN / TILE);
      const road = this.road = new THREE.Mesh(new THREE.PlaneGeometry(7.4, ROAD_LEN), new THREE.MeshBasicMaterial({ map: this.roadTex }));
      road.rotation.x = -Math.PI / 2; road.position.set(-1.75, 0, -ROAD_LEN / 2 + 20); s.add(road);
      // Balizas a los lados para notar la velocidad
      this.posts = [];
      const pg = new THREE.BoxGeometry(0.12, 1, 0.12), pm = new THREE.MeshBasicMaterial({ color: 0xe9ecef });
      const rg = new THREE.BoxGeometry(0.13, 0.12, 0.13), rm = new THREE.MeshBasicMaterial({ color: 0xff7a1a });
      for (let i = 0; i < 16; i++) for (const x of [-6, 2.5]) {
        const p = new THREE.Group(); const a = new THREE.Mesh(pg, pm); a.position.y = 0.5; p.add(a);
        const b = new THREE.Mesh(rg, rm); b.position.y = 0.85; p.add(b);
        p.position.set(x, 0, 20 - i * 15); s.add(p); this.posts.push(p);
      }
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
      if (!g.userData.cap) g.userData.cap = buildCap(car);
      const cp = g.userData.cap;
      this.cut = { value: new THREE.Vector4(cp.yb + 0.05, cp.zFront + 0.15, cp.zBack - 0.04, 0.97) };
      this.carMats = [];
      car.traverse(o => {
        if (!o.isMesh) return;
        // La textura del escaneo ya trae su luz: se usa casi tal cual y encima se añaden reflejos suaves del cielo
        const m = new THREE.MeshStandardMaterial({ map: o.material.map, emissiveMap: o.material.map, emissive: 0xffffff, emissiveIntensity: 0.75,
          color: 0x777777, side: THREE.DoubleSide, roughness: 0.38, metalness: 0, envMapIntensity: 0.8 });
        // El escaneo tiene huecos en cristales y techo: lo que se ve por dentro, muy oscuro (como cristal tintado)
        m.onBeforeCompile = sh => {
          sh.uniforms.uCut = this.cut;
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
          // Lo de arriba del escaneo (cristales y techo rotos) no se dibuja: lo sustituye la carrocería nueva
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;\nuniform vec4 uCut;')
            .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (vP.y > uCut.x && vP.z > uCut.y && vP.z < uCut.z && abs(vP.x) < uCut.w) discard;')
            .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n if (!gl_FrontFacing) gl_FragColor.rgb *= 0.12;');
        };
        o.material = m; this.carMats.push(m);
      });
      this.scene.add(car);
      // Techo y cristales que el escaneo no recogió: se rellenan con una tapa oscura que sigue la forma del coche
      if (!g.userData.cap) g.userData.cap = buildCap(car);
      const cap = g.userData.cap;
      const [tc, tf] = this.upperTex || (this.upperTex = upperTextures());
      const upMat = new THREE.MeshStandardMaterial({ map: tc, roughnessMap: tf, metalnessMap: tf, roughness: 1, metalness: 1, side: THREE.DoubleSide });
      this.scene.add(new THREE.Mesh(cap.upper, upMat)); this.carMats.push(upMat);
      const railMat = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.35, metalness: 0.3 });
      cap.rails.forEach(pts => { if (pts.length > 3) this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.02, 8), railMat)); });
      const rubber = new THREE.MeshStandardMaterial({ color: 0x08090a, roughness: 0.7 });
      cap.belts.forEach(pts => { if (pts.length > 3) this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.016, 6), rubber)); });
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 3.6), new THREE.MeshBasicMaterial({ color: 0x08090b }));
      floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.45, 0.15); this.scene.add(floor);
      this.applyWeather(wxInfo());
      this.el.classList.add('loaded');
    } catch (e) {
      this.el.insertAdjacentHTML('beforeend', '<p class="hint" style="position:absolute;inset:auto 0 8px;text-align:center">No se pudo cargar el coche en 3D.</p>');
    }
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
    this.ground.material.color.set(kind === 'nieve' ? (night ? '#3b4250' : SKY.nieve[2]) : grass);
    if (this.road) this.road.material.color.set(night ? 0x666a72 : kind === 'lluvia' || kind === 'tormenta' ? 0x9aa0a8 : 0xffffff);
    const tint = night ? 0.35 : kind === 'sol' ? 1.1 : kind === 'nubes' ? 1 : kind === 'niebla' ? 0.85 : 0.82;
    (this.carMats || []).forEach(m => { m.envMapIntensity = 0.8 * tint; if (m.emissiveMap) m.emissiveIntensity = 0.75 * tint; });   // la luz del entorno cambia con el tiempo
    // Faros y pilotos siempre encendidos; el haz en el suelo se nota más cuando hay poca luz
    const dim = night || kind === 'niebla' || kind === 'lluvia' || kind === 'nieve' || kind === 'tormenta';
    this.beam.visible = this.mode === 'drive';
    this.beam.material.opacity = dim ? 1 : 0.35;
    this.rain.visible = kind === 'lluvia' || kind === 'tormenta';
    this.snow.visible = kind === 'nieve';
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
    const goal = Date.now() - lastGpsT < 6000 ? target : 0;
    this.speed += (goal - this.speed) * Math.min(1, dt * 1.5);
    const ms = this.mode === 'drive' ? this.speed / 3.6 : 0;
    if (this.roadTex) {
      this.roadTex.offset.y = (this.roadTex.offset.y + ms * dt / TILE) % 1;
      this.posts.forEach(p => { p.position.z += ms * dt; if (p.position.z > 25) p.position.z -= 16 * 15; });
    }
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
      if (this.flash <= 0 && Math.random() < dt / 7) this.flash = 0.35;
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
window.Car3D = { views, weather: () => wxInfo() };
