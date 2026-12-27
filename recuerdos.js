// Recuerdos (v53, fase 4: punto 13 del plan, Jesús 10/12/2026). Todo en este aparato.
// · Atardeceres y paisajes: la cámara guarda una foto pequeña cuando el sol está bajo o el paisaje es bonito
//   (campo, cielo abierto), solo si no hay nadie ni ningún coche cerca (sin caras ni matrículas).
// · El mismo sitio a lo largo del año: si pasas por un sitio que ya tiene foto de otro mes, mirando hacia el
//   mismo lado, se hace otra para poder compararlas.
// · Libro de ruta por carretera, viajes con historia (con nombre que les pongas) y aniversarios («un día como hoy»).
// · Repetir un viaje en 3D (replay.js) y abrirlo con el vídeo de la dashcam.
(() => {
  const $ = s => document.querySelector(s);
  const NOW = () => Date.now();
  const D = () => window.VoyagerDB && window.VoyagerDB.db();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = n => (Math.round(n * 10) / 10).toLocaleString('es-ES');
  const fday = t => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  const fwhen = t => new Date(t).toLocaleString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const hm = t => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const save = () => window.VoyagerDB && window.VoyagerDB.save();
  const rad = Math.PI / 180;

  // Altura del sol sobre el horizonte (grados), fórmula aproximada (±1°)
  function sunElev(lat, lon, t) {
    const d = t / 864e5 + 2440587.5 - 2451545, g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d;
    const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = (23.439 - 0.00000036 * d) * rad;
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
    const gmst = ((18.697374558 + 24.06570982441908 * d) % 24 + 24) % 24, ha = (gmst * 15 + lon) * rad - ra;
    return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
  }
  const cellOf = (lat, lon) => Math.round(lat * 200) + ':' + Math.round(lon * 200);   // ~500 m
  const angDiff = (a, b) => { const x = Math.abs(a - b) % 360; return x > 180 ? 360 - x : x; };

  // ---------------------------------------------------------------- Fotos de paisajes y atardeceres (conduciendo)
  const P = { tP: 0, tS: 0, trip: null, nP: 0, nS: 0, cells: {} };
  window.addEventListener('voyager-cam', async e => {
    const s = e.detail, A = window.VoyagerApp, tr = A && A.trip(), F = window.VoyagerFotos, C = window.VoyagerCam;
    if (!s || !s.ai || !tr || !F || !C || P.busy) return;
    if (P.trip !== tr.start) Object.assign(P, { trip: tr.start, nP: 0, nS: 0, tP: 0, tS: 0, cells: {} });
    const g = A.gps(); if (!g || NOW() - g.t > 5000 || (g.speed || 0) < 20 || s.persons || s.carsNear) return;
    const head = g.heading, cell = cellOf(g.lat, g.lon), el = sunElev(g.lat, g.lon, NOW());
    const sunset = el > -3 && el < 7 && s.luma >= 35 && (s.sky > 0.15 || s.green > 0.1);
    const nice = el >= 7 && s.luma >= 60 && s.contrast > 35 && (s.green > 0.12 || s.sky > 0.25) && !/^(calle|casco|parking|garaje|tunel)$/.test((window.Car3D && window.Car3D.road && window.Car3D.road()) || '');
    // ¿Este sitio ya tiene una foto de hace 20 días o más, mirando hacia el mismo lado, y ninguna de este mes?
    let again = false;
    if (!P.cells[cell] && s.luma >= 50) {
      const L = (await F.list()).filter(f => f.kind !== 'curio' && f.cell === cell && (head == null || f.head == null || angDiff(f.head, head) < 45));
      const m0 = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
      again = L.length > 0 && L.every(f => f.t < m0) && L.some(f => NOW() - f.t > 20 * 864e5);
    }
    let kind = null;
    if (again) kind = sunset ? 'atardecer' : 'paisaje';
    else if (sunset && P.nS < 4 && NOW() - P.tS > 150000) kind = 'atardecer';
    else if (nice && P.nP < 5 && NOW() - P.tP > 7 * 60000) kind = 'paisaje';
    if (!kind) return;
    const img = C.snap(null, 320); if (!img) return;
    P.busy = true;
    try {
      const f = { id: 'f' + NOW(), kind, t: NOW(), trip: tr.start, lat: +g.lat.toFixed(5), lon: +g.lon.toFixed(5), head: head != null ? Math.round(head) : null, cell, again: again || undefined, img };
      if (await F.add(f)) {
        P.cells[cell] = 1;
        if (kind === 'atardecer') { P.nS++; P.tS = NOW(); } else { P.nP++; P.tP = NOW(); }
        (tr.marks = tr.marks || []).push({ t: f.t, k: 'album', what: kind });
      }
    } finally { P.busy = false; }
  });

  // ---------------------------------------------------------------- Libro de ruta por carretera
  function roadBook(d) {
    const INTER = window.VoyagerCol ? window.VoyagerCol.INTER : /^[A-Z]{1,3}-?\d/;
    const R = {};
    for (const [id, g] of Object.entries(d.tripGeo || {})) {
      for (const [name, k] of Object.entries(g.roads || {})) {
        if (!INTER.test(name)) continue;
        const r = R[name] = R[name] || { name, km: 0, n: 0, first: g.start, last: g.start, towns: new Set(), trips: [] };
        r.km += k; r.n++; r.first = Math.min(r.first, g.start); r.last = Math.max(r.last, g.start); r.trips.push(id);
        (g.at || []).filter(a => a[2] === name && a[3]).forEach(a => r.towns.add(a[3]));
      }
    }
    return Object.values(R).sort((a, b) => b.km - a.km);
  }
  let roadOpen = null;
  function renderRoads(d) {
    const box = $('#memRoads'); if (!box) return;
    const B = roadBook(d);
    if (!B.length) { box.innerHTML = '<p class="hint" style="margin:0">Cuando salgas de la ciudad, aquí se irá escribiendo tu libro de ruta: cada carretera con sus kilómetros, los pueblos que cruza y cuándo la hiciste por primera vez.</p>'; return; }
    const sign = n => /^A-|^AP-|^E-/.test(n) ? 'blue' : /^N-/.test(n) ? 'red' : /^[A-Z]{1,3}-/.test(n) ? 'orange' : 'white';
    box.innerHTML = B.slice(0, 40).map(r => `<button class="rb-row${roadOpen === r.name ? ' sel' : ''}" data-rb="${esc(r.name)}"><span class="rb-sign ${sign(r.name)}">${esc(r.name)}</span>
      <span class="rb-txt"><b>${f1(r.km)} km</b> · ${r.n === 1 ? 'una vez' : r.n + ' veces'}<br><span class="tiny">Desde el ${fday(r.first)}${r.towns.size ? ' · ' + [...r.towns].slice(0, 5).map(esc).join(', ') : ''}</span></span></button>
      ${roadOpen === r.name ? `<div class="rb-open">${r.trips.map(id => { const x = (d.diary || []).find(e => e.id === id); return x ? `<div class="row"><span>${fwhen(x.start)} · ${f1(x.km || 0)} km</span><button class="link" data-replay="${id}">▶ Repetir en 3D</button></div>` : ''; }).join('')}</div>` : ''}`).join('');
  }

  // ---------------------------------------------------------------- Viajes con historia
  function story(d, e) {
    const g = (d.tripGeo || {})[e.id], full = (d.trips || []).find(t => t.id === e.id), memo = (d.memo || {})[e.id] || {};
    const A = (d.album || []).filter(x => 't' + x.trip === e.id), K = window.VoyagerCol ? window.VoyagerCol.KINDS : {};
    const newP = Object.values(d.places || {}).filter(p => p.first === e.start);
    let pts = 0; const bits = [];
    const when = new Date(e.start), h = when.getHours();
    const part = h < 6 ? 'de madrugada' : h < 13 ? 'por la mañana' : h < 16 ? 'a mediodía' : h < 21 ? 'por la tarde' : 'por la noche';
    let txt = `Saliste ${part}, a las ${hm(e.start)}, y recorriste ${f1(e.km || 0)} km en ${e.mins || 0} minutos`;
    if (g) {
      const INTER = window.VoyagerCol ? window.VoyagerCol.INTER : /^[A-Z]{1,3}-?\d/;
      const roads = Object.entries(g.roads || {}).filter(([n]) => INTER.test(n)).sort((a, b) => b[1] - a[1]).map(([n]) => n);
      if (roads.length) { const r3 = roads.slice(0, 3); txt += ` por la ${r3.length > 1 ? r3.slice(0, -1).join(', la ') + ' y la ' + r3[r3.length - 1] : r3[0]}`; pts += roads.length; }
      const towns = (g.towns || []).slice(0, 6);
      if (towns.length > 1) { txt += `, pasando por ${towns.slice(0, -1).join(', ')} y ${towns[towns.length - 1]}`; pts += towns.length - 1; }
      else if (towns.length === 1) txt += ` por ${towns[0]}`;
    }
    txt += '.';
    if (newP.length) { const nm = [...new Set(newP.filter(p => p.kind !== 'provincia').map(p => p.name))], pr = newP.filter(p => p.kind === 'provincia').map(p => 'la provincia de ' + p.name);
      const all = [...nm.slice(0, 4), ...pr]; if (all.length) bits.push(`Primera vez en ${all.length > 1 ? all.slice(0, -1).join(', ') + ' y ' + all[all.length - 1] : all[0]}.`); pts += 3 * newP.length; }
    if (A.length) { const by = {}; A.forEach(x => by[x.k] = (by[x.k] || 0) + 1);
      bits.push(`Por el camino viste ${Object.entries(by).map(([k, n]) => `${n > 1 ? n + ' ' : ''}${K[k] ? K[k].e + ' ' + K[k].n.toLowerCase() + (n > 1 ? 's' : '') : k}`).join(', ')}.`); pts += 2 * A.length; }
    const sunsetF = (fotos || []).filter(f => 't' + f.trip === e.id && f.kind !== 'curio');
    if (sunsetF.some(f => f.kind === 'atardecer')) { bits.push('El sol se puso mientras conducías.'); pts += 3; }
    const sc = full && window.VoyagerTripCam && window.VoyagerTripCam.score(full);
    if (sc) { bits.push(`Nota de conducción: ${f1(sc.s)}.`); if (sc.s >= 9) pts++; }
    if ((e.km || 0) > 25) pts += 2; if ((e.km || 0) > 60) pts += 2;
    if (memo.title || memo.note) pts += 10;
    return { e, title: memo.title || null, note: memo.note || '', txt: [txt, ...bits].join(' '), pts, fotos: sunsetF.concat((fotos || []).filter(f => 't' + f.trip === e.id && f.kind === 'curio')).slice(0, 4) };
  }
  let editing = null;
  function renderStories(d) {
    const box = $('#memStories'); if (!box) return;
    const S = (d.diary || []).slice(0, 120).map(e => story(d, e)).filter(s => s.pts >= 4 || s.title).sort((a, b) => b.e.start - a.e.start).slice(0, 12);
    if (!S.length) { box.innerHTML = '<p class="hint" style="margin:0">Los viajes con algo especial (pueblos nuevos, carreteras, avistamientos, un atardecer…) aparecerán aquí contados como una pequeña historia. Puedes ponerles nombre.</p>'; return; }
    box.innerHTML = S.map(s => `<div class="story">
      <div class="story-h"><span class="story-d">${new Date(s.e.start).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</span><b>${esc(s.title || fwhen(s.e.start))}</b></div>
      ${s.fotos.length ? `<div class="story-f">${s.fotos.map(f => `<img data-foto="${f.id}" alt="">`).join('')}</div>` : ''}
      <p>${esc(s.txt)}</p>${s.note ? `<p class="story-note">«${esc(s.note)}»</p>` : ''}
      ${editing === s.e.id ? `<div class="form"><input id="memT" placeholder="Nombre del viaje (p. ej. Ruta de los pueblos)" value="${esc(s.title || '')}"><textarea id="memN" rows="2" placeholder="Algo que quieras recordar">${esc(s.note)}</textarea>
        <div class="row"><button class="primary" data-memsave="${s.e.id}">Guardar</button><button data-memedit="">Cancelar</button></div></div>`
      : `<div class="row"><button data-replay="${s.e.id}">▶ Repetir en 3D</button><a class="button" href="video.html?at=${s.e.start}">🎬 Dashcam</a><button class="link" data-memedit="${s.e.id}">✏️ Nombre y nota</button></div>`}</div>`).join('');
    if (window.VoyagerFotos) window.VoyagerFotos.fill(box);
  }

  // ---------------------------------------------------------------- Atardeceres, paisajes y el mismo sitio
  let fotos = [];
  function renderFotos() {
    const box = $('#memFotos'); if (!box) return;
    const L = fotos.filter(f => f.kind !== 'curio').slice().reverse();
    if (!L.length) { box.innerHTML = '<p class="hint" style="margin:0">Con la cámara encendida, la app guarda sola fotos de atardeceres y paisajes bonitos por carretera (solo si no sale nadie ni ningún coche cerca). Se quedan en este aparato.</p>'; return; }
    box.innerHTML = `<div class="mem-grid">${L.slice(0, 30).map(f => `<figure class="mem-f"><img data-foto="${f.id}" alt="">
      <figcaption>${f.kind === 'atardecer' ? '🌅' : '🌄'} ${new Date(f.t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} ${hm(f.t)}
      <button class="link" data-fav="${f.id}" title="Guardar para siempre">${f.fav ? '⭐' : '☆'}</button><button class="link" data-fdel="${f.id}" title="Borrar">🗑</button></figcaption></figure>`).join('')}</div>
      <p class="hint">⭐ = no se borra nunca. Las demás se van borrando las más viejas cuando hay muchas.</p>`;
    window.VoyagerFotos.fill(box);
  }
  function renderSame() {
    const box = $('#memSame'); if (!box) return;
    const by = {}; fotos.filter(f => f.kind !== 'curio' && f.cell).forEach(f => (by[f.cell] = by[f.cell] || []).push(f));
    const S = Object.values(by).map(L => { const m = {}; L.forEach(f => { const k = new Date(f.t).getFullYear() * 12 + new Date(f.t).getMonth(); if (!m[k] || f.fav) m[k] = f; }); return Object.values(m).sort((a, b) => a.t - b.t); })
      .filter(L => L.length >= 2).sort((a, b) => b.length - a.length);
    if (!S.length) { box.innerHTML = '<p class="hint" style="margin:0">Cuando vuelvas a pasar por un sitio que ya tiene foto de otro mes, mirando hacia el mismo lado, se hará otra. Aquí las verás juntas, mes a mes, para ver cómo cambia con las estaciones.</p>'; return; }
    box.innerHTML = S.slice(0, 8).map(L => `<div class="same-row">${L.map(f => `<figure class="mem-f"><img data-foto="${f.id}" alt=""><figcaption>${new Date(f.t).toLocaleDateString('es-ES', { month: 'short', year: '2-digit' })}</figcaption></figure>`).join('')}</div>`).join('');
    window.VoyagerFotos.fill(box);
  }

  // ---------------------------------------------------------------- Aniversarios: un día como hoy
  function anniversaries(d) {
    const now = new Date(), out = [], day = now.getDate(), mon = now.getMonth(), yr = now.getFullYear();
    const sameDay = t => { const x = new Date(t); return x.getDate() === day && x.getMonth() === mon && x.getFullYear() < yr; };
    const diary = (d.diary || []).slice().sort((a, b) => a.start - b.start);
    if (diary.length && sameDay(diary[0].start)) out.push(`🎂 Hoy hace ${yr - new Date(diary[0].start).getFullYear()} ${yr - new Date(diary[0].start).getFullYear() === 1 ? 'año' : 'años'} de tu primer viaje con la app.`);
    diary.filter(e => sameDay(e.start) && (e.km || 0) >= 5).slice(-3).forEach(e => { const g = (d.tripGeo || {})[e.id], y = yr - new Date(e.start).getFullYear();
      out.push(`📅 Hace ${y === 1 ? 'un año' : y + ' años'}: ${f1(e.km)} km${g && g.towns && g.towns.length ? ' por ' + g.towns.slice(0, 3).map(esc).join(', ') : ''}. <button class="link" data-replay="${e.id}">▶ Repetir</button>`); });
    Object.values(d.places || {}).filter(p => p.kind !== 'provincia' && sameDay(p.first)).slice(0, 3).forEach(p => { const y = yr - new Date(p.first).getFullYear();
      out.push(`📮 Hace ${y === 1 ? 'un año' : y + ' años'} pasaste por primera vez por ${esc(p.name)}.`); });
    // Hace un mes (solo viajes con historia, para no llenar esto de idas al súper)
    const m1 = new Date(yr, mon - 1, day);
    diary.filter(e => { const x = new Date(e.start); return x.getFullYear() === m1.getFullYear() && x.getMonth() === m1.getMonth() && x.getDate() === day && (e.km || 0) >= 20; }).slice(-2)
      .forEach(e => out.push(`🗓 Hace un mes: ${f1(e.km)} km${(d.memo || {})[e.id] && d.memo[e.id].title ? ' («' + esc(d.memo[e.id].title) + '»)' : ''}. <button class="link" data-replay="${e.id}">▶ Repetir</button>`));
    return out;
  }
  function renderAnniv(d) {
    const A = anniversaries(d), html = A.length ? A.map(x => `<div class="anniv">${x}</div>`).join('') : '';
    for (const id of ['#memAnniv', '#colAnniv']) { const el = $(id); if (!el) continue; el.innerHTML = html; el.hidden = !html; const h = el.previousElementSibling; if (h && h.tagName === 'H2') h.hidden = !html;
      // v61: en Colección va plegado; el resumen dice cuántos recuerdos hay hoy
      const f = el.closest('details.fold'); if (f) { f.hidden = !html; const s = f.querySelector('#sum-anniv'); if (s) s.textContent = A.length === 1 ? 'Tienes un recuerdo de hoy' : `Tienes ${A.length} recuerdos de hoy`; } }
  }

  // ---------------------------------------------------------------- Repetir un viaje en 3D
  function renderReplayList(d) {
    const sel = $('#memReplaySel'); if (!sel) return;
    const cur = sel.value;
    sel.innerHTML = (d.diary || []).slice(0, 80).map(e => `<option value="${e.id}">${new Date(e.start).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })} · ${hm(e.start)} · ${f1(e.km || 0)} km${(d.memo || {})[e.id] && d.memo[e.id].title ? ' · ' + esc(d.memo[e.id].title) : ''}</option>`).join('');
    if (cur) sel.value = cur;
  }
  async function replay(id) {
    try { const m = await import('./replay.js?v=105'); m.play(id); }
    catch (e) { console.warn(e); alert('No se pudo abrir la repetición en 3D en este aparato.'); }
  }

  async function render() {
    const d = D(); if (!d) return;
    fotos = window.VoyagerFotos ? await window.VoyagerFotos.list() : [];
    renderAnniv(d); renderStories(d); renderRoads(d); renderFotos(); renderSame(); renderReplayList(d);
  }
  document.addEventListener('click', async e => {
    const t = e.target.closest && e.target.closest('[data-replay],[data-rb],[data-memedit],[data-memsave],[data-fav],[data-fdel],#memReplayGo'); if (!t) return;
    const d = D();
    if (t.id === 'memReplayGo') { const v = $('#memReplaySel').value; if (v) replay(v); return; }
    if (t.dataset.replay) { replay(t.dataset.replay); return; }
    if (t.dataset.rb) { roadOpen = roadOpen === t.dataset.rb ? null : t.dataset.rb; renderRoads(d); return; }
    if (t.dataset.memedit !== undefined) { editing = t.dataset.memedit || null; renderStories(d); return; }
    if (t.dataset.memsave) {
      const title = $('#memT').value.trim().slice(0, 80), note = $('#memN').value.trim().slice(0, 400);
      d.memo = d.memo || {}; if (title || note) d.memo[t.dataset.memsave] = { title, note, t: NOW() }; else delete d.memo[t.dataset.memsave];
      save(); editing = null; renderStories(d); return;
    }
    if (t.dataset.fav) { const f = fotos.find(x => x.id === t.dataset.fav); await window.VoyagerFotos.fav(t.dataset.fav, !(f && f.fav)); render(); return; }
    if (t.dataset.fdel && confirm('¿Borrar esta foto?')) { await window.VoyagerFotos.del(t.dataset.fdel); render(); }
  });
  window.addEventListener('voyager-tab', e => { if (e.detail === 'viajes' || e.detail === 'coleccion') render(); });
  window.addEventListener('voyager-trip-end', () => setTimeout(render, 1500));
  setTimeout(render, 700);
  window.VoyagerMem = { render, replay, sunElev, roadBook, story };
})();
