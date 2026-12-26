import { Mesh, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ACTIONS, type CueTrick } from '../src/mind/learning';
import type { WorldModel } from '../src/world/model';
import { asLeft } from '../src/save/asLeft';
import { CAGE, D } from '../src/world/kinds';
import { Doll } from './bodykit';
import { at, clear, house, STEP } from './mindkit';
import { play } from './playkit';
import { item } from './worldkit';

/** Where the player's hand gives the signs: in the open door. */
const HAND = new Vector3(-1.95, 1.05, 0.02);
/** One rat that knows `trick` as far as `form`, the thing it is done with, and a body to look at. */
function pupil(seed: number, trick: CueTrick, form: number, furnish?: (s: Parameters<typeof item>[0]) => void, days = 100) {
  const h = house(seed, s => {
    clear(s);
    s.items = s.items.filter(i => ['foodBowl', 'waterBottle', 'nestBox'].includes(i.kind));
  });
  at(h.s, 20);
  furnish?.(h.s);
  const r = h.add('f', days, { trust: 0.8 });
  h.w.sync(h.s);
  h.you.set(-1.75, 1.2, CAGE.z);
  h.minds.sync(h.s);
  const mem = r.learn as { q: Record<string, number[]>; form: Record<string, number>; trials: Record<string, number> };
  mem.q[trick]![ACTIONS.indexOf(trick)] = 1;
  mem.form[trick] = form;
  mem.trials[trick] = 200;
  const d = new Doll(undefined, 5, h.rt(r)),
    did: string[] = [];
  h.bus.on('skill', e => void did.push(e.did ?? ''));
  h.run(2, () => d.tick());
  /** Give the signal and look at every step until it has shown what it made of it, or `secs` are over. */
  const ask = (secs: number, look: () => void): string => {
    h.minds.stimulus({ kind: 'cue', trick, pos: HAND, to: r.id });
    for (let i = 0; i < secs / STEP && !did.length; i++)
      h.run(STEP, () => {
        d.tick();
        look();
      });
    return did[0] ?? '';
  };
  return { h, r, d, model: h.w as unknown as WorldModel, rt: h.rt(r), ask };
}

