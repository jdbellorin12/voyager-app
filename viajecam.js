// Viajes (v51, puntos 10 y 11 del plan, Jesús 9/12/2026):
// · nota de conducción de cada viaje (0 a 10) con el motivo principal, para que la compruebes tú;
// · lo que vio la cámara en ese viaje (solo números, ninguna imagen) y cómo estaban las calles;
// · dudas de la cámara para corregir («sí es» / «no es»), con miniaturas que no dejan leer matrículas ni caras;
// · aviso por el tiempo en el salpicadero (lluvia, nieve, posible hielo).
(() => {
  const $ = s => document.querySelector(s);
  const NOW = () => Date.now();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = n => (Math.round(n * 10) / 10).toLocaleString('es-ES');

  // ---------------------------------------------------------------- Nota de conducción
  // Empieza en 10 y resta por lo que gasta, desgasta o asusta: frenazos, acelerones, curvas fuertes, marcha
  // mal puesta y motor parado en marcha. Si la app avisó de frenar y frenaste a tiempo, suma un poco.
  function score(t) {
    const an = t.an; if (!an) return null;
    const e = an.ev || {}, why = [];
    const sub = (n, txt) => { if (n > 0.05) why.push([n, txt]); return n; };
    let s = 10;
    s -= sub(Math.min(3, (e.brake || 0) * 0.8), 'frenazos');
    s -= sub(Math.min(2, (e.accel || 0) * 0.6), 'acelerones');
    s -= sub(Math.min(2, (e.corner || 0) * 0.6), 'curvas cogidas fuerte');
    s -= sub(Math.min(1.5, Math.max(0, (an.upMin || 0) - 0.5) * 0.5), 'marcha corta mucho rato (sube antes)');
    s -= sub(Math.min(1.5, Math.max(0, (an.lugMin || 0) - 0.5) * 0.5), 'marcha larga con el motor muy bajo (baja una)');
    s -= sub(Math.min(1, Math.max(0, (an.idleMin || 0) - 3) * 0.2), 'mucho rato parado con el motor en marcha');
    const p = t.pred; if (p && p.n >= 3 && p.ok / p.n >= 0.8) s += 0.3;
    s = Math.max(0, Math.min(10, s));
    why.sort((a, b) => b[0] - a[0]);
    return { s: Math.round(s * 10) / 10, why: why.length ? why[0][1] : null };
  }

  // ---------------------------------------------------------------- Lo que vio la cámara
  function camHtml(t) {
    const c = t.cam; if (!c || !c.frames) return '';
    const P = [];
    if (c.ai) {
      P.push(`hasta ${c.maxCars} coches a la vez`);
      if (c.personas) P.push(`${c.personas} ${c.personas === 1 ? 'vez gente' : 'veces gente'} cerca del camino`);
      if (c.semaforos) P.push(`${c.semaforos} semáforo${c.semaforos === 1 ? '' : 's'}`);
      if (c.stops) P.push('señal de stop');
    }
    const dark = c.frames ? Math.round((c.dark || 0) / c.frames * 100) : 0;
    const L = [`📷 La cámara miró ${c.frames} veces${c.ai ? '' : ' (sin reconocimiento: solo luz)'}${P.length ? ': ' + P.join(' · ') : ''}.`];
    if (dark >= 10) L.push(`🌙 ${dark} % a oscuras${c.night ? ' (imagen aclarada)' : ''}${c.lamps ? ` · ${c.lamps} veces coches por sus luces` : ''}.`);
    if (c.signs) { const S = c.signs, N = { senal_ceda: 'ceda el paso', senal_redonda: 'redondas', senal_peligro: 'de peligro' };
      L.push(`🪧 Prueba de señales: ${Object.entries(S).map(([k, n]) => `${n} ${N[k] || k}`).join(' · ')} (todavía sin avisos: contesta las dudas para saber si acierta).`); }
    if (c.err) L.push(`⚠ ${esc(c.err)}`);
    return L.map(x => `<div class="hint">${x}</div>`).join('');
  }
  function roughHtml(t) {
    const r = t.rough; if (!r || (!r.n && !r.ad)) return '';
    const R = window.VoyagerRoads, out = [];
    if (r.n) out.push(`${r.n} tramos medidos, en general ${R ? R.level(r.sum / r.n) : ''}${r.hard ? ` · ${r.hard} tramos muy duros` : ''}`);
    if (r.ad) out.push(`${r.ad} de adoquín${r.adBad ? ` (${r.adBad} en mal estado para ser adoquín)` : ', normales para ser adoquín'}`);   // v76
    return `<div class="hint">🛣 Calles: ${out.join(' · ')}.</div>`;
  }
  function html(t) {
    const sc = score(t), out = [];
    if (sc) out.push(`<div class="vc-note"><span class="vc-score">${f1(sc.s)}</span><span>Nota de conducción${sc.why ? `<br><span class="tiny">Lo que más resta: ${esc(sc.why)}</span>` : '<br><span class="tiny">Sin pegas</span>'}</span></div>`);
    out.push(camHtml(t), roughHtml(t));
    const n = (window.VoyagerCam ? window.VoyagerCam.doubts() : []).filter(x => 't' + x.trip === t.id).length;
    if (n) out.push(`<div class="hint">❓ ${n} ${n === 1 ? 'duda' : 'dudas'} de la cámara de este viaje para revisar (más abajo, en «Dudas de la cámara»).</div>`);
    return out.join('');
  }

  // ---------------------------------------------------------------- Dudas de la cámara
  function renderDoubts() {
    const box = $('#camDoubts'); if (!box) return;
    const C = window.VoyagerCam; if (!C) { box.innerHTML = ''; return; }
    const L = C.doubts().slice().reverse(), d = window.VoyagerDB && window.VoyagerDB.db(), fx = (d && d.car && d.car.camFix) || {};
    const learnt = Object.entries(fx).filter(([, f]) => f[0] + f[1] > 0).map(([k, f]) => `${C.KN[k] || k}: ${f[0]} sí, ${f[1]} no → ` + (/^senal_/.test(k) ? `acierta un ${Math.round(f[0] / (f[0] + f[1]) * 100)} %` : `en el 3D desde ${Math.round(C.thr(k) * 100)} %`));
    box.innerHTML = (L.length ? `<p class="hint">¿Es lo que dice? Tus respuestas ajustan cuándo sale cada cosa en el 3D. Las miniaturas solo están en este aparato.</p>
      <div class="vc-grid">${L.map(x => `<div class="vc-item"><img src="${x.img}" alt=""><div class="tiny">¿${esc(C.KN[x.k] || x.k)}?${x.sc ? ' · ' + x.sc + ' %' : ''}</div>
        <div class="row"><button data-dq="${x.id}" data-yes="1">Sí</button><button data-dq="${x.id}" data-yes="0">No</button></div></div>`).join('')}</div>
      <div class="row"><button class="link" id="camDoubtClear">Borrar todas sin contestar</button></div>`
      : '<p class="hint">No hay dudas pendientes. Cuando la cámara vea algo «a medias» durante un viaje, aparecerá aquí para que digas si es o no.</p>')
      + (learnt.length ? `<div class="hint">Aprendido: ${learnt.map(esc).join(' · ')}</div>` : '');
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-dq]');
    if (b && window.VoyagerCam) { window.VoyagerCam.answer(b.dataset.dq, b.dataset.yes === '1'); renderDoubts(); return; }
    if (e.target.id === 'camDoubtClear' && window.VoyagerCam && confirm('¿Borrar todas las dudas sin contestar?')) { window.VoyagerCam.doubts().forEach(x => window.VoyagerCam.answer(x.id, null)); renderDoubts(); }
  });
  window.addEventListener('voyager-tab', e => { if (e.detail === 'viajes') renderDoubts(); });
  window.addEventListener('voyager-trip-end', () => setTimeout(renderDoubts, 500));

  // ---------------------------------------------------------------- Aviso por el tiempo (salpicadero)
  const W = { last: null, t: 0 };
  setInterval(() => {
    const dash = $('#dash'); if (!dash || dash.hidden) return;
    const tr = window.VoyagerApp && window.VoyagerApp.trip(), w = window.Car3D && window.Car3D.weather && window.Car3D.weather();
    if (!tr || !w || w.old) return;
    const k = w.kind === 'nieve' ? 'nieve' : (w.kind === 'lluvia' || w.kind === 'tormenta') ? 'lluvia' : w.temp <= 3 ? 'hielo' : null;
    if (k === W.last) return;
    W.last = k; if (!k) return;
    const txt = k === 'nieve' ? '🌨 Nieva: muy suave con el freno, el acelerador y el volante'
      : k === 'lluvia' ? '🌧 Llueve: deja el doble de distancia y frena antes'
      : `❄️ ${w.temp} °C: puede haber hielo en sombras y puentes`;
    const el = $('#dCamTip'); if (!el) return;
    el.textContent = txt; el.hidden = false; clearTimeout(W.to); W.to = setTimeout(() => { el.hidden = true; }, 9000);
  }, 5000);
  window.addEventListener('voyager-trip-end', () => { W.last = null; });

  window.VoyagerTripCam = { html, score, renderDoubts };
})();
