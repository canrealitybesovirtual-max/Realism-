// Rally VR: bootstrap, frame loop, cameras, stage timing, VR seat + wheel, profiler.
import * as THREE from 'three';
import { makeWorld, worldCode, BIOMES, WEATHER, MODS, surfaceOf } from './gen/world.js';
import { buildRoad, DS } from './gen/road.js';
import { pickProfile } from './quality.js';
import { ASSET } from './render/assets.js';
import { terrainMaterial, roadMaterial, U } from './render/materials.js';
import { makeSky, sunFor } from './render/sky.js';
import { installFog, setupLook, prepObject, addShadowOnly, lookUpdate, render, LOOK, makeContactShadow } from './render/look.js';
import { buildVegLib } from './render/veg.js';
import { Chunks } from './world/chunks.js';
import { Vehicle, CAR } from './car/vehicle.js';
import { buildCar, CARS } from './car/carModel.js';
import { Input } from './input.js';
import { Fx } from './fx/fx.js';
import { Weather } from './fx/weather.js';
import { CarAudio } from './fx/audio.js';
import { Mirrors } from './render/mirrors.js';
import { Pacenotes } from './pacenotes.js';
import { Stage } from './stage/dressing.js';
import { Net } from './net/net.js';
import { VRSeat, requestVR } from './xr/vr.js';
import { autopilot } from './car/autopilot.js';
import { LearnDrive, styleText, GENES } from './car/learndrive.js';   // learning auto drive: L, the pause menu or ?learn
import { settings, change as setSetting, onSettings, openSettings, speedOut, applyHud } from './ui/settings.js';
import { applyAssists } from './car/assists.js';
import { applySetup, startDamage, parTime, award, getGarage } from './car/setup.js';
import { DesktopView, hudAids } from './view.js';
import { initFlow, leaveFlow, carLook, todSun } from './ui/flow.js';   // pre-race flow: title, stage, car, drive
import { applyLook } from './ui/turntable.js';
import { PauseMenu } from './ui/pause.js';
import { stageMap, MiniMap, splitsOf } from './ui/map.js';
import { LoadingScreen } from './ui/loading.js';
import { MapBoard, startVRLoading } from './ui/mapboard.js';
import { PreStage } from './ui/prestage.js';
import { CarEntry } from './ui/entry.js';
import { openGarage, garageOpen } from './ui/garage.js';
import { showResults, closeResults, resultsOpen } from './ui/results.js';
import { VRResults } from './xr/vrresults.js';
import { finishS, stopS, stopControl } from './stage/finish.js';   // flying finish, stop control, the auto-brake after the line
import { recordRun, bestRun, topRuns, fmtTime, fmtDelta } from './stage/times.js';   // saved times per stage code + car
import { nextStageCode, stageParams } from './ui/seeds.js';
import { buildNotes } from './pacenotes.js';
import { CHUNK } from './gen/chunk.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
if ('serviceWorker' in navigator && !params.has('nosw')) navigator.serviceWorker.register('./sw.js').catch(e => console.warn('service worker', e));   // cache-first assets (sw.js)
const apK = params.has('autopilot') ? (+params.get('autopilot') || 0.65) : 0;   // ?autopilot[=k]: src/car/autopilot.js drives the run (tests, demos); k = grip fraction it uses
if (params.has('emulate')) await import('./xr/emulate.js').then(m => m.installEmulator(params.get('emulate')));   // IWER WebXR emulator (tests, no headset)
for (const k of ['seed', 'biome', 'weather', 'km', 'drive', 'car', 'quality', 'mp', 'room']) if (params.has(k)) $(k).value = params.get(k);
// seed modifier controls, built from MODS (docs/SEEDS.md)
const LABEL = { road: 'Road surface', trend: 'Downhill / uphill', relief: 'Terrain height (0 flat)', jumps: 'Jumps and crests', sharpness: 'Turn sharpness', twist: 'Corners (straight to twisty)', trees: 'Tree density', width: 'Road width' };
for (const [k, m] of Object.entries(MODS)) {
  const l = document.createElement('label'); l.textContent = LABEL[k];
  if (m.opts) { const s = document.createElement('select'); s.id = 'm_' + k; for (const o of m.opts) s.add(new Option(o === 'biome' ? 'from biome' : o, o)); s.value = params.get(k) ?? m.def; l.appendChild(s); }
  else { const w = document.createElement('span'); w.style.display = 'flex'; w.style.gap = '6px'; const r = document.createElement('input'); r.type = 'range'; r.id = 'm_' + k; r.min = m.min; r.max = m.max; r.step = 0.05; r.value = params.get(k) ?? m.def; const o = document.createElement('output'); o.textContent = r.value; r.oninput = () => { o.textContent = r.value; showCode(); }; w.append(r, o); l.appendChild(w); }
  $('mods').appendChild(l);
}
const modsSel = () => Object.fromEntries(Object.keys(MODS).map(k => [k, $('m_' + k).value]));
const showCode = () => { $('code').textContent = 'Stage code: ' + worldCode(makeWorld({ seed: $('seed').value, biome: $('biome').value, weather: $('weather').value, stageKm: +$('km').value, mods: modsSel() })); };
for (const id of ['seed', 'biome', 'weather', 'km']) $(id).addEventListener('input', showCode); document.querySelectorAll('#mods select').forEach(s => s.onchange = showCode); showCode();
$('mp').onchange = () => { $('codeRow').hidden = !/join|codriver/.test($('mp').value); };
$('mp').onchange();
// shipping pieces (src/ui/): saved settings, approved stages, credits
if (!params.has('quality')) $('quality').value = settings.quality;
$('quality').addEventListener('change', () => setSetting('quality', $('quality').value)); onSettings((k, v) => { if (k === 'quality') $('quality').value = v; });
initFlow({ params });   // src/ui/flow.js: the menu's steps, approved stages, settings / credits / garage buttons, saved choices
let G = null;
$('play').onclick = () => start(false);
$('vr').onclick = () => { const req = requestVR(); start(true, null, req).catch(e => { console.error(e); $('load').textContent = 'Could not start: ' + (e.message || e); }).finally(() => { if (!G) req.then(s => s?.end().catch(() => {})); }); };   // ask for the session inside the click (WebXR needs the gesture); a start that fails or stops in the menu ends it
if (params.has('auto') || params.has('learn')) setTimeout(() => start(false), 50);
else if (sessionStorage.getItem('rally.autostart')) { sessionStorage.removeItem('rally.autostart'); setTimeout(() => start(false), 50); }   // results screen "Next stage" (desktop): the next stage starts at once
if (params.has('mods')) document.getElementById('modsBox').open = true;

