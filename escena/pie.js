// Detalle a pie de calle en toda la ciudad (río, caminos, aparcamientos, paradas, vallas, bancos…). Lo dibuja detalle.js,
// que viene del modelo; aquí se baja por trozos (ciudad/d_X_Y.json), se pone solo lo de alrededor y se quita lo que queda lejos.
import * as THREE from 'three';
import { Detalle } from './detalle.js?v=112';

const L = 480, C = 120, PON = 260, QUITA = 420, COCHE = 200;
const lejos = (t, x, y) => { const [a, b] = t.split('_').map(Number); return Math.hypot(Math.max(a * L - x, 0, x - (a + 1) * L), Math.max(b * L - y, 0, y - (b + 1) * L)); };

export class Pie extends Detalle {
  constructor(ciudad, baja, hay) {
    // lo que detalle.js necesita saber de la ciudad
    const W = { hay: ciudad.hay, trozo: ciudad.trozo, get mat() { return ciudad.mat; }, calle: { celdas: Object.fromEntries((ciudad.zonas || []).map(([x, y]) => [x + '_' + y, 1])), cosas: { coches: [] } },
      // en el borde, si el trozo de al lado no ha llegado, vale la altura del último metro conocido
      altura: (x, y) => ciudad.altura(x, y, true) ?? (this.tz ? ciudad.altura(Math.min(this.tz[0] + L - .02, Math.max(this.tz[0] + .02, x)), Math.min(this.tz[1] + L - .02, Math.max(this.tz[1] + .02, y))) : ciudad.altura(x, y)) };
    ciudad.suelos0(); super({ sup: {}, lin: {}, esc: [], par: [], coc: [], cosas: {} }, W); this.c = ciudad; this.baja = baja; this.hayD = hay || []; this.est = new Map(); this.malos = 0;
  }
  suelta() { if (this.G.parent) this.G.parent.remove(this.G); }
  en(t) { this.tz = t.split('_').map(v => v * L); }
  // una faena cada vez: bajar, poner el suelo o poner lo menudo de un trozo
  paso(x, y) {
    if (this.mal || this.c.barrio.corto) { this.G.visible = false; return; } if (this.G.parent !== this.c.mundoG) this.c.mundoG.add(this.G);
    try {
      for (const [t, e] of this.est) if (lejos(t, x, y) > QUITA) { if (e.s) for (const m of e.s) { this.G.remove(m); m.geometry.dispose(); } const g = this.viva.get(t); if (g) { this.tira(g); this.viva.delete(t); this.otros = true; } delete this.P[t]; delete this.D.sup[t]; this.pend = this.pend.filter(q => q !== t); this.est.delete(t); return; }
      let m = PON, j = null; for (const t of this.hayD) { const e = this.est.get(t), d = lejos(t, x, y); if (d < m && (!e || (e.d && !e.g) || (e.mal && Date.now() - e.mal > 15000))) { m = d; j = t; } }
      if (j) { const e = this.est.get(j); if (!e || e.mal) { const q = {}; this.est.set(j, q); this.baja('d_' + j).then(d => { q.d = d; }, () => { q.mal = Date.now(); }); }
        else if (this.lista(j)) { this.en(j); if (!e.s) { const n = this.G.children.length; this.P[j] = e.d; if (e.d.sup) { this.D.sup[j] = e.d.sup; this.pend = [j]; this.suelo(x, y); } e.s = this.G.children.slice(n); } else { const g = this.menudo(j); this.viva.set(j, g); this.G.add(g); e.g = 1; e.d = {}; this.otros = true; } this.tz = null; return; } }
      const p = this.p = this.p || new THREE.Vector3(); p.set(x, this.c.altura(x, y), -y);
      for (const g of this.viva.values()) for (const k of g.userData.K.children) k.visible = k.boundingSphere.center.distanceTo(p) - k.boundingSphere.radius < COCHE;
      this.alLado(p);
    } catch (e) { console.error('pie', e); if (++this.malos > 3) { this.mal = true; this.suelta(); } }
  }
}
