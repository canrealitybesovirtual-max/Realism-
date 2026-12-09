// Player settings, saved in localStorage. One schema (SCHEMA) defines every setting: default, valid
// values, label, tab. `settings` is the live object; change() validates, saves and notifies listeners.
// Readers: src/input.js (controls), src/car/assists.js applyAssists (assists), src/quality.js
// applyOverrides (graphics), main.js (view, audio mix, HUD, pacenote timing), src/xr/vr.js (VR
// comfort, mirrored into its own 'rally.vr' options).
import { Modal, el } from './panel.js';

const KEY = 'rally.settings.v1', VR_KEY = 'rally.vr';
// settings shared 1:1 with src/xr/vr.js's own options (rally.vr): [setting, vr option]
const VR_MIRROR = [['vrSeatY', 'seatY'], ['vrSeatZ', 'seatZ'], ['seqPull', 'seqPull']];
const LV = [['off', 'Off'], ['low', 'Low'], ['high', 'High']];
const pct = v => Math.round(v * 100) + '%';
// [key, default, spec, label, tab, help]; spec: array of [value, label] (choice), 'bool', or
// { min, max, step, fmt } (range)
export const SCHEMA = [
  ['quality', 'auto', [['auto', 'Auto'], ['pc', 'PC / PC VR'], ['quest', 'Quest 3 standalone']], 'Graphics quality', 'Graphics'],
  ['gfxShadows', 'auto', [['auto', 'Profile'], ['off', 'Off'], ['low', 'Low'], ['high', 'High']], 'Shadows', 'Graphics'],
  ['gfxView', 1, { min: 0.6, max: 1.4, step: 0.05, fmt: pct }, 'View distance', 'Graphics'],
  ['gfxVeg', 1, { min: 0.4, max: 1.3, step: 0.05, fmt: pct }, 'Trees and grass density', 'Graphics'],
  ['gfxRes', 1, { min: 0.6, max: 1.4, step: 0.05, fmt: pct }, 'Render resolution', 'Graphics', 'Below 100 % is faster; VR: eye buffer scale'],
  ['gfxPost', 'auto', [['auto', 'Profile'], ['off', 'Off'], ['on', 'On']], 'Post effects (bloom, AO)', 'Graphics'],
  ['gfxParticles', 1, { min: 0.25, max: 1.5, step: 0.05, fmt: pct }, 'Dust, spray and rain', 'Graphics'],
  // controls (keyboard, gamepad)
  ['steerSens', 1, { min: 0.5, max: 2, step: 0.05, fmt: v => v.toFixed(2) + 'x' }, 'Steering sensitivity', 'Controls', 'Stick travel to full lock'],
  ['steerLin', 1.5, { min: 1, max: 3, step: 0.1, fmt: v => v.toFixed(1) }, 'Steering linearity', 'Controls', '1 = linear; higher = finer near the centre'],
  ['steerDead', 0.06, { min: 0, max: 0.3, step: 0.01, fmt: pct }, 'Steering deadzone', 'Controls'],
  ['steerSpeed', 0.3, { min: 0, max: 0.8, step: 0.05, fmt: pct }, 'Less lock at speed', 'Controls'],
  ['steerRate', 3, { min: 0.8, max: 10, step: 0.1, fmt: v => v.toFixed(1) + ' /s' }, 'Steering speed', 'Controls', 'How fast keys and sticks turn the wheel (full lock per second)'],
  ['steerReturn', 5, { min: 1, max: 12, step: 0.5, fmt: v => v.toFixed(1) + ' /s' }, 'Steering return speed', 'Controls'],
  ['throttleCurve', 1, { min: 0.5, max: 3, step: 0.1, fmt: v => v.toFixed(1) }, 'Throttle curve', 'Controls', '> 1: finer at small throttle'],
  ['brakeCurve', 1.2, { min: 0.5, max: 3, step: 0.1, fmt: v => v.toFixed(1) }, 'Brake curve', 'Controls'],
  ['seqPull', true, [[true, 'Pull back = upshift (rally)'], [false, 'Push forward = upshift']], 'Sequential gear lever', 'Controls', 'Which way the shift lever moves for an upshift (the animated lever, and the lever you grab in VR)'],
  // assists
  ['tc', 'low', LV, 'Traction control', 'Assists'],
  ['abs', 'low', LV, 'ABS', 'Assists'],
  ['esc', 'off', LV, 'Stability control', 'Assists'],
  ['brakeAssist', 'off', LV, 'Corner braking assist', 'Assists', 'Brakes for the next corner at the right point'],
  ['counterSteer', 'off', LV, 'Counter-steer assist', 'Assists', 'Keys, pads and the VR stick: the front wheels follow a slide like a free wheel does (not with hands on the VR wheel)'],
  ['brakeCue', true, 'bool', 'Braking cue on the HUD', 'Assists'],
  ['autoClutch', true, 'bool', 'Auto clutch', 'Assists', 'Off: Left Shift / pad LB is the clutch; the engine can stall'],
  ['gears', 'auto', [['auto', 'Automatic'], ['manual', 'Manual']], 'Gearbox', 'Assists'],
  // view
  ['camera', 'chase', [['cockpit', 'Cockpit'], ['chase', 'Chase'], ['bonnet', 'Bonnet']], 'Camera', 'View'],
  ['fov', 74, { min: 55, max: 100, step: 1, fmt: v => v + ' deg' }, 'Field of view (desktop)', 'View'],
  ['seatY', 0, { min: -0.1, max: 0.1, step: 0.005, fmt: v => Math.round(v * 1000) + ' mm' }, 'Seat height', 'View', 'Cockpit eye point (desktop); VR adds its own seat offset (VR tab)'],
  ['seatZ', 0, { min: -0.15, max: 0.15, step: 0.005, fmt: v => Math.round(v * 1000) + ' mm' }, 'Seat forward / back', 'View'],
  ['shake', 0.5, { min: 0, max: 1, step: 0.05, fmt: pct }, 'Camera shake', 'View', 'Desktop only; never in VR'],
  ['chaseDist', 5.6, { min: 3.5, max: 9, step: 0.1, fmt: v => v.toFixed(1) + ' m' }, 'Chase camera distance', 'View'],
  ['chaseHeight', 1.9, { min: 1, max: 3.5, step: 0.1, fmt: v => v.toFixed(1) + ' m' }, 'Chase camera height', 'View'],
  // VR (comfort and the thumbstick when no hand is on the wheel)
  ['vrSeatY', 0, { min: -0.15, max: 0.15, step: 0.01, fmt: v => (v >= 0 ? '+' : '') + Math.round(v * 100) + ' cm' }, 'VR seat height', 'VR', 'From the recentred eye. In the car, standing still: right stick up / down'],
  ['vrSeatZ', 0, { min: -0.15, max: 0.15, step: 0.01, fmt: v => (v >= 0 ? '+' : '') + Math.round(v * 100) + ' cm' }, 'VR seat forward / back', 'VR', 'In the car (cockpit view), standing still: right stick left / right'],
  ['vrVignette', 0.7, { min: 0, max: 1, step: 0.05, fmt: pct }, 'Comfort vignette on jolts', 'VR'],
  ['vrHorizon', false, 'bool', 'Horizon lock (head stays level)', 'VR'],
  ['vrHaptics', 1, { min: 0, max: 1, step: 0.05, fmt: pct }, 'Controller rumble', 'VR'],
  ['vrSteerSens', 1, { min: 0.5, max: 2, step: 0.05, fmt: v => v.toFixed(2) + 'x' }, 'Stick steering sensitivity', 'VR'],
  ['vrSteerLin', 1.8, { min: 1, max: 3, step: 0.1, fmt: v => v.toFixed(1) }, 'Stick steering linearity', 'VR'],
  ['vrSteerDead', 0.1, { min: 0, max: 0.3, step: 0.01, fmt: pct }, 'Stick deadzone', 'VR'],
  ['vrSteerSpeed', 0.45, { min: 0, max: 0.8, step: 0.05, fmt: pct }, 'Stick: less lock at speed', 'VR'],
  ['vrSteerRate', 2, { min: 0.8, max: 8, step: 0.1, fmt: v => v.toFixed(1) + ' /s' }, 'Stick steering speed', 'VR'],
  ['vrSteerReturn', 3.5, { min: 1, max: 10, step: 0.5, fmt: v => v.toFixed(1) + ' /s' }, 'Stick return speed', 'VR'],
  // audio
  ['volume', 0.8, { min: 0, max: 1, step: 0.05, fmt: pct }, 'Master volume', 'Audio'],
  ['volEngine', 1, { min: 0, max: 1.5, step: 0.05, fmt: pct }, 'Engine', 'Audio'],
  ['volEffects', 1, { min: 0, max: 1.5, step: 0.05, fmt: pct }, 'Tyres, gravel and impacts', 'Audio'],
  ['volAmbient', 1, { min: 0, max: 1.5, step: 0.05, fmt: pct }, 'Ambience, wind and weather', 'Audio'],
  ['volVoice', 1, { min: 0, max: 1.5, step: 0.05, fmt: pct }, 'Co-driver voice', 'Audio'],
  // HUD
  ['units', 'kmh', [['kmh', 'km/h'], ['mph', 'mph']], 'Speed units', 'HUD'],
  ['hud', true, 'bool', 'Show HUD (desktop)', 'HUD'],
  ['hudScale', 1, { min: 0.6, max: 1.6, step: 0.05, fmt: pct }, 'HUD size', 'HUD'],
  ['miniMap', true, 'bool', 'Mini-map (M toggles)', 'HUD'],
  ['hudPos', 'bl', [['bl', 'Bottom left'], ['br', 'Bottom right'], ['tl', 'Top left'], ['tr', 'Top right']], 'HUD position', 'HUD'],
  // co-driver
  ['voice', true, 'bool', 'Spoken pacenotes', 'Co-driver'],
  ['paceTiming', 1, { min: 0.6, max: 1.8, step: 0.05, fmt: v => v < 0.95 ? 'later ' + pct(v) : v > 1.05 ? 'earlier ' + pct(v) : 'normal' }, 'Call timing', 'Co-driver', 'How far ahead the co-driver calls each note'],
];
export const TABS = ['Controls', 'Assists', 'View', 'VR', 'Graphics', 'Audio', 'HUD', 'Co-driver'];
export const DEFAULTS = Object.fromEntries(SCHEMA.map(r => [r[0], r[1]]));
const SPEC = Object.fromEntries(SCHEMA.map(r => [r[0], r[2]]));
function valid(k, v) {
  const s = SPEC[k];
  if (s === 'bool') return typeof v === 'boolean';
  if (Array.isArray(s)) return s.some(o => o[0] === v);   // (boolean choices too: seqPull)
  return Number.isFinite(v) && v >= s.min - 1e-9 && v <= s.max + 1e-9;
}
export function loadSettings(store = globalThis.localStorage) {
  const s = { ...DEFAULTS };
  try { const o = JSON.parse(store?.getItem(KEY) || '{}'); for (const k of Object.keys(DEFAULTS)) if (k in o && valid(k, o[k])) s[k] = o[k]; } catch { /* corrupt: defaults */ }
  // VR comfort lives in vr.js's own options too: read them once (older saves only have those)
  try { const o = JSON.parse(store?.getItem(VR_KEY) || '{}'); if (typeof o.horizon === 'boolean') s.vrHorizon = o.horizon; if (o.vignette === false) s.vrVignette = 0; if (o.haptics === false) s.vrHaptics = 0;
    // the VR seat offset and the lever pattern are kept in vr.js's options (the headset changes them): those win
    for (const [k, vk] of VR_MIRROR) if (k in s && vk in o && valid(k, o[vk])) s[k] = o[vk]; } catch { /* none */ }
  return s;
}
export const settings = loadSettings();
const listeners = new Set();
export const onSettings = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export function change(k, v) {
  if (!(k in DEFAULTS) || !valid(k, v) || settings[k] === v) return;
  settings[k] = v;
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
    if (k === 'vrHorizon' || k === 'vrVignette' || k === 'vrHaptics') {   // keep src/xr/vr.js's options in step
      const o = JSON.parse(localStorage.getItem(VR_KEY) || '{}');
      localStorage.setItem(VR_KEY, JSON.stringify({ ...o, horizon: settings.vrHorizon, vignette: settings.vrVignette > 0, haptics: settings.vrHaptics > 0 }));
    }
    const m = VR_MIRROR.find(x => x[0] === k);
    if (m) { const o = JSON.parse(localStorage.getItem(VR_KEY) || '{}'); o[m[1]] = v; localStorage.setItem(VR_KEY, JSON.stringify(o)); }
  } catch { /* private mode: keep for this session */ }
  for (const fn of listeners) fn(k, v, settings);
}
export function resetSettings(tab) { for (const r of SCHEMA) if (!tab || r[4] === tab) change(r[0], r[1]); }
export const CAMERAS = ['cockpit', 'chase', 'bonnet'];
// speed (m/s) in the chosen unit
export const speedOut = ms => settings.units === 'mph' ? { v: Math.abs(ms) * 2.236936, unit: 'mph' } : { v: Math.abs(ms) * 3.6, unit: 'km/h' };
// Desktop HUD element: size and corner from the settings.
export function applyHud(e) {
  if (!e) return;
  const p = settings.hudPos, s = e.style;
  s.display = settings.hud ? '' : 'none';
  s.left = p[1] === 'l' ? '16px' : 'auto'; s.right = p[1] === 'r' ? '16px' : 'auto';
  s.bottom = p[0] === 'b' ? '14px' : 'auto'; s.top = p[0] === 't' ? '56px' : 'auto';
  s.textAlign = p[1] === 'r' ? 'right' : 'left';
  s.transform = `scale(${settings.hudScale})`; s.transformOrigin = `${p[0] === 'b' ? 'bottom' : 'top'} ${p[1] === 'l' ? 'left' : 'right'}`;
}

