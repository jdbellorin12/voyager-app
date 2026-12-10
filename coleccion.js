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
  const seen = {}, lastSave = {};
  function tip(txt) {
    const el = $('#dCamTip'); if (!el) return;
    el.textContent = txt; el.hidden = false; clearTimeout(tip.to); tip.to = setTimeout(() => { el.hidden = true; }, 7000);
  }
  window.addEventListener('voyager-cam', async e => {
    const s = e.detail, A = window.VoyagerApp, tr = A && A.trip(); if (!s || !s.curio || !tr) return;
    const d = D(); if (!d) return;
    for (const c of s.curio) {
      const K = KINDS[c.c]; if (!K) continue;
      // Tiene que verse en 2 imágenes en 3 s (para no guardar fallos sueltos) y una vez cada 90 s como mucho
      const h = seen[c.c] = (seen[c.c] || []).filter(t => NOW() - t < 3000); h.push(NOW());
      if (h.length < 2 || NOW() - (lastSave[c.c] || 0) < 90000) continue;
      const album = d.album = d.album || [];
      if (album.filter(x => x.trip === tr.start).length >= 30) return;
      lastSave[c.c] = NOW();
      const g = A.gps(), first = !album.some(x => x.k === c.c);
      const it = { id: 'a' + NOW(), k: c.c, t: NOW(), trip: tr.start, sc: Math.round(c.sc * 100), lat: g ? +g.lat.toFixed(5) : null, lon: g ? +g.lon.toFixed(5) : null };
      const img = window.VoyagerCam && window.VoyagerCam.snap(c.bb, 320);
      if (img && window.VoyagerFotos && await window.VoyagerFotos.add({ id: it.id, kind: 'curio', k: c.c, t: it.t, trip: tr.start, lat: it.lat, lon: it.lon, img })) it.foto = 1;
      album.push(it); if (album.length > 800) album.splice(0, album.length - 800);
      (tr.marks = tr.marks || []).push({ t: it.t, k: 'album', what: K.n });
      save();
      tip(`${K.e} ${first ? '¡Nueva en el álbum!' : 'Al álbum'}: ${K.n.toLowerCase()} (${RAR[K.r].toLowerCase()})`);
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
    if (nd.ref && /^[A-Z]/.test(nd.ref)) return nd.ref.split(';')[0].trim();
    return a.road || null;
  }
  async function geoTrip(t) {
    const pts = (t.pts || []).filter(p => p[0] != null && p[1] != null); if (pts.length < 2) return null;
    const total = pts.reduce((s, p, i) => i ? s + km(pts[i - 1], p) : 0, 0);
    const step = Math.max(1.2, total / 24), S = [pts[0]]; let acc = 0;
    for (let i = 1; i < pts.length; i++) { acc += km(pts[i - 1], pts[i]); if (acc >= step) { S.push(pts[i]); acc = 0; } }
    if (S[S.length - 1] !== pts[pts.length - 1]) S.push(pts[pts.length - 1]);
    const out = { roads: {}, towns: [], provs: [], regions: [], at: [] };
    let prev = null;
    for (const p of S) {
      let r; try { r = await nomi(p[0], p[1], 17); } catch (e) { if (!out.at.length) throw e; break; }
      await sleep(1100);
      const a = r.address || {}, road = roadOf(r);
      const town = a.village || a.town || a.city || a.hamlet || a.municipality || null;
      const prov = a.province || a.county || a.state_district || null;
      if (road && prev) out.roads[road] = Math.round(((out.roads[road] || 0) + km(prev, p)) * 10) / 10;
      if (town && !out.towns.includes(town)) out.towns.push(town);
      if (prov && !out.provs.includes(prov)) out.provs.push(prov);
      if (a.state && !out.regions.includes(a.state)) out.regions.push(a.state);
      out.at.push([+p[0].toFixed(4), +p[1].toFixed(4), road, town, prov]);
      prev = p;
    }
    return out;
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
          d.tripGeo = d.tripGeo || {}; d.tripGeo[id] = { roads: g.roads, towns: g.towns, provs: g.provs, regions: g.regions, at: g.at, start: t.start };
          for (const [lat, lon, , town, prov] of g.at) {
            if (prov) place(d, 'p:' + prov, 'provincia', prov, null, t, lat, lon);
            if (town) place(d, 'm:' + (prov || '') + ':' + town, 'pueblo', town, prov, t, lat, lon);
          }
          await sitios(d, t, g);
          const ks = Object.keys(d.tripGeo); if (ks.length > 600) ks.sort((a, b) => d.tripGeo[a].start - d.tripGeo[b].start).slice(0, ks.length - 600).forEach(k => delete d.tripGeo[k]);
          save();
        }
        drop(id);
      }
      await facts();
      render();
    } catch (e) { console.warn('postales', e); }
    finally { busy = false; }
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
    if (p.kind === 'provincia') {
      const j = await wq(`action=query&redirects=1&titles=${encodeURIComponent('Provincia de ' + p.name)}&${PROPS}`);
      return pagesOf(j).find(x => x.extract);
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
  async function sitios(d, t, g) {
    const towns = new Set(g.towns.map(x => x.toLowerCase())); let got = 0;
    const S = g.at.filter((_, i) => i % Math.max(1, Math.ceil(g.at.length / 8)) === 0);
    for (const [lat, lon, , , prov] of S) {
      if (got >= 3) break;
      try {
        const j = await wq(`action=query&generator=geosearch&ggscoord=${lat}|${lon}&ggsradius=300&ggslimit=8&${PROPS}`);
        for (const w of pagesOf(j)) {
          if (!w.thumbnail || towns.has(w.title.toLowerCase()) || !SITE.test(w.title + ' ' + (w.extract || '').slice(0, 200))) continue;
          if (/^(calle|avenida|plaza|paseo|colegio|instituto|ies |estaci[oó]n de autobuses)/i.test(w.title)) continue;
          const key = 's:' + w.title, isNew = !(d.places || {})[key];
          const p = place(d, key, 'sitio', w.title, prov, t, lat, lon);
          if (isNew) { p.fact = fact(w.extract, w.title); p.wiki = w.title; p.img = w.thumbnail.source; got++; }
        }
      } catch {}
      await sleep(400);
    }
  }

  // ---------------------------------------------------------------- Pintar la colección
  let albumOpen = null, postFilter = 'todas';
  function renderAlbum(d) {
    const box = $('#colAlbum'); if (!box) return;
    const A = d.album || [], by = {};
    A.forEach(x => (by[x.k] = by[x.k] || []).push(x));
    const ks = Object.keys(KINDS).sort((a, b) => KINDS[a].r - KINDS[b].r);
    const got = ks.filter(k => by[k]).length;
    let html = `<p class="hint" style="margin-top:0">${got} de ${ks.length} pegatinas · ${A.length} ${A.length === 1 ? 'avistamiento' : 'avistamientos'}. La cámara las pega sola cuando conduces con ella encendida.</p>
      <div class="alb-grid">${ks.map(k => { const K = KINDS[k], L = by[k];
        return `<button class="alb-st r${K.r}${L ? '' : ' locked'}${albumOpen === k ? ' sel' : ''}" data-alb="${k}"><span class="alb-e">${L ? K.e : '?'}</span>
          <b>${L ? esc(K.n) : '???'}</b><span class="alb-r">${RAR[K.r]}</span>${L ? `<span class="alb-n">×${L.length}</span>` : ''}</button>`; }).join('')}</div>`;
    if (albumOpen && by[albumOpen]) {
      const K = KINDS[albumOpen], L = by[albumOpen].slice().reverse();
      html += `<div class="alb-open"><div class="alb-head"><span class="alb-e">${K.e}</span><div><b>${esc(K.n)}</b> · <span class="alb-r r${K.r}">${RAR[K.r]}</span><div class="hint" style="margin:2px 0 0">«${esc(K.dice)}»</div></div></div>
        ${L.map(x => `<div class="alb-it">${x.foto ? `<img data-foto="${x.id}" alt="">` : `<div class="alb-nofoto">${K.e}<small>sin foto (había gente o coches cerca)</small></div>`}
          <div><b>${fwhen(x.t)}</b><div class="tiny">${x.sc} % seguro${(d.tripGeo || {})['t' + x.trip] ? ' · ' + esc(near(d, x)) : ''}</div>
          <div class="row"><a class="button" href="video.html?at=${x.t}">🎬 Dashcam</a>${x.lat != null ? `<a class="button" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${x.lat}&mlon=${x.lon}#map=17/${x.lat}/${x.lon}">🗺 Dónde</a>` : ''}
          <button class="link" data-albdel="${x.id}">No era eso</button></div></div></div>`).join('')}</div>`;
    } else if (albumOpen) html += `<p class="hint">Todavía no has visto ${esc(KINDS[albumOpen].n.toLowerCase())}. ${RAR[KINDS[albumOpen].r]}: ${esc(KINDS[albumOpen].dice)}</p>`;
    box.innerHTML = html;
    if (window.VoyagerFotos) window.VoyagerFotos.fill(box);
  }
  function near(d, x) {
    const g = d.tripGeo['t' + x.trip]; if (!g || !g.at || !g.at.length || x.lat == null) return '';
    const b = g.at.slice().sort((p, q) => km(p, [x.lat, x.lon]) - km(q, [x.lat, x.lon]))[0];
    return [b[3], b[2]].filter(Boolean).join(', ');
  }
  function renderPost(d) {
    const box = $('#colPost'); if (!box) return;
    const P = Object.values(d.places || {}), n = k => P.filter(p => p.kind === k).length;
    const F = { todas: 'Todas', provincia: `Provincias (${n('provincia')})`, pueblo: `Pueblos (${n('pueblo')})`, sitio: `Sitios (${n('sitio')})` };
    const L = P.filter(p => postFilter === 'todas' || p.kind === postFilter).sort((a, b) => b.first - a.first);
    box.innerHTML = `<div class="deseg post-f">${Object.entries(F).map(([k, l]) => `<button data-pf="${k}" class="${postFilter === k ? 'a' : ''}">${l}</button>`).join('')}</div>`
      + (L.length ? `<div class="post-grid">${L.slice(0, 60).map(p => `<div class="postal ${p.kind}">
          ${p.img ? `<div class="post-img" style="background-image:url('${esc(p.img)}')"></div>` : `<div class="post-img none">${p.kind === 'provincia' ? '🗺' : p.kind === 'sitio' ? '🏰' : '🏘'}</div>`}
          <div class="post-stamp"><span>${new Date(p.first).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</span><small>${new Date(p.first).getFullYear()}</small></div>
          <div class="post-body"><span class="post-kind">${p.kind === 'provincia' ? 'Provincia' : p.kind === 'sitio' ? 'Sitio de interés' : 'Pueblo'}${p.prov && p.kind !== 'provincia' ? ' · ' + esc(p.prov) : ''}</span>
          <b>${esc(p.name)}</b>
          <p>${p.fact ? esc(p.fact) : p.fact === undefined ? '<i>Buscando un dato curioso…</i>' : '<i>Sin dato curioso por ahora.</i>'}</p>
          <span class="tiny">${p.n === 1 ? 'Una visita' : p.n + ' visitas'}${p.wiki ? ` · <a target="_blank" rel="noopener" href="https://es.wikipedia.org/wiki/${encodeURIComponent(p.wiki)}">Wikipedia</a>` : ''}</span></div></div>`).join('')}</div>`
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
    const el = $('#colMap'); if (!el || !window.L || !mapVis) return;
    if (!map) { map = L.map(el, { zoomControl: true }); L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map); }
    if (layer) layer.remove();
    const pts = [], icon = (e, cls = '') => L.divIcon({ className: 'col-pin ' + cls, html: e, iconSize: [30, 30], iconAnchor: [15, 15] });
    const Ls = [];
    (d.album || []).filter(x => x.lat != null).forEach(x => { const K = KINDS[x.k]; if (!K) return; pts.push([x.lat, x.lon]);
      Ls.push(L.marker([x.lat, x.lon], { icon: icon(K.e, 'r' + K.r) }).bindPopup(`<b>${esc(K.n)}</b><br>${fwhen(x.t)}<br><a href="video.html?at=${x.t}">🎬 Dashcam</a>`)); });
    Object.values(d.places || {}).filter(p => p.kind !== 'provincia' && p.lat != null).forEach(p => { pts.push([p.lat, p.lon]);
      Ls.push(L.marker([p.lat, p.lon], { icon: icon(p.kind === 'sitio' ? '🏰' : '📮', 'post') }).bindPopup(`<b>${esc(p.name)}</b><br>${p.fact ? esc(p.fact) : ''}`)); });
    (fotosCache || []).filter(f => f.kind !== 'curio' && f.lat != null).forEach(f => { pts.push([f.lat, f.lon]);
      Ls.push(L.marker([f.lat, f.lon], { icon: icon(f.kind === 'atardecer' ? '🌅' : '🌄', 'foto') }).bindPopup(`<img data-foto="${f.id}" style="width:200px;border-radius:8px" alt=""><br>${fwhen(f.t)}`)
        .on('popupopen', e => window.VoyagerFotos.fill(e.popup.getElement()))); });
    layer = L.layerGroup(Ls).addTo(map);
    $('#colMapInfo').textContent = Ls.length ? '' : 'Aún no hay nada en el mapa. Se llena con lo que veas y los sitios por los que pases.';
    setTimeout(() => { map.invalidateSize(); if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [24, 24], maxZoom: 14 }); else map.setView([40.656, -4.7], 10); }, 60);
  }

  let fotosCache = null;
  async function render() {
    const d = D(); if (!d || !$('#colAlbum')) return;
    fotosCache = window.VoyagerFotos ? await window.VoyagerFotos.list() : [];
    renderMonth(d); renderCard(d); renderAlbum(d); renderPost(d); renderAwards(d); renderMap(d);
  }
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('[data-alb]'); if (a) { albumOpen = albumOpen === a.dataset.alb ? null : a.dataset.alb; renderAlbum(D()); return; }
    const pf = e.target.closest && e.target.closest('[data-pf]'); if (pf) { postFilter = pf.dataset.pf; renderPost(D()); return; }
    const del = e.target.closest && e.target.closest('[data-albdel]');
    if (del && confirm('¿Quitar este avistamiento del álbum? (si la cámara se equivocó)')) {
      const d = D(), id = del.dataset.albdel; d.album = (d.album || []).filter(x => x.id !== id);
      (d.deleted = d.deleted || []).push(id); save();
      if (window.VoyagerFotos) window.VoyagerFotos.del(id); render();
    }
  });
  window.addEventListener('voyager-tab', e => { if (e.detail === 'coleccion') render(); });
  window.addEventListener('voyager-fotos', () => { fotosCache = null; });
  if ('IntersectionObserver' in window) setTimeout(() => { const el = $('#colMap'); if (el) new IntersectionObserver(es => { if (es.some(x => x.isIntersecting) && !mapVis) { mapVis = true; renderMap(D()); } }).observe(el); }, 0);
  else mapVis = true;
  setTimeout(render, 500);

  window.VoyagerCol = { KINDS, RAR, render, runGeo, INTER, km };
})();
