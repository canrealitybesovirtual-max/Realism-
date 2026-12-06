// Results screen after the finish (desktop; the headset shows the same in src/xr/vrresults.js): the stage
// time against the personal best (NEW BEST), the split times against the best run's, penalties,
// damage, average speed, the prize money line by line (already credited by main.js: src/car/setup.js
// award()), the top ten runs on this stage with this car (src/stage/times.js), and in multiplayer the
// room's results. Buttons: restart, next stage, garage, main menu.
import { Modal, el, icon } from './panel.js';
import { fmtTime as fmt, fmtDelta } from '../stage/times.js';

const money = v => '$' + Math.round(v).toLocaleString('en-US');
const date = ms => { const d = new Date(ms); return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); };
const CSS = `.ui-res-head{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap;margin:-4px 0 12px}.ui-res-head .muted{font-family:var(--mono,monospace);word-break:break-all}
.ui-res-time{display:flex;align-items:center;gap:14px;flex-wrap:wrap}.ui-res-time b{font:italic 900 52px/1 var(--font,system-ui);letter-spacing:.02em}
.ui-res-chip{font:800 13px var(--font,system-ui);letter-spacing:.12em;text-transform:uppercase;padding:5px 10px;border-radius:7px;background:#1a222b;color:var(--ink-2,#b8c2cc)}
.ui-res-chip.best{background:var(--ok,#3ecf6e);color:#04140a;animation:ui-pop .4s .3s var(--ease,ease) both;box-shadow:0 0 24px #3ecf6e55}
.ui-res-chip.up{background:#ff5a4f22;color:var(--bad,#ff5a4f)}.ui-res-chip.down{background:#3ecf6e22;color:var(--ok,#3ecf6e)}
.ui-res-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:14px 0}
.ui-res-grid div{padding:8px 12px;background:#0a0e12;border:1px solid var(--line,#26313c);border-radius:var(--r-m,10px)}.ui-res-grid span{display:block;font:700 10.5px var(--font,system-ui);letter-spacing:.12em;text-transform:uppercase;color:var(--mute,#7c8996)}.ui-res-grid b{font:700 16px var(--mono,monospace)}.ui-res-grid i{font:600 12px var(--mono,monospace);font-style:normal;margin-left:6px}
.ui-res-cols{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:16px;align-items:start}@media (max-width:720px){.ui-res-cols{grid-template-columns:1fr}}
.ui-res-tab{width:100%;border-collapse:collapse;font:13px var(--mono,monospace)}.ui-res-tab td{padding:5px 8px;border-bottom:1px solid var(--line,#26313c)}.ui-res-tab td:first-child{color:var(--mute,#7c8996);width:2.2em}.ui-res-tab td.r{text-align:right}
.ui-res-tab tr.me td{background:#ffc21a1a;color:var(--ink,#eef1f4)}.ui-res-tab tr.me td:first-child{box-shadow:inset 3px 0 0 var(--accent,#ffc21a);color:var(--accent,#ffc21a)}
.ui-res-pay{display:grid;grid-template-columns:1fr auto;gap:6px 16px;padding:12px 14px;background:#0a0e12;border:1px solid var(--line,#26313c);border-radius:var(--r-m,10px)}
.ui-res-pay>*{animation:ui-pop .35s var(--ease,ease) both}.ui-res-pay em{font:600 14px var(--mono,monospace);font-style:normal;text-align:right;color:var(--ok,#3ecf6e)}
.ui-res-pay .sum{border-top:1px solid var(--line-2,#34424f);padding-top:8px;font-weight:800;color:var(--ink,#eef1f4)}.ui-res-pay em.sum{font-size:18px}
.ui-res-up{color:var(--bad,#ff5a4f)}.ui-res-down{color:var(--ok,#3ecf6e)}`;

