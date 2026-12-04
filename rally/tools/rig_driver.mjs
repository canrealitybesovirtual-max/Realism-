// Auto-rig the owner's T-pose rally driver ("car racer driver, T pose" by Chenzoss, CC-BY 4.0, not rigged)
// onto the Mixamo skeleton of assets/characters/anim_library.glb, so its clips play on it by bone name.
//   node tools/rig_driver.mjs            -> assets/characters/driver_rigged.glb (+ _1 LOD), poses Drive / CoDriver
//   node tools/rig_driver.mjs --joints   -> only print the fitted joints (debug)
// 1. scale to 1.80 m (helmet on), feet on y = 0, facing +Z (as the library).
// 2. joints from landmarks measured on a dense surface sampling: armpit / wrist (thinnest section) /
//    finger clusters / thumb line on the arms; crotch / knee / ankle / toe on the legs; neck from the collar;
//    spine spaced as the library. Rest rotations are identity, as in the library, so its clips (absolute
//    local rotations) play unchanged.
// 3. skin weights: distance to bone segments (side and region masks), soft falloff, then smoothed over the
//    welded mesh graph; max 4 influences, normalised. Helmet rigid on the head.
// 4. seated poses baked as clips with three.js maths (Node, no DOM): Sitting Idle frame + two-bone IK of
//    arms (wheel at 9 and 3) and legs (pedals) for Drive; hands holding a pacenote book for CoDriver.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { simplify, textureCompress, prune, quantize, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import * as THREE from '../node_modules/three/build/three.module.js';
import { statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const H0 = dirname(fileURLToPath(import.meta.url)), R = join(H0, '..');
const SRC = join(R, 'assets-src/owner/driver/source/model.glb'), LIB = join(R, 'assets/characters/anim_library.glb');
const OUT = join(R, 'assets/characters');
const HEIGHT = 1.80, P = 'mixamorig:';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

// ---------------- library skeleton (names, parents, rest offsets)
const lib = await io.read(LIB);
const libJoints = lib.getRoot().listSkins()[0].listJoints();
const parentOf = new Map(), libPos = new Map(), order = [];
for (const j of libJoints) { order.push(j.getName()); const w = j.getWorldMatrix(); libPos.set(j.getName(), new THREE.Vector3(w[12], w[13], w[14])); }
for (const j of libJoints) for (const c of j.listChildren()) parentOf.set(c.getName(), j.getName());

// ---------------- source mesh in metres
const doc = await io.read(SRC);
const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
const posA = prim.getAttribute('POSITION'), idxA = prim.getIndices().getArray();
const N = posA.getCount(); const raw = posA.getArray();
let minY = Infinity, maxY = -Infinity; for (let i = 0; i < N; i++) { minY = Math.min(minY, raw[i * 3 + 1]); maxY = Math.max(maxY, raw[i * 3 + 1]); }
const S = HEIGHT / (maxY - minY);
const V = new Float32Array(N * 3);
for (let i = 0; i < N; i++) { V[i * 3] = raw[i * 3] * S; V[i * 3 + 1] = (raw[i * 3 + 1] - minY) * S; V[i * 3 + 2] = raw[i * 3 + 2] * S; }
const v3 = i => new THREE.Vector3(V[i * 3], V[i * 3 + 1], V[i * 3 + 2]);

// dense surface samples (area weighted, deterministic)
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const samples = [];
{
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Vector3();
  for (let f = 0; f < idxA.length; f += 3) {
    a.copy(v3(idxA[f])); b.copy(v3(idxA[f + 1])); c.copy(v3(idxA[f + 2]));
    const area = t.subVectors(b, a).cross(c.clone().sub(a)).length() / 2;
    let n = area * 3e5; const k = Math.floor(n) + (rnd() < n - Math.floor(n) ? 1 : 0);
    for (let s = 0; s < k; s++) { let u = rnd(), w = rnd(); if (u + w > 1) { u = 1 - u; w = 1 - w; } samples.push([a.x + (b.x - a.x) * u + (c.x - a.x) * w, a.y + (b.y - a.y) * u + (c.y - a.y) * w, a.z + (b.z - a.z) * u + (c.z - a.z) * w]); }
  }
}
const sel = f => samples.filter(f);
const maxOf = a => a.reduce((m, x) => x > m ? x : m, -Infinity), minOf = a => a.reduce((m, x) => x < m ? x : m, Infinity);
const cen = pts => { const c = [0, 0, 0]; for (const p of pts) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; } return new THREE.Vector3(c[0] / pts.length, c[1] / pts.length, c[2] / pts.length); };
const ext = (pts, k) => { let lo = Infinity, hi = -Infinity; for (const p of pts) { lo = Math.min(lo, p[k]); hi = Math.max(hi, p[k]); } return [lo, hi]; };
const mid = (pts, k) => { const [lo, hi] = ext(pts, k); return (lo + hi) / 2; };

