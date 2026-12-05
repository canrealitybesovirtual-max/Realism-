// Shared DOM helpers for the menu overlays (settings, credits, approved stages, pause): one style
// sheet, a modal panel with a title and a close button, keyboard / gamepad focus navigation.
const CSS = `
#menu .box{max-height:94vh;overflow:auto}
.ui-modal{position:fixed;inset:0;display:grid;place-items:center;background:#000a;z-index:20}
.ui-modal[hidden]{display:none}
.ui-panel{width:min(560px,94vw);max-height:88vh;overflow:auto;padding:22px 24px;background:#12171cf2;border:1px solid #2b3540;border-radius:10px;color:#e8eaed;font:14px/1.45 system-ui,sans-serif}
.ui-panel h2{margin:0 0 12px;font-size:20px;letter-spacing:.05em}
.ui-panel h3{margin:16px 0 6px;font-size:14px;color:#c9d2db}
.ui-panel label{display:flex;justify-content:space-between;align-items:center;margin:9px 0;gap:12px}
.ui-panel select,.ui-panel input[type=text]{background:#0b0f13;color:#e8eaed;border:1px solid #33404c;border-radius:6px;padding:6px 8px;font:inherit;width:200px}
.ui-panel input[type=range]{width:180px}
.ui-panel button{padding:10px 14px;font:600 14px system-ui;border-radius:7px;border:1px solid #3a4754;background:#1b232b;color:#e8eaed;cursor:pointer}
.ui-panel button:hover{background:#243039}
.ui-panel button:focus-visible,.ui-stage:focus-visible{outline:2px solid #ffcf4a;outline-offset:2px}
.ui-panel .row{display:flex;gap:10px;margin-top:16px}
.ui-panel .row button{flex:1}
.ui-panel .col{display:flex;flex-direction:column;gap:8px}
.ui-panel .muted{color:#8d99a6;font-size:12px}
.ui-credits li{margin:6px 0;color:#d6dde4;font-size:13px}
.ui-panel a{color:#9cc8ff}
.ui-nc{display:inline-block;margin-right:6px;padding:0 6px;border-radius:4px;background:#7a2a1d;color:#ffd9cf;font:700 11px system-ui}
.ui-stages{display:flex;flex-direction:column;gap:6px;margin:6px 0 4px}
.ui-stage{text-align:left;padding:8px 10px;border-radius:6px;border:1px solid #33404c;background:#0b0f13;color:#e8eaed;cursor:pointer;font:12px ui-monospace,monospace}
.ui-stage b{font:600 13px system-ui;color:#ffcf4a;margin-right:6px}
.ui-stage.on{border-color:#d4a017}
.ui-stage:disabled{opacity:.5;cursor:not-allowed}
#menuBtn{position:fixed;left:10px;top:10px;z-index:6;width:38px;height:34px;border-radius:7px;border:1px solid #3a4754;background:#12171ccc;color:#e8eaed;font:700 18px system-ui;cursor:pointer;display:none}
`;
let styled = false;
export function ensureStyle() {
  if (styled) return; styled = true;
  const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
}
export const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k === 'style' && typeof v === 'object') Object.assign(e.style, v); else if (k in e) e[k] = v; else e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null) e.append(c);
  return e;
};
// A modal panel. onClose runs when the panel is closed (button, Esc, pad B, click outside).
export class Modal {
  constructor(id, title, onClose) {
    ensureStyle();
    this.onClose = onClose;
    this.body = el('div');
    this.closeBtn = el('button', { textContent: 'Back', onclick: () => this.close() });
    this.root = el('div', { id, className: 'ui-modal', hidden: true, onclick: e => { if (e.target === this.root) this.close(); } },
      el('div', { className: 'ui-panel', role: 'dialog', 'aria-label': title }, el('h2', { textContent: title }), this.body, el('div', { className: 'row' }, this.closeBtn)));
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
