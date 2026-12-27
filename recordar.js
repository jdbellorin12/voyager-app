// v91 · Los vídeos de la dashcam que hacen falta para modelar Ávila en 3D (rutina pedida por Jesús, 22/12/2026).
// La app busca sola, en los recorridos guardados, a qué hora pasaste de día por cada calle que hace falta y te dice qué
// vídeos sacar por Wi-Fi. Si uno ya está borrado, propone otro; cuando los guardas, pasa a las calles siguientes.
//  · Las calles, por orden, salen de dashcam_calles.json del repositorio privado; sin él, solo la calle de prueba.
//  · Lo contestado queda en db.dashcam.h y se sincroniza: [{ id, r: 'guardado' | 'borrado', calle, s, de, a, t }]
// v1.2: al subir de día, si no hay ninguno que sacar pero faltan calles, dice cuáles por si pillan de camino (Jesús, 24/12/2026).
// v1.6: en la misma tarjeta salen los RECADOS, cosas sueltas que hay que grabar y que no son de una calle (Jesús, 26/12/2026). Cada uno
// sale en todos los viajes, también de noche, hasta que se marca como mandado; queda en db.dashcam.h con id 'recado|…' y r: 'hecho'.
// v1.7: además de las calles, los dos parkings del centro y el túnel de uno de ellos (SITIOS). Dentro de un parking no hay GPS: la pasada es
// el rato seguido junto a él dentro del mismo viaje, de 3 a 40 minutos.
// Sale con el coche parado y en el teléfono, al empezar y al terminar cada viaje. «Luego» lo esconde hasta el siguiente.
(() => {
  const PRUEBA = [{ id: 'paseo-de-don-carmelo', nombre: 'Paseo de Don Carmelo', sentidos: 2, p: [[40.65696, -4.68823], [40.65708, -4.68767], [40.65723, -4.68699], [40.65749, -4.68613], [40.65779, -4.68519], [40.658, -4.68452], [40.65799, -4.68441]] }];
  const RECADOS = [{ id: 'recado|intermitentes', t: 'Graba los intermitentes de la Voyager', d: 'Con el móvil y el coche parado: izquierda, derecha y emergencia, con sonido. Luego manda el vídeo al chat de Juego Ávila.' }];
  // p: la entrada. c y r: centro y radio del edificio. alto: gálibo en metros (la Voyager mide 1,75). finde: 0 si los fines de semana se entra por otro sitio
  const SITIOS = [
    { id: 'parking-el-rastro', nombre: 'Parking El Rastro', sentidos: 1, parking: 1, p: [[40.65424, -4.70215]], c: [40.65405, -4.7018], r: 110, alto: 1.95 },
    { id: 'parking-el-grande', nombre: 'Parking El Grande', sentidos: 1, parking: 1, p: [[40.6542, -4.69632]], c: [40.6543, -4.6963], r: 110, alto: 2.25, finde: 0, pista: 'Entrada a la izquierda' },
    { id: 'tunel-el-grande', nombre: 'Túnel de Santa Teresa', sentidos: 1, p: [[40.65425, -4.6969], [40.6542, -4.69666], [40.65412, -4.69634], [40.65407, -4.69617], [40.65399, -4.69571]] }];
  const DENTRO_S = [180, 2400];
  const CACHE = 'voyager.dashcamCalles';
  const PARADO_S = 60, LEJOS_M = 150, MAX = 3, DIAS = 14, CERCA_M = 25, CUBRE = 0.6, SOL = 6, HUECO_S = 25;
  const dash = document.getElementById('dash'), D = () => window.VoyagerDB && window.VoyagerDB.db();

  // ---------------------------------------------------------------- Qué vídeos hacen falta
  let calles = PRUEBA;
  try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c && c.length) calles = c; } catch {}
  // v1.11: zonas peatonales, que se graban andando con el iPhone (pie.js)
  const CACHE_PIE = 'voyager.dashcamPie'; let paseos = [];
  try { paseos = JSON.parse(localStorage.getItem(CACHE_PIE) || '[]') || []; } catch {}
  async function carga() {
    try {
      const j = window.VoyagerPriv && await window.VoyagerPriv.file('dashcam_calles.json');
      if (j && Array.isArray(j.calles)) { calles = j.calles.filter(c => c && c.id && c.p && c.p.length > 1); memo.clear(); localStorage.setItem(CACHE, JSON.stringify(calles));
        paseos = (Array.isArray(j.peatonales) ? j.peatonales : []).filter(z => z && z.id && z.nombre && z.p && z.p.length > 1); localStorage.setItem(CACHE_PIE, JSON.stringify(paseos)); }
    } catch {}
  }
  const todas = () => [...SITIOS, ...calles];
  const toca = (c, t) => c.finde !== 0 || ![0, 6].includes(new Date(t).getDay());
  const memo = new Map();   // viaje|calle → pasadas

  function visitas(P, c) {
    const out = [], kx = 111320 * Math.cos(c.c[0] * Math.PI / 180); let r = null;
    const cierra = () => { const s = r ? (r.a - r.de) / 1000 : 0; if (s >= DENTRO_S[0] && s <= DENTRO_S[1]) out.push({ de: r.de, a: r.a, s: 1 }); r = null; };
    for (const p of P) if (Math.hypot((p[0] - c.c[0]) * 110540, (p[1] - c.c[1]) * kx) < c.r) { if (r) r.a = p[2]; else r = { de: p[2], a: p[2] }; } else cierra();
    cierra(); return out;
  }
  // Pasadas de un viaje por una calle: { de, a, s } con s = 1 en el sentido en que está dibujada y -1 al revés
  function pasadas(t, c, viva) {   // viva: un viaje sin acabar o una ruta, no se guarda el resultado
    const k = t.id + '|' + c.id; if (!viva && memo.has(k)) return memo.get(k);
    if (c.parking) { const out = visitas(t.pts || [], c); if (!viva) memo.set(k, out); return out; }
    const out = [], P = t.pts || [], la0 = c.p[0][0], lo0 = c.p[0][1], KX = 111320 * Math.cos(la0 * Math.PI / 180), KY = 110540;
    const L = c.p.map(q => [(q[1] - lo0) * KX, (q[0] - la0) * KY]), ac = [0];
    for (let i = 1; i < L.length; i++) ac.push(ac[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
    const xs = L.map(q => q[0]), ys = L.map(q => q[1]), M = CERCA_M, x0 = Math.min(...xs) - M, x1 = Math.max(...xs) + M, y0 = Math.min(...ys) - M, y1 = Math.max(...ys) + M;
    const donde = (x, y) => { let b = M, s = null;
      for (let i = 1; i < L.length; i++) { const [ax, ay] = L[i - 1], dx = L[i][0] - ax, dy = L[i][1] - ay, n = dx * dx + dy * dy || 1;
        const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / n)), d = Math.hypot(x - ax - u * dx, y - ay - u * dy);
        if (d < b) { b = d; s = ac[i - 1] + u * Math.sqrt(n); } }
      return s; };
    let r = null;
    const cierra = () => { if (r) { const d = r.s1 - r.s0; if (Math.abs(d) >= CUBRE * ac[ac.length - 1]) out.push({ de: r.de, a: r.a, s: d > 0 ? 1 : -1 }); } r = null; };
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], ax = (a[1] - lo0) * KX, ay = (a[0] - la0) * KY, bx = (b[1] - lo0) * KX, by = (b[0] - la0) * KY;
      if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) continue;
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 10)); if (n > 80) continue;   // salto del GPS
      for (let j = 0; j <= n; j++) {
        const s = donde(ax + (bx - ax) * j / n, ay + (by - ay) * j / n); if (s == null) continue;
        const h = a[2] + (b[2] - a[2]) * j / n;
        if (r && h - r.v > HUECO_S * 1000) cierra();
        // media vuelta (s1 es lo más lejos que has llegado): la pasada se cierra ahí y empieza otra en el otro sentido. Hasta la 1.2 se
        // comparaba con el punto anterior y, si dabas la vuelta en la misma rotonda, se perdían las dos pasadas
        if (r && Math.abs(s - r.s1) > 40 && Math.abs(s - r.s0) < Math.abs(r.s1 - r.s0) + 1) { const q = { de: r.a, a: h, v: h, s0: r.s1, s1: s }; cierra(); r = q; }
        else if (!r) r = { de: h, a: h, v: h, s0: s, s1: s }; else { r.v = h; if (Math.abs(s - r.s0) > Math.abs(r.s1 - r.s0)) { r.a = h; r.s1 = s; } }
      }
    }
    cierra(); if (!viva) memo.set(k, out); return out;
  }
  const hm = t => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const dia = t => { const h = new Date(); const s = new Date(t).toDateString(); if (s === h.toDateString()) return 'Hoy'; h.setDate(h.getDate() - 1); if (s === h.toDateString()) return 'Ayer';
    const x = new Date(t).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' }).replace(',', ''); return x[0].toUpperCase() + x.slice(1); };
  const hist = () => { const d = D(); if (!d) return []; d.dashcam = d.dashcam || { h: [] }; return d.dashcam.h = d.dashcam.h || []; };
  const deDia = (t, c) => { try { return window.VoyagerSun.sunAlt(c.p[0][0], c.p[0][1], t) >= SOL; } catch { const h = new Date(t).getHours(); return h >= 9 && h < 18; } };

  // La cámara borra lo más antiguo primero: si falta uno, tampoco están los anteriores
  const desdeCuando = H => Math.max(Date.now() - DIAS * 864e5, ...H.filter(x => x.r === 'borrado').map(x => x.de + 1));
  function pide() {
    const d = D(); if (!d) return [];
    const H = hist(), out = [], desde = desdeCuando(H);
    for (const c of todas()) {
      const hay = new Set(H.filter(x => x.r === 'guardado' && x.calle === c.id).map(x => x.s));
      if (hay.size >= (c.sentidos || 1)) continue;
      const P = (d.trips || []).flatMap(t => pasadas(t, c)).filter(p => p.de >= desde && !hay.has(p.s) && deDia(p.de, c)).sort((x, y) => y.de - x.de);
      const vistos = new Set();
      for (const p of P) {
        if (vistos.has(p.s) || hay.size + vistos.size >= (c.sentidos || 1)) continue;
        vistos.add(p.s); out.push({ id: c.id + '|' + Math.round(p.de), calle: c.id, nombre: c.nombre, s: p.s, de: Math.round(p.de), a: Math.round(p.a) });
        if (out.length >= MAX) return out;
      }
    }
    return out;
  }
  // Calles que aún no tienen vídeo en todos los sentidos y a las que ahora mismo les da la luz
  function faltan() {
    const H = hist(), n = Date.now();
    return todas().filter(c => toca(c, n) && new Set(H.filter(x => x.r === 'guardado' && x.calle === c.id).map(x => x.s)).size < (c.sentidos || 1) && deDia(n, c));
  }
  // v1.3, para proponer un desvío (desvio.js): las que faltan de verdad, por orden, con los sentidos que valen (s: 1 como está
  // dibujada, -1 al revés). Fuera las que ya tienen vídeo y las que acabas de recorrer de día, aunque no lo hayas sacado aún
  function pendientes() {
    const d = D(); if (!d) return [];
    const H = hist(), desde = desdeCuando(H), A = window.VoyagerApp, viva = A && A.trip && A.trip(), luego = Date.now() + 5 * 60e3, out = [];
    for (const c of todas()) {
      if (!deDia(luego, c) || !toca(c, luego)) continue;
      const hay = new Set(H.filter(x => x.r === 'guardado' && x.calle === c.id).map(x => x.s));
      for (const p of [...(d.trips || []).flatMap(t => pasadas(t, c)), ...(viva ? pasadas(viva, c, true) : [])]) if (p.de >= desde && deDia(p.de, c)) hay.add(p.s);
      if (hay.size < (c.sentidos || 1)) out.push({ ...c, s: (c.parking ? [1] : [1, -1]).filter(s => !hay.has(s)) });
    }
    return out;
  }
  // Lo grabado a pie que aún no está en iCloud es también un recado. Se guarda el objeto para que siga siendo el mismo entre llamadas
  const dePie = new Map();
  function recadoPie() {
    const v = hist().find(x => x.r === 'grabado'); if (!v) return null; if (dePie.has(v.id)) return dePie.get(v.id);
    const z = paseos.find(x => x.id === v.calle.split('#')[0]), n = z ? z.nombre : 'la zona peatonal';
    const x = { id: v.id, v: { id: v.id, calle: v.calle, s: v.s, de: v.de, a: v.a }, t: `Guarda el vídeo de ${n}`, d: `Lo grabaste andando ${dia(v.a).toLowerCase()} a las ${hm(v.a)}. De Fotos a Archivos › iCloud Drive › VIDEOS › DASHCAM PARA CLAUDE.`, ok: 'Ya está guardado' };
    dePie.set(v.id, x); return x;
  }
  const recado = () => D() && (recadoPie() || RECADOS.find(x => !hist().some(y => y.id === x.id && y.r === 'hecho'))) || null;
  function apunta(v, r) {
    const H = hist().filter(x => x.id !== v.id);
    H.push({ id: v.id, r, calle: v.calle, s: v.s, de: v.de, a: v.a, t: Date.now() });
    D().dashcam.h = H.slice(-400); window.VoyagerDB.save();
  }
  window.VoyagerDashcam = { recado, pide, faltan, pendientes, pasadas, calles: todas, carga, paseos: () => paseos, apunta };
  carga(); window.addEventListener('voyager-trip-start', carga);

  // ---------------------------------------------------------------- La tarjeta de «Conducir» (solo en el teléfono)
  if (!dash || Math.min(screen.width, screen.height) >= 600) return;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const el = document.createElement('div'); el.id = 'recuerda'; el.hidden = true;
  el.innerHTML = `<b class="rt"></b>
    <div class="rmas" hidden>
      <p class="rnota" hidden></p><button type="button" id="recDes" hidden>Me he equivocado, sí está</button>
      <div class="rlista"></div>
      <details><summary>Cómo se sacan</summary><ol>
        <li>Enciende el Wi-Fi de la cámara con un toque en su botón y conecta el iPhone a su red (KAWA_D5…).</li>
        <li>Descárgalos en la app KAWA AUTO.</li>
        <li>Ya en casa, guárdalos en Archivos › iCloud Drive › <b>VIDEOS</b>.</li></ol></details>
      <button type="button" id="recYa">Ya están guardados</button>
    </div>
    <div class="rrec" hidden><b></b><p></p><button type="button" id="recHecho"></button></div>
    <div class="rbt"><button type="button" id="recVer">Ver cuáles</button><button type="button" id="recLuego">Luego</button></div>`;
  dash.appendChild(el);
  const q = s => el.querySelector(s);
  let luego = false, quieto = Date.now(), anduvo = false, g = null, abierto = Date.now(), fin = false, motor = false, lista = [], ultimo = null, rec = null;
  const abrir = si => { q('.rmas').hidden = !si; q('#recVer').hidden = si; el.classList.toggle('grande', si); };
  function filas(nota) {
    q('.rnota').hidden = !nota; q('.rnota').textContent = nota || ''; q('#recDes').hidden = !ultimo;
    q('.rlista').innerHTML = lista.map((v, i) => `<div class="rv"><span><b>${dia(v.de)}, de ${hm(v.de - 60e3)} a ${hm(v.a + 60e3)}</b><small>${esc(v.nombre)}</small></span><button type="button" data-borrado="${i}">Está borrado</button></div>`).join('');
    q('#recYa').hidden = !lista.length; q('details').hidden = !lista.length;
    q('#recYa').textContent = lista.length === 1 ? 'Ya está guardado' : 'Ya están guardados';
    q('#recLuego').textContent = lista.length || recado() ? 'Luego' : 'Vale';
  }
  function pintaRec(solo) {   // `solo`: no hay nada más que pedir y su título es ya el de la tarjeta
    const x = q('.rrec'), hecho = rec && recado() !== rec; x.hidden = !rec; if (!rec) return;
    x.classList.toggle('solo', solo); q('.rrec b').textContent = rec.t; q('.rrec b').hidden = solo;
    q('.rrec p').textContent = hecho ? 'Apuntado, gracias.' : rec.d; q('#recHecho').textContent = hecho ? 'Me he equivocado, falta' : rec.ok || 'Ya lo he mandado';
    q('#recLuego').textContent = lista.length || !hecho ? 'Luego' : 'Vale';
  }
  q('#recHecho').onclick = () => { const falta = recado() === rec; apunta(rec.v || rec, rec.v ? (falta ? 'guardado' : 'grabado') : falta ? 'hecho' : 'anulado'); pintaRec(q('.rrec').classList.contains('solo')); };
  q('#recVer').onclick = () => { ultimo = null; filas(); abrir(true); };
  q('#recLuego').onclick = () => { luego = true; pinta(); };
  q('#recYa').onclick = () => { lista.forEach(v => apunta(v, 'guardado')); lista = []; ultimo = null; q('.rt').textContent = 'Apuntado, gracias'; filas('Cuando hagan falta más, te los pido en otro viaje.'); };
  q('.rlista').addEventListener('click', e => {
    const i = e.target.dataset.borrado; if (i == null) return;
    ultimo = lista[+i]; apunta(ultimo, 'borrado'); lista = pide();
    filas(lista.length ? 'Vale, y los anteriores tampoco estarán. Saca estos:' : 'No queda ninguno que me sirva. Cuando vuelvas a pasar de día por una calle que haga falta, te lo pido al terminar.');
  });

  q('#recDes').onclick = () => { apunta(ultimo, 'anulado'); ultimo = null; lista = pide(); filas(); };

  function junto() {   // ¿estás en la Voyager? Con el OBD conectado, seguro. Sin saberlo, se da por bueno.
    const A = window.VoyagerApp;
    try { if (A && A.obd().ok) return true; } catch {}
    const p = D() && D().car.parked;
    if (anduvo || !p || !g || g.lat == null) return true;
    const m = Math.hypot((g.lat - p.lat) * 110540, (g.lon - p.lon) * 111320 * Math.cos(p.lat * Math.PI / 180));
    return m < LEJOS_M + Math.min(g.acc || 0, 100);
  }
  function pinta() {
    const s = (Date.now() - quieto) / 1000;
    let ver = !luego && !dash.hidden && quieto > 0 && (fin || (anduvo ? s >= PARADO_S : Date.now() - abierto > 4000)) && (!el.hidden || junto());
    if (el.hidden === !ver) return;
    let F = [];
    if (ver) { rec = recado(); lista = pide(); if (!lista.length) { F = fin || anduvo ? [] : faltan(); if (!F.length && !recado()) { luego = true; return; } } }   // nada que pedir: hasta el siguiente momento
    el.hidden = !ver; abrir(false);
    if (F.length) {
      ultimo = null; q('.rt').textContent = 'Hoy no hace falta sacar vídeos de la dashcam';
      filas('Si te pilla de camino, me falta ' + [...new Set(F.map(c => c.nombre.replace(/ \(.*\)$/, '')))].slice(0, MAX).join(', ').replace(/, ([^,]*)$/, ' y $1') + '. Al terminar el viaje te digo qué vídeo sacar.');
      q('.rmas').hidden = false; q('#recVer').hidden = true;
    } else if (ver && !lista.length) { ultimo = null; q('.rt').textContent = fin ? 'Antes de irte: ' + rec.t[0].toLowerCase() + rec.t.slice(1) : rec.t; q('#recVer').hidden = true; }
    else if (ver) q('.rt').textContent = fin ? 'Antes de irte: saca los vídeos de la dashcam' : 'Saca los vídeos de la dashcam';
    if (ver) { pintaRec(!lista.length && !F.length); if (rec && F.length) el.classList.add('grande'); }   // con las dos cosas no cabe a media pantalla
  }
  const empieza = () => { luego = false; fin = false; anduvo = false; quieto = quieto || Date.now(); abierto = Date.now(); };
  const termina = () => { if (!anduvo || fin) return; luego = false; fin = true; quieto = quieto || Date.now(); el.hidden = true; pinta(); };
  window.addEventListener('voyager-trip-start', empieza);
  window.addEventListener('voyager-trip-end', termina);
  window.addEventListener('voyager-obd', e => {   // motor apagado con el coche ya parado
    const r = e.detail && e.detail.rpm; if (r == null) return;
    if (r > 400) motor = true; else if (r < 200 && motor) { motor = false; if (quieto) termina(); }
  });
  window.addEventListener('voyager-gps', e => {
    g = e.detail || g; const v = g && g.speed != null ? g.speed : 0;
    if (v > 8) { if (!anduvo || fin) luego = false; anduvo = true; fin = false; quieto = 0; } else if (v <= 3 && !quieto) quieto = Date.now();
    pinta();
  });
  // Volver a la app después de un buen rato cuenta como abrirla otra vez
  let fuera = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { fuera = Date.now(); return; }
    if (fuera && Date.now() - fuera > 20 * 60e3) { luego = false; abierto = Date.now(); }
  });
  setInterval(pinta, 1000);
})();
