import type { GameState, Housing, ItemKind, Where } from '../core/types';

/**
 * Fixed measurements of the places and things the world builds. Pure data: used by navigation, visuals and tests alike.
 * Everything is world space; the cage stands on its table with its 1.0 m side along world Z and its door toward +X.
 */

// ───────────────────────────────────────────── cage (measured from rat_cage.glb, turned 90 degrees)
export const CAGE = {
  x: -2.54,
  y: 0.8,
  z: 0,
  /** Inner faces of the wire walls. */
  x0: -2.84,
  x1: -2.238,
  z0: -0.502,
  z1: 0.5,
  storey: 0.405,
  /** Door opening in the +X wall; the hinge is on its high-z side. */
  door: { z0: -0.116, z1: 0.114, y0: 0.889, y1: 1.089, hingeZ: 0.1162, hingeX: -2.233, swing: 1.92 },
  /** Bedding surface and bare tray above the table top. */
  bed: 0.024,
  tray: 0.0065,
  /** Lip of the tray. */
  lip: 0.0226,
  /** Edges of the table top around it. */
  table: { x0: -2.893, x1: -2.187, z0: -0.567, z1: 0.567 },
} as const;

/** The upper floor of the tall cage: a deck over the half on the dressing table's side, reached by a ramp along the back wall. */
export const DECK = { z0: CAGE.z0, z1: -0.03, thick: 0.012, ramp: { z0: -0.03, z1: 0.45, w: 0.1 } } as const;
/** Sliding panel that splits the cage in two halves. */
export const DIVIDER_Z = -0.14;

export const cageTop = (h: Housing): number => CAGE.y + CAGE.storey * (h.cage === 'tall' ? 2 : 1);
export const cageFloor = (h: Housing): number => CAGE.y + (h.bedding === 'none' ? CAGE.tray : CAGE.bed);
export const deckTop = CAGE.y + CAGE.storey + DECK.thick;

// ───────────────────────────────────────────── maze board, on the floor between the foot of the bed and the TV wall
export const MAZE = { x: -0.36, z: 0.825, size: 1.2, n: 8, cell: 0.15, y: 0.046, wallH: 0.12, wallT: 0.008 } as const;
export const MAZE_X0 = MAZE.x - MAZE.size / 2,
  MAZE_Z0 = MAZE.z - MAZE.size / 2;
/** Corners used when no start or goal piece has been placed. */
export const MAZE_START = { i: 0, j: 0 },
  MAZE_GOAL = { i: MAZE.n - 1, j: MAZE.n - 1 };

// ───────────────────────────────────────────── things
/** Sizes in the item's own frame: origin at the middle of its foot, +Z its front, +Y up. */
export const D = {
  bowl: { r: 0.056, h: 0.038, inner: 0.047, depth: 0.028 },
  bottle: { r: 0.031, tip: 0.036, tipY: 0.086 },
  wheel: { r: 0.14, w: 0.105, hub: 0.156, back: 0.09, front: 0.056 },
  tunnel: { r: 0.058, inner: 0.053, len: 0.34 },
  hammock: { x: 0.26, z: 0.2, drop: 0.19, sag: 0.055 },
  nest: { x: 0.26, z: 0.19, h: 0.14, t: 0.009, holeW: 0.08, holeH: 0.082, holeX: 0.055 },
  chew: { x: 0.1, y: 0.045, z: 0.05 },
  dig: { x: 0.28, z: 0.2, h: 0.07, t: 0.008, fill: 0.046 },
  shelf: { x: 0.28, z: 0.17, t: 0.012, y: 0.18 },
  ramp: { w: 0.11, run: 0.3, rise: 0.18, t: 0.01 },
  rope: { r: 0.011 },
  lever: { x: 0.1, z: 0.08, h: 0.11, paddleY: 0.05 },
  gap: { x: 0.17, z: 0.15, h: 0.1, gaps: [0.12, 0.18, 0.25] },
  ball: { r: 0.024 },
  nesting: { r: 0.055, h: 0.02 },
} as const;

/** How much a full one holds (g of food, ml of water, g of paper, g of a treat). */
export const CAPACITY: Partial<Record<ItemKind, number>> = { foodBowl: 150, waterBottle: 250, nesting: 12, treat: 1.2, digBox: 1 };

/** Where each thing may stand. */
export const ZONES: Record<ItemKind, readonly Where[]> = {
  foodBowl: ['cage', 'floor', 'bed', 'desk'],
  waterBottle: ['cage'],
  wheel: ['cage', 'floor'],
  tunnel: ['cage', 'floor', 'bed'],
  hammock: ['cage'],
  nestBox: ['cage', 'floor', 'bed'],
  chewBlock: ['cage', 'floor', 'bed'],
  digBox: ['cage', 'floor'],
  shelf: ['cage'],
  ramp: ['cage', 'floor'],
  rope: ['cage'],
  lever: ['cage', 'floor', 'desk'],
  gap: ['cage', 'floor', 'bed', 'desk'],
  mazeWall: ['maze'],
  mazeGoal: ['maze'],
  mazeStart: ['maze'],
  ball: ['cage', 'floor', 'bed', 'desk', 'maze'],
  treat: ['cage', 'floor', 'bed', 'desk', 'maze'],
  nesting: ['cage', 'floor', 'bed'],
};
/** Small loose things: never an obstacle, never snapped to a slot. */
export const isLoose = (k: ItemKind): boolean => k === 'ball' || k === 'treat' || k === 'nesting';
export const isMaze = (k: ItemKind): boolean => k === 'mazeWall' || k === 'mazeGoal' || k === 'mazeStart';
/** Some piece of a maze, on the floor or in the drawer. */
export const ownsMaze = (s: GameState): boolean =>
  s.items.some(i => isMaze(i.kind)) || (['mazeWall', 'mazeStart', 'mazeGoal'] as const).some(k => (s.economy.stock[k] ?? 0) > 0);

/** Head room a walking rat needs, and the depth its body takes off a wall it climbs. */
export const HEADROOM = 0.065,
  CLIMB_DEPTH = 0.06;
