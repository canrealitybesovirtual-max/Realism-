// Shade of the trees on the ground past the shadow maps (Quest: 70 m, PC: 240 m): every tree of a chunk throws its crown
// away from the sun as a tapered ellipse onto a 2 m grid, as an optical depth, so shades that overlap add up. The sun
// stands still for a stage, so this is done once per chunk, in the generation worker. src/world/treeshade.js keeps the
// sum of the live chunks in one texture; the ground shaders read it where the shadow maps end (materials.js FAR_SHADE).
// Render only: nothing generated depends on it. Pure (no three.js).
import { CHUNK, KIND, LP_H } from './chunk.js';

export const TEXEL = 2, NC = CHUNK / TEXEL, REACH = 32, NEAR = 4;   // m per texel, texels per chunk, texels past the chunk away from the sun / on the other sides
export const NS = NC + REACH + NEAR, UNIT = 40;                      // side of a chunk's patch; steps per unit of optical depth
export const patchOrigin = (c, dir) => c * NC - (dir < 0 ? REACH : NEAR);   // world texel of the patch's first column / row (dir: that part of the shadow's direction)

// per kind (sizes from assets/veg/trees.json and LP_H): height (m) at instance scale 1, where the crown begins and its radius (shares of the height), radius at the tip, optical depth
const CROWN = KIND.map(k => k === 'pine0' ? [20.3, 0.45, 0.19, 0.7, 1.7] : k === 'pine1' ? [14.8, 0.4, 0.21, 0.7, 1.7] : k === 'pine2' ? [17.5, 0.45, 0.2, 0.7, 1.7]
  : k === 'snag' ? [14.1, 0.3, 0.07, 0.5, 0.5] : /^lpFir/.test(k) ? [LP_H[k], 0.06, 0.17, 0.2, 1.9] : /^lpBirch/.test(k) ? [LP_H[k], 0.25, 0.2, 0.7, 1.2] : null);

// trees: treeField's records; sun: unit vector toward it. Returns NS x NS steps of optical depth, or null without a shade
export function chunkShade(trees, cx, cz, sun) {
  const hz = Math.hypot(sun[0], sun[2]); if (sun[1] < 0.05 || hz < 0.05) return null;
  const ax = -sun[0] / hz, az = -sun[2] / hz, tan = sun[1] / hz, x0 = patchOrigin(cx, ax), z0 = patchOrigin(cz, az), D = new Float32Array(NS * NS), ox = cx * CHUNK, oz = cz * CHUNK;
  let any = false;
  for (const t of trees) {
    const C = CROWN[t.k]; if (!C || t.x < ox || t.x >= ox + CHUNK || t.z < oz || t.z >= oz + CHUNK) continue;
    const H = C[0] * t.is, R = C[2] * H, fall = tan + t.gx * ax + t.gz * az, len = Math.min(REACH * TEXEL - 8, H / Math.max(0.12, fall));   // ground rising away from the sun shortens a shadow, falling ground draws it out
    const a = len * C[1], hl = (len - a) / 2 + R * 0.4, mid = (len + a) / 2, r1 = R + 0.5, wide = Math.max(TEXEL, 1.2 * (r1 + 0.3));   // wide: no shade farther than this from the shadow's line
    const px = t.x / TEXEL - x0 - 0.5, pz = t.z / TEXEL - z0 - 0.5, ex = Math.abs(ax) * (len + R) / TEXEL + r1, ez = Math.abs(az) * (len + R) / TEXEL + r1;
    const i0 = Math.max(0, Math.floor(ax < 0 ? px - ex : px - r1)), i1 = Math.min(NS - 1, Math.ceil(ax < 0 ? px + r1 : px + ex)), j0 = Math.max(0, Math.floor(az < 0 ? pz - ez : pz - r1)), j1 = Math.min(NS - 1, Math.ceil(az < 0 ? pz + r1 : pz + ez));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = (i - px) * TEXEL, dz = (j - pz) * TEXEL, l = dx * ax + dz * az, w = Math.abs(dx * az - dz * ax); if (w > wide) continue;
      const s = (l - mid) / hl;
      let d = 0;
      if (s > -1.3 && s < 1.3) { const q = w / (r1 * (1 + (C[3] - 1) * Math.min(1, Math.max(0, (s + 1) / 2))) + 0.3), m = s * s + q * q; if (m < 1.4) { const f = Math.min(1, (1.4 - m) / 1.1); d = C[4] * f * f * (3 - 2 * f); } }
      if (l > 0 && l < mid && w < TEXEL) d = Math.max(d, 0.2 * (1 - w / TEXEL));   // the stem's line ties the shade to its tree
      if (d) { D[j * NS + i] += d; any = true; }
    }
  }
  if (!any) return null;
  const o = new Uint8Array(NS * NS); for (let k = 0; k < o.length; k++) o[k] = Math.min(255, Math.round(D[k] * UNIT));
  return o;
}
