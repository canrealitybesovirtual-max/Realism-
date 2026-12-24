/** What a stranger would call wrong within a minute of watching: swinging from side to side, gliding, slipping through the wire, sleeping like a stone, thanks for nothing. */
import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { DAY, HOUR } from '../src/core/types';
import type { Agent } from '../src/mind/agent';
import { SIGHT } from '../src/sim/care';
import { DEED, deedsOf, diary } from '../src/sim/diary';
import { setWall } from '../src/player/pegs';
import { createCommands } from '../src/sim/commands';
import { LAYOUTS } from '../src/ui/layouts';
import { CAGE } from '../src/world/kinds';
import { at, clear, house, type House } from './mindkit';

vi.setConfig({ testTimeout: 90000 });
const agents = (h: House): Map<string, Agent> => (h.minds as unknown as { hub: { agents: Map<string, Agent> } }).hub.agents;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const out = (p: Vector3): number => Math.max(CAGE.x0 - p.x, p.x - CAGE.x1, CAGE.z0 - p.z, p.z - CAGE.z1);
/** A full house: the two sisters and `n` more, neutered, that nobody has introduced. */
const crowd = (seed: number, n: number): House => {
  const h = house(seed);
  for (let i = 0; i < n; i++) h.add(i % 4 === 1 ? 'm' : 'f', 124 + 17 * i, { trust: 0.6 });
  for (const r of Object.values(h.s.rats)) r.neutered = true;
  return h;
};

describe('moving about', () => {
  it('nobody swings left and right on the spot: never three opposite turns of 70 degrees within 3.5 s, but in play', () => {
    const found: string[] = [];
    for (let seed = 1; seed <= 8; seed++)
      for (const hour of [17.9, 20.9]) {
        const h = house(seed);
        at(h.s, hour);
        h.run(20);
        // For each: heading unwrapped, where the present turn began, which way it goes, and when the last ones were made.
        const S = new Map<string, { yaw: number; sum: number; end: number; way: number; at: { t: number; p: Vector3 }[] }>();
        h.run(120, t => {
          for (const [id, a] of agents(h)) {
            const f = a.body.fwd,
              yaw = Math.atan2(f.x, f.z);
            let m = S.get(id);
            if (!m) S.set(id, (m = { yaw, sum: 0, end: 0, way: 0, at: [] }));
            m.sum += wrap(yaw - m.yaw);
            m.yaw = yaw;
            if (a.goal === 'play' || a.goal === 'playFight' || a.duet || a.body.mode === 'climb') m.at.length = 0;
            if (m.way && (m.sum - m.end) * m.way > 0) m.end = m.sum;
            else if (Math.abs(m.sum - m.end) > (70 * Math.PI) / 180) {
              m.way = Math.sign(m.sum - m.end);
              m.end = m.sum;
              m.at.push({ t, p: a.body.pos.clone() });
              // (A way that winds between things is another matter.)
              const first = m.at[m.at.length - 3];
              if (first && t - first.t < 3.5 && first.p.distanceTo(a.body.pos) < 0.12)
                found.push(`${seed} ${hour} ${a.rat.name} ${t.toFixed(1)} ${a.goal}`);
            }
          }
        });
      }
    expect(found).toEqual([]);
  });
  it('fourteen in one cage: none is pushed through the wire, and a move into place ends where it was meant to or is given up', () => {
    let worst = 0,
      far = 0,
      moves = 0;
    for (const [seed, n] of [
      [3, 7],
      [4, 12],
      [5, 12],
      [6, 12],
    ] as const) {
      const h = crowd(seed, n),
        on = new Map<string, Vector3>(),
        beyond = new Map<string, number>();
      h.run(240, () => {
        for (const [id, a] of agents(h)) {
          const o = a.zone === 'cage' && out(a.body.pos) > 0.015 ? (beyond.get(id) ?? 0) + 1 / 60 : 0;
          beyond.set(id, o);
          worst = Math.max(worst, o);
          if (a.mover.shifting) {
            const { plan } = a.mover as unknown as { plan: Vector3 };
            on.set(id, (on.get(id) ?? new Vector3()).copy(plan));
          } else if (on.has(id)) {
            const to = on.get(id)!;
            on.delete(id);
            if (a.mover.phase !== 'done') continue;
            moves++;
            if (a.body.pos.distanceTo(to) > 0.035) far++;
          }
        }
      });
    }
    expect(worst).toBeLessThan(0.5);
    expect(moves).toBeGreaterThan(12);
    expect(far).toBe(0);
  });
  it('a rat that finds itself beyond the wire is back inside at once', () => {
    const h = house(3, clear),
      r = h.add('f', 90);
    h.run(0.1);
    const a = agents(h).get(r.id)!;
    a.drop();
    a.body.pos.set(CAGE.x1 + 0.07, 0.83, CAGE.z - 0.05);
    h.run(0.5);
    expect(out(a.body.pos)).toBeLessThan(0);
  });
  it('climbing out of the wheel is finished whatever comes, and there is no place behind it to be stuck in', () => {
    const h = house(3, clear),
      r = h.add('f', 90);
    h.run(0.1);
    const a = agents(h).get(r.id)!,
      to = a.body.pos.clone().add(new Vector3(0.03, 0, 0));
    a.drop();
    a.mover.settle(to, a.body.fwd.clone(), a.body.up.clone(), 0.4, true);
    a.mover.stop();
    a.mover.face(new Vector3(-1, 0, 0));
    expect(a.mover.busy).toBe(true);
    for (let i = 0; i < 40; i++) a.mover.step(1 / 60);
    expect(a.body.pos.distanceTo(to)).toBeLessThan(0.002);
  });
});

