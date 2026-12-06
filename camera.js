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
  // Se vuelve a encender sola al abrir el salpicadero si la dejaste encendida (iOS pide el permiso al tocar)
  window.addEventListener('voyager-tab', e => { if (e.detail === 'conducir' && want() && !Cam.on) start(); else if (e.detail !== 'conducir' && Cam.on) stop(); });
  document.addEventListener('pointerdown', () => { if (want() && !Cam.on && !$('#dash').hidden && !Cam.err) start(); }, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Cam.on && Cam.video && Cam.video.paused) Cam.video.play().catch(() => {}); });

  // ---------------------------------------------------------------- Mirar
  const cv = document.createElement('canvas'), g2 = cv.getContext('2d', { willReadFrequently: true });
  const small = document.createElement('canvas'), gs = small.getContext('2d', { willReadFrequently: true });
  small.width = 64; small.height = 48;
  // Luz y contraste de la imagen (para túnel, noche y niebla) y focos brillantes (coches de frente)
  function lightOf(v) {
    gs.drawImage(v, 0, 0, 64, 48);
    const d = gs.getImageData(0, 0, 64, 48).data; let s = 0, s2 = 0, hot = 0; const n = d.length / 4;
    let green = 0, sky = 0;
    for (let i = 0; i < d.length; i += 4) { const R = d[i], G = d[i + 1], B = d[i + 2], y = 0.299 * R + 0.587 * G + 0.114 * B; s += y; s2 += y * y; if (y > 235) hot++;
      if (G > R * 1.08 && G > B * 1.02 && G > 50) green++;                              // árboles, hierba, campo
      if (i < d.length / 3 && y > 140 && B >= R * 0.95 && Math.max(R, G, B) - Math.min(R, G, B) < 70) sky++; }   // cielo abierto arriba
    const m = s / n; return { luma: m, contrast: Math.sqrt(Math.max(0, s2 / n - m * m)), hot: hot / n, green: green / n, sky: sky / (n / 3) };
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
        found = await Cam.model.detect(v, 20, 0.45);
        for (const o of found) {
          const [x, y, w, h] = o.bbox, area = w * h / (W * H), bottom = (y + h) / H;
          const at = (realW, px) => { const d = realW * f / Math.max(4, px); return { d, x: ((x + w / 2) - W / 2) / f * d }; };
          if (/^(car|truck|bus)$/.test(o.class)) { s.cars++; if (area > 0.06 || bottom > 0.85) s.carsNear++;
            const big = o.class !== 'car', asp = w / Math.max(1, h), side = asp > 2.1;   // muy alargado: se le ve de lado (en batería o cruzando)
            const p = at(big ? 2.5 : side ? 4.2 : 1.8, w); objs.push({ k: big ? 'camion' : 'coche', asp, sc: o.score, ...p }); }
          else if (o.class === 'person') { s.persons++; if (h / H > 0.3 && kmh > 3) s.personNear++; objs.push({ k: 'persona', sc: o.score, ...at(1.7 * w / Math.max(1, h), w) }); }
          else if (/^(bicycle|motorcycle)$/.test(o.class)) { s.bikes++; objs.push({ k: 'bici', sc: o.score, ...at(1.1 * w / Math.max(1, h), w) }); }
          else if (o.class === 'traffic light') s.lights.push({ color: lightColor(v, o.bbox), size: h / H });
          else if (o.class === 'stop sign') s.stop = true;
        }
        s.boxes = found.length; s.ai = true;
      }
      Cam.s = s; Cam.hist.push(s); while (Cam.hist.length && NOW() - Cam.hist[0].t > 12000) Cam.hist.shift();
      // Coche de delante (en tu carril): distancia y lo rápido que te acercas (frena = te acercas deprisa)
      const ahead = objs.filter(o => /^(coche|camion)$/.test(o.k) && Math.abs(o.x) < 1.6 && o.d < 60).sort((a, b) => a.d - b.d)[0];
      if (ahead) { const L = Cam.lead; if (L && NOW() - L.t < 1500) { const rel = (ahead.d - L.d) / ((NOW() - L.t) / 1000); Cam.lead = { d: ahead.d, t: NOW(), rel: L.rel == null ? rel : L.rel * 0.5 + rel * 0.5 }; } else Cam.lead = { d: ahead.d, t: NOW(), rel: null }; }
      else if (Cam.lead && NOW() - Cam.lead.t > 1500) Cam.lead = null;
      // En el 3D, cada cosa donde está (de 3 a 70 m delante), sin etiquetas
      const C3 = window.Car3D; if (s.ai && C3 && C3.camObjects) // v48 (Jesús 5/12): al 3D solo lo que la cámara ve con mucha seguridad (70 %) y a menos de 45 m
      C3.camObjects(objs.filter(o => o.d > 3 && o.d < 45 && (o.sc || 0) >= 0.7).map(o => ({ k: o.k, d: o.d, x: Math.max(-12, Math.min(12, o.x)) })));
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
    c.frames++; c.v = 2;   // v2: «lights», «cars» y «persons» son veces vistas; «semaforos» y «personas», cosas distintas
    if (s.ai) c.ai++; if (Cam.err) c.err = Cam.err;
    c.cars += s.cars; c.persons += s.persons; c.bikes += s.bikes; c.lights += s.lights.length; c.stops += s.stop ? 1 : 0; if (s.luma < 45) c.dark++;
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
    if (day && dark && s.kmh > 20) hint = 'tunel';                       // de día y todo oscuro yendo deprisa: túnel
    else if (day && dark && s.kmh <= 20 && s.kmh > 0) hint = 'garaje';   // de día, oscuro y despacio: aparcamiento cubierto
    else if (slowCars && !dark) hint = 'parking';                       // muchos coches quietos alrededor y tú despacio
    else if (empty || (day && open && /^(tunel|garaje)$/.test(C.road()))) hint = 'fuera';   // carretera abierta: no es parking/túnel/garaje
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
  window.VoyagerCam = { start, stop, state: () => Cam.s, on: () => Cam.on, err: () => Cam.err, lead: () => Cam.on && Cam.lead && NOW() - Cam.lead.t < 1500 ? Cam.lead : null };
})();
