// Ajustar el salpicadero desde el propio aparato: tamaño del coche 3D, de la velocidad y de los números,
// columnas, qué recuadros se ven y en qué orden. Se guarda aparte para iPhone y para iPad
// en db.car.dash = { phone: {...}, tablet: {...} } y viaja con tus datos privados al sincronizar.
(() => {
  const $ = s => document.querySelector(s);
  const dash = $('#dash'), main = dash && dash.querySelector('.dmain'), pages = $('#dPages'), grid = dash && dash.querySelector('.dgrid');
  const speed = $('#dSpeed'), box = $('#dEdit');
  if (!dash || !main || !grid || !box || !window.VoyagerDB) return;
  const TOP = ['dashMark', 'dashMic', 'dashObd', 'dGps'];   // lo que se puede quitar de la barra de arriba
  const tiles = () => [...grid.querySelectorAll('.dstat[data-k]')];
  const DEFAULT_ORDER = tiles().map(t => t.dataset.k);
  const kind = () => Math.min(screen.width, screen.height) < 600 ? 'phone' : 'tablet';
  const store = () => { const c = window.VoyagerDB.db().car; return c.dash || (c.dash = {}); };
  const saved = () => { const L = store()[kind()]; return L && !L.none ? L : null; };
  let editing = null;   // copia que se está tocando (sin guardar todavía)
  const portrait = () => innerHeight >= innerWidth;

  // ---------- Aplicar una disposición ----------
  function apply(L) {
    L = L || null;
    dash.classList.toggle('custom', !!L);
    pages.style.removeProperty('--a'); pages.style.removeProperty('--b');
    grid.style.gridTemplateColumns = '';
    speed.style.removeProperty('font-size');
    tiles().forEach(t => { t.classList.remove('off'); t.querySelector('span').style.fontSize = ''; t.querySelector('small').style.fontSize = ''; });
    const dest = $('#dDest'); if (dest) dest.style.display = '';
    TOP.forEach(id => { const b = document.getElementById(id); if (b) b.classList.remove('dehide'); });
    const order = L && L.order && L.order.length ? L.order : DEFAULT_ORDER;
    const byK = Object.fromEntries(tiles().map(t => [t.dataset.k, t]));
    [...order.filter(k => byK[k]), ...DEFAULT_ORDER.filter(k => !order.includes(k))].forEach(k => grid.appendChild(byK[k]));
    if (!L) return;
    const a = Math.max(10, Math.min(95, L.d3 || 55));
    pages.style.setProperty('--a', `minmax(0, ${a}fr)`); pages.style.setProperty('--b', `minmax(0, ${100 - a}fr)`);
    if (L.cols) grid.style.gridTemplateColumns = `repeat(${L.cols}, minmax(0, 1fr))`;
    if (L.sp) speed.style.setProperty('font-size', L.sp + 'px', 'important');
    tiles().forEach(t => {
      t.classList.toggle('off', (L.off || []).includes(t.dataset.k));
      if (L.fs) { t.querySelector('span').style.fontSize = L.fs + 'px'; t.querySelector('small').style.fontSize = Math.max(11, Math.round(L.fs * 0.42)) + 'px'; }
    });
    if (dest && L.dest === false) dest.style.display = 'none';
    (L.topOff || []).forEach(id => { const b = document.getElementById(id); if (b) b.classList.add('dehide'); });
  }
  const applySaved = () => { if (!editing) apply(saved()); };

  // Lo que se ve ahora mismo, para empezar a editar desde ahí
  function measure() {
    const sr = dash.querySelector('.dview').getBoundingClientRect(), gr = dash.querySelector('.ddata').getBoundingClientRect();
    const d3 = portrait() ? sr.height / (sr.height + gr.height || 1) : sr.width / (sr.width + gr.width || 1);
    const vis = tiles().filter(t => getComputedStyle(t).display !== 'none');
    const fs = vis.length ? parseFloat(getComputedStyle(vis[0].querySelector('span')).fontSize) : 28;
    const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length || 2;
    return { d3: Math.round(d3 * 100) || 55, sp: Math.round(parseFloat(getComputedStyle(speed).fontSize)) || 90, fs: Math.round(fs),
      cols: Math.min(4, cols), order: tiles().map(t => t.dataset.k), off: tiles().filter(t => getComputedStyle(t).display === 'none').map(t => t.dataset.k), dest: true };
  }

  // ---------- Barra de ajustes ----------
  const fill = () => {
    const L = editing;
    $('#deD3').value = L.d3; $('#deD3v').textContent = L.d3 + ' %';
    $('#deSp').value = L.sp; $('#deSpv').textContent = L.sp;
    $('#deFs').value = L.fs; $('#deFsv').textContent = L.fs;
    box.querySelectorAll('#deCols button').forEach(b => b.classList.toggle('on', +b.dataset.c === L.cols));
    $('#deDest').checked = L.dest !== false;
    box.querySelectorAll('#deTop button').forEach(b => b.classList.toggle('on', !(L.topOff || []).includes(b.dataset.b)));
  };
  const live = () => { apply(editing); fill(); };
  function startEdit() {
    editing = Object.assign(measure(), saved() || {});
    editing.order = tiles().map(t => t.dataset.k);
    dash.classList.add('editing'); box.hidden = false; live();
  }
  function endEdit(keep) {
    if (keep) { store()[kind()] = Object.assign({}, editing, { order: tiles().map(t => t.dataset.k), t: Date.now() }); window.VoyagerDB.save(); }
    editing = null; dash.classList.remove('editing'); box.hidden = true; applySaved();
    if (keep) toast('Guardado. Se queda en este aparato y se copia a tus datos privados al sincronizar.');
  }
  function toast(msg) {
    const el = $('#dMark'); if (!el) return;
    el.textContent = '✏️ ' + msg; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 5000);
  }
  // v84: Jesús quitó el lápiz de Conducir. Lo que ya estaba ajustado se sigue aplicando; para volver a abrirlo: VoyagerDashEdit()
  window.VoyagerDashEdit = () => editing ? endEdit(true) : startEdit();
  $('#deDone').addEventListener('click', () => endEdit(true));
  $('#deCancel').addEventListener('click', () => endEdit(false));
  $('#deReset').addEventListener('click', () => {
    store()[kind()] = { none: true, t: Date.now() }; window.VoyagerDB.save();   // se recuerda para que no vuelva al sincronizar
    endEdit(false); toast('Vuelve a estar como venía.');
  });
  const num = (id, k) => $(id).addEventListener('input', e => { editing[k] = +e.target.value; live(); });
  num('#deD3', 'd3'); num('#deSp', 'sp'); num('#deFs', 'fs');
  $('#deCols').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) { editing.cols = +b.dataset.c; live(); } });
  $('#deTop').addEventListener('click', e => {
    const b = e.target.closest('[data-b]'); if (!b) return;
    const off = new Set(editing.topOff || []); off.has(b.dataset.b) ? off.delete(b.dataset.b) : off.add(b.dataset.b);
    editing.topOff = [...off]; live();
  });
  $('#deDest').addEventListener('change', e => { editing.dest = e.target.checked; live(); });

  // ---------- Tocar y arrastrar los recuadros ----------
  let drag = null;
  grid.addEventListener('pointerdown', e => {
    if (!editing) return;
    const t = e.target.closest('.dstat'); if (!t) return;
    e.preventDefault();
    const r = t.getBoundingClientRect();
    drag = { t, x0: e.clientX, y0: e.clientY, gx: e.clientX - r.left, gy: e.clientY - r.top, moved: false };
  });
  window.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 8) return;
    drag.moved = true; drag.t.classList.add('drag');
    const over = document.elementFromPoint(e.clientX, e.clientY), o = over && over.closest('.dgrid .dstat');
    if (o && o !== drag.t) {
      const all = tiles(), i = all.indexOf(drag.t), j = all.indexOf(o);
      grid.insertBefore(drag.t, i < j ? o.nextSibling : o);
    }
    drag.t.style.transform = '';
    const r = drag.t.getBoundingClientRect();
    drag.t.style.transform = `translate(${e.clientX - drag.gx - r.left}px, ${e.clientY - drag.gy - r.top}px)`;
  }, { passive: true });
  const drop = () => {
    if (!drag) return;
    const { t, moved } = drag; drag = null;
    t.classList.remove('drag'); t.style.transform = '';
    if (moved) { editing.order = tiles().map(x => x.dataset.k); return; }
    const k = t.dataset.k, off = new Set(editing.off || []);
    off.has(k) ? off.delete(k) : off.add(k);
    editing.off = [...off]; live();
  };
  window.addEventListener('pointerup', drop);
  window.addEventListener('pointercancel', drop);

  // ---------- Cuándo aplicar ----------
  applySaved();
  window.addEventListener('voyager-shape', applySaved);          // llegan datos de otro aparato
  window.addEventListener('voyager-dash-close', () => { if (editing) endEdit(false); });
  window.VoyagerDashLayout = { kind, get: saved, apply: applySaved };
})();