describe('where a thing was put down over it', () => {
  it('a rat walks out the way it can and only then where it was going, not on through the wheel', () => {
    const h = house(3, clear),
      r = h.add('f', 90),
      w = h.s.items.find(i => i.kind === 'wheel')!,
      hit = { pos: new Vector3(), normal: new Vector3() } as Parameters<House['w']['project']>[2];
    h.run(0.1);
    const a = agents(h).get(r.id)!;
    a.drop();
    a.body.pos.set(w.x + 0.05, w.y, w.z);
    a.body.fwd.set(-1, 0, 0);
    h.w.project(a.body.pos, 'cage', hit);
    const door = hit.pos.clone();
    expect(door.distanceTo(a.body.pos)).toBeGreaterThan(0.03);
    // To its far side: straight on would be through the wheel.
    const way = h.w.path(a.body.pos, new Vector3(w.x + 0.03, w.y, w.z - 0.13), 'cage', { climb: false, jump: 0.2, radius: 0.03 })!;
    a.mover.follow(way);
    a.mover.pace = 0.2;
    let deep = 0,
      near = 9;
    for (let i = 0; i < 600 && a.mover.busy; i++) {
      a.mover.step(1 / 60);
      deep = Math.max(deep, w.x + 0.05 - a.body.pos.x);
      near = Math.min(near, a.body.pos.distanceTo(door));
      if (near < 0.02) break;
    }
    expect(near).toBeLessThan(0.02);
    expect(deep).toBeLessThan(0.01);
  });
});

describe('sleep by day', () => {
  it('comes in short bouts: most of the day, but never all of them like stones for an hour', () => {
    const SLEEP = new Set(['sleepCurl', 'sleepPile', 'sleepFlat']);
    let n = 0,
      asleep = 0,
      longest = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const h = house(seed);
      at(h.s, 10);
      h.run(60, undefined, 10);
      let run = 0;
      h.run(
        720,
        () => {
          let all = true;
          for (const a of agents(h).values()) {
            n++;
            if (SLEEP.has(a.act.id)) asleep++;
            else all = false;
          }
          run = all ? run + 1 / 360 : 0;
          longest = Math.max(longest, run);
        },
        10,
      );
    }
    expect(asleep / n).toBeGreaterThan(0.65);
    expect(asleep / n).toBeLessThan(0.9);
    // (Minutes of theirs.)
    expect(longest).toBeLessThan(40);
  });
});

