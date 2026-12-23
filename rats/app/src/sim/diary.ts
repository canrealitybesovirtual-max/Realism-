/** Small good news of a house with rats in it: the first days, a rat that dares a little more, a young one that is grown. Each is told once. */
import { DAY, HOUR, type Bus, type GameState, type Rat } from '../core/types';
import { firstTime, say, together } from './alerts';
import { words } from './health';
import { ageDays, ownWeight } from './lifecycle';

type One = (n: string, w: ReturnType<typeof words>) => string;
type Many = (names: string) => string;
/** The steps of trust, as the rats themselves take them (`mind/trust`), and what each looks like the first time, for one and for several. */
const STEPS: readonly { from: number; one: One; many: Many }[] = [
  {
    from: 0.17,
    one: (n, w) => `${n} stretched out of hiding to smell your hand. Every friendship with a rat starts with ${w.their} nose.`,
    many: (n) => `${n} stretched out of hiding to smell your hand. Every friendship with a rat starts with its nose.`,
  },
  {
    from: 0.3,
    one: (n, w) => `${n} has made up ${w.their} mind that your fingers are where the good things come from.`,
    many: (n) => `${n} have made up their minds that your fingers are where the good things come from.`,
  },
  {
    from: 0.44,
    one: (n) => `${n} stays beside your hand now instead of running off with the food.`,
    many: (n) => `${n} stay beside your hand now instead of running off with the food.`,
  },
  {
    from: 0.58,
    one: (n, w) => `${n} would climb into your hand by now. Hold it low and still, and let ${w.them} decide.`,
    many: (n) => `${n} would climb into your hand by now. Hold it low and still, and let them decide.`,
  },
  {
    from: 0.74,
    one: (n, w) => `${n} trusts you completely. ${w.They} is ready to ride on your shoulder.`,
    many: (n) => `${n} trust you completely. They are ready to ride on your shoulder.`,
  },
];
/** Pups have to leave the nest before they can be said to trust anybody. */
const OUT_AND_ABOUT = 30;
/** A rat counts as grown at five months. One that came here older was never seen growing. */
const GROWN = 150;

/** On the hour. */
export function diary(s: GameState, clock: number, bus: Bus): void {
  trust(s, bus);
  if (clock === 11) for (const id in s.rats) grown(s, s.rats[id]!, bus);
  firstDays(s, bus);
}

function trust(s: GameState, bus: Bus): void {
  let top = 0;
  let dared: Rat[] | null = null;
  for (const id in s.rats) {
    const r = s.rats[id]!;
    if (ageDays(r, s.time.bio) < OUT_AND_ABOUT) continue;
    let step = 0;
    while (step < STEPS.length && r.trust >= STEPS[step]!.from) step++;
    const key = `trust:${id}`;
    const was = s.marks[key];
    if (was !== undefined && step <= was) continue;
    s.marks[key] = step;
    // Where it stood when it came here is no news.
    if (was === undefined) continue;
    if (step === top) dared!.push(r);
    else if (step > top) {
      top = step;
      dared = [r];
    }
  }
  if (!dared) return;
  const { one, many } = STEPS[top - 1]!;
  if (dared.length === 1) say(bus, 'info', one(dared[0]!.name, words(dared[0]!)), dared[0]!.id);
  else say(bus, 'info', many(together(dared.map((r) => r.name))));
}

function grown(s: GameState, r: Rat, bus: Bus): void {
  const d = ageDays(r, s.time.bio);
  if (d < GROWN || d > GROWN + 2 || ageDays(r, r.acquired) > 100 || r.pregnancy || r.health < 0.6 || !firstTime(s, `grown:${r.id}`, true)) return;
  const g = Math.round(ownWeight(r, s.time.bio) * 1000);
  const { They, they } = words(r);
  const came = r.weights.find((x) => x.bio >= r.acquired - DAY)?.g;
  let then = '';
  if (r.source === 'bred') then = ` ${They} weighed about six grams the night ${they} was born here.`;
  else if (came && came < 0.8 * g) then = ` ${They} was ${Math.round(came)} g the day ${they} came.`;
  say(bus, 'info', `${r.name} is grown up: ${g} g on the kitchen scales.${then}`, r.id);
}

/** The first two sisters settle in. */
function firstDays(s: GameState, bus: Bus): void {
  const now = s.time.bio;
  if (now > 3 * DAY) return;
  const [a, b] = Object.values(s.rats);
  if (now >= 20 * HOUR && now < DAY && firstTime(s, 'first-evening', true)) {
    say(bus, 'info', 'Ruth from the rescue wrote: “How is the first evening? New rats often hide until late. Sit with them and keep still, they will come. I will look in on them in a few days.”');
  }
  if (a && b && now >= DAY + 8 * HOUR && now < 2 * DAY && firstTime(s, 'first-morning', true)) {
    say(bus, 'info', `${a.name} and ${b.name} had the cage to themselves all night. The paper is rearranged, there are pellets in the nest box, and both are asleep on top of them.`);
  }
}
