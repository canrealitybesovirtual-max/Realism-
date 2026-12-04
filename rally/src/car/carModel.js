// Rally hatchback: lofted body sections (local x = left, y = up, z = forward; origin at the
// centre of gravity), canvas livery with painted windows, wheels that spin / steer / travel,
// a cockpit (dash, live gauges, wheel, seats, roll cage) for the seated VR view, and dents.
import * as THREE from 'three';
import { CAR } from './vehicle.js';

// [z, halfWidth, floorY, beltY, roofY, roofHalfW]  (y relative to ground)
const BODY = [
  [-2.02, 0.80, 0.30, 0.62, 0.62, 0.0], [-1.95, 0.86, 0.24, 0.86, 0.95, 0.55], [-1.75, 0.89, 0.22, 0.92, 1.30, 0.62],
  [-1.2, 0.90, 0.22, 0.94, 1.38, 0.66], [-0.3, 0.90, 0.22, 0.95, 1.40, 0.67], [0.25, 0.90, 0.22, 0.95, 1.36, 0.64],
  [0.65, 0.89, 0.24, 0.93, 1.05, 0.55], [1.2, 0.86, 0.27, 0.86, 0.88, 0.0], [1.75, 0.80, 0.30, 0.76, 0.76, 0.0], [2.03, 0.70, 0.34, 0.58, 0.58, 0.0],
];
function livery(seedText) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d');
  x.fillStyle = '#eceef0'; x.fillRect(0, 0, 1024, 512);
  // diagonal stripes in two colours, number panels on the doors, sponsor blocks
  x.fillStyle = '#c8102e'; x.beginPath(); x.moveTo(0, 300); x.lineTo(1024, 170); x.lineTo(1024, 260); x.lineTo(0, 390); x.fill();
  x.fillStyle = '#0d2c6c'; x.beginPath(); x.moveTo(0, 390); x.lineTo(1024, 260); x.lineTo(1024, 300); x.lineTo(0, 430); x.fill();
  x.fillStyle = '#16181b'; x.fillRect(0, 440, 1024, 72);
  for (const side of [0, 512]) { x.fillStyle = '#fff'; x.fillRect(side + 230, 150, 120, 90); x.fillStyle = '#111'; x.font = 'bold 76px system-ui'; x.textAlign = 'center'; x.fillText(String(seedText).slice(-2).padStart(2, '0'), side + 290, 222); }
  x.fillStyle = '#111'; x.font = 'bold 34px system-ui'; x.fillText('RALLY VR', 512, 110);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
// Loft a band (y from yA to yB per section) around both sides; u = path round the band, v = z.
function loftBand(sec, yA, yB, wA, wB, steps = 10) {
  const pos = [], uv = [], idx = []; const n = sec.length, cols = steps * 2 + 3;
  for (let i = 0; i < n; i++) {
    const s = sec[i], z = s[0];
    const ring = [];
    for (let k = 0; k <= steps; k++) { const t = k / steps, y = yA(s) + (yB(s) - yA(s)) * t, w = wA(s) + (wB(s) - wA(s)) * Math.sin(t * Math.PI * 0.5) ** 0.6; ring.push([w, y]); }
    const pts = [...ring.map(([w, y]) => [w, y]), ...ring.slice().reverse().map(([w, y]) => [-w, y])];
    pts.push(pts[0]);
    pts.forEach(([px, py], k) => { pos.push(px, py - CAR.cogH, z); uv.push(k / (pts.length - 1), (z + 2.05) / 4.1); });
  }
  const per = steps * 2 + 3;
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < per - 1; k++) { const a = i * per + k, b = a + 1, c = a + per, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function wheel() {
  const g = new THREE.Group(), R = CAR.wheelR;
  // tyre: lathe profile with shoulders; tread blocks as a normal-ish pattern via segments
  const prof = []; for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + i / 12 * Math.PI; prof.push(new THREE.Vector2(R - 0.07 + Math.cos(a) * 0.07, Math.sin(a) * 0.1)); }
  const tg = new THREE.LatheGeometry(prof, 36); tg.rotateZ(Math.PI / 2);
  const tyre = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.92 }));
  const rimM = new THREE.MeshStandardMaterial({ color: 0xd8d8dc, metalness: 0.85, roughness: 0.32 });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.09, R - 0.09, 0.18, 24, 1, true), rimM); rim.rotation.z = Math.PI / 2;
  const face = new THREE.Group();
  for (let k = 0; k < 6; k++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.03, R * 1.3, 0.05), rimM); s.rotation.x = k / 6 * Math.PI; face.add(s); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12), rimM); hub.rotation.z = Math.PI / 2; face.add(hub); face.position.x = 0.07;
  g.add(tyre, rim, face);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.7, R * 0.7, 0.03, 24), new THREE.MeshStandardMaterial({ color: 0x555, metalness: 0.9, roughness: 0.4 })); disc.rotation.z = Math.PI / 2;
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.12), new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.4 })); caliper.position.set(0.02, R * 0.55, 0);
  const spinner = new THREE.Group(); spinner.add(tyre, rim, face); g.add(spinner, disc, caliper); g.userData.spinner = spinner;
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function gaugeCanvas() { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { c, x: c.getContext('2d'), t }; }

