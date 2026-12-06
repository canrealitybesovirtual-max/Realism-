// Saved stage times (localStorage). One record per stage and car: the key is the full stage code
// (seed + modifiers + GEN_VERSION, src/gen/world.js worldCode: a different layout never mixes times)
// plus the car id. Each record keeps the history of runs; the best time and the top ten come from it.
//
//   recordRun(code, car, run)  saves a run, returns { rank (1 = best), prevBest (run | null), newBest, top, count }
//   topRuns(code, car, n)      the n fastest runs, fastest first
//   bestRun(code, car)         the fastest run or null
//   bestsByCar(code)           [{ car, run }] the best run of every car on that stage, fastest first
//   run: { date (ms), time (s, penalties included), splits: [s], pen (s), resets, jump (bool), car,
//          setup (text), assists (text), dmg (0..1), avg (m/s), mp (bool) }
const PREFIX = 'rally.times.v1|';   // v1: the flying finish 280 m before the end of the road (src/stage/finish.js)
const KEEP = 60;                    // runs kept per stage and car: the top ten always, then the newest

let store = globalThis.localStorage;
export const useStore = s => { store = s; };   // tests (Node)
export const timesKey = (code, car) => PREFIX + code + '|' + (car || 'fabia');
function load(code, car) {
  try { const o = JSON.parse(store?.getItem(timesKey(code, car)) || 'null'); if (o && Array.isArray(o.runs)) return { runs: o.runs.filter(r => r && Number.isFinite(r.time) && r.time > 0) }; } catch { /* corrupt: start again */ }
  return { runs: [] };
}
const byTime = (a, b) => a.time - b.time || a.date - b.date;
export const topRuns = (code, car, n = 10) => load(code, car).runs.slice().sort(byTime).slice(0, n);
export const bestRun = (code, car) => topRuns(code, car, 1)[0] || null;
export function recordRun(code, car, run) {
  const rec = load(code, car), prevBest = rec.runs.slice().sort(byTime)[0] || null;
  const r = { date: Date.now(), ...run, car: car || 'fabia', time: +run.time.toFixed(3) };
  rec.runs.push(r);
  if (rec.runs.length > KEEP) {   // drop the oldest runs outside the top ten
    const top = new Set(rec.runs.slice().sort(byTime).slice(0, 10));
    while (rec.runs.length > KEEP) { const i = rec.runs.findIndex(x => !top.has(x)); if (i < 0) break; rec.runs.splice(i, 1); }
  }
  try { store?.setItem(timesKey(code, car), JSON.stringify(rec)); } catch { /* storage full / private mode: this session only */ }
  const sorted = rec.runs.slice().sort(byTime);
  return { run: r, rank: sorted.indexOf(r) + 1, prevBest, newBest: !prevBest || r.time < prevBest.time, top: sorted.slice(0, 10), count: rec.runs.length };
}
export function bestsByCar(code) {
  const out = [], pre = PREFIX + code + '|';
  try { for (let i = 0; i < (store?.length || 0); i++) { const k = store.key(i); if (k?.startsWith(pre)) { const car = k.slice(pre.length), run = bestRun(code, car); if (run) out.push({ car, run }); } } } catch { /* no storage */ }
  return out.sort((a, b) => byTime(a.run, b.run));
}
export const fmtTime = t => { const c = Math.round(Math.max(0, t) * 100); return `${Math.floor(c / 6000)}:${((c % 6000) / 100).toFixed(2).padStart(5, '0')}`; };
export const fmtDelta = d => (d < 0 ? '−' : '+') + Math.abs(d).toFixed(2);
