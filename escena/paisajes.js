// Variantes de los escenarios: los cultivos y el agua que hay a los lados, la calle de polígono y la calle de
// asfalto junto a la muralla. Se piden con la clave «escenario@paisaje», por ejemplo «carretera@olivar».
import { LEN, rng, canvasTex } from './comun.js?v=101';
import { ESC, suelo, asfalto, GRIS, raya, aceras, farola, aparca, camion, junto } from './escenarios.js?v=101';

const PAIS = {
  cereal: E => ({ veg: [4, 3, 0, 0, 8, 1700] }),
  dehesa: E => ({ veg: [30, 26, 0, 0, 40, 1000] }),
  pinar: E => ({ veg: [0, 6, 64, 0, 24, 700], T: { ...E.T, verde: 0.35 } }),
  olivar: E => ({ veg: [0, 0, 2, 0, 14, 420], cultivo(o, R, c) { const L = []; for (const s of [-1, 1]) for (let f = 0; f < 6; f++) for (let k = 0; k < 13; k++) { const x = s > 0 ? E.T.r + 8 + f * 8.5 : E.T.l - 8 - f * 8.5, z = -4 - k * 9.2 - (f % 2) * 4.6; L.push([x + (R() - 0.5), c.terr(x, z), z, 0.62 + R() * 0.16, R() * 7]); } c.olivo(o, L); } }),
  vinedo: E => ({ veg: [2, 2, 0, 0, 8, 420], cultivo(o, R, c) { const L = []; for (const s of [-1, 1]) for (let f = 0; f < 11; f++) for (let z = -0.8; z > -LEN; z -= 1.6) { const x = s > 0 ? E.T.r + 5.5 + f * 2.9 : E.T.l - 5.5 - f * 2.9; L.push([x, c.terr(x, z) - 0.04, z, 0.8 + R() * 0.35, (R() - 0.5) * 0.5]); } c.cepa(o, L); } }),
  agua: E => ({ veg: [8, 6, 4, 0, 40, 900], T: { ...E.T, agua: 1, verde: 0.45 } }),
  costa: E => ({ veg: [0, 3, 6, 0, 60, 900], T: { ...E.T, agua: 1, verde: 0.2 } }),
};

ESC.poligono = { n: 'Polígono', v: 40, bend: 0.2, urb: 1, T: { l: -14, r: 12, flat: 1 }, veg: [0, 0, 0, 0, 0, 0], k: 0.7,
  via: { x0: -4.6, x1: 6.3, asf: 1, tex: suelo(-4.6, 6.3, 20, { base: asfalto(GRIS, [-2.7, -1, 1, 2.65], -4.6), marks: g => { raya(g, 0, 0, 7.5); raya(g, 3.75, 0, 20, 0.1); } }) },
  build(o, R) {
    aceras(o, 6.2, 8.6, 6.2); aceras(o, -7, -4.5, -4.5); const FR = [0x2f5f9a, 0xb2452a, 0x3f7a4c, 0xd09a2a, 0x54606a]; let q = 0;
    o.tira('hormigon', 8.6, 14.6, -0.1, 0.1, 0xb9b5ab, 4); o.tira('hormigon', -13, -7, -0.1, 0.1, 0xb9b5ab, 4);
    for (const s of [-1, 1]) for (const [z, w] of [[-20, 38], [-60, 38], [-100, 38]]) { const f = s > 0 ? 14.6 : -13, X = f + s * 11, col = FR[q++ % 5]; o.box('chapa', X, 0, z, 22, 7.6, w - 1.5, 0xf1efe8, { uv: 5 }); o.box('prop', X, 6.5, z, 22.15, 1.25, w - 1.35, col); o.box('hormigon', X, 0, z, 22.1, 1.1, w - 1.4, 0xcfcabf, { uv: 4 });
      for (let k = 0; k < 3; k++) { const zz = z + w * (0.3 - k * 0.3), x = f - s * 0.06; if (k < 2) { o.box('metal', x, 0, zz, 0.12, 4.4, 4.2, 0x9aa0a4); for (let j = 1; j < 9; j++) o.box('metal', x - s * 0.07, j * 0.48, zz, 0.03, 0.03, 4.2, 0x6f7578); } else { o.box('cristal', x, 0.3, zz, 0.1, 2.5, 4.4, 0x3b4c55); o.box('prop', x - s * 0.5, 2.9, zz, 1.1, 0.12, 5, col); } } }
    for (let z = -14; z > -LEN; z -= 30) { farola(o, 6.7, z, -1, 9); farola(o, -5, z - 15, 1, 9); } camion(o, 11.6, -44, 0xe9e8e2, 0xb23a26); camion(o, -10, -82, 0xd9d2bf, 0x3c5a45);
    const P = []; for (let z = -4; z > -LEN; z -= 6.4) if (R() < 0.5) P.push([5, z]); aparca(o, P); } };

ESC.muralla_as = { ...ESC.muralla, v: 32, via: { x0: -1.6, x1: 5.0, asf: 1, tex: suelo(-1.6, 5.0, 20, { base: asfalto(GRIS, [1, 2.7], -1.6), marks: g => { raya(g, -1.1, 0, 20); raya(g, 4.45, 0, 20); } }) } };
// Las mismas dos calles con la muralla a la derecha
for (const k of ['muralla', 'muralla_as']) ESC[k + '_der'] = { ...ESC[k], base: k, T: { ...ESC[k].T, l: -4.6, r: 13.4 }, build: junto(1) };

// Devuelve el escenario de una clave, y prepara la variante la primera vez que se pide
export function escena(k) {
  if (ESC[k]) return ESC[k]; const [b, p] = String(k).split('@'), E = ESC[b] || ESC.carretera;
  return PAIS[p] && E.T && !E.T.flat ? ESC[k] = { ...E, base: b, ...PAIS[p](E) } : E;
}
