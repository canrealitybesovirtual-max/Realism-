/**
 * Interface lab: the real interface, rules and commands on a made-up household, without the 3D room.
 * ?state=new|full|litter|empty  &hour=21  &app=adopt&page=..&id=..(name)  &rat=name  &tool=clicker  &moment=birth|death  &ask=1  &screen=x,y,w,h  &hint=0
 */
import { makeBus } from '../src/core/bus';
import { makeRng } from '../src/core/rng';
import { newGame } from '../src/core/state';
import { DAY, HOUR, type GameState, type MazeRun, type Minds, type Player, type Prompt, type Rat, type RatId, type TrickId } from '../src/core/types';
import { createCommands } from '../src/sim/commands';
import { conceive, die, giveBirth } from '../src/sim/family';
import { founderGenome } from '../src/sim/genetics';
import { newRequest } from '../src/sim/market';
import { bond, createRat, newId } from '../src/sim/rats';
import { swatchOf } from '../src/ui/forecast';
import type { AppId } from '../src/ui/nav';
import { createUi } from '../src/ui/ui';
import { MAZE, MAZE_X0, MAZE_Z0 } from '../src/world/kinds';

const q = new URLSearchParams(location.search), kind = q.get('state') ?? 'full', rng = makeRng(77), bus = makeBus();
let state: GameState = newGame(5);
const commands = createCommands(() => state, bus, rng, () => Date.now());

function household(s: GameState): void {
  s.time.bio = 96 * DAY + Number(q.get('hour') ?? 21) * HOUR + 640;
  s.economy.money = 248;
  const now = s.time.bio, sisters = Object.values(s.rats), names = ['Bartholomew of Hollyhock', 'Moss', 'Teasel', 'Clementine', 'Rook', 'Pudding'];
  const add = (i: number, name: string, sex: 'f' | 'm', days: number, trust: number, src: Rat['source'], mum: Rat | null, dad: Rat | null): Rat => {
    const id = newId(s, 'r'), r = createRat({ id, name, sex, genome: founderGenome(rng), born: now - days * DAY, source: src, trust, motherId: mum?.id ?? null, fatherId: dad?.id ?? null }, now, rng);
    r.weights = [];
    for (let d = Math.max(20, days - 300); d < days; d += 7) r.weights.push({ bio: r.born + d * DAY, g: Math.round(r.weight * 1000 * (1 - Math.exp(-d / 42)) * rng.range(0.985, 1.015)) });
    r.acquired = Math.max(r.born, now - 60 * DAY); r.pos = [0, 0, 0]; r.where = i === 2 ? 'bed' : 'cage';
    for (const o of Object.values(s.rats)) if (rng.chance(0.7)) bond(o, r, rng.range(-0.4, 0.9), now - 9 * DAY);
    s.rats[id] = r; return r;
  };
  const dad = add(0, names[0]!, 'm', 420, 0.78, 'breeder', null, null), moss = add(1, names[1]!, 'm', 260, 0.52, 'rescue', null, null);
  const teasel = add(2, names[2]!, 'f', 210, 0.9, 'breeder', null, null);
  const clem = add(3, names[3]!, 'f', 150, 0.33, 'bred', teasel, dad), rook = add(4, names[4]!, 'm', 150, 0.61, 'bred', teasel, dad), old = add(5, names[5]!, 'f', 940, 0.95, 'rescue', null, null);
  void clem; void rook;
  teasel.skills = { come: { level: 0.93, trials: 64, lastBio: now - 5 * HOUR }, spin: { level: 0.71, trials: 41, lastBio: now - 5 * HOUR }, stand: { level: 0.48, trials: 22, lastBio: now - 2 * DAY }, lever: { level: 0.2, trials: 6, lastBio: now - 3 * DAY }, maze: { level: 0.6, trials: 14, lastBio: now - DAY } };
  dad.skills = { come: { level: 0.55, trials: 20, lastBio: now - 4 * DAY } };
  teasel.needs = { hunger: 0.42, thirst: 0.18, sleep: 0.1, warmth: 0.2, safety: 0.12, company: 0.1, play: 0.72, curiosity: 0.6 };
  dad.needs.hunger = 0.86; dad.needs.company = 0.6;
  moss.illness = { kind: 'respiratory', since: now - 4 * DAY, severity: 0.3, treated: false }; moss.health = 0.62;
  conceive(s, sisters[0]!, moss, rng); sisters[0]!.pregnancy!.conceived = now - 15 * DAY; sisters[0]!.pregnancy!.due = now + 7 * DAY;
  Object.assign(s.economy.stock, { food: 3200, treat: 22, tunnel: 1, hammock: 2, shelf: 1, rope: 1, ball: 1, mazeWall: 4, nesting: 3, beddingPaper: 1, beddingHemp: 2 });
  for (let i = 0; i < 9 && s.economy.requests.length < 4; i++) { const r = newRequest(s, rng); if (r) s.economy.requests.push(r); }
  s.economy.ledger = [{ bio: now - 30 * DAY, kind: 'allowance', label: 'Weekly allowance', amount: 25 }, { bio: now - 24 * DAY, kind: 'supplies', label: 'Rat pellets, 5 kg', amount: -25 }, { bio: now - 20 * DAY, kind: 'show', label: 'Second at the show: Teasel', amount: 18 }, { bio: now - 11 * DAY, kind: 'rehome', label: 'Fern and Sorrel to The Okafor family', amount: 41 }, { bio: now - 9 * DAY, kind: 'vet', label: 'Check-up for Bartholomew of Hollyhock', amount: -12 }, { bio: now - 2 * DAY, kind: 'allowance', label: 'Weekly allowance', amount: 25 }];
  s.economy.nextAllowance = now + 5 * DAY; s.economy.shows.nextBio = now + 12 * DAY; s.economy.shows.entered = [teasel.id]; s.economy.listingsUntil = now + 4 * DAY;
  for (const l of s.economy.listings) { l.rat.born += now - 17.5 * HOUR; l.rat.acquired = now; }
  s.housing.beddingClean = 0.42;
  maze(s, teasel);
  die(s, old, 'old age', bus);
  s.alerts = [
    { id: 9001, bio: now - 3 * DAY, kind: 'money', text: 'Weekly allowance arrived.', ratId: null, read: true },
    { id: 9002, bio: now - 7 * HOUR, kind: 'social', text: 'Teasel and Moss have started sleeping in the same hammock.', ratId: teasel.id, read: false },
    { id: 9003, bio: now - 2 * HOUR, kind: 'health', text: 'Moss is sneezing more than usual and has a little red staining at his nose.', ratId: moss.id, read: false },
  ];
  if (kind === 'litter') { conceive(s, teasel, dad, rng); teasel.pregnancy!.litter = 8; const ids = giveBirth(s, teasel, rng, bus); for (const id of ids) s.rats[id]!.born = now - 31 * DAY; teasel.lastLitter = now - 31 * DAY; teasel.pregnancy = null; }
}

