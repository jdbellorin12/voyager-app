// v94 (Jesús, 23/12/2026): DÓNDE ESTÁ APARCADA. El sitio se guarda solo al aparcar (extras.js, apartado 5); aquí se ve en
// el mapa y se calcula la ruta andando desde donde estás. Si el sitio no es ese, «Está aquí» lo cambia (y se puede deshacer).
// · En Conducir, el botón «P» dice a qué distancia está el coche si estás lejos; en marcha se esconde. En Coche, una línea.
// · La ruta a pie sale de los mismos servidores que el navegador (Valhalla y, si falla, el OSRM a pie de FOSSGIS). Sin
//   conexión queda la distancia en línea recta.
(() => {
  const $ = s => document.querySelector(s), NOW = () => Date.now();
  const DB = window.VoyagerDB, A = () => window.VoyagerApp, car = () => DB.db().car;
  if (!DB || !$('#dash')) return;
  const N = window.VoyagerNav && window.VoyagerNav._t;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const distM = (a, b) => Math.hypot((a.lat - b.lat) * 110540, (a.lon - b.lon) * 111320 * Math.cos(a.lat * Math.PI / 180));
  const fmtD = m => m < 1000 ? Math.max(10, Math.round(m / 10) * 10) + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',') + ' km';
  const hm = m => { m = Math.max(1, Math.round(m)); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : m + ' min'; };
  const kmh = () => { const f = DB.db().freno; return (f && f.cfg && f.cfg.walkKmh) || 5; };
  const cuando = t => {
    const d = new Date(t), h = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }), dia = x => new Date(x).toDateString();
    return dia(t) === dia(NOW()) ? `hoy a las ${h}` : dia(t) === dia(NOW() - 864e5) ? `ayer a las ${h}` : `el ${d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })} a las ${h}`;
  };
  const P_IC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M9.5 17V7H13a3 3 0 0 1 0 6H9.5"/></svg>';

  // ---------------------------------------------------------------- Botón en Conducir y línea en Coche
  const bl = $('#dash .dov-bl');
  if (bl) bl.insertAdjacentHTML('beforeend', `<button id="apGo" class="dround apgo" aria-label="Dónde está aparcada">${P_IC}<span></span></button>`);
  const go = $('#apGo'), card = $('#parkCard');
  if (card) card.innerHTML = `<button type="button" id="apCard" class="apcard">${P_IC}<span><b>Dónde está aparcada</b><small></small></span></button>`;
  function pinta() {
    const p = car().parked, g = A() && A().gps(), fresco = g && NOW() - g.t < 5 * 60000 ? g : null;
    if (go) {
      const m = p && fresco ? distM(fresco, p) : 0, lejos = m > Math.max(60, (fresco && fresco.acc) || 0) && !(A().obd() || {}).ok;
      const t = lejos ? fmtD(m) : '', s = go.querySelector('span'); if (s.textContent !== t) s.textContent = t;
      go.hidden = !!(fresco && fresco.speed > 10 && NOW() - fresco.t < 15000);
    }
    const c = $('#apCard small'), t = p ? `${p.calle ? p.calle + ' · ' : ''}${cuando(p.t)}` : 'Aún no hay ningún sitio guardado';
    if (c && c.textContent !== t) c.textContent = t;
  }

  // ---------------------------------------------------------------- Pantalla con el mapa
  const hoja = document.createElement('div'); hoja.id = 'apSheet'; hoja.hidden = true;
  hoja.innerHTML = `<div id="apMap"></div><button type="button" class="apx" aria-label="Cerrar">✕</button>
    <div class="appanel"><div class="apnum"><b></b><span></span></div><div class="apwhere"></div><div class="apzona"></div><div class="apmsg" role="status"></div>
    <div class="apbtns"><a class="button apmaps" target="_blank" rel="noopener">Ir con Mapas</a><button type="button" id="apBusca">Dónde aparcar</button><button type="button" id="apHere">Está aquí</button><button type="button" id="apUndo" hidden>Deshacer</button></div></div>`;
  document.body.append(hoja);
  const q = s => hoja.querySelector(s), S = { me: null, watch: null, R: null, busy: false, tryT: 0, fails: 0, n: 0, fit: false, prev: null };
  let map = null, mCar = null, mMe = null, mAcc = null, line = null;

  function mapa() {
    if (typeof L === 'undefined') { q('.apmsg').textContent = 'Sin conexión: no se puede dibujar el mapa.'; return; }
    const p = car().parked;
    if (!map) {
      map = L.map($('#apMap'), { zoomControl: false }).setView(p ? [p.lat, p.lon] : S.me ? [S.me.lat, S.me.lon] : [40.6565, -4.7003], 17);
      map.attributionControl.setPrefix(false);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    }
    map.invalidateSize(false);
    if (p) {
      if (!mCar) mCar = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: 'apcar', iconSize: [34, 34], iconAnchor: [17, 17], html: '<span>P</span>' }), zIndexOffset: 500, interactive: false }).addTo(map);
      mCar.setLatLng([p.lat, p.lon]);
    } else if (mCar) { mCar.remove(); mCar = null; }
    if (S.me) {
      const ll = [S.me.lat, S.me.lon];
      if (!mMe) { mAcc = L.circle(ll, { radius: 1, weight: 0, fillColor: '#2f8bff', fillOpacity: .15, interactive: false }).addTo(map); mMe = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#2f8bff', fillOpacity: 1, interactive: false }).addTo(map); }
      mMe.setLatLng(ll); mAcc.setLatLng(ll).setRadius(S.me.acc || 0);
    }
    if (line && line._r !== S.R) { line.remove(); line = null; }
    if (S.R && !line) { line = L.polyline(S.R.pts, { color: '#1a6df0', weight: 6, opacity: .85, interactive: false }).addTo(map); line._r = S.R; }
    // Se encuadra al abrir y al llegar la ruta; después el mapa es tuyo
    const k = S.R ? 2 : S.me && p ? 1 : 0;
    if (!S.fit || k > S.fit - 1) {
      S.fit = k + 1;
      const pts = [...(S.R ? S.R.pts : []), ...(p ? [[p.lat, p.lon]] : []), ...(S.me ? [[S.me.lat, S.me.lon]] : [])];
      if (pts.length > 1) map.fitBounds(pts, { padding: [40, 56], maxZoom: 18, animate: false }); else if (pts.length) map.setView(pts[0], 17, { animate: false });
    }
  }

  // Lo que queda por la línea y a cuánto estás de ella
  function resto() {
    if (!S.R || !S.me) return null;
    const { pts, cum, total } = S.R, kx = 111320 * Math.cos(S.me.lat * Math.PI / 180), ky = 110540; let b = null;
    for (let i = 1; i < pts.length; i++) {
      const ax = (pts[i - 1][1] - S.me.lon) * kx, ay = (pts[i - 1][0] - S.me.lat) * ky, dx = (pts[i][1] - pts[i - 1][1]) * kx, dy = (pts[i][0] - pts[i - 1][0]) * ky, l = dx * dx + dy * dy;
      const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
      if (!b || d < b.off) b = { off: d, m: total - cum[i - 1] - t * (cum[i] - cum[i - 1]) };
    }
    return b;
  }
  function numeros() {
    const p = car().parked, b = q('.apnum b'), s = q('.apnum span'), w = q('.apwhere');
    const Z = p && window.VoyagerAparcar && window.VoyagerAparcar.resumen(p.lat, p.lon, NOW(), p.acc); q('.apzona').innerHTML = Z ? Z.html : '';
    q('.apmaps').hidden = !p; q('#apUndo').hidden = !S.prev;
    if (!p) { b.textContent = 'Sin sitio guardado'; s.textContent = ''; w.textContent = 'Se guarda solo al aparcar con la app abierta. Si estás en el coche, pulsa «Está aquí».'; return; }
    q('.apmaps').href = `https://maps.apple.com/?daddr=${p.lat},${p.lon}&dirflg=w`;
    w.innerHTML = `${p.calle ? '<b>' + esc(p.calle) + '</b> · ' : ''}${p.man ? 'Guardada' : 'Aparcada'} ${cuando(p.t)}${p.q ? ' · sitio aproximado' : ''}`;
    if (!S.me) { b.textContent = 'Buscándote…'; s.textContent = ''; return; }
    const recta = distM(S.me, p), r = resto();
    if (recta < Math.max(15, Math.min(30, S.me.acc || 0))) { b.textContent = 'Estás al lado'; s.textContent = ''; }
    else if (r) { b.textContent = hm(r.m / 1000 / kmh() * 60); s.textContent = `${fmtD(r.m)} andando`; }
    else { b.textContent = fmtD(recta); s.textContent = S.busy ? 'en línea recta · calculando la ruta…' : 'en línea recta'; }
  }

  async function pide(url) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 12000);
    try { const r = await fetch(url, { signal: ac.signal }); if (!r.ok) throw new Error('ruta ' + r.status); return await r.json(); } finally { clearTimeout(t); }
  }
  async function rutaPie(a, b) {
    const c = x => +x.toFixed(6);
    try {
      const j = await pide('https://valhalla1.openstreetmap.de/route?json=' + encodeURIComponent(JSON.stringify({ locations: [{ lat: c(a.lat), lon: c(a.lon) }, { lat: c(b.lat), lon: c(b.lon) }], costing: 'pedestrian', format: 'osrm', directions_options: { language: 'es-ES', units: 'kilometers' } })));
      const R = N.parseRoute(j, 6, 'valhalla'); if (R) return R;
    } catch {}
    const R = N.parseRoute(await pide(`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${c(a.lon)},${c(a.lat)};${c(b.lon)},${c(b.lat)}?steps=true&overview=full&geometries=geojson`), 5, 'osrm');
    if (!R) throw new Error('sin ruta'); return R;
  }
  async function ruta() {
    const p = car().parked; if (!p || !S.me || S.busy || !N || hoja.hidden) return;
    const r = resto(), fuera = r && r.off > 35 + Math.min(30, S.me.acc || 0);
    if ((S.R && !fuera) || distM(S.me, p) < 30 || NOW() - S.tryT < (S.fails ? 20000 : 10000)) return;
    const n = S.n; S.busy = true; S.tryT = NOW(); numeros();
    try {
      const R = await rutaPie(S.me, p); if (n !== S.n) return;
      S.R = R; S.fails = 0; q('.apmsg').textContent = '';
    } catch { if (n !== S.n) return; S.fails++; q('.apmsg').textContent = 'No he podido calcular la ruta. Lo sigo intentando.'; }
    finally { if (n === S.n) { S.busy = false; if (!hoja.hidden) { mapa(); numeros(); } } }
  }
  const nueva = () => { S.n++; S.R = null; S.busy = false; S.tryT = 0; S.fails = 0; S.fit = false; };   // otro sitio: ruta nueva
  function aqui(pos) {
    const c = pos.coords; S.me = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, t: pos.timestamp || NOW() };
    if (c.speed != null && c.speed * 3.6 > 15) { cerrar(); return; }   // conduciendo, fuera
    if (/^(Sin permiso|Sin señal)/.test(q('.apmsg').textContent)) q('.apmsg').textContent = '';
    mapa(); numeros(); ruta();
  }
  function abrir() {
    if (!hoja.hidden) return;
    const g = A() && A().gps(); S.me = g && NOW() - g.t < 2 * 60000 ? { lat: g.lat, lon: g.lon, acc: g.acc, t: g.t } : null;
    nueva(); hoja.hidden = false; q('.apmsg').textContent = '';
    mapa(); numeros(); ruta();
    if (navigator.geolocation) S.watch = navigator.geolocation.watchPosition(aqui, e => { if (!S.me) { q('.apnum b').textContent = 'No sé dónde estás'; } q('.apmsg').textContent = e && e.code === 1 ? 'Sin permiso de ubicación: el coche sale en el mapa, pero no puedo calcular la ruta.' : 'Sin señal GPS. Prueba al aire libre.'; }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
  }
  function cerrar() {
    if (hoja.hidden) return;
    hoja.hidden = true; if (S.watch != null) navigator.geolocation.clearWatch(S.watch); S.watch = null; S.n++;
    if (A() && A().walkDone) A().walkDone(); pinta();
  }

  // «Está aquí»: at = cuándo se cambió a mano, para que al sincronizar no vuelva el sitio de antes
  function pon(p) { car().parked = p; DB.save(); nueva(); mapa(); numeros(); ruta(); pinta(); }
  q('#apHere').onclick = () => {
    const m = S.me; if (!m || NOW() - m.t > 60000 || m.acc > 60) { q('.apmsg').textContent = 'El GPS aún no sabe bien dónde estás. Espera unos segundos y prueba otra vez.'; return; }
    S.prev = car().parked || null; q('.apmsg').textContent = '';
    pon({ lat: +m.lat.toFixed(6), lon: +m.lon.toFixed(6), t: NOW(), at: NOW(), acc: Math.round(m.acc), man: 1 });
  };
  q('#apUndo').onclick = () => { const v = S.prev; if (!v) return; S.prev = null; pon({ ...v, at: NOW() }); };
  q('#apBusca').hidden = !window.VoyagerAparcar; q('#apBusca').onclick = () => window.VoyagerAparcar.abrir();
  q('.apx').onclick = cerrar;
  if (go) go.onclick = abrir;
  if (card) $('#apCard').onclick = abrir;
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', cerrar));
  window.addEventListener('voyager-parked', () => { S.prev = null; pinta(); if (!hoja.hidden) { nueva(); mapa(); numeros(); ruta(); } });
  window.addEventListener('voyager-gps', pinta); window.addEventListener('voyager-tab', pinta);
  setInterval(pinta, 5000); pinta();

  window.VoyagerAparcado = { abrir, cerrar, _t: { S, resto, rutaPie } };
})();
