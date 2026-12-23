// The crew's overalls as sewn cloth. The character model's texture is a photo projected on the whole body at 2 to 3 mm
// per pixel, with its light baked in and garbled lettering: from the driver's own eyes, half a metre away, his sleeves
// were painted plastic tubes. The body keeps its shape; what covers it is made here:
//
//   const cloth = await loadCloth();
//   tailor(skinnedMesh, bones);           // once at load, after the limb stretch and the twist bones
//   wearSuit(shader, cloth);              // inside the material's onBeforeCompile
//
// - every vertex below the collar gets a place on the cloth, round its limb and along it (aSuit.xy), into one sheet of
//   folds, seams and knit (assets/characters/suit_cloth.webp, tools/build_suit.py): slope of the cloth + light in it;
// - the panels are distances in metres, not pixels (aSuit.z: how far inside a navy panel), so their piping stays a
//   crisp line at any range; aSuit.w: metres from the cloth's end (hem, collar), beyond it the model's own texture;
// - the sleeves from the upper arm down are new: a tube that follows the model's arm, gathers above a knitted cuff and
//   closes round the glove. The model's sleeve ended in a blunt wide opening, its mitten hidden by a zero scale.
import * as THREE from 'three';
import { GLOW, GLOW_GLSL, glowOn, matteIBL } from './hands.js';

const url = new URL('../../assets/characters/suit_cloth.webp', import.meta.url).href;
let sheet = null;
export const loadCloth = () => (sheet ||= new THREE.TextureLoader().loadAsync(url).then(t => { t.wrapS = THREE.RepeatWrapping; t.flipY = false; t.anisotropy = 4; return t; }));
// the sheet's bands: [top, height] of the image (tools/build_suit.py BANDS)
const BAND = { arm: [0, 0.5], leg: [0.5, 0.3125], body: [0.8125, 0.1875] }, INSET = 0.004;   // INSET: keeps the coarser mips of one band out of the next
const vOf = (band, t) => BAND[band][0] + INSET + THREE.MathUtils.clamp(t, 0, 1) * (BAND[band][1] - 2 * INSET);
const STRIPE = { arm: 0.017, leg: 0.026, body: 0.05 };   // m: half width of the navy panel down the arm / leg / side
const STRIPE_AT = 0.6;       // rad from the back of the arm toward the thumb: where the sleeve's stripe runs
const HEM = 0.075, COLLAR = 1.465, ARMPIT = 1.16;   // m: trouser end above the ankle joint; heights in the bind pose (the side panels stop at the armpit)
// the sleeve, m from the wrist joint back toward the elbow: end of the knitted cuff (over the glove's own cuff), start of it
const CUFF = { end: 0.0185, start: 0.066, across: 0.0318, thick: 0.0240, knit: 0.915 };   // across the palm / its thickness: half widths over the glove; knit: the sheet's cuff line
const SLEEVE_FROM = 0.36;    // of the upper arm: above it the model's own sleeve stays

const smooth = THREE.MathUtils.smoothstep, TAU = Math.PI * 2;
const near = (x, w) => Math.exp(-(x * x) / (w * w));

