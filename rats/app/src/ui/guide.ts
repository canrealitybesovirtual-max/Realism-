/** First-time help: one short line at the moment it is useful, once ever, and never in the way. */
import type { GameState, Player } from '../core/types';

interface Step {
  id: string;
  when(s: GameState, p: Player, awake: number): boolean;
  /** Leaves early once the player has done it. */
  done?(s: GameState, p: Player): boolean;
  text(touch: boolean, s: GameState): string;
}
const people = (s: GameState) => { for (const _ in s.rats) return true; return false; };

const STEPS: readonly Step[] = [
  { id: 'look', when: (_, p) => p.mode === 'walk', text: (t, s) => (t ? `Drag anywhere to look around. Your ${s.settings.leftHanded ? 'right' : 'left'} thumb walks.` : 'Click the room, then look with the mouse and walk with W, A, S and D.') },
  { id: 'laptop', when: (s, p) => p.mode === 'walk' && !people(s), done: (_, p) => p.mode === 'laptop', text: () => 'The cage is still empty. Sit down at the laptop on the desk to find your first rats.' },
  { id: 'cage', when: (s, p) => p.mode === 'walk' && people(s), done: (_, p) => p.mode === 'lean', text: () => 'Somebody has moved in. Walk up to the cage and lean in for a closer look.' },
  { id: 'still', when: (s, p) => p.mode === 'lean' && people(s), text: () => 'Keep still and watch for a while. New rats hide until they feel safe.' },
  { id: 'offer', when: (s, p, t) => p.mode === 'lean' && people(s) && t > 40, done: (_, p) => p.tool === 'treat', text: (t) => `Hold out an open hand, or a treat, and let them come to you.${t ? '' : ' Keys 1 to 4 change what you hold.'}` },
  { id: 'select', when: (s, p, t) => p.mode === 'lean' && people(s) && t > 75 && p.selected === null, done: (_, p) => p.selected !== null, text: (t) => `${t ? 'Tap' : 'Click'} a rat to read how it is feeling.` },
  { id: 'clicker', when: (_, p) => p.tool === 'clicker', text: () => 'Click the very moment they get it right, then give a treat straight away.' },
  { id: 'time', when: (s, p, t) => t > 150 && people(s) && p.mode !== 'laptop', done: (s) => s.time.speed > 1, text: () => 'Time can pass faster. The pace is beside the clock.' },
];

export interface Guide { readonly text: string | null; /** seconds; true when the shown line changed */ update(dt: number, s: GameState, p: Player, touch: boolean, busy: boolean): boolean; close(): void }

export function createGuide(): Guide {
  let now: Step | null = null, text: string | null = null, left = 0, rest = 2.5, awake = 0, closed = false;
  return {
    get text() { return text; },
    close() { closed = true; },
    update(dt, s, p, touch, busy) {
      if (!busy) awake += dt;
      if (now) {
        left -= dt;
        if (closed || left <= 0 || busy || !s.settings.hints || now.done?.(s, p)) { now = null; text = null; rest = closed ? 14 : 7; closed = false; return true; }
        return false;
      }
      rest -= dt;
      if (rest > 0 || busy || !s.settings.hints) return false;
      for (const k of STEPS) {
        if (s.seen[k.id] || !k.when(s, p, awake)) continue;
        s.seen[k.id] = true; now = k; text = k.text(touch, s); left = 5 + text.length * 0.085;
        return true;
      }
      rest = 1;
      return false;
    },
  };
}
