// Pre-race flow: Title -> Stage -> Car -> Drive -> loading (main.js start()).
//   Stage: seed (typed, random, daily), approved stages, biome, weather, time of day, length and every seed
//          modifier, with a live route map (route, numbered corners, splits, elevation profile) and the
//          stage numbers (length, par time, slow corners, climb, surface mix). Only the road is generated
//          (src/gen/road.js, ~0.1 s), never the stage.
//   Car:   the real car on a turntable (src/ui/turntable.js), car choice with stats, drivetrain, paint,
//          finish, rims, the main setup values (ride height, camber, pressure, tyres) shown live on the
//          car, upgrades with prices and the wallet (src/car/setup.js); the full garage one click away.
//   Drive: summary, race options (multiplayer, quality, VR comfort), Start stage / Start in VR.
// The menu's form controls keep the ids main.js reads (seed, biome, weather, km, m_*, car, drive, mp, ...),
// so URL parameters and tests work as before; any stage / car parameter in the URL opens the Drive step
// directly (?step=stage|car|drive picks one). Last choices are saved in localStorage (rally.flow.v1).
// Keyboard: arrows move between controls, Enter selects, Esc back, PgUp / PgDn steps. Pad: d-pad / stick
// moves, A selects, B back, LB / RB steps, right stick turns the car, triggers zoom.
import * as THREE from 'three';
import { MODS, BIOMES, makeWorld, worldCode } from '../gen/world.js';
import { buildRoad, SURF, DS } from '../gen/road.js';
import { hash } from '../gen/rng.js';
import { buildNotes } from '../pacenotes.js';
import { stageMap, drawStageMap } from './map.js';
import { mountApproved } from './seeds.js';
import { bestRun, bestsByCar, fmtTime } from '../stage/times.js';
import { Modal } from './panel.js';
import { openSettings } from './settings.js';
import { openCredits } from './credits.js';
import { openGarage, garageOpen } from './garage.js';
import { CARS } from '../car/carModel.js';
import { useCar, carSpec, ROADCAR } from '../car/vehicle.js';
import { TUNABLES, COMPOUNDS, UPGRADES, getGarage, setSetup, rangeOf, nextTier, buy, applySetup, parTime, autoCompound, forecast, gripTable } from '../car/setup.js';
import { FINISHES, DEFAULT_LOOK } from './turntable.js';

