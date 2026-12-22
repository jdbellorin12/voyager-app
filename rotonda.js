// v83 (Jesús 22/12/2026): ROTONDAS CON SU FORMA REAL. En vez de un círculo con un número, se dibuja la rotonda
// que tienes delante tal como es (redonda, alargada, en forma de lágrima…), con todas sus calles, puesta como la
// ves tú al llegar (vienes de abajo) y con tu camino marcado. Así no hay que ir contando salidas.
// De dónde sale: 1) del mapa guardado en el aparato (turn.js); 2) si ahí no está, de la propia ruta, que trae la
// curva exacta que vas a hacer y las calles por las que pasas; el resto del círculo se completa.
(() => {
  const rad = x => x * Math.PI / 180, deg = x => x * 180 / Math.PI;
  const angDiff = (a, b) => ((a - b + 540) % 360) - 180;
  const isIn = s => !!s && /roundabout|rotary/.test(s.type) && !/^exit/.test(s.type);

  // Trozo de la ruta entre dos distancias, en metros sobre un plano centrado en (la0, lo0): x = este, y = norte
  const plane = (la0, lo0) => { const kx = 111320 * Math.cos(rad(la0)), ky = 110540; return (la, lo) => [(lo - lo0) * kx, (la - la0) * ky]; };
  function cut(R, a, b, P) {
    const at = d => { let i = 1; while (i < R.cum.length - 1 && R.cum[i] < d) i++; const l = R.cum[i] - R.cum[i - 1], t = l ? Math.max(0, Math.min(1, (d - R.cum[i - 1]) / l)) : 0;
      return P(R.pts[i - 1][0] + t * (R.pts[i][0] - R.pts[i - 1][0]), R.pts[i - 1][1] + t * (R.pts[i][1] - R.pts[i - 1][1])); };
    a = Math.max(0, a); b = Math.min(R.total, b);
    const out = [at(a)]; for (let i = 0; i < R.pts.length; i++) if (R.cum[i] > a + 0.5 && R.cum[i] < b - 0.5) out.push(P(R.pts[i][0], R.pts[i][1])); out.push(at(b)); return out;
  }
  // Círculo que mejor pasa por unos puntos (mínimos cuadrados)
  function fit(pts) {
    let sx = 0, sy = 0, n = pts.length; if (n < 3) return null;
    for (const p of pts) { sx += p[0]; sy += p[1]; } const mx = sx / n, my = sy / n;
    let uu = 0, vv = 0, uv = 0, uuu = 0, vvv = 0, uvv = 0, vuu = 0;
    for (const p of pts) { const u = p[0] - mx, v = p[1] - my; uu += u * u; vv += v * v; uv += u * v; uuu += u * u * u; vvv += v * v * v; uvv += u * v * v; vuu += v * u * u; }
    const D = uu * vv - uv * uv; if (Math.abs(D) < 1e-6) return null;
    const a = (uuu + uvv) / 2, b = (vvv + vuu) / 2, uc = (a * vv - b * uv) / D, vc = (b * uu - a * uv) / D;
    return { c: [uc + mx, vc + my], r: Math.sqrt(uc * uc + vc * vc + (uu + vv) / n) };
  }

  // Datos del dibujo de la rotonda del paso i de la ruta: { ring:[trazos], arms:[trazos], path, c, r, head, turn }
  function shape(R, i, map) {
    const s = R.steps[i]; if (!isIn(s) || s.lat == null) return null;
    const next = R.steps[i + 1], P = plane(s.lat, s.lon), a = s.at, b = next ? next.at : s.at + s.dist;
    const arc = cut(R, a, Math.max(a + 1, b), P);
    let ring = [], arms = [], c = null, r = 0;
    const m = map && map(s.lat, s.lon);
    if (m && m.ring.length) {
      ring = m.ring.map(w => w.map(p => P(p[0], p[1]))); arms = m.arms.map(w => w.map(p => P(p[0], p[1])));
      const all = ring.flat(); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of all) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
      c = [(x0 + x1) / 2, (y0 + y1) / 2]; r = Math.max(...all.map(p => Math.hypot(p[0] - c[0], p[1] - c[1])));
    } else {
      // sin mapa: el círculo que marca tu propia curva; las rotondas giran a izquierdas, así que el centro queda a la izquierda
      const f = arc.length >= 3 && b - a > 12 ? fit(arc) : null;
      const h0 = s.bAfter != null ? s.bAfter : s.bBefore || 0;
      if (f && f.r > 5 && f.r < 90) { c = f.c; r = f.r; } else { r = 14; c = [Math.sin(rad(h0 - 90)) * r, Math.cos(rad(h0 - 90)) * r]; }
      const ci = []; for (let k = 0; k <= 48; k++) ci.push([c[0] + r * Math.cos(k * Math.PI / 24), c[1] + r * Math.sin(k * Math.PI / 24)]);
      ring = [ci];
      for (const x of (s.xs || []).concat(next && next.xs ? next.xs.slice(0, 1) : [])) x.b.forEach(bb => {   // calles que cortan el anillo
        const q = P(x.lat, x.lon), u = [q[0] - c[0], q[1] - c[1]], ou = (deg(Math.atan2(u[0], u[1])) + 360) % 360;
        if (Math.abs(angDiff(bb, ou)) < 65) arms.push([q, [q[0] + Math.sin(rad(bb)) * 60, q[1] + Math.cos(rad(bb)) * 60]]);
      });
    }
    const lead = Math.max(18, r * 0.9), path = cut(R, a - lead, b + lead, P);
    // rumbo con el que llegas (se mira un poco antes: justo a la entrada las calles se tuercen a la derecha)
    const pre = cut(R, a - Math.max(30, r), a - Math.min(8, r / 2), P), p0 = pre[0], p1 = pre[pre.length - 1];
    const inA = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 4 ? deg(Math.atan2(p1[0] - p0[0], p1[1] - p0[1])) : s.bBefore || 0;
    const post = cut(R, b + Math.min(8, r / 2), b + Math.max(30, r), P), q0 = post[0], q1 = post[post.length - 1];
    const outA = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) > 4 ? deg(Math.atan2(q1[0] - q0[0], q1[1] - q0[1])) : next && next.bAfter != null ? next.bAfter : inA;
    // hacia dónde sales: el sitio del anillo por el que sales y la dirección de la calle, a medias
    const ex = arc[arc.length - 1], pos = deg(Math.atan2(ex[0] - c[0], ex[1] - c[1]));
    let t1 = angDiff(outA, inA), t2 = angDiff(pos, inA); if (Math.abs(t1 - t2) > 180) t2 += t1 > t2 ? 360 : -360;
    let turn = angDiff((t1 + t2) / 2, 0);
    // un trozo largo de anillo con salida «a la derecha» es en realidad casi la vuelta entera: cuenta como izquierda
    if (turn > 100 && r > 0 && (b - a) > r * 3.4) turn -= 360;
    return { ring, arms, path, c, r, head: inA, turn };
  }
  // En palabras, según el ángulo de verdad (no según el número de salida)
  function words(t) {
    const a = Math.abs(t), side = t < 0 ? 'izquierda' : 'derecha';
    if (a < 28) return 'Sigue recto';
    if (a < 55) return `Casi recto, a la ${side}`;
    if (a <= 145) return `A la ${side}`;
    if (a < 165 && t < 0) return 'Casi la vuelta entera';
    return 'Da la vuelta';
  }
  function svg(D, cls) {
    const S = 100, view = D.r + Math.max(14, D.r * 0.55), k = S / 2 / view, h = rad(D.head), co = Math.cos(h), si = Math.sin(h);
    const T = p => { const x = p[0] - D.c[0], y = p[1] - D.c[1]; return [S / 2 + (x * co - y * si) * k, S / 2 - (x * si + y * co) * k]; };   // tu marcha, hacia arriba
    const line = w => 'M' + w.map(p => T(p).map(v => v.toFixed(1)).join(' ')).join('L');
    // tu camino, cortado en el borde del dibujo para que la punta de la flecha se vea entera
    const lim = S / 2 - 9, inside = p => Math.hypot(p[0] - S / 2, p[1] - S / 2) <= lim;
    const pts = D.path.map(T); let i1 = pts.length - 1, i0 = 0;
    const mid = pts.reduce((b, p, i) => { const d = Math.hypot(p[0] - S / 2, p[1] - S / 2); return d < b[1] ? [i, d] : b; }, [0, Infinity])[0];
    for (let i = mid; i < pts.length; i++) if (!inside(pts[i])) { i1 = i; break; }
    for (let i = mid; i >= 0; i--) if (!inside(pts[i])) { i0 = i; break; }
    const clip = (a, b) => { if (inside(b)) return b; let lo = 0, hi = 1; for (let n = 0; n < 12; n++) { const m = (lo + hi) / 2, q = [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m]; if (inside(q)) lo = m; else hi = m; } return [a[0] + (b[0] - a[0]) * lo, a[1] + (b[1] - a[1]) * lo]; };
    const way = pts.slice(i0, i1 + 1); if (way.length < 2) return '';
    way[way.length - 1] = clip(way[way.length - 2], way[way.length - 1]);
    const e = way[way.length - 1]; let q = way[0]; for (let i = way.length - 2; i >= 0; i--) if (Math.hypot(way[i][0] - e[0], way[i][1] - e[1]) > 5) { q = way[i]; break; }
    const A = Math.atan2(e[1] - q[1], e[0] - q[0]), tip = (d, w) => `${(e[0] + Math.cos(A) * d - Math.sin(A) * w).toFixed(1)} ${(e[1] + Math.sin(A) * d + Math.cos(A) * w).toFixed(1)}`;
    const w = 'M' + way.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L');
    return `<svg viewBox="0 0 100 100" class="${cls || 'navro'}" fill="none" stroke-linecap="round" stroke-linejoin="round">`
      + `<g stroke="currentColor" opacity=".36"><path stroke-width="8" d="${D.arms.map(line).join('')}"/><path stroke-width="10" d="${D.ring.map(line).join('')}"/></g>`
      + `<path class="rohalo" stroke-width="15" d="${w}"/><path class="roway" stroke-width="10" d="${w}"/><path class="rotip" d="M${tip(9, 0)}L${tip(-5, 11)}L${tip(-5, -11)}Z"/></svg>`;
  }
  window.VoyagerRotonda = { shape, words, svg, isIn };
})();
