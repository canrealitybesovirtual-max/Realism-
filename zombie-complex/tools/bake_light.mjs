// Offline light bake for the replica levels (brief §8): direct light from every fixture with shadows, one diffuse
// bounce (gathered, cosine weighted) and ambient occlusion, for two light sets: normal and blackout (emergency units only).
// Output per level in zombie-complex/bake/: <key>.png (RGBA lightmap atlas: R normal, G blackout, B AO, sqrt encoded),
// <key>.vl (3 bytes per vertex-lit vertex, same encoding) and <key>.json (signature, sizes, door leaf light).
// Usage: node zombie-complex/tools/bake_light.mjs [--rays 24] [--workers 4] [--only l100]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
const DS = 8;                                           // direct buffer per sample: normal, blackout, normal-set direction (3), blackout-set direction (3)
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildComplex, LAY } from '../zc-build.mjs';
import { packLevel, vertexLitList, LMCFG } from '../zc-light.mjs';
import { MeshoptSimplifier } from '../../cqc/vendor/meshopt/meshopt_simplifier.js';
await MeshoptSimplifier.ready;

const HERE = dirname(fileURLToPath(import.meta.url)), OUT = join(HERE, '..', 'bake');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };

// ---------------------------------------------------------------- scene setup (identical in every thread)
function setup(key) {
  const cx = buildComplex(), lv = cx.levels.find(l => l.key === key), pack = packLevel(lv);
  // triangles (all cells, lamp layers excluded from occlusion), with per-triangle refs back to cell / vertex
  const T = [];
  lv.cells.forEach((c, ci) => { const A = c.A; for (let v = 0; v < A.p.length / 3; v += 3) { const m = A.m[v]; if (m === LAY.lamp || m === LAY.emerg) continue; T.push(ci, v); } });
  const PT = propOccluders(lv);                           // props cast baked shadows too (boxes, or the far mesh for open frames)
  for (let k = 0; k < PT.ref.length; k++) T.push(-1 - PT.ref[k], -1);
  const nT = T.length / 2, tri = new Float32Array(nT * 9), tref = new Int32Array(T);
  for (let t = 0; t < nT; t++) { if (T[2 * t] < 0) continue; const A = lv.cells[T[2 * t]].A, v = T[2 * t + 1]; for (let k = 0; k < 9; k++) tri[t * 9 + k] = A.p[v * 3 + k]; }
  tri.set(PT.tri, (nT - PT.ref.length) * 9);
  const bvh = buildBVH(tri, nT); TREF = tref;
  const kids = lv.props.map(() => []); lv.props.forEach((pr, i) => { if (pr.par !== undefined && kids[pr.par]) kids[pr.par].push(i); });
  const propSkip = i => { const st = new Set([i, ...kids[i]]); const pr = lv.props[i]; if (pr.par !== undefined) { st.add(pr.par); for (const j of kids[pr.par]) st.add(j); } return st; };
  // samples: lightmap texels, then vertex-lit vertices (deduped), then door leaf points (2 per door)
  const S = [];                                         // px py pz nx ny nz
  lv.cells.forEach(c => c.A.q.forEach((q, qi) => {
    const r = c.A.qr[qi], u = [q.b[0] - q.a[0], q.b[1] - q.a[1], q.b[2] - q.a[2]], w = [q.d[0] - q.a[0], q.d[1] - q.a[1], q.d[2] - q.a[2]];
    for (let j = 0; j < r[3]; j++) for (let i = 0; i < r[2]; i++) {
      const s = (i + 0.5) / r[2], t = (j + 0.5) / r[3];
      S.push(q.a[0] + u[0] * s + w[0] * t, q.a[1] + u[1] * s + w[1] * t, q.a[2] + u[2] * s + w[2] * t, q.n[0], q.n[1], q.n[2]);
    }
  }));
  const nTex = S.length / 6, vl = vertexLitList(lv), vkey = new Map(), vmap = new Int32Array(vl.length / 2);
  for (let k = 0; k < vl.length; k += 2) {
    const A = lv.cells[vl[k]].A, i = vl[k + 1], p = [A.p[3 * i], A.p[3 * i + 1], A.p[3 * i + 2]], n = [A.n[3 * i], A.n[3 * i + 1], A.n[3 * i + 2]];
    const key2 = p.map(x => Math.round(x * 500)).join(',') + '|' + n.map(x => Math.round(x * 20)).join(',');
    let s = vkey.get(key2); if (s === undefined) { s = S.length / 6; vkey.set(key2, s); S.push(p[0] + n[0] * 0.04, p[1] + n[1] * 0.04, p[2] + n[2] * 0.04, ...n); }
    vmap[k / 2] = s;
  }
  const nVert = S.length / 6 - nTex;
  const doorS = S.length / 6;
  for (const d of lv.doors) {
    const l = d.leaves[0], cx2 = l.hinge[0] + l.e[0] * l.w / 2, cz = l.hinge[1] + l.e[1] * l.w / 2, cy = d.y0 + 1.1;
    for (const sg of [1, -1]) S.push(cx2 + d.n[0] * 0.3 * sg, cy, cz + d.n[1] * 0.3 * sg, d.n[0] * sg, 0, d.n[1] * sg);
  }
  const propS = S.length / 6;                            // baked models (lv.props): one point in front of each, at mid height (pr.ly when set)
  for (const pr of lv.props) { const l = Math.hypot(pr.n[0], pr.n[1]) || 1, nx = pr.n[0] / l, nz = pr.n[1] / l, hi = pr.wall || pr.p[1] - lv.y0 > 0.6, o = pr.wall ? 0.15 : 0.25;   // wall / high things (vents, panels): at their own height (a vent's point was over the ceiling: black)
    S.push(pr.p[0] + nx * o, pr.ly ?? (hi ? pr.p[1] + 0.05 : pr.p[1] + 0.8), pr.p[2] + nz * o, nx, 0, nz); }
  const smp = new Float32Array(S);
  // hit -> which sample holds the direct light at that point (texel of its quad, or the nearest vertex-lit vertex)
  const quadBase = []; { let b = 0; lv.cells.forEach((c, ci) => { quadBase[ci] = []; c.A.q.forEach((q, qi) => { quadBase[ci][qi] = b; const r = c.A.qr[qi]; b += r[2] * r[3]; }); }); }
  const vlIndex = lv.cells.map(() => null); { let k = 0; for (let j = 0; j < vl.length; j += 2) { const ci = vl[j]; (vlIndex[ci] ||= new Map()).set(vl[j + 1], vmap[k++]); } }
  return { propSkip, lv, pack, tri, tref, nT, bvh, smp, nTex, nVert, doorS, propS, vmap, quadBase, vlIndex, nProp: PT.n, nPropT: PT.ref.length };
}