let modal = null;
const CSS = `.ui-tabs{display:flex;flex-wrap:wrap;gap:4px;margin:0 0 12px;padding:4px;background:#0a0e12;border:1px solid var(--line,#26313c);border-radius:var(--r-m,10px)}
.ui-tabs button{flex:1;padding:7px 10px;font:700 12px var(--font,system-ui);border:0;background:transparent;color:var(--ink-2,#b8c2cc);border-radius:7px}
.ui-tabs button.on{background:var(--accent,#ffc21a);color:var(--accent-ink,#141006)}.ui-tabs button:hover:not(.on){background:#1e2731;transform:none}
.ui-set-help{color:var(--mute,#7c8996);font-size:11px;margin:-6px 0 6px}
.ui-set-row{padding:2px 0;border-bottom:1px solid #ffffff08}
.ui-set-row output{min-width:72px;text-align:right;color:var(--accent,#ffc21a);font:12px var(--mono,monospace)}
[role=tabpanel]:not([hidden]){animation:ui-fade .2s ease both}`;
// The settings panel (menu and pause menu share it), one tab per group. inGame: graphics notes say
// they apply on the next start.
export function openSettings({ inGame = false, onClose, tab } = {}) {
  if (!modal) {
    modal = new Modal('uiSettings', 'Settings', null, { iconName: 'gear', wide: true });
    document.head.append(el('style', { textContent: CSS }));
    const tabs = el('div', { className: 'ui-tabs', role: 'tablist' }), pages = {}, sync = [];
    modal.qNote = el('div', { className: 'muted' });
    const show = t => { modal.tab = t; for (const [n, p] of Object.entries(pages)) p.hidden = n !== t; for (const b of tabs.children) b.classList.toggle('on', b.textContent === t); };
    for (const t of TABS) { pages[t] = el('div', { role: 'tabpanel' }); tabs.append(el('button', { textContent: t, role: 'tab', onclick: () => show(t) })); }
    for (const [k, , s, label, t, help] of SCHEMA) {
      let ctl, out = null;
      if (s === 'bool') { ctl = el('input', { type: 'checkbox', id: 'set_' + k }); ctl.onchange = () => change(k, ctl.checked); sync.push(() => { ctl.checked = settings[k]; }); }
      else if (Array.isArray(s)) { ctl = el('select', { id: 'set_' + k }); for (const [v, tx] of s) ctl.add(new Option(tx, String(v))); ctl.onchange = () => change(k, s.find(o => String(o[0]) === ctl.value)[0]); sync.push(() => { ctl.value = String(settings[k]); }); }
      else {
        const r = el('input', { type: 'range', id: 'set_' + k, min: s.min, max: s.max, step: s.step }); out = el('output');
        r.oninput = () => { out.textContent = s.fmt(+r.value); change(k, +r.value); };
        sync.push(() => { r.value = settings[k]; out.textContent = s.fmt(settings[k]); });
        ctl = el('span', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, r, out);
      }
      pages[t].append(el('label', { className: 'ui-set-row' }, label, ctl));
      if (help) pages[t].append(el('div', { className: 'ui-set-help', textContent: help }));
      if (k === 'quality') pages[t].append(modal.qNote);
    }
    for (const t of TABS) pages[t].append(el('div', { className: 'row' }, el('button', { textContent: 'Reset this tab', onclick: () => resetSettings(modal.tab) })));
    modal.body.append(tabs, ...Object.values(pages), el('div', { className: 'muted', textContent: 'Saved on this device. C still cycles the camera while driving.' }));
    modal.sync = () => { for (const f of sync) f(); };
    modal.show = show;
    onSettings(() => modal.sync());
    show('Controls');
  }
  modal.onClose = onClose;
  modal.qNote.textContent = inGame ? 'Graphics settings apply the next time a stage starts.' : '';
  if (tab && TABS.includes(tab)) modal.show(tab);
  modal.sync(); modal.open();
  return modal;
}
