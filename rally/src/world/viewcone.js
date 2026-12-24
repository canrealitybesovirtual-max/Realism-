// View-direction budget (owner: "add depth down the road, no need to render what is behind me or where I'm not
// looking"). One budget direction b (XZ) follows the camera (desktop) or the head (VR); streaming radius, chunk LOD
// and tree band distances depend on the angle to it:
//  - forward cone (|angle| < half: 60 deg desktop, 75 deg VR): the long radius (q.view x FWD), finer chunk LOD,
//    trees keep their models / impostors to the full distance;
//  - sides: a short radius and coarser LOD, trees drop to impostors sooner and small far trees thin out sooner;
//  - behind: only the near ring (a low-detail rear cone for the mirrors and the shadows toward the sun).
// b snaps to the view direction once it is SNAP away (hysteresis: small head movements change nothing).
// Holes are impossible by construction: the shaders (far impostor handover, horizon mesh) do not use the wanted
// radius but the radius actually streamed in each direction (VIEWU.uViewR, 32 world-azimuth bins around the eye,
// measured from the drawn chunks), so after a fast head turn the horizon canopy stands where chunks are still
// missing and the trees fade in as they arrive.
import * as THREE from 'three';

export const NB = 32;                                       // azimuth bins of the streamed radius
const D2R = Math.PI / 180;
export const VIEWU = {
  uViewR: { value: new Float32Array(NB).fill(1e5) },       // m: streamed radius per bin (bin k centred on azimuth 2 pi k / NB, atan2(z, x))
  uViewB: { value: new THREE.Vector4(0, -1, Math.cos(60 * D2R), Math.cos(90 * D2R)) },   // b.x, b.z, cos(cone half), cos(cone half + taper)
  uViewH: { value: new THREE.Vector4(0.6, 0.88, 0.6, 0.88) },   // the far band's handover to the horizon mesh, parts of a short streamed radius: x, y: the trees sink, z, w: the canopy rises (the mirrors: later, src/render/mirrors.js)
};
// side factor 0 (inside the cone) .. 1 (beside); rear factor 0 .. 1 (behind): from the cosine of the angle to b
export function sideOf(c, V) { const a = V.cosA, b = V.cosS; return c >= a ? 0 : c <= b ? 1 : ((a - c) / (a - b)) ** 2 * (3 - 2 * (a - c) / (a - b)); }
export function rearOf(c) { return c >= -0.17 ? 0 : c <= -0.64 ? 1 : (t => t * t * (3 - 2 * t))((-0.17 - c) / 0.47); }   // 100 .. 130 deg
// GLSL: streamed radius toward world direction d (xz, from the camera), linear between bin centres (each bin is
// conservative over its neighbours' centres, so the interpolation never reaches past streamed ground); side factor
export const VIEW_GLSL = /* glsl */`
  uniform float uViewR[${NB}]; uniform vec4 uViewB, uViewH;
  float viewR(vec2 d) { float a = atan(d.y, d.x) * ${(NB / (2 * Math.PI)).toFixed(6)}; float a0 = floor(a); int i0 = int(mod(a0, ${NB}.)), i1 = int(mod(a0 + 1., ${NB}.));
    return mix(uViewR[i0], uViewR[i1], a - a0); }
  float viewSide(vec2 d) { float c = dot(normalize(d), uViewB.xy); return 1. - smoothstep(uViewB.w, uViewB.z, c); }
  // far-band handover band [x, y] for a streamed radius R: 240 .. 60 m inside it, closer in proportion (h) for a short radius
  vec2 viewBand(float R, vec2 h) { return vec2(max(R - 240., R * h.x), max(R - 60., R * h.y)); }
`;
export class ViewCone {
  constructor(q) {
    this.q = q; this.b = new THREE.Vector2(0, -1); this.vr = false; this.ver = 0; this.ok = false; this.k = this.v = 0;   // k: speed factor (speed()); v: m/s
    this.set(false);
    this.rs = new Float32Array(NB).fill(0); this.t = 0;
  }
  set(vr) {
    // at speed the eye locks onto the road ahead and the sides streak past: the cone narrows (to 45 / 60 deg) and the
    // sides get a shorter radius and coarser LOD (lodK, vegK), scaled by k
    const k = this.k;
    this.vr = vr; const half = ((vr ? 75 : 60) - 15 * k) * D2R, taper = 30 * D2R;
    this.cosA = Math.cos(half); this.cosS = Math.cos(half + taper);
    const q = this.q, V = q.view;
    // radii (m): forward, beside, behind. The rear keeps the near ring (LOD 0 / 1, shadows toward the sun) and the
    // mirrors' range (their trees stand out to the end of it)
    this.R = { f: V * (q.viewFwd ?? 1.35), s: V * (0.55 - 0.15 * k), r: Math.max(200, Math.min(V * 0.4, 300)) };
    VIEWU.uViewB.value.z = this.cosA; VIEWU.uViewB.value.w = this.cosS;
  }
  // speed factor: 0 below 100 mph (44.7 m/s) .. 1 at 150 mph (67 m/s), in quarter steps with hysteresis so the
  // streaming set changes a few times per run, not every frame; true when it changed
  speed(v, vr = this.vr) {
    const t = Math.min(1, Math.max(0, (v - 44.7) / 22.3)), k = this.k;
    this.v = v;
    const n = Math.abs(t - k) > 0.175 ? Math.round(t * 4) / 4 : k;   // half a step + 0.05 of hysteresis
    if (n === k) return false;
    this.k = n; this.set(vr); this.ver++; return true;
  }
  // follow the camera / head; true when b moved (snap past SNAP deg)
  follow(camera, vr) {
    if (vr !== this.vr) { this.set(vr); this.ver++; }
    const e = camera.matrixWorld.elements; let x = -e[8], z = -e[10]; const l = Math.hypot(x, z);
    if (l < 0.2) return false;   // looking straight up / down: keep b
    x /= l; z /= l;
    const snap = Math.cos((vr ? 8 : 10) * D2R);
    if (this.ok && x * this.b.x + z * this.b.y > snap) return false;
    this.b.set(x, z); this.ok = true; this.ver++;
    VIEWU.uViewB.value.x = x; VIEWU.uViewB.value.y = z;
    return true;
  }
  // cosine of the angle between b and the direction (dx, dz)
  cos(dx, dz) { const l = Math.sqrt(dx * dx + dz * dz); return l < 1e-3 ? 1 : (dx * this.b.x + dz * this.b.y) / l; }
  // wanted streaming radius toward (dx, dz)
  radius(dx, dz) { const c = this.cos(dx, dz), s = sideOf(c, this), r = rearOf(c), R = this.R; return (R.f + (R.s - R.f) * s) * (1 - r) + R.r * r; }
  // chunk LOD distance factor: < 1 ahead (finer LOD farther out: the road ribbon and LOD 1 ground reach farther), > 1 beside / behind
  lodK(dx, dz) { const c = this.cos(dx, dz); return 0.72 + Math.max((0.78 + 0.7 * this.k) * sideOf(c, this), 0.78 * rearOf(c)); }
  // tree band factor: tree LOD distances are divided by it (1 ahead, 1.6 beside (2.5 at 150 mph), 2 behind)
  vegK(dx, dz) { const c = this.cos(dx, dz); return 1 + (0.6 + 0.9 * this.k) * sideOf(c, this) + 0.4 * rearOf(c); }
  // streamed radius per bin: march from the eye through the chunk grid; drawn(cx, cz) -> 0 missing, 1 drawn but no
  // longer wanted, 2 drawn and wanted. Shrinks at once to what is drawn (never a hole), eases to what is wanted
  // (a chunk leaving is faded out before it is dropped, a chunk arriving fades in). A tree at the edge rises over 14 m of
  // the radius (render/veg.js), so the radius grows no faster than it must to keep up with the car: at the 320 m/s it had,
  // a row of forest stood up within 3 frames; at 100 to 150 m/s it takes a tree 7 to 10 and the row over a second.
  measure(eye, drawn, CHUNK, dt, maxR) {
    const step = CHUNK / 4, w = 2 * Math.PI / NB, U = VIEWU.uViewR.value;
    for (let k = 0; k < NB; k++) {
      let rd = maxR, rw = maxR;
      for (let s = -2; s <= 2; s++) {   // five rays over the bin and half of each neighbour
        const a = (k + s * 0.5) * w, dx = Math.cos(a), dz = Math.sin(a);
        let lastC = NaN, lastZ = NaN, st = 2;
        for (let r = step; r <= Math.min(rd, maxR) + step; r += step) {
          const cx = Math.floor((eye.x + dx * r) / CHUNK), cz = Math.floor((eye.z + dz * r) / CHUNK);
          if (cx !== lastC || cz !== lastZ) { lastC = cx; lastZ = cz; st = drawn(cx, cz); }
          if (st < 2 && r - step < rw) rw = r - step;
          if (st < 1) { rd = Math.min(rd, r - step); break; }
        }
      }
      rw = Math.min(rw, rd);
      const cur = this.rs[k] || rd, up = dt * Math.max(100, this.v * 1.5), down = dt * 160;   // down: gone before the chunk is dropped (4 s, chunks.js)
      this.rs[k] = Math.min(rd, cur < rw ? Math.min(rw, cur + up) : Math.max(rw, cur - down));
      U[k] = this.rs[k];
    }
  }
}