// ---------------------------------------------------------------- props as occluders
// Every placed prop of 0.3 m or more (not lamps, characters, the extinguisher or the vault hatch): open frames (racks,
// shelving, desks, beds, carts, chairs) by their far LOD mesh so light passes between shelves and legs, everything else
// by its bounding box shrunk 6 % (boxes, drums, machines, crates). Same pose as zc-props (turn about y, then the spot).
const PROP_ALB = 0.32;                                   // light a prop throws back onto what is near it (mean albedo)
const OPEN = new Set(['rack', 'mshelf', 'bookshelf', 'desk', 'chair', 'bed', 'bunk', 'toolcart', 'scart', 'handtruck', 'ladder', 'wheelchair', 'welder', 'drillpress', 'stool', 'stool3', 'crutches', 'morgue']);
const SKIPK = new Set(['ext', 'bunkerdoor', 'fluo', 'pipelamp', 'searchlight', 'torch']);
const KITK = { crateA: 'crateA', crateC: 'crateC', crateD: 'crateD', ahu: 'plant', vent: 'vent' }, LKB = { w: 0.9, d: 0.45, h: 1.86 };
let PHM = null;
function phLoad() {
  if (PHM) return PHM;
  const M = join(HERE, '..', 'models');
  PHM = { ph: JSON.parse(readFileSync(join(M, 'ph.json'), 'utf8')).protos, phb: readFileSync(join(M, 'ph.bin')), kit: JSON.parse(readFileSync(join(M, 'kit.json'), 'utf8')).protos, box: {} };
  return PHM;
}
// a photoscanned prop's far mesh (all non-glass parts), simplified to ~260 triangles for the bake (cached per kind)
function simpOf(k, P) {
  const C = PHM.simp || (PHM.simp = {}); if (k in C) return C[k];
  const { phb } = PHM, pos = [], ix = [];
  for (const part of P.parts) {
    if (part.mat.glass) continue;
    const v = new Float32Array(phb.buffer, phb.byteOffset + part.pos, part.nv * 3), b = pos.length / 3;
    const f = part.i16 ? new Uint16Array(phb.buffer, phb.byteOffset + part.far.o, part.far.n) : new Uint32Array(phb.buffer, phb.byteOffset + part.far.o, part.far.n);
    for (let i = 0; i < v.length; i++) pos.push(v[i]); for (let i = 0; i < f.length; i++) ix.push(f[i] + b);
  }
  if (!ix.length) return (C[k] = null);
  const V = new Float32Array(pos); let I = new Uint32Array(ix);
  if (I.length > 780) { try { const [r] = MeshoptSimplifier.simplifySloppy(I, V, 3, null, 780, 0.03); if (r && r.length >= 36) I = r; } catch (e) { /* keep the far mesh */ } }
  return (C[k] = { v: V, ix: I });
}
function propOccluders(lv) {
  const { ph, phb, kit, box } = phLoad(), tri = [], ref = []; let n = 0;
  const f32 = (o, c) => new Float32Array(phb.buffer, phb.byteOffset + o, c);
  const bounds = k => {                                    // model-space box of a prop kind (all non-glass parts)
    if (box[k]) return box[k];
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    const P = ph[k];
    if (P) for (const part of P.parts) { if (part.mat.glass) continue; const v = f32(part.pos, part.nv * 3); for (let i = 0; i < v.length; i += 3) for (let a = 0; a < 3; a++) { if (v[i + a] < mn[a]) mn[a] = v[i + a]; if (v[i + a] > mx[a]) mx[a] = v[i + a]; } }
    else if (k === 'locker') { mn = [-LKB.w / 2, 0, -LKB.d / 2]; mx = [LKB.w / 2, LKB.h, LKB.d / 2]; }
    else if (KITK[k] && kit[KITK[k]]) { mn = kit[KITK[k]].min.slice(); mx = kit[KITK[k]].max.slice(); }
    else return (box[k] = null);
    const c = [0, 1, 2].map(a => (mn[a] + mx[a]) / 2), h = [0, 1, 2].map(a => (mx[a] - mn[a]) / 2 * 0.94);
    return (box[k] = { mn: c.map((x, a) => x - h[a]), mx: c.map((x, a) => x + h[a]) });
  };
  lv.props.forEach((pr, i) => {
    if (pr.npc || SKIPK.has(pr.k)) return;
    const P = ph[pr.k]; if (P && P.parts.some(x => x.mat.emissive)) return;
    const b = bounds(pr.k); if (!b || Math.max(b.mx[0] - b.mn[0], b.mx[1] - b.mn[1], b.mx[2] - b.mn[2]) < 0.3) return;
    const a = Math.atan2(pr.n[0], pr.n[1]) + (pr.rot || 0), c = Math.cos(a), s = Math.sin(a);
    const xf = (x, y, z) => [c * x + s * z + pr.p[0], y + pr.p[1], -s * x + c * z + pr.p[2]];   // = makeRotationY(a), then the spot
    const add = (p0, p1, p2) => { tri.push(...p0, ...p1, ...p2); ref.push(i); };
    const SM = P && !OPEN.has(pr.k) ? simpOf(pr.k, P) : null;
    if (SM) {                                                   // the prop's own shape, simplified (round drums cast round shadows)
      const W = j => xf(SM.v[3 * j], SM.v[3 * j + 1], SM.v[3 * j + 2]);
      for (let t = 0; t < SM.ix.length; t += 3) add(W(SM.ix[t]), W(SM.ix[t + 1]), W(SM.ix[t + 2]));
    } else if (P && OPEN.has(pr.k)) {
      for (const part of P.parts) {
        if (part.mat.glass) continue;
        const v = f32(part.pos, part.nv * 3), ix = part.i16 ? new Uint16Array(phb.buffer, phb.byteOffset + part.far.o, part.far.n) : new Uint32Array(phb.buffer, phb.byteOffset + part.far.o, part.far.n);
        const W = j => xf(v[3 * j], v[3 * j + 1], v[3 * j + 2]);
        for (let t = 0; t < ix.length; t += 3) add(W(ix[t]), W(ix[t + 1]), W(ix[t + 2]));
      }
    } else {
      const C = [];
      for (let z = 0; z < 2; z++) for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) C.push(xf(x ? b.mx[0] : b.mn[0], y ? b.mx[1] : b.mn[1], z ? b.mx[2] : b.mn[2]));
      for (const [q0, q1, q2, q3] of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) { add(C[q0], C[q1], C[q2]); add(C[q0], C[q2], C[q3]); }
    }
    n++;
  });
  return { tri: new Float32Array(tri), ref, n };
}

