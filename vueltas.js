// v95 (Jesús, 23/12/2026): DAR VUELTAS PARA APARCAR. No basta con llevarte a la puerta: hay que buscar sitio. Aquí se eligen
// las calles y el orden; nav.js pide la ruta y te guía hasta que dices «He aparcado».
// · Primero se pasa por la puerta. Luego, vueltas por las calles gratis de alrededor, después por las de pago y después por otra
//   zona a la que se pueda ir andando: 8 minutos en cada una. Si no, un parking, y al final un descampado de tierra.
// · Las calles salen de vueltas/<ciudad>.json (tools/aparcar/build.py, © OpenStreetMap); en otras ciudades se piden al mapa.
//   El mapa casi nunca dice si se puede aparcar: se supone por el tipo de calle, y manda la señal.
// · Cuentan más las calles gratis, las cercanas y donde ya has aparcado otras veces. Nunca entra en una calle con mercadillo,
//   cabalgata… (AVISOS de reglas.py) ni en una ZBE que multe.
(() => {
  const NOW = () => Date.now(), MIN = 60000, AZ = () => window.VoyagerAparcar, ZB = () => window.VoyagerZBE;
  const LIMITE = 8 * MIN, OLVIDO = 7 * MIN, RADIO = 280, LEJOS = 900, OTRAS = 1;
  const dist = (a, b, c, d) => Math.hypot((a - c) * 110540, (b - d) * 111320 * Math.cos(a * Math.PI / 180));
  const cache = {};

  // ---------------------------------------------------------------- Las calles, en trozos de unos 90 m
  function trozos(filas) {
    const out = [];
    for (const [w, n, p] of filas) {
      let q = [p[0] / 1e5, p[1] / 1e5], pts = [q], l = 0; const linea = [q]; let a = p[0], b = p[1];
      for (let i = 2; i < p.length; i += 2) { a += p[i]; b += p[i + 1]; linea.push([a / 1e5, b / 1e5]); }
      const cierra = () => { if (l < 25) return; let m = l / 2, k = 1; while (k < pts.length - 1 && m > dist(...pts[k - 1], ...pts[k])) { m -= dist(...pts[k - 1], ...pts[k]); k++; }
        const u = m / (dist(...pts[k - 1], ...pts[k]) || 1), A = pts[k - 1], B = pts[k]; out.push({ w, n, l, pts, lat: A[0] + u * (B[0] - A[0]), lon: A[1] + u * (B[1] - A[1]) }); };
      const total = linea.slice(1).reduce((s, x, i) => s + dist(...linea[i], ...x), 0), paso = total / Math.max(1, Math.round(total / 90));
      for (let i = 1; i < linea.length; i++) {
        let A = linea[i - 1]; const B = linea[i]; let d = dist(...A, ...B);
        while (l + d >= paso - .5 && d > 0) { const u = Math.min(1, (paso - l) / d), C = [A[0] + u * (B[0] - A[0]), A[1] + u * (B[1] - A[1])]; pts.push(C); l = paso; cierra(); pts = [C]; l = 0; d *= 1 - u; A = C; if (d < 1) break; }
        if (d >= 1) { pts.push(B); l += d; }
      }
      if (l > 25) cierra();
    }
    return out;
  }
  async function calles(lat, lon) {
    const K = AZ() ? AZ().ciudades(lat, lon).map(x => x.k) : [], L = [];
    await Promise.all(K.map(async k => {
      if (!cache[k]) try { const r = await fetch(`vueltas/${k}.json?v=95`); if (r.ok) cache[k] = trozos(await r.json()); } catch {}
      if (cache[k]) L.push(...cache[k]);
    }));
    const cerca = L.filter(t => dist(lat, lon, t.lat, t.lon) < LEJOS + 300); if (cerca.length > 12) return cerca;
    const id = lat.toFixed(2) + ',' + lon.toFixed(2); if (cache[id]) return cache[id];
    if (!window.VoyagerOSM) return cerca;
    const j = await window.VoyagerOSM.post(`[out:json][timeout:12];way[highway~"^(residential|tertiary|unclassified|living_street)$"][!junction][access!~"private|no|destination|customers"]["parking:both"!="no"](around:${LEJOS},${lat.toFixed(4)},${lon.toFixed(4)});out tags geom 900;`, 13000);
    const T = { residential: 10, tertiary: 6, unclassified: 5, living_street: 4 };
    return cache[id] = trozos((j.elements || []).filter(e => e.geometry && e.geometry.length > 1).map(e => {
      const g = e.geometry.map(p => [Math.round(p.lat * 1e5), Math.round(p.lon * 1e5)]); return [T[e.tags.highway], e.tags.name || '', [...g[0], ...g.slice(1).flatMap((x, i) => [x[0] - g[i][0], x[1] - g[i][1]])]];
    }));
  }
  // Dónde han acabado tus viajes por aquí: ahí has encontrado sitio
  function sitios(lat, lon) {
    const D = window.VoyagerDB && window.VoyagerDB.db(), L = [];
    for (const x of (D && D.diary) || []) { const l = x.line, p = l && l.length > 1 && l[l.length - 1]; if (p && dist(lat, lon, p[0], p[1]) < LEJOS) L.push(p); }
    return L;
  }
  // Lo que vale cada trozo para aparcar ahora (0 = no se puede). `t.paga` = zona de pago a esta hora
  function valora(T, c, t, zbeOk) {
    const S = sitios(c.lat, c.lon), A = AZ();
    for (const x of T) {
      const V = A ? A.avisos(x.lat, x.lon, t, 30) : [], Z = A && A.zonaEn(x.lat, x.lon);
      x.z = Z || null; x.paga = Z ? A._t.estado(Z.z, Z.k, t).paga : false;
      x.v = V.length || (Z && Z.z.veto) || (!zbeOk && ZB() && ZB().at(x.lat, x.lon, t).some(h => h.bites)) ? 0
        : x.w / 10 * x.l * (x.paga ? .6 : 1) * (S.some(p => dist(p[0], p[1], x.lat, x.lon) < 45) ? 1.6 : 1);
    }
    return T;
  }

  // ---------------------------------------------------------------- Qué zonas y en qué orden
  // Reglas de Jesús (23/12): primero la puerta del destino; luego vueltas por las calles gratis de alrededor; luego por las de pago;
  // luego otra zona a la que se pueda ir andando; luego un parking, y lo último, un descampado de tierra.
  async function plan(c, zbeOk, t = NOW()) {
    const T = valora(await calles(c.lat, c.lon), c, t, zbeOk), A = AZ();
    const ops = A ? A.opciones(c.lat, c.lon, t, 60, LEJOS + 300).filter(o => zbeOk || !o.zbe) : [], lotes = ops.filter(o => o.tipo === 'gratis' && !o.tierra);
    const suma = (la, lo, r, f) => T.reduce((s, x) => s + (x.v && (!f || f(x)) && dist(la, lo, x.lat, x.lon) < r ? x.v : 0), 0);
    const con = z => { const l = lotes.filter(o => dist(z.lat, z.lon, o.lat, o.lon) < z.r).sort((a, b) => dist(z.lat, z.lon, a.lat, a.lon) - dist(z.lat, z.lon, b.lat, b.lon))[0]; if (l) z.lote = { lat: l.lat, lon: l.lon, n: l.n }; return z; };
    const Z = [], cand = [], r = [RADIO, 420, 550].find((q, i) => suma(c.lat, c.lon, q, x => !x.paga) > (i < 2 ? 600 : 250));
    if (r) Z.push(con({ lat: c.lat, lon: c.lon, r, d: 0, solo: 'gratis', n: 'calles gratis' }));
    if (suma(c.lat, c.lon, 320, x => x.paga) > 100) Z.push({ lat: c.lat, lon: c.lon, r: 320, d: 0, solo: 'pago', n: 'calles de pago' });
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
      const lat = c.lat + i * 200 / 110540, lon = c.lon + j * 200 / (111320 * Math.cos(c.lat * Math.PI / 180)), d = dist(c.lat, c.lon, lat, lon);
      if (d >= 400 && d <= LEJOS - 100) cand.push({ lat, lon, d, r: 230 });
    }
    for (const o of lotes) if (o.d >= 260) cand.push({ lat: o.lat, lon: o.lon, d: o.d, r: 230, lote: { lat: o.lat, lon: o.lon, n: o.n } });
    for (const z of cand) z.s = (suma(z.lat, z.lon, 200) + (z.lote ? (/^Gratis/.test(z.lote.n) ? 700 : 1500) : 0)) * (1 - z.d / 1600);
    for (let k = 0; k < OTRAS; k++) {
      const m = cand.filter(z => z.s > 250 && Z.every(q => dist(q.lat, q.lon, z.lat, z.lon) > Math.max(420, q.r))).sort((a, b) => b.s - a.s)[0]; if (!m) break;
      const x = T.filter(q => q.v && q.n).sort((a, b) => dist(a.lat, a.lon, m.lat, m.lon) - dist(b.lat, b.lon, m.lat, m.lon))[0];
      m.n = m.lote && !/^Gratis/.test(m.lote.n) ? m.lote.n : x && dist(x.lat, x.lon, m.lat, m.lon) < 230 ? 'zona de ' + x.n : 'otra zona cercana'; Z.push(con(m));
    }
    if (!Z.length) return null;   // un sitio sin calles donde buscar (campo, polígono…): se llega y ya está
    const cerca = f => { const o = ops.filter(f).sort((a, b) => a.d - b.d)[0]; return o ? { lat: o.lat, lon: o.lon, name: o.n, d: o.d, h1: o.p.h1 ?? null } : null; };
    const tierra = cerca(o => o.tierra === 2) || cerca(o => o.tierra === 1), seguro = ops.some(o => tierra && o.lat === tierra.lat && o.tierra === 1);
    if (tierra) { tierra.name = seguro ? 'Descampado de tierra, gratis' : 'Aparcamiento gratis, puede ser de tierra'; tierra.tierra = 1; }
    return { Z: Z.map(({ s, ...z }) => ({ ...z, lat: +z.lat.toFixed(6), lon: +z.lon.toFixed(6) })), parking: cerca(o => o.tipo === 'parking'), tierra };
  }

  // ---------------------------------------------------------------- Una vuelta: por qué calles y en qué orden
  // visto: { trozo: hora } — por donde acabas de pasar no se repite hasta dentro de un rato
  const id = x => x.lat.toFixed(5) + ',' + x.lon.toFixed(5);
  async function vuelta(g, z, visto, zbeOk, n = 7, t = NOW()) {
    const T = valora((await calles(z.lat, z.lon)).filter(x => dist(z.lat, z.lon, x.lat, x.lon) < z.r + 60), z, t, zbeOk).filter(x => x.v && (!z.solo || (z.solo === 'pago') === !!x.paga));
    const val = x => x.v * (1 - .55 * dist(z.lat, z.lon, x.lat, x.lon) / z.r) * (visto[id(x)] && t - visto[id(x)] < OLVIDO ? .12 : 1);
    const L = T.map(x => ({ x, s: val(x) })).filter(o => o.s > 4 && dist(g.lat, g.lon, o.x.lat, o.x.lon) > 45).sort((a, b) => b.s - a.s), P = [];
    if (z.lote && !(visto.lote && t - visto.lote < OLVIDO)) P.push({ lat: z.lote.lat, lon: z.lote.lon, lote: 1 });
    for (const { x } of L) { if (P.length >= n) break; if (P.every(q => dist(q.lat, q.lon, x.lat, x.lon) > 95)) P.push(x); }
    return { P: orden(g, P), T };
  }
  // El orden con menos rodeo, empezando por donde estás (y sin arrancar hacia atrás)
  function orden(g, P) {
    let mejor = null, coste = 1e9; const h = g.heading == null ? null : g.heading * Math.PI / 180;
    const ini = p => { const d = dist(g.lat, g.lon, p.lat, p.lon); if (h == null || !d) return d; const e = (p.lon - g.lon) * 111320 * Math.cos(g.lat * Math.PI / 180), n = (p.lat - g.lat) * 110540; return d * (1.4 - .6 * (Math.sin(h) * e + Math.cos(h) * n) / d); };
    const va = (hecho, queda, c) => {
      if (c >= coste) return; if (!queda.length) { coste = c; mejor = hecho; return; }
      const u = hecho[hecho.length - 1];
      for (const p of queda) va([...hecho, p], queda.filter(q => q !== p), c + (u ? dist(u.lat, u.lon, p.lat, p.lon) : ini(p) + (p.lote ? 0 : P.some(q => q.lote) ? 60 : 0)));
    };
    va([], P, 0); return mejor || [];
  }
  // Por qué trozos pasa de verdad una ruta (para marcarlos como vistos y para saber si la vuelta merece la pena)
  const pasa = (R, T) => T.filter(x => { for (let i = 1; i < R.pts.length; i++) { const [a, b] = R.pts[i - 1], [c, d] = R.pts[i], n = Math.max(1, Math.ceil(dist(a, b, c, d) / 15)); for (let k = 0; k <= n; k++) if (dist(a + (c - a) * k / n, b + (d - b) * k / n, x.lat, x.lon) < 16) return true; } return false; });
  function marca(g, T, visto, t = NOW()) { for (const x of T) if (dist(g.lat, g.lon, x.lat, x.lon) < 22) visto[id(x)] = t; }

  window.VoyagerVueltas = { plan, vuelta, pasa, marca, calles, LIMITE, _t: { trozos, orden, valora, sitios } };
})();