describe('pressing the lever', () => {
  const lever = (s: Parameters<typeof item>[0]) => item(s, 'lever', 'cage', -2.7, CAGE.y + 0.02, 0.1, Math.PI / 2);
  it('the paddle goes down under both hands and with them; with only its paws on it, it stays up', () => {
    const seen = new Set<string>();
    for (const form of [0.68, 1])
      for (const seed of [3, 4, 5]) {
        const { h, d, model, rt, ask } = pupil(seed, 'lever', form, lever),
          it = h.s.items.find(i => i.kind === 'lever')!,
          m = model.motion.get(it.id)!;
        let presses = 0,
          was = 0,
          apart = 0,
          near = 1;
        const did = ask(12, () => {
          if (m.press > 0 && was === 0) presses++;
          was = m.press;
          // The paddle under the middle of the hands, 18 mm out from its hinge.
          const top = it.y + D.lever.paddleY - 0.018 * Math.sin(-0.1 + 0.42 * m.press),
            off = Math.max(...['hand_l', 'hand_r'].map(n => Math.abs(d.world(n).y - top)));
          near = Math.min(near, off);
          if (m.press < 0.3) return;
          expect(rt.act.id).toBe('pressLever');
          apart = Math.max(apart, off);
        });
        seen.add(did);
        if (did !== 'Pressed the lever' && did !== 'Paws on the lever') continue;
        expect(presses, did).toBe(did === 'Pressed the lever' ? 1 : 0);
        expect(near, did).toBeLessThan(0.008);
        expect(apart, did).toBeLessThan(0.011);
      }
    expect(seen).toContain('Pressed the lever');
    expect(seen).toContain('Paws on the lever');
  }, 60_000);
});
describe('fetching the ball', () => {
  it('it goes from the ground into the teeth and back again without a jump or a turn, and is carried clear of the ground', () => {
    const seen = new Set<string>();
    for (const form of [0.62, 1])
      for (const seed of [3, 4, 5]) {
        const { h, d, model, ask } = pupil(seed, 'fetch', form, s => item(s, 'ball', 'cage', -2.6, CAGE.y + 0.02, 0.2)),
          was = new Vector3(),
          now = new Vector3();
        const lies = new Quaternion(),
          lain = new Quaternion();
        let lay = true,
          rolled = 0,
          changes = 0,
          jump = 0,
          low = 1;
        const did = ask(20, () => {
          const it = h.s.items.find(i => i.kind === 'ball'),
            mesh = d.root.getObjectByName('held'),
            { id, look } = d.rt.act;
          // One ball, never two and never none.
          expect(!!mesh?.visible).toBe(!it);
          if (it) {
            now.set(it.x, it.y + D.ball.r + model.motion.get(it.id)!.up, it.z);
            lies.copy(h.w.turnOf(it.id)!);
          } else {
            mesh!.getWorldPosition(now);
            mesh!.getWorldQuaternion(lies);
            if (id === 'fetch' && !look) low = Math.min(low, now.y - D.ball.r - h.w.floorAt('cage', now.x, now.z));
          }
          if (lay !== !!it) {
            changes++;
            jump = Math.max(jump, now.distanceTo(was));
            rolled = Math.max(rolled, lies.angleTo(lain));
          }
          lain.copy(lies);
          lay = !!it;
          was.copy(now);
        });
        seen.add(did);
        if (did !== 'Brought the ball' && !did.startsWith('Picked')) continue;
        expect(changes, did).toBe(2);
        expect(jump, did).toBeLessThan(0.004);
        expect(rolled, did).toBeLessThan(0.06);
        expect(low, did).toBeGreaterThan(0.001);
      }
    expect(seen).toContain('Brought the ball');
    expect(seen).toContain('Picked the ball up and dropped it');
  }, 60_000);
  it('a home kept while a rat has the ball in its mouth still has the ball', () => {
    const { h, d, r, ask } = pupil(4, 'fetch', 1, s => item(s, 'ball', 'cage', -2.6, CAGE.y + 0.02, 0.2));
    let carried = 0;
    ask(20, () => {
      const kept = asLeft(h.s, h.minds.runtimes),
        ball = kept.items.filter(i => i.kind === 'ball');
      expect(ball.length).toBe(1);
      if (d.rt.act.holding !== 'ball') return expect(kept).toBe(h.s);
      carried++;
      expect([ball[0]!.x, ball[0]!.y, ball[0]!.z]).toEqual(r.pos);
      expect(h.s.items.some(i => i.id === ball[0]!.id)).toBe(false);
    });
    expect(carried).toBeGreaterThan(20);
  });
  it('called away with the ball in its mouth, it lets go and the ball falls', () => {
    const { h, d, r, model, ask } = pupil(4, 'fetch', 1, s => item(s, 'ball', 'cage', -2.6, CAGE.y + 0.02, 0.2)),
      ball = () => h.s.items.find(i => i.kind === 'ball'),
      was = new Vector3();
    let fell = 0,
      jump = 0,
      asked = false;
    ask(8, () => {
      const it = ball();
      if (!it) {
        d.root.getObjectByName('held')!.getWorldPosition(was);
        if (!asked && d.rt.act.id === 'fetch' && !d.rt.act.look) h.minds.stimulus({ kind: 'cue', trick: 'spin', pos: HAND, to: r.id });
        asked ||= d.rt.act.id === 'fetch' && !d.rt.act.look;
      } else if (asked) {
        const up = model.motion.get(it.id)!.up;
        if (!fell) jump = was.distanceTo(new Vector3(it.x, it.y + D.ball.r + up, it.z));
        fell++;
        if (fell > 20) expect(up).toBe(0);
      }
    });
    expect(asked).toBe(true);
    expect(fell).toBeGreaterThan(30);
    expect(jump).toBeLessThan(0.03);
  });
});
describe('standing up', () => {
  it('it gets as high as it says it does', () => {
    const tops: Record<string, number> = {};
    for (const form of [0.12, 0.5, 1])
      for (const seed of [3, 4, 5]) {
        const { d, rt, ask } = pupil(seed, 'stand', form);
        let top = 0;
        const did = ask(8, () => (top = Math.max(top, d.world('head').y - rt.body.pos.y)));
        tops[did] = Math.max(tops[did] ?? 0, top);
      }
    const full = tops['Stood right up']!;
    expect(tops['Half way up']! / full).toBeLessThan(0.88);
    expect(tops['Front paws off the ground']! / full).toBeLessThan(0.76);
  }, 60_000);
});
describe('coming, turning and jumping', () => {
  it('says it stayed where it was when there is no way to you', () => {
    const { h, rt, ask } = pupil(5, 'come', 1),
      from = rt.body.pos.clone();
    h.w.path = () => null;
    expect(ask(10, () => {})).toBe('Looked at you and stayed where it was');
    expect(rt.body.pos.distanceTo(from)).toBeLessThan(0.01);
  });
  it('a rat that is turning stops when it is asked for something else', () => {
    const { h, r, rt } = pupil(3, 'spin', 1),
      yaw = (): number => Math.atan2(rt.body.fwd.x, rt.body.fwd.z);
    h.minds.stimulus({ kind: 'cue', trick: 'spin', pos: HAND, to: r.id });
    let n = 0;
    while (rt.act.id !== 'spin' && n++ < 300) h.run(STEP);
    h.run(0.3);
    expect(rt.act.id).toBe('spin');
    h.minds.stimulus({ kind: 'cue', trick: 'stand', pos: HAND, to: r.id });
    h.run(2 * STEP);
    const was = yaw();
    h.run(0.25);
    expect(rt.act.id).toBe('idle');
    // (A quarter of a second more of the old turn would be a good radian.)
    expect(Math.abs(yaw() - was)).toBeLessThan(0.3);
  });
  it('a jump is a jump: from one block to the other without touching the floor, or it thinks better of it', () => {
    const seen = new Set<string>();
    for (const [variant, days] of [
      [0, 100],
      [2, 100],
      [2, 60],
    ] as const) {
      const { model, rt, ask } = pupil(1, 'jump', 1, s => item(s, 'gap', 'cage', -2.54, CAGE.y + 0.02, 0.1, 0, variant), days),
        it = model.placed.find(p => p.kind === 'gap')!,
        top = it.y + D.gap.h;
      let up = false,
        down = false;
      const did = ask(20, () => {
        const { mode, pos } = rt.body;
        if (mode !== 'ground') return;
        up ||= pos.y > top - 0.02;
        down ||= up && pos.y < top - 0.04;
      });
      seen.add(did);
      expect(down, `${did} ${variant} ${days}`).toBe(false);
    }
    expect([...seen]).toContain('Jumped the gap');
    expect([...seen]).toContain('Measured the jump and thought better of it');
  }, 60_000);
});
describe('the clicker', () => {
  it('a click half way there is told as too early, one at the end as in time', () => {
    for (const trick of ['come', 'spin', 'stand'] as const) {
      const { h, r, rt, ask } = pupil(4, trick, 1),
        click = (): void => h.minds.stimulus({ kind: 'click', pos: HAND }),
        began = (): boolean => rt.act.id === (trick === 'come' ? 'trot' : trick) || (trick === 'come' && rt.act.id === 'walk');
      let n = 0;
      ask(12, () => {
        if (began() && ++n === 6) click();
      });
      h.run(STEP);
      expect(n, trick).toBeGreaterThan(5);
      expect(h.minds.lesson!(r.id)!.timing, trick).toBe('The click came too early');
      click();
      expect(h.minds.lesson!(r.id)!.timing, trick).toMatch(/in time/);
    }
  });
  it.each(['treat', 'hand', 'broom'] as const)(
    'the free hand brings it up with the thumb down and lets go where one sees it (%s)',
    async tool => {
      const g = await play();
      g.run(1);
      g.player.enter('lean');
      g.run(3);
      g.player.setTool(tool);
      g.run(1.5);
      const down = (): boolean => {
        let on = false;
        for (const a of g.arms)
          if (a.root.visible)
            a.palm.traverse(m => {
              on ||= m instanceof Mesh && !!m.parent!.visible && m.position.y < -0.001 && m.position.y > -0.003;
            });
        return on;
      };
      const idle = g.arms.filter(a => !a.root.visible),
        up = new Vector3();
      let hand = idle[0]!,
        n = 0,
        lifted = 0;
      g.player.click();
      expect(g.heard.at(-1)!.id).toBe('clicker');
      g.run(1, () => {
        hand = idle.find(a => a.root.visible) ?? hand;
        n++;
        if (down()) expect(lifted, 'pressed once').toBe(0);
        else if (!lifted) {
          lifted = n;
          up.copy(hand.at);
        }
      });
      expect(lifted).toBeGreaterThan(8);
      expect(up.distanceTo(hand.at)).toBeLessThan(0.05);
    },
    30_000,
  );
});
describe('the sign to come', () => {
  it('the palm is turned up to beckon and down again, never flipped over', async () => {
    const g = await play();
    g.run(1);
    g.player.enter('lean');
    g.run(3);
    const was = g.arms.map(() => new Quaternion()),
      seen = g.arms.map(() => false),
      up = new Vector3();
    let worst = 0,
      most = 1;
    g.player.cue('come');
    g.run(2.5, () =>
      g.arms.forEach((a, i) => {
        if (a.root.visible) {
          if (seen[i]) worst = Math.max(worst, a.turn.angleTo(was[i]!));
          most = Math.min(most, up.set(0, 1, 0).applyQuaternion(a.turn).y);
        }
        seen[i] = a.root.visible;
        was[i]!.copy(a.turn);
      }),
    );
    // (The back of the hand looks down: the palm is up.)
    expect(most).toBeLessThan(-0.7);
    expect((worst * 180) / Math.PI).toBeLessThan(13);
  }, 30_000);
});
