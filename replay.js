// Repetir un viaje en 3D (v53, fase 4). La Voyager vuelve a hacer el recorrido sobre una carretera dibujada con
// tus puntos GPS, con la velocidad, las rpm, la marcha y los intermitentes de aquel momento, y lo que vio la cámara
// (pegatinas del álbum y fotos) en su sitio. Desde aquí se abre el mismo momento en el vídeo de la dashcam.
// Todo sale de lo guardado en este aparato (o en tu copia privada).
import * as THREE from 'three';

const NOW = () => Date.now();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let cur = null;

async function loadPts(id) {
  const d = window.VoyagerDB.db(), e = (d.diary || []).find(x => x.id === id), full = (d.trips || []).find(x => x.id === id);
  const start = (e || full || {}).start || +id.slice(1);
  const rec = window.VoyagerVlog ? await window.VoyagerVlog.load(id) : null;
  if (rec && rec.pts && rec.pts.filter(p => p[1] != null).length > 5) return { start, fine: true, P: rec.pts.filter(p => p[1] != null) };
  if (full && full.pts && full.pts.length > 5)
    return { start, fine: false, P: full.pts.filter(p => p[0] != null).map(p => [(p[2] - start) / 1000, p[0], p[1], p[3], p[4], p[5], null, 0]) };
  if (e && e.line && e.line.length > 1) {   // solo el trazo (40 puntos): se reparte el tiempo del viaje
    const T = (e.mins || 1) * 60, n = e.line.length;
    return { start, fine: false, rough: true, P: e.line.map((p, i) => [T * i / (n - 1), p[0], p[1], null, null, null, null, 0]) };
  }
  return null;
}

function skyFor(el) {   // color del cielo según la altura del sol
  if (el > 10) return [0x9cc4e8, 0x6f8a55];
  if (el > 2) return [0xf0b27a, 0x5d6a48];
  if (el > -4) return [0xc26a5a, 0x3b4236];
  return [0x0d1424, 0x15191c];
}
function emojiSprite(e) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill();
  const map = new THREE.CanvasTexture(c), im = new Image();
  im.onload = () => { g.drawImage(im, 28, 28, 72, 72); map.needsUpdate = true; }; im.src = window.VoyagerIconos.url(e);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false }));
  s.scale.set(4, 4, 1); return s;
}

