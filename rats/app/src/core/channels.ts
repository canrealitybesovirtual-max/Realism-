/**
 * What the television gets: every channel is real film, cut from old reels that belong to everybody (sources in docs/LICENSES.md). Nothing here is
 * drawn or made up but the captions.
 */
export interface Channel {
  num: number;
  name: string;
  /** What one is really looking at, for the line under the name. */
  from: string;
  /** assets/tv/<file>.mp4 */
  file: string;
  /** Width over height. */
  shape: number;
}
const OLD = 4 / 3,
  WIDE = 16 / 9;
export const CHANNELS: readonly Channel[] = [
  { num: 3, name: 'This Old Hole', from: 'U.S. Public Health Service, 1950', file: 'home', shape: OLD },
  { num: 4, name: 'Human Planet', from: 'U.S. Public Health Service, 1950', file: 'human', shape: OLD },
  { num: 6, name: 'Rat Sports', from: 'The Roof Rat, 1950', file: 'sports', shape: OLD },
  { num: 7, name: 'Trash Travel', from: 'Sanitation Techniques, 1950', file: 'travel', shape: OLD },
  { num: 8, name: 'Rat Geo Wild', from: 'Behavior of Wild Norway Rats, 1957', file: 'geo', shape: OLD },
  { num: 9, name: 'Nest Cam', from: 'The Roof Rat, 1950', file: 'nest', shape: OLD },
  { num: 10, name: 'Squeak TV', from: 'Kitten on the Keys, 1921', file: 'music', shape: OLD },
  { num: 12, name: 'Rat History', from: 'The Rat Problem, 1950s', file: 'history', shape: OLD },
  { num: 13, name: 'Crumb Crime', from: 'The Rat Problem, 1950s', file: 'crime', shape: OLD },
  { num: 14, name: 'Predator Week', from: 'U.S. Army training films, 1950', file: 'hunt', shape: OLD },
  { num: 15, name: 'Days of Our Litters', from: 'U.S. Public Health Service, 1950', file: 'soap', shape: OLD },
  { num: 16, name: 'Midnight Nibbles', from: 'U.S. Public Health Service, 1950', file: 'horror', shape: OLD },
  { num: 17, name: 'The Bin Channel', from: 'Sanitation Techniques, 1950', file: 'bins', shape: OLD },
  { num: 18, name: 'The White Rats', from: 'Yale University, 1940 and 1948', file: 'white', shape: OLD },
  { num: 19, name: 'Maze Night', from: 'Warden and Gilbert, Columbia University', file: 'maze', shape: OLD },
  { num: 20, name: 'Harvest Mouse Cam', from: 'Sermamagny, France, 2012', file: 'harvest', shape: WIDE },
];
/** The one with this number, or the first: a save may know of a channel that has gone. */
export const channelAt = (num: number): Channel => CHANNELS.find(c => c.num === num) ?? CHANNELS[0]!;
/** The number `by` places on, round and round. */
export function zap(num: number, by: number): number {
  const n = CHANNELS.length,
    i = CHANNELS.indexOf(channelAt(num));
  return CHANNELS[(((i + by) % n) + n) % n]!.num;
}
