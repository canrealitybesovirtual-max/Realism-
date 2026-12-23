/** Mazes ready to put up: runs of walls on the lines between the cells, from the start corner to the goal in the corner across. */
import type { Gap } from '../player/pegs';

/** A line of walls: lying ('h') on the line after row `line`, or standing ('v') on the line after column `line`, over cells `from` to `to`. */
type Run = readonly [way: 'h' | 'v', line: number, from: number, to: number];
export interface Layout {
  id: string;
  name: string;
  about: string;
  gaps: readonly Gap[];
}
const gaps = (runs: readonly Run[]): Gap[] =>
  runs.flatMap(([way, line, from, to]) =>
    Array.from({ length: to - from + 1 }, (_, k): Gap => (way === 'v' ? { v: true, i: line, j: from + k } : { v: false, i: from + k, j: line })),
  );

export const LAYOUTS: readonly Layout[] = [
  {
    id: 'bends',
    name: 'Two bends',
    about: 'A gentle first maze',
    gaps: gaps([
      ['h', 2, 0, 4],
      ['v', 4, 3, 4],
      ['h', 5, 3, 7],
    ]),
  },
  {
    id: 'ends',
    name: 'Dead ends',
    about: 'Inviting ways that lead nowhere',
    gaps: gaps([
      ['h', 1, 0, 1],
      ['h', 1, 4, 5],
      ['v', 3, 2, 5],
      ['h', 3, 4, 7],
      ['v', 1, 4, 5],
      ['h', 5, 2, 3],
      ['v', 5, 6, 7],
    ]),
  },
  {
    id: 'long',
    name: 'The long way round',
    about: 'Nearly five metres of weaving',
    gaps: gaps([
      ['h', 0, 2, 4],
      ['v', 4, 0, 0],
      ['h', 1, 0, 5],
      ['v', 5, 2, 3],
      ['v', 3, 3, 4],
      ['v', 1, 2, 3],
      ['h', 4, 2, 7],
      ['v', 1, 5, 6],
      ['v', 3, 6, 7],
      ['v', 5, 5, 6],
    ]),
  },
];
