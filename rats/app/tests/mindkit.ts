import { Vector3 } from 'three';
import { makeBus } from '../src/core/bus';
import { makeRng } from '../src/core/rng';
import { newGame } from '../src/core/state';
import {
  DAY,
  HOUR,
  type Bus,
  type GameState,
  type Genotype,
  type Minds,
  type Rat,
  type RatRuntime,
  type Rng,
  type Sex,
  type SoundEvent,
  type World,
} from '../src/core/types';
import { createMinds } from '../src/mind/minds';
import { advance } from '../src/sim/care';
import { founderGenome } from '../src/sim/genetics';
import { morphOf } from '../src/sim/lifecycle';
import { bond, createRat, newId } from '../src/sim/rats';
import { CAGE } from '../src/world/kinds';
import { WorldModel } from '../src/world/model';
import { map } from './worldkit';

export const STEP = 1 / 60;
export interface House {
  s: GameState;
  bus: Bus;
  rng: Rng;
  w: World;
  minds: Minds;
  you: Vector3;
  heard: Record<string, number>;
  add(sex: Sex, days: number, o?: { trust?: number; fix?: Partial<Genotype>; bold?: number; calm?: number; weight?: number }): Rat;
  run(seconds: number, each?: (t: number) => void, speed?: number): void;
  rt(r: Rat): RatRuntime;
}
/** The real world model, sim and minds in a loop like the game's, without pictures. You stand by the far wall. */
export function house(seed = 1, change?: (s: GameState) => void): House {
  const s = newGame(seed),
    bus = makeBus(),
    rng = makeRng(seed * 7 + 1),
    heard: House['heard'] = {};
  bus.on('sound', (e: SoundEvent) => {
    heard[e.id] = (heard[e.id] ?? 0) + 1;
  });
  change?.(s);
  const model = new WorldModel(map, bus, makeRng(seed + 40));
  model.sync(s);
  const w = model as unknown as World,
    you = new Vector3(1.4, 1.6, -0.5),
    minds = createMinds({ world: w, bus, rng: makeRng(seed + 90), morphOf, playerPos: o => o.copy(you) });
  const care = makeRng(seed + 5);
  return {
    s,
    bus,
    rng,
    w,
    minds,
    you,
    heard,
    rt: r => minds.runtimes.get(r.id)!,
    add(sex, days, o = {}) {
      const id = newId(s, 'r'),
        r = createRat(
          {
            id,
            name: id,
            sex,
            genome: founderGenome(rng, o.fix),
            born: s.time.bio - days * DAY,
            source: 'breeder',
            trust: o.trust ?? 0.5,
            health: 1,
            pos: [CAGE.x + rng.range(-0.15, 0.2), CAGE.y + 0.03, CAGE.z + rng.range(-0.1, 0.3)],
          },
          s.time.bio,
          rng,
        );
      if (o.bold !== undefined) r.personality.bold = o.bold;
      if (o.calm !== undefined) r.personality.calm = o.calm;
      if (o.weight) r.weight = r.adultWeight = o.weight;
      s.rats[id] = r;
      return r;
    },
    run(seconds, each, speed = 1) {
      s.time.speed = speed as GameState['time']['speed'];
      const n = Math.round(seconds / STEP);
      for (let i = 0; i < n; i++) {
        advance(s, STEP * speed, care, bus, speed <= 60);
        w.update(STEP, s);
        minds.step(STEP, STEP * speed, s);
        each?.(i * STEP);
      }
    },
  };
}
export const clear = (s: GameState): void => {
  for (const id in s.rats) delete s.rats[id];
};
export const friends = (s: GameState, a: Rat, b: Rat, affinity = 0.8): void => bond(a, b, affinity, s.time.bio);
export const at = (s: GameState, hour: number): void => {
  s.time.bio = Math.floor(s.time.bio / DAY) * DAY + hour * HOUR;
};
