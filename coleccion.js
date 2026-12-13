// Colección (v53, fase 4: punto 12 del plan, Jesús 10/12/2026). Todo se guarda en este aparato.
// · Álbum de cosas curiosas que ve la cámara (vacas, caballos, trenes…) con su rareza, foto pequeña y momento de la dashcam.
// · Postales de provincias, pueblos y sitios de interés por los que pasas, con un dato curioso (de Wikipedia).
// · Premios por explorar y por conducir fino (sin niveles, rachas ni récords).
// · Mapa de avistamientos, resumen del mes y ficha de la Voyager.
// Al terminar cada viaje se averigua por qué carreteras, pueblos y provincias pasó (mapa abierto de OpenStreetMap):
// lo usan las postales y el libro de ruta (recuerdos.js). Sin matrícula ni datos personales en el código.
(() => {
  const $ = s => document.querySelector(s);
  const NOW = () => Date.now();
  const D = () => window.VoyagerDB && window.VoyagerDB.db();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = n => (Math.round(n * 10) / 10).toLocaleString('es-ES');
  const fday = t => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  const fwhen = t => new Date(t).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const save = () => window.VoyagerDB && window.VoyagerDB.save();
  const km = (a, b) => { const R = 6371, r = Math.PI / 180, dl = (b[0] - a[0]) * r, dn = (b[1] - a[1]) * r;
    const h = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };

  // ---------------------------------------------------------------- Lo que puede salir en el álbum
  // r: 1 poco común · 2 rara · 3 legendaria. «dice»: frase de camionero para la pegatina.
  const KINDS = {
    dog: { n: 'Perro', e: '🐕', r: 1, dice: 'El mejor amigo del que va por la cuneta.' },
    cat: { n: 'Gato', e: '🐈', r: 1, dice: 'Cruza cuando le da la gana. Pie en el freno.' },
    bird: { n: 'Pájaro grande', e: '🐦', r: 1, dice: 'Cigüeñas, buitres y compañía: los dueños del cielo de la meseta.' },
    horse: { n: 'Caballo', e: '🐴', r: 2, dice: 'Caballos al paso: adelanta despacio y con mucho margen.' },
    cow: { n: 'Vaca', e: '🐄', r: 2, dice: 'Avileña negra, seguramente. Si hay una, hay más.' },
    sheep: { n: 'Oveja', e: '🐑', r: 2, dice: 'Rebaño en la carretera: aquí manda el pastor.' },
    train: { n: 'Tren', e: '🚆', r: 2, dice: 'Pasar junto a la vía y ver el tren: eso trae suerte.' },
    kite: { n: 'Cometa', e: '🪁', r: 2, dice: 'Alguien aprovecha el viento de la sierra.' },
    airplane: { n: 'Avión', e: '✈️', r: 3, dice: 'Avión bajito: o vas cerca de un aeródromo o la cámara sueña.' },
    boat: { n: 'Barco', e: '⛵', r: 3, dice: 'Un barco en Ávila: en remolque o en un embalse.' },
    bear: { n: 'Oso', e: '🐻', r: 3, dice: '¿Un oso? Seguro que es un perro grande… o no.' },
    elephant: { n: 'Elefante', e: '🐘', r: 3, dice: 'Circo en el pueblo o un cartel muy bien pintado.' },
    zebra: { n: 'Cebra', e: '🦓', r: 3, dice: 'La única cebra que se para es la del paso de peatones.' },
    giraffe: { n: 'Jirafa', e: '🦒', r: 3, dice: 'Si esta sale de verdad, es la pegatina del año.' },
  };
  const RAR = ['Común', 'Poco común', 'Rara', 'Legendaria'];

  // ---------------------------------------------------------------- Guardar avistamientos mientras conduces
  // v56 (Jesús 11/12: salieron un gato y 4 trenes que no había visto; «prefiero que no salga nada a que salgan
  // fantasmas»). Ahora una pegatina solo se pega si:
  //  · la cámara lo ve en 3 imágenes en 4 s, con una seguridad media alta (70 %; 80 % para lo raro: trenes, aviones…),
  //  · y se pudo hacer la foto (sin foto no se puede comprobar, así que no cuenta).
  // Cada «No era» que marcas sube la exigencia para esa cosa; cada «Sí era» la baja un poco.
  // La foto lleva un recuadro amarillo en lo que la cámara creyó ver, y se guardan hasta 4 imágenes seguidas.
  const seen = {}, lastSave = {};
  const RARE = /^(train|airplane|boat|bear|elephant|zebra|giraffe)$/;
  function need(d, k) {
    const f = (d.car && d.car.albFix && d.car.albFix[k]) || [0, 0], base = RARE.test(k) ? 0.8 : 0.7;
    return Math.max(base - 0.05, Math.min(0.92, base + f[1] * 0.05 - f[0] * 0.02));
  }
  function fix(d, k, ok) {
    d.car = d.car || {}; const F = d.car.albFix = d.car.albFix || {}, f = F[k] = F[k] || [0, 0]; f[ok ? 0 : 1]++;
  }
  const devName = () => /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'iPad' : /iPhone/.test(navigator.userAgent) ? 'iPhone' : 'otro aparato';
  function tip(txt) {
    const el = $('#dCamTip'); if (!el) return;
    el.textContent = txt; el.hidden = false; clearTimeout(tip.to); tip.to = setTimeout(() => { el.hidden = true; }, 7000);
  }
  window.addEventListener('voyager-cam', async e => {
    const s = e.detail, A = window.VoyagerApp, tr = A && A.trip(); if (!s || !s.curio || !tr) return;
    const d = D(); if (!d) return;
    const done = new Set();
    for (const c of s.curio) {
      const K = KINDS[c.c]; if (!K || done.has(c.c)) continue; done.add(c.c);
      if (NOW() - (lastSave[c.c] || 0) < 90000) continue;   // una vez cada 90 s como mucho
      const h = seen[c.c] = (seen[c.c] || []).filter(x => NOW() - x.t < 4000);
      h.push({ t: NOW(), sc: c.sc, img: window.VoyagerCam && window.VoyagerCam.snap(c.bb, 320, true) });
      if (h.length > 4) h.shift();
      const avg = h.reduce((a, x) => a + x.sc, 0) / h.length, pics = h.filter(x => x.img);
      if (h.length < 3 || avg < need(d, c.c) || !pics.length) continue;
      const album = d.album = d.album || [];
      if (album.filter(x => x.trip === tr.start).length >= 30) return;
      lastSave[c.c] = NOW(); seen[c.c] = [];
      const g = A.gps(), first = !album.some(x => x.k === c.c);
      const best = pics.slice().sort((x, y) => y.sc - x.sc)[0];
      const it = { id: 'a' + NOW(), k: c.c, t: NOW(), trip: tr.start, sc: Math.round(avg * 100), n: h.length, dev: devName(), lat: g ? +g.lat.toFixed(5) : null, lon: g ? +g.lon.toFixed(5) : null };
      if (!(window.VoyagerFotos && await window.VoyagerFotos.add({ id: it.id, kind: 'curio', k: c.c, t: it.t, trip: tr.start, lat: it.lat, lon: it.lon, img: best.img, seq: pics.map(x => x.img) }))) continue;
      it.foto = 1;
      album.push(it); if (album.length > 800) album.splice(0, album.length - 800);
      (tr.marks = tr.marks || []).push({ t: it.t, k: 'album', what: K.n });
      save();
      tip(`${K.e} ${first ? '¡Nueva en el álbum!' : 'Al álbum'}: ${K.n.toLowerCase()} (${RAR[K.r].toLowerCase()}). Compruébala en Colección.`);
    }
  });

  // ---------------------------------------------------------------- Por dónde pasó cada viaje (al terminarlo)
  // Se pregunta al mapa abierto (Nominatim) por unos pocos puntos del viaje, uno por segundo como piden sus normas.
  // Si no hay internet, queda pendiente y se hace más tarde.
  const PEND = 'voyager.geoPend';
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  let busy = false;
  async function nomi(lat, lon, zoom) {
    const u = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&zoom=${zoom}&addressdetails=1&namedetails=1&accept-language=es`;
    const r = await fetch(u); if (!r.ok) throw new Error('mapa ' + r.status); return r.json();
  }
  const INTER = /^(?:[A-Z]{1,3}|[A-Z]{1,3}-[A-Z]{1,2})-?\d{1,4}\b|^(?:autov[ií]a|autopista|carretera|ronda)\b/i;
  function roadOf(r) {
    const a = r.address || {}, nd = r.namedetails || {};
    if (nd.ref && /^[A-Z]/.test(nd.ref)) return nd.ref.split(';')[0].trim().replace(/^([A-Z]{1,3}) (\d)/, '$1-$2');   // Francia: «A 63» → «A-63»
    return a.road || null;
  }
  async function geoTrip(t) {
    const pts = (t.pts || []).filter(p => p[0] != null && p[1] != null); if (pts.length < 2) return null;
    const total = pts.reduce((s, p, i) => i ? s + km(pts[i - 1], p) : 0, 0);
    const step = Math.max(1.2, total / 24), S = [pts[0]]; let acc = 0;
    for (let i = 1; i < pts.length; i++) { acc += km(pts[i - 1], pts[i]); if (acc >= step) { S.push(pts[i]); acc = 0; } }
    if (S[S.length - 1] !== pts[pts.length - 1]) S.push(pts[pts.length - 1]);
    const out = { roads: {}, towns: [], provs: [], regions: [], cn: {}, at: [] };
    let prev = null;
    for (const p of S) {
      try { await geoPt(out, p, prev); } catch (e) { if (!out.at.length) throw e; break; }
      await sleep(1100);
      prev = p;
    }
    return out;
  }
  // Un punto del camino: carretera, pueblo, provincia (distrito en Portugal, departamento en Francia) y país.
  // «big»: en los viajes largos de antes solo cuentan ciudades y villas, no cada aldea junto a la autovía.
  async function geoPt(out, p, prev, big) {
    const r = await nomi(p[0], p[1], 17);
    const a = r.address || {}, road = roadOf(r), cc = (a.country_code || '').toLowerCase() || null;
    const town = big ? (a.city || a.town || null) : (a.village || a.town || a.city || a.hamlet || a.municipality || null);
    const prov = a.province || a.county || a.state_district || null;
    if (road && prev) out.roads[road] = Math.round(((out.roads[road] || 0) + km(prev, p)) * 10) / 10;
    if (town && !out.towns.includes(town)) out.towns.push(town);
    if (prov && !out.provs.includes(prov)) out.provs.push(prov);
    if (a.state && !out.regions.includes(a.state)) out.regions.push(a.state);
    if (cc && a.country) (out.cn = out.cn || {})[cc] = a.country;
    out.at.push([+p[0].toFixed(4), +p[1].toFixed(4), road, town, prov, cc]);
  }
  // Las postales que salen de un punto ya mirado
  function postOf(d, t, at, cn, est) {
    const [lat, lon, , town, prov, cc] = at;
    // De un viaje de antes: las postales nuevas llevan la marca «estimada»; las que ya tenías no cambian de fecha
    const put = (key, kind, name, pr) => {
      const old = (d.places || {})[key], first = old && old.first;
      const p = place(d, key, kind, name, pr, t, lat, lon);
      if (est) { if (!old) { if (key !== 'c:es') { p.est = 1; p.via = est; } } else if (!old.est && key !== 'c:es') p.first = first; }
      if (!p.c) p.c = cc || 'es';
      return p;
    };
    if (cc) put('c:' + cc, 'pais', (cn && cn[cc]) || cc.toUpperCase(), null);
    if (prov) put('p:' + prov, 'provincia', prov, null);
    if (town) put('m:' + (prov || '') + ':' + town, 'pueblo', town, prov);
  }
  function place(d, key, kind, name, prov, t, lat, lon) {
    const P = d.places = d.places || {};
    const p = P[key] || (P[key] = { kind, name, prov, first: t.start, n: 0, lat, lon });
    if (p.lastTrip !== t.id) { p.n++; p.lastTrip = t.id; p.last = t.start; }
    if (t.start < p.first) p.first = t.start;
    return p;
  }
  async function runGeo() {
    if (busy || !navigator.onLine) return; busy = true;
    try {
      const d = D(); if (!d) return;
      for (const id of lsGet(PEND, []).slice()) {
        const t = (d.trips || []).find(x => x.id === id);
        if (t && !(d.tripGeo || {})[id]) {
          const g = await geoTrip(t); if (!g) { drop(id); continue; }
          d.tripGeo = d.tripGeo || {}; d.tripGeo[id] = { roads: g.roads, towns: g.towns, provs: g.provs, regions: g.regions, cn: g.cn, at: g.at, start: t.start };
          for (const at of g.at) postOf(d, t, at, g.cn);
          await sitios(d, t, g);
          const ks = Object.keys(d.tripGeo).filter(k => !/^old:/.test(k)); if (ks.length > 600) ks.sort((a, b) => d.tripGeo[a].start - d.tripGeo[b].start).slice(0, ks.length - 600).forEach(k => delete d.tripGeo[k]);
          save();
        }
        drop(id);
      }
      spain(d);
      await oldTrips(d);
      await facts();
      render();
    } catch (e) { console.warn('postales', e); }
    finally { busy = false; }
  }
  // ---------------------------------------------------------------- v57: viajes largos de antes de la app
  // Jesús (11/12/2026): «¿No estaría bien añadir las postales de las provincias y ciudades y sitios por los que he pasado?
  // Y colecciones de países también». Los recorridos son ESTIMADOS (rutas por carretera entre las paradas que contó) y
  // viven solo en el repositorio privado (viajes_antiguos.json), nunca en el código. Se miran una vez, poco a poco
  // (un punto cada ~8 km, uno por segundo), y se puede cerrar la app a medias: sigue donde lo dejó.
  const OLD = 'voyager.oldTrips2';   // v59: nombre nuevo para leer ya las fechas corregidas
  async function oldTrips(d) {
    let f = lsGet(OLD, null);
    if (!f || NOW() - (f.at || 0) > 86400000) {
      try { const j = window.VoyagerPriv && await window.VoyagerPriv.file('viajes_antiguos.json');
        if (j) { f = { at: NOW(), trips: j.missing ? [] : (j.trips || []) }; lsSet(OLD, f); } } catch {}
    }
    for (const o of (f && f.trips) || []) {
      const id = 'old:' + o.id, G = d.tripGeo = d.tripGeo || {};
      // v59: si el recorrido entero cambió (Oporto 2025 salió de Las Navas y durmió en Vagos), se rehace desde cero
      // y se quitan las postales que solo venían del recorrido viejo
      if (G[id] && (G[id].geo || 1) !== (o.geo || 1)) {
        for (const [k, p] of Object.entries(d.places || {})) if (p.est && (p.via === o.name || p.via === G[id].name) && (p.n || 0) <= 1) { delete d.places[k]; d.deleted = [...(d.deleted || []), 'place:' + k].slice(-500); }
        delete G[id]; save();
      }
      const g = G[id] = G[id] || { old: 1, name: o.name, when: o.when, roads: {}, towns: [], provs: [], regions: [], cn: {}, at: [], i: 0, start: o.pts[0][2], geo: o.geo || 1, rev: o.rev || 1 };
      // v59: si las fechas del archivo cambiaron (Jesús las sacó de su calendario), se corrigen las postales ya hechas
      if ((g.rev || 1) !== (o.rev || 1)) { redate(d, o, g); g.rev = o.rev || 1; save(); }
      if (g.done) { if (!(await visits(d, o, g, id))) return; continue; }
      while (g.i < o.pts.length) {
        if (!navigator.onLine) return;
        const p = o.pts[g.i], prev = g.i ? o.pts[g.i - 1] : null;
        try { await geoPt(g, p, prev, true); } catch { return; }
        { const a = g.at[g.at.length - 1]; if ((o.skip || []).includes(a[3])) a[3] = null; }   // ciudades por las que se pasó de largo
        postOf(d, { id, start: p[2] }, g.at[g.at.length - 1], g.cn, o.name);
        g.i++; await sleep(1100);
        if (g.i % 10 === 0) { save(); render(); }
      }
      // En las paradas (las ciudades donde estuvo) se buscan también sus sitios de interés
      for (const [name, lat, lon, t] of o.stops || []) {
        await sitiosEn(d, { id, start: t }, lat, lon, 1200, 3, g, o.name, name);
        await sleep(400);
      }
      await sitios(d, { id, start: g.start }, g, o.name, 6);
      if (!(await visits(d, o, g, id))) return;
      g.done = 1; save(); render();
    }
  }
  // v59: sitios que visitó a pie o en excursión dentro del viaje (Jesús mandó su plan de Lisboa: Sintra, Belém…)
  async function visits(d, o, g, id) {
    const V = o.visits || [];
    while ((g.vi || 0) < V.length) {
      if (!navigator.onLine) return false;
      const [name, lat, lon, t] = V[g.vi || 0];
      try { await geoPt(g, [lat, lon, t], null, true); } catch { return false; }
      postOf(d, { id, start: t }, g.at[g.at.length - 1], g.cn, o.name);
      await sitiosEn(d, { id, start: t }, lat, lon, 400, 2, g, o.name, name);
      g.vi = (g.vi || 0) + 1; save(); render(); await sleep(1100);
    }
    return true;
  }
  // v58: cuánto falta del repaso de los viajes de antes (Jesús 11/12: «sale el apartado países, pero con 0 países»)
  function oldProgress(d) {
    const f = lsGet(OLD, null); if (!f || !f.trips || !f.trips.length) return '';
    let n = 0, i = 0, all = true;
    for (const o of f.trips) { const g = (d.tripGeo || {})['old:' + o.id] || {}; const nv = (o.visits || []).length; n += o.pts.length + nv; i += (g.done ? o.pts.length : Math.min(g.i || 0, o.pts.length)) + Math.min(g.vi || 0, nv); if (!g.done || (g.vi || 0) < nv) all = false; }
    if (all) return '';
    return `<p class="hint">⏳ Repasando los viajes de antes de la app: ${Math.round(i / n * 100)} % (${i} de ${n} puntos). Deja la app abierta y con internet unos minutos; las postales y los países van saliendo solos.</p>`;
  }
  function redate(d, o, g) {
    g.start = o.pts[0][2]; g.when = o.when;
    for (const p of Object.values(d.places || {})) {
      if (!p.est || p.via !== o.name || p.lat == null) continue;
      const b = o.pts.reduce((m, q) => km(q, [p.lat, p.lon]) < km(m, [p.lat, p.lon]) ? q : m, o.pts[0]);
      p.first = b[2]; if (p.last && p.n === 1) p.last = b[2];
    }
  }
  // Las postales que ya había son todas de viajes por España (la app empezó en Ávila): España cuenta desde el primero
  function spain(d) {
    const P = d.places || {}; if (P['c:es']) return;
    const L = Object.values(P).filter(p => p.kind !== 'pais' && !p.est && !p.c);
    if (!L.length) return;
    const first = Math.min(...L.map(p => p.first)), x = L.find(p => p.first === first);
    P['c:es'] = { kind: 'pais', name: 'España', c: 'es', first, n: 1, lat: x.lat, lon: x.lon, last: first };
  }
  const drop = id => lsSet(PEND, lsGet(PEND, []).filter(x => x !== id));
  window.addEventListener('voyager-trip-end', () => {
    const d = D(), t = d && d.trips && d.trips[0];
    if (t && !(d.tripGeo || {})[t.id] && NOW() - t.start < 6 * 3600000) { lsSet(PEND, [...new Set([...lsGet(PEND, []), t.id])].slice(-20)); setTimeout(runGeo, 3000); }
  });
  window.addEventListener('online', () => setTimeout(runGeo, 5000));
  // Los viajes de antes de esta versión que todavía tienen su recorrido guardado (los 30 últimos) también cuentan
  setTimeout(() => {
    const d = D(); if (!d) return;
    const miss = (d.trips || []).filter(t => !(d.tripGeo || {})[t.id] && t.pts && t.pts.length > 1).map(t => t.id);
    if (miss.length) lsSet(PEND, [...new Set([...lsGet(PEND, []), ...miss])]);
    runGeo();
  }, 15000);

  // ---------------------------------------------------------------- Datos curiosos (Wikipedia en español)
  const WIKI = 'https://es.wikipedia.org/w/api.php?format=json&origin=*&';
  const wq = async q => { const r = await fetch(WIKI + q); if (!r.ok) throw new Error('wiki ' + r.status); return r.json(); };
  const pagesOf = j => Object.values((j.query && j.query.pages) || {});
  const PROPS = 'prop=extracts|pageimages&exintro=1&explaintext=1&exsentences=6&exlimit=max&piprop=thumbnail&pithumbsize=480';
  function fact(text, name) {
    const S = String(text || '').replace(/\s*\([^)]*\)/g, '').replace(/([.!?])\s+(?=[A-ZÁÉÍÓÚÑ0-9«])/g, '$1\n').split('\n').map(x => x.trim()).filter(x => x.length > 25);
    if (!S.length) return null;
    const good = /conocid|famos|célebre|destaca|siglo|habitantes|altitud|metros|fundad|declarad|patrimonio|roman|medieval|leyenda|antigu|nace|nació|río|sierra|embalse|castillo|muralla|iglesia|puente|vetón|verraco/i;
    const pick = S.slice(1).find(x => good.test(x) && x.length < 260) || S[0];
    return pick.length > 260 ? pick.slice(0, 250).replace(/\s\S*$/, '') + '…' : pick;
  }
  async function wikiFor(p) {
    if (p.kind === 'pais') {
      const j = await wq(`action=query&redirects=1&titles=${encodeURIComponent(p.name)}&${PROPS}`);
      return pagesOf(j).find(x => x.extract);
    }
    if (p.kind === 'provincia') {
      // España: «Provincia de …»; Portugal: «Distrito de …»; Francia: departamentos con su nombre
      const T = p.c === 'pt' ? ['Distrito de ' + p.name] : p.c === 'fr' ? [p.name + ' (departamento)', p.name] : ['Provincia de ' + p.name];
      for (const title of T) {
        const j = await wq(`action=query&redirects=1&titles=${encodeURIComponent(title)}&${PROPS}`);
        const w = pagesOf(j).find(x => x.extract); if (w) return w;
      }
      return null;
    }
    // Pueblos: la página con ese nombre más cerca de donde pasaste (para no confundir pueblos que se llaman igual)
    const j = await wq(`action=query&generator=geosearch&ggscoord=${p.lat}|${p.lon}&ggsradius=10000&ggslimit=50&${PROPS}`);
    const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const n = norm(p.name);
    return pagesOf(j).find(x => norm(x.title) === n || norm(x.title).startsWith(n + ' (') || norm(x.title).startsWith(n + ',')) || null;
  }
  async function facts() {
    const d = D(); if (!d || !d.places) return;
    for (const p of Object.values(d.places)) {
      if (p.fact !== undefined || (p.tries || 0) >= 3) continue;
      try {
        const w = await wikiFor(p);
        p.fact = w ? fact(w.extract, p.name) : null; p.wiki = w ? w.title : null; p.img = w && w.thumbnail ? w.thumbnail.source : null;
      } catch { p.tries = (p.tries || 0) + 1; }
      save(); await sleep(400);
    }
  }
  // Sitios de interés: páginas de Wikipedia con foto a menos de 300 m del camino (castillos, ermitas, puentes, miradores…)
  const SITE = /iglesia|ermita|castillo|muralla|puente|monasterio|convento|palacio|torre|museo|catedral|bas[ií]lica|mirador|embalse|pantano|parque natural|sierra|puerto de|monumento|yacimiento|santuario|dehesa|pico|laguna|cerro|valle|acueducto|calzada|verraco|castro|fortaleza|atalaya|humilladero|cuatro postes|rollo|picota|molino|ruinas/i;
  async function sitios(d, t, g, est, max = 3) {
    let got = 0;
    const S = g.at.filter((_, i) => i % Math.max(1, Math.ceil(g.at.length / 8)) === 0);
    for (const [lat, lon, , , prov, cc] of S) {
      if (got >= max) break;
      got += await sitiosEn(d, t, lat, lon, 300, max - got, g, est, null, prov, cc);
      await sleep(400);
    }
  }
  async function sitiosEn(d, t, lat, lon, radius, max, g, est, near, prov, cc) {
    const towns = new Set(g.towns.map(x => x.toLowerCase())); let got = 0;
    if (near) { const b = g.at.slice().sort((p, q) => km(p, [lat, lon]) - km(q, [lat, lon]))[0]; if (b) { prov = b[4]; cc = b[5]; } }
    try {
      const j = await wq(`action=query&generator=geosearch&ggscoord=${lat}|${lon}&ggsradius=${radius}&ggslimit=${near ? 30 : 8}&${PROPS}`);
      for (const w of pagesOf(j)) {
        if (got >= max) break;
        if (!w.thumbnail || towns.has(w.title.toLowerCase()) || !SITE.test(w.title + ' ' + (w.extract || '').slice(0, 200))) continue;
        if (/^(calle|avenida|plaza|paseo|colegio|instituto|ies |estaci[oó]n de autobuses|rua )/i.test(w.title)) continue;
        const key = 's:' + w.title, isNew = !(d.places || {})[key], was = !isNew && d.places[key].first;
        const p = place(d, key, 'sitio', w.title, prov, t, lat, lon);
        if (est && !isNew && !p.est) p.first = was;
        if (isNew) { p.fact = fact(w.extract, w.title); p.wiki = w.title; p.img = w.thumbnail.source; p.c = cc || 'es'; if (est) { p.est = 1; p.via = est; } got++; }
      }
    } catch {}
    return got;
  }

  // ---------------------------------------------------------------- Pintar la colección
  let albumOpen = null, postFilter = 'todas', postMax = 60;
  const FLAG = { es: '🇪🇸', pt: '🇵🇹', fr: '🇫🇷', ad: '🇦🇩', it: '🇮🇹', de: '🇩🇪', gb: '🇬🇧', ma: '🇲🇦' };
  const PROVN = { pt: 'Distrito', fr: 'Departamento' };
  function kindName(p) {
    if (p.kind === 'pais') return 'País';
    if (p.kind === 'provincia') return PROVN[p.c] || 'Provincia';
    if (p.kind === 'sitio') return 'Sitio de interés';
    return p.est ? 'Ciudad' : 'Pueblo';
  }
  function renderAlbum(d) {
    const box = $('#colAlbum'); if (!box) return;
    const A = d.album || [], by = {};
    A.forEach(x => (by[x.k] = by[x.k] || []).push(x));
    const ks = Object.keys(KINDS).sort((a, b) => KINDS[a].r - KINDS[b].r);
    const got = ks.filter(k => by[k]).length;
    let html = `<p class="hint" style="margin-top:0">${got} de ${ks.length} pegatinas · ${A.length} ${A.length === 1 ? 'avistamiento' : 'avistamientos'}. La cámara las pega sola cuando conduces con ella encendida.</p>
      <div class="alb-grid">${ks.map(k => { const K = KINDS[k], L = by[k];
        return `<button class="alb-st r${K.r}${L ? '' : ' locked'}${albumOpen === k ? ' sel' : ''}" data-alb="${k}"><span class="alb-e">${L ? K.e : '?'}</span>
          <b>${L ? esc(K.n) : '???'}</b><span class="alb-r">${RAR[K.r]}</span>${L ? `<span class="alb-n">×${L.length}</span>` : ''}${L && L.some(x => !x.chk) ? '<span class="alb-pend" title="Por comprobar">⏳</span>' : ''}</button>`; }).join('')}</div>`;
    if (albumOpen && by[albumOpen]) {
      const K = KINDS[albumOpen], L = by[albumOpen].slice().reverse(), pend = L.filter(x => !x.chk).length;
      // v56: cada avistamiento con su foto para comprobarlo: «Sí era» o «No era, quitar»
      html += `<div class="alb-open" id="albOpen"><div class="alb-head"><span class="alb-e">${K.e}</span><div><b>${esc(K.n)}</b> · <span class="alb-r r${K.r}">${RAR[K.r]}</span><div class="hint" style="margin:2px 0 0">«${esc(K.dice)}»</div></div></div>
        <p class="hint" style="margin:4px 0 8px">Toca la foto para verla en grande. El recuadro amarillo es lo que la cámara creyó que era ${esc(K.n.toLowerCase())}.${pend ? ` <b>${pend} por comprobar.</b>` : ''}</p>
        ${pend > 1 ? `<div class="row" style="margin-bottom:6px"><button class="link" data-albdelall="${albumOpen}">Quitar las ${pend} sin comprobar (no he visto ninguna)</button></div>` : ''}
        ${L.map(x => { const miss = `${K.e}<small>La foto está en el ${esc(x.dev || 'aparato que llevaba la cámara')}: ábrela allí para comprobarla.</small>`;
          return `<div class="alb-it${x.chk ? ' ok' : ''}">${x.foto ? `<img data-foto="${x.id}" data-albview="${x.id}" data-miss="${esc(miss)}" alt="Foto del avistamiento">` : `<div class="alb-nofoto">${K.e}<small>sin foto: no se puede comprobar</small></div>`}
          <div><b>${fwhen(x.t)}</b><div class="tiny">${x.sc} % seguro${x.n ? ` · visto ${x.n} veces seguidas` : ''}${(d.tripGeo || {})['t' + x.trip] ? ' · ' + esc(near(d, x)) : ''}</div>
          <div class="tiny alb-chk">${x.chk ? '✓ Comprobada por ti' : '⏳ Sin comprobar'}</div>
          <div class="row">${x.chk ? '' : `<button class="button" data-albok="${x.id}">✓ Sí era</button>`}<button class="button alb-no" data-albdel="${x.id}">✗ No era, quitar</button>
          <a class="button" href="video.html?at=${x.t}">🎬 Dashcam</a>${x.lat != null ? `<a class="button" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${x.lat}&mlon=${x.lon}#map=17/${x.lat}/${x.lon}">🗺 Dónde</a>` : ''}</div></div></div>`; }).join('')}</div>`;
    } else if (albumOpen) html += `<p class="hint">Todavía no has visto ${esc(KINDS[albumOpen].n.toLowerCase())}. ${RAR[KINDS[albumOpen].r]}: ${esc(KINDS[albumOpen].dice)}</p>`;
    box.innerHTML = html;
    if (window.VoyagerFotos) window.VoyagerFotos.fill(box);
  }
  // v56: ver la foto en grande; si hay varias imágenes seguidas, se pasan solas como un vídeo muy corto
  async function viewFoto(id) {
    const d = D(), x = (d.album || []).find(y => y.id === id), K = x && KINDS[x.k];
    const imgs = window.VoyagerFotos && await window.VoyagerFotos.seq(id); if (!imgs || !imgs.length) return;
    let ov = $('#albView'); if (ov) ov.remove();
    ov = document.createElement('div'); ov.id = 'albView'; ov.className = 'alb-view';
    ov.innerHTML = `<div class="alb-view-in"><img alt="Foto del avistamiento"><div class="alb-view-txt">${K ? K.e + ' ¿Es ' + esc(K.n.toLowerCase()) + '? · ' : ''}${x ? fwhen(x.t) : ''}${imgs.length > 1 ? ` · ${imgs.length} imágenes seguidas` : ''}</div>
      <div class="row">${x && !x.chk ? `<button class="button" data-albok="${id}">✓ Sí era</button>` : ''}<button class="button alb-no" data-albdel="${id}">✗ No era, quitar</button><button class="button" data-albclose>Cerrar</button></div></div>`;
    document.body.appendChild(ov);
    const im = ov.querySelector('img'); let i = 0; im.src = imgs[0];
    if (imgs.length > 1) ov._t = setInterval(() => { if (!ov.isConnected) return clearInterval(ov._t); i = (i + 1) % imgs.length; im.src = imgs[i]; }, 600);
  }
  const closeView = () => { const ov = $('#albView'); if (ov) { clearInterval(ov._t); ov.remove(); } };
  function albDel(d, ids) {
    const g = new Set(ids); if (!g.size) return;
    (d.album || []).filter(x => g.has(x.id)).forEach(x => fix(d, x.k, false));
    d.album = (d.album || []).filter(x => !g.has(x.id));
    d.deleted = [...(d.deleted || []), ...g].slice(-500); save();
    if (window.VoyagerFotos) g.forEach(id => window.VoyagerFotos.del(id));
  }
  function near(d, x) {
    const g = d.tripGeo['t' + x.trip]; if (!g || !g.at || !g.at.length || x.lat == null) return '';
    const b = g.at.slice().sort((p, q) => km(p, [x.lat, x.lon]) - km(q, [x.lat, x.lon]))[0];
    return [b[3], b[2]].filter(Boolean).join(', ');
  }
  function renderPost(d) {
    const box = $('#colPost'); if (!box) return;
    spain(d);
    const P = Object.values(d.places || {}), n = k => P.filter(p => p.kind === k).length;
    const F = { todas: 'Todas', pais: `Países (${n('pais')})`, provincia: `Provincias (${n('provincia')})`, pueblo: `Pueblos y ciudades (${n('pueblo')})`, sitio: `Sitios (${n('sitio')})`,
      ...(P.some(p => p.est) ? { est: `Viajes de antes (${P.filter(p => p.est).length})` } : {}) };
    // Países: primero los de verdad, como una colección de sellos (los que faltan de los vecinos, en gris)
    const C = P.filter(p => p.kind === 'pais').sort((a, b) => a.first - b.first);
    const miss = ['es', 'pt', 'fr', 'ad'].filter(c => !C.some(p => p.c === c));
    const NAMES = { es: 'España', pt: 'Portugal', fr: 'Francia', ad: 'Andorra' };
    const paises = C.length ? `<div class="pais-row">${C.map(p => `<div class="pais"><span class="pais-f">${FLAG[p.c] || '🏳'}</span><b>${esc(p.name)}</b><span class="tiny">${p.est ? '≈ ' : ''}${new Date(p.first).toLocaleDateString('es-ES', { month: 'short', year: 'numeric' })}</span></div>`).join('')}
      ${miss.map(c => `<div class="pais locked"><span class="pais-f">${FLAG[c]}</span><b>${NAMES[c]}</b><span class="tiny">Por descubrir</span></div>`).join('')}</div>` : '';
    const L = P.filter(p => postFilter === 'todas' || (postFilter === 'est' ? p.est : p.kind === postFilter)).sort((a, b) => b.first - a.first);
    box.innerHTML = `<div class="deseg post-f">${Object.entries(F).map(([k, l]) => `<button data-pf="${k}" class="${postFilter === k ? 'a' : ''}">${l}</button>`).join('')}</div>`
      + oldProgress(d)
      + (postFilter === 'todas' || postFilter === 'pais' ? paises : '')
      + (postFilter === 'est' ? `<p class="hint">Postales de los viajes largos de antes de la app. El recorrido y las fechas son aproximados (≈).</p>` : '')
      + (L.length ? `<div class="post-grid">${L.slice(0, postMax).map(p => `<div class="postal ${p.kind}${p.est ? ' est' : ''}">
          ${p.img ? `<div class="post-img" style="background-image:url('${esc(p.img)}')"></div>` : `<div class="post-img none">${p.kind === 'pais' ? FLAG[p.c] || '🏳' : p.kind === 'provincia' ? '🗺' : p.kind === 'sitio' ? '🏰' : '🏘'}</div>`}
          <div class="post-stamp"><span>${p.est ? '≈ ' + new Date(p.first).toLocaleDateString('es-ES', { month: 'short' }) : new Date(p.first).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</span><small>${new Date(p.first).getFullYear()}</small></div>
          <div class="post-body"><span class="post-kind">${FLAG[p.c] && p.c !== 'es' ? FLAG[p.c] + ' ' : ''}${kindName(p)}${p.prov && p.kind !== 'provincia' && p.kind !== 'pais' ? ' · ' + esc(p.prov) : ''}</span>
          <b>${esc(p.name)}</b>${p.est && p.via ? `<span class="post-via">Viaje de antes de la app · ${esc(p.via)}</span>` : ''}
          <p>${p.fact ? esc(p.fact) : p.fact === undefined ? '<i>Buscando un dato curioso…</i>' : '<i>Sin dato curioso por ahora.</i>'}</p>
          <span class="tiny">${p.n === 1 ? 'Una visita' : p.n + ' visitas'}${p.wiki ? ` · <a target="_blank" rel="noopener" href="https://es.wikipedia.org/wiki/${encodeURIComponent(p.wiki)}">Wikipedia</a>` : ''}</span></div></div>`).join('')}</div>`
        + (L.length > postMax ? `<button class="link" data-pmore>Ver más (quedan ${L.length - postMax})</button>` : '')
        : `<p class="hint">${P.length ? 'Ninguna de este tipo todavía.' : 'Al terminar cada recorrido se mira por qué pueblos y provincias has pasado y te llega su postal con un dato curioso (necesita internet un momento).'}</p>`);
  }

  // Premios: hitos con nombre propio, sin niveles ni rachas ni récords
  function awards(d) {
    const diary = d.diary || [], P = Object.values(d.places || {}), A = d.album || [];
    const cells = new Set(); diary.forEach(e => (e.cells || []).forEach(c => cells.add(c)));
    const has = k => A.some(x => x.k === k), kmAll = diary.reduce((s, e) => s + (e.km || 0), 0);
    const roads = new Set(); Object.values(d.tripGeo || {}).forEach(g => Object.keys(g.roads || {}).forEach(r => { if (INTER.test(r)) roads.add(r); }));
    const notes = (d.trips || []).map(t => ({ t, s: window.VoyagerTripCam && window.VoyagerTripCam.score(t) })).filter(x => x.s);
    const fine = notes.filter(x => x.s.s >= 9 && x.t.km >= 10).length + (d.car && d.car.fineTrips || 0);
    const fotos = (window.VoyagerFotos && fotosCache) || [];
    const night = diary.some(e => { const h = new Date(e.start).getHours(); return h >= 22 || h < 6; });
    const W = [
      ['🧭', 'Primeros pasos', 'Recorre 50 zonas de 1 km distintas', cells.size >= 50],
      ['🗺', 'Conoces la comarca', 'Recorre 200 zonas distintas', cells.size >= 200],
      ['🌍', 'Trotamundos', 'Recorre 500 zonas distintas', cells.size >= 500],
      ['📮', 'Primera postal', 'Consigue tu primera postal', P.length > 0],
      ['🏘', 'De pueblo en pueblo', 'Pasa por 10 pueblos distintos', P.filter(p => p.kind === 'pueblo').length >= 10],
      ['🏛', 'Tres provincias', 'Pisa 3 provincias distintas', P.filter(p => p.kind === 'provincia').length >= 3],
      ['🌍', 'Pasaporte', 'Pisa otro país con la Voyager', P.filter(p => p.kind === 'pais').length >= 2],
      ['🛂', 'Tres banderas', 'Pisa 3 países con la Voyager', P.filter(p => p.kind === 'pais').length >= 3],
      ['🏰', 'Turista de carretera', 'Pasa junto a 5 sitios de interés', P.filter(p => p.kind === 'sitio').length >= 5],
      ['🛣', 'Libro de ruta', 'Recorre 5 carreteras distintas fuera de la ciudad', roads.size >= 5],
      ['📸', 'Ojo de halcón', 'Pega tu primera pegatina en el álbum', A.length > 0],
      ['🐄', 'Ganadero', 'Ve vacas, ovejas y caballos', has('cow') && has('sheep') && has('horse')],
      ['💎', 'Avistamiento raro', 'Consigue una pegatina rara', A.some(x => KINDS[x.k] && KINDS[x.k].r >= 2)],
      ['🦄', 'Leyenda del arcén', 'Consigue una pegatina legendaria', A.some(x => KINDS[x.k] && KINDS[x.k].r >= 3)],
      ['🎯', 'Pie de seda', 'Un viaje de 10 km o más con nota de 9 o más', fine >= 1],
      ['🏅', 'Conductor fino', '5 viajes de 10 km o más con nota de 9 o más', fine >= 5],
      ['🌅', 'Al caer el sol', 'Guarda una foto de un atardecer', fotos.some(f => f.kind === 'atardecer')],
      ['🌄', 'Paisajista', 'Guarda 10 fotos de paisajes', fotos.filter(f => f.kind === 'paisaje').length >= 10],
      ['🌙', 'Ruta nocturna', 'Conduce entre las 10 de la noche y las 6 de la mañana', night],
      ['🚐', 'Mil kilómetros', 'Recorre 1.000 km con la app', kmAll >= 1000],
    ];
    // Se apunta el día en que se consigue cada uno
    const got = d.awards = d.awards || {}; let ch = false;
    W.forEach(([, n, , ok]) => { if (ok && !got[n]) { got[n] = NOW(); ch = true; } });
    if (ch) save();
    return W.map(([e, n, how, ok]) => ({ e, n, how, ok: ok || !!got[n], t: got[n] }));
  }
  function renderAwards(d) {
    const box = $('#colAwards'); if (!box) return;
    // los viajes finos se cuentan al terminar cada viaje (los recorridos completos solo se guardan 30)
    const W = awards(d), n = W.filter(w => w.ok).length;
    box.innerHTML = `<p class="hint" style="margin-top:0">${n} de ${W.length} conseguidos.</p><div class="aw-grid">${W.map(w =>
      `<div class="aw${w.ok ? '' : ' locked'}"><span class="aw-e">${w.e}</span><b>${esc(w.n)}</b><span class="tiny">${w.ok && w.t ? fday(w.t) : esc(w.how)}</span></div>`).join('')}</div>`;
  }
  window.addEventListener('voyager-trip-end', () => {
    const d = D(), t = d && d.trips && d.trips[0], s = t && window.VoyagerTripCam && window.VoyagerTripCam.score(t);
    if (s && s.s >= 9 && t.km >= 10 && !(d.car.fineIds || []).includes(t.id)) {
      // Se guarda aparte porque los recorridos completos solo se quedan los 30 últimos
      d.car.fineIds = [...(d.car.fineIds || []), t.id].slice(-50);
      d.car.fineTrips = (d.car.fineIds || []).filter(id => !(d.trips || []).some(x => x.id === id)).length; save();
    }
    setTimeout(render, 800);
  });

  // Ficha de la Voyager
  function renderCard(d) {
    const box = $('#colCard'); if (!box) return;
    const diary = d.diary || [], P = Object.values(d.places || {}), kmApp = diary.reduce((s, e) => s + (e.km || 0), 0);
    const tr = (d.trips || []).filter(t => t.fuelL && t.km > 2), L = tr.reduce((s, t) => s + t.fuelL, 0), K = tr.reduce((s, t) => s + t.km, 0);
    const notes = (d.trips || []).map(t => window.VoyagerTripCam && window.VoyagerTripCam.score(t)).filter(Boolean);
    const odo = window.VoyagerDB.km && window.VoyagerDB.km();
    const since = diary.length ? Math.min(...diary.map(e => e.start)) : null;
    const row = (l, v) => v == null || v === '' ? '' : `<div class="fc-row"><span>${l}</span><b>${v}</b></div>`;
    box.innerHTML = `<div class="ficha"><div class="fc-top"><div><span class="fc-kind">Ficha del vehículo</span><b>Chrysler Grand Voyager</b><span>2002 · 2.5 CRD diésel · manual</span></div><img src="icon.svg" alt=""></div>
      ${row('Kilómetros (cuentakilómetros)', odo ? Math.round(odo).toLocaleString('es-ES') + ' km' : null)}
      ${row('Con la app desde', since ? fday(since) : null)}
      ${row('Kilómetros con la app', kmApp ? Math.round(kmApp).toLocaleString('es-ES') + ' km' : null)}
      ${row('Viajes', diary.length || null)}
      ${row('Consumo medio', K > 20 ? f1(L / K * 100) + ' L/100' : null)}
      ${row('Nota media (últimos viajes)', notes.length ? f1(notes.reduce((s, x) => s + x.s, 0) / notes.length) : null)}
      ${row('Países', P.some(p => p.kind === 'pais') ? P.filter(p => p.kind === 'pais').map(p => (FLAG[p.c] || '') + ' ' + esc(p.name)).join(' · ') : null)}
      ${row('Provincias · pueblos · sitios', P.length ? `${P.filter(p => p.kind === 'provincia').length} · ${P.filter(p => p.kind === 'pueblo').length} · ${P.filter(p => p.kind === 'sitio').length}` : null)}
      ${row('Pegatinas del álbum', (d.album || []).length ? new Set(d.album.map(x => x.k)).size + ' de ' + Object.keys(KINDS).length : null)}
      ${row('ITV hasta', d.car && d.car.itvDue ? fday(new Date(d.car.itvDue + 'T12:00').getTime()) : null)}</div>`;
  }

  // Más cosas en el resumen del mes
  function renderMonth(d) {
    const box = $('#colMonthMore'); if (!box) return;
    const now = new Date(), m0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const A = (d.album || []).filter(x => x.t >= m0), P = Object.values(d.places || {}).filter(p => p.first >= m0);
    const aw = Object.entries(d.awards || {}).filter(([, t]) => t >= m0).map(([n]) => n);
    const notes = (d.trips || []).filter(t => t.start >= m0).map(t => window.VoyagerTripCam && window.VoyagerTripCam.score(t)).filter(Boolean);
    const P2 = [];
    if (notes.length) P2.push(`nota media <b>${f1(notes.reduce((s, x) => s + x.s, 0) / notes.length)}</b>`);
    if (P.length) P2.push(`<b>${P.length}</b> ${P.length === 1 ? 'postal nueva' : 'postales nuevas'} (${P.slice(0, 4).map(p => esc(p.name)).join(', ')}${P.length > 4 ? '…' : ''})`);
    if (A.length) P2.push(`<b>${A.length}</b> en el álbum (${[...new Set(A.map(x => KINDS[x.k] ? KINDS[x.k].e : ''))].join(' ')})`);
    if (aw.length) P2.push(`premios: ${aw.map(esc).join(', ')}`);
    const best = (fotosCache || []).filter(f => f.t >= m0 && f.kind !== 'curio').sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || (b.kind === 'atardecer') - (a.kind === 'atardecer'))[0];
    box.innerHTML = (P2.length ? `<p class="hint">Este mes: ${P2.join(' · ')}.</p>` : '')
      + (best ? `<div class="month-foto"><img data-foto="${best.id}" alt=""><span class="tiny">${best.kind === 'atardecer' ? '🌅' : '🌄'} La foto del mes · ${fday(best.t)}</span></div>` : '');
    if (window.VoyagerFotos) window.VoyagerFotos.fill(box);
  }

  // Mapa de avistamientos: pegatinas, postales y fotos de paisajes donde las conseguiste
  let map = null, layer = null, mapVis = false;
  function renderMap(d) {
    const el = $('#colMap'); if (!el || !window.L || !mapVis || !el.offsetWidth) return;
    if (!map) { map = L.map(el, { zoomControl: true }); L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map); }
    if (layer) layer.remove();
    const pts = [], icon = (e, cls = '') => L.divIcon({ className: 'col-pin ' + cls, html: e, iconSize: [30, 30], iconAnchor: [15, 15] });
    const Ls = [];
    (d.album || []).filter(x => x.lat != null).forEach(x => { const K = KINDS[x.k]; if (!K) return; pts.push([x.lat, x.lon]);
      Ls.push(L.marker([x.lat, x.lon], { icon: icon(K.e, 'r' + K.r) }).bindPopup(`<b>${esc(K.n)}</b><br>${fwhen(x.t)}<br><a href="video.html?at=${x.t}">🎬 Dashcam</a>`)); });
    Object.values(d.places || {}).filter(p => p.kind !== 'provincia' && p.kind !== 'pais' && p.lat != null).forEach(p => { pts.push([p.lat, p.lon]);
      Ls.push(L.marker([p.lat, p.lon], { icon: icon(p.kind === 'sitio' ? '🏰' : '📮', 'post') }).bindPopup(`<b>${esc(p.name)}</b><br>${p.fact ? esc(p.fact) : ''}`)); });
    (fotosCache || []).filter(f => f.kind !== 'curio' && f.lat != null).forEach(f => { pts.push([f.lat, f.lon]);
      Ls.push(L.marker([f.lat, f.lon], { icon: icon(f.kind === 'atardecer' ? '🌅' : '🌄', 'foto') }).bindPopup(`<img data-foto="${f.id}" style="width:200px;border-radius:8px" alt=""><br>${fwhen(f.t)}`)
        .on('popupopen', e => window.VoyagerFotos.fill(e.popup.getElement()))); });
    layer = L.layerGroup(Ls).addTo(map);
    $('#colMapInfo').textContent = Ls.length ? '' : 'Aún no hay nada en el mapa. Se llena con lo que veas y los sitios por los que pases.';
    setTimeout(() => { map.invalidateSize(); if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [24, 24], maxZoom: 14 }); else map.setView([40.656, -4.7], 10); }, 60);
  }

  // v61: Colección plegada. Cada apartado es una línea con su resumen; al tocarla se abre (y se cierran los demás)
  const sum = (k, t, mini) => { const e = $('#sum-' + k); if (e) e.textContent = t; const m = $('#mini-' + k); if (m && mini != null) m.innerHTML = mini; };
  function summaries(d) {
    const A = d.album || [], ks = Object.keys(KINDS), got = new Set(A.map(x => x.k).filter(k => KINDS[k])), pend = A.filter(x => !x.chk).length;
    const lastK = []; A.slice().sort((a, b) => b.t - a.t).forEach(x => { if (KINDS[x.k] && !lastK.includes(x.k) && lastK.length < 3) lastK.push(x.k); });
    sum('album', A.length ? `${got.size} de ${ks.length} pegatinas${pend ? ` · ${pend} por comprobar` : ''}` : 'Aún sin pegatinas', lastK.map(k => KINDS[k].e).join(''));
    const P = Object.values(d.places || {}), C = P.filter(p => p.kind === 'pais').sort((a, b) => a.first - b.first);
    const last = P.filter(p => p.img).sort((a, b) => b.first - a.first)[0];
    sum('post', P.length ? `${P.length} postales · ${C.length} ${C.length === 1 ? 'país' : 'países'} ${C.map(p => FLAG[p.c] || '').join('')}` : 'Aún sin postales',
      last ? `<span class="fold-img" style="background-image:url('${esc(last.img)}')"></span>` : '');
    const nMap = A.filter(x => x.lat != null).length + P.filter(p => p.kind !== 'provincia' && p.kind !== 'pais' && p.lat != null).length + (fotosCache || []).filter(f => f.kind !== 'curio' && f.lat != null).length;
    sum('mapa', nMap ? `${nMap} ${nMap === 1 ? 'sitio marcado' : 'sitios marcados'}` : 'Aún vacío');
    const W = awards(d), ok = W.filter(w => w.ok);
    sum('premios', `${ok.length} de ${W.length} conseguidos`, ok.slice().sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 3).map(w => w.e).join(''));
    const odo = window.VoyagerDB.km && window.VoyagerDB.km();
    sum('ficha', odo ? `${Math.round(odo).toLocaleString('es-ES')} km en el cuentakilómetros` : '2002 · 2.5 CRD diésel · manual');
  }
  document.addEventListener('toggle', e => {
    const f = e.target; if (!f.classList || !f.classList.contains('fold') || !f.open) return;
    document.querySelectorAll('details.fold[open]').forEach(o => { if (o !== f) o.open = false; });
    if (f.dataset.fold === 'mapa') { mapVis = true; renderMap(D()); }
    setTimeout(() => { const r = f.getBoundingClientRect(); if (r.top < 60 || r.top > innerHeight * .4) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30);
  }, true);

  let fotosCache = null;
  async function render() {
    const d = D(); if (!d || !$('#colAlbum')) return;
    fotosCache = window.VoyagerFotos ? await window.VoyagerFotos.list() : [];
    renderMonth(d); renderCard(d); renderAlbum(d); renderPost(d); renderAwards(d); renderMap(d); summaries(d);
  }
  document.addEventListener('click', e => {
    const cl = sel => e.target.closest && e.target.closest(sel);
    const a = cl('[data-alb]'); if (a) {
      albumOpen = albumOpen === a.dataset.alb ? null : a.dataset.alb; renderAlbum(D());
      // v56: lo abierto sale debajo de todas las pegatinas; se baja hasta ello para que se vean las fotos
      const o = $('#albOpen'); if (o && o.scrollIntoView) o.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const pf = cl('[data-pf]'); if (pf) { postFilter = pf.dataset.pf; postMax = 60; renderPost(D()); return; }
    if (cl('[data-pmore]')) { postMax += 60; renderPost(D()); return; }
    if (cl('[data-albclose]') || e.target.id === 'albView') { closeView(); return; }
    const v = cl('[data-albview]'); if (v && v.tagName === 'IMG') { viewFoto(v.dataset.albview); return; }
    const ok = cl('[data-albok]'); if (ok) {
      const d = D(), x = (d.album || []).find(y => y.id === ok.dataset.albok);
      if (x && !x.chk) { x.chk = 1; fix(d, x.k, true); save(); }
      closeView(); render(); return;
    }
    const del = cl('[data-albdel]');
    if (del && confirm('¿Quitar este avistamiento del álbum? La cámara será más exigente con esto a partir de ahora.')) {
      albDel(D(), [del.dataset.albdel]); closeView(); render(); return;
    }
    const all = cl('[data-albdelall]');
    if (all) { const d = D(), k = all.dataset.albdelall, L = (d.album || []).filter(x => x.k === k && !x.chk);
      if (L.length && confirm(`¿Quitar las ${L.length} pegatinas de ${KINDS[k].n.toLowerCase()} sin comprobar?`)) { albDel(d, L.map(x => x.id)); render(); } }
  });
  window.addEventListener('voyager-tab', e => { if (e.detail === 'coleccion') render(); });
  window.addEventListener('voyager-fotos', () => { fotosCache = null; });
  if ('IntersectionObserver' in window) setTimeout(() => { const el = $('#colMap'); if (el) new IntersectionObserver(es => { if (es.some(x => x.isIntersecting) && !mapVis) { mapVis = true; renderMap(D()); } }).observe(el); }, 0);
  else mapVis = true;
  setTimeout(render, 500);

  window.VoyagerCol = { KINDS, RAR, render, runGeo, INTER, km };
})();