export function tailor(mesh, B) {
  const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, idx = g.index;
  const bones = mesh.skeleton.bones, at = b => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(mesh.skeleton.boneInverses[bones.indexOf(b)]).invert());
  // ---- the parts of the body and the cloth's coordinates on each
  const parts = [{ kind: 'head' }, { kind: 'body', c: at(B.spine) }], partOf = bones.map(() => 1);
  const take = (b, i) => b?.traverse(o => { const k = bones.indexOf(o); if (k >= 0) partOf[k] = i; });
  take(B.head, 0);
  for (const [S, side] of [['Left', 1], ['Right', -1]]) {
    const a = at(B[S].arm), e = at(B[S].fore), w = at(B[S].hand), h = at(B[S].up), k = at(B[S].leg), f = at(B[S].foot);
    take(B[S].arm, parts.push({ kind: 'arm', S, side, a, e, w, upper: side * (e.x - a.x), len: side * (w.x - a.x) }) - 1);
    take(B[S].up, parts.push({ kind: 'leg', side, h, k, f, len: h.y - f.y }) - 1);
  }
  const p = new THREE.Vector3(), _c = new THREE.Vector3(), out = { u: 0, v: 0, panel: 0, end: 0 };
  const arcFrom = a => a - TAU * Math.round(a / TAU);
  const place = (P, q) => {   // -> out
    if (P.kind === 'arm') {
      const s = P.side * (q.x - P.a.x), c = P.axis ? P.axis(s) : { y: q.y, z: q.z, r: 1 }, ang = arcFrom(Math.atan2(q.z - c.z, q.y - c.y) - STRIPE_AT);
      out.u = ang / TAU + 0.5; out.v = vOf('arm', CUFF.knit * s / (P.len - CUFF.start)); out.panel = Math.min(STRIPE.arm - Math.abs(ang) * c.r, s - 0.05); out.end = 1;
    } else if (P.kind === 'leg') {
      const s = P.h.y - q.y, t = P.h.y - P.k.y, c = s < t ? _c.lerpVectors(P.h, P.k, s / t) : _c.lerpVectors(P.k, P.f, Math.min(1, (s - t) / (P.len - t)));
      const dx = P.side * (q.x - c.x), dz = q.z - c.z, ang = Math.atan2(dz, dx);
      out.u = ang / TAU + 0.5; out.v = vOf('leg', s / (P.len - HEM)); out.panel = STRIPE.leg - Math.abs(ang) * Math.hypot(dx, dz); out.end = P.len - HEM - s;
    } else if (P.kind === 'body') {
      const dz = q.z - P.c.z, ang = Math.atan2(q.x, dz);
      out.u = ang / TAU + 0.5; out.v = vOf('body', (q.y - 0.8) / (COLLAR - 0.8)); out.panel = Math.min(STRIPE.body - Math.abs(Math.abs(ang) - Math.PI / 2) * 0.15, ARMPIT - q.y); out.end = COLLAR - q.y;
    } else { out.u = out.v = 0; out.panel = -1; out.end = -1; }
    return out;
  };
  // the part a vertex belongs to: the one with the most of its weight; a triangle goes with the most of its corners
  const vert = new Uint8Array(pos.count), sum = new Float32Array(parts.length);
  for (let i = 0; i < pos.count; i++) {
    sum.fill(0); for (let j = 0; j < 4; j++) sum[partOf[si.getComponent(i, j)]] += sw.getComponent(i, j);
    let b = 0; for (let k = 1; k < sum.length; k++) if (sum[k] > sum[b]) b = k; vert[i] = b;
  }
  // the axis of each sleeve, measured on the model's own: centre and half widths every 3 cm, eased along the arm
  for (const P of parts) {
    if (P.kind !== 'arm') continue;
    const step = 0.03, n = Math.ceil(P.len / step) + 1, lo = Array.from({ length: n }, () => [9, 9]), hi = Array.from({ length: n }, () => [-9, -9]);
    for (let i = 0; i < pos.count; i++) if (parts[vert[i]] === P) {
      const k = Math.round(P.side * (pos.getX(i) - P.a.x) / step); if (k < 0 || k >= n) continue;
      const q = [pos.getY(i), pos.getZ(i)]; for (let d = 0; d < 2; d++) { lo[k][d] = Math.min(lo[k][d], q[d]); hi[k][d] = Math.max(hi[k][d], q[d]); }
    }
    for (let k = n - 1; k >= 0; k--) if (hi[k][0] < lo[k][0]) { lo[k] = lo[k + 1] || lo[k - 1]; hi[k] = hi[k + 1] || hi[k - 1]; }
    const prof = lo.map((l, k) => [(l[0] + hi[k][0]) / 2, (l[1] + hi[k][1]) / 2, (hi[k][0] - l[0]) / 2, (hi[k][1] - l[1]) / 2]);
    const soft = prof.map((_, k) => [0, 1, 2, 3].map(d => (prof[Math.max(0, k - 1)][d] + 2 * prof[k][d] + prof[Math.min(n - 1, k + 1)][d]) / 4));
    P.axis = s => { const x = THREE.MathUtils.clamp(s / step, 0, n - 1.001), k = Math.floor(x), f = x - k, m = d => soft[k][d] + (soft[k + 1][d] - soft[k][d]) * f; const ry = m(2), rz = m(3); return { y: m(0), z: m(1), ry, rz, r: (ry + rz) / 2 }; };
  }
  // ---- the model's own triangles, their corners doubled where the cloth is cut (between parts, along the back seam)
  const D = { pos: [], nor: [], uv: [], si: [], sw: [], suit: [], idx: [] }, made = new Map();
  const from = (i, part, turn) => {
    const key = (i * 8 + part) * 2 + turn; let j = made.get(key); if (j !== undefined) return j;
    const P = parts[part]; p.fromBufferAttribute(pos, i); place(P, p);
    j = D.pos.length / 3; made.set(key, j);
    if (P.kind === 'arm') {   // tucked in under the new sleeve, which starts there
      const s = P.side * (p.x - P.a.x), c = P.axis(s), k = 1 - 0.16 * smooth(s, SLEEVE_FROM * P.upper - 0.012, SLEEVE_FROM * P.upper + 0.004); p.y = c.y + (p.y - c.y) * k; p.z = c.z + (p.z - c.z) * k;
    }
    D.pos.push(p.x, p.y, p.z); D.nor.push(nor.getX(i), nor.getY(i), nor.getZ(i)); D.uv.push(uv.getX(i), uv.getY(i)); D.suit.push(out.u + turn, out.v, out.panel, out.end);
    for (let k = 0; k < 4; k++) { D.si.push(si.getComponent(i, k)); D.sw.push(sw.getComponent(i, k)); }
    return j;
  };
  for (let t = 0; t < idx.count; t += 3) {
    const v = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)], q = v.map(i => vert[i]), part = q[1] === q[2] ? q[1] : q[0], P = parts[part];
    if (P.kind === 'arm' && v.reduce((s, i) => s + P.side * (pos.getX(i) - P.a.x), 0) / 3 > SLEEVE_FROM * P.upper + 0.01) continue;
    const u = v.map(i => place(P, p.fromBufferAttribute(pos, i)).u), wrap = Math.max(...u) - Math.min(...u) > 0.5;
    D.idx.push(...v.map((i, k) => from(i, part, wrap && u[k] < 0.5 ? 1 : 0)));
  }
  // ---- the sleeves
  for (const P of parts) if (P.kind === 'arm') sleeve(P, B[P.S], bones, D);
  const G = new THREE.BufferGeometry(), f = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
  G.setAttribute('position', f(D.pos, 3)); G.setAttribute('normal', f(D.nor, 3)); G.setAttribute('uv', f(D.uv, 2)); G.setAttribute('aSuit', f(D.suit, 4));
  G.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(D.si), 4)); G.setAttribute('skinWeight', f(D.sw, 4)); G.setIndex(D.idx);
  G.computeBoundingSphere(); g.dispose(); mesh.geometry = G;
}

