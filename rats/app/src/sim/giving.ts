/** What is left over at the end of a good month can go to the rescue, which is always saving for something. */
import type { Bus, GameState } from '../core/types';
import { say, turn } from './alerts';
import { addReputation, pay } from './economy';

export interface Cause {
  name: string;
  /** What it costs, and what it is for. */
  goal: number;
  about: string;
  /** Ruth's words when the money is together. */
  done: readonly string[];
}
export const CAUSES: readonly Cause[] = [
  {
    name: 'A quiet room',
    goal: 60,
    about: 'Newcomers sit next to the dogs at the moment. A door that shuts and a dim red lamp would give them a good first night.',
    done: [
      'Ruth from the rescue sent a photo of the quiet room: a red lamp, four cages, and nobody awake to look at the camera. ' +
        'Newcomers will be easier with people from now on.',
    ],
  },
  {
    name: 'A tall cage, second-hand',
    goal: 130,
    about: 'Somebody in the next town is selling theirs. Eight rats who came in together could stay together in it.',
    done: [
      'The tall cage stands at the rescue. Ruth tied a card with your name on it to the door, and one corner is gone already: they ate it.',
    ],
  },
  {
    name: 'The vet fund',
    goal: 100,
    about: 'For the ones who come in ill and belong to nobody yet. It is never full for long.',
    done: [
      'The vet fund is full. The first to go was an old boy with a bad tooth. “He bruxed at me all the way home,” Ruth wrote.',
      'The vet fund is full again, thanks to you. Two does had their lumps off on Tuesday and shared a hammock by Friday.',
      'The vet fund is full once more. Ruth keeps a list on the wall of everyone it has helped, and it has gone over onto a second sheet.',
    ],
  },
];
/** Sums one can give at a time. */
export const GIFTS = [5, 20, 50] as const;
/** Good name for a dollar given, and for each thing brought about. */
const NAME = 0.0004,
  THANKS = 0.02;
const GIVEN = 'given';

export const given = (s: GameState): number => s.marks[GIVEN] ?? 0;
/** What the rescue saves for now, what of it is there, and how many things have been paid for so far. The last one comes round again and again. */
export function saving(total: number): { cause: Cause; had: number; done: number } {
  let had = total,
    done = 0,
    cause = CAUSES[0]!;
  while (had >= cause.goal) {
    had -= cause.goal;
    cause = CAUSES[Math.min(++done, CAUSES.length - 1)]!;
  }
  return { cause, had, done };
}
/** With the quiet room, the newcomers of the rescue are a little less afraid of people when you meet them. */
export const settled = (s: GameState): number => (given(s) >= CAUSES[0]!.goal ? 0.06 : 0);

export function give(s: GameState, bus: Bus, dollars: number): string | null {
  const sum = Math.floor(dollars),
    { money } = s.economy;
  if (!(sum >= 1)) return 'Every little helps, but it has to be something.';
  if (money < sum) return `You have $${Math.floor(money)} to spare at most.`;
  const before = saving(given(s));
  s.marks[GIVEN] = given(s) + sum;
  pay(s, bus, 'gift', `For the rescue: ${before.cause.name.toLowerCase()}`, -sum);
  addReputation(s, sum * NAME);
  if (saving(given(s)).done > before.done) {
    addReputation(s, THANKS);
    say(bus, 'info', turn(Math.max(1, before.done - CAUSES.length + 2), before.cause.done));
  }
  return null;
}