// ---------------------------------------------------------------- BVH (median split, leaves <= 4 triangles)
function buildBVH(tri, nT) {
  const idx = new Int32Array(nT); for (let i = 0; i < nT; i++) idx[i] = i;
  const cen = new Float32Array(nT * 3);
  for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) cen[t * 3 + k] = (tri[t * 9 + k] + tri[t * 9 + 3 + k] + tri[t * 9 + 6 + k]) / 3;
  const nodes = [];                                      // [minx,miny,minz,maxx,maxy,maxz,left|start,right|-count]
  function rec(s, e) {
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], cmn = [1e9, 1e9, 1e9], cmx = [-1e9, -1e9, -1e9];
    for (let i = s; i < e; i++) { const t = idx[i]; for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) { const x = tri[t * 9 + v * 3 + k]; if (x < mn[k]) mn[k] = x; if (x > mx[k]) mx[k] = x; } for (let k = 0; k < 3; k++) { const c = cen[t * 3 + k]; if (c < cmn[k]) cmn[k] = c; if (c > cmx[k]) cmx[k] = c; } }
    const id = nodes.length; nodes.push([...mn, ...mx, 0, 0]);
    if (e - s <= 4) { nodes[id][6] = s; nodes[id][7] = -(e - s); return id; }
    const ax = cmx[0] - cmn[0] > cmx[1] - cmn[1] ? (cmx[0] - cmn[0] > cmx[2] - cmn[2] ? 0 : 2) : (cmx[1] - cmn[1] > cmx[2] - cmn[2] ? 1 : 2);
    const sub = Array.from(idx.subarray(s, e)).sort((a, b) => cen[a * 3 + ax] - cen[b * 3 + ax]); idx.set(sub, s);
    const m = (s + e) >> 1, l = rec(s, m), r = rec(m, e); nodes[id][6] = l; nodes[id][7] = r; return id;
  }
  rec(0, nT);
  const N = new Float32Array(nodes.length * 6), C = new Int32Array(nodes.length * 2);
  nodes.forEach((n, i) => { for (let k = 0; k < 6; k++) N[i * 6 + k] = n[k]; C[i * 2] = n[6]; C[i * 2 + 1] = n[7]; });
  return { N, C, idx };
}
const stk = new Int32Array(256);
// closest hit within tmax; returns t (or tmax if none); sets HIT.tri, HIT.u, HIT.v
const HIT = { tri: -1, u: 0, v: 0 };
let TREF = null, SKIP = null;                          // SKIP: props whose triangles a ray ignores (a prop's own light sample: itself, its holder, what stands on it)
function trace(B, tri, ox, oy, oz, dx, dy, dz, tmax, any) {
  const N = B.N, C = B.C, idx = B.idx, ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
  let sp = 0, best = tmax; stk[sp++] = 0; HIT.tri = -1;
  while (sp) {
    const n = stk[--sp], o = n * 6;
    let t0 = (N[o] - ox) * ix, t1 = (N[o + 3] - ox) * ix; if (t0 > t1) { const q = t0; t0 = t1; t1 = q; }
    let u0 = (N[o + 1] - oy) * iy, u1 = (N[o + 4] - oy) * iy; if (u0 > u1) { const q = u0; u0 = u1; u1 = q; }
    if (u0 > t0) t0 = u0; if (u1 < t1) t1 = u1;
    let w0 = (N[o + 2] - oz) * iz, w1 = (N[o + 5] - oz) * iz; if (w0 > w1) { const q = w0; w0 = w1; w1 = q; }
    if (w0 > t0) t0 = w0; if (w1 < t1) t1 = w1;
    if (t1 < t0 || t1 < 0 || t0 > best) continue;
    const c1 = C[n * 2 + 1];
    if (c1 < 0) {
      for (let k = C[n * 2], e = k - c1; k < e; k++) {
        const t = idx[k], b = t * 9;
        if (SKIP && TREF[2 * t] < 0 && SKIP.has(-1 - TREF[2 * t])) continue;
        const e1x = tri[b + 3] - tri[b], e1y = tri[b + 4] - tri[b + 1], e1z = tri[b + 5] - tri[b + 2];
        const e2x = tri[b + 6] - tri[b], e2y = tri[b + 7] - tri[b + 1], e2z = tri[b + 8] - tri[b + 2];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-9 && det < 1e-9) continue;
        const inv = 1 / det, sx = ox - tri[b], sy = oy - tri[b + 1], sz = oz - tri[b + 2], u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (tt > 1e-4 && tt < best) { best = tt; HIT.tri = t; HIT.u = u; HIT.v = v; if (any) return best; }
      }
    } else { stk[sp++] = C[n * 2]; stk[sp++] = c1; }
  }
  return best;
}

