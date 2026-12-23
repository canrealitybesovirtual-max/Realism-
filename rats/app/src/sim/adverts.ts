/** What sellers write about their rats: honest about character, and never the same sentence twice on one page. */
import type { GameState, Personality, Rat, Rng, Sex } from '../core/types';

export const SHE = { f: ['she', 'her', 'her'], m: ['he', 'him', 'his'] } as const;
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
/** Chooses one wording out of several. */
type Choose = (lines: readonly string[]) => string;

type Said = (her: string, their: string, self: string) => readonly string[];
/** After "She" or "He": what a high and a low score look like at home. */
const CHARACTER: Record<keyof Personality, { high: Said; low: Said }> = {
  bold: {
    high: () => [
      'is first out of the nest box when anything happens',
      'walks up to the vacuum cleaner to ask what it wants',
      'has yet to meet something worth running from',
      'comes out to inspect every visitor, shoes first',
      'climbs to the highest place in a room within a minute',
    ],
    low: (_her, their) => [
      `is shy at first and needs ${their} own time`,
      'watches from the tunnel for a while before coming out',
      `lets the others go first and follows on ${their} own feet`,
      'would like a quiet home where nobody grabs',
      'still jumps when a door bangs, and settles sooner each time',
    ],
  },
  curious: {
    high: (her) => [
      `is into everything, so check pockets before you put ${her} back`,
      'has opened two kinds of latch and is thinking about a third',
      'reads the post, mostly with the teeth',
      'cannot pass a paper bag without going in',
      'follows the hoover flex round the whole flat',
    ],
    low: () => [
      'likes things to be where they have always been',
      'keeps to the same path round the room every evening',
      'looks at a new toy for three days before touching it',
      'is happiest with an old tunnel and a known corner',
      'thinks one good blanket beats ten new ones',
    ],
  },
  social: {
    high: (_her, their) => [
      'is always somewhere in the middle of the sleeping pile',
      'washes everyone within reach, people too',
      `shouts for ${their} friends when they go out of sight`,
      'has never been seen asleep alone',
      'makes friends through the bars in an afternoon',
    ],
    low: (_her, their, self) => [
      `gets on with others but likes a corner to ${self}`,
      'is polite to other rats and closer to one than to all',
      `chooses ${their} friends slowly and keeps them`,
      `takes ${their} dinner to the far end and eats in peace`,
      'would rather have one good friend than five',
    ],
  },
  food: {
    high: () => [
      'will do almost anything for a sunflower heart',
      'knows the sound of the pasta jar from two rooms away',
      'learned to come when called for half a pea',
      'takes a treat, hides it and comes back looking hungry',
      'has opinions about breakfast and shares them',
    ],
    low: () => [
      'is a picky eater, so play works better than treats',
      'leaves half a treat for later and forgets where',
      'would rather have a game than a nut',
      'eats like a bird, though the scales are happy',
      'sniffs at every new food and thinks it over',
    ],
  },
  calm: {
    high: (_her, their) => [
      'sits calmly in the hand',
      'melts into a lap and stays for the whole film',
      `does everything at ${their} own unhurried pace`,
      'was not in the least put out by the drive here',
      'closes both eyes when the ears are rubbed',
    ],
    low: () => [
      'is quick and busy, better at play than at sitting still',
      'is a blur for the first ten minutes out of the cage',
      'needs room to run, and then some more',
      'cannot decide between your left shoulder and your right',
      'sleeps like a stone, because the rest of the day is spent at a gallop',
    ],
  },
};

/** Honest words about character, from the numbers the rat really has. */
export function characterOf(p: Personality, sex: Sex, pick: Choose = (l) => l[0]!): string {
  const [she, her, their] = SHE[sex];
  const self = sex === 'f' ? 'herself' : 'himself';
  const out: string[] = [];
  const by = (Object.keys(p) as (keyof Personality)[]).sort((a, b) => Math.abs(p[b] - 0.5) - Math.abs(p[a] - 0.5));
  for (const k of by) {
    if (Math.abs(p[k] - 0.5) < 0.09 || out.length === 2) break;
    out.push(pick(CHARACTER[k][p[k] > 0.5 ? 'high' : 'low'](her, their, self)));
  }
  if (!out.length) return `${cap(she)} is an easy, even-tempered rat.`;
  return out.map((t, i) => `${cap(she)}${i ? ' also' : ''} ${t}.`).join(' ');
}

