import { SAVE_VERSION, type GameState } from '../core/types';
import { SaveError } from './codec';
import { repair } from './repair';

export type Raw = Record<string, unknown>;
/** Turns a save of version `from` into version `from + 1`. May change `s` in place and return it. */
export interface Step { from: number; about: string; up(s: Raw): Raw; }

/** Every change to the shape of GameState adds one step here and raises SAVE_VERSION. Version 1 is the first released format. */
export const STEPS: readonly Step[] = [];

export interface Opened { state: GameState; /** What had to be mended, for the log and tests. */ mended: string[]; from: number; }

/** Bring any save up to date: find its version, run the steps in order, then check every field and mend what is damaged. */
export function migrate(input: unknown, steps: readonly Step[] = STEPS, target = SAVE_VERSION): Opened {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new SaveError('This save is empty or unreadable.');
  let s = structuredClone(input) as Raw;
  const from = s.version === undefined ? 0 : s.version;
  if (typeof from !== 'number' || !Number.isInteger(from) || from < 0) throw new SaveError('This save does not say which version it is, so it cannot be opened.');
  if (from > target) throw new SaveError('This save was made by a newer version of the game. Reload the page to get the latest version, then try again.');
  for (let v = from; v < target; v++) {
    const step = steps.find((x) => x.from === v);
    if (!step) throw new SaveError(`This save is from an early test version (${from}) that can no longer be opened.`);
    s = step.up(s);
    s.version = v + 1;
  }
  const { state, mended } = repair(s);
  return { state, mended, from };
}
