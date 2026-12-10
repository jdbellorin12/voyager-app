// Vídeo de la dashcam con los datos del recorrido encima (todo en el aparato, nada se sube)
(() => {
  const $ = s => document.querySelector(s);
  const vid = $('#vid'), ov = $('#ov');
  const pad2 = n => String(n).padStart(2, '0');
  const fmtWhen = t => new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const hhmmss = t => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const LS = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };
  const db = LS('voyager.v1') || { trips: [], diary: [] };
  const GEARS = [9.3, 16.2, 24.2, 34.8, 44];
  const gearOf = (v, rpm) => {
    if (v == null || rpm == null || v < 5 || rpm < 600) return null;
    const k = v / (rpm / 1000); let best = null, err = 1;
    GEARS.forEach((g, i) => { const e = Math.abs(Math.log(k / g)); if (e < err) { err = e; best = i + 1; } });
    return err < 0.12 ? best : null;
  };

  // ---------------------------------------------------------------- Recorridos disponibles
  const trips = (() => {
    const m = new Map();
    (db.diary || []).forEach(x => m.set(x.id, { id: x.id, start: x.start, mins: x.mins, km: x.km }));
    (db.trips || []).forEach(x => m.set(x.id, { id: x.id, start: x.start, mins: x.mins, km: x.km, full: x }));
    return [...m.values()].filter(x => x.start).sort((a, b) => b.start - a.start);
  })();
  let cur = null;   // { trip, pts: [[s, lat, lon, gps, obd, rpm, gear, flags]], marks, coarse }
  async function loadTrip(t) {
    $('#tripInfo').textContent = 'Cargando datos…';
    let rec = window.VoyagerVlog ? await VoyagerVlog.load(t.id) : null, pts, coarse = false;
    if (rec && rec.pts && rec.pts.length) pts = rec.pts;
    else if (t.full && t.full.pts && t.full.pts.length) {
      coarse = true;
      pts = t.full.pts.map(p => [(p[2] - t.start) / 1000, p[0], p[1], p[3], p[4], p[5], gearOf(p[3] ?? p[4], p[5]), 0]);
    } else pts = [];
    cur = { trip: t, pts, marks: (rec && rec.marks && rec.marks.length ? rec.marks : null) || (t.full && t.full.marks) || [], coarse };
    const end = t.start + (t.mins || 0) * 60000;
    $('#tripInfo').innerHTML = !pts.length ? '<span class="bad">De este recorrido no hay datos guardados.</span>'
      : `${fmtWhen(t.start)} → ${hhmmss(end)} · ${String(t.km ?? '').replace('.', ',')} km.`
        + (coarse ? ' Este recorrido es de antes de la versión con datos segundo a segundo: velocidad y mapa van bien, pero no hay intermitentes ni frenos.' : '');
    $('#marks').innerHTML = cur.marks.length ? '<div class="hint">Momentos apuntados (toca para ir):</div>' + cur.marks.map(m => `<button data-t="${m.t}">📌 ${hhmmss(m.t)} ${({ frenazo: 'frenazo', bache: 'bache', manual: 'marca' })[m.k] || (m.k === 'album' ? '📸 ' + (m.what || '') : '')}</button>`).join('') : '';
    preloadTiles(); draw();
  }
  $('#marks').addEventListener('click', e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    const s = (+b.dataset.t - vStart()) / 1000;
    if (s < 0 || s > (vid.duration || 0)) { alert('Ese momento no está en este vídeo. Busca en la dashcam el archivo de las ' + hhmmss(+b.dataset.t) + '.'); return; }
    vid.currentTime = Math.max(0, s - 5);
  });

  // Dato en un instante (interpola posición, velocidad y rpm)
  function at(tMs) {
    if (!cur || !cur.pts.length) return null;
    const P = cur.pts, s = (tMs - cur.trip.start) / 1000;
    if (s < P[0][0] - 3 || s > P[P.length - 1][0] + 3) return null;
    let lo = 0, hi = P.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m][0] <= s) lo = m; else hi = m; }
    const a = P[lo], b = P[hi], gap = b[0] - a[0], f = gap > 0 ? Math.max(0, Math.min(1, (s - a[0]) / gap)) : 0;
    const near = Math.abs(s - a[0]) <= Math.abs(s - b[0]) ? a : b;
    const lerp = i => a[i] == null ? b[i] : b[i] == null ? a[i] : (gap > (cur.coarse ? 20 : 6) ? near[i] : a[i] + (b[i] - a[i]) * f);
    const v = lerp(3) ?? lerp(4);
    const rpm = lerp(5);
    // posición: el último punto con GPS
    let lat = lerp(1), lon = lerp(2);
    return { s, lat, lon, v: v == null ? null : Math.max(0, Math.round(v)), rpm: rpm == null ? null : Math.round(rpm / 10) * 10,
      gear: (s - a[0] < 3 ? a[6] : null) ?? (cur.coarse ? gearOf(v, rpm) : null), flags: s - a[0] < 3 ? a[7] || 0 : 0 };
  }

  // ---------------------------------------------------------------- Hora del vídeo
  // v53: momento pedido desde el álbum, los recuerdos o la repetición en 3D (video.html?at=milisegundos)
  const wantAt = +new URLSearchParams(location.search).get('at') || null;
  if (wantAt && $('#wantAt')) { $('#wantAt').hidden = false; $('#wantAt').innerHTML = `Buscas el momento del <b>${fmtWhen(wantAt)}</b>. Elige el vídeo de la dashcam de esa hora (la KAWA pone la hora en el nombre del archivo) y saltará solo a ese momento.`; }
  let fileT0 = null, fileT0Src = '', offset = 0, file = null;   // offset = segundos que se corrigen a mano
  const vStart = () => fileT0 + offset * 1000;
  function timeFromName(name) {
    const m = name.match(/(20\d\d)[-_.]?([01]\d)[-_.]?([0-3]\d)[-_. T]?([0-2]\d)[-_.:]?([0-5]\d)[-_.:]?([0-5]\d)/);
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    return isNaN(d) ? null : d.getTime();
  }
  // Hora de grabación guardada dentro del propio MP4/MOV (caja «mvhd»)
  async function timeFromMp4(f) {
    const look = async (from, to) => {
      const buf = new Uint8Array(await f.slice(from, to).arrayBuffer());
      for (let i = 0; i < buf.length - 20; i++) {
        if (buf[i] === 0x6d && buf[i + 1] === 0x76 && buf[i + 2] === 0x68 && buf[i + 3] === 0x64) {
          const dv = new DataView(buf.buffer, i + 4), ver = dv.getUint8(0);
          const secs = ver === 1 ? dv.getUint32(4) * 4294967296 + dv.getUint32(8) : dv.getUint32(4);
          if (secs < 3e9) return null;            // sin fecha (o 1904)
          const u = new Date(Date.UTC(1904, 0, 1) + secs * 1000);
          // las dashcams suelen guardar la hora de su reloj tal cual: se toma como hora local
          return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds()).getTime();
        }
      }
      return null;
    };
    try { return await look(0, Math.min(f.size, 2e6)) ?? (f.size > 2e6 ? await look(Math.max(0, f.size - 8e6), f.size) : null); } catch { return null; }
  }
  function showTime() {
    $('#vTime').textContent = fileT0 ? fmtWhen(vStart()) : '—';
    const o = Math.round(offset);
    $('#vTimeSrc').textContent = fileT0Src + (o ? ` · corregida ${o > 0 ? '+' : '−'}${Math.abs(o) >= 60 ? Math.floor(Math.abs(o) / 60) + ' min ' : ''}${Math.abs(o) % 60} s` : '');
    pickTrip();
  }
  function pickTrip(force) {
    if (!fileT0) return;
    const t0 = vStart(), t1 = t0 + (vid.duration || 60) * 1000;
    const match = trips.find(t => t.start <= t1 && t.start + (t.mins || 0) * 60000 + 60000 >= t0);
    const sel = $('#tripSel');
    if (match && (force || !cur || sel.value !== match.id)) { sel.value = match.id; loadTrip(match); }
    else if (!match && !cur) $('#tripInfo').innerHTML = '<span class="bad">No hay ningún recorrido de la app a esa hora.</span> ¿Grabaste el recorrido con la app? Si el reloj de la dashcam va mal, corrige la hora arriba o elige el recorrido a mano.';
    draw();
  }
  $('#nudge').addEventListener('click', e => {
    const b = e.target.closest('[data-n]'); if (!b) return;
    offset += +b.dataset.n; LS('voyager.camOffset', offset); showTime();
  });
  $('#tripSel').innerHTML = '<option value="">— Elige el recorrido —</option>' + trips.map(t =>
    `<option value="${t.id}">${new Date(t.start).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })} · ${new Date(t.start).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} · ${String(t.km ?? '').replace('.', ',')} km</option>`).join('');
  $('#tripSel').addEventListener('change', e => { const t = trips.find(x => x.id === e.target.value); if (t) loadTrip(t); });

  $('#file').addEventListener('change', async e => {
    file = e.target.files[0]; if (!file) return;
    if (vid.src) URL.revokeObjectURL(vid.src);
    vid.src = URL.createObjectURL(file);
    $('#work').hidden = false; $('#result').innerHTML = '';
    await new Promise(r => { vid.onloadedmetadata = r; vid.onerror = r; });
    if (!vid.duration) { alert('Este navegador no puede abrir ese vídeo. Prueba a pasarlo antes a la galería del iPad o ábrelo en el PC con Chrome.'); return; }
    cutFrom = 0; cutTo = vid.duration; showCut();
    const byName = timeFromName(file.name), byMeta = byName ? null : await timeFromMp4(file);
    if (byName) { fileT0 = byName; fileT0Src = 'Según el nombre del archivo'; }
    else if (byMeta) { fileT0 = byMeta; fileT0Src = 'Según la hora guardada dentro del vídeo'; }
    else { fileT0 = file.lastModified - vid.duration * 1000; fileT0Src = 'Según la fecha del archivo (puede no ser exacta)'; }
    offset = LS('voyager.camOffset') || 0;
    cur = null; showTime(); sizeCanvas(ov, vid.videoWidth, vid.videoHeight); draw();
    // v53: si vienes del álbum, de un recuerdo o de la repetición en 3D, salta a ese momento
    if (wantAt) { const sec = (wantAt - vStart()) / 1000;
      if (sec >= 0 && sec <= vid.duration) vid.currentTime = Math.max(0, sec - 5);
      else $('#wantAt').innerHTML = `<span class="bad">Ese momento no está en este vídeo.</span> Busca en la tarjeta de la dashcam el archivo de las ${hhmmss(wantAt)}.`; }
  });

  // ---------------------------------------------------------------- Trozo
  let cutFrom = 0, cutTo = 0;
  const mmss = s => Math.floor(s / 60) + ':' + pad2(Math.floor(s % 60));
  const showCut = () => { $('#cutInfo').textContent = `Del ${mmss(cutFrom)} al ${mmss(cutTo)} (${mmss(cutTo - cutFrom)})`; };
  $('#cutFrom').onclick = () => { cutFrom = vid.currentTime; if (cutTo <= cutFrom) cutTo = vid.duration; showCut(); };
  $('#cutTo').onclick = () => { cutTo = vid.currentTime; if (cutTo <= cutFrom) cutFrom = 0; showCut(); };
  $('#cutAll').onclick = () => { cutFrom = 0; cutTo = vid.duration; showCut(); };

  // ---------------------------------------------------------------- Nombres de calles (OpenStreetMap, con caché)
  const names = LS('voyager.geoNames') || {};
  let geoBusy = false, geoLastT = 0;
  const gkey = (lat, lon) => lat.toFixed(3) + ',' + lon.toFixed(3);
  async function streetAt(lat, lon, wait) {
    const k = gkey(lat, lon);
    if (names[k] !== undefined) return names[k];
    if (geoBusy && !wait) return null;
    while (geoBusy) await new Promise(r => setTimeout(r, 200));
    if (names[k] !== undefined) return names[k];
    geoBusy = true;
    try {
      const dt = Date.now() - geoLastT; if (dt < 1100) await new Promise(r => setTimeout(r, 1100 - dt));
      geoLastT = Date.now();
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=17&accept-language=es&lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}`);
      const j = await r.json(), a = j.address || {};
      const road = a.road || a.pedestrian || a.residential || '', town = a.city || a.town || a.village || a.municipality || '';
      names[k] = [road, town].filter(Boolean).join(', ');
      const keys = Object.keys(names); if (keys.length > 3000) keys.slice(0, 1000).forEach(x => delete names[x]);
      LS('voyager.geoNames', names);
    } catch { names[k] = names[k] ?? null; }
    geoBusy = false;
    return names[k];
  }
  // la última calle conocida cerca, para no dejar el rótulo vacío mientras se busca
  let lastStreet = '';
  function streetNow(d) {
    if (!d || d.lat == null) return lastStreet;
    const n = names[gkey(d.lat, d.lon)];
    if (n) lastStreet = n; else if (n === undefined) streetAt(d.lat, d.lon).then(draw);
    return lastStreet;
  }

  // ---------------------------------------------------------------- Mapa pequeño (teselas de OpenStreetMap)
  const Z = 16, TILE = 256, tiles = new Map();
  const toPx = (lat, lon) => { const n = 2 ** Z * TILE, r = lat * Math.PI / 180; return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n]; };
  function tile(x, y) {
    const k = x + '/' + y; let t = tiles.get(k);
    if (!t) {
      t = { img: new Image(), ok: false, bad: false };
      t.img.crossOrigin = 'anonymous';
      t.img.onload = () => { t.ok = true; draw(); }; t.img.onerror = () => { t.bad = true; };
      t.img.src = `https://tile.openstreetmap.org/${Z}/${x}/${y}.png`;
      tiles.set(k, t);
    }
    return t;
  }
  function preloadTiles() {
    if (!cur) return;
    const t0 = vStart() + cutFrom * 1000, t1 = vStart() + cutTo * 1000;
    const seen = new Set();
    for (const p of cur.pts) {
      const t = cur.trip.start + p[0] * 1000; if (t < t0 - 30000 || t > t1 + 30000 || p[1] == null) continue;
      const [x, y] = toPx(p[1], p[2]), tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = (tx + i) + '/' + (ty + j); if (!seen.has(k) && seen.size < 150) { seen.add(k); tile(tx + i, ty + j); } }
    }
  }
  async function waitTiles(ms) {
    const end = Date.now() + ms;
    while (Date.now() < end && [...tiles.values()].some(t => !t.ok && !t.bad)) await new Promise(r => setTimeout(r, 200));
  }

  // ---------------------------------------------------------------- Dibujo de los datos
  const opt = id => $('#' + id).checked;
  function sizeCanvas(c, w, h) { if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function arrow(ctx, cx, cy, s, dir, on) {
    ctx.beginPath(); ctx.moveTo(cx + dir * s, cy); ctx.lineTo(cx - dir * s * 0.1, cy - s * 0.8); ctx.lineTo(cx - dir * s * 0.1, cy - s * 0.3);
    ctx.lineTo(cx - dir * s, cy - s * 0.3); ctx.lineTo(cx - dir * s, cy + s * 0.3); ctx.lineTo(cx - dir * s * 0.1, cy + s * 0.3); ctx.lineTo(cx - dir * s * 0.1, cy + s * 0.8); ctx.closePath();
    ctx.fillStyle = on ? '#3fdc5a' : 'rgba(255,255,255,.18)'; ctx.fill();
  }
  function overlay(ctx, W, H, tVid) {
    const u = H / 720, tAbs = vStart() + tVid * 1000, d = at(tAbs);
    ctx.save();
    ctx.font = `600 ${22 * u}px -apple-system, "Segoe UI", Roboto, sans-serif`;
    ctx.textBaseline = 'alphabetic';
    // Arriba a la izquierda: fecha, hora y calle
    const top = [];
    if (opt('oClock')) top.push(new Date(tAbs).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) + ' · ' + hhmmss(tAbs));
    if (opt('oStreet')) { const s = streetNow(d); if (s) top.push(s); }
    if (top.length) {
      const w = Math.max(...top.map(s => ctx.measureText(s).width)) + 28 * u;
      ctx.fillStyle = 'rgba(0,0,0,.5)'; rr(ctx, 16 * u, 16 * u, w, (top.length * 30 + 14) * u, 12 * u); ctx.fill();
      ctx.fillStyle = '#fff'; top.forEach((s, i) => ctx.fillText(s, 30 * u, (44 + i * 30) * u));
    }
    // Abajo a la izquierda: velocidad, marcha, rpm, intermitentes y freno
    const showSpeed = opt('oSpeed'), showGear = opt('oGear'), showSig = opt('oSig');
    if (showSpeed || showGear || showSig) {
      const bw = 420 * u, bh = 150 * u, bx = 16 * u, by = H - bh - 16 * u;
      ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(ctx, bx, by, bw, bh, 18 * u); ctx.fill();
      if (showSpeed) {
        ctx.fillStyle = '#fff'; ctx.font = `700 ${78 * u}px -apple-system, "Segoe UI", Roboto, sans-serif`; ctx.textAlign = 'right';
        ctx.fillText(d && d.v != null ? d.v : '—', bx + 150 * u, by + 92 * u);
        ctx.font = `600 ${20 * u}px -apple-system, "Segoe UI", Roboto, sans-serif`; ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillText('km/h', bx + 156 * u, by + 92 * u);
      }
      if (showGear) {
        const gx = bx + 230 * u;
        ctx.fillStyle = '#fff'; ctx.font = `700 ${46 * u}px -apple-system, "Segoe UI", Roboto, sans-serif`;
        ctx.fillText(d && d.gear ? d.gear + 'ª' : '–', gx, by + 66 * u);
        ctx.font = `600 ${20 * u}px -apple-system, "Segoe UI", Roboto, sans-serif`; ctx.fillStyle = 'rgba(255,255,255,.75)';
        ctx.fillText(d && d.rpm != null ? d.rpm.toLocaleString('es-ES') + ' rpm' : 'rpm —', gx + 62 * u, by + 66 * u);
        // barra de vueltas (hasta 4.500)
        const bW = 170 * u, f = d && d.rpm ? Math.min(1, d.rpm / 4500) : 0;
        ctx.fillStyle = 'rgba(255,255,255,.15)'; rr(ctx, gx, by + 80 * u, bW, 10 * u, 5 * u); ctx.fill();
        ctx.fillStyle = d && d.rpm > 3500 ? '#ff5a4f' : d && d.rpm > 2500 ? '#f2b33d' : '#4d94ff';
        if (f > 0) { rr(ctx, gx, by + 80 * u, Math.max(10 * u, bW * f), 10 * u, 5 * u); ctx.fill(); }
      }
      if (showSig) {
        const blink = Math.floor(tVid * 1000 / 360) % 2 === 0, fl = d ? d.flags : 0;
        const L = !!(fl & 2) || !!(fl & 8), R = !!(fl & 4) || !!(fl & 8);
        arrow(ctx, bx + 46 * u, by + 125 * u, 18 * u, -1, L && blink);
        arrow(ctx, bx + 110 * u, by + 125 * u, 18 * u, 1, R && blink);
        const brake = !!(fl & 1);
        ctx.fillStyle = brake ? '#e0241b' : 'rgba(255,255,255,.12)'; rr(ctx, bx + 230 * u, by + 108 * u, 120 * u, 32 * u, 8 * u); ctx.fill();
        ctx.fillStyle = brake ? '#fff' : 'rgba(255,255,255,.35)'; ctx.font = `700 ${18 * u}px -apple-system, "Segoe UI", Roboto, sans-serif`; ctx.textAlign = 'center';
        ctx.fillText('FRENO', bx + 290 * u, by + 131 * u); ctx.textAlign = 'left';
      }
    }
    // Abajo a la derecha: mapa
    if (opt('oMap') && d && d.lat != null) {
      const ms = 240 * u, mx = W - ms - 16 * u, my = H - ms - 16 * u, [cx, cy] = toPx(d.lat, d.lon), k = ms / (TILE * 1.4);
      ctx.save(); rr(ctx, mx, my, ms, ms, 18 * u); ctx.clip();
      ctx.fillStyle = '#1b222d'; ctx.fillRect(mx, my, ms, ms);
      const half = ms / 2 / k, x0 = Math.floor((cx - half) / TILE), x1 = Math.floor((cx + half) / TILE), y0 = Math.floor((cy - half) / TILE), y1 = Math.floor((cy + half) / TILE);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
        const t = tile(x, y); if (t.ok) ctx.drawImage(t.img, mx + ms / 2 + (x * TILE - cx) * k, my + ms / 2 + (y * TILE - cy) * k, TILE * k + 1, TILE * k + 1);
      }
      ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(mx, my, ms, ms);
      // trazado: lo recorrido en azul, lo que queda en gris
      const draw1 = (pts, color) => { ctx.beginPath(); let st = false; for (const p of pts) { if (p[1] == null) continue; const [x, y] = toPx(p[1], p[2]); const X = mx + ms / 2 + (x - cx) * k, Y = my + ms / 2 + (y - cy) * k; st ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); st = true; } ctx.strokeStyle = color; ctx.lineWidth = 5 * u; ctx.lineJoin = ctx.lineCap = 'round'; ctx.stroke(); };
      const idx = cur.pts.findIndex(p => p[0] > d.s);
      draw1(idx < 0 ? [] : cur.pts.slice(Math.max(0, idx - 1)), 'rgba(90,90,90,.7)');
      draw1(idx < 0 ? cur.pts : cur.pts.slice(0, idx), '#1f6feb');
      ctx.beginPath(); ctx.arc(mx + ms / 2, my + ms / 2, 9 * u, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.beginPath(); ctx.arc(mx + ms / 2, my + ms / 2, 6 * u, 0, 7); ctx.fillStyle = '#e0241b'; ctx.fill();
      ctx.font = `${11 * u}px sans-serif`; ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.textAlign = 'right'; ctx.fillText('© OpenStreetMap', mx + ms - 6 * u, my + ms - 6 * u);
      ctx.restore();
    }
    // firma
    ctx.font = `600 ${16 * u}px -apple-system, "Segoe UI", Roboto, sans-serif`; ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.textAlign = 'right';
    ctx.fillText('Chrysler Grand Voyager 2.5 CRD', W - 20 * u, (opt('oMap') && d && d.lat != null ? H - 270 * u : H - 20 * u));
    ctx.restore();
  }
  // vista previa encima del vídeo
  let raf = null;
  function draw() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = null; if (!vid.videoWidth || rec) return;
      sizeCanvas(ov, vid.videoWidth, vid.videoHeight);
      const c = ov.getContext('2d'); c.clearRect(0, 0, ov.width, ov.height);
      // el vídeo se ve con la proporción original dentro del recuadro: el lienzo ocupa lo mismo
      overlay(c, ov.width, ov.height, vid.currentTime);
    });
  }
  ['timeupdate', 'seeked', 'play'].forEach(ev => vid.addEventListener(ev, draw));
  (function loop() { if (!vid.paused) draw(); requestAnimationFrame(loop); })();
  ['oSpeed', 'oGear', 'oSig', 'oMap', 'oStreet', 'oClock'].forEach(id => $('#' + id).addEventListener('change', draw));
  // el lienzo debe quedar justo encima de la imagen (sin las bandas negras)
  new ResizeObserver(() => {
    if (!vid.videoWidth) return;
    const r = vid.getBoundingClientRect(), ar = vid.videoWidth / vid.videoHeight;
    let w = r.width, h = r.width / ar; if (h > r.height) { h = r.height; w = h * ar; }
    Object.assign(ov.style, { width: w + 'px', height: h + 'px', left: (r.width - w) / 2 + 'px', top: (r.height - h) / 2 + 'px', right: 'auto', bottom: 'auto' });
  }).observe(vid);
  vid.addEventListener('loadedmetadata', () => vid.dispatchEvent(new Event('resize')));

  // ---------------------------------------------------------------- Grabar el vídeo nuevo
  let rec = null, audioSrc = null, audioCtx = null, cancelled = false;
  const pickType = () => ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
  $('#cancel').onclick = () => { cancelled = true; vid.pause(); };
  $('#make').onclick = async () => {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { alert('Este navegador no puede crear vídeos. En el PC usa Chrome; en el iPad, Safari o Bluefy actualizados.'); return; }
    if (!cur || !cur.pts.length) { if (!confirm('No hay datos del recorrido para este vídeo. ¿Hacerlo solo con la fecha y la hora?')) return; }
    const outH = Math.min(+$('#quality').value, vid.videoHeight), outW = Math.round(outH * vid.videoWidth / vid.videoHeight / 2) * 2;
    const cv = document.createElement('canvas'); cv.width = outW; cv.height = outH;
    const ctx = cv.getContext('2d');
    $('#make').disabled = true; $('#prog').hidden = false; $('#result').innerHTML = ''; cancelled = false;
    const say = (t, f) => { $('#progTxt').textContent = t; if (f != null) $('#progBar').value = f; };
    // calles y mapa del trozo antes de empezar
    if (cur && opt('oStreet')) {
      const t0 = vStart() + cutFrom * 1000, t1 = vStart() + cutTo * 1000, want = [];
      let lastK = null;
      for (let t = t0; t <= t1; t += 5000) { const d = at(t); if (!d || d.lat == null) continue; const k = gkey(d.lat, d.lon); if (k !== lastK && names[k] === undefined) want.push([d.lat, d.lon]); lastK = k; }
      for (let i = 0; i < want.length && !cancelled; i++) { say(`Buscando nombres de calles (${i + 1} de ${want.length})…`, i / want.length); await streetAt(want[i][0], want[i][1], true); }
    }
    if (cur && opt('oMap')) { preloadTiles(); say('Cargando el mapa…', 0); await waitTiles(8000); }
    if (cancelled) return finish();
    // sonido
    const stream = cv.captureStream(30);
    vid.muted = !opt('oAudio');
    if (opt('oAudio')) {
      try {
        audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
        if (!audioSrc) audioSrc = audioCtx.createMediaElementSource(vid);
        const dest = audioCtx.createMediaStreamDestination(); audioSrc.disconnect(); audioSrc.connect(dest);
        await audioCtx.resume();
        dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
      } catch { vid.muted = true; }
    } else if (audioSrc) { try { audioSrc.disconnect(); } catch {} }
    const type = pickType(), chunks = [];
    rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: outH >= 1080 ? 8e6 : 4e6 });
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise(r => { rec.onstop = r; });
    let wake = null; try { wake = await navigator.wakeLock.request('screen'); } catch {}
    vid.pause(); vid.currentTime = cutFrom;
    await new Promise(r => { vid.onseeked = () => { vid.onseeked = null; r(); }; });
    const frame = () => { ctx.drawImage(vid, 0, 0, outW, outH); overlay(ctx, outW, outH, vid.currentTime); };
    frame();
    rec.start(1000);
    await vid.play();
    await new Promise(res => {
      const step = () => {
        frame();
        say(`Grabando… ${mmss(vid.currentTime - cutFrom)} de ${mmss(cutTo - cutFrom)}`, (vid.currentTime - cutFrom) / Math.max(1, cutTo - cutFrom));
        if (cancelled || vid.ended || vid.currentTime >= cutTo) { vid.pause(); res(); return; }
        if (vid.requestVideoFrameCallback) vid.requestVideoFrameCallback(step); else requestAnimationFrame(step);
      };
      step();
    });
    rec.stop(); await stopped;
    try { wake && wake.release(); } catch {}
    if (audioSrc) { try { audioSrc.disconnect(); audioSrc.connect(audioCtx.destination); } catch {} }
    vid.muted = false;
    rec = null;
    if (!cancelled) {
      const blobType = (type || 'video/webm').split(';')[0], ext = blobType.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(chunks, { type: blobType }), t = new Date(vStart() + cutFrom * 1000);
      const name = `voyager_${t.getFullYear()}-${pad2(t.getMonth() + 1)}-${pad2(t.getDate())}_${pad2(t.getHours())}${pad2(t.getMinutes())}.${ext}`;
      const url = URL.createObjectURL(blob), f = new File([blob], name, { type: blobType });
      $('#result').innerHTML = `<h3 style="margin-top:14px">Listo</h3><video src="${url}" controls playsinline></video>
        <div class="row" style="margin-top:10px"><button id="share" class="primary">Compartir / Guardar</button><a class="button" href="${url}" download="${name}">Descargar</a></div>
        <p class="hint">${(blob.size / 1048576).toFixed(1).replace('.', ',')} MB · ${ext.toUpperCase()}${ext === 'webm' ? ' (si WhatsApp no lo acepta, hazlo en el iPad: allí sale en MP4)' : ''}</p>`;
      $('#share').onclick = async () => {
        try { if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: 'Voyager' }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
        const a = document.createElement('a'); a.href = url; a.download = name; a.click();
      };
    }
    finish();
    function finish() { $('#make').disabled = false; $('#prog').hidden = true; rec = null; draw(); }
  };
})();