/** One thing that is only so of this rat. */
export const DETAILS: readonly ((n: string, she: string, their: string) => string)[] = [
  (n) => `${n} sleeps with one foot out of the hammock.`,
  (_n, _she, their) => `Cold porridge is ${their} idea of a feast.`,
  (n) => `${n} collects bottle tops and lines them up.`,
  (_n, she) => `On Sundays ${she} gets scrambled egg, and knows which day it is.`,
  (_n, she) => `A certain blue sock belongs to ${she === 'she' ? 'her' : 'him'} and travels along.`,
  (n) => `${n} falls asleep to the shipping forecast.`,
  (_n, she) => `Peas in a bowl of water keep ${she === 'she' ? 'her' : 'him'} busy for half an hour.`,
  (n) => `${n} has a kink at the tip of the tail, from before anyone here knew it.`,
  (_n, she) => `Every evening at nine ${she} asks to be let out.`,
  (n) => `${n} carries tissues to bed one at a time until there are none left.`,
  (_n, _she, their) => `The wheel is ${their} favourite, the squeakier the better.`,
  (n) => `${n} once slept through a thunderstorm in a coat pocket.`,
  (_n, she) => `When ${she} yawns you can see all of it.`,
  (n) => `${n} is ticklish behind the ears.`,
  (_n, she) => `Banana makes ${she === 'she' ? 'her' : 'him'} close both eyes.`,
  (n) => `${n} steers by the smell of toast.`,
  (_n, _she, their) => `Rain on the window sends ${their} whiskers going.`,
  (n) => `${n} will trade a stolen pen for a walnut.`,
  (_n, she) => `Nobody has found out yet how ${she} gets on top of the wardrobe.`,
  (n) => `${n} drinks with a great deal of noise.`,
  (_n, she) => `A cardboard box with one hole is all ${she} asks for on a birthday.`,
  (n) => `${n} waits by the bars when the kettle goes on.`,
  (_n, _she, their) => `The nick in ${their} left ear is an old story and a proud one.`,
  (n) => `${n} buries cucumber and digs it up as something else.`,
  (_n, she) => `The top of the bookshelf is where ${she} thinks.`,
  (n) => `${n} answers to a whistle, some of the time.`,
  (_n, she) => `Given a jumper, ${she} goes in at the hem and out at the neck.`,
  (n) => `${n} is afraid of nothing but the hairdryer.`,
];

/** How a rat came to the rescue. */
export const STORIES: readonly ((n: string, age: string, r: { their: string; them: string }) => string)[] = [
  (n, a) => `${n}, ${a}, came in when a student moved abroad. Used to people and a radio.`,
  (n, a) => `${n} is ${a} old and was left in a box outside a pet shop. The vet was happy and the volunteers did the rest.`,
  (n, a) => `${n}, ${a}, comes from an accidental litter in a shared house.`,
  (n, a) => `${n} is ${a} old, from a home with forty rats and one kind but overwhelmed owner.`,
  (n, a, r) => `${n}, ${a}, lost ${r.their} owner and still looks up when a door opens.`,
  (n, a) => `${n} is ${a} old. A child in the family turned out to be allergic, and nobody wanted to say goodbye.`,
  (n, a, r) => `${n}, ${a}, was sold as food for a snake that would not eat. The snake\u2019s owner drove ${r.them} here himself.`,
  (n, a) => `${n} is ${a} old and was found in a park, tame as anything. Nobody came to ask.`,
  (n, a) => `${n}, ${a}, arrived with a landlord\u2019s letter and a very sad teenager.`,
  (n, a) => `${n} is ${a} old and retired from a university teaching lab, with a card signed by the whole class.`,
  (n, a) => `${n}, ${a}, came from a pet shop that closed its doors.`,
  (n, a) => `${n} is ${a} old. The cage was too small and the owner knew it, and did the right thing.`,
];
/** The other half of a pair: the story is told once, and this one belongs to it. */
export const TOGETHER: readonly ((n: string, mate: string, kin: string) => string)[] = [
  (n, mate, kin) => `${n} came in the same box as ${mate}, ${kin}, and goes wherever that one goes.`,
  (n, mate, kin) => `${n} is ${mate}\u2019s ${kin.split(' ')[1]}. Where one is, look underneath for the other.`,
  (n, mate, kin) => `${n} and ${mate}, ${kin}, have shared every nest since the first.`,
  (n, mate, kin) => `${n} belongs with ${mate}, ${kin}. They wash each other every evening, ears first.`,
];
export const HANDS = {
  wary: ['Still wary of hands: go slowly.', 'Needs a patient keeper and a quiet corner at first.', 'Has not had much reason to trust hands yet.'],
  fair: ['Takes food from fingers.', 'Lets a hand come close and thinks about it.', 'Comes to the door for a treat.'],
  tame: ['Climbs straight onto an arm.', 'Rides on shoulders and will tell you so.', 'Falls asleep on people.'],
} as const;
export const VET = {
  well: ['Vet checked and well.', 'The vet found nothing to do.', 'Clear lungs, says the vet.', 'In good health.'],
  dull: ['The vet found a slightly dull coat and nothing catching.', 'A little run down, says the vet: good food will do it.', 'Healthy, though the coat could shine more.'],
} as const;
export const RAISED = ['weaned and handled every day', 'used to children and a dog', 'raised in the living room', 'handled from the first week'] as const;

/** Notes with names, ages and she / he taken out, to compare wordings. */
const bare = (t: string, names: readonly string[]): string => {
  let out = t;
  for (const n of names) out = out.replaceAll(n, '#');
  return out
    .toLowerCase()
    .replace(/\b(herself|himself)\b/g, '#')
    .replace(/\b(her|him|his)\b/g, '#')
    .replace(/\b(she|he|sister|brother)\b/g, '#')
    .replace(/\b\d+ (weeks|months)\b/g, '#');
};

/** Chooses wordings that nobody on the page has used. */
export class Pen {
  private page: string;
  constructor(
    s: GameState,
    private readonly rng: Rng,
  ) {
    const all = s.economy.listings;
    const names = all.map((l) => l.rat.name);
    this.page = all.map((l) => bare(l.note, names)).join('\n');
  }
  /** One that is not on the page yet, else any. `about`: the rats it names, so that a name does not make it look new. */
  pick(lines: readonly string[], ...about: Rat[]): string {
    const names = about.map((r) => r.name);
    const fresh = lines.filter((l) => !this.page.includes(bare(l, names)));
    const line = this.rng.pick(fresh.length ? fresh : lines);
    this.page += `\n${bare(line, names)}`;
    return line;
  }
}
