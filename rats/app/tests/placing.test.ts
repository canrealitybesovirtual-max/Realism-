import { expect, it } from 'vitest';
import { makeRng } from '../src/core/rng';
import type { ItemKind, PlacedItem, RatId } from '../src/core/types';
import { createCommands } from '../src/sim/commands';
import { repair } from '../src/save/repair';
import { homeless } from '../src/sim/shares';
import { within } from '../src/world/aboard';
import { DECK, deckTop } from '../src/world/kinds';
import { play, type Play } from './playkit';

const THINGS: ItemKind[] = [
  'ramp',
  'shelf',
  'hammock',
  'rope',
  'wheel',
  'digBox',
  'tunnel',
  'chewBlock',
  'lever',
  'gap',
  'ball',
  'foodBowl',
  'waterBottle',
];
const stocked = (cage: 'standard' | 'tall'): Promise<Play> =>
  play({
    seed: 3,
    change: s => {
      s.housing.cage = cage;
      for (const k of THINGS) s.economy.stock[k] = 2;
    },
  });
const commandsOf = (g: Play) =>
  createCommands(
    () => g.s,
    g.bus,
    makeRng(1),
    () => 0,
  );
const far = (a: PlacedItem, b: PlacedItem): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) + Math.abs(Math.sin((a.yaw - b.yaw) / 2));

for (const cage of ['standard', 'tall'] as const)
  it(`leaves everything else where it is when one thing is moved, put in or taken out (${cage} cage)`, async () => {
    const g = await stocked(cage),
      cmd = commandsOf(g),
      r = makeRng(8),
      wrong: string[] = [];
    for (let n = 0; n < 90; n++) {
      const was = new Map(g.s.items.map(i => [i.id, { ...i }])),
        at = [r.range(-2.84, -2.24), cage === 'tall' && r.chance(0.5) ? 1.25 : 0.83, r.range(-0.5, 0.5), (r.int(0, 7) * Math.PI) / 4] as const,
        some = r.pick(g.s.items.filter(i => i.zone === 'cage')),
        // (What lies in a nest box goes with it.)
        paper = new Set(within(some, g.s.items).map(i => i.id)),
        what = r();
      if (what < 0.35) cmd.place(r.pick(THINGS), 'cage', ...at);
      else if (what < 0.85) cmd.move(some.id, ...at);
      else cmd.store(some.id);
      // What the command settled on is where it stands, and the rest did not stir. (Loose things sink and rise with the bedding they lie on.)
      const said = new Map(g.s.items.map(i => [i.id, { ...i }]));
      g.world.sync(g.s);
      for (const i of g.s.items) {
        const before = was.has(i.id) && i.id !== some.id && !paper.has(i.id) ? was.get(i.id)! : said.get(i.id)!;
        if (far(i, before) > (i.kind === 'ball' || i.kind === 'nesting' ? 0.03 : 1e-6)) wrong.push(`${n}: ${i.kind} by ${far(i, before).toFixed(3)}`);
        const [x, y, z] = [i.x, i.y, i.z];
        if (cage === 'tall' && i.kind === 'ramp' && y === deckTop && z > DECK.z1 - 0.05) wrong.push(`${n}: ramp over the edge at ${x}, ${z}`);
      }
    }
    expect(wrong).toEqual([]);
  }, 60_000);

it('a ramp stays as it leans when its shelf is taken away, and after a reload', async () => {
  const g = await stocked('standard'),
    cmd = commandsOf(g);
  expect(cmd.place('shelf', 'cage', -2.84, 0.99, 0.2, 0)).toBeNull();
  expect(cmd.place('ramp', 'cage', -2.55, 0.82, 0.2, -Math.PI / 2)).toBeNull();
  g.world.sync(g.s);
  const shelf = g.s.items.find(i => i.kind === 'shelf')!,
    ramp = g.s.items.find(i => i.kind === 'ramp')!,
    was = { ...ramp };
  expect(ramp.rise).toBeCloseTo(shelf.y - ramp.y, 6);
  expect(cmd.store(shelf.id)).toBeNull();
  g.world.sync(g.s);
  expect(ramp).toEqual(was);
  // (What was saved is read back as it was.)
  expect(repair(JSON.parse(JSON.stringify(g.s)) as Record<string, unknown>).state.items.find(i => i.id === ramp.id)).toEqual(was);
}, 30_000);

