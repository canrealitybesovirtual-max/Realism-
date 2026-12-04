// Approved stages in the menu (APPROVED in src/gen/world.js, docs/SEEDS.md). Clicking one loads its
// stage code into the menu controls (seed, biome, weather, length and every seed modifier).
import { APPROVED, GEN_VERSION, MODS, BIOMES, parseWorldCode, worldCode } from '../gen/world.js';
import { ensureStyle, el } from './panel.js';

export const approvedList = () => APPROVED.map(a => typeof a === 'string' ? { code: a, name: '' } : { code: a.code, name: a.name || '' });
const setVal = (id, v, ev) => { const e = document.getElementById(id); if (!e) return; e.value = String(v); e.dispatchEvent(new Event(ev, { bubbles: true })); };
// Put a stage code into the menu controls. Returns the world it describes.
export function loadCode(code) {
  const w = parseWorldCode(code);
  setVal('seed', w.seedText, 'input'); setVal('biome', w.biome, 'input'); setVal('weather', w.weather, 'input'); setVal('km', w.stageKm, 'input');
  for (const [k, m] of Object.entries(MODS)) setVal('m_' + k, w.mods[k], m.opts ? 'change' : 'input');
  return w;
}
// The code the menu currently shows (same fields as main.js reads)
function currentCode() {
  const g = id => document.getElementById(id)?.value;
  const mods = Object.fromEntries(Object.keys(MODS).map(k => [k, g('m_' + k)]));
  try { return worldCode(parseWorldCode([g('seed'), g('biome'), g('weather'), g('km'), ...Object.keys(MODS).map(k => mods[k]), GEN_VERSION].join(':'))); } catch { return ''; }
}
export function mountApproved(parent, before = null) {
  ensureStyle();
  const list = el('div', { className: 'ui-stages' });
  const box = el('details', { id: 'approvedBox', open: true }, el('summary', { textContent: `Approved stages (${APPROVED.length})`, style: { cursor: 'pointer', margin: '10px 0', color: '#c9d2db' } }), list);
  const items = approvedList().map(a => {
    const ver = a.code.split(':')[12], ok = ver === GEN_VERSION, w = parseWorldCode(a.code);
    const b = el('button', { className: 'ui-stage', type: 'button', disabled: !ok, title: ok ? 'Load this stage into the controls' : `Made with generator ${ver}; this build is ${GEN_VERSION}` },
      el('b', { textContent: a.name || `Seed ${w.seedText}` }), `${BIOMES[w.biome].name} · ${w.weather} · ${w.stageKm} km`, el('br'), a.code);
    b.onclick = () => { loadCode(a.code); mark(); const mb = document.getElementById('modsBox'); if (mb && Object.keys(MODS).some(k => String(w.mods[k]) !== String(MODS[k].def))) mb.open = true; };
    list.appendChild(b); return { b, a };
  });
  const mark = () => { const c = currentCode(); for (const { b, a } of items) b.classList.toggle('on', a.code === c); };
  parent.insertBefore(box, before);
  document.getElementById('menu')?.addEventListener('input', mark); document.getElementById('menu')?.addEventListener('change', mark);
  mark();
  return box;
}
