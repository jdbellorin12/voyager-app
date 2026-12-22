// Piezas compartidas por el mundo y los escenarios: azar con semilla, ruido, lienzos y la curvatura de la carretera.
import * as THREE from 'three';

export const LEN = 120;          // metros de cada trozo que se recicla

// ---------- azar con semilla y ruido ----------
export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
export const fbm = (x, y, o = 4) => { let a = 0.5, s = 0; for (let i = 0; i < o; i++) { s += a * noise(x, y); x *= 2.03; y *= 2.03; a *= 0.5; } return s; };

// ---------- texturas dibujadas aquí mismo ----------
export function canvasTex(w, h, draw, { repeat, srgb = true, aniso = 8 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; } return t;
}
export function speckle(g, w, h, n, cols, r0, r1, R) { for (let i = 0; i < n; i++) { g.fillStyle = cols[(R() * cols.length) | 0]; const r = r0 + R() * (r1 - r0), x = R() * w, y = R() * h; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } }
// ---------- mundo que se curva: da curvas y cambios de rasante sin mover la geometría ----------
export const TIME = { value: 0 };
export const BEND = { value: new THREE.Vector2(0, 0) };
// Nieve y suelo mojado: valen para todo a la vez (0 = nada, 1 = del todo). Cada material puede pedir menos nieve (la calzada).
export const NIEVE = { value: 0 }, MOJADO = { value: 0 };
export function bend(m, extra, leaf, nieve = 1) {
  const std = m.isMeshStandardMaterial;
  m.customProgramCacheKey = () => 'curva|' + (extra || '') + '|' + !!leaf + '|' + !!std;
  m.onBeforeCompile = s => { s.uniforms.uBend = BEND; s.uniforms.uTime = TIME;
    if (leaf) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    if (std) { s.uniforms.uNieve = NIEVE; s.uniforms.uMojado = MOJADO; s.uniforms.uNieveK = { value: nieve };
      s.vertexShader = 'varying float vArriba;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
 { vec3 nA=normal;
#ifdef USE_INSTANCING
 nA=mat3(instanceMatrix)*nA;
#endif
 vArriba=normalize(mat3(modelMatrix)*nA).y; }`);
      s.fragmentShader = 'uniform float uNieve,uMojado,uNieveK; varying float vArriba;\n' + s.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.32*uMojado*step(.6,vArriba)),vec3(.86,.89,.94),uNieve*uNieveK*smoothstep(.35,.8,vArriba));')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor*=mix(1.,.42,uMojado*smoothstep(.8,.97,vArriba));'); }
    s.vertexShader = 'uniform vec2 uBend; uniform float uTime;\n' + s.vertexShader.replace('#include <project_vertex>', `vec4 mvPosition=vec4(transformed,1.);
#ifdef USE_INSTANCING
 mvPosition=instanceMatrix*mvPosition;
#endif
 mvPosition=modelMatrix*mvPosition; ${extra || ''}
 { float dz=max(-mvPosition.z-8.,0.); mvPosition.x+=uBend.x*dz*dz; mvPosition.y+=uBend.y*dz*dz; }
 mvPosition=viewMatrix*mvPosition; gl_Position=projectionMatrix*mvPosition;`);
  }; return m; }
export function mergeG(L) { const o = new THREE.BufferGeometry(); let n = 0; const ix = [], at = Object.keys(L[0].attributes), D = {}; at.forEach(k => D[k] = []); for (const g of L) { for (const k of at) D[k].push(g.attributes[k].array); const c = g.attributes.position.count; if (g.index) for (const i of g.index.array) ix.push(i + n); else for (let i = 0; i < c; i++) ix.push(i + n);
    n += c; } for (const k of at) { const len = D[k].reduce((a, b) => a + b.length, 0), f = new Float32Array(len); let q = 0; for (const a of D[k]) { f.set(a, q); q += a.length; } o.setAttribute(k, new THREE.BufferAttribute(f, L[0].attributes[k].itemSize)); } o.setIndex(ix); return o; }