// ---------------- landmarks
const J = new Map();
const set = (n, v) => J.set(P + n, v.clone());
// torso centre line (front/back midpoint) at a height
const torsoZ = y => mid(sel(p => Math.abs(p[1] - y) < 0.015 && Math.abs(p[0]) < 0.12), 2);
// legs
const crotchY = minOf(sel(p => Math.abs(p[0]) < 0.006 && p[1] > 0.4 && p[1] < 1.0).map(p => p[1]));
const hipY = crotchY + 0.075;
const hipsZ = torsoZ(hipY);
const legs = {};
for (const [side, s] of [['Left', 1], ['Right', -1]]) {
  const leg = sel(p => s * p[0] > 0.01);
  const thigh = cen(leg.filter(p => Math.abs(p[1] - (crotchY - 0.06)) < 0.02));
  const ankleY = 0.085;
  const ank = cen(leg.filter(p => Math.abs(p[1] - 0.15) < 0.02));
  const foot = leg.filter(p => p[1] < 0.06);
  const [heelZ, toeZ] = ext(foot, 2), footX = cen(foot).x;
  const kneeY = ankleY + 0.52 * (hipY - ankleY);
  const knee = cen(leg.filter(p => Math.abs(p[1] - kneeY) < 0.02));
  set(side + 'UpLeg', new THREE.Vector3(thigh.x, hipY, hipsZ));
  set(side + 'Leg', new THREE.Vector3(knee.x, kneeY, knee.z + 0.01));
  set(side + 'Foot', new THREE.Vector3(ank.x, ankleY, ank.z));
  set(side + 'ToeBase', new THREE.Vector3(footX, 0.03, heelZ + 0.72 * (toeZ - heelZ)));
  set(side + 'Toe_End', new THREE.Vector3(footX, 0.03, toeZ));
  legs[side] = { heelZ, toeZ };
}
const hipsY = hipY + 0.056;
set('Hips', new THREE.Vector3(0, hipsY, hipsZ));
// arms
const arms = {};
for (const [side, s] of [['Left', 1], ['Right', -1]]) {
  const arm = sel(p => s * p[0] > 0.08 && p[1] > 1.1);
  const tipX = maxOf(arm.map(p => s * p[0]));
  const bin = (x, w = 0.006) => arm.filter(p => Math.abs(s * p[0] - x) < w);
  let armpit = 0.3; for (let x = 0.1; x < 0.4; x += 0.005) { const b = bin(x); if (b.length > 5 && ext(b, 1)[0] > 1.2) { armpit = x; break; } }
  // wrist: thinnest section between 0.32 and 0.12 m from the fingertip
  let wristX = tipX - 0.2, best = Infinity;
  for (let x = tipX - 0.32; x < tipX - 0.12; x += 0.004) { const b = bin(x, 0.004); if (b.length < 8) continue; const [y0, y1] = ext(b, 1), [z0, z1] = ext(b, 2), sz = (y1 - y0) + (z1 - z0); if (sz < best) { best = sz; wristX = x; } }
  const sec = x => { const b = bin(x, 0.012); return new THREE.Vector3(s * x, mid(b, 1), mid(b, 2)); };
  const shX = armpit - 0.02, sh = sec(shX + 0.04); sh.x = s * shX;
  const wr = sec(wristX); wr.x = s * wristX;
  const el = sec(shX + 0.52 * (wristX - shX)); el.x = s * (shX + 0.52 * (wristX - shX));
  // straight upper arm / forearm lines keep the elbow on the shoulder-wrist line in height (no bent rest)
  el.y = (sh.y + wr.y) / 2 + (el.y - (sh.y + wr.y) / 2) * 0.3;
  set(side + 'Arm', sh); set(side + 'ForeArm', el); set(side + 'Hand', wr);
  set(side + 'Shoulder', new THREE.Vector3(s * 0.26 * shX, sh.y + 0.02, sh.z));
  arms[side] = { s, tipX, wristX, shX, arm };
}
// neck / head: the collar is where the torso is widest above the arms, the helmet bottom where it narrows again
const shY = (J.get(P + 'LeftArm').y + J.get(P + 'RightArm').y) / 2;
let neckY = shY + 0.08;
{ let w0 = Infinity; for (let y = shY + 0.04; y < shY + 0.2; y += 0.005) { const b = sel(p => Math.abs(p[1] - y) < 0.004 && Math.abs(p[0]) < 0.2); if (b.length < 6) continue; const w = maxOf(b.map(p => Math.abs(p[0]))); if (w < w0) { w0 = w; neckY = y; } } }
const headTopY = HEIGHT;
set('Neck', new THREE.Vector3(0, neckY - 0.03, torsoZ(neckY - 0.03)));
const headZ = mid(sel(p => Math.abs(p[1] - (neckY + 0.06)) < 0.01 && Math.abs(p[0]) < 0.06), 2) - 0.01;
set('Head', new THREE.Vector3(0, neckY + 0.025, headZ));
set('HeadTop_End', new THREE.Vector3(0, headTopY, headZ + 0.01));
// spine at the library's fractions between hips and neck
{ const h = J.get(P + 'Hips'), n = J.get(P + 'Neck'), lh = libPos.get(P + 'Hips').y, ln = libPos.get(P + 'Neck').y;
  for (const b of ['Spine', 'Spine1', 'Spine2']) { const f = (libPos.get(P + b).y - lh) / (ln - lh), y = h.y + f * (n.y - h.y); set(b, new THREE.Vector3(0, y, torsoZ(y))); } }
