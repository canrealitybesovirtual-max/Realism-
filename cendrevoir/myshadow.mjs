// Cendrevoir: your own shadow. The town's shadow map is drawn only when the sun moves (redrawing it every frame for a
// walking body would cost a whole extra town pass on the Quest), so your shadow is a silhouette projected along the
// sun onto the ground you stand on: torso, head, two legs and two arms as capsules, legs and arms swinging with your
// stride. Drawn with depth write so overlapping parts do not darken twice; hidden when a building shades you (a ray
// toward the sun, 5 times a second), indoors, rowing, and with the sun under 2 degrees.
import { overSnow } from './snowglsl.mjs';
export function makeMyShadow(THREE, scene) {
  const SEG = 8, MAXV = 7 * (6 + SEG * 6) + 64;                       // 7 capsules (rect + two caps), head circle
  const pos = new Float32Array(MAXV * 3), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setDrawRange(0, 0);
  const mat = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide, transparent: true, opacity: 0.4, depthWrite: true, forceSinglePass: true, depthFunc: THREE.LessDepth, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false }); overSnow(mat);              // a long winter shadow runs up over the drifts
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh);
  let n = 0, phase = 0, k = 0, gy = 0; const S = new THREE.Vector3();
  const put = (x, z) => { pos[n * 3] = x; pos[n * 3 + 1] = gy; pos[n * 3 + 2] = z; n++; };
  const tri = (a, b, c) => { put(a[0], a[1]); put(b[0], b[1]); put(c[0], c[1]); };
  const proj = (x, y, z) => { const t = (y - gy) / S.y; return [x - S.x * t, z - S.z * t]; };
  function capsule(a, b, r) {                                          // a 2D stadium between the projected ends
    let dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz);
    if (L < 1e-4) { dx = 1; dz = 0; } else { dx /= L; dz /= L; }
    const nx = -dz * r, nz = dx * r;
    tri([a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz]); tri([a[0] + nx, a[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]);
    const a0 = Math.atan2(nz, nx);
    for (let i = 0; i < SEG; i++) { const u = a0 + Math.PI * i / SEG, v = a0 + Math.PI * (i + 1) / SEG;
      tri(a, [a[0] + Math.cos(u) * r, a[1] + Math.sin(u) * r], [a[0] + Math.cos(v) * r, a[1] + Math.sin(v) * r]);
      tri(b, [b[0] - Math.cos(u) * r, b[1] - Math.sin(u) * r], [b[0] - Math.cos(v) * r, b[1] - Math.sin(v) * r]); }
    gy -= 0.0008;                                                      // each part a hair under the one before, so what overlaps is never drawn (and darkened) twice
  }
  // o: pos (feet), yaw, speed (m/s), sunDir, show (bool), strength 0..1
  function update(dt, o) {
    k += ((o.show ? 1 : 0) - k) * Math.min(1, dt * 4);
    if (k < 0.01) { g.setDrawRange(0, 0); return; }
    S.copy(o.sunDir); if (S.y < 0.12) { S.y = 0.12; } S.normalize(); S.multiplyScalar(-1);   // the direction light travels
    phase += dt * Math.min(o.speed, 6) * 2.1; const sw = Math.min(1, o.speed / 1.2) * 0.45;
    const cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), fx = -sy, fz = -cy, rx = cy, rz = -sy;   // forward / right
    const W = (r, f, y) => proj(o.pos.x + rx * r + fx * f, o.pos.y + y, o.pos.z + rz * r + fz * f);
    gy = o.pos.y + 0.012; n = 0;
    const l = Math.sin(phase) * sw, hip = 0.88, sh = 1.42;
    for (const s of [-1, 1]) {
      const a = s * l;                                                       // legs: hip to foot, swinging fore and aft
      capsule(W(s * 0.1, 0, hip), W(s * 0.11, Math.sin(a) * hip, hip - Math.cos(a) * hip + 0.06), 0.075);
      capsule(W(s * 0.2, 0, sh), W(s * 0.24, -Math.sin(a) * 0.62, sh - Math.cos(a) * 0.62), 0.05);   // arms swing against the legs
    }
    capsule(W(0, 0, hip), W(0, 0, sh), 0.17);                              // torso
    capsule(W(0, 0, sh), W(0, 0, 1.58), 0.06);                             // neck
    capsule(W(0, 0.02, 1.57), W(0, 0.02, 1.73), 0.09);                     // head, drawn out by a low sun like the rest
    g.attributes.position.needsUpdate = true; g.setDrawRange(0, n);
    mat.opacity = 0.42 * k * o.strength;
  }
  return { update, mesh };
}
