import { DAY, type GameState, type Genotype, type HomeRequest, type Listing, type Personality, type Rat, type Rng, type Sex, type TrickId } from '../core/types';
import { coatOf } from './coat';
import { cross, founderGenome, phenotype } from './genetics';
import { MONTH, WEEK } from './lifecycle';
import { freshName } from './names';
import { bond, createRat, newId } from './rats';

// ─────────────────────────────── who sells
interface Breeder { name: string; line: string; fix: Partial<Genotype>; coi: number; trust: number; price: number }
const BREEDERS: readonly Breeder[] = [
  { name: 'Hollyhock Rattery', line: 'has bred agoutis and blacks for steady nerves for eleven years', fix: { P: ['P', 'P'], C: ['C', 'C'], D: ['D', 'D'] }, coi: 0.02, trust: 0.42, price: 28 },
  { name: 'Marram Dumbos', line: 'keeps a small dumbo line in a spare bedroom', fix: { Du: ['du', 'du'] }, coi: 0.05, trust: 0.4, price: 30 },
  { name: 'Slate House Blues', line: 'works only with blues and blue agoutis', fix: { D: ['d', 'd'], P: ['P', 'P'], C: ['C', 'C'] }, coi: 0.07, trust: 0.34, price: 34 },
  { name: 'Tumblewool Rex', line: 'shows rex rats and keeps every retired doe', fix: { Re: ['Re', 're'] }, coi: 0.03, trust: 0.4, price: 32 },
  { name: 'Honeycomb Fawns', line: 'breeds silver fawns and champagnes', fix: { P: ['p', 'p'], C: ['C', 'C'] }, coi: 0.06, trust: 0.36, price: 30 },
  { name: 'Snowdrop Points', line: 'has Siamese and Himalayan lines', fix: { C: ['ch', 'ch'] }, coi: 0.05, trust: 0.35, price: 33 },
  { name: 'Fernlea Hooded', line: 'raises hooded rats underfoot in the kitchen', fix: { H: ['h', 'h'] }, coi: 0.02, trust: 0.45, price: 26 },
  { name: 'Willow End Pets', line: 'plans one litter a year from her own companions', fix: {}, coi: 0, trust: 0.48, price: 22 },
];
const RESCUES = ['Second Chance Small Animals', 'Riverside Rat Rescue', 'The Quiet Barn', 'Whisker Haven'] as const;

const SHE = { f: ['she', 'her', 'her'], m: ['he', 'him', 'his'] } as const;
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Honest words about character, from the numbers the rat really has. */
export function characterOf(p: Personality, sex: Sex): string {
  const [she, her, their] = SHE[sex], self = sex === 'f' ? 'herself' : 'himself', out: string[] = [];
  const by = (Object.keys(p) as (keyof Personality)[]).sort((a, b) => Math.abs(p[b] - 0.5) - Math.abs(p[a] - 0.5));
  for (const k of by) {
    if (Math.abs(p[k] - 0.5) < 0.09 || out.length === 2) break;
    const hi = p[k] > 0.5;
    out.push({
      bold: hi ? 'is first out of the nest box when anything happens' : `is shy at first and needs ${their} own time`,
      curious: hi ? `is into everything, so check pockets before you put ${her} back` : 'likes things to be where they have always been',
      social: hi ? 'is always somewhere in the middle of the sleeping pile' : `gets on with others but likes a corner to ${self}`,
      food: hi ? 'will do almost anything for a sunflower heart' : 'is a picky eater, so play works better than treats',
      calm: hi ? 'sits calmly in the hand' : 'is quick and busy, better at play than at sitting still',
    }[k]);
  }
  return out.length ? out.map((t, i) => `${i ? cap(she) + ' also' : cap(she)} ${t}.`).join(' ') : `${cap(she)} is an easy, even-tempered rat.`;
}

const weeks = (r: Rat, bio: number) => Math.round((bio - r.born) / WEEK);
const ageWords = (r: Rat, bio: number) => { const m = (bio - r.born) / MONTH; return m < 4 ? `${weeks(r, bio)} weeks` : `${Math.round(m)} months`; };