async function start(vr, override, xrReq) {
  const sel = override || { seed: $('seed').value, biome: $('biome').value, weather: $('weather').value, stageKm: +$('km').value, drive: $('drive').value, car: $('car')?.value, quality: $('quality').value, mp: $('mp').value, code: $('room').value, mods: modsSel(), tod: $('tod')?.value };
  leaveFlow();   // the menu's car turntable frees its renderer before the stage loads
  $('load').textContent = 'Generating stage…';
  const net = sel.mp !== 'solo' ? new Net() : null;
  let world = makeWorld(sel);
  if (net) { try { world = await net.open(sel.mp, sel.code, world, msg => $('load').textContent = msg); } catch (e) { $('load').textContent = e.message || String(e); net.close(); return; } }   // joiners take the host's world; a refusal (version / stage mismatch, no room) is shown in the menu
  const q = pickProfile(sel.quality, settings); ASSET.q = q.texQ; ASSET.maxAniso = q.aniso;   // + the player's graphics overrides; Quest: the 512 px texture set
  const LS = new LoadingScreen(); LS.stage(world, worldCode(world), world.stageKm); LS.mark('stage seed', 0.05, 'Building the road');
  // ---- renderer
  const renderer = new THREE.WebGLRenderer({ antialias: q.msaa > 0, powerPreference: 'high-performance' });
  renderer.setPixelRatio(q.pixelRatio); renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = +(params.get('exp') || 0.9); renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = q.shadows > 0; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = true;
  renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local'); renderer.xr.setFramebufferScaleFactor(+(params.get('fb') || q.fbScale));   // ?fb= override (emulator tests)
  document.body.appendChild(renderer.domElement);
  // the stage map board (src/ui/mapboard.js): in the headset from the first second of loading, then beside the car in the pre-stage
  const board = new MapBoard(); board.info(LS.title.textContent, LS.meta.textContent);
  { const mark = LS.mark.bind(LS); LS.mark = (name, frac, next) => { mark(name, frac, next); if (name !== 'first frames') board.progress(frac, next || ''); }; }
  const vload = vr ? await startVRLoading(renderer, xrReq, board, q.foveation || 0) : null;   // VR: session now, map panel in front of the head
  window.__rallyLoading = () => ({ board, vload, presenting: renderer.xr.isPresenting });   // tests (tools/tests/vr-iwer.cjs)
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, Math.max(q.view * 1.25 + 400, (q.farField || 0) * 1.05));   // far: the horizon terrain must be inside the frustum
  addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
  // ---- world
  const B = BIOMES[world.biome];
  LOOK.sunDir.copy(todSun(sunFor(world), sel.tod));   // the seed decides the sun; the menu's time of day can raise / lower it (azimuth kept)
  installFog(LOOK.sunDir, world.mods.relief > 1.5 ? 0.006 : 0.009, q.cascades);
  const sky = makeSky(scene, renderer, B, world.weather, q, world.biome);
  setupLook(renderer, scene, camera, q, sky);
  const tRoad = performance.now(); const road = net?.road || buildRoad(world); const roadMs = performance.now() - tRoad;
  const smap = stageMap(road, buildNotes(road)); LS.map(smap); board.map(smap); LS.mark('road', 0.12, 'Trees and ground cover');
  const carP = buildCar(world.seedText, { id: sel.car, lite: !!q.carLite });   // lite (Quest): cockpit-visible exterior only, LOD1 cabin in the chase view   // the car loads while the vegetation and terrain build
  const mats = { terrain: terrainMaterial(world.biome), road: roadMaterial(world.biome, surfaceOf(world)) };
  const lib = await buildVegLib(renderer, q, world); LS.mark('vegetation', 0.35, 'Terrain around the start');
  // coarser shadow cascades draw the next LOD of each caster (look.js CasterSets)
  for (const t of Object.values(lib)) if (Array.isArray(t) && t[0] && t[1]) t[0].forEach((p, j) => { const lo = t[1][j]; if (p?.geo && lo?.geo && lo.geo !== p.geo) LOOK.casterLod.set(p.geo, { geo: lo.geo, mat: lo.mat }); });
  const chunks = new Chunks(scene, world, mats, lib, q); chunks.onAdd = prepObject; if (chunks.veg) LOOK.near?.addPool(chunks.veg);   // shadows from the unculled vegetation lists
  const stage = new Stage(scene, world, road, q, { onAdd: prepObject, chunks });   // src/stage/: start / finish, boards, posts, bales, tape, spectators (loads in parallel)
  await chunks.ready; LS.mark('terrain workers', 0.5, 'The car');
  const veh = new Vehicle(world, road, chunks, sel.drive); if (params.has('at')) veh.resetTo(+params.get('at'));
  applySetup(veh); startDamage(veh); applyAssists(veh, settings);   // the garage's tuning and upgrades (src/car/setup.js), driver aids
  const car = await carP; applyLook(car, carLook()); LS.mark('car', 0.62, 'Stage dressing and crowd'); scene.add(car.root); prepObject(car.root); addShadowOnly(car.shadowOnly);   // src/car/carModel.js: GLB car (?car=fabia|rallycar)
  const contact = makeContactShadow(); contact.position.set(0, -CAR.cogH + 0.03, -0.12); car.root.add(contact);   // sky occlusion under the floor
  if (net?.role === 'codriver' && car.eye) { car.eye.x *= -1; car.otherSeat = true; }   // co-driver: the other seat of the driver's car (no driver-seat cockpit culling)
  const view = new DesktopView(camera, car, CAR.cogH);   // src/view.js: desktop cameras + seat / FOV / shake / chase settings
  const weather = new Weather(scene, camera, world, q);
  const fx = new Fx(scene, world, road, q);
  const input = new Input(), pace = new Pacenotes(road, world);
  pace.onCall = n => { if (n.kind === 'corner' || n.kind === 'jump' || n.kind === 'crest') car.crew?.codriver?.gesture?.(); };
  // ---- camera rig (VR: the rig rides in the car, the headset moves the camera inside it)
  const rig = new THREE.Group(); rig.add(camera); scene.add(rig);
  const vrs = new VRSeat({ renderer, rig, camera, scene, car, q, input, noWheel: net?.role === 'codriver' });   // src/xr/vr.js: seat, wheel, dash HUD, haptics, comfort
  Object.defineProperty(vrs, 'units', { get: () => settings.units });   // dash display speed unit
  const mirrors = new Mirrors(renderer, scene, car, q, chunks.veg);   // src/render/mirrors.js: door + rear-view mirrors (shared rear camera)
  let camMode = vr ? 0 : Math.max(0, ['cockpit', 'chase', 'bonnet'].indexOf(params.get('cam') || settings.camera)); const CAMS = ['cockpit', 'chase', 'bonnet'];
  // preload the start area before the clock starts
  const walkOn = (!apK && !params.has('auto') && !params.has('learn') && !params.has('mpauto')) || params.has('prestage');   // walk round the car before the start (tests go straight to the countdown)
  const preOn = !net && walkOn;   // solo: phase 'prestage' between loading and the countdown
  const mpWalk = !!net && walkOn && net.role !== 'codriver';   // multiplayer: walk round in the lobby, get in; the host's start waits for everyone seated (src/net/net.js)
  if (net) net.walk = mpWalk;
  const splits = splitsOf(road), minimap = new MiniMap(smap); let showMap = true;
  // saved times (src/stage/times.js): keyed by the full stage code and the car; autopilot runs and runs started down the stage (?at) are not saved or paid (?record: tests)
  const code = worldCode(world), carId = sel.car || 'fabia', recordOn = (!apK && !params.has('at')) || params.has('record'), pb = bestRun(code, carId);
  const st = { t: 0, phase: 'loading', count: 3, finish: finishS(road), stop: stopS(road), best: pb?.time || 0, bestSplits: pb?.splits || [], split: [] };
  G = { renderer, scene, camera, world, road, chunks, veh, car, q, st, net, input, rig, vrs };
  $('menu').style.display = 'none';
  const audio = new CarAudio(world); audio.start(); stage.audio = audio;
  { const shot = audio.shot?.bind(audio); if (shot) audio.shot = (n, o) => { if (/^antilag\//.test(n)) car.backfire?.(1); return shot(n, o); }; }   // a flame at the tailpipe with every recorded bang / pop (src/car/carModel.js)
  pace.useAudio(audio.ctx, audio.voice);   // recorded engine / surfaces / crowd, recorded co-driver words
  const applyAudio = () => { if (audio.out) audio.out.gain.value = 0.5 * settings.volume; pace.on = settings.voice; pace.setVolume(settings.volume * settings.volVoice); pace.leadK = settings.paceTiming;
    for (const b of [audio.world3d, audio.dry]) if (b) b.gain.value = settings.volAmbient; audio.mix = { engine: settings.volEngine, effects: settings.volEffects }; }; applyAudio();   // engine / effects mix: read by src/fx/audio.js
  await stage.ready.catch(e => console.warn('stage dressing', e)); LS.mark('stage dressing', 0.8, 'Compiling shaders');
  await renderer.compileAsync(scene, camera).catch(e => console.warn('shader precompile', e)); LS.mark('shaders', 0.9, 'Streaming the terrain near the start');
  Object.assign(G, { audio, stage, pace, mirrors, mats, fx, weather, sky, board, view, getCam: () => camMode });   // tests (tools/tests/matrix.cjs)
  onSettings(k => { applyAudio(); if (k === 'camera' && !renderer.xr.isPresenting) camMode = Math.max(0, CAMS.indexOf(settings.camera));
    applyAssists(veh, settings, k); applyHud($('hud')); if (k === 'seatY' || k === 'seatZ') view.applySeat(); });
  applyHud($('hud'));
  const prof = $('prof'); let showProf = params.has('prof');
  const note = (t, ms = 1600) => { $('note').textContent = t; clearTimeout(note.h); note.h = setTimeout(() => $('note').textContent = '', ms); };
  // pause menu (src/ui/pause.js): Esc / pad Menu / on-screen button. Solo: the stage freezes while it is open.
  const resetToRoad = () => { veh.resetTo(Math.max(10, veh.s - 10), 0); if (st.phase === 'run') { st.t += 5; st.pen = (st.pen || 0) + 5; st.resets = (st.resets || 0) + 1; note('Reset +5 s'); } else note('Reset'); };   // after the finish: no penalty
  const restartStage = () => { if (entry.active) entry.stop(); veh.resetTo(20, 0); veh.impacts.length = 0; for (const k of Object.keys(veh.damage)) veh.damage[k] = 0; startDamage(veh); car.repair(); stage.reset(); globalThis.speechSynthesis?.cancel(); Object.assign(st, { t: 0, pen: 0, resets: 0, jump: false, countS: null, split: [], splitDelta: null, res: null, shown: false, stopped: false, phase: st.phase === 'loading' ? 'loading' : 'count', cd: params.has('nocount') ? 0.01 : 3.5, lastC: null }); closeResults(); vres?.hide(); pace.reset(veh.s); $('pace').textContent = ''; view.reset(); note('Restart'); };
  const pause = new PauseMenu({ pause: () => { if (!net) { audio.ctx?.suspend?.(); globalThis.speechSynthesis?.pause(); } }, resume: () => { audio.ctx?.resume?.(); globalThis.speechSynthesis?.resume(); }, restart: restartStage, reset: resetToRoad, quit: () => quitToMenu(renderer, net), canRestart: () => net ? 'Multiplayer: the host starts each run.' : true,
    map: () => ({ m: smap, s: veh.s }), learn: net ? null : { label: () => 'Auto drive (learning): ' + (LD.on ? 'on' : 'off'), toggle: () => ldToggle() }, garage: o => openGarage({ ...o, veh, world }), canGarage: () => !net && st.phase !== 'run' && st.phase !== 'count' });
  G.pause = pause; G.restart = restartStage; vrs.pause = pause;
  // pre-stage (src/ui/prestage.js): walk round the car, garage, get in -> countdown
  // getting in (src/ui/entry.js): first-person walk to the door, door opens, duck in, door shuts -> countdown
  const entry = new CarEntry({ camera, rig, car, veh, vrs, audio, onDone: () => { view.reset(); if (net) net.setSeated(true); else { st.phase = 'count'; st.cd = 3.5; st.lastC = null; } } });
  const prestage = new PreStage({ camera, rig, car, veh, renderer, board: net ? null : board.group, canGetIn: () => net ? true : st.ready, onGetIn: () => { if (!net) st.phase = 'entry'; entry.begin(renderer.xr.isPresenting ? renderer.xr : null); }, onGarage: net ? null : () => openGarage({ veh, world }), onHint: t => note(t, 4000) });   // multiplayer: no garage (same car for everyone's verified times)
  // multiplayer lobby: walk round the car until getting in; a start (or spectating) while still outside seats the player at once
  const mpLobby = () => {
    const out = prestage.active || entry.active;
    if (st.phase === 'lobby' && !net.spec && !net.seated && !out && !st.walked) { st.walked = true; vload?.stop(); prestage.begin(); }
    else if (out && st.phase !== 'lobby') { if (prestage.active) prestage.end(true); entry.stop(); prestage.driverVis(true); view.reset(); net.setSeated(true); }
  };
  prestage.paused = () => pause.isOpen || garageOpen(); prestage.entry = entry; entry.paused = () => pause.isOpen; G.prestage = prestage; G.entry = entry; G.minimap = minimap;
  const ghostPts = [], ghosts = () => { ghostPts.length = 0; if (net) for (const g of net.ghosts.values()) if (g.ok && g.proxy?.p) ghostPts.push(g.proxy.p); return ghostPts; };
  // ---- the finish (solo and multiplayer): save the run, prize money, results panels
  const vres = new VRResults(vrs); G.vres = vres;   // src/xr/vrresults.js: the results in the headset
  const leaveTo = (p, step) => { for (const k of ['auto', 'autopilot', 'nocount', 'at', 'emulate', 'record', 'prestage']) p.delete(k); p.set('step', step); quitToMenu(renderer, net, p); };   // to the menu at that step
  const finishRun = () => {
    const time = st.t, pen = st.pen || 0, dist = st.finish - (st.s0 ?? 20), dmg = Math.max(veh.damage.front, veh.damage.rear, veh.damage.left, veh.damage.right) || 0, g = getGarage();
    const run = { time, splits: st.split.map(x => x.t), pen, resets: st.resets || 0, jump: !!st.jump, dmg: +dmg.toFixed(3), avg: +(dist / Math.max(1, time)).toFixed(2), mp: !!net,
      setup: [`tyres ${g.setup.tyre}`, ...Object.entries(g.owned).filter(([, t]) => t > 0).map(([k, t]) => `${k} ${t}`)].join(', '),
      assists: [...['tc', 'abs', 'esc', 'brakeAssist', 'counterSteer'].filter(k => settings[k] && settings[k] !== 'off').map(k => `${k} ${settings[k]}`), `gears ${settings.gears}`, apK ? 'autopilot' : '', LD.on ? 'learning auto drive' : ''].filter(Boolean).join(', ') };
    const rec = recordOn && !LD.on ? recordRun(code, carId, run) : { run: { date: Date.now(), ...run }, rank: 0, count: 0, prevBest: pb, newBest: false, top: topRuns(code, carId) };
    if (rec.newBest) { st.best = time; st.bestSplits = run.splits; }
    const par = parTime(road, world), prize = !net && recordOn && !LD.on ? award({ finished: true, time, par, km: dist / 1000, resets: run.resets, damage: { ...veh.damage } }) : null;   // credited now (desktop and headset)
    const avg = speedOut(run.avg);
    st.res = { ...rec, time, pen, resets: run.resets, jump: run.jump, dmg, par, km: dist / 1000, avgText: `${avg.v.toFixed(1)} ${avg.unit}`, code, car: carId, carName: CARS[carId]?.name || carId,
      stage: `${B.name} · ${(st.finish / 1000).toFixed(1)} km · seed ${world.seedText}`, splits: st.split.filter(x => x.t != null).map((x, i) => ({ s: x.s, t: x.t, best: Number.isFinite(pb?.splits?.[i]) ? pb.splits[i] : null })),
      prize, noPrize: net ? 'Multiplayer: no prize money.' : !recordOn ? (apK ? 'Autopilot run' : 'Started down the stage') + ': no prize money, the time is not saved.' : '' };
    return st.res;
  };
  // at the line: the clock stops at the interpolated crossing, a beep, the co-driver calls it
  const onFinish = t => {
    st.phase = 'done'; st.t = t; st.finT = performance.now(); st.stopped = false; st.shown = false;
    const r = finishRun(); audio.beep(1200); pace.finish(r.newBest && !!r.prevBest);
    if (LD.on) { ldEnd(true); return; }   // the learning driver's run: its score is the note
    if (!net) note(`FINISH  ${fmtTime(st.t)}${r.prevBest ? '  ' + (r.newBest ? 'NEW BEST ' : '') + fmtDelta(st.t - r.prevBest.time) : ''}`, 8000);
  };
  const onSplit = (x, t) => {
    const i = st.split.length, b = st.bestSplits[i], d = Number.isFinite(b) ? t - b : null;
    st.split.push({ s: x, t }); st.splitDelta = d; st.splitN = i + 1; st.splitAt = performance.now();
    note(`SPLIT ${i + 1}  ${fmtTime(t)}${d != null ? '  ' + fmtDelta(d) : ''}`, 4000);
  };
  // after veh.update: split points and the finish line crossed in this frame, the time interpolated between the
  // two frames (the clock already holds the end of this frame). A big jump of the road match (> 40 m in a
  // frame) is no crossing; past the line without one (a reset, a jump), the clock stops at once.
  const timing = (s0, s1, wall) => {
    if (st.phase !== 'run') return;
    const ds = s1 - s0, at = x => st.t - wall * (1 - Math.min(1, Math.max(0, (x - s0) / Math.max(1e-6, ds))));
    while (st.split.length < splits.length && s1 >= splits[st.split.length]) { const x = splits[st.split.length]; onSplit(x, s0 < x && ds < 40 ? at(x) : st.t); }
    if (net) return;   // multiplayer: src/net/net.js times the finish (the host verifies it)
    if (s0 < st.finish && s1 >= st.finish && ds < 40) onFinish(at(st.finish));
    else if (s1 >= st.finish && s1 < st.finish + 80 && Math.abs(veh.d) < 30) onFinish(st.t);
  };
  // after the line: the auto-brake to the stop control; the results once the car stands (or after 9 s)
  const results = {
    restart: () => { if (net) { if (net.isHost) net.requestStart(); } else restartStage(); },
    next: () => { const p = stageParams(nextStageCode(code), new URLSearchParams(location.search)); if (!renderer.xr.isPresenting) sessionStorage.setItem('rally.autostart', '1'); leaveTo(p, 'drive'); },   // headset: the menu's Drive step (a new session needs a click)
    quit: () => quitToMenu(renderer, net),
    canRestart: () => !net || net.isHost ? true : 'The host starts the next run',
    room: net ? () => net.resultRows() : null,
  };
  // ---- learning auto drive (src/car/learndrive.js; solo): it drives every run through the same pedals and wheel,
  // resets itself (+5 s, like you), scores the run on its goals, learns, and starts the stage again. Watch from any
  // camera or the headset seat. Its runs are never saved as your times or paid. Brain: localStorage rally.learn.v1.
  const LD = { on: false, L: null, par: parTime(road, world), again: 0, el: null, hudT: 0 };
  const ldSave = B => { try { localStorage.setItem('rally.learn.v1', JSON.stringify(B)); } catch (e) { /* storage full: learns for this visit only */ } };
  const ldLoad = () => { try { return JSON.parse(localStorage.getItem('rally.learn.v1')); } catch (e) { return null; } };
  const ldToggle = on => {
    if (net) { note('Auto drive is solo only'); return; }
    LD.on = on ?? !LD.on; LD.again = 0;
    if (LD.on) { LD.L ||= new LearnDrive(ldLoad(), ldSave); LD.L.pick(world.biome, veh.drive); note('Auto drive: learning', 2500); if (st.phase !== 'loading') restartStage(); }
    else { if (LD.L) LD.L.run = null; note('Auto drive off: you drive', 2500); }
    ldHud(true);
  };
  const ldEnd = finished => {
    const L = LD.L; if (!L?.run) return;
    const r = L.end({ finished, time: st.t, prog: (veh.s - (st.s0 ?? 20)) / Math.max(1, st.finish - (st.s0 ?? 20)) });
    note(`${r.exam ? 'EXAM' : 'Run'} ${r.ep}: ${r.F} pts · ${r.fin ? fmtTime(r.time) : 'DNF ' + Math.round(r.prog * 100) + ' %'} · resets ${r.resets}`, 6000);
    LD.again = performance.now() + (finished ? 9000 : 3000);   // a finish: the stop control and the results first
    ldHud(true);
  };
  // after the car moved, while its run is on: its own resets, or the DNF
  const ldTick = w => {
    if (!LD.L.run) return;
    const a = LD.L.tick(veh, w);
    if (a === 'dnf') { ldEnd(false); st.phase = 'dnf'; }
    else if (a === 'back') resetToRoad();
    else if (a === 'skip') { veh.resetTo(veh.s + 40, 0); st.t += 5; st.pen = (st.pen || 0) + 5; st.resets = (st.resets || 0) + 1; note('Reset +5 s'); }   // stuck at the same place again: past it
  };
  // desktop overlay (the headset shows the run notes on the dash)
  const ldHud = force => {
    const now = performance.now(); if (!force && now - LD.hudT < 250) return; LD.hudT = now;
    if (!LD.el) {
      LD.el = document.createElement('div'); LD.el.id = 'learnHud';
      LD.el.style.cssText = 'position:fixed;right:10px;top:60px;z-index:20;width:300px;padding:8px 10px;background:rgba(10,14,18,.74);color:#dfe6ec;font:12px/1.4 ui-monospace,Menlo,Consolas,monospace;border-radius:8px;pointer-events:auto';
      document.body.append(LD.el);
      LD.el.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return; b.blur();
        if (b.dataset.a === 'off') ldToggle(false);
        else if (b.dataset.a === 'export') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(LD.L.B)], { type: 'application/json' })); a.download = 'rally-learn-brain.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
        else if (b.dataset.a === 'forget' && confirm('Forget what the auto driver has learned?')) { localStorage.removeItem('rally.learn.v1'); LD.L = new LearnDrive(null, ldSave); LD.L.pick(world.biome, veh.drive); restartStage(); ldHud(true); }
      });
    }
    LD.el.hidden = !LD.on || !!renderer.xr.isPresenting;
    if (LD.el.hidden) return;
    const L = LD.L, S = L.S, R = L.run, last = L.last, ex = S.log.filter(x => x.exam).slice(-8);
    const live = R ? `${R.exam ? 'EXAM (its learned style)' : 'trial'} · ${Math.round(Math.max(0, (veh.s - (st.s0 ?? 20)) / (st.finish - (st.s0 ?? 20))) * 100)} % · ${fmtTime(st.t)} · resets ${R.resets} · off road ${R.off.toFixed(1)} s` : st.phase === 'dnf' ? 'DNF: starting again' : 'between runs';
    const btn = (a, t) => `<button data-a="${a}" style="font:11px system-ui;padding:3px 7px;margin:6px 4px 0 0;background:#24303a;color:#dfe6ec;border:1px solid #3a4652;border-radius:4px;cursor:pointer">${t}</button>`;
    LD.el.innerHTML = `<b>AUTO DRIVE · LEARNING</b> (L)<br>${L.key} · run ${S.ep} · generation ${S.gen} · par ${fmtTime(LD.par)}<br><span style="color:#9fd3ff">${live}</span>` +
      (last ? `<br>last: ${last.exam ? 'exam' : 'trial'} ${last.ep} ${last.F} pts (${Object.entries(last.g).map(([k, v]) => `${k} ${v}`).join(', ')})` : '') +
      `<br>exams: ${ex.length ? ex.map(x => x.F).join(' → ') : '-'}<br>best: ${S.best ? `${S.best.F} pts, run ${S.best.ep}, ${S.best.fin ? fmtTime(S.best.time) : 'DNF'}` : '-'}` +
      `<div style="margin-top:4px;color:#aab6c0;font-size:11px">style: ${styleText(S)}</div><div style="color:#7f8c96;font-size:11px">${GENES.length} habits learned; aim of each run: finish, fast, no resets, no damage, on the road</div>` +
      btn('off', 'Stop (you drive)') + btn('export', 'Export brain') + btn('forget', 'Forget learning');
  };
  const doneTick = (I, xr) => {
    if (stopControl(I, veh.s, veh.speed, st.stop)) st.stopped = true;
    if (st.shown || !st.res || (!st.stopped && performance.now() - st.finT < 9000) || pause.isOpen) return;
    st.shown = true;
    if (xr) vres.show(st.res, { ...results, garage: net ? null : () => { leaveTo(stageParams(code, new URLSearchParams(location.search)), 'car'); } });   // the garage is a 2D panel: the menu's Car step
    else showResults(st.res, { ...results, garage: net ? null : o => openGarage({ ...o, veh, world }) });
  };
   // VR: the pause menu as an in-world panel
  if (vr) await vrs.enter(xrReq);
  // ---- loop
  let last = performance.now(), fpsT = 0, frames = 0, fps = 0, frameMs = 0;
  const sp = new THREE.Vector3(), camW = new THREE.Vector3();
  const mpCtx = { pace, note, audio, get loaded() { return chunks.live.size > 12 && chunks.stats.queued === 0; } };   // multiplayer stage phases (src/net/net.js)
  G.LD = LD; G.ldToggle = ldToggle;   // tests (tools/tests/learndrive-page.cjs)
  if (params.has('learn') && !net) ldToggle(true);
  renderer.setAnimationLoop(() => {
    const now = performance.now(), wall = Math.min(0.1, (now - last) / 1000), dt = Math.min(net ? 0.1 : 0.05, wall); last = now;   // wall: the car and the stage clock (the vehicle simulates every frame in full up to 0.1 s, so it never runs in slow motion); dt: effects, camera, UI (clamped after a hitch)   // multiplayer times run on the shared clock: a slow device (10-20 fps) must not run its physics slower than real time
    U.uTime.value += dt;
    const xr = renderer.xr.isPresenting ? renderer.xr : null;
    if (xr) vrs.preInput(dt, veh);   // controller poses -> wheel angle -> input.vrWheel
    const inp = input.read(dt, xr, veh.speed);
    for (const e of input.events()) {
      if ((e === 'Escape' && !xr) || e === 'VRMenu') { pause.toggle(); continue; }   // pause menu; in the headset (hold Y) it is the in-world panel, src/xr/vrpanel.js
      if (pause.isOpen || pause.justClosed) continue;           // menu input is not driving input (Enter / pad A on a menu button must not start the race or call a note)
      if (vres.open && xr) { if (e === 'KeyE') vres.press(0); else if (e === 'KeyQ') vres.press(1); if (e === 'KeyE' || e === 'KeyQ' || e === 'KeyR') continue; }   // results in the headset: A restart, B next stage
      if (resultsOpen()) continue;   // the desktop results panel has the keys
      if (net && (entry.active || (prestage.active && prestage.near)) && /^(Enter|NumpadEnter|KeyE|KeyF)$/.test(e)) continue;   // multiplayer lobby: at the door these get in (src/ui/prestage.js), not start the race
      if (net?.key(e)) continue;   // multiplayer: start (host), board, spectate target, co-driver calls
      if (vrs.key(e)) continue;     // VR recentre (right stick click / Home), horizon lock (left stick click / J)
      if (e === 'KeyC') { camMode = (camMode + 1) % 3; note(CAMS[camMode]); setSetting('camera', CAMS[camMode]); }
      else if (e === 'KeyE') veh.shift(1); else if (e === 'KeyQ') veh.shift(-1);
      else if (e === 'KeyR') resetToRoad();
      else if (e === 'F3' || e === 'KeyP') showProf = !showProf;
      else if (e === 'KeyM') showMap = !showMap;
      else if (e === 'KeyL') ldToggle();
      else if (e === 'KeyT') { car.repair(); Object.keys(veh.damage).forEach(k => veh.damage[k] = 0); }
    }
    // stage phases (solo with the pause menu open: nothing moves)
    const frozen = !net && pause.isOpen;
    if (frozen) { /* paused */ }
    else if (net) { const ph = st.phase; net.phases(st, veh, inp, dt, mpCtx); if (mpWalk) mpLobby();   // host-authoritative countdown, finish checks, spectating; the lobby walk-round
      if (st.phase === 'run' && ph !== 'run') { st.s0 = veh.s; st.split = splits.filter(x => x <= veh.s + 1).map(x => ({ s: x, t: null })); st.splitDelta = null; st.resets = 0; }   // a new run
      if (st.phase === 'done' && net.role !== 'codriver' && !net.riding) {
        if (ph === 'run') { st.finT = performance.now(); st.stopped = false; st.shown = false; finishRun(); audio.beep(1200); pace.finish(st.res.newBest && !!st.res.prevBest); }   // the local copy of the time (the host verifies the official one)
        Object.assign(veh.in, inp); doneTick(veh.in, xr);
      } }
    else if (st.phase === 'loading') {   // pre-stage: walk round the car as soon as the ground around it is in; the start waits for the rest
      const walk = preOn ? nearFrac(chunks, veh.p, WALK_R, false) : 0, all = (frames & 7) === 0 || walk >= 1 ? nearFrac(chunks, veh.p, startR(q), !preOn) : -1;
      if (all >= 0) board.progress(0.9 + 0.09 * (preOn ? walk : all), preOn ? 'Ground around the car' : 'Terrain near the start');
      if (walk >= 1 || all >= 1) { LS.hide(); if (preOn) { st.phase = 'prestage'; st.ready = false; vload?.stop(); board.standing(); scene.add(board.group); prestage.begin(); } else { st.phase = 'count'; st.cd = params.has('nocount') ? 0.01 : 3.5; } }
      veh.in.throttle = veh.in.brake = 0; veh.in.handbrake = 1; }
    else if (st.phase === 'count') { st.cd -= dt; const c = Math.ceil(st.cd); if (c !== st.lastC && c >= 0) { note(c ? String(c) : 'GO', 900); st.lastC = c; audio.beep(c ? 600 : 1200); pace.count(c); }
      st.countS ??= veh.s; if (!st.jump && veh.s - st.countS > 1.5) { st.jump = true; st.pen = (st.pen || 0) + 10; st.t += 10; note('Jump start +10 s', 2500); }   // moved off the line before GO
      if (st.cd <= 0) { st.phase = 'run'; st.s0 = veh.s; st.split = splits.filter(x => x <= veh.s + 1).map(x => ({ s: x, t: null })); pace.reset(veh.s); if (LD.on) LD.L.begin(LD.par); } Object.assign(veh.in, { throttle: inp.throttle * 0.6, brake: 0, steer: 0, handbrake: 1 }); }
    else if (st.phase === 'entry') { veh.in.throttle = veh.in.brake = veh.in.steer = 0; veh.in.handbrake = 1; }
    else if (st.phase === 'prestage') { veh.in.throttle = veh.in.brake = veh.in.steer = 0; veh.in.handbrake = 1;
      if (!st.ready && (frames & 7) === 0) { const f = nearFrac(chunks, veh.p, startR(q), false); st.ready = f >= 1; board.progress(st.ready ? 1 : 0.9 + 0.09 * f, 'Streaming the stage', st.ready ? (xr ? 'Ready: walk to the driver\'s door, A gets in' : 'Ready: walk to the driver\'s door, F gets in') : 'Walk round the car while the stage loads'); }
      board.tick(); }
    else if (st.phase === 'run') { Object.assign(veh.in, LD.on ? LD.L.drive(veh, road) : apK ? autopilot(veh, road, apK) : inp); st.t += wall; }
    else if (st.phase === 'dnf') { veh.in.throttle = veh.in.steer = veh.in.handbrake = 0; veh.in.brake = 1; }   // the learning driver gave up: stand until the restart   // splits and the finish: timing() after the car moved
    else { Object.assign(veh.in, LD.on ? LD.L.drive(veh, road) : apK ? autopilot(veh, road, apK) : inp); doneTick(veh.in, xr); }   // 'done': drive on to the stop control (auto-brake), then the results
    if (st.phase !== 'loading') LS.hide();   // multiplayer phases leave 'loading' in src/net/net.js
    const sPrev = veh.s;
    if (net?.riding) net.applyDriver(veh); else if (!frozen) { veh.update(wall); timing(sPrev, veh.s, wall); if (LD.on && st.phase === 'run') ldTick(wall); }   // sim time = wall time (stalls > 0.1 s dropped)   // co-driver / spectator ride in another car
    if (st.phase === 'run') pace.update(veh.s, veh.speed);
    if (LD.on) { if (LD.again && now > LD.again && !pause.isOpen) { LD.again = 0; restartStage(); } ldHud(); }   // learning auto drive: the next run
    // damage feedback
    while (veh.impacts.length) { const h = veh.impacts.shift(); car.dent(h.local, h.k); fx.impact(veh, h); audio.impact(h.k, h.what); vrs.impact(h.k); }
    car.sync(veh);
    contact.material.opacity = contact.userData.base * veh.wheels.reduce((n, w) => n + (w.contact ? 0.25 : 0), 0);
    // cameras
    const pre = st.phase === 'prestage' || (!!net && prestage.active), entering = st.phase === 'entry' || (!!net && entry.active), outside = pre || (entering && !entry.seated);
    vrs.outside = outside;   // no seat adjustment on the right stick while walking (it snap-turns)
    if (pre) prestage.update(dt, xr);   // the player walks round the car: it owns the camera
    else if (entering) { if (!frozen && entry.update(dt, xr)) { if (xr) vrs.place(veh, dt); else view.update(dt, veh, camMode); } }   // getting in: it owns the camera / rig (done: this frame's camera from the chosen view)
    else if (xr) { vrs.place(veh, dt); }
    else {
      rig.position.set(0, 0, 0); rig.quaternion.identity(); view.update(dt, veh, camMode);
    }
    const inCar = entering ? entry.seated : xr ? vrs.view === 0 : camMode === 0;   // VR: the right stick click picks cockpit / chase / bonnet
    car.cockpit.visible = inCar || outside; car.setView?.(outside ? 'pre' : inCar ? 'cockpit' : 'chase');
    if (q.carLite) contact.visible = outside || !inCar;   // Quest: the under-car occlusion cannot be seen from the seat
    vrs.update(dt, veh, st, road, note);   // XR only: wheel follows the hands, dash HUD, haptics, jolt vignette, foveation
    if (st.shown && st.phase !== 'done') { st.shown = false; closeResults(); vres.hide(); }   // a new run (multiplayer: the host's start) closes the results
    if (xr) vres.update(pause.isOpen); else if (vres.open) { vres.hide(); st.shown = false; }   // left the headset: the desktop panel instead
    const loadingFast = st.phase === 'loading' && !xr;   // behind the loading screen: build chunks with most of the frame, draw only now and then
    const vrLoading = st.phase === 'loading' && xr && vload;   // headset: only the map panel is drawn, so most of the frame builds chunks
    chunks.update(veh.p, veh.v, loadingFast ? 20 : vrLoading ? 12 : st.phase === 'prestage' && !st.ready ? q.budgetMs * 1.5 : q.budgetMs); chunks.vegUpdate(camera, !!xr);
    sky.follow(veh.p); weather.update(dt, veh, camera);
    fx.update(dt, veh, camera);
    stage.update(dt, camera.getWorldPosition(camW), veh, st);
    if (car.crew) car.crew.update(dt, veh, xr && !outside ? vrs.crewHands() : null);   // VR: the driver's arms on the player's hands / levers, body leans with the head
    audio.listen(camera); audio.update(veh, dt, inCar, stage);
    net?.tick(dt, veh, st, scene, rig, !!xr);
    if ((frames & 3) === 0) car.drawGauges({ rpm: veh.rpm, gear: veh.gear === 0 ? 'R' : veh.gear === 1 ? 'N' : veh.gear - 1, kmh: Math.abs(veh.speed) * 3.6 });
    // HUD, mini-map (desktop; ~10 Hz redraw inside)
    minimap.visible = !xr && showMap && settings.hud && settings.miniMap !== false && st.phase !== 'loading' && !outside;
    if (!xr && showMap && st.phase !== 'loading') minimap.update(dt, veh.p, veh.forward, veh.s, ghosts());
    const gear = veh.gear === 0 ? 'R' : veh.gear === 1 ? 'N' : veh.gear - 1;
    if (!xr && (frames & 3) === 0) setHud(`<div class="big">${Math.round(speedOut(veh.speed).v)}<span style="font-size:16px"> ${speedOut(veh.speed).unit}</span></div>gear ${gear}${veh.auto ? ' A' : ''} · ${Math.round(veh.rpm)} rpm<br>${fmt(st.t)} · ${(veh.s / 1000).toFixed(2)} / ${(st.finish / 1000).toFixed(1)} km${st.best ? ' · best ' + fmt(st.best) : ''}${splitHud(st)}<br>${dmgText(veh.damage)}${net ? '<br>' + net.status() : ''}<br>${veh.gripText()}<br>${hudAids(veh, speedOut)}`);   // ~15 Hz, and only when the text changed (innerHTML re-layouts the HUD)
    const t1 = performance.now();
    if (vrLoading) vload.render();
    const still = frozen && !xr ? (st.stillN = (st.stillN || 0) + 1) : (st.stillN = 0);   // solo pause on the desktop: nothing moves, the canvas keeps the last image
    if (still > 2 && still % 30 !== 0) { /* menu stays responsive on slow devices: no redraw of a frozen scene (every 30th frame redraws, e.g. after a resize) */ }
    else if (!loadingFast || (frames & 15) === 0) { lookUpdate(xr ? renderer.xr.getCamera() : camera); mirrors.update(inCar); render(renderer, scene, camera); }   // the occasional draw compiles shaders as chunks arrive
    frameMs = frameMs * 0.9 + (performance.now() - t1 + (t1 - now)) * 0.1; frames++; fpsT += dt; if (fpsT > 0.5) { fps = frames / fpsT; frames = 0; fpsT = 0; }
    if (showProf) {
      const i = renderer.info, m = performance.memory;
      prof.style.display = 'block';
      prof.textContent = `${q.name}${xr ? ' XR' : ''}  ${fps.toFixed(0)} fps  cpu ${frameMs.toFixed(1)} ms\ndraws ${i.render.calls}  tris ${(i.render.triangles / 1000).toFixed(0)}k\nchunks ${chunks.stats.live}  queued ${chunks.stats.queued}  inst ${chunks.stats.instances}\ntrees near ${chunks.veg.stats.full} model / ${chunks.veg.stats.imp} impostor / ${chunks.veg.stats.hidden} hidden  occl ${chunks.veg.stats.sweepMs.toFixed(1)} / ${chunks.veg.stats.classMs.toFixed(1)} ms\ngeo ${i.memory.geometries}  tex ${i.memory.textures}${m ? `  heap ${(m.usedJSHeapSize / 1048576).toFixed(0)} MB` : ''}\nphysics ${veh.ms.toFixed(2)} ms/frame\ngen ${chunks.stats.genMs.toFixed(0)} ms/chunk  build ${chunks.stats.buildMs.toFixed(1)} ms\nroad ${roadMs.toFixed(0)} ms (${road.N} samples)\n${net ? net.statsText() : 'solo'}\nseed ${worldCode(world)}`;
    } else prof.style.display = 'none';
  });
}
// Quit to the menu: close the race and the headset session, reload the page without the autostart flags.
function quitToMenu(renderer, net, p = null) {
  try { net?.close(); } catch { /* already gone */ }
  try { renderer.xr.getSession?.()?.end(); } catch { /* no session */ }
  renderer.setAnimationLoop(null);
  if (!p) { p = new URLSearchParams(location.search); for (const k of ['auto', 'autopilot', 'nocount', 'at', 'emulate', 'record']) p.delete(k); }
  location.href = location.pathname + (p.toString() ? '?' + p : '');
}
const qY180 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const fmt = fmtTime;
const splitHud = st => st.splitDelta != null && performance.now() - st.splitAt < 10000 ? ` · <b style="color:${st.splitDelta < 0 ? '#3ecf6e' : '#ff5a4f'}">S${st.splitN} ${fmtDelta(st.splitDelta)}</b>` : '';   // the last split against the best run's
let hudHtml = ''; const setHud = h => { if (h !== hudHtml) { hudHtml = h; $('hud').innerHTML = h; } };
const dmgText = d => { const w = Math.max(d.front, d.rear, d.left, d.right); return w > 0.05 ? `damage ${Math.round(w * 100)}%${d.engine > 0.1 ? ' · engine ' + Math.round(d.engine * 100) + '%' : ''}` : ''; };
// Near the car: every chunk cell within 1.6 chunk sizes of it is built before the start (far rings keep
// streaming while the player is in the pre-stage or already driving); the pre-stage walk starts at 40 m.
const WALK_R = 40, startR = q => Math.min(q.view, CHUNK * 1.6);   // m: ground built before the walk-round / before the start
function nearFrac(chunks, p, r, strict = true) {   // fraction of the chunk cells within r of p that are built (1: all; strict: and nothing waiting to build)
  const cr = Math.ceil(r / CHUNK), fx = Math.floor(p.x / CHUNK), fz = Math.floor(p.z / CHUNK); let n = 0, ok = 0;
  for (let a = -cr; a <= cr; a++) for (let b = -cr; b <= cr; b++) {
    const mx = (fx + a + 0.5) * CHUNK, mz = (fz + b + 0.5) * CHUNK; if (Math.hypot(mx - p.x, mz - p.z) - CHUNK * 0.5 > r) continue;
    n++; if (chunks.live.has(chunks.key(fx + a, fz + b))) ok++;
  }
  return ok < n ? ok / n : !strict || chunks.inbox.length === 0 ? 1 : 0.99;
}
window.__rally = () => G;
