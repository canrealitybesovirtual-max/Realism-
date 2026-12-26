import { makeRng, hash32 } from '../core/rng';
import { defaultSettings } from '../core/state';
import {
  DAY,
  HOUR,
  NEEDS,
  SAVE_VERSION,
  SPEEDS,
  TRICKS,
  type CoatLook,
  type GameState,
  type Genome,
  type PlacedItem,
  type Pregnancy,
  type Rat,
  type Rng,
} from '../core/types';
import { coatOf } from '../sim/coat';
import { ALLELES, founderGenome, LOCI, TRAITS } from '../sim/genetics';
import { CAGE } from '../world/kinds';
import { createRat, NEVER } from '../sim/rats';

/** A field reader: gives back a good value whatever it is handed, noting the path when it had to change something. */
type Read<T> = (v: unknown, path: string, log: string[]) => T;
/** Thrown inside a list to say "this entry cannot be saved, leave it out". */
class Drop extends Error {}
const BIG = 1e15;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num =
  (def: number, lo = -BIG, hi = BIG): Read<number> =>
  (v, p, log) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      log.push(p);
      return def;
    }
    if (v < lo || v > hi) {
      log.push(p);
      return v < lo ? lo : hi;
    }
    return v;
  };
const unit = (def: number) => num(def, 0, 1);
const bool =
  (def: boolean): Read<boolean> =>
  (v, p, log) =>
    typeof v === 'boolean' ? v : (log.push(p), def);
const str =
  (def: string, max = 400): Read<string> =>
  (v, p, log) =>
    typeof v === 'string' ? v.slice(0, max) : (log.push(p), def);
const key: Read<string> = v => {
  if (typeof v !== 'string' || !v) throw new Drop();
  return v;
};
const one =
  <T extends string | number>(list: readonly T[], def?: T): Read<T> =>
  (v, p, log) => {
    if (list.includes(v as T)) return v as T;
    if (def === undefined) throw new Drop();
    log.push(p);
    return def;
  };
const maybe =
  <T>(r: Read<T>): Read<T | null> =>
  (v, p, log) => {
    if (v === null || v === undefined) return null;
    try {
      return r(v, p, log);
    } catch (e) {
      if (e instanceof Drop) {
        log.push(p);
        return null;
      }
      throw e;
    }
  };
const list =
  <T>(r: Read<T>, max = Infinity): Read<T[]> =>
  (v, p, log) => {
    if (!Array.isArray(v)) {
      log.push(p);
      return [];
    }
    const out: T[] = [];
    v.forEach((x, i) => {
      try {
        out.push(r(x, `${p}[${i}]`, log));
      } catch (e) {
        if (!(e instanceof Drop)) throw e;
        log.push(`${p}[${i}]`);
      }
    });
    return out.length > max ? out.slice(-max) : out;
  };
const map =
  <T>(r: (id: string) => Read<T>): Read<Record<string, T>> =>
  (v, p, log) => {
    const out: Record<string, T> = {};
    if (!isObj(v)) {
      log.push(p);
      return out;
    }
    for (const [k, x] of Object.entries(v))
      try {
        out[k] = r(k)(x, `${p}.${k}`, log);
      } catch (e) {
        if (!(e instanceof Drop)) throw e;
        log.push(`${p}.${k}`);
      }
    return out;
  };
const obj =
  <T extends object>(shape: { [K in keyof T]: Read<T[K]> }): Read<T> =>
  (v, p, log) => {
    const src = isObj(v) ? v : (log.push(p), {}),
      out = {} as T;
    for (const k in shape) out[k] = shape[k](src[k], p ? `${p}.${k}` : k, log);
    return out;
  };
const triple =
  (def: [number, number, number]): Read<[number, number, number]> =>
  (v, p, log) =>
    Array.isArray(v) && v.length === 3 && v.every(x => typeof x === 'number' && Math.abs(x) < 50) ? [v[0], v[1], v[2]] : (log.push(p), [...def]);

/** Things of the cage. An open lid is only noted while it is open, and how high a ramp stands only for a ramp. */
type Every = Omit<PlacedItem, 'lid' | 'rise'>;
const placed = (shape: { [K in keyof Every]: Read<PlacedItem[K]> }): Read<PlacedItem> => {
  const read = obj<Every>(shape);
  return (v, p, log) => {
    const it: PlacedItem = read(v, p, log);
    if (it.kind === 'nestBox' && isObj(v) && v.lid === true) it.lid = true;
    if (it.kind === 'ramp' && isObj(v) && typeof v.rise === 'number' && v.rise >= 0.08 && v.rise <= 0.24) it.rise = v.rise;
    return it;
  };
};
const WHERE = ['cage', 'bed', 'floor', 'maze', 'hand', 'shoulder', 'desk'] as const,
  SEX = ['f', 'm'] as const,
  SOURCE = ['breeder', 'rescue', 'bred'] as const;
