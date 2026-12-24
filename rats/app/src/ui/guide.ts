/**
 * First-time help: one short line at the moment it is useful, and never in the way. What has been done is never explained again; the few
 * things a beginner cannot do without are said a second and a third time, a good while apart.
 */
import { DAY, type GameState, type Minds, type Player } from '../core/types';

/** What a step can look at. */
interface Now {
  s: GameState;
  p: Player;
  minds: Minds;
  /** seconds of play so far, and since the present way of looking began */ awake: number;
  here: number;
  /** seconds a treat has been held out in vain, and how many there were then */ held: number;
  treats: number;
}
interface Step {
  id: string;
  when(n: Now): boolean;
  /** The player has done it: no longer worth saying, now or ever. */
  done?(n: Now): boolean;
  /** The way in: said again soon, and then it stays until it is done or waved away. */ stay?: boolean;
  /** Speaks of the buttons on screen: they stay in sight meanwhile. */ points?: boolean;
  /** The moment for it has passed. */
  over?(n: Now): boolean;
  text(touch: boolean, s: GameState): string;
}
const people = (s: GameState) => {
  for (const _ in s.rats) return true;
  return false;
};

/** The two who live here, by name; more than that are simply everybody. After a day or two in the new home there is no more to say of that. */
const residents = (s: GameState): string => {
  if (s.time.bio > 2 * DAY) return '';
  const names = Object.values(s.rats).map(r => r.name);
  if (names.length > 2) return 'Your rats are settling in. ';
  return names.length === 2 ? `${names[0]} and ${names[1]} are settling in. ` : `${names[0]} is settling in. `;
};

/** Out of sight, in a box or a tunnel, every one of them. */
function hidden({ s, minds }: Now): boolean {
  let any = false;
  for (const rt of minds.runtimes.values()) {
    if (rt.rat.where !== 'cage') return false;
    const { x, y, z } = rt.body.pos;
    if (!s.items.some(i => (i.kind === 'nestBox' || i.kind === 'tunnel') && Math.hypot(i.x - x, i.z - z) < 0.15 && y < i.y + 0.13))
      return false;
    any = true;
  }
  return any;
}
const watching = ({ s, p }: Now): boolean => p.mode === 'lean' && people(s),
  gone = ({ p }: Now): boolean => p.mode !== 'lean';

const STEPS: readonly Step[] = [
  {
    id: 'cage',
    stay: true,
    when: ({ s, p }) => p.mode === 'walk' && people(s),
    done: ({ p }) => p.mode === 'lean',
    text: (t, s) => `${residents(s)}${t ? 'Tap' : 'Click'} the cage to lean in and watch.`,
  },
  {
    id: 'laptop',
    stay: true,
    when: ({ s, p }) => p.mode === 'walk' && !people(s),
    done: ({ s, p }) => p.mode === 'laptop' && !people(s),
    text: t => `The cage is empty. ${t ? 'Tap' : 'Click'} the laptop on the desk to find your first rats.`,
  },
  {
    // Stepping back from the cage for the first time one finds oneself on one's feet. The first look or step of one's own settles it.
    id: 'look',
    when: ({ s, p, here }) => p.mode === 'walk' && !!s.seen['cage'] && here > 1.2,
    over: ({ p }) => p.mode !== 'walk',
    text: (t, s) =>
      t
        ? `Drag anywhere to look around. Your ${s.settings.leftHanded ? 'right' : 'left'} thumb walks.`
        : 'Press and drag to look round, and walk with W, A, S and D. Esc gives the mouse back.',
  },
  {
    id: 'sit',
    when: ({ p }) => p.mode === 'sit',
    over: ({ p }) => p.mode !== 'sit',
    text: t => `Make yourself comfortable. ${t ? 'Pinch' : 'Scroll'} to look closer.`,
  },
  {
    id: 'still',
    // Later on they go in and out as they please, and nobody needs an explanation.
    when: n => watching(n) && n.here > 3 && n.awake < 90 && n.p.tool === 'hand' && hidden(n),
    over: n => gone(n) || !hidden(n),
    text: () => 'Keep still for a moment. New rats hide at first, and come out again when it is quiet.',
  },
  {
    id: 'near',
    when: n => watching(n) && n.awake > 28,
    over: gone,
    text: t => `${t ? 'Pinch' : 'Scroll'} to go right up to the wire, and drag to look round it.`,
  },
  {
    id: 'select',
    when: n => watching(n) && n.awake > 45 && n.p.selected === null,
    done: ({ p }) => p.selected !== null,
    over: gone,
    text: t => `${t ? 'Tap' : 'Click'} a rat to read what it is up to and how it feels.`,
  },
  {
    id: 'offer',
    points: true,
    when: n => watching(n) && n.awake > 62,
    done: ({ p }) => p.tool === 'treat',
    over: gone,
    text: (t, s) =>
      `To make friends, ${s.housing.doorOpen ? '' : 'open the door, '}${
        t ? 'tap the hand in the corner and take a treat. Tap where to hold it out,' : 'take a treat with key 2, hold it out,'
      } and let them come to you.`,
  },
  {
    // Holding out a treat and nobody coming: that is how it goes with rats who do not know the hand yet.
    id: 'shy',
    points: true,
    when: ({ s, held }) => held > 14 && s.housing.doorOpen,
    over: ({ held }) => !held,
    text: t =>
      `A strange hand is a worry at first. Hold it quite still near them, or ${t ? '' : 'press E to '}leave the treat there and watch them find it.`,
  },
  {
    id: 'clicker',
    points: true,
    when: ({ p }) => p.tool === 'clicker' && p.mode === 'lean',
    done: ({ minds }) => {
      for (const id of minds.runtimes.keys()) if ((minds.lesson?.(id)?.click ?? 0) > 0.12) return true;
      return false;
    },
    over: gone,
    text: t =>
      t
        ? 'A click has to come to mean a treat. Take the treat in your hand, and tap Click just as a rat reaches for it. Ten times or so.'
        : 'A click has to come to mean a treat. Take the treat (key 2), and press Q to click just as a rat reaches for it. Ten times or so.',
  },
  {
    id: 'walls',
    when: ({ s, p }) => p.mode === 'maze' && !s.items.some(i => i.kind === 'mazeWall'),
    done: ({ s, p }) => p.mode === 'maze' && s.items.some(i => i.kind === 'mazeWall'),
    over: ({ p, minds }) => p.mode !== 'maze' || minds.mazeRat !== null,
    text: t => `Draw from peg to peg to raise walls. ${t ? 'Tap' : 'Click'} a wall to take it down again.`,
  },
  {
    id: 'desk',
    points: true,
    when: ({ s, p, awake }) => awake > 110 && people(s) && (p.mode === 'walk' || p.mode === 'lean'),
    done: ({ s, p }) => p.mode === 'laptop' && people(s),
    text: t =>
      `The laptop has food, toys, the vet, and a page for each of your rats. ${t ? 'Tap' : 'Click'} it on the desk, or its button up here.`,
  },
  {
    id: 'time',
    points: true,
    when: ({ s, p, awake }) => awake > 150 && people(s) && p.mode !== 'laptop',
    done: ({ s }) => s.time.speed > 10,
    text: t => `Time can pass faster, or stand still. The pace is beside the clock${t ? '' : ', and P pauses'}.`,
  },
];
/** How often the things a beginner needs are said, and how long apart, in seconds. */
const TIMES = 3,
  AGAIN = 75,
  SOON = 24;