/** Sellers' own rats, kept only so family trees reach back a step. Dropped again when nothing here descends from them. */
function outsider(s: GameState, genome: Rat['genome'], sex: Sex, born: number, source: Rat['source'], rng: Rng): string {
  const id = newId(s, 'o');
  s.gone[id] = { id, name: freshName(s, sex, rng), sex, coat: coatOf(genome, sex, id), born, motherId: null, fatherId: null, source, left: s.time.bio, how: 'rehomed' };
  return id;
}
function forgetOutsiders(s: GameState): void {
  const used = new Set<string | null>();
  for (const id in s.rats) { used.add(s.rats[id]!.motherId); used.add(s.rats[id]!.fatherId); }
  for (const id in s.gone) { used.add(s.gone[id]!.motherId); used.add(s.gone[id]!.fatherId); }
  for (const l of s.economy.listings) { used.add(l.rat.motherId); used.add(l.rat.fatherId); }
  for (const id in s.gone) if (id[0] === 'o' && !used.has(id)) delete s.gone[id];
}

function fromBreeder(s: GameState, b: Breeder, sex: Sex, pair: boolean, rng: Rng): void {
  const bio = s.time.bio, born = bio - rng.int(43, 80) * DAY;
  const dam = founderGenome(rng, b.fix), sire = founderGenome(rng, b.fix);
  const damId = outsider(s, dam, 'f', born - rng.int(150, 300) * DAY, 'breeder', rng), sireId = outsider(s, sire, 'm', born - rng.int(170, 420) * DAY, 'breeder', rng);
  const made: Listing[] = [];
  for (let i = 0; i < (pair ? 2 : 1); i++) {
    const id = newId(s, 'r');
    const rat = createRat({ id, name: freshName(s, sex, rng, made.map((l) => l.rat.name)), sex, genome: cross(dam, sire, rng), born, source: 'breeder', motherId: damId, fatherId: sireId, coi: b.coi, trust: b.trust + rng.range(-0.08, 0.08) }, bio, rng);
    const rare = phenotype(rat.genome.loci).rex === 1 ? 3 : 0;
    made.push({ id: newId(s, 'l'), from: 'breeder', seller: b.name, rat, price: b.price + rare + rng.int(-2, 3), note: `${b.name} ${b.line}. ${rat.name} is ${ageWords(rat, bio)} old, weaned and handled every day. ${characterOf(rat.personality, sex)}`, bondedWith: null });
  }
  if (made.length === 2) join(made[0]!, made[1]!, bio, `Offered with ${sex === 'f' ? 'her sister' : 'his brother'}, never apart so far.`);
  s.economy.listings.push(...made);
}

/** How a rat came to the rescue. A bonded pair shares one story. */
const STORIES = [
  (r: Rat, a: string) => `${r.name}, ${a}, came in when a student moved abroad. Used to people and a radio.`,
  (r: Rat, a: string) => `${r.name} is ${a} old and was left in a box outside a pet shop. The vet was happy and the volunteers did the rest.`,
  (r: Rat, a: string) => `${r.name}, ${a}, comes from an accidental litter in a shared house.`,
  (r: Rat, a: string) => `${r.name} is ${a} old, from a home with forty rats and one kind but overwhelmed owner.`,
  (r: Rat, a: string) => `${r.name}, ${a}, lost ${SHE[r.sex][2]} owner and still looks up when a door opens.`,
  (r: Rat, a: string) => `${r.name} is ${a} old. A child in the family turned out to be allergic, and nobody wanted to say goodbye.`,
  (r: Rat, a: string) => `${r.name}, ${a}, was sold as food for a snake that would not eat. The snake\u2019s owner drove ${SHE[r.sex][1]} here himself.`,
  (r: Rat, a: string) => `${r.name} is ${a} old and was found in a park, tame as anything. Nobody came to ask.`,
  (r: Rat, a: string) => `${r.name}, ${a}, arrived with a landlord\u2019s letter and a very sad teenager.`,
  (r: Rat, a: string) => `${r.name} is ${a} old and retired from a university teaching lab, with a card signed by the whole class.`,
  (r: Rat, a: string) => `${r.name}, ${a}, came from a pet shop that closed its doors.`,
  (r: Rat, a: string) => `${r.name} is ${a} old. The cage was too small and the owner knew it, and did the right thing.`,
] as const;