const KINDS = [
  'foodBowl',
  'waterBottle',
  'wheel',
  'tunnel',
  'hammock',
  'nestBox',
  'chewBlock',
  'digBox',
  'shelf',
  'ramp',
  'rope',
  'lever',
  'gap',
  'mazeWall',
  'mazeGoal',
  'mazeStart',
  'ball',
  'treat',
  'nesting',
] as const;

/** A lost gene is redrawn from what is common in pet rats; the rest of the rat's inheritance is kept. */
const genome =
  (seed: string): Read<Genome> =>
  (v, p, log) => {
    const rng = makeRng(hash32(seed)),
      g = founderGenome(rng),
      src = isObj(v) ? v : (log.push(p), {});
    const loci = isObj(src.loci) ? src.loci : (log.push(`${p}.loci`), {}),
      poly = isObj(src.poly) ? src.poly : (log.push(`${p}.poly`), {});
    for (const l of LOCI) {
      const q = loci[l];
      if (Array.isArray(q) && q.length === 2 && q.every(a => ALLELES[l].includes(a as string))) g.loci[l] = [q[0] as string, q[1] as string];
      else log.push(`${p}.loci.${l}`);
    }
    for (const t of TRAITS) {
      const q = poly[t];
      if (Array.isArray(q) && q.length === g.poly[t].length && q.every(x => typeof x === 'number' && Number.isFinite(x))) g.poly[t] = q as number[];
      else log.push(`${p}.poly.${t}`);
    }
    return g;
  };
/** The look follows from the genes, so a damaged one is simply worked out again. */
const coat =
  (make: () => CoatLook): Read<CoatLook> =>
  (v, p, log) => {
    const good = make();
    if (!isObj(v)) {
      log.push(p);
      return good;
    }
    for (const k of Object.keys(good) as (keyof CoatLook)[]) {
      const a = v[k],
        b = good[k];
      if (typeof a !== typeof b || (Array.isArray(b) && !(Array.isArray(a) && a.length === 3 && a.every(x => typeof x === 'number')))) {
        log.push(p);
        return good;
      }
    }
    return v as unknown as CoatLook;
  };
const looseCoat = (id: string): Read<CoatLook> => coat(() => coatOf(founderGenome(makeRng(hash32(id))), 'f', id));

const pregnancy =
  (id: string): Read<Pregnancy> =>
  (v, p, log) => {
    if (!isObj(v)) throw new Drop();
    const conceived = v.conceived;
    if (typeof conceived !== 'number' || !Number.isFinite(conceived)) throw new Drop();
    return obj<Pregnancy>({
      fatherId: key,
      sire: genome(`${id}:sire`),
      conceived: num(0),
      due: num(conceived + 22 * DAY, conceived + 20 * DAY, conceived + 25 * DAY),
      litter: num(8, 0, 20),
      coi: unit(0),
    })(v, p, log);
  };