const $ = id => document.getElementById(id);
const KEY = 'rally.flow.v1';
const STEPS = ['title', 'stage', 'car', 'drive'];
const SVG = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const P = {
  tree: 'M12 3l6 8h-3.5l4 6h-13l4-6H6zM12 17v4', flake: 'M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17M9 4l3 2 3-2M9 20l3-2 3 2', peak: 'M2 20 9 8l4 6 3-4 6 10z', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  drop: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z', road: 'M8 3 4 21M16 3l4 18M12 5v3M12 11v3M12 17v3', cloud: 'M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.6A3.3 3.3 0 0 0 7 18z',
  rain: 'M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.6A3.3 3.3 0 0 0 7 14zM8 17l-1 3M12 17l-1 3M16 17l-1 3', fog: 'M3 8h18M5 12h14M3 16h18M7 20h10', dice: 'M4 4h16v16H4zM8.5 8.5h.01M15.5 15.5h.01M12 12h.01',
  dawn: 'M3 18h18M7 18a5 5 0 0 1 10 0M12 6v3M5 11l2 1.5M19 11l-2 1.5M8 21h8', moon: 'M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
};
const BIOME_UI = {
  forest: { name: 'Forest', icon: 'tree', bg: 'linear-gradient(160deg,#3f7a46,#132a18 70%)', sub: 'Gravel' }, snow: { name: 'Snow forest', icon: 'flake', bg: 'linear-gradient(160deg,#cfe0ee,#5d7890 75%)', sub: 'Snow, ice' },
  mountain: { name: 'Mountain', icon: 'peak', bg: 'linear-gradient(160deg,#8698ab,#2a3542 75%)', sub: 'Gravel, steep' }, desert: { name: 'Desert', icon: 'sun', bg: 'linear-gradient(160deg,#e9ab5f,#8a4b22 75%)', sub: 'Sand' },
  mud: { name: 'Countryside', icon: 'drop', bg: 'linear-gradient(160deg,#8a6a40,#2f2217 75%)', sub: 'Mud' }, tarmac: { name: 'Tarmac', icon: 'road', bg: 'linear-gradient(160deg,#5c6b7a,#14181c 70%)', sub: 'Asphalt' },
  interstate: { name: 'Interstate', icon: 'road', bg: 'linear-gradient(160deg,#1c6b45,#12181c 72%)', sub: 'Highway' },
};
const WEATHER_UI = { clear: ['Clear', 'sun'], overcast: ['Overcast', 'cloud'], rain: ['Rain', 'rain'], fog: ['Fog', 'fog'], snow: ['Snow', 'flake'] };
// Time of day: sun elevation (deg); the azimuth stays the seed's. 'seed': the seed decides (default).
// Night: the sun is far below the horizon and the key light is a bright moon (src/render/sky.js), 34 deg up on the
// other side of the sky from the seed's sun; main.js sets LOOK.night. Only the light changes, never the stage.
export const TOD = { seed: ['Seed', 'dice', null], dawn: ['Dawn', 'dawn', 6], morning: ['Morning', 'sun', 20], midday: ['Midday', 'sun', 58], afternoon: ['Afternoon', 'sun', 34], dusk: ['Dusk', 'dawn', 9], night: ['Night', 'moon', 34] };
export function todSun(base, tod) {
  const e = TOD[tod]?.[2]; if (e == null) return base;
  const az = Math.atan2(base.z, base.x) + (tod === 'night' ? 2.4 : 0), el = e * Math.PI / 180;
  return new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
}
const MOD_ENDS = { trend: ['Downhill', 'Uphill'], relief: ['Flat', 'Alpine'], jumps: ['Smooth', 'Big jumps'], sharpness: ['Flowing', 'Hairpins'], twist: ['Straight', 'Twisty'], trees: ['Open', 'Dense'], width: ['Narrow', 'Wide'] };
const SURF_UI = [['gravel', 'Gravel', '#c9a46a'], ['asphalt', 'Tarmac', '#6f7c89'], ['mud', 'Mud', '#7a5a36'], ['snow', 'Snow', '#e9f1f8'], ['ice', 'Ice', '#9fd3ff'], ['sand', 'Sand', '#e9ab5f']];
const COMP_COL = { auto: '#7c8996', gravelSoft: '#ffd84a', gravelHard: '#e9edf1', tarmacSoft: '#ff5a4f', tarmacHard: '#58a6ff', wet: '#3ecf6e', mud: '#a0703a', snowStuds: '#b48cff' };
const PAINTS = ['#ffffff', '#16171b', '#c8102e', '#0b4ea2', '#ffc21a', '#1e7a3c', '#f26b1d', '#8a929c', '#5b2a86', '#00a6b8'];
const RIMS = ['', '#f2f2f2', '#c9a227', '#1a1a1a', '#9aa3ad', '#ff5a36', '#0b4ea2'];
const CAR_UI = { saloon97: { badge: 'V8', sub: '4.0 V8 · rear-wheel drive · 4-speed automatic' }, patrol04: { badge: 'Police', sub: '3.8 V6 · front-wheel drive · 4-speed automatic · light bar and siren (G)' }, fabia: { badge: 'R5', sub: 'Rally2 / R5 · 1.6 turbo · 4WD sequential' }, rallycar: { badge: 'NC', nc: true, sub: 'CC-BY-NC model: development only' } };
const DRIVE_NOTE = { awd: 'Four-wheel drive: traction everywhere, the R5 way.', rwd: 'Rear-wheel drive: rotates on the throttle, a handful on loose roads.', fwd: 'Front-wheel drive: pulls itself through corners, pushes wide on power.' };
const TUNE_UI = [
  ['rideH', 'side', 'Lower sits flatter on smooth roads but bottoms out on crests; higher keeps travel for jumps and ruts.'],
  ['camberF', 'camber', 'More negative: more mid-corner grip on tarmac, less braking grip and more wear.'],
  ['camberR', 'camber', 'More negative: a steadier rear in fast corners; less gives traction out of slow ones.'],
  ['pressure', 'wheel', 'Lower: a bigger footprint on loose and wet ground. Higher: precise on tarmac.'],
];
const money = v => '$' + Math.round(v).toLocaleString('en-US');
const fmtT = t => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`;
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const btn = (cls, html, on, title) => { const b = h('button', cls, html); b.type = 'button'; if (title) b.title = title; b.onclick = on; return b; };
const fill = r => r.style.setProperty('--p', ((r.value - r.min) / ((r.max - r.min) || 1) * 100) + '%');
const setCtl = (id, v, ev = 'input') => { const e = $(id); if (!e || v == null) return; e.value = String(v); e.dispatchEvent(new Event(ev, { bubbles: true })); };
const visible = e => e && e.getClientRects().length > 0 && (e.checkVisibility ? e.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true }) : getComputedStyle(e).visibility !== 'hidden') && !e.closest('.fl-hidden');
const modalOpen = () => [...document.querySelectorAll('.ui-modal')].some(m => !m.hidden);

let S = null;   // the flow's state (one menu per page)

// Saved choices: car look (paint, finish, rims) is read by main.js for the stage car.
const loadSaved = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
export const carLook = () => ({ ...DEFAULT_LOOK, ...(loadSaved().look || {}) });

// The daily stage: the same seed, biome and weather for everyone on a UTC day (modifiers at their defaults).
export function dailyStage(d = new Date()) {
  const ymd = d.toISOString().slice(0, 10), seed = 'D' + ymd.replaceAll('-', '');
  let x = 0; for (const c of seed) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  const biomes = Object.keys(BIOMES).filter(b => b !== 'interstate'), biome = biomes[hash(x, 1) % biomes.length];
  const W = { forest: ['clear', 'overcast', 'rain', 'fog'], snow: ['snow', 'clear', 'overcast'], mountain: ['clear', 'overcast', 'fog'], desert: ['clear', 'clear', 'overcast'], mud: ['overcast', 'rain'], tarmac: ['rain', 'overcast', 'clear'] }[biome];
  return { seed, biome, weather: W[hash(x, 2) % W.length], km: 8 + hash(x, 3) % 9, ymd };
}

export function initFlow({ params }) {
  const root = $('menu'); if (!root || S) return;
  if (params.has('auto')) { $('car').add(new Option('', params.get('car') || 'fabia')); $('car').value = params.get('car') || 'fabia'; return; }   // tests / autostart: straight to the stage, no menu work
  S = { step: 'title', tt: null, preview: null, previewKey: '', tab: 'Car', pad: { prev: {}, rep: 0 }, alive: true };
  const saved = loadSaved();
  S.look = { ...DEFAULT_LOOK, ...(saved.look || {}) };
  // ---- restore the last choices (URL parameters win)
  const STAGE_KEYS = ['seed', 'biome', 'weather', 'km', 'tod', ...Object.keys(MODS)], CAR_KEYS = ['car', 'drive'], RACE_KEYS = ['mp', 'room'];
  const fromUrl = [...STAGE_KEYS, ...CAR_KEYS, ...RACE_KEYS].some(k => params.has(k));
  // car choices from CARS (the hidden select main.js reads)
  const carSel = $('car'); carSel.innerHTML = ''; for (const [id, c] of Object.entries(CARS)) carSel.add(new Option(c.name, id));
  carSel.value = params.get('car') || saved.car || 'fabia'; if (!carSel.value) carSel.value = 'fabia';
  if (!fromUrl) {
    for (const k of ['seed', 'biome', 'weather', 'km', 'tod', 'drive']) if (saved[k] != null) setCtl(k, saved[k]);
    for (const k of Object.keys(MODS)) if (saved.mods?.[k] != null) setCtl('m_' + k, saved.mods[k], MODS[k].opts ? 'change' : 'input');
    if (saved.pname) $('pname').value = saved.pname;
  } else if (params.has('tod')) setCtl('tod', params.get('tod'));
  // ---- stage step widgets
  mountApproved($('flApproved'));
  buildBiomes(); buildPills('flWeather', 'weather', WEATHER_UI); buildPills('flTod', 'tod', TOD);
  decorateMods();
  $('flRandom').onclick = () => { setCtl('seed', String(1 + Math.floor(Math.random() * 99998))); };
  const daily = dailyStage(); $('flDailyNote').textContent = `Daily stage ${daily.ymd}: ${BIOMES[daily.biome].name}, ${daily.weather}, ${daily.km} km`;
  $('flDaily').onclick = () => { setCtl('seed', daily.seed); setCtl('biome', daily.biome); setCtl('weather', daily.weather); setCtl('km', daily.km); setCtl('tod', 'seed'); resetMods(); };
  S.daily = daily; S.dailyCode = worldCode(makeWorld({ seed: daily.seed, biome: daily.biome, weather: daily.weather, stageKm: daily.km }));
  $('flDailyNote').after(Object.assign(document.createElement('div'), { id: 'flBest', className: 'fl-best', role: 'status' }));
  $('flModReset').onclick = resetMods;
  $('flCopy').onclick = () => { const c = $('code').textContent.replace(/^Stage code:\s*/, ''); navigator.clipboard?.writeText(c).then(() => { $('flCopy').textContent = 'Copied'; setTimeout(() => $('flCopy').textContent = 'Copy', 1400); }, () => {}); };
  // ---- top bar, footer, title
  root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  $('flStart').onclick = () => go('stage'); $('flQuick').onclick = () => go('drive');
  $('flBack').onclick = back; $('flNext').onclick = next;
  $('settingsBtn').onclick = () => openSettings(); $('creditsBtn').onclick = () => openCredits();
  let keys = null; $('helpBtn').onclick = () => { if (!keys) { keys = new Modal('uiKeys', 'Controls', null, { iconName: 'info', wide: true }); keys.body.append($('flKeys').content.cloneNode(true)); } keys.open(); };
  // ---- any change: keep the widgets in step, refresh the preview, save
  const onChange = e => {
    if (e?.target?.type === 'range') fill(e.target);
    syncWidgets(); schedulePreview(); scheduleSave(); showBests();
  };
  root.addEventListener('input', onChange); root.addEventListener('change', onChange);
  $('pname').addEventListener('input', scheduleSave);
  root.querySelectorAll('input[type=range]').forEach(fill);
  syncWidgets(); updateMoney(); preview(); showBests();
  // ---- input: keyboard and gamepad
  document.addEventListener('keydown', onKey, true);
  S.padRaf = requestAnimationFrame(padTick);
  addEventListener('resize', () => { if (S?.alive) { drawMaps(); } });
  // ---- first step: the URL decides (tests, shared links), else the title
  const want = params.get('step');
  go(STEPS.includes(want) ? want : fromUrl ? 'drive' : 'title', true);
  window.__flow = () => S;   // tests
}

// Free the turntable before the stage loads (main.js start()); the menu can come back (failed start).
export function leaveFlow() {
  if (!S) return;
  saveNow(); S.tt?.dispose(); S.tt = null; S.ttCar = null;
}

// ---------------------------------------------------------------- steps
function go(step, instant = false) {
  if (!S || !STEPS.includes(step)) return;
  const root = $('menu'), from = S.step, i = STEPS.indexOf(step);
  S.step = step; root.dataset.step = step;
  root.querySelectorAll('.fl-screen').forEach(s => {
    const j = STEPS.indexOf(s.dataset.screen); s.classList.toggle('on', j === i); s.classList.toggle('left', j < i);
    if (instant) { s.style.transition = 'none'; requestAnimationFrame(() => s.style.transition = ''); }
    s.inert = j !== i;
  });
  root.querySelectorAll('.fl-steps button').forEach(b => { const j = STEPS.indexOf(b.dataset.go); b.classList.toggle('on', j === i); b.classList.toggle('done', j < i); b.setAttribute('aria-current', j === i ? 'step' : 'false'); });
  root.querySelectorAll('.fl-steps .fl-link').forEach((l, k) => l.classList.toggle('done', k + 2 <= i));
  $('flNext').innerHTML = (step === 'stage' ? 'Next: Car' : 'Next: Drive') + SVG('M9 6l6 6-6 6');
  $('flBack').lastChild.textContent = step === 'stage' ? 'Title' : 'Back';
  if (from === 'car' && S.tt?.car) S.snap = S.tt.snapshot();   // the car as it was left, for the Drive summary
  if (step === 'car') enterCar(); else if (S.tt) S.tt.running = false;
  if (step === 'stage' || step === 'drive' || step === 'title') requestAnimationFrame(drawMaps);
  if (step === 'drive') summary();
  if (step === 'stage') showBests();
  if (step === 'title') lastLine();
  updateMoney();
  if (from !== step || instant) setTimeout(() => { if (S.step !== step || modalOpen()) return; const f = focusables(); (step === 'title' ? $('flStart') : step === 'drive' ? $('play') : f.find(e => e.closest('.fl-screen')))?.focus({ preventScroll: true }); }, instant ? 0 : 320);
}
const next = () => go(STEPS[Math.min(STEPS.length - 1, STEPS.indexOf(S.step) + 1)]);
const back = () => go(STEPS[Math.max(0, STEPS.indexOf(S.step) - 1)]);

// ---------------------------------------------------------------- stage step
function buildBiomes() {
  const box = $('flBiomes');
  for (const [id, B] of Object.entries(BIOMES)) {
    const U = BIOME_UI[id] || BIOME_UI.forest;
    const b = btn('fl-biome', `${SVG(P[U.icon])}<b>${U.name || B.name}</b><span>${U.sub}</span>`, () => setCtl('biome', id));
    b.dataset.v = id; b.style.background = U.bg; b.title = B.name; box.appendChild(b);
  }
}
function buildPills(boxId, ctl, table) {
  const box = $(boxId);
  for (const [id, [label, icon]] of Object.entries(table)) { const b = btn('fl-pill', SVG(P[icon]) + label, () => setCtl(ctl, id)); b.dataset.v = id; box.appendChild(b); }
}
function decorateMods() {
  for (const [k, m] of Object.entries(MODS)) {
    const c = $('m_' + k); if (!c) continue;
    const lab = c.closest('label'); if (!lab) continue;
    if (m.opts) { for (const o of c.options) o.textContent = o.value === 'biome' ? 'From the biome' : o.value[0].toUpperCase() + o.value.slice(1); continue; }
    const e = MOD_ENDS[k]; if (e) lab.append(Object.assign(h('div', 'fl-ends'), { innerHTML: `<span>${e[0]}</span><span>${e[1]}</span>` }));
    c.setAttribute('aria-label', lab.firstChild?.textContent || k);
  }
}
function resetMods() { for (const [k, m] of Object.entries(MODS)) setCtl('m_' + k, m.def, m.opts ? 'change' : 'input'); }
// Saved times (src/stage/times.js, keyed by the full stage code and the car): the best on the selected stage
// next to the seed (and the other cars' bests), and on the daily card. The approved cards show theirs (src/ui/seeds.js).
function showBests() {
  const box = $('flBest'); if (!box) return;
  const code = worldCode(selWorld()), car = $('car').value, name = id => CARS[id]?.name || id;
  const mine = bestRun(code, car), others = bestsByCar(code).filter(b => b.car !== car);
  box.replaceChildren();
  const line = (label, value, cls = '') => { const d = document.createElement('div'); d.className = cls; d.append(label + ' '); const b = document.createElement('b'); b.textContent = value; d.append(b); return d; };
  if (mine) box.append(line(`Your best · ${name(car)}`, fmtTime(mine.time), 'on'));
  else box.append(Object.assign(document.createElement('div'), { className: 'fl-sub', textContent: `No time on this stage yet with the ${name(car)}` }));
  for (const o of others.slice(0, 3)) box.append(line(name(o.car), fmtTime(o.run.time)));
  const d = S.dailyCode && bestRun(S.dailyCode, car), dn = $('flDailyNote'), dl = S.daily;
  if (dn && dl) dn.textContent = `Daily stage ${dl.ymd}: ${BIOMES[dl.biome].name}, ${dl.weather}, ${dl.km} km` + (d ? ` · your best ${fmtTime(d.time)}` : '');
}
function syncWidgets() {
  const mark = (box, v) => $(box)?.querySelectorAll('[data-v]').forEach(b => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-pressed', b.dataset.v === v); });
  mark('flBiomes', $('biome').value); mark('flWeather', $('weather').value); mark('flTod', $('tod').value);
  $('kmOut').textContent = $('km').value + ' km'; fill($('km'));
  document.querySelectorAll('#mods input[type=range]').forEach(fill);
}
const selWorld = () => makeWorld({ seed: $('seed').value, biome: $('biome').value, weather: $('weather').value, stageKm: +$('km').value, mods: Object.fromEntries(Object.keys(MODS).map(k => [k, $('m_' + k)?.value])) });
function schedulePreview() { clearTimeout(S.pvT); $('flBusy').classList.add('on'); S.pvT = setTimeout(preview, 110); }
// Road only (src/gen/road.js) + the pacenote corners: the same samples the stage will be built from.
function preview() {
  const w = selWorld(), key = worldCode(w);
  if (key === S.previewKey) { $('flBusy').classList.remove('on'); return; }
  try {
    const t0 = performance.now(), road = buildRoad(w), m = stageMap(road, buildNotes(road));
    const mix = new Array(6).fill(0); for (let i = 0; i < road.N; i += 2) mix[road.surf[i]]++;
    let up = 0, down = 0; for (let i = 5; i < road.N; i += 5) { const d = road.y[i] - road.y[i - 5]; if (d > 0) up += d; else down -= d; }
    // straights: no bend tighter than 400 m radius (flat out); share of the stage and the longest one
    let st = 0, run = 0, longest = 0; for (let i = 0; i < road.N; i++) { if (Math.abs(road.curv[i]) < 1 / 400) { st++; run++; if (run > longest) longest = run; } else run = 0; }
    S.preview = { w, road, m, mix, up, down, straight: st / road.N, longest: longest * DS, par: parTime(road, w), ms: performance.now() - t0 };
    S.previewKey = key;
  } catch (e) { console.warn('stage preview', e); }
  $('flBusy').classList.remove('on');
  drawMaps(); stats();
}
function stats() {
  const p = S.preview; if (!p) return;
  const B = BIOMES[p.w.biome], tod = TOD[$('tod').value]?.[0] || 'Seed';
  $('flMapTitle').textContent = `${B.name} · ${(p.road.L / 1000).toFixed(1)} km`;
  $('flMapSub').textContent = `Seed ${p.w.seedText} · ${WEATHER_UI[p.w.weather]?.[0] || p.w.weather} · ${tod === 'Seed' ? 'sun from the seed' : tod}`;
  const hp = p.m.corners.filter(c => c.grade === 'hairpin').length, tot = p.mix.reduce((a, b) => a + b, 0) || 1;
  const mix = SURF_UI.map(([k, l, c]) => [l, c, p.mix[SURF[k]] / tot]).filter(x => x[2] > 0.005);
  const stat = (v, l) => `<div class="fl-stat"><b>${v}</b><span>${l}</span></div>`;
  const len = m => m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m';
  $('flStats').innerHTML = stat((p.road.L / 1000).toFixed(1) + ' km', 'Length') + stat(fmtT(p.par), 'Par time') + stat(`${p.m.corners.length} · ${hp}`, 'Slow corners · hairpins') +
    stat(`${Math.round(p.straight * 100)}% · ${len(p.longest)}`, 'Straight · longest') + stat(`+${Math.round(p.up)} / −${Math.round(p.down)} m`, 'Climb / descent') +
    `<div class="fl-stat"><span>Surface</span><div class="fl-mix">${mix.map(([, c, f]) => `<i style="width:${(f * 100).toFixed(1)}%;background:${c}"></i>`).join('')}</div><div class="fl-mixl">${mix.map(([l, , f]) => `${l} ${Math.round(f * 100)}%`).join(' · ')}</div></div>`;
}
function drawMaps() {
  const p = S?.preview; if (!p) return;
  if (S.step === 'stage') drawStageMap($('flMap'), p.m);
  if (S.step === 'drive') drawStageMap($('flMiniMap'), p.m);
  if (S.step === 'title') drawArt($('flBgMap'), p.m);
}
// Title art: the stage's route as a glowing line (no labels).
function drawArt(cv, m) {
  const dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
  cv.width = W * dpr; cv.height = H * dpr; const x = cv.getContext('2d');
  const k = Math.min((W - 60) / Math.max(1, m.maxX - m.minX), (H - 60) / Math.max(1, m.maxZ - m.minZ)), ox = (W - (m.maxX - m.minX) * k) / 2 - m.minX * k, oz = (H - (m.maxZ - m.minZ) * k) / 2 - m.minZ * k;
  x.setTransform(dpr * k, 0, 0, dpr * k, dpr * ox, dpr * oz); x.lineJoin = x.lineCap = 'round';
  x.shadowColor = '#ffc21a88'; x.shadowBlur = 24 * dpr; x.strokeStyle = '#ffc21a44'; x.lineWidth = 10 / k; x.stroke(m.path);
  x.shadowBlur = 0; x.strokeStyle = '#ffc21acc'; x.lineWidth = 2.4 / k; x.stroke(m.path);
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const [p, c] of [[m.start, '#3ecf6e'], [m.finish, '#ff5a4f']]) { x.fillStyle = c; x.beginPath(); x.arc(ox + p[0] * k, oz + p[1] * k, 6, 0, 7); x.fill(); }
}
function lastLine() {
  const p = S.preview; if (!p) return;
  $('flLast').innerHTML = `Ready: <b>${BIOMES[p.w.biome].name}</b> · ${(p.road.L / 1000).toFixed(1)} km · seed <b>${p.w.seedText}</b> · <b>${CARS[$('car').value]?.name || ''}</b>`;
}

// ---------------------------------------------------------------- car step
async function enterCar() {
  renderTabs();
  if (!S.tt) {
    $('flTTLoad').classList.remove('off');
    const { Turntable } = await import('./turntable.js');
    if (!S.alive || S.tt) return;
    S.tt = new Turntable($('flTT'));
    const views = $('flViews'); views.innerHTML = '';
    for (const [v, l] of [['hero', 'Hero'], ['side', 'Side'], ['front', 'Front'], ['wheel', 'Wheel']]) views.appendChild(btn('fl-pill', l, () => S.tt?.focus(v)));
  }
  S.tt.running = S.step === 'car'; S.tt.resize();
  S.tt.setLook(S.look); S.tt.setSetup(ttSetup());
  await showCar();
}
async function showCar() {
  const id = $('car').value, tt = S.tt; useCar(id); if (!tt) return;
  $('flCarName').textContent = (CARS[id]?.name || id).replace(/\s*\(.*\)/, ''); $('flCarSub').textContent = CAR_UI[id]?.sub || '';
  if (tt.carId !== id || !tt.car) { $('flTTLoad').classList.remove('off'); await tt.setCar(id).catch(e => console.warn('turntable car', e)); }
  if (S.tt === tt) { $('flTTLoad').classList.add('off'); tt.setSetup(ttSetup()); if (S.tab === 'Paint') renderTab(); }
}
const ttSetup = () => { const s = getGarage().setup; return { rideH: s.rideH, camberF: s.camberF, camberR: s.camberR, tyre: s.tyre === 'auto' ? autoId() : s.tyre }; };
const mainSurf = () => { const p = S.preview; if (!p) return 'gravel'; let m = 0; for (let i = 1; i < p.mix.length; i++) if (p.mix[i] > p.mix[m]) m = i; return Object.keys(SURF).find(k => SURF[k] === m) || 'gravel'; };
// the stage forecast and the crew's compound: the same functions the stage car uses (src/car/setup.js, src/car/grip.js)
const fcast = () => forecast(S.preview?.w);
const autoId = () => { const f = fcast(); return autoCompound(mainSurf(), f.water, f.snow); };
const perf = () => applySetup({ world: S.preview?.w, wheels: [{ surf: mainSurf() }], road: null, configure() {} }, undefined, undefined, { place: false });
const TABS = ['Car', 'Paint', 'Setup', 'Upgrades'];
function renderTabs() {
  const box = $('flTabs'); box.innerHTML = '';
  for (const t of TABS) { const b = btn(t === S.tab ? 'on' : '', t, () => { S.tab = t; renderTabs(); }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', t === S.tab); box.appendChild(b); }
  renderTab();
}
function renderTab() {
  const body = $('flTabBody'); body.innerHTML = ''; body.scrollTop = 0;
  ({ Car: tabCar, Paint: tabPaint, Setup: tabSetup, Upgrades: tabUpgrades })[S.tab](body);
}
function seg(opts, value, on) {
  const box = h('div', 'fl-seg');
  for (const [v, l] of opts) { const b = btn(v === value ? 'on' : '', l, () => { box.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); on(v); }); box.appendChild(b); }
  return box;
}
const H2 = t => h('h2', '', t);
function tabCar(body) {
  body.append(H2('Car'));
  const cards = h('div', 'fl-cards');
  for (const [id, c] of Object.entries(CARS)) {
    const U = CAR_UI[id] || {};
    cards.appendChild(btn('fl-carcard' + ($('car').value === id ? ' on' : ''), `<b>${c.name.replace(/\s*\(.*\)/, '')}</b><em class="${U.nc ? 'nc' : ''}">${U.badge || ''}</em><span>${U.sub || ''}</span>`, () => { setCtl('car', id, 'change'); renderTab(); showCar(); }));
  }
  body.append(cards, H2('Performance'));
  useCar($('car').value); const p = perf(), bars = h('div', 'fl-bars');
  const bar = (l, v, f, out) => `<div class="fl-bar"><span>${l}</span><u><i style="transform:scaleX(${Math.max(0.03, Math.min(1, f)).toFixed(3)})"></i></u><output>${out ?? v}</output></div>`;
  bars.innerHTML = bar('Power', p.kw, p.kw / 320, p.kw + ' kW') + bar('Torque', p.nm, p.nm / 520, p.nm + ' N m') + bar('Weight', p.mass, p.mass / 2000, Math.round(p.mass) + ' kg') + bar('Power / wt', 0, (p.kw / p.mass * 1000) / 260, Math.round(p.kw / p.mass * 1000) + ' kW/t');
  body.append(bars, H2('Drivetrain'));
  if (ROADCAR) { body.append(h('p', 'fl-note', DRIVE_NOTE[carSpec($('car').value).drive]), h('p', 'fl-note', 'A road car, as its maker built it, on all-season tyres: Setup and Upgrades are for the rally car.')); return; }
  const note = h('p', 'fl-note', DRIVE_NOTE[$('drive').value]);
  body.append(seg([['awd', 'AWD'], ['rwd', 'RWD'], ['fwd', 'FWD']], $('drive').value, v => { setCtl('drive', v, 'change'); note.textContent = DRIVE_NOTE[v]; }), note);
  body.append(h('p', 'fl-note', 'Power, torque and weight follow your upgrades (Upgrades tab).'));
}
function tabPaint(body) {
  const L = S.look, apply = patch => { Object.assign(L, patch); S.tt?.setLook(L); scheduleSave(); };
  body.append(H2('Livery'), seg([['1', 'Works livery'], ['0', 'Solid colour']], L.livery === false ? '0' : '1', v => apply({ livery: v === '1' })));
  body.append(h('p', 'fl-note', 'Works livery: the colour tints the livery’s base. Solid colour: one colour all over.'));
  body.append(H2('Paint'));
  const sws = h('div', 'fl-swatches');
  const mark = (box, v) => box.querySelectorAll('.fl-sw').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  for (const c of PAINTS) { const b = btn('fl-sw', '', () => { apply({ paint: c }); mark(sws, c); S.tt?.focus('hero'); }, c === '#ffffff' ? 'White (works colours)' : c); b.dataset.v = c; b.style.background = c; sws.appendChild(b); }
  const pick = h('label', 'fl-color'); pick.title = 'Any colour'; const ci = Object.assign(document.createElement('input'), { type: 'color', value: L.paint }); ci.setAttribute('aria-label', 'Custom paint colour');
  ci.oninput = () => { apply({ paint: ci.value }); mark(sws, ci.value); }; pick.style.background = 'conic-gradient(#f33,#ff3,#3f3,#3ff,#33f,#f3f,#f33)'; pick.appendChild(ci); sws.appendChild(pick);
  mark(sws, L.paint); body.append(sws);
  body.append(H2('Finish'), seg(Object.entries(FINISHES).map(([k, f]) => [k, f.label]), L.finish, v => apply({ finish: v })));
  body.append(H2('Rims'));
  const car = S.tt?.car, rimOk = car && car._lookMats ? !!car._lookMats.rim : true;
  const rs = h('div', 'fl-swatches');
  for (const c of RIMS) { const b = btn('fl-sw' + (c ? '' : ' none'), '', () => { apply({ rim: c }); mark(rs, c); S.tt?.focus('wheel'); }, c || 'Stock'); b.dataset.v = c; if (c) b.style.background = c; b.disabled = !rimOk; rs.appendChild(b); }
  mark(rs, L.rim || ''); body.append(rs);
  if (!rimOk) body.append(h('p', 'fl-note', 'This model’s rims are part of one wheel texture: no rim colour.'));
}
// Peak grip per surface with the chosen compound and pressure in the stage's forecast weather (the stage
// car runs the same model per wheel): bar = friction against dry tarmac on its standard tyre; the
// surfaces of this stage first, with their share.
const gripBox = h('div', 'fl-bars');
function drawGrip() {
  const p = S.preview, t = gripTable(getGarage().setup, p?.w, mainSurf()), fc = t.forecast;
  const share = {}; if (p) { const tot = p.mix.reduce((a, b) => a + b, 0) || 1; for (const [k] of SURF_UI) share[k] = p.mix[SURF[k]] / tot; }
  const rows = SURF_UI.filter(([k]) => !p || share[k] > 0.005).concat(p ? SURF_UI.filter(([k]) => share[k] <= 0.005 && k !== 'ice') : []);
  gripBox.innerHTML = `<p class="fl-note">${fc.text ? fc.text + ' · ' : ''}${COMPOUNDS[t.compound].label}. μ = peak friction; % = against the right tyre on a dry day.</p>` + rows.map(([k, l]) => {
    const r = t.surf[k], pc = Math.round(r.k * 100), sh = share[k] > 0.005 ? ` ${Math.round(share[k] * 100)}%` : '';
    return `<div class="fl-bar"><span>${l}${sh}</span><u><i style="transform:scaleX(${Math.max(0.03, Math.min(1, r.mu / 1.25)).toFixed(3)})"></i></u><output>μ ${r.mu.toFixed(2)} · ${pc}%</output></div>`;
  }).join('');
}
function tabSetup(body) {
  const g = getGarage();
  body.append(H2('Suspension and tyres'), h('p', 'fl-note', 'The car on the left shows ride height, camber (tilt drawn 2.5x) and the tyres as you change them.'));
  for (const [id, view, fx] of TUNE_UI) {
    const t = TUNABLES[id], r = rangeOf(id), v = +g.setup[id];
    const box = h('div', 'fl-tune'), out = h('output'), inp = Object.assign(document.createElement('input'), { type: 'range', min: r.min, max: r.max, step: r.step, value: v });
    inp.setAttribute('aria-label', t.label);
    const show = x => { out.textContent = (t.step < 0.1 ? (+x).toFixed(2) : t.step < 1 ? (+x).toFixed(1) : Math.round(x)) + ' ' + t.unit; fill(inp); };
    inp.oninput = e => { e.stopPropagation(); const s = setSetup({ [id]: +inp.value }); show(s[id]); S.tt?.setSetup(ttSetup()); S.tt?.focus(view); if (id === 'pressure') drawGrip(); };
    inp.onchange = e => e.stopPropagation();
    box.append(Object.assign(h('div', 'hd'), { innerHTML: `<span>${t.label}</span>` }), inp, h('div', 'fx', fx)); box.firstChild.append(out); show(v);
    body.append(box);
  }
  body.append(H2('Tyre compound'));
  const comp = h('div', 'fl-comp'), info = h('p', 'fl-note'), aid = autoId();
  const say = id => { info.textContent = id === 'auto' ? `Auto: the crew fits ${COMPOUNDS[aid].label.toLowerCase()} for this stage.` : COMPOUNDS[id].info; };
  for (const id of ['auto', ...Object.keys(COMPOUNDS)]) {
    const b = btn(g.setup.tyre === id ? 'on' : '', `<i style="--c:${COMP_COL[id]}"></i>${id === 'auto' ? 'Auto' : COMPOUNDS[id].label}`, () => {
      setSetup({ tyre: id }); comp.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); say(id); S.tt?.setSetup(ttSetup()); S.tt?.focus('wheel'); drawGrip(); });
    comp.appendChild(b);
  }
  say(g.setup.tyre); body.append(comp, info, H2('Grip on this stage'), gripBox);
  drawGrip();
  body.append(btn('ghost fl-wide', SVG('M14.7 6.3a4 4 0 0 0-5.4 5.1L3 17.7 6.3 21l6.3-6.3a4 4 0 0 0 5.1-5.4l-2.5 2.5-2.6-.7-.7-2.6z') + 'Full garage: dampers, diffs, gearing…', () => openGarage({ world: S.preview?.w, tab: 'Setup', onClose: () => { S.tt?.setSetup(ttSetup()); updateMoney(); renderTab(); } })));
}
function tabUpgrades(body) {
  const g = getGarage();
  body.append(Object.assign(H2('Upgrades'), {}));
  body.append(h('p', 'fl-note', `Wallet ${money(g.money)}. Every part changes the physics; prize money comes from stage results.`));
  let grp = '';
  for (const [id, U] of Object.entries(UPGRADES)) {
    if (U.group !== grp) { grp = U.group; body.append(h('div', 'fl-upgrp', grp)); }
    const tier = g.owned[id] || 0, nx = nextTier(id), row = h('div', 'fl-up' + (nx ? '' : ' max'));
    row.innerHTML = `<b>${U.label}</b><div class="pips">${U.tiers.map((_, i) => `<i class="${i < tier ? 'on' : ''}"></i>`).join('')}</div><div class="nx">${nx ? `Next: ${nx.name} · ${nx.info}` : `Fitted: ${U.tiers[tier - 1].name}`}</div>`;
    const b = btn('', nx ? money(nx.price) : 'Maxed', () => {
      const r = buy(id); if (!r.ok) { b.textContent = r.reason || 'Not enough money'; setTimeout(() => renderTab(), 1300); return; }
      updateMoney(); renderTab(); const f = [...$('flTabBody').querySelectorAll('.fl-up button')].find(x => x.closest('.fl-up').firstChild.textContent === U.label); f?.focus();
    }, nx ? `Buy ${nx.name}` : '');
    b.disabled = !nx || nx.price > g.money; row.appendChild(b); body.append(row);
  }
}
function updateMoney() { $('flMoney').textContent = money(getGarage().money); }

// ---------------------------------------------------------------- drive step
function summary() {
  const p = S.preview, g = getGarage(), id = $('car').value, tyre = g.setup.tyre === 'auto' ? 'Auto (' + COMPOUNDS[autoId()].label + ')' : COMPOUNDS[g.setup.tyre]?.label;
  const stat = (v, l) => `<div class="fl-stat"><b>${v}</b><span>${l}</span></div>`;
  const img = $('flCarSnap'); if (S.snap) { img.src = S.snap; img.hidden = false; } else img.hidden = true;
  $('flSummary').innerHTML = (p ? stat(`${BIOMES[p.w.biome].name} · ${(p.road.L / 1000).toFixed(1)} km`, 'Stage') + stat(`${WEATHER_UI[p.w.weather]?.[0]} · ${TOD[$('tod').value]?.[0]}`, 'Conditions') + stat(fmtT(p.par), 'Par time') : '') +
    stat(`${(CARS[id]?.name || id).replace(/\s*\(.*\)/, '')} · ${(carSpec(id).drive || $('drive').value).toUpperCase()}`, 'Car') + stat(`<i style="display:inline-block;width:11px;height:11px;border-radius:50%;background:${S.look.paint};vertical-align:-1px;border:1px solid #fff4"></i> ${FINISHES[S.look.finish]?.label || ''}${S.look.livery === false ? ' solid' : ' livery'}`, 'Paint') +
    stat(tyre || '', 'Tyres') + stat(money(g.money), 'Wallet') + stat(p ? `seed ${p.w.seedText}` : '', 'Seed');
}

// ---------------------------------------------------------------- saving
function scheduleSave() { clearTimeout(S.svT); S.svT = setTimeout(saveNow, 250); }
function saveNow() {
  if (!S) return; clearTimeout(S.svT);
  const o = { seed: $('seed').value, biome: $('biome').value, weather: $('weather').value, km: +$('km').value, tod: $('tod').value, car: $('car').value, drive: $('drive').value, pname: $('pname').value,
    mods: Object.fromEntries(Object.keys(MODS).map(k => [k, $('m_' + k)?.value])), look: S.look };
  try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* private mode */ }
}

// ---------------------------------------------------------------- keyboard / gamepad navigation
function focusables() {
  const root = $('menu'), scr = root.querySelector('.fl-screen.on');
  const all = [...root.querySelectorAll('.fl-top button, .fl-foot button')].concat(scr ? [...scr.querySelectorAll('button, input, select, summary, a[href]')] : []);
  return all.filter(e => !e.disabled && e.tabIndex >= 0 && visible(e));
}
// Move focus to the nearest control in a direction (screen-space): primary distance plus twice the sideways offset.
function moveFocus(dx, dy) {
  const f = focusables(), cur = document.activeElement;
  if (!f.includes(cur)) { (f.find(e => e.closest('.fl-screen')) || f[0])?.focus(); return; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bs = Infinity;
  for (const e of f) {
    if (e === cur) continue; const r = e.getBoundingClientRect(), bx = r.left + r.width / 2, by = r.top + r.height / 2;
    const along = dx ? (bx - ax) * dx : (by - ay) * dy, side = dx ? Math.abs(by - ay) : Math.abs(bx - ax);
    const edge = dx ? (dx > 0 ? r.left >= a.right - 4 : r.right <= a.left + 4) : (dy > 0 ? r.top >= a.bottom - 4 : r.bottom <= a.top + 4);
    if (along <= 0 || !edge) continue; const s = along + side * 2; if (s < bs) { bs = s; best = e; }
  }
  if (best) { best.focus(); best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
}
function onKey(e) {
  if (!S?.alive || $('menu').style.display === 'none' || modalOpen() || garageOpen()) return;
  const t = e.target, typing = t.tagName === 'INPUT' && t.type !== 'range' && t.type !== 'color' || t.tagName === 'SELECT';
  if (e.code === 'Escape') { if (S.step !== 'title') { back(); e.preventDefault(); } return; }
  if (e.code === 'PageDown') { next(); e.preventDefault(); return; }
  if (e.code === 'PageUp') { back(); e.preventDefault(); return; }
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code]; if (!dir) return;
  if (t.type === 'range' && dir[0]) return;   // left / right moves the slider
  if (typing && (dir[0] || t.tagName === 'SELECT')) return;   // caret / option keys
  e.preventDefault(); e.stopPropagation(); moveFocus(...dir);
}
function padTick() {
  if (!S?.alive) return;
  if ($('menu').style.display === 'none') { S.padRaf = 0; return; }   // the stage is up: the game reads the pad now
  S.padRaf = requestAnimationFrame(padTick);
  if (!navigator.getGamepads) return;
  const busy = modalOpen() || garageOpen(), now = performance.now(), prev = S.pad.prev;
  for (const p of navigator.getGamepads() || []) {
    if (!p || p.mapping !== 'standard') continue;
    const b = i => (p.buttons[i]?.value || 0) > 0.5, ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    const st = { l: b(14) || ax < -0.6, r: b(15) || ax > 0.6, u: b(12) || ay < -0.6, d: b(13) || ay > 0.6, a: b(0), b: b(1), lb: b(4), rb: b(5), start: b(9) };
    if (busy || S.pad.skip) { Object.assign(prev, st); S.pad.skip = busy; continue; }
    const edge = k => st[k] && !prev[k];
    const dirK = ['l', 'r', 'u', 'd'].find(k => st[k]);
    if (dirK && (edge(dirK) || now > S.pad.rep)) {
      const el = document.activeElement, dx = dirK === 'l' ? -1 : dirK === 'r' ? 1 : 0, dy = dirK === 'u' ? -1 : dirK === 'd' ? 1 : 0;
      if (el?.type === 'range' && dx) { if (dx > 0) el.stepUp(); else el.stepDown(); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
      else moveFocus(dx, dy);
      S.pad.rep = now + (edge(dirK) ? 420 : 120);
    }
    if (edge('a')) { const el = document.activeElement; if (el?.tagName === 'SELECT') { const n = el.options.length; el.selectedIndex = (el.selectedIndex + 1) % n; el.dispatchEvent(new Event('change', { bubbles: true })); } else el?.click?.(); }
    if (edge('b') && S.step !== 'title') back();
    if (edge('rb') || edge('start')) next();
    if (edge('lb')) back();
    // car screen: right stick turns the car, triggers zoom
    if (S.step === 'car' && S.tt) {
      const rx = p.axes[2] || 0, ry = p.axes[3] || 0, dz = (p.buttons[7]?.value || 0) - (p.buttons[6]?.value || 0);
      if (Math.abs(rx) > 0.15 || Math.abs(ry) > 0.15) S.tt.orbit(-rx * 0.04, ry * 0.02);
      if (Math.abs(dz) > 0.1) S.tt.zoom(1 - dz * 0.025);
    }
    Object.assign(prev, st);
  }
}
