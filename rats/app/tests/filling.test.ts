/** Food, water and paper come out of a hand into what they are for. (See also chores.test.ts.) */
// (First, for the stand-in of the hands.)
import { elbowAt, roundCorner, shoulderAt } from '../src/player/reach';
import { play, type Play } from './playkit';
import { Vector3, type InstancedMesh, type Mesh } from 'three';
import { expect, it } from 'vitest';
import type { GameState, ItemKind, PlacedItem } from '../src/core/types';
import { CAGE, D } from '../src/world/kinds';
import type { Placed } from '../src/world/layout';

const v = new Vector3();
async function before(
  kind: ItemKind,
  say: string,
  left = 0.1,
  stands: Partial<PlacedItem> = {},
  change?: (s: GameState) => void,
): Promise<{ g: Play; it: PlacedItem }> {
  const g = await play({
    seed: 3,
    change: s => {
      s.housing.doorOpen = true;
      for (const i of s.items) if (i.kind === kind) Object.assign(i, i.amount ? { amount: left * 150 } : null, stands);
      change?.(s);
    },
  });
  g.run(0.5);
  g.player.enter('lean');
  g.run(1.5);
  const it = g.s.items.find(i => i.kind === kind)!,
    p = g.shows(v.set(it.x, it.y + (kind === 'waterBottle' ? 0.12 : 0.03), it.z));
  g.pointer('move', p.x, p.y);
  g.run(0.3);
  expect(g.press(say)).toBe(true);
  return { g, it };
}

it('the heap in the bowl grows by what has fallen out of the scoop, and not before', async () => {
  const { g, it } = await before('foodBowl', 'Fill the food bowl'),
    falling = g.world.root.getObjectByName('pellets') as InstancedMesh;
  // The heap is what stands in the bowl and is drawn in part.
  const heaps: Mesh[] = [];
  g.world.root.traverse(o => {
    if ((o as Mesh).isMesh && Math.hypot(o.matrix.elements[12]! - it.x, o.matrix.elements[14]! - it.z) < 0.01) heaps.push(o as Mesh);
  });
  const [heap] = heaps,
    drawn = (): number => heap!.geometry.drawRange.count,
    first = drawn(),
    all: number[] = [];
  let fell = false,
    early = 0,
    most = 0,
    over = 0;
  g.run(6, () => {
    if (!fell && drawn() !== first) early++;
    if (falling.visible) {
      fell = true;
      for (let i = 0; i < falling.count; i++) {
        const e = falling.instanceMatrix.array;
        over = Math.max(over, Math.hypot(e[i * 16 + 12]! - it.x, e[i * 16 + 14]! - it.z));
      }
    }
    most = Math.max(most, drawn() - (all.at(-1) ?? first));
    all.push(drawn());
  });
  expect(it.amount).toBeGreaterThan(100);
  expect(early).toBe(0);
  // Never by more than a few pellets at a time, and what falls falls into it.
  expect(all.at(-1)).toBeGreaterThan(first * 3);
  expect(most).toBeLessThan((all.at(-1)! - first) / 8);
  expect(over).toBeLessThan(0.045);
  expect(falling.visible).toBe(false);
}, 30_000);

it('asks first: nobody reaches in with a full scoop for a full bowl', async () => {
  const { g } = await before('foodBowl', 'Fill the food bowl', 1);
  g.run(0.3);
  expect(g.said.join()).toMatch(/already full/);
  g.run(1);
  expect(g.arms.some(a => a.root.visible)).toBe(false);
}, 30_000);

it('paper goes into the nest box by its doorway when its lid does not open, not through its wall', async () => {
  const { g, it: box } = await before('nestBox', 'Add nesting paper', 0.1, {}, s => {
      const { x, y, z } = s.items.find(i => i.kind === 'nestBox')!;
      s.items.push({ id: 'over', kind: 'shelf', zone: 'cage', x, y: y + D.nest.h + 0.05, z, yaw: 0, wear: 0, amount: 0, variant: 0 });
    }),
    paper = (): number => g.s.items.filter(i => i.kind === 'nesting').reduce((n, i) => n + i.amount, 0),
    was = paper(),
    { holeX, holeW, holeH, x, z, h } = D.nest,
    // In the axes of the box.
    own = (o: Vector3): Vector3 => o.set(o.x - box.x, o.y - box.y, o.z - box.z).applyAxisAngle(new Vector3(0, 1, 0), -box.yaw),
    a = new Vector3();
  let wrong = 0;
  g.run(5, () => {
    expect(g.world.lidOf(box.id)).toBe(0);
    for (const arm of g.arms) {
      if (!arm.root.visible) continue;
      // Knuckles, the bent joint of the forefinger, and where it meets the thumb.
      for (const at of [
        [-0.015, 0.004, -0.088],
        [-0.034, -0.008, -0.12],
        [-0.0449, -0.0477, -0.0984],
      ] as const) {
        own(
          a
            .set(at[0] * (arm as unknown as { side: number }).side, at[1], at[2])
            .applyQuaternion(arm.turn)
            .add(arm.at),
        );
        if (a.z > z / 2 || a.z < 0 || Math.abs(a.x) > x / 2 || a.y > h) continue;
        if (Math.abs(a.x - holeX) > holeW / 2 || a.y > holeH) wrong++;
      }
    }
  });
  expect(paper()).toBeGreaterThan(was + 5);
  expect(wrong).toBe(0);
}, 30_000);

