// Player settings, saved in localStorage: quality profile, speed units, default camera, master
// volume, spoken pacenotes. `settings` is the live object; change() saves and notifies listeners.
import { Modal, el } from './panel.js';

const KEY = 'rally.settings.v1';
export const DEFAULTS = { quality: 'auto', units: 'kmh', camera: 'chase', volume: 0.8, voice: true };
const VALID = {
  quality: v => ['auto', 'pc', 'quest'].includes(v), units: v => ['kmh', 'mph'].includes(v),
  camera: v => ['cockpit', 'chase', 'bonnet'].includes(v), volume: v => Number.isFinite(v) && v >= 0 && v <= 1, voice: v => typeof v === 'boolean',
};
export function loadSettings(store = globalThis.localStorage) {
  const s = { ...DEFAULTS };
  try { const o = JSON.parse(store?.getItem(KEY) || '{}'); for (const k of Object.keys(DEFAULTS)) if (k in o && VALID[k](o[k])) s[k] = o[k]; } catch { /* corrupt: defaults */ }
  return s;
}
export const settings = loadSettings();
const listeners = new Set();
export const onSettings = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export function change(k, v) {
  if (!(k in DEFAULTS) || !VALID[k](v) || settings[k] === v) return;
  settings[k] = v;
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode: keep for this session */ }
  for (const fn of listeners) fn(k, v, settings);
}
export const CAMERAS = ['cockpit', 'chase', 'bonnet'];
// speed (m/s) in the chosen unit
export const speedOut = ms => settings.units === 'mph' ? { v: Math.abs(ms) * 2.236936, unit: 'mph' } : { v: Math.abs(ms) * 3.6, unit: 'km/h' };

let modal = null;
// The settings panel (menu and pause menu share it). inGame: the quality line says it applies on the next start.
export function openSettings({ inGame = false, onClose } = {}) {
  if (!modal) {
    modal = new Modal('uiSettings', 'Settings');
    const sel = (k, opts) => { const s = el('select', { id: 'set_' + k }); for (const [v, t] of opts) s.add(new Option(t, v)); s.onchange = () => change(k, s.value); return s; };
    const vol = el('input', { type: 'range', id: 'set_volume', min: 0, max: 1, step: 0.05 }), volOut = el('output', { style: { width: '40px', textAlign: 'right', color: '#ffcf4a' } });
    vol.oninput = () => { volOut.textContent = Math.round(vol.value * 100) + '%'; change('volume', +vol.value); };
    const voice = el('input', { type: 'checkbox', id: 'set_voice' }); voice.onchange = () => change('voice', voice.checked);
    modal.qNote = el('div', { className: 'muted' });
    modal.body.append(
      el('label', {}, 'Graphics quality', sel('quality', [['auto', 'Auto'], ['pc', 'PC / PC VR'], ['quest', 'Quest 3 standalone']])), modal.qNote,
      el('label', {}, 'Speed units', sel('units', [['kmh', 'km/h'], ['mph', 'mph']])),
      el('label', {}, 'Camera', sel('camera', [['cockpit', 'Cockpit'], ['chase', 'Chase'], ['bonnet', 'Bonnet']])),
      el('label', {}, 'Volume', el('span', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, vol, volOut)),
      el('label', {}, 'Spoken pacenotes', voice),
      el('div', { className: 'muted', textContent: 'Saved on this device. C still cycles the camera while driving.' }));
    modal.sync = () => {
      for (const k of ['quality', 'units', 'camera']) document.getElementById('set_' + k).value = settings[k];
      vol.value = settings.volume; volOut.textContent = Math.round(settings.volume * 100) + '%'; voice.checked = settings.voice;
    };
    onSettings(() => modal.sync());
  }
  modal.onClose = onClose;
  modal.qNote.textContent = inGame ? 'Quality applies the next time a stage starts.' : '';
  modal.sync(); modal.open();
  return modal;
}
