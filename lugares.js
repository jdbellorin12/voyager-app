// 1.1 (Jesús, 24/12/2026): TUS SITIOS, EL BUSCADOR Y EL MAPA PARA ELEGIR UN PUNTO. Lo usa «Ir a» (nav.js).
// · Tus sitios: cuentan los toques (db.destGo, desde la 1.1) y los viajes que acaban allí (diario). Los que no usas se pliegan;
//   los sitios a los que vas mucho y no tienes guardados se proponen.
// · Buscador: dos servicios de OpenStreetMap a la vez (Nominatim y Photon). El metro, la estación o la parada del mismo nombre
//   bajan al final si no los has pedido.
// · Tu calendario: agenda.json, en los datos privados (se renueva cada noche; solo citas con lugar). Si lo que buscas casa con una
//   cita, sale la primera, también sin JuLIÁn. Las citas no se guardan en el código ni en los datos que se sincronizan.
// · JuLIÁn contesta a la vez desde el PC. Él no llega al calendario por su cuenta: se le mandan esas mismas citas. Sin PC, el
//   buscador sigue solo.
// · Lo que dice JuLIÁn se busca siempre en el mapa: nunca se le aceptan coordenadas de memoria.
(() => {
  const NOW = () => Date.now(), DIA = 864e5;
  const DB = () => window.VoyagerDB, D = () => DB() && DB().db();
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const dist = (a, b) => Math.hypot((a.lat - b.lat) * 110540, (a.lon - b.lon) * 111320 * Math.cos(a.lat * Math.PI / 180));
  const llano = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const fmtD = m => m < 1000 ? Math.max(10, Math.round(m / 10) * 10) + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',') + ' km';
  async function pide(url, ms = 9000) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
    try { const r = await fetch(url, { signal: ac.signal }); if (!r.ok) throw new Error('buscador ' + r.status); return await r.json(); } finally { clearTimeout(t); }
  }

  // ---------------------------------------------------------------- 1) Qué sitios usas de verdad
  function toque(id) {
    const d = D(); if (!d || !id) return;
    const l = d.destGo = d.destGo || [], u = l[l.length - 1];
    if (u && u.d === id && NOW() - u.t < 600000) return;   // tocar dos veces seguidas es un toque
    l.push({ id: 'g' + NOW(), d: id, t: NOW() }); d.destGo = l.slice(-300); DB().save();
  }
  // Lo que decides tú manda sobre la cuenta: 1 = siempre a la vista, -1 = plegado. PIN0: lo que dijo Jesús el 24/12/2026.
  const PIN0 = { d7: 1, d5: -1 };
  const pin1 = id => { const x = ((D() || {}).destPin || {})[id]; return x ? x.v : PIN0[id] || 0; };
  function fija(id, v) { const d = D(); if (!d) return; (d.destPin = d.destPin || {})[id] = { v, t: NOW() }; DB().save(); }
  const VENTANA = 60 * DIA;
  const finales = () => ((D() || {}).diary || []).filter(x => x.line && x.line.length > 1 && x.start).map(x => { const b = x.line[x.line.length - 1]; return { lat: b[0], lon: b[1], t: x.start }; });
  // donde: {id: {lat, lon}} de los que ya se sabe dónde caen. Cada final de viaje cuenta solo para el sitio más cercano (≤ 300 m).
  function uso(dests, donde, t = NOW()) {
    const u = {}; for (const x of dests) u[x.id] = { toques: 0, viajes: 0, last: 0, peso: 0 };
    const suma = (id, k, cuando) => { const o = u[id]; if (!o || cuando > t || t - cuando > VENTANA) return; o[k]++; o.last = Math.max(o.last, cuando); o.peso += Math.pow(0.5, (t - cuando) / (21 * DIA)); };
    for (const g of (D() || {}).destGo || []) suma(g.d, 'toques', g.t);
    for (const f of finales()) {
      let b = null, bd = 300;
      for (const x of dests) { const p = donde[x.id]; if (!p) continue; const m = dist(p, f); if (m <= bd) { b = x.id; bd = m; } }
      if (b) suma(b, 'viajes', f.t);
    }
    for (const x of dests) {
      const o = u[x.id], alta = /^d\d{12,}$/.test(x.id) ? +x.id.slice(1) : 0;
      // sin usar: ni un toque ni un viaje en 60 días. Casa, lo recién guardado y lo que aún no se sabe dónde cae no se esconden
      o.sin = !o.toques && !o.viajes && !!donde[x.id] && !/casa$/i.test(x.name.trim()) && t - alta > 21 * DIA;
      const v = pin1(x.id); if (v) o.sin = v < 0;
    }
    return u;
  }
  // Sitios a los que vas (3 viajes o más en 60 días) y que no están guardados
  function habituales(dests, donde, t = NOW()) {
    const no = new Set((D() || {}).destNo || []), gr = [];
    for (const f of finales()) {
      if (t - f.t > VENTANA || dests.some(x => donde[x.id] && dist(donde[x.id], f) <= 300)) continue;
      const g = gr.find(k => dist(k.p[0], f) <= 150); if (g) g.p.push(f); else gr.push({ p: [f] });
    }
    const med = (p, k) => p.map(x => x[k]).sort((a, b) => a - b)[p.length >> 1];
    return gr.filter(g => g.p.length >= 3).map(g => { const lat = +med(g.p, 'lat').toFixed(5), lon = +med(g.p, 'lon').toFixed(5); return { lat, lon, n: g.p.length, key: lat.toFixed(3) + ',' + lon.toFixed(3) }; })
      .filter(g => !no.has(g.key)).sort((a, b) => b.n - a.n).slice(0, 2);
  }
  function noProponer(key) { const d = D(); if (!d) return; d.destNo = [...new Set([...(d.destNo || []), key])].slice(-50); DB().save(); }

  // ---------------------------------------------------------------- 2) Buscador
  const CLASES = { cinema: 'Cine', theatre: 'Teatro', restaurant: 'Restaurante', fast_food: 'Comida rápida', cafe: 'Cafetería', bar: 'Bar', pub: 'Bar', fuel: 'Gasolinera', parking: 'Aparcamiento', hospital: 'Hospital', clinic: 'Clínica', doctors: 'Centro médico', pharmacy: 'Farmacia', school: 'Colegio', music_school: 'Escuela de música', university: 'Universidad', supermarket: 'Supermercado', mall: 'Centro comercial', hotel: 'Hotel', museum: 'Museo', arts_centre: 'Centro cultural', events_venue: 'Sala', nightclub: 'Sala', station: 'Metro o tren', train_station: 'Estación de tren', halt: 'Apeadero', subway_entrance: 'Boca de metro', bus_stop: 'Parada de bus', bus_station: 'Estación de autobuses', stop: 'Parada', platform: 'Andén', aerodrome: 'Aeropuerto', stadium: 'Estadio', sports_centre: 'Polideportivo', place_of_worship: 'Iglesia', townhall: 'Ayuntamiento', library: 'Biblioteca', city: 'Ciudad', town: 'Pueblo', village: 'Pueblo', hamlet: 'Aldea', suburb: 'Barrio', neighbourhood: 'Barrio', quarter: 'Barrio', industrial: 'Polígono', commercial: 'Zona de oficinas', house: 'Dirección', camp_site: 'Camping', car_repair: 'Taller', bank: 'Banco', police: 'Policía', attraction: 'Sitio de interés', castle: 'Castillo', park: 'Parque', administrative: 'Municipio' };
  const VIAS = /^(residential|primary|secondary|tertiary|unclassified|living_street|pedestrian|service|trunk|motorway|footway|track|path|cycleway|steps|road)$/;
  const TRANSPORTE = /^(station|halt|subway_entrance|bus_stop|bus_station|stop|stop_position|stop_area|platform|tram_stop|train_station|train_station_entrance)$/;
  const PIDE_TRANSPORTE = /\b(metro|estacion|parada|tren|trenes|bus|autobus|autobuses|renfe|cercanias|apeadero|tranvia|intercambiador|anden)\b/;
  const VACIAS = new Set(['de', 'la', 'el', 'los', 'las', 'del', 'en', 'a', 'al', 'y', 'c', 'calle', 'avenida', 'av', 'avda', 'plaza', 'paseo']);
  // «cine Ciudad de la Imagen»: lo que se busca (cine) y dónde (Ciudad de la Imagen)
  const COSAS = [[/\bcines?\b/, 'amenity=cinema'], [/\bteatros?\b/, 'amenity=theatre'], [/\bgasolineras?\b/, 'amenity=fuel'], [/\bfarmacias?\b/, 'amenity=pharmacy'], [/\bhospital(es)?\b/, 'amenity=hospital'], [/\b(super|supermercados?)\b/, 'shop=supermarket'], [/\b(centro comercial)\b/, 'shop=mall'], [/\bhotel(es)?\b/, 'tourism=hotel'], [/\b(taller|talleres)\b/, 'shop=car_repair'], [/\b(parking|aparcamiento)\b/, 'amenity=parking']];
  const esTransporte = x => TRANSPORTE.test(x.tipo) || x.clase === 'railway' || x.clase === 'public_transport';

  function deNominatim(j, q) {
    // si escribiste un número y el mapa no lo tiene, el sitio es la calle entera: se avisa en la lista y al llegar
    const num = /\d/.test(q.replace(/\b\d{5}\b/g, ''));
    return (j || []).map(x => {
      const p = String(x.display_name).split(',').map(s => s.trim()), a = x.address || {}, corto = p.length > 1 && /^\d+\s?\w?$/.test(p[0]) ? p[1] + ', ' + p[0] : p[0];
      return { name: corto, donde: [...new Set([a.road !== corto && a.road, a.city || a.town || a.village || a.municipality].filter(Boolean))].join(', ') || p.slice(1, 3).join(', '),
        lat: +x.lat, lon: +x.lon, clase: x.class || x.category || '', tipo: x.type || '', approx: num && !a.house_number && /highway|road|street/.test((x.class || '') + ' ' + (x.addresstype || '')) };
    });
  }
  function dePhoton(j, q) {
    const num = /\d/.test(q.replace(/\b\d{5}\b/g, ''));
    return ((j && j.features) || []).filter(f => /^(ES|PT|FR|AD)$/.test((f.properties || {}).countrycode || '')).map(f => {
      const p = f.properties, calle = p.street ? p.street + (p.housenumber ? ', ' + p.housenumber : '') : '', name = p.name || calle; if (!name) return null;
      return { name, donde: [...new Set([p.name && calle, p.city || p.county || p.state].filter(Boolean))].join(', '), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], clase: p.osm_key || '', tipo: p.osm_value || '', approx: num && !p.housenumber && p.osm_key === 'highway' };
    }).filter(Boolean);
  }
  const etiqueta = x => VIAS.test(x.tipo) ? 'Calle' : CLASES[x.tipo] || '';
  function ordena(listas, q, g) {
    const nq = llano(q), pal = nq.split(/[^a-z0-9]+/).filter(w => w.length > 1 && !VACIAS.has(w)), quiere = PIDE_TRANSPORTE.test(nq), out = [];
    listas.forEach(l => l.forEach((x, i) => {
      if (!isFinite(x.lat) || !isFinite(x.lon)) return;
      const txt = llano(x.name + ' ' + x.donde), hit = pal.filter(w => txt.includes(w)).length / (pal.length || 1), m = g ? dist(g, x) : 0;
      let s = 3 * hit - 0.18 * i - 0.5 * Math.log10(1 + m / 5000) - (m > 150000 ? 0.7 : 0);
      if (llano(x.name) === nq) s += 0.6;
      if (x.cosa) s += 2;   // es justo lo que has pedido (un cine), y cerca de donde has dicho
      if (/^(board|sign|guidepost|advertising_agency|ruins|locality)$/.test(x.tipo)) s -= 1.5;
      if (esTransporte(x)) s += quiere ? 1 : -4;
      const y = out.find(o => (dist(o, x) < 60 && (llano(o.name) === llano(x.name) || (VIAS.test(o.tipo) && VIAS.test(x.tipo)))) || (VIAS.test(x.tipo) && VIAS.test(o.tipo) && llano(o.name) === llano(x.name) && dist(o, x) < 1500));
      if (y) { y.s = Math.max(y.s, s) + 0.2; if (!x.approx) y.approx = y.approx && x.approx; } else out.push(Object.assign({}, x, { s, m }));
    }));
    return out.sort((a, b) => b.s - a.s).slice(0, 7);
  }
  const NOM = 'https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=es,pt,fr,ad&accept-language=es&limit=';
  const caja = (p, dy, dx) => `&viewbox=${(p.lon - dx).toFixed(3)},${(p.lat + dy).toFixed(3)},${(p.lon + dx).toFixed(3)},${(p.lat - dy).toFixed(3)}`;
  async function busca(q, g, parcial) {   // parcial(lista): lo que ya hay mientras llega el otro servicio
    const nq = llano(q), cosa = COSAS.find(c => c[0].test(nq));
    const nom = pide(NOM + 8 + (g ? caja(g, .45, .6) : '') + '&q=' + encodeURIComponent(q)).then(j => deNominatim(j, q));
    const urlP = 'https://photon.komoot.io/api/?limit=15' + (g ? `&lat=${g.lat.toFixed(2)}&lon=${g.lon.toFixed(2)}` : '') + '&q=' + encodeURIComponent(q);
    const pho = pide(urlP, 5000).catch(() => pide(urlP, 5000)).then(j => dePhoton(j, q));   // a veces falla a la primera
    if (parcial) for (const x of [nom, pho]) x.then(l => { const o = ordena([l], q, g); if (o.some(y => !esTransporte(y))) parcial(o); }, () => {});   // solo el metro, aún no: puede venir algo mejor
    const r = await Promise.allSettled([nom, pho]);
    if (r.every(x => x.status === 'rejected')) throw new Error('sin conexión');
    const listas = r.map(x => x.status === 'fulfilled' ? x.value : []);
    // «cine X»: primero se sitúa X y luego se buscan los cines de alrededor
    if (cosa) try {
      const sitio = q.split(/\s+/).filter(w => !cosa[0].test(llano(w)) && !/^(de|del|en|la|el)$/i.test(w) || VACIAS.has(llano(w))).join(' ').replace(/^((de|del|en|la|el|al)\s+)+/i, '').replace(/^centro comercial\s*/i, '').trim();
      let c = g;
      if (llano(sitio).length > 2) { await new Promise(ok => setTimeout(ok, 1100)); const j = await pide(NOM + 1 + (g ? caja(g, .45, .6) : '') + '&q=' + encodeURIComponent(sitio)); c = j[0] ? { lat: +j[0].lat, lon: +j[0].lon } : null; }
      if (c) {
        await new Promise(ok => setTimeout(ok, 1100));   // Nominatim pide como mucho una consulta por segundo
        const j = await pide(NOM + 5 + '&bounded=1' + (c === g ? caja(c, .12, .16) : caja(c, .025, .033)) + '&q=' + encodeURIComponent('[' + cosa[1] + ']'));
        listas.push(deNominatim(j, '').map(x => Object.assign(x, { cosa: true })).sort((a, b) => dist(c, a) - dist(c, b)));
      }
    } catch {}
    return ordena(listas, q, g);
  }
  // Tus sitios guardados y los últimos que casan con lo escrito
  function mios(q, dests) {
    const pal = llano(q).split(/[^a-z0-9]+/).filter(w => w.length > 1 && !VACIAS.has(w)); if (!pal.length) return [];
    const casa = x => { const n = llano(x.name); return pal.every(w => n.includes(w)); }, d = D() || {};
    // también los sitios de tus rutinas («Menos coche»)
    const rut = ((d.freno || {}).routines || []).filter(x => x.arrive && x.arrive.place && x.arrive.name).map(x => ({ name: x.arrive.name, lat: x.arrive.place[0], lon: x.arrive.place[1] }));
    return [...dests.filter(casa), ...rut.filter(casa)];
  }

  // Nombre de un punto del mapa: «Calle de Vallespín, 12»
  async function nombra(p) {
    const k = p.lat.toFixed(4) + ',' + p.lon.toFixed(4), c = lsGet('voyager.nombres', {}); if (c[k]) return c[k];
    const j = await pide(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=18&accept-language=es&lat=${p.lat.toFixed(6)}&lon=${p.lon.toFixed(6)}`), a = j.address || {};
    const calle = a.road || a.pedestrian || a.footway || '', pueblo = a.city || a.town || a.village || a.municipality || '';
    const n = [j.name && j.name !== calle ? j.name : '', calle && calle + (a.house_number ? ' ' + a.house_number : ''), pueblo].filter(Boolean).slice(0, 2).join(', ') || 'Punto del mapa';
    c[k] = n; const ks = Object.keys(c); if (ks.length > 80) delete c[ks[0]]; lsSet('voyager.nombres', c); return n;
  }

  // ---------------------------------------------------------------- 3) Tu calendario y JuLIÁn
  // agenda.json: { rev, citas: [{ n: título, l: lugar, t: empieza (ms), f: acaba (ms), d: 1 si es de todo el día }] }
  let agT = 0;
  async function agenda() {
    const P = window.VoyagerPriv; if (!P || !P.file || NOW() - agT < 15 * 60000) return;
    agT = NOW(); try { const j = await P.file('agenda.json'); if (j && Array.isArray(j.citas)) lsSet('voyager.agenda', j); } catch { agT = NOW() - 14 * 60000; }
  }
  const proximas = (ms, t = NOW()) => ((lsGet('voyager.agenda', {}) || {}).citas || []).filter(c => c && c.l && c.f > t - 3600000 && c.t < t + ms).sort((a, b) => a.t - b.t);
  function cuando(c) {
    const d = new Date(c.t), h = c.d ? '' : ' a las ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }), dia = x => new Date(x).toDateString();
    return (dia(c.t) === dia(NOW()) ? 'hoy' : dia(c.t) === dia(NOW() + DIA) ? 'mañana' : d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })) + h;
  }
  // Citas que casan con lo escrito, ya puestas en el mapa
  async function citas(q, g) {
    const pal = llano(q).split(/[^a-z0-9]+/).filter(w => w.length > 1 && !VACIAS.has(w)); if (!pal.length) return [];
    const l = proximas(14 * DIA).filter(c => { const n = llano(c.n + ' ' + c.l); return pal.every(w => n.includes(w)); }), vistos = new Set(), out = [];
    for (const c of l) { const k = llano(c.l); if (vistos.has(k) || out.length > 1) continue; vistos.add(k); const p = await cita(c, g); if (p) out.push(p); }
    return out;
  }
  async function cita(c, g) {
    const v = c.l.split(','), p = await situa(v.length > 1 ? { nombre: v[0], direccion: v.slice(1).join(',').trim() } : { nombre: c.l }, g);
    return p ? Object.assign(p, { name: v[0].trim(), porque: c.n + ', ' + cuando(c) }) : null;
  }
  const remota = () => window.JulianChat && JulianChat.remoto('voyager');
  const julianListo = () => { const r = remota(); return !!(r && r.lista()); };
  async function julian(q, g, dests) {
    const r = remota(), hoy = new Date();
    const texto = `Busco un destino para el navegador del coche: «${q}». Mira mis citas (están en «agenda») y lo que sepas de mí, y dime a qué sitio concreto quiero ir. `
      + 'Si tengo una cita que encaja, es ese sitio, no el metro, el barrio ni la calle que se llaman igual. Contesta con una acción «destino» por sitio, la más probable primero y tres como mucho: '
      + 'en nombre, el nombre del sitio como sale en un mapa; en dirección, calle, número y municipio de verdad; si no estás seguro de la calle, pon solo el municipio. En el mensaje, una sola frase corta con el porqué, por ejemplo la cita y la hora. Es solo una búsqueda: no apuntes nada en la memoria.';
    const espera = new Promise((_, ko) => setTimeout(() => ko(new Error('Está tardando demasiado.')), 75000));
    const res = await Promise.race([r.enviar({ op: 'hablar', texto, archivos: [], historial: [], contexto: { hoy: hoy.toISOString().slice(0, 10), hora: hoy.toTimeString().slice(0, 5), estoy_en: g ? { lat: +g.lat.toFixed(3), lon: +g.lon.toFixed(3) } : null, destinos: dests.map(x => x.name), agenda: proximas(14 * DIA).slice(0, 40).map(c => ({ cita: c.n, lugar: c.l, cuando: cuando(c) })) } }), espera]);
    const out = [];
    for (const a of (res.acciones || []).filter(a => a && a.tipo === 'destino' && a.nombre).slice(0, 3)) { const p = await situa(a, g); if (p) out.push(p); }
    return { porque: String(res.mensaje || '').split('\n')[0].slice(0, 220), sitios: out };
  }
  // Lo que ha dicho JuLIÁn, puesto en el mapa: primero el sitio por su nombre y, si no sale, la dirección
  async function situa(a, g) {
    const nombre = String(a.nombre).slice(0, 80), dir = String(a.direccion || '').slice(0, 160).replace(/\([^)]*\)?/g, ' ').replace(/^\s*c\s*[/.]\s*/i, 'Calle ').replace(/\s+/g, ' ').trim(), partes = dir.split(',').map(s => s.replace(/\b\d{5}\b/g, '').trim()).filter(Boolean),
      pueblo = (partes.length > 1 || !/\d|^(calle|av|plaza|paseo)/i.test(dir)) && !/\d/.test(partes[partes.length - 1] || '') ? partes[partes.length - 1] || '' : '';
    const casa = x => { const n = llano(x.name + ' ' + x.donde), w = llano(nombre).split(/[^a-z0-9]+/).filter(y => y.length > 3); return !w.length || w.some(y => n.includes(y)); };
    const fino = l => l.find(x => !esTransporte(x) && !VIAS.test(x.tipo) && casa(x) && !/^(city|town|village|administrative|suburb|neighbourhood|quarter)$/.test(x.tipo));
    let porDir = null, porNombre = null;
    if (dir) try { porDir = (await busca(dir, g)).find(x => !esTransporte(x)) || null; } catch {}
    try { porNombre = fino(await busca(nombre + (pueblo && !llano(nombre).includes(llano(pueblo)) ? ', ' + pueblo : ''), porDir || g)) || null; } catch {}
    // si los dos existen y están lejos uno de otro, manda la dirección (puede haber otro sitio con el mismo nombre)
    // (sin municipio en la dirección, esa calle puede ser la de otra ciudad: entonces manda el que esté más cerca)
    const suelta = g && porNombre && porDir && !pueblo && dist(g, porNombre) < dist(g, porDir);
    const p = porNombre && (!porDir || suelta || dist(porNombre, porDir) < 1500) ? porNombre : porDir || porNombre;
    return p ? { name: nombre, donde: dir || p.donde, lat: p.lat, lon: p.lon, approx: p === porDir && p.approx } : null;
  }

  // ---------------------------------------------------------------- 4) El mapa: moverlo, tocar un punto e ir
  // op: { g, to, R, alt, sitios: [{name, lat, lon, saved}], ir(p) }. Con R se ve la ruta; tocar otro punto cambia el destino.
  const hoja = document.createElement('div'); hoja.id = 'lgSheet'; hoja.hidden = true;
  hoja.innerHTML = `<div id="lgMap"></div><button type="button" class="apx" aria-label="Cerrar">✕</button>
    <div class="lgz"><button type="button" class="lgyo" aria-label="Dónde estoy">◎</button></div>
    <div class="appanel"><div class="lgn"></div><div class="lgd"></div><div class="apbtns"><button type="button" class="lgguardar" hidden>Guardar sitio</button><button type="button" class="primary lgir">Ir aquí</button></div></div>`;
  document.body.append(hoja);
  const q$ = s => hoja.querySelector(s); let map = null, capa = null, pin = null, S = { op: null, p: null, n: 0 };
  const pinIcon = () => L.divIcon({ className: 'lgpin', iconSize: [34, 44], iconAnchor: [17, 43], html: '<svg viewBox="0 0 34 44" aria-hidden="true"><path d="M17 43C8 30 2 24 2 16a15 15 0 0 1 30 0c0 8-6 14-15 27z" fill="#e0262b" stroke="#fff" stroke-width="2.5"/><circle cx="17" cy="16" r="5.5" fill="#fff"/></svg>' });
  const cerrar = () => { hoja.hidden = true; S.n++; };
  function panel() {
    const { p, op } = S, ir = q$('.lgir');
    q$('.lgn').textContent = p ? p.name || 'Mirando qué hay aquí…' : 'Toca el mapa para elegir un sitio';
    const lejos = p && op.g ? 'A ' + fmtD(dist(op.g, p)) + ' en línea recta' : '';
    q$('.lgd').textContent = op.segments?.length ? 'Azul: en coche · verde discontinuo: a pie' : p ? [p.donde, S.nuevo ? lejos : ''].filter(Boolean).join(' · ') : 'Muévelo con un dedo y acércalo con dos.';
    q$('.lgguardar').hidden = !p || !op.guardar || !!p.saved;
    ir.hidden = !p; ir.textContent = op.boton && (S.nuevo || op.confirmar) ? op.boton : p && !S.nuevo ? (op.R ? 'Volver a la ruta' : 'Volver') : 'Ir aquí';
  }
  function elige(ll, fijo) {
    const n = ++S.n; S.nuevo = true; S.p = fijo || { lat: +ll.lat.toFixed(6), lon: +ll.lng.toFixed(6), name: '' };
    pin.setLatLng([S.p.lat, S.p.lon]); if (!map.hasLayer(pin)) pin.addTo(map); panel();
    if (!fijo) { const p = S.p; nombra(p).then(x => { p.name = x; }, () => { p.name = 'Punto del mapa'; }).then(() => { if (n === S.n) panel(); }); }
  }
  function abrir(op) {
    if (typeof L === 'undefined') return false;
    hoja.hidden = false; S = { op, p: op.to ? { name: op.to.name, donde: op.to.donde, lat: op.to.lat, lon: op.to.lon } : null, n: S.n + 1, nuevo: false };
    if (!map) {
      map = L.map(q$('#lgMap'), { zoomControl: false }).setView([40.6565, -4.7003], 14); map.attributionControl.setPrefix(false);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, keepBuffer: 4, attribution: '© OpenStreetMap' }).addTo(map);
      L.control.zoom({ position: 'topleft' }).addTo(map);
      pin = L.marker([0, 0], { icon: pinIcon(), draggable: true, autoPan: true, zIndexOffset: 1000 });
      pin.on('dragend', () => elige(pin.getLatLng())); map.on('click', e => elige(e.latlng));
    }
    if (capa) capa.remove(); capa = L.layerGroup().addTo(map); pin.remove();
    if (op.alt && op.alt.pts) L.polyline(op.alt.pts, { color: '#7b8794', weight: 6, opacity: .75, interactive: false }).addTo(capa);
    if (op.R) L.polyline(op.R.pts, { color: '#1a6df0', weight: 7, opacity: .9, interactive: false }).addTo(capa);
    for (const seg of op.segments||[]) if(seg.pts?.length>=2) L.polyline(seg.pts,{color:seg.mode==='walk'?'#15945b':'#1a6df0',weight:seg.mode==='walk'?5:7,dashArray:seg.mode==='walk'?'8 7':null,opacity:.95,interactive:false}).addTo(capa);
    for (const x of op.sitios || []) {
      if (S.p && dist(S.p, x) < 30) continue;
      L.marker([x.lat, x.lon], { icon: L.divIcon({ className: 'lgsit', iconSize: [28, 28], iconAnchor: [14, 14], html: `<span class="${x.saved ? 'g' : ''}">${x.parking?'P':x.saved ? '★' : '•'}</span>` }) }).addTo(capa)
        .bindTooltip(esc(x.name), { direction: 'top', offset: [0, -12], className: 'lgtip' }).on('click', () => elige(null, Object.assign({}, x)));
    }
    if (op.g) L.circleMarker([op.g.lat, op.g.lon], { radius: 8, color: '#fff', weight: 3, fillColor: '#2f8bff', fillOpacity: 1, interactive: false }).addTo(capa);
    if (S.p) pin.setLatLng([S.p.lat, S.p.lon]).addTo(map);
    map.invalidateSize(false);
    const pts = op.segments?.length ? op.segments.flatMap(s=>s.pts||[]) : op.R ? op.R.pts : [...(op.encuadra || []).map(x => [x.lat, x.lon]), ...(S.p ? [[S.p.lat, S.p.lon]] : [])];
    if (pts.length > 1) map.fitBounds(pts, { padding: [44, 44], maxZoom: 16, animate: false }); else map.setView(pts[0] || (op.g ? [op.g.lat, op.g.lon] : [40.6565, -4.7003]), pts.length ? 17 : 15, { animate: false });
    q$('.lgyo').hidden = !op.g; panel(); return true;
  }
  q$('.apx').onclick = cerrar;
  q$('.lgyo').onclick = () => { const g = S.op && S.op.g; if (g) map.setView([g.lat, g.lon], Math.max(16, map.getZoom())); };
  q$('.lgir').onclick = () => { const { p, op, nuevo } = S; cerrar(); if ((nuevo || op.confirmar) && p) op.ir(Object.assign({}, p, { name: p.name || 'Punto del mapa' })); };
  q$('.lgguardar').onclick = () => { const { p, op } = S; if (p && op.guardar) { cerrar(); op.guardar(Object.assign({}, p, { name: p.name || 'Punto del mapa' })); } };
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', cerrar));

  // Mapa pequeño de «Antes de salir»: la ruta entera de un vistazo; al tocarlo se abre el grande
  const mini = document.createElement('button'); mini.type = 'button'; mini.className = 'navmini'; mini.setAttribute('aria-label', 'Ver la ruta en el mapa');
  mini.innerHTML = '<div></div><span>Ver el mapa</span>'; let mm = null, mc = null;
  function miniMapa(antes, op) {
    if (typeof L === 'undefined') return;
    antes.before(mini); mini.onclick = () => abrir(op());
    const { R, to, g } = op();
    if (!mm) { mm = L.map(mini.firstChild, { zoomControl: false, attributionControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, tap: false, zoomAnimation: false, fadeAnimation: false }).setView([to.lat, to.lon], 14);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(mm); }
    if (mc) mc.remove(); mc = L.layerGroup().addTo(mm); mm.invalidateSize(false);
    if (R) L.polyline(R.pts, { color: '#1a6df0', weight: 5, opacity: .9, interactive: false }).addTo(mc);
    if (g) L.circleMarker([g.lat, g.lon], { radius: 6, color: '#fff', weight: 2, fillColor: '#2f8bff', fillOpacity: 1, interactive: false }).addTo(mc);
    L.circleMarker([to.lat, to.lon], { radius: 7, color: '#fff', weight: 2, fillColor: '#e0262b', fillOpacity: 1, interactive: false }).addTo(mc);
    const pts = R ? R.pts : [[to.lat, to.lon]]; if (pts.length > 1) mm.fitBounds(pts, { padding: [18, 18], maxZoom: 16, animate: false }); else mm.setView(pts[0], 16, { animate: false });
  }

  window.VoyagerLugares = { toque, uso, fija, fijado: pin1, habituales, noProponer, busca, mios, agenda, proximas, cuando, citas, cita, nombra, etiqueta, julian, julianListo, abrir, cerrar, miniMapa, _t: { ordena, deNominatim, dePhoton, situa, llano, S: () => S, map: () => map } };
})();

