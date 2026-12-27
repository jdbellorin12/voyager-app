// v1.11 (Jesús, 27/12/2026: «quiero modelar toda Ávila, incluyendo las zonas peatonales… aparcar, bajar del coche y grabar zonas
// peatonales por hasta 10 min, que yo acepte o rechace en la app»): GRABAR A PIE con el iPhone.
// · Las zonas y su recorrido salen de «peatonales», en dashcam_calles.json (datos privados). Sin lista no se propone nada.
//   { id, nombre, p: [[lat, lon]…] en orden, aparcar?: [lat, lon], fijo?: 1 si solo vale en ese sentido, nota?: 'qué enfocar' }
// · A_PIE_S es lo que se graba andando como mucho, sin contar aparcar ni llegar. Un recorrido más largo se parte solo en trozos.
// · Se propone en dos momentos: conduciendo, si pasas cerca (lo hace desvio.js: el desvío en coche tiene su propio límite, y es el mismo
//   aviso único por viaje que el de las calles), y al aparcar, si ya estás al lado. Solo de día, sin lluvia y en el teléfono.
// · Aceptado: te guía hasta allí y busca sitio como en cualquier destino; al aparcar sale el recorrido a pie. El teléfono para la app
//   mientras grabas con la Cámara, así que no se cronometra: lo que manda es el largo del recorrido, y lo grabado lo dices tú.
// · Al volver a conducir, sigue la ruta que llevabas. El vídeo se pide en la tarjeta de la dashcam hasta que digas que está guardado.
(() => {
  const A_PIE_S = 600, PASO = 1;                    // segundos de grabación como mucho · metros por segundo andando y grabando
  const ANDAR = 1.35 / 1.25, APARCA_S = 180;        // en línea recta, con las vueltas de las calles · lo que se tarda en aparcar
  const AL_LADO = 350, NO_MS = 3 * 864e5, LUEGO_MS = 3 * 3600e3, LUZ_MS = 45 * 60e3, SOL = 6;
  const KEY = 'voyager.pie', NOS = 'voyager.pieNo', DIA = 'voyager.pieDia';
  const dash = document.getElementById('dash'), DC = window.VoyagerDashcam, NAV = window.VoyagerNav && window.VoyagerNav._t, AP = window.VoyagerAparcado;
  if (!dash || !DC || !NAV || !AP || Math.min(screen.width, screen.height) >= 600) return;
  const N = NAV.N, NOW = () => Date.now(), A = () => window.VoyagerApp, D = () => window.VoyagerDB.db(), $ = s => document.querySelector(s);
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const dist = (a, b) => Math.hypot((a[0] - b[0]) * 110540, (a[1] - b[1]) * 111320 * Math.cos(a[0] * Math.PI / 180));
  const largo = p => p.reduce((l, q, i) => i ? l + dist(p[i - 1], q) : 0, 0);
  const min = s => Math.max(1, Math.round(s / 60)), metros = m => m < 1000 ? Math.max(10, Math.round(m / 10) * 10) + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km';

  // ---------------------------------------------------------------- Las zonas, en trozos de hasta A_PIE_S
  function trozos(z) {
    const L = largo(z.p), n = Math.ceil(L / (A_PIE_S * PASO)); if (n < 2) return [{ ...z, l: L }];
    const out = []; let p = [z.p[0]], m = 0, k = 1;
    for (let i = 1; i < z.p.length; i++) {
      let a = z.p[i - 1]; const b = z.p[i];
      while (k < n && m + dist(a, b) >= L / n) { const u = (L / n - m) / dist(a, b), c = [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])]; out.push([...p, c]); p = [c]; a = c; m = 0; k++; }
      p.push(b); m += dist(a, b);
    }
    out.push(p);
    return out.map((q, i) => ({ ...z, id: `${z.id}#${i + 1}/${n}`, nombre: `${z.nombre} (${i + 1} de ${n})`, p: q, l: L / n, aparcar: i ? undefined : z.aparcar }));
  }
  const hechas = () => new Set((((D() || {}).dashcam || {}).h || []).filter(x => x.r === 'grabado' || x.r === 'guardado').map(x => x.id));
  const deDia = (p, t) => { try { return window.VoyagerSun.sunAlt(p[0], p[1], t) >= SOL; } catch { const h = new Date(t).getHours(); return h >= 10 && h < 17; } };
  const llueve = () => { try { const w = window.Car3D.weather(); return !!(w && !w.old && /lluvia|tormenta|nieve/.test(w.kind)); } catch { return false; } };
  function pendientes() {
    if (llueve()) return []; const H = hechas(), no = get(NOS, {}), t = NOW();
    return DC.paseos().flatMap(trozos).filter(z => !H.has('pie|' + z.id) && !(t - no[z.id] < NO_MS) && deDia(z.p[0], t) && deDia(z.p[0], t + LUZ_MS));
  }
  // Desde un punto: por qué extremo empezar y cuánto se tarda en total a pie, ida y vuelta incluidas
  function plan(z, de) {
    const f = z.p[z.p.length - 1];
    if (!z.fijo && dist(f, z.p[0]) <= 15) {   // vuelta completa: se empieza por donde quede más cerca, si ahorra algo
      const V = z.p.slice(0, -1), i = V.reduce((b, q, k) => dist(de, q) < dist(de, V[b]) - (b ? 0 : 40) ? k : b, 0), p = [...V.slice(i), ...V.slice(0, i), V[i]];
      return { ...z, p, s: z.l / PASO + 2 * dist(de, p[0]) / ANDAR };
    }
    const p = !z.fijo && dist(de, f) < dist(de, z.p[0]) ? [...z.p].reverse() : z.p;
    return { ...z, p, s: z.l / PASO + (dist(de, p[0]) + dist(p[p.length - 1], de)) / ANDAR };
  }
  // Para desvio.js: como si fueran parkings, con el sitio al que ir en coche (p[0]) y el centro (c) de donde ya estás al lado (r)
  const candidatas = () => E ? [] : pendientes().map(z => { const a = z.aparcar || z.p[0], q = plan(z, a); return { id: 'pie|' + z.id, nombre: z.nombre, pie: q, p: [a], c: q.p[0], r: AL_LADO, s: [1], masS: q.s + APARCA_S }; });

  // ---------------------------------------------------------------- Lo que está en marcha: { z, fase: 'ir' | 'pie' | 'fin' | 'sigue', luego, t, cerca }
  let E = get(KEY, null); if (E && NOW() - E.t > LUEGO_MS) E = null;
  let of = null, oculta = false;
  const guarda = () => set(KEY, E);
  const rechaza = z => { const n = get(NOS, {}); for (const k in n) if (NOW() - n[k] > NO_MS) delete n[k]; n[z.id] = NOW(); set(NOS, n); };
  function ir(z, luego, R, sitio) {
    E = { z, fase: 'ir', luego, t: NOW(), cerca: 0 }; oculta = false; guarda();
    return NAV.start({ name: z.nombre, lat: sitio[0], lon: sitio[1], saved: true, busca: 1, pie: 1 }, R, { last: null, list: [] }, N.noToll, N.zbeOk);
  }
  function deja() {
    if (!E) return; rechaza(E.z); const luego = E.luego, iba = E.fase === 'ir'; E = null; guarda(); cierra();
    if (iba && N.to) { if (luego) sigue(luego); else NAV.stop(); }
  }
  function sigue(luego) { NAV.start(luego, null, null, N.noToll, N.zbeOk).catch(() => {}); N.note = { t: NOW(), txt: 'Sigo a ' + String(luego.name || 'tu destino').split(',')[0], ok: true }; NAV.paint(); }

  // Has aparcado: el recorrido si ibas a por una; si no, y tienes una al lado, la propuesta
  function aparcada() {
    const p = D().car.parked; if (!p || p.man || NOW() - p.t > 20 * 60e3) return; const aqui = [p.lat, p.lon];
    if (E && E.fase === 'ir') { if (!E.cerca && dist(aqui, E.z.p[0]) > 600) return; if (N.to) NAV.stop(); $('#dSheet').hidden = true; empieza(E.z, aqui); return; }
    if (E || of) return;
    const T = (A().trip() || (D().trips || [])[0] || {}).start, hoy = new Date().toDateString(); if (get(DIA, '') === hoy || (T && String(get('voyager.desvio', '')) === String(T))) return;
    const z = pendientes().map(z => plan(z, aqui)).find(z => dist(aqui, z.p[0]) < AL_LADO); if (!z) return;
    of = { z, aqui, t: NOW() }; set(DIA, hoy); if (T) set('voyager.desvio', T); pinta();
  }
  function empieza(z, aqui) { E = { ...(E || {}), z: plan(z, aqui), fase: 'pie', t: NOW() }; oculta = false; guarda(); abre(); pinta(); }

  // ---------------------------------------------------------------- Tarjeta en Conducir: la propuesta al aparcar, o volver al recorrido
  const card = document.createElement('div'); card.id = 'pieCard'; card.hidden = true; dash.insertBefore(card, $('#recuerda'));
  let visto = '';
  function pinta() {
    if (of && NOW() - of.t > 20 * 60e3) of = null;
    const h = of ? `<div class="navdv"><span><b>${esc(of.z.nombre)}</b><small>¿Grabarla a pie? Unos ${min(of.z.s)} min en total</small></span><button type="button" class="si" data-pie="si">Sí</button><button type="button" data-pie="no">No</button></div>`
      : E && E.fase === 'pie' && oculta ? `<div class="navdv"><span><b>${esc(E.z.nombre)}</b><small>Grabación a pie</small></span><button type="button" class="si" data-pie="ver">Ver</button></div>` : '';
    if (h !== visto) { card.innerHTML = h; visto = h; } if (card.hidden === !!h) card.hidden = !h;
  }
  card.addEventListener('click', e => {
    const b = e.target.closest('[data-pie]'); if (!b) return; const k = b.dataset.pie;
    if (k === 'ver') { oculta = false; abre(); } else if (of) { const o = of; of = null; if (k === 'si') empieza(o.z, o.aqui); else rechaza(o.z); }
    pinta();
  });

  // ---------------------------------------------------------------- Pantalla a pie: el recorrido en el mapa y qué hacer
  const hoja = document.createElement('div'); hoja.id = 'pieSheet'; hoja.hidden = true;
  hoja.innerHTML = '<div id="pieMap"></div><button type="button" class="apx" aria-label="Cerrar">✕</button><div class="appanel"></div>'; document.body.append(hoja);
  const panel = hoja.querySelector('.appanel'); let map = null, capa = null, yo = null, watch = null, me = null, cam = null, nCam = 0, html = '';
  const ic = (t, c) => window.L.divIcon({ className: 'piem ' + c, iconSize: [30, 30], iconAnchor: [15, 15], html: `<span>${t}</span>` });
  function mapa() {
    if (typeof L === 'undefined') return; const z = E.z, a = z.p[0], b = z.p[z.p.length - 1], c = D().car.parked;
    if (!map) {
      map = L.map('pieMap', { zoomControl: false }).setView(a, 17); map.attributionControl.setPrefix(false);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    }
    map.invalidateSize(false); if (capa) capa.remove(); capa = L.layerGroup().addTo(map); const o = { interactive: false };
    if (cam) L.polyline(cam, { ...o, color: '#1a6df0', weight: 5, opacity: .9, dashArray: '1 9' }).addTo(capa);
    L.polyline(z.p, { ...o, color: '#fff', weight: 10, opacity: .9 }).addTo(capa); L.polyline(z.p, { ...o, color: '#e0342b', weight: 6 }).addTo(capa);
    // flechas del sentido, una cada 80 m; en los tramos de ida y vuelta, solo las de la ida
    const F = [];
    for (let i = 1, m = 40; i < z.p.length; i++) { const q = z.p[i - 1], r = z.p[i], d = dist(q, r), h = Math.atan2((r[1] - q[1]) * Math.cos(q[0] * Math.PI / 180), r[0] - q[0]) * 180 / Math.PI;
      for (; m < d; m += 80) { const x = [q[0] + m / d * (r[0] - q[0]), q[1] + m / d * (r[1] - q[1])]; if (F.some(f => dist(f.x, x) < 45 && Math.cos((f.h - h) * Math.PI / 180) < -.7)) continue; F.push({ x, h });
        L.marker(x, { ...o, icon: L.divIcon({ className: 'pief', iconSize: [18, 18], iconAnchor: [9, 9], html: `<svg viewBox="0 0 18 18" style="transform:rotate(${h.toFixed(0)}deg)"><path d="M9 2 15 14 9 11 3 14Z"/></svg>` }) }).addTo(capa); } m -= d; }
    if (c) L.marker([c.lat, c.lon], { ...o, icon: ic('P', 'p') }).addTo(capa);
    if (dist(a, b) > 15) { L.marker(b, { ...o, icon: ic('2', 'b') }).addTo(capa); L.marker(a, { ...o, icon: ic('1', 'a') }).addTo(capa); } else L.marker(a, { ...o, icon: ic('1', 'a') }).addTo(capa);
    map.fitBounds([...z.p, ...(cam || []), ...(c && dist([c.lat, c.lon], a) < 1500 ? [[c.lat, c.lon]] : [])], { padding: [36, 36], maxZoom: 18, animate: false });
  }
  const zona = () => { const c = D().car.parked, Z = c && window.VoyagerAparcar && window.VoyagerAparcar.resumen(c.lat, c.lon, NOW(), c.acc); return Z ? Z.html : ''; };   // si donde has aparcado se paga
  function texto() {
    if (!E || hoja.hidden) return; const z = E.z, a = z.p[0], vuelta = dist(a, z.p[z.p.length - 1]) <= 15; let h;
    if (E.fase === 'fin') h = `<div class="apnum"><b>Hecho, gracias</b></div><p class="piet">Guarda el vídeo en Archivos › iCloud Drive › VIDEOS › <b>DASHCAM PARA CLAUDE</b>. Si lo dejas para luego, te lo recuerdo.${E.luego ? ` Cuando arranques, sigo a ${esc(String(E.luego.name).split(',')[0])}.` : ''}</p>
      <div class="apbtns"><button type="button" class="si" data-k="coche">Volver al coche</button><button type="button" data-k="guardado">Ya está guardado</button></div>`;
    else {
      const d = me ? dist(me, a) : null, lejos = d == null || d > 40;
      h = `<div class="apnum"><b>${esc(z.nombre)}</b></div><div class="apwhere">Unos ${min(z.l / PASO)} min grabando · ${metros(z.l)}${lejos && d != null ? ` · empieza a ${metros(d * 1.25)}` : ''}</div>
      <p class="piet">${lejos ? 'Ve al <b>1</b>' : 'Estás en el <b>1</b>'}, abre la Cámara y graba en vídeo con el iPhone tumbado. ${vuelta ? 'Recorre toda la línea roja y vuelve al <b>1</b>' : 'Anda hasta el <b>2</b>'}, despacio, sin zoom ni cortes, y que las fachadas salgan enteras.${z.nota ? ' ' + esc(z.nota.replace(/\.$/, '')) + '.' : ''}</p>
      ${zona()}<div class="apbtns">${lejos ? `<a class="button" href="https://maps.apple.com/?daddr=${a[0].toFixed(5)},${a[1].toFixed(5)}&dirflg=w" target="_blank" rel="noopener">Ir al 1 con Mapas</a>` : ''}<button type="button" class="si" data-k="hecha">Ya está grabada</button><button type="button" data-k="deja">Dejarlo</button></div>`;
    }
    if (h !== html) { panel.innerHTML = h; html = h; }
  }
  async function camino() {   // del coche (o de donde estés) al 1, por las calles
    const n = ++nCam, c = D().car.parked, de = me || (c && [c.lat, c.lon]), a = E.z.p[0]; cam = null; if (!de || dist(de, a) < 30 || dist(de, a) > 3000) return;
    try { const R = await AP._t.rutaPie({ lat: de[0], lon: de[1] }, { lat: a[0], lon: a[1] }); if (n === nCam && E && !hoja.hidden) { cam = R.pts; mapa(); } } catch {}
  }
  function abre() {
    if (!E || (E.fase !== 'pie' && E.fase !== 'fin')) return; const g = A().gps(); me = g && NOW() - g.t < 60e3 ? [g.lat, g.lon] : null;
    hoja.hidden = false; texto(); mapa(); camino();
    if (navigator.geolocation && watch == null) watch = navigator.geolocation.watchPosition(q => {
      const c = q.coords; me = [c.latitude, c.longitude]; if (c.speed != null && c.speed * 3.6 > 15) { oculta = true; cierra(); return; }
      if (map) { if (!yo) yo = L.circleMarker(me, { radius: 8, color: '#fff', weight: 3, fillColor: '#2f8bff', fillOpacity: 1, interactive: false }).addTo(map); yo.setLatLng(me); } texto();
    }, () => {}, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
  }
  function cierra() {
    if (watch != null) navigator.geolocation.clearWatch(watch); watch = null; nCam++; if (hoja.hidden) return; hoja.hidden = true; html = '';
    if (E && E.fase === 'fin') { E.fase = 'sigue'; if (!E.luego) E = null; guarda(); }
    if (A().walkDone) A().walkDone(); pinta();
  }
  const apunta = r => DC.apunta({ id: 'pie|' + E.z.id, calle: E.z.id, s: 1, de: E.t, a: E.fin }, r);
  hoja.querySelector('.apx').onclick = () => { oculta = true; cierra(); };
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => { if (!hoja.hidden) { oculta = true; cierra(); } }));
  panel.addEventListener('click', e => {
    const k = e.target.dataset && e.target.dataset.k; if (!k || !E) return;
    if (k === 'hecha') { E.fin = NOW(); apunta('grabado'); E.fase = 'fin'; guarda(); texto(); mapa(); }
    else if (k === 'deja') { const l = E.luego; deja(); if (l) { E = { fase: 'sigue', luego: l, t: NOW() }; guarda(); } }
    else { if (k === 'guardado') apunta('guardado'); cierra(); if (k === 'coche') AP.abrir(); }
  });

  // ---------------------------------------------------------------- Vigilar por dónde vas
  let rapido = 0;
  window.addEventListener('voyager-gps', e => {
    const g = e.detail; if (!g || g.lat == null) return; const v = g.speed || 0;
    if (E && E.fase === 'ir') {
      if (N.to && (N.arrivedT || N.to.vueltas || N.to.de)) { if (!E.cerca) { E.cerca = NOW(); guarda(); } }
      else if (N.to && !N.to.pie) { E = null; guarda(); }                                   // has elegido otro destino
      else if (!N.to && v > 5 && (!E.cerca || dist([g.lat, g.lon], E.z.p[0]) > 1200)) { E = null; guarda(); }   // has pulsado Terminar, o te has ido
    }
    if (v > 12) rapido++; else if (v < 5) rapido = 0;
    if (rapido < 3) return;
    if (of) { of = null; pinta(); }
    if (!hoja.hidden) { oculta = true; cierra(); }
    if (E && E.fase !== 'ir') { const l = NOW() - E.t < LUEGO_MS && E.luego; E = null; guarda(); pinta(); if (l && !N.to) sigue(l); }   // otra vez en marcha
  });
  window.addEventListener('voyager-parked', () => setTimeout(() => { try { aparcada(); } catch {} }, 60));   // después de nav.js, que cierra la guía
  setInterval(() => { pinta(); }, 1000);
  if (E && E.fase === 'pie') { const g = () => { if (E && E.fase === 'pie' && !dash.hidden && !oculta) abre(); }; setTimeout(g, 1500); }   // la app se ha recargado mientras grababas

  window.VoyagerPie = { candidatas, ir, deja, rechaza, enMarcha: () => !!E, _t: { trozos, pendientes, plan, aparcada, A_PIE_S, estado: () => ({ E, of }) } };
})();
