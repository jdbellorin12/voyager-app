// JuLIÁn y TOR-P en la Voyager (v92, Jesús 22/12/2026): el chat común (julian-chat.js) con los datos del coche.
// Contesta el PC de Jesús. Propone apuntes; nada entra en el libro hasta que toca «Hacerlo». Con el coche en marcha no se abre.
(function () {
  const DB = window.VoyagerDB, app = () => window.VoyagerApp;
  if (!DB || !window.JulianChat) return;
  const remota = JulianChat.remoto('voyager');
  const TIPOS = { repostaje: 'Repostaje', km: 'Km', mantenimiento: 'Mantenimiento', reparacion: 'Reparación', otro: 'Otro apunte' };
  const num = (v, max) => v == null || v === '' ? null : (+v > 0 && +v <= max ? +v : NaN);
  const fmt = (v, u) => v == null ? '' : v.toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' ' + u;
  const kmh = () => { const g = app() && app().gps(); return g && Date.now() - (g.t || 0) < 15000 ? +(g.speed || 0) : 0; };

  function contexto() {
    const d = DB.db(), viajes = (d.trips || []).slice(-15);
    return { hoy: DB.today(), km_estimados: Math.round(DB.km() || 0) || null, informe: DB.report(),
      mantenimiento: DB.maint().map(({ m, s }) => ({ id: m.id, nombre: m.name, estado: s.text })),
      ultimos_apuntes: d.log.slice().sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 40).map(({ type, date, km, cost, liters, station, notes }) => ({ type, date, km, cost, liters, station, notes })),
      ultimos_viajes: viajes.map(t => ({ fecha: new Date(t.start).toISOString().slice(0, 10), km: Math.round(t.km || 0) })),
      destinos: d.destinations.map(x => x.name) };
  }
  // Devuelve el apunte limpio, o null si algo no cuadra
  function apunte(a) {
    const f = { type: a.tipo, date: a.fecha || DB.today(), km: num(a.km, 999999), cost: num(a.coste, 20000), liters: num(a.litros, 120), station: String(a.gasolinera || '').slice(0, 60),
      full: !!a.lleno, notes: String(a.nota || '').slice(0, 300), maintId: a.mantenimiento };
    if (!/^\d{4}-\d\d-\d\d$/.test(f.date) || f.date > DB.today() || [f.km, f.cost, f.liters].some(Number.isNaN)) return null;
    if (f.type === 'km' && !f.km) return null;
    if (f.type === 'repostaje' && !f.liters && !f.cost) return null;
    if (f.type === 'mantenimiento' && !DB.db().maint.some(m => m.id === f.maintId)) return null;
    if ((f.type === 'reparacion' || f.type === 'otro') && !f.notes) return null;
    return f;
  }
  function describir(a) {
    if (a.tipo === 'destino') return a.nombre && a.direccion ? { titulo: 'Destino nuevo: ' + a.nombre, detalle: a.direccion } : null;
    if (!TIPOS[a.tipo]) return null;
    const f = apunte(a); if (!f) return null;
    const m = f.type === 'mantenimiento' && DB.db().maint.find(x => x.id === f.maintId);
    return { titulo: m ? m.name : TIPOS[f.type], detalle: [new Date(f.date + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }), fmt(f.liters, 'l'), fmt(f.cost, '€'), fmt(f.km, 'km'), f.station, f.full && 'lleno', f.notes].filter(Boolean).join(' · ') };
  }
  function aplicar(a) {
    if (!describir(a)) throw new Error('Eso ya no cuadra. Pídemelo otra vez.');
    if (a.tipo === 'destino') { DB.addDest(String(a.nombre).slice(0, 60), String(a.direccion).slice(0, 200)); return 'Guardado en destinos'; }
    DB.addEntry(apunte(a)); return 'Apuntado en el libro';
  }

  const hoja = document.createElement('div'); hoja.id = 'julian'; hoja.hidden = true;
  const caja = document.createElement('section'); hoja.append(caja); document.body.append(hoja);
  const boton = document.createElement('button'); boton.type = 'button'; boton.id = 'bJulian'; boton.setAttribute('aria-expanded', 'false');
  const cara = document.createElement('img'); cara.src = JulianChat.FOTOS.julian; cara.alt = '';
  const rotulo = document.createElement('span'); rotulo.textContent = 'JuLIÁn'; boton.append(cara, rotulo);
  document.querySelector('.tabs').append(boton);
  let charla = null, reloj = null;

  function cerrar() { if (charla) charla.cerrar(); charla = null; hoja.hidden = true; boton.setAttribute('aria-expanded', 'false'); }
  function abrir() {
    if (kmh() > 5) { clearTimeout(reloj); rotulo.textContent = 'Al parar'; reloj = setTimeout(() => { rotulo.textContent = 'JuLIÁn'; }, 2500); return; }
    hoja.hidden = false; boton.setAttribute('aria-expanded', 'true');
    if (!remota.lista()) { JulianChat.conectar(caja, remota, abrir, cerrar); return; }
    if (charla) charla.cerrar();
    charla = JulianChat.montar(caja, { app: 'voyager', torp: true, cerrar,
      saludo: '¿Qué le pasa a la Voyager? Cuéntame un repostaje, mándame la factura del taller o pregúntame qué le toca.',
      ejemplos: ['60 € de diésel, 41 litros, lleno', '¿Qué le toca antes de la ITV?', '¿Cuánto llevo gastado este año?'],
      enviar: remota.enviar, contexto, describir, aplicar });
  }
  boton.addEventListener('click', () => hoja.hidden ? abrir() : cerrar());
  document.querySelectorAll('.tabs button[data-tab]').forEach(b => b.addEventListener('click', cerrar));
  // Si el coche echa a andar con el chat abierto, se quita de en medio
  window.addEventListener('voyager-gps', e => { if (!hoja.hidden && ((e.detail && e.detail.speed) || 0) > 10) cerrar(); });
})();