// ---------------------------------------------------------------- light at a point
function direct(ctx, lights, px, py, pz, nx, ny, nz, out) {
  let en = 0, eb = 0, nx_ = 0, ny_ = 0, nz_ = 0, bx_ = 0, by_ = 0, bz_ = 0;   // + the light's mean direction per set
  const ox = px + nx * 0.01, oy = py + ny * 0.01, oz = pz + nz * 0.01;
  for (const L of lights) {
    const pts = L.t === 'tube' ? [-0.38, 0, 0.38] : [0], wgt = 1 / pts.length;
    for (const a of pts) {
      const lx = L.p[0] + (L.ax ? L.ax[0] * a * L.len : 0), ly = L.p[1], lz = L.p[2] + (L.ax ? L.ax[2] * a * L.len : 0);
      let dx = lx - ox, dy = ly - oy, dz = lz - oz; const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 121) continue;
      const d = Math.sqrt(d2); dx /= d; dy /= d; dz /= d;
      const cs = dx * nx + dy * ny + dz * nz; if (cs <= 0) continue;
      let pat;                                            // emission pattern toward the surface (w = -d)
      if (L.t === 'tube') pat = Math.max(0.12, dy);       // surface fixture: mostly down
      else if (L.t === 'bulb') pat = dy > 0 ? 1 : 0.35;    // caged bulb, shaded above
      else { const c = -(dx * L.d[0] + dy * L.d[1] + dz * L.d[2]); pat = c > 0 ? c * c : 0; }
      const e = L.I * wgt * pat * cs / (d2 + 0.04); if (e < 0.002) continue;
      if (trace(ctx.bvh, ctx.tri, ox, oy, oz, dx, dy, dz, d - 0.02, true) < d - 0.02) continue;
      if (L.e) { eb += e; bx_ += e * dx; by_ += e * dy; bz_ += e * dz; } else { en += e; nx_ += e * dx; ny_ += e * dy; nz_ += e * dz; }
    }
  }
  out[0] = en; out[1] = eb; out[2] = nx_; out[3] = ny_; out[4] = nz_; out[5] = bx_; out[6] = by_; out[7] = bz_;
}
// cosine-weighted hemisphere directions (fixed, rotated per sample)
function hemi(K) { const D = []; const g = Math.PI * (3 - Math.sqrt(5)); for (let i = 0; i < K; i++) { const z = Math.sqrt(1 - (i + 0.5) / K), r = Math.sqrt(1 - z * z), a = i * g; D.push(Math.cos(a) * r, Math.sin(a) * r, z); } return D; }

