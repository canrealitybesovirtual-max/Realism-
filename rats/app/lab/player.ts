/**
 * Player lab: the real room, world, rats, minds, interface and player. Runs by itself, or by hand with ?manual: run(seconds) steps without drawing, draw() draws one frame.
 * ?q=low..ultra  &hour=14  &door=1  &trust=0..1  &where=cage|bed|floor  &full  &pose=<hand pose>&at=x,y,z&eye=x,y,z&fov= (hand only, no player)  &lamps=pendant,ceiling
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeBus } from '../src/core/bus';
import { makeRng } from '../src/core/rng';
import { newGame } from '../src/core/state';
import { HOUR, type ItemKind, type LampId, type PlacedItem, type QualityLevel, type RatId, type RatView, type Where } from '../src/core/types';
import { createMinds } from '../src/mind/minds';
import { createPlayer } from '../src/player/player';
import { createStage } from '../src/render/stage';
import { loadRatFactory } from '../src/rig/model';
import { createCommands } from '../src/sim/commands';
import { morphOf } from '../src/sim/lifecycle';
import { createUi } from '../src/ui/ui';
import { CAPACITY } from '../src/world/kinds';
import { createWorld } from '../src/world/world';

const q = new URLSearchParams(location.search), num = (k: string, d: number): number => q.has(k) ? Number(q.get(k)) : d;
const quality = (q.get('q') ?? 'medium') as QualityLevel, bus = makeBus(), rng = makeRng(num('seed', 5)), state = newGame(num('seed', 5));
state.settings.quality = quality; state.settings.reducedMotion = q.has('still'); state.settings.leftHanded = q.has('left'); state.time.bio += (num('hour', 14) - ((state.time.bio / HOUR) % 24)) * HOUR;
for (const l of (q.get('lamps') ?? '').split(',').filter(Boolean)) state.room.lamps[l as LampId] = true;
state.housing.doorOpen = q.has('door'); Object.assign(state.economy.stock, { treat: 12, tunnel: 1, hammock: 1, ball: 1, mazeWall: 12, rope: 1, food: 3000, beddingPaper: 3 });
for (const r of Object.values(state.rats)) { if (q.has('trust')) r.trust = num('trust', 0.5); if (q.has('where')) { r.where = q.get('where') as Where; r.pos = r.where === 'bed' ? [-0.4, 0.55, -0.5] : r.where === 'floor' ? [-1.5 + rng() * 0.5, 0.01, 0.1 + rng() * 0.4] : r.pos; } }
if (q.has('full')) for (const [kind, x, z, y] of [['shelf', -2.84, -0.15, 1.02], ['ball', -2.32, -0.03, 0.82]] as [ItemKind, number, number, number][]) state.items.push({ id: `i${state.next++}`, kind, zone: 'cage', x, y, z, yaw: 0, wear: 0.2, amount: CAPACITY[kind] ?? 0, variant: 0 } satisfies PlacedItem);

const stage = await createStage(document.getElementById('c') as HTMLCanvasElement, { quality }), loader = new GLTFLoader();
const world = await createWorld({ map: stage.map, bus, rng: makeRng(1), bedding: state.housing.bedding, loadModel: async url => (await loader.loadAsync(url)).scene });
world.setQuality(quality); stage.scene.add(world.root); world.sync(state);
const factory = await loadRatFactory({ renderer: stage.renderer, envMap: () => stage.scene.environment, quality });
const minds = createMinds({ world, bus, rng: makeRng(2), morphOf, playerPos: v => v.copy(stage.camera.position) }), commands = createCommands(() => state, bus, rng, () => Date.now());
minds.sync(state);
const views = new Map<RatId, RatView>(), syncViews = (): void => {
  for (const [id, v] of views) if (!state.rats[id]) { stage.scene.remove(v.root); v.dispose(); views.delete(id); }
  for (const [id, rt] of minds.runtimes) if (!views.has(id)) { const v = factory.create(rt.rat, rt.morph); stage.scene.add(v.root); views.set(id, v); }
};
syncViews(); bus.on('changed', e => { if (e.what === 'rats') { minds.sync(state); syncViews(); } if (e.what === 'items' || e.what === 'housing') world.sync(state); });
const ui = createUi({ root: document.getElementById('ui')!, bus, commands, getState: () => state, portrait: (r, size) => { const x = typeof r === 'string' ? state.rats[r]! : r; return factory.portrait(x, morphOf(x, state.time.bio), size); }, player: () => player, minds: () => minds, onExport: () => '', onImport: async () => null, onNewGame() {} });
const player = createPlayer({ stage, world, bus, commands, minds: () => minds, views: () => views, ui: () => ui, dom: stage.renderer.domElement, touch: ui.stick });
await player.ready; if (q.has('ui')) ui.begin();
const size = (): void => { stage.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, num('dpr', 2))); }; size(); addEventListener('resize', size);

let left = 0; const STEP = 1 / 60, events: unknown[] = [];
for (const k of ['reach', 'sound', 'alert'] as const) bus.on(k, e => { if (k !== 'sound' || !['step', 'wheel', 'sniff', 'chew', 'brux', 'lap', 'dig', 'scratch', 'bottle'].includes((e as { id: string }).id)) { events.push([k, JSON.parse(JSON.stringify(e))]); if (events.length > 200) events.shift(); } });
const advance = (dt: number): void => {
  player.update(dt, state); left += dt;
  while (left >= STEP) { left -= STEP; const bio = STEP * state.time.speed; state.time.bio += bio; minds.step(STEP, bio, state); world.update(STEP, state); }
  for (const [id, rt] of minds.runtimes) views.get(id)?.update(rt, left / STEP, dt, stage.camera, i => views.get(i) ?? null);
  ui.update(dt, state);
};
const draw = (dt = 0.016): void => { stage.update(dt, state); stage.render(); };
const run = (seconds: number, each?: () => void): void => { for (let i = 0, n = Math.round(seconds / STEP); i < n; i++) { advance(STEP); each?.(); } };
for (let i = 0; i < 4; i++) draw(0.25);
Object.assign(window, { THREE, stage, world, minds, views, state, ui, player, commands, bus, run, draw, advance, events, info: () => stage.renderer.info });
const label = document.getElementById('t')!; let last = performance.now();
const loop = (): void => { const now = performance.now(), ms = now - last; last = now; advance(Math.min(0.1, ms / 1000)); draw(Math.min(0.1, ms / 1000)); if (q.has('hud')) label.textContent = `${ms.toFixed(0)} ms ${stage.renderer.info.render.calls} calls ${player.mode}`; requestAnimationFrame(loop); };
if (!q.has('manual')) requestAnimationFrame(loop);
(window as unknown as { ready: boolean }).ready = true;