export async function play(id) {
  close();
  const data = await loadPts(id);
  if (!data) { alert('De este viaje no hay recorrido guardado para repetirlo.'); return; }
  const { P, start } = data, lat0 = P[0][1], lon0 = P[0][2], kx = Math.cos(lat0 * Math.PI / 180) * 111320, kz = 110540;
  const X = p => [(p[2] - lon0) * kx, -(p[1] - lat0) * kz];
  const XY = P.map(X), T = P.map(p => p[0]), dur = T[T.length - 1] - T[0];

  const box = document.createElement('div'); box.className = 'replay';
  box.innerHTML = `<div class="rp-3d"></div>
    <div class="rp-top"><button class="rp-x" aria-label="Cerrar">✕</button><div><b>${new Date(start).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</b><span class="rp-clock"></span></div></div>
    <div class="rp-hud"><div class="rp-sp"><span class="rp-v">—</span><small>km/h</small></div><div class="rp-more"><span class="rp-rpm"></span><span class="rp-gear"></span></div>
      <div class="rp-turn"><i class="l">◀</i><i class="b">●</i><i class="r">▶</i></div></div>
    <div class="rp-bar"><input type="range" class="rp-seek" min="0" max="${Math.round(dur)}" value="0" step="1">
      <div class="row"><button class="rp-play">⏸</button><button class="rp-fast">×10</button><button class="rp-view">🎥 Detrás</button><a class="button rp-cam" href="#">🎬 Dashcam aquí</a></div>
      ${data.rough ? '<p class="tiny">Este viaje solo tiene el trazo, sin velocidad segundo a segundo.</p>' : ''}</div>`;
  document.body.appendChild(box); document.body.classList.add('replaying');
  const el = box.querySelector('.rp-3d');

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(55, 1, 0.5, 4000);
  const elev = window.VoyagerMem ? window.VoyagerMem.sunElev(lat0, lon0, start) : 30, [skyC, groundC] = skyFor(elev);
  scene.background = new THREE.Color(skyC); scene.fog = new THREE.Fog(skyC, 150, 1200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x444433, elev > -4 ? 1.6 : 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, elev > -4 ? 1.4 : 0.3); sun.position.set(80, 120, 40); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(20000, 20000), new THREE.MeshLambertMaterial({ color: groundC }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; scene.add(ground);

  // Carretera: una cinta por los puntos (uno cada 4 m como poco) con la raya del centro
  const R = [XY[0]]; for (const q of XY) { const l = R[R.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) >= 4) R.push(q); }
  const ribbon = (w, y, color, opacity = 1) => {
    const pos = [], idx = [];
    R.forEach((q, i) => { const a = R[Math.max(0, i - 1)], b = R[Math.min(R.length - 1, i + 1)]; let dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      pos.push(q[0] - dz * w / 2, y, q[1] + dx * w / 2, q[0] + dz * w / 2, y, q[1] - dx * w / 2);
      if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, transparent: opacity < 1, opacity })); scene.add(m); return m;
  };
  ribbon(7.5, 0, 0x3a3e45); ribbon(0.18, 0.02, 0xe8ebef, 0.85);

  // Lo que vio la cámara en este viaje, en su sitio
  const d = window.VoyagerDB.db(), K = window.VoyagerCol ? window.VoyagerCol.KINDS : {};
  (d.album || []).filter(x => 't' + x.trip === id && x.lat != null && K[x.k]).forEach(x => { const s = emojiSprite(K[x.k].e), [a, b] = X([0, x.lat, x.lon]); s.position.set(a + 6, 3, b); scene.add(s); });
  try { (await window.VoyagerFotos.list()).filter(f => 't' + f.trip === id && f.kind !== 'curio' && f.lat != null).forEach(f => { const s = emojiSprite(f.kind === 'atardecer' ? '🌅' : '🌄'), [a, b] = X([0, f.lat, f.lon]); s.position.set(a - 6, 3, b); scene.add(s); }); } catch {}

  // La Voyager (el mismo escaneo del salpicadero); si no carga, una caja
  const car = new THREE.Group(); scene.add(car);
  const fallback = new THREE.Mesh(new THREE.BoxGeometry(1.95, 1.75, 5.1), new THREE.MeshLambertMaterial({ color: 0x8a8f96 })); fallback.position.y = 0.9; car.add(fallback);
  if (window.Car3D && window.Car3D.loadCar) window.Car3D.loadCar().then(g => { if (!cur) return; car.remove(fallback); car.add(g.scene.clone(true)); }).catch(() => {});
  const glow = (x, color) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color })); m.position.set(x, 0.8, 1.95); m.visible = false; car.add(m); return m; };
  const brakeL = [glow(-0.77, 0xff2a2a), glow(0.77, 0xff2a2a)], blinkL = glow(-0.95, 0xffa000), blinkR = glow(0.95, 0xffa000);

  const st = cur = { box, renderer, t: T[0], speed: 10, playing: true, view: 0, last: performance.now(), raf: 0, heading: 0, i: 0 };
  const resize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(resize); ro.observe(el); resize(); st.ro = ro;

  function at(t) {
    let i = st.i; while (i < T.length - 2 && T[i + 1] < t) i++; while (i > 0 && T[i] > t) i--; st.i = i;
    const j = Math.min(T.length - 1, i + 1), f = T[j] > T[i] ? Math.max(0, Math.min(1, (t - T[i]) / (T[j] - T[i]))) : 0;
    const a = XY[i], b = XY[j], p = P[Math.abs(t - T[i]) < Math.abs(t - T[j]) ? i : j];
    // rumbo: hacia donde va unos metros más adelante
    let k = j; while (k < XY.length - 1 && Math.hypot(XY[k][0] - a[0], XY[k][1] - a[1]) < 6) k++;
    const hd = Math.hypot(XY[k][0] - a[0], XY[k][1] - a[1]) > 1 ? Math.atan2(XY[k][0] - a[0], XY[k][1] - a[1]) : null;
    return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, hd, v: p[3] ?? p[4], rpm: p[5], gear: p[6], fl: p[7] || 0 };
  }
  const $ = s => box.querySelector(s), seek = $('.rp-seek');
  function frame(now) {
    if (cur !== st) return;
    const dt = Math.min(0.1, (now - st.last) / 1000); st.last = now;
    if (st.playing) { st.t += dt * st.speed; if (st.t >= T[T.length - 1]) { st.t = T[T.length - 1]; st.playing = false; $('.rp-play').textContent = '▶'; } }
    const s = at(st.t);
    if (s.hd != null) { let dh = s.hd - st.heading; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI; st.heading += dh * Math.min(1, dt * 3); }
    car.position.set(s.x, 0, s.z); car.rotation.y = st.heading + Math.PI;   // el morro del modelo mira hacia -Z
    const blink = Math.floor(now / 400) % 2 === 0;
    brakeL.forEach(m => { m.visible = !!(s.fl & 1); }); blinkL.visible = !!(s.fl & 10) && blink; blinkR.visible = !!(s.fl & 12) && blink;
    const fx = Math.sin(st.heading), fz = Math.cos(st.heading);
    if (st.view === 0) { cam.position.lerp(new THREE.Vector3(s.x - fx * 13, 5.5, s.z - fz * 13), Math.min(1, dt * 4)); cam.lookAt(s.x + fx * 8, 1.2, s.z + fz * 8); }
    else { cam.position.set(s.x, 160, s.z + 0.01); cam.lookAt(s.x, 0, s.z); }
    renderer.render(scene, cam);
    $('.rp-v').textContent = s.v != null ? Math.round(s.v) : '—';
    $('.rp-rpm').textContent = s.rpm != null ? Math.round(s.rpm / 10) * 10 + ' rpm' : '';
    $('.rp-gear').textContent = s.gear ? s.gear + 'ª' : '';
    $('.rp-clock').textContent = ' · ' + new Date(start + st.t * 1000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    $('.rp-turn .l').classList.toggle('on', !!(s.fl & 10) && blink); $('.rp-turn .r').classList.toggle('on', !!(s.fl & 12) && blink); $('.rp-turn .b').classList.toggle('on', !!(s.fl & 1));
    if (document.activeElement !== seek) seek.value = Math.round(st.t - T[0]);
    st.raf = requestAnimationFrame(frame);
  }
  const SPEEDS = [1, 10, 30, 60];
  $('.rp-x').onclick = close;
  $('.rp-play').onclick = e => { if (!st.playing && st.t >= T[T.length - 1]) st.t = T[0]; st.playing = !st.playing; e.target.textContent = st.playing ? '⏸' : '▶'; };
  $('.rp-fast').onclick = e => { st.speed = SPEEDS[(SPEEDS.indexOf(st.speed) + 1) % SPEEDS.length]; e.target.textContent = '×' + st.speed; };
  $('.rp-view').onclick = e => { st.view = 1 - st.view; e.target.textContent = st.view ? '🛰 Desde arriba' : '🎥 Detrás'; };
  seek.oninput = () => { st.t = T[0] + +seek.value; st.i = 0; };
  $('.rp-cam').onclick = e => { e.preventDefault(); location.href = 'video.html?at=' + Math.round(start + st.t * 1000); };
  st.raf = requestAnimationFrame(frame);
}

export function close() {
  if (!cur) return;
  cancelAnimationFrame(cur.raf); try { cur.ro.disconnect(); } catch {}
  try { cur.renderer.dispose(); cur.renderer.forceContextLoss(); } catch {}
  cur.box.remove(); document.body.classList.remove('replaying'); cur = null;
}