// direct light stored at the sample that covers a triangle hit (texel of its quad, or a vertex-lit vertex)
function directAtHit(ctx, Dbuf, tHit, u, v, out) {
  if (ctx.tref[tHit * 2] < 0) { const k = ctx.propS + (-1 - ctx.tref[tHit * 2]); out[0] = Dbuf[DS * k] * PROP_ALB; out[1] = Dbuf[DS * k + 1] * PROP_ALB; return; }   // a prop: its own light sample
  const ci = ctx.tref[tHit * 2], v0 = ctx.tref[tHit * 2 + 1], A = ctx.lv.cells[ci].A, q = A.lq[v0];
  if (q >= 0) {
    const s = A.lp[2 * v0] * (1 - u - v) + A.lp[2 * v0 + 2] * u + A.lp[2 * v0 + 4] * v, t = A.lp[2 * v0 + 1] * (1 - u - v) + A.lp[2 * v0 + 3] * u + A.lp[2 * v0 + 5] * v;
    const r = A.qr[q], i = Math.min(r[2] - 1, Math.max(0, Math.floor(s * r[2]))), j = Math.min(r[3] - 1, Math.max(0, Math.floor(t * r[3])));
    const k = ctx.quadBase[ci][q] + j * r[2] + i; out[0] = Dbuf[DS * k]; out[1] = Dbuf[DS * k + 1];
  } else {
    const m = ctx.vlIndex[ci]; let en = 0, eb = 0;
    for (const [vi, w] of [[v0, 1 - u - v], [v0 + 1, u], [v0 + 2, v]]) { const k = m.get(vi); if (k !== undefined) { en += Dbuf[DS * k] * w; eb += Dbuf[DS * k + 1] * w; } }
    out[0] = en; out[1] = eb;
  }
  const c = A.c, al = (c[3 * v0] + c[3 * v0 + 1] + c[3 * v0 + 2]) / 3;
  out[0] *= al; out[1] *= al;
}

