// Surface decals (GRAPHICS_PLAN.md phase 6, part 2): cracks, scuffs, floor stains and grime splats on walls and floors.
// One generated atlas (4 x 4 cells of 256 px, drawn on a canvas at load, seeded), placed per cell from its own quads with a
// seeded RNG (same decals every visit), merged into one mesh per cell that rides the cell's mesh (shows and hides with it).
// Drawn with multiply blending (they only darken what is under them), so they need no lighting of their own and stay
// right in a blackout, under the torch and on wet surfaces. One draw per drawn cell. ?decals=off.
import * as THREE from 'three';
import { LAY } from './zc-build.mjs';

const CELL = 256, G = 4;                                // atlas grid: row 0 cracks, 1 scuffs, 2 floor stains, 3 grime splats
const KIND = { crack: 0, scuff: 1, stain: 2, grime: 3 };
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

export function decalAtlas(seed = 7) {
  const cv = document.createElement('canvas'); cv.width = cv.height = CELL * G;
  const g = cv.getContext('2d'), R = rng(seed);
  const cell = (row, col, fn) => { g.save(); g.translate(col * CELL, row * CELL); g.beginPath(); g.rect(6, 6, CELL - 12, CELL - 12); g.clip(); fn(); g.restore(); };
  // cracks: a wandering main line with branches, dark core, faint lighter-dark halo (spalled edge)
  const crack = () => {
    const seg = (x, y, a, len, w, depth) => {
      const pts = [[x, y]];
      for (let i = 0; i < len; i++) { a += (R() - 0.5) * 0.9; x += Math.cos(a) * 5; y += Math.sin(a) * 5; pts.push([x, y]); if (depth < 2 && R() < 0.06) seg(x, y, a + (R() < 0.5 ? 1 : -1) * (0.5 + R() * 0.6), len * (0.25 + R() * 0.3) | 0, w * 0.6, depth + 1); }
      for (const [lw, col] of [[w * 4, 'rgba(40,36,32,0.18)'], [w * 1.6, 'rgba(30,27,24,0.55)'], [w * 0.7, 'rgba(12,11,10,0.9)']]) {
        g.lineWidth = lw; g.strokeStyle = col; g.lineJoin = g.lineCap = 'round'; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke();
      }
    };
    seg(20 + R() * 40, CELL * (0.3 + R() * 0.4), (R() - 0.5) * 0.6, 40 + R() * 10 | 0, 1.6 + R(), 0);
  };
  // scuffs (low on walls: boots, trolleys, chairs): short curved strokes, rubber black and dirt brown, blurred
  const scuff = () => {
    g.filter = 'blur(1.2px)';
    for (let i = 0, n = 10 + R() * 14; i < n; i++) {
      const x = 20 + R() * (CELL - 40), y = 60 + R() * (CELL - 120), l = 12 + R() * 60, a = (R() - 0.5) * 0.5;
      g.strokeStyle = R() < 0.6 ? `rgba(20,18,17,${0.25 + R() * 0.45})` : `rgba(70,55,40,${0.2 + R() * 0.35})`; g.lineWidth = 1 + R() * 3.5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5 + (R() - 0.5) * 8, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    g.filter = 'none';
  };
  // floor stains: an irregular blob (oil / dried water), darker tide ring at the edge, mottled inside
  const blob = (cx, cy, r, ring, rgb, a0) => {
    const n = 48, pts = [];
    let ph = [R() * 6, R() * 6, R() * 6];
    for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2, k = 1 + 0.18 * Math.sin(t * 2 + ph[0]) + 0.1 * Math.sin(t * 5 + ph[1]) + 0.05 * Math.sin(t * 11 + ph[2]); pts.push([cx + Math.cos(t) * r * k, cy + Math.sin(t) * r * k]); }
    const path = () => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); };
    g.filter = 'blur(2px)'; path(); g.fillStyle = `rgba(${rgb},${a0})`; g.fill();
    if (ring) { g.filter = 'blur(1px)'; path(); g.lineWidth = 2 + R() * 2; g.strokeStyle = `rgba(${rgb},${Math.min(1, a0 * 2)})`; g.stroke(); }
    g.filter = 'blur(3px)';
    for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(${rgb},${a0 * (0.2 + R() * 0.5)})`; g.beginPath(); g.arc(cx + (R() - 0.5) * r * 1.2, cy + (R() - 0.5) * r * 1.2, r * (0.1 + R() * 0.25), 0, 7); g.fill(); }
    g.filter = 'none';
  };
  const stain = c => { const oil = c % 2 === 0; blob(CELL / 2, CELL / 2, CELL * (0.28 + R() * 0.08), true, oil ? '24,22,20' : '78,64,46', oil ? 0.5 : 0.35); if (R() < 0.7) blob(CELL / 2 + (R() - 0.5) * 120, CELL / 2 + (R() - 0.5) * 120, CELL * (0.06 + R() * 0.06), false, oil ? '24,22,20' : '78,64,46', 0.4); };
  // grime splats on walls: soft blotch, darker at the bottom (dirt runs down)
  const grime = () => {
    g.filter = 'blur(6px)';
    for (let i = 0; i < 26; i++) { const x = CELL / 2 + (R() - 0.5) * CELL * 0.55, y = CELL * 0.35 + R() * CELL * 0.4; g.fillStyle = `rgba(60,52,44,${0.06 + R() * 0.12})`; g.beginPath(); g.ellipse(x, y, 8 + R() * 30, 10 + R() * 40, 0, 0, 7); g.fill(); }
    g.filter = 'blur(1.5px)';
    for (let i = 0; i < 8; i++) { const x = CELL * 0.3 + R() * CELL * 0.4, y = CELL * 0.5 + R() * 30; g.strokeStyle = `rgba(55,46,38,${0.12 + R() * 0.15})`; g.lineWidth = 1 + R() * 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 6, y + 30 + R() * 70); g.stroke(); }
    g.filter = 'none';
  };
  for (let c = 0; c < G; c++) { cell(0, c, crack); cell(1, c, scuff); cell(2, c, () => stain(c)); cell(3, c, grime); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// multiply: dst * mix(1, colour, alpha); fog fades them out (to 1) with the scene fog
const VS = `varying vec2 vUv;
#include <fog_pars_vertex>
void main() { vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`;
const FS = `uniform sampler2D uMap; varying vec2 vUv;
#include <fog_pars_fragment>
void main() { vec4 c = texture2D(uMap, vUv); vec3 m = mix(vec3(1.0), c.rgb, c.a);
#ifdef USE_FOG
#ifdef FOG_EXP2
  float ff = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
#else
  float ff = smoothstep(fogNear, fogFar, vFogDepth);
#endif
  m = mix(m, vec3(1.0), ff);
#endif
  gl_FragColor = vec4(m, 1.0); }`;
export function decalMaterial(tex) {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: null } }]), vertexShader: VS, fragmentShader: FS,
    fog: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
  });
  m.uniforms.uMap.value = tex; m.toneMapped = false; return m;
}

// Decals for one cell's accumulator A (zc-build: quads A.q { a, b, d, n }, per-vertex finish A.m and quad index A.lq).
// Walls (painted / raw concrete, 1 m+ wide, 1.8 m+ tall): cracks, grime splats, scuffs low down. Floors (concrete / vinyl,
// 3 m2+): stains, the odd crack. Every decal stays inside its own face. Returns a BufferGeometry or null.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = v => Math.hypot(v[0], v[1], v[2]), sc = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
export function decalGeo(A, seed) {
  if (!A || !A.q || !A.q.length) return null;
  const lay = new Int16Array(A.q.length).fill(-1);
  for (let i = 0; i < A.lq.length; i++) { const q = A.lq[i]; if (q >= 0 && lay[q] < 0) lay[q] = A.m[i]; }
  const R = rng(seed * 2654435761 + 12345), P = [], U = [], I = [];
  const put = (o, ex, ey, n, kind, col) => {               // o centre, ex / ey half extents (in-plane vectors), atlas cell
    const b = P.length / 3, u0 = col / G, v0 = 1 - (kind + 1) / G, u1 = u0 + 1 / G, v1 = v0 + 1 / G, off = sc(n, 0.002);
    for (const [sx, sy, u, v] of [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]]) {
      P.push(o[0] + ex[0] * sx + ey[0] * sy + off[0], o[1] + ex[1] * sx + ey[1] * sy + off[1], o[2] + ex[2] * sx + ey[2] * sy + off[2]); U.push(u, v);
    }
    // winding toward n
    const e1 = ex, e2 = ey, cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0) I.push(b, b + 1, b + 2, b, b + 2, b + 3); else I.push(b, b + 2, b + 1, b, b + 3, b + 2);
  };
  const rot = (h, v, a, rx, ry) => { const c = Math.cos(a), s = Math.sin(a); return [sc([h[0] * c + v[0] * s, h[1] * c + v[1] * s, h[2] * c + v[2] * s], rx), sc([-h[0] * s + v[0] * c, -h[1] * s + v[1] * c, -h[2] * s + v[2] * c], ry)]; };
  A.q.forEach((q, qi) => {
    const L = lay[qi], n = q.n; if (L < 0) return;
    let u = sub(q.b, q.a), w = sub(q.d, q.a); const lu = len(u), lw = len(w); if (lu < 0.5 || lw < 0.5) return;
    if (Math.abs(n[1]) < 0.1 && (L === LAY.paint || L === LAY.raw)) {   // wall
      let o = q.a, hv = u, hl = lu, vv = w, vl = lw;
      if (Math.abs(u[1]) > Math.abs(w[1])) { hv = w; hl = lw; vv = u; vl = lu; }
      if (vv[1] < 0) { o = [o[0] + vv[0], o[1] + vv[1], o[2] + vv[2]]; vv = sc(vv, -1); }
      if (hl < 1 || vl < 1.8) return;
      const h = sc(hv, 1 / hl), v = sc(vv, 1 / vl), at = (x, y) => [o[0] + h[0] * x + v[0] * y, o[1] + h[1] * x + v[1] * y, o[2] + h[2] * x + v[2] * y];
      const area = hl * vl;
      for (let k = 0, m = Math.floor(area * (L === LAY.raw ? 0.07 : 0.045) + R()); k < m; k++) {   // cracks
        const s = 0.25 + R() * 0.35, r = s * 1.42; if (hl < 2 * r + 0.1 || vl < 2 * r + 0.5) continue;
        const [ex, ey] = rot(h, v, (R() - 0.5) * 2.4, s, s * (0.6 + R() * 0.4)); put(at(r + R() * (hl - 2 * r), Math.max(r + 0.3, Math.min(vl - r - 0.1, 0.5 + R() * 1.7))), ex, ey, n, KIND.crack, R() * G | 0);
      }
      for (let k = 0, m = Math.floor(area * 0.025 + R()); k < m; k++) {   // grime splats
        const s = 0.3 + R() * 0.4; if (hl < 2 * s + 0.1 || vl < 2 * s + 0.2) continue;
        put(at(s + R() * (hl - 2 * s), Math.max(s + 0.05, Math.min(vl - s - 0.05, 0.3 + R() * 1.8))), sc(h, s), sc(v, s), n, KIND.grime, R() * G | 0);
      }
      for (let k = 0, m = Math.floor(hl * 0.14 + R() * 0.6); k < m; k++) {   // scuffs low down
        const sw = 0.35 + R() * 0.4, sh = 0.14 + R() * 0.06; if (hl < 2 * sw + 0.05) continue;
        put(at(sw + R() * (hl - 2 * sw), sh + 0.04 + R() * 0.12), sc(h, sw), sc(v, sh), n, KIND.scuff, R() * G | 0);
      }
    } else if (n[1] > 0.9 && (L === LAY.concF || L === LAY.vinyl)) {   // floor
      if (lu * lw < 3) return;
      const h = sc(u, 1 / lu), v = sc(w, 1 / lw), at = (x, y) => [q.a[0] + h[0] * x + v[0] * y, q.a[1] + h[1] * x + v[1] * y, q.a[2] + h[2] * x + v[2] * y];
      for (let k = 0, m = Math.floor(lu * lw * 0.035 + R()); k < m; k++) {   // stains
        const s = 0.25 + R() * 0.55, r = s * 1.42; if (lu < 2 * r || lw < 2 * r) continue;
        const [ex, ey] = rot(h, v, R() * 6.28, s, s * (0.75 + R() * 0.25)); put(at(r + R() * (lu - 2 * r), r + R() * (lw - 2 * r)), ex, ey, n, KIND.stain, R() * G | 0);
      }
      if (L === LAY.concF) for (let k = 0, m = Math.floor(lu * lw * 0.012 + R() * 0.7); k < m; k++) {   // floor cracks
        const s = 0.4 + R() * 0.5, r = s * 1.42; if (lu < 2 * r || lw < 2 * r) continue;
        const [ex, ey] = rot(h, v, R() * 6.28, s, s * 0.8); put(at(r + R() * (lu - 2 * r), r + R() * (lw - 2 * r)), ex, ey, n, KIND.crack, R() * G | 0);
      }
    }
  });
  if (!I.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
  g.computeBoundingSphere(); return g;
}
