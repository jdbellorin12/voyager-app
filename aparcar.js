// v95 (Jesús, 23/12/2026): DÓNDE APARCAR. Zonas por colores con horario, precio y límite, y parkings, en Ávila y cerca.
// · aparcar-datos.js lo genera tools/aparcar/build.py. Lo que no se sabe se dice: nunca se inventa un precio.
// · La cuenta solo suma los minutos que se pagan (se salta la comida, la noche, domingos y festivos: nacionales, autonómicos y locales).
//   Los locales van por años en reglas.py (FESTIVOS): si falta el año, la app dirá que se paga aunque sea gratis, nunca al revés.
// · Telpark y EasyPark no dejan pagar desde fuera: se abre su ficha, que en el iPhone tiene el botón «Abrir».
(() => {
  const DT = window.VOY_APARCAR; if (!DT) return;
  const MIN = 60000, DAYS = 'DLMXJVS', NOW = () => Date.now();
  const VOY_ALTO = 175, JUSTO = 185;   // la Voyager mide 1,75 m
  const COL = { azul: '#2f7de1', verde: '#1f9d55', naranja: '#f08a1c', rojo: '#d8343a', magenta: '#c0398f', gris: '#7b8794' };
  const APPS = { telpark: ['Telpark', 'id658204860'], easypark: ['EasyPark', 'id449594317'], elparking: ['ElParking', 'id1120207710'] };
  const dist = (a, b, c, d) => Math.hypot((a - c) * 110540, (b - d) * 111320 * Math.cos(a * Math.PI / 180));

  // ---------------------------------------------------------------- Horarios y precios
  const FIJOS = ['1-1', '1-6', '5-1', '8-15', '10-12', '11-1', '12-6', '12-8', '12-25'];
  const REG = { toledo: ['5-31'], madrid: ['5-2'], villalba: ['5-2'], alcobendas: ['5-2'], sanse: ['5-2'], pozuelo: ['5-2'], es: [] };   // las demás, Castilla y León
  // '' si no es festivo. k = 'es': solo los nacionales
  function festivo(d, k) {
    const C = DT.c[k], f = C && C.fl ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : ''; if (f && C.fl.includes(f)) return 'festivo local'; if (f && C.fe.includes(f)) return 'festivo';
    const s = (d.getMonth() + 1) + '-' + d.getDate(); if (FIJOS.includes(s) || (REG[k] || ['4-23']).includes(s)) return 'festivo';
    const y = d.getFullYear(), a = y % 19, b = Math.floor(y / 100), c = y % 100, e = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - e - (c % 4)) % 7, m = Math.floor((a + 11 * e + 22 * l) / 451), n = e + l - 7 * m + 114;
    const pascua = new Date(y, Math.floor(n / 31) - 1, n % 31 + 1);
    return [2, 3].some(q => { const x = new Date(pascua); x.setDate(x.getDate() - q); return x.toDateString() === d.toDateString(); }) ? 'festivo' : '';
  }
  // Ratos de pago desde t: [[inicio, fin]…] en los próximos `n` días. Sin horario (z.h = null) se paga siempre.
  function ratos(z, k, t, n = 8) {
    if (!z.h) return [[t, t + n * 864e5]];
    const out = [];
    for (let i = 0; i < n; i++) {
      const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i);
      const dom = festivo(d, k) ? 'D' : DAYS[d.getDay()], H = z.ago && d.getMonth() === 7 ? z.ago : z.h;
      for (const [ds, a, b] of H) if (ds.includes(dom)) {
        const at = h => new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(h), Math.round(h % 1 * 60)).getTime();
        if (at(b) > t) out.push([Math.max(t, at(a)), at(b)]);
      }
    }
    return out.sort((x, y) => x[0] - y[0]);
  }
  const estado = (z, k, t) => { const R = ratos(z, k, t); const r = R[0]; return !r ? { paga: false } : r[0] <= t ? { paga: true, hasta: r[1], R } : { paga: false, desde: r[0], R }; };
  // Zona de pago de una ciudad que no tengo: el mapa dice que se paga, pero no cuándo. Casi en toda España no se paga de noche, ni el
  // sábado por la tarde, ni en domingo o festivo nacional. Sirve para elegir por dónde buscar; al conductor se le dice que lo mire en la señal.
  const SUELE = { h: [['LMXJV', 8, 21], ['S', 8, 15]] };
  const minPago = (z, k, t, m) => ratos(z, k, t, Math.ceil(m / 1440) + 2).reduce((s, [a, b]) => s + Math.max(0, Math.min(b, t + m * MIN) - a) / MIN, 0);
  // Cuándo se acaba el tiempo máximo, contando solo los ratos de pago
  function tope(z, k, t) {
    if (!z.max) return null; let q = z.max * MIN;
    for (const [a, b] of ratos(z, k, t)) { if (b - a > q) return a + q; q -= b - a; if (q <= 0) return b; }
    return null;
  }
  // Precio de m minutos de pago: entre dos escalones, a proporción y redondeado a 5 céntimos como en la máquina
  function precio(z, m) {
    m = Math.round(m); if (m <= 0) return 0; if (z.max && m > z.max) return null;
    const T = z.t; if (!T || !T.length) return null; if (m <= T[0][0]) return T[0][1];
    for (let i = 1; i < T.length; i++) if (m <= T[i][0]) { const [a, x] = T[i - 1], [b, y] = T[i]; return Math.min(y, Math.ceil((x + (y - x) * (m - a) / (b - a)) * 20 - 1e-6) / 20); }
    return z.max ? T[T.length - 1][1] : null;   // más de lo que dice la tarifa: no se sabe
  }

  // ---------------------------------------------------------------- ¿Qué hay aquí?
  function ciudad(lat, lon) {
    let b = null;
    for (const [k, c] of Object.entries(DT.c)) { const d = dist(lat, lon, c.c[0], c.c[1]); if (d < c.r && (!b || d / c.r < b.q)) b = { k, c, q: d / c.r }; }
    return b;
  }
  // Alcobendas y Sanse están pegadas: cerca del límite cuentan las calles y los parkings de las dos
  const ciudades = (lat, lon) => Object.entries(DT.c).filter(([, c]) => !c.veto && dist(lat, lon, c.c[0], c.c[1]) < c.r).map(([k, c]) => ({ k, c }));
  function aLinea(lat, lon, p) {
    const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540; let b = { d: 1e9 };
    for (let i = 1; i < p.length; i++) {
      const ax = (p[i - 1][1] - lon) * kx, ay = (p[i - 1][0] - lat) * ky, dx = (p[i][1] - p[i - 1][1]) * kx, dy = (p[i][0] - p[i - 1][0]) * ky, l = dx * dx + dy * dy;
      const u = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0, d = Math.hypot(ax + u * dx, ay + u * dy);
      if (d < b.d) b = { d, lat: p[i - 1][0] + u * (p[i][0] - p[i - 1][0]), lon: p[i - 1][1] + u * (p[i][1] - p[i - 1][1]) };
    }
    return b;
  }
  // La calle regulada en la que estás (a ≤ 22 m, algo más si el GPS duda). null = ninguna que yo sepa
  function zonaEn(lat, lon, acc = 0) {
    let b = null; const M = 22 + Math.min(12, Math.max(0, acc - 10));
    for (const C of ciudades(lat, lon)) for (const s of C.c.s) { const a = aLinea(lat, lon, s[2]); if (a.d <= M && (!b || a.d < b.d)) b = { d: a.d, s, C }; }
    return b ? { k: b.C.k, c: b.C.c, z: b.C.c.z[b.s[0]], calle: b.s[1], d: b.d } : null;
  }
  const zbe = (lat, lon, t) => { const Z = window.VoyagerZBE; const h = Z && Z.at(lat, lon, t).find(x => x.bites); return h ? h.z.n.replace(/ \(.*\)$/, '') : ''; };

  // Hay días que no se puede (mercadillo): si la estancia toca uno, ese sitio no se propone
  const cerrado = (p, t, m) => window.VoyagerParkingEditor?.scheduleOpen(p.hours,t,m)===false || !!p.no && [t, t + m * MIN].some(x => p.no.includes(DAYS[new Date(x).getDay()]));
  // Mercadillos, cabalgatas, carreras…: los que tocan este sitio entre t y t + m minutos, con su hora de empezar y acabar
  function avisos(lat, lon, t = NOW(), m = 60, acc = 0, cerca = 24) {
    const out = [], M = cerca + Math.min(12, Math.max(0, acc - 10));
    for (const { c } of ciudades(lat, lon)) for (const a of c.x || []) {
      if (!(a.c ? dist(lat, lon, a.c[0], a.c[1]) <= a.c[2] + M - cerca : a.l.some(l => aLinea(lat, lon, l).d <= M))) continue;
      const d0 = new Date(t); d0.setHours(0, 0, 0, 0);
      for (let i = 0; i <= Math.ceil(m / 1440) + 1; i++) {
        const d = new Date(d0); d.setDate(d.getDate() + i); const f = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if ((a.f && a.f !== f) || (a.d && !a.d.includes(DAYS[d.getDay()])) || (a.n1 && d.getDate() > 7) || (a.desde && f < a.desde) || (a.hasta && f > a.hasta)) continue;
        const at = h => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h).getTime(), ini = at(a.h[0]), fin = at(a.h[1]);
        if (fin > t && ini < t + m * MIN) { out.push({ a, ini, fin, ya: ini <= t }); break; }
      }
    }
    return out.sort((x, y) => x.ini - y.ini);
  }
  // Escaleras mecánicas, rampas y ascensores que suben hasta cerca de un sitio (escaleras.js): conviene aparcar abajo.
  // En las que tienen horario publicado solo valen si están abiertas. Devuelve lo que falta para que cierren en `cierra`.
  const TIPO = { e: 'escaleras mecánicas', r: 'rampas mecánicas', a: 'ascensor' };
  function escaleras(lat, lon, t = NOW()) {
    const out = [];
    for (const [a, b, c, d, dz, k, n, H] of window.VOY_ESCALERAS || []) {
      const dt = dist(lat, lon, c, d), db = dist(lat, lon, a, b); if (dt > 700 || db < 60 || db <= dt) continue;
      let cierra = null;
      if (H) {
        for (const x of [t - 864e5, t]) { const m = new Date(x), l = DAYS[m.getDay()], dia = festivo(m, '') ? 'D' : l; m.setHours(0, 0, 0, 0); for (const [ds, i, f] of H) if (ds.includes(dia) && t >= m.getTime() + i * 36e5 && t < m.getTime() + f * 36e5) cierra = m.getTime() + f * 36e5; }
        if (!cierra || cierra - t < 45 * MIN) continue;
      }
      const s = /^(escaleras|rampas?) mec|^ascensor|^funicular/i.test(n) ? n[0].toLowerCase() + n.slice(1) : TIPO[k] + (n && !/^\d/.test(n) ? ` (${n})` : '');
      out.push({ b: { lat: a, lon: b }, t: { lat: c, lon: d }, dz, l: dist(a, b, c, d), n: (/^(ascensor|funicular)/.test(s) ? 'el ' : 'las ') + s.replace(/^rampa /, 'rampas ').replace(/^rampas mecánica$/, 'rampas mecánicas'), cierra });
    }
    return out.sort((x, y) => dist(lat, lon, x.t.lat, x.t.lon) - dist(lat, lon, y.t.lat, y.t.lon));
  }
  // Las que ahorran cuesta entre donde has aparcado y tu destino
  function porEscaleras(g, c, t) {
    const d = dist(g.lat, g.lon, c.lat, c.lon);
    return escaleras(c.lat, c.lon, t).map(e => ({ ...e, a: dist(g.lat, g.lon, e.b.lat, e.b.lon), total: dist(g.lat, g.lon, e.b.lat, e.b.lon) + e.l + dist(e.t.lat, e.t.lon, c.lat, c.lon) })).filter(e => dist(g.lat, g.lon, e.b.lat, e.b.lon) < dist(g.lat, g.lon, e.t.lat, e.t.lon) && e.total < d * 1.5 + 100).sort((a, b) => a.total - b.total)[0] || null;
  }
  const avisoTxt = v => `${v.a.n}. ${v.ya ? `Aquí no se puede aparcar hasta ${cuando(v.fin, NOW())}` : `Quita el coche antes de ${cuando(v.ini, NOW()).replace(/^mañana a las 0:00$/, 'mañana, esta medianoche')}`}. ${v.a.nota || ''}`;
  // Opciones cerca de un sitio para quedarse m minutos. Orden: dinero más lo que andas (100 m de más = 10 céntimos).
  function opciones(lat, lon, t = NOW(), m = 60, max = 900) {
    const C0 = ciudad(lat, lon), L = []; if (!C0 || C0.c.veto) return [];
    for (const { k, c } of ciudades(lat, lon)) {
      const porZona = {};
      for (const s of c.s) {
        const a = aLinea(lat, lon, s[2]); if (a.d > max || (porZona[s[0]] && a.d >= porZona[s[0]].d) || avisos(a.lat, a.lon, t, m).length) continue;
        if (!porZona[s[0]] || a.d < porZona[s[0]].d) porZona[s[0]] = { d: a.d, lat: a.lat, lon: a.lon, n: s[1] };
      }
      for (const [i, a] of Object.entries(porZona)) {
        const z = c.z[i]; if (z.veto) continue;
        const e = precio(z, minPago(z, k, t, m)), fin = tope(z, k, t); if (e == null) continue;
        L.push({ tipo: 'zona', z, k, n: z.n, calle: a.n, lat: a.lat, lon: a.lon, d: a.d, eur: e, fin });
      }
      for (const p of (window.VoyagerParkingEditor ? window.VoyagerParkingEditor.parkingRows(k,c) : c.p)) {
        const d = dist(lat, lon, p.p[0], p.p[1]); if (d > max || (p.alto && p.alto <= VOY_ALTO) || cerrado(p, t, m) || avisos(p.p[0], p.p[1], t, m).length || window.VoyagerParkingReports?.blocked(p,t)) continue;
        // solo se sabe la primera hora y el máximo del día: para más de una hora no se calcula
        L.push({ tipo: p.g ? 'gratis' : 'parking', tierra: p.tierra, p, n: p.n, lat: p.p[0], lon: p.p[1], d, eur: p.g ? 0 : m <= 60 && p.h1 != null ? p.h1 : null, desde: p.h1 });
      }
    }
    // para ordenar, un parking sin precio exacto cuenta como la primera hora por las horas que estés, con el tope del día
    const h = Math.ceil(m / 60), peso = o => (o.eur != null ? o.eur : Math.min(o.desde != null ? o.desde * h : 2 * h, o.p.dia || 1e9)) + o.d / 1000 + (o.p?.availability==='hard'?.6:o.p?.availability==='easy'?-.2:0);
    for (const o of L) { const q = zbe(o.lat, o.lon, t); if (q) o.zbe = q; }
    // los descampados de tierra, siempre al final (Jesús 23/12); si no se sabe el suelo, un poco más atrás
    return L.sort((a, b) => !!a.zbe - !!b.zbe || (a.tierra === 1) - (b.tierra === 1) || peso(a) + (a.tierra === 2 ? .5 : 0) - peso(b) - (b.tierra === 2 ? .5 : 0));
  }

  // Aparcamiento del propio establecimiento (no equivale a una plaza libre comprobada).
  // Datos de ámbito, no coordenadas de entrada: fuentes oficiales de El Bulevar y Decathlon;
  // puntos de referencia públicos de OpenStreetMap/Mapcarta y Open Charge Map.
  // Nunca se dirige un vehículo a un poste de recarga: el punto concreto sale de una superficie de parking en OSM.
  const SITIOS_PROPIOS = [
    { n: 'Parking de El Bulevar', centro: [40.66901, -4.66022], radio: 300, alias: /\b(carrefour|el bulevar|bulevar|cines estrella|cines avila)\b/, operador: /\b(carrefour|bulevar)\b/, plazas: 1100, g: 1, h: [9, 2], fuente: 'https://www.el-bulevar.com/como-llegar/' },
    { n: 'Parking de Decathlon / Las Moruchas', centro: [40.66531, -4.66330], radio: 240, alias: /\b(decathlon|las moruchas)\b/, operador: /\b(decathlon|las moruchas)\b/, plazas: 100, g: 1, fuente: 'https://www.decathlon.es/es/store-view/tienda-de-deportes-avila-0070139101391' }
  ];
  const normalizaParking = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  function sitioPropio(to) {
    if (!to || !Number.isFinite(to.lat) || !Number.isFinite(to.lon) || to.tipo === 'fuel' || /\b(gasolinera|estacion de servicio)\b/.test(normalizaParking(to.name))) return null;
    const nombre = normalizaParking(to.name), p = SITIOS_PROPIOS.find(x => x.alias.test(nombre) && dist(to.lat, to.lon, ...x.centro) <= x.radio);
    return p || null;
  }
  function propioConocido(to, t = NOW()) {
    if (window.VoyagerParkingEditor?.propioBloqueado(to,t)) return null;
    const manual=window.VoyagerParkingEditor?.propioPara(to,t);if(manual)return manual;
    const p = sitioPropio(to); if (!p) return null;
    const horario=window.VoyagerParkingEditor?.propioHorario(to), h = new Date(t).getHours();
    if (!horario && p.h && h >= p.h[1] && h < p.h[0]) return null;  // horario publicado de parking, salvo excepciones en la señalización.
    return horario?{...p,hours:horario}:p;
  }
  // Solo parques de superficie relacionados con el sitio. Excluir privados, personal, acceso reservado, estaciones de carga,
  // plazas en la calle y alturas desconocidas de parkings cubiertos. Una etiqueta customers sola NO prueba que sea el del destino.
  function candidatosPropios(to, site, elements, t = NOW()) {
    const nombre = normalizaParking(to.name), M = 220;
    return (elements || []).map(e => {
      const tag = e.tags || {}, lat = e.lat ?? (e.center && e.center.lat), lon = e.lon ?? (e.center && e.center.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || tag.parking !== 'surface' || /^(private|no|permit|employees|residents|delivery)$/.test(tag.access || '') || tag['motor_vehicle'] === 'no' || tag['motorcar'] === 'no' || tag.fee === 'yes' || tag['parking:condition'] || tag.opening_hours === 'off' || tag['parking:disabled'] === 'designated' || tag['charging_station'] === 'yes' || parseFloat(tag.maxheight) > 0 && parseFloat(tag.maxheight) * 100 <= VOY_ALTO) return null;
      const d = dist(to.lat, to.lon, lat, lon); if (d > 450 || window.VoyagerParkingEditor?.bloqueadoEn({lat,lon,name:tag.name},t,60) || avisos(lat, lon, t, 60).length || zbe(lat, lon, t)) return null;
      const tags = normalizaParking([tag.name, tag.operator, tag.brand].filter(Boolean).join(' '));
      const nom = site ? site.operador.test(tags) : nombre.length > 4 && tags.includes(nombre);
      const capacidad = parseInt(tag.capacity, 10) || 0;
      // En un recinto comercial verificado, también se acepta el parking amplio de clientes,
      // pero solo si cae dentro del recinto (no el centro comercial vecino).
      const dentro = site && dist(lat, lon, ...site.centro) <= M;
      if (!(nom && d <= 250) && !(dentro && !tags.replace(/\b(parking|aparcamiento)\b/g, '').trim() && e.type !== 'node' && tag.parking === 'surface' && tag.access === 'customers' && (tag.fee === 'no' || capacidad >= 30))) return null;
      return { lat, lon, d, n: site ? site.n : tag.name || 'Parking del destino', score: (nom ? 1000 : 0) + Math.min(capacidad, 500) - d, fee: tag.fee === 'no' || (site && site.g) ? 'gratis' : '', site: !!site };
    }).filter(Boolean).sort((a,b) => b.score - a.score);
  }
  async function buscaPropio(to, t = NOW()) {
    if (window.VoyagerParkingEditor?.propioBloqueado(to,t)) return null;
    const manual=window.VoyagerParkingEditor?.propioPara(to,t);if(manual)return manual;
    const site = propioConocido(to, t); if (sitioPropio(to) && !site) return null; const reported=site&&window.VoyagerParkingReports?.list(t).some(r=>normalizaParking(r.name)===normalizaParking(site.n)&&dist(r.lat,r.lon,...site.centro)<=site.radio); const base = site && !reported ? { n: site.n, plazas: site.plazas, g: site.g, fuente: site.fuente, hours: site.hours, conocido: true } : null;
    // Las coordenadas se consultan con el mismo proveedor OSM de Voyager. No se envían nombres personales.
    if (!window.VoyagerOSM || (!site && !/^(shop|amenity|tourism)$/.test(to.clase || ''))) return base;
    try {
      const j = await window.VoyagerOSM.post(`[out:json][timeout:5];nwr["amenity"="parking"](around:450,${to.lat.toFixed(5)},${to.lon.toFixed(5)});out tags center 80;`, 6500);
      const p = candidatosPropios(to, site, j.elements, t)[0];
      return p ? { ...base, n: p.n, punto: { lat: p.lat, lon: p.lon }, fee: p.fee, conocido: true } : base;
    } catch { return base; }
  }

  // ---------------------------------------------------------------- Textos
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const eur = n => n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  const fmtD = m => m < 1000 ? Math.max(10, Math.round(m / 10) * 10) + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km';
  const dur = m => m < 60 ? m + ' min' : m === 1440 ? '1 día' : `${Math.floor(m / 60)} h${m % 60 ? ' ' + m % 60 + ' min' : ''}`;
  const hora = t => new Date(t).toLocaleTimeString('es-ES', { hour: 'numeric', minute: '2-digit' });
  const cuando = (t, base) => {
    const d = new Date(t), h = new Date(base); if (d.toDateString() === h.toDateString()) return `las ${hora(t)}`;
    h.setDate(h.getDate() + 1); return (d.toDateString() === h.toDateString() ? 'mañana' : 'el ' + d.toLocaleDateString('es-ES', { weekday: 'long' })) + ` a las ${hora(t)}`;
  };
  const hh = h => Math.floor(h) + (h % 1 ? ':' + String(Math.round(h % 1 * 60)).padStart(2, '0') : '');
  const dias = d => ({ LMXJV: 'L-V', LMXJVS: 'L-S', S: 'sáb', D: 'dom' }[d] || d);
  function horario(z) {
    if (!z.h) return 'Todos los días, a todas horas'; const o = {};
    for (const [d, a, b] of z.h) (o[dias(d)] = o[dias(d)] || []).push(`${hh(a)}-${hh(b)}`);
    return Object.entries(o).map(([d, l]) => `${d} ${l.join(' y ')}`).join(' · ');
  }
  // Lo importante de una zona ahora mismo, en una frase
  function ahora(z, k, t) {
    if (z.veto) return z.veto;
    const e = estado(z, k, t), F = festivo(new Date(t), k); if (!e.paga) return (e.desde ? `Gratis hasta ${cuando(e.desde, t)}` : 'Gratis') + (F && new Date(t).getDay() ? ` · hoy es ${F}${/local/.test(F) ? ': confírmalo en la máquina' : ''}` : '');
    const fin = tope(z, k, t);
    return `Se paga hasta las ${hora(e.hasta)}` + (z.max && fin ? ` · máximo ${dur(z.max)}${fin > t + z.max * MIN + MIN || fin < e.hasta ? `, hasta ${cuando(fin, t)}` : ''}` : ' · sin límite de tiempo');
  }
  const tarifa = z => (z.t || []).map(([m, e]) => `${dur(m)} ${eur(e)}`).join(' · ');
  const alto = p => !p.alto ? '' : p.alto <= JUSTO ? ` · <b class="azmal">altura ${(p.alto / 100).toFixed(2).replace('.', ',')} m, muy justo</b>` : ` · altura ${(p.alto / 100).toFixed(2).replace('.', ',')} m`;
  const appBtn = a => `<a class="button azapp" href="https://apps.apple.com/es/app/${APPS[a][1]}" target="_blank" rel="noopener">${APPS[a][0]}</a>`;
  const appsHtml = c => { const l = c.apps.filter(a => APPS[a] && a !== 'elparking'); return l.length ? `<div class="azapps">${l.map(appBtn).join('')}</div>` : ''; };
  const dot = c => `<i class="azdot" style="background:${COL[c] || '#888'}"></i>`;

  // ---------------------------------------------------------------- Pantalla «Dónde aparcar»
  const hoja = document.createElement('div'); hoja.id = 'azSheet'; hoja.hidden = true;
  hoja.innerHTML = '<div id="azMap"></div><button type="button" class="apx" aria-label="Cerrar">✕</button><div class="appanel"></div>';
  document.body.append(hoja);
  const box = hoja.querySelector('.appanel'), S = { at: null, m: 60, sel: null, n: 6 };
  let map = null, capa = null;
  const color = o => o.tipo === 'zona' ? COL[o.z.col] : o.tipo === 'gratis' ? '#1f9d55' : '#1d4fa0';
  function dibuja(L, encuadra) {
    if (typeof L_() === 'undefined') return; const X = L_(), C = ciudad(S.at.lat, S.at.lon);
    if (!map) {
      map = X.map(hoja.querySelector('#azMap'), { zoomControl: false, preferCanvas: true }); map.attributionControl.setPrefix(false);
      X.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
      map.setView([S.at.lat, S.at.lon], 16);
      map.on('click', e => { S.at = { lat: e.latlng.lat, lon: e.latlng.lng, n: 'el punto que has tocado' }; S.sel = null; S.n = 6; pinta(false); });
    }
    map.invalidateSize(false); if (capa) capa.remove(); capa = X.layerGroup().addTo(map);
    for (const C of ciudades(S.at.lat, S.at.lon)) {
      for (const s of C.c.s) X.polyline(s[2], { color: COL[C.c.z[s[0]].col], weight: 6, opacity: .8, interactive: false }).addTo(capa);
      for (const p of (window.VoyagerParkingEditor ? window.VoyagerParkingEditor.parkingRows(C.k,C.c) : C.c.p)) {
        const mal = (p.alto && p.alto <= VOY_ALTO) || cerrado(p, Math.max(NOW(), S.at.t || 0), S.m) || window.VoyagerParkingReports?.blocked(p,Math.max(NOW(), S.at.t||0));
        const o = { tipo: p.g ? 'gratis' : 'parking', p, n: p.n, lat: p.p[0], lon: p.p[1] };
        X.marker(p.p, { icon: X.divIcon({ className: 'azpin', iconSize: [40, 40], iconAnchor: [20, 20], html: `<span style="background:${mal ? '#777' : color(o)}">P</span>` }) }).on('click', e => { X.DomEvent.stop(e); elige({ ...o, d: dist(S.at.lat, S.at.lon, o.lat, o.lon), desde: p.h1, eur: p.g ? 0 : S.m <= 60 && p.h1 != null ? p.h1 : null }); }).addTo(capa);
      }
    }
    for (const [a, b, c, d, , k] of window.VOY_ESCALERAS || []) if (dist(S.at.lat, S.at.lon, a, b) < 2500) {
      X.polyline([[a, b], [c, d]], { color: '#0f8b8d', weight: 5, dashArray: '2 7', interactive: false }).addTo(capa);
      X.marker([a, b], { interactive: false, icon: X.divIcon({ className: 'azpin', iconSize: [40, 40], iconAnchor: [20, 20], html: `<span style="background:#0f8b8d">↑</span>` }) }).addTo(capa);
    }
    X.circleMarker([S.at.lat, S.at.lon], { radius: 8, color: '#fff', weight: 3, fillColor: '#d81e1e', fillOpacity: 1, interactive: false }).addTo(capa);
    if (S.sel) X.circleMarker([S.sel.lat, S.sel.lon], { radius: 20, color: '#ffcf40', weight: 4, fill: false, interactive: false }).addTo(capa);
    if (encuadra) { const pts = [[S.at.lat, S.at.lon], ...L.slice(0, 4).map(o => [o.lat, o.lon])]; if (pts.length > 1) map.fitBounds(pts, { padding: [36, 60], maxZoom: 17, animate: false }); else map.setView(pts[0], 16, { animate: false }); }
  }
  const L_ = () => window.L;
  function precioTxt(o) {
    if (o.tipo === 'gratis') return 'Gratis'; if (o.eur != null) return o.eur ? eur(o.eur) : 'Gratis';
    return o.desde != null ? `${eur(o.desde)}<small>1.ª hora</small>` : '<small>sin precio guardado</small>';
  }
  function detalle(o) {
    const w = `a ${fmtD(o.d)}`; if (o.tipo === 'zona') return `${esc(o.calle || 'junto a la acera')} · ${w}${o.eur && o.fin && o.z.max ? ` · máximo ${dur(o.z.max)}` : o.z.max ? '' : ' · sin límite'}`;
    const p = o.p, H=window.VoyagerParkingEditor; return w + (H ? ' · '+esc(H.scheduleText(p.hours)) : '') + (o.reportado ? ' · <b class="azmal">'+esc(window.VoyagerParkingReports.label(o.reportado))+'</b>' : o.cerradoHorario ? ' · <b class="azmal">Cerrado durante la estancia prevista</b>' : '') + (p.dia ? ` · máximo ${eur(p.dia)} al día` : '') + alto(p) + (p.mat ? ' · <b class="azok">entras con la matrícula (Telpark)</b>' : p.app === 'telpark' ? ' · Telpark' : '') + (p.nota ? ` · ${esc(p.nota)}` : '') + (p.tierra === 1 ? ' · <b>descampado de tierra</b>' : '') + (p.m ? ` · gratis según el mapa: mira la señal${p.tierra === 2 ? '. No sé si es de tierra' : ''}` : '') + (p.osm ? ' · precio de OpenStreetMap' : '');
  }
  // «Aparca abajo y sube»: la fila de las escaleras mecánicas o el ascensor más cercano
  const escHtml = t => { const e = S.at && escaleras(S.at.lat, S.at.lon, t)[0]; S.esc = e || null; return e ? `<div class="azrow"><button type="button" class="azsel" data-esc="1"><i class="azp" style="background:#0f8b8d">↑</i><span><b>Aparcar abajo y subir por ${esc(e.n)}</b><small>Empieza a ${fmtD(dist(S.at.lat, S.at.lon, e.b.lat, e.b.lon))} · salva unos ${e.dz} m de cuesta${e.cierra ? ` · hasta las ${hora(e.cierra)}` : ''}</small></span><em></em></button><button type="button" class="azir" data-esc="1">Ir</button></div>` : ''; };
  const fila = (o, i) => `<div class="azrow${S.sel && S.sel.lat === o.lat && S.sel.lon === o.lon ? ' sel' : ''}"><button type="button" class="azsel" data-i="${i}">${o.tipo === 'zona' ? dot(o.z.col) : `<i class="azp" style="background:${color(o)}">P</i>`}<span><b>${esc(o.n)}</b><small>${detalle(o)}${o.zbe ? ` · <b class="azmal">dentro de la ZBE de ${esc(o.zbe)}: sin pegatina te pueden multar</b>` : ''}</small></span><em>${precioTxt(o)}</em></button><button type="button" class="azir" data-ir="${i}"${o.cerradoHorario||o.reportado?' disabled':''}>${o.reportado?'No disponible':o.cerradoHorario?'Cerrado':'Ir'}</button></div>`;
  // Los días que no se puede aparcar en algún sitio de aquí, los próximos primero
  function diasHtml() {
    const t = NOW(), hoy = new Date(t - new Date(t).getTimezoneOffset() * MIN).toISOString().slice(0, 10), vistos = new Set();
    const L = ciudades(S.at.lat, S.at.lon).flatMap(({ c }) => (c.x || []).map(a => ({ a, c }))).filter(({ a }) => (!a.f || (a.f >= hoy && new Date(a.f) - t < 21 * 864e5)) && (!a.hasta || a.hasta >= hoy)).filter(({ a, c }) => { const k = c.n + a.n + a.nota; return !vistos.has(k) && vistos.add(k); });
    const f = a => a.f ? new Date(a.f + 'T12:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
    return L.length ? `<div class="azzs"><h4>Días en que no se puede aparcar</h4>${L.sort((x, y) => !!y.a.f - !!x.a.f).map(({ a, c }) => `<div class="azz">${dot('rojo')}<span><b>${esc(a.n)}${ciudades(S.at.lat, S.at.lon).length > 1 ? ' · ' + esc(c.n) : ''}</b><small>${esc([f(a), a.nota].filter(Boolean).join('. '))}</small></span></div>`).join('')}</div>` : '';
  }
  // Madrid: la Voyager no puede entrar. Aparcamientos con tren comprobados uno a uno (tools/zbe/aparca.py)
  const tren = () => ((window.VOY_ZBE_P || {}).Madrid || []).filter(p => p[7]&&!window.VoyagerParkingEditor?.bloqueadoEn({lat:p[0],lon:p[1],name:p[2]},Math.max(NOW(),S.at?.t||0),S.m));
  const trenHtml = () => { const L = tren(); return !L.length ? '' : `<button type="button" class="primary aztren">Buscar dónde dejarla para ir ${S.at.n && S.at.n !== 'ti' ? 'a ' + esc(String(S.at.n).split(',')[0]) : 'allí'}</button><div class="azzs"><h4>Dejar el coche y seguir en tren</h4>${L.map((p, i) => `<div class="azrow"><button type="button" class="azsel" data-tr="${i}"><i class="azp" style="background:${p[3] === 2 ? '#1f9d55' : '#1d4fa0'}">P</i><span><b>${esc(p[2])}</b><small>${esc(p[4])} · ${esc(p[7])}</small></span><em>${p[3] === 2 ? 'Gratis' + ((p[8] || {}).c ? '<small>con condiciones</small>' : '') : 'De pago'}</em></button><button type="button" class="azir" data-tr="${i}">Ir</button></div>`).join('')}</div><p class="hint azsrc">Comprobado el 23/12/2026 con el Consorcio de Transportes, Renfe, los ayuntamientos y prensa local. El Barrial, Aravaca y Ciudad Universitaria no salen porque están dentro de Madrid. Si el cartel dice otra cosa, manda el cartel.</p>`; };
  const ir = to => { const N = window.VoyagerNav; if (!N) return; cerrar(); if (window.VoyagerAparcado) window.VoyagerAparcado.cerrar(); if (N.active()) N.stop(); if (dash && dash.hidden) document.querySelector('.tabs [data-tab="conducir"]').click(); N._t.preview(to); };
  let lista = [];
  function pinta(encuadra) {
    if (hoja.hidden || !S.at) return; const t = S.at.t && S.at.t > NOW() ? S.at.t : NOW(), C = ciudad(S.at.lat, S.at.lon);
    lista = C ? opciones(S.at.lat, S.at.lon, t, S.m) : [];
    if (S.sel?.p) {S.sel.cerradoHorario=cerrado(S.sel.p,t,S.m);S.sel.reportado=window.VoyagerParkingReports?.status(S.sel,t)||null;}
    if (S.sel && !lista.some(o => o.lat === S.sel.lat && o.lon === S.sel.lon)) lista.unshift(S.sel); else if (S.sel) lista.sort((a, b) => (b.lat === S.sel.lat && b.lon === S.sel.lon) - (a.lat === S.sel.lat && a.lon === S.sel.lon));
    const c = C && C.c, zs = c ? c.z : [];
    box.innerHTML = `<div class="azh"><b>Dónde aparcar</b><span>cerca de ${esc(S.at.n || 'ti')}</span></div>` + (window.VoyagerParkingEditor ? '<button type="button" class="navgoon azeditmap">Editar mapa de parkings</button>' : '')
      + (!C ? '<p class="hint">Aquí no tengo zonas guardadas. Las tengo en ' + Object.values(DT.c).filter(x => x.z.length).map(x => x.n).join(', ') + '.</p>'
        : c.veto ? `<p class="azveto">${esc(c.veto)}</p>` + trenHtml()
        : `<div class="azm" role="group" aria-label="Cuánto tiempo">${[[30, '30 min'], [60, '1 h'], [120, '2 h'], [240, '4 h'], [480, '8 h']].map(([m, x]) => `<button type="button" data-m="${m}" class="${m === S.m ? 'a' : ''}">${x}</button>`).join('')}</div>`
          + escHtml(t) + (S.sel&&S.sel.tipo!=='zona'&&window.VoyagerParkingReports?'<div class="azreport">'+window.VoyagerParkingReports.controls(S.sel,NOW(),{showName:true})+'</div>':'') + (lista.length ? lista.slice(0, S.n).map(fila).join('') + (lista.length > S.n ? '<button type="button" class="azmas">Ver más</button>' : '') : '<p class="hint">No tengo nada a menos de 900 m. Toca otro punto del mapa.</p>')
          + `<div class="azzs"><h4>Zonas de ${esc(c.n)}, si aparcas ${t > NOW() + 5 * MIN ? 'a las ' + hora(t) : 'ahora'}</h4>${zs.map(z => `<div class="azz">${dot(z.col)}<span><b>${esc(z.n)}</b><small class="azya">${esc(ahora(z, C.k, t))}</small><small>${horario(z)}</small>${z.t ? `<small>${tarifa(z)}</small>` : ''}${z.nota ? `<small>${esc(z.nota)}</small>` : ''}</span></div>`).join('')}</div>`
          + (window.VoyagerParkingEditor ? window.VoyagerParkingEditor.callesCerca(S.at.lat,S.at.lon,900,t,S.m).map(x=>`<p class="hint">≈ <b>${esc(x.n)}</b>: ${esc(x.note||'Observación personal')}. Comprueba la señalización.</p>`).join(''):'')
          + diasHtml() + appsHtml(c) + `<p class="hint azsrc">${esc(c.nota || '')} Domingos y festivos no se paga, salvo que ponga otra cosa. Si la señal de la calle dice algo distinto, manda la señal. Datos: ${esc(c.src)}.</p>`);
    const reportHost=box.querySelector('.azreport');if(reportHost)window.VoyagerParkingReports?.bind(reportHost,()=>S.sel,()=>pinta(false));
    dibuja(lista, encuadra);
  }
  function elige(o) { S.sel = o; pinta(false); box.scrollTop = 0; }
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('azeditmap')) { if(window.VoyagerParkingEditor.abrir(S.at)) cerrar(); }
    else if (b.dataset.m) { S.m = +b.dataset.m; S.sel = null; pinta(false); }
    else if (b.classList.contains('azmas')) { S.n += 10; pinta(false); }
    else if (b.dataset.esc) { const e = S.esc; if (!e) return; if (b.classList.contains('azir')) ir({ name: 'Zona de ' + e.n, lat: e.b.lat, lon: e.b.lon, busca: 1, sitio: 1 }); else if (map) map.panTo([e.b.lat, e.b.lon]); }
    else if (b.dataset.i != null) { const o = lista[+b.dataset.i]; S.sel = o; pinta(false); if (map) map.panTo([o.lat, o.lon]); }
    else if (b.classList.contains('aztren')) ir({ name: S.at.n && S.at.n !== 'ti' ? S.at.n : 'Madrid', lat: S.at.lat, lon: S.at.lon, saved: true });
    else if (b.dataset.tr != null) { const p = tren()[+b.dataset.tr]; if(window.VoyagerParkingEditor?.bloqueadoEn({lat:p[0],lon:p[1],name:p[2]},Math.max(NOW(),S.at.t||0),S.m))return; ir({ name: p[2], lat: p[0], lon: p[1], saved: true, parking:true,parkingMinutes:S.m }); }
    else if (b.dataset.ir != null) { const o = lista[+b.dataset.ir]; if(!o || (o.p&&cerrado(o.p,Math.max(NOW(),S.at.t||0),S.m)) || window.VoyagerParkingReports?.blocked(o,Math.max(NOW(),S.at.t||0))){pinta(false);return;} ir({ name: o.tipo === 'zona' ? `${o.n}: ${o.calle || 'calle'}` : o.n, lat: o.lat, lon: o.lon, busca: o.tipo === 'zona' ? 1 : undefined, parking: o.tipo!=='zona', parkingMinutes:S.m, sitio: 1 }); }
  });
  function abrir(at) {
    const A = window.VoyagerApp, g = A && A.gps(), D = window.VoyagerDB, p = D && D.db().car.parked;
    S.at = at || (g && g.lat != null && NOW() - g.t < 10 * 60000 ? { lat: g.lat, lon: g.lon, n: 'ti' } : p ? { lat: p.lat, lon: p.lon, n: 'la Voyager' } : { lat: 40.6565, lon: -4.7003, n: 'el centro de Ávila' });
    S.sel = null; S.n = 6; hoja.hidden = false; box.scrollTop = 0; pinta(true);
  }
  function cerrar() { hoja.hidden = true; }
  hoja.querySelector('.apx').onclick = cerrar;
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', cerrar));

  // ---------------------------------------------------------------- Al aparcar en una calle de pago: qué toca hacer
  const dash = document.getElementById('dash'), KEY = 'voyager.zonaCalla';
  const calla = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
  const card = document.createElement('div'); card.id = 'azCard'; card.hidden = true; let visto = 0;
  function avisa() {
    const D = window.VoyagerDB, p = D && D.db().car.parked; if (!p || p.t === visto || p.man || NOW() - p.t > 20 * MIN) return; visto = p.t;
    const Z = zonaEn(p.lat, p.lon, p.acc || 0), V = avisos(p.lat, p.lon, NOW(), 36 * 60, p.acc || 0)[0];
    if (V) {   // mercadillo, cabalgata…: se avisa siempre, aunque la calle sea gratis
      card.innerHTML = `<b class="azct azmal">Ojo: ${esc(V.a.n.toLowerCase())}</b><div>${esc(avisoTxt(V))}</div>${Z ? `<small>${esc(Z.z.n)}. ${esc(ahora(Z.z, Z.k, NOW()))}</small>${appsHtml(Z.c)}` : ''}<div class="azcb"><button type="button" data-k="ok">Vale</button></div>`;
      card.hidden = false; return;
    }
    if (!Z) return;
    const e = estado(Z.z, Z.k, NOW()); if (!Z.z.veto && !e.paga && !(e.desde && e.desde - NOW() < 3 * 60 * MIN)) return;   // gratis para rato: nada que decir
    if (calla().some(q => dist(p.lat, p.lon, q[0], q[1]) < 60)) return;
    const duda = p.q || (p.acc || 0) > 25 || Z.d > 14 || Z.c.aprox;
    card.innerHTML = `<b class="azct">${dot(Z.z.col)}${duda ? 'Puede que estés en ' + esc(Z.z.n.toLowerCase()) : esc(Z.z.n)}</b><div>${Z.calle ? esc(Z.calle) + '. ' : ''}${esc(ahora(Z.z, Z.k, NOW()))}</div>${Z.z.t ? `<small>${tarifa(Z.z)}</small>` : ''}${appsHtml(Z.c)}<div class="azcb"><button type="button" data-k="no">Aquí no avises</button><button type="button" data-k="ok">Vale</button></div>`;
    card.hidden = false; card.dataset.ll = JSON.stringify([+p.lat.toFixed(5), +p.lon.toFixed(5)]);
  }
  card.addEventListener('click', e => {
    const k = e.target.dataset && e.target.dataset.k; if (!k) return; card.hidden = true;
    if (k === 'no') { try { localStorage.setItem(KEY, JSON.stringify([...calla(), JSON.parse(card.dataset.ll)].slice(-60))); } catch {} }
  });
  if (dash) {
    dash.append(card);   // va antes que la tarjeta de la dashcam: mientras se ve esta, la otra espera (styles.css)
    window.addEventListener('voyager-parked', avisa);
    window.addEventListener('voyager-gps', e => { const v = e.detail && e.detail.speed; if (v > 10 && !card.hidden) card.hidden = true; });
  }
  setInterval(() => { if (!hoja.hidden && document.visibilityState === 'visible') { const y = box.scrollTop; pinta(false); box.scrollTop = y; } }, 60000);

  // ---------------------------------------------------------------- Para el navegador y para «Dónde está aparcada»
  function resumen(lat, lon, t = NOW(), acc = 0) {
    const Z = zonaEn(lat, lon, acc), V = avisos(lat, lon, t, 36 * 60, acc)[0], v = V ? `<div class="navpk azres"><span><b class="azmal">Ojo.</b> ${esc(avisoTxt(V))}</span></div>` : '';
    if (!Z) return V ? { html: v, txt: avisoTxt(V), n: '' } : null;
    return { col: COL[Z.z.col], n: Z.z.n, txt: ahora(Z.z, Z.k, t), html: `<div class="navpk azres">${dot(Z.z.col)}<span><b>${esc(Z.z.n)}</b> · ${esc(ahora(Z.z, Z.k, t))}</span></div>` + v };
  }
  const cerca = (lat, lon, t, n = 3) => opciones(lat, lon, t, 60).filter(o => !o.zbe).slice(0, n).map(o => ({ lat: o.lat, lon: o.lon, d: o.d, tipo:o.tipo, name: o.tipo === 'zona' ? `${o.n} (${o.calle || 'calle'})` : o.n, fee: o.eur != null ? (o.eur ? eur(o.eur) + ' la hora' : 'gratis') : o.desde != null ? eur(o.desde) + ' la 1.ª hora' : 'de pago' }));
  window.VoyagerAparcar = { propioConocido, buscaPropio, catalogoPropio:()=>SITIOS_PROPIOS.map((p,i)=>({...p,aliases:i===0?['carrefour','bulevar','cines estrella','cines avila']:['decathlon','las moruchas']})), abrir, cerrar, resumen, cerca, ciudad, ciudades, zonaEn, opciones, avisos, escaleras, porEscaleras, minPago, SUELE, _t: { candidatosPropios, cerrado, ratos, estado, tope, precio, minPago, festivo, ahora, S, avisa } };
})();