function fromRescue(s: GameState, sex: Sex, pair: boolean, rng: Rng): void {
  const bio = s.time.bio, seller = rng.pick(RESCUES), old = rng.chance(0.25), born = bio - (old ? rng.range(15, 21) : rng.range(2, 12)) * MONTH;
  const dam = founderGenome(rng), sire = founderGenome(rng), damId = outsider(s, dam, 'f', born - rng.int(120, 300) * DAY, 'rescue', rng);
  const made: Listing[] = [], story = rng.pick(STORIES);
  for (let i = 0; i < (pair ? 2 : 1); i++) {
    const id = newId(s, 'r'), trust = rng.range(0.06, 0.4);
    const rat = createRat({ id, name: freshName(s, sex, rng, made.map((l) => l.rat.name)), sex, genome: cross(dam, sire, rng), born, source: 'rescue', motherId: damId, trust, health: rng.range(0.8, 0.98), condition: rng.range(0.9, 1.04) }, bio, rng);
    // An old rat on offer is one of the hardy ones.
    if (old) rat.lifespan = Math.max(rat.lifespan, bio - born + rng.range(6, 11) * MONTH);
    if (sex === 'm' && bio - born > 5 * MONTH && rng.chance(0.6)) rat.neutered = true;
    const wary = trust < 0.16 ? ' Still wary of hands: go slowly.' : trust > 0.3 ? ' Climbs straight onto an arm.' : ' Takes food from fingers.';
    const vet = rat.health < 0.86 ? 'The vet found a slightly dull coat and nothing catching.' : 'Vet checked and well.';
    const note = `${story(rat, ageWords(rat, bio))} ${characterOf(rat.personality, sex)}${wary}${rat.neutered ? ' Already neutered.' : ''} ${vet}`;
    made.push({ id: newId(s, 'l'), from: 'rescue', seller, rat, price: old ? 6 : rng.int(9, 15), note, bondedWith: null });
  }
  if (made.length === 2) join(made[0]!, made[1]!, bio, `${sex === 'f' ? 'Sisters' : 'Brothers'} who sleep in one heap, best kept together.`);
  s.economy.listings.push(...made);
}
function join(a: Listing, b: Listing, bio: number, words: string): void {
  bond(a.rat, b.rat, 0.8, Math.max(a.rat.born, bio - 200 * DAY));
  a.bondedWith = b.id; b.bondedWith = a.id;
  a.note += ` ${words}`; b.note += ` ${words}`;
}

/** This week's rats: always at least one bonded pair of each sex, so nobody has to take a single rat home. */
export function refreshListings(s: GameState, rng: Rng): void {
  s.economy.listings = [];
  const shops = [...BREEDERS];
  for (let i = shops.length - 1; i > 0; i--) { const j = rng.int(0, i), t = shops[i]!; shops[i] = shops[j]!; shops[j] = t; }
  const first: Sex = rng.chance(0.5) ? 'f' : 'm', other: Sex = first === 'f' ? 'm' : 'f';
  fromRescue(s, first, true, rng);
  fromBreeder(s, shops[0]!, other, true, rng);
  fromBreeder(s, shops[1]!, rng.chance(0.5) ? 'f' : 'm', false, rng);
  fromRescue(s, rng.chance(0.5) ? 'f' : 'm', false, rng);
  if (rng.chance(0.5)) fromBreeder(s, shops[2]!, rng.chance(0.5) ? 'f' : 'm', rng.chance(0.4), rng);
  forgetOutsiders(s);
  s.economy.listingsUntil = s.time.bio + WEEK;
}

/**
 * Between two weekly lists rats come and go one household at a time, so the page is worth a look every day or two.
 * Returns whether anything changed. The last pair of a sex always stays, for whoever starts from nothing.
 */
