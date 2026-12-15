// Cámara del iPhone mirando a la carretera (fase 2, v38). Todo se analiza en el propio aparato:
// no se guarda ni se envía ninguna imagen, y no se leen matrículas ni caras.
// · Botón 📷 del salpicadero: apagada → encendida (oculta) → encendida con la imagen a la vista → apagada.
// · Ve coches, personas, bicis, motos, semáforos (y su color) y señales de stop con un modelo pequeño
//   (COCO-SSD, TensorFlow.js) unas 2-3 veces por segundo, y mide la luz y el contraste de la imagen.
// · Con eso: semáforos y peatones en el 3D y en los avisos; «manda la cámara» para el túnel, el garaje
//   y el parking (Jesús: si la cámara contradice al mapa, manda la cámara); y aviso de luces
//   (cruce, largas y antiniebla). Sin cámara, el aviso de luces usa la hora del sol y el tiempo.
(() => {
  const $ = s => document.querySelector(s);
  const NOW = () => Date.now();
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const TF = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js';
  const COCO = 'https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js';

  const Cam = { on: false, show: false, err: '', stream: null, video: null, model: null, loading: null, busy: false, lastT: 0,
    s: null,            // lo último que ha visto
    hist: [],           // últimos segundos (para decidir sin saltos)
  };
  const want = () => lsGet('voyager.cam', 0);   // 0 apagada · 1 oculta · 2 a la vista

  function loadScript(src) {
    return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.async = true; s.onload = ok; s.onerror = () => ko(new Error('No se pudo cargar ' + src)); document.head.appendChild(s); });
  }
  async function loadModel() {
    if (Cam.model) return Cam.model;
    if (!Cam.loading) Cam.loading = (async () => {
      if (!window.tf) await loadScript(TF);
      if (!window.cocoSsd) await loadScript(COCO);
      try { await window.tf.setBackend('webgl'); } catch {}
      Cam.model = await window.cocoSsd.load({ base: 'lite_mobilenet_v2' });
      return Cam.model;
    })().catch(e => { Cam.loading = null; throw e; });
    return Cam.loading;
  }

  // ---------------------------------------------------------------- Encender / apagar
  async function start() {
    if (Cam.on) return true;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nocam');
      Cam.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15, max: 30 } }, audio: false });
      const v = Cam.video = $('#camPrev');
      v.srcObject = Cam.stream; v.muted = true; v.setAttribute('playsinline', ''); await v.play().catch(() => {});
      Cam.on = true; Cam.err = '';
      camEv('on');
      loadModel().then(() => camEv('modelo')).catch(e => { Cam.err = 'Sin el reconocimiento (no se pudo descargar). Solo luz y contraste.'; camEv('sin modelo'); console.warn(e); });
      paint(); return true;
    } catch (e) {
      Cam.err = e && e.name === 'NotAllowedError' ? 'Sin permiso para la cámara' : 'Este navegador no deja usar la cámara (prueba en Safari)';
      Cam.on = false; camEv('error: ' + (e && e.name || e)); paint(); return false;
    }
  }
  function stop() {
    try { Cam.stream && Cam.stream.getTracks().forEach(t => t.stop()); } catch {}
    Cam.stream = null; Cam.on = false; Cam.s = null; Cam.hist = [];
    if (Cam.video) Cam.video.srcObject = null;
    if (window.Car3D && window.Car3D.camObjects) window.Car3D.camObjects([]);
    live(null); paint();
  }
  async function cycle() {
    const w = want(), next = (w + 1) % 3;
    lsSet('voyager.cam', next);
    if (next === 0) stop();
    else if (!Cam.on && !await start()) { lsSet('voyager.cam', 0); alert(Cam.err + '.\n\nLa cámara tiene que mirar a la carretera, con el iPhone sujeto y enchufado.'); }
    paint();
  }
  function paint() {
    const b = $('#dashCam'), box = $('#camBox'), w = want();
    if (b) { b.textContent = !Cam.on ? '📷' : w === 2 ? '📷 👁' : '📷 ✓'; b.classList.toggle('on', Cam.on); b.title = Cam.err || 'Cámara: apagada → oculta → a la vista'; }
    if (box) box.hidden = !(Cam.on && w === 2);
  }
  // v55: ya no se enciende sola al abrir ni con el primer toque (pedía permisos sin avisar): la enciende
  // INICIALIZAR o el botón 📷. Al salir del salpicadero se apaga; al volver se enciende si ya estaba dada.
  let camGranted = false;
  window.addEventListener('voyager-tab', e => { if (e.detail === 'conducir' && want() && !Cam.on && camGranted) start(); else if (e.detail !== 'conducir' && Cam.on) { camGranted = true; stop(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Cam.on && Cam.video && Cam.video.paused) Cam.video.play().catch(() => {}); });

  // ---------------------------------------------------------------- Mirar
  const cv = document.createElement('canvas'), g2 = cv.getContext('2d', { willReadFrequently: true });
  const small = document.createElement('canvas'), gs = small.getContext('2d', { willReadFrequently: true });
  small.width = 64; small.height = 48;
  // Luz y contraste de la imagen (para túnel, noche y niebla) y focos brillantes (coches de frente)
  function lightOf(v) {
    gs.drawImage(v, 0, 0, 64, 48);
    // v71 (15/12/2026): el iPhone va montado de forma que la mitad de abajo de la imagen es el salpicadero (oscuro):
    // la luz, el contraste, el campo y el cielo se miden solo en la parte de arriba (carretera y cielo).
    const d = gs.getImageData(0, 0, 64, 26).data; let s = 0, s2 = 0, hot = 0; const n = d.length / 4;
    let green = 0, sky = 0;
    for (let i = 0; i < d.length; i += 4) { const R = d[i], G = d[i + 1], B = d[i + 2], y = 0.299 * R + 0.587 * G + 0.114 * B; s += y; s2 += y * y; if (y > 235) hot++;
      if (G > R * 1.08 && G > B * 1.02 && G > 50) green++;                              // árboles, hierba, campo
      if (i < d.length / 2 && y > 140 && B >= R * 0.95 && Math.max(R, G, B) - Math.min(R, G, B) < 70) sky++; }   // cielo abierto arriba
    const m = s / n; return { luma: m, contrast: Math.sqrt(Math.max(0, s2 / n - m * m)), hot: hot / n, green: green / n, sky: sky / (n / 2) };
  }
  // Color del semáforo: cuenta píxeles rojos, ámbar y verdes encendidos dentro del recuadro
  function lightColor(v, b) {
    const [x, y, w, h] = b; if (w < 4 || h < 8) return null;
    cv.width = 16; cv.height = 32; g2.drawImage(v, x, y, w, h, 0, 0, 16, 32);
    const d = g2.getImageData(0, 0, 16, 32).data; let r = 0, a = 0, gr = 0;
    for (let i = 0; i < d.length; i += 4) {
      const R = d[i], G = d[i + 1], B = d[i + 2], mx = Math.max(R, G, B), mn = Math.min(R, G, B);
      if (mx < 150 || mx - mn < 60) continue;                 // solo luz encendida y con color
      if (R === mx && G < R * 0.55) r++; else if (R === mx && G >= R * 0.55 && B < G * 0.6) a++; else if (G === mx || (B === mx && G > R * 1.3)) gr++;
    }
    const best = Math.max(r, a, gr); if (best < 3) return null;
    return best === r ? 'rojo' : best === gr ? 'verde' : 'ámbar';
  }
  async function look() {
    const v = Cam.video; if (!Cam.on || !v || v.readyState < 2 || Cam.busy || document.hidden || $('#dash').hidden) return;
    const g = window.VoyagerApp && window.VoyagerApp.gps(), kmh = g && NOW() - g.t < 6000 && g.speed != null ? g.speed : 0;
    if (NOW() - Cam.lastT < (kmh > 3 ? 350 : 1000)) return;   // parado, menos a menudo (batería)
    Cam.busy = true; Cam.lastT = NOW();
    try {
      const W = v.videoWidth || 640, H = v.videoHeight || 480;
      const s = Object.assign({ t: NOW(), kmh, cars: 0, carsNear: 0, persons: 0, personNear: 0, bikes: 0, lights: [], stop: false, boxes: 0 }, lightOf(v));
      const objs = [], f = Math.max(W, H) * 0.72;   // distancia focal aproximada (en puntos de la imagen)
      let found = [];
      if (Cam.model) {
        const night = s.luma < 60;   // v49: de noche se aclara la imagen antes de mirarla
        found = await Cam.model.detect(night ? brighten(v, W, H, s.luma) : v, 20, night ? 0.4 : 0.45);
        s.night = night;
        for (const o of found) {
          const [x, y, w, h] = o.bbox, area = w * h / (W * H), bottom = (y + h) / H;
          const at = (realW, px) => { const d = realW * f / Math.max(4, px); return { d, x: ((x + w / 2) - W / 2) / f * d }; };
          if (/^(car|truck|bus)$/.test(o.class)) { s.cars++; if (area > 0.06 || bottom > 0.85) s.carsNear++;
            const big = o.class !== 'car', asp = w / Math.max(1, h), side = asp > 2.1;   // muy alargado: se le ve de lado (en batería o cruzando)
            const p = at(big ? 2.5 : side ? 4.2 : 1.8, w); objs.push({ k: big ? 'camion' : 'coche', asp, sc: o.score, bb: o.bbox, ...p }); }
          else if (o.class === 'person') { s.persons++; if (h / H > 0.3 && kmh > 3) s.personNear++; objs.push({ k: 'persona', sc: o.score, bb: o.bbox, ...at(1.7 * w / Math.max(1, h), w) }); }
          else if (/^(bicycle|motorcycle)$/.test(o.class)) { s.bikes++; objs.push({ k: 'bici', sc: o.score, bb: o.bbox, ...at(1.1 * w / Math.max(1, h), w) }); }
          else if (o.class === 'traffic light') s.lights.push({ color: lightColor(v, o.bbox), size: h / H });
          else if (o.class === 'stop sign') s.stop = true;
          else if (CURIO.test(o.class) && o.score >= 0.6) s.curio = (s.curio || []).concat({ c: o.class, sc: o.score, bb: o.bbox });   // v53: cosas curiosas para el álbum
        }
        // v56 (Jesús 11/12: un gato y 4 trenes que no existían): fuera las cosas curiosas demasiado pequeñas para
        // estar seguros y los «trenes» que en realidad son un autobús, un camión o una fila de coches (la cámara los
        // confunde: si el «tren» se monta encima de alguno de ellos, no cuenta).
        if (s.curio) s.curio = s.curio.filter(c => c.bb[2] >= 40 && c.bb[3] >= 40
          && !(/^(train|boat|airplane)$/.test(c.c) && found.some(o => /^(car|truck|bus)$/.test(o.class) && overlap(o.bbox, c.bb) > 0.15)));
        Cam.found = found; Cam.W = W; Cam.H = H;
        s.boxes = found.length; s.ai = true;
        // v49: de noche, coches por sus parejas de luces (pilotos rojos = va delante en tu sentido; faros = de frente)
        if (s.luma < 45) for (const p of lampPairs(v, W, H, found)) { s.cars++; s.lamps = (s.lamps || 0) + 1; objs.push({ k: 'coche', sc: 0.72, lamps: p.c, ...{ d: p.d, x: p.x } }); }
      }
      Cam.s = s; Cam.hist.push(s); while (Cam.hist.length && NOW() - Cam.hist[0].t > 12000) Cam.hist.shift();
      // Coche de delante (en tu carril). v49 (Jesús 9/12: «el de delante frena» salía casi siempre y era falso):
      // la distancia sale del ancho del recuadro y baila mucho de una imagen a otra, así que ahora se sigue SIEMPRE
      // al mismo coche, y lo rápido que te acercas sale de una recta con 2 s de medidas (no de dos imágenes).
      // Si las medidas bailan demasiado o el coche cambia, no se sabe y no se avisa.
      const ahead = objs.filter(o => /^(coche|camion)$/.test(o.k) && (o.sc || 0) >= 0.6 && o.lamps !== 'blanco' && Math.abs(o.x) < 1.2 && o.d < 40).sort((a, b) => a.d - b.d)[0];
      leadTrack(ahead, kmh);
      // En el 3D, cada cosa donde está (de 3 a 70 m delante), sin etiquetas
      const C3 = window.Car3D; if (s.ai && C3 && C3.camObjects) // v48 (Jesús 5/12): al 3D solo lo que la cámara ve con mucha seguridad (70 %) y a menos de 45 m
      C3.camObjects(objs.filter(o => o.d > 3 && o.d < 45 && (o.sc || 0) >= thr(o.k)).map(o => ({ k: o.k, d: o.d, x: Math.max(-12, Math.min(12, o.x)) })));
      doubt(objs, s.night ? nCv : v, kmh);
      if (s.luma >= 60) signs(v, W, H, s, kmh);
      drawBoxes(found, W, H); count(s); live(s);
      react(s);
      window.dispatchEvent(new CustomEvent('voyager-cam', { detail: s }));
    } catch (e) { console.warn(e); } finally { Cam.busy = false; }
  }
  setInterval(look, 120);

  // Recuadros encima de la imagen (cuando está a la vista), sin nombres
  let ov = null;
  function drawBoxes(found, W, H) {
    const box = $('#camBox'); if (!box || box.hidden) return;
    if (!ov) { ov = document.createElement('canvas'); ov.className = 'camov'; box.appendChild(ov); }
    if (ov.width !== W || ov.height !== H) { ov.width = W; ov.height = H; }
    const c = ov.getContext('2d'); c.clearRect(0, 0, W, H); c.lineWidth = Math.max(2, W / 160);
    for (const o of found) { c.strokeStyle = /^(car|truck|bus)$/.test(o.class) ? '#4fc3f7' : o.class === 'person' ? '#ffd54f' : o.class === 'traffic light' ? '#ef5350' : '#a5d6a7'; c.strokeRect(...o.bbox); }
  }
  // Lo que ve, guardado en el recorrido (solo números: ninguna imagen)
  function count(s) {
    const tr = window.VoyagerApp && window.VoyagerApp.trip(); if (!tr) return;
    const c = tr.cam = tr.cam || { frames: 0, ai: 0, cars: 0, persons: 0, bikes: 0, lights: 0, stops: 0, maxCars: 0, maxPersons: 0, dark: 0, ev: [] };
    c.frames++; c.v = 3;   // v2: «lights», «cars» y «persons» son veces vistas; «semaforos» y «personas», cosas distintas
    if (s.ai) c.ai++; if (Cam.err) c.err = Cam.err;
    c.cars += s.cars; c.persons += s.persons; c.bikes += s.bikes; c.lights += s.lights.length; c.stops += s.stop ? 1 : 0; if (s.luma < 45) c.dark++; if (s.night) c.night = (c.night || 0) + 1; if (s.lamps) c.lamps = (c.lamps || 0) + s.lamps;
    c.maxCars = Math.max(c.maxCars, s.cars); c.maxPersons = Math.max(c.maxPersons, s.persons);
    // Cosas distintas (no veces vistas): un semáforo o una persona nuevos si hacía 4 s que no se veía ninguno,
    // y solo si se ven en 2 imágenes seguidas (para no contar fallos sueltos)
    const ep = Cam.ep = Cam.ep || { light: { last: 0, run: 0 }, person: { last: 0, run: 0 } };
    for (const [k, on, key] of [['light', s.lights.length > 0, 'semaforos'], ['person', s.persons > 0, 'personas']]) {
      const e = ep[k];
      if (on) { if (NOW() - e.last > 4000) e.run = 0; e.run++; if (e.run === 2) c[key] = (c[key] || 0) + 1; e.last = NOW(); }
    }
  }
  const evT = {};
  function camEv(k) { if (NOW() - (evT[k] || 0) < 15000) return; evT[k] = NOW(); const tr = window.VoyagerApp && window.VoyagerApp.trip(); if (!tr) return;
    const c = tr.cam = tr.cam || { frames: 0, ai: 0, cars: 0, persons: 0, bikes: 0, lights: 0, stops: 0, maxCars: 0, maxPersons: 0, dark: 0, ev: [] };
    if (c.ev.length < 300) c.ev.push([Math.round((NOW() - tr.start) / 100) / 10, k]); }
  // Chivato en el salpicadero: qué está viendo ahora (o por qué no ve)
  function live(s) {
    const el = $('#dCamSeen'); if (!el) return;
    if (!Cam.on) { el.hidden = true; return; }
    el.hidden = false;
    if (!s) { el.textContent = Cam.err ? '📷 ' + Cam.err : '📷 Preparando…'; return; }
    if (!s.ai) { el.textContent = Cam.err ? '📷 ' + Cam.err : '📷 Cargando el reconocimiento…'; return; }
    const p = [];
    if (s.cars) p.push(s.cars + ' 🚗'); if (s.persons) p.push(s.persons + ' 🚶'); if (s.bikes) p.push(s.bikes + ' 🚲');
    if (s.lights.length) p.push(s.lights.length + ' 🚦'); if (s.stop) p.push('🛑');
    el.textContent = '👁 ' + (p.length ? p.join(' · ') : 'nada a la vista');
  }
  setInterval(() => { if (Cam.on && (!Cam.s || NOW() - Cam.s.t > 3000)) live(null); if (!Cam.on) live(null); }, 1000);


  // ---------------------------------------------------------------- De noche (v49)
  // Aclarar la imagen: se sube la luz con una tabla (como el brillo y la curva de una foto) para que el
  // reconocimiento vea los coches y las personas a oscuras. Solo en memoria: no se guarda.
  const nCv = document.createElement('canvas'), nG = nCv.getContext('2d', { willReadFrequently: true });
  let lut = null, lutGain = 0;
  function brighten(v, W, H, luma) {
    const gain = Math.max(1.3, Math.min(3.2, 105 / Math.max(8, luma)));
    if (!lut || Math.abs(gain - lutGain) > 0.1) { lutGain = gain; lut = new Uint8ClampedArray(256);
      for (let i = 0; i < 256; i++) lut[i] = 255 * Math.pow(Math.min(1, i * gain / 255), 0.8); }
    if (nCv.width !== W || nCv.height !== H) { nCv.width = W; nCv.height = H; }
    nG.drawImage(v, 0, 0, W, H);
    const im = nG.getImageData(0, 0, W, H), d = im.data;
    for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; }
    nG.putImageData(im, 0, 0); return nCv;
  }
  // Parejas de luces: manchas pequeñas muy brillantes (blancas) o rojas, a la misma altura, del mismo tamaño
  // y separadas lo que separa las luces de un coche (~1,4 m). Las farolas quedan fuera porque están arriba.
  const lCv = document.createElement('canvas'), lG = lCv.getContext('2d', { willReadFrequently: true });
  const LW = 160, LH = 120; lCv.width = LW; lCv.height = LH;
  function lampPairs(v, W, H, found) {
    lG.drawImage(v, 0, 0, LW, LH);
    const d = lG.getImageData(0, 0, LW, LH).data, kind = new Uint8Array(LW * LH), y0 = Math.round(LH * 0.38), y1 = Math.round(LH * 0.95);
    for (let y = y0; y < y1; y++) for (let x = 0; x < LW; x++) { const i = (y * LW + x) * 4, R = d[i], G = d[i + 1], B = d[i + 2];
      if (R > 150 && R > G * 1.9 && R > B * 1.7) kind[y * LW + x] = 1;                 // piloto rojo
      else if (R > 230 && G > 230 && B > 215) kind[y * LW + x] = 2; }                  // faro blanco
    const blobs = [], seenPx = new Uint8Array(LW * LH);
    for (let i = 0; i < kind.length; i++) { if (!kind[i] || seenPx[i]) continue;
      const k = kind[i], st = [i]; seenPx[i] = 1; let n = 0, sx = 0, sy = 0;
      while (st.length) { const j = st.pop(), x = j % LW, y = (j / LW) | 0; n++; sx += x; sy += y;
        for (const q of [j - 1, j + 1, j - LW, j + LW]) if (q >= 0 && q < kind.length && !seenPx[q] && kind[q] === k && Math.abs((q % LW) - x) <= 1) { seenPx[q] = 1; st.push(q); } }
      if (n >= 2 && n <= 60) blobs.push({ k, n, x: sx / n, y: sy / n }); }
    const sx = W / LW, sy = H / LH, f = Math.max(W, H) * 0.72, used = new Set(), out = [];
    const inBox = (x, y) => found.some(o => /^(car|truck|bus)$/.test(o.class) && x >= o.bbox[0] && x <= o.bbox[0] + o.bbox[2] && y >= o.bbox[1] && y <= o.bbox[1] + o.bbox[3]);
    blobs.sort((a, b) => a.x - b.x);
    for (let a = 0; a < blobs.length; a++) { if (used.has(a)) continue; let best = -1, bd = 1e9;
      for (let b = a + 1; b < blobs.length; b++) { if (used.has(b)) continue; const A = blobs[a], B = blobs[b];
        if (A.k !== B.k) continue; const dx = B.x - A.x, dy = Math.abs(B.y - A.y), r = Math.max(A.n, B.n) / Math.min(A.n, B.n);
        if (dx < 3 || dx > 55 || dy > Math.max(1.5, dx * 0.12) || r > 2.2) continue;
        if (dx < bd) { bd = dx; best = b; } }
      if (best < 0) continue; const A = blobs[a], B = blobs[best], cx = (A.x + B.x) / 2 * sx, cy = (A.y + B.y) / 2 * sy;
      if (inBox(cx, cy)) continue;   // ese coche ya lo ha visto el reconocimiento
      used.add(a); used.add(best); const dist = 1.4 * f / (bd * sx);
      if (dist > 3 && dist < 60) out.push({ c: A.k === 1 ? 'rojo' : 'blanco', d: dist, x: (cx - W / 2) / f * dist }); }
    return out.slice(0, 4);
  }

  // Coche de delante: siempre el mismo (si salta más de un 30 % de distancia o de lado, es otro y se empieza de cero)
  function leadTrack(o, kmh) {
    const t = NOW();
    if (!o) { if (Cam.lead && t - Cam.lead.t > 1500) { Cam.lead = null; Cam.leadH = []; } return; }
    const H = Cam.leadH = Cam.leadH || [], last = H[H.length - 1];
    if (last && (t - last.t > 1200 || Math.abs(o.d - last.d) > Math.max(3, last.d * 0.3) || Math.abs(o.x - last.x) > 1.2)) H.length = 0;
    H.push({ t, d: o.d, x: o.x }); while (H.length && t - H[0].t > 2200) H.shift();
    let rel = null, fit = 0;
    if (H.length >= 5 && t - H[0].t >= 1200) {
      const n = H.length, mt = H.reduce((a, p) => a + p.t, 0) / n, md = H.reduce((a, p) => a + p.d, 0) / n;
      let sxy = 0, sxx = 0; for (const p of H) { sxy += (p.t - mt) * (p.d - md); sxx += (p.t - mt) ** 2; }
      const k = sxx ? sxy / sxx * 1000 : 0;   // metros por segundo
      fit = Math.sqrt(H.reduce((a, p) => a + (p.d - (md + k * (p.t - mt) / 1000)) ** 2, 0) / n);
      // ni más deprisa de lo que vas tú (+3 m/s), ni con medidas que bailan más de un 12 %
      if (fit < Math.max(1, md * 0.12) && -k <= kmh / 3.6 + 3) rel = k;
    }
    Cam.lead = { d: o.d, t, rel, n: H.length, fit };
  }



  // ---------------------------------------------------------------- Señales (v52, prueba del punto 18)
  // PRUEBA: el reconocimiento que llevamos solo conoce el stop. Esto busca, de día, formas rojas con pinta de
  // señal: círculo con borde rojo y centro claro (velocidad, prohibido…), triángulo con la punta abajo (ceda el
  // paso) y triángulo con la punta arriba (peligro). Todavía NO avisa de nada: solo las apunta en el viaje y
  // manda algunas a «Dudas de la cámara» para que digas si de verdad eran señales. Si acierta, se usarán.
  const sCv = document.createElement('canvas'), sG = sCv.getContext('2d', { willReadFrequently: true });
  const SW = 160, SH = 120; sCv.width = SW; sCv.height = SH;
  function signScan(v, W, H) {
    sG.drawImage(v, 0, 0, SW, SH);
    const d = sG.getImageData(0, 0, SW, SH).data, red = new Uint8Array(SW * SH), yMax = Math.round(SH * 0.7);
    const lum = i => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    for (let y = 0; y < yMax; y++) for (let x = 0; x < SW; x++) { const i = (y * SW + x) * 4, R = d[i], G = d[i + 1], B = d[i + 2];
      if (R > 110 && R > G * 1.7 && R > B * 1.5) red[y * SW + x] = 1; }
    const seenPx = new Uint8Array(SW * SH), out = [];
    for (let i = 0; i < red.length; i++) { if (!red[i] || seenPx[i]) continue;
      const st = [i]; seenPx[i] = 1; let n = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; const px = [];
      while (st.length) { const j = st.pop(), x = j % SW, y = (j / SW) | 0; n++; px.push(j); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const q of [j - 1, j + 1, j - SW, j + SW]) if (q >= 0 && q < red.length && !seenPx[q] && red[q] && Math.abs((q % SW) - x) <= 1) { seenPx[q] = 1; st.push(q); } }
      const w = x1 - x0 + 1, h = y1 - y0 + 1; if (w < 7 || h < 7 || w > 45 || h > 45) continue;
      const asp = w / h, fill = n / (w * h); if (asp < 0.75 || asp > 1.35 || fill < 0.22 || fill > 0.65) continue;
      // centro: claro y sin rojo (el blanco de la señal)
      let cl = 0, cn = 0; for (let y = y0 + Math.round(h * 0.35); y <= y0 + Math.round(h * 0.65); y++) for (let x = x0 + Math.round(w * 0.35); x <= x0 + Math.round(w * 0.65); x++) { cn++; if (!red[y * SW + x] && lum((y * SW + x) * 4) > 120) cl++; }
      if (!cn || cl / cn < 0.5) continue;
      // forma: cuánto rojo hay arriba y abajo
      let top = 0, bot = 0; for (const j of px) { const y = (j / SW) | 0; if (y < y0 + h / 3) top++; else if (y > y1 - h / 3) bot++; }
      const k = top > bot * 1.8 ? 'senal_ceda' : bot > top * 1.8 ? 'senal_peligro' : Math.abs(top - bot) < Math.max(top, bot) * 0.35 ? 'senal_redonda' : null;
      if (!k) continue;
      out.push({ k, bb: [x0 * W / SW, y0 * H / SH, w * W / SW, h * H / SH], cx: (x0 + w / 2) / SW, cy: (y0 + h / 2) / SH });
    }
    return out.slice(0, 3);
  }
  // Solo cuenta si se ve en dos imágenes seguidas en el mismo sitio (una mancha roja suelta no es una señal)
  function signs(v, W, H, s, kmh) {
    const now = signScan(v, W, H), prev = Cam.signPrev || [];
    Cam.signPrev = now;
    const ok = now.filter(a => prev.some(b => b.k === a.k && Math.abs(b.cx - a.cx) < 0.06 && Math.abs(b.cy - a.cy) < 0.06));
    s.signs = ok.map(x => x.k);
    for (const o of ok) {
      if (NOW() - ((Cam.signSeen || {})[o.k] || 0) < 5000) continue;
      (Cam.signSeen = Cam.signSeen || {})[o.k] = NOW();
      const tr = window.VoyagerApp && window.VoyagerApp.trip();
      if (tr) { const c = tr.cam = tr.cam || { frames: 0, ai: 0, cars: 0, persons: 0, bikes: 0, lights: 0, stops: 0, maxCars: 0, maxPersons: 0, dark: 0, ev: [] }; c.signs = c.signs || {}; c.signs[o.k] = (c.signs[o.k] || 0) + 1; }
      if (NOW() - (Cam.signDoubtT || 0) > 25000 && addDoubt(o.k, o.bb, v, 0, kmh, 8)) Cam.signDoubtT = NOW();
    }
  }

  // ---------------------------------------------------------------- Dudas para que Jesús corrija (v51, punto 10)
  // Lo que la cámara ve «a medias» (entre 45 y 70 % de seguridad) no sale en el 3D. De vez en cuando se guarda
  // una miniatura de 48 puntos (a ese tamaño no se leen matrículas ni caras), solo en este aparato, para que
  // digas «sí es» o «no es». Con tus respuestas, cada tipo de cosa sale en el 3D con más o menos seguridad.
  const DKEY = 'voyager.camDoubt', thCv = document.createElement('canvas'), thG = thCv.getContext('2d');
  thCv.width = 48; thCv.height = 48;
  // ---------------------------------------------------------------- Fotos para el álbum y los recuerdos (v53)
  // Cosas que la cámara conoce y que no se ven todos los días en la carretera
  // Cuánto se montan dos recuadros (0 nada, 1 el mismo)
  function overlap(a, b) {
    const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
    if (w <= 0 || h <= 0) return 0; const i = w * h; return i / (a[2] * a[3] + b[2] * b[3] - i);
  }
  const CURIO = /^(horse|sheep|cow|dog|cat|bird|bear|elephant|zebra|giraffe|train|airplane|boat|kite)$/;
  // Foto pequeña de la imagen de ahora, SOLO si no puede salir una cara ni una matrícula legible:
  // nada de personas dentro del recorte y ningún coche cerca (grande en la imagen). Si no, no hay foto.
  const snCv = document.createElement('canvas'), snG = snCv.getContext('2d');
  // v56: con mark = true se dibuja un recuadro amarillo alrededor de lo que la cámara creyó ver (para comprobarlo)
  function snap(bb, size = 320, mark = false) {
    const v = Cam.video; if (!Cam.on || !v || v.readyState < 2 || !Cam.found) return null;
    const W = Cam.W || v.videoWidth, H = Cam.H || v.videoHeight;
    let x = 0, y = 0, w = W, h = H;
    if (bb) { const m = Math.max(bb[2], bb[3]) * (mark ? 2.4 : 1.7); w = Math.min(W, m * 1.3); h = Math.min(H, m); x = Math.max(0, Math.min(W - w, bb[0] + bb[2] / 2 - w / 2)); y = Math.max(0, Math.min(H - h, bb[1] + bb[3] / 2 - h / 2)); }
    const hit = o => o.bbox[0] < x + w && o.bbox[0] + o.bbox[2] > x && o.bbox[1] < y + h && o.bbox[1] + o.bbox[3] > y;
    for (const o of Cam.found) {
      if (o.class === 'person' && hit(o)) return null;
      if (/^(car|truck|bus|motorcycle)$/.test(o.class) && hit(o) && (o.bbox[2] > W * 0.12 || o.bbox[2] > w * 0.3)) return null;
    }
    const k = Math.min(1, size / Math.max(w, h));
    snCv.width = Math.round(w * k); snCv.height = Math.round(h * k);
    try {
      snG.drawImage(v, x, y, w, h, 0, 0, snCv.width, snCv.height);
      if (mark && bb) { snG.strokeStyle = '#ffd400'; snG.lineWidth = 2; snG.strokeRect((bb[0] - x) * k, (bb[1] - y) * k, bb[2] * k, bb[3] * k); }
      return snCv.toDataURL('image/jpeg', 0.7);
    } catch { return null; }
  }
  const KN = { coche: 'coche', camion: 'camión o autobús', persona: 'persona', bici: 'bici o moto', senal_ceda: 'señal de ceda el paso', senal_redonda: 'señal redonda (velocidad, prohibido…)', senal_peligro: 'señal de peligro (triángulo)' };
  function thr(k) {
    const d = window.VoyagerDB && window.VoyagerDB.db(), f = d && d.car && d.car.camFix && d.car.camFix[k === 'camion' ? 'coche' : k];
    if (!f || f[0] + f[1] < 10) return 0.7;
    const ok = f[0] / (f[0] + f[1]);
    return ok > 0.85 ? 0.6 : ok > 0.65 ? 0.65 : ok < 0.4 ? 0.8 : 0.72;
  }
  function doubt(objs, src, kmh) {
    if (NOW() - (Cam.doubtT || 0) < 20000) return;
    const o = objs.filter(x => x.bb && x.sc >= 0.45 && x.sc < thr(x.k) && x.bb[2] >= 24 && x.bb[3] >= 24).sort((a, b) => b.sc - a.sc)[0]; if (!o) return;
    if (addDoubt(o.k, o.bb, src, Math.round(o.sc * 100), kmh, 12)) Cam.doubtT = NOW();
  }
  function addDoubt(k, bb, src, sc, kmh, max) {
    const tr = window.VoyagerApp && window.VoyagerApp.trip(); if (!tr || !src) return false;
    const L = lsGet(DKEY, []), sign = /^senal_/.test(k);
    if (L.filter(x => x.trip === tr.start && /^senal_/.test(x.k) === sign).length >= max) return false;
    try {
      const [x, y, w, h] = bb, m = Math.max(w, h) * (sign ? 1.3 : 1);
      thG.fillStyle = '#000'; thG.fillRect(0, 0, 48, 48);
      thG.drawImage(src, x + w / 2 - m / 2, y + h / 2 - m / 2, m, m, 0, 0, 48, 48);
      const g = window.VoyagerApp.gps();
      L.push({ id: 'd' + NOW() + k.length, trip: tr.start, t: NOW(), k, sc, kmh: Math.round(kmh), img: thCv.toDataURL('image/jpeg', 0.6), lat: g ? +g.lat.toFixed(4) : null, lon: g ? +g.lon.toFixed(4) : null });
      lsSet(DKEY, L.slice(-40)); return true;
    } catch (e) { console.warn(e); return false; }
  }
  function doubts() { return lsGet(DKEY, []); }
  function answer(id, yes) {
    const L = doubts(), it = L.find(x => x.id === id); if (!it) return;
    const d = window.VoyagerDB && window.VoyagerDB.db();
    if (d && yes != null) { const k = it.k === 'camion' ? 'coche' : it.k, f = (d.car.camFix = d.car.camFix || {})[k] = (d.car.camFix[k] || [0, 0]); f[yes ? 0 : 1]++; window.VoyagerDB.save(); }
    lsSet(DKEY, L.filter(x => x.id !== id));
  }

  // ---------------------------------------------------------------- Qué hacer con lo que ve
  const seen = (f, ms) => Cam.hist.filter(x => NOW() - x.t < ms).filter(f).length;
  const span = ms => Cam.hist.filter(x => NOW() - x.t < ms).length;
  let tipT = 0;
  function tip(txt, ms = 6000, key) {
    const el = $('#dCamTip'); if (!el) return;
    if (key && tip.last === key && NOW() - tipT < ms * 2) return;
    tip.last = key; tipT = NOW();
    el.textContent = txt; el.hidden = false; clearTimeout(tip.t); tip.t = setTimeout(() => { el.hidden = true; }, ms);
  }
  function react(s) {
    const C = window.Car3D;
    // Semáforo y peatones en el 3D (sin etiquetas) y en los avisos
    const big = s.lights.filter(l => l.size > 0.06);
    if (big.length && C && C.spawnFeatures) { camEv('semaforo'); C.spawnFeatures(['semaforo']); }
    const red = big.find(l => l.color === 'rojo');
    if (red && s.kmh > 15) { camEv('rojo'); tip('🔴 Semáforo en rojo', 5000, 'rojo'); }
    if (s.personNear && seen(x => x.personNear, 1500) >= 2) { camEv('peaton'); tip('🚶 Peatón cerca', 5000, 'peaton'); if (C && C.spawnFeatures) C.spawnFeatures(['paso']); }
    if (s.stop && s.kmh > 10) tip('🛑 Stop', 5000, 'stop');
    if (s.stop && seen(x => x.stop, 2000) >= 2 && C && C.spawnFeatures) { camEv('stop'); C.spawnFeatures(['stop']); }
    camScene(s);
  }
  // «Manda la cámara»: si la imagen contradice al mapa, se hace caso a la imagen
  const sunAlt = () => { const g = window.VoyagerApp && window.VoyagerApp.gps(), S = window.VoyagerSun; return g && S ? S.sunAlt(g.lat, g.lon, NOW()) : 30; };
  function camScene(s) {
    const C = window.Car3D; if (!C || !C.camHint) return;
    const n = span(4000); if (n < 4) return;
    const day = sunAlt() > 5;
    const dark = seen(x => x.luma < 45, 4000) / n > 0.8, open = seen(x => x.luma > 80, 4000) / n > 0.8;
    // Parking por la cámara solo si el mapa no dice que vas por una calle (las calles con coches aparcados
    // a los dos lados parecían un parking): dentro de un aparcamiento del mapa o sin calle a menos de 12 m.
    const g = window.VoyagerApp && window.VoyagerApp.gps(), T = window.VoyagerTurn;
    const st = g && T && T.street && T.mapReady && T.mapReady() ? T.street(g) : null, inLot = g && T && T.lot ? T.lot(g.lat, g.lon) : null;
    const offStreet = inLot || (T && T.mapReady && T.mapReady() && (!st || st.d > 12 || /^(service)$/.test(st.hw)));
    const slowCars = offStreet && seen(x => x.kmh < 10 && x.cars >= 5, 8000) >= 8, empty = seen(x => x.kmh > 25 && x.cars <= 1, 8000) >= 8;
    let hint = null;
    // v70 (15/12/2026): el escenario se quedó todo un viaje en «túnel» a mediodía porque la imagen salía oscura
    // (93 % de las imágenes). Un túnel de verdad deja al GPS sin señal o casi; y un garaje está fuera de la calle.
    // Así que la oscuridad solo cuenta como túnel si el GPS va mal (o el mapa dice túnel), y como garaje si no hay calle.
    const gpsOk = g && NOW() - g.t < 3000 && g.acc != null && g.acc < 25;
    const mapTunnel = st && st.tags && st.tags.tunnel && st.tags.tunnel !== 'no';
    if (day && dark && s.kmh > 20 && (!gpsOk || mapTunnel)) hint = 'tunel';          // de día, oscuro, deprisa y sin GPS: túnel
    else if (day && dark && s.kmh <= 20 && s.kmh > 0 && offStreet && !gpsOk) hint = 'garaje';   // oscuro, despacio, fuera de la calle y sin buen GPS
    else if (slowCars && !dark) hint = 'parking';                       // muchos coches quietos alrededor y tú despacio
    else if (empty || (day && open && /^(tunel|garaje)$/.test(C.road())) || (gpsOk && s.kmh > 20 && !mapTunnel && /^(tunel|garaje)$/.test(C.road()))) hint = 'fuera';   // con buen GPS y en marcha no es túnel ni garaje   // carretera abierta: no es parking/túnel/garaje
    C.camHint(hint);
    camRoad();
  }
  // v45 (4/12/2026, Jesús): qué tipo de vía parece por la cámara, para cuando no hay mapa. Mira los últimos
  // 10 s: gente y coches alrededor = calle; deprisa, sin nadie y con campo o cielo abierto = carretera;
  // muy deprisa y sin nadie = autovía. Solo se usa si el mapa no contesta (el mapa sabe más).
  function camRoad() {
    const C = window.Car3D; if (!C || !C.camRoad) return;
    const h = Cam.hist.filter(x => x.ai && NOW() - x.t < 10000); if (h.length < 10) return C.camRoad(null);
    const avg = f => h.reduce((a, x) => a + f(x), 0) / h.length;
    const kmh = avg(x => x.kmh), per = avg(x => x.persons), cars = avg(x => x.cars), open = avg(x => (x.green || 0) + (x.sky || 0) * 0.5);
    let k = null;
    if (kmh > 85 && per < 0.05) k = 'autovia';
    else if (kmh > 45 && per < 0.1 && cars < 2 && open > 0.25) k = 'carretera';
    else if (per >= 0.4 || (cars >= 3 && kmh < 50)) k = 'calle';
    C.camRoad(k, k === 'calle' ? 'ciudad' : k ? 'campo' : null);
  }

  // ---------------------------------------------------------------- Aviso de luces
  // No se sabe si las llevas puestas (el coche no lo dice), así que solo avisa cuando cambia la situación.
  const Lights = { state: null, highOk: false, highT: 0 };
  setInterval(() => {
    if ($('#dash').hidden) return;
    const g = window.VoyagerApp && window.VoyagerApp.gps(); if (!g || NOW() - g.t > 10000) return;
    const kmh = g.speed || 0, alt = sunAlt(), wx = window.Car3D && window.Car3D.weather && window.Car3D.weather();
    const s = Cam.on && Cam.s && NOW() - Cam.s.t < 5000 ? Cam.s : null, n = span(5000);
    const camDark = s && n >= 3 && seen(x => x.luma < 45, 5000) / n > 0.8;
    const fogCam = s && n >= 3 && seen(x => x.contrast < 16 && x.luma > 70, 5000) / n > 0.8;
    const fog = (wx && wx.kind === 'niebla') || fogCam;
    const dark = alt < -3 || camDark || (window.Car3D && /^(tunel|garaje)$/.test(window.Car3D.road()));
    const st = fog ? 'niebla' : dark ? 'oscuro' : 'dia';
    if (st !== Lights.state) {
      if (Lights.state !== null || st !== 'dia') {
        if (st === 'niebla') tip('🌫 Niebla: pon las luces de cruce y las antiniebla', 10000, 'niebla');
        else if (st === 'oscuro') tip('💡 Enciende las luces de cruce', 8000, 'cruce');
        else if (Lights.state === 'niebla') tip('🌫 Ya no hay niebla: quita las antiniebla', 8000, 'quitaniebla');
      }
      Lights.state = st;
    }
    // Largas: de noche, fuera del pueblo, deprisa y sin nadie delante. Al aparecer alguien, quitarlas.
    const town = window.Car3D && window.Car3D.setting && window.Car3D.setting() !== 'campo';
    if (st === 'oscuro' && alt < -3 && s && s.ai && !town && kmh > 50) {
      const clear = seen(x => x.cars === 0 && x.hot < 0.002, 8000) >= Math.max(8, n * 1.5);
      const someone = s.cars > 0 || s.hot > 0.004;
      if (clear && !Lights.highOk && NOW() - Lights.highT > 60000) { Lights.highOk = true; Lights.highT = NOW(); tip('🔦 Nadie delante: puedes poner las largas', 7000, 'largas'); }
      if (someone && Lights.highOk) { Lights.highOk = false; tip('🔦 Viene alguien: quita las largas', 6000, 'quitalargas'); }
    } else Lights.highOk = false;
  }, 1000);

  // ---------------------------------------------------------------- Botón
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#dashCam')) cycle(); });
  paint();
  window.VoyagerCam = { snap, doubts, answer, thr, KN, start, stop, state: () => Cam.s, on: () => Cam.on, err: () => Cam.err, lead: () => Cam.on && Cam.lead && NOW() - Cam.lead.t < 1000 ? Cam.lead : null };
})();
