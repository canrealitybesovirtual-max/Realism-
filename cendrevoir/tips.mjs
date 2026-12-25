// Cendrevoir: the first hour. Nobody reads a page of keys: the start card shows the six that matter and these small notes
// bring in the rest one at a time, when they are of use (the map once you have walked away from your door, the notebook a
// little later, the bag with the first thing you buy, the clock at dusk or in thick fog). Each is shown once ever, never
// over another message or an open panel, and not at all if you found the key yourself. No sound, nothing to dismiss.
const K = 'cdv.tips.v1';
export function makeTips(o) {
  let done = {}; try { done = JSON.parse(localStorage.getItem(K) || '{}') || {}; } catch { }
  const save = () => { try { localStorage.setItem(K, JSON.stringify(done)); } catch { } };
  const el = document.createElement('div'); el.id = 'tip';
  el.style.cssText = 'position:fixed;left:14px;bottom:18px;max-width:min(320px,max(180px,calc(50vw - 170px)));padding:9px 13px 10px;background:rgba(20,24,28,.74);border-left:3px solid #d9a441;border-radius:4px;font:13.5px/1.45 system-ui,sans-serif;color:#ece8df;opacity:0;transition:opacity .5s;pointer-events:none;z-index:3';
  if (o.touch) Object.assign(el.style, { left: '12px', bottom: 'auto', top: '84px', width: 'max-content', maxWidth: 'min(330px, calc(100vw - 24px), max(calc((100vh - 100vw) * 99), calc(100vw - 24px - (min(17vmin, 96px) + 4vmin) * 3)))' });   // the thumbs have the foot of the screen
  document.body.appendChild(el);
  const S = { t: 0, walked: 0, hold: 0, gap: 0, cur: null, el, done, on: true, lx: NaN, lz: NaN };
  const w = (pc, phone, xr) => () => o.xr() ? xr : o.touch ? phone : pc;
  const L = [
    { id: 'move', when: () => S.t > 1.2, over: () => S.walked > 5, dur: 14, say: w('W A S D to walk, Shift to run, the mouse to look round.', 'The round pad walks: push it to the rim to run. Drag anywhere else to look.', 'Left stick walks (click it to run), right stick turns.') },
    { id: 'use', when: () => S.walked > 3, dur: 8, say: w('E does whatever the line at the foot of the screen offers: doors, chairs, counters.', 'USE does whatever the line above it offers: doors, chairs, counters.', 'The trigger does whatever the line below offers: doors, chairs, counters.') },
    { id: 'home', when: () => S.walked > 12, dur: 10, say: () => 'Your flat is Quai Nord 11, on this quay between the butcher and the cheese shop. The town plan marks it “Chez vous”.' },
    { id: 'map', key: 'KeyN', when: () => S.walked > 28, dur: 8, say: w('N: the town plan. You are the red arrow on it.', 'MAP: the town plan. You are the red arrow on it.', 'Left trigger: the town plan. You are the red arrow on it.') },
    { id: 'book', key: 'KeyJ', when: () => S.walked > 80, dur: 9, say: w('J: your notebook. Look for notes on doors: people here need small things done.', 'NOTES: your notebook. Look for notes on doors: people here need small things done.', 'Hold X: your notebook. Look for notes on doors: people here need small things done.') },
    { id: 'bag', key: 'KeyB', when: () => o.bag() > S.bag0, dur: 8, say: w('B: your bag. What is in it can be eaten, read, put down or thrown.', 'BAG: what is in it can be eaten, read, put down or thrown.', 'X: your bag. What is in it can be eaten, read, put down or thrown.') },
    { id: 'time', key: 'BracketRight', when: () => S.walked > 40 && (o.dark() || o.fog()), dur: 9, say: w('Too dark or misty? ] moves the clock on half an hour, C opens the calendar.', 'Too dark or misty? Tap the clock for the calendar; TIME runs the day faster.', 'Too dark or misty? Y runs the day faster; hold it for the calendar.') },
    { id: 'sit', when: () => S.walked > 160, dur: 8, say: w('You can sit on any chair or bench. At a café table you are served.', 'You can sit on any chair or bench. At a café table you are served.', 'You can sit on any chair or bench. At a café table you are served.') },
  ];
  S.bag0 = o.bag();
  addEventListener('keydown', e => { const t = L.find(t => t.key === e.code); if (t && !done[t.id] && !o.waiting()) { done[t.id] = 1; save(); if (S.cur === t) S.hold = 0; } });
  S.update = (dt, pos) => {
    if (!S.on || o.waiting()) return;
    S.t += dt; const d = Math.hypot(pos.x - S.lx, pos.z - S.lz); if (d < 1) S.walked += d; S.lx = pos.x; S.lz = pos.z;
    if (S.cur) { if (S.cur.over?.() && S.hold > 1.5) S.hold = 1.5; if ((S.hold -= dt) <= 0) { S.cur = null; S.gap = 6; el.style.opacity = 0; } else if (S.xr) o.say(S.text, 0.5); return; }
    if ((S.gap -= dt) > 0 || o.busy()) return;
    for (const t of L) if (!done[t.id] && t.when()) { if (t.over?.()) { done[t.id] = 1; continue; } S.cur = t; S.hold = t.dur; S.text = t.say(); S.xr = o.xr(); done[t.id] = 1; save(); if (!S.xr) { el.textContent = S.text; el.style.opacity = 1; } break; }
  };
  return S;
}