export function buildCar(seedText = '1977') {
  const root = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ map: livery(seedText), roughness: 0.38, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b1014, roughness: 0.05, metalness: 0.2, transmission: 0, opacity: 0.55, transparent: true, clearcoat: 1 });
  const black = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.7 });
  const lower = loftBand(BODY, s => s[2], s => s[3], s => s[1] - 0.06, s => s[1], 8);
  const body = new THREE.Mesh(lower, paint); body.castShadow = true; body.receiveShadow = true;
  const cab = BODY.filter(s => s[5] > 0);
  const upper = loftBand(cab, s => s[3], s => s[4], s => s[1] - 0.02, s => s[5], 6);
  const cabin = new THREE.Mesh(upper, glass);
  // roof panel + pillars in paint over the glass
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.04, 1.9), paint); roof.position.set(0, 1.385 - CAR.cogH, -0.45);
  const pill = (z, a) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.08), paint); m.position.set(0, 1.15 - CAR.cogH, z); m.rotation.x = a; return m; };
  const pillars = new THREE.Group();
  for (const sx of [1, -1]) for (const [z, a] of [[0.47, 0.75], [-0.35, 0], [-1.55, -0.35]]) { const m = pill(z, a); m.position.x = sx * 0.73; pillars.add(m); }
  // bumpers, skirts, splitter, mudflaps, wing, lights
  const parts = new THREE.Group();
  const bx = (w, h, d, x, y, z, m = black) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y - CAR.cogH, z); o.castShadow = true; parts.add(o); return o; };
  bx(1.62, 0.18, 0.18, 0, 0.36, 2.0); bx(1.6, 0.18, 0.16, 0, 0.38, -1.98); bx(1.7, 0.05, 0.25, 0, 0.27, 2.02);
  bx(0.05, 0.12, 1.6, 0.9, 0.26, -0.1); bx(0.05, 0.12, 1.6, -0.9, 0.26, -0.1);
  const wing = bx(1.5, 0.04, 0.3, 0, 1.42, -1.82); wing.rotation.x = 0.12; bx(0.04, 0.12, 0.24, 0.62, 1.36, -1.8); bx(0.04, 0.12, 0.24, -0.62, 1.36, -1.8);
  for (const sx of [1, -1]) {
    bx(0.25, 0.3, 0.02, sx * 0.74, 0.25, 1.38, new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9 }));
    bx(0.25, 0.3, 0.02, sx * 0.74, 0.25, -1.62, new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9 }));
    const hl = bx(0.34, 0.12, 0.05, sx * 0.55, 0.72, 1.95, new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff2d0, emissiveIntensity: 0.6, roughness: 0.2 })); hl.rotation.x = -0.3;
    bx(0.3, 0.1, 0.04, sx * 0.62, 0.86, -2.0, new THREE.MeshStandardMaterial({ color: 0x8a0a0a, emissive: 0x500000, roughness: 0.3 }));
    bx(0.22, 0.22, 0.06, sx * 0.3, 0.62, 2.04, new THREE.MeshStandardMaterial({ color: 0xfffbe8, emissive: 0xfff6dd, emissiveIntensity: 0.4, roughness: 0.2 })); // spot pod
  }
  // wheel arches (dark liners)
  for (const w of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 18, 1, true, 0, Math.PI), black); a.rotation.z = Math.PI / 2; a.rotation.y = 0; a.position.set(w[0] * 0.78, 0.38 - CAR.cogH, w[1] > 0 ? CAR.front : -CAR.rear); a.material = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 1, side: THREE.BackSide }); parts.add(a); }
  root.add(body, cabin, roof, pillars, parts);
  // wheels
  const wheels = [];
  for (let i = 0; i < 4; i++) { const w = wheel(); const left = i % 2 === 0; if (!left) w.scale.x = -1; root.add(w); wheels.push(w); }
  // ---- cockpit
  const cock = new THREE.Group(); root.add(cock);
  const dashM = new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.85 });
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 0.42), dashM); dash.position.set(0, 0.92 - CAR.cogH, 0.42); dash.rotation.x = -0.25; cock.add(dash);
  const g = gaugeCanvas(); const gm = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.17), new THREE.MeshBasicMaterial({ map: g.t, toneMapped: false }));
  gm.position.set(0.37, 0.985 - CAR.cogH, 0.3); gm.rotation.set(-0.35, Math.PI, 0); cock.add(gm);
  const sw = new THREE.Group(); sw.position.set(0.37, 0.92 - CAR.cogH, 0.12); sw.rotation.x = -0.42; cock.add(sw);
  const swM = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.6 });
  const ringW = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.016, 10, 40), swM); sw.add(ringW);
  for (const a of [0, 2.2, -2.2]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.15, 0.012), swM); s.rotation.z = a; s.position.set(Math.sin(a) * -0.075, Math.cos(a) * 0.075, 0); sw.add(s); }
  const mark = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.02), new THREE.MeshStandardMaterial({ color: 0xd4a017 })); mark.position.y = 0.17; sw.add(mark);
  const seatM = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.9 });
  for (const sx of [0.37, -0.37]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.75, 0.12), seatM); s.position.set(sx, 0.78 - CAR.cogH, -0.55); s.rotation.x = 0.2; cock.add(s); const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), seatM); b.position.set(sx, 0.42 - CAR.cogH, -0.3); cock.add(b); }
  const cageM = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.6, roughness: 0.4 });
  const tube = (a, b) => { const d = new THREE.Vector3().subVectors(b, a), m = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, d.length(), 8), cageM); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); cock.add(m); };
  const Y = y => y - CAR.cogH;
  for (const sx of [0.68, -0.68]) { tube(new THREE.Vector3(sx, Y(0.3), -0.75), new THREE.Vector3(sx, Y(1.3), -0.75)); tube(new THREE.Vector3(sx, Y(1.3), -0.75), new THREE.Vector3(sx * 0.95, Y(1.3), 0.25)); tube(new THREE.Vector3(sx * 0.95, Y(1.3), 0.25), new THREE.Vector3(sx, Y(0.6), 0.65)); }
  tube(new THREE.Vector3(0.68, Y(1.3), -0.75), new THREE.Vector3(-0.68, Y(1.3), -0.75)); tube(new THREE.Vector3(0.68, Y(1.3), -0.75), new THREE.Vector3(-0.68, Y(0.4), -0.75));
  const eye = new THREE.Vector3(0.37, 1.13 - CAR.cogH, -0.3);
  // dents: store rest positions, push vertices in near an impact
  const deformables = [body, cabin].map(m => ({ m, rest: m.geometry.attributes.position.array.slice() }));
  const drawGauges = (s) => {
    const x = g.x; x.fillStyle = '#05070a'; x.fillRect(0, 0, 512, 256);
    const rpm = s.rpm, f = Math.min(1, rpm / 8200);
    for (let i = 0; i < 20; i++) { x.fillStyle = i / 20 < f ? (i > 16 ? '#ff3030' : i > 13 ? '#ffc400' : '#3ccf5a') : '#1c2228'; x.fillRect(16 + i * 24, 16, 20, 36); }
    x.fillStyle = '#e8eaed'; x.font = 'bold 120px ui-monospace,monospace'; x.textAlign = 'center'; x.fillText(s.gear, 120, 200);
    x.font = 'bold 72px ui-monospace,monospace'; x.fillText(Math.round(s.kmh), 340, 170); x.font = '28px system-ui'; x.fillStyle = '#8d99a6'; x.fillText('km/h', 340, 215); x.fillText(Math.round(rpm) + ' rpm', 340, 248);
    g.t.needsUpdate = true;
  };
  return {
    root, wheels, sw, eye, cockpit: cock, exterior: [body, cabin, roof, pillars, parts], drawGauges,
    dent(local, k) {
      for (const d of deformables) {
        const p = d.m.geometry.attributes.position, a = p.array;
        for (let i = 0; i < a.length; i += 3) {
          const dx = a[i] - local.x, dy = a[i + 1] - local.y, dz = a[i + 2] - local.z, dd = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (dd > 0.6) continue; const f = (1 - dd / 0.6) * k * 0.09;
          a[i] -= Math.sign(a[i]) * f * (Math.abs(local.x) > 0.6 ? 1 : 0.2); a[i + 2] -= Math.sign(a[i + 2]) * f * (Math.abs(local.z) > 1.2 ? 1 : 0.2); a[i + 1] -= f * 0.3;
        }
        p.needsUpdate = true; d.m.geometry.computeVertexNormals();
      }
    },
    repair() { for (const d of deformables) { d.m.geometry.attributes.position.array.set(d.rest); d.m.geometry.attributes.position.needsUpdate = true; d.m.geometry.computeVertexNormals(); } },
    sync(veh) {
      root.position.copy(veh.p); root.quaternion.copy(veh.q);
      veh.wheels.forEach((wh, i) => {
        const w = wheels[i]; w.position.set(wh.mount.x, wh.mount.y - wh.L, wh.mount.z);
        w.rotation.set(0, wh.angle, 0); w.userData.spinner.rotation.x = wh.spin * (i % 2 === 0 ? 1 : 1);
      });
      sw.rotation.z = -veh.steer / CAR.maxSteer * 2.4;
    },
  };
}
