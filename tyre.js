// Vigilancia de la rueda delantera derecha: se gasta más que las otras y tiene la rótula medio suelta.
// Jesús cree que es por las rotondas (en España se giran hacia la izquierda y la que más carga es la
// rueda de fuera: la delantera derecha). Aquí se juntan las pistas para ver si tiene razón y si va a más:
//  - Carga en las curvas: cuánto empujan las curvas a izquierdas (cargan la derecha) frente a las de derechas.
//  - Rotondas al día.
//  - Golpes de la rótula (sounds.js).
//  - Lo que mides tú: la presión, con recordatorio cada mes (v62: sin milímetros de dibujo, Jesús no los mide).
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
  const CHECK_DAYS = 30;  // recordatorio para mirar la rueda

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
  function warnings() {
    const out = [], d = db(); if (!d) return out;
    const C = (d.car.tyreChecks || []).filter(c => c.p != null), last = C[C.length - 1];
    if (!last || NOW() - last.t > CHECK_DAYS * 864e5) out.push(`Toca mirar la rueda delantera derecha (la presión)${last ? `: la última vez fue hace ${Math.round((NOW() - last.t) / 864e5)} días` : ''}.`);
    if (last && last.p != null && last.p < PRESSURE - 0.2) out.push(`La presión de la delantera derecha estaba baja (${fmt(last.p)} bar; la pegatina dice ${fmt(PRESSURE)}).`);
    const k4 = knocks(28), k8 = knocks(56) - k4;
    if (k8 >= 5 && k4 > k8 * 1.5) out.push(`Los golpes de la rótula van a más (${k4} en 4 semanas, antes ${k8}).`);
    return out;
  }

  // ---------------------------------------------------------------- Tarjeta
  function render() {
    const el = $('#tyreInfo'); if (!el) return;
    const d = db(); if (!d) return;
    const s = sum(30), tot = s.L + s.R, share = tot > 20 ? Math.round(s.L / tot * 100) : null;
    const C = (d.car.tyreChecks || []).filter(c => c.p != null), last = C[C.length - 1];
    el.innerHTML = warnings().map(x => `<div class="warn">⚠ ${esc(x)}</div>`).join('')
      + `<div>🔄 Últimos 30 días: ${s.ro} rotondas en ${fmt(s.km, 0)} km.`
      + (share != null ? ` De la fuerza en las curvas, <b>${share} %</b> carga la rueda derecha (curvas a la izquierda, como las rotondas)${share >= 60 ? ': tu teoría cuadra' : share <= 50 ? ': no parece que sea por las curvas' : ''}.` : ' Aún hay pocas curvas para sacar conclusiones.') + `</div>`
      + `<div>🔩 Golpes de la rótula: ${knocks(28)} en las últimas 4 semanas.</div>`
      + (last ? `<div>📏 Última presión (${new Date(last.t).toLocaleDateString('es-ES')}${last.km ? `, ${last.km.toLocaleString('es-ES')} km` : ''}): ${fmt(last.p)} bar</div>` : '')
      + `<details class="tyre-add"><summary>Apuntar la presión</summary>
          <label>Presión delantera derecha (bar) <input id="tyP" type="text" inputmode="decimal" placeholder="${fmt(PRESSURE)}"></label>
          <label>Nota <input id="tyNote" type="text" placeholder="p. ej. desgaste por el borde de fuera"></label>
          <button type="button" id="tySave" class="primary">Guardar</button></details>`;
    $('#tySave').onclick = () => {
      const n = id => { const v = parseFloat(String($(id).value).replace(',', '.')); return isFinite(v) ? v : null; };
      const c = { t: NOW(), km: Math.round(DB().km() || 0) || null, p: n('#tyP'), note: $('#tyNote').value.trim() || undefined };
      if (c.p == null && !c.note) return;
      d.car.tyreChecks = [...(d.car.tyreChecks || []), c].slice(-100); DB().save(); render();
    };
  }
  window.VoyagerTyre = { render, warnings, sum };
  if (DB()) DB().render();   // la app ya pintó antes de cargar esto
})();
