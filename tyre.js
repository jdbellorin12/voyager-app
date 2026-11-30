// Vigilancia de la rueda delantera derecha: se gasta más que las otras y tiene la rótula medio suelta.
// Jesús cree que es por las rotondas (en España se giran hacia la izquierda y la que más carga es la
// rueda de fuera: la delantera derecha). Aquí se juntan las pistas para ver si tiene razón y si va a más:
//  - Carga en las curvas: cuánto empujan las curvas a izquierdas (cargan la derecha) frente a las de derechas.
//  - Rotondas al día.
//  - Golpes de la rótula (sounds.js).
//  - Lo que mides tú: presión y milímetros de dibujo de las dos delanteras, con recordatorio cada mes.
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
  // Desgaste: mm perdidos por cada 1.000 km en cada delantera entre la primera y la última medida
  function wear() {
    const d = db(), C = ((d && d.car.tyreChecks) || []).filter(c => c.km && (c.fr != null || c.fl != null));
    if (C.length < 2) return null;
    const a = C[0], b = C[C.length - 1], kkm = (b.km - a.km) / 1000; if (kkm < 0.5) return null;
    const r = k => a[k] != null && b[k] != null ? (a[k] - b[k]) / kkm : null;
    return { fr: r('fr'), fl: r('fl'), kkm };
  }
  function warnings() {
    const out = [], d = db(); if (!d) return out;
    const C = d.car.tyreChecks || [], last = C[C.length - 1];
    if (!last || NOW() - last.t > CHECK_DAYS * 864e5) out.push(`Toca mirar la rueda delantera derecha (presión y dibujo)${last ? `: la última vez fue hace ${Math.round((NOW() - last.t) / 864e5)} días` : ''}.`);
    if (last && last.p != null && last.p < PRESSURE - 0.2) out.push(`La presión de la delantera derecha estaba baja (${fmt(last.p)} bar; la pegatina dice ${fmt(PRESSURE)}).`);
    if (last && last.fr != null && last.fr <= 2.5) out.push(`Le quedan ${fmt(last.fr)} mm de dibujo: el mínimo legal es 1,6 mm. Hay que ir pensando en cambiarla.`);
    const w = wear();
    if (w && w.fr != null && w.fl != null && w.fr > w.fl * 1.5 && w.fr - w.fl > 0.1) out.push(`Se gasta ${fmt(w.fr / Math.max(0.01, w.fl), 1)} veces más rápido que la izquierda: coméntale a Javi la alineación (la rótula puede desalinearla).`);
    const k4 = knocks(28), k8 = knocks(56) - k4;
    if (k8 >= 5 && k4 > k8 * 1.5) out.push(`Los golpes de la rótula van a más (${k4} en 4 semanas, antes ${k8}).`);
    return out;
  }

  // ---------------------------------------------------------------- Tarjeta
  function render() {
    const el = $('#tyreInfo'); if (!el) return;
    const d = db(); if (!d) return;
    const s = sum(30), tot = s.L + s.R, share = tot > 20 ? Math.round(s.L / tot * 100) : null;
    const C = d.car.tyreChecks || [], last = C[C.length - 1], w = wear();
    el.innerHTML = warnings().map(x => `<div class="warn">⚠ ${esc(x)}</div>`).join('')
      + `<div>🔄 Últimos 30 días: ${s.ro} rotondas en ${fmt(s.km, 0)} km.`
      + (share != null ? ` De la fuerza en las curvas, <b>${share} %</b> carga la rueda derecha (curvas a la izquierda, como las rotondas)${share >= 60 ? ': tu teoría cuadra' : share <= 50 ? ': no parece que sea por las curvas' : ''}.` : ' Aún hay pocas curvas para sacar conclusiones.') + `</div>`
      + `<div>🔩 Golpes de la rótula: ${knocks(28)} en las últimas 4 semanas.</div>`
      + (last ? `<div>📏 Última medida (${new Date(last.t).toLocaleDateString('es-ES')}${last.km ? `, ${last.km.toLocaleString('es-ES')} km` : ''}): ${last.p != null ? fmt(last.p) + ' bar' : ''}${last.fr != null ? ` · derecha ${fmt(last.fr)} mm` : ''}${last.fl != null ? ` · izquierda ${fmt(last.fl)} mm` : ''}</div>` : '')
      + (w ? `<div>Desgaste: derecha ${w.fr != null ? fmt(w.fr, 2) : '—'} mm y izquierda ${w.fl != null ? fmt(w.fl, 2) : '—'} mm cada 1.000 km.</div>` : '')
      + `<details class="tyre-add"><summary>Apuntar una medida</summary>
          <label>Presión delantera derecha (bar) <input id="tyP" type="text" inputmode="decimal" placeholder="${fmt(PRESSURE)}"></label>
          <label>Dibujo delantera derecha (mm) <input id="tyFR" type="text" inputmode="decimal"></label>
          <label>Dibujo delantera izquierda (mm) <input id="tyFL" type="text" inputmode="decimal"></label>
          <label>Nota <input id="tyNote" type="text" placeholder="p. ej. desgaste por el borde de fuera"></label>
          <button type="button" id="tySave" class="primary">Guardar</button></details>`;
    $('#tySave').onclick = () => {
      const n = id => { const v = parseFloat(String($(id).value).replace(',', '.')); return isFinite(v) ? v : null; };
      const c = { t: NOW(), km: Math.round(DB().km() || 0) || null, p: n('#tyP'), fr: n('#tyFR'), fl: n('#tyFL'), note: $('#tyNote').value.trim() || undefined };
      if (c.p == null && c.fr == null && c.fl == null && !c.note) return;
      d.car.tyreChecks = [...(d.car.tyreChecks || []), c].slice(-100); DB().save(); render();
    };
  }
  window.VoyagerTyre = { render, warnings, sum, wear };
  if (DB()) DB().render();   // la app ya pintó antes de cargar esto
})();
