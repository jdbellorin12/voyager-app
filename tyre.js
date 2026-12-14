// Vigilancia de la rueda delantera derecha: se gasta más que las otras y tiene la rótula medio suelta.
// Jesús cree que es por las rotondas (en España se giran hacia la izquierda y la que más carga es la
// rueda de fuera: la delantera derecha). Aquí se juntan las pistas para ver si tiene razón y si va a más:
//  - Carga en las curvas: cuánto empujan las curvas a izquierdas (cargan la derecha) frente a las de derechas.
//  - Rotondas al día.
//  - Golpes de la rótula (sounds.js).
//  - La presión: Jesús siempre hincha con la máquina que las deja a 2,5 bar (un toque para apuntarlo) y la app
//    ESTIMA cómo van las cuatro ruedas con los días, la temperatura, los km, las curvas y los golpes (v62).
//    Aviso a las 3 semanas sin mirarla. Sin milímetros de dibujo: Jesús no los mide.
// Todo va a tus datos privados (db.car.tyreDays, db.car.tyreChecks).
(() => {
  const $ = s => document.querySelector(s);
  const NOW = () => Date.now();
  const DB = () => window.VoyagerDB;
  const db = () => DB() && DB().db();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d = 1) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d });
  const angDiff = (a, b) => ((a - b) % 360 + 540) % 360 - 180;
  const PRESSURE = 2.5;   // la pegatina del coche
  const CHECK_DAYS = 21;  // aviso: 3 semanas sin mirar la presión (Jesús, 13/12/2026)

  // ---------------------------------------------------------------- Carga en las curvas
  // Fuerza hacia fuera en la curva ≈ velocidad × lo que gira por segundo. Se suma (m/s² × segundos) cuando pasa
  // de 1 m/s², que es una curva de verdad (en recta y cambios de carril no llega).
  let prev = null, inRo = false, saveT = 0;
  function day() {
    const d = db(); if (!d) return null;
    const k = DB().today(), D = d.car.tyreDays || (d.car.tyreDays = []);
    let x = D.find(e => e.d === k); if (!x) { x = { d: k, L: 0, R: 0, ro: 0, km: 0 }; D.push(x); if (D.length > 180) D.shift(); }
    return x;
  }
  window.addEventListener('voyager-gps', e => {
    const g = e.detail; if (!g) return;
    const t = g.t || NOW(), ms = g.ms != null ? g.ms : (g.speed != null ? g.speed / 3.6 : null);
    const p = prev; prev = { t, h: g.heading, ms };
    if (!p || ms == null || ms < 2) return;
    const dt = (t - p.t) / 1000; if (dt <= 0 || dt > 4) return;
    const x = day(); if (!x) return;
    x.km = Math.round((x.km + ms * dt / 1000) * 100) / 100;
    // giro por segundo: giroscopio si está, si no el rumbo del GPS
    const tr = window.VoyagerTurn && window.VoyagerTurn.turnRate ? window.VoyagerTurn.turnRate() : null;
    let w = tr != null ? tr : (p.h != null && g.heading != null ? angDiff(g.heading, p.h) / dt : null);   // + = derecha
    if (w == null || Math.abs(w) > 60) return;
    const lat = ms * Math.abs(w) * Math.PI / 180;
    if (lat > 1) { if (w < 0) x.L = Math.round((x.L + lat * dt) * 10) / 10; else x.R = Math.round((x.R + lat * dt) * 10) / 10; }
    // rotondas: se cuenta al entrar
    const ro = !!(window.VoyagerTurn && window.VoyagerTurn.inRoundabout && window.VoyagerTurn.inRoundabout());
    if (ro && !inRo) x.ro++;
    inRo = ro;
    if (NOW() - saveT > 60000) { saveT = NOW(); DB().save(); }
  });

  // ---------------------------------------------------------------- Resumen
  function sum(days) {
    const d = db(), D = (d && d.car.tyreDays) || [], from = new Date(NOW() - days * 864e5).toISOString().slice(0, 10);
    return D.filter(e => e.d >= from).reduce((a, e) => ({ L: a.L + e.L, R: a.R + e.R, ro: a.ro + e.ro, km: a.km + e.km }), { L: 0, R: 0, ro: 0, km: 0 });
  }
  function knocks(days) { const d = db(); return ((d && d.car.knocks) || []).filter(k => NOW() - k.t < days * 864e5).length; }
  // ---------------------------------------------------------------- Presión estimada (v62)
  // No hay sensores en las ruedas: es una ESTIMACIÓN a partir de la última vez que las hinchaste.
  //  · Con los días: una rueda pierde sola unos 0,08 bar al mes (goma y válvula; algo más en un coche con años).
  //  · Con los km: calentarse y enfriarse y los baches suman ~0,02 bar cada 1.000 km.
  //  · Carga: las delanteras llevan el motor (+10 %); las curvas a la izquierda (rotondas) cargan las derechas y
  //    la delantera derecha recibe además los golpes de la rótula (+0,005 bar por golpe).
  //  · Temperatura: el aire de dentro se encoge con el frío: ~0,12 bar menos por cada 10 °C menos que al hincharla.
  const LEAK_MONTH = 0.08, LEAK_KKM = 0.02, PER_C = 0.012, KNOCK = 0.005;
  const checks = () => ((db() && db().car.tyreChecks) || []).filter(c => c.p != null);
  function tempNow() {
    const w = window.Car3D && window.Car3D.weather && window.Car3D.weather();
    if (w && w.temp != null && !w.old) { try { localStorage.setItem('voyager.lastTemp', JSON.stringify({ t: NOW(), v: w.temp })); } catch {} return w.temp; }
    try { const o = JSON.parse(localStorage.getItem('voyager.lastTemp')); if (o && NOW() - o.t < 6 * 3600e3) return o.v; } catch {}
    return null;
  }
  function estimate() {
    const C = checks(), last = C[C.length - 1]; if (!last) return null;
    const days = (NOW() - last.t) / 864e5, from = new Date(last.t).toISOString().slice(0, 10);
    const D = ((db().car.tyreDays) || []).filter(e => e.d >= from);
    const s = D.reduce((a, e) => ({ L: a.L + e.L, R: a.R + e.R, km: a.km + e.km }), { L: 0, R: 0, km: 0 });
    const odo = DB().km && DB().km(), km = last.km && odo && odo > last.km ? odo - last.km : s.km;
    const tot = s.L + s.R, right = tot > 20 ? s.L / tot : 0.5;          // parte de las curvas que carga las derechas
    const knocks = ((db().car.knocks) || []).filter(k => k.t > last.t).length;
    const T = tempNow(), dT = T != null && last.temp != null ? T - last.temp : 0;
    const base = LEAK_MONTH * days / 30 + LEAK_KKM * km / 1000;
    const side = r => 1 + (r ? Math.max(0, right - 0.5) : Math.max(0, 0.5 - right));
    const p = (f, extra = 0) => Math.round((last.p - base * f - extra + PER_C * dT) * 100) / 100;
    const w = { fl: p(1.1 * side(false)), fr: p(1.1 * side(true), knocks * KNOCK), rl: p(side(false)), rr: p(side(true)) };
    return { days, km, T, dT, right, knocks, last, w, low: Math.min(w.fl, w.fr, w.rl, w.rr) };
  }

  function warnings() {
    const out = [], last = checks().slice(-1)[0];
    if (!last || NOW() - last.t > CHECK_DAYS * 864e5) out.push(`Toca pasar por la máquina de las ruedas${last ? `: la última vez fue hace ${Math.round((NOW() - last.t) / 864e5)} días` : ''}.`);
    const e = estimate();
    if (e && e.low < PRESSURE - 0.25) out.push(`Por la estimación, alguna rueda puede ir ya por ${fmt(e.low)} bar (lo suyo es ${fmt(PRESSURE)}).`);
    if (last && !last.all && last.p < PRESSURE - 0.2) out.push(`La presión de la delantera derecha estaba baja (${fmt(last.p)} bar; la pegatina dice ${fmt(PRESSURE)}).`);
    const k4 = knocks(28), k8 = knocks(56) - k4;
    if (k8 >= 5 && k4 > k8 * 1.5) out.push(`Los golpes de la rótula van a más (${k4} en 4 semanas, antes ${k8}).`);
    return out;
  }

  // ---------------------------------------------------------------- Tarjeta
  function render() {
    const el = $('#tyreInfo'); if (!el) return;
    const d = db(); if (!d) return;
    const s = sum(30), tot = s.L + s.R, share = tot > 20 ? Math.round(s.L / tot * 100) : null;
    const e = estimate(), cls = v => v < PRESSURE - 0.25 ? 'bad' : v < PRESSURE - 0.12 ? 'warn' : '';
    const cell = (v, n) => `<div class="tyw ${cls(v)}"><b>${fmt(v, 2)}</b><small>${n}</small></div>`;
    el.innerHTML = warnings().map(x => `<div class="warn">⚠ ${esc(x)}</div>`).join('')
      + (e ? `<div><b>Presión estimada ahora</b> (no hay sensores: es un cálculo)</div>
          <div class="tygrid">${cell(e.w.fl, 'del. izq.')}${cell(e.w.fr, 'del. dcha.')}${cell(e.w.rl, 'tras. izq.')}${cell(e.w.rr, 'tras. dcha.')}</div>
          <div class="dsmall">Hinchadas a ${fmt(e.last.p)} bar el ${new Date(e.last.t).toLocaleDateString('es-ES')} (hace ${Math.round(e.days)} días) · ${fmt(e.km, 0)} km desde entonces`
          + (e.T != null && e.last.temp != null ? ` · ${Math.round(e.T)} °C ahora, ${Math.round(e.last.temp)} °C al hincharlas` : '')
          + (e.knocks ? ` · ${e.knocks} golpes de la rótula` : '') + `.</div>` : '<div>Aún no has apuntado cuándo las hinchaste.</div>')
      + `<button type="button" id="tyFull" class="primary">✅ Hinchadas a ${fmt(PRESSURE)} bar (la máquina)</button>`
      + `<div>🔄 Últimos 30 días: ${s.ro} rotondas en ${fmt(s.km, 0)} km.`
      + (share != null ? ` De la fuerza en las curvas, <b>${share} %</b> carga la rueda derecha (curvas a la izquierda, como las rotondas)${share >= 60 ? ': tu teoría cuadra' : share <= 50 ? ': no parece que sea por las curvas' : ''}.` : ' Aún hay pocas curvas para sacar conclusiones.') + `</div>`
      + `<div>🔩 Golpes de la rótula: ${knocks(28)} en las últimas 4 semanas.</div>`
      + `<details class="tyre-add"><summary>Apuntar otra presión</summary>
          <label>Presión (bar) <input id="tyP" type="text" inputmode="decimal" placeholder="${fmt(PRESSURE)}"></label>
          <label>Nota <input id="tyNote" type="text" placeholder="p. ej. la delantera derecha estaba más baja"></label>
          <button type="button" id="tySave" class="primary">Guardar</button></details>`;
    const add = c => { const T = tempNow(); Object.assign(c, { t: NOW(), km: Math.round(DB().km() || 0) || null }, T != null ? { temp: Math.round(T) } : {});
      d.car.tyreChecks = [...(d.car.tyreChecks || []), c].slice(-100); DB().save(); render(); };
    $('#tyFull').onclick = () => add({ p: PRESSURE, all: true });
    $('#tySave').onclick = () => {
      const v = parseFloat(String($('#tyP').value).replace(',', '.')), note = $('#tyNote').value.trim() || undefined;
      if (!isFinite(v) && !note) return;
      add({ p: isFinite(v) ? v : null, all: true, note });
    };
  }
  // ---------------------------------------------------------------- Apuntar «hinchadas» en un toque (v64)
  // Jesús (14/12/2026): con prisas en la calle no encontraba dónde apuntarlo. Ahora:
  //  · en «Coche», arriba, el icono de las ruedas: un toque pregunta y el segundo lo apunta;
  //  · en «Conducir», parado en una gasolinera (o parado cuando ya toca mirarlas), sale un botón grande.
  function quickFull() {
    const d = db(); if (!d) return false;
    const T = tempNow(), c = Object.assign({ t: NOW(), km: Math.round(DB().km() || 0) || null, p: PRESSURE, all: true }, T != null ? { temp: Math.round(T) } : {});
    d.car.tyreChecks = [...(d.car.tyreChecks || []), c].slice(-100); DB().save(); render(); return true;
  }
  function due() {
    const e = estimate(); if (!e) return true;
    return e.days >= CHECK_DAYS || e.low < PRESSURE - 0.2;
  }
  let chip = null, stopT = 0, hideUntil = 0, shownAt = 0;
  function chipEl() {
    if (chip) return chip;
    const dash = $('#dash'); if (!dash) return null;
    chip = document.createElement('div'); chip.id = 'tyQuick'; chip.hidden = true;
    chip.innerHTML = '<button type="button" class="tyq-ok">🛞 ✅ Ruedas hinchadas a 2,5</button><button type="button" class="tyq-x" aria-label="Ahora no">✕</button>';
    dash.appendChild(chip);
    chip.querySelector('.tyq-ok').onclick = () => { quickFull(); chip.querySelector('.tyq-ok').textContent = '✅ Apuntado'; hideUntil = NOW() + 6 * 3600e3; setTimeout(() => { chip.hidden = true; chip.querySelector('.tyq-ok').textContent = '🛞 ✅ Ruedas hinchadas a 2,5'; }, 1800); };
    chip.querySelector('.tyq-x').onclick = () => { chip.hidden = true; hideUntil = NOW() + 2 * 3600e3; };
    return chip;
  }
  window.addEventListener('voyager-gps', e => {
    const g = e.detail; if (!g) return;
    const kmh = g.speed != null ? g.speed : (g.ms != null ? g.ms * 3.6 : null); if (kmh == null) return;
    const el = chipEl(); if (!el) return;
    if (kmh > 8) { stopT = 0; if (!el.hidden && NOW() - shownAt > 3000) el.hidden = true; return; }
    if (kmh > 2) return;
    if (!stopT) stopT = NOW();
    if (!el.hidden || NOW() < hideUntil) return;
    const station = window.Car3D && window.Car3D.road && window.Car3D.road() === 'gasolinera';
    const still = (NOW() - stopT) / 1000;
    if ((station && still >= 15) || (due() && still >= 25)) {
      el.querySelector('.tyq-ok').textContent = station ? '🛞 ✅ Ruedas hinchadas a 2,5' : '🛞 ¿Ya las has hinchado? ✅ Sí, a 2,5';
      el.hidden = false; shownAt = NOW();
    }
  });

  window.VoyagerTyre = { render, warnings, sum, estimate, quickFull, due };
  if (DB()) DB().render();   // la app ya pintó antes de cargar esto
})();