// fingers: 4 clusters in z beyond the knuckles, thumb as the forward / downward lobe near the wrist
const fingerNames = ['Index', 'Middle', 'Ring', 'Pinky'];
for (const side of ['Left', 'Right']) {
  const { s, tipX, wristX } = arms[side], arm = arms[side].arm;
  const W = J.get(P + side + 'Hand'), len = tipX - wristX;
  const knX = wristX + 0.5 * len;
  const hand = arm.filter(p => s * p[0] > wristX);
  const palm = hand.filter(p => s * p[0] < knX);
  const palmY = mid(palm, 1), palmZ = mid(palm, 2), [pz0, pz1] = ext(palm, 2);
  const thumb = hand.filter(p => s * p[0] < knX + 0.02 && p[2] > palmZ + 0.35 * (pz1 - palmZ) && p[1] < palmY - 0.01);
  const fing = hand.filter(p => s * p[0] > knX + 0.015 && !(p[2] > palmZ + 0.35 * (pz1 - palmZ) && p[1] < palmY - 0.015));
  // The gloves are mitten-like: in the finger band the z histogram shows the index alone at the front and
  // middle / ring / pinky fused behind it. Runs of occupied 2 mm bins: frontmost run = index; the rest of
  // the z range is split in thirds (middle, ring, pinky), which bend together in the grip poses.
  const band = fing.filter(p => s * p[0] > wristX + 0.83 * len && s * p[0] < wristX + 0.95 * len);
  const [bz0, bz1] = ext(band, 2), nb = Math.ceil((bz1 - bz0) / 0.002) + 1, hist = new Array(nb).fill(0);
  for (const p of band) hist[Math.floor((p[2] - bz0) / 0.002)]++;
  const runs = []; let r0 = -1;
  for (let i = 0; i <= nb; i++) { const on = i < nb && hist[i] > band.length / nb * 0.15; if (on && r0 < 0) r0 = i; if (!on && r0 >= 0) { runs.push([bz0 + r0 * 0.002, bz0 + i * 0.002]); r0 = -1; } }
  const wide = runs.filter(r => r[1] - r[0] > 0.006).sort((a, b) => b[0] - a[0]);
  const idxRun = wide[0], rest = wide.slice(1);
  const rz1 = rest.length ? Math.max(...rest.map(r => r[1])) : idxRun[0] - 0.004, rz0 = rest.length ? Math.min(...rest.map(r => r[0])) : bz0;
  const fz = [(idxRun[0] + idxRun[1]) / 2, rz1 - (rz1 - rz0) / 6, (rz0 + rz1) / 2, rz0 + (rz1 - rz0) / 6];
  const fw = [(idxRun[1] - idxRun[0]) / 2, (rz1 - rz0) / 6, (rz1 - rz0) / 6, (rz1 - rz0) / 6];
  const libH = libPos.get(P + side + 'Hand'), libLen = Math.abs(libPos.get(P + side + 'HandMiddle4').x - libH.x) + 0.02, k = len / libLen;
  fingerNames.forEach((f, fi) => {
    const pts = fing.filter(p => Math.abs(p[2] - fz[fi]) < fw[fi] + 0.002);
    const ftip = pts.length ? maxOf(pts.map(p => s * p[0])) : tipX - 0.01;
    const xs = [wristX + 0.6 * len, wristX + 0.77 * len, wristX + 0.77 * len + 0.55 * (ftip - wristX - 0.77 * len), ftip - 0.004];
    xs.forEach((x, j) => {
      const b = pts.filter(p => Math.abs(s * p[0] - x) < 0.006);
      const y = b.length > 4 ? mid(b, 1) : palmY;
      set(side + 'Hand' + f + (j + 1), new THREE.Vector3(s * x, j === 0 ? palmY : y, fz[fi]));
    });
  });
  const cz = fz;
  // thumb: base from the library offset, tip = thumb point farthest from the wrist
  const tb = W.clone().add(libPos.get(P + side + 'HandThumb1').clone().sub(libH).multiplyScalar(k));
  let tip = null, dmax = 0; for (const p of thumb) { const d = Math.hypot(p[0] - W.x, p[1] - W.y, p[2] - W.z); if (d > dmax) { dmax = d; tip = new THREE.Vector3(...p); } }
  if (!tip) tip = W.clone().add(libPos.get(P + side + 'HandThumb4').clone().sub(libH).multiplyScalar(k));
  tip.lerp(cen(thumb.filter(p => p.length && Math.hypot(p[0] - tip.x, p[1] - tip.y, p[2] - tip.z) < 0.02)), 0.6);
  [0, 0.38, 0.7, 1].forEach((f, i) => set(side + 'HandThumb' + (i + 1), tb.clone().lerp(tip, f)));
  arms[side].dbg = { cz, knX, nThumb: thumb.length, nFing: fing.length };
}
for (const n of order) if (!J.has(n)) throw new Error('joint not placed ' + n);
if (process.argv.includes('--joints')) {
  for (const n of order) console.log(n.padEnd(34), J.get(n).toArray().map(v => v.toFixed(3)).join(' '));
  console.log({ crotchY, hipY, neckY, S, arms: Object.fromEntries(Object.entries(arms).map(([k, a]) => [k, { tipX: a.tipX, wristX: a.wristX, shX: a.shX, ...a.dbg }])) });
  process.exit(0);
}

