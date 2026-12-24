// Cendrevoir: two dogs (no people in the town, only their animals).
// - An old orange-and-white épagneul breton asleep on its side across the doorstep of its house on the Rue des Jardins:
//   the chest rises and falls; walk within 4 m and it lifts its head to look at you and thumps its tail on the stone,
//   then lays the head back down once you go.
// - A black-and-tan yard dog lying in front of its kennel in a courtyard, chained to a ring on the kennel, a steel water
//   bowl beside it: head on its paws; it raises the head and watches you while you are in the court, ears up.
// Stay by them and they get to their feet, wagging. Bodies and poses: fauna.mjs.
import { bakeParts } from './melt.mjs';
import { fauna, COL } from './fauna.mjs';
import { at } from './fermebeasts.mjs';
import { POSES } from './fauna-shapes.mjs';
export function makeDogs(THREE, scene, P, T, CLUT) {
  const K0 = fauna(THREE, scene), SP = K0.add('spaniel', 1, { range: 90 }), YD = K0.add('beauceron', 1, { range: 90 }), ease = (a, b, k) => a + (b - a) * Math.min(1, k);
  SP.color(0, COL('#a86234'), COL('#cfc8ba'), 1, 0); YD.color(0, COL('#1d1b1b'), COL('#9a5f30'), 1, 0);
  const mk = (S, kind, x, y, z, yaw, pose) => ({ S, kind, x, y, z, yaw, t: 0, look: 0, wag: 0, stay: 0, up: 0, hy: 0, hp: 0, bl: 3, q: { x, y, z, yaw, sc: 1, pose, hy: 0, hp: 0, hr: 0, eL: 0, eR: 0, ts: [0, 0, 0, 0], tu: [0, 0, 0, 0], gnd: null, breath: 0, rate: 2.2 } });
  const dogs = [];
  // ------------------------------------------------ where they lie
  const near = (list, x, z, r) => (list ?? []).some(t => Math.hypot(t.x - x, t.z - z) < r);
  const door = ['jardins-se.2', 'jardins-se.0', 'jardins-sw.4', 'ilot-e-s.0'].map(id => T.houseDoors.find(d => d.id === id)).find(d => { if (!d) return false;
    const s = (d.s0 + d.s1) / 2, x = d.o[0] + d.r[0] * s + d.n[0] * 0.7, z = d.o[1] + d.r[1] * s + d.n[1] * 0.7; return !near(CLUT.potAll, x, z, 1.3) && !near(CLUT.pkAll, x, z, 1.3); });
  if (door) { const s = (door.s0 + door.s1) / 2 + 0.15, x = door.o[0] + door.r[0] * s + door.n[0] * 0.62, z = door.o[1] + door.r[1] * s + door.n[1] * 0.62;
    dogs.push(mk(SP, 'side', x, door.y, z, Math.atan2(-door.n[1], door.n[0]), POSES.spaniel.side)); }   // lying along the doorstep, his back to the door, legs out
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
    // the chain from the ring to the collar, slack on the ground (links instanced along a sagging path)
    const a = new THREE.Vector3(KW / 2 + 0.01, 0.3, KD / 2 - 0.15), pts = [];
    const L = new THREE.InstancedMesh(new THREE.TorusGeometry(0.014, 0.004, 3, 6).scale(1.5, 1, 1), new THREE.MeshLambertMaterial({ color: 0x333336 }), 40), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), one = new THREE.Vector3(1, 1, 1);
    // from the ring (a) round to b; the slack lies out on the setts when he is in his kennel
    const lay = (b, bow) => { pts.length = 0; for (let i = 0; i <= 40; i++) { const t = i / 40, p = a.clone().lerp(b, t), s = Math.sin(Math.PI * t); p.y = Math.max(0.012, p.y - Math.sqrt(s) * 0.36); p.x += Math.sin(t * 9) * 0.06 * s; p.z += bow * s; pts.push(p); }
      for (let i = 0; i < 40; i++) { const d = pts[i + 1].clone().sub(pts[i]).normalize(); q.setFromUnitVectors(X, d); if (i % 2) q.multiply(new THREE.Quaternion().setFromAxisAngle(X, Math.PI / 2)); L.setMatrixAt(i, m4.compose(pts[i].clone().lerp(pts[i + 1], 0.5), q, one)); }
      L.instanceMatrix.needsUpdate = true; L.computeBoundingSphere(); };
    K.add(L);
    bakeParts(THREE, [K], { movers: [] });
    K.updateMatrixWorld(true); const w = new THREE.Vector3(), D = mk(YD, 'sphinx', 0, y0, 0, K.rotation.y, POSES.beauceron.rest), cl = new THREE.Vector3(), was = new THREE.Vector3(9, 9, 9);
    // in the rain he lies in his kennel with only his head and paws out of the door
    // k 0 = out in front, 1 = in; watched, he goes there on his feet, backwards, low through the door, and comes out the same way
    D.k = 0; D.place = k => { const e = Math.min(1, k * 2.2); w.set(0.15 * (1 - e), 0.08 * Math.max(0, Math.min(1, (k - 0.55) * 5)), KD / 2 + 0.62 - 0.98 * k); K.localToWorld(w); D.x = w.x; D.y = w.y; D.z = w.z; };
    D.shelter = inn => { D.k = inn ? 1 : 0; D.place(D.k); was.set(9, 9, 9); };
    // the chain hangs from the collar's ring, wherever the neck is
    D.chain = c => { cl.copy(c); K.worldToLocal(cl); if (cl.distanceTo(was) < 0.012) return; was.copy(cl); lay(cl.clone(), D.inn ? 0.45 : 0); };
    dogs.push(D); D.shelter(false); }
  // ------------------------------------------------ alive: breathing; head up and turned to you when near; the tail
  const col = new THREE.Vector3(), PS = { side: POSES.spaniel, sphinx: POSES.beauceron };
  function update(dt, pos, rain = 0) {
    for (const d of dogs) { d.t += dt; const q = d.q, R = PS[d.kind], sp = d.kind === 'side';
      const dist = Math.hypot(pos.x - d.x, pos.z - d.z), inn = rain > 0.05; if (inn !== !!d.inn) { const unseen = dist > 14 || (dist > 3 && !K0.sees(d.x, d.z)); if (unseen) { d.inn = inn; if (d.shelter) d.shelter(inn); } else if (d.shelter && (d.wet = (d.wet ?? 0) + dt) > (inn ? 1.5 : 6)) { d.inn = inn; d.wet = 0; } } else d.wet = 0;
      const going = d.place && d.k !== (d.inn ? 1 : 0); if (going) { d.gt = (d.gt ?? 0) + dt; if (d.gt > 0.9) { d.k = Math.max(0, Math.min(1, d.k + (d.inn ? 1 : -1) * dt * 0.34)); d.place(d.k); } } else d.gt = 0;   // out of the rain while you are not by: the spaniel is let in, the yard dog goes into his kennel
      if (sp && d.inn) { d.S.hide(0); d.S.end(pos.x, pos.z); continue; }
      const close = dist < (sp ? 4 : 7) && Math.abs(pos.y - d.y) < 1.5;   // pos: the player's feet
      d.stay = Math.max(0, Math.min(sp ? 3.4 : 2.2, d.stay + (close && dist < (sp ? 2.6 : 3.6) ? dt : -dt * 0.5))); if (d.stay > (sp ? 3 : 1.6) && !d.inn) d.up = 1; else if (!close) d.up = 0;
      const p = going ? 'creep' : d.up ? 'stand' : close ? (sp ? 'up' : 'sphinx') : sp ? 'side' : 'rest'; q.rate = p === 'side' || p === 'rest' ? 1.3 : 2.6; if ((d.bl -= dt) < -0.13) d.bl = 2.5 + (d.t * 7.3 % 4); q.pose = R[p]; if (d.bl < 0 && close) { d.R ??= new Float64Array(q.pose.length); d.R.set(q.pose); d.R[31] = 7; q.pose = d.R; }
      // the head turns to you; his tail thumps on the step, or sweeps when he stands
      let hy = 0, hp = 0; if (close) { const a = Math.atan2(pos.x - d.x, pos.z - d.z) - d.yaw; hy = Math.max(-1.35, Math.min(1.35, Math.atan2(Math.sin(a), Math.cos(a)))); hp = -Math.max(-0.2, Math.min(0.7, Math.atan2(pos.y + 1.55 - d.y - (d.up ? 0.6 : 0.35), Math.max(0.7, dist)))) * 0.8; }
      d.hy = ease(d.hy, hy, dt * 3); d.hp = ease(d.hp, hp, dt * 3); d.look = ease(d.look, close ? 1 : 0, dt * 2); q.hy = d.hy * (going ? 0.3 : 1); q.hp = d.hp * (going ? 0.3 : 1); q.hr = close ? 0.16 * Math.max(0, Math.sin(d.t * 0.5)) : 0; q.jaw = close && !sp ? 0.1 + 0.05 * Math.sin(d.t * 14) : 0;
      const w = close ? Math.sin(d.t * (sp ? 13 : 8)) * d.look * (sp ? 0.55 : d.up ? 0.4 : 0.2) : 0; for (let k = 0; k < 4; k++) q.ts[k] = w * (sp ? 0.5 : 0.45); q.tu[0] = d.up && !sp ? 0.7 * d.look : 0; q.tu[1] = q.tu[0] * 0.4;
      q.breath = Math.sin(d.t * (close ? 3 : 1.6)) * (sp ? 1.6 : 2); q.x = d.x; q.y = d.y; q.z = d.z; q.yaw = d.yaw; d.S.quad(0, q, dt);
      if (d.chain && dist < 60) { const m = d.S.B[3]; at(m, 0, 0.555, 0.32, col3); col.set(d.x + col3[0], d.y + col3[1], d.z + col3[2]); d.chain(col); } d.S.end(pos.x, pos.z);
    }
  }
  const col3 = [0, 0, 0];
  return { update, dogs };
}