/** Only a rat with neither a name nor genes is beyond help; anything else is mended around what is left. */
export const rat =
  (bio: number, rng: Rng, forceId?: string): Read<Rat> =>
  (v, p, log) => {
    if (!isObj(v) || (typeof v.name !== 'string' && !isObj(v.genome))) throw new Drop();
    const id = forceId ?? key(v.id, p, log);
    if (v.id !== id) log.push(`${p}.id`);
    const sex = one(SEX, 'f')(v.sex, `${p}.sex`, log),
      g = genome(id)(v.genome, `${p}.genome`, log);
    const born = num(bio - 120 * DAY, -BIG, bio)(v.born, `${p}.born`, log);
    const d = createRat({ id, name: 'Unnamed', sex, genome: g, born, source: 'rescue' }, bio, rng);
    return {
      ...obj<Omit<Rat, 'id' | 'sex' | 'genome' | 'born' | 'learn'>>({
        name: str(d.name, 40),
        coat: coat(() => d.coat),
        lifespan: num(d.lifespan, 60 * DAY, 2200 * DAY),
        motherId: maybe(key),
        fatherId: maybe(key),
        coi: unit(0),
        personality: obj({
          bold: unit(d.personality.bold),
          curious: unit(d.personality.curious),
          social: unit(d.personality.social),
          food: unit(d.personality.food),
          calm: unit(d.personality.calm),
        }),
        weight: num(d.weight, 0.003, 1.3),
        adultWeight: num(d.adultWeight, 0.12, 1.2),
        weights: list(obj({ bio: num(bio), g: num(300, 1, 1400) })),
        needs: obj(Object.fromEntries(NEEDS.map(n => [n, unit(d.needs[n])])) as { [K in keyof Rat['needs']]: Read<number> }),
        health: num(1, 0.02, 1),
        illness: maybe(
          obj<NonNullable<Rat['illness']>>({
            kind: one(['respiratory', 'mites', 'overgrown-teeth', 'lump', 'injury'] as const),
            since: num(bio),
            severity: unit(0.3),
            treated: bool(false),
          }),
        ),
        trust: unit(d.trust),
        handled: num(0, 0),
        scares: num(0, 0),
        bonds: map(() => obj({ affinity: num(0, -1, 1), dominance: num(0, -1, 1), met: num(bio) })),
        places: list(
          obj<Rat['places'][number]>({
            x: num(0),
            y: num(0),
            z: num(0),
            zone: one(WHERE),
            kind: one(['food', 'water', 'nest', 'danger', 'fun'] as const),
            value: num(0),
            bio: num(bio),
          }),
        ),
        skills: map(t => {
          if (!(TRICKS as readonly string[]).includes(t)) throw new Drop();
          return obj({ level: unit(0), trials: num(0, 0), lastBio: num(bio) });
        }) as Read<Rat['skills']>,
        pregnancy: maybe(pregnancy(id)),
        lastLitter: num(NEVER),
        neutered: bool(false),
        where: one(WHERE, 'cage'),
        pos: triple([0, 0, 0]),
        yaw: num(0),
        source: one(SOURCE, 'rescue'),
        acquired: num(bio),
        showWins: num(0, 0),
      })(v, p, log),
      id,
      sex,
      genome: g,
      born,
      learn: v.learn ?? null,
    };
  };

const kin = (id?: string) => ({
  id: id === undefined ? key : (((v, p, log) => (v === id ? id : (log.push(p), id))) as Read<string>),
  name: str('Unnamed', 40),
  sex: one(SEX, 'f'),
  coat: looseCoat(id ?? 'memorial'),
  born: num(0),
  motherId: maybe(key),
  fatherId: maybe(key),
  source: one(SOURCE, 'rescue'),
});

