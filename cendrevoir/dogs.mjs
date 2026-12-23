// Cendrevoir: two dogs (no people in the town, only their animals).
// - An old orange-and-white épagneul breton asleep on its side across the doorstep of its house on the Rue des Jardins:
//   the chest rises and falls; walk within 4 m and it lifts its head to look at you and thumps its tail on the stone,
//   then lays the head back down once you go.
// - A black-and-tan yard dog lying in front of its kennel in a courtyard, chained to a ring on the kennel, a steel water
//   bowl beside it: head on its paws; it raises the head and watches you while you are in the court, ears up.
// Each dog is a few vertex-coloured parts (body, head on a neck pivot, tail) in one material.
import { bakeParts } from './melt.mjs';
export function makeDogs(THREE, scene, P, T, CLUT) {
  const R = (a, b) => { const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return h - Math.floor(h); };
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const paint = (g, f) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c.set(f(p.getX(i), p.getY(i), p.getZ(i), i), i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
  const merge = gs => { const ps = [], cs = []; for (const g of gs) { const p = g.attributes.position, c = g.attributes.color; for (let i = 0; i < p.count; i++) { ps.push(p.getX(i), p.getY(i), p.getZ(i)); cs.push(c.getX(i), c.getY(i), c.getZ(i)); } }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3)); o.computeVertexNormals(); return o; };
  const ell = (sx, sy, sz, x, y, z, f, det = 2) => paint(new THREE.IcosahedronGeometry(1, det).scale(sx, sy, sz).translate(x, y, z), f);
  const cap = (r, L, x, y, z, rx, ry, rz, f) => paint(new THREE.CapsuleGeometry(r, L, 3, 7).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z), f);
  const mesh = (g, parent) => { const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
  const dogs = [];
  // ------------------------------------------------ the spaniel: lying on its right side (spine along z, head to -z, legs out to +x)
  const ORANGE = [0.62, 0.32, 0.12], WHITE = [0.9, 0.87, 0.8], NOSE = [0.42, 0.24, 0.18];
  const brit = (x, y, z) => { const n = Math.sin(x * 23 + z * 17) * Math.sin(z * 29 - x * 11 + 1.3) + Math.sin(y * 31 + z * 13) * 0.5; return n > 0.15 ? ORANGE.map(v => v * (0.9 + 0.2 * R(x, z))) : WHITE.map(v => v * (0.94 + 0.08 * R(z, x))); };
  const spaniel = () => { const G = new THREE.Group();
    const body = merge([ell(0.15, 0.105, 0.3, 0.0, 0.105, 0.04, brit), ell(0.12, 0.1, 0.12, -0.02, 0.105, -0.22, (x, y, z) => z < -0.27 ? WHITE : brit(x, y, z)),    // torso, deep chest
      cap(0.035, 0.18, 0.15, 0.035, -0.2, 0, 0, -Math.PI / 2 - 0.15, (x, y, z) => x > 0.26 ? WHITE : brit(x, y, z)), cap(0.033, 0.17, 0.14, 0.06, -0.15, 0, 0, -Math.PI / 2 + 0.1, (x, y, z) => x > 0.24 ? WHITE : brit(x, y, z)),   // forelegs out
      cap(0.045, 0.14, 0.13, 0.04, 0.2, 0, 0, -Math.PI / 2 + 0.2, brit), cap(0.04, 0.13, 0.13, 0.08, 0.27, 0, 0, -Math.PI / 2 - 0.1, (x, y, z) => x > 0.24 ? WHITE : brit(x, y, z))]);   // hind legs (thighs and hocks)
    G.userData.chest = mesh(body, G);
    const H = new THREE.Group(); H.position.set(-0.02, 0.1, -0.31); G.add(H);       // the neck: the head turns and lifts about here
    mesh(merge([ell(0.075, 0.065, 0.09, 0, 0.0, -0.08, (x, y, z) => (z < -0.11 && Math.abs(x) < 0.03) ? WHITE : ORANGE),                         // skull (lying on its side: the face looks to -z)
      ell(0.045, 0.04, 0.07, 0.0, -0.012, -0.18, (x, y, z) => z < -0.235 ? NOSE : WHITE),                                                          // muzzle
      ell(0.022, 0.08, 0.05, 0.065, -0.035, -0.07, () => ORANGE.map(v => v * 0.85)), ell(0.022, 0.08, 0.05, -0.065, -0.035, -0.07, () => ORANGE.map(v => v * 0.85))]), H);   // drooping ears
    H.rotation.z = Math.PI / 2 - 0.05;                                            // asleep: the head lies on its side on the step like the body
    const Tl = new THREE.Group(); Tl.position.set(0.0, 0.12, 0.33); G.add(Tl);
    mesh(merge([cap(0.025, 0.08, 0, 0, 0.05, Math.PI / 2, 0, 0, () => WHITE)]), Tl);   // the breton's short tail
    G.rotation.z = 0; return { G, H, Tl, kind: 'side' }; };
  // ------------------------------------------------ the yard dog: lying on its belly (sphinx), forelegs out, head on the paws
  const BLACK = [0.07, 0.065, 0.06], TAN = [0.55, 0.33, 0.14];
  const bt = (x, y, z) => (y < 0.09 || z < -0.38) ? TAN.map(v => v * (0.9 + 0.2 * R(x, z))) : BLACK;
  const yardDog = () => { const G = new THREE.Group();
    const body = merge([ell(0.15, 0.14, 0.36, 0, 0.16, 0.02, bt), ell(0.14, 0.15, 0.15, 0, 0.19, -0.26, (x, y, z) => y < 0.12 ? TAN : BLACK),
      ell(0.08, 0.1, 0.16, 0.13, 0.1, 0.22, bt), ell(0.08, 0.1, 0.16, -0.13, 0.1, 0.22, bt),                                                          // folded hind legs
      cap(0.035, 0.26, 0.07, 0.035, -0.45, Math.PI / 2, 0, 0, () => TAN), cap(0.035, 0.26, -0.07, 0.035, -0.45, Math.PI / 2, 0, 0, () => TAN)]);   // forelegs out in front
    G.userData.chest = mesh(body, G);
    const H = new THREE.Group(); H.position.set(0, 0.28, -0.36); G.add(H);
    mesh(merge([ell(0.085, 0.08, 0.1, 0, 0.0, -0.06, (x, y, z) => (y > 0.03 && Math.abs(x) > 0.035 && z < -0.08) ? TAN : BLACK),                   // skull, tan brows
      ell(0.05, 0.045, 0.1, 0, -0.03, -0.18, (x, y, z) => z < -0.26 ? [0.04, 0.04, 0.04] : TAN),                                                    // long muzzle, black nose
      paint(new THREE.ConeGeometry(0.035, 0.09, 4).translate(0.045, 0.1, -0.04), () => BLACK), paint(new THREE.ConeGeometry(0.035, 0.09, 4).translate(-0.045, 0.1, -0.04), () => BLACK)]), H);   // pricked ears
    const Tl = new THREE.Group(); Tl.position.set(0.0, 0.12, 0.38); G.add(Tl);
    mesh(merge([cap(0.03, 0.3, 0.1, -0.08, 0.14, Math.PI / 2 - 0.2, 0.6, 0, (x, y, z) => z > 0.25 ? TAN : BLACK)]), Tl);   // the tail lying along the ground
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 4, 14), new THREE.MeshLambertMaterial({ color: 0x8a2a1e })); collar.position.set(0, 0.24, -0.33); collar.rotation.x = Math.PI / 2 - 0.5; G.add(collar);
    return { G, H, Tl, kind: 'sphinx' }; };
  // ------------------------------------------------ where they lie
  const near = (list, x, z, r) => (list ?? []).some(t => Math.hypot(t.x - x, t.z - z) < r);
  const door = ['jardins-se.2', 'jardins-se.0', 'jardins-sw.4', 'ilot-e-s.0'].map(id => T.houseDoors.find(d => d.id === id)).find(d => { if (!d) return false;
    const s = (d.s0 + d.s1) / 2, x = d.o[0] + d.r[0] * s + d.n[0] * 0.7, z = d.o[1] + d.r[1] * s + d.n[1] * 0.7; return !near(CLUT.potAll, x, z, 1.3) && !near(CLUT.pkAll, x, z, 1.3); });
  if (door) { const d = spaniel(), s = (door.s0 + door.s1) / 2 + 0.15, x = door.o[0] + door.r[0] * s + door.n[0] * 0.62, z = door.o[1] + door.r[1] * s + door.n[1] * 0.62;
    d.G.position.set(x, door.y, z); d.G.rotation.y = Math.atan2(door.r[0], door.r[1]) + Math.PI;   // lying along the doorstep, back to the door
    scene.add(d.G); dogs.push({ ...d, x, z, y: door.y, look: 0, wag: 0, ph: 1.3, rest: Math.PI / 2 - 0.05 }); }
  // the yard dog: a courtyard wall that has a building behind it, away from doors and the court's woodpile and bins
  const PL = T.plots ?? [], doors = [...(T.houseDoors ?? []), ...(T.doors ?? [])].map(d => d.p ?? [d.o[0] + d.r[0] * (d.s0 + d.s1) / 2, d.o[1] + d.r[1] * (d.s0 + d.s1) / 2]);
  const used = (CLUT.court ?? []).flat(); let yard = null;
  for (const id of ['cour-est', 'cour-ouest', 'cour-du-puits']) { const sp = P.SPACES.find(q => q.id === id); if (!sp || yard) continue; const [x0, z0, x1, z1] = sp.rect;
    for (const [wx, wz, nx, nz, L] of [[x1, (z0 + z1) / 2, -1, 0, z1 - z0], [x0, (z0 + z1) / 2, 1, 0, z1 - z0], [(x0 + x1) / 2, z1, 0, -1, x1 - x0], [(x0 + x1) / 2, z0, 0, 1, x1 - x0]]) {
      for (const u of [0.28, -0.28, 0.08, -0.12]) { const tx = -nz, tz = nx; let cx = null, cz = null;
        for (let o = 0.5; o < 12; o += 0.1) { const x = wx + tx * u * L + nx * o, z = wz + tz * u * L + nz * o;   // in from the rect's edge to the real wall face
          const clear = [[0, 0], [0.45, 0.5], [-0.45, 0.5], [0.45, -0.5], [-0.45, -0.5], [0, 1.6]].every(([a, b]) => !PL.some(pl => P.inObb(pl, x + tx * a + nx * b, z + tz * a + nz * b, 0.05)));
          if (clear && PL.some(pl => P.inObb(pl, x - nx * 0.6, z - nz * 0.6))) { cx = x; cz = z; break; } }
        if (cx === null) continue;
        if (doors.some(([dx, dz]) => Math.hypot(dx - cx, dz - cz) < 3.2) || used.some(([ux, uz]) => Math.hypot(ux - cx, uz - cz) < 3)) continue;
        yard = { cx, cz, nx, nz }; break; }
      if (yard) break; } }
  if (yard) { const { cx, cz, nx, nz } = yard, yaw = Math.atan2(-nx, -nz), y0 = P.terrainY(cx, cz);
    // the kennel: plank walls, a pitched felt roof with eaves, a round-topped door, the dog's name on a board
    const K = new THREE.Group(); K.position.set(cx, y0, cz); K.rotation.y = yaw + Math.PI; scene.add(K);   // its door faces the court (+z local after the turn)
    const wood = new THREE.MeshLambertMaterial({ color: 0x7a5a3a }), felt = new THREE.MeshLambertMaterial({ color: 0x2e2e30 }), dark = new THREE.MeshBasicMaterial({ color: 0x0b0908 });
    const KW = 0.8, KD = 0.95, KH = 0.62, add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; K.add(o); return o; };
    add(new THREE.BoxGeometry(KW, 0.06, KD), wood, 0, 0.05, 0);                                    // floor on battens
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.025, KH, KD), wood, sx * (KW / 2 - 0.0125), 0.08 + KH / 2, 0);
    add(new THREE.BoxGeometry(KW, KH, 0.025), wood, 0, 0.08 + KH / 2, -KD / 2 + 0.0125);
    const front = new THREE.Shape(); front.moveTo(-KW / 2, 0); front.lineTo(KW / 2, 0); front.lineTo(KW / 2, KH); front.lineTo(0, KH + 0.28); front.lineTo(-KW / 2, KH); front.closePath();
    const hole = new THREE.Path(); hole.moveTo(-0.17, 0); hole.lineTo(0.17, 0); hole.lineTo(0.17, 0.36); hole.absarc(0, 0.36, 0.17, 0, Math.PI, false); hole.lineTo(-0.17, 0); front.holes.push(hole);
    add(new THREE.ExtrudeGeometry(front, { depth: 0.025, bevelEnabled: false }), wood, 0, 0.08, KD / 2 - 0.025);
    const back = new THREE.Shape(); back.moveTo(-KW / 2, 0); back.lineTo(KW / 2, 0); back.lineTo(KW / 2, KH); back.lineTo(0, KH + 0.28); back.lineTo(-KW / 2, KH); back.closePath();
    add(new THREE.ExtrudeGeometry(back, { depth: 0.025, bevelEnabled: false }), wood, 0, 0.08, -KD / 2);
    add(new THREE.PlaneGeometry(0.32, 0.5), dark, 0, 0.36, KD / 2 - 0.03);                       // the dark inside through the door
    const sl = Math.hypot(KW / 2 + 0.06, 0.28) + 0.02, pitch = Math.atan2(0.28, KW / 2);
    for (const sx of [-1, 1]) { const r = add(new THREE.BoxGeometry(sl, 0.03, KD + 0.14), felt, sx * (KW / 4 + 0.02), 0.08 + KH + 0.14 + 0.01, 0); r.rotation.z = -sx * pitch; r.userData.cover = 1; }
    for (let k = 0; k < 6; k++) add(new THREE.BoxGeometry(KW + 0.002, 0.004, 0.006), new THREE.MeshLambertMaterial({ color: 0x5e4530 }), 0, 0.15 + k * 0.1, KD / 2 + 0.001);   // plank joints
    const NC = document.createElement('canvas'); NC.width = 64; NC.height = 16; const n = NC.getContext('2d'); n.fillStyle = '#c8a878'; n.fillRect(0, 0, 64, 16); n.fillStyle = '#3a2414'; n.font = 'bold 12px Georgia, serif'; n.textAlign = 'center'; n.fillText('BARON', 32, 13);
    const nt = new THREE.CanvasTexture(NC); nt.colorSpace = THREE.SRGBColorSpace; add(new THREE.PlaneGeometry(0.26, 0.065), new THREE.MeshLambertMaterial({ map: nt }), 0, 0.08 + KH + 0.08, KD / 2 + 0.003);
    const steel = new THREE.MeshPhongMaterial({ color: 0xb8bcc0, shininess: 80 });
    const bowl = add(new THREE.CylinderGeometry(0.11, 0.08, 0.06, 14, 1, true), steel, 0.62, 0.03, 0.5); bowl.material = steel.clone(); bowl.material.side = THREE.DoubleSide;
    add(new THREE.CircleGeometry(0.095, 14).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: 0x5a6a70, shininess: 100 }), 0.62, 0.045, 0.5);   // water in it
    add(new THREE.TorusGeometry(0.035, 0.007, 4, 10), new THREE.MeshLambertMaterial({ color: 0x2a2a2a }), KW / 2 + 0.005, 0.3, KD / 2 - 0.15).rotation.y = Math.PI / 2;   // the ring for the chain
    const dg = yardDog(); dg.G.position.set(0.15, 0, KD / 2 + 0.75); dg.G.rotation.y = Math.PI; K.add(dg.G);   // lying in front of the door, facing the court
    // the chain from the ring to the collar, slack on the ground (links instanced along a sagging path)
    const a = new THREE.Vector3(KW / 2 + 0.01, 0.3, KD / 2 - 0.15), pts = [];
    const L = new THREE.InstancedMesh(new THREE.TorusGeometry(0.014, 0.004, 3, 6).scale(1.5, 1, 1), new THREE.MeshLambertMaterial({ color: 0x333336 }), 40), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), one = new THREE.Vector3(1, 1, 1);
    // from the ring (a) round to b; the slack lies out on the setts when he is in his kennel
    const lay = (b, bow) => { pts.length = 0; for (let i = 0; i <= 40; i++) { const t = i / 40, p = a.clone().lerp(b, t), s = Math.sin(Math.PI * t); p.y = Math.max(0.012, p.y - Math.sqrt(s) * 0.36); p.x += Math.sin(t * 9) * 0.06 * s; p.z += bow * s; pts.push(p); }
      for (let i = 0; i < 40; i++) { const d = pts[i + 1].clone().sub(pts[i]).normalize(); q.setFromUnitVectors(X, d); if (i % 2) q.multiply(new THREE.Quaternion().setFromAxisAngle(X, Math.PI / 2)); L.setMatrixAt(i, m4.compose(pts[i].clone().lerp(pts[i + 1], 0.5), q, one)); }
      L.instanceMatrix.needsUpdate = true; L.computeBoundingSphere(); };
    K.add(L);
    bakeParts(THREE, [K], { movers: [dg.G] });
    K.updateMatrixWorld(true); const w = new THREE.Vector3(); dg.G.getWorldPosition(w);
    const D = { ...dg, x: w.x, z: w.z, y: y0, look: 0, wag: 0, ph: 0.4, rest: -0.55, K };
    // in the rain he lies in his kennel with only his head out of the door
    D.shelter = inn => { dg.G.position.set(inn ? 0 : 0.15, inn ? 0.08 : 0, inn ? KD / 2 - 0.4 : KD / 2 + 0.75); lay(inn ? new THREE.Vector3(0.1, 0.2, KD / 2 - 0.02) : new THREE.Vector3(0.15, 0.24, KD / 2 + 1.08), inn ? 0.45 : 0); K.updateMatrixWorld(true); dg.G.getWorldPosition(w); D.x = w.x; D.z = w.z; };
    dogs.push(D); D.shelter(false);
    dg.H.rotation.x = -0.55; }
  // ------------------------------------------------ alive: breathing; head up and turned to you when near; the tail
  const tmp = new THREE.Vector3();
  function update(dt, pos, rain = 0) {
    for (const d of dogs) { d.t = (d.t ?? 0) + dt;
      const dist = Math.hypot(pos.x - d.x, pos.z - d.z), inn = rain > 0.05; if (inn !== !!d.inn && dist > 14) { d.inn = inn; if (d.shelter) d.shelter(inn); else d.G.visible = !inn; }   // out of the rain while you are not by: the spaniel is let in, the yard dog goes into his kennel
      if (!d.G.visible) continue;
      const close = dist < (d.kind === 'side' ? 4 : 7) && Math.abs(pos.y - d.y) < 1.5;   // pos: the player's feet
      d.look += ((close ? 1 : 0) - d.look) * Math.min(1, dt * (close ? 2.2 : 0.5));
      const br = Math.sin(d.t * (d.kind === 'side' ? 1.5 : 1.8) + d.ph);              // a sleeping dog breathes slowly, 14-17 a minute
      d.G.userData.chest.scale.set(1 + br * 0.025 * (d.kind === 'side' ? 1 : 0.6), 1 + br * 0.02, 1);
      // the head: from its rest to looking at you
      tmp.set(pos.x, 0, pos.z); d.G.worldToLocal(tmp); const yaw = Math.atan2(-tmp.x, -tmp.z);
      if (d.kind === 'side') { d.H.rotation.set(-0.15 * d.look, Math.max(-1.1, Math.min(1.1, yaw)) * d.look, d.rest * (1 - d.look)); d.H.position.y = 0.1 + 0.12 * d.look; }
      else d.H.rotation.set(d.rest * (1 - d.look) + 0.1 * d.look, Math.max(-1, Math.min(1, yaw)) * d.look, 0);
      d.wag = close ? Math.sin(d.t * (d.kind === 'side' ? 9 : 5)) * d.look : 0;      // the spaniel's tail thumps on the step; the yard dog's sweeps slowly
      if (d.kind === 'side') d.Tl.rotation.set(0, 0, d.wag * 0.5); else d.Tl.rotation.set(0, d.wag * 0.35, 0);
    }
  }
  return { update, dogs: dogs.map(d => ({ kind: d.kind, x: +d.x.toFixed(1), z: +d.z.toFixed(1) })) };
}
