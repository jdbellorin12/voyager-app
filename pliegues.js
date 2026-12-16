// Pestañas Coche y Viajes plegadas (v75, Jesús 16/12/2026: «comprime todos los menús, en Coche tengo que hacer mucho scroll»).
// Igual que Colección (v61): cada apartado es una línea con un resumen corto; al tocarla se abre y se cierran las demás
// (eso lo hace ya coleccion.js para cualquier details.fold). Aquí: los resúmenes, y repintar mapas y apartados al abrirlos.
// Lo que pide atención (ITV, mantenimiento pasado, ruedas, aparcada) sigue a la vista arriba de Coche, sin plegar.
(() => {
  const $ = s => document.querySelector(s);
  const D = () => window.VoyagerDB && window.VoyagerDB.db();
  const W = () => window;
  const fmt1 = n => (Math.round(n * 10) / 10).toLocaleString('es-ES');
  const kmTxt = n => n >= 100 ? Math.round(n).toLocaleString('es-ES') + ' km' : fmt1(n) + ' km';
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const day = t => new Date(t).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
  const dateTxt = s => new Date(s + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  const daysTo = s => Math.round((new Date(s + 'T12:00') - new Date(new Date().toISOString().slice(0, 10) + 'T12:00')) / 864e5);

  // Pone el resumen (y el color: '', 'warn' o 'bad') de un apartado
  function sum(k, txt, cls = '', mini = '') {
    const f = document.querySelector(`details.fold[data-fold="${k}"]`); if (!f) return;
    const s = f.querySelector('#sum-' + k); if (s && txt != null && s.textContent !== txt) s.textContent = txt;
    const m = f.querySelector('#mini-' + k); if (m && m.textContent !== mini) m.textContent = mini;
    f.classList.toggle('warn', cls === 'warn'); f.classList.toggle('bad', cls === 'bad');
  }
  const safe = fn => { try { fn(); } catch (e) { /* un resumen que falla no rompe los demás */ } };

  function viajes(d) {
    const diary = (d.diary || []).slice().sort((a, b) => a.start - b.start);
    safe(() => { const F = W().VoyagerFreno; if (!F || !F.plant) return;
      const p = F.plant(), n = F.weekTrips ? F.weekTrips().filter(x => x.why !== 'antes').length : 0;
      sum('freno', `${p.wilt ? 'Planta mustia (cupo pasado)' : '🌱 Nivel ' + p.level + ' de 6'} · ${plural(n, 'viaje', 'viajes')} esta semana`, p.wilt ? 'warn' : ''); });
    safe(() => { const x = diary[diary.length - 1];
      sum('ultimos', x ? `Último: ${day(x.start)} · ${kmTxt(x.km || 0)}${x.mins ? ' · ' + x.mins + ' min' : ''}` : 'Aún no hay recorridos'); });
    safe(() => { const now = new Date(), m = diary.filter(e => { const z = new Date(e.start); return z.getMonth() === now.getMonth() && z.getFullYear() === now.getFullYear(); });
      sum('diario', m.length ? `Este mes: ${plural(m.length, 'viaje', 'viajes')} · ${kmTxt(m.reduce((s, e) => s + (e.km || 0), 0))}` : 'Este mes aún sin viajes'); });
    safe(() => { const n = [...document.querySelectorAll('#memReplaySel option')].filter(o => o.value).length;
      if (n) sum('repetir', `${plural(n, 'viaje', 'viajes')} para volver a ver`); });
    safe(() => { const n = document.querySelectorAll('#memStories .mem-story, #memStories details, #memStories .card').length;
      sum('historia', n ? plural(n, 'viaje contado', 'viajes contados') : 'Los viajes largos, contados'); });
    safe(() => { const n = document.querySelectorAll('#memFotos img').length;
      sum('fotos', n ? plural(n, 'foto', 'fotos') : 'Las vistas bonitas que pilla la cámara'); });
    safe(() => { const R = W().VoyagerRoads; if (!R || !R.summary) return; const S = R.summary();
      sum('calles', S.cells ? `${kmTxt(S.km)} medidos${S.newB.length ? ' · ' + plural(S.newB.length, 'bache nuevo', 'baches nuevos') : ''}${S.hardest[0] ? ' · la peor: ' + S.hardest[0].s : ''}` : 'Aún sin medir', S.newB.length ? 'warn' : ''); });
    safe(() => { const C = W().VoyagerCam, n = C && C.doubts ? C.doubts().length : 0;
      sum('dudas', n ? `${n} por comprobar` : 'Nada por comprobar', n ? 'warn' : ''); });
    safe(() => { const n = (d.destinations || []).length; sum('destinos', n ? plural(n, 'destino guardado', 'destinos guardados') : 'Ninguno guardado'); });
  }

  function coche(d) {
    const c = d.car || {};
    safe(() => { const A = W().VoyagerApp; if (!A) return; const o = A.obd(), l = A.live ? A.live() : {};
      sum('directo', o.ok ? ['Conectado', o.rpm != null ? Math.round(o.rpm) + ' rpm' : '', l.volt ? fmt1(l.volt) + ' V' : ''].filter(Boolean).join(' · ') : 'OBD sin conectar'); });
    safe(() => { const bad = (d.dtcHistory || []).filter(h => h.last && Date.now() - new Date(h.last).getTime() < 30 * 864e5).length;
      sum('dtc', bad ? `${plural(bad, 'avería', 'averías')} este mes` : 'Sin averías · batería, centralita, sonidos', bad ? 'bad' : ''); });
    safe(() => { const T = W().VoyagerTyre; if (!T) return; const e = T.estimate(), due = T.due();
      sum('ruedas', e ? `~${fmt1(e.low)} bar la más baja · hinchadas hace ${plural(Math.floor(e.days), 'día', 'días')}` : 'Apunta cuando las hinches a 2,5', due ? 'warn' : ''); });
    safe(() => { const bad = document.querySelectorAll('#maint td.bad').length, warn = document.querySelectorAll('#maint td.warn').length;
      const last = (d.log || []).slice().sort((a, b) => a.date < b.date ? 1 : -1)[0];
      sum('libro', bad ? `${plural(bad, 'cosa pasada', 'cosas pasadas')} de fecha o km` : warn ? `${plural(warn, 'cosa', 'cosas')} por mirar o apuntar` : `Todo al día${last ? ' · último apunte ' + dateTxt(last.date) : ''}`, bad ? 'bad' : ''); });
    safe(() => { const r = c.itvResult, bad = r && r.result === 'desfavorable' && r.deadline, due = bad ? r.deadline : c.itvDue; if (!due) return;
      const n = daysTo(due);
      sum('itv', bad ? `Desfavorable: volver antes del ${dateTxt(due)}` : n < 0 ? 'Caducada' : `Próxima el ${dateTxt(due)} (${plural(n, 'día', 'días')})`, bad || n < 0 ? 'bad' : n < 45 ? 'warn' : ''); });
    safe(() => { const T = c.turnStats, places = (d.turns || []).filter(r => r.n >= 3).length;
      sum('intermitentes', T && T.n ? `${plural(T.n, 'giro visto', 'giros vistos')} · ${plural(places, 'cruce habitual', 'cruces habituales')}` : 'Aún no ha aprendido nada'); });
    safe(() => { const B = d.bumps || [], n = (d.sounds || []).length;
      sum('ruidos', `${plural(B.length, 'bache apuntado', 'baches apuntados')}${n ? ' · ' + plural(n, 'muestra', 'muestras') + ' del motor' : ''}`); });
  }

  function paint() {
    const d = D(), t = document.body.dataset.tab; if (!d) return;
    if (t === 'viajes') viajes(d);
    else if (t === 'coche') coche(d);
  }

  // Al abrir un apartado: lo de dentro se repinta (los mapas no saben su tamaño mientras están plegados)
  const ON_OPEN = {
    diario: () => W().VoyagerDB && W().VoyagerDB.render(),
    ultimos: () => W().VoyagerDB && W().VoyagerDB.render(),
    calles: () => W().VoyagerRoads && W().VoyagerRoads.render(),
    ruidos: () => W().VoyagerExtras && W().VoyagerExtras.render(),
    ruedas: () => W().VoyagerTyre && W().VoyagerTyre.render(),
    repetir: () => W().VoyagerMem && W().VoyagerMem.render(),
    historia: () => W().VoyagerMem && W().VoyagerMem.render(),
    ruta: () => W().VoyagerMem && W().VoyagerMem.render(),
    fotos: () => W().VoyagerMem && W().VoyagerMem.render(),
    mismo: () => W().VoyagerMem && W().VoyagerMem.render(),
    dudas: () => W().VoyagerTripCam && W().VoyagerTripCam.renderDoubts && W().VoyagerTripCam.renderDoubts(),
    freno: () => W().VoyagerFreno && W().VoyagerFreno.render(),
    frenocfg: () => W().VoyagerFreno && W().VoyagerFreno.render(),
  };
  const SUB_OF = { directo: 'panel', dtc: 'dtc', libro: 'libro', itv: 'itv', tendencias: 'tendencias', gas: 'gas', informe: 'informe', guia: 'guia', frenocfg: 'freno' };
  document.addEventListener('toggle', e => {
    const f = e.target; if (!f.classList || !f.classList.contains('fold') || !f.open) return;
    if (!f.closest('#tab-coche, #tab-viajes')) return;
    const k = f.dataset.fold, A = W().VoyagerApp;
    if (A && SUB_OF[k]) A.showSub(SUB_OF[k]);   // marca la sección como abierta (el vigilante de averías se refresca solo si lo está)
    setTimeout(() => { safe(() => ON_OPEN[k] && ON_OPEN[k]()); window.dispatchEvent(new Event('resize')); }, 60);
  }, true);

  window.addEventListener('voyager-tab', () => setTimeout(paint, 50));
  setInterval(paint, 4000);
  setTimeout(paint, 800);
  window.VoyagerFolds = { paint };
})();