function maze(s: GameState, r: Rat): void {
  const c = MAZE.cell, wall = (v: boolean, i: number, j: number) => s.items.push({ id: newId(s, 'i'), kind: 'mazeWall', zone: 'maze', y: MAZE.y, wear: 0, amount: 1, variant: 0, ...(v ? { x: MAZE_X0 + (i + 1) * c, z: MAZE_Z0 + (j + 0.5) * c, yaw: Math.PI / 2 } : { x: MAZE_X0 + (i + 0.5) * c, z: MAZE_Z0 + (j + 1) * c, yaw: 0 }) });
  for (const [v, i, j] of [[true, 1, 0], [true, 1, 1], [true, 1, 2], [false, 2, 3], [false, 3, 3], [false, 4, 3], [true, 4, 5], [true, 4, 6], [true, 4, 7], [false, 6, 5], [false, 7, 5], [false, 0, 4]] as const) wall(v, i, j);
  const walk = [[0, 0], [0, 3], [1, 3], [1, 4], [4, 4], [4, 2], [6, 2], [6, 5], [5, 5], [5, 7], [7, 7]];
  for (let k = 0; k < 14; k++) {
    const extra = Math.max(0, 6 - k), pts = walk.flatMap(([i, j], n) => (n === 5 && k > 5 ? [] : [MAZE_X0 + (i! + 0.5) * c + rng.range(-0.03, 0.03), MAZE_Z0 + (j! + 0.5) * c + rng.range(-0.03, 0.03)]));
    const run: MazeRun = { ratId: r.id, bio: s.time.bio - (16 - k) * 7 * HOUR, seconds: 14 + 62 * Math.exp(-k / 3.5) * rng.range(0.8, 1.2), length: 2.4 + extra * 0.6, errors: extra, path: pts };
    s.maze.runs.push(run);
  }
}

if (kind === 'full' || kind === 'litter') household(state);
if (kind === 'empty') { state.rats = {}; state.economy.listings = []; state.economy.listingsUntil = state.time.bio + 2 * DAY; }
const byName = (n: string | null): Rat | null => (n ? Object.values(state.rats).find((r) => r.name.startsWith(n)) ?? null : null);

