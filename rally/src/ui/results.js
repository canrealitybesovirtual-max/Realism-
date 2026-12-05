// Results screen after the finish (solo): stage time against the best and par, split times, the prize
// money line by line (src/car/setup.js award(): credited to the wallet, the car's damage carried to the
// garage), the wallet and the repair bill, then restart / garage / quit.
import { Modal, el, icon } from './panel.js';
import { award, prize } from '../car/setup.js';

const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const money = v => '$' + Math.round(v).toLocaleString('en-US');
const CSS = `.ui-res-time{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}.ui-res-time b{font:italic 900 48px/1 var(--font,system-ui);letter-spacing:.02em}
.ui-res-time .best{font:800 12px var(--font,system-ui);letter-spacing:.14em;text-transform:uppercase;padding:4px 8px;border-radius:6px;background:var(--ok,#3ecf6e);color:#04140a;animation:ui-pop .4s .3s var(--ease,ease) both}
.ui-res-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;margin:14px 0}
.ui-res-grid div{padding:8px 12px;background:#0a0e12;border:1px solid var(--line,#26313c);border-radius:var(--r-m,10px)}.ui-res-grid span{display:block;font:700 10.5px var(--font,system-ui);letter-spacing:.12em;text-transform:uppercase;color:var(--mute,#7c8996)}.ui-res-grid b{font:700 16px var(--mono,monospace)}
.ui-res-pay{display:grid;grid-template-columns:1fr auto;gap:6px 16px;padding:12px 14px;background:#0a0e12;border:1px solid var(--line,#26313c);border-radius:var(--r-m,10px)}
.ui-res-pay>*{animation:ui-pop .35s var(--ease,ease) both}.ui-res-pay em{font:600 14px var(--mono,monospace);font-style:normal;text-align:right;color:var(--ok,#3ecf6e)}
.ui-res-pay .sum{border-top:1px solid var(--line-2,#34424f);padding-top:8px;font-weight:800;color:var(--ink,#eef1f4)}.ui-res-pay em.sum{font-size:18px}`;

let modal = null;
// r: { finished, time, best, newBest, par, km, resets, damage, splits: [{ s, t }], noPrize?: reason }
// h: { restart(), garage(), quit() }
export function showResults(r, h) {
  if (!modal) { modal = new Modal('uiResults', 'Stage results', null, { iconName: 'trophy', wide: true }); document.head.append(el('style', { textContent: CSS })); }
  modal.onClose = h.onClose;
  const p = r.noPrize ? { ...prize(r), lines: [], earned: 0 } : award(r);
  const lines = p.lines.flatMap((l, i) => [el('span', { textContent: l.label, style: { animationDelay: (0.15 + i * 0.12) + 's' } }), el('em', { textContent: '+' + money(l.amount), style: { animationDelay: (0.15 + i * 0.12) + 's' } })]);
  const d = 0.15 + p.lines.length * 0.12;
  modal.body.replaceChildren(
    el('div', { className: 'ui-res-time' }, el('b', { textContent: r.finished ? fmt(r.time) : 'DNF' }), r.newBest ? el('span', { className: 'best', textContent: 'New best' }) : null),
    el('div', { className: 'ui-res-grid' },
      el('div', {}, el('span', { textContent: 'Best' }), el('b', { textContent: r.best ? fmt(r.best) : '-' })),
      el('div', {}, el('span', { textContent: 'Par' }), el('b', { textContent: r.par ? fmt(r.par) : '-' })),
      ...(r.splits || []).map((sp, i) => el('div', {}, el('span', { textContent: `Split ${i + 1} (${(sp.s / 1000).toFixed(1)} km)` }), el('b', { textContent: fmt(sp.t) }))),
      el('div', {}, el('span', { textContent: 'Resets' }), el('b', { textContent: String(r.resets || 0) }))),
    el('h3', { textContent: 'Prize money' }),
    r.noPrize ? el('div', { className: 'muted', textContent: r.noPrize }) : el('div', { className: 'ui-res-pay' }, ...lines,
      el('span', { className: 'sum', textContent: 'Earned', style: { animationDelay: d + 's' } }), el('em', { className: 'sum', textContent: money(p.earned), style: { animationDelay: d + 's' } }),
      el('span', { textContent: 'Wallet', style: { animationDelay: d + 0.1 + 's' } }), el('em', { textContent: money(p.money), style: { color: 'var(--ink,#eef1f4)', animationDelay: d + 0.1 + 's' } }),
      p.repair > 0 ? el('span', { textContent: 'Repairs due (garage)', style: { animationDelay: d + 0.2 + 's' } }) : null, p.repair > 0 ? el('em', { textContent: money(p.repair), style: { color: 'var(--bad,#ff5a4f)', animationDelay: d + 0.2 + 's' } }) : null),
    el('div', { className: 'row' },
      el('button', { className: 'go', id: 'resRestart', onclick: () => { modal.close(); h.restart(); } }, icon('restart'), 'Drive again'),
      el('button', { id: 'resGarage', onclick: () => { modal.suspended = true; h.garage({ onClose: () => { modal.suspended = false; modal.root.querySelector('#resGarage')?.focus(); } }); } }, icon('wrench'), 'Garage'),
      el('button', { id: 'resQuit', onclick: () => h.quit() }, icon('quit'), 'Quit to menu')));
  modal.closeBtn.textContent = 'Close';
  modal.open(); modal.root.querySelector('#resRestart')?.focus();
  return p;
}
export const resultsOpen = () => !!modal?.isOpen;
