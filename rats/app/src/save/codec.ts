import { hash32 } from '../core/rng';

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
