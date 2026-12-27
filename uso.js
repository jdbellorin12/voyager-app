// v78 · Qué partes de la app se usan (y cuáles no).
// Cuenta, por día y por aparato (iPhone o iPad), cuántas veces se abre cada pestaña, cuánto rato se pasa en ella,
// qué apartados plegados se abren y qué botones se pulsan. Solo se apunta el NOMBRE del botón o apartado
// (el texto fijo de la app), nunca lo que escribes, ni sitios, ni nada tuyo. Se guarda en tus datos (db.uso)
// y viaja con la sincronización al repositorio privado; el panel «La Voyager en datos» lo enseña.
(() => {
  const D = () => window.VoyagerDB && window.VoyagerDB.db();
  if (!D()) return;
  const dev = Math.min(screen.width, screen.height) < 600 ? 'phone' : 'tablet';
  const KEEP_DAYS = 400;
  const day = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const box = () => {
    const db = D(); db.uso = db.uso || {};
    const u = db.uso[dev] || (db.uso[dev] = { since: Date.now(), days: {} });
    u.days = u.days || {};
    return u;
  };
  const add = (k, n = 1) => {
    const u = box(), d = day(), m = u.days[d] || (u.days[d] = {});
    m[k] = (m[k] || 0) + n;
    dirty = true;
  };
  let dirty = false;

  // ---- Catálogo con los nombres fijos de la app (para que el panel sepa también lo que NUNCA se ha abierto)
  const TAB_NAMES = { conducir: 'Conducir', viajes: 'Viajes', coleccion: 'Colección', coche: 'Coche' };
  const clean = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  // 1.10: lo que la app ya no enseña (escondido para siempre, como Viajes y Colección desde la v81) no cuenta como «nunca usado».
  // Lo escondido a ratos (con el atributo hidden: salpicadero, botones que salen al navegar) sí sigue en la lista.
  const gone = el => { for (let e = el; e && e !== document.body; e = e.parentElement) {
    if (e.matches('main > .tab')) return !document.querySelector(`.tabs button[data-tab="${e.id.replace(/^tab-/, '')}"]`);   // pestaña sin botón abajo
    if (!e.hidden && getComputedStyle(e).display === 'none') return true;
  } return false; };
  function catalog() {
    const names = {};
    for (const [k, n] of Object.entries(TAB_NAMES)) if (document.querySelector(`.tabs button[data-tab="${k}"]`)) names['p:' + k] = n;
    document.querySelectorAll('details.fold[data-fold]').forEach(f => {
      if (gone(f)) return;
      const tab = (f.closest('main > .tab') || {}).id || '';
      const t = f.querySelector('.fold-t b') || f.querySelector('summary');
      names['f:' + f.dataset.fold] = (TAB_NAMES[tab.replace(/^tab-/, '')] ? TAB_NAMES[tab.replace(/^tab-/, '')] + ' › ' : '') + clean(t && t.textContent);
    });
    document.querySelectorAll('button[id]').forEach(b => {
      if (!/^[A-Za-z][\w-]{1,30}$/.test(b.id) || gone(b)) return;
      const where = b.closest('#dash') ? 'Conducir' : (TAB_NAMES[((b.closest('main > .tab') || {}).id || '').replace(/^tab-/, '')] || '');
      const txt = clean(b.getAttribute('aria-label') || b.title || b.textContent) || b.id;
      names['b:' + b.id] = (where ? where + ' › ' : '') + txt;
    });
    return names;
  }
  const STATIC_BTN = new Set([...document.querySelectorAll('button[id]')].map(b => b.id));

  // ---- Lo que se cuenta
  let tab = document.body.dataset.tab || null;
  window.addEventListener('voyager-tab', e => { tab = e.detail; add('p:' + tab); });
  document.addEventListener('toggle', e => {
    const f = e.target;
    if (f && f.classList && f.classList.contains('fold') && f.open && f.dataset.fold) add('f:' + f.dataset.fold);
  }, true);
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button[id]');
    if (b && STATIC_BTN.has(b.id)) add('b:' + b.id);
  }, true);
  add('a:abrir'); if (tab) add('p:' + tab);
  // Rato en cada pestaña (solo con la pantalla delante)
  setInterval(() => { if (document.visibilityState === 'visible' && tab) add('s:' + tab, 10); }, 10000);

  // ---- Guardar sin molestar: al irse la app (y cada 10 min), no en cada toque
  function flush(force) {
    if (!dirty && !force) return;
    const u = box();
    u.names = catalog(); u.ver = window.APP_V || null;
    const ks = Object.keys(u.days).sort();
    while (ks.length > KEEP_DAYS) delete u.days[ks.shift()];
    dirty = false;
    window.VoyagerDB.save();
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', () => flush());
  setInterval(() => flush(), 600000);
  setTimeout(() => { const u = box(); if (!u.names) flush(true); }, 5000);

  window.VoyagerUso = { flush, catalog };
})();
