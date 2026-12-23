// Checks for the feasts of the year (node test.mjs): their days, that nothing they put up stands in a door, a walk or a
// wall, cords over head height, and the shows (what is in the air at once, how low it burns).
import { FEAST, feastsOn, on, showOn, SHOW, vinDays, schieweDay, feastName, VIN, MUGUET, FSTALLS, stallOpen, cords, PYRE, pyre } from './feastplan.mjs';
import { dateOf, dayOf } from './season.mjs';
import { programme, KIND, reach, sink, riseTime } from './fireworks.mjs';
import { shopList, hoursOn } from './seasonshop.mjs';
import { groundPlan, besideDoor } from './feasts.mjs';

export function testFeasts(P, T, fail) {
  // ---- the days
  if (feastsOn(0).length) fail('a feast on 2 October', feastsOn(0));
  for (let y = 2027; y < 2040; y++) {
    const [a, b] = vinDays(y); if (dateOf(a).wd !== 6 || dateOf(b).wd !== 0 || dateOf(a).m !== 10 || dateOf(a).d < 8) fail('the new wine on the wrong weekend', y, dateOf(a)); if (dateOf(schieweDay(y)).wd !== 0) fail('the discs are not on a Sunday', y);
    for (const k in FEAST) { const r = FEAST[k](y); if (!(r[1] >= r[0]) || r[1] - r[0] > 110) fail('odd days for', k, y, r); if (!on(k, r[0]) || on(k, r[1] + 1)) fail('a feast does not end', k, y); } if (on('schiewe', schieweDay(y)) && on('paques', schieweDay(y))) fail('Lent in Easter', y);
  }
  const d14 = dayOf(2027, 7, 14); if (!showOn(d14, 22 * 60 + 45) || showOn(d14, 22 * 60 + 44.9) || showOn(d14, 22 * 60 + 57) || !showOn(dayOf(2028, 1, 1), 1)) fail('the fireworks at the wrong time'); if (!feastName(d14) || pyre(d14, 1300) || !pyre(schieweDay(2027), 1200).discs) fail('the almanac or the bonfire');
  // ---- what stands in the street: clear of everything solid, of doors, and room to pass
  const S = [...VIN.stalls.map(s => ['stall', s.x, s.z, s.w / 2 + 0.1, 0.95]), ...VIN.barrels.map(b => ['barrel', b[0], b[1], 0.36, 0.36]), ...VIN.bales.map(b => ['bale', b[0], b[1], 0.55, 0.55]), ['press', ...VIN.press, 0.85, 0.75], ...MUGUET.map(t => ['muguet', t.x, t.z, 0.6, 0.4])];
  for (const [i, a] of S.entries()) {
    for (const c of T.colliders) { if (!c.c || !c.h || c.c[1] - c.h[1] > 2.3 || c.c[1] + c.h[1] < 0.25) continue; const R = c.yaw ? Math.hypot(c.h[0], c.h[2]) : 0, hx = R || c.h[0], hz = R || c.h[2]; if (Math.abs(c.c[0] - a[1]) < hx + a[3] + 0.25 && Math.abs(c.c[2] - a[2]) < hz + a[4] + 0.25) fail(a[0], [a[1], a[2]], 'stands in', c.tag ?? c.t, c.c); }
    for (const d of T.houseDoors) if (Math.hypot(d.o[0] - a[1], d.o[1] - a[2]) < 2.2) fail(a[0], 'before a door', a);
    for (const b of S.slice(i + 1)) { const gx = Math.abs(a[1] - b[1]) - a[3] - b[3], gz = Math.abs(a[2] - b[2]) - a[4] - b[4]; if (Math.max(gx, gz) < 0.75) fail('no room between', a, b); }
    for (const l of P.LAMPS) if (Math.abs(l.p[0] - a[1]) < a[3] + 0.3 && Math.abs(l.p[1] - a[2]) < a[4] + 0.3) fail(a[0], 'against a lamp', a);
  }
  const C = cords(P, T, ['rue-du-pont', 'avenue', 'rue-des-jardins', 'rue-du-moulin', 'rue-de-lecluse', 'cotswold-lane', 'rue-du-four', 'rue-des-tanneurs'], 9, 5.4); let low = 9; if (C.length < 20) fail('few cords over the streets', C.length);
  for (const c of C) { const y = (c.a[1] + c.b[1]) / 2 - c.sag - 0.3 - 0.55, g = P.terrainY((c.a[0] + c.b[0]) / 2, (c.a[2] + c.b[2]) / 2); low = Math.min(low, y - g); if (y - g < 2.9) fail('a cord hangs too low', c.way, y - g); }
  // ---- clogs, beets and pots by the front doors: a place at most doors, never in the step or past the door's edge
  { const gap = groundPlan(P, T), D = T.houseDoors.filter(d => d.y < 0.6 && d.y > -0.2); let n = 0; for (const [i, d] of D.entries()) { const q = besideDoor(P, T, gap, d, 0.15, [], i, 0.2); if (!q) continue; n++; if (q.s > d.s0 - 0.15 && q.s < d.s1 + 0.15) fail('a clog before the door', d.id); for (const k of T.steps) if (k.o[0] === d.o[0] && k.o[1] === d.o[1] && q.s > k.s0 - 0.12 && q.s < k.s1 + 0.12 && k.d1 > 0.06) fail('a clog in the step', d.id, q.s, k.s0, k.s1); } if (n < D.length * 0.6) fail('few doors have room for the clogs', n, D.length); console.log(`feasts: room beside ${n} of ${D.length} doors`); }
  // ---- sold only on the day
  for (const f of FSTALLS) { let n = 0; for (let d = 0; d < 366; d++) if (hoursOn(f.id, f, d).length) n++; if (n !== (f.feast === 'vin' ? 2 : 1) || stallOpen(f, 0)) fail('stall open on', n, 'days', f.id); if (!shopList(f.id, f.list, 9).length) fail('nothing to sell', f.id); }
  // ---- the shows: never more shells than slots, stars out before they reach the ground
  for (const id of ['juillet', 'sylvestre']) { const L = programme(id, 285), len = SHOW[id].len * 60, ev = []; let most = 0; if (L.length < 60) fail('a short show', id, L.length);
    for (const e of L) { const K = KIND[e.k], t = (e.H ? riseTime(e.H) : 0) + K[3] * (e.q < 0.5 ? 0.62 : 1) * 1.14; if (e.t + t > len + 6 || e.t < 0) fail('a shell outside the show', id, e.t); ev.push([e.t, 1], [e.t + t, -1]); if (e.H) { const life = K[3] * (e.q < 0.5 ? 0.62 : 1), y = e.H - sink(e.k, life); if (y < (id === 'juillet' ? 20 : 6)) fail('stars fall on the houses', e.k, e.H, y); } if (e.H && reach(e.k) * e.q > 95) fail('a burst too wide', e.k); }
    ev.sort((a, b) => a[0] - b[0]); let n = 0; for (const q of ev) most = Math.max(most, n += q[1]); console.log(`${id}: ${L.length} shells in ${(len / 60).toFixed(0)} min, ${most} in the air at most`); if (most > 40) fail('more in the air than there are slots', id, most); }
  console.log(`feasts: ${Object.keys(FEAST).length} in the year, ${C.length} cords over the streets (lowest ${low.toFixed(1)} m clear), ${S.length} things on the ground`);
}
