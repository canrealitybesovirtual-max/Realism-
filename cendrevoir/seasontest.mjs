// Checks for the calendar and the year (node test.mjs): dates, clock changes, feasts and moon against the almanac; the 2nd
// of October stays as it was modelled; no curve jumps from one day to the next; shops and market by the calendar.
import * as S from './season.mjs';
import { hoursOn, shopList, stallList } from './seasonshop.mjs';
import { newsGaps, edition } from './newsyear.mjs';
import { moonPhase } from './calendar.mjs';
import { sunTimes } from './daytime.mjs';
export function testSeasons(P, fail) {
  const D = (y, m, d) => S.dayOf(y, m, d), is = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail('calendar:', what, a, 'not', b); };
  is([D(2026, 10, 2), D(2027, 1, 1), D(2028, 2, 29)], [0, 91, 515], 'day numbers'); is([S.dateOf(0).wd, S.dateOf(91).wd, S.dateOf(0).sd, S.dateOf(515).sd], [5, 5, 275, 59], 'weekdays');
  is([S.tzOf(D(2026, 10, 24)), S.tzOf(D(2026, 10, 25), 600), S.tzOf(D(2027, 3, 27)), S.tzOf(D(2027, 3, 28), 600)], [2, 1, 1, 2], 'clock changes');
  is([S.easter(2027), S.easter(2028), S.easter(2030)], [[3, 28], [4, 16], [4, 21]], 'Easter'); is([S.holiday(D(2027, 5, 6)), S.holiday(D(2027, 5, 17)), S.holiday(D(2026, 12, 26)), S.holiday(0)], ['Ascension', 'Lundi de Pentecôte', 'Saint-Étienne', ''], 'feasts');
  // the moon: new on 10 October 2026, full on the 26th; new on 6 February 2027
  if (moonPhase(8).lit > 0.03 || moonPhase(24).lit < 0.97 || moonPhase(D(2027, 2, 6)).lit > 0.03 || !moonPhase(15).waxing || moonPhase(30).waxing) fail('the moon is not where the almanac has it', moonPhase(8), moonPhase(24));
  const w = sunTimes(355), s = sunTimes(172); if (Math.abs(w.down - w.up - 499) > 12 || Math.abs(s.down - s.up - 965) > 14) fail('length of the shortest and longest day', w, s);
  // 2 October as drawn: full crowns in their own colours, every small thing as it stands
  const o = S.seasonOf(0); for (const k of S.SPECIES) if (o.leaf[k] !== 1 || o.leafc[k].w !== 0) fail('2 October changes the', k); if (o.litter !== 1 || o.wood.w || o.vine.w || o.sward.w || o.fog !== 1 || o.vineLeaf !== 1 || o.woodLeaf !== 1) fail('2 October changes the land');
  for (const k of ['geranium', 'pumpkin', 'conker', 'mushroom', 'mum', 'aster', 'pad', 'lily', 'web', 'butterfly', 'wasp', 'bat', 'moth', 'starling', 'smoke', 'song', 'crop', 'weed', 'windfall', 'apples', 'seedball', 'acorn', 'limenut', 'frog', 'parasol']) if (Math.abs(o.amt[k] - 1) > 1e-6) fail('2 October is not as drawn:', k, o.amt[k]);
  // smooth: nothing jumps overnight (storks and the brood fly by themselves)
  let q = S.seasonOf(0); for (let d = 1; d <= 400; d++) { const n = S.seasonOf(d); for (const k of S.SPECIES) if (Math.abs(n.leaf[k] - q.leaf[k]) > 0.09) fail('leaves jump', k, d); for (const k in n.amt) if (Math.abs(n.amt[k] - q.amt[k]) > (k === 'lily' ? 0.4 : 0.36)) fail('jumps overnight', k, d, q.amt[k], n.amt[k]); q = n; }
  if (S.seasonOf(D(2027, 1, 15)).leaf.plane !== 0 || S.seasonOf(D(2027, 1, 15)).storks || S.seasonOf(D(2027, 4, 1)).storks !== 3 || S.seasonOf(D(2027, 9, 10)).storks) fail('January in leaf, or the storks out of season');
  // the market every Friday and Saturday morning but on a feast; the feast days shut
  // while the boat hire is laid up the tabac sells the fishing permit, so one can be had on every working day of the year
  for (let d = 0; d < 366; d++) { const has = id => { const L = P.SHOPS[id].list, b = Array.isArray(L) ? L : P.SIGNS[L].list; return hoursOn(id, { id, ...P.SHOPS[id] }, d).length > 0 && shopList(id, b, d).some(r => r[0] === 'PECHE 1 JOUR'); }; if (!S.deadDay(d) && !has('barques') && !has('tabac')) { fail('no fishing permit to be had on day', d, S.dateOf(d)); break; } }
  let f = 0; for (let d = 0; d < 366; d++) { const t = S.dateOf(d), up = S.marketUp(d, 600); if (up !== ((t.wd === 5 || t.wd === 6) && !S.holiday(d))) fail('market on the wrong day', d); f += up; }
  const SH = id => ({ id, ...P.SHOPS[id] }), open = (id, d) => hoursOn(id, SH(id), d).length > 0; if (open('epicerie', D(2026, 12, 25)) || open('cafe', D(2027, 1, 1)) || !open('cafe', D(2026, 11, 11)) || open('pharmacie', D(2026, 11, 11)) || open('barques', D(2027, 1, 20)) || !open('barques', 0)) fail('shops open on the wrong days');
  for (const id in P.SHOPS) { const L = P.SHOPS[id].list, b = Array.isArray(L) ? L : P.SIGNS[L].list; if (shopList(id, b, 0) !== b) fail('2 October changes the price list of', id); for (let d = 0; d < 366; d += 3) { const l = shopList(id, b, d).filter(r => /^\d+,\d\d$/.test(r[1])); if (l.length > 10 || new Set(l.map(r => r[0])).size !== l.length) { fail('a list too long for the panel, or a thing on it twice', id, d); break; } } }
  for (const m of P.MARKET) if (stallList(m.kind, P.MARKET_LISTS[m.kind], 0) !== P.MARKET_LISTS[m.kind]) fail('2 October changes the stall', m.kind);
  if (newsGaps().length || edition(0)) fail('days without a newspaper', newsGaps());
  console.log(`year: ${f} market days, ${S.SPECIES.length} kinds of tree, winter day ${((w.down - w.up) / 60).toFixed(1)} h, summer day ${((s.down - s.up) / 60).toFixed(1)} h`);
}