/** Check a save field by field. Good values pass through untouched; damaged ones are replaced by sensible defaults. */
export function repair(raw: Record<string, unknown>): { state: GameState; mended: string[] } {
  const mended: string[] = [],
    seed = num(1, 0, 0xffffffff)(raw.seed, 'seed', mended),
    rng = makeRng(seed ^ 0x5a7e),
    d = defaultSettings();
  const time = obj<GameState['time']>({ bio: num(17.5 * HOUR, 0), speed: one(SPEEDS, 1), savedAt: num(Date.now(), 0) })(raw.time, 'time', mended),
    bio = time.bio;
  const state = obj<Omit<GameState, 'time' | 'seed'>>({
    version: () => SAVE_VERSION,
    next: num(1, 1),
    rats: map(id => rat(bio, rng, id)),
    gone: map(id => obj<GameState['gone'][string]>({ ...kin(id), left: num(bio), how: one(['died', 'rehomed'] as const, 'rehomed') })),
    memorials: list(
      obj<GameState['memorials'][number]>({
        rat: obj(kin()),
        died: num(bio),
        cause: str('old age'),
        words: str('', 2000),
        photo: maybe(str('', 4e6)),
      }),
    ),
    items: list(
      placed({
        id: key,
        kind: one(KINDS),
        zone: one(WHERE, 'cage'),
        x: num(0, -20, 20),
        y: num(0, -20, 20),
        z: num(0, -20, 20),
        yaw: num(0),
        wear: num(0, 0, 1),
        amount: num(0, 0),
        variant: num(0, 0),
      }),
    ),
    housing: obj<GameState['housing']>({
      cage: one(['standard', 'tall'] as const, 'standard'),
      bedding: one(['none', 'paper', 'hemp', 'aspen'] as const, 'paper'),
      beddingClean: unit(0.8),
      doorOpen: bool(false),
      divider: bool(false),
    }),
    economy: obj<GameState['economy']>({
      money: num(50, -1e7, 1e9),
      ledger: list(
        obj<GameState['economy']['ledger'][number]>({
          bio: num(bio),
          kind: one(['allowance', 'adopt', 'supplies', 'vet', 'rehome', 'show', 'training', 'gift'] as const),
          label: str(''),
          amount: num(0),
        }),
      ),
      nextAllowance: num(bio + 7 * DAY, 0, bio + 14 * DAY),
      listings: list(
        obj<GameState['economy']['listings'][number]>({
          id: key,
          from: one(['breeder', 'rescue'] as const, 'rescue'),
          seller: str('A local rescue'),
          rat: rat(bio, rng),
          price: num(20, 0, 1e5),
          note: str('', 1000),
          bondedWith: maybe(key),
        }),
      ),
      listingsUntil: num(0),
      stock: map(() => num(0, 0)),
      reputation: unit(0.5),
      requests: list(
        obj<GameState['economy']['requests'][number]>({
          id: key,
          home: str('A family nearby'),
          about: str('', 1000),
          pays: num(0, 0, 1e5),
          until: num(bio),
          good: bool(true),
          wants: obj<GameState['economy']['requests'][number]['wants']>({
            sex: maybe(one(SEX)),
            maxAgeDays: num(400, 0),
            minTrust: unit(0.5),
            trick: maybe(one(TRICKS)),
            pairs: bool(false),
          }),
        }),
      ),
      shows: obj<GameState['economy']['shows']>({ nextBio: num(bio + 21 * DAY), entered: list(key) }),
      visits: obj<GameState['economy']['visits']>({ nextBio: num(bio + 7 * DAY, 0, bio + 60 * DAY), kept: unit(0.8) }),
    }),
    alerts: list(
      obj<GameState['alerts'][number]>({
        id: num(0),
        bio: num(bio),
        kind: one(['info', 'care', 'birth', 'death', 'health', 'social', 'money', 'training'] as const, 'info'),
        text: str('', 1000),
        ratId: maybe(key),
        read: bool(true),
      }),
    ),
    marks: map(() => num(bio)),
    maze: obj<GameState['maze']>({
      layout: num(0),
      runs: list(
        obj<GameState['maze']['runs'][number]>({
          ratId: key,
          bio: num(bio),
          seconds: num(0, 0),
          length: num(0, 0),
          errors: num(0, 0),
          path: list(num(0)),
        }),
      ),
    }),
    room: obj<GameState['room']>({
      lamps: obj({ pendant: bool(true), ceiling: bool(false), vanity: bool(false) }),
      curtains: unit(1),
      tv: obj({ on: bool(false), channel: num(9, 0, 99) }),
    }),
    player: obj<GameState['player']>({ pos: triple([-1.5, 0.01, CAGE.z + 0.15]), yaw: num(Math.PI / 2), pitch: num(0, -1.6, 1.6) }),
    seen: map(() => bool(true)),
    settings: obj<GameState['settings']>({
      quality: one(['auto', 'low', 'medium', 'high', 'ultra'] as const, 'auto'),
      volume: unit(d.volume),
      muted: bool(d.muted),
      sensitivity: num(d.sensitivity, 0.05, 10),
      invertY: bool(d.invertY),
      fov: num(d.fov, 30, 120),
      reducedMotion: bool(d.reducedMotion),
      leftHanded: bool(d.leftHanded),
      units: one(['metric', 'imperial'] as const, d.units),
      hints: bool(d.hints),
      largeText: bool(d.largeText),
    }),
  })(raw, '', mended);

  // A rat cannot be both here and gone; the living record wins. New ids must never meet old ones.
  for (const id of Object.keys(state.rats))
    if (state.gone[id]) {
      delete state.gone[id];
      mended.push(`gone.${id}`);
    }
  let top = 0;
  const seen = (id: string) => {
    const n = Number(/\d+$/.exec(id)?.[0] ?? 0);
    if (n > top && n < 1e12) top = n;
  };
  Object.keys(state.rats).forEach(seen);
  Object.keys(state.gone).forEach(seen);
  state.items.forEach(i => seen(i.id));
  state.economy.listings.forEach(l => {
    seen(l.id);
    seen(l.rat.id);
  });
  state.economy.requests.forEach(r => seen(r.id));
  if (state.next <= top) {
    state.next = top + 1;
    mended.push('next');
  }
  return { state: { ...state, seed, time }, mended };
}