// ---------------- skin weights
const nm = n => n.replace(P, '');
const isEnd = n => /(_End|4)$/.test(n);
const childFor = n => {
  const b = nm(n), side = b.startsWith('Left') ? 'Left' : b.startsWith('Right') ? 'Right' : '';
  const m = b.match(/^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)(\d)$/); if (m) return P + m[1] + 'Hand' + m[2] + (+m[3] + 1);
  const map = { Hips: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head', Head: 'HeadTop_End', Shoulder: 'Arm', Arm: 'ForeArm', ForeArm: 'Hand', Hand: 'HandMiddle1', UpLeg: 'Leg', Leg: 'Foot', Foot: 'ToeBase', ToeBase: 'Toe_End' };
  const r = map[b] || map[b.replace(side, '')]; return P + (map[b] ? '' : side) + r;
};
const wBones = order.filter(n => !isEnd(n));
const segs = wBones.map(n => ({ n, a: J.get(n), b: J.get(childFor(n)) }));
const lw = arms.Left.wristX, ls = arms.Left.shX, kneeY = J.get(P + 'LeftLeg').y;
// which bones may influence a vertex (keeps the arms off the torso, one leg off the other, the hands off the sleeve)
const eligible = (n, x, y) => {
  const b = nm(n), s = b.startsWith('Left') ? 1 : b.startsWith('Right') ? -1 : 0, sx = s * x;
  if (/Hand(Thumb|Index|Middle|Ring|Pinky)/.test(b)) return sx > lw + 0.01;
  if (/Hand$/.test(b)) return sx > lw - 0.04;
  if (/ForeArm$/.test(b)) return sx > ls + 0.06 && sx < lw + 0.03;
  if (/Arm$/.test(b)) return sx > ls - 0.04 && sx < lw - 0.06 && y > 1.12;
  if (/Shoulder$/.test(b)) return sx > 0.0 && y > shY - 0.16 && sx < ls + 0.12;
  if (/UpLeg$/.test(b)) return sx > -0.01 && y < hipsY + 0.06 && y > kneeY - 0.1;
  if (/Leg$/.test(b)) return sx > 0.0 && y < kneeY + 0.12;
  if (/Foot$|ToeBase$/.test(b)) return sx > 0.0 && y < kneeY - 0.1;
  if (b === 'Head') return y > neckY - 0.05;
  if (b === 'Neck') return y > shY - 0.04 && y < neckY + 0.1;
  if (b === 'Hips') return y < J.get(P + 'Spine1').y;
  if (/^Spine/.test(b)) return y > hipY - 0.05 && y < neckY + 0.04 && Math.abs(x) < ls + 0.08;
  return true;
};
const segDist = (p, a, b) => { const ab = new THREE.Vector3().subVectors(b, a), t = Math.max(0, Math.min(1, new THREE.Vector3().subVectors(p, a).dot(ab) / ab.lengthSq())); return p.distanceTo(a.clone().addScaledVector(ab, t)); };
// weld groups (UV seams split vertices) so seams get identical weights
const key = i => `${Math.round(V[i * 3] * 1e5)},${Math.round(V[i * 3 + 1] * 1e5)},${Math.round(V[i * 3 + 2] * 1e5)}`;
const gid = new Int32Array(N), gmap = new Map(), grep = [];
for (let i = 0; i < N; i++) { const k = key(i); let g = gmap.get(k); if (g === undefined) { g = grep.length; gmap.set(k, g); grep.push(i); } gid[i] = g; }
const G = grep.length, NB = wBones.length;
const nbr = Array.from({ length: G }, () => new Set());
for (let f = 0; f < idxA.length; f += 3) { const a = gid[idxA[f]], b = gid[idxA[f + 1]], c = gid[idxA[f + 2]]; nbr[a].add(b).add(c); nbr[b].add(a).add(c); nbr[c].add(a).add(b); }
const W = new Float32Array(G * NB), EL = new Uint8Array(G * NB), FALL = 0.018;
const helmet = y => y > neckY + 0.05;
for (let g = 0; g < G; g++) {
  const p = v3(grep[g]);
  if (helmet(p.y)) { const h = wBones.indexOf(P + 'Head'); W[g * NB + h] = 1; EL[g * NB + h] = 1; continue; }
  const d = new Float32Array(NB).fill(Infinity); let dmin = Infinity;
  for (let k = 0; k < NB; k++) { if (!eligible(segs[k].n, p.x, p.y)) continue; EL[g * NB + k] = 1; d[k] = segDist(p, segs[k].a, segs[k].b); dmin = Math.min(dmin, d[k]); }
  if (dmin === Infinity) { for (let k = 0; k < NB; k++) { EL[g * NB + k] = 1; d[k] = segDist(p, segs[k].a, segs[k].b); dmin = Math.min(dmin, d[k]); } }
  for (let k = 0; k < NB; k++) if (d[k] < Infinity) W[g * NB + k] = Math.exp(-(((d[k] - dmin) / FALL) ** 2));
}
// smooth over the mesh graph (eligibility kept), a few Jacobi steps
const normRow = (A, g) => { let s = 0; for (let k = 0; k < NB; k++) s += A[g * NB + k]; if (s > 0) for (let k = 0; k < NB; k++) A[g * NB + k] /= s; };
for (let g = 0; g < G; g++) normRow(W, g);
for (let it = 0; it < 4; it++) {
  const W2 = new Float32Array(W.length);
  for (let g = 0; g < G; g++) {
    if (helmet(v3(grep[g]).y)) { for (let k = 0; k < NB; k++) W2[g * NB + k] = W[g * NB + k]; continue; }
    const ns = nbr[g]; const f = ns.size ? 0.5 / ns.size : 0;
    for (let k = 0; k < NB; k++) { let acc = 0; for (const n of ns) acc += W[n * NB + k]; W2[g * NB + k] = EL[g * NB + k] ? W[g * NB + k] * (ns.size ? 0.5 : 1) + acc * f : 0; }
    normRow(W2, g);
  }
  W.set(W2);
}
// top 4, normalised
const JOI = new Uint16Array(N * 4), WEI = new Float32Array(N * 4);
const jointIndex = new Map(order.map((n, i) => [n, i]));
for (let i = 0; i < N; i++) {
  const g = gid[i], row = []; for (let k = 0; k < NB; k++) if (W[g * NB + k] > 1e-4) row.push([W[g * NB + k], k]);
  row.sort((a, b) => b[0] - a[0]); const top = row.slice(0, 4); let s = 0; for (const t of top) s += t[0];
  top.forEach(([w, k], j) => { JOI[i * 4 + j] = jointIndex.get(wBones[k]); WEI[i * 4 + j] = w / s; });
}