let modal = null, roomT = 0;
// r: the run (main.js finishRun): { time, newBest, prevBest, rank, count, top, splits: [{ s, t, best }], pen, resets,
//    jump, dmg, avg, par, km, stage, code, car, carName, prize: { lines, earned, money, repair } | null, noPrize, run }
// h: { restart(), next(), garage(o) | null, quit(), canRestart() -> true | reason, room() -> [rows] | null }
export function showResults(r, h) {
  if (!modal) { modal = new Modal('uiResults', 'Stage finished', null, { iconName: 'trophy', wide: true }); document.head.append(el('style', { textContent: CSS })); }
  modal.onClose = () => { clearInterval(roomT); h.onClose?.(); };
  const cell = (label, value, extra) => el('div', {}, el('span', { textContent: label }), el('b', { textContent: value }), extra || null);
  const delta = d => d == null ? null : el('i', { className: d < 0 ? 'ui-res-down' : 'ui-res-up', textContent: fmtDelta(d) });
  const vsBest = r.prevBest ? r.time - r.prevBest.time : null;
  const chip = r.newBest ? el('span', { className: 'ui-res-chip best', textContent: r.prevBest ? `New best  ${fmtDelta(vsBest)}` : 'New best' })
    : el('span', { className: 'ui-res-chip ' + (vsBest > 0 ? 'up' : 'down'), textContent: `${fmtDelta(vsBest)} to your best` });
  const pens = [r.resets ? `${r.resets} reset${r.resets > 1 ? 's' : ''} +${r.resets * 5} s` : '', r.jump ? 'jump start +10 s' : ''].filter(Boolean).join(' · ') || 'none';
  // top ten (this run highlighted)
  const top = el('table', { className: 'ui-res-tab' }, ...r.top.map((x, i) => el('tr', { className: x.date === r.run.date && x.time === r.run.time ? 'me' : '' },
    el('td', { textContent: String(i + 1) }), el('td', { textContent: fmt(x.time) }), el('td', { className: 'r', textContent: i ? '+' + (x.time - r.top[0].time).toFixed(2) : '' }),
    el('td', { className: 'r muted', textContent: date(x.date) }), el('td', { className: 'muted', textContent: [x.pen ? `+${x.pen} s` : '', x.mp ? 'MP' : ''].filter(Boolean).join(' ') }))));
  if (r.rank > 10) top.append(el('tr', { className: 'me' }, el('td', { textContent: String(r.rank) }), el('td', { textContent: fmt(r.time) }), el('td', { className: 'r', textContent: '+' + (r.time - r.top[0].time).toFixed(2) }), el('td', { className: 'r muted', textContent: 'this run' }), el('td')));
  // prize money
  const p = r.prize, lines = p ? p.lines.flatMap((l, i) => [el('span', { textContent: l.label, style: { animationDelay: (0.15 + i * 0.12) + 's' } }), el('em', { textContent: '+' + money(l.amount), style: { animationDelay: (0.15 + i * 0.12) + 's' } })]) : [];
  const d = 0.15 + (p ? p.lines.length : 0) * 0.12;
  const pay = !p ? el('div', { className: 'muted', textContent: r.noPrize || 'No prize money.' }) : el('div', { className: 'ui-res-pay' }, ...lines,
    el('span', { className: 'sum', textContent: 'Earned', style: { animationDelay: d + 's' } }), el('em', { className: 'sum', textContent: money(p.earned), style: { animationDelay: d + 's' } }),
    el('span', { textContent: 'Wallet', style: { animationDelay: d + 0.1 + 's' } }), el('em', { textContent: money(p.money), style: { color: 'var(--ink,#eef1f4)', animationDelay: d + 0.1 + 's' } }),
    p.repair > 0 ? el('span', { textContent: 'Repairs due (garage)', style: { animationDelay: d + 0.2 + 's' } }) : null, p.repair > 0 ? el('em', { textContent: money(p.repair), style: { color: 'var(--bad,#ff5a4f)', animationDelay: d + 0.2 + 's' } }) : null);
  // multiplayer: the room's results, refreshed while the panel is open
  const roomBox = el('div');
  const drawRoom = () => { const rows = h.room?.(); roomBox.replaceChildren(...(rows ? [el('h3', { textContent: 'Room results' }), el('table', { className: 'ui-res-tab' }, ...rows.map(x => el('tr', { className: x.me ? 'me' : '' }, el('td', { textContent: x.pos ? String(x.pos) : '' }), el('td', { textContent: x.name }), el('td', { className: 'r', textContent: x.text }))))] : [])); };
  drawRoom(); clearInterval(roomT); if (h.room) roomT = setInterval(drawRoom, 1000);
  const can = h.canRestart ? h.canRestart() : true;
  const btn = (id, ic, text, fn, cls = '') => el('button', { id, className: cls, onclick: fn }, icon(ic), text);
  const garageBtn = h.garage ? btn('resGarage', 'wrench', 'Garage', () => { modal.suspended = true; h.garage({ onClose: () => { modal.suspended = false; modal.root.querySelector('#resGarage')?.focus(); } }); }) : null;
  const restart = btn('resRestart', 'restart', can === true ? 'Restart' : 'Waiting for the host', () => { modal.close(); h.restart(); }, 'go'); restart.disabled = can !== true;
  modal.body.replaceChildren(
    el('div', { className: 'ui-res-head' }, el('div', {}, el('h3', { textContent: r.stage, style: { margin: 0 } }), el('div', { className: 'muted', textContent: `${r.code} · ${r.carName}` })), el('div', { className: 'muted', textContent: r.rank ? `#${r.rank} of ${r.count} runs` : '' })),
    el('div', { className: 'ui-res-time' }, el('b', { textContent: fmt(r.time) }), chip),
    el('div', { className: 'ui-res-grid' },
      r.prevBest ? cell(r.newBest ? 'Previous best' : 'Personal best', fmt(r.prevBest.time)) : cell('Personal best', fmt(r.time)),
      cell('Par', r.par ? fmt(r.par) : '-', r.par ? delta(r.time - r.par) : null),
      ...r.splits.map((sp, i) => cell(`Split ${i + 1} · ${(sp.s / 1000).toFixed(1)} km`, fmt(sp.t), delta(sp.best != null ? sp.t - sp.best : null))),
      cell('Average speed', r.avgText),
      cell('Penalties', pens),
      cell('Damage', `${Math.round(r.dmg * 100)} %`)),
    el('div', { className: 'ui-res-cols' },
      el('div', {}, el('h3', { textContent: `Your top 10 · ${r.carName}` }), top, roomBox),
      el('div', {}, el('h3', { textContent: 'Prize money' }), pay)),
    el('div', { className: 'row' }, restart, btn('resNext', 'play', 'Next stage', () => h.next()), garageBtn, btn('resQuit', 'quit', 'Main menu', () => h.quit())));
  modal.closeBtn.textContent = 'Close';
  modal.open(); (can === true ? restart : modal.root.querySelector('#resNext'))?.focus();
}
export const resultsOpen = () => !!modal?.isOpen;
export const closeResults = () => { if (modal?.isOpen) modal.close(); };
