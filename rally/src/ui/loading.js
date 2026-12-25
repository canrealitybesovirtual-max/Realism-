// Loading screen: the stage map (route, splits, numbered slow corners, elevation profile) to study while
// the stage loads, the steps with a progress bar, and the timings of each step (logged to the console:
// the loading-speed work in docs/NEXT.md E4 is measured with them).
import { el, ensureStyle } from './panel.js';
import { drawStageMap } from './map.js';

const CSS = `#loading{position:fixed;inset:0;z-index:8;display:grid;grid-template-columns:minmax(260px,340px) 1fr;gap:22px;padding:clamp(14px,3vw,34px);background:radial-gradient(ellipse 90% 70% at 70% 0%,#1f2b38 0%,#0a0e13 60%,#05070a 100%);color:var(--ink,#eef1f4);font:14px/1.45 var(--font,system-ui);animation:ui-fade .25s ease both}
#loading[hidden]{display:none}#loading.out{animation:ui-out .35s ease both}
#loading h1{margin:0;font:italic 900 32px/1.05 var(--font,system-ui);text-transform:uppercase;letter-spacing:.03em}
#loading .meta{color:var(--ink-2,#b8c2cc);margin:6px 0 16px}#loading .code{font:12px var(--mono,monospace);color:var(--mute,#7c8996);word-break:break-all}
#loading .bar{height:6px;border-radius:3px;background:#1d2630;overflow:hidden;margin:18px 0 8px}#loading .bar u{display:block;height:100%;width:100%;background:linear-gradient(90deg,var(--accent,#ffc21a),var(--accent-2,#ff5a36));transform-origin:left;transform:scaleX(0);transition:transform .4s var(--ease,ease)}
#loading .step{font-weight:700}#loading .legend{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;margin-top:18px;font-size:12.5px;color:var(--ink-2,#b8c2cc)}
#loading .legend i{display:inline-block;width:12px;height:12px;border-radius:50%;margin-top:3px}
#loading .stats{margin-top:16px;font:12.5px var(--mono,monospace);color:var(--ink-2,#b8c2cc)}
#loading canvas{width:100%;height:100%;min-height:0;background:#0b0f14;border:1px solid var(--line,#26313c);border-radius:var(--r-l,16px)}
@media (max-width:760px){#loading{grid-template-columns:1fr;grid-template-rows:auto 1fr}#loading .legend{display:none}}
@keyframes ui-out{to{opacity:0;visibility:hidden}}`;

export class LoadingScreen {
  constructor() {
    ensureStyle(); document.head.append(el('style', { textContent: CSS }));
    this.t0 = performance.now(); this.times = {}; this.last = this.t0;
    this.title = el('h1', { textContent: 'Loading stage' }); this.meta = el('div', { className: 'meta' }); this.code = el('div', { className: 'code' });
    this.u = el('u'); this.step = el('div', { className: 'step', role: 'status', 'aria-live': 'polite' }); this.stats = el('div', { className: 'stats' });
    this.cv = el('canvas', { 'aria-label': 'Stage map' });
    const leg = (c, t) => [el('i', { style: { background: c } }), el('span', { textContent: t })];
    this.root = el('div', { id: 'loading' },
      el('div', {}, this.title, this.meta, this.code, el('div', { className: 'bar' }, this.u), this.step, this.stats,
        el('div', { className: 'legend' }, leg('#3ecf6e', 'Start'), leg('#58a6ff', 'Splits (timed)'), leg('#ff5a4f', 'Finish, hairpins'), leg('#ff7b3a', 'Grade 1 corners'), leg('#ffb23a', 'Grade 2'), leg('#ffd84a', 'Grade 3'))),
      this.cv);
    document.body.appendChild(this.root);
  }
  stage(world, code, km) {
    const B = { forest: 'Forest gravel', snow: 'Snow forest', mountain: 'Mountain roads', desert: 'Desert', mud: 'Muddy countryside', tarmac: 'Tarmac roads', interstate: 'Interstate' };
    this.title.textContent = (B[world.biome] || world.biome) + ' · ' + km.toFixed(1) + ' km';
    this.meta.textContent = `Seed ${world.seedText} · ${world.weather}`; this.code.textContent = code;
  }
  map(m) { this.m = m; drawStageMap(this.cv, m); this.stats.textContent = `${m.corners.length} slow corners (grade 3 or tighter) · ${Math.round(m.maxY - m.minY)} m height range`; }
  // a loading step finished: name it, record how long it took, move the bar
  mark(name, frac, next) {
    const now = performance.now(); this.times[name] = Math.round(now - this.last); this.last = now;
    if (next) this.step.textContent = next;
    this.u.style.transform = `scaleX(${Math.min(1, frac)})`;
  }
  get total() { return Math.round(performance.now() - this.t0); }
  hide() {
    if (this.root.hidden || this.root.classList.contains('out')) return;
    this.mark('first frames', 1); this.times.total = this.total;
    console.info('load timings (ms)', JSON.stringify(this.times));
    this.root.classList.add('out'); setTimeout(() => { this.root.hidden = true; }, 400);
  }
}