// ---------------- three.js skeleton (Node maths only) for posing
function buildSkeleton() {
  const bones = new Map();
  for (const n of order) { const b = new THREE.Bone(); b.name = THREE.PropertyBinding.sanitizeNodeName(n); bones.set(n, b); }
  for (const n of order) { const p = parentOf.get(n), b = bones.get(n); if (p) { bones.get(p).add(b); b.position.subVectors(J.get(n), J.get(p)); } else b.position.copy(J.get(n)); }
  const root = new THREE.Object3D(); root.add(bones.get(P + 'Hips')); root.updateMatrixWorld(true);
  return { root, bones, skeleton: new THREE.Skeleton(order.map(n => bones.get(n))) };
}
// library clips as three AnimationClips (Hips position scaled to this body)
const libClip = name => {
  const a = lib.getRoot().listAnimations().find(x => x.getName() === name), tracks = [];
  const hs = J.get(P + 'Hips').y / libPos.get(P + 'Hips').y;
  for (const ch of a.listChannels()) {
    const s = ch.getSampler(), t = Array.from(s.getInput().getArray()), v = Array.from(s.getOutput().getArray()), n = THREE.PropertyBinding.sanitizeNodeName(ch.getTargetNode().getName());
    if (ch.getTargetPath() === 'rotation') tracks.push(new THREE.QuaternionKeyframeTrack(n + '.quaternion', t, v));
    else if (ch.getTargetPath() === 'translation') tracks.push(new THREE.VectorKeyframeTrack(n + '.position', t, v.map(x => x * hs)));
  }
  return new THREE.AnimationClip(name, -1, tracks);
};
export { J, order, parentOf, buildSkeleton, libClip, JOI, WEI, V, N, idxA, doc, prim, io, S, arms, neckY, shY, hipsY };