export function dailyListings(s: GameState, rng: Rng): boolean {
  const e = s.economy;
  let changed = false;
  if (e.listings.length > 4 && rng.chance(0.3)) {
    const l = rng.pick(e.listings), pairs = e.listings.filter((o) => o.bondedWith && o.rat.sex === l.rat.sex).length;
    if (!l.bondedWith || pairs > 2) { e.listings = e.listings.filter((o) => o !== l && o.id !== l.bondedWith); changed = true; }
  }
  if (e.listings.length < 8 && rng.chance(0.3)) {
    const sex: Sex = rng.chance(0.5) ? 'f' : 'm', pair = rng.chance(0.4);
    if (rng.chance(0.6)) fromRescue(s, sex, pair, rng); else fromBreeder(s, rng.pick(BREEDERS), sex, pair, rng);
    changed = true;
  }
  if (changed) forgetOutsiders(s);
  return changed;
}

// ─────────────────────────────── who wants a rat
interface Home { who: readonly string[]; about: string; pairs?: boolean; sex?: Sex; maxAge?: number; minTrust?: number; trick?: TrickId; pays: number }
const FIRST = ['Joss', 'Ingrid', 'Priya', 'Tomas', 'Aiko', 'Ben', 'Leila', 'Sam', 'Nadia', 'Owen', 'Marta', 'Kofi', 'Elsie', 'Ravi', 'Hannah', 'Theo', 'Yusuf', 'Claire'] as const;
const LAST = ['Okafor', 'Lindqvist', 'Duarte', 'Hughes', 'Novak', 'Moreau', 'Tanaka', 'Bailey', 'Costa', 'Ahmed', 'Fraser', 'Kowalski', 'Marsh', 'Silva', 'Jensen', 'Doyle'] as const;
/** Screened and sound: company, room, time, and somebody responsible. */
const GOOD: readonly Home[] = [
  { who: ['F and F'], about: 'Two adults who have kept rats for nine years. Tall cage, free time every evening, and two older does who would like young company.', sex: 'f', maxAge: 150, minTrust: 0.3, pays: 14 },
  { who: ['The L family'], about: 'Parents and a twelve-year-old who has read every library book about rats. They want two friends from the same home, and a parent will do the cleaning when homework wins.', pairs: true, maxAge: 180, minTrust: 0.45, pays: 23 },
  { who: ['Mr L', 'Mrs L'], about: 'Retired and home all day. Lost one of a trio of old bucks last month and wants a gentle young male for the other two.', sex: 'm', maxAge: 200, minTrust: 0.4, pays: 13 },
  { who: ['F, veterinary nurse'], about: 'Knows exactly what a rat needs. Has a quarantine cage, a double-storey home and a group of four.', maxAge: 400, minTrust: 0.2, pays: 12 },
  { who: ['Cedar House', 'Orchard Court', 'St Brigid\u2019s'], about: 'A residential home whose carer brings rats in for the residents to hold. Needs a calm rat who enjoys laps, to live with the carer\u2019s own three.', minTrust: 0.65, maxAge: 420, pays: 22 },
  { who: ['Ms L, science teacher', 'Mr L, science teacher'], about: 'Keeps a pair of rats at home and takes them in for lessons on learning. Hopes for a third that can already spin on cue.', minTrust: 0.55, trick: 'spin', maxAge: 420, pays: 35 },
  { who: ['F'], about: 'Grew up with rats, now has a flat of their own and a cage as tall as the door. Wants two brothers or two sisters.', pairs: true, maxAge: 150, minTrust: 0.3, pays: 21 },
  { who: ['F and F'], about: 'They work from home by turns, so somebody is always in. Their neutered buck gets on with everyone and needs a friend.', maxAge: 300, minTrust: 0.35, pays: 14 },
  { who: ['F, animal trainer'], about: 'Works only with food and patience, mostly for small theatre companies. Wants a rat that comes when called, to live with a group of six.', minTrust: 0.6, trick: 'come', maxAge: 360, pays: 34 },
  { who: ['F and F'], about: 'Two sisters in their twenties who drove an hour to ask in person. Their pair is getting old and they want a young pair to grow up beside them.', pairs: true, maxAge: 120, minTrust: 0.35, pays: 24 },
  { who: ['Mr L, retired joiner'], about: 'Has built a cage the size of a wardrobe, with a staircase. Three brothers live in it and there is room for one more calm lad.', sex: 'm', maxAge: 300, minTrust: 0.4, pays: 15 },
  { who: ['F, illustrator'], about: 'Works at home with two does asleep in a drawer of wool. Looking for a third who will sit for a portrait now and then.', sex: 'f', maxAge: 260, minTrust: 0.45, pays: 16 },
  { who: ['The L family'], about: 'Grandmother, parents and two grown children, all smitten. Their rat lost her sister on Sunday and they do not want her to be alone.', sex: 'f', maxAge: 400, minTrust: 0.2, pays: 12 },
  { who: ['F, primary school teacher'], about: 'The rats live at home and visit class twice a term. Wants a confident youngster who can stand up on cue and make thirty children gasp.', minTrust: 0.6, trick: 'stand', maxAge: 400, pays: 32 },
  { who: ['F and F'], about: 'Kept rats as students, have a house now and a room set aside. They ask good questions and want to know who the vet is.', pairs: true, maxAge: 200, minTrust: 0.25, pays: 20 },
  { who: ['F, night nurse'], about: 'Awake when rats are. Has one lonely older doe since the spring, a big cage and a vet round the corner.', sex: 'f', maxAge: 420, minTrust: 0.3, pays: 13 },
  { who: ['F and three housemates'], about: 'All four have signed the rota on the fridge, and the lease allows small pets. They look after three brothers already.', sex: 'm', maxAge: 240, minTrust: 0.35, pays: 14 },
];
/** Each has something plainly wrong. They tend to offer more. */
const POOR: readonly Home[] = [
  { who: ['F', 'Mr L'], about: 'Wants one rat, any colour. It would live alone in a glass tank in the garage, where it will not bother anybody.', pays: 37 },
  { who: ['F'], about: 'A surprise birthday present for a four-year-old who has asked for a kitten. Has a hamster cage left over.', maxAge: 90, pays: 35 },
  { who: ['Mr L', 'F'], about: 'Wants a male to put with one female and sell the babies to pet shops. Expects to do well out of it.', sex: 'm', maxAge: 200, pays: 42 },
  { who: ['F'], about: 'Would like a rat to teach the terrier some manners. They will sort it out between themselves.', pays: 34 },
  { who: ['The L family'], about: 'For the summer holidays. If it works out they may keep it, if not they will let it go in the garden, where it will be happier.', maxAge: 150, pays: 35 },
  { who: ['F'], about: 'Would like a boy and girl together because babies are cute. Does not know yet what will happen to them.', maxAge: 200, pays: 40 },
  { who: ['Unnamed caller'], about: 'Collecting today, cash, no questions please. Will not say what the rat is for.', pays: 46 },
  { who: ['F', 'The L family'], about: 'Has a cage on the floor of the room where three cats sleep. They are probably fine with rats.', pays: 32 },
  { who: ['Student house, Mill Road', 'Student house, Station Street'], about: 'Nobody is sure who would feed it in the holidays, but it would be great at parties.', pays: 33 },
  { who: ['F'], about: 'Had rats before but they never last, a few months each. Not sure why. Would like another one soon.', pays: 32 },
];

/** A new enquiry. A good name brings more sound homes; a poor one brings more of the other kind. */
export function newRequest(s: GameState, rng: Rng): HomeRequest | null {
  const good = rng.chance(0.5 + 0.35 * s.economy.reputation), open = new Set(s.economy.requests.map((r) => r.about));
  const pool = (good ? GOOD : POOR).filter((h) => !open.has(h.about));
  if (!pool.length) return null;
  const h = rng.pick(pool), names = [...FIRST];
  const home = rng.pick(h.who).replace(/\b[FL]\b/g, (x) => (x === 'L' ? rng.pick(LAST) : names.splice(rng.int(0, names.length - 1), 1)[0]!));
  return {
    id: newId(s, 'h'), home, about: h.about, good,
    wants: { sex: h.sex ?? null, maxAgeDays: h.maxAge ?? 400, minTrust: h.minTrust ?? 0, trick: h.trick ?? null, pairs: h.pairs ?? false },
    pays: Math.round(h.pays * (good ? 0.8 + 0.5 * s.economy.reputation : 1) + rng.int(-2, 3)),
    until: s.time.bio + rng.int(10, 21) * DAY,
  };
}
