/** Births and goodbyes belong in the nest. When one is near the rat goes there by itself (`mind/family`), and what is due waits for it a while. */
import { DAY, HOUR, type GameState, type PlacedItem, type Rat } from '../core/types';
import { DIVIDER_Z } from '../world/kinds';
import { bedOf, nestling } from './diary';
import { sideOf } from './housing';

/** So long both wait for a rat that is not where it should be: in your hands, on the bed, or not asleep yet. */
const PATIENCE = 4 * HOUR;
/** So long before either a rat has to be at home, to walk to the nest and settle. */
const SETTLE = 2.5 * HOUR;
/** A rat this hungry or thirsty has had enough of the bed and the floor. */
const ENOUGH = 0.95;
/** Health below which nothing helps any more, and, a few hours on, where it ends whatever the rat is doing. */
export const FADING = 0.03,
  FADED = 0.0288;

/** The nest box on its side of the cage. */
export const nestOf = (s: GameState, r: Rat): PlacedItem | undefined =>
  s.items.find(i => i.kind === 'nestBox' && i.zone === 'cage' && (!s.housing.divider || i.z < DIVIDER_Z === (sideOf(s, r) === 1)));
/** In the nest box, or, where there is none, anywhere in the cage. */
export const inNest = (s: GameState, r: Rat): boolean => r.where === 'cage' && (nestling(s, r.pos, r.where) === 'nest box' || !nestOf(s, r));

/** Is a litter that is due born now? */
export const bornNow = (s: GameState, r: Rat, bio: number): boolean => inNest(s, r) || bio - r.pregnancy!.due >= PATIENCE;
/** Does a life that is over end now? It ends asleep, at home. */
export const endsNow = (s: GameState, r: Rat, bio: number): boolean =>
  (r.where === 'cage' && s.marks[bedOf(r.id)] !== undefined) || r.health < FADED || bio - r.born - r.lifespan >= PATIENCE;

/** What draws a rat to the nest when it is no more than `lead` seconds away. */
export function called(r: Rat, bio: number, lead: number): 'pups' | 'rest' | null {
  if (bio - r.born >= r.lifespan - lead || r.health < FADING + (0.01 * lead) / DAY) return 'rest';
  return r.pregnancy && r.pregnancy.due - bio <= lead ? 'pups' : null;
}

/** Why a rat that is out has to go home now; null while it may stay. */
export function homesick(r: Rat, bio: number): string | null {
  if (r.where === 'cage') return null;
  const she = r.sex === 'f' ? 'she' : 'he';
  if (called(r, bio, SETTLE) === 'pups') return `${r.name} is back home. Her pups are on their way, and she wants her nest.`;
  if (called(r, bio, SETTLE)) return `${r.name} is back home: ${she} is very tired and wants to sleep.`;
  const { hunger, thirst } = r.needs;
  if (Math.max(hunger, thirst) < ENOUGH) return null;
  return `${r.name} is back in the cage: ${she} was ${thirst > hunger ? 'thirsty' : 'hungry'}.`;
}
