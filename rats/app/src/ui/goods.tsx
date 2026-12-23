/** Small two-tone drawings of everything the shop sells, on a 48 grid: `f` soft fill, `s` line. */
import type { ItemKind } from '../core/types';

type Art = { f: string; s: string };
export const ART = {
  food: { f: 'M14 12h20l3 28H11z', s: 'M14 12h20l3 28H11zM14 12l2-5h16l2 5M19 24h10v8H19zM22 28h4' },
  treat: {
    f: 'M16 32c-5-5-4-12 2-17 5 5 5 12-2 17zM31 36c-6-3-8-9-4-16 6 3 8 10 4 16z',
    s: 'M16 32c-5-5-4-12 2-17 5 5 5 12-2 17zM17 20v8M31 36c-6-3-8-9-4-16 6 3 8 10 4 16zM28 25l2 7',
  },
  foodBowl: { f: 'M8 24h32l-4 13H12z', s: 'M8 24h32l-4 13H12zM12 24c1-5 5-6 8-4 2-4 7-4 9 0 3-1 6 0 7 4' },
  waterBottle: {
    f: 'M17 22h14v12a4 4 0 0 1-4 4h-6a4 4 0 0 1-4-4z',
    s: 'M17 12h14v22a4 4 0 0 1-4 4h-6a4 4 0 0 1-4-4zM19 12V8h10v4M17 22h14M27 38l5 6',
  },
  bedding: { f: 'M9 18h30v20H9z', s: 'M9 18h30v20H9zM9 18l4-8h22l4 8M15 25l5 3M24 24l4 5M31 25l-3 6M15 32l6 1M31 33h4' },
  nesting: {
    f: 'M9 34c3-9 9-13 16-12 8 0 12 6 14 12z',
    s: 'M9 34c5-10 12-14 18-11M12 35c7-6 14-7 24-3M16 26c5 6 13 9 22 8M20 21c8 1 14 6 18 13M9 36h30',
  },
  nestBox: { f: 'M8 20h32v20H8z', s: 'M8 20h32v20H8zM5 20 24 9l19 11M18 40v-8a5 5 0 0 1 10 0v8' },
  hammock: { f: 'M8 18c4 16 28 16 32 0z', s: 'M8 18c4 16 28 16 32 0M8 18c10 5 22 5 32 0M8 18V8M40 18V8' },
  tunnel: { f: 'M12 15h24v18H12z', s: 'M13 15h23M13 33h23M13 15c-6 0-6 18 0 18s6-18 0-18zM36 15c6 0 6 18 0 18' },
  wheel: {
    f: 'M24 6a16 16 0 1 0 0 32 16 16 0 0 0 0-32z',
    s: 'M24 6a16 16 0 1 0 0 32 16 16 0 0 0 0-32zM24 20a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM24 24 14 42M24 24l10 18M11 42h26',
  },
  chewBlock: { f: 'M8 22h24l8-5v13l-8 5H8z', s: 'M8 22h24v13H8zM8 22l8-5h24l-8 5M40 17v13l-8 5M13 27h6M23 30h5' },
  digBox: { f: 'M7 24h34l-3 14H10z', s: 'M7 24h34l-3 14H10zM11 24c3-6 8-7 12-3 4-4 10-3 14 3M18 30h1M26 32h1M31 29h1' },
  rope: {
    f: 'M6 14c10 14 26 14 36 0v5c-10 14-26 14-36 0z',
    s: 'M6 14c10 14 26 14 36 0M6 19c10 14 26 14 36 0M12 20l2 5M19 25l1 5M27 26l1 4M34 21l3 4M6 11v11M42 11v11',
  },
  shelf: { f: 'M7 20h34v6H7z', s: 'M7 20h34v6H7zM12 26v9l8-9M36 26v9l-8-9' },
  ramp: { f: 'M7 38h34V14z', s: 'M7 38 41 14M7 38h34V14M15 32l3 4M23 27l3 4M31 21l3 4' },
  ball: {
    f: 'M24 11a13 13 0 1 0 0 26 13 13 0 0 0 0-26z',
    s: 'M24 11a13 13 0 1 0 0 26 13 13 0 0 0 0-26zM12 19c8 4 16 4 24 0M12 29c8-4 16-4 24 0M24 11c-5 8-5 18 0 26M24 11c5 8 5 18 0 26',
  },
  lever: { f: 'M8 34h32v6H8z', s: 'M8 34h32v6H8zM18 34V18h12v16M24 22l14-5M36 14l4 2-2 5-4-2z' },
  gap: { f: 'M6 26h13v14H6zM29 26h13v14H29z', s: 'M6 26h13v14H6zM29 26h13v14H29zM14 20c4-8 15-8 19 0M33 20l1-5M33 20l-5-1' },
  maze: { f: 'M8 8h32v32H8z', s: 'M8 8h32v32H8zM18 8v12M18 30h12V18M30 40v-3M8 30h2M40 18h-3' },
  cage: { f: 'M8 24h32v17H8z', s: 'M8 41V13L24 6l16 7v28zM8 24h32M16 11v30M24 6v35M32 11v30' },
} satisfies Record<string, Art>;
export type GoodId = keyof typeof ART;

export const KIND_ART: Record<ItemKind, GoodId> = {
  foodBowl: 'foodBowl',
  waterBottle: 'waterBottle',
  wheel: 'wheel',
  tunnel: 'tunnel',
  hammock: 'hammock',
  nestBox: 'nestBox',
  chewBlock: 'chewBlock',
  digBox: 'digBox',
  shelf: 'shelf',
  ramp: 'ramp',
  rope: 'rope',
  lever: 'lever',
  gap: 'gap',
  mazeWall: 'maze',
  mazeGoal: 'maze',
  mazeStart: 'maze',
  ball: 'ball',
  treat: 'treat',
  nesting: 'nesting',
};
/** Drawing for a shop entry, from what it gives. */
export function artFor(gives: Partial<Record<string, number>>): GoodId {
  const k = Object.keys(gives)[0];
  if (!k) return 'cage';
  if (k === 'food') return 'food';
  if (k.startsWith('bedding')) return 'bedding';
  return KIND_ART[k as ItemKind];
}

export const KIND_NAME: Record<ItemKind, string> = {
  foodBowl: 'Food bowl',
  waterBottle: 'Water bottle',
  wheel: 'Wheel',
  tunnel: 'Tunnel',
  hammock: 'Hammock',
  nestBox: 'Nest box',
  chewBlock: 'Chew block',
  digBox: 'Dig box',
  shelf: 'Shelf',
  ramp: 'Ramp',
  rope: 'Rope',
  lever: 'Lever',
  gap: 'Jumping platforms',
  mazeWall: 'Maze wall',
  mazeGoal: 'Goal box',
  mazeStart: 'Start box',
  ball: 'Ball',
  treat: 'Treat',
  nesting: 'Nesting paper',
};

export function Good({ id, size = 48 }: { id: GoodId; size?: number }) {
  return (
    <svg
      class="good"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path class="gf" d={ART[id].f} />
      <path class="gs" d={ART[id].s} />
    </svg>
  );
}
