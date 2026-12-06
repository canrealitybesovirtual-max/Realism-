// Approved stages in the menu (APPROVED in src/gen/world.js, docs/SEEDS.md). Clicking one loads its
// stage code into the menu controls (seed, biome, weather, length and every seed modifier).
import { APPROVED, GEN_VERSION, MODS, BIOMES, parseWorldCode, worldCode, makeWorld } from '../gen/world.js';
import { ensureStyle, el } from './panel.js';
import { bestRun, fmtTime } from '../stage/times.js';

export const approvedList = () => APPROVED.map(a => typeof a === 'string' ? { code: a, name: '' } : { code: a.code, name: a.name || '' });
const setVal = (id, v, ev) => { const e = document.getElementById(id); if (!e) return; e.value = String(v); e.dispatchEvent(new Event(ev, { bubbles: true })); };
// The stage after this one (results screen "Next stage"): the next approved stage of this build when this is
// one (wrapping round), otherwise a new random seed with the same biome, weather, length and modifiers.
export function nextStageCode(code) {
  const ok = approvedList().map(a => a.code).filter(c => c.split(':')[12] === GEN_VERSION).map(c => worldCode(parseWorldCode(c)));
  const i = ok.indexOf(code);
  if (i >= 0 && ok.length > 1) return ok[(i + 1) % ok.length];
  const w = parseWorldCode(code); let seed;
  do seed = String(1 + Math.floor(Math.random() * 99998)); while (seed === w.seedText);
  return worldCode(makeWorld({ seed, biome: w.biome, weather: w.weather, stageKm: w.stageKm, mods: w.mods }));
}
// URL parameters that load a stage code into the menu controls (main.js reads seed, biome, weather, km and each modifier)
export function stageParams(code, p = new URLSearchParams()) {
  const w = parseWorldCode(code);
  p.set('seed', w.seedText); p.set('biome', w.biome); p.set('weather', w.weather); p.set('km', String(w.stageKm));
  for (const k of Object.keys(MODS)) p.set(k, String(w.mods[k]));
  return p;
}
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
    b.querySelector('b').append(el('span', { className: 'best' }));   // the saved best with the selected car (mark())
    b.onclick = () => { loadCode(a.code); mark(); const mb = document.getElementById('modsBox'); if (mb && Object.keys(MODS).some(k => String(w.mods[k]) !== String(MODS[k].def))) mb.open = true; };
    list.appendChild(b); return { b, a };
  });
  const mark = () => {
    const c = currentCode(), car = document.getElementById('car')?.value;
    for (const { b, a } of items) { b.classList.toggle('on', a.code === c); const r = bestRun(worldCode(parseWorldCode(a.code)), car); b.querySelector('.best').textContent = r ? `Your best ${fmtTime(r.time)}` : ''; }
  };
  parent.insertBefore(box, before);
  document.getElementById('menu')?.addEventListener('input', mark); document.getElementById('menu')?.addEventListener('change', mark);
  mark();
  return box;
}
