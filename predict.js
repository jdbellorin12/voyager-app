// Anticipar lo que vas a hacer (v42), con lo que hay delante en el mapa y lo que ve la cámara:
// · rotonda, stop, ceda el paso, semáforo en rojo o cruce delante → frenar y, si vas rápido, bajar marcha;
// · coche de delante que se acerca deprisa (frena) → frenar ya.
// Se enseña como un aviso pequeño, ayuda a reconocer los sonidos de freno, embrague y cambio, y al final
// del viaje queda apuntado cuántas veces acertó (trip.pred).
(() => {
  const $ = s => document.querySelector(s);
  const NOW = () => Date.now();
  const P = { exp: null, shownT: 0, open: [], leadRun: 0 };   // exp = lo que espero ahora · open = predicciones por comprobar

  const WHY = { rotonda: 'rotonda', stop: 'stop', ceda: 'ceda el paso', semaforo: 'semáforo en rojo', cruce: 'cruce', coche: 'el de delante frena', paso: 'paso de peatones' };
  function guess() {
    const A = window.VoyagerApp, g = A && A.gps(); if (!g || NOW() - g.t > 6000) return null;
    const v = (g.speed || 0) / 3.6; if (v < 2.5) return null;
    let best = null;
    // v49 (Jesús 9/12): «bajar marcha» solo si vas en 3.ª o más (en 2.ª no tiene sentido); sin OBD, solo «Frenar»
    const gNow = A.gear ? A.gear() : null, canDown = gNow != null && gNow >= 3;
    const put = (why, d, p, gear) => { gear = gear && canDown; const eta = d / Math.max(v, 1); if (eta > 9) return; const s = p * (1 - eta / 12);
      if (!best || s > best.s) best = { why, d: Math.round(d), eta, p, s, gear }; };
    // del mapa
    const T = window.VoyagerTurn, ahead = T && T.ahead ? T.ahead(g, 120) : [];
    const cam = window.VoyagerCam, cs = cam && cam.on() ? cam.state() : null, red = cs && NOW() - cs.t < 2000 && cs.lights.some(l => l.color === 'rojo' && l.size > 0.04);
    // «Vas rápido» = para llegar a la línea a ~10 km/h tendrías que frenar con ganas (más de 1,5 m/s²)
    const fast = d => d > 2 && (v * v - 2.8 * 2.8) / (2 * d) > 1.5;
    // «Viene alguien» = la cámara ve ahora un coche cerca, una persona cerca o una bici
    const someone = !!(cs && NOW() - cs.t < 2000 && (cs.carsNear > 0 || cs.personNear > 0 || cs.bikes > 0));
    for (const p of ahead) {
      if (p.k === 'rotonda') put('rotonda', p.d, 0.9, v > 8);
      else if (p.k === 'stop') put('stop', p.d, 0.95, v > 6);
      else if (p.k === 'ceda' && (fast(p.d) || someone)) put('ceda', p.d, 0.6, v > 9);   // v49: solo si vas rápido o viene alguien
      else if (p.k === 'semaforo' && red) put('semaforo', p.d, 0.9, v > 8);
      else if (p.k === 'cruce' && v > 8) put('cruce', p.d, 0.35, false);
      else if (p.k === 'paso' && cs && cs.persons > 0) put('paso', p.d, 0.5, false);
    }
    // de la cámara
    if (red && !ahead.some(p => p.k === 'semaforo')) put('semaforo', 35, 0.8, v > 8);
    const L = cam && cam.lead && cam.lead();
    // v49 (Jesús 9/12: salía casi siempre y era falso el 99 %): solo si el mismo coche se acerca de verdad deprisa
    // (más de 3 m/s y más de la mitad de lo que vas tú), está a menos de 25 m, chocarías en menos de 2,5 s,
    // y se ve así en dos comprobaciones seguidas. Si ya estás frenando, no hace falta decírtelo.
    const closing = L && L.rel != null && L.n >= 5 && L.rel < -Math.max(3, v * 0.5) && L.d < 25 && L.d / -L.rel < 2.5;
    P.leadRun = closing ? P.leadRun + 1 : 0;
    const brk = window.Car3D && window.Car3D.brakeOn && window.Car3D.brakeOn();
    if (P.leadRun >= 2 && !brk && v > 4) best = { why: 'coche', d: Math.round(L.d), eta: 0.5, p: 0.9, s: 1, gear: false };
    if (cs && cs.stop && v > 3) put('stop', 25, 0.95, v > 6);
    return best && best.p >= 0.5 ? best : null;
  }

  function tick() {
    const e = guess(); P.exp = e ? Object.assign({ t: NOW() }, e) : null;
    const el = $('#dPred');
    if (el) {
      if (e) { el.hidden = false; el.textContent = (e.gear ? '⤵ Frenar y bajar marcha' : '⤵ Frenar') + ' · ' + WHY[e.why] + (e.why === 'coche' ? '' : ' a ' + e.d + ' m'); P.shownT = NOW(); }
      else if (NOW() - P.shownT > 1500) el.hidden = true;
    }
    // apuntar la predicción una vez (por motivo y sitio) y comprobar si frenaste o cambiaste
    const tr = window.VoyagerApp && window.VoyagerApp.trip();
    if (e && tr && !P.open.some(o => o.why === e.why && NOW() - o.t < 15000)) P.open.push({ why: e.why, t: NOW(), until: NOW() + (e.eta + 4) * 1000, gear: e.gear, g0: window.VoyagerApp.gear(), brk: false, chg: false });
    const C = window.Car3D, braking = C && C.brakeOn && C.brakeOn(), gearNow = window.VoyagerApp && window.VoyagerApp.gear();
    P.open = P.open.filter(o => {
      if (braking) o.brk = true;
      if (gearNow != null && o.g0 != null && gearNow < o.g0) o.chg = true;
      if (NOW() < o.until) return true;
      if (tr) { const s = tr.pred = tr.pred || { n: 0, ok: 0, gearN: 0, gearOk: 0, by: {} };
        s.n++; if (o.brk) s.ok++; if (o.gear) { s.gearN++; if (o.chg) s.gearOk++; }
        const b = s.by[o.why] = s.by[o.why] || [0, 0]; b[0]++; if (o.brk) b[1]++; }
      return false;
    });
  }
  setInterval(tick, 500);
  window.addEventListener('voyager-trip-end', () => { P.open = []; P.exp = null; });

  // Para los sonidos: si espero frenar o cambiar, ese sonido se reconoce un poco más fácil (nunca más de 0,02)
  function boost(k) {
    const e = P.exp; if (!e || NOW() - e.t > 2000) return 0;
    if (k === 'freno') return 0.02 * e.p;
    if ((k === 'embrague' || k === 'cambio') && e.gear) return 0.015 * e.p;
    return 0;
  }
  window.VoyagerPredict = { now: () => P.exp, boost };
})();
