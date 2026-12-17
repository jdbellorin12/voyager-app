// Mapa de calidad de las calles (v50, punto 17 del plan, Jesús 2/12 y 9/12/2026).
// Con el iPhone sujeto en el coche, cada 25 m recorridos se mide cuánto se sacude arriba y abajo (sensor de
// movimiento) y se corrige por la velocidad (a más velocidad, más sacude la misma calle). Cada trozo de
// calle (~25 m) guarda sus pasadas, así se ve en un mapa de colores (liso → muy duro), qué calles son las
// más duras y cómo cambian con el tiempo: tramos que empeoran o mejoran, baches nuevos y baches que ya no
// se notan (¿arreglados?). Todo se queda en tus datos privados (nunca en el repositorio público).
(() => {
  const $ = s => document.querySelector(s);
  const NOW = () => Date.now();
  const DB = () => window.VoyagerDB, db = () => DB() && DB().db(), save = () => DB() && DB().save();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const distM = (la1, lo1, la2, lo2) => { const r = Math.PI / 180, x = (lo2 - lo1) * r * Math.cos((la1 + la2) / 2 * r), y = (la2 - la1) * r; return Math.hypot(x, y) * 6371000; };
  const fmt = (n, d = 1) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d });
  const STEP = 25;                                   // metros por medida
  const key = (lat, lon) => `${Math.round(lat / 0.00022)}_${Math.round(lon / 0.0003)}`;   // ~25 m × 25 m en Ávila
  const MAXCELLS = 3000, MAXPASS = 8;

  // ---------------------------------------------------------------- Medir
  const M = { up: null, sq: 0, n: 0, dist: 0, kmhSum: 0, kmhN: 0, last: null, lat: 0, lon: 0, dirty: false, trip: {} };
  window.addEventListener('devicemotion', e => {
    const a = e.acceleration, g = e.accelerationIncludingGravity; if (!a || a.x == null || !g || g.x == null) return;
    const gx = g.x - a.x, gy = g.y - a.y, gz = g.z - a.z, n = Math.hypot(gx, gy, gz); if (n < 5) return;
    M.up = M.up ? M.up.map((v, i) => v * 0.98 + [gx, gy, gz][i] / n * 0.02) : [gx / n, gy / n, gz / n];
    const av = a.x * M.up[0] + a.y * M.up[1] + a.z * M.up[2];   // sacudida arriba-abajo
    if (!M.last) return;
    M.sq += Math.min(av * av, 400); M.n++;
  });
  window.addEventListener('voyager-gps', e => {
    const g = e.detail; if (!g || g.lat == null) return;
    const tr = window.VoyagerApp && window.VoyagerApp.trip();
    const ok = tr && g.speed != null && g.speed >= 12 && (g.acc == null || g.acc < 25);
    if (!ok) { reset(); return; }
    if (M.last) { const d = distM(M.last.lat, M.last.lon, g.lat, g.lon); if (d > 80) { reset(); return; } M.dist += d; M.lat += g.lat * d; M.lon += g.lon * d; }
    M.last = { lat: g.lat, lon: g.lon }; M.kmhSum += g.speed; M.kmhN++;
    if (M.dist >= STEP) {
      if (M.n >= 15) {
        const kmh = M.kmhSum / M.kmhN, rms = Math.sqrt(M.sq / M.n), r = rms * Math.sqrt(30 / Math.max(15, kmh));
        add(M.lat / M.dist, M.lon / M.dist, Math.round(r * 100) / 100, tr);
      }
      M.sq = 0; M.n = 0; M.dist = 0; M.lat = 0; M.lon = 0; M.kmhSum = 0; M.kmhN = 0;
    }
  });
  function reset() { M.last = null; M.sq = 0; M.n = 0; M.dist = 0; M.lat = 0; M.lon = 0; M.kmhSum = 0; M.kmhN = 0; }

  function add(lat, lon, r, tr) {
    const d = db(); if (!d) return;
    const R = d.roads = d.roads || {}, k = key(lat, lon), t = Math.round(NOW() / 60000);   // minutos
    let c = R[k];
    if (!c) { c = R[k] = { la: +lat.toFixed(5), lo: +lon.toFixed(5), n: 0, r: 0, p: [] }; }
    const T = window.VoyagerTurn, g = window.VoyagerApp && window.VoyagerApp.gps(), st = T && T.street && T.mapReady && T.mapReady() && g ? T.street(g) : null;
    if (st && st.name && st.d < 15) c.s = st.name;
    // la misma pasada (mismo viaje, menos de 2 min): se junta con la anterior
    const lastP = c.p[c.p.length - 1];
    if (lastP && M.trip[k] && t - lastP[0] <= 2) lastP[1] = Math.round((lastP[1] + r) / 2 * 100) / 100;
    else { c.p.push([t, r]); c.n++; if (c.p.length > MAXPASS) c.p.shift(); }
    M.trip[k] = 1;
    c.r = Math.round(c.p.reduce((a, x) => a + x[1], 0) / c.p.length * 100) / 100;
    c.t = t;
    // resumen del viaje
    const s = tr.rough = tr.rough || { n: 0, sum: 0, hard: 0 };
    s.n++; s.sum = Math.round((s.sum + r) * 100) / 100;
    if (r >= (Q || levels()).p93) s.hard++;
    M.dirty = true;
    const keys = Object.keys(R);
    if (keys.length > MAXCELLS) keys.sort((a, b) => (R[a].t || 0) - (R[b].t || 0)).slice(0, keys.length - MAXCELLS).forEach(x => delete R[x]);
  }
  window.addEventListener('voyager-trip-end', () => { M.trip = {}; reset(); if (M.dirty) { M.dirty = false; save(); Q = null; render(); } });
  setInterval(() => { if (M.dirty) { M.dirty = false; save(); } }, 60000);

  // ---------------------------------------------------------------- Qué tal está cada tramo
  let Q = null;   // límites de los colores, sacados de tus propias calles
  function levels() {
    const R = (db() && db().roads) || {}, v = Object.values(R).map(c => c.r).filter(x => x > 0).sort((a, b) => a - b);
    const pc = q => v[Math.min(v.length - 1, Math.floor(q * v.length))];
    // con pocas medidas, unos límites fijos; con muchas, los de tus calles (lo duro es «duro para Ávila»)
    Q = v.length >= 60 ? { p50: pc(0.5), p80: pc(0.8), p93: pc(0.93) } : { p50: 0.6, p80: 1.0, p93: 1.6 };
    return Q;
  }
  const LV = [['liso', '#2e9d58'], ['normal', '#9bc53d'], ['duro', '#f29900'], ['muy duro', '#d93025']];
  const level = r => { const q = Q || levels(); return r < q.p50 ? 0 : r < q.p80 ? 1 : r < q.p93 ? 2 : 3; };
  // Cambios: con 4 pasadas o más, las 2 últimas contra las anteriores
  function trend(c) {
    if (!c.p || c.p.length < 4) return null;
    const old = c.p.slice(0, -2), nw = c.p.slice(-2), a = old.reduce((s, x) => s + x[1], 0) / old.length, b = (nw[0][1] + nw[1][1]) / 2;
    if (b > a * 1.4 && level(b) >= 2) return 'peor';
    if (b < a * 0.65 && level(a) >= 2) return 'mejor';
    return null;
  }
  // Baches (los apunta extras.js con los golpes fuertes): nuevos y que ya no se notan
  function bumpState(b) {
    const R = (db() && db().roads) || {}, c = R[key(b.lat, b.lon)]; if (!c || !c.p) return null;
    if (b.first) { const before = c.p.filter(x => x[0] * 60000 < b.first - 3600000).length; if (before >= 3 && NOW() - b.first < 30 * 864e5) return 'nuevo'; }
    if (b.n >= 2 && b.last) { const after = c.p.filter(x => x[0] * 60000 > b.last + 60000).length; if (after >= 3) return 'arreglado'; }
    return null;
  }
  function summary() {
    const d = db(), R = (d && d.roads) || {}, cells = Object.values(R); levels();
    const byStreet = {};
    for (const c of cells) if (c.s) { const x = byStreet[c.s] = byStreet[c.s] || { n: 0, sum: 0 }; x.n++; x.sum += c.r; }
    const hardest = Object.entries(byStreet).filter(([, x]) => x.n >= 2).map(([s, x]) => ({ s, r: x.sum / x.n, n: x.n })).sort((a, b) => b.r - a.r).slice(0, 6);
    const worse = cells.filter(c => trend(c) === 'peor'), better = cells.filter(c => trend(c) === 'mejor');
    const B = (d && d.bumps) || [], newB = B.filter(b => bumpState(b) === 'nuevo'), fixed = B.filter(b => bumpState(b) === 'arreglado');
    return { cells: cells.length, km: cells.length * STEP / 1000, hardest, worse, better, newB, fixed };
  }

  // ---------------------------------------------------------------- En Viajes
  let map = null, layer = null;
  const names = l => [...new Set(l.map(c => c.s).filter(Boolean))].slice(0, 4).join(', ');
  function render() {
    const head = $('#roadsHead'), list = $('#roadsList'); if (!head || !list) return;
    const S = summary();
    if (!S.cells) { head.innerHTML = '<p class="hint">Aún no hay calles medidas. Con el iPhone sujeto en el coche y un recorrido en marcha, cada 25 m se mide cuánto se sacude (a partir de 12 km/h).</p>'; list.innerHTML = ''; $('#roadsMap').hidden = true; return; }
    head.innerHTML = `<div><b>${S.cells}</b> tramos medidos (unos ${fmt(S.km)} km de calles). ` + LV.map(([n, c]) => `<span class="rq-dot" style="background:${c}"></span>${n}`).join(' ') + '</div>';
    const L = [];
    if (S.hardest.length) L.push('<b>Las calles más duras</b><ol class="rq-list">' + S.hardest.map(h => `<li>${esc(h.s)} <span class="tiny">(${LV[level(h.r)][0]}, ${h.n} tramos)</span></li>`).join('') + '</ol>');
    const ch = [];
    if (S.newB.length) ch.push(`🕳️ ${S.newB.length} ${S.newB.length === 1 ? 'bache nuevo' : 'baches nuevos'} (donde antes pasabas sin golpe)`);
    if (S.fixed.length) ch.push(`✅ ${S.fixed.length} ${S.fixed.length === 1 ? 'bache que ya no se nota' : 'baches que ya no se notan'} (¿arreglados?)`);
    if (S.worse.length) ch.push(`⬆️ ${S.worse.length} tramos peor que antes${names(S.worse) ? ': ' + esc(names(S.worse)) : ''}`);
    if (S.better.length) ch.push(`⬇️ ${S.better.length} tramos mejor que antes${names(S.better) ? ': ' + esc(names(S.better)) : ''}`);
    L.push(ch.length ? '<b>Cambios</b><ul class="rq-list">' + ch.map(x => `<li>${x}</li>`).join('') + '</ul>' : '<p class="hint">Cambios con el tiempo: hacen falta 4 pasadas por el mismo tramo para compararlas.</p>');
    list.innerHTML = L.join('');
    draw();
  }
  function draw() {
    const el = $('#roadsMap'), d = db(); if (!el || !window.L || !d || !d.roads) return;
    el.hidden = false;
    if (!map) { map = L.map(el, { zoomControl: true }); L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map); }
    if (layer) map.removeLayer(layer);
    layer = L.layerGroup().addTo(map);
    const pts = [];
    for (const c of Object.values(d.roads)) {
      const lv = level(c.r), tr = trend(c);
      L.circle([c.la, c.lo], { radius: 11, color: LV[lv][1], fillColor: LV[lv][1], fillOpacity: 0.75, weight: tr ? 3 : 0, ...(tr ? { color: tr === 'peor' ? '#7b1fa2' : '#1565c0' } : {}) })
        .bindPopup(`${c.s ? esc(c.s) + ' · ' : ''}${LV[lv][0]}<br>${c.n} ${c.n === 1 ? 'pasada' : 'pasadas'}${tr ? ' · ' + (tr === 'peor' ? 'peor que antes' : 'mejor que antes') : ''}`).addTo(layer);
      pts.push([c.la, c.lo]);
    }
    for (const b of d.bumps || []) { const st = bumpState(b); if (!st) continue;
      L.circleMarker([b.lat, b.lon], { radius: 7, color: st === 'nuevo' ? '#7b1fa2' : '#757575', fillColor: '#fff', fillOpacity: 0.9, weight: 3 })
        .bindPopup(st === 'nuevo' ? 'Bache nuevo' : 'Este bache ya no se nota (¿arreglado?)').addTo(layer); }
    if (pts.length && !draw.fitted) { map.invalidateSize(); map.fitBounds(pts, { padding: [20, 20], maxZoom: 16 }); draw.fitted = el.offsetWidth > 0; }
    setTimeout(() => map.invalidateSize(), 60);
  }
  window.addEventListener('voyager-tab', e => { if (e.detail === 'viajes') { Q = null; render(); } });
  window.addEventListener('voyager-shape', () => { Q = null; });
  window.VoyagerRoads = { render, summary, level: r => LV[level(r)][0], _t: { add, trend, bumpState, key } };
})();