it.each([
  ['at the left end', { x: -2.42, z: CAGE.z1, yaw: Math.PI }],
  ['at the right end', { x: -2.42, z: CAGE.z0, yaw: 0 }],
  ['in front', { x: CAGE.x1, z: -0.3, yaw: -Math.PI / 2 }],
])(
  'a bottle %s is taken off, filled out of sight, and hung back',
  async (_, stands) => {
    const { g, it } = await before('waterBottle', 'Fresh water', 0.2, stands),
      from = { x: it.x, y: it.y, z: it.z },
      was = it.amount,
      { m } = g.world as unknown as { m: { held: Placed | null } },
      at = new Vector3(it.x, it.y, it.z),
      inHand = new Vector3(),
      back = new Vector3(),
      shown = { alone: 0, step: 0, slip: 0, full: false, gone: 0 };
    g.run(12, () => {
      const now = m.held ?? it,
        arm = g.arms.find(a => a.root.visible),
        hand = !!arm,
        step = at.distanceTo(v.set(now.x, now.y, now.z));
      at.copy(v);
      if (m.held && !hand) shown.gone++;
      if (step > 5e-4 && !(m.held && hand)) shown.alone++;
      // (Below the table nobody sees how it is turned to the side.)
      if (hand && now.y > CAGE.y) shown.step = Math.max(shown.step, step);
      // It is never fuller in the picture than it was, until it has been away.
      if (hand && !shown.gone && it.amount > was) shown.full = true;
      // On the way back it hangs quite still in the hand, until that sets it on its place.
      if (!m.held || !arm || !shown.gone || at.distanceTo(from as Vector3) < 0.05) return;
      inHand.subVectors(at, arm.at).applyQuaternion(arm.turn.clone().invert());
      if (back.lengthSq()) shown.slip = Math.max(shown.slip, back.distanceTo(inHand));
      back.copy(inHand);
    });
    expect(it.amount).toBeGreaterThan(200);
    expect(shown.full).toBe(false);
    expect(shown.gone).toBeGreaterThan(40);
    expect(shown.alone).toBe(0);
    expect(shown.step).toBeLessThan(0.025);
    expect(shown.slip).toBeLessThan(1e-3);
    expect(g.heard.map(e => e.id)).toEqual(expect.arrayContaining(['lift', 'water', 'place']));
    expect(m.held).toBeNull();
    expect(it).toMatchObject(from);
  },
  30_000,
);

it('the arm of a hand at the end of the cage goes round the corner, not through it', () => {
  const elbow = new Vector3(),
    was = new Vector3(),
    up = new Vector3(),
    shoulder = new Vector3(CAGE.x1 + 0.35, 1.15, 0.2);
  let near = 9,
    most = 0;
  // From before the cage round its corner to the bottle, in steps of 5 mm.
  for (let s = 0; s < 0.4; s += 0.005) {
    const wrist = new Vector3(CAGE.x1 + 0.16 - s, 0.95, CAGE.z1 + 0.06);
    elbowAt(wrist, null, shoulder, elbow);
    roundCorner(wrist, elbow, 1.2);
    shoulderAt(elbow, null, shoulder, up);
    if (s) most = Math.max(most, elbow.distanceTo(was));
    was.copy(elbow);
    if (wrist.x > CAGE.x1 - 0.1) continue;
    // Where sleeve or upper arm passes the plane of the front.
    const [a, b] = elbow.x > CAGE.x1 ? [wrist, elbow] : [elbow, up];
    near = Math.min(near, a.z + ((b.z - a.z) * (CAGE.x1 - a.x)) / (b.x - a.x) - CAGE.z1);
  }
  expect(near, 'the middle of the arm from the corner (m)').toBeGreaterThan(0.035);
  expect(most, 'how far the elbow goes while the hand goes 5 mm').toBeLessThan(0.02);
});