// ---------------- seated poses
const IK = await import('../src/people/ik.js');
function skinned() {
  const sk = buildSkeleton();
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(V, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(JOI, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(WEI, 4));
  const mesh = new THREE.SkinnedMesh(geo); sk.root.add(mesh); mesh.bind(sk.skeleton);
  sk.mesh = mesh; sk.B = new Map([...sk.bones.values()].map(b => [b.name, b])); return sk;
}
// seat contact: lowest skinned point of the pelvis / buttocks region
function seatMin(sk) {
  sk.root.updateMatrixWorld(true); let m = Infinity; const v = new THREE.Vector3();
  for (let i = 0; i < N; i++) { const y0 = V[i * 3 + 1]; if (y0 < 0.6 || y0 > 0.95 || Math.abs(V[i * 3]) > 0.2) continue; v.fromArray(V, i * 3); sk.mesh.applyBoneTransform(i, v); m = Math.min(m, v.y); }
  return m;
}
const wp = b => b.getWorldPosition(new THREE.Vector3());
// Pose space: origin on the seat surface under the hips joint, facing +Z (the car's forward), metres.
export const POSE_REF = {};
function seatedBase(sk, recline) {
  const mixer = new THREE.AnimationMixer(sk.root); mixer.clipAction(libClip('Sitting Idle')).play(); mixer.update(1.0);
  const hips = sk.B.get('mixamorigHips');
  hips.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -recline));
  hips.position.set(0, 0.5, 0); sk.root.updateMatrixWorld(true);
  hips.position.y -= seatMin(sk); sk.root.updateMatrixWorld(true);
  return hips;
}
function headLevel(sk, pitchDown) {   // face forward, level horizon, then pitch down
  const neck = sk.B.get('mixamorigNeck'), head = sk.B.get('mixamorigHead');
  IK.setWorldQuat(neck, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitchDown * 0.4));
  IK.setWorldQuat(head, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitchDown));
}
function legTo(sk, side, ankle, toeDir) {
  const S = side > 0 ? 'Left' : 'Right', up = sk.B.get(`mixamorig${S}UpLeg`), lo = sk.B.get(`mixamorig${S}Leg`), ft = sk.B.get(`mixamorig${S}Foot`), toe = sk.B.get(`mixamorig${S}ToeBase`);
  IK.twoBoneIK(up, lo, ft, ankle, wp(up).add(new THREE.Vector3(side * 0.08, 0.35, 0.6)));
  IK.aimBone(ft, wp(toe), ankle.clone().addScaledVector(toeDir, 0.15));
  toe.quaternion.identity();
}
function armTo(sk, side, grip, fingers, thumb, offset, curl, thumbCurl) {
  const S = side > 0 ? 'Left' : 'Right', up = sk.B.get(`mixamorig${S}Arm`), lo = sk.B.get(`mixamorig${S}ForeArm`), hd = sk.B.get(`mixamorig${S}Hand`);
  const q = IK.handQuat(side, fingers, thumb);
  const wrist = grip.clone().sub(offset.clone().applyQuaternion(q));
  IK.twoBoneIK(up, lo, hd, wrist, wp(up).add(new THREE.Vector3(side * 0.35, -0.45, -0.2)));
  IK.setWorldQuat(hd, q);
  IK.curlFingers(sk.B, side, curl, thumbCurl);
}
// --- Drive: wheel at 9 and 3 (default wheel in front of the chest, rim tilted 0.42 rad like src/car/carModel.js)
function poseDrive() {
  const sk = skinned(); seatedBase(sk, 0.12); headLevel(sk, 0.06);
  const shL = wp(sk.B.get('mixamorigLeftArm')), shR = wp(sk.B.get('mixamorigRightArm')), sh = shL.clone().add(shR).multiplyScalar(0.5);
  const tilt = 0.42, center = new THREE.Vector3(0, sh.y - 0.2, sh.z + 0.42), R = 0.175;
  const u = new THREE.Vector3(0, Math.cos(tilt), -Math.sin(tilt)), n = new THREE.Vector3(0, Math.sin(tilt), Math.cos(tilt));
  POSE_REF.Drive = { wheelCenter: center.toArray().map(v => +v.toFixed(3)), wheelRadius: R, wheelTilt: tilt };
  for (const s of [1, -1]) {
    const rim = center.clone().add(new THREE.Vector3(s * R, 0, 0));
    const fingers = n.clone().multiplyScalar(0.92).add(new THREE.Vector3(-s * 0.4, 0, 0)).normalize();
    armTo(sk, s, rim, fingers, u, new THREE.Vector3(s * 0.095, -0.028, 0.0), [1.0, 1.15, 0.7], [0.45, 0.35, 0.3]);
  }
  // pedals: right foot on the throttle, left foot resting by the clutch
  const hipR = wp(sk.B.get('mixamorigRightUpLeg')), hipL = wp(sk.B.get('mixamorigLeftUpLeg'));
  legTo(sk, -1, new THREE.Vector3(-0.15, hipR.y - 0.31, 0.56), new THREE.Vector3(0, 0.55, 0.84).normalize());
  legTo(sk, 1, new THREE.Vector3(0.17, hipL.y - 0.33, 0.52), new THREE.Vector3(0.1, 0.45, 0.89).normalize());
  POSE_REF.Drive.hips = wp(sk.B.get('mixamorigHips')).toArray().map(v => +v.toFixed(3));
  return sk;
}
// --- CoDriver: pacenote book held in both hands in front of the chest, head down to read
function poseCoDriver() {
  const sk = skinned(); seatedBase(sk, 0.05);
  sk.B.get('mixamorigSpine2').quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.12));
  headLevel(sk, 0.55);
  const shL = wp(sk.B.get('mixamorigLeftArm')), shR = wp(sk.B.get('mixamorigRightArm')), sh = shL.clone().add(shR).multiplyScalar(0.5);
  const tilt = 0.85;   // book face toward the eyes
  const center = new THREE.Vector3(0, sh.y - 0.27, sh.z + 0.3), ub = new THREE.Vector3(0, Math.sin(tilt), Math.cos(tilt)), nb = new THREE.Vector3(0, Math.cos(tilt), -Math.sin(tilt));
  POSE_REF.CoDriver = { bookCenter: center.toArray().map(v => +v.toFixed(3)), bookTilt: tilt, bookSize: [0.30, 0.20, 0.012] };   // open pacenote book, landscape
  for (const s of [1, -1]) {
    // palms up under the book, fingers toward its middle, thumbs along the edge toward the top
    const under = center.clone().add(new THREE.Vector3(s * 0.105, 0, 0)).addScaledVector(ub, -0.03);
    armTo(sk, s, under, new THREE.Vector3(-s, 0, 0), ub, new THREE.Vector3(s * 0.085, -0.03, 0.0), [0.12, 0.1, 0.05], [0.1, 0.05, 0.05]);
  }
  const hipR = wp(sk.B.get('mixamorigRightUpLeg')), hipL = wp(sk.B.get('mixamorigLeftUpLeg'));
  legTo(sk, -1, new THREE.Vector3(-0.17, hipR.y - 0.3, 0.5), new THREE.Vector3(-0.05, 0.25, 0.97).normalize());
  legTo(sk, 1, new THREE.Vector3(0.17, hipL.y - 0.3, 0.5), new THREE.Vector3(0.05, 0.25, 0.97).normalize());
  POSE_REF.CoDriver.hips = wp(sk.B.get('mixamorigHips')).toArray().map(v => +v.toFixed(3));
  return sk;
}
export const poses = { Drive: poseDrive, CoDriver: poseCoDriver };

