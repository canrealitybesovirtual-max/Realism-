/** News of the rats that moved on: a letter after the first weeks, another months later. A poor home is only heard of by chance. */
import { DAY, type Bus, type GameState, type Rat, type Rng } from '../core/types';
import { say } from './alerts';
import { addReputation, pay } from './economy';
import { words } from './health';

/** `marks` keep the day each letter is due. */
const FIRST = 'letter:',
  LATER = 'letter2:',
  WORD = 'heard:';

/** Call when a rat has left for its new home. */
export function expectNews(s: GameState, id: string, good: boolean, rng: Rng): void {
  const now = s.time.bio;
  if (good) {
    s.marks[FIRST + id] = now + rng.int(9, 16) * DAY;
    s.marks[LATER + id] = now + rng.int(90, 150) * DAY;
  } else s.marks[WORD + id] = now + rng.int(20, 40) * DAY;
}

type Line = (n: string, w: ReturnType<typeof words>) => string;
const SETTLED: readonly Line[] = [
  (n, w) => `A letter about ${n}: ${w.they} has claimed the top hammock and lets the others in one at a time.`,
  (n, w) => `${n} has been in the new home for a while now, and already knows the sound of the fridge. They write that ${w.they} comes running.`,
  (n, w) => `A card with a paw print on it. “${n} walked over the ink pad by ${w.them}self,” it says. “We thought you should have it.”`,
  (n, w) => `They write that ${n} hid for two days, and has slept in a jumper sleeve ever since ${w.they} came out.`,
  (n) => `A photo of ${n} in a heap of rats, only the ears showing. “Which one is yours?” it says on the back.`,
  (n, w) => `News of ${n}: ${w.they} has made friends with the oldest rat in the house and brings ${w.their} food to share.`,
  (n, w) => `They write that ${n} is a thief. One sock, two walnuts and a train ticket so far, and nobody is cross with ${w.them}.`,
  (n) => `A long letter about ${n}, with three pages on what is eaten first out of the bowl. The peas, always.`,
];
const YEARS: readonly Line[] = [
  (n, w) => `They still write about ${n}. ${w.They} has grown broad and calm, and naps on the desk while they work.`,
  (n, w) => `A letter out of the blue: ${n} is well, rules the cage kindly, and has ${w.their} own chair on Sundays.`,
  (n) => `A drawing of ${n}, by the youngest in the family. The tail goes round the page twice.`,
  (n, w) => `They wanted you to know that ${n} got them through a hard winter. ${w.They} sat on a shoulder for most of it.`,
];
const HEARD: readonly Line[] = [
  (n, w) => `You heard by chance that ${n} was offered for sale again last week. Ruth at the rescue has gone to fetch ${w.them}.`,
  (n, w) => `Somebody found ${n} in a box by the bins and brought ${w.them} to the rescue. ${w.They} will be all right there. The keeper's name came up, and so did yours.`,
];

/** Once a day: whatever is due comes with the post. */
export function post(s: GameState, rng: Rng, bus: Bus): void {
  const now = s.time.bio;
  for (const key in s.marks) {
    const kind = key.slice(0, key.indexOf(':') + 1);
    if ((kind !== FIRST && kind !== LATER && kind !== WORD) || s.marks[key]! > now) continue;
    delete s.marks[key];
    const who = s.gone[key.slice(kind.length)];
    if (!who) continue;
    const w = words(who as Pick<Rat, 'sex'>);
    if (kind === WORD) {
      addReputation(s, -0.06);
      say(bus, 'social', rng.pick(HEARD)(who.name, w));
    } else if (kind === FIRST) {
      const gift = rng.int(4, 8);
      pay(s, bus, 'rehome', `Thank-you from ${who.name}'s new home`, gift);
      addReputation(s, 0.01);
      say(bus, 'money', `${rng.pick(SETTLED)(who.name, w)} There were $${gift} in the envelope, for treats.`);
    } else say(bus, 'info', rng.pick(YEARS)(who.name, w));
    // One letter a day is plenty; the rest of the pile waits until tomorrow.
    return;
  }
}