it('puts back in the cupboard what has no room beside the divider, and says so', async () => {
  const g = await stocked('standard'),
    said: string[] = [];
  g.bus.on('alert', e => said.push(e.text));
  for (let seed = 1; seed < 25; seed++) {
    const s = structuredClone(g.s),
      r = makeRng(seed),
      cmd = createCommands(
        () => s,
        g.bus,
        r,
        () => 0,
      ),
      many = (): number => s.items.filter(i => i.kind === 'tunnel').length + s.economy.stock.tunnel!;
    for (const k of THINGS) s.economy.stock[k] = 3;
    for (let n = 0; n < 14; n++) cmd.place(r.pick(THINGS), 'cage', r.range(-2.84, -2.24), 0.83, r.range(-0.5, 0.5), (r.int(0, 7) * Math.PI) / 4);
    const before = many();
    if (cmd.setDivider(true)) continue;
    expect(many()).toBe(before);
    // Whatever the state says is in the cage is to be seen in it.
    expect(homeless(s)).toEqual([]);
  }
  expect(said.join()).toMatch(/card tunnel. It is back in the cupboard/);
}, 60_000);

for (const [kind, act, need] of [
  ['foodBowl', 'eat', 'hunger'],
  ['waterBottle', 'drink', 'thirst'],
] as const)
  it(`a rat does not go on at a ${kind === 'foodBowl' ? 'bowl' : 'bottle'} that has been moved away from it`, async () => {
    const g = await play({
        seed: 3,
        change: s => {
          for (const id in s.rats) s.rats[id]!.needs[need] = 0.95;
        },
      }),
      cmd = commandsOf(g),
      it = g.s.items.find(i => i.kind === kind)!,
      busy = (): RatId | undefined =>
        g.world
          .affordances('cage')
          .filter(a => a.itemId === it.id)
          .flatMap(a => [...a.users])
          .find(id => g.minds.runtimes.get(id)!.act.id === act);
    for (let t = 0; t < 60 && !busy(); t++) g.run(0.5);
    const { act: now, body } = g.minds.runtimes.get(busy()!)!,
      at = body.pos.clone(),
      was = { x: it.x, z: it.z, amount: it.amount };
    for (const z of [-0.4, 0, 0.4]) if (Math.abs(z - was.z) > 0.3 && !cmd.move(it.id, it.x, it.y, z, it.yaw)) break;
    expect(Math.hypot(it.x - was.x, it.z - was.z)).toBeGreaterThan(0.2);
    g.run(1 / 30);
    expect(now.id).not.toBe(act);
    g.run(0.4);
    expect(it.amount).toBe(was.amount);
    // (It looks up where it is; it is not dragged along.)
    expect(body.pos.distanceTo(at)).toBeLessThan(0.05);
  }, 60_000);

it('the paper in a nest box goes up to the second storey with it, and does not fall through', async () => {
  const g = await stocked('tall'),
    box = g.s.items.find(i => i.kind === 'nestBox')!,
    paper = within(box, g.s.items);
  expect(paper.length).toBeGreaterThan(0);
  expect(commandsOf(g).move(box.id, -2.55, 1.25, -0.2, Math.PI / 2)).toBeNull();
  g.run(0.5);
  expect(box.y).toBe(deckTop);
  expect(within(box, g.s.items)).toEqual(paper);
  for (const i of paper) expect(i.y).toBeCloseTo(deckTop, 2);
}, 30_000);