/** A stand-in studio portrait in the rat's own colours. */
function portrait(of: RatId | Rat, size: number): Promise<string> {
  const r = typeof of === 'string' ? state.rats[of] ?? null : of, c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = c.height = size; g.scale(size / 100, size / 100);
  const coat = r ? swatchOf(r.genome) : '#888', hood = r?.coat.hooded ? '#f3efe8' : coat, skin = '#dba79f';
  g.fillStyle = '#d9ccd2'; g.fillRect(0, 0, 100, 100);
  g.fillStyle = hood; g.beginPath(); g.ellipse(50, 96, 38, 40, 0, 0, 7); g.fill();
  g.fillStyle = skin; const e = r?.coat.dumbo ? 38 : 26; for (const x of [28, 72]) { g.beginPath(); g.arc(x, e, 11, 0, 7); g.fill(); }
  g.fillStyle = coat; g.beginPath(); g.ellipse(50, 48, 25, 27, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(50, 64, 13, 15, 0, 0, 7); g.fill();
  g.fillStyle = skin; g.beginPath(); g.ellipse(50, 76, 5, 3.5, 0, 0, 7); g.fill();
  g.fillStyle = '#17100f'; for (const x of [36, 64]) { g.beginPath(); g.arc(x, 48, 3.6, 0, 7); g.fill(); }
  return new Promise((done) => setTimeout(() => done(c.toDataURL('image/webp')), 60));
}

const say = ['Bruxing softly, eyes half closed: content.', 'Up on the back feet, nosing the air. Something smells good.', 'Curled up with the others, breathing slowly.', 'Pressed low and still. Give a little room.'];
let mazeRat: RatId | null = null;
const player = {
  mode: 'lean' as Player['mode'], tool: (q.get('tool') ?? 'hand') as Player['tool'], holding: null, shoulder: null, selected: byName(q.get('rat'))?.id ?? null as RatId | null,
  setTool(t: Player['tool']) { this.tool = t; }, select(id: RatId | null) { this.selected = id; }, enter(m: Player['mode']) { this.mode = m; if (m === 'laptop') ui.openLaptop(); },
  cue(t: TrickId) { ui.toast(`Cue: ${t}`, 'training'); }, click() {}, update() {},
};
const minds = { sync() {}, step() {}, stimulus() {}, runtimes: new Map(), describe: (id: RatId) => say[id.charCodeAt(id.length - 1) % say.length]!, startMaze(id: RatId) { mazeRat = id; return true; }, stopMaze() { mazeRat = null; }, get mazeRat() { return mazeRat; }, soFar: { length: 1.4, errors: 1 } } as unknown as Minds;

if (q.get('hint') === '0') state.settings.hints = false;
if (q.has('mode')) player.mode = q.get('mode') as Player['mode'];
const ui = createUi({
  root: document.getElementById('ui')!, bus, commands, getState: () => state, portrait, player: () => player as unknown as Player, minds: () => minds,
  onExport: () => JSON.stringify(state), async onImport(text) { try { state = JSON.parse(text); ui.refresh(); return null; } catch { return 'That file is not a Small Hours save.'; } }, onNewGame() { state = newGame(9); ui.refresh(); },
});
ui.begin();
const prompts: Prompt[] = [{ key: 'E', text: 'Open the cage door', act: () => ui.toast('The door is open.') }, { key: 'F', text: 'Offer your hand', act() {} }, { key: 'C', text: 'Lean back', act() {} }];
if (q.get('prompts') !== '0') ui.prompts(prompts);
const scr = q.get('screen')?.split(',').map(Number) ?? (innerWidth >= 1000 ? [innerWidth * 0.07, innerHeight * 0.05, innerWidth * 0.86, innerHeight * 0.86] : [0, 0, 0, 0]);
ui.setScreenRect(scr[0]!, scr[1]!, scr[2]!, scr[3]!);
// Pages are opened through the same clicks a player makes; only the starting place is set from the address.
const lab = Object.assign(window, { ui, state: () => state, commands, bus, player, minds });
if (q.has('app')) {
  const id = q.get('id'), app = q.get('app') as AppId | 'home';
  const target = byName(id)?.id ?? (id === 'pair' ? state.economy.listings.find((l) => l.bondedWith)?.id : id === 'one' ? state.economy.listings.find((l) => !l.bondedWith)?.id : id) ?? undefined;
  if (app === 'home') ui.openLaptop(); else ui.openLaptop({ app, ...(q.has('page') ? { page: q.get('page')! } : {}), ...(target ? { id: target } : {}) });
}
if (q.get('moment') === 'birth') bus.emit('born', { motherId: byName('Teasel')!.id, ids: Object.values(state.rats).filter((r) => r.source === 'bred').map((r) => r.id) });
if (q.get('moment') === 'death') bus.emit('died', { id: state.memorials[0]!.rat.id, cause: 'old age' });
if (q.has('toast')) ui.toast(q.get('toast')!, 'social');
if (q.has('idle')) { document.getElementById('room')!.replaceChildren(ui.idleScreen); ui.idleScreen.style.cssText = 'width:100%'; }
let last = performance.now();
const frame = (t: number) => { const dt = Math.min(0.1, (t - last) / 1000); last = t; state.time.bio += dt * state.time.speed; ui.update(dt, state); requestAnimationFrame(frame); };
requestAnimationFrame(frame);
(lab as unknown as { ready: boolean }).ready = true;
