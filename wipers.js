// Limpiaparabrisas del coche 3D: dos delante y uno en el portón. Se mueven cuando extras.js dice que van puestos.
import * as THREE from 'three';

// punto de giro, inclinación del cristal (grados), hacia fuera del cristal, largo del brazo, ángulo aparcado → ángulo máximo
const ARMS = [
  { p: [-0.48, 1.06, -1.30], tilt: 61, out: -1, len: 0.58, a0: -82, a1: 8 },
  { p: [0.12, 1.06, -1.30], tilt: 61, out: -1, len: 0.55, a0: -82, a1: 8 },
  { p: [0, 1.08, 1.965], tilt: -31, out: 1, len: 0.46, a0: -85, a1: 85, rear: true },
];

export function addWipers(scene) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.6, metalness: 0.2 });
  const arms = ARMS.map(c => {
    // el brazo apoyado en el cristal: se inclina como el parabrisas (delante) o el portón (detrás)
    const pivot = new THREE.Group(); pivot.position.set(...c.p); pivot.rotation.x = THREE.MathUtils.degToRad(c.tilt);
    const swing = new THREE.Group(); pivot.add(swing);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.018, c.len, 0.014), mat); arm.position.set(0, c.len / 2, 0.025 * c.out);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, c.len * 0.85, 0.02), mat); blade.position.set(0.02, c.len * 0.55, 0.03 * c.out);
    swing.add(arm, blade); scene.add(pivot);
    return { c, swing };
  });
  let ph = 0;
  return {
    // period: segundos entre barridos (0 = quietos)
    update(dt, period) {
      const sweep = 1.0;                                  // ida y vuelta en 1 s
      if (period > 0) ph = (ph + dt) % Math.max(period, sweep); else if (ph > 0 && ph < sweep) ph = Math.min(sweep, ph + dt); else ph = 0;
      const k = ph < sweep ? Math.sin(Math.PI * ph / sweep) : 0;
      arms.forEach(({ c, swing }) => { swing.rotation.z = THREE.MathUtils.degToRad(c.a0 + (c.a1 - c.a0) * k); });
    },
  };
}