export interface Guide {
  readonly text: string | null;
  /** The line speaks of buttons that must not fade now. */ readonly pointing: boolean;
  /** seconds; true when the shown line changed */
  update(dt: number, s: GameState, p: Player, minds: Minds, touch: boolean, busy: boolean): boolean;
  close(): void;
}

export function createGuide(): Guide {
  let step: Step | null = null,
    text: string | null = null,
    left = 0,
    rest = 1.4,
    closed = false,
    fingers = false,
    mode = '';
  const now = { awake: 0, here: 0, held: 0, treats: 0 } as Now,
    /** Where one stood and looked when one began to walk. */ stood = { x: 0, z: 0, yaw: 0 };
  /** Said but not yet done: how often, and when it may be said again. */
  const said = new Map<string, { times: number; next: number }>();
  const show = (k: Step, s: GameState, touch: boolean): true => {
    const n = said.get(k.id) ?? { times: 0, next: 0 };
    n.times++;
    n.next = now.awake + (k.stay ? SOON : AGAIN);
    said.set(k.id, n);
    if (!k.done || n.times >= TIMES) s.seen[k.id] = true;
    step = k;
    fingers = touch;
    text = k.text(touch, s);
    left = 5 + text.length * 0.07;
    return true;
  };
  const hide = (s: GameState): true => {
    // Waved away means heard.
    if (closed && step) s.seen[step.id] = true;
    step = null;
    text = null;
    rest = closed ? 14 : 7;
    closed = false;
    return true;
  };
  /** Whoever has once walked or looked about needs no telling how. */
  const walked = (dt: number, s: GameState, p: Player): void => {
    now.here += dt;
    const { pos, yaw } = s.player;
    if (p.mode !== mode || now.here < 0.6) {
      if (p.mode !== mode) now.here = 0;
      mode = p.mode;
      stood.x = pos[0];
      stood.z = pos[2];
      stood.yaw = yaw;
    } else if (mode === 'walk' && (Math.hypot(pos[0] - stood.x, pos[2] - stood.z) > 0.25 || Math.abs(yaw - stood.yaw) > 0.25))
      s.seen['look'] = true;
  };
  return {
    get text() {
      return text;
    },
    get pointing() {
      return !!step?.points;
    },
    close() {
      closed = true;
    },
    update(dt, s, p, minds, touch, busy) {
      now.s = s;
      now.p = p;
      now.minds = minds;
      if (!busy) now.awake += dt;
      const treats = s.economy.stock.treat ?? 0;
      if (treats < now.treats && now.held) s.seen['shy'] = true;
      now.held = p.tool === 'treat' && p.mode === 'lean' && treats === now.treats ? now.held + dt : 0;
      now.treats = treats;
      if (!s.seen['look']) walked(dt, s, p);
      else if (p.mode !== mode) {
        mode = p.mode;
        now.here = 0;
      } else now.here += dt;
      for (const k of STEPS) if (!s.seen[k.id] && k.done?.(now)) s.seen[k.id] = true;
      if (step) {
        if (!step.stay || said.get(step.id)!.times < 2) left -= dt;
        const learned = step.id === 'look' && s.seen['look'] && left < 5;
        if (closed || left <= 0 || busy || learned || !s.settings.hints || step.done?.(now) || step.over?.(now)) return hide(s);
        if (touch === fingers) return false;
        // From the mouse to a finger or back: the same advice, in the right words.
        fingers = touch;
        text = step.text(touch, s);
        return true;
      }
      rest -= dt;
      if (rest > 0 || busy || !s.settings.hints) return false;
      for (const k of STEPS) if (!s.seen[k.id] && now.awake >= (said.get(k.id)?.next ?? 0) && k.when(now)) return show(k, s, touch);
      rest = 1;
      return false;
    },
  };
}
