// Pause menu (Esc, pad Menu / Start, or the on-screen menu button): resume, restart stage, reset to
// road, settings, quit to menu. Solo play freezes the simulation while it is open; in multiplayer
// the race keeps running (the menu is only an overlay there) and restart is the host's start.
import { Modal, el, ensureStyle } from './panel.js';
import { openSettings } from './settings.js';

export class PauseMenu {
  // h: { pause(), resume(), restart(), reset(), quit(), canRestart() -> true | string (why not) }
  constructor(h) {
    ensureStyle(); this.h = h;
    this.m = new Modal('uiPause', 'Paused', () => this.resumed());
    this.m.closeBtn.textContent = 'Resume';
    const btn = (t, fn, id) => el('button', { textContent: t, id, onclick: fn });
    this.restartBtn = btn('Restart stage', () => { this.m.close(); this.h.restart(); }, 'pauseRestart');
    this.why = el('div', { className: 'muted' });
    this.m.body.append(el('div', { className: 'col' },
      this.restartBtn, this.why,
      btn('Reset car to road (+5 s)', () => { this.m.close(); this.h.reset(); }, 'pauseReset'),
      btn('Settings', () => { this.sub = this.m.suspended = true; openSettings({ inGame: true, onClose: () => { this.sub = this.m.suspended = false; this.m.root.querySelector('#pauseSettings')?.focus(); } }); }, 'pauseSettings'),
      btn('Quit to menu', () => this.h.quit(), 'pauseQuit')));
    this.m.body.prepend(el('div', { className: 'muted', textContent: 'Esc or pad Menu resumes.', style: { marginBottom: '10px' } }));
    // the on-screen menu button (mouse / touch)
    this.button = document.getElementById('menuBtn') || el('button', { id: 'menuBtn', title: 'Menu (Esc)', textContent: '☰', 'aria-label': 'Pause menu' });
    this.button.onclick = () => { this.button.blur(); this.toggle(); };   // never keep focus: Space (handbrake) / Enter would press it again
    if (!this.button.isConnected) document.body.appendChild(this.button);
    this.button.style.display = 'block';
    this.sub = false;
  }
  resumed() { this.closedAt = performance.now(); this.h.resume?.(); }
  // true for a moment after closing, so the button press that closed it does not also reach the car
  get justClosed() { return performance.now() - (this.closedAt || -1e9) < 150; }
  get isOpen() { return this.m.isOpen || this.sub; }
  open() {
    if (this.m.isOpen) return;
    const r = this.h.canRestart ? this.h.canRestart() : true;
    this.restartBtn.disabled = r !== true; this.why.textContent = r === true ? '' : r;
    this.m.open(); this.m.closeBtn.focus(); this.h.pause?.();   // Resume has the focus: a stray Enter / pad A must not restart the stage
  }
  close() { if (this.sub) return; this.m.close(); }
  toggle() { if (this.sub) return; this.m.isOpen ? this.close() : this.open(); }
  hideButton() { this.button.style.display = 'none'; }
}
