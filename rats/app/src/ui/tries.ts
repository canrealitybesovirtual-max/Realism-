/**
 * How far a rat went at its last tries of each cue. That is what shaping goes by: as long as only whole tricks counted, a rat that
 * comes along nicely would look stuck for an evening or two. Kept for this sitting only; the learning itself is in the rat.
 */
import type { Attempt, RatId, TrickId } from '../core/types';
import { FULL } from '../mind/learning';

export interface Try {
  /** 0..1 of the whole trick; 0 when it did something else. */
  reach: number;
  /** At least as far as it usually goes: the one to click. */
  worth: boolean;
}
/** Tries shown, and how many of the right ones say what is usual. */
export const SHOWN = 8;
const LATELY = 3,
  /** Less than an eye can tell. */ EVEN = 0.02;

/**
 * Click whatever goes as far as the middle one of the last three, and always the whole trick. Clicking every small step keeps the steps
 * small, and waiting for more than it has ever done gets nothing clicked at all (tests/lesson.test.ts plays out all three).
 */
export function worth(reach: number, before: readonly Try[]): boolean {
  if (!reach) return false;
  const lately = before
    .filter(t => t.reach)
    .slice(-LATELY)
    .map(t => t.reach)
    .sort((a, b) => a - b);
  return reach >= Math.min(FULL, lately.length < LATELY ? 0 : lately[1]! - EVEN);
}

export class Tries {
  private readonly all = new Map<string, Try[]>();
  note(id: RatId, a: Pick<Attempt, 'trick' | 'asked' | 'reach'>): void {
    const key = `${id} ${a.trick}`,
      list = this.all.get(key) ?? [],
      reach = a.asked ? a.reach : 0;
    this.all.set(key, [...list, { reach, worth: worth(reach, list) }].slice(-SHOWN));
  }
  of(id: RatId, trick: TrickId): readonly Try[] {
    return this.all.get(`${id} ${trick}`) ?? NONE;
  }
  clear(): void {
    this.all.clear();
  }
}
const NONE: readonly Try[] = [];
