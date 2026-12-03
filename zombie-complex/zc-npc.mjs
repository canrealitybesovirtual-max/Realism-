// Animated characters (the 100 Level lineup: zf1, zwoman, zgirl). The character models have no skeleton: each is
// skinned at load to the Mixamo X Bot skeleton of the "Not So Scary Zombie Pack" (models/npc/zanim.*, tools/bake_zanim.mjs):
//  1. fit: skeleton scaled to the model's height; arms fitted to the model's arms (T-pose: length and height of the arm line;
//     arms down: the arm chain turned onto the model's arm, so that pose is the bind pose);
//  2. weights: each vertex to its nearest bone segment (fingers count as the hand), blended with the bones next to it in the
//     chain (never across to another limb), 1/d^5, four bones;
//  3. play: the clips one after another, a new one every 3 s (crossfade 0.3 s), name shown over the head; the head turns to
//     look at you during the idles. Lit by the bake at their spot (prop light, like every prop).
import * as THREE from 'three';
const CYCLE = 3, FADE = 0.3;
const FINGER = /(Thumb|Index|Middle|Ring|Pinky)\d/;
const MAIN = { Hips: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head', Head: 'HeadTop_End',
  LeftShoulder: 'LeftArm', LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand', LeftHand: 'LeftHandMiddle4',
  RightShoulder: 'RightArm', RightArm: 'RightForeArm', RightForeArm: 'RightHand', RightHand: 'RightHandMiddle4',
  LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', LeftFoot: 'LeftToeBase', LeftToeBase: 'LeftToe_End',
  RightUpLeg: 'RightLeg', RightLeg: 'RightFoot', RightFoot: 'RightToeBase', RightToeBase: 'RightToe_End' };

export async function initNPC({ scene, levels, KIT, cellMesh, base = 'models/npc/' }) {
  const [J, bin] = await Promise.all([fetch(base + 'zanim.json').then(r => r.json()), fetch(base + 'zanim.bin').then(r => r.arrayBuffer())]);
  const Qa = new Int16Array(bin, 0, J.qn), Ha = new Float32Array(bin, J.qn * 2, J.hn);
  const list = [];
  for (const lv of levels) (lv.props || []).forEach((pr, i) => { if (pr.npc) list.push({ pr, g: lv.base + pr.ci, L: lv.baked && lv.propLight && lv.propLight[i] ? lv.propLight[i] : [0.6, 0.15] }); });
  const npcs = [], proxies = [];
  const clipNamed = (N, n) => N.clips.find(c => c.name === n);
  const playOnce = (N, c) => { const a = N.mixer.clipAction(c); a.reset().setLoop(THREE.LoopOnce).play(); a.clampWhenFinished = true; if (N.act && N.act !== a) N.act.crossFadeTo(a, 0.12, false); N.act = a; N.write(c.name); };
  for (const [ni, it] of list.entries()) {
    const P = await KIT.proto(it.pr.k); if (!P) continue;
    npcs.push(build(P, it, ni));
  }

  function build(P, it, ni) {
    const { root, meshes, clips, H, B } = skinProto(P, J, Qa, Ha, it.L);
    const mixer = new THREE.AnimationMixer(root);
    // label over the head
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); label.scale.set(0.9, 0.17, 1); label.position.set(0, H + 0.28, 0); root.add(label);
    const write = t => { const c = cv.getContext('2d'); c.clearRect(0, 0, 512, 96); c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(0, 0, 512, 96); c.fillStyle = '#ffd36a'; c.font = 'bold 44px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, 256, 50); tex.needsUpdate = true; };
    root.position.fromArray(it.pr.p); root.rotation.y = Math.atan2(it.pr.n[0], it.pr.n[1]) + (it.pr.rot || 0); scene.add(root);
    const N = { root, mixer, clips, act: null, ci: -1, t: CYCLE, g: it.g, head: B('Head'), neck: B('Neck'), write, look: 0, hits: 0, hold: 0 };
    // shootable: an invisible capsule (zc-arms.mjs rays); a round plays a hit reaction, the fourth a death, then he gets up
    const px = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, H, 8), new THREE.MeshBasicMaterial()); px.visible = false; px.position.y = H / 2; root.add(px);
    px.userData.onBulletHit = () => { N.hits++; const dead = N.hits >= 4, c = clipNamed(N, dead ? 'death' : ['hit reaction', 'hit reaction 2', 'hit reaction 3'][N.hits % 3]);
      if (!c) return; playOnce(N, c); N.hold = dead ? 7 : c.duration; if (dead) { N.hits = 0; N.getUp = true; } };
    proxies.push(px);
    return N;
  }

  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), tv = new THREE.Vector3(), hv = new THREE.Vector3(), fw = new THREE.Vector3();
  function tick(dt, cam) {
    for (const N of npcs) {
      const on = !!(cellMesh[N.g] && cellMesh[N.g].visible); N.root.visible = on; if (!on) continue;
      if (N.hold > 0) { N.hold -= dt; N.t = 0;   // reacting to a hit (or lying dead): no ability cycle
        if (N.hold <= 0 && N.getUp) { N.getUp = false; const c = clipNamed(N, 'stand up'); if (c) { playOnce(N, c); N.hold = c.duration; } } }
      else if ((N.t += dt) >= CYCLE) {   // next ability
        N.t = 0; N.ci = (N.ci + 1) % N.clips.length; const a = N.mixer.clipAction(N.clips[N.ci]); a.reset().setLoop(THREE.LoopRepeat).play();
        if (N.act) N.act.crossFadeTo(a, FADE, false); N.act = a; N.write(`${N.ci + 1}/${N.clips.length}  ${N.clips[N.ci].name}`);
      }
      N.mixer.update(dt);
      // look at you during the idles (head + neck share the turn, limited to 60 deg)
      const want = /idle/.test(N.clips[N.ci].name) ? 1 : 0; N.look += (want - N.look) * Math.min(1, dt * 3);
      if (N.look > 0.01 && cam) {
        N.root.updateMatrixWorld(true); N.head.getWorldPosition(hv); tv.copy(cam).sub(hv); if (tv.lengthSq() < 1e-4) continue; tv.normalize();
        N.head.getWorldQuaternion(q0); fw.set(0, 0, 1).applyQuaternion(q0);   // the X Bot's head faces +z
        const ang = Math.min(fw.angleTo(tv), 1.05); if (ang < 1e-3) continue;
        q1.setFromUnitVectors(fw, tv.clone().lerp(fw, 1 - ang / Math.max(fw.angleTo(tv), 1e-6)).normalize());
        q1.slerp(q0.identity(), 1 - N.look);
        for (const [b, k] of [[N.neck, 0.4], [N.head, 0.6]]) { const pq = b.parent.getWorldQuaternion(new THREE.Quaternion()), wq = b.getWorldQuaternion(new THREE.Quaternion());
          const part = new THREE.Quaternion().slerp(q1, k); b.quaternion.copy(pq.clone().invert().multiply(part).multiply(wq)); b.updateMatrixWorld(true); }
      }
    }
  }
  return { tick, npcs, proxies };
}