// ---------------------------------------------------------------- worker
if (!isMainThread) {
  const { key, phase, from, to, K, Dsab, Rsab } = workerData;
  const ctx = setup(key), lights = ctx.lv.lights, S = ctx.smp, o2 = [0, 0, 0, 0, 0, 0, 0, 0];
  if (phase === 'direct') {
    const D = new Float32Array(Dsab);
    for (let s = from; s < to; s++) { SKIP = s >= ctx.propS ? ctx.propSkip(s - ctx.propS) : null; direct(ctx, lights, S[6 * s], S[6 * s + 1], S[6 * s + 2], S[6 * s + 3], S[6 * s + 4], S[6 * s + 5], o2); for (let c = 0; c < DS; c++) D[DS * s + c] = o2[c]; }
    SKIP = null;
  } else {
    const D = new Float32Array(Dsab), R = new Float32Array(Rsab), H = hemi(K);
    for (let s = from; s < to; s++) {
      SKIP = s >= ctx.propS ? ctx.propSkip(s - ctx.propS) : null;
      const px = S[6 * s], py = S[6 * s + 1], pz = S[6 * s + 2], nx = S[6 * s + 3], ny = S[6 * s + 4], nz = S[6 * s + 5];
      const ref = Math.abs(ny) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      let tx = ref[1] * nz - ref[2] * ny, ty = ref[2] * nx - ref[0] * nz, tz = ref[0] * ny - ref[1] * nx; const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
      const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
      const rot = (s * 0.618034) % 1 * 2 * Math.PI, cr = Math.cos(rot), sr = Math.sin(rot);
      let gn = 0, gb = 0, occ = 0, back = 0;
      const ox = px + nx * 0.01, oy = py + ny * 0.01, oz = pz + nz * 0.01;
      for (let k = 0; k < K; k++) {
        const a = H[3 * k] * cr - H[3 * k + 1] * sr, b = H[3 * k] * sr + H[3 * k + 1] * cr, c = H[3 * k + 2];
        const dx = tx * a + bx * b + nx * c, dy = ty * a + by * b + ny * c, dz = tz * a + bz * b + nz * c;
        const t = trace(ctx.bvh, ctx.tri, ox, oy, oz, dx, dy, dz, 12, false);
        if (HIT.tri < 0) continue;
        { const ci = ctx.tref[HIT.tri * 2], v0 = ctx.tref[HIT.tri * 2 + 1];   // inside solid geometry: hidden texel (props: winding not trusted)
          if (ci >= 0) { const An = ctx.lv.cells[ci].A.n; if (An[3 * v0] * dx + An[3 * v0 + 1] * dy + An[3 * v0 + 2] * dz > 0.05) { back++; continue; } } }
        if (t < 0.6) occ += 1 - t / 0.6;
        directAtHit(ctx, D, HIT.tri, HIT.u, HIT.v, o2); gn += o2[0]; gb += o2[1];
      }
      R[4 * s] = gn / K; R[4 * s + 1] = gb / K; R[4 * s + 2] = 1 - 0.75 * occ / K; R[4 * s + 3] = back > K * 0.25 ? 0 : 1;
    }
  }
  parentPort.postMessage('done');
}

