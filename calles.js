// Mapa de calidad de las calles (v50, punto 17 del plan, Jesús 2/12 y 9/12/2026).
// Con el iPhone sujeto en el coche, cada 25 m recorridos se mide cuánto se sacude arriba y abajo (sensor de
// movimiento) y se corrige por la velocidad (a más velocidad, más sacude la misma calle). Cada trozo de
// calle (~25 m) guarda sus pasadas, así se ve en un mapa de colores (liso → muy duro), qué calles son las
// más duras y cómo cambian con el tiempo: tramos que empeoran o mejoran, baches nuevos y baches que ya no
// se notan (¿arreglados?). Todo se queda en tus datos privados (nunca en el repositorio público).
// v76 (Jesús 16/12/2026): las calles de ADOQUÍN vibran siempre muchísimo aunque estén bien. Se reconocen por el
// mapa (firme sett/cobblestone/paving_stones…), por una vibración alta y constante, o porque tú lo dices en el
// mapa; llevan su propio color y se comparan solo con otras de adoquín: «adoquín malo» solo si vibra bastante
// más de lo normal para ser adoquín o tiene golpes sueltos (un adoquín hundido).
(() => {
  const $ = s => document.querySelector(s);
  const NOW = () => Date.now();
  const DB = () => window.VoyagerDB, db = () => DB() && DB().db(), save = () => DB() && (DB().saveRoads || DB().save)();   // v83: los tramos van al almacén grande del aparato
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const distM = (la1, lo1, la2, lo2) => { const r = Math.PI / 180, x = (lo2 - lo1) * r * Math.cos((la1 + la2) / 2 * r), y = (la2 - la1) * r; return Math.hypot(x, y) * 6371000; };
  const fmt = (n, d = 1) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d });
  const STEP = 25;                                   // metros por medida
  const key = (lat, lon) => `${Math.round(lat / 0.00022)}_${Math.round(lon / 0.0003)}`;   // ~25 m × 25 m en Ávila
  const MAXPASS = 8;
  const ADOQ = /^(sett|cobblestone|unhewn_cobblestone|paving_stones|pebblestone|stone|grass_paver)$/;
  const surfOf = tags => { const s = tags && tags.surface; return !s ? '' : ADOQ.test(s) ? 'ad' : 'as'; };   // 'ad' adoquín, 'as' otro firme, '' el mapa no lo dice

  // ---------------------------------------------------------------- Medir
  const M = { up: null, sq: 0, pk: 0, n: 0, dist: 0, kmhSum: 0, kmhN: 0, last: null, lat: 0, lon: 0, dirty: false, trip: {} };
  window.addEventListener('devicemotion', e => {
    const a = e.acceleration, g = e.accelerationIncludingGravity; if (!a || a.x == null || !g || g.x == null) return;
    const gx = g.x - a.x, gy = g.y - a.y, gz = g.z - a.z, n = Math.hypot(gx, gy, gz); if (n < 5) return;
    M.up = M.up ? M.up.map((v, i) => v * 0.98 + [gx, gy, gz][i] / n * 0.02) : [gx / n, gy / n, gz / n];
    const av = a.x * M.up[0] + a.y * M.up[1] + a.z * M.up[2];   // sacudida arriba-abajo
    if (!M.last) return;
    const a2 = Math.min(av * av, 400); M.sq += a2; if (a2 > M.pk) M.pk = a2; M.n++;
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
        // pico / media: el adoquín da sacudidas parejas (≈3); un bache o un adoquín hundido, un golpe suelto (5 o más)
        const cf = rms > 0.05 ? Math.round(Math.sqrt(M.pk) / rms * 10) / 10 : 0;
        add(M.lat / M.dist, M.lon / M.dist, Math.round(r * 100) / 100, tr, cf);
      }
      M.sq = 0; M.pk = 0; M.n = 0; M.dist = 0; M.lat = 0; M.lon = 0; M.kmhSum = 0; M.kmhN = 0;
    }
  });
  function reset() { M.last = null; M.sq = 0; M.pk = 0; M.n = 0; M.dist = 0; M.lat = 0; M.lon = 0; M.kmhSum = 0; M.kmhN = 0; }

  function add(lat, lon, r, tr, cf) {
    const d = db(); if (!d) return;
    const R = d.roads = d.roads || {}, k = key(lat, lon), t = Math.round(NOW() / 60000);   // minutos
    let c = R[k];
    if (!c) { c = R[k] = { la: +lat.toFixed(5), lo: +lon.toFixed(5), n: 0, r: 0, p: [] }; ST = null; }
    const T = window.VoyagerTurn, g = window.VoyagerApp && window.VoyagerApp.gps(), st = T && T.street && T.mapReady && T.mapReady() && g ? T.street(g) : null;
    if (st && st.name && st.d < 15) { if (c.s !== st.name) ST = null; c.s = st.name; c.sf = surfOf(st.tags); }
    feel(st && st.d < 15 ? st.name || '' : null, r, cf);
    // la misma pasada (mismo viaje, menos de 2 min): se junta con la anterior
    const lastP = c.p[c.p.length - 1];
    if (lastP && M.trip[k] && t - lastP[0] <= 2) { lastP[1] = Math.round((lastP[1] + r) / 2 * 100) / 100; if (cf) lastP[2] = Math.max(lastP[2] || 0, cf); }
    else { c.p.push(cf ? [t, r, cf] : [t, r]); c.n++; if (c.p.length > MAXPASS) c.p.shift(); }
    M.trip[k] = 1;
    c.r = Math.round(c.p.reduce((a, x) => a + x[1], 0) / c.p.length * 100) / 100;
    c.t = t;
    // resumen del viaje
    const s = tr.rough = tr.rough || { n: 0, sum: 0, hard: 0 };
    if (kind(c) === 'ad') { s.ad = (s.ad || 0) + 1; if (cellLevel(c).bad) s.adBad = (s.adBad || 0) + 1; }   // el adoquín, aparte
    else { s.n++; s.sum = Math.round((s.sum + r) * 100) / 100; if (r >= (Q || levels()).p93) s.hard++; }
    M.dirty = true;
  }
  window.addEventListener('voyager-trip-end', () => { M.trip = {}; reset(); if (M.dirty) { M.dirty = false; save(); Q = null; render(); } setTimeout(fillSurf, 3000); });
  setInterval(() => { if (M.dirty) { M.dirty = false; save(); } }, 60000);

  // ---------------------------------------------------------------- Qué tal está cada tramo
  // ¿Asfalto o adoquín? Manda lo que tú digas para esa calle; luego el mapa; si el mapa no lo sabe, la vibración:
  // alta (≥ VIB) en todas las pasadas (al menos 2) o en casi toda la calle o ese trozo, y pareja (sin picos sueltos).
  const VIB = 1.2;
  const own = () => (db() && db().roadSurf) || {};
  const VIBL = 1.1;   // v84: para aprender una calle entera basta algo menos, porque cuentan muchas medidas a la vez
  const evenL = cs => { const cf = cs.flatMap(c => (c.p || []).map(x => x[2])).filter(Boolean); return !cf.length || cf.filter(x => x < 4.5).length >= cf.length / 2; };
  let ST = null, stR = null;   // tramos medidos de cada calle (se rehace al medir un tramo nuevo)
  function streetCells(s) {
    const R = (db() && db().roads) || {};
    if (!ST || R !== stR) { ST = {}; stR = R; for (const c of Object.values(R)) if (c.s) (ST[c.s] = ST[c.s] || []).push(c); }
    return ST[s] || [];
  }
  // v84 (Jesús 22/12/2026): la app aprende sola qué calles son de adoquín, aunque el mapa no lo diga o diga asfalto.
  // Cuentan las medidas de esa calle a menos de 60 m (una calle puede ser de adoquín solo a trozos) y las de toda la
  // calle. Si el mapa dice que es asfalto se piden más pruebas, porque un asfalto muy roto también vibra.
  // Probado con sus 10.870 tramos: reconoce 118 de los 136 que el mapa ya da como adoquín.
  const share = cs => { let n = 0, hi = 0; for (const c of cs) for (const x of c.p || []) { n++; if (x[1] >= VIBL) hi++; } return { n, q: n ? hi / n : 0 }; };
  function learned(s, lat, lon, sf) {
    const all = streetCells(s); if (all.length < 2) return false;
    const N = sf === 'as' ? 5 : 3, Q0 = sf === 'as' ? 0.8 : 0.75;
    const near = all.filter(c => distM(c.la, c.lo, lat, lon) < 60), a = share(near);
    if (near.length >= 2 && a.n >= N && a.q >= Q0 && evenL(near)) return true;
    if (near.length && a.q < 0.5) return false;                         // justo aquí no vibra: este trozo no lo es
    const b = share(all); return all.length >= 3 && b.n >= N && b.q >= Q0 && evenL(all);
  }
  const even = c => { const cf = c.p.map(x => x[2]).filter(Boolean); return !cf.length || cf.filter(x => x < 4.5).length >= cf.length / 2; };
  function kind(c) {
    const o = c.s && own()[c.s]; if (o) return o;
    if (c.sf === 'ad') return 'ad';
    if (c.sf !== 'as' && c.p && c.p.length >= 2 && c.p.every(x => x[1] >= VIB) && even(c)) return 'ad';
    return c.s && c.r >= VIBL * 0.8 && learned(c.s, c.la, c.lo, c.sf) ? 'ad' : 'as';
  }
  // ¿Es de adoquín la calle por la que vas? (para el escenario 3D). Manda lo que tú digas; luego el mapa, lo aprendido y,
  // la primera vez que pasas, lo que se nota ahora mismo: dos medidas seguidas (50 m) altas y parejas.
  const Now = { s: null, v: false };
  function feel(s, r, cf) {
    if (s !== Now.s) { Now.s = s; Now.v = false; Now.hi = 0; Now.lo = 0; Now.rs = []; }
    if (NOW() - (Now.t || 0) > 30000) Now.rs = [];
    Now.rs.push(r); if (Now.rs.length > 3) Now.rs.shift();
    if (r >= 1.3 && !(cf >= 4.5)) { Now.hi++; Now.lo = 0; } else if (r < 1) { Now.lo++; Now.hi = 0; }
    if (Now.hi >= 2) Now.v = true; else if (Now.lo >= 2) Now.v = false;
    Now.t = NOW();
  }
  function cobble(st, lat, lon) {
    if (!st) return false;
    const s = st.name || '', o = s && own()[s]; if (o) return o === 'ad';
    const sf = surfOf(st.tags); if (sf === 'ad') return true;
    if (s && learned(s, lat, lon, sf)) return true;
    return Now.v && Now.s === s && NOW() - Now.t < 30000;
  }
  // v84 (Jesús 22/12/2026): cómo está el asfalto donde vas, para dibujarlo en el 3D: 0 bueno, 1 gastado, 2 roto con baches.
  // Sale de la mediana de los tramos medidos a menos de 45 m (de la misma calle), con las 3 últimas pasadas de cada uno:
  // si arreglan la calle, en un par de pasadas vuelve a verse bien. Un bache notado 3 veces o más también cuenta como roto.
  const WEAR = [0.6, 0.85];
  // La primera vez que pasas por una calle no hay medidas de antes. Entonces, por este orden: lo que se nota ahora mismo
  // (los 2 o 3 últimos tramos, unos 50 m), cómo está el resto de esa calle si ya la conoces en parte, y lo que diga el mapa.
  const SMOOTH = { intermediate: 1, bad: 2, very_bad: 2, horrible: 2, very_horrible: 2, impassable: 2 };
  const grade = v => { v = v.slice().sort((a, b) => a - b); const m = (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2; return m >= WEAR[1] ? 2 : m >= WEAR[0] ? 1 : 0; };
  function guess(name, tags) {
    if (Now.rs && Now.rs.length >= 2 && Now.s === (name || '') && NOW() - Now.t < 30000) return grade(Now.rs);
    const all = name ? streetCells(name).filter(c => c.r > 0) : []; if (all.length >= 4) return grade(all.map(c => c.r));
    return SMOOTH[(tags || {}).smoothness] || 0;
  }
  function wear(lat, lon, name, tags) {
    const R = (db() && db().roads) || {}, i0 = Math.round(lat / 0.00022), j0 = Math.round(lon / 0.0003), v = [];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const c = R[`${i0 + i}_${j0 + j}`];
      if (!c || !c.p || (name && c.s && c.s !== name) || distM(c.la, c.lo, lat, lon) > 45) continue; for (const x of c.p.slice(-3)) v.push(x[1]); }
    let w = v.length >= 2 ? grade(v) : guess(name, tags);
    if (w < 2 && ((db() && db().bumps) || []).some(b => b.n >= 3 && Math.abs(b.lat - lat) < 0.0003 && distM(b.lat, b.lon, lat, lon) < 20 && bumpState(b) !== 'arreglado')) w = 2;
    return w;
  }
  // Las calles que ha aprendido ella sola (ni las dijiste tú ni constan en el mapa)
  function learnedStreets() {
    const out = {}; for (const c of Object.values((db() && db().roads) || {})) if (c.s && c.sf !== 'ad' && !own()[c.s] && kind(c) === 'ad') out[c.s] = (out[c.s] || 0) + 1;
    return Object.entries(out).sort((a, b) => b[1] - a[1]).map(([s, n]) => ({ s, n }));
  }
  let Q = null;   // límites de los colores, sacados de tus propias calles (asfalto con asfalto, adoquín con adoquín)
  function levels() {
    const R = (db() && db().roads) || {}; ST = null;
    const cs = Object.values(R).filter(c => c.r > 0), as = [], ad = [];
    for (const c of cs) (kind(c) === 'ad' ? ad : as).push(c.r);
    const pc = (v, q) => v[Math.min(v.length - 1, Math.floor(q * v.length))];
    as.sort((a, b) => a - b); ad.sort((a, b) => a - b);
    // con pocas medidas, unos límites fijos; con muchas, los de tus calles (lo duro es «duro para Ávila»)
    Q = as.length >= 60 ? { p50: pc(as, 0.5), p80: pc(as, 0.8), p93: pc(as, 0.93) } : { p50: 0.6, p80: 1.0, p93: 1.6 };
    // adoquín: lo normal es la mediana de tus calles de adoquín; malo si vibra un 30 % más (y está en el 15 % peor)
    const m = ad.length >= 15 ? pc(ad, 0.5) : 1.7;
    Q.ad = { m, good: m * 0.85, bad: Math.max(m * 1.3, ad.length >= 15 ? pc(ad, 0.85) : 0) };
    // golpes sueltos en el adoquín: el adoquín ya da golpecitos por todas partes, así que solo cuentan los que
    // se repiten (2 pasadas o más) y son bastante más fuertes que los de costumbre en el adoquín
    const bm = []; for (const b of (db() && db().bumps) || []) { const c = R[key(b.lat, b.lon)]; if (c && kind(c) === 'ad') bm.push(b.mx); }
    bm.sort((a, b) => a - b); Q.adBump = bm.length >= 8 ? pc(bm, 0.5) * 1.4 : 6.5;
    return Q;
  }
  const LV = [['liso', '#2e9d58'], ['normal', '#9bc53d'], ['duro', '#f29900'], ['muy duro', '#d93025']];
  const LVA = [['adoquín bien', '#c8b6a6'], ['adoquín normal', '#8d6e63'], ['adoquín malo', '#a1173c']];
  const level = r => { const q = Q || levels(); return r < q.p50 ? 0 : r < q.p80 ? 1 : r < q.p93 ? 2 : 3; };
  const adLevel = r => { const q = (Q || levels()).ad; return r < q.good ? 0 : r < q.bad ? 1 : 2; };
  function adHits(c) {   // golpes sueltos en un tramo de adoquín
    const q = Q || levels(), B = (db() && db().bumps) || [];
    const hits = B.filter(b => b.n >= 2 && b.mx >= q.adBump && distM(b.lat, b.lon, c.la, c.lo) < 18).length;
    const peaks = (c.p || []).filter(x => x[2] >= 5.5).length;   // pico 5,5 veces la media: golpe, no traqueteo
    return hits + (peaks >= 2 ? 1 : 0);
  }
  // Cómo está un tramo, cada uno con lo suyo
  function cellLevel(c) {
    if (kind(c) === 'ad') { let lv = adLevel(c.r); const h = adHits(c); if (h) lv = 2; return { ad: 1, lv, name: LVA[lv][0], col: LVA[lv][1], bad: lv === 2, hits: h }; }
    const lv = level(c.r); return { ad: 0, lv, name: LV[lv][0], col: LV[lv][1], bad: lv >= 2 };
  }
  // Las celdas antiguas no sabían el firme: se mira en el mapa guardado, poco a poco
  let filling = false;
  function fillSurf() {
    const T = window.VoyagerTurn, R = (db() && db().roads) || {}; if (filling || !T || !T.street) return;
    const todo = Object.values(R).filter(c => c.sf === undefined); if (!todo.length) return;
    filling = true; let i = 0, got = 0;
    const step = () => {
      const end = Math.min(todo.length, i + 120);
      for (; i < end; i++) { const c = todo[i], st = T.street({ lat: c.la, lon: c.lo, heading: null, speed: null });
        if (st && st.d < 15) { c.sf = surfOf(st.tags); if (!c.s && st.name) c.s = st.name; got++; } }
      if (i < todo.length) setTimeout(step, 40); else { filling = false; if (got) { M.dirty = true; Q = null; render(); } }
    };
    step();
  }
  // Cambios: con 4 pasadas o más, las 2 últimas contra las anteriores
  function trend(c) {
    if (!c.p || c.p.length < 4) return null;
    const old = c.p.slice(0, -2), nw = c.p.slice(-2), a = old.reduce((s, x) => s + x[1], 0) / old.length, b = (nw[0][1] + nw[1][1]) / 2;
    const bad = x => kind(c) === 'ad' ? adLevel(x) >= 2 : level(x) >= 2;
    if (b > a * 1.4 && bad(b)) return 'peor';
    if (b < a * 0.65 && bad(a)) return 'mejor';
    return null;
  }
  // Baches (los apunta extras.js con los golpes fuertes): nuevos y que ya no se notan
  function bumpState(b) {
    const R = (db() && db().roads) || {}, c = R[key(b.lat, b.lon)]; if (!c || !c.p) return null;
    if (kind(c) === 'ad' && !(b.n >= 2 && b.mx >= (Q || levels()).adBump)) return null;   // en el adoquín, el traqueteo no es bache
    if (b.first) { const before = c.p.filter(x => x[0] * 60000 < b.first - 3600000).length; if (before >= 3 && NOW() - b.first < 30 * 864e5) return 'nuevo'; }
    if (b.n >= 2 && b.last) { const after = c.p.filter(x => x[0] * 60000 > b.last + 60000).length; if (after >= 3) return 'arreglado'; }
    return null;
  }
  function summary() {
    const d = db(), R = (d && d.roads) || {}, cells = Object.values(R); levels();
    const byStreet = {}, adStreet = {}; let adN = 0;
    for (const c of cells) { const ad = kind(c) === 'ad'; if (ad) adN++; if (!c.s) continue;
      const S = ad ? adStreet : byStreet, x = S[c.s] = S[c.s] || { n: 0, sum: 0, bad: 0 }; x.n++; x.sum += c.r; if (ad && cellLevel(c).bad) x.bad++; }
    const hardest = Object.entries(byStreet).filter(([, x]) => x.n >= 2).map(([s, x]) => ({ s, r: x.sum / x.n, n: x.n })).sort((a, b) => b.r - a.r).slice(0, 6);
    // adoquín en mal estado: calles con algún tramo malo (por vibrar de más o por golpes sueltos)
    const adBad = Object.entries(adStreet).filter(([, x]) => x.bad).map(([s, x]) => ({ s, bad: x.bad, n: x.n, r: x.sum / x.n })).sort((a, b) => b.bad - a.bad || b.r - a.r).slice(0, 6);
    const adNames = Object.keys(adStreet);
    const worse = cells.filter(c => trend(c) === 'peor'), better = cells.filter(c => trend(c) === 'mejor');
    const B = (d && d.bumps) || [], newB = B.filter(b => bumpState(b) === 'nuevo'), fixed = B.filter(b => bumpState(b) === 'arreglado');
    return { cells: cells.length, km: cells.length * STEP / 1000, hardest, worse, better, newB, fixed, adN, adBad, adNames };
  }

  // ---------------------------------------------------------------- En Viajes
  let map = null, layer = null;
  const names = l => [...new Set(l.map(c => c.s).filter(Boolean))].slice(0, 4).join(', ');
  function render() {
    const head = $('#roadsHead'), list = $('#roadsList'); if (!head || !list) return;
    const S = summary();
    if (!S.cells) { head.innerHTML = '<p class="hint">Aún no hay calles medidas. Con el iPhone sujeto en el coche y un recorrido en marcha, cada 25 m se mide cuánto se sacude (a partir de 12 km/h).</p>'; list.innerHTML = ''; $('#roadsMap').hidden = true; return; }
    head.innerHTML = `<div><b>${S.cells}</b> tramos medidos (unos ${fmt(S.km)} km de calles). ` + LV.map(([n, c]) => `<span class="rq-dot" style="background:${c}"></span>${n}`).join(' ') + '</div>'
      + (S.adN ? '<div class="tiny">Adoquín (va aparte, se compara solo con otro adoquín): ' + LVA.map(([n, c]) => `<span class="rq-dot rq-sq" style="background:${c}"></span>${n}`).join(' ') + '</div>' : '');
    const L = [];
    if (S.hardest.length) L.push('<b>Las calles más duras</b> <span class="tiny">(sin contar el adoquín)</span><ol class="rq-list">' + S.hardest.map(h => `<li>${esc(h.s)} <span class="tiny">(${LV[level(h.r)][0]}, ${h.n} tramos)</span></li>`).join('') + '</ol>');
    if (S.adN) L.push(S.adBad.length
      ? '<b>Adoquín en mal estado</b> <span class="tiny">(vibra bastante más de lo normal en adoquín o tiene golpes sueltos)</span><ol class="rq-list">' + S.adBad.map(h => `<li>${esc(h.s)} <span class="tiny">(${h.bad} de ${h.n} tramos)</span></li>`).join('') + '</ol>'
      : `<p class="hint">Adoquín: ${S.adN} tramos${S.adNames.length ? ' (' + esc(S.adNames.slice(0, 4).join(', ')) + (S.adNames.length > 4 ? '…' : '') + ')' : ''}, ninguno peor de lo normal para ser adoquín.</p>`);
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
    if (!map) { map = L.map(el, { zoomControl: true });
      el.addEventListener('click', e => { const b = e.target.closest('[data-rsurf]'); if (b) { setSurf(b.dataset.rs, b.dataset.rsurf); map.closePopup(); } }, true);   // en captura: Leaflet corta los clics del globo
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map); }
    if (layer) map.removeLayer(layer);
    layer = L.layerGroup().addTo(map);
    const pts = [];
    for (const c of Object.values(d.roads)) {
      const v = cellLevel(c), tr = trend(c), o = c.s && own()[c.s];
      const st = { color: v.col, fillColor: v.col, fillOpacity: 0.75, weight: tr ? 3 : 0, ...(tr ? { color: tr === 'peor' ? '#7b1fa2' : '#1565c0' } : {}) };
      // el adoquín, en cuadraditos; el asfalto, en redondeles
      const shape = v.ad ? L.rectangle([[c.la - 0.0001, c.lo - 0.00013], [c.la + 0.0001, c.lo + 0.00013]], st) : L.circle([c.la, c.lo], { radius: 11, ...st });
      const why = v.ad ? (o ? 'adoquín (lo dijiste tú)' : c.sf === 'ad' ? 'adoquín según el mapa' : 'adoquín por cómo vibra') : '';
      const btn = c.s ? `<br><button class="btn small" data-rsurf="${v.ad ? 'as' : 'ad'}" data-rs="${esc(c.s)}">${v.ad ? 'Esta calle no es de adoquín' : 'Esta calle es de adoquín'}</button>`
        + (o ? ` <button class="btn small" data-rsurf="" data-rs="${esc(c.s)}">Que decida el mapa</button>` : '') : '';
      shape.bindPopup(`${c.s ? esc(c.s) + ' · ' : ''}${v.name}${v.hits ? ' · golpes sueltos' : ''}<br>${c.n} ${c.n === 1 ? 'pasada' : 'pasadas'}${tr ? ' · ' + (tr === 'peor' ? 'peor que antes' : 'mejor que antes') : ''}${why ? '<br><span class="tiny">' + why + '</span>' : ''}${btn}`).addTo(layer);
      pts.push([c.la, c.lo]);
    }
    for (const b of d.bumps || []) { const st = bumpState(b); if (!st) continue;
      L.circleMarker([b.lat, b.lon], { radius: 7, color: st === 'nuevo' ? '#7b1fa2' : '#757575', fillColor: '#fff', fillOpacity: 0.9, weight: 3 })
        .bindPopup(st === 'nuevo' ? 'Bache nuevo' : 'Este bache ya no se nota (¿arreglado?)').addTo(layer); }
    if (pts.length && !draw.fitted) { map.invalidateSize(); map.fitBounds(pts, { padding: [20, 20], maxZoom: 16 }); draw.fitted = el.offsetWidth > 0; }
    setTimeout(() => map.invalidateSize(), 60);
  }
  // Tú mandas: «esta calle es (o no es) de adoquín», para toda la calle
  function setSurf(name, v) {
    const d = db(); if (!d || !name) return;
    const o = d.roadSurf = d.roadSurf || {};
    if (v === 'ad' || v === 'as') o[name] = v; else delete o[name];
    d.roadSurfT = NOW(); save(); Q = null; render();
  }
  window.addEventListener('voyager-tab', e => { if (e.detail === 'viajes') { Q = null; render(); fillSurf(); } });
  window.addEventListener('voyager-shape', () => { Q = null; });
  window.VoyagerRoads = { render, summary, cobble, wear, learned: learnedStreets, level: r => LV[level(r)][0], adLevel: r => LVA[adLevel(r)][0], setSurf, _t: { add, feel, trend, bumpState, key, kind, cellLevel, levels, fillSurf } };
})();
