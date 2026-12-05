// Shared DOM helpers for the menu overlays (settings, credits, approved stages, pause): one style
// sheet, a modal panel with a title and a close button, keyboard / gamepad focus navigation.
const CSS = `
.ui-modal{position:fixed;inset:0;display:grid;place-items:center;background:#020406b8;z-index:20;animation:ui-fade var(--t-med,.3s) var(--ease,ease) both}
.ui-modal[hidden]{display:none}
.ui-panel [hidden],#prestage[hidden]{display:none!important}
.ui-panel{width:min(600px,94vw);max-height:88vh;overflow:auto;padding:22px 24px;background:var(--panel,#10151bf2);border:1px solid var(--line,#26313c);border-radius:var(--r-l,16px);box-shadow:var(--sh,0 18px 50px #000a);color:var(--ink,#eef1f4);font:var(--f-m,14px)/1.45 var(--font,system-ui,sans-serif);animation:ui-pop var(--t-med,.3s) var(--ease,ease) both;position:relative}
.ui-panel::before{content:"";position:absolute;left:0;top:0;right:0;height:3px;border-radius:var(--r-l,16px) var(--r-l,16px) 0 0;background:linear-gradient(90deg,var(--accent,#ffc21a) 0 40%,var(--accent-2,#ff5a36) 40% 55%,transparent 55%)}
.ui-panel.wide{width:min(980px,96vw)}
.ui-panel h2{display:flex;align-items:center;gap:10px;margin:0 0 14px;font:italic 900 var(--f-xl,24px)/1.1 var(--font,system-ui);letter-spacing:.04em;text-transform:uppercase}
.ui-panel h2 svg{width:24px;height:24px;color:var(--accent,#ffc21a)}
.ui-panel h3{margin:18px 0 6px;font:800 var(--f-s,12.5px)/1 var(--font,system-ui);letter-spacing:.14em;text-transform:uppercase;color:var(--ink-2,#b8c2cc)}
.ui-panel label{display:flex;justify-content:space-between;align-items:center;margin:9px 0;gap:12px;color:var(--ink-2,#b8c2cc)}
.ui-panel select,.ui-panel input[type=text]{background:#0a0e12;color:var(--ink,#eef1f4);border:1px solid var(--line-2,#34424f);border-radius:var(--r-s,6px);padding:6px 8px;font:inherit;width:200px}
.ui-panel input[type=range]{width:180px;accent-color:var(--accent,#ffc21a)}
.ui-panel input[type=checkbox]{width:18px;height:18px;accent-color:var(--accent,#ffc21a)}
.ui-panel button{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 14px;font:700 var(--f-m,14px) var(--font,system-ui);border-radius:var(--r-m,10px);border:1px solid var(--line-2,#34424f);background:var(--panel-2,#161d25);color:var(--ink,#eef1f4);cursor:pointer;transition:transform var(--t-fast,.14s) var(--ease,ease),background var(--t-fast,.14s),border-color var(--t-fast,.14s)}
.ui-panel button svg{width:18px;height:18px;flex:none}
.ui-panel button:hover:not(:disabled){background:#1e2731;border-color:#4a5b6b;transform:translateY(-1px)}
.ui-panel button:disabled{opacity:.45;cursor:not-allowed}
.ui-panel button.go{background:linear-gradient(180deg,#ffd24a,var(--accent,#ffc21a));color:var(--accent-ink,#141006);border-color:var(--accent,#ffc21a)}
.ui-panel button:focus-visible,.ui-panel select:focus-visible,.ui-panel input:focus-visible,.ui-stage:focus-visible{outline:2px solid var(--accent,#ffc21a);outline-offset:2px}
.ui-panel .row{display:flex;gap:10px;margin-top:16px;flex-wrap:wrap}
.ui-panel .row button{flex:1}
.ui-panel .col{display:flex;flex-direction:column;gap:8px}
.ui-panel .col button{justify-content:flex-start}
.ui-panel .muted{color:var(--mute,#7c8996);font-size:var(--f-s,12.5px)}
.ui-credits li{margin:6px 0;color:#d6dde4;font-size:13px}
.ui-panel a{color:#9cc8ff}
.ui-nc{display:inline-block;margin-right:6px;padding:0 6px;border-radius:4px;background:#7a2a1d;color:#ffd9cf;font:700 11px system-ui}
.ui-stages{display:flex;flex-direction:column;gap:6px;margin:6px 0 4px}
.ui-stage{text-align:left;padding:8px 10px;border-radius:var(--r-s,6px);border:1px solid var(--line-2,#34424f);background:#0a0e12;color:var(--ink,#eef1f4);cursor:pointer;font:12px var(--mono,monospace);transition:border-color var(--t-fast,.14s),transform var(--t-fast,.14s) var(--ease,ease);word-break:break-all}
.ui-stage:hover:not(:disabled){border-color:#4a5b6b;transform:translateX(2px)}
.ui-stage b{font:700 13px var(--font,system-ui);color:var(--accent,#ffc21a);margin-right:6px}
.ui-stage.on{border-color:var(--accent,#ffc21a);box-shadow:inset 3px 0 0 var(--accent,#ffc21a)}
.ui-stage:disabled{opacity:.5;cursor:not-allowed}
#menuBtn{position:fixed;left:12px;top:12px;z-index:6;width:44px;height:44px;border-radius:12px;border:1px solid var(--line-2,#34424f);background:#10151bcc;color:var(--ink,#eef1f4);cursor:pointer;display:none;padding:0;place-items:center;transition:transform var(--t-fast,.14s) var(--ease,ease),background var(--t-fast,.14s)}
#menuBtn:hover{background:#1e2731;transform:scale(1.05)}#menuBtn:focus-visible{outline:2px solid var(--accent,#ffc21a);outline-offset:2px}
#menuBtn svg{width:22px;height:22px;display:block;margin:auto}
@keyframes ui-fade{from{opacity:0}to{opacity:1}}
@keyframes ui-pop{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.ui-modal,.ui-panel{animation:none}.ui-panel button,.ui-stage,#menuBtn{transition:none}}
`;
let styled = false;
export function ensureStyle() {
  if (styled) return; styled = true;
  const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
}
const SVGNS = 'http://www.w3.org/2000/svg';
// Inline icons (24 px grid, stroke = currentColor). icon(name) returns an <svg> element.
export const ICONS = {
  play: 'M7 4v16l13-8z', pause: 'M7 4h3v16H7zM14 4h3v16h-3z', restart: 'M4 12a8 8 0 1 0 2.3-5.7M4 4v5h5', reset: 'M12 3v5M5 12H3m18 0h-2M12 21v-2M7 7l9 5-9 5z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .3-1.3-1.4.3-2-3-1-1 2h-2l-1-2-3 1 .3 2L6.3 7.6 4.3 7.3 3.3 10l2 1v2l-2 1 1 3 2-.3 1.4 1.4-.3 2 3 1 1-2h2l1 2 3-1-.3-2 1.4-1.4 2 .3 1-3-2-1z',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14', quit: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10', wrench: 'M14.7 6.3a4 4 0 0 0-5.4 5.1L3 17.7 6.3 21l6.3-6.3a4 4 0 0 0 5.1-5.4l-2.5 2.5-2.6-.7-.7-2.6z',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H4a3 3 0 0 0 4 4M16 6h4a3 3 0 0 1-4 4M12 13v4M8 21h8M9 17h6v4H9z', coin: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v12',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5v.5', car: 'M3 15l2-6h11l4 4h1v4H3zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', door: 'M6 3h10v18H6zM13 12h.5M16 5l3 1v14l-3 1',
};
export function icon(name) {
  const s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', ICONS[name] || ICONS.info); s.appendChild(p); return s;
}
export const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k === 'style' && typeof v === 'object') Object.assign(e.style, v); else if (k in e) e[k] = v; else e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null) e.append(c);
  return e;
};
// A modal panel. onClose runs when the panel is closed (button, Esc, pad B, click outside).
export class Modal {
  constructor(id, title, onClose, { iconName, wide } = {}) {
    ensureStyle();
    this.onClose = onClose;
    this.body = el('div');
    this.closeBtn = el('button', { textContent: 'Back', onclick: () => this.close() });
    this.root = el('div', { id, className: 'ui-modal', hidden: true, onclick: e => { if (e.target === this.root) this.close(); } },
      el('div', { className: 'ui-panel' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, el('h2', {}, iconName ? icon(iconName) : null, title), this.body, el('div', { className: 'row' }, this.closeBtn)));
    this.root.addEventListener('keydown', e => { if (e.code === 'Escape') { e.stopPropagation(); this.close(); } else navKeys(e, this.root); });
    document.body.appendChild(this.root);
  }
  get isOpen() { return !this.root.hidden; }
  // open() re-appends the panel last in the body: one opened from another (settings from the pause menu) draws on top
  open() { document.body.appendChild(this.root); this.root.hidden = false; this.back = document.activeElement; (this.root.querySelector('button:not(:disabled),select,input,a[href]') || this.closeBtn).focus(); padNav(this.root, () => this.isOpen, () => this.close(), () => !this.suspended); }
  close() { if (this.root.hidden) return; this.root.hidden = true; this.back?.focus?.(); this.onClose?.(); }
}
// Arrow keys move focus between the panel's controls (buttons, selects, inputs, links).
export function navKeys(e, root) {
  if (e.code !== 'ArrowDown' && e.code !== 'ArrowUp') return;
  const t = e.target; if (t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.type === 'range')) return;   // the control uses the arrows itself
  const f = [...root.querySelectorAll('button:not(:disabled),select,input,a[href]')].filter(x => x.offsetParent !== null);
  const i = f.indexOf(document.activeElement); if (!f.length) return;
  f[(i + (e.code === 'ArrowDown' ? 1 : -1) + f.length) % f.length].focus(); e.preventDefault();
}
// Gamepad while a panel is open: d-pad / stick moves focus, A activates, B closes. Runs its own
// rAF poll until the panel closes (the game loop's input stays untouched).
export function padNav(root, isOpen, close, active = () => true) {
  if (!navigator.getGamepads) return;
  const prev = {}, tok = root._padTok = (root._padTok || 0) + 1; let first = true, repeatT = 0;
  const tick = () => {
    if (!isOpen() || root._padTok !== tok) return;   // closed, or a newer open() runs its own poll
    for (const p of navigator.getGamepads() || []) {
      if (!p || p.mapping !== 'standard') continue;
      const b = i => (p.buttons[i]?.value || 0) > 0.5, ay = p.axes[1] || 0;
      const st = { up: b(12) || ay < -0.6, down: b(13) || ay > 0.6, a: b(0), b: b(1), start: b(9) };
      if (first || !active()) { Object.assign(prev, st); first = false; continue; }   // a button held while opening (or while a sub-panel is on top) does not act
      const f = [...root.querySelectorAll('button:not(:disabled),select,input,a[href]')].filter(x => x.offsetParent !== null);
      const i = f.indexOf(document.activeElement), now = performance.now();
      if ((st.down && !prev.down) || (st.up && !prev.up) || ((st.down || st.up) && now > repeatT)) {
        if (f.length) f[(i + (st.down ? 1 : -1) + f.length) % f.length].focus();
        repeatT = now + ((st.down && !prev.down) || (st.up && !prev.up) ? 450 : 160);
      }
      if (st.a && !prev.a) document.activeElement?.click?.();
      if ((st.b && !prev.b)) close();
      Object.assign(prev, st);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
