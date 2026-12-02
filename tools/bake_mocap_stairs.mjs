// 3.66 stair clips: Mixamo Ascending Stairs / Descending Stairs (Without Skin, 30 fps) -> mocap.json 'stairs'.
// Root motion (x, z and y) taken out; per frame: hips (bob over the linear rise), pelvis / spine / chest, per foot its
// lateral offset, its lift over its support (the stance height, lerped between the steps while it swings), its forward
// offset in clip metres (the game scales it so a cycle is two of its treads), knee pole, foot turn, swing progress and
// the forward offsets of where it took off / will land. Descending: its feet stay on a flat floor, so only its timing,
// stride and lift are used (the game puts the feet on the treads).
import fs from 'fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
const L = new FBXLoader();
const load = (f) => { const b = fs.readFileSync(f); return L.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); };
const R = new THREE.Quaternion(0, 1, 0, 0);
const conv = (q) => q.clone().premultiply(R).multiply(R.clone().invert());
const cpos = (v) => new THREE.Vector3(-v.x, v.y, -v.z).multiplyScalar(0.01);
const SF = 41, out = { sF: SF, stairs: {} }, all = [];
const J = { hips: 'Hips', spine: 'Spine', chest: 'Spine2', thL: 'LeftUpLeg', knL: 'LeftLeg', anL: 'LeftFoot', thR: 'RightUpLeg', knR: 'RightLeg', anR: 'RightFoot' };
const base = load('fbx/X Bot.fbx'); base.updateMatrixWorld(true);
const O = {}; for (const k in J) O[k] = base.getObjectByName('mixamorig' + J[k]);
const wq = (o) => conv(o.getWorldQuaternion(new THREE.Quaternion())), wp = (o) => cpos(o.getWorldPosition(new THREE.Vector3()));
const bindQ = {}; for (const k in O) bindQ[k] = wq(O[k]);
const H = wp(O.hips).y;
const D = (k) => wq(O[k]).multiply(bindQ[k].clone().invert());
const mixer = new THREE.AnimationMixer(base);
for (const [key, file] of [['up', 'stairsUp'], ['dn', 'stairsDown']]) {
  const clip = load('fbx/' + file + '.fbx').animations[0];
  mixer.stopAllAction(); mixer.uncacheRoot(base); mixer.clipAction(clip).play();
  const N = Math.round(clip.duration * 30), fr = [];
  for (let i = 0; i < N; i++) {
    mixer.setTime(clip.duration * i / N); base.updateMatrixWorld(true);
    const P = {}; for (const k in O) P[k] = wp(O[k]);
    fr.push({ P, Dp: D('hips'), Ds: D('spine'), Dc: D('chest'), fL: D('anL'), fR: D('anR') });
  }
  // linear root: the hips' travel (x, y, z) over a cycle = the frame steps + one more for the wrap
  const tr = new THREE.Vector3();
  for (let i = 0; i + 1 < N; i++) tr.add(fr[i + 1].P.hips.clone().sub(fr[i].P.hips));
  tr.add(fr[N - 1].P.hips.clone().sub(fr[N - 2].P.hips));
  const root = (i) => fr[0].P.hips.clone().addScaledVector(tr, i / N);
  const fwd = new THREE.Vector3(tr.x, 0, tr.z).normalize(), rgt = new THREE.Vector3(-fwd.z, 0, fwd.x);   // his right with -Z forward is +X
  const trav = Math.hypot(tr.x, tr.z), rise = tr.y;
  // feet: world positions unwrapped over two cycles; stance = slow
  const ftr = key === 'dn' ? new THREE.Vector3(tr.x, 0, tr.z) : tr;   // descending: its feet stay on a flat floor
  const foot = (s, i) => { const w = Math.floor(i / N); return fr[((i % N) + N) % N].P['an' + s].clone().addScaledVector(ftr, w); };
  const st = { L: [], R: [] };
  for (const s of ['L', 'R']) for (let i = 0; i < N; i++) { const v = foot(s, i + 1).sub(foot(s, i - 1)).length() * 15; st[s].push(v < 0.3); }
  for (const s of ['L', 'R']) { const a = st[s];   // gaps of <= 3 frames in a stance filled, stances of <= 2 frames dropped
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) { if (a[i] !== (pass === 0)) continue; let j = i; while (a[(j + 1) % N] === a[i] && j < i + N) j++; const len = j - i + 1, lim = pass ? 2 : 3;
      if (len <= lim && a[(i - 1 + N) % N] !== a[i]) for (let k = i; k <= j; k++) a[k % N] = !a[i]; }
    a.reverse(); a.reverse(); }
  // per foot: stance runs (cyclic), each with its mean position (unwrapped index)
  const runs = {};
  for (const s of ['L', 'R']) {
    const a = st[s], r = []; let i0 = a.findIndex((x, i) => x && !a[(i - 1 + N) % N]);
    if (i0 < 0) throw new Error('no stance ' + key + s);
    for (let i = i0; i < i0 + N; i++) if (a[i % N] && !a[(i - 1) % N]) { let j = i; while (a[(j + 1) % N] && j < i + N) j++; r.push({ a: i, b: j }); }
    for (const q of r) { const m = (q.a + q.b) / 2; q.m = m; q.p = foot(s, Math.round(m)); }
    runs[s] = r;
    console.log(key, s, 'stances', r.map((q) => q.a + '-' + q.b).join(' '));
  }
  // for frame i (0..N-1) and foot s: support (y), take / land positions, swing progress
  const info = (s, i) => {
    const r = runs[s];
    for (let c = -1; c <= 1; c++) for (const q of r) { const a = q.a + c * N, b = q.b + c * N; if (i >= a && i <= b) { const p = q.p.clone().addScaledVector(ftr, c); return { w: 0, take: p, land: p, sup: p.y }; } }
    // swing: the stance before and after
    let prev = null, next = null;
    for (let c = -2; c <= 2; c++) for (const q of r) { const a = q.a + c * N, b = q.b + c * N, p = q.p.clone().addScaledVector(ftr, c);
      if (b < i && (!prev || b > prev.b)) prev = { b, p }; if (a > i && (!next || a < next.a)) next = { a, p }; }
    const cur = foot(s, i), d = next.p.clone().sub(prev.p), w = Math.min(1, Math.max(0, cur.clone().sub(prev.p).dot(fwd) / Math.max(1e-4, d.dot(fwd))));
    return { w, take: prev.p, land: next.p, sup: prev.p.y + (next.p.y - prev.p.y) * w };
  };
  // chest yaw: clip mean removed
  let cx = 0, cz = 0; for (const f of fr) { const fw = new THREE.Vector3(0, 0, -1).applyQuaternion(f.Dc); cx += fw.x; cz += fw.z; }
  const Rm = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(-cx, -cz));
  let bobM = 0; for (let i = 0; i < N; i++) bobM += fr[i].P.hips.y - root(i).y; bobM /= N;
  const arr = new Float32Array(N * SF), ql = (a, b) => a.clone().invert().multiply(b);
  for (let i = 0; i < N; i++) {
    const f = fr[i], rt = root(i), o = i * SF, put = (k, v) => v.forEach((x, j) => { arr[o + k + j] = x; });
    const hp = f.P.hips.clone().sub(rt);
    put(0, [hp.dot(rgt) / H, (f.P.hips.y - rt.y - bobM) / H, -hp.dot(fwd) / H]);
    put(3, f.Dp.toArray()); put(7, ql(f.Dp, f.Ds).toArray()); put(11, ql(f.Ds, f.Dc.clone().premultiply(Rm)).toArray());
    let k = 15, x = 35;
    for (const s of ['L', 'R']) {
      const an = f.P['an' + s], kn = f.P['kn' + s], th = f.P['th' + s], I = info(s, i), rel = an.clone().sub(rt);
      put(k, [rel.dot(rgt) / H, (an.y - I.sup) / H, rel.dot(fwd)]); k += 3;
      const mid = th.clone().add(an).multiplyScalar(0.5), pole = kn.clone().sub(mid), ax = an.clone().sub(th).normalize(); pole.addScaledVector(ax, -pole.dot(ax)).normalize();
      put(k, pole.toArray()); k += 3; put(k, f['f' + s].toArray()); k += 4;
      put(x, [I.w, I.take.clone().sub(rt).dot(fwd), I.land.clone().sub(rt).dot(fwd)]); x += 3;
    }
  }
  for (const q0 of [3, 7, 11, 21, 31]) for (let j = 1; j < N; j++) { const a = (j - 1) * SF + q0, b = j * SF + q0; let d = 0; for (let t = 0; t < 4; t++) d += arr[a + t] * arr[b + t]; if (d < 0) for (let t = 0; t < 4; t++) arr[b + t] *= -1; }
  // phase reference: the middle of the left foot's first stance; double support middles (to settle on when he stops)
  const qL = runs.L[0], iL = ((Math.round(qL.m) % N) + N) % N, fL = arr[iL * SF + 17];
  const ds = []; for (let i = 0; i < N; i++) if (st.L[i] && st.R[i] && !(st.L[(i + N - 1) % N] && st.R[(i + N - 1) % N])) { let j = i; while (st.L[(j + 1) % N] && st.R[(j + 1) % N] && j < i + N) j++; ds.push(((i + j) / 2 % N) / N); }
  out.stairs[key] = { n: N, dur: clip.duration, off: all.length, trav: +trav.toFixed(4), rise: +rise.toFixed(4), iL, fL: +fL.toFixed(4), ds: ds.map((x) => +x.toFixed(3)) };
  for (const v of arr) all.push(v);
  console.log(key, 'N', N, 'trav', trav.toFixed(3), 'rise', rise.toFixed(3), 'iL', iL, 'fL', fL.toFixed(3), 'ds', ds.map((x) => x.toFixed(2)).join(' '));
}
const J0 = JSON.parse(fs.readFileSync('mocap.json', 'utf8'));
Object.assign(J0, out, { sdata: Buffer.from(new Float32Array(all).buffer).toString('base64') });
fs.writeFileSync('mocap.json', JSON.stringify(J0));
console.log('bytes', fs.statSync('mocap.json').size);
