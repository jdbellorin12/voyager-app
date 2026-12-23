// Paisaje castellano en tiempo real (estilo simulador de camiones) + la Voyager nueva.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LEN, rng, noise, fbm, canvasTex, speckle, bend, mergeG, BEND, TIME, NIEVE, MOJADO } from './comun.js?v=101';
import { Obra, materiales, rotonda } from './escenarios.js?v=101';
import { escena } from './paisajes.js?v=101';
import { cosa, quita, visto, funde, Cielo } from './cosas.js?v=101';
import { Firme } from './firme.js?v=101';

// ---------- horas del día ----------
export const HORAS = {
  dia: { sun: [-0.55, 0.62, 0.35], sunC: 0xfff1dc, sunI: 4.0, top: 0x2f6fbe, mid: 0x8fbbe2, hor: 0xd9e4ea, hemiS: 0xa9c8ee, hemiG: 0x8d7b55, hemiI: 1.0, fog: 0xc9d6de, exp: 1.14, cloud: 0.46, env: 1.2, lights: 0 },
  tarde: { sun: [-0.80, 0.21, 0.42], sunC: 0xffc388, sunI: 4.2, top: 0x35598f, mid: 0xb3a7a8, hor: 0xffd3a0, hemiS: 0xaebbdc, hemiG: 0x94785a, hemiI: 1.15, fog: 0xe4c6a6, exp: 1.15, cloud: 0.62, env: 1.25, lights: 0.6 },
  noche: { sun: [-0.35, 0.85, 0.45], sunC: 0x9db8ff, sunI: 0.8, top: 0x03060e, mid: 0x0a1222, hor: 0x1c2738, hemiS: 0x6880b0, hemiG: 0x2a2d36, hemiI: 1.25, fog: 0x141d30, exp: 1.5, cloud: 0.35, env: 1.3, lights: 1 },
};
// Cómo cambia cada tiempo la luz del día: gris (color), luz, sol, nubes, relleno del cielo y niebla
const MALO = {
  nubes: { gris: 0.15, luz: 0.98, sol: 0.9, nube: 0.78, hemi: 1.05 }, nublado: { gris: 0.85, luz: 0.8, sol: 0.16, nube: 1.25, hemi: 1.5 },
  lluvia: { gris: 0.9, luz: 0.62, sol: 0.08, nube: 1.3, hemi: 1.5, niebla: 0.0062, agua: 1, faros: 1 }, tormenta: { gris: 0.9, luz: 0.45, sol: 0.05, nube: 1.35, hemi: 1.35, niebla: 0.0075, agua: 1, faros: 1 },
  niebla: { gris: 0.95, luz: 0.88, sol: 0.06, nube: 1.4, hemi: 1.6, niebla: 0.024, faros: 1 }, nieve: { gris: 0.95, luz: 0.92, sol: 0.1, nube: 1.35, hemi: 1.4, niebla: 0.0095, faros: 1 },
};
const C = h => new THREE.Color(h);