// ---------------------------------------------------------------- main
async function run(key, K, nW) {
  const t0 = Date.now(), ctx = setup(key), nS = ctx.smp.length / 6;
  console.log(`${key}: ${ctx.nT} occluding triangles (${ctx.nPropT} from ${ctx.nProp} props), ${ctx.lv.lights.length} lights, ${ctx.nTex} texels + ${ctx.nVert} vertices + ${ctx.lv.doors.length * 2} door points, atlas ${ctx.pack.W}x${ctx.pack.H}`);
  const Dsab = new SharedArrayBuffer(nS * DS * 4), Rsab = new SharedArrayBuffer(nS * 4 * 4);
  const phase = ph => Promise.all(Array.from({ length: nW }, (_, w) => new Promise((res, rej) => {
    const from = Math.floor(nS * w / nW), to = Math.floor(nS * (w + 1) / nW);
    const wk = new Worker(fileURLToPath(import.meta.url), { workerData: { key, phase: ph, from, to, K, Dsab, Rsab } });
    wk.on('message', res); wk.on('error', rej);
  })));
  await phase('direct'); console.log(`  direct ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await phase('gather'); console.log(`  bounce ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const D = new Float32Array(Dsab), R = new Float32Array(Rsab), BOUNCE = 1.1;
  { // denoise the gathered bounce and AO: box blur (radius 3 texels, then 2) inside each quad's own rectangle
    let base = 0;
    ctx.lv.cells.forEach(c => c.A.q.forEach((q, qi) => {
      const r = c.A.qr[qi], w = r[2], h = r[3];
      const ok = k => R[4 * (base + k) + 3] > 0.5;          // texels inside solid geometry (under a column foot) don't count
      for (const rad of [3, 2]) for (let ch = 0; ch < 3; ch++) {
        const src = new Float32Array(w * h); for (let k = 0; k < w * h; k++) src[k] = R[4 * (base + k) + ch];
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          let sum = 0, n = 0;
          for (let y = Math.max(0, j - rad); y <= Math.min(h - 1, j + rad); y++) for (let x = Math.max(0, i - rad); x <= Math.min(w - 1, i + rad); x++) if (ok(y * w + x)) { sum += src[y * w + x]; n++; }
          if (n) R[4 * (base + j * w + i) + ch] = sum / n;
        }
      }
      base += w * h;
    }));
  }
  const enc = e => Math.max(0, Math.min(255, Math.round(255 * Math.sqrt(Math.max(0, e) / LMCFG.emax))));
  const val = s => [D[DS * s] + R[4 * s] * BOUNCE, D[DS * s + 1] + R[4 * s + 1] * BOUNCE, R[4 * s + 2]];   // the gather already sees occluders: AO only damps the torch
  // atlas
  const { W, H } = ctx.pack, img = new Uint8Array(W * H * 4), have = new Uint8Array(W * H), dimg = new Uint8Array(W * H * 4);
  // direction atlas (<key>_d.png): per light set, where the direct light comes from, in the face's two in-plane world
  // axes (|nx| largest: z, y; |ny|: x, z; |nz|: x, y), times how directional it is (|mean direction|); 128 = straight on
  const dirEnc = (s, set, nx, ny, nz, out, o) => {
    const e = D[DS * s + set], tot = D[DS * s] + D[DS * s + 1] + (R[4 * s] + R[4 * s + 1]) * BOUNCE;
    let x = D[DS * s + 2 + 3 * set], y = D[DS * s + 3 + 3 * set], z = D[DS * s + 4 + 3 * set];
    const k = e > 1e-6 ? 1 / e : 0; x *= k; y *= k; z *= k;            // mean direction (length = how directional)
    const share = tot > 1e-6 ? Math.min(1, D[DS * s + set] / Math.max(1e-6, set ? D[DS * s + 1] + R[4 * s + 1] * BOUNCE : D[DS * s] + R[4 * s] * BOUNCE)) : 0;   // direct share of this set's light
    x *= share; y *= share; z *= share;
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), [u, v] = ax >= ay && ax >= az ? [z, y] : ay >= az ? [x, z] : [x, y];
    out[o] = Math.max(0, Math.min(255, Math.round(128 + 127 * u))); out[o + 1] = Math.max(0, Math.min(255, Math.round(128 + 127 * v)));
  };
  let s = 0;
  ctx.lv.cells.forEach(c => c.A.q.forEach((q, qi) => {
    const r = c.A.qr[qi];
    for (let j = 0; j < r[3]; j++) for (let i = 0; i < r[2]; i++, s++) {
      const [n, b, ao] = val(s), p = (r[1] + j) * W + r[0] + i;
      img[4 * p] = enc(n); img[4 * p + 1] = enc(b); img[4 * p + 2] = Math.round(ao * 255); img[4 * p + 3] = 255; have[p] = 1;
      const S6 = ctx.smp; dirEnc(s, 0, S6[6 * s + 3], S6[6 * s + 4], S6[6 * s + 5], dimg, 4 * p); dirEnc(s, 1, S6[6 * s + 3], S6[6 * s + 4], S6[6 * s + 5], dimg, 4 * p + 2);
    }
  }));
  for (let pass = 0; pass < 2; pass++) {                  // dilate into the 1-texel borders
    const add = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x; if (have[p]) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const q = Y * W + X;
        if (have[q]) { add.push(p, q); break; }
      }
    }
    for (let k = 0; k < add.length; k += 2) { const p = add[k], q = add[k + 1]; for (let c = 0; c < 4; c++) { img[4 * p + c] = img[4 * q + c]; dimg[4 * p + c] = dimg[4 * q + c]; } have[p] = 1; }
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, key + '.png'), png(W, H, img)); writeFileSync(join(OUT, key + '_d.png'), png(W, H, dimg));
  const vl = new Uint8Array(ctx.vmap.length * 3);
  ctx.vmap.forEach((smp, k) => { const [n, b, ao] = val(smp); vl[3 * k] = enc(n); vl[3 * k + 1] = enc(b); vl[3 * k + 2] = Math.round(ao * 255); });
  writeFileSync(join(OUT, key + '.vl'), vl);
  const doors = ctx.lv.doors.map((d, i) => { const a = val(ctx.doorS + 2 * i), b = val(ctx.doorS + 2 * i + 1); return [+((a[0] + b[0]) / 2).toFixed(3), +((a[1] + b[1]) / 2).toFixed(3)]; });
  const props = ctx.lv.props.map((pr, i) => { const a = val(ctx.propS + i); return [+a[0].toFixed(3), +a[1].toFixed(3)]; });
  writeFileSync(join(OUT, key + '.json'), JSON.stringify({ key, sig: ctx.pack.sig, nvl: ctx.vmap.length, W, H, emax: LMCFG.emax, rays: K, doors, props }));
  console.log(`  ${key} done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
function png(W, H, rgba) {
  const raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y++) { raw[y * (W * 4 + 1)] = 0; Buffer.from(rgba.buffer, y * W * 4, W * 4).copy(raw, y * (W * 4 + 1) + 1); }
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = b => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 6; ih[10] = 0; ih[11] = 0; ih[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
if (isMainThread) {
  const K = +arg('rays', 24), nW = +arg('workers', 4), only = arg('only', '');
  const cx = buildComplex();
  for (const lv of cx.levels) if (lv.rep && (!only || only === lv.key)) await run(lv.key, K, nW);
}