const SEG = 22;
function sleeve(P, b, bones, D) {
  const bi = [b.arm, b.fore, b.twist[0], b.twist[1], b.hand].map(x => bones.indexOf(x)), fore = P.len - P.upper;
  // rings: closer together where the cloth folds
  const S = [], add = (a, z, n) => { for (let i = 0; i < n; i++) S.push(a + (z - a) * i / n); }, s0 = SLEEVE_FROM * P.upper - 0.02, eb = P.upper, cu = P.len - CUFF.start;
  add(s0, eb - 0.06, 7); add(eb - 0.06, eb + 0.07, 12); add(eb + 0.07, cu - 0.05, 8); add(cu - 0.05, cu, 6); add(cu + 0.0015, P.len - CUFF.end - 0.004, 4); S.push(P.len - CUFF.end - 0.002, P.len - CUFF.end);
  const n = S.length, w = SEG + 1, X = [], base = D.pos.length / 3, phase = P.side * 1.7;
  const wristY = P.w.y, wristZ = P.w.z;
  for (let i = 0; i < n; i++) {
    const s = S[i], c = P.axis(s), t = (s - eb) / fore, inCuff = s > cu, last = i === n - 1;
    // the sleeve narrows from the model's width at the elbow to the cuff; the cloth hangs a little over the cuff's seam
    const k = smooth(t, 0.1, 0.78), hang = 0.0085 * (1 - smooth(s, cu - 0.004, cu + 0.001)), kc = smooth(s, eb + 0.05, cu - 0.02);
    const cy = c.y + (wristY - c.y) * kc, cz = c.z + (wristZ - c.z) * kc;
    const shut = last ? 0.0065 : i === n - 2 ? 0.0012 : 0;
    const ry = c.ry * 1.03 * (1 - k) + (CUFF.thick + hang - shut) * k, rz = c.rz * 1.03 * (1 - k) + (CUFF.across + hang - shut) * k;
    for (let j = 0; j <= SEG; j++) {
      const a = STRIPE_AT + (j / SEG - 0.5) * TAU, inner = 0.5 + 0.5 * Math.sin(a);   // inner: the crook of the elbow (toward +z in the bind pose)
      // folds big enough to see in stereo: squeezed at the elbow, gathered above the cuff, slanted between; the sheet has the finer ones
      const d = inCuff ? 0 : smooth(s, s0, s0 + 0.04) * (0.0042 * near(s - eb, 0.055) * (0.35 + 0.65 * inner) * Math.sin(TAU * (s - eb) / 0.036 + 1.3 * Math.sin(a + phase))
        + 0.0026 * near(s - cu + 0.024, 0.022) * Math.sin(TAU * (s - cu) / 0.021 + 1.1 * Math.sin(2 * a + phase) + 0.6 * Math.sin(a - phase))
        + 0.0021 * Math.sin(TAU * s / 0.12 + 2 * a + phase) * (1 - smooth(s, cu - 0.03, cu - 0.01)));
      X.push([P.a.x + P.side * s, cy + Math.cos(a) * (ry + d), cz + Math.sin(a) * (rz + d)]);
      const tr = P.len - s, hand = smooth(s, P.len - 0.105, P.len - 0.036), v = inCuff || last ? CUFF.knit + (1 - CUFF.knit) * (s - cu) / (CUFF.start - CUFF.end) : CUFF.knit * s / cu;
      // panel: the stripe, or the knit (all navy); its piping runs into the cuff's seam
      D.suit.push(j / SEG, vOf('arm', v), inCuff ? 0.02 : STRIPE.arm - Math.abs(a - STRIPE_AT) * (ry + rz) / 2, 1);
      // weights: arm -> forearm over the elbow, along the twist bones (as addTwistBones), then the wrist takes the cuff
      const el = smooth(s, eb - 0.045, eb + 0.045), tt = THREE.MathUtils.clamp(t, 0, 1), f = tt < 0.5 ? tt * 2 : (tt - 0.5) * 2, W = [1 - el, 0, 0, 0, 0];
      W[tt < 0.5 ? 1 : 2] = el * (1 - f) * (1 - hand); W[tt < 0.5 ? 2 : 3] = el * f * (1 - hand); W[4] = el * hand;
      const pick = [0, 1, 2, 3, 4].sort((x, y) => W[y] - W[x]).slice(0, 4), sum = pick.reduce((q, x) => q + W[x], 0);
      for (const x of pick) { D.si.push(bi[x]); D.sw.push(W[x] / sum); }
      D.uv.push(0, 0);
    }
  }
  for (const x of X) D.pos.push(...x);
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), V = (i, j) => X[i * w + (j + SEG) % SEG];
  for (let i = 0; i < n; i++) for (let j = 0; j <= SEG; j++) {
    const r0 = V(i, j - 1), r1 = V(i, j + 1), s1 = V(Math.min(n - 1, i + 1), j), s2 = V(Math.max(0, i - 1), j);
    e1.set(r1[0] - r0[0], r1[1] - r0[1], r1[2] - r0[2]); e2.set(s1[0] - s2[0], s1[1] - s2[1], s1[2] - s2[2]); e1.cross(e2).multiplyScalar(P.side).normalize(); D.nor.push(e1.x, e1.y, e1.z);
    if (i < n - 1 && j < SEG) { const a = base + i * w + j, c = a + w; if (P.side > 0) D.idx.push(a, a + 1, c, a + 1, c + 1, c); else D.idx.push(a, c, a + 1, a + 1, c, c + 1); }
  }
}

