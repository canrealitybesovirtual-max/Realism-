// The gravel tyre of the player's car. The GLB's tyre is a decimated scan of one (dented tread, broken normals, no
// sidewall), so it is built here instead, in the wheel's own frame (x along the axle, + = outside; metres): a turned
// carcass (bead, rim protector, sidewall, groove floor) and separate tread blocks standing 9 mm on it, about the
// same triangles as the GLB's (4.1 k). Real blocks give the outline, the shaded walls and the dark gaps for
// free; the shader only adds what is too fine for triangles: the lettering moulded on the sidewall, scuffs, and dirt.
//   attribute aTyre (bytes 0..1): x how deep in the tread (0 the running face, 1 the groove floor), y a random value
//   per block, z 1 on the sidewall, w unused.
import * as THREE from 'three';

const PITCHES = 45, SEG = 42, DEPTH = 0.0095;
export function tyreGeometry(R, W) {
  const H = W / 2, P = [], N = [], A = [], I = [];
  let s = 0x1977; const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const vert = (x, r, a, nx, nr, na, g, id, side) => {   // position and normal in cylinder coordinates (across, out, along)
    const c = Math.cos(a), t = Math.sin(a), l = Math.hypot(nx, nr, na) || 1;
    P.push(x, r * c, r * t); N.push(nx / l, (nr * c - na * t) / l, (nr * t + na * c) / l); A.push(g * 255, id * 255, side * 255, 0); return P.length / 3 - 1;
  };
  const crown = x => R - 0.0045 * (x / H) ** 2;
  // ---- carcass: outside bead -> sidewall -> groove floor -> inside bead, [x, r]
  // (the bead starts under the rim's lip: a slit between the two flickers light and dark at a distance)
  const half = [[0.86, 0.2275], [0.955, 0.2475], [0.972, 0.2535], [1.0, 0.268], [1.004, 0.283], [0.985, 0.296], [0.93, 0.3045 - 0.0006]].map(([x, r]) => [x * H, r]);
  const floor = [0.62, 0].map(k => [k * H, crown(k * H) - DEPTH]);
  const sec = [...half, ...floor, floor[0], ...half.slice().reverse()].map(([x, r], i, a) => [i >= half.length + 2 ? -x : x, r]);
  const nrm = sec.map((p, i) => { const a = sec[Math.max(0, i - 1)], b = sec[Math.min(sec.length - 1, i + 1)]; return [-(b[1] - a[1]) * -1, (b[0] - a[0]) * -1]; });   // outward: the section runs from +x over the top to -x
  const n = sec.length;
  for (let i = 0; i <= SEG; i++) for (let k = 0; k < n; k++) { const [x, r] = sec[k], side = r < 0.3 ? 1 : 0; vert(x, r, i / SEG * Math.PI * 2, nrm[k][0], nrm[k][1], 0, 1 - side, 0.5, side); }
  for (let i = 0; i < SEG; i++) for (let k = 0; k < n - 1; k++) { const a = i * n + k, b = a + n; I.push(a, a + 1, b, b, a + 1, b + 1); }
  // ---- tread: pitches of three lengths in no regular order (as moulds are cut, against the hum), rows out of step
  const len = Array.from({ length: PITCHES }, () => [0.9, 1, 1.12][Math.floor(rnd() * 3)]), sum = len.reduce((a, b) => a + b, 0);
  const at = [0]; for (const l of len) at.push(at[at.length - 1] + l / sum * Math.PI * 2);
  const angle = u => { const k = Math.floor(u), f = u - k, i = ((k % PITCHES) + PITCHES) % PITCHES; return at[i] + (at[i + 1] - at[i]) * f + (k - i) / PITCHES * Math.PI * 2; };
  // one block: x0..x1 across, u0..u1 along (in pitches), sheared by `sk`; shoulder blocks (out = +-1) turn down over the edge
  const quad = (a, b, c, d) => I.push(a, b, c, a, c, d);
  const block = (x0, x1, u0, u1, sk, out) => {
    const id = rnd(), taper = 0.0012, a = (u, x) => angle(u + sk * (x - x0) / (x1 - x0)), lo = x => crown(x) - DEPTH - 0.001;
    const C = [[x0, u0], [x1, u0], [x1, u1], [x0, u1]].map(([x, u], i) => { const t = a(u, x), du = i < 2 ? -1 : 1, dx = i === 0 || i === 3 ? -1 : 1; return { x, xb: x + dx * taper, t, tb: t + du * taper / R, r: crown(x) - rnd() * 0.0007 }; });
    const flip = x1 < x0; if (flip) C.reverse();
    const tops = C.map(c => vert(c.x, c.r, c.t, c.x * 0.25, 1, 0, 0, id, 0)); quad(tops[0], tops[3], tops[2], tops[1]);
    for (let k = 0; k < 4; k++) {   // the walls, flat shaded
      const p = C[k], q = C[(k + 1) % 4], across = Math.abs(p.x - q.x) > Math.abs(p.t - q.t) * R;
      const nx = across ? 0 : Math.sign(p.x + q.x - x0 - x1), na = across ? Math.sign(p.t + q.t - C[0].t - C[2].t) : 0;
      if (nx && nx === out) continue;   // the shoulder face below replaces it
      const w = [vert(p.x, p.r, p.t, nx, 0.15, na, 0.1, id, 0), vert(q.x, q.r, q.t, nx, 0.15, na, 0.1, id, 0), vert(q.xb, lo(q.x), q.tb, nx, 0.15, na, 1, id, 0), vert(p.xb, lo(p.x), p.tb, nx, 0.15, na, 1, id, 0)];
      quad(...w);
    }
    if (out) {   // down the shoulder to the sidewall, its two flanks closed
      const e = C.filter(c => Math.sign(c.x) === out && Math.abs(c.x) === Math.max(...C.map(d => Math.abs(d.x)))).sort((p, q) => p.t - q.t), X = out * H * 1.008, r2 = 0.2925 - 0.004 * rnd();
      const f = [vert(e[0].x, e[0].r, e[0].t, out, 0.55, 0, 0.05, id, 0), vert(e[1].x, e[1].r, e[1].t, out, 0.55, 0, 0.05, id, 0), vert(X, r2, e[1].t - 0.004, out, 0.1, 0, 0.35, id, 0.4), vert(X, r2, e[0].t + 0.004, out, 0.1, 0, 0.35, id, 0.4)];
      if (out > 0) quad(f[0], f[1], f[2], f[3]); else quad(f[3], f[2], f[1], f[0]);
      for (const [c, sg] of [[e[0], -1], [e[1], 1]]) { const t = [vert(c.x, c.r, c.t, 0, 0.1, sg, 0.2, id, 0), vert(X, r2, c.t - sg * 0.004, 0, 0.1, sg, 0.6, id, 0), vert(c.x * 0.93, 0.303, c.t, 0, 0.1, sg, 1, id, 0)]; if (sg * out > 0) I.push(t[0], t[2], t[1]); else I.push(t[0], t[1], t[2]); }
    }
  };
  const row = (x0, x1, off, gap, sk, out = 0) => { for (let k = 0; k < PITCHES; k++) { const g = gap * (0.6 + rnd() * 0.75), j = (rnd() - 0.5) * 0.1; block(x0 * H, x1 * H, k + off + g / 2 + j, k + 1 + off - g / 2 + j, sk, out); } };
  // the blocks slant back from the centre on both sides (a V), as gravel tyres are cut; the shoulder ones stand straighter
  row(0.03, 0.36, 0, 0.24, 0.36); row(-0.36, -0.03, 0.5, 0.24, -0.36);
  row(0.425, 0.70, 0.62, 0.26, 0.34); row(-0.70, -0.425, 0.12, 0.26, -0.34);
  row(0.785, 0.965, 0.3, 0.32, 0.1, 1); row(-0.965, -0.785, 0.8, 0.32, -0.1, -1);
  // the winding follows the normals (front faces outward)
  const p = i => new THREE.Vector3().fromArray(P, i * 3), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nv = new THREE.Vector3();
  for (let t = 0; t < I.length; t += 3) { const a = p(I[t]); e1.copy(p(I[t + 1])).sub(a); e2.copy(p(I[t + 2])).sub(a); e1.cross(e2); nv.set(0, 0, 0); for (let k = 0; k < 3; k++) nv.add(e2.fromArray(N, I[t + k] * 3)); if (e1.dot(nv) < 0) { const x = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = x; } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(N, v => Math.round(v * 127)), 3, true));
  g.setAttribute('aTyre', new THREE.BufferAttribute(Uint8Array.from(A, v => Math.round(v)), 4, true)); g.setIndex(I); g.computeBoundingSphere();
  return g;
}

