// v74 (Jesús, 16/12/2026): ZONAS DE BAJAS EMISIONES. La Voyager no tiene pegatina de la DGT (ya le multaron en Bilbao).
// · zbe-datos.js (tools/zbe/build.py) trae el contorno de cada ZBE de OpenStreetMap y su regla para un coche sin
//   pegatina y de fuera: multa / cuidado / pronto / libre, horario y nota. Se revisa cada mes.
// · forRoute(ruta, salida): por qué ZBE pasa la ruta, a qué hora llegas a cada una y si a esa hora multan.
// · at(lat, lon, t): en qué ZBE estás ahora.
(() => {
  const Z = () => ((window.VOY_ZBE && window.VOY_ZBE.z) || []);
  const DAYS = 'DLMXJVS';   // getDay(): 0 = domingo
  // estado del día (una ZBE «pronto» con fecha pasa sola a «multa» ese día)
  function stOf(z, t) { return z.st === 'pronto' && z.desde && t >= new Date(z.desde + 'T00:00:00').getTime() ? 'multa' : z.st; }
  // ¿se aplica la restricción a esta hora? (sin horario = siempre)
  function inHours(z, t) {
    if (!z.h) return true;
    const d = new Date(t), day = DAYS[d.getDay()], hr = d.getHours() + d.getMinutes() / 60;
    return z.h.some(([ds, a, b]) => ds.includes(day) && hr >= a && hr < b);
  }
  // nada de multas «de verdad» si es libre o pronto; «cuidado» avisa igual que multa pero en naranja
  function verdict(z, t) {
    const st = stOf(z, t), now = inHours(z, t);
    return { st, bites: (st === 'multa' || st === 'cuidado') && now, now };
  }
  function inside(z, lat, lon) {
    const b = z.bb; if (lat < b[0] || lat > b[2] || lon < b[1] || lon > b[3]) return false;
    let c = false;
    for (const r of z.poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ya, xa] = r[i], [yb, xb] = r[j];
      if ((ya > lat) !== (yb > lat) && lon < (xb - xa) * (lat - ya) / (yb - ya) + xa) c = !c;
    }
    return c;
  }
  // carreteras por las que se puede pasar aunque estén dentro (Madrid: M-40, M-50, autovías, radiales)
  const okRef = (z, ref) => !!(z.ok && ref && String(ref).split(/[;,]/).some(x => new RegExp(z.ok).test(x.trim().toUpperCase().replace(/\s+/g, ''))));
  const at = (lat, lon, t = Date.now(), ref = '') => Z().filter(z => inside(z, lat, lon) && !okRef(z, ref)).map(z => Object.assign({ z }, verdict(z, t)));
  // route: { pts, cum, total, dur }. Devuelve [{ z, st, bites, now, at (m), t (ms) }] por orden de paso.
  function forRoute(R, t0 = Date.now()) {
    if (!R || !R.pts || R.pts.length < 2) return [];
    let la0 = 90, la1 = -90, lo0 = 180, lo1 = -180;
    for (const [a, b] of R.pts) { if (a < la0) la0 = a; if (a > la1) la1 = a; if (b < lo0) lo0 = b; if (b > lo1) lo1 = b; }
    const zs = Z().filter(z => !(z.bb[0] > la1 || z.bb[2] < la0 || z.bb[1] > lo1 || z.bb[3] < lo0));
    if (!zs.length) return [];
    const out = [], v = (R.dur && R.total ? R.dur / R.total : 1 / 13) * 1.15;   // con el mismo margen que la hora de llegada
    for (const z of zs) {
      // muestras cada ~40 m; hace falta estar dentro dos muestras seguidas (no cuenta rozar el borde)
      let run = 0, first = null, lastD = -1e9, prev = null, si = 0;
      // los enlaces sin nombre (ramales) entre dos carreteras permitidas cuentan como ellas (M-40 → A-1)
      const refAt = d => {
        if (!R.steps) return ''; while (si + 1 < R.steps.length && R.steps[si + 1].at <= d) si++;
        const s = R.steps[si]; if (s.ref || s.name) return s.ref;
        for (const k of [-1, 1, -2, 2]) { const x = R.steps[si + k]; if (x && x.ref && okRef(z, x.ref)) return x.ref; }
        return '';
      };
      for (let i = 0; i < R.pts.length && !first; i++) {
        const d = R.cum[i];
        const sub = prev && d - lastD > 40 ? Math.min(50, Math.ceil((d - lastD) / 40)) : 1;
        for (let k = 1; k <= sub && !first; k++) {
          const f = sub === 1 ? 1 : k / sub, p = prev && sub > 1 ? [prev[0] + (R.pts[i][0] - prev[0]) * f, prev[1] + (R.pts[i][1] - prev[1]) * f] : R.pts[i];
          const dd = sub > 1 ? lastD + (d - lastD) * f : d;
          if (inside(z, p[0], p[1]) && !okRef(z, refAt(dd))) { run++; if (run >= 2 || i === R.pts.length - 1 || i === 0) first = dd; } else run = 0;
        }
        prev = R.pts[i]; lastD = d;
      }
      if (first == null) continue;
      const t = t0 + first * v * 1000;
      out.push(Object.assign({ z, at: first, t }, verdict(z, t)));
    }
    return out.sort((a, b) => a.at - b.at);
  }
  const horario = z => !z.h ? 'a todas horas' : z.h.map(([d, a, b]) => `${d === 'LMXJV' ? 'L-V' : d === 'LMXJVS' ? 'L-S' : d === 'LMXJVSD' ? 'todos los días' : d === 'S' ? 'sábados' : d} ${a}-${b} h`).join(', ');
  window.VoyagerZBE = { forRoute, at, inside, verdict, horario, list: Z, rev: () => (window.VOY_ZBE || {}).v || '' };
})();