// ---------------- write the GLB (LOD0 + LOD1)
const clipData = {};
for (const [name, fn] of Object.entries(poses)) {
  const sk = fn(); sk.root.updateMatrixWorld(true);
  clipData[name] = { q: new Map(order.map(n => [n, sk.bones.get(n).quaternion.clone()])), hips: sk.bones.get(P + 'Hips').position.clone() };
}
async function build(lod) {
  const d = await io.read(SRC), r = d.getRoot(), buf = r.listBuffers()[0];
  const pr = r.listMeshes()[0].listPrimitives()[0];
  pr.getAttribute('POSITION').setArray(V.slice());
  pr.setAttribute('JOINTS_0', d.createAccessor('joints').setType('VEC4').setArray(JOI.slice()).setBuffer(buf));
  pr.setAttribute('WEIGHTS_0', d.createAccessor('weights').setType('VEC4').setArray(WEI.slice()).setBuffer(buf));
  pr.getMaterial().setName('racing_suit');
  r.listMeshes()[0].setName('driver');
  const meshNode = r.listNodes().find(n => n.getMesh()); meshNode.setName('driver');
  const nodes = new Map();
  for (const n of order) nodes.set(n, d.createNode(n));
  for (const n of order) { const p = parentOf.get(n), nd = nodes.get(n); if (p) { nodes.get(p).addChild(nd); nd.setTranslation(J.get(n).clone().sub(J.get(p)).toArray()); } else nd.setTranslation(J.get(n).toArray()); }
  const arm = d.createNode('Armature').addChild(nodes.get(P + 'Hips'));
  r.listScenes()[0].addChild(arm);
  const ibm = new Float32Array(order.length * 16);
  order.forEach((n, i) => { const m = new THREE.Matrix4().makeTranslation(J.get(n).clone().negate()); ibm.set(m.elements, i * 16); });
  const skin = d.createSkin('driver_skin').setSkeleton(nodes.get(P + 'Hips')).setInverseBindMatrices(d.createAccessor('ibm').setType('MAT4').setArray(ibm).setBuffer(buf));
  for (const n of order) skin.addJoint(nodes.get(n));
  meshNode.setSkin(skin);
  // seated pose clips: static pose, gentle breathing on the upper spine (4 s loop)
  for (const [name, cd] of Object.entries(clipData)) {
    const a = d.createAnimation(name);
    const acc = (arr, type) => d.createAccessor().setType(type).setArray(arr).setBuffer(buf);
    const t2 = acc(new Float32Array([0, 4]), 'SCALAR'), t3 = acc(new Float32Array([0, 2, 4]), 'SCALAR');
    for (const n of order) {
      if (isEnd(n)) continue;
      const q = cd.q.get(n), breath = /Spine1$|Spine2$/.test(n);
      let out;
      if (breath) { const qb = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.012)); out = new Float32Array([...q.toArray(), ...qb.toArray(), ...q.toArray()]); }
      else out = new Float32Array([...q.toArray(), ...q.toArray()]);
      const smp = d.createAnimationSampler().setInput(breath ? t3 : t2).setOutput(acc(out, 'VEC4')).setInterpolation('LINEAR');
      a.addSampler(smp).addChannel(d.createAnimationChannel().setTargetNode(nodes.get(n)).setTargetPath('rotation').setSampler(smp));
    }
    const h = cd.hips, smp = d.createAnimationSampler().setInput(t2).setOutput(acc(new Float32Array([...h.toArray(), ...h.toArray()]), 'VEC3')).setInterpolation('LINEAR');
    a.addSampler(smp).addChannel(d.createAnimationChannel().setTargetNode(nodes.get(P + 'Hips')).setTargetPath('translation').setSampler(smp));
  }
  r.getAsset().extras = { source: '"car racer driver, T pose" by Chenzoss, https://sketchfab.com/3d-models/car-racer-driver-t-pose-938a6ebaa28e46f380240b43a8c2a008, CC BY 4.0', changes: 'rescaled to 1.80 m, auto-rigged to the Mixamo skeleton (tools/rig_driver.mjs), seated pose clips added, simplified, WebP textures', poseRef: POSE_REF };
  await d.transform(weld());
  if (lod) await d.transform(simplify({ simplifier: MeshoptSimplifier, ratio: 5000 / (idxA.length / 3), error: 0.01, lockBorder: false }));
  await d.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 85, resize: lod ? [512, 512] : [1024, 1024] }), prune(), quantize());
  mkdirSync(OUT, { recursive: true });
  const f = join(OUT, lod ? 'driver_rigged_1.glb' : 'driver_rigged.glb');
  await io.write(f, d);
  const tri = d.getRoot().listMeshes()[0].listPrimitives()[0].getIndices().getCount() / 3;
  console.log(f, 'tris', tri, 'KB', Math.round(statSync(f).size / 1024));
}
if (process.argv.includes('--write')) { await build(0); await build(1); console.log(JSON.stringify(POSE_REF)); }