const SKY_FS = `varying vec3 vD; uniform vec3 top, mid, hor, sunDir, sunC; uniform float cloud, night, t;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return s;}
void main(){ vec3 d=normalize(vD); float y=max(d.y,0.); vec3 c=mix(hor,mid,smoothstep(0.,.20,y)); c=mix(c,top,smoothstep(.12,.75,y));
 float s=max(dot(d,sunDir),0.); c+=sunC*(pow(s,6.)*.10+pow(s,60.)*.22)*(1.-night*.7)+sunC*smoothstep(.9994,.9998,s)*6.*(1.-night*.6);
 if(d.y>.015){ vec2 p=d.xz/(d.y+.10)*1.15+vec2(t*.004,0.); float a=fb(p),b=fb(p+sunDir.xz*.18); float k=smoothstep(1.02-cloud,1.22-cloud,a+.12*fb(p*4.)); float lit=clamp(.62+(a-b)*2.6,0.,1.);
  vec3 cc=mix(mix(mid,top,.35)*.80,mix(vec3(1.),sunC,.55)*1.12,lit); cc=mix(cc,cc*.10,night); c=mix(c,cc,k*.88*smoothstep(.015,.13,d.y)); }
 if(night>.5&&d.y>0.){ vec2 q=floor(vec2(atan(d.x,d.z)*220.,d.y*260.)); float st=step(.9965,h(q)); c+=st*h(q+3.)*.7*smoothstep(.05,.3,d.y); }
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

// ---------- texturas dibujadas aquí mismo ----------
const groundTex = () => canvasTex(1024, 1024, (g, w, h) => { const R = rng(3); g.fillStyle = '#b8a67c'; g.fillRect(0, 0, w, h);
  const im = g.getImageData(0, 0, w, h), d = im.data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = noise(x / 32, y / 32) * 0.5 + noise(x / 9, y / 9) * 0.3 + R() * 0.35, k = 0.72 + a * 0.5, i = (y * w + x) * 4; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k * 0.97; } g.putImageData(im, 0, 0);
  for (let i = 0; i < 9000; i++) { const x = R() * w, y = R() * h, a = R() * 7, l = 4 + R() * 12; g.strokeStyle = ['rgba(222,200,146,.5)', 'rgba(120,100,60,.45)', 'rgba(150,140,84,.45)'][(R() * 3) | 0]; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
}, { repeat: true });
const leafTex = (cols, seed) => canvasTex(512, 512, (g, w) => { const R = rng(seed);
  for (let i = 0; i < 1150; i++) { const a = R() * 6.283, r = Math.pow(R(), 0.72) * w * (0.30 + 0.17 * Math.abs(Math.sin(a * 2.5 + seed))), x = w / 2 + Math.cos(a) * r, y = w / 2 + Math.sin(a) * r; g.save(); g.translate(x, y); g.rotate(R() * 7); g.fillStyle = cols[(R() * cols.length) | 0]; g.beginPath(); g.ellipse(0, 0, 8 + R() * 6, 3 + R() * 2.5, 0, 0, 7); g.fill(); g.restore(); }
}, { aniso: 4 });
const grassTex = () => canvasTex(512, 256, (g, w, h) => { const R = rng(12); g.lineCap = 'round';
  for (let i = 0; i < 230; i++) { const x = 30 + R() * (w - 60), l = h * (0.35 + R() * 0.6) * (1 - Math.abs(x / w - 0.5) * 0.9), b = (R() - 0.5) * 80; g.strokeStyle = ['#d8c086', '#c4a869', '#e6d3a0', '#a98f56', '#b8a25f', '#8f8a4c'][(R() * 6) | 0]; g.lineWidth = 1.6 + R() * 2.2; g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x, h - l * 0.6, x + b, h - l); g.stroke(); if (R() < 0.35) { g.lineWidth = 5; g.beginPath(); g.moveTo(x + b, h - l); g.lineTo(x + b * 1.15, h - l - 12); g.stroke(); } }
}, { aniso: 4 });
const rockTex = () => canvasTex(256, 256, (g, w, h) => { const R = rng(9); g.fillStyle = '#a19b90'; g.fillRect(0, 0, w, h); speckle(g, w, h, 5000, ['#c2bcb0', '#7d786f', '#b3aa98', '#6d6a64', '#cfc9bd'], 0.5, 1.7, R); speckle(g, w, h, 40, ['rgba(172,160,84,.35)', 'rgba(92,96,84,.4)'], 4, 13, R); }, { repeat: true });

const NCH = 4, ss = THREE.MathUtils.smoothstep;          // trozos que se reciclan
let T = null;                                             // relieve del escenario puesto
// Altura del terreno. d: metros desde el borde del firme (o de la acera)
const y0 = z => Math.sin(z / LEN * Math.PI * 16) * 1.5;
const terr = (x, z) => {
  if (!T) return 0; const der = x > (T.l + T.r) / 2, d = der ? x - T.r : T.l - x, a = d - 1.85;
  if (T.flat) return -0.12;
  const zz = z / LEN * Math.PI * 2, cx = Math.cos(zz) * 1.1, sz = Math.sin(zz) * 1.1, s = der ? 0 : 40;
  const big = fbm(x * 0.018 + s + cx, sz + 5, 4), sm = fbm(x * 0.12 + s + cx * 3, sz * 3 + 9, 3);
  if (T.monte) return der ? -0.12 + ss(d, 1.0, 4.6) * (5.5 + big * 7 + (sm - 0.45) * 4.5 + (noise(x * 1.7 + 3, sz * 9 + cx * 9 + y0(z)) - 0.5) * 1.1) + Math.max(0, d - 4.6) * 0.42 + ss(d, 5, 40) * (big - 0.3) * 26 : -0.12 - ss(d, 1.6, 30) * 13 - Math.max(0, d - 12) * 0.30 + ss(d, 3, 20) * (big - 0.45) * 12 + ss(d, 2, 5) * (sm - 0.45) * 1.6;
  const k = ss(a, 0, 34), dit = T.suave ? 0 : 0.30 * Math.exp(-((a - 1.2) ** 2) / 0.8), amp = der ? T.aR : T.aL;
  if (T.agua && !der) return -0.16 * ss(a, -1.2, 0.4) - ss(a, 1.2, 9) * 3.4 + (sm - 0.45) * 0.5 * ss(a, 1, 4);
  return -0.16 * ss(a, -1.2, 0.4) * (T.suave ? 0.3 : 1) - dit + k * ((big - 0.36) * amp + (sm - 0.45) * 1.4) + Math.max(0, a) * (der ? 0.035 : 0.004); };

export class Mundo {
  constructor(el, { hora = 'tarde', esc = 'carretera', dpr = 2, shadows = true } = {}) {
    this.el = el; const r = this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, dpr)); r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = shadows; r.shadowMap.type = THREE.PCFSoftShadowMap; el.appendChild(r.domElement);
    const s = this.s = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(38, 1, 0.1, 1800); s.fog = new THREE.FogExp2(0xffffff, 0.0021);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { top: { value: C(0) }, mid: { value: C(0) }, hor: { value: C(0) }, sunC: { value: C(0) }, sunDir: { value: new THREE.Vector3() }, cloud: { value: 0.5 }, night: { value: 0 }, t: TIME },
      vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: SKY_FS })); this.sky.renderOrder = -1; s.add(this.sky);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true; const sh = this.sun.shadow; sh.mapSize.set(2048, 2048); sh.bias = -0.0004; sh.normalBias = 0.035; Object.assign(sh.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 90 }); s.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1); s.add(this.hemi);
    this.pm = new THREE.PMREMGenerator(r); this.dist = 0; this.v = 0; this.view = 'detras'; this.orb = { a: 0, e: 0 };
    this.firme = new Firme(); this.build(); this.cosas = []; this.camara = []; this.cielo = new Cielo(s); this.tiempo = 'sol'; this.hora = hora; this.setEsc(esc); this.loaded = this.loadCar(); this.resize(); new ResizeObserver(() => this.resize()).observe(el);
  }
  resize() { const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.cam0 = null; }
  setHora(n) {
    const E = this.E, H = this.H = E.dentro ? { ...HORAS.noche, hemiS: 0xfff0dc, hemiG: 0x8a8378, hemiI: E.ymax < 3 ? 1.5 : 0.9, sunI: 0, fog: E.ymax < 3 ? 0x5b605f : 0x5a4a38, exp: 1.15, env: 1 } : { ...HORAS[n] }; if (E.urb && n !== 'noche') { H.sun = [n === 'dia' ? 0.42 : -0.34, H.sun[1] * 1.25, 0.75]; H.hemiI *= 1.25; }
    const malo = E.dentro ? null : MALO[this.tiempo]; if (malo) { const gris = h => { const c = C(h), k = (c.r + c.g + c.b) / 3; return c.lerp(new THREE.Color(k, k * 1.02, k * 1.07), malo.gris).multiplyScalar(n === 'noche' ? 1 : malo.luz).getHex(); }; for (const k of ['top', 'mid', 'hor', 'fog', 'hemiS']) H[k] = gris(H[k]); if (n !== 'noche' && malo.gris > 0.7) H.top = C(H.top).lerp(C(H.hor), 0.55).getHex(); H.sunI *= malo.sol; H.cloud = malo.nube; H.hemiI *= malo.hemi; if (malo.faros) H.lights = Math.max(H.lights, 0.7); }
    NIEVE.value = this.tiempo === 'nieve' && !E.dentro ? 0.85 : 0; MOJADO.value = malo && malo.agua && !E.dentro ? 1 : 0; this.cielo.lluvia.visible = !!(malo && malo.agua); this.cielo.nieve.visible = !E.dentro && this.tiempo === 'nieve'; this.mtn.forEach((m, i) => { m.visible = !E.dentro && !(E.urb && i > 0) && this.tiempo !== 'niebla'; });
    const u = this.sky.material.uniforms, d = new THREE.Vector3(...H.sun).normalize(); this.hora = n; this.sd = d;
    { const M = materiales(), nn = n === 'noche'; for (const k of ['revoco', 'piso', 'piedraV']) M[k].emissiveIntensity = nn ? 0.9 : n === 'tarde' ? 0.25 : 0; M.charco.opacity = nn || E.dentro ? 0.55 : 0; M.charco.visible = nn || !!E.dentro; M.luz.color.setScalar(nn || E.dentro ? 1.6 : n === 'tarde' ? 0.95 : 0.7); }
    u.top.value = C(H.top); u.mid.value = C(H.mid); u.hor.value = C(H.hor); u.sunC.value = C(H.sunC); u.sunDir.value = d; u.cloud.value = H.cloud; u.night.value = n === 'noche' ? 1 : 0;
    this.sun.color = C(H.sunC); this.sun.intensity = H.sunI; this.hemi.color = C(H.hemiS); this.hemi.groundColor = C(H.hemiG); this.hemi.intensity = H.hemiI; this.s.fog.color = C(H.fog); this.s.fog.density = E.niebla || (E.dentro ? 0.011 : malo && malo.niebla ? malo.niebla : E.urb ? 0.0032 : 0.0021); this.s.background = E.dentro ? C(H.fog) : null; this.sun.castShadow = !E.dentro; { const k = E.urb ? 26 : 17, c = this.sun.shadow.camera; if (c.right !== k) { c.left = c.bottom = -k; c.right = c.top = k; c.updateProjectionMatrix(); } } this.r.toneMappingExposure = H.exp;
    // reflejos: el mismo cielo con el suelo y las lomas oscuras alrededor
    const e = new THREE.Scene(), sk = this.sky.clone(); sk.visible = true; sk.scale.setScalar(0.03); if (!E.dentro) e.add(sk); else { e.background = C(E.ymax < 3 ? 0x3a3c3b : 0x2b241c); for (let i = -4; i < 5; i++) for (const x of E.ymax < 3 ? [0, -9, 9] : [-3, 3]) { const l = new THREE.Mesh(new THREE.BoxGeometry(E.ymax < 3 ? 0.4 : 1, 0.2, 4), new THREE.MeshBasicMaterial({ color: C(E.luzC).multiplyScalar(5) })); l.position.set(x, 5, i * 9); e.add(l); } }
    const g = new THREE.Mesh(new THREE.CircleGeometry(44, 32), new THREE.MeshBasicMaterial({ color: C(H.hemiG).multiplyScalar(n === 'noche' ? 0.5 : 0.62) })); g.rotation.x = -Math.PI / 2; g.position.y = -0.6; e.add(g);
    const rd = new THREE.Mesh(new THREE.PlaneGeometry(9, 86), new THREE.MeshBasicMaterial({ color: C(0x4c4b4a).multiplyScalar(n === 'noche' ? 0.12 : 0.8) })); rd.rotation.x = -Math.PI / 2; rd.position.y = -0.55; e.add(rd);
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(42, 42, 3.6, 48, 1, true), new THREE.MeshBasicMaterial({ side: THREE.BackSide, color: C(H.hemiG).multiplyScalar(n === 'noche' ? 0.4 : 0.5) })); hl.position.y = 1; if (!E.dentro) e.add(hl);
    const tm = this.r.toneMapping; this.r.toneMapping = THREE.NoToneMapping; const t = this.pm.fromScene(e, 0.008, 0.1, 100); this.r.toneMapping = tm; if (this.envT) this.envT.dispose(); this.envT = t; this.s.environment = t.texture;
    this.foc.forEach(l => { l.color = C(E.luzC || 0xffffff); });
    if (this.mtn) this.mtn.forEach((m, i) => { m.material.color = C(H.fog).lerp(C([0x5b6b86, 0x6f6f62, 0x8a7a55][i]), n === 'noche' ? 0.10 : [0.42, 0.5, 0.55][i]); if (n === 'noche') m.material.color.multiplyScalar(0.55); });
    this.applyCar();
  }
  build() {
    const s = this.s, gt = groundTex();
    // sierra al fondo, en tres planos
    this.mtn = [[900, 118, 0.7, 3], [620, 52, 1.5, 11], [430, 26, 2.6, 23]].map(([rad, hh, f, sd]) => { const n = 220, p = [], ix = []; for (let i = 0; i <= n; i++) { const a = Math.PI * (i / n) + Math.PI, x = Math.cos(a) * rad, z = Math.sin(a) * rad, t = i / n * 26 * f; const y = Math.max(2, (Math.pow(fbm(t * 0.45 + sd, sd, 5), 1.25) * 1.9 - 0.18) * hh); p.push(x, -14, z, x, y, z); if (i < n) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ fog: false, side: THREE.DoubleSide })); m.frustumCulled = false; s.add(m); return m; });
    // vegetación y piezas compartidas por todos los escenarios: una sola copia de cada
    this.matT = bend(new THREE.MeshStandardMaterial({ map: gt, vertexColors: true, roughness: 1, envMapIntensity: 0.25 }));
    materiales().campo = this.matT;
    this.arb = [this.tree(rng(5), ['#4c5b2c', '#5d6b34', '#3b4a24', '#6d7a40', '#48562b'], 0), this.tree(rng(8), ['#505f2e', '#6a7440', '#414f28', '#5a6936'], 1), this.tree(rng(15), ['#33492b', '#3f5631', '#2b3f26', '#4a6138'], 2), this.tree(rng(25), ['#6b8a3a', '#7d9a48', '#587432', '#93a955', '#668040'], 3)];
    this.rockG = [1, 2, 3].map(k => { const g = new THREE.IcosahedronGeometry(1, 4), p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 0.70 + 0.55 * fbm(v.x * 1.3 + k * 7, v.y * 1.3 + v.z * 1.7 + k, 3); v.multiplyScalar(n); v.y *= 0.72; p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; });
    this.rockS = (() => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).multiplyScalar(0.8 + 0.4 * noise(p.getX(i) * 2 + 5, p.getY(i) * 2 + p.getZ(i) * 3)); v.y *= 0.7; p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; })();
    this.rockM = bend(new THREE.MeshStandardMaterial({ map: rockTex(), roughness: 0.95, envMapIntensity: 0.3 }));
    const gq = new THREE.PlaneGeometry(1.5, 0.75); gq.translate(0, 0.36, 0); this.grassG = mergeG([gq, gq.clone().rotateY(Math.PI / 2)]); { const n = this.grassG.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); }
    this.grassM = bend(new THREE.MeshStandardMaterial({ map: grassTex(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.2 }), 'mvPosition.x+=sin(uTime*2.+mvPosition.x*3.+mvPosition.z)*.03*uv.y;', true);
    { const q = new THREE.PlaneGeometry(1.25, 1.0); q.translate(0, 0.55, 0); this.cepaG = mergeG([q, q.clone().rotateY(1.05), q.clone().rotateY(2.1)]); const g = this.cepaG, n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n.count * 3).fill(0.85), 3)); }
    this.steel = bend(new THREE.MeshStandardMaterial({ color: 0xa3a7a9, roughness: 0.48, metalness: 0.75, side: THREE.DoubleSide }));
    const planta = i => (o, l) => { const t = this.arb[i]; o.inst(t.trunk, t.tm, l); o.inst(t.leaf, t.lm, l); };
    this.kit = { encina: planta(0), cipres: planta(2), platanos: planta(3), mata: planta(1), roca: (o, l) => o.inst(this.rockG[0], this.rockM, l), piedras: (o, l) => o.inst(this.rockS, this.rockM, l), hierba: (o, l) => o.inst(this.grassG, this.grassM, l, null, false),
      olivo: (o, l) => { const t = this.arb[1]; o.inst(t.trunk, t.tm, l); o.inst(t.leaf, t.lm, l, [0xd9e2d6, 0xcfdacb, 0xe2e8dc]); }, cepa: (o, l) => o.inst(this.cepaG, this.arb[3].lm, l, [0xc9b27a, 0xb9c07c, 0xd3a968]) };
    this.foc = [0, 1].map(() => { const l = new THREE.PointLight(0xffffff, 0, 16, 1.6); s.add(l); return l; });
    // sombra de contacto y luces
    const ct = canvasTex(256, 512, (g, w, h) => { g.filter = 'blur(22px)'; g.fillStyle = 'rgba(0,0,0,.95)'; g.fillRect(40, 44, w - 80, h - 88); }, { srgb: false }); this.contact = new THREE.Mesh(new THREE.PlaneGeometry(2.75, 6.3), new THREE.MeshBasicMaterial({ map: ct, transparent: true, depthWrite: false, opacity: 0.97 })); this.contact.rotation.x = -Math.PI / 2; this.contact.position.set(0, 0.012, 0.04);
    this.spot = [-0.68, 0.68].map(x => { const l = new THREE.SpotLight(0xfff0d0, 0, 95, 0.52, 0.85, 1.0); l.position.set(x, 0.76, -2.3); l.target.position.set(x * 1.5, -0.4, -22); return l; });
  }
  // Cambia de escenario: se construye un trozo y se repite
  setEsc(n) {
    const E = this.E = escena(n); this.esc = n; (this.cosas || []).forEach(o => { this.s.remove(o); quita(o); }); this.cosas = []; T = E.T; const M = materiales(), R = rng(21); if (!this.vias) this.vias = {};
    if (this.mundoG) { this.s.remove(this.mundoG); this.mundoG.traverse(o => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); }); }
    const G = this.mundoG = new THREE.Group(); this.s.add(G); if (E.pose) { G.position.set(E.pose[0], 0, E.pose[1]); G.rotation.y = E.pose[2]; } this.ch = []; this.dist = 0;
    this.mtn.forEach((m, i) => { m.visible = !E.dentro && !(E.urb && i > 0); m.scale.y = E.sierra || 1; m.position.y = T || E.gira ? 0 : -14; }); this.sky.visible = !E.dentro;
    if (E.gira) { this.rot = rotonda(M, this.kit, E); G.add(this.rot); this.firme.pon(this.rot, this.anillo(E.rot)); this.firme.busca(G); this.setHora(this.hora); return; }
    this.rot = null; const V = E.via, L = V.x1 - V.x0, viaM = this.via(E.base || n, V);
    const c0 = new THREE.Group(), ch = m => { m.receiveShadow = true; m.frustumCulled = false; c0.add(m); return m; }, o = new Obra(M);
    const rg = new THREE.PlaneGeometry(L, LEN, 6, 60); rg.rotateX(-Math.PI / 2); rg.translate((V.x0 + V.x1) / 2, 0, -LEN / 2); ch(new THREE.Mesh(rg, viaM)); if (V.asf) this.firme.pon(c0, rg.clone());
    if (T) for (const sd of [-1, 1]) ch(new THREE.Mesh(this.ladera(sd), T.monte && sd > 0 ? M.roca : this.matT));
    if (E.build) E.build(o, R, { ...this.kit, viaM }); if (E.cultivo) E.cultivo(o, R, { ...this.kit, terr });
    if (T && T.agua) { const w = new THREE.PlaneGeometry(700, LEN, 20, 20); w.rotateX(-Math.PI / 2); w.translate(T.l - 3.5 - 350, -1.35, -LEN / 2); o.add('agua', w, 0x9fcdec); }
    // vegetación suelta, siempre fuera del firme
    const [e1, e2, pi, , ro, ma] = E.veg, D = (n2, d0, d1, k0, k1, pw = 1) => Array.from({ length: n2 }, () => { const sd = R() < 0.5 ? -1 : 1, d = d0 + (d1 - d0) * Math.pow(R(), pw), x = sd > 0 ? T.r + d : T.l - d, z = -R() * LEN, k = k0 + R() * (k1 - k0); return [x, terr(x, z), z, k, R() * 7]; }).filter(p => !(T.monte && p[0] > 0 && p[0] < T.r + 5.5));
    [[e1, 9, 115, 0.8, 1.35, 1.5, 0], [e2, 7, 105, 0.7, 1.2, 1.4, 1], [pi, T && T.monte ? 5 : 12, T && T.monte ? 70 : 125, 0.9, 1.5, 1.2, 2]].forEach(([k, a, b, c, d, p, i]) => { if (k) { const t = this.arb[i], l = D(k, a, b, c, d, p); o.inst(t.trunk, t.tm, l); o.inst(t.leaf, t.lm, l); } });
    if (ro) this.rockG.forEach(g => o.inst(g, this.rockM, D(ro / 3 | 0, 4, 80, 0.3, 1.7, 1.5).map(a => [a[0], a[1] + a[3] * 0.12, a[2], a[3], a[4]])));
    if (ma) o.inst(this.grassG, this.grassM, D(ma, T.suave ? 0.1 : 0.8, 42, 0.45, 1.15, 2.1), null, false);
    if (E.rail) { const m = ch(new THREE.Mesh(this.rail(E.rail === 1 ? 5.25 : E.rail), this.steel)); m.castShadow = true; } if (E.railL) { const m = ch(new THREE.Mesh(this.rail(-5.1), this.steel)); m.castShadow = true; }
    if (E.hitos) for (const z of [-10, -60, -110]) { o.box('prop', -5.35, terr(-5.35, z), z, 0.12, 1.05, 0.05, 0xeeece6); o.box('prop', -5.35, terr(-5.35, z) + 0.8, z, 0.13, 0.2, 0.06, 0x18181a); o.box('luz', -5.35, terr(-5.35, z) + 0.84, z, 0.06, 0.12, 0.075, 0xc9772a); }
    o.fin(c0); for (let k = 0; k < (E.trozos || NCH); k++) { const g = k ? c0.clone() : c0; G.add(g); this.ch.push(g); } this.firme.busca(G);
    this.setHora(this.hora);
  }
  // calzada de una rotonda (anillo y salidas), para la capa del asfalto en mal estado
  anillo({ ri, ro, salidas, giro, ancho }) {
    const r = new THREE.RingGeometry(ri + 0.05, ro - 0.05, 72, 1); r.rotateX(-Math.PI / 2); const L = [r];
    for (let e = 0; e < salidas; e++) { const p = new THREE.PlaneGeometry(60, ancho - 0.3, 14, 1); p.rotateX(-Math.PI / 2); p.translate(ro + 30, 0, 0); p.rotateY(e * Math.PI * 2 / salidas + giro); L.push(p); } const g = mergeG(L); g.translate(0, 0.009, 0); return g;
  }
  // Firme de cada escenario: se guardan los 5 últimos, para no llenar la memoria del iPhone
  via(n, V) {
    let m = this.vias[n]; if (m) delete this.vias[n]; else m = bend(new THREE.MeshStandardMaterial({ map: V.tex(), roughness: V.rough ?? 0.86, envMapIntensity: V.rough < 0.5 ? 0.8 : 0.5 }), '', false, 0.3);
    this.vias[n] = m; const k = Object.keys(this.vias); if (k.length > 5) { const v = this.vias[k[0]]; delete this.vias[k[0]]; v.map.dispose(); v.dispose(); } return m;
  }
  ladera(sd) {
    const xs = [], nz = 48, p = [], uv = [], c = [], ix = [], col = new THREE.Color(), w = new THREE.Color(0xffffff); if (T.monte && sd > 0) for (let i = 0; i <= 46; i++) xs.push(i < 24 ? i * 0.27 : 6.2 + 120 * Math.pow((i - 23) / 23, 2)); else for (let i = 0; i <= 46; i++) xs.push(170 * Math.pow(i / 46, 2.3));
    for (let j = 0; j <= nz; j++) for (let i = 0; i < xs.length; i++) { const x = sd > 0 ? T.r + xs[i] : T.l - xs[i], z = -j / nz * LEN, y = terr(x, z); p.push(x, y, z); T.monte && sd > 0 ? uv.push(z / 15, (xs[i] * 0.55 + y) / 15) : uv.push(x / 7.5, z / 7.5);
      const f = noise(x * 0.05 + 7, Math.sin(z / LEN * 6.283) * 2 + 3), gr = Math.max(ss(f, 0.52, 0.8), T.verde || 0), gv = T.suave ? 0 : ss(1.35 - xs[i], 0, 0.7); col.copy(w).lerp(new THREE.Color(0xa7ad72), gr * 0.75).lerp(new THREE.Color(0xb9b3a8), gv); if (T.monte && sd > 0) { col.setHex(0xd2c8b6).lerp(new THREE.Color(0x9da070), ss(xs[i], 6, 14)); } c.push(col.r, col.g, col.b);
      if (i < xs.length - 1 && j < nz) { const a = j * xs.length + i, b = a + xs.length; sd > 0 ? ix.push(a, a + 1, b, a + 1, b + 1, b) : ix.push(a, b, a + 1, a + 1, b, b + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
  }
  tree(R, cols, kind) {
    const lt = leafTex(cols, (R() * 1e4) | 0), lm = bend(new THREE.MeshStandardMaterial({ map: lt, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.2, vertexColors: true }), '', true);
    const parts = [], v = new THREE.Vector3(), n = kind === 2 ? 190 : 230, H = kind === 2 ? 7.4 : kind === 3 ? 8 : 4.3;
    for (let i = 0; i < n; i++) { const s = kind === 2 ? 1.05 : 1.2, g = new THREE.PlaneGeometry(s, s); let a = R() * 6.283, e = Math.acos(1 - 1.55 * R()), rad = 0.72 + 0.28 * R(), cx, cy, cz;
      if (kind === 2) { const h = R(); cy = 2.0 + h * 5.4; const w = (1 - h) * 1.7 + 0.25; cx = Math.cos(a) * w * rad; cz = Math.sin(a) * w * rad; v.set(Math.cos(a), 0.35, Math.sin(a)); } else { const K = kind === 3, lob = 1 + 0.22 * Math.sin(a * 3 + kind * 2) + 0.12 * Math.sin(e * 5); v.set(Math.sin(e) * Math.cos(a), Math.cos(e), Math.sin(e) * Math.sin(a)); cx = v.x * 2.35 * rad * lob; cz = v.z * 2.25 * rad * lob; cy = (K ? 5.2 : 2.75) + v.y * (K ? 2.4 : 1.55) * rad * lob; }
      g.rotateZ(R() * 7); g.lookAt(new THREE.Vector3(v.x + (R() - 0.5) * 1.6, v.y + (R() - 0.5) * 1.2, v.z + (R() - 0.5) * 1.6)); g.translate(cx, cy, cz); const nn = v.clone().normalize(), c = []; for (let k = 0; k < 4; k++) { g.attributes.normal.setXYZ(k, nn.x, nn.y * 0.8 + 0.25, nn.z); const sh = 0.50 + 0.75 * THREE.MathUtils.smoothstep(cy, H * 0.35, H) + (rad - 0.86) * 1.6 + (R() - 0.5) * 0.12; c.push(sh, sh, sh); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); parts.push(g); }
    const tr = new THREE.CylinderGeometry(0.13, 0.26, kind === 2 ? 6 : kind === 3 ? 4.6 : 2.6, 7, 1); tr.translate(0, kind === 2 ? 3 : kind === 3 ? 2.2 : 1.2, 0); return { leaf: mergeG(parts), lm, trunk: tr, tm: this.trm || (this.trm = bend(new THREE.MeshStandardMaterial({ color: 0x3d3832, roughness: 1, envMapIntensity: 0.2 }))) };
  }
  rail(X) { const s = Math.sign(X), pf = [[0, 0.40], [0.05, 0.44], [0.05, 0.50], [0, 0.555], [0.05, 0.61], [0.05, 0.67], [0, 0.71]], p = [], ix = [], n = 30; for (let j = 0; j <= n; j++) for (const [a, y] of pf) p.push(X - a * s, y - 0.08, -j / n * LEN); const w = pf.length; for (let j = 0; j < n; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i, b = a + w; ix.push(a, a + 1, b, a + 1, b + 1, b, a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); const L = [g.toNonIndexed()]; for (let z = 2; z < LEN; z += 4) { const b = new THREE.BoxGeometry(0.06, 0.85, 0.10).toNonIndexed(); b.translate(X + 0.05 * s, 0.22, -z); b.deleteAttribute('uv'); b.deleteAttribute('normal'); L.push(b); } const m = mergeG(L); m.computeVertexNormals(); return m; }
  async loadCar() {
    const tl = new THREE.TextureLoader(), [a, b] = await Promise.all([ASSET.paint, ASSET.photo].map(u => tl.loadAsync(ASSET.dir + u))); for (const t of [a, b]) { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; }
    const g = await new GLTFLoader().parseAsync(await new Response((await fetch(ASSET.dir + ASSET.coche)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), ''), S = (c, r, m = 0, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o }), dbl = { side: THREE.DoubleSide };
    const lin = (r, g2, b2) => new THREE.Color(r, g2, b2), M = this.M = {
      paint: new THREE.MeshPhysicalMaterial({ map: a, roughness: 0.34, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1 }),
      gapm: S(0x030303, 0.8, 0, dbl), rubber: S(0x0c0c0d, 0.5), plastic: S(0x17171a, 0.5, 0, dbl), glassF: S(0x223029, 0.03, 0, { transparent: true, opacity: 0.38 }), glassW: S(0x24332c, 0.03, 0, { transparent: true, opacity: 0.42 }), glassR: S(0x101614, 0.03, 0, { transparent: true, opacity: 0.62 }), glassD: S(0x050607, 0.035, 0, { transparent: true, opacity: 0.93 }), frit: S(0x040405, 0.05),
      chrome: S(0xd8dadd, 0.10, 1, dbl), headl: S(0xffffff, 0.10, 0.1, { map: b, emissive: 0xfff2d8, emissiveMap: b, emissiveIntensity: 0 }), taill: S(0xffffff, 0.10, 0, { map: b, emissive: 0xff2010, emissiveMap: b, emissiveIntensity: 0 }), revl: S(0xffffff, 0.12, 0, { map: b }), photo: S(0xffffff, 0.5, 0, { map: b }), photoC: S(0xffffff, 0.2, 0.45, { map: b, ...dbl }), plate: S(0xffffff, 0.4, 0, { map: b, ...dbl }), brk3: S(0x5a0508, 0.1, 0, { emissive: 0xff1808, emissiveIntensity: 0 }), dark: S(0x050505, 1, 0, dbl),
      tyre: S(0x1b1b1c, 0.85), tread: S(0x161617, 0.9, 0, dbl), alloy: S(0xb9bbbc, 0.28, 1, dbl), rimin: S(0x3a3a3b, 0.6, 0.8, dbl), gold: S(0xc89a4a, 0.35, 1), lug: S(0x9a9a9a, 0.35, 1), mirr: S(0x131416, 0.2, 0.2), mglass: S(0xe8eef2, 0.03, 1), gloss: S(0x0b0b0c, 0.12, 0, dbl), amber: S(0xd9691a, 0.2, 0, { emissive: 0xff7a10, emissiveIntensity: 0.1 }), rail: S(0x141416, 0.42), steel: S(0x9a968e, 0.55, 0.9), inner: S(0x3c3c3a, 1), seat: S(0x4d4f4c, 0.9), dash: S(0x6a6c68, 0.85, 0, dbl) };
    const car = this.car = new THREE.Group(), body = g.scene.getObjectByName('car'), wh = g.scene.getObjectByName('wheel'); g.scene.traverse(o => { if (o.isMesh) { const n = o.material.name; o.material = M[n] || M.dark; o.castShadow = !/glass|photo|headl|taill|inner|seat|dash/.test(n); o.receiveShadow = !/glass/.test(n); if (/glass/.test(n)) o.renderOrder = 2; } });
    this.wheels = []; for (const [z, sd] of [[-1.515, -1], [-1.515, 1], [1.515, -1], [1.515, 1]]) { const w = new THREE.Group(), i = wh.clone(true); w.add(i); if (sd > 0) w.rotation.y = Math.PI; w.position.set(sd * 0.852, 0.3375, z); i.userData.dir = sd > 0 ? 1 : -1; this.wheels.push(i); car.add(w); }
    this.bodyG = new THREE.Group(); this.bodyG.add(body); this.piezas(); car.add(this.bodyG, this.contact, ...this.spot, ...this.spot.map(l => l.target)); car.position.x = 1.85; this.s.add(car); this.applyCar(); return this;
  }
  setTiempo(k) { if (k === this.tiempo) return; this.tiempo = k; this.setHora(this.hora); }
  applyCar() { if (!this.M) return; const k = this.apagado ? 0 : this.H.lights; this.M.headl.emissiveIntensity = k * 1.6; this.M.taill.emissiveIntensity = k * 1.5; this.spot.forEach(l => { l.intensity = k === 1 ? (this.E.dentro ? 30 : 85) : 0; }); for (const m of Object.values(this.M)) m.envMapIntensity = this.H.env; }
  // Limpias (giran sobre su eje, pegados al cristal) y luces que se encienden aparte
  piezas() {
    const G = this.bodyG; G.updateMatrixWorld(true); this.limpias = LIMPIAS.map(([n, p, e, max]) => { const P = new THREE.Group(); P.position.set(...p); P.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...e).normalize()); G.add(P); P.updateMatrixWorld(true); const L = []; G.traverse(o => { if (o.name.startsWith(n) && o.parent !== P && !o.parent.name.startsWith(n)) L.push(o); }); const q = new THREE.Group(); P.add(q); q.updateMatrixWorld(true); L.forEach(o => q.attach(o)); return { q, max }; }); this.barrido = 0;
    const halo = (a, b) => new THREE.SpriteMaterial({ map: canvasTex(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, a); r.addColorStop(0.3, b); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false });
    const pon = (m, x, y, z, k, ky = k) => { const s = new THREE.Sprite(m); s.position.set(x, y, z); s.scale.set(k, ky, 1); s.visible = false; G.add(s); return s; };
    this.inter = [-1, 1].map(s => { const m = halo('rgba(255,205,90,1)', 'rgba(255,140,0,.55)'); return [pon(m, s * 0.79, 0.68, -2.44, 0.62), pon(m, s * 0.93, 0.823, -1.125, 0.2), pon(m, s * 0.86, 1.06, 2.56, 0.62)]; });
    const r = halo('rgba(255,70,50,1)', 'rgba(255,0,0,.45)'), b = halo('rgba(255,255,255,1)', 'rgba(230,240,255,.5)'); this.freno = [pon(r, -0.83, 1.0, 2.58, 0.75), pon(r, 0.83, 1.0, 2.58, 0.75), pon(r, 0, 1.655, 2.45, 0.7, 0.24)]; this.atras = [pon(b, -0.83, 0.84, 2.6, 0.55), pon(b, 0.83, 0.84, 2.6, 0.55)]; this.k = { bk: 0, rv: 0, in: [0, 0] };
  }
  // l: { freno, atras, izq, der } de 0 a 1 · periodo de los limpias en segundos (0 = quietos)
  luces(dt, l, periodo) {
    if (!this.limpias) return; const K = this.k, va = (a, b, s) => a + (b - a) * Math.min(1, dt * s), pon = (L, o) => { L[0].material.opacity = o; L.forEach(s => { s.visible = o > 0.02; }); };
    K.bk = va(K.bk, l.freno ? 1 : 0, l.freno ? 14 : 6); K.rv = va(K.rv, l.atras ? 1 : 0, 10); K.in[0] = va(K.in[0], l.izq, 25); K.in[1] = va(K.in[1], l.der, 25);
    pon(this.freno, K.bk * 0.9); pon(this.atras, K.rv * 0.95); pon(this.inter[0], K.in[0]); pon(this.inter[1], K.in[1]); this.M.taill.emissiveIntensity = (this.apagado ? 0 : Math.max(0.35, this.H.lights * 1.2)) + K.bk * 1.9; this.M.brk3.emissiveIntensity = K.bk * 3.5;
    const s = 1.1; if (periodo > 0) this.barrido = (this.barrido + dt) % Math.max(periodo, s); else this.barrido = this.barrido > 0 && this.barrido < s ? this.barrido + dt : 0;
    const a = this.barrido < s ? (1 - Math.cos(2 * Math.PI * this.barrido / s)) / 2 : 0; this.limpias.forEach(p => { p.q.rotation.z = p.max * a; });
  }
  // Calzada del escenario puesto, para colocar lo que ve la cámara y lo que aparece delante
  calzada() { return CALZADA[this.E.base || this.esc] || CALZADA[this.esc] || (this.E.via && this.E.via.x1 - this.E.via.x0 < 6 ? { L: 0, R: 3.7, C: 0, mia: [1.85], suya: [1.2] } : { L: -3.5, R: 3.5, C: 0, mia: [1.85], suya: [-1.75] }); }
  aparece(f, d) {
    if (this.E.gira || this.E.dentro || this.E.unico || !/^(semaforo|paso|stop|ceda|colegio|obras|tren|peaje)$/.test(f)) return;
    // el mapa pone varios puntos para un mismo cruce (uno por cada acera o carril): se dibuja uno, y el semáforo gana al paso
    const j = this.cosas.find(q => Math.abs(q.position.z + d) < 16 && (q.f === f || /paso|semaforo/.test(f + q.f))); if (j) { if (f !== 'semaforo' || j.f === f) return; this.s.remove(j); quita(j); this.cosas.splice(this.cosas.indexOf(j), 1); }
    const o = cosa(f, this.calzada()); o.f = f; o.position.z = -d; this.s.add(o); this.cosas.push(o); }
  brake(on) { if (!this.M) return; this.M.taill.emissiveIntensity = on ? 3 : this.H.lights * 0.9; this.M.brk3.emissiveIntensity = on ? 3.5 : 0; }
  piso() { return 0; }   // altura del suelo en un punto de la escena; solo cambia en la ciudad, que tiene cuestas
  step(dt, t) {
    TIME.value = t; this.dist += this.v * dt; this.cosas = this.cosas.filter(q => { q.position.z += this.v * dt; if (q.position.z < 40 && q.position.z > -170) return true; this.s.remove(q); quita(q); return false; }); this.cielo.step(dt, t, this.v); const o = ((this.dist % LEN) + LEN) % LEN; this.ch.forEach((g, i) => { g.position.z = o + 12 - (i - 0) * LEN + (LEN - 12 > 0 ? 0 : 0) + 30; });
    const E = this.E, kb = E.bend ?? 1; if (this.rot) this.rot.rotation.y = -this.dist / E.gira; if (E.dentro) this.foc.forEach((l, i) => { const p = E.paso, z = ((((this.dist + 6) % p) + p) % p) - p / 2 + (i - 0.5) * p; l.position.set(1.85, E.foco, z); l.intensity = E.ymax < 3 ? 11 : 34; }); else this.foc.forEach(l => { l.intensity = 0; });
    // la carretera se curva como gira el coche de verdad (curva = 1/radio, + a la derecha)
    this.cv = (this.cv || 0) + (THREE.MathUtils.clamp((this.curva || 0) / 2, -0.0022, 0.0022) * 1000 * (E.gira || E.bend === 0 ? 0 : 1) - (this.cv || 0)) * Math.min(1, dt * 1.6); const c1 = this.cv; BEND.value.set(c1 * 0.001, 0);
    if (this.car) { const w = this.v * dt / 0.3375; this.wheels.forEach(i => { i.rotation.x -= w * -i.userData.dir * -1; }); this.firme.step(dt); const bt = this.firme.bote(this.dist, this.v); this.bodyG.position.y = Math.sin(t * 9) * 0.0025 * Math.min(1, this.v / 15) + bt[0]; this.bodyG.rotation.x = bt[1]; this.bodyG.rotation.z = c1 * 0.012; this.car.rotation.y = -c1 * 0.012; }
    const cx = 1.85, tgt = new THREE.Vector3(cx, 0, 0), V = this.view === 'detras' && this.E.cam || CAMS[this.view], tall = this.cam.aspect < 1; let p = new THREE.Vector3(...(tall ? V.pt : V.p)), l = new THREE.Vector3(...(tall ? V.lt : V.l)); if (this.orb.a || this.orb.e) { const rel = p.clone().sub(l), sp = new THREE.Spherical().setFromVector3(rel); sp.theta += this.orb.a; sp.phi = THREE.MathUtils.clamp(sp.phi - this.orb.e, 0.5, 1.52); p = new THREE.Vector3().setFromSpherical(sp).add(l); } let fk = 1; if (E.k && this.view !== 'detras') { fk = E.k; p.sub(l).multiplyScalar(fk).add(l); } if (this.zoom && this.zoom !== 1) p.sub(l).multiplyScalar(this.zoom).add(l); if (E.urb && !E.gira && this.view === 'lado') p.y += 1.7; if (E.ymax) p.y = Math.min(p.y, E.ymax); p.x += cx; l.x += cx; p.y = Math.max(p.y, this.piso(p.x, p.z) + 0.35);
    if (!this.cam0) this.cam0 = [p.clone(), l.clone()]; const k = this.still ? 1 : 1 - Math.exp(-dt * 5); this.cam0[0].lerp(p, k); this.cam0[1].lerp(l, k); this.cam.position.copy(this.cam0[0]); this.cam.lookAt(this.cam0[1]); this.cam.fov = 2 * Math.atan(Math.tan((tall ? V.ft : V.f) * Math.PI / 360) / fk) * 180 / Math.PI; this.cam.updateProjectionMatrix();
    this.sun.target.position.set(cx, 0, -5); this.sun.position.copy(this.sun.target.position).addScaledVector(this.sd, 40); this.sky.position.copy(this.cam.position); this.r.render(this.s, this.cam);
  }
}
// limpias: pieza, eje de giro, hacia dónde mira el cristal, y cuánto barre
const LIMPIAS = [['limA', [-0.62, 1.086, -1.43], [-0.1, 0.885, -0.45], 1.5], ['limB', [0.72, 1.082, -1.375], [0.12, 0.88, -0.46], -1.35], ['limC', [0.12, 1.208, 2.43], [0.02, 0.45, 0.89], 2.1]];
// calzada en metros: bordes, línea del centro, y el centro de los carriles de tu sentido y del contrario
const CALZADA = {
  autovia: { L: -3.45, R: 3.65, C: 0.1, mia: [1.85, -1.7], suya: [] }, avenida: { L: -3.1, R: 3.9, C: 0.05, mia: [1.85, -1.6], suya: [-7.2] }, calle: { L: -1, R: 4.4, C: 0, mia: [1.85], suya: [-0.1] },
  muralla: { L: -1.5, R: 4.6, C: 0, mia: [1.85], suya: [-0.2] }, muralla_as: { L: -1.5, R: 4.6, C: 0, mia: [1.85], suya: [-0.2] }, poligono: { L: -4.5, R: 3.75, C: 0, mia: [1.85], suya: [-2] }, tierra: { L: -0.6, R: 4.3, C: 0, mia: [1.85], suya: [0.8] }, parking: { L: -2, R: 6, C: 0, mia: [1.85], suya: [-0.8] }, garaje: { L: -2, R: 5.6, C: 0, mia: [1.85], suya: [-0.4] },
};
export const CAMS = { detras: { p: [-1.9, 2.25, 9.6], l: [0.0, 1.05, -2], f: 34, pt: [-1.6, 3.0, 12.6], lt: [0.55, 1.7, -4], ft: 42 }, lado: { p: [-7.6, 1.35, 3.2], l: [0, 0.85, -0.1], f: 34, pt: [-13.6, 1.9, 8.0], lt: [0, 1.6, 0], ft: 40 }, frente: { p: [-4.4, 1.25, -7.2], l: [0, 0.8, -0.2], f: 34, pt: [-7.8, 1.8, -13.6], lt: [0, 1.5, 0], ft: 38 }, roces: { p: [6.2, 1.5, 6.4], l: [0, 0.85, 0.4], f: 34, pt: [3.4 + 5.6, 1.9, 10.5], lt: [0, 1.5, 0], ft: 40 } };
export const ASSET = { dir: 'models/', paint: 'paint.webp?v=101', photo: 'photo.webp?v=101', coche: 'voyager84.bin?v=101' };
