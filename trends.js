// Tendencias: lo que se va notando con el tiempo, semana a semana (como la app Salud).
// Solo lee los datos guardados (recorridos, batería, suspensión, libro); no guarda nada.
(() => {
  const $ = s => document.querySelector(s);
  const db = () => window.VoyagerDB && window.VoyagerDB.db();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n, d = 0) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d });
  const DAY = 86400000, WEEKS = 12;
  const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  const sum = a => a.reduce((s, x) => s + x, 0);

  // Lunes de la semana de una fecha (ms)
  function weekStart(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); }
  const thisWeek = () => weekStart(Date.now());
  // Reparte valores [t, v] en las últimas WEEKS semanas. agg: 'avg' o 'sum'
  function weekly(pairs, agg = 'avg') {
    const w0 = thisWeek() - (WEEKS - 1) * 7 * DAY, out = Array.from({ length: WEEKS }, () => []);
    pairs.forEach(([t, v]) => { if (v == null || isNaN(v) || t < w0) return; const i = Math.floor((weekStart(t) - w0) / (7 * DAY) + 0.01); if (i >= 0 && i < WEEKS) out[i].push(v); });
    return out.map(a => a.length ? (agg === 'sum' ? sum(a) : avg(a)) : null);
  }
  // Cambio: últimas 4 semanas frente a las 4 anteriores (o lo que haya)
  function change(series) {
    const pts = series.map((v, i) => [i, v]).filter(x => x[1] != null);
    if (pts.length < 2) return null;
    const last = pts.filter(x => x[0] >= WEEKS - 4), prev = pts.filter(x => x[0] < WEEKS - 4 && x[0] >= WEEKS - 8);
    let a, b;
    if (last.length && prev.length) { a = avg(last.map(x => x[1])); b = avg(prev.map(x => x[1])); }
    else { a = pts[pts.length - 1][1]; b = avg(pts.slice(0, -1).map(x => x[1])); }
    if (b == null) return null;
    return { pct: b ? (a - b) / Math.abs(b) * 100 : 0, a, b, span: last.length && prev.length ? 'mes' : 'antes' };
  }

  function spark(series, color) {
    const W = 120, H = 34, P = 3, vals = series.filter(v => v != null);
    if (!vals.length) return '';
    let lo = Math.min(...vals), hi = Math.max(...vals); if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
    const x = i => P + i * (W - 2 * P) / (series.length - 1), y = v => H - P - (v - lo) / (hi - lo) * (H - 2 * P);
    let d = '', pen = false, lastI = -1;
    series.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; lastI = i; });
    const dots = series.map((v, i) => v == null ? '' : `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${i === lastI ? 3 : 1.6}" fill="${color}"/>`).join('');
    return `<svg class="tspark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${dots}</svg>`;
  }

  // Frase: «ha bajado un 5 % este mes». good: 'up' | 'down' | null (neutro)
  // abs: {min, unit, dec} para medir el cambio en unidades (voltios, puntos) en vez de en %
  function phrase(ch, good, what, abs, plural) {
    if (!ch) return { text: 'Aún pocos datos para ver una tendencia.', cls: '' };
    const when = ch.span === 'mes' ? 'este mes' : 'respecto a antes', ha = plural ? 'han' : 'ha';
    const delta = ch.a - ch.b, up = delta > 0, isGood = good == null ? null : (good === 'up') === up;
    const cls = isGood == null ? '' : isGood ? 'ok' : 'warn';
    if (abs) {
      if (Math.abs(delta) < abs.min) return { text: `${what} se ${plural ? 'mantienen' : 'mantiene'} ${plural ? 'estables' : 'estable'}.`, cls: 'ok' };
      return { text: `${what} ${ha} ${up ? 'subido' : 'bajado'} ${num(Math.abs(delta), abs.dec)} ${abs.unit} ${when}.`, cls };
    }
    const p = Math.round(Math.abs(ch.pct));
    if (p < 3) return { text: `${what} se ${plural ? 'mantienen' : 'mantiene'} ${plural ? 'estables' : 'estable'}.`, cls: 'ok' };
    return { text: `${what} ${ha} ${up ? 'subido' : 'bajado'} un ${p} % ${when}.`, cls };
  }

  function card({ icon, title, value, unit, series, ch, good, what, note, alert, abs, plural }) {
    const ph = phrase(ch, good, what, abs, plural);
    const color = alert ? 'var(--bad)' : ph.cls === 'warn' ? 'var(--warn)' : 'var(--accent)';
    return `<div class="card tcard"><div class="thead"><span class="ticon">${icon}</span><b>${esc(title)}</b></div>
      <div class="tbody"><div><span class="tval">${value == null ? '—' : value}</span> <small>${esc(unit || '')}</small></div>${spark(series, color)}</div>
      <div class="hint tph ${alert ? 'bad' : ph.cls}">${alert ? esc(alert) : esc(ph.text)}</div>${note ? `<div class="hint">${esc(note)}</div>` : ''}</div>`;
  }

  function build() {
    const d = db(); if (!d) return '';
    const trips = (d.trips || []).filter(t => t.start);
    const bat = d.battery || [];
    const cards = [];
    const lastOf = s => { for (let i = s.length - 1; i >= 0; i--) if (s[i] != null) return s[i]; return null; };

    // 1. Batería al arrancar
    const crank = weekly(bat.filter(b => b.crank != null).map(b => [b.t, b.crank]));
    const rest = bat.find(b => b.rest != null), run = bat.find(b => b.run != null), cl = lastOf(crank);
    cards.push(card({ icon: '🔋', title: 'Batería al arrancar', value: cl != null ? num(cl, 1) : null, unit: 'V (lo más bajo)', series: crank, ch: change(crank), good: 'up', what: 'La tensión al arrancar', abs: { min: 0.2, unit: 'V', dec: 1 },
      alert: cl != null && cl < 9.6 ? 'Baja mucho al arrancar: la batería empieza a flojear.' : rest && rest.rest < 12.4 ? `Con el coche parado tenía ${num(rest.rest, 1)} V: algo baja.` : run && (run.run < 13.5 || run.run > 14.8) ? `En marcha carga ${num(run.run, 1)} V: que miren el alternador.` : null,
      note: bat.length ? `Parado ${rest ? num(rest.rest, 1) + ' V' : '—'} · en marcha ${run ? num(run.run, 1) + ' V' : '—'}` : 'Conecta el OBD antes de arrancar para medirla.' }));

    // 2. Consumo
    let cal = 1; try { cal = window.VoyagerApp.officialFuel().cal || 1; } catch {}
    const cons = weekly(trips.filter(t => t.fuelL && t.km >= 2).map(t => [t.start, t.fuelL * cal / t.km * 100]));
    cards.push(card({ icon: '⛽', title: 'Consumo', value: lastOf(cons) != null ? num(lastOf(cons), 1) : null, unit: 'L/100 km', series: cons, ch: change(cons), good: 'down', what: 'Tu consumo', note: 'Estimado viaje a viaje y ajustado a tus repostajes (consumo oficial en Coche).' }));

    // 3. Ralentí
    const idle = weekly(trips.filter(t => t.an && t.an.idleRpm).map(t => [t.start, t.an.idleRpm]));
    const sd = trips.find(t => t.an && t.an.idleSd != null), il = lastOf(idle);
    cards.push(card({ icon: '〰️', title: 'Ralentí', value: il != null ? num(il) : null, unit: 'rpm', series: idle, ch: change(idle), good: null, what: 'El ralentí',
      alert: il != null && (il < 750 || il > 1000) ? 'El ralentí está fuera de lo normal (unas 860 rpm).' : sd && sd.an.idleSd > 40 ? 'El ralentí baila en los últimos recorridos.' : null,
      note: 'Lo normal en tu coche: unas 860 rpm y estable.' }));

    // 4. Embrague: cuánto avanza el coche al acelerar frente a ir constante (0 % = perfecto)
    const slipOf = t => { if (!t.an || !t.an.gearRatio) return null; const v = Object.values(t.an.gearRatio).filter(x => x.cruise && x.accel && x.na >= 5).map(x => (x.accel / x.cruise - 1) * 100); return v.length ? Math.min(...v) : null; };
    const slip = weekly(trips.map(t => [t.start, slipOf(t)]));
    const sl = lastOf(slip);
    const slipCh = change(slip);
    cards.push(card({ icon: '⚙️', title: 'Embrague', value: sl != null ? (sl < -3 ? num(-sl, 0) + ' %' : 'Bien') : null, unit: sl != null && sl < -3 ? 'de pérdida al acelerar' : '', series: slip, ch: slipCh, good: 'up', what: 'El agarre del embrague', abs: { min: 1.5, unit: 'puntos', dec: 0 },
      alert: sl != null && sl < -6 ? 'Al acelerar, el motor sube más de lo que avanza el coche: puede patinar.' : null, note: 'Se cambió en agosto de 2025.' }));

    // 5. Suspensión (lo que bota en los mismos baches; 1 = igual que al principio)
    const S = (d.car && d.car.susp) || [];
    const susp = weekly(S.map(x => [x.t, x.r])), su = lastOf(susp);
    cards.push(card({ icon: '🛞', title: 'Suspensión', value: su != null ? (su > 1.05 ? '+' + num((su - 1) * 100) + ' %' : 'Normal') : null, unit: su != null && su > 1.05 ? 'más rebote' : '', series: susp, ch: change(susp), good: 'down', what: 'El rebote en los baches',
      alert: su != null && su > 1.25 ? 'Bota bastante más que antes: revisar amortiguadores.' : null, note: 'Compara el rebote en los mismos baches de siempre.' }));

    // 6. Vibración con el coche parado
    const vib = weekly(trips.filter(t => t.an && t.an.vib != null).map(t => [t.start, t.an.vib]));
    cards.push(card({ icon: '📳', title: 'Vibración parado', value: lastOf(vib) != null ? num(lastOf(vib), 2) : null, unit: 'm/s²', series: vib, ch: change(vib), good: 'down', what: 'La vibración al ralentí', note: 'Con el iPhone/iPad bien sujeto en su soporte.' }));

    // 7. Km por semana
    const km = weekly(trips.map(t => [t.start, +t.km || 0]), 'sum');
    const kmSeries = km.map((v, i) => v == null && i >= km.findIndex(x => x != null) && km.findIndex(x => x != null) >= 0 ? 0 : v);
    cards.push(card({ icon: '🛣️', title: 'Km por semana', value: lastOf(kmSeries) != null ? num(lastOf(kmSeries)) : null, unit: 'km esta semana', series: kmSeries, ch: change(kmSeries), good: null, what: 'Los km que haces', plural: true, note: 'Solo los recorridos grabados.' }));

    // 8. Conducción suave: frenazos + acelerones cada 100 km
    const harsh = weekly(trips.filter(t => t.an && t.km >= 2).map(t => [t.start, ((t.an.ev.brake || 0) + (t.an.ev.accel || 0)) / t.km * 100]));
    const hl = lastOf(harsh);
    cards.push(card({ icon: '🧘', title: 'Conducción suave', value: hl != null ? num(hl, 1) : null, unit: 'frenazos y acelerones / 100 km', series: harsh, ch: change(harsh.map(v => v == null ? null : v + 1)), good: 'down', what: 'Los frenazos y acelerones', plural: true }));

    // 9. Parado con el motor en marcha
    const idleEur = weekly(trips.filter(t => t.an).map(t => [t.start, t.an.idleEur || 0]), 'sum');
    cards.push(card({ icon: '⏱️', title: 'Parado con el motor en marcha', value: lastOf(idleEur) != null ? num(lastOf(idleEur), 2) : null, unit: '€ esta semana', series: idleEur, ch: change(idleEur.map(v => v == null ? null : v + 0.01)), good: 'down', what: 'Lo que gastas parado' }));

    // 10. Gasto por mes (libro)
    const months = Array.from({ length: 6 }, (_, i) => { const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() - 5 + i); return x.toISOString().slice(0, 7); });
    const spend = months.map(m => sum((d.log || []).filter(e => e.cost && String(e.date).slice(0, 7) === m).map(e => +e.cost)));
    const prevAvg = avg(spend.slice(0, -1).filter(v => v > 0));
    const sp = spend[spend.length - 1];
    cards.push(card({ icon: '💶', title: 'Gasto del mes', value: num(sp, 0), unit: '€ este mes', series: spend, ch: null, good: null, what: 'El gasto',
      alert: null, note: prevAvg ? `Media de los meses anteriores: ${num(prevAvg, 0)} €.` : 'Gasoil, taller y compras apuntadas en el Libro.' }).replace('Aún pocos datos para ver una tendencia.', sp && prevAvg ? (sp > prevAvg * 1.2 ? `Llevas un ${Math.round((sp / prevAvg - 1) * 100)} % más que la media.` : sp < prevAvg * 0.8 ? 'Vas por debajo de la media.' : 'En la media de los últimos meses.') : 'Aún pocos meses apuntados.'));

    const first = trips.length ? Math.min(...trips.map(t => t.start)) : null;
    return `<div class="card"><b>Tendencias</b><div class="hint">Lo que se va notando con el tiempo, semana a semana (últimas ${WEEKS} semanas).${first ? ` Datos desde el ${new Date(first).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}.` : ''} Las alertas en rojo van primero.</div></div>
      <div class="cards tcards">${cards.sort((a, b) => (b.includes('tph bad') ? 1 : 0) - (a.includes('tph bad') ? 1 : 0)).join('')}</div>`;
  }

  function render() { const el = $('#trends'); if (el) el.innerHTML = build(); }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.tabs button[data-tab="tendencias"]'); if (b) render(); });
  window.addEventListener('voyager-shape', render);
  window.VoyagerTrends = { render, _t: { weekly, change, phrase } };
  render();
})();
