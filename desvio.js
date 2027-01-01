// v1.3 (Jesús, 24/12/2026: «que me dé la opción de desviarme hasta 5 min si paso cerca de una calle que quieres modelar, tanto en
// free roam como con ruta activada»; y luego: «pues hasta 10 min»): DESVÍO PARA GRABAR UNA CALLE con la dashcam.
// · Las calles y su orden son las de recordar.js (dashcam_calles.json, datos privados). Solo de día, y nunca una que ya tenga vídeo
//   o por la que hayas pasado hace poco.
// · Un aviso por viaje como mucho: «Grabar Calle X · +3 min», Sí o No. Si no contestas, se quita solo y no vuelve en ese viaje.
// · Los 10 minutos (MAX_S) son lo que añade el desvío entero. Con ruta, la ruta nueva menos la que llevabas. Sin ruta no se sabe a dónde vas:
//   cuenta ir, recorrerla y volver a donde estabas, y al acabar la calle la guía se quita.
// · Si te sales, se vuelve a calcular descontando lo ya gastado; en cuanto pasa del límite, se deja y sigues a tu destino.
// · v1.7: también los parkings que faltan (Jesús, 26/12/2026: «puedo entrar, dar una vuelta por todas las plantas y salir con coste 0»). La guía
//   va a la entrada con el destino de antes guardado en N.to.pk; al salir, sigue hacia él. La vuelta dentro cuenta como VUELTA_S en el límite.
// · v1.11: y las zonas peatonales (pie.js): ir a aparcar cerca y grabarlas andando. MAX_S limita solo lo que añade el coche. Calles y zonas
//   se turnan: después de proponer una clase, en el viaje siguiente se mira primero la otra.
// Los cálculos los hace nav.js (Valhalla); con la app sin conexión, no hay propuesta.
(() => {
  const NAV = window.VoyagerNav && window.VoyagerNav._t, dash = document.getElementById('dash'); if (!NAV || !NAV.N || !dash) return;
  const N = NAV.N, NOW = () => Date.now(), A = () => window.VoyagerApp, DC = () => window.VoyagerDashcam;
  const MAX_S = 600, CERCA = 2500, VER_MS = 40000, CADA_MS = 15000, PETICIONES = 48, DE_ZONAS = 30, VUELTA_S = 360, DENTRO_MS = 180000;
  // Los tiempos de Valhalla se usan tal cual: por Ávila cuenta unos 22 km/h y la Voyager hace 24 de media, paradas incluidas (81 viajes)
  const VEZ = 'voyager.desvio', UNICAS = 'voyager.desvioUnicas', ULT = 'voyager.desvioUlt';   // aviso de este viaje ya gastado · sentidos en que una calle no se puede recorrer
  const dist = (a, b, c, d) => Math.hypot((a - c) * 110540, (b - d) * 111320 * Math.cos(a * Math.PI / 180));
  const rumbo = (a, b) => (Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI + 360) % 360;
  const giro = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tf = () => Math.max(1, (N.R && N.R.tf) || 1);

  // ---------------------------------------------------------------- Las calles
  const largo = p => { let l = 0; for (let i = 1; i < p.length; i++) l += dist(...p[i - 1], ...p[i]); return l; };
  const tramo = (c, s) => { const p = s > 0 ? c.p : [...c.p].reverse(); return { id: c.id, nombre: c.nombre.replace(/ \(.*\)$/, ''), s, p, l: largo(p) }; };
  // Puntos por los que obligar a pasar, cada uno con su sentido: cerca del principio, cada 120 m y cerca del final (las puntas no: a veces
  // son ya otra calle o van en sentido contrario, y con el 60 % la pasada vale)
  function puntos(t) {
    const n = Math.max(2, Math.ceil(t.l * .7 / 120) + 1), out = [];
    for (let k = 0; k < n; k++) {
      let m = t.l * (.15 + .7 * k / (n - 1)), i = 1; while (i < t.p.length - 1 && m > dist(...t.p[i - 1], ...t.p[i])) { m -= dist(...t.p[i - 1], ...t.p[i]); i++; }
      const a = t.p[i - 1], b = t.p[i], u = Math.min(1, m / (dist(...a, ...b) || 1));
      out.push({ lat: +(a[0] + u * (b[0] - a[0])).toFixed(6), lon: +(a[1] + u * (b[1] - a[1])).toFixed(6), type: 'through', heading: Math.round(rumbo(a, b)) % 360, heading_tolerance: 60 });
    }
    return out;
  }
  // Si otra calle que falta empieza donde acaba esta (o al revés), se hacen seguidas: hasta tres
  function cadena(t, todos) {
    const L = [t], pega = (a, b) => dist(...a.p[a.p.length - 1], ...b.p[0]) < 45 && giro(rumbo(a.p[a.p.length - 2], a.p[a.p.length - 1]), rumbo(b.p[0], b.p[1])) < 130;
    for (let k = 0; k < 2; k++) {
      const libres = todos.filter(x => !L.some(y => y.id === x.id)), d = libres.find(x => pega(L[L.length - 1], x)), a = !d && libres.find(x => pega(x, L[0]));
      if (d) L.push(d); else if (a) L.unshift(a); else break;
    }
    return L;
  }
  // Dónde empieza y acaba cada tramo dentro de una ruta: [{ a, b }] en metros, o null si alguno no se recorre en su sentido
  function situa(R, tr) {
    const v = { pts: R.pts.map((p, i) => [p[0], p[1], R.cum[i] * 1000]) }, out = []; let de = 0;
    for (const t of tr) {
      const q = DC().pasadas(v, { id: t.id, p: t.p }, true).find(x => x.s === 1 && x.a / 1000 > de); if (!q) return null;
      out.push({ a: q.de / 1000, b: q.a / 1000 }); de = q.a / 1000;
    }
    return out;
  }

  // ---------------------------------------------------------------- La ruta que pasa por ellas
  // `fin`: a dónde se va después. { no: true } si no se recorre en ese sentido; null si hoy no se puede (ZBE, corte, prohibida); si falla la conexión, lanza el error
  async function ruta(g, tr, fin) {
    let R; try { R = await NAV.routeFrom(g, fin, N.noToll, [...(N.block || []), ...NAV.evita(g, fin)], tr.flatMap(puntos)); } catch (e) { if (/ruta 4|sin ruta/.test(e.message)) return null; throw e; }
    const S = situa(R, tr); if (!S) return { no: true };
    return vale(R, g) ? { R, S } : null;
  }
  function vale(R, g) {   // sin ZBE que multe, cortes ni calles prohibidas
    const Z = window.VoyagerZBE, T = window.VoyagerTrafico;
    if (!NAV.driveAllowed(R)) return false;
    return !((T && T.forRoute(R).some(h => h.cut)) || NAV.noPasa(R));
  }
  // La misma ruta, solo hasta el metro `al`
  function corta(R, al) {
    let i = R.cum.findIndex(x => x >= al); if (i < 1) i = R.pts.length - 1; al = Math.min(al, R.total);
    const u = (al - R.cum[i - 1]) / (R.cum[i] - R.cum[i - 1] || 1), a = R.pts[i - 1], b = R.pts[i], f = [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])];
    const dur = R.dur - NAV.remainSec(R, al), steps = R.steps.filter(s => s.at < al && s.type !== 'arrive').map(s => ({ ...s, _ro: undefined })), z = steps[steps.length - 1];
    if (z) { z.dur = Math.max(0, dur - z.t); z.dist = al - z.at; }
    steps.push({ at: al, t: dur, type: 'arrive', mod: '', lat: f[0], lon: f[1], name: '', ref: '', dest: '', rotary: '', exits: '', cls: [], lanes: null, dist: 0, dur: 0 });
    return { ...R, pts: [...R.pts.slice(0, i), f], cum: [...R.cum.slice(0, i), al], total: al, dur, steps };
  }

  // ---------------------------------------------------------------- Buscar una que pille cerca
  const E = { busy: false, t: 0, n: 0, viaje: null, no: {}, of: null, fin: null };
  const viaje = () => { const t = A() && A().trip(); return t ? t.start : null; };
  const gastado = v => { try { return localStorage.getItem(VEZ) === String(v); } catch { return false; } };
  const gasta = v => { try { localStorage.setItem(VEZ, String(v)); } catch {} };
  function unicas(k) {   // sin k: las que se saben; con k: apunta una
    let L = {}; try { L = JSON.parse(localStorage.getItem(UNICAS)) || {}; } catch {}
    for (const x in L) if (NOW() - L[x] > 30 * 864e5) delete L[x];
    if (k) { L[k] = NOW(); try { localStorage.setItem(UNICAS, JSON.stringify(L)); } catch {} }
    return Object.fromEntries(Object.keys(L).map(x => [x, { nunca: true }]));
  }
  const ocupado = () => ['#dSheet', '#frenoBar', '#azCard', '#recuerda', '#pieCard', '#pieSheet'].some(q => { const e = document.querySelector(q); return e && !e.hidden && e.offsetParent !== null; });
  const guiando = () => !!(N.to && N.R && N.along != null && !N.to.vueltas && !N.to.parking && !N.to.pk && !N.to.pie && !N.arrivedT);
  const queda = () => N.R.total - N.along;

  // Hasta dónde vale la oferta: donde se separan los dos caminos
  function separa(R0, R) {
    let sep = 0; for (const p of R.pts) { const L = NAV.locate(R0, { lat: p[0], lon: p[1] }, null); if (!L || L.d > 25) break; sep = Math.max(sep, L.along); }
    return sep;
  }
  // Un parking: ir a la entrada y, desde allí, seguir a donde ibas (o volver). Devuelve cuántas rutas ha pedido
  async function buscaParking(g, c, to, R0, fin, espera) {
    const [lat, lon] = c.p[0], d = dist(g.lat, g.lon, lat, lon), ya = E.no[c.id + 1], mas = c.pie ? 0 : VUELTA_S, max = MAX_S - mas;
    if (ya && dist(ya.lat, ya.lon, g.lat, g.lon) < ya.m) return 0;
    if (d > CERCA || (c.pie ? d < 40 : dist(g.lat, g.lon, ...c.c) < c.r) || (to && dist(to.lat, to.lon, ...c.c) < c.r)) return 0;
    if ((d + dist(lat, lon, fin.lat, fin.lon) - (to ? dist(g.lat, g.lon, fin.lat, fin.lon) : 0)) / 6 > max) return 0;
    const R = await NAV.routeFrom(g, { lat, lon }, N.noToll, [...(N.block || []), ...NAV.evita(g, { lat, lon })], []);
    if (N.to !== to || N.R !== R0) return 1; if (!vale(R, g)) { espera(c.id + 1, 600); return 1; }
    const V = await NAV.routeFrom({ lat, lon }, fin, N.noToll, N.block || [], []); if (N.to !== to || N.R !== R0) return 2;
    const extra = Math.max(0, R.dur + V.dur - (to ? NAV.remainSec(R0, N.along) : 0)) * tf(), sep = to ? separa(R0, R) : null;
    if (extra > max || (to && sep < N.along + 200)) { espera(c.id + 1, Math.max(0, Math.min(extra - max, 600))); return 2; }
    E.of = { pk: c, R, extra: extra + mas, t: 0, hasta: NOW() + 90000, sep, to, viaje: E.viaje }; return 2;
  }

  // Lo que falta: calles, parkings y zonas a pie; primero la clase que no se propuso la última vez
  function lista() {
    const C = DC().pendientes(), Z = window.VoyagerPie ? window.VoyagerPie.candidatas() : []; let u = ''; try { u = localStorage.getItem(ULT); } catch {}
    return u === 'calle' ? [...Z, ...C] : [...C, ...Z];
  }
  async function busca(g) {
    const to = N.to, R0 = N.R, P = lista(); if (!P.length) return;
    const todos = P.filter(c => !c.parking && !c.pie).flatMap(c => c.s.map(s => tramo(c, s))), fin = to || { lat: g.lat, lon: g.lon };
    let pedidas = 0;
    // Una calle que ha salido muy larga no se vuelve a mirar hasta haber andado lo bastante para que pueda caber: así las primeras de
    // la lista no gastan todas las consultas y también se miran las siguientes
    const espera = (id, sobra) => { E.no[id] = { lat: g.lat, lon: g.lon, m: Math.max(250, sobra * 3) }; };
    for (const c of P) {
      if (pedidas >= 3 || E.n >= PETICIONES) return;
      if (c.pie && P[0].pie && E.n >= DE_ZONAS) continue;   // que las zonas, cuando van primero, no gasten también las consultas de las calles
      if (c.parking || c.pie) {
        const n = await buscaParking(g, c, to, R0, fin, espera); pedidas += n; E.n += n; if (E.of || N.to !== to || N.R !== R0) return; continue;
      }
      if (to && situa(R0, [tramo(c, 1)]) || to && situa(R0, [tramo(c, -1)])) continue;   // la ruta ya pasa por ella
      const T = c.s.map(s => tramo(c, s)).map(t => ({ t, d: dist(g.lat, g.lon, ...t.p[0]) })).filter(({ t, d }) => {
        const ya = E.no[t.id + t.s]; if (ya && (ya.nunca || dist(ya.lat, ya.lon, g.lat, g.lon) < ya.m)) return false;
        if (d > CERCA || t.p.some((q, i) => i && cercaDe(g, t.p[i - 1], q) < 25)) return false;   // lejos, o ya vas por ella
        const recto = d + t.l + dist(...t.p[t.p.length - 1], fin.lat, fin.lon) - (to ? dist(g.lat, g.lon, fin.lat, fin.lon) : 0);
        return recto / 6 < MAX_S;   // en ciudad, con sus vueltas, se avanza menos de 6 m por segundo: ni pedirla
      }).sort((a, b) => a.d - b.d);
      for (const { t } of T) {
        const largas = cadena(t, todos.filter(x => !(E.no[x.id + x.s] || {}).nunca)); let sobra = 1e9, pasa = false;
        for (const tr of largas.length > 1 ? [largas, [t]] : [[t]]) {
          if (pedidas >= 3 || E.n >= PETICIONES) return; pedidas++; E.n++;
          const q = await ruta(g, tr, fin); if (N.to !== to || N.R !== R0) return;   // mientras tanto ha cambiado la ruta
          if (!q || !q.no) pasa = true; if (!q || q.no) continue;
          const extra = to ? Math.max(0, q.R.dur - NAV.remainSec(R0, N.along)) * tf() : q.R.dur;
          if (extra > MAX_S) { sobra = Math.min(sobra, extra - MAX_S); if (extra > MAX_S * 1.6) break; continue; }
          const sep = to ? separa(R0, q.R) : null; if (to && sep < N.along + 200) { sobra = 0; continue; }
          E.of = { tr, R: q.R, S: q.S, extra, t: 0, hasta: NOW() + 90000, sep, to, viaje: E.viaje }; return;
        }
        if (pasa) espera(t.id + t.s, Math.min(sobra, 600)); else { E.no[t.id + t.s] = { nunca: true }; unicas(t.id + t.s); }   // en ese sentido no se puede (dirección única): no se vuelve a pedir en un mes
      }
    }
  }
  function cercaDe(g, a, b) {
    const kx = 111320 * Math.cos(g.lat * Math.PI / 180), ax = (a[1] - g.lon) * kx, ay = (a[0] - g.lat) * 110540, dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * 110540;
    const u = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(ax + u * dx, ay + u * dy);
  }

  // ---------------------------------------------------------------- El aviso
  const titulo = tr => { const n = [...new Set(tr.map(t => t.nombre))]; return n[0] + (n.length > 1 ? ` y ${n.length - 1} más` : ''); };
  // ¿Se enseña ahora? Una vez a la vista se queda hasta que contestas, pasan 40 s o dejas atrás el cruce
  function oferta() {
    const o = E.of; if (!o) return null;
    if (!NAV.driveAllowed(o.R)) { E.of = null; return null; }
    if (o.viaje !== viaje() || o.to !== N.to || N.dv || N.arrivedT || (o.to && (N.off || N.along == null || N.along > o.sep - 60)) || NOW() > o.hasta) { E.of = null; pinta(); return null; }
    if (!o.t) {
      const g = A().gps(); if (ocupado() || dash.hidden) return null;
      if (o.to) { const s = NAV.nextSteps(N.R, N.along)[0]; if (s && s.at - N.along < 200 && g && g.speed > 5) return null; }   // con un giro encima no se pregunta
      o.t = NOW(); o.hasta = NOW() + VER_MS; gasta(o.viaje);
      try { localStorage.setItem(ULT, o.pk && o.pk.pie ? 'pie' : 'calle'); } catch {}
    }
    return o;
  }
  const ALTO = c => c.alto < 2 ? `. Altura ${c.alto.toFixed(2).replace('.', ',')} m: nada en el techo` : '';
  const html = o => o.pk && o.pk.pie ? `<div class="navdv"><span><b>${esc(o.pk.nombre)}</b><small>Aparcar y grabarla a pie: ${Math.round((o.extra + o.pk.masS) / 60)} min en total</small></span><button type="button" class="si" data-dv="si">Sí</button><button type="button" data-dv="no">No</button></div>` : o.pk ? `<div class="navdv"><span><b>${esc(o.pk.nombre)}</b><small>Grabarlo: unos +${Math.ceil(o.extra / 60)} min con la vuelta por dentro${ALTO(o.pk)}</small></span><button type="button" class="si" data-dv="si">Sí</button><button type="button" data-dv="no">No</button></div>` : `<div class="navdv"><span><b>${esc(titulo(o.tr))}</b><small>Grabarla: +${Math.max(1, Math.ceil(o.extra / 60 - .1))} min</small></span><button type="button" class="si" data-dv="si">Sí</button><button type="button" data-dv="no">No</button></div>`;
  // Lo que pone en el cartel del navegador (nav.js): la pregunta o, ya aceptado, a qué vas y el botón para dejarlo
  function tira() {
    if (N.to && N.to.pie) return `<div class="navdv"><span><b>${esc(N.to.name)}</b><small>Aparcar y grabarla a pie</small></span><button type="button" data-dv="deja">Dejarlo</button></div>`;
    if (N.to && N.to.pk) return `<div class="navdv"><span><b>${esc(N.to.name)}</b><small>Desvío para grabarlo</small></span><button type="button" data-dv="deja">Dejarlo</button></div>`;
    if (N.dv) return `<div class="navdv"><span><b>${esc(titulo(N.dv.tr))}</b><small>Desvío para grabarla</small></span><button type="button" data-dv="deja">Dejarlo</button></div>`;
    const o = N.to && oferta(); return o ? html(o) : '';
  }
  // Sin ruta no hay cartel: tarjeta propia
  dash.insertAdjacentHTML('beforeend', '<div id="dvCard" hidden></div>');
  const card = document.getElementById('dvCard'); let visto = '';
  function pinta() {
    const o = !N.to && !N.dv && oferta(), h = o ? html(o) : !N.to && E.fin && NOW() - E.fin.t < 7000 ? `<div class="navdv"><span><b>${esc(E.fin.txt)}</b></span></div>` : '';
    if (h !== visto) { card.innerHTML = h; visto = h; } if (card.hidden === !!h) card.hidden = !h;
  }
  const toca = e => {
    const b = e.target.closest && e.target.closest('[data-dv]'); if (!b) return; e.preventDefault(); const k = b.dataset.dv;
    if (k === 'si') acepta().catch(() => {}); else if (k === 'no') { if (E.of && E.of.pk && E.of.pk.pie) window.VoyagerPie.rechaza(E.of.pk.pie); E.of = null; NAV.paint(); pinta(); } else if (k === 'deja') { if (N.to && N.to.pie) window.VoyagerPie.deja(); else if (N.to && N.to.pk) sale('Dejo el parking'); else deja(); }
  };
  card.addEventListener('pointerdown', toca); const ban = document.getElementById('navBan'); if (ban) ban.addEventListener('pointerdown', toca);

  // ---------------------------------------------------------------- Aceptado
  const marca = (tr, S) => tr.map((t, i) => ({ ...t, ...S[i], m: 0 }))   // m: metros recorridos de verdad dentro de la calle;
  const mapa = R => { try { window.VoyagerTurn.corridor(R.pts); } catch {} };
  async function acepta() {
    const o = E.of; E.of = null; if (!o || o.to !== N.to || N.busy) return; if (!NAV.driveAllowed(o.R)) { E.fin = { t: NOW(), txt:'Desvío bloqueado por restricciones' }; pinta(); return; }
    if (o.pk) return entra(o);
    if (o.to) {
      const R0 = N.R; if (!R0) return; o.R.tf = R0.tf; o.R.ttT = R0.ttT; if (!NAV.driveAllowed(o.R)) { pinta(); return; }
      N.dv = { tr: marca(o.tr, o.S), extra: o.extra }; N.R = o.R; N.along = null; N.off = 0; N.offer = null; mapa(o.R); NAV.guarda();
    } else {
      const g = A().gps(); let { R, S, extra } = o; if (!g) return;
      const L = NAV.locate(R, g, null);
      if (!L || L.d > 25) {   // has seguido por otro lado mientras contestabas
        const q = await ruta(g, o.tr, { lat: g.lat, lon: g.lon }).catch(() => null); if (N.to) return;
        if (!q || q.no || !NAV.driveAllowed(q.R) || q.R.dur > MAX_S) { E.fin = { t: NOW(), txt: q && !q.no ? `Ya son más de ${MAX_S / 60} min` : 'Ahora no puedo llevarte' }; pinta(); return; }
        ({ R, S } = q); extra = R.dur;
      }
      const C = corta(R, S[S.length - 1].b + 5), f = C.pts[C.pts.length - 1];
      if (!NAV.driveAllowed(C)) { pinta(); return; }
      await NAV.start({ name: titulo(o.tr), lat: f[0], lon: f[1], saved: true, sitio: 1, grabar: 1 }, C, { last: null, list: [] });
      N.dv = { tr: marca(o.tr, S), extra }; NAV.guarda(); mapa(C);
    }
    NAV.stat('desvio'); pinta(); NAV.paint();
  }
  // ---------------------------------------------------------------- Un parking
  async function entra(o) {
    const [lat, lon] = o.pk.p[0], g = A().gps(), L = g && NAV.locate(o.R, g, null), luego = o.to ? { ...o.to } : null;
    if (o.pk.pie) { NAV.stat('desvio'); await window.VoyagerPie.ir(o.pk.pie, luego, L && L.d <= 25 ? o.R : null, o.pk.p[0]); pinta(); return; }
    const to = { name: o.pk.nombre, lat, lon, saved: true, sitio: 1, grabar: 1, pk: { c: o.pk.c, r: o.pk.r, t: NOW(), de: 0, luego }, pista: (o.pk.pista ? o.pk.pista + '. ' : '') + 'Todas las plantas y pasillos, despacio y con luces' };
    NAV.stat('desvio'); await NAV.start(to, L && L.d <= 25 ? o.R : null, { last: null, list: [] }, N.noToll, false); pinta();
  }
  // Fin del parking: a donde ibas o, si no ibas a ningún sitio, se quita la guía
  function sale(txt) {
    const luego = N.to.pk.luego;
    if (!luego) { E.fin = { t: NOW(), txt }; NAV.stop(); pinta(); return; }
    NAV.start(luego, null, null, N.noToll, false).catch(() => {}); N.note = { t: NOW(), txt, ok: true }; NAV.paint();
  }
  // Lo llama nav.js en cada posición, antes de nada. true: estás dentro, no hay que guiar
  function parking(g) {
    const k = N.to.pk, d = dist(g.lat, g.lon, ...k.c), rato = k.de ? NOW() - k.de : 0;
    if (d < k.r) { if (!k.de) { k.de = NOW(); NAV.guarda(); } if (rato >= DENTRO_MS && !N.arrivedT) N.arrivedT = NOW(); return !!N.arrivedT; }
    if (d < k.r + 25 || (g.acc || 0) > 40 || !(g.speed > 5)) return !!N.arrivedT;   // dentro, el GPS baila
    if (rato > 45 * 60e3) { NAV.stop(); return true; }   // te quedaste aparcado: aquello ya pasó
    if (rato >= DENTRO_MS) { sale('Parking hecho'); return true; }
    if (NOW() - k.t > 15 * 60e3) { sale('Dejo el parking'); return true; }
    if (k.de) { k.de = 0; if (N.arrivedT) { N.arrivedT = 0; N.R = null; N.along = null; N.lastTry = 0; } NAV.guarda(); }   // has pasado de largo: otra vez a la entrada
    return false;
  }
  function acaba(txt) {
    const libre = N.to && N.to.grabar; N.dv = null;
    if (libre) { E.fin = { t: NOW(), txt }; NAV.stop(); pinta(); } else { N.note = { t: NOW(), txt, ok: true }; NAV.guarda(); NAV.paint(); }
    return !libre;
  }
  function deja(txt = 'Dejo la calle') { if (N.busy) { N.dvDeja = txt; return; } if (acaba(txt)) { N.lastTry = 0; NAV.reroute(false); } }
  const hecho = t => t.m >= .6 * (t.b - t.a);   // lo mismo que pide recordar.js para dar por buena una pasada
  // Te has salido (o la app se ha recargado): otra ruta por lo que falte, si aún cabe en el límite
  async function recalcula(g) {
    const D = N.dv, to = N.to, R0 = N.R, faltan = R0 ? D.tr.filter(t => !hecho(t)) : D.tr;
    if (!faltan.length) { deja('Calle hecha'); return; }
    N.busy = true; N.lastTry = NOW(); N.msg = 'Recalculando…'; NAV.paint(); let q = null, red = false;
    try { q = await ruta(g, faltan, to); } catch { red = true; } finally { N.busy = false; }
    if (N.to !== to || N.dv !== D) return;
    const txt = N.dvDeja; N.dvDeja = null; if (txt) { deja(txt); return; }
    if (red) { N.err = 'Sin conexión para calcular la ruta. Lo vuelvo a intentar…'; NAV.paint(); return; }
    if (q && q.no) q = null;
    const mas = q && R0 ? Math.max(0, q.R.dur - NAV.remainSec(R0, N.along || 0)) * tf() : 0;
    if (!q || D.extra + mas > MAX_S) { deja(q ? `Dejo la calle: más de ${MAX_S / 60} min` : 'Dejo la calle'); return; }
    if (R0) q.R.tf = R0.tf; if (!NAV.driveAllowed(q.R)) { N.R = null; N.along = null; N.arrivedT = 0; N.err = NAV.driveReason(q.R); N.msg = ''; N.dv = null; NAV.guarda(); NAV.paint(); return; }
    N.dv = { tr: marca(faltan, q.S), extra: D.extra + mas }; N.R = q.R; N.along = null; N.off = 0; N.err = ''; N.msg = ''; NAV.stat('recalc'); mapa(q.R); NAV.guarda(); NAV.paint();
  }
  // Lo llama nav.js en cada posición, ya situado en la ruta
  function sigue() {
    const D = N.dv, z = D.tr[D.tr.length - 1], al = N.along; if (z.b == null || al == null || N.off) return;
    // solo cuenta lo avanzado seguido: si te saltas la calle y sales a la ruta más adelante, el salto no vale como pasada
    if (D.R === N.R.got && al > D.u && al - D.u < 80) for (const t of D.tr) t.m += Math.max(0, Math.min(al, t.b) - Math.max(D.u, t.a));
    D.R = N.R.got; D.u = al;
    if (al >= z.b - 15) acaba(!D.tr.some(hecho) ? 'Dejo la calle' : N.to.grabar ? 'Calle hecha. Sigue a lo tuyo' : 'Calle hecha');
  }

  window.addEventListener('voyager-gps', e => {
    try {
      const g = e.detail, v = viaje(); if (!g || g.lat == null) return; pinta();
      if (E.viaje !== v) Object.assign(E, { viaje: v, n: 0, no: unicas(), of: null, t: NOW() });
      if (!v || E.busy || E.of || N.dv || gastado(v) || dash.hidden || !DC() || !DC().pendientes || NOW() - E.t < CADA_MS) return;
      if (!(g.speed > 8) || g.heading == null || (g.acc || 99) > 40 || ocupado()) return;
      if (N.to && (!guiando() || N.off || N.busy || N.offer || N.R.src !== 'valhalla' || queda() < 500)) return;
      E.busy = true; E.t = NOW(); busca(g).catch(() => {}).finally(() => { E.busy = false; E.t = NOW(); if (E.of) { NAV.paint(); pinta(); } });
    } catch {}
  });
  setInterval(pinta, 1000);
  window.VoyagerDesvio = { parking, tira, recalcula, sigue, _t: { E, tramo, puntos, cadena, situa, ruta, corta, busca, acepta, deja, oferta } };
})();
