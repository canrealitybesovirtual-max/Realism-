import mapJson from '../public/assets/room/map.json';
import { makeBus } from '../src/core/bus';
import { makeRng } from '../src/core/rng';
import { newGame } from '../src/core/state';
import type { GameState, ItemKind, NavOptions, PlacedItem, RoomMap, Where } from '../src/core/types';
import { WorldModel } from '../src/world/model';

export const map = mapJson as RoomMap;
export const ADULT: NavOptions = { climb: true, jump: 0.35, radius: 0.032 },
  PUP: NavOptions = { climb: false, jump: 0, radius: 0.018 };
export const item = (s: GameState, kind: ItemKind, zone: Where, x: number, y: number, z: number, yaw = 0, variant = 0, amount = 100): PlacedItem => {
  const it: PlacedItem = { id: `t${s.next++}`, kind, zone, x, y, z, yaw, wear: 0, amount, variant };
  s.items.push(it);
  return it;
};
export function setup(change?: (s: GameState) => void, seed = 7): { m: WorldModel; s: GameState; bus: ReturnType<typeof makeBus> } {
  const s = newGame(seed),
    bus = makeBus();
  change?.(s);
  const m = new WorldModel(map, bus, makeRng(seed));
  m.sync(s);
  return { m, s, bus };
}
/** Straight-walled maze: list of [x cells, z cells, along z]. */
export const wall = (s: GameState, i: number, j: number, alongZ: boolean, x0: number, z0: number, cell: number): PlacedItem =>
  item(s, 'mazeWall', 'maze', x0 + (alongZ ? i : i + 0.5) * cell, 0, z0 + (alongZ ? j + 0.5 : j) * cell, alongZ ? Math.PI / 2 : 0);
