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
import { buildCar } from './car/carModel.js';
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
import { settings, change as setSetting, onSettings, openSettings, speedOut, applyHud } from './ui/settings.js';
import { applyAssists } from './car/assists.js';
import { applySetup, startDamage, parTime } from './car/setup.js';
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
import { showResults } from './ui/results.js';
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
if (params.has('auto')) setTimeout(() => start(false), 50);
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
  const walkOn = (!apK && !params.has('auto') && !params.has('mpauto')) || params.has('prestage');   // walk round the car before the start (tests go straight to the countdown)
  const preOn = !net && walkOn;   // solo: phase 'prestage' between loading and the countdown
  const mpWalk = !!net && walkOn && net.role !== 'codriver';   // multiplayer: walk round in the lobby, get in; the host's start waits for everyone seated (src/net/net.js)
  if (net) net.walk = mpWalk;
  const splits = splitsOf(road), minimap = new MiniMap(smap); let showMap = true;
  const st = { t: 0, phase: 'loading', count: 3, finish: road.L - 60, best: +localStorage.getItem('rally.best.' + worldCode(world)) || 0, split: [] };
  G = { renderer, scene, camera, world, road, chunks, veh, car, q, st, net, input, rig, vrs };
  $('menu').style.display = 'none';
  const audio = new CarAudio(world); audio.start(); stage.audio = audio;
  { const shot = audio.shot?.bind(audio); if (shot) audio.shot = (n, o) => { if (/^antilag\//.test(n)) car.backfire?.(1); return shot(n, o); }; }   // a flame at the tailpipe with every recorded bang / pop (src/car/carModel.js) pace.useAudio(audio.ctx, audio.voice);   // recorded engine / surfaces / crowd, recorded co-driver words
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
  const resetToRoad = () => { veh.resetTo(Math.max(10, veh.s - 10), 0); st.t += 5; st.pen = (st.pen || 0) + 5; note('Reset +5 s'); };
  const restartStage = () => { if (entry.active) entry.stop(); veh.resetTo(20, 0); veh.impacts.length = 0; for (const k of Object.keys(veh.damage)) veh.damage[k] = 0; startDamage(veh); car.repair(); stage.reset(); globalThis.speechSynthesis?.cancel(); Object.assign(st, { t: 0, pen: 0, split: [], phase: st.phase === 'loading' ? 'loading' : 'count', cd: params.has('nocount') ? 0.01 : 3.5, lastC: null }); pace.reset(veh.s); $('pace').textContent = ''; view.reset(); note('Restart'); };
  const pause = new PauseMenu({ pause: () => { if (!net) { audio.ctx?.suspend?.(); globalThis.speechSynthesis?.pause(); } }, resume: () => { audio.ctx?.resume?.(); globalThis.speechSynthesis?.resume(); }, restart: restartStage, reset: resetToRoad, quit: () => quitToMenu(renderer, net), canRestart: () => net ? 'Multiplayer: the host starts each run.' : true,
    map: () => ({ m: smap, s: veh.s }), garage: o => openGarage({ ...o, veh, world }), canGarage: () => !net && st.phase !== 'run' && st.phase !== 'count' });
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
  const finishRun = newBest => {   // solo results: prize money, carried damage (src/ui/results.js)
    const r = { finished: true, time: st.t, best: st.best, newBest, par: parTime(road, world), km: road.L / 1000, resets: Math.round((st.pen || 0) / 5), damage: { ...veh.damage }, splits: st.split, noPrize: apK ? 'Autopilot run: no prize money.' : '' };
    setTimeout(() => { if (st.phase === 'done' && !renderer.xr.isPresenting) showResults(r, { restart: restartStage, garage: o => openGarage({ ...o, veh, world }), quit: () => quitToMenu(renderer, net) }); else if (st.phase === 'done' && !apK) note('Prize money in the garage', 4000); }, 1800);
  };
   // VR: the pause menu as an in-world panel
  if (vr) await vrs.enter(xrReq);
  // ---- loop
  let last = performance.now(), fpsT = 0, frames = 0, fps = 0, frameMs = 0;
  const sp = new THREE.Vector3(), camW = new THREE.Vector3();
  const mpCtx = { pace, note, audio, get loaded() { return chunks.live.size > 12 && chunks.stats.queued === 0; } };   // multiplayer stage phases (src/net/net.js)
  renderer.setAnimationLoop(() => {
    const now = performance.now(), wall = Math.min(0.1, (now - last) / 1000), dt = Math.min(net ? 0.1 : 0.05, wall); last = now;   // wall: the car and the stage clock (the vehicle simulates every frame in full up to 0.1 s, so it never runs in slow motion); dt: effects, camera, UI (clamped after a hitch)   // multiplayer times run on the shared clock: a slow device (10-20 fps) must not run its physics slower than real time
    U.uTime.value += dt;
    const xr = renderer.xr.isPresenting ? renderer.xr : null;
    if (xr) vrs.preInput(dt, veh);   // controller poses -> wheel angle -> input.vrWheel
    const inp = input.read(dt, xr, veh.speed);
    for (const e of input.events()) {
      if ((e === 'Escape' && !xr) || e === 'VRMenu') { pause.toggle(); continue; }   // pause menu; in the headset (hold Y) it is the in-world panel, src/xr/vrpanel.js
      if (pause.isOpen || pause.justClosed) continue;           // menu input is not driving input (Enter / pad A on a menu button must not start the race or call a note)
      if (net && (entry.active || (prestage.active && prestage.near)) && /^(Enter|NumpadEnter|KeyE|KeyF)$/.test(e)) continue;   // multiplayer lobby: at the door these get in (src/ui/prestage.js), not start the race
      if (net?.key(e)) continue;   // multiplayer: start (host), board, spectate target, co-driver calls
      if (vrs.key(e)) continue;     // VR recentre (right stick click / Home), horizon lock (left stick click / J)
      if (e === 'KeyC') { camMode = (camMode + 1) % 3; note(CAMS[camMode]); setSetting('camera', CAMS[camMode]); }
      else if (e === 'KeyE') veh.shift(1); else if (e === 'KeyQ') veh.shift(-1);
      else if (e === 'KeyR') resetToRoad();
      else if (e === 'F3' || e === 'KeyP') showProf = !showProf;
      else if (e === 'KeyM') showMap = !showMap;
      else if (e === 'KeyT') { car.repair(); Object.keys(veh.damage).forEach(k => veh.damage[k] = 0); }
    }
    // stage phases (solo with the pause menu open: nothing moves)
    const frozen = !net && pause.isOpen;
    if (frozen) { /* paused */ }
    else if (net) { net.phases(st, veh, inp, dt, mpCtx); if (mpWalk) mpLobby(); }   // host-authoritative countdown, finish checks, spectating; the lobby walk-round
    else if (st.phase === 'loading') {   // pre-stage: walk round the car as soon as the ground around it is in; the start waits for the rest
      const walk = preOn ? nearFrac(chunks, veh.p, WALK_R, false) : 0, all = (frames & 7) === 0 || walk >= 1 ? nearFrac(chunks, veh.p, startR(q), !preOn) : -1;
      if (all >= 0) board.progress(0.9 + 0.09 * (preOn ? walk : all), preOn ? 'Ground around the car' : 'Terrain near the start');
      if (walk >= 1 || all >= 1) { LS.hide(); if (preOn) { st.phase = 'prestage'; st.ready = false; vload?.stop(); board.standing(); scene.add(board.group); prestage.begin(); } else { st.phase = 'count'; st.cd = params.has('nocount') ? 0.01 : 3.5; } }
      veh.in.throttle = veh.in.brake = 0; veh.in.handbrake = 1; }
    else if (st.phase === 'count') { st.cd -= dt; const c = Math.ceil(st.cd); if (c !== st.lastC && c >= 0) { note(c ? String(c) : 'GO', 900); st.lastC = c; audio.beep(c ? 600 : 1200); pace.count(c); } if (st.cd <= 0) { st.phase = 'run'; pace.reset(veh.s); } Object.assign(veh.in, { throttle: inp.throttle * 0.6, brake: 0, steer: 0, handbrake: 1 }); }
    else if (st.phase === 'entry') { veh.in.throttle = veh.in.brake = veh.in.steer = 0; veh.in.handbrake = 1; }
    else if (st.phase === 'prestage') { veh.in.throttle = veh.in.brake = veh.in.steer = 0; veh.in.handbrake = 1;
      if (!st.ready && (frames & 7) === 0) { const f = nearFrac(chunks, veh.p, startR(q), false); st.ready = f >= 1; board.progress(st.ready ? 1 : 0.9 + 0.09 * f, 'Streaming the stage', st.ready ? (xr ? 'Ready: walk to the driver\'s door, A gets in' : 'Ready: walk to the driver\'s door, F gets in') : 'Walk round the car while the stage loads'); }
      board.tick(); }
    else if (st.phase === 'run') { Object.assign(veh.in, apK ? autopilot(veh, road, apK) : inp); st.t += wall;
      if (st.split.length < splits.length && veh.s >= splits[st.split.length]) { st.split.push({ s: splits[st.split.length], t: st.t }); note(`SPLIT ${st.split.length}  ${fmt(st.t)}`, 2500); } if (veh.s >= st.finish) { st.phase = 'done'; const b = st.best ? Math.min(st.best, st.t) : st.t; localStorage.setItem('rally.best.' + worldCode(world), b); const nb = !st.best || st.t < st.best; note(`FINISH  ${fmt(st.t)}${st.best && st.t < st.best ? '  NEW BEST' : ''}`, 8000); st.best = b; if (!net) finishRun(nb); } }
    else { Object.assign(veh.in, { throttle: 0, brake: 0.6, steer: inp.steer, handbrake: 0 }); }
    if (st.phase !== 'loading') LS.hide();   // multiplayer phases leave 'loading' in src/net/net.js
    if (net?.riding) net.applyDriver(veh); else if (!frozen) veh.update(wall);   // sim time = wall time (stalls > 0.1 s dropped)   // co-driver / spectator ride in another car
    if (st.phase === 'run') pace.update(veh.s, veh.speed);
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
    const loadingFast = st.phase === 'loading' && !xr;   // behind the loading screen: build chunks with most of the frame, draw only now and then
    const vrLoading = st.phase === 'loading' && xr && vload;   // headset: only the map panel is drawn, so most of the frame builds chunks
    chunks.update(veh.p, veh.v, loadingFast ? 20 : vrLoading ? 12 : st.phase === 'prestage' && !st.ready ? q.budgetMs * 1.5 : q.budgetMs); chunks.vegUpdate(camera);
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
    if (!xr && (frames & 3) === 0) setHud(`<div class="big">${Math.round(speedOut(veh.speed).v)}<span style="font-size:16px"> ${speedOut(veh.speed).unit}</span></div>gear ${gear}${veh.auto ? ' A' : ''} · ${Math.round(veh.rpm)} rpm<br>${fmt(st.t)} · ${(veh.s / 1000).toFixed(2)} / ${(road.L / 1000).toFixed(1)} km${st.best ? ' · best ' + fmt(st.best) : ''}<br>${dmgText(veh.damage)}${net ? '<br>' + net.status() : ''}<br>${veh.gripText()}<br>${hudAids(veh, speedOut)}`);   // ~15 Hz, and only when the text changed (innerHTML re-layouts the HUD)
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
function quitToMenu(renderer, net) {
  try { net?.close(); } catch { /* already gone */ }
  try { renderer.xr.getSession?.()?.end(); } catch { /* no session */ }
  renderer.setAnimationLoop(null);
  const p = new URLSearchParams(location.search); for (const k of ['auto', 'autopilot', 'nocount', 'at', 'emulate']) p.delete(k);
  location.href = location.pathname + (p.toString() ? '?' + p : '');
}
const qY180 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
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