// The cloth in the material: one texture read a pixel, as before (the sheet on the overalls, the model's texture on
// helmet, neck and shoes). Colours are linear.
export function wearSuit(sh, cloth) {
  Object.assign(sh.uniforms, GLOW, { uCloth: { value: cloth } });
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSuit; varying vec4 vSuit;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSuit = aSuit;');
  sh.fragmentShader = matteIBL(sh.fragmentShader).replace('#include <common>', `#include <common>\nuniform sampler2D uCloth; uniform mat4 uGlowInv; varying vec4 vSuit; vec2 suitSlope = vec2(0.);\n${GLOW_GLSL}`)
    .replace('#include <map_fragment>', `if (vSuit.w > 0.) {
        vec3 t = texture2D(uCloth, vSuit.xy).xyz; suitSlope = (t.xy - .5) * 3.;   // (1.8 is the sheet's own scale: the cabin's light is soft, the folds need the help)
        float px = fwidth(vSuit.z) + 1e-5, pipe = 1. - smoothstep(.0016, .0016 + px, abs(vSuit.z));
        vec3 c = mix(vec3(.0145, .049, .155), vec3(.0085, .012, .027), smoothstep(-px, px, vSuit.z));   // blue, navy panels, white piping
        diffuseColor.rgb = mix(c, vec3(.50, .51, .53), pipe) * t.z * (.55 + .875 * t.z) * (1. - .7 * (1. - smoothstep(.001, .004, vSuit.w)));   // the hem's fold is dark
      } else {
        #include <map_fragment>
      }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (vSuit.w > 0.) roughnessFactor = .9;')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (vSuit.w > 0.) {   // tilt the normal down the cloth's slope; its directions round and along the limb from the pixel's neighbours
        vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), a = cross(q1, normal), b = cross(normal, q0); vec2 s0 = dFdx(vSuit.xy), s1 = dFdy(vSuit.xy);
        vec3 T = a * s0.x + b * s1.x, V = a * s0.y + b * s1.y;
        normal = normalize(normal - faceDirection * (T * suitSlope.x * inversesqrt(dot(T, T) + 1e-20) + V * suitSlope.y * inversesqrt(dot(V, V) + 1e-20)));
      }`)
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${glowOn('(diffuseColor.rgb + .012)')}`);   // + .012: the cloth's fuzz, all that is left of navy in the dark
}
