// Cendrevoir: the leaves of the two land gates. Two ledged oak leaves hang in each fore-gate, arched to fit it, with iron
// straps, studs and a drop bar. They stand folded against the passage by day; at 21:00 the watch shuts them (never on you)
// and the wicket in the right leaf stands ajar, so you can always get in and out; at 06:00 they open again.
import { Soup } from './outside.mjs';
import { hexRGB } from './build.mjs';
import { GATE, hsh } from './outland.mjs';

const C = h => hexRGB(h), mul = (c, k) => c.map(v => v * k), W = GATE.w + 0.03, YS = GATE.ys, WK = { a: 0.62, b: 1.6, h: 1.92 };   // the wicket: from the hinge side
export const GATE_LAMPS = GATE.xs.flatMap(x => [{ p: [x + GATE.half - 0.75, 94], n: [-1, 0], kind: 'console' }, { p: [x + 3.75, GATE.zOut + 0.75], n: [0, 1], kind: 'console' }]);   // a lantern in each passage and one outside
export function makeGates(THREE, scene, mat, { RAPIER, world, body }) {
  const top = d => { const c = W - d; return YS + Math.sqrt(Math.max(0, W * W - c * c)) - 0.03; };   // the leaf's height, d from its hinge
  const oak = C('#7d6548'), iron = C('#3b3a38');
  const planks = (s, a, b, y0, y1, seed) => { const n = Math.max(1, Math.round((b - a) / 0.19)); for (let k = 0; k < n; k++) { const x0 = a + (b - a) * k / n + 0.004, x1 = a + (b - a) * (k + 1) / n - 0.004, q = mul(oak, 0.78 + 0.4 * hsh(k + seed, 3)), t = y1 ?? null, ya = t ?? top(x0), yb = t ?? top(x1); if (Math.min(ya, yb) <= y0 + 0.02) continue;
    s.quad([x0, y0, 0.035], [x1, y0, 0.035], [x1, yb, 0.035], [x0, ya, 0.035], q); s.quad([x1, y0, -0.035], [x0, y0, -0.035], [x0, ya, -0.035], [x1, yb, -0.035], mul(q, 0.94)); s.quad([x0, ya, 0.035], [x1, yb, 0.035], [x1, yb, -0.035], [x0, ya, -0.035], q); s.quad([x1, y0, 0.035], [x1, y0, -0.035], [x1, yb, -0.035], [x1, yb, 0.035], mul(q, 0.55)); s.quad([x0, y0, -0.035], [x0, y0, 0.035], [x0, ya, 0.035], [x0, ya, -0.035], mul(q, 0.55)); } };
  const leaf = (wicket) => { const s = new Soup();                              // local: hinge at x 0, the leaf along +x, its outer face +z
    if (!wicket) planks(s, 0, W - 0.01, 0.05, null, 1); else { planks(s, 0, WK.a, 0.05, null, 2); planks(s, WK.b, W - 0.01, 0.05, null, 9); planks(s, WK.a, WK.b, WK.h + 0.05, null, 5); }
    const led = (y, a = 0.03, b = W - 0.06) => { for (const [p, q] of wicket && y < WK.h ? [[a, WK.a - 0.02], [WK.b + 0.02, b]] : [[a, b]]) { s.box(p, y - 0.09, -0.095, q, y + 0.09, -0.035, mul(oak, 0.9), ''); s.box(p === a ? -0.03 : p, y - 0.035, 0.035, Math.min(q, W * 0.82), y + 0.035, 0.047, iron, ''); for (let x = p + 0.12; x < q; x += 0.24) s.box(x - 0.014, y - 0.014, 0.047, x + 0.014, y + 0.014, 0.06, iron, 'n'); } };
    for (const y of [0.4, 1.55, 2.95]) led(y); s.box(W * 0.5, 4.05, -0.095, W - 0.06, 4.2, -0.035, mul(oak, 0.9), '');
    if (!wicket) { s.box(0.5, 1.2, -0.17, W + 0.2, 1.32, -0.1, mul(oak, 0.8), ''); for (const x of [0.75, 1.9]) s.box(x - 0.03, 1.12, -0.19, x + 0.03, 1.36, -0.095, iron, ''); }
    else for (const x of [WK.a, WK.b]) s.box(x - 0.035, 0.05, -0.08, x + 0.035, WK.h + 0.08, -0.035, mul(oak, 0.85), ''); return s.geo(THREE); };
  const wick = (() => { const s = new Soup(), w = WK.b - WK.a - 0.02; planks(s, 0, w, 0.06, WK.h, 4); for (const y of [0.4, 1.5]) { s.box(0.02, y - 0.06, -0.08, w - 0.03, y + 0.06, -0.035, mul(oak, 0.9), ''); s.box(-0.02, y - 0.03, 0.035, w * 0.8, y + 0.03, 0.046, iron, ''); } s.box(w - 0.13, 1.0, 0.035, w - 0.05, 1.1, 0.08, iron, ''); return s.geo(THREE); })();
  const gL = leaf(false), gR = leaf(true), z = GATE.zOut - 0.9 - 0.08, out = [];
  const colOf = (hx, hy, hz) => world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz), body);
  for (const gx of GATE.xs) for (const s of [-1, 1]) {                        // s -1: the west leaf (hinge on the west jamb), +1 the east one, with the wicket
    const m = new THREE.Mesh(s < 0 ? gL : gR, mat); m.position.set(gx + s * W, 0, z); m.castShadow = m.receiveShadow = true; scene.add(m); let wk = null;
    if (s > 0) { wk = new THREE.Mesh(wick, mat); wk.castShadow = wk.receiveShadow = true; wk.position.set(WK.a + 0.01, 0, 0); m.add(wk); }
    if (s > 0) m.scale.z = -1;                                                 // (its +x runs west: turned half round, so its outer face is mirrored back outward)
    const open = colOf(0.06, 2.4, W / 2 - 0.05), shut = s < 0 ? [colOf(W / 2, 2.6, 0.06)] : [colOf(WK.a / 2, 2.6, 0.06), colOf((W - WK.b) / 2, 2.6, 0.06), colOf((WK.b - WK.a) / 2, 1.5, 0.06)];
    open.setTranslationWrtParent({ x: gx + s * (W + 0.06), y: 2.4, z: z - W / 2 });
    if (s < 0) shut[0].setTranslationWrtParent({ x: gx - W / 2, y: 2.6, z }); else { shut[0].setTranslationWrtParent({ x: gx + W - WK.a / 2, y: 2.6, z }); shut[1].setTranslationWrtParent({ x: gx + (W - WK.b) / 2, y: 2.6, z }); shut[2].setTranslationWrtParent({ x: gx + W - (WK.a + WK.b) / 2, y: WK.h + 1.5, z }); }
    out.push({ gx, s, m, wk, open, shut, a: 0 });
  }
  const S = { k: 0, want: 0, leaves: out };                                    // k: 0 open .. 1 shut
  function pose() { const e = S.k * S.k * (3 - 2 * S.k); for (const L of out) { const a = (1 - e) * (Math.PI / 2 + 0.02); L.m.rotation.y = L.s < 0 ? a : Math.PI - a; if (L.wk) L.wk.rotation.y = 1.25 * Math.max(0, S.k * 4 - 3); L.open.setEnabled(S.k < 0.02); for (const c of L.shut) c.setEnabled(S.k > 0.98); } }
  pose(); let first = true;
  S.update = (dt, min, pos) => { const night = min >= 1260 || min < 360, near = GATE.xs.some(x => Math.abs(pos.x - x) < 3.2 && Math.abs(pos.z - z) < 3.6);   // nobody is shut in, or has a leaf swung on them
    S.want = night ? 1 : 0; if (S.k === S.want) { first = false; return false; } if (near && (S.k === 0 || S.k === 1) && !first) return false; const v = first ? 1 : dt / 7; S.k += Math.sign(S.want - S.k) * Math.min(Math.abs(S.want - S.k), v); first = false; pose(); return true; };
  return S;
}
