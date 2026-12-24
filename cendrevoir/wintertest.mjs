// Checks for the winter (node test.mjs): October stays dry and unfrozen; how much snow the winters bring, no jumps; a clock
// jump ends where living through it ends; the maps, ledges and icicles; the Advent garlands and dates.
import { settleSnow, stepSnow, fresh, airT, snowShare, fallRate } from './coldmodel.mjs';
import { snowSite, snowHeights, snowCaps, capList, eaveIce } from './snowplan.mjs';
import { planHeaps, CLEAR } from './snowheaps.mjs';
import { floeK } from './floes.mjs';
import { adventOn, chaletsOn, garlands, FIR } from './advent.mjs';
import { MODES, MODE_LEVEL, LEVELS } from './climate.mjs';
import { dayOf, dateOf } from './season.mjs';
export function testWinter(P, T, fail) {
  const D = (y, m, d) => dayOf(y, m, d), o = settleSnow(2026, 1140); if (o.sn || o.rs || o.fd || o.fz > 0.01 || o.ic) fail('snow or ice on 2 October', JSON.stringify(o));
  for (let d = D(2027, 5, 10); d < D(2027, 9, 25); d += 3) { const s = settleSnow(2026, d * 1440 + 420); if (s.sn > 0 || s.rs > 0 || s.fd > 0.2) fail('winter in summer', dateOf(d).d, dateOf(d).m); }
  if (snowShare(-3) !== 1 || snowShare(4) !== 0 || fallRate(1) > 0.06 || fallRate(0.3) > 0.02) fail('how fast it snows');
  let days = 0, max = 0; for (const seed of [2026, 3, 11]) for (let d = D(2026, 11, 15); d < D(2027, 3, 15); d++) { const s = settleSnow(seed, d * 1440 + 720); if (s.sn > 0.01) days++; max = Math.max(max, s.sn); for (const k in s) if (!Number.isFinite(s[k]) || s[k] < 0) fail('winter', k, s[k]); }
  days /= 3; if (days < 6 || days > 60 || max < 0.05 || max > 0.45) fail('snow in a winter:', days, 'days,', max, 'm');           // the plain by Colmar: about 25 days, seldom over a foot
  // heavy snow for six hours, then two mild days: it piles up, never by jumps, slides, melts and is gone
  { const s = fresh(), e = { T: -3, I: 0.9, S: 0.9, R: 0, sun: 0, wind: 2, day: 0, night: 1, fog: 0, over: 1 }; let q = 0; for (let m = 0; m < 360; m += 3) { stepSnow(s, e, 3); if (s.sn < q || s.sn - q > 0.006) fail('snow jumps', s.sn - q); q = s.sn; }
    if (s.sn < 0.12 || s.sn > 0.4) fail('six hours of heavy snow', s.sn); Object.assign(e, { T: 9, I: 0, S: 0, sun: 0.7, night: 0, over: 0.2 }); let slush = 0; for (let m = 0; m < 5760; m += 3) { stepSnow(s, e, 3); slush = Math.max(slush, s.slush); } if (s.sn > 0.001 || s.rs > 0.001 || slush < 0.2) fail('the thaw', s.sn, s.rs, slush); }
  if (MODES.length !== MODE_LEVEL.length || MODES[5] !== 'Dry' || MODE_LEVEL.some(i => i !== null && !LEVELS[i]) || !LEVELS[MODE_LEVEL[6]].snow) fail('weather modes (old saves keep their number)');
  // the maps
  const s = snowSite(P, T), h = snowHeights(P, T), at = (x, z) => s.data[s.at(x, z)] / 100; for (const v of h.data) if (!Number.isFinite(v)) { fail('snow heights'); break; }
  if (Math.abs((h.at(0, -62) ?? 9)) > 0.05 || Math.abs((h.at(-60, -6.4) ?? 9) - P.CANAL.yWharf) > 0.1) fail('the ground under the snow', h.at(0, -62), h.at(-60, -6.4));
  if (!(at(0, -62) > 0.3)) fail('no snow on the square', at(0, -62));
  // the ploughed ways are bare, a path leads to them from the courts; heaps stand on the ground, clear of doors, benches and the ploughed strip
  for (const [x, z] of [[0, -60], [0, 40], [-78, 60], [40, -54.5], [60, 14.8]]) if (s.data[s.at(x, z) + 3] < 200) fail('not ploughed', x, z); if (s.data[s.at(24.6, 50.4) + 1] < 120) fail('no path into the east court');
  { const H = planHeaps(P, T, h, s); if (H.length < 90 || H.length > 260) fail('snow heaps', H.length); for (const [x, y, z, r] of H) { if (![x, y, z, r].every(Number.isFinite) || r > 1.2) fail('heap', x, y, z, r); if (y < 1) { const g = h.at(x, z); if (g === null || Math.abs(g - y) > 0.01) fail('heap off the ground', x, z); if (s.data[s.at(x, z) + 3] > 120) fail('heap on a cleared way', x, z); }
      for (const b of P.BENCHES) if (Math.hypot(b.p[0] - x, b.p[1] - z) < r * 0.6 + 0.3 && y < 1) fail('heap on a bench', x, z); }
    console.log(`snow heaps: ${H.length}`); }
  { const e = { T: 6, S: 0, R: 0, sun: 0.3, wind: 0.1, fog: 0, h: 12, over: 0.5 }, c = fresh(); c.fd = 9; c.sn = 0.1; c.tr = 0.8; let top = 0; for (let m = 0; m < 4320; m += 5) { stepSnow(c, e, 5); top = Math.max(top, floeK(c)); if (!(c.hp >= 0 && c.fl >= 0 && c.fl <= 1)) { fail('heaps or floes out of range', c.hp, c.fl); break; } if (m === 600 && c.hp < c.sn * 0.5) fail('the heaps melt first'); } if (top < 0.3 || floeK(c) > 0.05) fail('ice floes in a thaw', top, floeK(c)); if (floeK(o) !== 0) fail('floes in October'); }
  let tris = 0; for (const c of snowCaps(capList(T)).values()) { tris += c.p.length / 9; for (const v of c.p) if (!Number.isFinite(v)) { fail('snow ledge NaN'); break; } } if (tris < 60000 || tris > 240000) fail('snow on the ledges', tris);
  const ice = eaveIce(T); if (ice.length < 2000 || ice.length > 9000) fail('icicles', ice.length);
  // Advent: from the Friday before the first Sunday to Epiphany, the chalets to New Year's Eve; garlands over head height and clear of windows
  if (adventOn(0) || adventOn(D(2026, 11, 25)) || !adventOn(D(2026, 11, 28)) || !adventOn(D(2027, 1, 5)) || adventOn(D(2027, 1, 8)) || !chaletsOn(D(2026, 12, 18)) || chaletsOn(D(2027, 1, 2))) fail('Advent dates');
  const G = garlands(P, T); if (G.length < 10) fail('garlands', G.length); for (const g of G) for (const e of [g.a, g.b]) { if (e[1] < 4.2) fail('garland too low', g.way, e[1]); }
  if (T.plots.some(p => Math.hypot(Math.max(0, Math.abs(FIR.x - p.cx) - p.w / 2), Math.max(0, Math.abs(FIR.z - p.cz) - p.d / 2)) < 3)) fail('the fir stands against a house');
  console.log(`winter: ${days.toFixed(0)} days with snow, ${(max * 100).toFixed(0)} cm at most, ${(tris / 1000).toFixed(0)}k triangles on the ledges, ${ice.length} icicles, ${G.length} garlands; 7 January 2027 at noon ${airT(2026, D(2027, 1, 7) * 1440 + 720).toFixed(0)} degrees`);
}
