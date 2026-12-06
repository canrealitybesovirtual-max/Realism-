// Pause menu (Esc, pad Menu / Start, or the on-screen menu button): resume, restart stage, reset to
// road, settings, quit to menu. Solo play freezes the simulation while it is open; in multiplayer
// the race keeps running (the menu is only an overlay there) and restart is the host's start.
import { Modal, el, ensureStyle, icon } from './panel.js';
import { drawStageMap } from './map.js';
import { openSettings } from './settings.js';

export class PauseMenu {
  // h: { pause(), resume(), restart(), reset(), quit(), canRestart() -> true | string (why not),
  //      map() -> { m: stageMap data, s: metres driven } (optional: the stage map beside the buttons),
  //      garage() (optional: opens the tuning / shop panel, pre-stage only),
  //      learn (optional: { label(), toggle() }, the learning auto drive, src/car/learndrive.js) }
  constructor(h) {
    ensureStyle(); this.h = h;
    this.m = new Modal('uiPause', 'Paused', () => this.resumed(), { iconName: 'pause', wide: true });
    this.m.closeBtn.replaceChildren(icon('play'), 'Resume'); this.m.closeBtn.classList.add('go');
    const btn = (t, fn, id, ic) => el('button', { id, onclick: fn }, ic ? icon(ic) : null, t);
    this.restartBtn = btn('Restart stage', () => { this.m.close(); this.h.restart(); }, 'pauseRestart', 'restart');
    this.why = el('div', { className: 'muted' });
    const sub = (open, id) => { this.sub = this.m.suspended = true; open({ inGame: true, onClose: () => { this.sub = this.m.suspended = false; this.m.root.querySelector('#' + id)?.focus(); } }); };
    this.garageBtn = btn('Garage and tuning', () => sub(o => this.h.garage(o), 'pauseGarage'), 'pauseGarage', 'wrench'); this.garageBtn.hidden = true;
    this.mapCv = el('canvas', { className: 'ui-pause-map', 'aria-label': 'Stage map' });
    this.m.body.append(el('div', { className: 'ui-pause' }, el('div', { className: 'col' },
      this.restartBtn, this.why,
      btn('Reset car to road (+5 s)', () => { this.m.close(); this.h.reset(); }, 'pauseReset', 'reset'),
      this.garageBtn,
      this.learnBtn = h.learn ? btn('Auto drive (learning)', () => { this.m.close(); this.h.learn.toggle(); }, 'pauseLearn', 'play') : null,
      btn('Settings', () => sub(openSettings, 'pauseSettings'), 'pauseSettings', 'gear'),
      btn('Quit to menu', () => this.h.quit(), 'pauseQuit', 'quit')), this.mapCv));
    document.head.append(el('style', { textContent: '.ui-pause{display:grid;grid-template-columns:minmax(200px,260px) 1fr;gap:18px;align-items:start}.ui-pause-map{width:100%;height:min(56vh,460px);background:#0b0f14;border:1px solid var(--line,#26313c);border-radius:var(--r-m,10px)}@media (max-width:640px){.ui-pause{grid-template-columns:1fr}.ui-pause-map{height:40vh}}' }));
    this.m.body.prepend(el('div', { className: 'muted', textContent: 'Esc or pad Menu resumes.', style: { marginBottom: '10px' } }));
    // the on-screen menu button (mouse / touch)
    this.button = document.getElementById('menuBtn') || el('button', { id: 'menuBtn', title: 'Pause (Esc / pad Start)', 'aria-label': 'Pause menu' }, icon('pause'));
    this.button.onclick = () => { this.button.blur(); this.toggle(); };   // never keep focus: Space (handbrake) / Enter would press it again
    if (!this.button.isConnected) document.body.appendChild(this.button);
    this.button.style.display = 'grid';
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
    if (this.learnBtn) this.learnBtn.lastChild.textContent = this.h.learn.label();
    const mp = this.h.map?.(); this.mapCv.hidden = !mp; this.garageBtn.hidden = !this.h.garage || !this.h.canGarage?.();
    this.m.open(); this.m.closeBtn.focus(); this.h.pause?.();
    if (mp) drawStageMap(this.mapCv, mp.m, { carS: mp.s });   // after open: the canvas has its laid-out size   // Resume has the focus: a stray Enter / pad A must not restart the stage
  }
  close() { if (this.sub) return; this.m.close(); }
  toggle() { if (this.sub) return; this.m.isOpen ? this.close() : this.open(); }
  hideButton() { this.button.style.display = 'none'; }
}
