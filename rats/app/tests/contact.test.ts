import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ADULT, runtime } from '../lab/anim.drive';
import { gapPose } from '../src/player/pegs';
import { Around } from '../src/rig/anim/around';
import { LAYOUTS } from '../src/ui/layouts';
import { Doll, Skin } from './bodykit';
import { CAGE, D, MAZE } from '../src/world/kinds';
import { at, clear, house, STEP } from './mindkit';
import { Truth } from './truth';
import { item, setup } from './worldkit';

/**
 * Rats living in the real cage, watched for minutes: how much of their skin and bones is inside something it may not be in.
 * The things are measured as they are drawn (tests/truth.ts), not as the animator believes them to be.
 */
const MINUTES = 1.5,
  /** One frame in so many is measured vertex by vertex: three a second, as one that goes through something stays there for a while. */
  EVERY = 20;
/** Fur and soft flesh give this much against a surface (m); a step or a jump may cross an edge for a moment. */
const SKIN = 0.006,
  DEEP = 0.02;
/** What sinks into something soft, or works in it, is not a fault: feet, a belly and a digging nose in paper bedding. */
const SOFT = /^(cut )?(bedding|hammock) \/ (legs|head|body)$/;

interface Tally {
  looks: number;
  /** Per thing and part of the body: looks in which it was past the skin (once for as long as the rat lies still: one asleep would fill the tally alone), and far past it. */
  past: Map<string, [number, number, string]>;
}

async function watch(seeds: readonly number[], hours: readonly number[]): Promise<Tally> {
  const skin = await Skin.load(),
    all: Tally = { looks: 0, past: new Map() };
  for (const seed of seeds)
    for (const hour of hours) {
      const h = house(seed),
        around = new Around(h.s, h.w),
        dolls = new Map<string, Doll>(),
        truth = new Truth(h.w as unknown as ConstructorParameters<typeof Truth>[0], h.s),
        still = new Map<string, Vector3>();
      at(h.s, hour);
      let frame = 0;
      h.run(MINUTES * 60, t => {
        for (const [id, rt] of h.minds.runtimes) {
          rt.around ??= around;
          let d = dolls.get(id);
          if (!d) dolls.set(id, (d = new Doll(rt.morph, 7, rt)));
          d.tick(rt.act.partner ? (dolls.get(rt.act.partner)?.view ?? null) : null);
        }
        if (frame++ % EVERY || t < 2) return;
        for (const [id, d] of dolls) {
          all.looks++;
          const worst = new Map<string, number>();
          truth.look(d, skin, d.rt.rat.where, (what, part, depth) => {
            const k = `${what} / ${part}`;
            if (depth > SKIN && depth > (worst.get(k) ?? 0)) worst.set(k, depth);
          });
          for (const [k, depth] of worst) {
            const e = all.past.get(k) ?? [0, 0, ''],
              before = still.get(id + k),
              spot = d.rt.body.pos;
            if (!before || before.distanceTo(spot) > 0.003) {
              e[0]++;
              still.set(id + k, spot.clone());
            }
            if (depth > DEEP) {
              e[1]++;
              e[2] = `${(depth * 1000).toFixed(0)} mm, seed ${seed}, ${hour}:00 + ${t.toFixed(1)} s, ${id} ${d.rt.body.mode} ${d.rt.act.id}`;
            }
            all.past.set(k, e);
          }
        }
      });
    }
  return all;
}

