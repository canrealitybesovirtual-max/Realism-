import { SAVE_VERSION, type GameState } from '../core/types';
import { SaveError } from './codec';
import { repair } from './repair';

export type Raw = Record<string, unknown>;
/** Turns a save of version `from` into version `from + 1`. May change `s` in place and return it. */
export interface Step {
  from: number;
  about: string;
  up(s: Raw): Raw;
}

/** Every change to the shape of GameState adds one step here and raises SAVE_VERSION. Version 1 is the first released format. */
export const STEPS: readonly Step[] = [{ from: 1, about: 'the cage table stands 45 cm further along the wall', up: cageMoved }];

/** What is in the cage goes with it, and so does what the rats remember of it and whoever stood before it. */
function cageMoved(s: Raw): Raw {
  const BY = -0.45,
    each = (v: unknown): Raw[] =>
      typeof v === 'object' && v ? (Object.values(v) as unknown[]).filter((x): x is Raw => typeof x === 'object' && x !== null) : [],
    along = (o: Raw | unknown[], k: string | number): void => {
      const q = o as Record<string | number, unknown>;
      if (typeof q[k] === 'number') q[k] += BY;
    };
  for (const i of each(s.items)) if (i.zone === 'cage') along(i, 'z');
  for (const r of each(s.rats)) {
    if (r.where === 'cage' && Array.isArray(r.pos)) along(r.pos, 2);
    for (const p of each(r.places)) if (p.zone === 'cage') along(p, 'z');
  }
  const at = each([s.player])[0]?.pos;
  if (Array.isArray(at) && Math.hypot(at[0] + 2.54, at[2] - 0.45) < 1.3) along(at, 2);
  return s;
}

export interface Opened {
  state: GameState;
  /** What had to be mended, for the log and tests. */ mended: string[];
  from: number;
}

/** Bring any save up to date: find its version, run the steps in order, then check every field and mend what is damaged. */
export function migrate(input: unknown, steps: readonly Step[] = STEPS, target = SAVE_VERSION): Opened {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new SaveError('This save is empty or unreadable.');
  let s = structuredClone(input) as Raw;
  const from = s.version === undefined ? 0 : s.version;
  if (typeof from !== 'number' || !Number.isInteger(from) || from < 0)
    throw new SaveError('This save does not say which version it is, so it cannot be opened.');
  if (from > target)
    throw new SaveError('This save was made by a newer version of the game. Reload the page to get the latest version, then try again.');
  for (let v = from; v < target; v++) {
    const step = steps.find(x => x.from === v);
    if (!step) throw new SaveError(`This save is from an early test version (${from}) that can no longer be opened.`);
    s = step.up(s);
    s.version = v + 1;
  }
  const { state, mended } = repair(s);
  return { state, mended, from };
}
