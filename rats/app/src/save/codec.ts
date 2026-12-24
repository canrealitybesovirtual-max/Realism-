import { hash32 } from '../core/rng';
import type { GameState } from '../core/types';

/** Sentences the player may see. */
export class SaveError extends Error {}

const FAR = 1e15; // stands in for Infinity, which JSON turns into null

/** Compact JSON: five decimals are a hundredth of a millimetre or a hundredth of a gram, far below anything the game can show. */
export function pack(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) => {
    if (typeof v !== 'number' || Number.isInteger(v)) return v;
    if (!Number.isFinite(v)) return Number.isNaN(v) ? null : Math.sign(v) * FAR;
    return Math.round(v * 1e5) / 1e5 || 0;
  });
}

/** Goodbyes and finished runs of the maze: after some years they are most of a save, and they never change again. */
const texts = new WeakMap<object, string>();
const once = (o: object): string => {
  let t = texts.get(o);
  if (!t) texts.set(o, (t = pack(o)));
  return t;
};
/** An object, where some of its fields are text already. (Joined into one piece: a text left in pieces is slow to read through for its checksum.) */
const fields = (o: object, known: Record<string, string>): string => {
  const all = Object.entries(o).filter(([, v]) => v !== undefined);
  return ['{', all.map(([k, v]) => `"${k}":${known[k] ?? pack(v)}`).join(), '}'].join('');
};
/** A whole game: the same text as `pack` makes, without going through all of its past every half minute. */
export const packGame = (s: GameState): string =>
  fields(s, {
    // (The picture may still be on its way.)
    memorials: `[${s.memorials.map(m => (m.photo ? once(m) : pack(m))).join()}]`,
    maze: fields(s.maze, { runs: `[${s.maze.runs.map(once).join()}]` }),
  });

/** Two independent 32-bit hashes: enough to catch any accidental damage. */
export function checksum(text: string): string {
  return hash32(text).toString(36) + '-' + hash32('rats' + text.length + text.slice(-4096) + text.slice(0, 4096)).toString(36);
}

const MAGIC = 'RATS-SAVE';
/** One header line, then the save itself, so the text can go through mail or a notes app and still be checked. */
export const seal = (json: string): string => `${MAGIC} 1 ${json.length} ${checksum(json)}\n${json}`;

export function unseal(text: string): string {
  const t = text.replace(/^\uFEFF/, '').trim(),
    nl = t.search(/[\r\n]/),
    head = (nl < 0 ? t : t.slice(0, nl)).split(' ');
  if (head[0] !== MAGIC) throw new SaveError('This is not a saved game from Small Hours.');
  const json = nl < 0 ? '' : t.slice(nl).trim(),
    length = Number(head[2]);
  if (head[1] !== '1')
    throw new SaveError('This save was written by a newer version of the game. Reload the page to get the latest version, then try again.');
  if (json.length < length) throw new SaveError('This save is cut off: the end is missing. Copy the whole text and try again.');
  if (json.length > length || checksum(json) !== head[3])
    throw new SaveError('This save has been changed or damaged on the way, so it cannot be opened safely.');
  return json;
}
