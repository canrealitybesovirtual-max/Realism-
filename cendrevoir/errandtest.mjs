// The notebook's plan over three years (from test.mjs): every day has 2 to 4 notes that can be done that day, by doors,
// rooms, goods and names that exist; the addresses are the enamel numbers; the replies come on a working day.
import * as E from './errandplan.mjs';
import { known, specOf, finished } from './goods.mjs';
import { dateOf, holiday } from './season.mjs';

export function testErrands(P, T, fail) {
  const homes = E.homesOf(P, T), ids = new Set(T.interiors.map(I => I.id)), leaf = new Set(T.interiors.map(I => I.leaf?.door)), kinds = {}, seen = new Set(); let n = 0;
  if (homes.length < 50) fail('homes with a number and a door', homes.length); if (new Set(homes.map(h => h.num + h.way)).size !== homes.length) fail('two homes at one address');
  for (const h of homes) if (!leaf.has(h.door)) fail('a home whose door does not open', h.door);
  for (let d = 0; d < 1100; d++) {
    const L = E.dayErrands(d, P, homes); if (L.length < 2 || L.length > 4) fail('notes on day ' + d, L.length); if (JSON.stringify(L) !== JSON.stringify(E.dayErrands(d, P, homes))) fail('a day is not the same twice', d);
    if (new Set(L.map(e => e.h?.door ?? e.kind)).size !== L.length) fail('two notes in one place', d);
    for (const e of L) { n++; kinds[e.kind] = (kinds[e.kind] ?? 0) + 1; seen.add(e.n); const it = { n: e.n, from: e.shop ? P.SHOPS[e.shop].title : '' };
      if (e.shop) { if (!E.openOn(P, e.shop, d)) fail('its shop is shut', [d, e.shop]); const p = E.sells(P, e.shop, e.n, d); if (!p) fail('not sold that day', [d, e.n]); if (e.pay < p) fail('it costs you money', [e.n, p, e.pay]); if (!known(it) || finished(it)) fail('no model for', e.n); }
      if (e.kind === 'book' && !E.openOn(P, 'bibliotheque', d)) fail('the library is shut', d); if (e.to.room && !ids.has(e.to.room)) fail('no such room', e.to.room); if (e.gift && !known({ n: e.gift[0], from: e.gift[1] })) fail('no model for the gift', e.gift[0]); if (!e.pay && !e.gift) fail('an empty envelope', e.id);
      if (e.to.step && !E.atTarget(e, e.to.step[0] + e.to.n[0] * 0.5, e.to.y + 0.01, e.to.step[1] + e.to.n[1] * 0.5, null)) fail('its own doorstep is not the target', e.id); } }
  for (const id of new Set([...E.TEMPLATES.DOOR.map(t => t[1]), ...E.TEMPLATES.SLATE.map(t => t[1]), ...E.TEMPLATES.BOARD.map(b => b.shop), 'antiquaire'])) if (!P.SHOPS[id].stall && !T.interiors.find(I => I.id === id)?.staff) fail('a shop without a counter: nothing can be bought there', id);
  for (const t of E.TEMPLATES.DOOR) if (!seen.has(t[0])) fail('never asked for in three years', t[0]);
  for (const k of ['door', 'slate', 'board', 'book', 'letter']) if (!kinds[k]) fail('no errand of kind', k);
  if (E.CARDS.length !== 12 || E.LEAVES.length !== 10 || E.PLACES.some(p => p[2].room && !ids.has(p[2].room))) fail('the collections'); if (specOf({ k: '~letter' }).f !== 'sheet' || specOf({ k: '~card' }).f !== 'sheet') fail('the letter and the card');
  for (let d = 0; d < 400; d++) { const r = E.replyDay(d); if (r <= d || r > d + 5 || dateOf(r).wd === 0 || holiday(r)) fail('the postman', [d, r]); } for (const p of E.PEOPLE) for (const t of E.TOPICS) for (let d = 0; d < 9; d++) if (E.replyOf({ to: p.id, l: t.id, d }).fr.some(x => !x)) fail('an empty reply');
  console.log(`errands: ${homes.length} homes, ${(n / 1100).toFixed(1)} notes a day (${Object.entries(kinds).map(([k, v]) => k + ' ' + v).join(', ')}), ${seen.size} different things asked for`);
}