// what is moulded on the outer sidewall (a made-up maker), half the way round: red = height of the letters
const LET = { r0: 0.2535, r1: 0.2905, w: 1024, h: 48 };
function lettering() {
  const c = document.createElement('canvas'); c.width = LET.w; c.height = LET.h; const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, LET.w, LET.h); x.fillStyle = '#fff'; x.textBaseline = 'middle';
  x.font = 'italic 900 38px Arial, Helvetica, sans-serif'; x.fillText('FJELLGRIP', 30, 26); x.font = '700 26px Arial, Helvetica, sans-serif'; x.fillText('RX7 GRAVEL', 300, 26);
  x.font = '600 15px Arial, Helvetica, sans-serif'; x.fillText('215/60 R15  94T', 520, 15); x.fillText('FOR COMPETITION USE ONLY', 520, 35); x.fillText('TUBELESS  RADIAL', 770, 15); x.fillText('ROTATION  \u25b6\u25b6', 770, 35);
  for (let i = 0; i < 9; i++) x.fillRect(930 + i * 9, 12, 4, 26);
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

// on top of carModel.js addDirt (wheel parts: vTy, vTyN in the wheel's frame; tyG, tyS, tyF steer the dirt there)
export function tyreLook(mat) {
  const prev = mat.onBeforeCompile, uL = { value: lettering() };
  mat.side = THREE.FrontSide;
  mat.onBeforeCompile = (sh, r) => {
    prev(sh, r); sh.uniforms.uTyL = uL;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aTyre; varying vec3 vTyA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTyA = aTyre.xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uTyL; varying vec3 vTyA; float tyH, tyAO;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        { float rr = length(vTy.yz), a = atan(vTy.z, vTy.y), wall = vTyA.z * smoothstep(0., .02, vTy.x);
          // (gradients of the angle taken from its sine / cosine: no seam where atan wraps)
          vec2 d = vTy.yz / max(dot(vTy.yz, vTy.yz), 1e-6); float ax = d.x * dFdx(vTy.z) - d.y * dFdx(vTy.y), ay = d.x * dFdy(vTy.z) - d.y * dFdy(vTy.y);
          const float KU = .3183099, KV = ${(1 / (LET.r1 - LET.r0)).toFixed(4)};
          vec2 uv = vec2(-a * KU, (rr - ${LET.r0.toFixed(4)}) * KV);
          vec2 gx = vec2(-ax * KU, dFdx(rr) * KV), gy = vec2(-ay * KU, dFdy(rr) * KV);
          float let0 = step(0., uv.y) * step(uv.y, 1.) * wall > .5 ? textureGrad(uTyL, uv, gx, gy).r : 0.;
          float rib = (.5 + .5 * cos((rr - .247) * 2094.)) * step(.2415, rr) * step(rr, .2515) * wall * (1. - smoothstep(.0008, .0018, fwidth(rr)));   // fine rings above the bead
          tyG = vTyA.x; tyS = max(vTyA.z * smoothstep(.262, .292, rr), .5 * step(.02, vTyA.z) * step(vTyA.z, .98)); tyF = 1. - vTyA.z;
          tyH = let0 * .0009 + rib * .0005;
          tyAO = mix(1., .3, smoothstep(0., 1., tyG)) * mix(1., .8, wall * (1. - let0) * step(.001, let0));
          // blocks: each a little different, the running face scrubbed grey, their edges torn; raised letters scuffed lighter
          float worn = (1. - tyG) * tyF; diffuseColor.rgb *= (.8 + .5 * vTyA.y * tyF + .5 * worn) * mix(.35, 1., tyAO) * (1. + 1.1 * let0); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float dhx = dFdx(tyH), dhy = dFdy(tyH);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
          if (vTyA.z > .5) normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2)); }`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.indirectDiffuse *= tyAO; reflectedLight.indirectSpecular *= tyAO * tyAO;');
  };
  const key = mat.customProgramCacheKey; mat.customProgramCacheKey = () => key() + 'tyre8';
}