describe('against the world', () => {
  it('keeps body, legs, head and tail out of wheel, walls, tunnel, wire and floors over many minutes', async () => {
    // Enough evenings that one rat who is groomed for half a minute in the corner of the nest does not decide the share.
    const all = await watch([5, 11, 17, 42], [18, 21]),
      share = (n: number): number => (100 * n) / all.looks;
    expect(all.looks).toBeGreaterThan(4000);
    for (const [k, [past, deep, where]] of all.past) {
      if (SOFT.test(k)) continue;
      // A tail that runs along the turning rim, or lies doubled up in the corner of a full nest, touches it all the time.
      expect(share(past), `${k}: % of looks past the skin`).toBeLessThan(/(wheel rim|nest wall) \/ tail$/.test(k) ? 3 : 1);
      // (Round the mouth of the tunnel a hind foot swings over its lip for a moment: 0.07 % over 22 evenings, a handful of looks more or less in these four.)
      expect(share(deep), `${k}: % of looks deep inside, last ${where}`).toBeLessThan(k === 'tunnel / legs' ? 0.2 : 0.1);
    }
  }, 420000);
  it('close past the mouth of the tunnel a body steps round its rim and is not thrown from one side of it to the other', () => {
    const h = house(5),
      tunnel = h.s.items.find(i => i.kind === 'tunnel')!,
      around = new Around(h.s, h.w),
      along = new Vector3(Math.sin(tunnel.yaw), 0, Math.cos(tunnel.yaw)),
      across = new Vector3(along.z, 0, -along.x),
      hips = new Vector3(),
      was = new Vector3();
    const pace = 0.3;
    let far = 0,
      where = '';
    for (const end of [1, -1])
      for (const way of [1, -1])
        for (const gap of [0.025, 0.035, 0.045])
          for (const turn of [-0.3, 0, 0.3]) {
            const rt = runtime(ADULT),
              d = new Doll(ADULT, 5, rt),
              B = rt.body;
            rt.around = around;
            rt.rat.where = 'cage';
            rt.act.id = 'walk';
            B.mode = 'ground';
            B.speed = pace;
            B.fwd.copy(across).multiplyScalar(way).applyAxisAngle(B.up, turn);
            for (let i = 0; i * STEP * pace < 0.36; i++) {
              B.prevPos.copy(B.pos);
              B.prevFwd.copy(B.fwd);
              B.pos
                .set(tunnel.x, 0, tunnel.z)
                .addScaledVector(along, end * (D.tunnel.len / 2 + gap))
                .addScaledVector(across, way * (i * STEP * pace - 0.18));
              B.pos.y = h.w.floorAt('cage', B.pos.x, B.pos.z);
              if (!i) B.prevPos.copy(B.pos);
              d.tick();
              hips.copy(d.world('pelvis'));
              const by = hips.distanceTo(was) - pace * STEP;
              was.copy(hips);
              if (i < 6 || by < far) continue;
              far = by;
              where = `${gap * 1000} mm off, turned ${turn}`;
            }
          }
    // (It was 32 mm.)
    expect(far, where).toBeLessThan(0.02);
  }, 60000);
  it('in the maze it stays within the rim, tail and all, from the moment it is set down', async () => {
    const skin = await Skin.load();
    let looks = 0,
      past = 0;
    for (const [k, l] of LAYOUTS.entries()) {
      const h = house(k + 1, clear),
        r = h.add(k % 2 ? 'm' : 'f', 120, { trust: 0.8 });
      Object.assign(r.needs, { sleep: 0.1, hunger: 0.5 });
      for (const g of l.gaps) {
        const p = gapPose(g);
        item(h.s, 'mazeWall', 'maze', p.x, 0, p.z, p.yaw);
      }
      h.w.sync(h.s);
      h.run(1);
      const rt = h.rt(r),
        truth = new Truth(h.w as unknown as ConstructorParameters<typeof Truth>[0], h.s),
        d = new Doll(rt.morph, 7, rt);
      rt.around = new Around(h.s, h.w);
      h.run(0.2, () => d.tick());
      expect(h.minds.startMaze(r.id, h.s)).toBe(true);
      let frame = 0;
      h.run(30, t => {
        d.tick();
        // (The first quarter of a second is behind closed eyes.)
        if (t < 0.25 || frame++ % 6 || r.where !== 'maze') return;
        let out = 0;
        truth.look(d, skin, 'maze', (what, _part, depth) => {
          if (/rim/.test(what)) out = Math.max(out, depth);
        });
        looks++;
        if (out > DEEP) past++;
        // While it stands and sniffs nothing sticks out at all.
        if (t < 1) expect(out, l.name).toBeLessThan(SKIN + 0.003);
      });
    }
    // (In a sharp turn in the corner the tip of a long tail can slip through for a moment.)
    expect(past / looks).toBeLessThan(0.01);
  }, 120_000);
  it('turning on the spot in the maze, no paw goes through the board', async () => {
    const skin = await Skin.load(),
      h = house(4, clear),
      r = h.add('m', 120, { trust: 0.8 });
    Object.assign(r.needs, { sleep: 0.1, hunger: 0.5 });
    for (const g of LAYOUTS[0]!.gaps) {
      const p = gapPose(g);
      item(h.s, 'mazeWall', 'maze', p.x, 0, p.z, p.yaw);
    }
    h.w.sync(h.s);
    h.run(1);
    const rt = h.rt(r),
      d = new Doll(rt.morph, 7, rt);
    rt.around = new Around(h.s, h.w);
    h.run(0.2, () => d.tick());
    expect(h.minds.startMaze(r.id, h.s)).toBe(true);
    let low = 9,
      turned = 0;
    h.run(13, t => {
      d.tick();
      if (t < 0.25 || Math.abs(rt.body.turn) < 1.5) return;
      turned++;
      skin.pose(d);
      for (let i = 0; i < skin.count; i++)
        if (/^(hand|fingers|foot|toes)_/.test(skin.names[skin.bone[i]!]!)) low = Math.min(low, skin.at[i * 3 + 1]!);
    });
    expect(turned).toBeGreaterThan(100);
    // (Toes that peel off the ground press into it by a few millimetres.)
    expect(MAZE.y - low).toBeLessThan(0.009);
  }, 60_000);
  it('a paw has ground under it up to the very edge of the bed', () => {
    const h = house(5),
      around = new Around(h.s, h.w),
      rat = h.add('f', 90),
      z = -1;
    let on = -0.4,
      off = 2;
    while (off - on > 1e-4) {
      const x = (on + off) / 2;
      if (Number.isNaN(h.w.floorAt('bed', x, z))) off = x;
      else on = x;
    }
    rat.where = 'bed';
    h.run(STEP);
    const rt = h.minds.runtimes.get(rat.id)!;
    around.enter(rt);
    for (const back of [0, 0.003, 0.02]) {
      const at = new Vector3(on - back, 0, z),
        n = new Vector3();
      at.y = h.w.floorAt('bed', at.x, z);
      expect(around.ground(at, n)).toBeCloseTo(at.y, 6);
      expect(n.length()).toBeCloseTo(1, 6);
      expect(n.y).toBeGreaterThan(0);
    }
  });
  it('a ball gives way to a rat that walks into it, and is never inside one', () => {
    const { m, s } = setup(g => {
        g.items.length = 0;
        g.rats = Object.fromEntries(Object.entries(g.rats).slice(0, 1));
      }),
      a = Object.values(s.rats)[0]!,
      x0 = CAGE.x0 + 0.12;
    a.where = 'cage';
    a.weight = 0.3;
    a.yaw = Math.PI / 2;
    m.spawn('ball', 'cage', new Vector3(x0 + 0.12, CAGE.y + 0.05, CAGE.z), s, 0);
    const ball = s.items.find(i => i.kind === 'ball')!,
      start = ball.x;
    let least = 9;
    for (let i = 0; i < 120; i++) {
      a.pos = [x0 + i * STEP * 0.12, ball.y, CAGE.z + 0.004];
      m.update(STEP, s);
      least = Math.min(least, Math.hypot(ball.x - Math.min(ball.x, a.pos[0] + 0.055), ball.z - a.pos[2]));
    }
    expect(ball.x - start).toBeGreaterThan(0.08);
    expect(least).toBeGreaterThan(D.ball.r + 0.028 - 0.008);
  });
});