describe('what they say of you', () => {
  const heard = (h: House): string[] => {
    const all: string[] = [];
    h.bus.on('alert', a => all.push(a.text));
    return all;
  };
  it('sitting by the cage makes you known by sight, and no more', () => {
    const h = house(5);
    for (const r of Object.values(h.s.rats)) r.trust = 0.13;
    h.you.set(-1.7, 1.25, CAGE.z);
    h.run(900, undefined, 10);
    for (const r of Object.values(h.s.rats)) {
      expect(r.trust).toBeLessThanOrEqual(SIGHT);
      expect(r.handled).toBe(0);
    }
  });
  it('the diary thanks you only for what has happened', () => {
    const h = house(2, () => {}),
      r = h.add('f', 90, { trust: 0.1 }),
      all = heard(h),
      tell = (trust: number, deeds: number): string => {
        all.length = 0;
        r.trust = trust;
        if (deeds) h.s.marks[deedsOf(r.id)] = deeds;
        diary(h.s, 12, h.bus);
        return all.filter(t => t.includes(r.name)).join();
      };
    h.s.time.bio += 5 * DAY;
    tell(0.1, 0);
    expect(tell(0.5, 0)).toBe('');
    expect(tell(0.5, DEED.smelt)).toMatch(/smell your hand/);
    expect(tell(0.5, DEED.smelt)).toBe('');
    expect(tell(0.5, DEED.smelt | DEED.took)).toMatch(/good things come from/);
    expect(tell(0.5, DEED.smelt | DEED.took | DEED.beside)).toMatch(/beside your hand/);
  });
  it('a hand sniffed and a treat taken are noted as they happen', () => {
    const h = house(4, clear),
      r = h.add('f', 90, { trust: 0.5 });
    h.run(0.1);
    h.minds.stimulus({ kind: 'treat', ratId: r.id } as never);
    h.run(12);
    expect(h.s.marks[deedsOf(r.id)]! & DEED.took).toBeTruthy();
    expect(r.handled).toBeGreaterThan(0);
  });
  it('the first morning is told as it is', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const h = house(seed),
        all = heard(h),
        [a, b] = Object.values(h.s.rats);
      h.run((DAY + 7.8 * HOUR - h.s.time.bio) / 60, undefined, 60);
      h.run(60, undefined, 10);
      all.length = 0;
      delete h.s.marks['first-morning'];
      h.s.time.bio = Math.max(h.s.time.bio, DAY + 8 * HOUR);
      diary(h.s, 8, h.bus);
      const text = all.find(t => t.includes('all night'))!,
        bed = [a!, b!].filter(r => agents(h).get(r.id)!.goal === 'sleep' && h.s.marks[`bed:${r.id}`] !== undefined);
      expect(text).toBeTruthy();
      if (!bed.length) expect(text).toMatch(/both are up/);
      else if (bed.length === 1) expect(text).toMatch(new RegExp(`${bed[0]!.name} is asleep.* is up`));
      else expect(text).toMatch(/both are asleep|is asleep.* and /);
    }
  });
});

describe('the easy maze', () => {
  it('is found through in about a minute the first time, and in much less once it is known', () => {
    const first: number[] = [],
      late: number[] = [];
    for (let seed = 1; seed <= 9; seed++) {
      const h = house(seed, clear);
      Object.assign(h.s.economy.stock, { mazeWall: 60, mazeStart: 1, mazeGoal: 1 });
      const c = createCommands(
        () => h.s,
        h.bus,
        h.rng,
        () => 0,
      );
      at(h.s, 20);
      for (const g of LAYOUTS[0]!.gaps) setWall(h.s, c, g, true);
      h.w.sync(h.s);
      const r = h.add(seed % 2 ? 'f' : 'm', 120, { trust: 0.4 }),
        secs: number[] = [];
      h.run(1);
      h.bus.on('mazeDone', e => secs.push(e.seconds));
      while (secs.length < 8) {
        const was = secs.length;
        r.needs.sleep = 0.2;
        r.needs.hunger = 0.5;
        h.minds.startMaze(r.id, h.s);
        for (let t = 0; t < 400 && secs.length === was; t++) h.run(1);
        h.run(4);
      }
      first.push(secs[0]!);
      late.push((secs[6]! + secs[7]!) / 2);
    }
    const mid = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1]!;
    expect(mid(first)).toBeLessThan(65);
    expect(first[first.length - 1]!).toBeLessThan(110);
    expect(mid(late)).toBeLessThan(mid(first) * 0.6);
  });
});
