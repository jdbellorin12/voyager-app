// v88 · Recordatorio en «Conducir» para sacar vídeos de la dashcam por Wi-Fi con el iPhone (Jesús, 22/12/2026).
// Solo sale con el coche parado y en el teléfono. v90: insiste al empezar y al terminar cada viaje («Terminar recorrido»
// o motor apagado) hasta que toques «Ya están guardados». «Luego» solo lo esconde hasta el siguiente de esos momentos. Para pedir otros vídeos: cambiar PIDE (con otro id).
(() => {
  const PIDE = {
    id: 'dashcam-2026-12-22', hasta: '2027-01-15',
    videos: ['<b>Martes 22:</b> de 12:26 a 12:30', '<b>Martes 22:</b> de 14:34 a 14:37', '<b>Viernes 18,</b> si aún están: desde las 15:18'],
    otros: 'Si la cámara ya los ha borrado, saca los más recientes de día por el Paseo de Don Carmelo.',
  };
  const KEY = 'voyager.recordar.' + PIDE.id;
  const PARADO_S = 60;      // ya en marcha, hay que llevar un minuto parado (un semáforo no cuenta)
  const LEJOS_M = 150;      // si el GPS dice que no estás junto a la Voyager, no sale
  const dash = document.getElementById('dash');
  const hecho = () => { try { return !!localStorage.getItem(KEY); } catch { return false; } };
  if (!dash || Math.min(screen.width, screen.height) >= 600 || hecho() || Date.now() > new Date(PIDE.hasta + 'T23:59:59').getTime()) return;

  const el = document.createElement('div'); el.id = 'recuerda'; el.hidden = true;
  el.innerHTML = `<b class="rt">Saca los vídeos de la dashcam</b>
    <div class="rmas" hidden>
      <ol>
        <li>Enciende el Wi-Fi de la cámara con un toque en su botón y conecta el iPhone a su red (KAWA_D5…).</li>
        <li>En la app KAWA AUTO, descarga estos vídeos:<ul>${PIDE.videos.map(v => `<li>${v}</li>`).join('')}</ul>${PIDE.otros}</li>
        <li>Ya en casa, guárdalos en Archivos › iCloud Drive › <b>VIDEOS</b>.</li>
      </ol>
      <button type="button" id="recYa">Ya están guardados</button>
    </div>
    <div class="rbt"><button type="button" id="recVer">Ver cuáles</button><button type="button" id="recLuego">Luego</button></div>`;
  dash.appendChild(el);
  const q = s => el.querySelector(s);
  let luego = false, quieto = Date.now(), anduvo = false, g = null, abierto = Date.now(), fin = false, motor = false;
  const abrir = si => { q('.rmas').hidden = !si; q('#recVer').hidden = si; el.classList.toggle('grande', si); };
  q('#recVer').onclick = () => abrir(true);
  q('#recLuego').onclick = () => { luego = true; pinta(); };
  q('#recYa').onclick = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch {} luego = true; pinta(); };

  function junto() {   // ¿estás en la Voyager? Con el OBD conectado, seguro. Sin saberlo, se da por bueno.
    const A = window.VoyagerApp, D = window.VoyagerDB;
    try { if (A && A.obd().ok) return true; } catch {}
    const p = D && D.db().car.parked;
    if (anduvo || !p || !g || g.lat == null) return true;
    const m = Math.hypot((g.lat - p.lat) * 110540, (g.lon - p.lon) * 111320 * Math.cos(p.lat * Math.PI / 180));
    return m < LEJOS_M + Math.min(g.acc || 0, 100);
  }
  function pinta() {
    const s = (Date.now() - quieto) / 1000;
    const ver = !luego && !hecho() && !dash.hidden && quieto > 0 && (fin || (anduvo ? s >= PARADO_S : Date.now() - abierto > 4000)) && (!el.hidden || junto());
    if (el.hidden === !ver) return;
    el.hidden = !ver; if (!ver) abrir(false);
    else q('.rt').textContent = fin ? 'Antes de irte: saca los vídeos de la dashcam' : 'Saca los vídeos de la dashcam';
  }
  const empieza = () => { luego = false; fin = false; anduvo = false; quieto = quieto || Date.now(); abierto = Date.now(); };
  const termina = () => { if (!anduvo || fin) return; luego = false; fin = true; quieto = quieto || Date.now(); el.hidden = true; pinta(); };
  window.addEventListener('voyager-trip-start', empieza);
  window.addEventListener('voyager-trip-end', termina);
  window.addEventListener('voyager-obd', e => {   // motor apagado con el coche ya parado
    const r = e.detail && e.detail.rpm; if (r == null) return;
    if (r > 400) motor = true; else if (r < 200 && motor) { motor = false; if (quieto) termina(); }
  });
  window.addEventListener('voyager-gps', e => {
    g = e.detail || g; const v = g && g.speed != null ? g.speed : 0;
    if (v > 8) { if (!anduvo || fin) luego = false; anduvo = true; fin = false; quieto = 0; } else if (v <= 3 && !quieto) quieto = Date.now();
    pinta();
  });
  // Volver a la app después de un buen rato cuenta como abrirla otra vez
  let fuera = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { fuera = Date.now(); return; }
    if (fuera && Date.now() - fuera > 20 * 60e3) { luego = false; abierto = Date.now(); }
  });
  setInterval(pinta, 1000);
})();
