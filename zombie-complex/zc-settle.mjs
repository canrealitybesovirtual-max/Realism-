// Prop settling and overlap rules (Floor 100 production rules): after the room dressing has placed everything,
//  1. every floor / shelf item stands exactly on what is under it: the floor or the nearest top surface of a holder
//     (shelf deck, desk top, crate lid) within 6 cm of where it was put; no floating, no sinking into desks;
//  2. it stands on that surface, not hanging off it: at least 85 % of its footprint over the surface, else it is slid
//     back onto it, or left out when it does not fit;
//  3. no two props intersect: an item may only be inside a hollow holder (rack, shelf unit, desk) when it sits on one
//     of its decks (or the floor under the lowest one), stays inside its legs and fits under the next deck up.
//     Anything else that overlaps a prop placed earlier is left out (with what stands on it).
// Wall-mounted items (wall), ceiling fixtures and flush items (nocol) are not moved.
// settleProps(props, { foot, tops, floorAt, colliders }) -> { snapped, shifted, dropped, list } and filters props in place
// (par indices remapped). foot[k] = [x size, z size, height] in the model's frame; tops[k] = top surface heights.
const IN = 0.02;   // legs / frame: items inside a holder keep this far from its outline
export function settleProps(props, { foot, tops, floorAt, colliders = null, skip = new Set(['fluo', 'manhole', 'bunkerdoor']) }) {
  const N = props.length, box = new Array(N), keep = new Array(N).fill(true), why = [];
  let snapped = 0, shifted = 0; const movedI = new Set();
  const rectOf = (q, f) => {   // world AABB of the rotated footprint
    const a = Math.atan2(q.n[0], q.n[1]) + (q.rot || 0), c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    const hx = (f[0] * c + f[1] * s) / 2, hz = (f[0] * s + f[1] * c) / 2;
    return { x0: q.p[0] - hx, x1: q.p[0] + hx, z0: q.p[2] - hz, z1: q.p[2] + hz };
  };
  const holders = [];          // { i, r (inset rect), y (top surface), next (deck above or Infinity), base (prop's own floor y) }
  const live = i => keep[i];
  for (let i = 0; i < N; i++) {
    const q = props[i], f = foot[q.k];
    if (!f || q.wall || skip.has(q.k)) continue;
    if (q.par !== undefined && q.par !== null && !keep[q.par]) { keep[i] = false; why.push(['parent left out', q.k]); continue; }
    let r = rectOf(q, f);
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    // 1. support: the highest surface under the centre at or below the item (+6 cm)
    let sy = floorAt(q.p[0], q.p[2]), sup = null;
    for (const h of holders) {
      if (!live(h.i) || props[h.i].ci !== q.ci || h.i === i) continue;
      if (cx < h.r.x0 || cx > h.r.x1 || cz < h.r.z0 || cz > h.r.z1) continue;
      if (h.y <= q.p[1] + 0.065 && h.y > sy) { sy = h.y; sup = h; }
    }
    const dy = Math.abs(q.p[1] - sy); if (dy <= 0.065 && dy > 0.001) { why.push(['snapped ' + (q.p[1] - sy).toFixed(3) + ' onto ' + (sup ? props[sup.i].k : 'floor') + ' at ' + q.p.map(v => v.toFixed(2)).join(','), q.k]); q.p[1] = sy + 0.0005; snapped++; movedI.add(i); }
    // 2. on the surface, not hanging off it (floor: no limit)
    if (sup) {
      const s = sup.r, w = r.x1 - r.x0, d = r.z1 - r.z0;
      const ov = Math.max(0, Math.min(r.x1, s.x1) - Math.max(r.x0, s.x0)) * Math.max(0, Math.min(r.z1, s.z1) - Math.max(r.z0, s.z0));
      if (ov < 0.85 * w * d) {
        if (w > s.x1 - s.x0 + sup.tol || d > s.z1 - s.z0 + sup.tol) { keep[i] = false; why.push(['too big for its shelf', q.k]); continue; }
        const fit = (a0, a1, b0, b1) => a1 - a0 > b1 - b0 ? (b0 + b1 - a0 - a1) / 2 : Math.max(0, b0 - a0) - Math.max(0, a1 - b1);   // centred when wider than the lid
        const dx = fit(r.x0, r.x1, s.x0, s.x1), dz = fit(r.z0, r.z1, s.z0, s.z1);
        if (Math.abs(dx) + Math.abs(dz) > 1e-4) { why.push(['slid onto ' + props[sup.i].k + ' by ' + dx.toFixed(3) + ',' + dz.toFixed(3), q.k]); q.p[0] += dx; q.p[2] += dz; r = rectOf(q, f); shifted++; movedI.add(i); }
      }
    }
    let y0 = q.p[1], y1 = q.p[1] + f[2];
    // 3. overlaps with everything kept so far. Inside a hollow holder (shelf unit, desk, cabinet) an item may stand on one
    // of its decks (or the floor under the lowest) when it fits under the next deck: it is slid in off the legs / front
    // edge. On top of a solid prop (a crate on a crate) it is lifted to rest exactly on it.
    let bad = null;
    for (let pass = 0; pass < 4; pass++) {
      bad = null; let moved = false;
      for (let j = 0; j < i && !bad && !moved; j++) {
        const b = box[j]; if (!b || !keep[j] || props[j].ci !== q.ci) continue;
        if (Math.min(r.x1, b.x1) - Math.max(r.x0, b.x0) <= 0.01 || Math.min(r.z1, b.z1) - Math.max(r.z0, b.z0) <= 0.01) continue;
        if (Math.min(y1, b.y1) - Math.max(y0, b.y0) <= 0.01) continue;
        const t = tops[props[j].k] || [], base = props[j].p[1];
        if (t.length) {
          const levels = [base, ...t.map(v => base + v)], li = levels.reduce((m, v, k) => v <= y0 + 0.012 ? k : m, -1);   // the deck it stands on (or on a pile on that deck)
          if (li === levels.length - 1 && y0 >= levels[li] - 0.012) continue;   // on its top
          if (li >= 0 && y1 <= levels[li + 1] - 0.02) {
            const ix0 = b.x0 + IN, ix1 = b.x1 - IN, iz0 = b.z0 + IN, iz1 = b.z1 - IN;
            if (r.x0 >= ix0 - 1e-4 && r.x1 <= ix1 + 1e-4 && r.z0 >= iz0 - 1e-4 && r.z1 <= iz1 + 1e-4) continue;
            if (r.x1 - r.x0 <= ix1 - ix0 && r.z1 - r.z0 <= iz1 - iz0) {
              const dx = Math.max(0, ix0 - r.x0) - Math.max(0, r.x1 - ix1), dz = Math.max(0, iz0 - r.z0) - Math.max(0, r.z1 - iz1);
              if (Math.abs(dx) + Math.abs(dz) > 1e-4) { q.p[0] += dx; q.p[2] += dz; r = rectOf(q, f); shifted++; movedI.add(i); moved = true; } continue;
            }
          }
        } else if (y0 >= b.y1 - 0.04 && y0 < b.y1 && y0 > (b.y0 + b.y1) / 2) { q.p[1] = b.y1 + 0.0005; y0 = q.p[1]; y1 = y0 + f[2]; snapped++; movedI.add(i); moved = true; continue; }   // stacked: rest on it
        bad = props[j].k; if (globalThis.SETTLE_DBG) console.log(q.k, 'vs', props[j].k, 'y', y0.toFixed(3), y1.toFixed(3), 'b', b.y0.toFixed(3), b.y1.toFixed(3), 'levels', t.map(v => (base + v).toFixed(3)).join(','), 'r', [r.x0, r.x1, r.z0, r.z1].map(v => v.toFixed(2)).join(','), 'b', [b.x0, b.x1, b.z0, b.z1].map(v => v.toFixed(2)).join(','));
      }
      if (!moved) break;
    }
    if (bad) { keep[i] = false; why.push(['overlaps ' + bad, q.k]); continue; }
    box[i] = { ...r, y0, y1 };
    const t = tops[q.k] || [];
    // hollow holders (decks between legs) are used inside their frame; a solid item's lid (a box on a box) to its edges
    const hollow = t.length > 1 || (t.length && t[0] < f[2] - 0.05), ii = hollow ? IN : 0;
    const ins = { x0: r.x0 + ii, x1: r.x1 - ii, z0: r.z0 + ii, z1: r.z1 - ii };
    t.forEach((v, k) => holders.push({ i, r: ins, y: y0 + v, tol: hollow ? 0.002 : 0.05, next: k + 1 < t.length ? y0 + t[k + 1] : Infinity }));
    if (!t.length) holders.push({ i, r, y: y1, tol: 0.05, next: Infinity });   // anything solid can carry what is stacked on it
  }
  // 4. wall-mounted things (boards, boxes, masks, clocks, grilles) never sit inside a floor item standing against that wall
  for (let i = 0; i < N; i++) {
    const q = props[i], f = foot[q.k]; if (!keep[i] || !q.wall || !f || skip.has(q.k)) continue;
    const l = Math.hypot(q.n[0], q.n[1]) || 1, nx = q.n[0] / l, nz = q.n[1] / l, d = f[1] / 2;   // back on the wall: centre d out
    const r = rectOf({ p: [q.p[0] + nx * d, q.p[1], q.p[2] + nz * d], n: q.n, rot: q.rot }, f), y0 = q.p[1], y1 = y0 + f[2];
    for (let j = 0; j < N; j++) {
      const b = box[j]; if (!b || !keep[j] || props[j].ci !== q.ci) continue;
      if (Math.min(r.x1, b.x1) - Math.max(r.x0, b.x0) > 0.01 && Math.min(r.z1, b.z1) - Math.max(r.z0, b.z0) > 0.01 && Math.min(y1, b.y1) - Math.max(y0, b.y0) > 0.01) { if (props[j].nocol && !(tops[props[j].k] || []).length) { keep[j] = false; why.push(['overlaps the fixture ' + q.k, props[j].k]); continue; } keep[i] = false; why.push(['wall item overlaps ' + props[j].k, q.k]); break; }   // a loose thing in the way of a fixture goes, not the fixture
    }
  }
  // drop what was left out (and its colliders), remap holder indices
  const map = new Array(N); let n = 0;
  for (let i = 0; i < N; i++) map[i] = keep[i] ? n++ : -1;
  if (colliders) for (let i = 0; i < N; i++) if (!keep[i] && props[i].col) { const ci = colliders.indexOf(props[i].col); if (ci >= 0) colliders.splice(ci, 1); }
  const out = props.filter((_, i) => keep[i]);
  for (const q of out) { if (q.par !== undefined && q.par !== null) q.par = map[q.par] >= 0 ? map[q.par] : undefined; delete q.col; }
  props.length = 0; props.push(...out);
  return { snapped, shifted, dropped: N - n, list: why, movedI };
}
