/**
 * First-time help: one short line at the moment it is useful, and never in the way. What has been done is never explained again; the few
 * things a beginner cannot do without are said a second and a third time, a good while apart.
 */
import { START } from '../core/state';
import type { GameState, Player } from '../core/types';

interface Step {
  id: string;
  when(s: GameState, p: Player, awake: number): boolean;
  /** The player has done it: no longer worth saying, now or ever. */
  done?(s: GameState, p: Player): boolean;
  /** The way in: said again soon, and then it stays until it is done or waved away. */ stay?: boolean;
  /** The moment for it has passed. */
  over?(p: Player): boolean;
  text(touch: boolean, s: GameState): string;
}
const people = (s: GameState) => {
  for (const _ in s.rats) return true;
  return false;
};

/** The two who live here, by name; more than that are simply everybody. */
const residents = (s: GameState): string => {
  const names = Object.values(s.rats).map(r => r.name);
  if (names.length > 2) return 'Your rats are settling in.';
  return names.length === 2 ? `${names[0]} and ${names[1]} are settling in.` : `${names[0]} is settling in.`;
};

const STEPS: readonly Step[] = [
  {
    id: 'cage',
    stay: true,
    when: (s, p) => p.mode === 'walk' && people(s),
    done: (_, p) => p.mode === 'lean',
    text: (t, s) => `${residents(s)} ${t ? 'Tap' : 'Click'} the cage to lean in and watch.`,
  },
  {
    id: 'laptop',
    stay: true,
    when: (s, p) => p.mode === 'walk' && !people(s),
    done: (s, p) => p.mode === 'laptop' && !people(s),
    text: t => `The cage is empty. ${t ? 'Tap' : 'Click'} the laptop on the desk to find your first rats.`,
  },
  {
    id: 'look',
    // Only for somebody who has not found out yet.
    when: (s, p) => p.mode === 'walk' && Math.hypot(s.player.pos[0] - START[0], s.player.pos[2] - START[2]) < 0.3,
    over: p => p.mode !== 'walk',
    text: (t, s) =>
      t
        ? `Drag anywhere to look around. Your ${s.settings.leftHanded ? 'right' : 'left'} thumb walks.`
        : 'Click the room to look round with the mouse, and walk with W, A, S and D. Esc gives the mouse back.',
  },
  {
    id: 'sit',
    when: (_, p) => p.mode === 'sit',
    over: p => p.mode !== 'sit',
    text: t => `Make yourself comfortable. ${t ? 'Pinch' : 'Scroll'} to look closer.`,
  },
  {
    id: 'still',
    when: (s, p) => p.mode === 'lean' && people(s),
    over: p => p.mode !== 'lean',
    text: () => 'Keep still for a moment. New rats hide at first, and come out again when it is quiet.',
  },
  {
    id: 'near',
    when: (s, p, t) => p.mode === 'lean' && people(s) && t > 28,
    over: p => p.mode !== 'lean',
    text: t => `${t ? 'Pinch' : 'Scroll'} to go right up to the wire, and drag to look round it.`,
  },
  {
    id: 'select',
    when: (s, p, t) => p.mode === 'lean' && people(s) && t > 45 && p.selected === null,
    done: (_, p) => p.selected !== null,
    over: p => p.mode !== 'lean',
    text: t => `${t ? 'Tap' : 'Click'} a rat to read what it is up to and how it feels.`,
  },
  {
    id: 'offer',
    when: (s, p, t) => p.mode === 'lean' && people(s) && t > 62,
    done: (_, p) => p.tool === 'treat',
    over: p => p.mode !== 'lean',
    text: t =>
      t
        ? 'To make friends, open the door, tap the hand in the corner and take a treat. Hold it out and let them come to you.'
        : 'To make friends, open the door and take a treat with key 2. Hold it out and let them come to you.',
  },
  {
    id: 'clicker',
    when: (_, p) => p.tool === 'clicker',
    text: () => 'First let them learn what a click means: click, then a treat straight away, ten times or so. After that, try a cue.',
  },
  {
    id: 'desk',
    when: (s, p, t) => t > 110 && people(s) && (p.mode === 'walk' || p.mode === 'lean'),
    done: (s, p) => p.mode === 'laptop' && people(s),
    text: () => 'The laptop on the desk has food, toys, the vet, and a page for each of your rats.',
  },
  {
    id: 'time',
    when: (s, p, t) => t > 150 && people(s) && p.mode !== 'laptop',
    done: s => s.time.speed > 10,
    text: t => `Time can pass faster, or stand still. The pace is beside the clock${t ? '' : ', and P pauses'}.`,
  },
];
/** How often the things a beginner needs are said, and how long apart, in seconds. */
const TIMES = 3,
  AGAIN = 75,
  SOON = 24;

export interface Guide {
  readonly text: string | null;
  /** seconds; true when the shown line changed */ update(dt: number, s: GameState, p: Player, touch: boolean, busy: boolean): boolean;
  close(): void;
}

export function createGuide(): Guide {
  let now: Step | null = null,
    text: string | null = null,
    left = 0,
    rest = 1.4,
    awake = 0,
    closed = false,
    fingers = false;
  /** Said but not yet done: how often, and when it may be said again. */
  const said = new Map<string, { times: number; next: number }>();
  const show = (k: Step, s: GameState, touch: boolean): true => {
    const n = said.get(k.id) ?? { times: 0, next: 0 };
    n.times++;
    n.next = awake + (k.stay ? SOON : AGAIN);
    said.set(k.id, n);
    if (!k.done || n.times >= TIMES) s.seen[k.id] = true;
    now = k;
    fingers = touch;
    text = k.text(touch, s);
    left = 5 + text.length * 0.085;
    return true;
  };
  const hide = (s: GameState): true => {
    // Waved away means heard.
    if (closed && now) s.seen[now.id] = true;
    now = null;
    text = null;
    rest = closed ? 14 : 7;
    closed = false;
    return true;
  };
  return {
    get text() {
      return text;
    },
    close() {
      closed = true;
    },
    update(dt, s, p, touch, busy) {
      if (!busy) awake += dt;
      for (const k of STEPS) if (!s.seen[k.id] && k.done?.(s, p)) s.seen[k.id] = true;
      if (now) {
        if (!now.stay || said.get(now.id)!.times < 2) left -= dt;
        if (closed || left <= 0 || busy || !s.settings.hints || now.done?.(s, p) || now.over?.(p)) return hide(s);
        if (touch === fingers) return false;
        // From the mouse to a finger or back: the same advice, in the right words.
        fingers = touch;
        text = now.text(touch, s);
        return true;
      }
      rest -= dt;
      if (rest > 0 || busy || !s.settings.hints) return false;
      for (const k of STEPS) if (!s.seen[k.id] && awake >= (said.get(k.id)?.next ?? 0) && k.when(s, p, awake)) return show(k, s, touch);
      rest = 1;
      return false;
    },
  };
}
