// v95 (Jesús, 23/12/2026): DAR VUELTAS PARA APARCAR. No basta con llevarte a la puerta: hay que buscar sitio. Aquí se eligen
// las calles y el orden; nav.js pide la ruta y te guía hasta que dices «He aparcado».
// · Primero se pasa por la puerta. Luego, vueltas por las calles gratis de alrededor, después por las de pago y después por otra
//   zona a la que se pueda ir andando: 8 minutos en cada una. Si no, un parking, y al final un descampado de tierra.
// · Las calles salen de vueltas/<ciudad>.json (tools/aparcar/build.py, © OpenStreetMap); en otras ciudades se piden al mapa.
//   El mapa casi nunca dice si se puede aparcar: se supone por el tipo de calle, y manda la señal.
// · Cuentan más las calles gratis, las cercanas y donde ya has aparcado otras veces. Nunca entra en una calle con mercadillo,
//   cabalgata… (AVISOS de reglas.py) ni en una ZBE que multe.
// · Las calles de pago, a las horas en que no se paga (noche, mediodía, sábado por la tarde, domingo, festivo), son las preferidas: gratis
//   y cerca. En cualquier ciudad: si no la tengo, se mira lo que diga el mapa de cada calle, y si no dice el horario, el habitual.
// · Mismo barrio (v98, Jesús 23/12): si entre la calle y el destino hay un río, una vía de tren, una autopista o una muralla, es otro
//   barrio y solo se va si no hay otra cosa. Y a la misma altura: tanto da aparcar arriba que abajo, luego hay que volver al coche.
// · Cuestas: 10 m de desnivel cuentan como andar 60 de más. Si hay escaleras mecánicas o un ascensor que salve la cuesta (escaleras.js),
//   se busca sitio abajo, junto a ellas.
// · v1.5 (Jesús 26/12): primero se miran TODAS las calles pegadas al destino, en todas direcciones, y solo después las de más allá.
//   Y se aprende de tus viajes: en cada calle, cuántas veces has aparcado y cuántas has pasado buscando sin encontrar hueco.
//   Las buenas van las primeras; donde nunca hay sitio, no se entra salvo que no quede otra.
(() => {
  const NOW = () => Date.now(), MIN = 60000, AZ = () => window.VoyagerAparcar, ZB = () => window.VoyagerZBE;
  const LIMITE = 8 * MIN, OLVIDO = 7 * MIN, RADIO = 280, LEJOS = 900, OTRAS = 1;
  const dist = (a, b, c, d) => Math.hypot((a - c) * 110540, (b - d) * 111320 * Math.cos(a * Math.PI / 180));
  const id = x => x.lat.toFixed(5) + ',' + x.lon.toFixed(5);
  // Hospital Provincial: primero los viales de parking interiores, no una vuelta por las calles de fuera.
  // © OpenStreetMap contributors (ODbL): vías 51736263, 51736265 y 51736264; ruta Valhalla 251m comprobada 01/01/2027.
  // No usar parcela trasera ni el paso bajo edificio (gálibo sin confirmar), ni otros accesos de servicio.
  const HOSPITAL_P = [[40.6510659,-4.6919965],[40.650957,-4.6920729],[40.6508063,-4.6924418],[40.650714,-4.6925086],[40.6505522,-4.6920694],[40.6503203,-4.6914633],[40.6497299,-4.6918213],[40.6495846,-4.6919094]];
  const HOSPITAL_LINE = [[40.651066,-4.691997],[40.651038,-4.692016],[40.651009,-4.692035],[40.650957,-4.692073],[40.650887,-4.692204],[40.650853,-4.692347],[40.650835,-4.692402],[40.650806,-4.692442],[40.650714,-4.692509],[40.650552,-4.692069],[40.650320,-4.691463],[40.649730,-4.691821],[40.649585,-4.691909]];
  const HOSPITAL_AREA=[[40.6487791,-4.6943949],[40.6495066,-4.6942893],[40.6513735,-4.6930336],[40.6509246,-4.6918662],[40.6506589,-4.6911752],[40.6505418,-4.6908707],[40.6485511,-4.6913912],[40.6483996,-4.6914347],[40.6486639,-4.6916654],[40.6487846,-4.6920603],[40.6487791,-4.6943949]];
  function hospitalDentro(p){
    let inside=false;
    for(let i=1;i<HOSPITAL_AREA.length;i++){const a=HOSPITAL_AREA[i-1],b=HOSPITAL_AREA[i];if((a[0]>p[0])!==(b[0]>p[0])&&p[1]<(b[1]-a[1])*(p[0]-a[0])/(b[0]-a[0])+a[1])inside=!inside;}
    return inside;
  }

  const lineDist=(p,line=HOSPITAL_LINE)=>{
    const ax=p[0], ay=p[1], k=111320*Math.cos(ax*Math.PI/180);let best=Infinity;
    for(let i=1;i<line.length;i++){
      const a=[(line[i-1][0]-ax)*110540,(line[i-1][1]-ay)*k],b=[(line[i][0]-ax)*110540,(line[i][1]-ay)*k],dx=b[0]-a[0],dy=b[1]-a[1];
      const u=Math.max(0,Math.min(1,-(a[0]*dx+a[1]*dy)/(dx*dx+dy*dy||1)));best=Math.min(best,Math.hypot(a[0]+u*dx,a[1]+u*dy));
    }
    return best;
  };
  function interiorZona(c,ops) {
    const lot=ops.find(o=>o.p?.interior==='provincial'&&o.tipo==='gratis'&&!o.zbe&&lineDist([o.lat,o.lon])<30);
    if(!lot||Math.min(dist(c.lat,c.lon,...HOSPITAL_P[0]),dist(c.lat,c.lon,lot.lat,lot.lon))>240)return null;
    return {lat:lot.lat,lon:lot.lon,r:230,d:lot.d,interior:'provincial',n:'Parking interior Hospital Provincial',lote:{lat:lot.lat,lon:lot.lon,n:lot.n}};
  }
  function interiorPuntos(g,z,t) {
    if(z.interior!=='provincial'||window.VoyagerParkingEditor?.bloqueadoEn({lat:z.lote.lat,lon:z.lote.lon,name:z.lote.n},t,60))return [];
    const p=[g.lat,g.lon],a=HOSPITAL_P.map(q=>dist(...p,...q));let start=0;
    // Si ya estás circulando por los viales interiores, no obligar a salir y volver a entrar.
    // Se sigue desde el punto de paso más cercano; si ya terminaste, la fase exterior es el plan B.
    if(lineDist(p)<18&&a[0]>25){const i=a.indexOf(Math.min(...a));start=Math.min(HOSPITAL_P.length-1,i+(a[i]<20?1:0));}
    if(start===HOSPITAL_P.length-1&&a[start]<20)return [];
    return HOSPITAL_P.slice(start).map(([lat,lon],i)=>({lat,lon,lote:i===HOSPITAL_P.length-start-1?1:0,interior:1}));
  }
  function interiorRutaValida(R,P) {
    if(!R?.pts?.length||!P?.length)return false;
    const samples=[];
    for(let i=1;i<R.pts.length;i++){
      const [a,b]=R.pts[i-1],[c,d]=R.pts[i],n=Math.max(1,Math.ceil(dist(a,b,c,d)/8));
      for(let j=0;j<n;j++)samples.push([a+(c-a)*j/n,b+(d-b)*j/n]);
    }
    samples.push(R.pts[R.pts.length-1]);
    let cursor=0,first=-1;
    for(const p of P){
      const i=samples.findIndex((q,k)=>k>=cursor&&dist(...q,p.lat,p.lon)<17);
      if(i<0)return false;if(first<0)first=i;cursor=i;
    }
    // Desde la entrada (o desde nuestro punto interior actual) no se permite atajar por calles externas.
    return samples.slice(0,first).every(q=>!hospitalDentro(q)||lineDist(q,HOSPITAL_AREA)<16||lineDist(q)<22)&&samples.slice(first).every(q=>lineDist(q)<22)&&dist(...samples[samples.length-1],P[P.length-1].lat,P[P.length-1].lon)<18;
  }

  const cache = {}, muros = {};

  // ---------------------------------------------------------------- Las calles, en trozos de unos 90 m
  function trozos(filas) {
    const out = [];
    for (const [w, n, p, H, fee] of filas) {
      let q = [p[0] / 1e5, p[1] / 1e5], pts = [q], l = 0; const linea = [q]; let a = p[0], b = p[1], va = 0;
      for (let i = 2; i < p.length; i += 2) { a += p[i]; b += p[i + 1]; linea.push([a / 1e5, b / 1e5]); }
      const cierra = () => { va += l; if (l < 25) return; const h = H ? H[0] + (H[1] - H[0]) * Math.min(1, (va - l / 2) / total) : null; let m = l / 2, k = 1; while (k < pts.length - 1 && m > dist(...pts[k - 1], ...pts[k])) { m -= dist(...pts[k - 1], ...pts[k]); k++; }
        const u = m / (dist(...pts[k - 1], ...pts[k]) || 1), A = pts[k - 1], B = pts[k]; out.push({ w, n, l, h, fee, pts, lat: A[0] + u * (B[0] - A[0]), lon: A[1] + u * (B[1] - A[1]) }); };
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
  // Lo que dice el mapa de si se paga en una calle: { h: horario o null si no lo pone }, false si dice que es gratis, undefined si no dice nada
  const DIA = { Mo: 'L', Tu: 'M', We: 'X', Th: 'J', Fr: 'V', Sa: 'S', Su: 'D' }, SEM = 'LMXJVSD';
  function horas(v) {   // «yes @ (Mo-Fr 09:00-14:00,16:00-20:00; Sa 09:00-14:00)»; si hay algo que no se entiende, null
    const m = /^\s*yes\s*@\s*\(([^()]*)\)\s*$/.exec(v || ''); if (!m) return null; const out = [];
    for (const q of m[1].split(';').map(x => x.trim()).filter(Boolean)) {
      if (/^(PH|SH|PH,SH) off$/.test(q)) continue;
      const a = /^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?,?)+)\s+([\d:,\- ]+)$/.exec(q); if (!a) return null;
      const ds = a[1].split(',').filter(Boolean).map(x => { const [i, f] = x.split('-').map(y => SEM.indexOf(DIA[y])); return f == null ? SEM[i] : f >= i ? SEM.slice(i, f + 1) : SEM.slice(i) + SEM.slice(0, f + 1); }).join('');
      for (const x of a[2].split(',')) { const b = /^\s*(\d\d?):(\d\d)\s*-\s*(\d\d?):(\d\d)\s*$/.exec(x); if (!b) return null; const i = +b[1] + b[2] / 60, f = +b[3] + b[4] / 60; if (f <= i) return null; out.push([ds, i, f]); }
    }
    return out.length ? out : null;
  }
  function pagaMapa(t) {
    const V = k => ['both', 'left', 'right'].map(l => t[`parking:${l}:fee${k}`]).filter(Boolean), c = V(':conditional').find(v => /^\s*yes/.test(v));
    if (c) return { h: horas(c) }; const f = V(''); return f.includes('yes') ? { h: null } : f.includes('no') ? false : undefined;
  }
  // Lo que separa barrios: ríos, vías, autopistas y murallas. Cada una, como las calles: el primer punto y luego diferencias
  const lineas = L => (L || []).map(p => { let a = p[0], b = p[1]; const q = [[a / 1e5, b / 1e5]]; for (let i = 2; i < p.length; i += 2) { a += p[i]; b += p[i + 1]; q.push([a / 1e5, b / 1e5]); } return q; });
  const corta = (a, b, c, d) => { const z = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return z(a, b, c) !== z(a, b, d) && z(c, d, a) !== z(c, d, b); };
  const barrio = (lat, lon) => Object.values(muros).flat().filter(q => q.some(p => dist(lat, lon, p[0], p[1]) < LEJOS + 900));
  const separa = (M, a, b) => M.some(q => { for (let i = 1; i < q.length; i++) if (corta([a.lat, a.lon], [b.lat, b.lon], q[i - 1], q[i])) return true; return false; });
  async function calles(lat, lon) {
    const K = AZ() ? AZ().ciudades(lat, lon).map(x => x.k) : [], L = [];
    await Promise.all(K.map(async k => {
      if (!cache[k]) try { const r = await fetch(`vueltas/${k}.json?v=118`); if (r.ok) { const j = await r.json(); muros[k] = lineas(j.b); cache[k] = trozos(j.c); } } catch {}
      if (cache[k]) L.push(...cache[k]);
    }));
    const cerca = L.filter(t => dist(lat, lon, t.lat, t.lon) < LEJOS + 300); if (cerca.length > 12) return cerca;
    const id = lat.toFixed(2) + ',' + lon.toFixed(2); if (cache[id]) return cache[id];
    if (!window.VoyagerOSM) return cerca;
    const j = await window.VoyagerOSM.post(`[out:json][timeout:12];way[highway~"^(residential|tertiary|unclassified|living_street)$"][!junction][!bridge][!tunnel][access!~"private|no|destination|customers"]["parking:both"!="no"](around:${LEJOS},${lat.toFixed(4)},${lon.toFixed(4)});out tags geom 900;nwr[amenity=parking][parking~"^(street_side|lane)$"][fee=yes](around:${LEJOS},${lat.toFixed(4)},${lon.toFixed(4)});out tags center 200;(way[waterway=river][!tunnel](around:${LEJOS},${lat.toFixed(4)},${lon.toFixed(4)});way[railway=rail][!tunnel][!service](around:${LEJOS},${lat.toFixed(4)},${lon.toFixed(4)});way[highway=motorway][!tunnel](around:${LEJOS},${lat.toFixed(4)},${lon.toFixed(4)});way[barrier=city_wall](around:${LEJOS},${lat.toFixed(4)},${lon.toFixed(4)}););out tags geom 200;`, 13000);
    const T = { residential: 10, tertiary: 6, unclassified: 5, living_street: 4 };
    const L2 = trozos((j.elements || []).filter(e => T[e.tags.highway] && e.geometry && e.geometry.length > 1).map(e => {
      const g = e.geometry.map(p => [Math.round(p.lat * 1e5), Math.round(p.lon * 1e5)]); return [T[e.tags.highway], e.tags.name || '', [...g[0], ...g.slice(1).flatMap((x, i) => [x[0] - g[i][0], x[1] - g[i][1]])], null, pagaMapa(e.tags)];
    }));
    for (const e of j.elements || []) if (e.tags.amenity) {   // plazas de pago junto a la acera, dibujadas aparte: son de la calle que tienen al lado
      const p = e.center || e; let b = null; for (const x of L2) for (const q of x.pts) { const d = dist(p.lat, p.lon, q[0], q[1]); if (d < 35 && (!b || d < b.d)) b = { d, x }; }
      if (b && !b.x.fee) b.x.fee = { h: horas(e.tags['fee:conditional']) };
    }
    muros[id] = (j.elements || []).filter(e => e.geometry && (e.tags.waterway || e.tags.railway || e.tags.barrier || e.tags.highway === 'motorway')).map(e => e.geometry.map(p => [p.lat, p.lon]));
    return cache[id] = L2;
  }
  // ---------------------------------------------------------------- Lo aprendido de tus viajes
  // si = veces que has aparcado en ese trozo (y algo menos, en esa misma calle al lado); no = veces que has pasado por ahí ya junto
  // al destino y has acabado aparcando en otro sitio. Todo sale del diario, que solo está en tus datos privados.
  const aLinea = (x, la, lo) => { let m = 1e9; const kx = 111320 * Math.cos(la * Math.PI / 180); for (let i = 1; i < x.pts.length; i++) {
    const ay = (x.pts[i - 1][0] - la) * 110540, ax = (x.pts[i - 1][1] - lo) * kx, by = (x.pts[i][0] - la) * 110540, bx = (x.pts[i][1] - lo) * kx, dy = by - ay, dx = bx - ax, u = Math.max(0, Math.min(1, -(ay * dy + ax * dx) / (dy * dy + dx * dx || 1))); m = Math.min(m, Math.hypot(ay + u * dy, ax + u * dx)); } return m; };
  const DEL_LADO = 130, YA_AQUI = 200, SUYO = 400, FINAL = 150;
  let sabido = null;
  function aprende(T, c) {
    const D = window.VoyagerDB && window.VoyagerDB.db(), V = ((D && D.diary) || []).filter(x => x.line && x.line.length > 1), u = V[0] || {};
    const llave = [c.lat.toFixed(4), c.lon.toFixed(4), V.length, V.filter(x => x.fin).length, u.id, T.length].join(); if (sabido && sabido.llave === llave) return sabido.H;
    const H = {}, de = x => H[id(x)] || (H[id(x)] = { si: 0, no: 0 }), C = T.filter(x => dist(c.lat, c.lon, x.lat, x.lon) < 650);
    const cual = (la, lo, max) => { let b = null, m = max; for (const x of C) { if (Math.abs(x.lat - la) > .0015 || Math.abs(x.lon - lo) > .002) continue; const d = aLinea(x, la, lo); if (d < m) { m = d; b = x; } } return b; };
    for (const v of V) {
      const [la, lo] = v.line[v.line.length - 1], d0 = dist(c.lat, c.lon, la, lo); if (d0 > 650 || dist(la, lo, ...v.line[0]) < 60 && (v.km || 0) < .4) continue;
      const a = cual(la, lo, 35); if (a) { de(a).si++; if (a.n) for (const x of C) if (x !== a && x.n === a.n && dist(x.lat, x.lon, a.lat, a.lon) < DEL_LADO) de(x).si += .4; }
      if (!v.fin || d0 > SUYO || dist(c.lat, c.lon, ...v.line[0]) < SUYO) continue;   // un viaje que sale de aquí mismo no dice nada de los huecos
      const P = []; let y = v.fin[0], z = v.fin[1]; P.push([y / 1e5, z / 1e5]); for (let i = 2; i < v.fin.length; i += 2) { y += v.fin[i]; z += v.fin[i + 1]; P.push([y / 1e5, z / 1e5]); }
      const l = P.slice(1).map((p, i) => dist(...P[i], ...p)); let queda = l.reduce((s, x) => s + x, 0), dentro = false, ant = null; const n = {};
      for (let i = 1; i < P.length; i++) {
        if (!dentro) dentro = dist(c.lat, c.lon, ...P[i - 1]) < YA_AQUI;
        if (dentro && l[i - 1] < 70 && queda > FINAL) for (let k = 0, m = Math.ceil(l[i - 1] / 20); k < m; k++) {
          const q = cual(P[i - 1][0] + (P[i][0] - P[i - 1][0]) * k / m, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * k / m, 20); if (!q || q === ant) continue; ant = q;
          if (q !== a && (n[id(q)] = (n[id(q)] || 0) + 1) <= 2) de(q).no++;
        }
        queda -= l[i - 1];
      }
    }
    sabido = { llave, H }; return H;
  }
  // De eso, cuánto más (o menos) vale la calle que una de la que no se sabe nada; y las de «nunca hay sitio»
  const gana = h => h ? Math.max(.12, Math.min(3, (h.si + .6) / (h.si + h.no + 2.4) * 4)) : 1, nunca = h => !!h && h.si < .3 && h.no >= 6;
  const POR_METRO = 6, OTRO_BARRIO = 350;   // lo que cansa cada metro de desnivel (a la ida o a la vuelta) y cruzar a otro barrio, en metros de andar
  // Altura de la calle más cercana a un sitio (null si no se sabe)
  const altura = (T, p) => { let b = null; for (const x of T) if (x.h != null) { const d = dist(p.lat, p.lon, x.lat, x.lon); if (d < 150 && (!b || d < b.d)) b = { d, h: x.h }; } return b ? b.h : null; };
  // Lo que cuesta andar de un trozo al destino, en metros: la distancia más la subida, o por las escaleras mecánicas si sale mejor
  const recto = (x, c, h) => dist(x.lat, x.lon, c.lat, c.lon) + (h != null && x.h != null ? POR_METRO * Math.max(0, Math.abs(h - x.h) - 3) : 0) + (x.otro ? OTRO_BARRIO : 0);
  const anda = (x, c, h, E = []) => Math.min(recto(x, c, h), ...E.map(e => dist(x.lat, x.lon, e.b.lat, e.b.lon) + (h != null && x.h != null ? POR_METRO * Math.max(0, Math.abs(h - e.dz - x.h) - 3) : 0) + e.l / 2 + dist(e.t.lat, e.t.lon, c.lat, c.lon)));
  // Lo que vale cada trozo para aparcar ahora (0 = no se puede). `x.paga` = en la próxima hora hay que pagar; `x.libre` = zona de pago que ahora es gratis
  function valora(T, c, t, zbeOk) {
    const H = aprende(T, c), A = AZ(), M = barrio(c.lat, c.lon);
    for (const x of T) {
      x.otro = M.length > 0 && separa(M, x, c);
      const V = A ? A.avisos(x.lat, x.lon, t, 30) : [], Z = A && A.zonaEn(x.lat, x.lon);
      // de pago: por mis datos o, si no tengo esta ciudad, por el mapa (x.duda: no pone el horario)
      const F = !Z && A && x.fee ? { z: x.fee.h ? x.fee : A.SUELE, k: 'es' } : null, q = Z || F; x.duda = !!F && !x.fee.h;
      const y = H[id(x)]; x.k = gana(y); x.nunca = nunca(y);
      x.z = Z || null; x.paga = q ? A.minPago(q.z, q.k, t, 60) > 20 : false; x.libre = !!q && !x.paga;
      x.v = V.length || (Z && Z.z.veto) || (!zbeOk && ZB() && ZB().at(x.lat, x.lon, t).some(h => h.bites)) ? 0
        : x.w / 10 * x.l * (x.paga ? .6 : x.libre ? 1.6 : 1) * x.k;
    }
    return T;
  }

  // ---------------------------------------------------------------- Qué zonas y en qué orden
  // Reglas de Jesús (23/12): primero la puerta del destino; luego vueltas por las calles gratis de alrededor; luego por las de pago;
  // luego otra zona a la que se pueda ir andando; luego un parking, y lo último, un descampado de tierra.
  async function plan(c, zbeOk, t = NOW()) {
    const A = AZ();
    const ops = A ? A.opciones(c.lat, c.lon, t, 60, LEJOS + 300).filter(o => zbeOk || !o.zbe) : [];
    const interior=interiorZona(c,ops),lotes=ops.filter(o=>o.tipo==='gratis'&&!o.tierra&&!(interior&&o.p?.interior==='provincial'));const T=valora(await calles(c.lat,c.lon).catch(e=>{if(interior)return [];throw e;}),c,t,zbeOk);
    const M = barrio(c.lat, c.lon), h = altura(T, c), E = A ? A.escaleras(c.lat, c.lon, t) : [];
    const suma = (la, lo, r, f) => T.reduce((s, x) => s + (x.v && (!f || f(x)) && dist(la, lo, x.lat, x.lon) < r ? x.v : 0), 0);
    const con = z => { const l = lotes.filter(o => dist(z.lat, z.lon, o.lat, o.lon) < z.r).sort((a, b) => dist(z.lat, z.lon, a.lat, a.lon) - dist(z.lat, z.lon, b.lat, b.lon))[0]; if (l) z.lote = { lat: l.lat, lon: l.lon, n: l.n }; return z; };
    const cuenta = (r, ee) => T.reduce((s, x) => s + (x.v && !x.paga && anda(x, c, h, ee) < r ? x.v : 0), 0);
    const Z = [], cand = [], r = [RADIO, 420, 550].find((q, i) => cuenta(q, E) > (i < 2 ? 600 : 250));
    // Sin la lista de calles de pago de esta ciudad no se puede decir que las demás sean gratis
    const sabe = (A ? A.ciudades(c.lat, c.lon) : []).some(x => x.c.s.length) || T.some(x => x.fee), L = T.filter(x => x.v && x.libre && anda(x, c, h, E) < r);
    if (r) Z.push(con({ lat: c.lat, lon: c.lon, r, d: 0, solo: 'gratis', n: sabe ? 'calles gratis' : 'calles de alrededor', ...(sabe ? {} : { nose: 1 }), ...(h != null ? { h } : {}), ...(E.length ? { E } : {}), ...(L.length ? { libre: L.every(x => x.duda) ? 2 : 1 } : {}) }));
    // Abajo de unas escaleras mecánicas o un ascensor: lo primero, salvo que haya bastantes calles gratis al lado y sin cuesta
    const e = E.map(e => ({ e, s: suma(e.b.lat, e.b.lon, 230, x => !x.paga), d: e.l + dist(e.t.lat, e.t.lon, c.lat, c.lon) })).filter(q => q.s > 400 && q.e.dz >= 10).sort((a, b) => a.d - b.d)[0];
    if (e) {
      const he = altura(T, e.e.b), z = con({ lat: e.e.b.lat, lon: e.e.b.lon, r: 260, d: e.d, solo: 'gratis', esc: e.e.n, arriba: e.e.t, n: 'zona ' + ('de ' + e.e.n).replace(/^de el /, 'del '), ...(he != null ? { h: he } : {}) });
      if (cuenta(RADIO, []) > 600) Z.push(z); else Z.unshift(z);
    }
    if (suma(c.lat, c.lon, 320, x => x.paga && anda(x, c, h) < 420) > 100) Z.push({ lat: c.lat, lon: c.lon, r: 320, d: 0, solo: 'pago', n: 'calles de pago', ...(h != null ? { h } : {}) });
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
      const lat = c.lat + i * 200 / 110540, lon = c.lon + j * 200 / (111320 * Math.cos(c.lat * Math.PI / 180)), d = dist(c.lat, c.lon, lat, lon);
      if (d >= 400 && d <= LEJOS - 100) cand.push({ lat, lon, d, r: 230 });
    }
    for (const o of lotes) if (o.d >= 260) cand.push({ lat: o.lat, lon: o.lon, d: o.d, r: 230, lote: { lat: o.lat, lon: o.lon, n: o.n } });
    for (const z of cand) z.s = (suma(z.lat, z.lon, 200) + (z.lote ? (/^Gratis/.test(z.lote.n) ? 700 : 1500) : 0)) * Math.max(0, 1 - (recto({ lat: z.lat, lon: z.lon, h: altura(T, z), otro: M.length > 0 && separa(M, z, c) }, c, h)) / 1300);
    for (let k = 0; k < (e ? 0 : OTRAS); k++) {
      const m = cand.filter(z => z.s > 250 && Z.every(q => dist(q.lat, q.lon, z.lat, z.lon) > Math.max(420, q.r))).sort((a, b) => b.s - a.s)[0]; if (!m) break;
      const x = T.filter(q => q.v && q.n).sort((a, b) => dist(a.lat, a.lon, m.lat, m.lon) - dist(b.lat, b.lon, m.lat, m.lon))[0];
      m.n = m.lote && !/^Gratis/.test(m.lote.n) ? m.lote.n : x && dist(x.lat, x.lon, m.lat, m.lon) < 230 ? 'zona de ' + x.n : 'otra zona cercana'; Z.push(con(m));
    }
    if(interior)Z.unshift(interior);
    if (!Z.length) return null;   // un sitio sin calles donde buscar (campo, polígono…): se llega y ya está
    const cerca = (f, k = o => o.d) => { const o = ops.filter(f).sort((a, b) => k(a) - k(b))[0];   // el parking: lo que se anda (por las escaleras si las hay) más 150 m por cada euro la hora, y con ventaja si está al pie de unas escaleras
      return o ? { lat: o.lat, lon: o.lon, name: o.n, d: o.d, h1: o.p.h1 ?? null } : null; };
    const tierra = cerca(o => o.tierra === 2) || cerca(o => o.tierra === 1), seguro = ops.some(o => tierra && o.lat === tierra.lat && o.tierra === 1);
    if (tierra) { tierra.name = seguro ? 'Descampado de tierra, gratis' : 'Aparcamiento gratis, puede ser de tierra'; tierra.tierra = 1; }
    return { Z: Z.map(({ s, ...z }) => ({ ...z, lat: +z.lat.toFixed(6), lon: +z.lon.toFixed(6) })), parking: cerca(o => o.tipo === 'parking', o => anda({ lat: o.lat, lon: o.lon }, c, null, E) + 150 * (o.p.h1 ?? 2) - (E.some(e => dist(o.lat, o.lon, e.b.lat, e.b.lon) < 450) ? 150 : 0)), tierra };
  }

  // ---------------------------------------------------------------- Una vuelta: por qué calles y en qué orden
  // visto: { trozo: hora } — por donde acabas de pasar no se repite hasta dentro de un rato
  async function vuelta(g, z, visto, zbeOk, n = 7, t = NOW()) {
    if(z.interior)return {P:interiorPuntos(g,z,t),T:[]};
    const T = valora((await calles(z.lat, z.lon)).filter(x => dist(z.lat, z.lon, x.lat, x.lon) < z.r + 60), z, t, zbeOk).filter(x => x.v && (!z.arriba || (z.h != null && x.h != null ? x.h < z.h + 9 : dist(x.lat, x.lon, z.lat, z.lon) < dist(x.lat, x.lon, z.arriba.lat, z.arriba.lon))) && (!z.solo || (z.solo === 'pago') === !!x.paga));
    // donde sueles encontrar sitio se vuelve a mirar antes: en pocos minutos se ha ido alguien
    const lejos = x => anda(x, z, z.h, z.E), hecho = x => !!visto[id(x)] && t - visto[id(x)] < (x.k > 1.6 ? OLVIDO / 2 : OLVIDO);
    const val = x => x.v * Math.max(.1, 1 - .55 * lejos(x) / z.r) * (hecho(x) ? .12 : 1);
    const cabe = z.d === 0 ? T.filter(x => anda(x, z, z.h, z.E) < z.r * 1.3) : T.filter(x => !x.otro), U = cabe.length >= 4 || z.d === 0 ? cabe : T;
    const L = U.map(x => ({ x, s: val(x) })).filter(o => o.s > 4 && dist(g.lat, g.lon, o.x.lat, o.x.lon) > 45).sort((a, b) => b.s - a.s), P = [];
    if (z.lote && !(visto.lote && t - visto.lote < OLVIDO)) P.push({ lat: z.lote.lat, lon: z.lote.lon, lote: 1 });
    // Por anillos: mientras quede una calle sin mirar pegada al destino, no se va más allá. Dos calles paralelas son dos calles
    // aunque estén a 40 m: la separación grande es solo entre trozos de la misma
    const pon = q => { for (const { x } of L) { if (P.length >= n) break; if (q(x) && P.every(p => p !== x && dist(p.lat, p.lon, x.lat, x.lon) > (p.n === x.n ? 120 : 30))) P.push(x); } };
    let antes = 0; for (const a of [160, 230, 1e9]) { pon(x => !hecho(x) && !x.nunca && lejos(x) / (x.k > 1.6 ? 1.3 : 1) >= antes && lejos(x) / (x.k > 1.6 ? 1.3 : 1) < a); if (P.length >= 5) break; antes = a; }
    if (P.length < 3) pon(x => !x.nunca); if (P.length < 3) pon(() => true);
    return { P: orden(g, P), T };
  }
  // El orden con menos rodeo, empezando por donde estás (y sin arrancar hacia atrás)
  function orden(g, P) {
    let mejor = null, coste = 1e9; const h = g.heading == null ? null : g.heading * Math.PI / 180;
    const ini = p => { const d = dist(g.lat, g.lon, p.lat, p.lon); if (h == null || !d) return d; const e = (p.lon - g.lon) * 111320 * Math.cos(g.lat * Math.PI / 180), n = (p.lat - g.lat) * 110540; return d * (1.4 - .6 * (Math.sin(h) * e + Math.cos(h) * n) / d); };
    const prisa = p => Math.max(0, Math.min(3, p.k || 1) - 1) * .12;   // cada metro que se tarda en llegar a una calle buena cuenta un poco más
    const va = (hecho, queda, c) => {
      if (c >= coste) return; if (!queda.length) { coste = c; mejor = hecho; return; }
      const u = hecho[hecho.length - 1];
      for (const p of queda) { const d = u ? dist(u.lat, u.lon, p.lat, p.lon) : ini(p) + (p.lote ? 0 : P.some(q => q.lote) ? 60 : 0); va([...hecho, p], queda.filter(q => q !== p), c + d * (1 + queda.reduce((s, q) => s + prisa(q), 0))); }
    };
    va([], P, 0); return mejor || [];
  }
  // Por qué trozos pasa de verdad una ruta (para marcarlos como vistos y para saber si la vuelta merece la pena)
  const pasa = (R, T) => T.filter(x => { for (let i = 1; i < R.pts.length; i++) { const [a, b] = R.pts[i - 1], [c, d] = R.pts[i], n = Math.max(1, Math.ceil(dist(a, b, c, d) / 15)); for (let k = 0; k <= n; k++) if (dist(a + (c - a) * k / n, b + (d - b) * k / n, x.lat, x.lon) < 16) return true; } return false; });
  const vistos = (T, visto, t = NOW()) => { for (const x of T) visto[id(x)] = t; };
  function marca(g, T, visto, t = NOW()) { for (const x of T) if (dist(g.lat, g.lon, x.lat, x.lon) < 22) visto[id(x)] = t; }

  window.VoyagerVueltas = { plan, vuelta, pasa, marca, vistos, calles, LIMITE, interiorRutaValida, _t: { horas, pagaMapa, anda, altura, trozos, orden, valora, aprende, gana } };
})();
