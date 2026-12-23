// Cendrevoir: the high places in the game (window.__cdv.HIGH): the wall-walk's meshes and lanterns, and the French doors onto
// the balconies and the terrace doors (perches.mjs): two leaves each in one mesh of the house kit's own material (tex.mjs opens
// their glass onto the room by the window's code), swung on the CPU only while they move, a collider while they are shut.
import { AT, CELL } from './kit.mjs';
export function makeHigh(THREE, scene, T, M, { RAPIER = null, world = null, body: ground = null, pos = null, say = () => {}, wish = null } = {}) {
  const H = T.high, group = new THREE.Group(); group.matrixAutoUpdate = false; scene.add(group);
  for (const b of H.parts.values()) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, M[b.mat]); m.userData.town = 1; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); b.p = b.n = b.u = b.c = null;
  }
  // ---- lanterns under the roofs: a small iron lantern on a hook, its glass lit from dusk, a warm pool on the boards under it
  const L = H.lamps, iron = new THREE.MeshLambertMaterial({ color: 0x24211e }), glass = new THREE.MeshBasicMaterial({ color: 0x3a362e }), m4 = new THREE.Matrix4();
  const box = (w, h, d, y) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(0, y, 0); return g; };
  const add = (g, mat) => { const im = new THREE.InstancedMesh(g, mat, L.length); L.forEach((l, k) => { m4.makeRotationY(k * 1.3).setPosition(l.p[0], l.p[1], l.p[2]); im.setMatrixAt(k, m4); }); im.computeBoundingSphere(); group.add(im); return im; };
  add(box(0.012, 0.26, 0.012, -0.13), iron); add(box(0.2, 0.03, 0.2, -0.27), iron); add(box(0.15, 0.025, 0.15, -0.52), iron); add(new THREE.CylinderGeometry(0.075, 0.055, 0.22, 4).rotateY(Math.PI / 4).translate(0, -0.395, 0), glass);
  const pool = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 } }, vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float uK; varying vec2 vP; void main() { float r = dot(vP, vP); gl_FragColor = vec4(vec3(1.0, 0.55, 0.24) * uK * 0.2 * pow(max(0.0, 1.0 - r), 2.0), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
  const pg = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), pm = new THREE.InstancedMesh(pg, pool, L.length); L.forEach((l, k) => { m4.makeScale(l.w ?? 0.98, 1, l.d ?? 0.98).setPosition(l.p[0], l.y + 0.03, l.p[2]); pm.setMatrixAt(k, m4); }); pm.computeBoundingSphere(); pm.renderOrder = 2; group.add(pm);
  const LIT = new THREE.Color(1.0, 0.72, 0.36), OFF = new THREE.Color(0x3a362e); let was = -1;
  function update(night) { const k = Math.min(1, night * 1.6); if (Math.abs(k - was) < 0.01) return; was = k; pool.uniforms.uK.value = k; pm.visible = k > 0.01; glass.color.copy(OFF).lerp(LIT, k); }
  // ---- the leaves: hinge at the jamb, 4 cm thick, swinging into the room; t runs from the hinge, e through the thickness
  const TH = 0.04, D = H.perch.doors, V = [], pp = [], pn = [], pu = [], pc = [], S = { near: null, busy: 0 };
  const ST = [(CELL.paint[0] + 8) / AT, 1 - (CELL.paint[1] + 40) / AT], BRASS = [0.72, 0.56, 0.28];
  D.forEach((q, i) => { q.i = i; q.ang = q.want = 0; q.v0 = V.length; const L = (q.u1 - q.u0) / 2 - 0.004, m = (q.u0 + q.u1) / 2; q.mid = [q.o[0] + q.r[0] * m - q.n[0] * 0.18, q.o[1] + q.r[1] * m - q.n[1] * 0.18];
    for (const g of [1, -1]) { const u = t => q.uv[0] + (q.uv[1] - q.uv[0]) * (g > 0 ? t / L / 2 : 1 - t / L / 2), y0 = q.y0 + 0.004, y1 = q.y1 - 0.004, [, , v0, v1] = q.uv, fu = u(0.012), fv = v0 + (v1 - v0) * 0.5;
      const face = (a, b, c, d, n, uv, col = q.col) => { const ord = [a, b, c, a, c, d], U = [uv[0], uv[1], uv[2], uv[0], uv[2], uv[3]], e1 = b.map((v, k) => v - a[k]), e2 = c.map((v, k) => v - a[k]);
        // local axes (t, y, e) make a left-handed set on the right leaf: the winding is turned to face n there
        const cr = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2], hand = g * (q.r[0] * -q.n[1] - q.r[1] * -q.n[0]) > 0 ? 1 : -1, fl = cr * hand < 0;
        for (const k of fl ? [0, 2, 1, 3, 5, 4] : [0, 1, 2, 3, 4, 5]) { V.push([ord[k][0], ord[k][1], ord[k][2], n[0], n[2], g, i]); pp.push(0, ord[k][1], 0); pn.push(0, n[1], 0); pu.push(...U[k]); pc.push(...col); } };
      const flat = [[fu, fv], [fu, fv], [fu, fv], [fu, fv]], bar = (t0, t1, y0, y1, e0, e1, col) => { const s = [ST, ST, ST, ST]; face([t0, y0, e1], [t0, y1, e1], [t1, y1, e1], [t1, y0, e1], [0, 0, 1], s, col); face([t0, y0, e0], [t0, y1, e0], [t0, y1, e1], [t0, y0, e1], [-1, 0, 0], s, col); face([t1, y0, e0], [t1, y1, e0], [t1, y1, e1], [t1, y0, e1], [1, 0, 0], s, col); face([t0, y1, e0], [t1, y1, e0], [t1, y1, e1], [t0, y1, e1], [0, 1, 0], s, col); };
      for (const [e, n] of [[0, -1], [TH, 1]]) face([0, y0, e], [0, y1, e], [L, y1, e], [L, y0, e], [0, 0, n], [[u(0), v0], [u(0), v1], [u(L), v1], [u(L), v0]]);
      face([L, y0, 0], [L, y1, 0], [L, y1, TH], [L, y0, TH], [1, 0, 0], flat); face([0, y0, 0], [0, y1, 0], [0, y1, TH], [0, y0, TH], [-1, 0, 0], flat); face([0, y1, 0], [L, y1, 0], [L, y1, TH], [0, y1, TH], [0, 1, 0], flat); face([0, y0, 0], [L, y0, 0], [L, y0, TH], [0, y0, TH], [0, -1, 0], flat);
      if (g > 0) { bar(L - 0.03, L - 0.012, y0 + 0.05, y1 - 0.05, TH, TH + 0.014, BRASS); bar(L - 0.034, L - 0.008, y0 + 0.98, y0 + 1.1, TH + 0.014, TH + 0.04, BRASS); } }      // an espagnolette and its handle, on the leaf that shuts last
    q.v1 = V.length;
    if (RAPIER) { const a = Math.atan2(-q.r[1], q.r[0]) / 2, d = q.d + TH / 2; q.col3 = world.createCollider(RAPIER.ColliderDesc.cuboid((q.u1 - q.u0) / 2, (q.y1 - q.y + 0.0) / 2, TH / 2).setTranslation(q.o[0] + q.r[0] * m - q.n[0] * d, (q.y1 + q.y) / 2, q.o[1] + q.r[1] * m - q.n[1] * d).setRotation({ x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }), ground); } });
  const LG = new THREE.BufferGeometry(), PA = new THREE.Float32BufferAttribute(pp, 3), NA = new THREE.Float32BufferAttribute(pn, 3); LG.setAttribute('position', PA); LG.setAttribute('normal', NA); LG.setAttribute('uv', new THREE.Float32BufferAttribute(pu, 2)); LG.setAttribute('color', new THREE.Float32BufferAttribute(pc, 3));
  function pose(q) { const c = Math.cos(q.ang), s = Math.sin(q.ang), P = PA.array, N = NA.array;
    for (let k = q.v0; k < q.v1; k++) { const v = V[k], g = v[5], e = v[2] - TH, u = (g > 0 ? q.u0 : q.u1) + g * (v[0] * c - e * s), d = q.d + TH + v[0] * s + e * c, nu = g * (v[3] * c - v[4] * s), nd = v[3] * s + v[4] * c;
      P[k * 3] = q.o[0] + q.r[0] * u - q.n[0] * d; P[k * 3 + 2] = q.o[1] + q.r[1] * u - q.n[1] * d; N[k * 3] = q.r[0] * nu - q.n[0] * nd; N[k * 3 + 2] = q.r[1] * nu - q.n[1] * nd; } PA.needsUpdate = NA.needsUpdate = true; }
  D.forEach(pose); LG.computeBoundingSphere(); LG.boundingSphere.radius += 1; const leaves = new THREE.Mesh(LG, M.kit); leaves.matrixAutoUpdate = false; leaves.receiveShadow = true; group.add(leaves);
  // ---- E / USE / the trigger at a leaf; walking into a shut one pushes it open; left alone and far off they shut themselves
  const at = (q, x, z) => [(x - q.o[0]) * q.r[0] + (z - q.o[1]) * q.r[1], -((x - q.o[0]) * q.n[0] + (z - q.o[1]) * q.n[1])];
  function door(yaw) { let best = null, bd = 1.3; const p = pos; if (p.y < 3) return null; for (const q of D) { if (Math.abs(p.y - q.y) > 0.7) continue; const dx = q.mid[0] - p.x, dz = q.mid[1] - p.z, l = Math.hypot(dx, dz); if (l > bd || (l > 0.45 && yaw !== undefined && (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / l < 0.35)) continue; bd = l; best = q; } return best; }
  const inWay = q => { const [u, d] = at(q, pos.x, pos.z); return Math.abs(pos.y - q.y) < 1 && u > q.u0 - 0.2 && u < q.u1 + 0.2 && d > q.d - 0.3 && d < q.d + 0.95; };
  function use(yaw) { const q = door(yaw); if (!q) return false; if (q.want && inWay(q)) { say('Step clear of the doors to shut them'); return true; } q.want = q.want ? 0 : 1; S.near = null; return true; }
  function prompt(yaw) { const q = door(yaw), k = q ? q.i * 2 + q.want : null; if (k !== S.near) { S.near = k; if (q) say(`${q.label ?? 'French doors'} (E: ${q.want ? 'shut them' : 'open them'})`); } return !!q; }
  function where(x, z, y) { if (y < 3) return null; for (const p of H.places) { const F = p.F, s = (x - F.o[0]) * F.r[0] + (z - F.o[1]) * F.r[1], d = -((x - F.o[0]) * F.n[0] + (z - F.o[1]) * F.n[1]); if (y > p.y - 0.4 && y < p.y + 1.2 && (p.sky ? y > p.y + 0.4 && Math.abs(s - p.s) < 0.5 && Math.abs(d - p.d) < 0.5 : s > p.s0 - 0.3 && s < p.s1 + 0.3 && d > p.d0 && d < p.d1 + 0.3)) return p.name; }
    let n = null, best = 12; for (const q of D) { if (Math.abs(y - q.y) > 0.6) continue; const [u, d] = at(q, x, z), l = Math.abs(u - (q.u0 + q.u1) / 2); if (q.kind === 'french' && d < -0.02 && d > -0.9 && l < best) { best = l; n = q.name; } } return n; }     // a long balcony serves two flats: the nearer doors name it
  function step(dt) { if (!pos) return; const b = 1.52; let w; for (const q of D) { const l = Math.hypot(pos.x - q.mid[0], pos.z - q.mid[1]);
      if (!q.want && l < 0.62 && Math.abs(pos.y - q.y) < 0.7 && (w = wish?.()) && w.lengthSq() > 0.04 && w.x * (q.mid[0] - pos.x) + w.z * (q.mid[1] - pos.z) > 0.3 * l && Math.abs(w.x * q.n[0] + w.z * q.n[1]) > 0.8 * w.length()) q.want = 1;   // walked straight into (not brushed past along the balcony)
      if (q.want && l > 24) q.want = 0; const t = q.want * b; if (q.ang === t) continue; if (!q.want && l < 2 && inWay(q)) continue;
      const v = Math.min(1, 0.25 + Math.min(Math.abs(q.ang), Math.abs(b - q.ang)) * 2.2) * 2.6 * dt; q.ang = Math.abs(t - q.ang) <= v ? t : q.ang + Math.sign(t - q.ang) * v; q.col3?.setEnabled(q.ang < 0.05); pose(q); } }
  return { group, update, lamps: L, doors: D, places: H.places, use, prompt, where, step };
}