// Skin a character model (KIT.proto) to the zombie pack's X Bot skeleton and make its clips. L = its baked light [a, b]
// (aPL). Returns { root, meshes, clips, H, B(name) -> bone, bones }. Used by the lineup above and by zc-zombies.mjs.
export function skinProto(P, J, Qa, Ha, L) {
    // the model: all parts' near geometry (model space: stood on y 0, facing +z, like the X Bot)
    const pts = []; for (const pt of P.parts) { const a = pt.geo.attributes.position; for (let i = 0; i < a.count; i++) pts.push(a.getX(i), a.getY(i), a.getZ(i)); }
    let H = 0, mx = 0; for (let i = 0; i < pts.length; i += 3) { H = Math.max(H, pts[i + 1]); mx = Math.max(mx, Math.abs(pts[i])); }
    // skeleton at rest, scaled to the model's height
    const root = new THREE.Group(), s = H / 1.82, bones = J.bones.map(b => { const o = new THREE.Bone(); o.name = b.n; o.position.fromArray(b.t).multiplyScalar(s); o.quaternion.fromArray(b.q); return o; });
    J.bones.forEach((b, i) => (b.p >= 0 ? bones[b.p] : root).add(bones[i]));
    const B = n => bones[J.bones.findIndex(b => b.n === n)], W = o => o.getWorldPosition(new THREE.Vector3());
    root.updateMatrixWorld(true);
    const tpose = mx > 0.3 * H;
    for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
      const arm = B(side + 'Arm'), tipB = B(side + 'HandMiddle4'), a0 = W(arm), t0 = W(tipB);
      let tip;
      if (tpose) {   // arm line: the points well out to that side; tip = the farthest one
        let ys = 0, n = 0, far = null; for (let i = 0; i < pts.length; i += 3) if (pts[i] * sx > 0.45 * mx) { ys += pts[i + 1]; n++; if (!far || pts[i] * sx > far.x * sx) far = new THREE.Vector3(pts[i], pts[i + 1], pts[i + 2]); }
        if (n) { const sh = B(side + 'Shoulder'), dy = ys / n - t0.y, w = W(sh); w.y += dy; sh.position.copy(sh.parent.worldToLocal(w)); root.updateMatrixWorld(true); }
        tip = far ? new THREE.Vector3(far.x, W(tipB).y, W(tipB).z) : null;
      } else {       // arms down: the arm points beside the body, the one farthest from the shoulder
        let best = -1; const a = W(arm);
        for (let i = 0; i < pts.length; i += 3) if (pts[i] * sx > 0.11 * H && pts[i + 1] > 0.3 * H && pts[i + 1] < a.y - 0.15) { const d = (pts[i] - a.x) ** 2 + (pts[i + 1] - a.y) ** 2 + (pts[i + 2] - a.z) ** 2; if (d > best) { best = d; tip = new THREE.Vector3(pts[i], pts[i + 1], pts[i + 2]); } }
        if (tip) { const a1 = W(arm), d0 = W(tipB).sub(a1).normalize(), d1 = tip.clone().sub(a1).normalize();
          const pq = arm.parent.getWorldQuaternion(new THREE.Quaternion()), wq = arm.getWorldQuaternion(new THREE.Quaternion());
          arm.quaternion.copy(pq.invert().multiply(new THREE.Quaternion().setFromUnitVectors(d0, d1).multiply(wq))); root.updateMatrixWorld(true); }
      }
      if (tip) {   // arm chain length to the model's arm
        const a1 = W(arm), k = tip.distanceTo(a1) / W(tipB).distanceTo(a1);
        arm.traverse(o => { if (o !== arm) o.position.multiplyScalar(k); }); root.updateMatrixWorld(true);
      }
    }
    // bone segments for the weights (finger and end bones fold into their hand / parent)
    const seg = [], segOf = new Map();
    J.bones.forEach((b, i) => { if (FINGER.test(b.n) || /_End$/.test(b.n)) return; const c = MAIN[b.n] && B(MAIN[b.n]); seg.push({ i, a: W(bones[i]), b: c ? W(c) : W(bones[i]), side: /^Left/.test(b.n) ? 1 : /^Right/.test(b.n) ? -1 : 0 }); segOf.set(i, seg.length - 1); });
    const near = seg.map(sg => { const set = new Set([sg.i]), p = J.bones[sg.i].p; if (p >= 0) set.add(p); J.bones.forEach((b, j) => { if (b.p === sg.i) set.add(j); }); return set; });
    const v = new THREE.Vector3(), ab = new THREE.Vector3(), av = new THREE.Vector3();
    const dist = (sg, x, y, z) => { v.set(x, y, z); ab.subVectors(sg.b, sg.a); av.subVectors(v, sg.a); const L2 = ab.lengthSq(); const t = L2 > 1e-9 ? Math.max(0, Math.min(1, av.dot(ab) / L2)) : 0; let d = av.addScaledVector(ab, -t).length(); if (sg.side && sg.side * x < -0.02) d *= 4; return d; };
    const skel = new THREE.Skeleton(bones);
    const meshes = [];
    for (const pt of P.parts) {
      const g = pt.geo.clone(), pos = g.attributes.position, n = pos.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), pl = new Float32Array(n * 2);
      const d = new Float32Array(seg.length);
      for (let k = 0; k < n; k++) {
        const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k); let bi = 0;
        for (let j = 0; j < seg.length; j++) { d[j] = dist(seg[j], x, y, z); if (d[j] < d[bi]) bi = j; }
        const ok = near[bi], cand = [];
        for (let j = 0; j < seg.length; j++) if (ok.has(seg[j].i)) cand.push([seg[j].i, 1 / (Math.pow(d[j] + 0.004, 5))]);
        cand.sort((p, q) => q[1] - p[1]); const top = cand.slice(0, 4), sum = top.reduce((a, c) => a + c[1], 0);
        top.forEach(([bi2, w], m) => { si[k * 4 + m] = bi2; sw[k * 4 + m] = w / sum; });
        pl[k * 2] = L[0]; pl[k * 2 + 1] = L[1];
      }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setAttribute('aPL', new THREE.Float32BufferAttribute(pl, 2));
      const m = new THREE.SkinnedMesh(g, pt.mat); m.frustumCulled = false; m.castShadow = true; root.add(m); meshes.push(m);
    }
    root.updateMatrixWorld(true); for (const m of meshes) m.bind(skel);
    // clips
    const clips = J.clips.map(c => { const tr = [], times = Float32Array.from({ length: c.N }, (_, f) => f / J.fps);
      c.bones.forEach((bi, k) => { const vals = new Float32Array(c.N * 4); for (let f = 0; f < c.N; f++) { const o = c.qo + (f * c.bones.length + k) * 4; for (let e = 0; e < 4; e++) vals[f * 4 + e] = Qa[o + e] / 32767; }
        tr.push(new THREE.QuaternionKeyframeTrack(bones[bi].name + '.quaternion', times, vals)); });
      const hp = new Float32Array(c.N * 3); for (let e = 0; e < c.N * 3; e++) hp[e] = Ha[c.ho + e] * s;
      tr.push(new THREE.VectorKeyframeTrack(bones[0].name + '.position', times, hp));
      return new THREE.AnimationClip(c.n, c.dur, tr); });
    return { root, meshes, clips, H, B, bones };
}
// The zombie pack's clips (zanim.json / .bin), loaded once.
export async function loadZanim(base) {
  const [J, bin] = await Promise.all([fetch(base + 'zanim.json').then(r => r.json()), fetch(base + 'zanim.bin').then(r => r.arrayBuffer())]);
  return { J, Qa: new Int16Array(bin, 0, J.qn), Ha: new Float32Array(bin, J.qn * 2, J.hn) };
}
