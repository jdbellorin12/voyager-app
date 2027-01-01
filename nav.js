// v68 (Jesús, 14/12/2026): NAVEGADOR PROPIO, sencillo pero fiable, al estilo de Apple Maps y SIN VOZ.
// · Eliges destino (tus destinos guardados, que siguen solo en tus datos privados, o buscas uno) y la app te guía
//   ella sola: flecha grande con la distancia y la calle, los carriles buenos en blanco, el giro siguiente y
//   la hora de llegada. Mapa pequeño con la ruta en azul.
// · Por qué la ruta de antes se volvía loca: Waze no deja ver su ruta y la app la ADIVINABA con otro servicio;
//   cuando no coincidía, los intermitentes salían del lado contrario y la app recalculaba sin parar. Además
//   la ruta encendía el intermitente sola en cualquier curva. Ahora la ruta es la que tú ves en pantalla y
//   NUNCA toca los intermitentes (turn.js sigue con ROUTES = false: el lado lo deciden el coche y el mapa).
// · La ruta sale de Valhalla (servidor gratuito de FOSSGIS, el que usa la web de OpenStreetMap) y, si falla,
//   de OSRM. Una vez calculada, el seguimiento va en el aparato: no hace falta conexión salvo para recalcular.
// · El avance se mide a lo largo de la línea de la ruta (no «paso a paso» como antes), así un GPS que baila
//   no salta giros ni se queda pegado en uno. Para recalcular hace falta estar fuera de la ruta varias veces
//   seguidas y unos segundos.
(() => {
  const $ = s => document.querySelector(s);
  const NOW = () => Date.now();
  const A = () => window.VoyagerApp, D = () => window.VoyagerDB && window.VoyagerDB.db();
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const rad = x => x * Math.PI / 180;
  function distM(a, b, c, d) {
    const h = Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
  }
  // tiempos siempre en horas y minutos: «45 min», «1 h 05 min» (Jesús 16/12)
  const hm = m => { m = Math.max(0, Math.round(m)); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : m + ' min'; };
  const angDiff = (a, b) => ((a - b + 540) % 360) - 180;
  function bearing(a, b, c, d) {
    const y = Math.sin(rad(d - b)) * Math.cos(rad(c)), x = Math.cos(rad(a)) * Math.sin(rad(c)) - Math.sin(rad(a)) * Math.cos(rad(c)) * Math.cos(rad(d - b));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  // ============================================================ 1. Leer la ruta (formato OSRM; Valhalla lo da igual)
  function decodePoly(str, prec) {
    const f = Math.pow(10, prec), out = []; let i = 0, lat = 0, lon = 0;
    while (i < str.length) {
      for (const k of [0, 1]) {
        let b, sh = 0, r = 0;
        do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32 && i < str.length);
        const v = (r & 1) ? ~(r >> 1) : (r >> 1);
        if (k === 0) lat += v; else lon += v;
      }
      out.push([lat / f, lon / f]);
    }
    return out;
  }
  const geomPts = (g, prec) => !g ? [] : typeof g === 'string' ? decodePoly(g, prec) : (g.coordinates || []).map(([lon, lat]) => [lat, lon]);
  function parseRoute(j, prec, src) {
    const r = j && j.routes && j.routes[0], leg = r && r.legs && r.legs[0]; if (!leg || !leg.steps) return null;
    let pts = geomPts(r.geometry, prec);
    if (pts.length < 2) { pts = []; for (const s of leg.steps) for (const p of geomPts(s.geometry, prec)) { const q = pts[pts.length - 1]; if (!q || q[0] !== p[0] || q[1] !== p[1]) pts.push(p); } }
    if (pts.length < 2) return null;
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + distM(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
    const total = cum[cum.length - 1];
    const sumD = leg.steps.reduce((s, x) => s + (x.distance || 0), 0) || total, k = total / sumD;
    const steps = []; let at = 0, tt = 0;
    for (const s of leg.steps) {
      const m = s.maneuver || {}, in0 = s.intersections && s.intersections[0];
      steps.push({ at: at * k, t: tt, type: m.type || '', mod: m.modifier || '', exit: m.exit || null,
        lat: m.location ? m.location[1] : null, lon: m.location ? m.location[0] : null, bBefore: m.bearing_before ?? null, bAfter: m.bearing_after ?? null,
        // v83: dentro de una rotonda, las calles que la cortan (para dibujarla con su forma aunque no haya mapa)
        xs: /roundabout|rotary/.test(m.type || '') ? (s.intersections || []).filter(x => x.location).slice(0, 12).map(x => ({ lat: x.location[1], lon: x.location[0], b: x.bearings || [] })) : undefined,
        name: s.name || '', ref: s.ref || '', dest: s.destinations || '', rotary: s.rotary_name || '', exits: s.exits || '',
        cls: (in0 && in0.classes) || (s.intersections || []).reduce((a, x) => a.concat(x.classes || []), []),
        lanes: in0 && in0.lanes && in0.lanes.length > 1 ? in0.lanes.map(l => ({ ind: l.indications || [], ok: !!l.valid })) : null,
        // carriles de los cruces de antes de llegar (por si el giro dice poco): el último cruce del paso anterior
        toll: (s.intersections || []).some(x => (x.classes || []).includes('toll')),
        dist: s.distance || 0, dur: s.duration || 0 });
      at += s.distance || 0; tt += s.duration || 0;
    }
    // los carriles de un giro a veces vienen en el último cruce del tramo anterior
    leg.steps.forEach((s, i) => {
      if (i + 1 >= steps.length || steps[i + 1].lanes) return;
      const xs = s.intersections || [], last = xs[xs.length - 1];
      if (xs.length > 1 && last && last.lanes && last.lanes.length > 1 && last.location && steps[i + 1].lat != null && distM(last.location[1], last.location[0], steps[i + 1].lat, steps[i + 1].lon) < 60)
        steps[i + 1].lanes = last.lanes.map(l => ({ ind: l.indications || [], ok: !!l.valid }));
    });
    // si el servidor no marca los peajes en ningún cruce, se adivinan por la matrícula de la carretera (AP- en España)
    if (!leg.steps.some(s => (s.intersections || []).some(x => x.classes))) for (const x of steps) x.toll = /\bAP-\d/.test(x.ref);
    return { pts, cum, total, dur: r.duration || tt, steps, src, got: NOW() };
  }

  // ============================================================ 2. ¿Por dónde vas de la ruta?
  // Se busca el punto de la línea más cercano, solo un poco por detrás y por delante de donde ibas,
  // para que una calle que pasa dos veces cerca (ida y vuelta) no te mande a otro trozo.
  function locate(R, g, prevAlong) {
    const kx = 111320 * Math.cos(rad(g.lat)), ky = 110540, near = 22 + Math.min(25, g.acc || 0);
    const scan = (lo, hi) => {
      let best = null;
      for (let i = 1; i < R.pts.length; i++) {
        if (R.cum[i] < lo || R.cum[i - 1] > hi) continue;
        const [la, oa] = R.pts[i - 1], [lb, ob] = R.pts[i];
        const ax = (oa - g.lon) * kx, ay = (la - g.lat) * ky, bx = (ob - g.lon) * kx, by = (lb - g.lat) * ky;
        const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
        const d = Math.hypot(ax + t * dx, ay + t * dy);
        // ir en contra del sentido de la ruta cuenta como más lejos (evita pegarse a la vuelta por la misma calle)
        let pen = 0;
        if (g.heading != null && (g.speed || 0) > 8) { const sb = bearing(la, oa, lb, ob); if (Math.abs(angDiff(g.heading, sb)) > 100) pen = 25; }
        const c = { score: d + pen, d, along: R.cum[i - 1] + t * (R.cum[i] - R.cum[i - 1]), seg: i };
        if (!best || c.score < best.score) best = c;
      }
      return best;
    };
    if (prevAlong == null) return scan(-1, Infinity);
    // primero, solo un poco por delante de donde ibas: si la ruta vuelve luego por la misma calle no se salta lo de en medio
    const a = scan(prevAlong - 30, prevAlong + 120 + (g.speed || 0) * 2);
    if (a && a.score < near) return a;
    const b = scan(prevAlong - 60, prevAlong + 400 + (g.speed || 0) * 4);
    if (b && b.score < near) return b;
    const c = scan(-1, Infinity);
    return c && c.score < near ? c : (a || b || c);
  }
  // Pasos que no cambian nada para ti (sigue recto, cambia el nombre de la calle): no se enseñan como giro
  const quiet = s => s.type === 'depart' || /^exit (roundabout|rotary)$/.test(s.type) || s.type === 'new name' || s.type === 'notification'
    || ((s.type === 'continue' || s.type === 'turn') && (s.mod === 'straight' || !s.mod));
  function nextSteps(R, along) {
    const out = [];
    for (const s of R.steps) { if (s.at <= along + 4 || quiet(s)) continue; out.push(s); if (out.length >= 2) break; }
    return out;
  }
  function remainSec(R, along) {
    const st = R.steps; let i = 0; while (i + 1 < st.length && st[i + 1].at <= along) i++;
    const s = st[i], len = (st[i + 1] ? st[i + 1].at : R.total) - s.at, f = len > 0 ? Math.min(1, Math.max(0, (along - s.at) / len)) : 0;
    return Math.max(0, R.dur - (s.t + f * s.dur));
  }

  // ============================================================ 3. Textos y flechas (en español, sin tecnicismos)
  const SIDE = m => /left/.test(m) ? 'izquierda' : /right/.test(m) ? 'derecha' : '';
  const ord = n => n + '.ª';
  function stepText(s) {
    const side = SIDE(s.mod), onto = s.name || s.ref || '';
    switch (s.type) {
      case 'arrive': return { t: 'Llegas a tu destino', n: '' };
      case 'roundabout': case 'rotary': case 'roundabout turn':
        return { t: s.exit ? `En la rotonda, toma la ${ord(s.exit)} salida` : 'Entra en la rotonda', n: onto };
      case 'exit roundabout': case 'exit rotary': return { t: 'Sal de la rotonda', n: onto };
      case 'fork': return { t: side ? `Mantente a la ${side}` : 'Sigue recto en la bifurcación', n: onto || s.dest };
      case 'off ramp': return { t: side ? `Toma la salida de la ${side}` : 'Toma la salida', n: s.dest || onto };
      case 'on ramp': return { t: 'Toma la entrada', n: onto || s.dest };
      case 'merge': return { t: 'Incorpórate', n: onto };
      case 'end of road': return { t: side ? `Al final, gira a la ${side}` : 'Al final de la calle', n: onto };
      case 'continue': return { t: side ? `Sigue a la ${side}` : 'Sigue recto', n: onto };
      default:
        if (s.mod === 'uturn') return { t: 'Cambia de sentido', n: onto };
        if (/sharp/.test(s.mod)) return { t: `Gira cerrado a la ${side}`, n: onto };
        if (/slight/.test(s.mod)) return { t: `Ligeramente a la ${side}`, n: onto };
        if (side) return { t: `Gira a la ${side}`, n: onto };
        return { t: 'Sigue recto', n: onto };
    }
  }
  // La calle por la que sales de la rotonda (el paso siguiente)
  const roExit = (R, s) => { const n = R.steps[R.steps.indexOf(s) + 1]; return n && /^exit/.test(n.type) ? n : null; };
  // Flecha grande (dibujo de línea, como en Apple Maps). Las de la izquierda son las de la derecha en espejo.
  const ARW = {
    straight: '<path d="M32 56V10M18 24l14-14 14 14"/>',
    right: '<path d="M22 56V30a8 8 0 018-8h22M40 10l12 12-12 12"/>',
    slight: '<path d="M24 56V36c0-6 3-10 8-14l14-11M34 9h13v13"/>',
    sharp: '<path d="M18 10v24a10 10 0 0017 7l14-14M49 41V27H35"/>',
    uturn: '<path d="M42 56V24a12 12 0 00-24 0v10M8 26l10 10 10-10"/>',
    arrive: '<path d="M18 58V8M18 10h28l-6 9 6 9H18"/>',
  };
  // v83: la rotonda de verdad (rotonda.js), calculada una vez por ruta; se repite si luego llega el mapa del aparato
  function roOf(R, s) {
    const V = window.VoyagerRotonda; if (!V || !R || !V.isIn(s)) return null;
    const T = window.VoyagerTurn, ready = !!(T && T.roundabout && T.roundabout(s.lat, s.lon));
    if (!s._ro || (ready && !s._ro.map)) { try { const D = V.shape(R, R.steps.indexOf(s), T && T.roundabout); s._ro = D ? { D, map: ready, svg: V.svg(D), w: V.words(D.turn) } : { map: ready }; } catch { s._ro = { map: true }; } }
    return s._ro.D ? s._ro : null;
  }
  // Dibujo sencillo de reserva, por si faltara la forma de la rotonda (1.ª derecha, 2.ª recto, 3.ª izquierda)
  function roSvg(exit) {
    const n = Math.max(1, Math.min(6, exit || 1)), a = rad((n - 1) * 90);
    const ex = 32 + 14 * Math.cos(a), ey = 30 - 14 * Math.sin(a), ox = 32 + 26 * Math.cos(a), oy = 30 - 26 * Math.sin(a);
    return `<circle cx="32" cy="30" r="14" opacity=".45"/><path d="M32 58V44"/><path d="M${ex.toFixed(1)} ${ey.toFixed(1)}L${ox.toFixed(1)} ${oy.toFixed(1)}"/><text x="32" y="36" text-anchor="middle" font-size="16" stroke="none" fill="currentColor" font-weight="700">${n}</text>`;
  }
  function arrowSvg(s, R) {
    const ro = roOf(R, s); if (ro) return ro.svg;
    let body, flip = /left/.test(s.mod);
    if (/roundabout|rotary/.test(s.type) && !/^exit/.test(s.type)) { body = roSvg(s.exit); flip = false; }
    else if (s.type === 'arrive') { body = ARW.arrive; flip = false; }
    else if (s.mod === 'uturn') { body = ARW.uturn; flip = false; }
    else if (/sharp/.test(s.mod)) body = ARW.sharp;
    else if (/slight/.test(s.mod) || s.type === 'fork' || s.type === 'off ramp' || s.type === 'on ramp' || s.type === 'merge') body = /left|right/.test(s.mod) ? ARW.slight : ARW.straight;
    else if (/left|right/.test(s.mod)) body = ARW.right;
    else body = ARW.straight;
    return `<svg viewBox="0 0 64 64" class="navarw" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"${flip ? ' style="transform:scaleX(-1)"' : ''}>${body}</svg>`;
  }
  // ---------------------------------------------------------------- Señales como las de las carreteras españolas
  // Fondo del cartel (norma 8.1-IC): AZUL si vas por una autopista o autovía o vas a entrar en una;
  // BLANCO en carreteras convencionales y en ciudad. Los números de carretera, con su color de placa:
  // A-/AP- azul, N- rojo, E- verde, CL- (Junta) naranja, provinciales (AV-, SA-, SG-…) amarillo.
  const isFast = r => /(^|;)\s*(AP?|AG|AS|AC|AM|AV?)-?\d{1,3}\b/.test(r) && /(^|;)\s*(A|AP)-\d/.test(r);
  function signKind(R, s) {
    const i = R.steps.indexOf(s), prev = i > 0 ? R.steps[i - 1] : null, next = R.steps[i + 1];
    const mot = x => x && ((x.cls || []).includes('motorway') || isFast(x.ref || ''));
    if (s.type === 'off ramp' || s.type === 'fork') return mot(prev) || mot(s) ? 'blue' : 'white';
    if (mot(s) || (s.type === 'on ramp' && mot(next))) return 'blue';
    return 'white';
  }
  function plate(ref) {
    const r = String(ref).trim(); if (!r) return '';
    let c = 'or';
    if (/^(A|AP)-?\d/i.test(r)) c = 'bl';
    else if (/^N-?\d/i.test(r)) c = 'rd';
    else if (/^E-?\d/i.test(r)) c = 'gr';
    else if (/^CL-?\d/i.test(r)) c = 'or';
    else if (/^[A-Z]{1,2}-?[A-Z]?\d/i.test(r)) c = 'ye';
    return `<span class="navref ${c}">${esc(r)}</span>`;
  }
  const plates = ref => String(ref || '').split(/;\s*/).filter(Boolean).slice(0, 2).map(plate).join('');

  // Carriles: cada uno con sus flechas dibujadas (no letras, que en el iPhone pueden salir raras)
  function laneSvg(inds) {
    const one = i => {
      const flip = /left/.test(i) ? ' transform="translate(64 0) scale(-1 1)"' : '';
      const b = /uturn/.test(i) ? ARW.uturn : /sharp/.test(i) ? ARW.sharp : /slight/.test(i) ? ARW.slight : /left|right/.test(i) ? ARW.right : ARW.straight;
      return `<g${/uturn/.test(i) ? '' : flip}>${b}</g>`;
    };
    return `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">${(inds.length ? inds : ['straight']).map(i => one(i === 'none' ? 'straight' : i)).join('')}</svg>`;
  }
  function lanesHtml(s) {
    if (!s || !s.lanes) return '';
    // Solo si el mapa trae flechas de verdad y hay que elegir carril (si valen todos, no aporta nada)
    const real = s.lanes.some(l => l.ind.some(x => x && x !== 'none')), choice = s.lanes.some(l => !l.ok) && s.lanes.some(l => l.ok);
    if (!real || !choice) return '';
    return s.lanes.map(l => `<span class="navln${l.ok ? ' on' : ''}">${laneSvg(l.ind)}</span>`).join('');
  }
  const fmtD = m => m < 1000 ? (m < 100 ? Math.max(10, Math.round(m / 10) * 10) : Math.round(m / 50) * 50) + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',') + ' km';

  // ============================================================ 4. Calcular la ruta
  async function fetchJ(url, ms = 12000) {
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null, to = ac && setTimeout(() => ac.abort(), ms);
    try { const r = await fetch(url, ac ? { signal: ac.signal } : {}); if (!r.ok) throw new Error('ruta ' + r.status); return await r.json(); }
    finally { if (to) clearTimeout(to); }
  }
  async function routeFrom(g, to, noToll, skip, via) {
    const head = g.heading != null && (g.speed || 0) > 5 ? Math.round(g.heading) : null;
    // 1) Valhalla (FOSSGIS): sale en el sentido en el que ya vas (no te manda a dar la vuelta)
    try {
      const q = { locations: [Object.assign({ lat: +g.lat.toFixed(6), lon: +g.lon.toFixed(6) }, head != null ? { heading: head, heading_tolerance: 45 } : {}), ...(via || []), { lat: to.lat, lon: to.lon }],
        costing: 'auto', costing_options: { auto: { use_tolls: noToll ? 0 : 0.5, ...(noToll ? { toll_booth_penalty: 3600 } : {}), ...(via ? { use_living_streets: 0, service_penalty: 120 } : {}) } }, directions_options: { language: 'es-ES', units: 'kilometers' }, format: 'osrm', banner_instructions: true, ...(skip && skip.length ? { exclude_locations: skip } : {}) };
      const j = await fetchJ('https://valhalla1.openstreetmap.de/route?json=' + encodeURIComponent(JSON.stringify(q)));
      const R = parseRoute(j, 6, 'valhalla'); if (R) return R;
    } catch (e) { stat('fail'); if (via) throw e; }
    if (via) throw new Error('sin ruta');
    // 2) OSRM de reserva
    const b = head != null ? `&bearings=${head},45;` : '';
    const j = await fetchJ(`https://router.project-osrm.org/route/v1/driving/${g.lon.toFixed(6)},${g.lat.toFixed(6)};${to.lon.toFixed(6)},${to.lat.toFixed(6)}?steps=true&overview=full&geometries=geojson${b}${noToll ? '&exclude=toll' : ''}`);
    const R = parseRoute(j, 5, 'osrm'); if (!R) throw new Error('sin ruta');
    return R;
  }

  // v83 (Jesús, 22/12): la ruta nunca cruza una ZBE que multe si se puede rodear. Se pide la ruta normal; si pisa una zona
  // que a esa hora multa, se vuelve a pedir prohibiendo las calles por las que la pisaba (hasta 4 veces). La zona en la que
  // ya estás, o la del propio destino, no se puede rodear: de esa se encarga bestStop().
  function routeGeometry(R) {
    return !!(R && Array.isArray(R.pts) && R.pts.length >= 2 && Array.isArray(R.cum) &&
      R.cum.length === R.pts.length && Number.isFinite(R.total) && R.total > 0 &&
      Number.isFinite(R.dur) && R.dur > 0 && Array.isArray(R.steps) && R.pts.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) &&
      R.cum[0] === 0 && Math.abs(R.cum[R.cum.length-1] - R.total) <= 1 && R.cum.every((n,i) => Number.isFinite(n) && (!i || n >= R.cum[i-1])));
  }
  function restrictionHits(R, t = NOW()) {
    if (!routeGeometry(R) || !ZB() || typeof ZB().forRoute !== 'function') return null;
    try { const h = ZB().forRoute(R, t); return Array.isArray(h) ? h : null; } catch { return null; }
  }
  const zbites = (R, from = 0) => (restrictionHits(R) || []).filter(h => h.bites && (h.until ?? h.at) >= from);
  function driveReason(R) {
    const h = restrictionHits(R);
    if (!R || !Array.isArray(R.steps) || !R.steps.length) return 'Ruta sin instrucciones validadas. No se inicia la guía.';
    if (!h) return 'Ruta sin comprobar. No se inicia la guía.';
    const bad = h.find(x => x.bites);
    return bad ? (bad.variableClosure?'San Segundo marcada como cerrada. Busca otra ruta.':'Ruta bloqueada: ' + bad.z.n + '. Busca aparcamiento fuera y continúa a pie.') : '';
  }
  const driveAllowed = R => !driveReason(R);
  function haltGuidance(reason) {
    N.R = null; N.along = null; N.arrivedT = 0; N.offer = null; N.pre = null; N.sig = null;
    N.err = reason || 'Ruta sin comprobar. Busca aparcamiento fuera o continúa a pie.';
    N.msg = ''; N.note = null; try { const turn = window.VoyagerTurn; if (turn && typeof turn.corridor === 'function') turn.corridor([]); } catch {}
  }
  function recheckRoute(g) {
    if (!N.R || N.arrivedT) return true;
    const R = N.R, along = N.along || 0, t = NOW() - along * R.dur / R.total * 1150 * (R.tf || 1);
    const hits = restrictionHits(R, t), bad = hits && hits.find(h => h.bites && (h.until ?? h.at) >= along);
    if (hits && !bad) return true;
    haltGuidance(bad ? (bad.variableClosure?'San Segundo marcada como cerrada. Recalculando.':'Ruta bloqueada: ' + bad.z.n + '. Busca aparcamiento fuera o continúa a pie.') : 'No puedo validar la ruta. Guía detenida.');
    N.lastTry = 0; paint(); return false;
  }
  async function zbeRoute(g, to, noToll, skip0 = []) {
    const first = await routeFrom(g, to, noToll, skip0); if (!ZB()) return first;
    const skip = [...skip0], names = new Set(); let R = first;
    const around = Q => zbites(Q).filter(h => !ZB().inside(h.z, to.lat, to.lon) && !ZB().inside(h.z, g.lat, g.lon));
    for (let k = 0; k < 4; k++) {
      const h = around(R)[0]; if (!h) { if (names.size) R.zbeAvoid = { names: [...names], extra: Math.max(0, R.dur - first.dur) }; return R; }
      names.add(h.z.n);
      if(h.variableClosure&&h.userReportedClosed)for(const l of h.z.roadCenterlines||[]){const a=l[0],b=l[l.length-1];if(a&&b&&skip.length<40){const n=Math.max(1,Math.ceil(distM(...a,...b)/55));for(let i=0;i<n&&skip.length<40;i++){const u=(i+.5)/n;skip.push({lat:a[0]+u*(b[0]-a[0]),lon:a[1]+u*(b[1]-a[1])});}}}
      const hit = h.exactPoint || h.point || h.p; if (Array.isArray(hit) && hit.every(Number.isFinite) && skip.length < 40) skip.push({lat: hit[0], lon: hit[1]});
      for (let i = 0, last = -1e9, n = 0; i < R.pts.length && n < 8 && skip.length < 40; i++) {
        const p = R.pts[i], d = R.cum[i]; if (d < h.at - 30 || d - last < 700) continue;
        const st = R.steps.filter(x => x.at <= d).pop();
        if (!ZB().at(p[0], p[1], h.t, (st && st.ref) || '').some(q => q.z === h.z)) continue;
        skip.push({ lat: p[0], lon: p[1] }); last = d; n++;
      }
      try { const Q = await routeFrom(g, to, noToll, skip); if (Q.src !== 'valhalla') break; R = Q; } catch { break; }
    }
    return around(R).length ? first : R;
  }
  // v93: y tampoco va por una carretera o una calle cortada (DGT y cortes de Ávila; los de TomTom llegan en «block»).
  // Si el corte no se puede rodear (el destino está dentro) o el rodeo es un disparate, se queda la ruta normal y se avisa.
  const TR = () => window.VoyagerTrafico;
  const ptsOf = h => h.skip.map(p => ({ lat: +p[0].toFixed(6), lon: +p[1].toFixed(6) }));
  async function safeRoute(g, to, noToll, block = [], yaMismo = false) {   // yaMismo: te has salido; no se espera a las noticias del tráfico
    const news = TR() ? TR().refresh(5000) : null;
    const first = await zbeRoute(g, to, noToll, block); if (!TR()) return first;
    if (!yaMismo) await news;
    const cuts = Q => TR().forRoute(Q).filter(h => h.cut), seen = new Map(), n0 = cuts(first).length; let R = first, skip = [...block];
    for (let k = 0; k < 4; k++) {
      const hs = cuts(R).filter(h => !seen.has(h.id)); if (!hs.length) break;
      for (const h of hs) { seen.set(h.id, h); skip.push(...ptsOf(h)); }
      try { const Q = await zbeRoute(g, to, noToll, skip.slice(-45)); if (Q.src !== 'valhalla') break; R = Q; } catch { break; }
    }
    if (R === first) return first;
    if (!driveAllowed(first) && driveAllowed(R)) return R;
    if (driveAllowed(first) && !driveAllowed(R)) return first;
    const left = cuts(R).length, extra = R.dur - first.dur;
    if (left >= n0 || (extra > 2700 && R.dur > first.dur * 2)) return first;
    R.cutAvoid = { hits: [...seen.values()].filter(h => !cuts(R).some(q => q.id === h.id)), extra: Math.max(0, extra) };
    return R;
  }
  // La ruta más rápida que propone TomTom, vuelta a pedir a Valhalla pasando por los mismos sitios (así trae los carriles,
  // las rotondas y los carteles de siempre). Si no sale el mismo camino, no vale.
  async function followAlt(g, to, alt, noToll) {
    const P = alt.pts, c = [0]; for (let i = 1; i < P.length; i++) c.push(c[i - 1] + distM(...P[i - 1], ...P[i])); const tot = c[c.length - 1];
    const n = Math.max(3, Math.min(14, Math.round(tot / 1500))), via = []; let j = 1;
    for (let k = 1; k <= n; k++) {
      const want = tot * k / (n + 1); while (j < P.length - 1 && c[j] < want) j++;
      via.push({ lat: (P[j - 1][0] + P[j][0]) / 2, lon: (P[j - 1][1] + P[j][1]) / 2, type: 'through', heading: Math.round(bearing(...P[j - 1], ...P[j])) % 360, heading_tolerance: 60 });
    }
    const Q = await routeFrom(g, to, noToll, null, via);
    let near = 0; const T = Array.from({ length: 60 }, (_, k) => P[Math.round(k * (P.length - 1) / 59)]);
    for (const p of T) { const L = locate(Q, { lat: p[0], lon: p[1] }, null); if (L && L.d < 60) near++; }
    if (near < 56 || Math.abs(Q.total - tot) > Math.max(400, tot * .06)) throw new Error('otro camino');
    if (!driveAllowed(Q) || (TR() && TR().forRoute(Q).some(h => h.cut))) throw new Error('cortada o ZBE');
    return Q;
  }
  // Mira el tráfico de una ruta en TomTom y lo deja apuntado en ella: tf (cuánto más tarda), jams y, si la hay, mejor
  const clampTf = x => Math.max(.6, Math.min(8, x));
  async function live(R, from, g, to, noToll) {
    const j = await TR().tomtom(R, from, noToll); if (!j) return null;
    R.ttT = NOW(); R.jams = j.jams; R.delay = j.delay; R.tf = clampTf(j.sec / Math.max(1, remainSec(R, from) * 1.15));
    if (N.R === R && !recheckRoute(g)) return null;
    if (!j.alt) return null;
    const Q = await followAlt(g, to, j.alt, noToll); Q.ttT = NOW(); Q.jams = []; Q.tf = clampTf(j.alt.sec / Math.max(1, Q.dur * 1.15));
    if (!driveAllowed(Q)) return null;
    // si el otro camino tiene un peaje que el tuyo no tiene, no se propone como «mejor»
    const PJ = window.VoyagerPeajes; if (PJ) { const a = PJ.forRoute(R, NOW()), b = PJ.forRoute(Q, NOW()); if (b && b.hasToll && (b.missing || b.eur > ((a && a.eur) || 0) + .01)) return null; }
    return { R: Q, save: j.sec - j.alt.sec };
  }
  const tDur = R => R.dur * 1.15 * (R.tf || 1);
  // Todo lo que queda por delante: DGT, Ávila y atascos de TomTom, sin repetir lo mismo dos veces
  function hitsOf(R, from = 0) {
    if (!TR() || !R) return [];
    const a = TR().forRoute(R, NOW(), from), b = (R.jams || []).filter(j => j.to > from && !(j.cut && a.some(h => h.cut && h.at < j.to + 300 && h.to > j.at - 300)));
    return [...a, ...b].sort((x, y) => x.at - y.at);
  }
  const hitTxt = h => h.src === 'avila' && h.cut ? `${h.where}, cortada` : `${h.txt}${h.where ? (h.src === 'dgt' ? ' en la ' : ' en ') + h.where : ''}${h.delay >= 60 ? ` · ${hm(h.delay / 60)} más` : ''}`;
  // Destino dentro de una ZBE que multa: el aparcamiento más cercano fuera de ella (zbe-aparca.js, sacado de OpenStreetMap)
  const zName = n => n.replace(/ \(.*\)$/, '');   // «Barcelona (Rondes)» → «Barcelona»
  // v95 (Jesús, 23/12): primero gratis y con transporte público, luego calle de pago y al final parking de pago.
  // f: 2 gratis · 3 calle de pago · 1 parking de pago · 0 no se sabe (cuenta como de pago). x.c: gratis con condiciones · x.max: minutos como mucho
  const cat = p => {
    if (p.x.s === 1) return 4;   // descampado de tierra: lo último (Jesús 23/12)
    const sirve = p.d <= 1500 || !!p.tr;   // se llega andando o hay estación al lado
    if (p.fee === 3 && p.x.g) return sirve ? 0 : 3;
    if (p.fee === 3) return sirve && !(p.x.max && p.x.max < (p.d <= 1500 ? 60 : 300)) ? 1 : 3;   // tren + 2 horas de límite = multa segura
    return p.fee === 2 ? (sirve ? 0 : 3) : 2;
  };
  // Una calle de pago cuenta como gratis si no se paga en las 4 horas siguientes a llegar (noche, domingo, festivo…)
  const calleGratis = (z, k, t) => window.VoyagerAparcar && window.VoyagerAparcar.minPago(z, k, t, 240) === 0;
  function stopsFor(to, z, t) {
    const L = ((window.VOY_ZBE_P || {})[z.n] || (window.VOY_ZBE_P || {})[z.legacyName] || (window.VOY_ZBE_P || {})[z.municipality] || []).map(p => ({ lat: p[0], lon: p[1], name: p[2] ? p[2] : (p[4] ? (p[3] === 3 ? 'Calle junto a ' : 'Aparcamiento junto a ') + p[4].replace(/^\S+ /, '') : p[3] === 3 ? 'Calle de pago' : 'Aparcamiento'), anon: !p[2], fee: p[3], tr: p[4] || '', trm: p[5] || 0, pr: p[6], nota: p[7] || '', x: p[8] || {}, d: distM(p[0], p[1], to.lat, to.lon) }));
    // y las calles de pago que la app conoce con su precio (aparcar.js), si se llega andando
    const AZ = window.VoyagerAparcar;
    if (AZ) for (const o of AZ.opciones(to.lat, to.lon, t, 60, 1500)) if (o.tipo === 'gratis' || o.tipo === 'parking') { if (o.p && (o.p.access === 'private' || o.p.access === 'customers' || o.p.restricted)) continue; L.push({lat:o.lat,lon:o.lon,name:o.n,fee:o.tipo === 'gratis' ? 2 : 1,tr:'',trm:0,pr:0,nota:o.eur == null ? 'Disponibilidad y tarifa sin comprobar' : 'Disponibilidad sin comprobar',x:{},d:o.d}); } else if (o.tipo === 'zona') L.push({ lat: o.lat, lon: o.lon, name: `${o.n}: ${o.calle || 'calle'}`, fee: 3, tr: '', trm: 0, pr: 0, nota: o.eur ? fmtE(o.eur) + ' la primera hora' : 'A esa hora no se paga', x: calleGratis(o.z, o.k, t) ? { g: 1 } : o.z.max ? { max: o.z.max } : {}, d: o.d });
    if (AZ) for (const p of L) if (p.fee === 3 && !p.x.g && !p.nota && calleGratis(AZ.SUELE, 'es', t)) p.x = { ...p.x, g: 2, max: 0 };   // del mapa, sin horario
    return L.filter(p => !window.VoyagerParkingEditor?.bloqueadoEn(p,t,60) && !ZB().at(p.lat, p.lon, t).some(h => h.bites)).map(p => Object.assign(p, { cat: cat(p) }));
  }
  // Lo que falta desde el aparcamiento: andando, o esperar el tren y el viaje (segundos)
  const restSec = p => p.d <= 1500 ? p.d / 1.1 : p.tr ? 480 + p.trm / 1.1 + p.d / (/^Tranvía/.test(p.tr) ? 4 : 7) : 900 + p.d / 3;
  // De cada clase gana el que antes te deja en el destino. Uno gratis que te haga tardar 35 min más que otra opción no compensa.
  async function bestStop(g, to, z, t, not = []) {
    const estS = p => distM(g.lat, g.lon, p.lat, p.lon) * 1.25 / 20 + restSec(p) + (p.x.c ? 600 : 0) + (p.x.mal ? 600 : 0) + (p.x.z && new Date(t).getHours() >= 18 ? 1800 : 0) + (p.anon ? 300 : 0) + (p.fee === 2 && !p.nota ? 600 : 0) + (p.x.s === 2 ? 300 : 0) + (p.x.g === 2 ? 600 : 0);   // sin comprobar: antes, uno comprobado
    const L = stopsFor(to, z, t).filter(p => !not.includes(p.lat + ',' + p.lon)).map(p => Object.assign(p, { e: estS(p) })).sort((a, b) => a.e - b.e);
    if (!L.length) return null; const fast = L[0].e; let n = 0, best = null;
    const order = [0, 1, 2, 3].map(c => L.filter(p => p.cat === c && p.e <= fast + 2100)); order.push(L.filter(p => p.cat < 4 && p.e > fast + 2100), L.filter(p => p.cat === 4));
    for (const G of order) {
      const out = [], ok = [];
      for (const p of G) {   // si a uno solo se llega cruzando la zona, a sus vecinos también: se salta a otro lado
        if (out.length >= 3 || n >= 6) break; if (out.some(q => distM(p.lat, p.lon, q.lat, q.lon) < 1200)) continue;
        n++; try { const R = await safeRoute(g, p); if (driveAllowed(R) && !window.VoyagerParkingEditor?.bloqueadoEn(p,NOW()+tDur(R)*1000,60)) { ok.push({ p, R, s: R.dur * 1.15 + p.e - distM(g.lat, g.lon, p.lat, p.lon) * 1.25 / 20 }); if (p.d <= 1500 || ok.length >= 2) break; } } catch {}
        out.push(p);
      }
      best = ok.sort((a, b) => a.s - b.s)[0]; if (best) break;
    }
    if (!best) return null;
    // las otras clases, para poder elegir (la ruta se calcula si las tocas)
    // si el elegido es gratis solo con condiciones, primero otro gratis sin ellas
    best.p.alts = [best.p.x.c ? L.find(p => p.cat === 0 && !p.x.c && p.nota) || L.find(p => p.cat === 0 && !p.x.c) : null, ...[0, 1, 2].filter(c => c !== best.p.cat).map(c => L.find(p => p.cat === c))].filter(Boolean).map(({ alts, ...p }) => p);
    return best;
  }
  const stopDest = (p, to, z, not) => ({ name: p.name, lat: p.lat, lon: p.lon, saved: true, stop: { final: { name: to.name, lat: to.lat, lon: to.lon, query: to.query, saved: to.saved, approx: to.approx }, zone: z.n, d: p.d, tr: p.tr, trm: p.trm, fee: p.fee, nota: p.nota, x: p.x, alts: p.alts || [], not: not || [] } });

  // ============================================================ 5. Estado del viaje guiado
  const KEY = 'voyager.nav';
  const N = { to: null, R: null, along: null, off: 0, offT: 0, busy: false, lastTry: 0, err: '', arrivedT: 0, msg: '' };
  let activeRoute = null;
  Object.defineProperty(N, 'R', { enumerable:true, get:() => activeRoute, set:v => { if (v == null) { activeRoute = null; return; } if (driveAllowed(v)) activeRoute = v; else { activeRoute = null; N.err = driveReason(v); N.along = null; N.arrivedT = 0; N.note = null; N.offer = null; } } });
  function stat(k) { try { const t = A() && A().trip(); if (!t) return; const n = t.nav || (t.nav = { rutas: 0, recalc: 0, fail: 0, llegada: 0 }); n[k] = (n[k] || 0) + 1; } catch {} }
  function saved() { const s = lsGet(KEY, null); return s && NOW() - s.t < 4 * 3600000 ? s : null; }
  async function start(to, R, P, noToll, zbeOk) {
    if(parkScheduleBlocked(to,R)){window.VoyagerAparcar?.abrir({lat:to.lat,lon:to.lon,n:to.name,t:NOW()+(R?tDur(R)*1000:0)});return;}
    N.reportHold=null; N.zbeOk = false; N.note = null; N.zchk = NOW(); N.tchk = NOW() - 45000; N.offer = null; N.noOffer = 0; N.tried = {}; N.block = [];
    N.dv = null; N.dvDeja = null; N.busca = !to.vueltas && !!quiereVueltas(to); N.pre = null; N.sinV = false; N.desv = 0; N.sig = null; N.no = [];
    N.noToll = !!noToll; N.to = to; N.R = null; N.along = null; N.off = 0; N.err = ''; N.arrivedT = 0; N.lastTry = 0; N.park = P || { last: lastPark(to), list: [] };
    lsSet(KEY, { to, t: NOW(), noToll: N.noToll, zbeOk: false });
    recentAdd((to.stop && to.stop.final) || to.destinoOriginal || to);
    const map = Q => { try { window.VoyagerTurn.corridor(Q.pts); } catch {} };   // v83: el mapa del camino, de una vez
    if (R) { if (!driveAllowed(R)) { haltGuidance(driveReason(R)); paint(); return; } N.R = R; map(R); N.lastTry = NOW(); stat('rutas'); paint(); return; }
    paint(); await reroute(true);
  }
  function stop() { N.dv = null; N.dvDeja = null; N.pre = null; N.sig = null; N.no = []; N.to = null; N.R = null; N.along = null; N.park = null; lsSet(KEY, null); if (parkLayer) { parkLayer.remove(); parkLayer = null; } paint(); }
  const DV = () => window.VoyagerDesvio;   // v1.3: desvío para grabar una calle (desvio.js); N.dv = el que está en marcha
  function gpsNow() { const g = A() && A().gps(); return g && NOW() - g.t < 15000 ? g : null; }
  function reportCandidate(to) {
    if(!to)return null;
    if(to.vueltas)return to.vueltas.Z[to.vueltas.i]?.lote||null;
    if(to.propioParking?.punto||to.parking||(to.stop&&to.stop.fee!==3))return to;
    return null;
  }
  async function onReportRecalc(action,record,candidate) {
    if(!N.to||N.busy)return;
    const to=N.to,B=to.vueltas,g=gpsNow(),PR=window.VoyagerParkingReports;
    if(action==='reopen'){N.reportHold=null;paint();return;}
    const activeReport=PR?.status(candidate||reportCandidate(to));if(activeReport&&N.reportHold===activeReport.at){paint();return;}
    haltGuidance('Parking '+(action==='lleno'?'lleno':'cerrado')+'. Buscando otro.');
    N.lastTry=NOW();
    if(!g){guarda();paint();return;}
    if(B){
      const z=B.Z[B.i], interior=!!z?.interior;
      if(z?.lote&&PR.blocked(z.lote)&&!interior)B.Z[B.i]={...z,lote:null};
      if(B.parking&&PR.blocked(B.parking))B.parking=null;
      if(B.tierra&&PR.blocked(B.tierra))B.tierra=null;
      guarda();await otraVuelta(g,interior,false);return;
    }
    if(to.stop){
      const z=ZB()?.list().find(q=>q.n===to.stop.zone),f=to.stop.final;
      if(z&&f){
        N.busy=true;paint();
        let b;try{b=await bestStop(g,f,z,NOW(),to.stop.not||[]);}
        finally{N.busy=false;}
        if(N.to!==to)return;
        if(!b||!driveAllowed(b.R)||window.VoyagerParkingEditor?.bloqueadoEn(b.p,NOW()+tDur(b.R)*1000,60)){N.reportHold=activeReport?.at??null;haltGuidance('Sin otro aparcamiento con ruta comprobada.');paint();return;}
        await start(stopDest(b.p,f,z,to.stop.not||[]),b.R,null,N.noToll);return;
      }
    }
    const f=to.destinoOriginal||to.de||{name:to.name,lat:to.lat,lon:to.lon};
    if(!await buscar(f,g,null,true)){N.reportHold=activeReport?.at??null;haltGuidance('Sin otro parking comprobado. Abre Dónde aparcar.');paint();}
  }
  async function reroute(first) {
    const g = gpsNow(); if (!N.to || N.busy) return;
    if (!g) { N.err = 'Esperando al GPS…'; paint(); return; }
    if(window.VoyagerParkingReports?.blocked(reportCandidate(N.to))){await onReportRecalc(window.VoyagerParkingReports.status(reportCandidate(N.to))?.state,null,reportCandidate(N.to));return;}
    if (NOW() - N.lastTry < (first ? 0 : N.err ? 8000 : 3000)) return;   // v98: antes esperaba 8 s entre un cálculo y otro
    if (N.dv && DV()) { await DV().recalcula(g); return; }
    if (N.to.vueltas) { if (!first && await sigueVuelta(g)) return; await otraVuelta(g, false, !!N.R); return; }
    N.busy = true; N.lastTry = NOW(); if (!first) N.msg = 'Recalculando…'; paint();
    try {
      let R = await safeRoute(g, N.to, N.noToll, [...(N.block || []), ...evita(g, N.to, 2)], !first);
      // si al destino ya no se puede llegar sin multa (o la hora ha cambiado), se cambia solo al aparcamiento de fuera
      const hz = zbites(R)[0];
      if (hz) { const f = (N.to.stop && N.to.stop.final) || N.to, b = await bestStop(g, f, hz.z, hz.t); if (b) { N.to = stopDest(b.p, f, hz.z); R = b.R; lsSet(KEY, { to: N.to, t: NOW(), noToll: N.noToll }); N.note = { t: NOW(), txt: `ZBE de ${zName(hz.z.n)}: aparcas fuera` }; } }
      if (!driveAllowed(R)) { haltGuidance(driveReason(R)); return; }
      if (parkScheduleBlocked(N.to,R)) { haltGuidance('Aparcamiento no disponible a la llegada. Busca otro.');return; }
      if (R.zbeAvoid && !first) N.note = { t: NOW(), txt: R.zbeAvoid.names.some(n=>n.startsWith('San Segundo ·'))?'Evito San Segundo: cierre comunicado':'Rodeo la ZBE de ' + R.zbeAvoid.names.join(' y ') };
      if (R.cutAvoid && !first) N.note = { t: NOW(), txt: 'Rodeo un corte' + (R.cutAvoid.hits[0] && R.cutAvoid.hits[0].where ? ': ' + R.cutAvoid.hits[0].where : '') };
      N.offer = null; N.tchk = NOW() - 45000;
      N.R = R; N.along = null; N.off = 0; N.err = ''; N.msg = ''; try { window.VoyagerTurn.corridor(R.pts); } catch {}
      stat(first ? 'rutas' : 'recalc');
    } catch { N.err = 'Sin conexión para calcular la ruta. Lo vuelvo a intentar…'; }
    finally { N.busy = false; paint(); }
  }
  // ---------------------------------------------------------------- v95: dar vueltas para aparcar (qué calles y en qué orden: vueltas.js)
  // N.to.vueltas = { c: el destino de verdad, Z: zonas, i: en cuál estás, t0: cuándo empezaste, tz: cuándo llegaste a esta zona, n, visto }
  const VT = () => window.VoyagerVueltas;
  const guarda = () => lsSet(KEY, { to: N.to, t: NOW(), noToll: N.noToll, ...(N.dv ? { dv: N.dv } : {}) });
  async function rutaVuelta(g, z, visto, c) {
    const V = await VT().vuelta(g, z, visto, false); let P = V.P; if (!P.length) return null;
    if(z.interior) {
      // Mantener los pasos interiores en su orden. No girar ni eliminar puntos para inventar atajos.
      try {
        const EV=evita(g,c||z);
        if(P.some(p=>EV.some(x=>distM(p.lat,p.lon,x.lat,x.lon)<30)))return null;
        const R=await routeFrom(g,P[P.length-1],false,EV,P.slice(0,-1).map(p=>({lat:+p.lat.toFixed(6),lon:+p.lon.toFixed(6),type:'through'})));
        if(!driveAllowed(R)||noPasa(R)||TR()?.forRoute(R).some(h=>h.cut)||!VT().interiorRutaValida(R,P))return null;
        if(window.VoyagerParkingEditor?.bloqueadoEn({lat:z.lote.lat,lon:z.lote.lon,name:z.lote.n},NOW()+tDur(R)*1000,60))return null;
        R.T=[]; R.P=P; R.busca=[];R.interior=z.interior;return R;
      }catch{return null;}
    }
    const EV = evita(g, c || z); P = P.filter(p => !EV.some(x => distM(p.lat, p.lon, x.lat, x.lon) < 30)); if (!P.length) return null;
    const skip = []; let forz = null;   // forz: la calle que obligaba a pasar por donde no se puede
    for (let k = 0; k < 8; k++) {
      const via = P.slice(0, -1).map(p => ({ lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6), type: 'through' })), fin = P[P.length - 1];
      let R; try { R = await routeFrom(g, fin, false, [...EV, ...skip], via); } catch (e) {   // «ruta 400»: por ahí no hay paso (se prueba con menos calles); otra cosa: sin conexión
        if (!/ruta 4/.test(e.message)) throw e; if (P.length < 2) return null; if (P.includes(forz)) { P = P.filter(q => q !== forz); skip.length = 0; } else P = P.filter((_, i) => i % 2 === 0); continue;
      }
      // ni ZBE que multe ni calles cortadas: fuera las calles que obligan a pasar por ahí
      // en un centro lleno de direcciones únicas, a veces al revés sale mucho más corto
      if (!k && R.total > 3300 && P.length > 3) { const Q = [...P].reverse(); try { const S = await routeFrom(g, Q[Q.length - 1], false, [...EV, ...skip], Q.slice(0, -1).map(p => ({ lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6), type: 'through' }))); if (S.total < R.total) { R = S; P = Q; } } catch {} }
      const np = noPasa(R); if (np) forz = P[P.map(p => (locate(R, p, null) || {}).along ?? 1e9).findIndex(x => x > np.at)] || P[P.length - 1];
      if (np) { if (!skip.length) skip.push(np.p); else P = P.filter(p => p !== forz); if (P.length) continue; return null; }
      const mal = [...zbites(R), ...(TR() ? TR().forRoute(R).filter(h => h.cut) : [])][0];
      if (mal) { const d = P.map(p => (locate(R, p, null) || {}).along ?? 1e9), j = d.findIndex(x => x > mal.at); P = P.filter((_, i) => i !== (j < 0 ? P.length - 1 : j)); if (!P.length) return null; continue; }
      // un callejón que obliga a dar media vuelta, tampoco
      const mv = R.steps.find(x => x.mod === 'uturn' && x.at > 30); if (mv && k < 7 && P.length > 3) { const d = P.map(p => Math.abs(((locate(R, p, null) || {}).along ?? 1e9) - mv.at)), j = d.indexOf(Math.min(...d)); if (!P[j].lote) { P = P.filter((_, i) => i !== j); continue; } }
      // una calle que obliga a un rodeo grande no compensa: se quita y se vuelve a pedir
      const al = [0, ...P.map(p => (locate(R, p, null) || {}).along || 0)]; let peor = -1, ex = R.total > 3000 ? 250 : 500;
      for (let i = 1; i < al.length; i++) { const q = i > 1 ? P[i - 2] : g, e = al[i] - al[i - 1] - 1.6 * distM(q.lat, q.lon, P[i - 1].lat, P[i - 1].lon); if (e > ex && !P[i - 1].lote && !(i === 1 && distM(g.lat, g.lon, z.lat, z.lon) > 500)) { ex = e; peor = i - 1; } }
      if (peor < 0 && R.total > 3300 && P.length > 3) { let m = 0; for (let i = 1; i < al.length; i++) if (!P[i - 1].lote && al[i] - al[i - 1] > m && !(i === 1 && distM(g.lat, g.lon, z.lat, z.lon) > 500)) { m = al[i] - al[i - 1]; peor = i - 1; } }
      if (peor >= 0 && k < 7 && P.length > 3) { P = P.filter((_, i) => i !== peor); continue; }
      if (!driveAllowed(R)) return null; R.T = V.T; R.P = P.map(p => ({ lat: p.lat, lon: p.lon })); R.busca = VT().pasa(R, V.T); return R;
    }
    return null;
  }
  // Te has salido en mitad de una vuelta: se sigue con las calles que quedaban, en una sola petición (medio segundo en vez de varios)
  async function sigueVuelta(g) {
    const B = N.to.vueltas, R0 = N.R, de = N.to; if (!R0 || !R0.P || !B.Z[B.i] || N.busy || B.Z[B.i].interior) return false;
    const al = N.along || 0, EV = evita(g, B.c); let P = R0.P.filter(p => ((locate(R0, p, null) || {}).along ?? 0) > al + 20 && !EV.some(x => distM(p.lat, p.lon, x.lat, x.lon) < 30));
    if (!P.length) return false; N.busy = true; N.lastTry = NOW(); paint(); let bien = false;
    try {
      for (let k = 0; k < 3 && P.length; k++) {
        let R; try { R = await routeFrom(g, P[P.length - 1], false, EV, P.slice(0, -1).map(p => ({ lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6), type: 'through' }))); } catch (e) { if (!/ruta 4/.test(e.message)) break; P = P.slice(1); continue; }
        if (N.to !== de) return true;
        if (R.total > (R0.total - al) + 900 && P.length > 1) { P = P.slice(1); continue; }   // volver a esa calle es un rodeo: la siguiente
        if (R.total > (R0.total - al) + 1500 || noPasa(R) || !driveAllowed(R) || (TR() && TR().forRoute(R).some(h => h.cut))) break;
        R.T = R0.T; R.P = P; R.busca = VT().pasa(R, R0.T); N.R = R; N.along = null; N.off = 0; N.err = ''; N.msg = ''; bien = true; stat('recalc');
        try { window.VoyagerTurn.corridor(R.pts); } catch {} guarda(); break;
      }
    } finally { N.busy = false; if (!bien) N.lastTry = 0; paint(); }
    return bien;
  }
  // La vuelta siguiente se calcula antes de acabar esta, para enlazar sin esperar
  function preparaSig() {
    const B = N.to.vueltas, R = N.R, z = B.Z[B.i]; if ((N.sig && N.sig.R0 === R) || !z || !R.busca || z.interior) return;
    const p = R.pts, n = p.length, visto = { ...B.visto }; VT().vistos(R.busca, visto);
    const fin = { lat: p[n - 1][0], lon: p[n - 1][1], heading: bearing(...p[Math.max(0, n - 2)], ...p[n - 1]), speed: 20 };
    N.sig = { R0: R, i: B.i, p: rutaVuelta(fin, z, visto, B.c).catch(() => null) };
  }
  // Dónde pasa la ruta por una calle cerrada a los de fuera (cámaras) o con mercadillo, cabalgata…
  function noPasa(R) {
    const A = window.VoyagerAparcar; if (!A) return null; const np = A.ciudades(...R.pts[0]).flatMap(x => x.c.np || []);
    const s = R.steps.find(x => x.dist > 15 && x.at > 60 && np.includes(x.name)), en = d => { let i = R.cum.findIndex(x => x >= d); if (i < 1) i = R.pts.length - 1; const u = (d - R.cum[i - 1]) / (R.cum[i] - R.cum[i - 1] || 1), a = R.pts[i - 1], b = R.pts[i]; return { at: d, p: { lat: +(a[0] + u * (b[0] - a[0])).toFixed(6), lon: +(a[1] + u * (b[1] - a[1])).toFixed(6) } }; };
    if (s) return en(s.at + s.dist / 2);
    let antes = null; for (let d = 200; d < R.total; d += 30) { const q = en(d), si = A.avisos(q.p.lat, q.p.lon, NOW(), 30, 0, 10).length; if (si && antes) return q; antes = si ? q : null; }   // los primeros metros no cuentan: ya estás ahí. Pasar por la esquina no es entrar
    return null;
  }
  // Empieza a buscar alrededor de c. `pre`: primera vuelta ya preparada mientras llegabas
  async function buscar(c, g, pre, antes) {
    let hecho = pre && await pre.catch(() => null);if(hecho?.P?.Z?.[0]?.lote&&window.VoyagerParkingReports?.blocked(hecho.P.Z[0].lote))hecho=null;const P = hecho?.P || await VT().plan(c, false).catch(() => null); if (!N.to || !P) { N.pre = null; return false; }
    N.to = { name: c.name, lat: c.lat, lon: c.lon, vueltas: { c, parkingMode:P.parkingMode, Z: P.Z, parking: P.parking, tierra: P.tierra, i: 0, n: hecho && hecho.R ? 1 : 0, t0: NOW(), tz: NOW(), visto: (hecho && hecho.visto) || {} } };
    N.arrivedT = 0; N.offer = null; N.along = null; N.off = 0; N.R = hecho && driveAllowed(hecho.R) ? hecho.R : null; N.pre = null; guarda(); stat('buscar'); limpiaP();
    N.note = { t: NOW(), txt: `${antes ? 'Buscando sitio' : 'Es aquí'} · ${(N.to.vueltas.Z[0]?zonaTxt(N.to.vueltas.Z[0]):'Parking conocido')}`, ok: true };
    if (!N.R) { N.lastTry = 0; await otraVuelta(g); } else paint(); return true;
  }
  // v98 (Jesús 23/12: «mucho texto para leerlo mientras conduces»): lo que sale conduciendo, en cuatro o cinco palabras
  const zonaTxt = z => z.interior?'Parking interior del hospital':z.esc ? 'Al pie de las escaleras' : z.solo === 'pago' ? 'Calles de pago' : z.nose ? 'Calles de alrededor' : z.solo ? (z.libre ? 'Calles gratis ahora' : 'Calles gratis') : z.n[0].toUpperCase() + z.n.slice(1);
  async function otraVuelta(g, cambia, mismo) {
    const B = N.to && N.to.vueltas; if (!B || N.busy) return;
    N.busy = true; N.lastTry = NOW(); paint(); const de = N.to;
    try {
      for (;;) {
        if (cambia) { B.i++; B.n = 0; B.tz = 0; cambia = false; }
        let z = B.Z[B.i];const PR=window.VoyagerParkingReports;
        if(z?.lote&&PR?.blocked(z.lote)){if(z.interior){cambia=true;continue;}z=B.Z[B.i]={...z,lote:null};N.sig=null;}
        if (!z) {   // sin sitio en ninguna zona: al parking más cercano, si lo hay
          const p = [B.parking,B.tierra].find(x=>x&&!PR?.blocked(x)); if (!p&&!B.Z.length){B.sinAlternativa=true;haltGuidance('Sin otro parking comprobado. Abre Dónde aparcar.');return;} if (!p) { B.i = 0; B.n = 0; B.tz = NOW(); N.note = { t: NOW(), txt: 'Sin más zonas: vuelvo a empezar' }; if (B.fin) throw new Error('sin calles'); B.fin = 1; continue; }
          const R = await safeRoute(g, p, N.noToll); if (N.to !== de) return; if (!driveAllowed(R)) { haltGuidance(driveReason(R)); return; }
          if(window.VoyagerParkingEditor?.bloqueadoEn(p,NOW()+tDur(R)*1000,60)){haltGuidance('Ese aparcamiento no está disponible según tu mapa u horario. Busca otro.');return;}
          N.to = { name: p.name, lat: p.lat, lon: p.lon, saved: true, parking: 1, de: B.c, tierra: p.tierra ? null : B.tierra }; N.R = R; N.along = null; N.off = 0; N.err = ''; N.msg = '';
          N.note = { t: NOW() + 8000, txt: p.tierra ? 'Sin sitio. A uno gratis de tierra' : `Sin sitio. A ${p.name}${p.h1 != null ? ', ' + fmtE(p.h1) + '/h' : ''}` }; guarda(); limpiaP(); return;
        }
        let R = null; const S = N.sig; N.sig = null; try { if (S && S.R0 === N.R && S.i === B.i && !N.off) R = await S.p; if (!R) R = await rutaVuelta(g, z, B.visto, B.c); } catch (e) { if (N.to !== de) return; throw e; }
        if (N.to !== de) return; if (!driveAllowed(R)) { haltGuidance(driveReason(R)); cambia = true; continue; }
        if (!mismo || !B.n) B.n++; N.R = R; N.along = null; N.off = 0; N.err = ''; N.msg = '';
        if (B.i && B.n === 1) N.note = { t: NOW(), txt: `Otra zona · ${zonaTxt(z)}`, ok: true };
        try { window.VoyagerTurn.corridor(R.pts); } catch {} guarda(); limpiaP(); return;
      }
    } catch { N.err = 'Sin conexión. Lo reintento…'; N.msg = N.R ? 'Sin conexión' : ''; }
    finally { N.busy = false; paint(); }
  }
  function vueltasTick(g) {
    const B = N.to.vueltas, z = B.Z[B.i]; if (!z || N.busy) return;
    if (N.R && N.R.busca) VT().marca(g, N.R.busca, B.visto);
    if (z.lote && distM(g.lat, g.lon, z.lote.lat, z.lote.lon) < 60) B.visto.lote = NOW();
    // el tiempo de cada zona cuenta desde que llegas a ella; parado en un semáforo también cuenta, porque también esperas
    if (!B.tz && distM(g.lat, g.lon, z.lat, z.lon) < z.r) { B.tz = NOW(); guarda(); }
    if (B.tz && NOW() - B.tz > (window.VoyagerParkingModes?.budget(z,B.c)||VT().LIMITE) && NOW() - N.lastTry > 8000) { otraVuelta(g, true); return; }
    const left = N.R && N.along != null ? N.R.total - N.along : 1e9;
    if(z.interior){if(left<18&&NOW()-N.lastTry>5000)otraVuelta(g,true);return;}
    if (left < 350 && !N.off && NOW() - N.lastTry > 3000) preparaSig();
    if (left < (N.sig && N.sig.R0 === N.R ? 18 : 45) && NOW() - N.lastTry > 5000) otraVuelta(g);
  }
  // Has encontrado sitio: se guarda dónde está el coche y se dice cómo seguir hasta el destino
  function aparcado(auto) {
    const B = N.to && N.to.vueltas, c = B ? B.c : N.to && N.to.de; if (!c) return; const min = B ? (NOW() - B.t0) / 60000 : 0;
    if (!auto) try { window.VoyagerExtras.aparca(); } catch {}
    const g = gpsNow() || ((D() || {}).car || {}).parked; stat('sitio'); stop(); if (!g) return;
    const f = c.final || c, A = window.VoyagerAparcar, E = !c.final && A ? A.porEscaleras(g, c) : null, d = E ? E.total * 1.1 : distM(g.lat, g.lon, c.lat, c.lon) * 1.25;
    sheet.hidden = false;
    sheet.innerHTML = `<div class="dsheet-in navsheet"><button class="dsheet-x" aria-label="Cerrar">✕</button><h3>Aparcada</h3><p class="navsum">${min >= 1 ? `Has tardado ${hm(min)} en encontrar sitio. ` : ''}${esc(String(f.name || 'Tu destino').split(',')[0])} está a ${fmtD(c.final ? distM(g.lat, g.lon, f.lat, f.lon) : d)}.${E ? ` Sube por ${esc(E.n)}: la subida empieza a ${fmtD(E.a)}${E.cierra ? ` y cierra a las ${new Date(E.cierra).toLocaleTimeString('es-ES', { hour: 'numeric', minute: '2-digit' })}` : ''}.` : ''}</p>
      ${E ? `<a class="navgoon" href="${appleMaps(g, E.b, 'w')}" target="_blank" rel="noopener">Andando hasta la subida</a>` : ''}
      <a class="navgoon" href="${appleMaps(g, f, c.final && distM(g.lat, g.lon, f.lat, f.lon) > 2500 ? 'r' : 'w')}" target="_blank" rel="noopener">${c.final && distM(g.lat, g.lon, f.lat, f.lon) > 2500 ? 'Seguir en transporte público' : 'Seguir andando'}</a>
      <button class="navgoon" data-k="ok">Cerrar</button></div>`;
    sheet.querySelector('.dsheet-x').onclick = sheet.querySelector('[data-k=ok]').onclick = () => { sheet.hidden = true; };
  }
  window.addEventListener('voyager-parked', () => { if (N.to && N.to.vueltas && NOW() - N.to.vueltas.t0 > 5000 && !N.fin) { N.fin = 1; try { aparcado(true); } finally { N.fin = 0; } } });
  // ¿Toca buscar sitio al llegar? Sí, salvo que en ese destino aparques siempre en el mismo hueco o lo hayas quitado
  const PREF = 'voyager.vueltas', llave = to => to.lat.toFixed(3) + ',' + to.lon.toFixed(3);
  function quiereVueltas(to) {
    if (!VT() || (to.stop && to.stop.fee !== 3) || to.parking || to.propioParking || (!to.stop && !to.propioEvaluado && window.VoyagerAparcar && window.VoyagerAparcar.propioConocido && window.VoyagerAparcar.propioConocido(to))) return null;   // a un aparcamiento se va directo
    const p = lsGet(PREF, {})[llave(to)]; if (to.busca) return true; if (to.sitio) return null; if (p != null) return !!p;
    return !to.habit;
  }
  const metaVueltas = to => ({ name: to.name, lat: to.lat, lon: to.lon, parkingMode:window.VoyagerParkingModes?.get(to), ...(to.stop ? { final: to.stop.final } : {}) });

  // Conduciendo, cada minuto: si hay algo cortado por delante se cambia de camino solo; si hay otro más rápido, se propone
  async function trafficTick(g) {
    const R = N.R; if (N.dv || N.to.vueltas || !TR() || !R || N.along == null || N.arrivedT || N.busy || N.tbusy || N.off || NOW() - (N.tchk || 0) < 60000) return;
    N.tchk = NOW(); N.tbusy = true;
    try {
      await TR().refresh(20000); if (N.R !== R || N.busy) return;
      let best = null;
      if (TR().hasKey() && NOW() - (R.ttT || 0) > 170000) { try { best = await live(R, N.along, g, N.to, N.noToll); } catch {} R.ttT = NOW(); if (N.R !== R || N.busy) return; }
      const cut = hitsOf(R, N.along).find(h => h.cut && h.at > N.along + 120 && !(N.tried || {})[h.id]);
      if (cut) {
        (N.tried = N.tried || {})[cut.id] = NOW(); if (cut.src === 'tomtom') N.block = [...(N.block || []), ...ptsOf(cut)].slice(-20);
        N.lastTry = 0; stat('corte'); await reroute(false);
        if (N.R && N.R !== R && !hitsOf(N.R).some(h => h.id === cut.id)) { N.note = { t: NOW(), txt: 'Rodeo un corte' + (cut.where ? ': ' + cut.where : '') }; N.noOffer = 0; }
      } else if (best && driveAllowed(best.R) && NOW() > (N.noOffer || 0)) {
        // hasta dónde vale: el punto en el que los dos caminos se separan
        const A = best.R; let fork = 0; for (const p of A.pts) { const L = locate(R, { lat: p[0], lon: p[1] }, null); if (!L || L.d > 60) break; fork = Math.max(fork, L.along); }
        if (fork > N.along + 250) { N.offer = { R: A, save: best.save, fork, t: NOW() }; N.noOffer = NOW() + 600000; stat('otra'); }
      }
    } finally { N.tbusy = false; paint(); }
  }
  const offerOn = () => { const o = N.offer; return o && driveAllowed(o.R) && NOW() - o.t < 120000 && (N.along || 0) < o.fork - 120 ? o : null; };
  function takeOffer() { const o = offerOn(); if (!o || !driveAllowed(o.R)) { N.offer = null; paint(); return; } N.R = o.R; N.along = null; N.off = 0; N.offer = null; N.note = { t: NOW(), txt: 'Camino más rápido', ok: true }; try { window.VoyagerTurn.corridor(o.R.pts); } catch {} stat('cambio'); paint(); }
  // v97 (Jesús 23/12): junto al destino, quien se sale dos veces del camino ya está buscando sitio. Antes las vueltas solo
  // empezaban en la misma puerta, y si dabas la vuelta una calle antes la app insistía en llevarte a ella
  function yaBusca(g) {
    if (!N.busca || N.dv || N.to.vueltas || N.arrivedT || N.busy || N.err || NOW() - N.lastTry < 3000 || g.speed > 45 || distM(g.lat, g.lon, N.to.lat, N.to.lon) > 250) return false;
    if (++N.desv < 2) return false;
    const de = N.to, pre = N.pre && N.pre.then(x => ({ P: x.P, R: null }));   // la vuelta preparada salía de la puerta: se pide otra desde aquí
    N.arrivedT = NOW(); buscar(metaVueltas(de), g, pre, true).then(ok => { if (!ok && N.to === de) { N.busca = false; N.sinV = true; N.arrivedT = 0; } });
    return true;
  }
  // ---------------------------------------------------------------- v98 (Jesús 23/12): giros prohibidos y calles peatonales que el mapa no sabe
  // Si la app te manda por una calle y no entras, es que no se puede: en ese viaje no vuelve a mandarte por ahí, las vueltas para
  // aparcar la evitan desde entonces y las rutas normales, a la segunda vez (la primera puede ser un despiste). Solo en ese sentido.
  // Si un día pasas por ella, se olvida. Se guarda en este aparato y, en los datos privados del viaje, para poder revisarlo.
  const GIROS = 'voyager.giros', giros = () => lsGet(GIROS, []).filter(x => x.n > 1 || NOW() - x.t < 90 * 86400000);
  function puntoEn(R, d) { let i = R.cum.findIndex(x => x >= d); if (i < 1) i = d <= 0 ? 1 : R.pts.length - 1; const u = Math.max(0, Math.min(1, (d - R.cum[i - 1]) / (R.cum[i] - R.cum[i - 1] || 1))), a = R.pts[i - 1], b = R.pts[i]; return { lat: a[0] + u * (b[0] - a[0]), lon: a[1] + u * (b[1] - a[1]), h: bearing(...a, ...b) }; }
  // Los que hay que evitar por aquí. `min`: cuántas veces tiene que haber pasado (los de este viaje valen siempre)
  function evita(g, to, min = 1) {
    const L = [...(N.no || []), ...giros().filter(x => x.n >= min)], out = [];
    for (const x of L.sort((a, b) => b.t - a.t)) {
      if (out.length >= 20) break; if (distM(x.lat, x.lon, g.lat, g.lon) > 2500 && distM(x.lat, x.lon, to.lat, to.lon) > 2500) continue;
      if (distM(x.lat, x.lon, g.lat, g.lon) < 12 || out.some(q => q.heading === x.h && distM(q.lat, q.lon, x.lat, x.lon) < 5)) continue;
      out.push({ lat: x.lat, lon: x.lon, heading: x.h, heading_tolerance: 45 });
    }
    return out;
  }
  function aprende(g) {
    const R = N.R, al = N.along; if (!R || al == null || al < 40 || NOW() - R.got < 6000 || R.total - al < 40 || !((g.acc || 99) <= 20) || !(g.speed > 5 && g.speed <= 50) || g.heading == null) return;
    // con la ruta recién cambiada no te ha dado tiempo a verla: eso no enseña nada
    const s = R.steps.find(x => x.at > al - 30 && x.at < al + 30 && x.at > 0 && !/arrive|depart/.test(x.type)), i = s ? R.steps.indexOf(s) : -1;
    if (s && /roundabout|rotary/.test(s.type)) return;   // en una rotonda, equivocarse de salida es lo normal
    const p = puntoEn(R, s ? s.at + Math.min(22, Math.max(6, s.dist / 2)) : al + 25), d = distM(g.lat, g.lon, p.lat, p.lon);
    if (d < 12 || d > 120 || Math.abs(angDiff(g.heading, p.h)) < 40) return;   // vas en ese sentido: no la has rechazado
    const x = { lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6), h: Math.round(p.h) % 360, t: NOW(), n: 1, name: (i >= 0 ? s : R.steps.filter(q => q.at <= al).pop() || {}).name || '' };
    const igual = q => distM(q.lat, q.lon, x.lat, x.lon) < 18 && Math.abs(angDiff(q.h, x.h)) < 40; if ((N.no || []).some(igual)) return;
    (N.no = N.no || []).push(x); const G = giros(), y = G.find(igual); if (y) { y.n++; y.t = x.t; } else G.push(x); lsSet(GIROS, G.slice(-300));
    try { const t = A() && A().trip(); if (t && t.nav) (t.nav.no = t.nav.no || []).length < 40 && t.nav.no.push([x.lat, x.lon, x.h, x.name]); } catch {}
  }
  function olvida(g) {
    if (!((g.acc || 99) <= 15) || !(g.speed > 8) || g.heading == null) return; const si = x => distM(x.lat, x.lon, g.lat, g.lon) < 9 && Math.abs(angDiff(g.heading, x.h)) < 30;
    if (N.no && N.no.some(si)) N.no = N.no.filter(x => !si(x)); const G = giros(); if (G.some(si)) lsSet(GIROS, G.filter(x => !si(x)));
  }
  // ¿Te has salido? En ciudad y con buena señal basta con estar a 20 m del camino, o ir hacia otro lado: 2 lecturas seguidas (unos 2 s).
  // Antes hacían falta entre 40 y 75 m y 5 s, y en calles estrechas tardaba una manzana entera en darse cuenta
  function fuera(g, L) {
    const v = g.speed == null ? 20 : g.speed, fino = v <= 65 && (g.acc || 99) <= 15; if (g.speed != null && g.speed <= 3) return { mal: false, quieto: 1 };
    if ((N.along == null || N.along < 20) && distM(g.lat, g.lon, ...N.R.pts[0]) < 50 && NOW() - N.lastTry < 12000) return { mal: L.d > 50, fino };   // recién calculada: has seguido andando mientras tanto
    if (!fino) return { mal: L.d > 35 + Math.min(40, g.acc || 0), fino };
    if (L.d > 20) return { mal: true, fino };
    const a = N.R.pts[L.seg - 1], b = N.R.pts[L.seg]; return { mal: L.d > 9 && v > 8 && g.heading != null && Math.abs(angDiff(g.heading, bearing(...a, ...b))) > 55, fino };
  }
  function onGps(g) {
    olvida(g);
    if (!N.to) return;
    const rc=reportCandidate(N.to),report=window.VoyagerParkingReports?.status(rc);if(report&&!N.busy){onReportRecalc(report.state,report,rc);return;}
    if (N.R && ZB() && typeof ZB().at === 'function') { const cur = N.R.steps.filter(s => s.at <= (N.along || 0)).pop(); try { const h = ZB().at(g.lat,g.lon,NOW(),cur && cur.ref || '').find(x => x.bites); if (h) { haltGuidance('Acceso restringido: ' + h.z.n + '. Detén la guía y comprueba la señalización.'); paint(); return; } } catch { haltGuidance('No puedo validar la posición. Guía detenida.'); paint(); return; } }
    if (N.R && NOW() - (N.zchk || 0) >= 5000) { N.zchk = NOW(); if (!recheckRoute(g)) { reroute(false); return; } }
    if (N.R && N.to.pk && DV() && DV().parking(g)) { paint(); return; }   // v1.7: dando la vuelta por dentro de un parking
    if (!N.R) { if(N.to?.vueltas?.sinAlternativa){paint();return;} if (!N.busy && NOW() - N.lastTry > 15000) reroute(true); return; }
    const L = locate(N.R, g, N.along); if (!L) return;
    const F = fuera(g, L);
    if (F.mal) {
      if (!N.off) N.offT = NOW(); N.off++;
      // fuera de la ruta de verdad: un salto suelto del GPS no cuenta
      if (F.fino ? N.off >= 2 && NOW() - N.offT > 900 : N.off >= 3 && NOW() - N.offT > 5000) {
        if (N.dicho !== N.R && !N.busy) { N.dicho = N.R; aprende(g); }
        if (yaBusca(g)) return; N.msg = 'Recalculando…'; reroute(false);
      }
    } else { N.off = 0; N.msg = ''; N.along = L.along; }
    if (N.dv && DV()) { DV().sigue(); if (!N.to || !N.R) return; }
    if (N.to.vueltas) { vueltasTick(g); paint(); return; }
    // v83: por el camino se vuelve a mirar cada minuto (la hora de llegada cambia): si ahora te multarían, cambia la ruta sola

    trafficTick(g).catch(() => {});
    const left = N.R.total - (N.along || 0);
    // v95: la primera vuelta se va preparando medio kilómetro antes, para enlazar sin parar
    if (N.busca && !N.pre && left < 600 && !N.busy) {
      const c = metaVueltas(N.to), p = N.R.pts, n = p.length, fin = { lat: p[n - 1][0], lon: p[n - 1][1], heading: bearing(...p[Math.max(0, n - 3)], ...p[n - 1]), speed: 20 };
      // las calles de la llegada, ya junto al destino, cuentan como miradas: la primera vuelta empieza por las otras
      const cola = { pts: p.filter(q => distM(q[0], q[1], c.lat, c.lon) < 300) }, V = VT();
      N.pre = V.plan(c, false).then(async P => { const visto = {}; if (P && P.Z[0]) V.vistos(V.pasa(cola, await V.calles(c.lat, c.lon)), visto); return { P, visto, R: P && P.Z[0] ? await rutaVuelta(fin, P.Z[0], visto, c) : null }; }); N.pre.catch(() => {});
    }
    // llegada: a menos de 35 m del destino, o al final de la ruta si estás cerca (≤ 70 m) o ya parado
    const dTo = distM(g.lat, g.lon, N.to.lat, N.to.lon);
    if (!N.arrivedT && !N.dv && N.along != null && (dTo < 35 || (left < 30 && (dTo < 70 || (g.speed != null && g.speed < 3))))) { N.arrivedT = NOW(); stat('llegada'); if (N.busca) { const de = N.to; buscar(metaVueltas(de), g, N.pre).then(ok => { if (!ok && N.to === de) { N.busca = false; N.sinV = true; } }); } else if (N.to.stop) setTimeout(() => review(N.to), 1500); }
    // v79: «Has llegado» ya no corta la guía si sigues andando: si te alejas más de 80 m, vuelve a guiarte
    // (antes, en la calle Bécquer, dejó de dar indicaciones antes de llegar). Se termina sola solo con la Voyager parada.
    // si aun así te alejas buscando sitio, empiezan las vueltas (salvo que las hayas quitado para este destino)
    if (N.arrivedT && !N.busca && !N.sinV && !N.to.approx && dTo > 80 && g.speed > 5 && quiereVueltas(N.to) != null && lsGet(PREF, {})[llave(N.to)] !== 0) { const de = N.to; N.busca = true; buscar(metaVueltas(de), g).then(ok => { if (!ok && N.to === de) { N.busca = false; N.sinV = true; } }); return; }
    if (N.arrivedT && !N.busca && dTo > (N.to.approx ? 250 : 80) && (g.speed == null || g.speed > 5)) { N.arrivedT = 0; N.along = null; N.R = null; N.lastTry = 0; }
    else if (N.arrivedT && NOW() - N.arrivedT > (N.to.stop ? 600000 : 60000) && (g.speed == null || g.speed < 3)) stop();
    paint();
  }
  window.addEventListener('voyager-gps', e => { try { onGps(e.detail); } catch {} });

  // ============================================================ 6. Pantalla
  const dash = $('#dash'), view = $('#dash .dview');
  if (!dash || !view) return;
  view.insertAdjacentHTML('beforeend', `
    <div id="navBan" class="navban" hidden></div>
    <div id="navBot" class="navbot" hidden><div class="naveta"><b id="navEta"></b><span id="navLeft"></span></div>
      <button id="navMapBtn" class="navbtn" aria-label="Mapa">🗺</button><button id="navEnd" class="navbtn red">Terminar</button></div>
    <div id="navMap" class="navmap" hidden><div id="navMapIn" class="navmapin"></div></div>
    <div id="navVu" class="navvu" hidden><div class="navvut"></div><div class="navvub"><button type="button" class="ok" data-v="ok">He aparcado</button><button type="button" data-v="otra">Otra zona</button></div></div>
    <div class="dov dov-bl"><button id="navGo" class="dround blue" aria-label="Ir a un destino"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg><span>Ir a</span></button></div>`);
  const ban = $('#navBan'), bot = $('#navBot'), mapEl = $('#navMap'), mapIn = $('#navMapIn');
  // Monovolumen visto desde arriba: morro arriba, parabrisas, techo largo y luna trasera
  const VOY = '<svg viewBox="0 0 26 44" width="26" height="44"><rect x="3" y="2" width="20" height="40" rx="7" fill="#3a3f47" stroke="#fff" stroke-width="2"/>'
    + '<path d="M6 12 Q13 8 20 12 L19 17 Q13 15 7 17Z" fill="#9fc4ec"/><rect x="7" y="18" width="12" height="17" rx="2" fill="#2a2e34"/>'
    + '<path d="M7 37 Q13 39 19 37 L19 35 L7 35Z" fill="#9fc4ec"/><circle cx="6.5" cy="4.5" r="1.4" fill="#ffe9a8"/><circle cx="19.5" cy="4.5" r="1.4" fill="#ffe9a8"/></svg>';
  let lastHead = null, parkLayer = null, zbeLayer = null, rot = 0, mapW = 0, mapH = 0, zoom = 16, wasHidden = true;
  let lastHtml = '', map = null, line = null, borde = null, me = null, mapOn = lsGet('voyager.navMap', true);
  const limpiaP = () => { N.park = null; if (parkLayer) { parkLayer.remove(); parkLayer = null; } };
  const vu = $('#navVu');
  // Mientras buscas: qué calle es (si se paga y cuánto), cuánto llevas y los dos botones
  function paintVu() {
    const B = N.to && N.to.vueltas, si = !!(B || (N.to && N.to.parking && N.to.de)); if (vu.hidden === si) vu.hidden = !si; dash.classList.toggle('nav-vu', si); if (!si) return;
    const g = gpsNow(), Z = g && window.VoyagerAparcar, V = Z ? Z.avisos(g.lat, g.lon, NOW(), 60, g.acc)[0] : null, z = Z ? Z.resumen(g.lat, g.lon, NOW(), g.acc) : null;
    const pto = c => `<i style="background:${c}"></i>`;
    // en una ciudad que no tengo: lo que diga el mapa de la calle por la que vas
    const m = !z && !V && B && g && N.R && (N.R.busca || []).find(x => x.fee && x.pts.some((p, i) => distM(g.lat, g.lon, p[0], p[1]) < 30 || (i && distM(g.lat, g.lon, (p[0] + x.pts[i - 1][0]) / 2, (p[1] + x.pts[i - 1][1]) / 2) < 30)));
    const h = !B ? `<b>${esc(N.to.name)}</b>` : V ? '<b class="mal">Aquí no aparques</b>' : z && z.n ? `${pto(z.col)}<b>${/^Se paga/.test(z.txt) ? 'Aquí se paga' : /^Gratis/.test(z.txt) ? 'Gratis ahora' : esc(z.n)}</b>` : m ? `<b>${m.paga ? 'Aquí se paga' : 'Gratis ahora'}</b> · mira la señal` : B.Z[B.i] && B.Z[B.i].nose ? 'Mira la señal' : '<b>Calle sin zona de pago</b>', t = vu.querySelector('.navvut'); if (t._h !== h) { t.innerHTML = h; t._h = h; }
    const o = vu.querySelector('[data-v=otra]'), ot = B ? 'Otra zona' : N.to.tierra ? 'Gratis, de tierra' : 'Seguir en la calle'; if (o.textContent !== ot) o.textContent = ot;
  }
  vu.addEventListener('click', e => {
    const k = e.target.dataset && e.target.dataset.v; if (!k || !N.to) return; const g = gpsNow();
    if (k === 'ok') aparcado(); else if (N.to.vueltas) { if (g) otraVuelta(g, true); }
    else if (N.to.tierra) { const p = N.to.tierra; N.to = { name: p.name, lat: p.lat, lon: p.lon, saved: true, parking: 1, de: N.to.de, tierra: null }; N.R = null; N.along = null; N.arrivedT = 0; N.lastTry = 0; guarda(); reroute(true); }
    else if (N.to.de && g) buscar(N.to.de, g);
  });
  function paint() {
    const on = !!N.to; paintVu();
    dash.classList.toggle('nav-on', on); document.documentElement.classList.toggle('nav-on', on);
    ban.hidden = !on; bot.hidden = !on;
    // v79: antes el mapa se escondía cada vez que el cartel crecía (carriles, «Luego…», ZBE) y volvía a salir al
    // encogerse: en el iPhone aparecía y desaparecía a cada cruce. Ahora su tamaño depende solo del hueco del 3D
    // (que no cambia en marcha): se encoge si hace falta y solo se quita si de verdad no cabe ni pequeño.
    const vh = view.clientHeight || 0, mh = vh ? Math.max(0, Math.min(250, vh - 230)) : 250;
    const ini = $('#dPerm'), iniOn = !!(ini && !ini.hidden);   // v83: con el botón INICIALIZAR a la vista, el mapa espera (lo tapaba)
    mapEl.hidden = !on || !mapOn || !N.R || mh < 130 || iniOn;
    const mhp = mh + 'px'; if (!mapEl.hidden && mapEl.style.height !== mhp) { mapEl.style.height = mhp; dash.style.setProperty('--navmaph', mhp); }
    dash.classList.toggle('nav-nomap', mapEl.hidden);
    if (!on) { lastHtml = ''; return; }
    let html, kind = 'gray';
    const R = N.R, along = N.along ?? 0;
    if (N.arrivedT) html = `<div class="navmain"><div class="navico">${arrowSvg({ type: 'arrive' })}</div><div><div class="navd">Has llegado</div><div class="navs">${esc(N.to.name || '')}${N.to.approx ? ' · el número no está en el mapa: te he traído a la calle' : ''}${N.to.pista ? '. ' + esc(N.to.pista) : ''}</div></div></div>`
      + (N.park && (N.park.last || (N.park.list || []).length) ? `<div class="navparks">${parkHtml(N.park)}</div>` : '');
    else if (!R) { $('#navEta').textContent = ''; $('#navLeft').textContent = ''; html = `<div class="navmain gray"><div class="navico">${N.busy ? '…' : '⛔'}</div><div><div class="navd">${N.busy ? 'Calculando la ruta…' : ''}</div><div class="navs">${esc(N.err || N.to.name || '')}</div></div></div>`; }
    else {
      const [s, s2] = nextSteps(R, along);
      if (!s) html = '';
      else {
        const d = s.at - along, ro = roOf(R, s),
          // v83 (Jesús 22/12): en las rotondas, el dibujo y solo el número de salida
          tx = ro ? { t: s.exit ? `${ord(s.exit)} salida` : ro.w, n: '' } : s.type === 'arrive' && N.to.vueltas ? { t: 'Enseguida, otra vuelta', n: '' } : s.type === 'arrive' && N.to.grabar ? { t: 'Fin del desvío', n: '' } : stepText(s), lanes = d < 800 ? lanesHtml(s) : '';
        kind = N.msg ? 'gray' : signKind(R, s);
        const refs = ro ? '' : plates(s.ref), ex = s.exits && /ramp|fork/.test(s.type) ? `<span class="navexit">SALIDA ${esc(String(s.exits).split(';')[0])}</span>` : '';
        html = `<div class="navmain${ro ? ' ro' : ''}"><div class="navico">${arrowSvg(s, R)}</div><div class="navtx"><div class="navd">${N.msg ? esc(N.msg) : fmtD(d)}${ex}</div>`
          + `<div class="navs">${esc(tx.t)}</div>${tx.n || refs ? `<div class="navname">${refs}${tx.n && tx.n !== s.ref ? '<b>' + esc(tx.n) + '</b>' : ''}</div>` : ''}</div></div>`
          + (lanes ? `<div class="navlanes">${lanes}</div>` : '')
          + (!lanes && s2 && s2.at - s.at < 200 ? `<div class="navthen">Luego ${arrowSvg(s2, R)} ${esc(roOf(R, s2) && s2.exit ? `rotonda, ${ord(s2.exit)} salida` : stepText(s2).t)}</div>` : '');
      }
      const sec = remainSec(R, along), left = Math.max(0, R.total - along), sT = sec * 1.15 * (R.tf || 1), at = new Date(NOW() + sT * 1000);   // un poco de margen en ciudad
      const e1 = N.to.vueltas ? 'Vuelta ' + Math.max(1, N.to.vueltas.n) : at.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }), e2 = N.to.vueltas ? String(N.to.vueltas.c.name || '').split(',')[0] : `${hm(Math.max(1, sT / 60))} · ${fmtD(left)}${N.to.name ? ' · ' + String(N.to.name).split(',')[0] : ''}`;
      if ($('#navEta').textContent !== e1) $('#navEta').textContent = e1;
      if ($('#navLeft').textContent !== e2) $('#navLeft').textContent = e2;
    }
    // v98: una sola línea de aviso cada vez, la más importante: una ZBE que multa, un corte, el camino mejor, lo que acaba de cambiar y el tráfico
    let av = '';
    if (R && ZB() && !N.arrivedT) {
      if (N._zr !== R) { N._zr = R; N.zh = restrictionHits(R) || []; }
      const g = gpsNow(), cur = R.steps.filter(s => s.at <= along && (s.ref || s.name)).pop(), inz = g ? ZB().at(g.lat, g.lon, NOW(), cur ? cur.ref : '').filter(h => h.bites) : [];
      const nx = inz.length ? null : (N.zh || []).find(h => h.at > along - 30 && h.at - along < 2500 && ZB().verdict(h.z, NOW() + (h.at - along) / 13 * 1000).bites);
      if (inz.length) av = `<div class="navzbew">⛔ Dentro de la ZBE${inz[0].st === 'multa' ? ' · multa' : ''}</div>`;
      else if (nx) av = `<div class="navzbew">⛔ ZBE a ${fmtD(Math.max(0, nx.at - along))}${nx.st === 'multa' ? ' · multa' : ' · ojo'}</div>`;
    }
    const nota = N.note && NOW() - N.note.t < 8000 ? `<div class="navtraf ${N.note.ok ? 'ok' : 'l2'}"><span>${esc(N.note.txt)}</span></div>` : '';
    if (!av && R && TR() && !N.arrivedT) {
      const o = offerOn(), fast = ((gpsNow() || {}).speed || 0) > 70;
      if (N._hr !== R || NOW() - (N._ht || 0) > 10000) { N._hr = R; N._ht = NOW(); N.hits = hitsOf(R, along); }
      const h = (N.hits || []).find(x => x.to >= along - 30 && x.at - along < (x.lvl >= 2 ? (fast ? 10000 : 4000) : x.src === 'avila' ? 400 : 1500));
      const ht = h && `<div class="navtraf l${h.lvl}"><span>${h.at - along > 50 ? fmtD(h.at - along) + ' · ' : ''}${esc(h.txt)}</span></div>`;
      if (o) av = `<div class="navtraf ok"><span><b>${hm(o.save / 60)} menos</b></span><button class="navswap">Cambiar</button></div>`;
      else if (h && h.cut) av = ht; else av = nota || ht || '';
    }
    // v1.3: la calle para grabar, solo si no hay nada más importante que decir (una ZBE, un corte, otro camino)
    if (R && DV() && !N.arrivedT && !/navzbew|navswap|navtraf l[23]/.test(av)) av = DV().tira() || av;
    html += av || nota;
    const PR=window.VoyagerParkingReports,rc=reportCandidate(N.to),pos=gpsNow();if(PR&&rc&&!N.busy&&pos){const pt=PR.candidate(rc);if(pt&&distM(pos.lat,pos.lon,pt.lat,pt.lon)<650)html+=PR.controls(rc,NOW(),{showName:true});}
    if(R&&!N.arrivedT)html+=sanButton(R,false,along,1200,N.zh);
    if (N.arrivedT) kind = 'white';
    if (ban.dataset.k !== kind) ban.dataset.k = kind;
    // el aviso rojo de la ITV va pegado arriba: el cartel se pone justo debajo para que no lo tape
    const lb = document.getElementById('itvLockBar'), off = lb && !lb.hidden ? Math.max(0, lb.getBoundingClientRect().bottom - view.getBoundingClientRect().top) : 0;
    const top = off ? off + 6 + 'px' : '';
    if (ban.style.top !== top) ban.style.top = top;
    if (html !== lastHtml) { ban.innerHTML = html; lastHtml = html; window.VoyagerParkingReports?.bind(ban,()=>reportCandidate(N.to),onReportRecalc); }
    const nh = ban.offsetHeight + off + 'px'; if (dash.style.getPropertyValue('--navh') !== nh) dash.style.setProperty('--navh', nh);
    paintMap();
  }
  function paintMap() {
    if (mapEl.hidden || typeof L === 'undefined') { wasHidden = true; return; }
    const g = gpsNow();
    // Mapa con la dirección de la marcha hacia arriba: el mapa de dentro es un cuadrado del tamaño de la diagonal
    // y se gira al revés del rumbo; el recuadro de fuera (más alto que ancho) recorta lo que sobra.
    const w = mapEl.clientWidth, h = mapEl.clientHeight;
    if (w && h && (w !== mapW || h !== mapH)) {
      mapW = w; mapH = h; const dg = Math.ceil(Math.hypot(w, h)) + 2;
      Object.assign(mapIn.style, { width: dg + 'px', height: dg + 'px', left: (w - dg) / 2 + 'px', top: (h - dg) / 2 + 'px' });
      if (map) map.invalidateSize(false);
    }
    if (!map) {
      // sin animaciones de Leaflet (fundidos y zoom animado): dentro de un recuadro girado el iPhone las pinta mal
      map = L.map(mapIn, { zoomControl: false, attributionControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, keyboard: false,
        fadeAnimation: false, zoomAnimation: false, markerZoomAnimation: false, inertia: false });
      // servidor sin subdominios (lo que pide OpenStreetMap), teselas de reserva alrededor y reintento si una falla
      // (con poca cobertura se quedaban huecos grises para siempre)
      const tl = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, keepBuffer: 4, updateWhenIdle: false, updateWhenZooming: false });
      tl.on('tileerror', e => {
        const t = e.tile, n = (t._try || 0) + 1; if (n > 4) return; t._try = n;
        setTimeout(() => { if (t.isConnected && e.coords) t.src = tl.getTileUrl(e.coords) + (tl.getTileUrl(e.coords).includes('?') ? '&' : '?') + 'r=' + n; }, 2500 * n);
      });
      tl.addTo(map);
      map.setView(g ? [g.lat, g.lon] : N.R.pts[0], zoom);
    }
    if (wasHidden) { wasHidden = false; map.invalidateSize(false); map._lastPan = 0; }
    if (!line || line._r !== N.R) {
      if (line) line.remove(); if (borde) { borde.remove(); borde = null; }
      // 1.5 (Jesús 26/12): buscando sitio, la ruta va siempre del mismo color, sea cual sea la zona: magenta con borde oscuro, que no
      // se parece a nada de lo que pinta el mapa. Si la calle es de pago lo dice el letrero
      const bus = !!N.to.vueltas; if (bus) borde = L.polyline(N.R.pts, { color: '#2a0020', weight: 11, opacity: .9, interactive: false }).addTo(map);
      line = L.polyline(N.R.pts, { color: bus ? '#ff1fa8' : '#2f8bff', weight: 7, opacity: bus ? 1 : .9 }).addTo(map); line._r = N.R;
      // las ZBE que cruza la ruta: rojo si multa, naranja con cuidado, gris si no multa
      if (zbeLayer) zbeLayer.remove(); zbeLayer = L.layerGroup().addTo(map);
      if (ZB()) for (const h of restrictionHits(N.R) || []) {
        const col = h.st === 'multa' ? '#e0262b' : h.st === 'cuidado' ? '#f08c00' : '#8a939c';
        if (!h.z.mapPoly && !h.z.poly?.length) { if (h.point) L.circleMarker(h.point, {radius: 6,color: col,interactive:false}).addTo(zbeLayer); continue; }
        L.polygon(h.z.mapPoly || h.z.poly, { color: col, weight: 2, opacity: .9, fillColor: col, fillOpacity: .12, dashArray: h.z.aprox ? '6 5' : null, interactive: false }).addTo(zbeLayer);
      }
      if (N.to.vueltas) { const c = N.to.vueltas.c; L.circleMarker([c.lat, c.lon], { radius: 7, color: '#fff', weight: 2, fillColor: '#d81e1e', fillOpacity: 1, interactive: false }).addTo(zbeLayer); }
      if (borde) borde.bringToFront(); line.bringToFront();
    }
    if (N.park && !parkLayer) {
      parkLayer = L.layerGroup().addTo(map);
      const pin = (p, cls) => L.marker([p.lat, p.lon], { icon: L.divIcon({ className: 'navme', iconSize: [20, 20], iconAnchor: [10, 10], html: `<span class="navp ${cls}">P</span>` }), interactive: false }).addTo(parkLayer);
      if (N.park.last) pin(N.park.last, 'last');
      for (const p of N.park.list || []) pin(p, '');
      L.circleMarker([N.to.lat, N.to.lon], { radius: 6, color: '#fff', weight: 2, fillColor: '#d81e1e', fillOpacity: 1 }).addTo(parkLayer);
    }
    if (g) {
      // tu Voyager vista desde arriba (gris oscuro como la de verdad), girada hacia donde vas
      if (!me) me = L.marker([g.lat, g.lon], { icon: L.divIcon({ className: 'navme', iconSize: [26, 44], iconAnchor: [13, 22], html: VOY }), interactive: false, keyboard: false }).addTo(map);
      me.setLatLng([g.lat, g.lon]);
      if (g.heading != null && (g.speed || 0) > 3) lastHead = g.heading;
      const hd = lastHead || 0;
      const el = me.getElement && me.getElement(), car = el && el.firstElementChild; if (car) car.style.transform = `rotate(${hd}deg)`;
      // giro del mapa por el camino corto (sin dar la vuelta entera al pasar de 359° a 0°)
      const want = -hd; rot += ((want - rot) % 360 + 540) % 360 - 180;
      const tf = `rotate(${rot.toFixed(1)}deg)`; if (mapIn.style.transform !== tf) mapIn.style.transform = tf;
      // zoom según la velocidad, con margen: antes, rodando a unos 40 km/h, saltaba de 15 a 16 y vuelta a cada momento,
      // y cada salto borraba el mapa y lo volvía a pintar (el «parpadeo»)
      const sp = g.speed || 0;
      if (zoom === 16 && sp > 48) zoom = 15;
      else if (zoom === 15 && sp > 78) zoom = 14;
      else if (zoom === 15 && sp < 32) zoom = 16;
      else if (zoom === 14 && sp < 62) zoom = 15;
      const z = zoom;
      if (!map._lastPan || NOW() - map._lastPan > 900 || map.getZoom() !== z) {
        // la Voyager abajo del recuadro, para ver más de lo que viene por delante
        const off = mapH * 0.22, r = hd * Math.PI / 180, pt = map.project([g.lat, g.lon], z);
        map.setView(map.unproject(L.point(pt.x + Math.sin(r) * off, pt.y - Math.cos(r) * off), z), z, { animate: false }); map._lastPan = NOW();
      }
    }
  }
  $('#navEnd').addEventListener('click', stop);
  // al tocar (no al soltar): el cartel se repinta cada poco y se comería el toque
  ban.addEventListener('pointerdown', e => {
    if(e.target.closest?.('.navswap')){takeOffer();return;}
    const b=e.target.closest?.('[data-san]');if(!b||!N.to)return;
    if(reportSanClosed(b.dataset.san==='closed')){
      haltGuidance('San Segundo cerrada: buscando otra ruta…'); N._zr=null;N.lastTry=0;paint();reroute(false);
    }
  });
  $('#navMapBtn').addEventListener('click', () => { mapOn = !mapOn; lsSet('voyager.navMap', mapOn); paint(); if (map) setTimeout(() => map.invalidateSize(), 50); });

  // ---------------------------------------------------------------- Elegir destino
  const RECENT = 'voyager.navRecent';
  function recentAdd(to) {
    if (to.saved) return;   // los guardados ya salen arriba
    const r = lsGet(RECENT, []).filter(x => Math.abs(x.lat - to.lat) > 1e-4 || Math.abs(x.lon - to.lon) > 1e-4);
    r.unshift({ name: to.name, lat: to.lat, lon: to.lon }); lsSet(RECENT, r.slice(0, 6));
  }
  const sheet = $('#dSheet');
  const fmtE = n => n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  const hhmm = t => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const FR = () => Object.assign({ walkKm: 3, walkKmh: 5 }, ((D() || {}).freno || {}).cfg || {});

  // ---------------------------------------------------------------- 4) Destinos según el día y la hora
  // Cuenta cuántas veces has terminado un viaje cerca de cada destino el mismo día de la semana y a una hora
  // parecida (diario de viajes). Los que más, arriba, con «Sueles ir a esta hora».
  const geoCache = () => lsGet('voyager.geo', {});
  function habitScore(ll, t = NOW()) {
    const d = D(); if (!d || !ll) return { s: 0, n: 0 };
    const dow = new Date(t).getDay(), m = new Date(t).getHours() * 60 + new Date(t).getMinutes();
    let s = 0, n = 0;
    for (const x of d.diary || []) {
      const L = x.line; if (!L || L.length < 2 || !x.start) continue;
      const b = L[L.length - 1]; if (distM(b[0], b[1], ll.lat, ll.lon) > 350) continue;
      n++;
      const z = new Date(x.start), dm = Math.abs(z.getHours() * 60 + z.getMinutes() - m), same = z.getDay() === dow;
      if (dm <= 90) s += same ? 3 : 1;
    }
    return { s, n };
  }
  // Las direcciones guardadas se buscan una vez y se quedan en el aparato; se van buscando poco a poco
  async function geoAll(dests) {
    for (const x of dests) { if (geoCache()[x.query]) continue; try { await window.VoyagerTurn.geocode(x.query); } catch {} await new Promise(r => setTimeout(r, 1100)); }
  }

  // ---------------------------------------------------------------- 7) Aparcar al llegar
  function lastPark(to) {
    const d = D(); if (!d) return null; let best = null;
    for (const x of d.diary || []) {
      const L = x.line; if (!L || L.length < 2) continue;
      const b = L[L.length - 1], dd = distM(b[0], b[1], to.lat, to.lon); if(window.VoyagerParkingEditor?.eliminadoEn?.({lat:b[0],lon:b[1]}))continue;
      if (dd <= 400 && (!best || x.start > best.t)) best = { lat: b[0], lon: b[1], t: x.start, d: dd };
    }
    return best;
  }
  async function parkings(to, t = NOW()) {
    // v95: donde hay zonas y parkings guardados, salen con su precio (aparcar.js); en el resto, lo que diga el mapa
    const AZ = window.VoyagerAparcar, l = AZ ? AZ.cerca(to.lat, to.lon, t) : []; if (l.length) return l;
    if (!window.VoyagerOSM) return [];
    try {
      const j = await window.VoyagerOSM.post(`[out:json][timeout:12];nwr["amenity"="parking"](around:600,${to.lat.toFixed(5)},${to.lon.toFixed(5)});out center 30;`, 12000);
      return (j.elements || []).map(e => ({ lat: e.lat ?? (e.center && e.center.lat), lon: e.lon ?? (e.center && e.center.lon), t: e.tags || {} }))
        .filter(p => p.lat != null && !window.VoyagerParkingEditor?.bloqueadoEn({lat:p.lat,lon:p.lon,name:p.t.name},t,60) && !/^(private|no|customers)$/.test(p.t.access || '') && !/^(street_side|lane)$/.test(p.t.parking || ''))
        .map(p => ({ lat: p.lat, lon: p.lon, d: distM(p.lat, p.lon, to.lat, to.lon), name: p.t.name || (p.t.parking === 'underground' ? 'Parking subterráneo' : 'Aparcamiento'), fee: p.t.fee === 'yes' ? 'de pago' : p.t.fee === 'no' ? 'gratis' : '' }))
        .sort((a, b) => a.d - b.d).slice(0, 3);
    } catch { return []; }
  }
  function parkHtml(P) {
    if (!P) return '';
    const out = [];
    if (P.zona) out.push(P.zona);
    if (P.last) out.push(`<div class="navpk"><span class="navp last">P</span>La última vez aparcaste a ${fmtD(P.last.d)} del destino <small>(${new Date(P.last.t).toLocaleDateString('es-ES', { day: 'numeric', month: 'numeric' })})</small></div>`);
    for (const p of P.list || []) out.push(`<div class="navpk"><span class="navp">P</span>${esc(p.name)} · a ${fmtD(p.d)}${p.fee ? ' · ' + p.fee : ''}</div>`);
    return out.join('');
  }

  // ---------------------------------------------------------------- 3) Lo que cuesta el viaje (de tus cuentas)
  // Con los últimos viajes del diario: gasoil por km y coste total por km (gasoil + seguro, taller, ITV,
  // pérdida de valor… de Money Lover, como el resto de la app).
  function costPerKm(routeKm = 0) {
    const d = D(), xs = ((d && d.diary) || []).filter(x => x.km > 0.3 && x.eur != null).slice(-40);
    const km = xs.reduce((a, x) => a + x.km, 0);
    if (km > 5) {
      const c = { fuel: xs.reduce((a, x) => a + (x.fuelEur || 0), 0) / km, all: xs.reduce((a, x) => a + x.eur, 0) / km };
      // viajes largos: el gasoil por km de tus viajes de carretera (más de 25 km), no el de ciudad con el motor frío
      const ls = ((d && d.diary) || []).filter(x => x.km > 25 && x.fuelEur > 0).slice(-20), lk = ls.reduce((a, x) => a + x.km, 0);
      if (routeKm > 30 && lk > 50) { const f = ls.reduce((a, x) => a + x.fuelEur, 0) / lk; c.all += f - c.fuel; c.fuel = f; c.road = true; }
      return c;
    }
    let p = 1.5; try { p = A().fuelPrice().p || p; } catch {}
    return { fuel: p * 0.09, all: p * 0.09 + 0.15, guess: true };
  }

  // ---------------------------------------------------------------- Peajes: con o sin, en dinero y en tiempo
  // Subida acumulada de la ruta (metros), con las alturas del terreno de Open-Meteo (100 puntos repartidos)
  async function climb(R) {
    if (!R || R.total < 3000) return 0;
    const n = Math.min(100, Math.max(10, Math.round(R.total / 1000))), lat = [], lon = []; let j = 0;
    for (let k = 0; k < n; k++) { const want = R.total * k / (n - 1); while (j < R.cum.length - 1 && R.cum[j] < want) j++; lat.push(R.pts[j][0].toFixed(4)); lon.push(R.pts[j][1].toFixed(4)); }
    try {
      const e = (await fetchJ(`https://api.open-meteo.com/v1/elevation?latitude=${lat.join(',')}&longitude=${lon.join(',')}`, 10000)).elevation || [];
      let up = 0; for (let i = 1; i < e.length; i++) if (e[i] - e[i - 1] > 2) up += e[i] - e[i - 1];
      return Math.round(up);
    } catch { return null; }
  }
  // Gasoil de una ruta: lo de siempre por km (tu media real) + lo que cuesta subir puertos por encima de lo normal (~8 m por km).
  // Subir 1 m con la Voyager cargada (~2.200 kg) gasta ~0,0019 L de gasoil (motor diésel ~32 % de rendimiento).
  function fuelOf(R, up, c, p) {
    const km = R.total / 1000, extraL = up == null ? 0 : Math.max(0, up - 8 * km) * 0.0019;
    return { eur: km * c.fuel + extraL * p, extraL };
  }
  const fmtMin = s => hm(s / 60);
  function tollHtml(T, t0) {
    if (!T || !T.hasToll) return '';
    const it = T.items.map(x => `${esc(x.txt)}${x.band ? ` · ${esc(x.band)}` : ''}: <b>${x.eur == null ? 'sin precio guardado' : fmtE(x.eur)}</b>`).join('<br>');
    return `<div class="navtoll">🛣️ Peaje <b>${fmtE(T.eur)}</b>${T.missing ? ' <b class="warn">+ tramos sin precio guardado</b>' : ''} <small>(pasando hacia las ${hhmm(t0)})</small><div class="navtolls">${it}</div></div>`;
  }

  // ZBE (v74): la Voyager no tiene pegatina. Qué zonas cruza la ruta y si a la hora en que llegas multan.
  const ZB = () => window.VoyagerZBE;
  const zbeIco = h => h.st === 'libre' ? '✅' : h.st === 'pronto' ? 'ℹ️' : h.bites ? (h.st === 'multa' ? '⛔' : '⚠️') : '🕒';
  const restrictionsCredit = '<small>Datos <a href="https://atlaszbe.es" target="_blank" rel="noopener">Atlas ZBE</a>, ODbL 1.0; DGT, MITECO y ayuntamientos; datos municipales ES/PT. Fuentes y fecha por zona si constan.</small>';
  function coverageHtml(to,R) {
    const E = ZB(); let cov, rev = '';
    try { if (E) { rev = E.rev ? E.rev() : ''; cov = R && E.coverageForRoute ? E.coverageForRoute(R) : E.coverage ? E.coverage(to && (to.municipality || to.municipio || to.city)) : null; } } catch {}
    const unknown = cov && Array.isArray(cov.unknownGeometry) ? cov.unknownGeometry.length : 0; const known = cov && cov.known; const note = cov && Array.isArray(cov.notes) ? cov.notes.slice(0,2).map(esc).join(' · ') : '';
    return '<p class="hint">Cobertura cartográfica parcial. Las zonas sin datos no se consideran libres. Respeta las señales y confirma permisos.' + (rev ? ' Datos: ' + esc(rev) + '.' : '') + (unknown ? ' Zonas sin geometría en esta cobertura: ' + unknown + '.' : '') + (!known ? ' Cobertura local no confirmada.' : '') + (note ? ' ' + note : '') + '</p>';
  }
  function sourceHtml(z) {
    const s = z.source, text = typeof s === 'string' ? s : s && (s.name || s.dataset || s.url || s.officialUrl);
    const url = s && typeof s === 'object' && (s.officialUrl || s.url || (s.references || [])[0]);
    const link = typeof url === 'string' && /^https:\/\//i.test(url) ? ' <a href="' + esc(url) + '" target="_blank" rel="noopener">Fuente oficial</a>' : '';
    return '<small>' + esc([text,z.verifiedAt].filter(Boolean).join(' · ') || 'Fuente/fecha por zona no disponible') + link + '</small>';
  }
  function sanButton(R,always=false,along=0,limit=Infinity,hits){
    if(!ZB()?.setSanSegundoClosed)return '';
    if(ZB().sanSegundoClosed())return always?'<div class="navsanwarn"><small>San Segundo marcada como cerrada hoy</small><button type="button" class="navsanbtn" data-san="open">Calle San Segundo abierta</button></div>':'';
    const hit=R&&(hits||restrictionHits(R)||[]).find(h=>h.variableClosure&&(h.until??h.at)>=along-15&&h.at-along<limit);
    if(!hit&&!always)return '';
    return '<div class="navsanwarn">'+(hit?.precautionWindow?'<small>Posible cierre por afluencia · mira las vallas</small>':always?'<small>San Segundo · cierres variables durante el día</small>':'<small>Comprueba las vallas de San Segundo</small>')+'<button type="button" class="navsanbtn" data-san="closed">Calle San Segundo cerrada</button></div>';
  }
  function reportSanClosed(closed){
    if(!ZB()?.setSanSegundoClosed)return false;
    ZB().setSanSegundoClosed(closed);
    return true;
  }
  function zbeLine(h) {
    const z = h.z, ap = z.aprox ? ' <small>(zona aproximada)</small>' : '';
    const what = h.variableClosure ? (h.userReportedClosed?'<b>cierre señalado por ti; ruta bloqueada</b>':h.precautionWindow?'posible cierre por afluencia; comprueba las vallas':'horario variable; comprueba señalización') : h.bites ? '<b>ruta bloqueada</b>' : h.notEnforced ? 'restricción en fase sin sanción; confirma señalización' : h.st === 'pronto' ? 'vigencia futura; comprobar' : 'sin bloqueo cartografiado a esa hora';
    return `<div class="navzl ${h.st}${h.bites ? ' bites' : ''}">${zbeIco(h)} Restricción de <b>${esc(z.n)}</b>${h.t ? ` hacia las ${hhmm(h.t)}` : ''}: ${what}.${ap} <small>${esc(z.nota)}</small>${sourceHtml(z)}</div>`;
  }
  function zbeHtml(R) {
    // (la ZBE de donde sales, si no multa, no se cuenta: es tu ciudad)
    const hits = (restrictionHits(R) || []).filter(h => !(h.at < 50 && h.st === 'libre')); if (!hits.length) return restrictionsCredit;
    const bad = hits.filter(h => h.bites);
    return `<div class="navzbe${bad.length ? ' zbad' : ''}">${bad.length ? `<div><b>🚫 Esta ruta bloqueada entra en ${bad.length === 1 ? 'una zona con restricciones' : bad.length + ' zonas con restricciones'}.</b>${bad.some(h => h.at > R.total - 60) ? ' El destino está dentro: aparca antes de entrar.' : ''}</div>` : ''}${hits.map(zbeLine).join('')}${restrictionsCredit}</div>`;
  }
  // Consulta local: el censo municipal es un inventario, no una prueba de ausencia de restricciones.
  const normCity = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  function municipalitySearch(query) {
    const data = window.VOY_RESTRICCIONES || {}, rows = data.municipalities || [], q = normCity(query);
    if (!q) return [];
    const exact = [], partial = [];
    for (const m of rows) {
      const n = m.name || m.municipality || '', a = [n,m.municipality,m.id,m.ine,m.code,...(m.aliases || []),...n.split('/'),...n.split(',').length > 1 ? [n.split(',').reverse().join(' ').trim()] : []].map(normCity).filter(Boolean);
      if (a.includes(q)) exact.push(m);
      else if (a.some(x => x.startsWith(q))) partial.push(m);
      else if (q.length >= 3 && a.some(x => x.includes(q))) partial.push(m);
    }
    const byName = (a,b) => (a.name || a.municipality || '').localeCompare(b.name || b.municipality || '', 'es');
    return [...exact.sort(byName), ...partial.sort(byName)].slice(0,12);
  }
  function municipalityZones(m) {
    const data = window.VOY_RESTRICCIONES || {}, zones = data.zones || [];
    const ids = new Set([...(m.zbeZoneIds || []),...(m.accessZoneIds || []),...(m.zone_ids || [])]);
    const code = String(m.ine || m.code || ''), country = m.country || '', names = [m.name,m.municipality,...(m.aliases || [])].map(normCity).filter(Boolean);
    return zones.filter(z => ids.has(z.id) || (!!code && (country === 'ES' && !z.country || country === z.country) && [z.municipalityIne,z.municipalityCode,z.ine,...(z.otherMunicipalitiesIne || [])].filter(v=>v!=null).map(String).includes(code)) || ((country === z.country || country === 'ES' && !z.country) && names.includes(normCity(z.municipality))));
  }
  function municipalityCard(m, query) {
    const L = municipalityZones(m), mapped = z => !!(z.geometry && z.geometry.type && z.geometry.coordinates && z.geometry.coordinates.length), access = z => z.kind !== 'zbe' && z.kind !== 'zer';
    const A = L.filter(access), E = L.filter(z=>!access(z)), n = a=>a.filter(mapped).length;
    const partial = String(m.coverage || '').startsWith('partial') || L.length > 0;
    const name = m.name || m.municipality, code = m.id || m.ine || m.code, place = [m.country === 'PT' ? 'Portugal' : 'España',m.province || m.region,code].filter(Boolean).join(' · ');
    const date = [m.inventoryUpdated,...L.map(z=>z.verifiedAt || z.source?.atlasVerifiedAt)].filter(Boolean).sort().pop();
    const localSource = m.source || (m.country==='ES' && m.inventoryUpdated ? 'Inventario ZBE' : '');
    const exact = [name,m.municipality,...(m.aliases || []),...String(name).split('/'),code,m.code,m.ine].map(normCity).includes(normCity(query));
    const details = L.map(z => {
      const k=z.kind==='zbe'?'ZBE':z.kind==='zer'?'ZER':z.kind==='gate'?'Punto de acceso':'Acceso condicionado';
      return '<div class="navzl"><b>'+esc(z.name || z.id)+'</b><small> · '+k+' · '+(mapped(z)?' geometría registrada':' geometría pendiente')+'</small><br><small>'+esc(z.note || '')+'</small>'+sourceHtml(z)+'</div>';
    }).join('');
    return '<details class="navmuni"'+(exact?' open':'')+'><summary><b>'+esc(name)+'</b> · '+esc(place)+'</summary><div class="navzl"><b>'+ (partial?'Cobertura parcial':'Cobertura desconocida / sin auditoría individual confirmada')+'</b><br><small>Registros ZBE/ZER: '+n(E)+' con geometría · '+(E.length-n(E))+' sin geometría.<br>Registros de accesos: '+n(A)+' con geometría · '+(A.length-n(A))+' sin geometría.</small><br><small>Estos son recuentos del inventario, no del total real de restricciones. No garantizan acceso permitido.</small><br><small>'+esc([localSource,date?'Fecha más reciente registrada: '+date:'Sin fecha de verificación local confirmada'].filter(Boolean).join(' · '))+'</small></div>'+details+'</details>';
  }
  function zbeListSheet() {
    const data=window.VOY_RESTRICCIONES || {}, total=(data.municipalities || []).length;
    sheet.innerHTML = `<div class="dsheet-in navsheet"><button class="dsheet-x" aria-label="Cerrar">✕</button><h3>ZBE y accesos condicionados</h3>${sanButton(null,true)}
      <p class="hint">Tu Voyager no tiene pegatina de la DGT. Inventario: ${total.toLocaleString('es-ES')} municipios. Cobertura parcial; nunca garantiza el acceso libre.</p>
      <div class="navq"><input type="search" class="navmuniq" aria-label="Municipio o código" placeholder="Municipio o código (Ávila, Porto...)"></div>
      <div class="navmuniresult"><p class="hint">Busca un municipio de España o Portugal para ver la cobertura y las fuentes de sus registros.</p></div>
      ${coverageHtml(null,null)}${restrictionsCredit}</div>`;
    sheet.hidden=false; sheet.querySelector('.dsheet-x').onclick=()=>{sheet.hidden=true;};
    const sb=sheet.querySelector('[data-san]');if(sb)sb.onclick=()=>{reportSanClosed(sb.dataset.san==='closed');zbeListSheet();if(N.to){haltGuidance('Actualizado estado de San Segundo.');N.lastTry=0;reroute(false);}};
    const input=sheet.querySelector('.navmuniq'), result=sheet.querySelector('.navmuniresult');
    input.oninput=()=>{
      const q=input.value.trim();
      if (!q) {result.innerHTML='<p class="hint">Busca por municipio, nombre bilingüe o código.</p>';return;}
      const hits=municipalitySearch(q);
      result.innerHTML=hits.length?hits.map(m=>municipalityCard(m,q)).join(''):'<p class="hint">Municipio no localizado en el inventario. Cobertura desconocida: comprueba las fuentes oficiales y la señalización.</p>';
      if(hits.length===12) result.innerHTML+='<p class="hint">Mostrando hasta 12 coincidencias; escribe el municipio completo para afinar.</p>';
    };
  }

  // ---------------------------------------------------------------- Antes de salir: la ruta, el coste, andando y el aparcamiento
  // v79: una dirección escrita a mano puede no existir en el mapa (p. ej. «Avenida Derechos Humanos 82»): el buscador
  // la deja en cualquier punto de la calle y la app daba «Has llegado» unos 200 m antes. Si tus viajes suelen
  // terminar cerca (≤ 300 m, al menos 2 veces), el destino pasa a ser el sitio donde aparcas de verdad.
  function habitPoint(to) {
    // solo para tus destinos guardados: un sitio nuevo buscado nunca se cambia por otro donde sueles aparcar
    const d = D(); if (!d || !to || to.habit || to.explicitPoint || !to.saved) return to;
    const ends = [];
    for (const x of d.diary || []) {
      const L = x.line; if (!L || L.length < 2) continue;
      const b = L[L.length - 1]; if(window.VoyagerParkingEditor?.eliminadoEn?.({lat:b[0],lon:b[1]}))continue; if (distM(b[0], b[1], to.lat, to.lon) <= 300) ends.push(b);
    }
    if (ends.length < 2) return to;
    // el sitio con más finales de viaje a menos de 60 m (así uno raro no lo mueve)
    let best = null, bn = 0;
    for (const a of ends) { const n = ends.filter(b => distM(a[0], a[1], b[0], b[1]) <= 60).length; if (n > bn) { bn = n; best = a; } }
    if (bn < 2) return to;
    const near = ends.filter(b => distM(best[0], best[1], b[0], b[1]) <= 60), mid = k => near.map(b => b[k]).sort((u, v) => u - v)[near.length >> 1];
    const lat = mid(0), lon = mid(1);
    return distM(lat, lon, to.lat, to.lon) < 15 ? to : Object.assign({}, to, { lat, lon, habit: true });
  }
  // Al llegar al aparcamiento de fuera de la ZBE: cómo seguir
  const appleMaps = (a, b, how) => `https://maps.apple.com/?saddr=${a.lat.toFixed(5)},${a.lon.toFixed(5)}&daddr=${b.lat.toFixed(5)},${b.lon.toFixed(5)}&dirflg=${how}`;
  const feeTxt = p => (p.fee === 2 ? ((p.x || {}).c ? 'gratis con condiciones' : 'gratis') : p.fee === 3 ? ((p.x || {}).g === 1 ? 'calle de pago, gratis a esa hora' : (p.x || {}).g ? 'calle de pago, suele ser gratis a esa hora: mira la señal' : 'calle de pago') : p.fee === 1 ? 'parking de pago' : 'mira si es de pago') + ((p.x || {}).max ? `, máximo ${hm(p.x.max)}` : '');
  function stopHow(S) {
    const w = Math.round(S.d * 1.25 / 1000 / ((FR() || {}).walkKmh || 4.8) * 60);
    return { w, txt: `${fmtD(S.d)} de ${esc(String(S.final.name || 'tu destino').split(',')[0])}` + (w <= 45 ? ` · ${hm(w)} andando` : '') + (S.tr ? `<br>${esc(S.tr)} a ${fmtD(S.trm)}` : '') + ` · <b>${feeTxt(S)}</b>` + (S.nota ? `<small>${esc(S.nota)}</small>` : S.fee === 2 ? `<small>Gratis según el mapa, sin comprobar: mira la señal al llegar.${(S.x || {}).s === 1 ? ' Es un descampado de tierra.' : (S.x || {}).s === 2 ? ' No sé si es de tierra.' : ''}</small>` : '') };
  }
  function review(to) {
    const S = to.stop, f = S.final, H = stopHow(S);
    sheet.hidden = false;
    sheet.innerHTML = `<div class="dsheet-in navsheet"><button class="dsheet-x" aria-label="Cerrar">✕</button><h3>Has parado fuera de la ZBE</h3>
      <div class="navstop"><b>${esc(to.name)}</b><span>A ${H.txt}</span></div>
      <a class="navgoon" href="${appleMaps(to, f, 'w')}" target="_blank" rel="noopener">🥾 Seguir andando${H.w <= 90 ? ' · ' + hm(H.w) : ''}</a>
      <a class="navgoon" href="${appleMaps(to, f, 'r')}" target="_blank" rel="noopener">🚌 Seguir en transporte público</a>
      <button class="navgoon" data-k="otro">🅿️ Buscar otro aparcamiento</button>
      <button class="navgoon" data-k="ir">Otro destino</button></div>`;
    sheet.querySelector('.dsheet-x').onclick = () => { sheet.hidden = true; };
    sheet.querySelector('[data-k=ir]').onclick = () => { stop(); openSheet(); };
    sheet.querySelector('[data-k=otro]').onclick = () => otherStop(to);
  }
  async function otherStop(to) {
    const S = to.stop, g = gpsNow(), z = ZB().list().find(x => x.n === S.zone), box = sheet.querySelector('.navsheet'); if (!g || !z) return;
    const not = [...S.not, to.lat + ',' + to.lon], b = await bestStop(g, S.final, z, NOW(), not);
    if (!box.isConnected || sheet.hidden) return;
    if (b) preview(stopDest(b.p, S.final, z, not), { pre: b.R });
    else { const p = document.createElement('p'); p.className = 'hint'; p.textContent = 'No encuentro otro aparcamiento cerca fuera de la zona.'; box.append(p); }
  }
  // opts.pre: ruta candidata calculada; sin modo de ignorar restricciones.
  function rutaPropiaValida(Q, p) {
    const fin = Q && Q.pts && Q.pts[Q.pts.length - 1];
    return !!(fin && driveAllowed(Q) && !noPasa(Q) && !hitsOf(Q).some(h => h.cut) && distM(fin[0], fin[1], p.lat, p.lon) <= 75);
  }
  function parkScheduleBlocked(to,R) {
    if(!to||!window.VoyagerParkingEditor)return false;
    const t=NOW()+(R?tDur(R)*1000:0), m=to.parkingMinutes??(to.stop?60:0), E=window.VoyagerParkingEditor;
    return !!((to.parking||to.stop||to.propioParking?.punto)&&E.bloqueadoEn(to,t,m)) ||
      !!(to.propioParking?.hours&&E.scheduleOpen(to.propioParking.hours,t,m)===false);
  }
  async function preview(to, opts = {}) {
    const { pre } = opts; const mobility=window.VoyagerMobility, received=!!opts.origin; const PM=window.VoyagerParkingModes; if (!to.stop && !to.propioParking && (!PM||PM.get(to)==='habitual')) {const original=to;to=habitPoint(to);if(to!==original&&PM)to={...to,parkingModeOrigin:{name:original.name,lat:original.lat,lon:original.lon,saved:original.saved}};}
    const PA = window.VoyagerAparcar;
    if (!to.stop && !to.propioParking && PA && PA.propioConocido) { const p = PA.propioConocido(to); if (p) to = { ...to, propioParking: { n: p.n, plazas: p.plazas, conocido: true }, destinoOriginal: { ...to } }; }
    sheet.hidden = false;
    busN++; sheet.innerHTML = `<div class="dsheet-in navsheet"><button class="dsheet-x" aria-label="Cerrar">✕</button><h3>${esc((to.stop ? to.stop.final.name : to.name) || 'Destino')}</h3>${to.saved ? '' : '<button class="navsave">☆ Guardar</button>'}<div class="navprev"><p class="hint">Calculando la ruta…</p></div></div>`;
    sheet.querySelector('.dsheet-x').onclick = () => { sheet.hidden = true; };
    const sv = sheet.querySelector('.navsave');if(received&&sv)sv.hidden=true;
    if (sv) sv.onclick = () => {   // 1.1: se guarda con el nombre que tú le pongas
      const f = document.createElement('form'); f.className = 'navq navname';
      f.innerHTML = `<input type="text" maxlength="60" aria-label="Nombre del sitio" value="${esc(String((to.stop ? to.stop.final.name : to.name) || '').split(',')[0])}"><button class="primary">Guardar</button>`;
      sv.replaceWith(f); f.querySelector('input').select();
      f.onsubmit = ev => { ev.preventDefault(); const t = (to.stop && to.stop.final) || to.destinoOriginal || to; if (saveDest(Object.assign({}, t, { name: f.querySelector('input').value.trim() || t.name }))) { sv.textContent = '★ Guardado'; sv.disabled = true; f.replaceWith(sv); } };
    };
    const box = sheet.querySelector('.navprev'), g = opts.origin || gpsNow();
    if (!g) { if(received){box.textContent='Origen no disponible.';return;} sheet.hidden = true; start(to); return; }   // sin GPS aún: se guía en cuanto llegue
    let R = pre || null; if (!R) try { R = await safeRoute(g, to); } catch {}
    if (sheet.hidden || !box.isConnected) return;
    // v83: destino dentro de una ZBE que multa a esa hora: se avisa y se propone el aparcamiento más cercano de fuera
    if (!to.stop && R) {
      const hz = zbites(R)[0];
      if (hz) {
        box.innerHTML = `<div class="navfine no">⛔ Acceso restringido: ${esc(zName(hz.z.n))}</div><p class="hint">Buscando dónde aparcar fuera…</p>`;
        const b = await bestStop(g, to, hz.z, hz.t); if (sheet.hidden || !box.isConnected) return;
        if (b && driveAllowed(b.R)) { preview(stopDest(b.p, to, hz.z), { ...opts, pre: b.R }); return; }
      }
    }
    // Prioriza el aparcamiento propio solo tras comprobar una ruta que llega a la superficie del mapa,
    // sin saltarse la comprobación ZBE/cortes. Si no hay punto preciso, guía al establecimiento sin rondas por calles.
    if (!to.stop && !to.parking && !to.propioParking?.punto && PA && PA.buscaPropio) {
      const original = to.destinoOriginal || to, t = NOW() + (R ? tDur(R) * 1000 : 0);
      const p = await PA.buscaPropio(original, t);
      if (sheet.hidden || !box.isConnected) return;
      if (p) {
        to = { ...to, propioParking: { ...p, punto: null }, destinoOriginal: { ...original } };
        if (p.punto) try {
          const Q = await safeRoute(g, p.punto);
          if (sheet.hidden || !box.isConnected) return;
          if (rutaPropiaValida(Q, p.punto) && !window.VoyagerParkingEditor?.bloqueadoEn({...p.punto,name:p.n},NOW()+tDur(Q)*1000,0) && window.VoyagerParkingEditor?.scheduleOpen(p.hours,NOW()+tDur(Q)*1000,0)!==false) {
            R = Q; to = { ...to, ...p.punto, propioParking: p };
          }
        } catch {}
      } else if (to.propioParking) { // fuera del horario conocido
        const { propioParking, destinoOriginal, ...normal } = to; to = { ...normal, propioEvaluado: true };
      }
    }
    if(parkScheduleBlocked(to,R)) {
      box.innerHTML='<div class="navfine no">Aparcamiento oculto o no disponible a la llegada o durante la estancia prevista.</div><button class="navwalkbtn navpkbtn">Buscar otro aparcamiento</button>';
      box.querySelector('.navpkbtn').onclick=()=>PA?.abrir({lat:to.lat,lon:to.lon,n:to.name,t:NOW()+(R?tDur(R)*1000:0)});
      return;
    }
    const LG = window.VoyagerLugares;
    const enMapa = () => ({ g, to, R, alt: X.alt || null, sitios: sitiosMapa(), ir: p => preview(p) });
    const P = { last: lastPark(to), list: [] };
    const km = R ? R.total / 1000 : distM(g.lat, g.lon, to.lat, to.lon) * 1.3 / 1000;
    const minOf = () => R ? Math.max(1, Math.round(tDur(R) / 60)) : null; let min = minOf();
    const c = costPerKm(km), f = FR();
    const walkTo = to.stop?.final || to.destinoOriginal || to.parkingModeOrigin || to, walkKm = Math.min(km, distM(g.lat, g.lon, walkTo.lat, walkTo.lon) * 1.25 / 1000), walkMin = Math.round(walkKm / f.walkKmh * 60);
    const walk = walkKm <= f.walkKm;
    const CP = window.VoyagerAparcar && !to.stop && window.VoyagerAparcar.ciudad(to.lat, to.lon), canPark = !!(CP && (CP.c.s.length || CP.c.p.length));
    let qv = quiereVueltas(to);
    const PJ = window.VoyagerPeajes, T = R && PJ ? PJ.forRoute(R, NOW()) : null, X = { alt: null, T2: null, up: undefined, up2: undefined };
    let fp = 1.5; try { fp = A().fuelPrice().p || fp; } catch {}
    const tollFirstT = () => { const s = R && R.steps.find(x => x.toll); return NOW() + ((s && s.t) || 0) * 1000; };
    const cmpHtml = () => {
      if (!T || !T.hasToll) return '';
      if (X.alt === null) return '<p class="hint">Mirando la ruta sin peaje…</p>';
      if (!altOk()) return '<p class="hint">No hay una ruta razonable sin peaje.</p>';
      const f1 = fuelOf(R, X.up, c, fp), f2 = fuelOf(X.alt, X.up2, c, fp);
      const dT = tDur(X.alt) - tDur(R), dFuel = f2.eur - f1.eur, dMoney = T.eur - (X.T2 ? X.T2.eur : 0) - dFuel;   // positivo = sin peaje ahorras
      const up = X.up != null && X.up2 != null ? ` <small>(sube ${X.up2} m, con peaje ${X.up} m)</small>` : X.up === undefined ? ' <small>(calculando los puertos…)</small>' : '';
      const verdict = dMoney > 0.05 ? `Sin peaje te ahorras <b>${fmtE(dMoney)}</b>` : dMoney < -0.05 ? `Sin peaje te sale <b>${fmtE(-dMoney)} más caro</b> (gasta más gasoil que lo que vale el peaje)` : 'Sin peaje te cuesta <b>lo mismo</b>';
      return `<div class="navalt">${T.missing ? '<div class="warn">Ojo: falta el precio de algún tramo, la comparación solo cuenta lo que está guardado.</div>' : ''}<div>🚫🛣️ <b>Sin peaje:</b> ${fmtMin(tDur(X.alt))} · ${fmtD(X.alt.total)}</div>`
        + `<div>Gasoil ${dFuel >= 0 ? '+' : '−'}${fmtE(Math.abs(dFuel))}${up}</div>`
        + `<div>${verdict} y tardas <b>${hm(Math.abs(dT / 60))} ${dT >= 0 ? 'más' : 'menos'}</b>.</div></div>`;
    };
    // v83 (Jesús 22/12): en el coche, solo lo que hace falta: cuánto cuesta, cuánto tardo y si me multan. Con peaje salen
    // dos botones (con y sin); tocas uno y arranca. Todo lo demás queda detrás de «Ver detalle».
    const eur0 = n => Math.max(1, Math.round(n)).toLocaleString('es-ES') + ' €';
    const hmS = sec => { const m = Math.max(1, Math.round(sec / 60)); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : m + ' min'; };
    // si ni así se libra del todo, vale igual cuando el peaje que queda es menor (y se dice)
    const altOk = () => X.alt && driveAllowed(X.alt) && !(X.T2 && X.T2.hasToll && (X.T2.missing || X.T2.eur >= T.eur)) && !(Math.abs(X.alt.total - R.total) < 300 && Math.abs(X.alt.dur - R.dur) < 60);
    const fineHtml = () => {
      if (!R || !restrictionHits(R)) return '<div class="navfine eh">Ruta sin validar. No se inicia la guía.</div>';
      const F = Q => zbites(Q);
      const a = F(R), two = T && T.hasToll && altOk(), b = two ? F(X.alt) : a;
      if (!a.length && !b.length) return '';
      const all = a.length ? a : b, name = [...new Set(all.map(h => h.z.n))].slice(0, 2).join(' y '), sure = all.some(h => h.st === 'multa');
      const only = two && !a.length ? ' si vas sin peaje' : two && !b.length ? ' si vas con peaje' : '';
      const inside = all.some(h => h.at > (a.length ? R : X.alt).total - 60);
      return `<div class="navfine ${sure ? 'no' : 'eh'}">⛔ Ruta bloqueada por restricción en ${esc(name)}${only}${inside ? '<small>Aparca antes de entrar</small>' : ''}</div>`;
    };
    // v93: el tráfico. Arriba, solo lo que cambia el viaje (cortes y retenciones); las obras y de dónde sale, en «Ver detalle»
    const trafTop = () => {
      if (!R || !TR()) return '';
      const hs = hitsOf(R), cut = hs.filter(h => h.cut), slow = hs.filter(h => !h.cut && h.lvl >= 2 && h.t - NOW() < 5400000), ca = R.cutAvoid; let out = '';
      if (ca) out += `<div class="navfine ok">✓ Ruta cambiada: evita un corte<small>${esc(ca.hits.map(hitTxt).slice(0, 2).join(' · '))}${ca.extra > 90 ? ` · ${hm(ca.extra * 1.15 / 60)} más` : ''}</small></div>`;
      if (cut.length) out += `<div class="navfine no">⛔ ${esc(hitTxt(cut[0]))}<small>No encuentro otro camino</small></div>`;
      if (slow.length) out += `<div class="navfine eh">${esc(hitTxt(slow[0]))}<small>A ${fmtD(slow[0].at)} de aquí${slow.length > 1 ? ` · y ${slow.length - 1} más en el detalle` : ''}</small></div>`;
      else if (R.delay >= 180) out += `<div class="navfine eh">Hay tráfico: ${hm(R.delay / 60)} más de lo normal</div>`;
      if (X.better && driveAllowed(X.better.R)) out += `<button class="navgoon navbetter">Otro camino: ${hm(X.better.save / 60)} menos</button>`;
      return out;
    };
    const trafMore = () => {
      if (!TR()) return '';
      const hs = hitsOf(R), st = TR().status(), src = [];
      src.push(st.dgt.t ? `DGT a las ${hhmm(st.dgt.t)}` : 'la DGT no contesta ahora'); src.push(st.avila.rev ? `cortes de Ávila del ${new Date(st.avila.rev).toLocaleDateString('es-ES', { day: 'numeric', month: 'numeric' })}` : 'sin cortes de Ávila');
      src.push(!st.tomtom.on ? 'atascos sin activar' : R && R.ttT ? `atascos a las ${hhmm(R.ttT)}` : st.tomtom.err || 'mirando atascos…');
      return `<div class="navtoll"><b>Tráfico en tu ruta</b>${hs.length ? hs.slice(0, 12).map(h => `<div class="navtr l${h.lvl}">${esc(hitTxt(h))} <small>a ${fmtD(h.at)}${h.nota ? ' · ' + esc(h.nota) : ''}</small></div>`).join('') + (hs.length > 12 ? `<small>y ${hs.length - 12} más</small>` : '') : `<div>${st.dgt.t || (R && R.ttT) ? 'Nada que te afecte.' : 'No se ha podido mirar.'}</div>`}<small>${esc(src.join(' · '))}</small></div>`;
    };
    const draw = () => {
      min = minOf();
      const carOpen = !!box.querySelector('.mob-caropts:not([hidden])'), open = !!box.querySelector('.navmore[open]'), toll = T && T.hasToll;
      const f1 = R ? fuelOf(R, X.up, c, fp).eur : km * c.fuel, f2 = X.alt ? fuelOf(X.alt, X.up2, c, fp).eur : 0;
      // el total, el tiempo y de qué sale el total: diésel (aproximado) y peaje (tarifa oficial guardada)
      const opt = (cls, tit, fuel, tl, sec) => { const d = Math.max(1, Math.round(fuel)); return `<button class="navopt ${cls}"${driveAllowed(cls.includes('navnotoll') ? X.alt : R) ? '' : ' disabled'}><small>${tit}</small><b>${eur0(d + tl)}</b><span>${sec}</span>`
        + `<i><u>Diésel</u>${d} €</i><i><u>Peaje</u>${tl ? (T.missing ? 'más de ' : '') + fmtE(tl) : '0 €'}</i></button>`; };
      const main = toll
        ? `<div class="navopts">${opt('on navgo', 'Con peaje', f1, T.eur, hmS(tDur(R)))}`
          + (altOk() ? opt('navnotoll', X.T2 && X.T2.eur ? 'Menos peaje' : 'Sin peaje', f2, X.T2 ? X.T2.eur : 0, hmS(tDur(X.alt))) : `<div class="navopt off"><small>Sin peaje</small><span>${X.alt === null ? 'Mirando…' : 'No hay otra ruta'}</span></div>`) + '</div>'
        : `<div class="navone"><b>${eur0(f1)}<small> de diésel</small></b><span>${min != null ? hmS(min * 60) : '—'}</span></div>`;
      const S = to.stop, stopTop = S ? `<div class="navfine no">⛔ Acceso restringido: ${esc(zName(S.zone))}</div><div class="navstop"><small>Te llevo a aparcar fuera de la zona</small><b>${esc(to.name)}</b><span>A ${stopHow(S).txt}</span></div>` : '';
      const av = R && R.zbeAvoid && driveAllowed(R) ? `<div class="navfine ok">✓ ${R.zbeAvoid.names.some(n=>n.startsWith('San Segundo ·'))?'Ruta cambiada: evita San Segundo (cierre comunicado)':'Ruta cambiada: rodea la ZBE de '+esc(R.zbeAvoid.names.join(' y '))}${R.zbeAvoid.extra > 90 ? ` <small>${hm(R.zbeAvoid.extra * 1.15 / 60)} más</small>` : ''}</div>` : '';
      box.innerHTML = stopTop + (to.propioParking ? `<div class="navfine ok">🅿 ${esc(to.propioParking.n)}<small>${to.propioParking.punto ? 'Destino: parking del establecimiento' : 'Sigue las señales del parking al llegar; no buscaré en calles'}${to.propioParking.plazas ? ' · ' + to.propioParking.plazas + '+ plazas publicadas' : ''}. Disponibilidad sin comprobar.</small></div>` : '') + (R ? '' : '<p class="bad">Sin ruta validada: vuelve a calcular antes de salir.</p>') + main + (av || fineHtml()) + (window.VoyagerParkingReports?.controls(reportCandidate(to),NOW(),{showName:true})||'') + sanButton(R,!!ZB()?.sanSegundoClosed?.()) + trafTop()
        + (S && S.alts && S.alts.length ? `<div class="navalts"><small>O si prefieres</small>${S.alts.map((p, i) => `<button class="navalt" data-alt="${i}"><b>${esc(p.name)}</b><span>${feeTxt(p)} · a ${fmtD(p.d)} del destino${p.tr ? ' · ' + esc(p.tr) : ''}</span></button>`).join('')}</div>` : '')
        + (S ? '<div class="navtwo"><button class="navother">Otro aparcamiento</button></div>' : '')
        + (toll ? '' : `<button class="primary navgo navbig"${driveAllowed(R) ? '' : ' disabled'}>Vamos</button>`)
        + ((!mobility && (walk || !driveAllowed(R))) ? `<button class="navwalkbtn">🥾 Andando: ${hm(walkMin)}</button>` : '')
        + (mobility?'<section class="mob-compare" aria-label="Comparacion de transporte"></section>':'')
        + (!received && qv != null ? (PM?PM.render(to.destinoOriginal||to):'') : '')
        + (!received && qv != null ? `<label class="navvuq"><input type="checkbox"${qv ? ' checked' : ''}><span><b>Buscar sitio al llegar</b><small>El modo elegido organiza la búsqueda; no garantiza que haya un hueco libre</small></span></label>` : '')
        + (canPark ? '<button class="navwalkbtn navpkbtn">Dónde aparcar</button>' : '')
        + `<details class="navmore"${open ? ' open' : ''}><summary>Ver detalle</summary>`
        + `<div class="navsum">${fmtD(km * 1000)}${min != null ? ` · llegas a las ${hhmm(NOW() + min * 60000)}` : ''}</div>`
        // solo ida; la vuelta, entre paréntesis (mismo camino y mismo peaje al revés)
        // lo que pagas en el viaje (gasoil + peaje); aparte, lo que «toca» de los gastos fijos (seguro, taller, ITV…)
        + `<div class="navcost">Solo ida: <b>~${fmtE(f1 + (T ? T.eur : 0))}</b> <small>(ida y vuelta ~${fmtE(2 * (f1 + (T ? T.eur : 0)))})</small><br><small>${fmtE(f1)} de gasoil${c.road ? ' (tu media en carretera)' : ''}${toll ? ` + ${fmtE(T.eur)} de peaje` : ''}${c.guess ? ', aproximado' : ` · con seguro, taller, ITV y demás repartidos por km: ~${fmtE(km * c.all + (T ? T.eur : 0))}`}</small></div>`
        + trafMore() + coverageHtml(to,R) + zbeHtml(R) + tollHtml(T, tollFirstT()) + cmpHtml() + parkHtml(P) + '</details>';
      if(received){
        const p=document.createElement('p');p.className='hint';p.textContent='Ruta recibida desde Avilabus: '+(g.name||'origen enviado')+'. Vista previa; no se inicia la navegacion.';
        box.prepend(p);
      }
      let carPanel=null;
      if(mobility){
        carPanel=document.createElement('section');carPanel.className='mob-caropts';carPanel.hidden=!carOpen;
        const compare=box.querySelector('.mob-compare');
        const nodes=[...box.children].filter(x=>x.matches('.navopts,.navone,.navalts,.navtwo,.navgo,.pmodes,.navvuq,.navpkbtn,.navmore'));
        for(const x of nodes)carPanel.append(x);
        compare.after(carPanel);
      }
      const mountMob=()=>mobility?.mount(box.querySelector('.mob-compare'),{a:{...g,name:g.name||'Mi ubicacion'},b:walkTo,when:opts.when||NOW(),currentOrigin:!received||g.name==='Mi ubicación'||g.name==='Mi ubicacion',driving:!received&&g.speed>10,walk:walkMin,onCar:()=>{if(carPanel){carPanel.hidden=false;carPanel.scrollIntoView?.({block:'nearest',behavior:'smooth'});}},car:{allowed:driveAllowed(R),minutes:min,fuel:f1+(T?T.eur:0),walk:to.stop?stopHow(to.stop).w:to.propioParking?.punto?Math.round(distM(to.lat,to.lon,walkTo.lat,walkTo.lon)*1.25/75):0,search:!!qv,mode:PM?.policy(to).name,budget:PM?.policy(to).budget||8,parking:to.propioParking?.punto?'tarifa no confirmada':null}});
      mountMob();
      if (S) { box.querySelector('.navother').onclick = e => { e.target.textContent = 'Buscando…'; otherStop(to); };
        box.querySelectorAll('.navalt').forEach(b => b.onclick = async () => {
          const p = S.alts[+b.dataset.alt], z = ZB().list().find(x => x.n === S.zone), sp = b.querySelector('span'); sp.textContent = 'Calculando la ruta…';
          try {
            const Q = await safeRoute(g, p); if (sheet.hidden || !box.isConnected) return;
            if (!driveAllowed(Q)||window.VoyagerParkingEditor?.bloqueadoEn(p,NOW()+tDur(Q)*1000,60)) { sp.textContent = 'Ruta o horario de este aparcamiento bloqueado'; b.disabled = true; return; }
            const yo = { lat: to.lat, lon: to.lon, name: to.name, d: S.d, tr: S.tr, trm: S.trm, fee: S.fee, nota: S.nota, x: S.x };
            preview(stopDest(Object.assign({}, p, { alts: [yo, ...S.alts.filter(q => q !== p)] }), S.final, z, S.not), { ...opts, pre: Q });
          } catch { sp.textContent = 'Sin conexión, prueba otra vez'; }
        });
      }
      window.VoyagerParkingReports?.bind(box,()=>reportCandidate(to),()=>{const f=to.destinoOriginal||to.stop?.final||to.de;if(f){preview(f);return;}sheet.hidden=true;window.VoyagerAparcar?.abrir({lat:to.lat,lon:to.lon,n:to.name,t:NOW()});});
      const sb=box.querySelector('[data-san]');if(sb)sb.onclick=()=>{if(reportSanClosed(sb.dataset.san==='closed'))preview(to.destinoOriginal||to.stop?.final||to);};
      if(PM&&qv!=null)PM.bind(box,to.destinoOriginal||to,x=>{to.parkingMode=x;if(x!=='habitual'){qv=true;to.busca=1;const check=box.querySelector('.navvuq input');if(check)check.checked=true;mountMob();if(to.parkingModeOrigin&&to.habit){preview({...to.parkingModeOrigin,parkingMode:x,busca:1});}}});
      const q = box.querySelector('.navvuq input'); if (q) q.onchange = () => { qv = q.checked; to.busca = qv ? 1 : undefined; if (!qv) to.sitio = undefined; const m = lsGet(PREF, {}); m[llave(to)] = qv ? 1 : 0; lsSet(PREF, m); mountMob(); };
      box.querySelector('.navgo').onclick = () => { if(received){if(gpsNow())preview(walkTo);else {const p=box.querySelector('.mob-status');if(p)p.textContent='Sin GPS. Activa la ubicacion expresamente y vuelve a calcular.';}return;} if (!driveAllowed(R)) { draw(); return; } if(parkScheduleBlocked(to,R)){preview(to,{pre:R});return;} sheet.hidden = true; start(to, R, P, false); };
      if(received){const go=box.querySelector('.navgo');if(go){go.textContent='Recalcular desde mi posicion';go.disabled=false;}for(const x of box.querySelectorAll('.navnotoll,.navwalkbtn:not(.mob-open),.navother,[data-alt],[data-vpr],.navbetter,[data-san]'))x.disabled=true;}
      const bt = box.querySelector('.navbetter'); if (bt) bt.onclick = () => { if (driveAllowed(X.better.R)) preview(to, { pre: X.better.R }); else draw(); };
      const nt = box.querySelector('.navnotoll'); if (nt) nt.onclick = () => { if(received){if(gpsNow())preview(walkTo);return;} if (!driveAllowed(X.alt)) { draw(); return; } sheet.hidden = true; start(to, X.alt, P, true); };
      const pb = box.querySelector('.navpkbtn'); if (pb) pb.onclick = () => window.VoyagerAparcar.abrir({ lat: to.lat, lon: to.lon, n: to.name || 'el destino', t: NOW() + (R ? tDur(R) * 1000 : 0) });
      const wb = box.querySelector('.navwalkbtn:not(.navpkbtn)'); if (wb) wb.onclick = () => { if(received)return; sheet.hidden = true; walked(to.destinoOriginal || to, walkKm, walkMin); };
    };
    draw();
    if (LG) LG.miniMapa(box, enMapa);
    // los atascos llegan un poco después: la hoja se repinta sola (si ya has salido, se mira por el camino)
    const again = () => { if (!sheet.hidden && box.isConnected) draw(); };
    // si la lectura nueva de la DGT trae un corte en esta ruta, se vuelve a calcular
    if (R && TR()) TR().more().then(ok => { if (!ok || sheet.hidden || !box.isConnected) return; if (!pre && hitsOf(R).some(h => h.cut) && !R.cutAvoid) preview(to, opts); else draw(); });
    if (R && TR() && TR().hasKey() && !(R.ttT && NOW() - R.ttT < 60000)) live(R, 0, g, to, false).then(b => { X.better = b; }, () => {}).finally(again);
    if (T && T.hasToll) (async () => {
      try { X.alt = await safeRoute(g, to, true); X.T2 = PJ.forRoute(X.alt, NOW()); } catch { X.alt = false; }
      if (X.alt && TR() && TR().hasKey()) live(X.alt, 0, g, to, true).catch(() => {}).finally(again);
      if (!sheet.hidden && box.isConnected) draw();
      if (X.alt) { [X.up, X.up2] = await Promise.all([climb(R), climb(X.alt)]); if (!sheet.hidden && box.isConnected) draw(); }
    })();
    const tl = NOW() + (R ? tDur(R) * 1000 : 0), AZ = window.VoyagerAparcar, zr = AZ && AZ.resumen(to.lat, to.lon, tl); P.zona = zr ? zr.html : '';
    if (zr) draw();
    P.list = await parkings(to, tl); if (!sheet.hidden && box.isConnected) draw();
    if (N.park === P && parkLayer) { parkLayer.remove(); parkLayer = null; }
  }
  // «Voy andando»: se apunta como alternativa al coche (cuenta para la planta y el ahorro de «Menos coche»)
  function walked(to, km, walkMin) {
    try {
      const d = D(), f = d && d.freno;
      if (f) {
        let p = 1.5; try { p = A().fuelPrice().p || p; } catch {}
        const e = km * 2 * (p * 0.10 + 0.07);   // ida y vuelta, igual que «Menos coche»
        f.alt = f.alt || []; f.alt.push({ id: 'a' + NOW(), t: NOW(), k: 'andar', km: Math.round(km * 10) / 10, eur: Math.round(e * 100) / 100 });
        const z = new Date(), day = new Date(z - z.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
        f.walk = f.walk || {}; f.walk[day] = (f.walk[day] || 0) + walkMin * 2;
        f.updated = NOW(); window.VoyagerDB.save();
      }
      const t = A() && A().trip(); if (t && A().tripKm() < 0.2) A().stopTrip();   // el coche no se ha movido: fuera el recorrido
    } catch {}
    try { window.VoyagerFreno && window.VoyagerFreno.render(); } catch {}
  }

  // v83: los destinos guardados se añaden y se quitan aquí, en «Ir a» (su apartado de Viajes ya no se ve desde la v81)
  // Los destinos se guardan exclusivamente en los datos privados de Voyager.
  function destQuery(p) {
    return p && Number.isFinite(p.lat) && Number.isFinite(p.lon) &&
      Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 ? `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}` : '';
  }
  function destPoint(x) {
    if (!x) return null;
    const m = String(x.query).match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    const p = m ? { lat: +m[1], lon: +m[2] } : geoCache()[x.query];
    return destQuery(p) ? { ...p, name: x.name } : null;
  }
  function destId(d) {
    let t = NOW(), usados = new Set([...(d.destinations || []).map(x => x.id), ...(d.deleted || [])]);
    while (usados.has('d' + t)) t++;
    return 'd' + t;
  }
  function writeDest(x, name, query, point) {
    const d = D(); name = String(name || '').trim().slice(0, 60); query = String(query || '').trim();
    if (!d || !name || !query) return false;
    d.destinations = d.destinations || [];
    if (x && !d.destinations.some(y => y.id === x.id)) return false;
    if (x && x.name === name && x.query === query) return true;
    if (d.destinations.some(y => (!x || y.id !== x.id) && y.query === query && y.name.toLowerCase() === name.toLowerCase())) return false;
    const id = destId(d), nuevo = { id, name, query };
    if (x) { // La sincronización combina por id: sustituir y marcar el antiguo como borrado, sin perder historial.
      const LG = window.VoyagerLugares, v = LG ? LG.fijado(x.id) : 0;
      d.destinations = d.destinations.map(y => y.id === x.id ? nuevo : y);
      d.deleted = [...new Set([...(d.deleted || []), x.id])].slice(-500);
      d.destGo = (d.destGo || []).map(g => g.d === x.id ? { ...g, id: g.id + 'm', d: id } : g);
      if (v) (d.destPin = d.destPin || {})[id] = { v, t: NOW() };
    } else d.destinations.push(nuevo);
    if (destQuery(point)) lsSet(RECENT, lsGet(RECENT, []).filter(y => Math.abs(y.lat - point.lat) > 1e-4 || Math.abs(y.lon - point.lon) > 1e-4));
    window.VoyagerDB.save(); return true;
  }
  function saveDest(to) { return writeDest(null, to.name || 'Destino', destQuery(to), to); }
  function dropDest(id) {
    const d = D(); if (!d) return;
    d.destinations = (d.destinations || []).filter(x => x.id !== id); d.deleted = [...new Set([...(d.deleted || []), id])].slice(-500); window.VoyagerDB.save();
  }
  // Edición independiente de la vista de ruta: nunca arranca el navegador ni requiere GPS.
  function destinationEditor(x, initial) {
    const LG = window.VoyagerLugares, g = gpsNow();
    let point = initial || destPoint(x), query = x ? x.query : destQuery(point), serial = ++busN;
    sheet.innerHTML = `<div class="dsheet-in navsheet"><button class="dsheet-x" aria-label="Cerrar">✕</button>
      <h3>${x ? 'Editar destino' : 'Añadir destino'}</h3>
      <div class="navdestedit"><label>Nombre<input class="navdestname" type="text" maxlength="60" autocomplete="off" placeholder="Nombre del destino" value="${esc(x ? x.name : (point && point.name) || '')}"></label>
      <p class="hint">Elige una dirección o un punto en el mapa. No se inicia una ruta.</p>
      <form class="navq"><input type="search" aria-label="Dirección" placeholder="Calle, número y ciudad" autocomplete="off" enterkeyhint="search" value="${esc(x && !destQuery(destPoint(x)) ? x.query : '')}"><button type="submit" class="primary">Buscar</button></form>
      <div class="navdestres" aria-live="polite"></div><button type="button" class="navgoon navdestmap">📍 Elegir en mapa</button>
      <p class="navdestpoint hint" aria-live="polite"></p><p class="navdestmsg hint" aria-live="polite"></p>
      <button type="button" class="primary navdestsave">Guardar destino</button><button type="button" class="navgoon navdestback">Volver sin guardar</button></div></div>`;
    sheet.hidden = false;
    const box = sheet.querySelector('.navdestedit'), name = box.querySelector('.navdestname'), inp = box.querySelector('.navq input'), res = box.querySelector('.navdestres'), msg = box.querySelector('.navdestmsg'), status = box.querySelector('.navdestpoint'), save = box.querySelector('.navdestsave');
    let revision = 0;
    const vivo = () => serial === busN && box.isConnected && !sheet.hidden;
    function estado() {
      status.textContent = destQuery(point) ? `Punto elegido: ${point.name || destQuery(point)}${point.donde ? ' · ' + point.donde : ''}${point.approx ? ' (aproximado; ajusta el pin si hace falta)' : ''}` : query ? 'Dirección guardada: ' + query : 'Aún no has elegido un punto.';
      save.disabled = !query;
    }
    function elegir(p) {
      if (!vivo() || !destQuery(p)) return;
      revision++; point = p; query = destQuery(p);
      if (!name.value.trim()) name.value = String(p.name || 'Punto del mapa').slice(0, 60);
      res.innerHTML = ''; msg.textContent = ''; estado();
    }
    const back = () => openSheet(true);
    sheet.querySelector('.dsheet-x').onclick = () => { busN++; sheet.hidden = true; };
    sheet.onclick = ev => { if (ev.target === sheet) { busN++; sheet.hidden = true; } };
    box.querySelector('.navdestback').onclick = back;
    box.querySelector('.navdestmap').onclick = () => {
      revision++;
      if (!LG || !LG.abrir({ g, to: point, sitios: [], boton: 'Usar este punto', confirmar: true, ir: elegir })) msg.textContent = 'El mapa no está disponible ahora. Prueba la búsqueda por dirección.';
    };
    inp.oninput = () => { revision++; res.innerHTML = ''; msg.textContent = ''; point = null; query = ''; estado(); };
    box.querySelector('.navq').onsubmit = async ev => {
      ev.preventDefault(); const q = inp.value.trim(); if (!q || !LG) return;
      const r = ++revision; inp.blur(); res.textContent = 'Buscando dirección…'; msg.textContent = '';
      // No se consulta la agenda ni se envía el nombre privado al asistente: solo la dirección al buscador de mapas existente.
      try {
        const list = (await LG.busca(q, g)).filter(p => destQuery(p));
        if (!vivo() || r !== revision) return;
        res.innerHTML = list.length ? list.map((p, i) => `<button type="button" class="navrow" data-p="${i}"><span class="navi">⌖</span><span>${esc(p.name)}<br><small>${esc(p.donde || '')}${p.approx ? ' · número no localizado' : ''}</small></span></button>`).join('') : '<p class="hint">No se encuentra. Prueba con la ciudad o elige el punto en el mapa.</p>';
        res.querySelectorAll('[data-p]').forEach(b => b.onclick = () => elegir(list[+b.dataset.p]));
      } catch { if (vivo() && r === revision) res.textContent = 'No se pudo buscar. Prueba de nuevo o elige el punto en el mapa.'; }
    };
    save.onclick = () => {
      if (!name.value.trim()) { msg.textContent = 'Escribe un nombre para el destino.'; name.focus(); return; }
      if (!writeDest(x, name.value, query, point)) { msg.textContent = 'No se guardó: ya existe ese destino o ha cambiado la lista.'; return; }
      openSheet(true);
    };
    estado();
  }
  // Tráfico: de dónde salen los avisos, los cortes de Ávila apuntados y la clave de TomTom (se queda en este aparato)
  function trafSheet() {
    busN++; const avisos = () => {
    const st = TR().status(), L = TR().avila(), f = x => String(x).split('-').reverse().slice(0, 2).map(Number).join('/');
    const when = c => [c.desde && c.hasta ? (c.desde === c.hasta ? `el ${f(c.desde)}` : `del ${f(c.desde)} al ${f(c.hasta)}`) : c.hasta ? `hasta el ${f(c.hasta)}` : c.desde ? `desde el ${f(c.desde)}` : '', c.horas ? c.horas.map(h => `de ${h[0]} a ${h[1]}`).join(' y ') : ''].filter(Boolean).join(', ');
    return `<div class="navgrp">Cortes y obras en Ávila</div>
      ${L.length ? L.map(c => `<div class="navzl ${c.tipo === 'corte' ? 'multa' : 'cuidado'}"><b>${esc(c.calle)}</b> · ${c.tipo === 'corte' ? 'cortada' : c.tipo === 'previsto' ? 'corte previsto, sin confirmar' : 'obras'}${when(c) ? ' · ' + when(c) : ''}<br><small>${esc(c.nota || '')}</small></div>`).join('') : '<p class="hint">Ahora no hay ninguno apuntado.</p>'}
      <p class="hint">${st.avila.rev ? `Revisado el ${new Date(st.avila.rev).toLocaleString('es-ES', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}. ` : ''}Sale de la prensa local: alguno se puede escapar.</p>
      <div class="navgrp">Carreteras (DGT)</div>
      <p class="hint">${st.dgt.t ? `${st.dgt.n.toLocaleString('es-ES')} avisos, leídos a las ${hhmm(st.dgt.t)}.` : st.dgt.err ? 'Ahora no contesta.' : 'Se lee al elegir un destino.'} Cataluña y País Vasco no están.</p>`;
    };
    const tt = TR().status().tomtom;
    sheet.innerHTML = `<div class="dsheet-in navsheet"><button class="dsheet-x" aria-label="Cerrar">✕</button><h3>Tráfico</h3><div class="navtrx">${avisos()}</div>
      <div class="navgrp">Atascos (TomTom)</div>
      ${tt.on ? `<p class="hint">Activado. ${tt.used.toLocaleString('es-ES')} consultas este mes; la app para sola en ${tt.max.toLocaleString('es-ES')}, antes de llegar al límite gratis.${tt.err ? ` <span class="bad">${esc(tt.err)}.</span>` : ''}</p><button class="navgoon navkeyx">Quitar la clave</button>`
        : '<p class="hint">Pega aquí tu clave gratuita. Se queda solo en este aparato. Con ella, TomTom recibe por dónde va tu ruta para decirte cómo está.</p><form class="navq navkey"><input type="text" placeholder="Clave de TomTom" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="primary">Activar</button></form>' + (navigator.clipboard && navigator.clipboard.readText ? '<button class="navgoon navpega">Pegar la clave copiada</button>' : '') + '<p class="navkeyr"></p>'}</div>`;
    sheet.hidden = false; sheet.querySelector('.dsheet-x').onclick = () => { sheet.hidden = true; };
    // al llegar los avisos solo cambia su parte: el recuadro de la clave no se toca, o el iPhone cierra el teclado
    const parte = sheet.querySelector('.navtrx'); TR().refresh(8000).then(() => { if (parte.isConnected) parte.innerHTML = avisos(); }, () => {});
    const pg = sheet.querySelector('.navpega'); if (pg) pg.onclick = async () => {
      const out = sheet.querySelector('.navkeyr'), c = sheet.querySelector('.navkey input');
      try { const t = (await navigator.clipboard.readText()).trim(); if (!t) throw 0; c.value = t; out.className = 'navkeyr hint'; out.textContent = 'Pegada. Toca «Activar».'; }
      catch { out.className = 'navkeyr hint'; out.textContent = 'No he podido leerla. Mantén el dedo en el recuadro y toca «Pegar».'; }
    };
    const x = sheet.querySelector('.navkeyx'), fm = sheet.querySelector('.navkey');
    if (x) x.onclick = () => { TR().setKey(''); trafSheet(); };
    if (fm) fm.onsubmit = async ev => {
      ev.preventDefault(); const k = fm.querySelector('input').value.trim(), out = sheet.querySelector('.navkeyr'); if (!k) return;
      out.className = 'navkeyr hint'; out.textContent = 'Probando…';
      try { await TR().testKey(k); TR().setKey(k); if (out.isConnected) trafSheet(); }
      catch (e) { out.className = 'navkeyr bad'; out.textContent = /clave/.test(e.message) ? 'TomTom no acepta esa clave. Cópiala entera, sin espacios.' : 'No he podido probarla: ' + e.message + '.'; }
    };
  }
  // 1.1 (Jesús 24/12): tus sitios guardados que ya se sabe dónde caen, para el mapa grande y para contar cuáles usas
  function dondeCaen(dests) { const gc = geoCache(), o = {}; for (const x of dests) { const m = String(x.query).match(/^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/), p = m ? { lat: +m[1], lon: +m[2] } : gc[x.query]; if (p) o[x.id] = habitPoint({ name: x.name, lat: p.lat, lon: p.lon, saved: true }); } return o; }
  function sitiosMapa() { const ds = ((D() || {}).destinations || []), w = dondeCaen(ds); return ds.filter(x => w[x.id]).map(x => ({ id: x.id, name: x.name, lat: w[x.id].lat, lon: w[x.id].lon, saved: true })); }
  const geoTry = new Set(); let verTodos = false, busN = 0;
  function openSheet(edit) {
    edit = edit === true; busN++;
    const LG = window.VoyagerLugares, d = D() || {}, dests = d.destinations || [], gc = geoCache(), g = gpsNow(), w = dondeCaen(dests);
    const us = LG ? LG.uso(dests, w) : {};
    const rec = lsGet(RECENT, []).filter(x => !dests.some(y => w[y.id] && distM(w[y.id].lat, w[y.id].lon, x.lat, x.lon) < 60));
    // arriba, los habituales a esta hora; después, los que más usas (toques y viajes, pesan más los recientes)
    const scored = dests.map((x, i) => { const ll = w[x.id], h = habitScore(ll), near = ll && g ? distM(g.lat, g.lon, ll.lat, ll.lon) : null; return { x, i, h, near, u: us[x.id] || { peso: 0 } }; })
      .filter(o => !(o.near != null && o.near < 150))   // no te propone ir a donde ya estás
      .sort((a, b) => (b.h.s >= 2 ? b.h.s : 0) - (a.h.s >= 2 ? a.h.s : 0) || b.u.peso - a.u.peso || b.h.n - a.h.n);
    const usados = scored.filter(o => !o.u.sin), sin = scored.filter(o => o.u.sin);
    const veces = u => { const n = u.viajes || 0, t = u.toques || 0; return n || t ? [n ? `${n} ${n === 1 ? 'viaje' : 'viajes'}` : '', t ? `${t} ${t === 1 ? 'toque' : 'toques'}` : ''].filter(Boolean).join(' y ') + ' en 60 días' : 'Sin usar en 60 días'; };
    const row = o => edit ? `<div class="naved"><b>${esc(o.x.name)}</b><small>${w[o.x.id] ? veces(us[o.x.id] || {}) : 'Aún no sé dónde cae en el mapa'}</small><div><button data-fj="${esc(o.x.id)}">${(us[o.x.id] || {}).sin ? 'Mostrar' : 'Plegar'}</button><button data-mv="${esc(o.x.id)}">Editar</button><button data-x="${esc(o.x.id)}">Quitar</button></div></div>` : `<button class="navrow" data-d="${o.i}"><span class="navi">${/casa$/i.test(o.x.name) ? '⌂' : '★'}</span><span>${esc(o.x.name)}${o.h.s >= 2 ? ' <small class="navhab">Sueles ir a esta hora</small>' : ''}${o.near != null ? ` <small>${fmtD(o.near)}</small>` : ''}</span></button>`;
    const hab = LG && !edit ? LG.habituales(dests, w).filter(p => !(g && distM(g.lat, g.lon, p.lat, p.lon) < 150)) : [];
    sheet.innerHTML = `<div class="dsheet-in navsheet"><button class="dsheet-x" aria-label="Cerrar">✕</button><h3>¿A dónde vamos?</h3><div class="navtools">${LG ? '<button class="navzbebtn navtrbtn navmapbtn">Mapa</button>' : ''}${TR() ? '<button class="navzbebtn navtrbtn navtraf1">Tráfico</button>' : ''}<button class="navzbebtn navzbe1">ZBE</button>${window.VoyagerParkingEditor ? '<button class="navzbebtn navparkedit">Parkings</button>' : ''}</div>
      <form class="navq"><input type="search" placeholder="Sitio, dirección o cita" enterkeyhint="search" autocomplete="off"><button class="primary">Buscar</button></form>
      <div class="navres"></div><div class="navcita"></div><div class="navlistas">${window.VoyagerSavedRoutes ? '<button type="button" class="navgoon navsavedroutes">☷ Rutas guardadas</button>' : ''}<button type="button" class="navgoon navadd">＋ Añadir destino</button>
      ${dests.length ? `<div class="navgrp">Tus sitios <button class="navedit">${edit ? 'Hecho' : 'Editar'}</button></div>` + (edit ? dests.map((x, i) => ({ x, i })) : usados).map(row).join('') : ''}
      ${!edit && sin.length ? `<button class="navmas" aria-expanded="${verTodos}">${verTodos ? 'Esconder los que no usas' : `Los que no usas (${sin.length})`}</button>` + (verTodos ? sin.map(row).join('') : '') : ''}
      ${hab.length ? '<div class="navgrp">Vas mucho y no lo tienes guardado</div>' + hab.map((p, i) => `<div class="navhr"><button class="navrow" data-h="${i}"><span class="navi">＋</span><span><span class="navhn">Mirando qué sitio es…</span><br><small>${p.n} viajes en 60 días</small></span></button><button class="navno" data-hn="${i}" aria-label="No proponer este sitio">✕</button></div>`).join('') : ''}
      ${!edit && rec.length ? '<div class="navgrp">Últimos</div>' + rec.map((x, i) => `<button class="navrow" data-r="${i}"><span class="navi">↺</span><span>${esc(x.name)}</span></button>`).join('') : ''}
      ${!dests.length && !rec.length ? '<p class="hint">Busca una dirección. Con «Guardar» se queda aquí para otra vez.</p>' : ''}</div></div>`;
    sheet.hidden = false;
    if (TR()) TR().refresh(0);   // se va pidiendo el tráfico mientras eliges
    const res = sheet.querySelector('.navres'), inp = sheet.querySelector('.navq input'), mio = busN;
    const quieta = () => mio === busN && !sheet.hidden && res.isConnected && !inp.value && document.activeElement !== inp;   // nadie ha escrito ni ha cambiado de pantalla
    // Cada sitio se busca una sola vez por sesión: antes se repetía sin parar, la hoja se volvía a pintar cada pocos segundos y
    // el iPhone cerraba el teclado (y el dictado, que tarda en escribir). Con el cursor dentro no se repinta nunca.
    const faltan = dests.filter(x => !w[x.id] && !geoTry.has(x.query)); faltan.forEach(x => geoTry.add(x.query));
    if (faltan.length) geoAll(faltan).then(() => { if (quieta()) openSheet(edit); });
    sheet.querySelector('.navzbe1').onclick = zbeListSheet;
    const sr=sheet.querySelector('.navsavedroutes'); if(sr)sr.onclick=()=>{busN++;window.VoyagerSavedRoutes.open();};
    const tb = sheet.querySelector('.navtraf1'); if (tb) tb.onclick = trafSheet;
    const mb = sheet.querySelector('.navmapbtn'); if (mb) mb.onclick = () => { if (!LG.abrir({ g, sitios: sitiosMapa(), ir: p => irA(p), guardar: p => destinationEditor(null, p) })) res.innerHTML = '<p class="bad">Sin conexión: no se puede dibujar el mapa.</p>'; };
    const pe = sheet.querySelector('.navparkedit'); if (pe) pe.onclick = () => { if (!window.VoyagerParkingEditor.abrir(g)) res.innerHTML = '<p class="bad">Edita con el coche parado y el mapa disponible.</p>'; };
    sheet.querySelector('.navadd').onclick = () => destinationEditor(null);
    const ed = sheet.querySelector('.navedit'); if (ed) ed.onclick = () => openSheet(!edit);
    const ms = sheet.querySelector('.navmas'); if (ms) ms.onclick = () => { verTodos = !verTodos; openSheet(); };
    sheet.querySelectorAll('[data-fj]').forEach(b => b.onclick = () => { LG.fija(b.dataset.fj, us[b.dataset.fj].sin ? 1 : -1); const y = sheet.firstChild.scrollTop; openSheet(true); sheet.firstChild.scrollTop = y; });
    sheet.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { if (confirm('¿Quitar este destino?')) { dropDest(b.dataset.x); openSheet(true); } });
    sheet.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => {
      const x = dests.find(y => y.id === b.dataset.mv); if (x) destinationEditor(x);
    });
    inp.oninput = () => { if (!inp.value && res.innerHTML) { busN++; res.innerHTML = ''; sheet.querySelector('.navlistas').hidden = false; } };   // al borrar lo escrito vuelven tus sitios
    sheet.querySelector('.dsheet-x').onclick = () => { sheet.hidden = true; };
    sheet.onclick = ev => { if (ev.target === sheet) sheet.hidden = true; };
    const irA = p => { if (p.id && LG) LG.toque(p.id); preview(p); };
    // la próxima cita con lugar (hoy, en las próximas 12 h), si no es uno de tus sitios
    if (LG && !edit) LG.agenda().then(async () => {
      const c = LG.proximas(12 * 3600000).find(c => !LG.mios(c.l.split(',')[0], dests).length); if (!c || !quieta()) return;
      const p = await LG.cita(c, g).catch(() => null), box = sheet.querySelector('.navcita'); if (!p || !quieta() || !box || (g && distM(g.lat, g.lon, p.lat, p.lon) < 150)) return;
      box.innerHTML = `<div class="navgrp">Tu próxima cita</div><button class="navrow"><span class="navi">◷</span><span>${esc(p.name)}<br><small>${esc(p.porque)}</small></span></button>`;
      box.querySelector('button').onclick = () => preview(p);
    }).catch(() => {});
    hab.forEach((p, i) => {
      const b = sheet.querySelector(`[data-h="${i}"]`); b.onclick = () => preview({ name: p.name || 'Sitio habitual', lat: p.lat, lon: p.lon });
      sheet.querySelector(`[data-hn="${i}"]`).onclick = () => { LG.noProponer(p.key); openSheet(); };
      setTimeout(() => LG.nombra(p).catch(() => 'Sitio habitual').then(n => { p.name = n; if (b.isConnected) b.querySelector('.navhn').textContent = n; }), i * 1100);
    });
    sheet.querySelector('.navq').onsubmit = async ev => {
      ev.preventDefault();
      const q = inp.value.trim(); if (!q || !LG) return; const n = ++busN, vale = () => n === busN && !sheet.hidden && res.isConnected;
      inp.blur(); const cb = sheet.querySelector('.navcita'); cb.innerHTML = ''; sheet.querySelector('.navlistas').hidden = true;
      const suyos = LG.mios(q, dests), S = { cit: null, jul: null, map: null };   // null: aún buscando
      // si has escrito uno de tus sitios o una calle con número, no hace falta molestar a JuLIÁn
      const pregunta = LG.julianListo() && !suyos.length && !/\d/.test(q);
      const filas = [];
      const fila = (x, ic, sub) => { const i = filas.push(x) - 1; return `<button class="navrow" data-s="${i}"><span class="navi">${ic}</span><span>${esc(x.name)}${g && x.lat != null ? ` <small>${fmtD(distM(g.lat, g.lon, x.lat, x.lon))}</small>` : ''}${sub ? `<br><small>${sub}</small>` : ''}${x.approx ? '<br><small>Sin ese número en el mapa: te llevo a la calle</small>' : ''}</span></button>`; };
      const pinta = () => {
        if (!vale()) return; filas.length = 0; const ya = [], nuevo = x => { if (ya.some(y => distM(y.lat, y.lon, x.lat, x.lon) < 120)) return false; ya.push(x); return true; };
        let h = suyos.map(x => { const p = x.lat != null ? x : w[x.id] ? Object.assign({}, w[x.id], { id: x.id }) : { id: x.id, name: x.name, query: x.query }; if (p.lat != null) ya.push(p); return fila(p, '★', 'Uno de tus sitios'); }).join('');
        h += (S.cit || []).filter(nuevo).map(x => fila(x, '◷', 'Tu calendario: ' + esc(x.porque))).join('');
        const js = S.jul && S.jul.sitios ? S.jul.sitios.filter(nuevo) : [];
        if (S.jul && S.jul.porque) h += `<div class="navjul"><img src="${window.JulianChat.FOTOS.julian}" alt="JuLIÁn"><span>${esc(S.jul.porque)}</span></div>`;
        h += js.map(x => fila(x, '✦', esc(x.donde || ''))).join('');
        if (pregunta && !S.jul) h += `<div class="navjul"><img src="${window.JulianChat.FOTOS.julian}" alt="JuLIÁn"><span>JuLIÁn lo está mirando…</span></div>`;
        if (S.map === null) h += '<p class="hint">Buscando en el mapa…</p>';
        else if (S.map === false) h += '<p class="bad">Sin conexión para buscar en el mapa.</p>';
        else { const ls = S.map.filter(nuevo); h += ls.map(x => fila(x, '⌖', [LG.etiqueta(x), x.donde].filter(Boolean).map(esc).join(' · '))).join('');
          if (!filas.length && (!pregunta || S.jul)) h += '<p class="hint">No lo encuentro. Prueba con la calle y el pueblo, o elígelo en el mapa.</p>';
          if (ls.length > 1) h += '<button class="navmas navvermapa">Ver estos en el mapa</button>'; }
        res.innerHTML = h;
        res.querySelectorAll('[data-s]').forEach(b => { const x = filas[+b.dataset.s]; b.onclick = () => x.lat != null ? irA(x) : irGuardado(x, b); });
        const vm = res.querySelector('.navvermapa'); if (vm) vm.onclick = () => { const l = filas.filter(x => x.lat != null).map(x => Object.assign({}, x)), cerca = g ? l.filter(x => distM(g.lat, g.lon, x.lat, x.lon) < 150000) : l; LG.abrir({ g, sitios: l, encuadra: cerca.length ? cerca : l, ir: irA }); };
      };
      pinta();
      // de uno en uno contra el buscador gratuito: primero el mapa, luego la cita
      let entero = false; const mapa = LG.busca(q, g, l => { if (!entero && !S.map) { S.map = l; pinta(); } }).then(l => { entero = true; S.map = l; }, () => { S.map = false; }).then(pinta);
      LG.agenda().then(() => mapa).then(() => LG.citas(q, g)).then(l => { S.cit = l; pinta(); }, () => {});
      if (pregunta) LG.agenda().then(() => LG.julian(q, g, dests)).then(r => { S.jul = r; }, e => { S.jul = { porque: /PC/.test(e.message) ? 'JuLIÁn no contesta: el PC estará dormido.' : 'JuLIÁn no ha podido: ' + e.message, sitios: [] }; }).then(pinta);
    };
    const irGuardado = async (x, b) => {
      b.disabled = true;
      try {
        const p = window.VoyagerTurn && await window.VoyagerTurn.geocode(x.query);
        if (!p) { b.disabled = false; res.innerHTML = '<p class="bad">No encuentro esa dirección.</p>'; return; }
        irA({ id: x.id, name: x.name, lat: p.lat, lon: p.lon, saved: true });
      } catch { b.disabled = false; res.innerHTML = '<p class="bad">Sin conexión para buscar.</p>'; }
    };
    sheet.querySelectorAll('[data-d]').forEach(b => b.onclick = () => irGuardado(dests[+b.dataset.d], b));
    sheet.querySelectorAll('[data-r]').forEach(b => b.onclick = () => preview(rec[+b.dataset.r]));
  }
  $('#navGo').addEventListener('click', openSheet);

  // Si la app se recarga a mitad de camino, sigue guiando
  const inbound=window.VoyagerMobility?.consume(); const s0 = saved(); if (s0) { N.to = s0.to; N.dv = s0.dv || null; N.busca = !s0.to.vueltas && !!quiereVueltas(s0.to); N.noToll = !!s0.noToll; N.zbeOk = false; paint(); }
  if(inbound)setTimeout(()=>{if(!N.to)preview(inbound.b,{origin:inbound.a,when:inbound.when});else {const b=document.createElement('button');b.textContent='Ver ruta recibida de Avilabus';b.className='navwalkbtn';b.onclick=()=>{preview(inbound.b,{origin:inbound.a,when:inbound.when});b.remove();};dash.append(b);}},0);
  setInterval(() => { if (N.to && N.R && NOW() - (N.zchk || 0) >= 5000) { N.zchk = NOW(); recheckRoute(gpsNow()); } if (N.to && !dash.hidden) paint(); }, 1000);

  window.VoyagerNav = { start, stop, active: () => !!N.to, open: openSheet,
    _t: { reportCandidate,onReportRecalc,sanButton,reportSanClosed,municipalitySearch, municipalityZones, zbeListSheet, driveAllowed, driveReason, recheckRoute, restrictionHits, rutaPropiaValida, destQuery, destPoint, writeDest, destinationEditor, reroute, evita, zbites, noPasa, guarda, stat, start, stop, preview, routeFrom, safeRoute, followAlt, live, hitsOf, trafSheet, trafficTick, takeOffer, paint, stopsFor, bestStop, review, buscar, otraVuelta, rutaVuelta, aparcado, quiereVueltas, parseRoute, locate, nextSteps, stepText, lanesHtml, remainSec, decodePoly, N, onGps } };
})();


