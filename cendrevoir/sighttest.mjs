// Cendrevoir: does the horizon (sight.mjs) ever hide a thing that can be seen? Random eyes in the streets, random boxes; a box
// counts as hidden only if rays from the eye to points all over it all meet a house (its walls up to the eaves) first.
import * as P from './plan.mjs';
import { makeHorizon } from './sight.mjs';
const plots = P.plots(), HZ = makeHorizon(plots), hs = i => { const h = Math.sin(i * 127.1) * 43758.5453; return h - Math.floor(h); };
const inP = (p, x, z, m = 0) => { const u = (x - p.cx) * p.ux + (z - p.cz) * p.uz, v = -(x - p.cx) * p.uz + (z - p.cz) * p.ux; return Math.abs(u) < p.hw + m && Math.abs(v) < p.hd + m; };
const clear = (a, b) => { const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz); for (const p of plots) { if (p.under || p.lm?.gate || p.lm?.waterArch) continue; let t0 = 0, t1 = 1; const u = (a[0] - p.cx) * p.ux + (a[2] - p.cz) * p.uz, v = -(a[0] - p.cx) * p.uz + (a[2] - p.cz) * p.ux, du = dx * p.ux + dz * p.uz, dv = -dx * p.uz + dz * p.ux;
  for (const [q, d, h] of [[u, du, p.hw], [v, dv, p.hd]]) { if (Math.abs(d) < 1e-9) { if (Math.abs(q) > h) { t0 = 2; break; } continue; } const s0 = (-h - q) / d, s1 = (h - q) / d; t0 = Math.max(t0, Math.min(s0, s1)); t1 = Math.min(t1, Math.max(s0, s1)); }
  if (t0 < t1 && Math.min(a[1] + (b[1] - a[1]) * t0, a[1] + (b[1] - a[1]) * t1) < p.eaves + (p.yb ?? 0)) return false; } return true; };
let n = 0, hid = 0, bad = 0, could = 0, k = 1;
for (let e = 0; e < 60; e++) { let x, z; do { x = -112 + 224 * hs(k++); z = -112 + 200 * hs(k++); } while (plots.some(p => inP(p, x, z, 0.3))); const eye = [x, 1.6 + 7 * (e % 5 === 0), z]; HZ.look(...eye);
  for (let i = 0; i < 250; i++) { const cx = -115 + 230 * hs(k++), cz = -118 + 210 * hs(k++), s = 0.2 + 5 * hs(k++) ** 3, h = 0.2 + 6 * hs(k++) ** 2, y = hs(k++) < 0.8 ? 0 : 9 * hs(k++), b = [cx - s, y, cz - s, cx + s, y + h, cz + s]; if (plots.some(p => inP(p, cx, cz, s + 0.8))) continue; n++;
    let seen = false; for (let q = 0; q < 24 && !seen; q++) seen = clear(eye, [cx + s * (q & 1 ? 1 : -1) * (q < 8 ? 1 : 2 * hs(k + q) - 1), y + h * (q & 4 ? 1 : hs(k + q * 3)), cz + s * (q & 2 ? 1 : -1) * (q < 8 ? 1 : 2 * hs(k + q * 7) - 1)]);
    if (!seen) could++; if (HZ.hidden(...b)) { hid++; if (seen) { bad++; console.log('HIDDEN BUT SEEN from', eye.map(v => v.toFixed(1)).join(), 'box', b.map(v => v.toFixed(1)).join()); } } } }
console.log(`${n} boxes, ${could} behind houses, ${hid} left out`); if (bad || hid < could * 0.6) { console.log('SIGHT FAILED', bad); process.exit(1); } console.log('SIGHT OK');
