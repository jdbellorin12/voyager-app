// Nueva organización y aspecto (v37, fase 1 del rediseño):
// · «Conducir»: la calle en 3D a pantalla completa con la Voyager abajo y, encima, solo lo justo
//   (velocidad, marcha y rpm; nombre de la calle, rumbo y tiempo a casa; gasolinera barata y Waze; el aviso
//   de ahora). Deslizando (iPhone) o con «Conducir | Datos» (iPad) se pasa a los datos.
// · INICIALIZAR (v55): OBD, movimiento, micrófono y cámara de uno en uno, solo cuando lo pulsas.
// · Botón «gasolinera barata más cercana»: precios oficiales del Ministerio (gasóleo A) con tus descuentos,
//   teniendo en cuenta lo que cuesta ir hasta ella, y abre Waze.
// · Iconos de «Coche» y resumen de «Colección».
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const A = () => window.VoyagerApp, D = () => window.VoyagerDB && window.VoyagerDB.db();
  const dash = $('#dash'), pages = $('#dPages');
  if (!dash || !pages) return;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt1 = n => (Math.round(n * 10) / 10).toLocaleString('es-ES');
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  // ---------------------------------------------------------------- Páginas: Conducir | Datos
  let page = 0;
  function setPage(i, smooth = true) {
    page = i;
    pages.scrollTo({ left: i * pages.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
    mark();
  }
  function mark() {
    $$('.ddots i').forEach((d, k) => d.classList.toggle('a', k === page));
    $$('.dseg button').forEach((b, k) => b.classList.toggle('a', k === page));
    dash.dataset.page = page;
  }
  let st = null;
  pages.addEventListener('scroll', () => {
    clearTimeout(st);
    st = setTimeout(() => { const i = Math.round(pages.scrollLeft / Math.max(1, pages.clientWidth)); if (i !== page) { page = i; mark(); } }, 60);
  }, { passive: true });
  $$('.dseg button').forEach(b => b.addEventListener('click', () => setPage(+b.dataset.dp)));
  $$('.ddots i').forEach((d, k) => d.addEventListener('click', () => setPage(k)));
  window.addEventListener('resize', () => setPage(page, false));
  window.addEventListener('voyager-tab', e => { if (e.detail === 'conducir') setTimeout(() => setPage(page, false), 30); });

  // ---------------------------------------------------------------- INICIALIZAR (v55, 11/12/2026)
  // Antes cada parte de la app pedía su permiso con el primer toque, todas a la vez (movimiento, micrófono,
  // cámara y Bluetooth): el iPhone solo enseña una ventana cada vez y las demás se perdían, así que había que
  // cerrar y abrir la app varias veces. Ahora al abrir NO se pide nada (para mirar los datos sin agobios) y
  // el botón INICIALIZAR hace los pasos de uno en uno: un toque por paso, primero el OBD porque es lo que
  // más tarda (el coche se va saludando mientras tú das los otros permisos).
  const iosMotion = typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
  const obdOff = () => typeof OBD !== 'undefined' && OBD.supported() && !OBD.isConnected() && !(OBD.connecting && OBD.connecting());
  const STEPS = [
    { id: 'obd', label: 'Conectar el OBD', why: 'Elige «OBDII» en la lista. El coche tarda unos segundos en contestar; mientras, sigue con lo demás.',
      need: () => typeof OBD !== 'undefined' && OBD.supported(),
      done: () => OBD.isConnected(), busy: () => typeof OBD !== 'undefined' && OBD.connecting && OBD.connecting(),
      run: () => $('#btConnect').click() },
    { id: 'mot', label: 'Movimiento (frenadas, giros, baches)', why: 'Pulsa «Permitir».',
      need: () => iosMotion && window.Car3D && window.Car3D.motion,
      done: () => { const m = window.Car3D.motion(); return m.ok || m.asked; },
      run: () => { try { window.Car3D.startMotion(); } catch {} try { window.VoyagerTurn && window.VoyagerTurn.gyroStart(true); } catch {} } },
    { id: 'mic', label: 'Micrófono (oír el intermitente)', why: 'Pulsa «Permitir».',
      need: () => window.VoyagerTurn && window.VoyagerTurn.earWanted(),
      done: () => { const e = window.VoyagerTurn.ear(); return e.on || !!e.err; },
      run: () => window.VoyagerTurn.earStart() },
    { id: 'cam', label: 'Cámara', why: 'Pulsa «Permitir». El iPhone tiene que mirar a la carretera.',
      need: () => window.VoyagerCam && (() => { try { return +localStorage.getItem('voyager.cam') > 0; } catch { return false; } })(),
      done: () => window.VoyagerCam.on() || !!window.VoyagerCam.err(),
      run: () => window.VoyagerCam.start() },
  ];
  const pending = () => STEPS.filter(s => { try { return s.need() && !s.done(); } catch { return false; } });
  const initDlg = document.createElement('dialog');
  initDlg.id = 'initDlg'; initDlg.className = 'initdlg';
  document.body.appendChild(initDlg);
  function paintInit() {
    if (!initDlg.open) return;
    const list = STEPS.filter(s => { try { return s.need(); } catch { return false; } });
    const next = pending().find(s => !(s.busy && s.busy()));
    const row = s => { let st = '○', c = ''; try { if (s.busy && s.busy()) { st = '⏳'; c = 'busy'; } else if (s.done()) { st = '✓'; c = 'ok'; } } catch {}
      return `<li class="${c}${s === next ? ' next' : ''}"><b>${st}</b> ${s.label}</li>`; };
    const obdMsg = (() => { const t = $('#btStatus'); return t && !t.hidden && t.textContent ? t.textContent.split('\n')[0] : ''; })();
    const html = `<h3>Inicializar</h3><ol class="initsteps">${list.map(row).join('')}</ol>`
      + (obdMsg ? `<p class="initobd">${obdMsg}</p>` : '')
      + (next ? `<p class="initwhy">${next.why}</p><button class="primary initgo">${next.label}</button>`
              : `<p class="initwhy">${pending().length ? 'Esperando a que conteste el coche…' : 'Todo listo ✓'}</p>`)
      + `<button class="initno">${pending().length ? 'Ahora no' : 'Cerrar'}</button>`;
    if (html === initDlg._html) return;   // sin cambios: no rehacer (un toque a medias no se pierde)
    initDlg._html = html; initDlg.innerHTML = html;
    const go = initDlg.querySelector('.initgo');
    if (go) go.addEventListener('click', () => { try { next.run(); } catch {} setTimeout(paintInit, 300); });
    initDlg.querySelector('.initno').addEventListener('click', () => initDlg.close());
  }
  function openInit() { initDlg._html = null; if (!initDlg.open) initDlg.showModal(); paintInit(); }
  function permHint() {
    // donde no hace falta permiso (no es iPhone/iPad), el movimiento se enciende solo
    if (!iosMotion && window.Car3D && window.Car3D.motion && !window.Car3D.motion().asked) { try { window.Car3D.startMotion(); window.VoyagerTurn && window.VoyagerTurn.gyroStart(); } catch {} }
    const p = $('#dPerm'); if (!p) return;
    const n = pending().length;
    p.hidden = dash.hidden || !n;
    if (!p.hidden) p.textContent = 'INICIALIZAR';
    if (initDlg.open) { paintInit(); if (!n) setTimeout(() => { if (!pending().length) initDlg.close(); }, 1500); }
  }
  $('#dPerm').addEventListener('click', openInit);
  if (typeof OBD !== 'undefined') OBD.on(() => setTimeout(permHint, 50));
  setInterval(permHint, 1000);
  window.VoyagerInit = { open: openInit, pending: () => pending().map(s => s.id) };

  // ---------------------------------------------------------------- Rumbo y tiempo a casa
  const DIRS = [['N', '↑'], ['NE', '↗'], ['E', '→'], ['SE', '↘'], ['S', '↓'], ['SO', '↙'], ['O', '←'], ['NO', '↖']];
  let lastHead = null, eta = null;
  const home = () => { const d = D(); return d && (d.destinations || []).find(x => /\bcasa\b/i.test(x.name)); };
  async function updateEta(g) {
    const h = home(); if (!h || !g || !window.VoyagerTurn) { eta = null; return; }
    if (eta && Date.now() - eta.t < 120000 && eta.q === h.query) return;
    eta = Object.assign(eta || {}, { t: Date.now(), q: h.query });
    try {
      const to = await window.VoyagerTurn.geocode(h.query); if (!to) return;
      const km = A().distKm(g.lat, g.lon, to.lat, to.lon);
      if (km < 0.25) { eta = { t: Date.now(), q: h.query, min: 0 }; return; }
      const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${g.lon.toFixed(5)},${g.lat.toFixed(5)};${to.lon.toFixed(5)},${to.lat.toFixed(5)}?overview=false`);
      const j = await r.json();
      const s = j && j.routes && j.routes[0] && j.routes[0].duration;
      if (s != null) eta = { t: Date.now(), q: h.query, min: Math.max(1, Math.round(s * 1.15 / 60)) };   // OSRM va algo optimista en ciudad
    } catch { eta = { t: Date.now() - 60000, q: h.query }; }
  }
  function headText() {
    const g = A() && A().gps();
    if (g && g.heading != null && (g.speed == null || g.speed > 3)) lastHead = g.heading;
    const parts = [];
    if (lastHead != null) { const d = DIRS[Math.round(lastHead / 45) % 8]; parts.push(`${d[0]} ${d[1]}`); }
    if (eta && eta.min != null) parts.push(eta.min === 0 ? 'en casa' : `a casa ${eta.min} min`);
    return parts.join(' · ');
  }
  setInterval(() => {
    if (dash.hidden) return;
    const g = A() && A().gps();
    if (g && Date.now() - g.t < 10000 && (g.speed || 0) > 3) updateEta(g);
    const el = $('#dHead'), t = headText(); if (el.textContent !== t) el.textContent = t;
    const c = $('#dashCompass'); if (c && lastHead != null) c.style.transform = `rotate(${-lastHead}deg)`;
  }, 1000);

  // ---------------------------------------------------------------- Gasolinera barata más cercana
  const API = 'https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/';
  const GAS_KEY = 'voyager.gasList';
  const num = s => s ? parseFloat(String(s).replace(',', '.')) : NaN;
  let gasMem = null, gasBusy = null;
  const gasFresh = () => { const c = gasMem || (gasMem = lsGet(GAS_KEY, null)); return c && Date.now() - c.t < 3 * 3600000 ? c : null; };
  async function gasLoad() {
    if (gasFresh()) return gasFresh();
    if (gasBusy) return gasBusy;
    gasBusy = (async () => {
      const r = await fetch(API, { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      // Solo lo necesario (gasóleo A) para guardarlo en el aparato unas horas
      const list = (j.ListaEESSPrecio || []).map(s => [s['Rótulo'], +num(s['Latitud']).toFixed(5), +num(s['Longitud (WGS84)']).toFixed(5), num(s['Precio Gasoleo A']), s['Dirección'], s['Municipio']])
        .filter(x => !isNaN(x[3]) && !isNaN(x[1]) && !isNaN(x[2]));
      gasMem = { t: Date.now(), fecha: j.Fecha || '', list };
      lsSet(GAS_KEY, gasMem);
      return gasMem;
    })();
    try { return await gasBusy; } finally { gasBusy = null; }
  }
  // La mejor no es solo la más barata: se suma lo que cuesta ir y volver hasta ella (unos 8,5 L/100 km)
  function bestGas(c, g) {
    const app = A(), L = 40;
    const near = c.list.map(x => {
      const d = app.distKm(g.lat, g.lon, x[1], x[2]); if (d > 15) return null;
      const disc = app.discount(x[0], x[3]);
      const trip = d * 2 * 1.25 * 0.085 * disc.price;
      return { name: x[0], lat: x[1], lon: x[2], p: x[3], final: disc.price, why: disc.why, addr: x[4], town: x[5], d, cost: disc.price * L + trip };
    }).filter(Boolean).sort((a, b) => a.cost - b.cost);
    return near;
  }
  const brand = n => String(n || '').toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase());
  function openWaze(s) {
    // se abre como un enlace de verdad para que la app apunte el destino (ruta e intermitentes)
    const a = document.createElement('a'); a.href = A().wazeLL(s.lat, s.lon); a.target = '_blank'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  }
  function tip(html, ms = 9000) {
    const el = $('#dTip'); el.innerHTML = html; el.hidden = false;
    clearTimeout(tip.t); tip.t = setTimeout(() => { el.hidden = true; }, ms);
  }
  function sheet(html) {
    const s = $('#dSheet'); s.innerHTML = `<div class="dsheet-in"><button class="dsheet-x" aria-label="Cerrar">✕</button>${html}</div>`; s.hidden = false;
  }
  $('#dSheet').addEventListener('click', e => {
    if (e.target.id === 'dSheet' || e.target.closest('.dsheet-x') || e.target.closest('a[href*="waze.com"]')) setTimeout(() => { $('#dSheet').hidden = true; }, 50);
    const b = e.target.closest('[data-gas]'); if (b && lastGas[+b.dataset.gas]) openWaze(lastGas[+b.dataset.gas]);
  });
  let lastGas = [];
  const gasLine = (s, i) => `<button class="gasrow" data-gas="${i}"><b>${esc(brand(s.name))}</b><span>${s.final.toFixed(3).replace('.', ',')} €/L · ${fmt1(s.d)} km${s.why ? ' · ' + esc(s.why) : ''}</span></button>`;
  $('#dCheap').addEventListener('click', async () => {
    const g = A() && A().gps();
    if (!g) { tip('⛽ Esperando al GPS para saber dónde estás…'); return; }
    const c = gasFresh();
    if (c) {
      // Con los precios ya en el aparato: Waze al momento (en el mismo toque, para que el navegador lo deje abrir)
      lastGas = bestGas(c, g);
      if (!lastGas.length) { tip('⛽ No hay gasolineras con gasoil a menos de 15 km.'); return; }
      const s = lastGas[0];
      tip(`⛽ <b>${esc(brand(s.name))}</b> · ${s.final.toFixed(3).replace('.', ',')} € · ${fmt1(s.d)} km`);
      saveNear(s); openWaze(s); return;
    }
    sheet('<p class="dsmall">Descargando los precios oficiales del Ministerio…</p>');
    try {
      const cc = await gasLoad(); lastGas = bestGas(cc, g);
      if (!lastGas.length) { sheet('<p>No hay gasolineras con gasoil a menos de 15 km.</p>'); return; }
      saveNear(lastGas[0]);
      sheet(`<h3>Gasolinera barata más cercana</h3><p class="dsmall">Gasóleo A, precios del ${esc(cc.fecha)}, con tus descuentos y lo que cuesta ir hasta ella.</p>
        <a class="button primary wazego" href="${A().wazeLL(lastGas[0].lat, lastGas[0].lon)}" target="_blank" rel="noopener">Ir con Waze a ${esc(brand(lastGas[0].name))} · ${lastGas[0].final.toFixed(3).replace('.', ',')} €</a>
        <div class="gaslist">${lastGas.slice(1, 4).map((s, i) => gasLine(s, i + 1)).join('')}</div>`);
    } catch {
      sheet('<p>No se pudieron descargar los precios (¿cobertura?). Prueba otra vez en un momento.</p>');
    }
  });
  function saveNear(s) { const d = D(); if (d && d.car) { d.car.fuelPriceNear = Math.round(s.final * 1000) / 1000; window.VoyagerDB.save(); } }

  // ---------------------------------------------------------------- Waze: destinos
  $('#dWaze').addEventListener('click', () => {
    const d = D(), list = d ? d.destinations || [] : [];
    if (!list.length) { sheet('<h3>Waze</h3><p>Añade tus destinos frecuentes en la pestaña <b>Viajes</b> y aquí los tendrás a un toque.</p>'); return; }
    sheet(`<h3>¿A dónde vamos?</h3>${A().destHtml(false)}`);
  });

  // ---------------------------------------------------------------- Estado arriba («Aparcada · OBD conectado»)
  function topState() {
    const app = A(); if (!app) return;
    const t = app.trip(), g = app.gps(), o = app.obd();
    const moving = g && Date.now() - g.t < 10000 && (g.speed || 0) > 3;
    const s = [moving ? 'En marcha' : t ? 'En un viaje' : 'Aparcada', o.ok ? 'OBD conectado' : 'OBD sin conectar'].join(' · ');
    const el = $('#topState'); if (el && el.textContent !== s) el.textContent = s;
    renderIcons();
  }
  // Iconos de «Estado» en la pestaña Coche (como en la maqueta)
  const ICON = {
    fuel: '<path d="M12 3c3 4 6 7 6 11a6 6 0 01-12 0c0-4 3-7 6-11z"/>',
    km: '<path d="M4 18a8 8 0 1116 0M12 18l4-6"/>',
    temp: '<path d="M10 14V4a2 2 0 014 0v10a4 4 0 11-4 0z"/>',
    ok: '<path d="M5 12l5 5 9-10"/>', bad: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/>',
  };
  const svg = p => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  function renderIcons() {
    const box = $('#carIcons'), d = D(), app = A(); if (!box || !d || !app || $('#tab-coche:not(.active)')) return;
    const trips = (d.trips || []).filter(t => t.fuelL && t.km > 2).slice(0, 10);
    const L = trips.reduce((s, t) => s + t.fuelL, 0), K = trips.reduce((s, t) => s + t.km, 0);
    const km = window.VoyagerDB.km(), live = app.live(), o = app.obd();
    const temp = o.ok && live.coolant != null ? live.coolant : null;
    const bad = (d.dtcHistory || []).filter(h => h.last && Date.now() - new Date(h.last).getTime() < 30 * 86400000).length;
    const html = [
      [ICON.fuel, K > 5 ? fmt1(L / K * 100) + ' L/100' : '— L/100'],
      [ICON.km, km != null ? Math.round(km).toLocaleString('es-ES') + ' km' : '— km'],
      [ICON.temp, temp != null ? temp + '° motor' : '— motor'],
      [bad ? ICON.bad : ICON.ok, bad ? `${bad} avería${bad > 1 ? 's' : ''}` : 'Sin averías'],
    ].map(([p, t], i) => `<div class="${i === 3 && bad ? 'warn' : ''}">${svg(p)}<span>${t}</span></div>`).join('');
    if (box.innerHTML !== html) box.innerHTML = html;
  }
  setInterval(topState, 3000);
  window.addEventListener('voyager-tab', () => { topState(); renderCol(); });

  // ---------------------------------------------------------------- Colección: este mes y lo explorado
  function renderCol() {
    const d = D(), m = $('#colMonth'), x = $('#colExplore'); if (!d || !m || !x) return;
    const diary = d.diary || [], now = new Date(), ym = now.getFullYear() * 12 + now.getMonth();
    const ymOf = t => { const z = new Date(t); return z.getFullYear() * 12 + z.getMonth(); };
    const mine = diary.filter(e => ymOf(e.start) === ym);
    const before = new Set(); diary.filter(e => ymOf(e.start) < ym).forEach(e => (e.cells || []).forEach(c => before.add(c)));
    const fresh = new Set(); mine.forEach(e => (e.cells || []).forEach(c => { if (!before.has(c)) fresh.add(c); }));
    const all = new Set(); diary.forEach(e => (e.cells || []).forEach(c => all.add(c)));
    const km = mine.reduce((s, e) => s + (e.km || 0), 0), mins = mine.reduce((s, e) => s + (e.mins || 0), 0);
    const tile = (v, l) => `<div class="dtile"><b>${v}</b><span>${l}</span></div>`;
    const mes = now.toLocaleDateString('es-ES', { month: 'long' });
    m.innerHTML = mine.length ? `<div class="dtiles">${tile(mine.length, mine.length === 1 ? 'viaje' : 'viajes')}${tile(fmt1(km), 'km')}
      ${tile(mins >= 60 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min', 'al volante')}${tile(fresh.size, fresh.size === 1 ? 'zona nueva' : 'zonas nuevas')}</div>`
      : `<p class="hint" style="margin:0">Aún no hay viajes en ${mes}. Se apuntan solos al conducir con la app abierta.</p>`;
    x.innerHTML = all.size ? `<div class="dtiles">${tile(all.size, 'zonas de 1 km recorridas')}${tile(diary.length, 'viajes en el diario')}</div>
      <p class="hint">Cada zona de 1 km por la que pasas por primera vez cuenta como descubierta. El mapa de cada mes está en <b>Viajes › Diario</b>.</p>`
      : '<p class="hint" style="margin:0">Cuando termines recorridos, aquí irás viendo lo que has explorado.</p>';
  }
  renderCol(); topState();
})();
