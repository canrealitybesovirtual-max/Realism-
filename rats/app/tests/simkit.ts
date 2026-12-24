import { makeBus } from '../src/core/bus';
import { makeRng } from '../src/core/rng';
import { newGame } from '../src/core/state';
import { DAY, type Alert, type Bus, type Commands, type GameState, type Genotype, type Rat, type Rng, type Sex } from '../src/core/types';
import { createCommands } from '../src/sim/commands';
import { founderGenome } from '../src/sim/genetics';
import { createRat, newId } from '../src/sim/rats';

export interface Kit {
  s: GameState;
  bus: Bus;
  rng: Rng;
  cmd: Commands;
  heard: Omit<Alert, 'id' | 'read' | 'bio'>[];
  add(sex: Sex, days: number, o?: { fix?: Partial<Genotype>; trust?: number; name?: string }): Rat;
}
/** A game with its recorder installed and every alert it raised. */
export function kit(seed = 1): Kit {
  const s = newGame(seed),
    bus = makeBus(),
    rng = makeRng(seed + 100),
    cmd = createCommands(
      () => s,
      bus,
      rng,
      () => 0,
    ),
    heard: Kit['heard'] = [];
  bus.on('alert', a => heard.push(a));
  return {
    s,
    bus,
    rng,
    cmd,
    heard,
    add(sex, days, o = {}) {
      const id = newId(s, 'r');
      return (s.rats[id] = createRat(
        {
          id,
          name: o.name ?? id,
          sex,
          genome: founderGenome(rng, o.fix),
          born: s.time.bio - days * DAY,
          source: 'breeder',
          trust: o.trust ?? 0.5,
          health: 1,
        },
        s.time.bio,
        rng,
      ));
    },
  };
}
/** Every number in the save must be a real number. */
export function badNumbers(x: unknown, path = ''): string[] {
  if (typeof x === 'number') return Number.isFinite(x) ? [] : [path];
  if (x && typeof x === 'object') return Object.entries(x).flatMap(([k, v]) => badNumbers(v, `${path}.${k}`));
  return x === undefined ? [path] : [];
}
