/** What the parts of the player share. One object, filled in by `createPlayer`, handed to every part. */
import { Vector3 } from 'three';
import type {
  Bus,
  Commands,
  GameState,
  Minds,
  NavHit,
  PlayerMode,
  RatId,
  RatView,
  Rng,
  SoundEvent,
  Stage,
  SurfaceKind,
  ToolId,
  Ui,
  Where,
  World,
} from '../core/types';
import type { WorldExtras } from '../world/world';
import type { Aim } from './aim';
import type { Limb } from './hand/limb';
import type { Side } from './hand/model';
import type { PropId, Props } from './hand/props';
import type { Input } from './input';
import type { CageSpace } from './reach';
import type { Lean } from './lean';
import type { Rig } from './rig';
import type { Walker } from './walk';

/** Something that takes a while: each `yield` waits for the next frame and gives its length. */
export type Task = Generator<void, void, number>;

export interface Ctx {
  readonly stage: Stage;
  readonly world: World & WorldExtras;
  readonly bus: Bus;
  readonly commands: Commands;
  readonly rng: Rng;
  minds(): Minds;
  views(): ReadonlyMap<RatId, RatView>;
  ui(): Ui;
  readonly rig: Rig;
  readonly walker: Walker;
  readonly lean: Lean;
  readonly input: Input;
  readonly aim: Aim;
  readonly space: CageSpace;
  /** The hand you write with, and the other. */
  readonly main: Limb;
  readonly off: Limb;
  readonly props: Props;
  state: GameState;
  mode: PlayerMode;
  tool: ToolId;
  selected: RatId | null;
  clock: number;
  /** Bent down for the moment to reach something: height of the eyes, 0 = upright. */
  bend: number;
  /** What the eyes stay with while bending. */ readonly watch: Vector3;
  /** Share of the picture that the open rat card covers: from the right (below 0: from the left) and from below; `keys`: up to where the buttons stand below its middle. */
  readonly cover: { right: number; bottom: number; keys: number };
  /** What hangs in a hand is moved along by this, each frame once the hands are where they will be seen. */
  follow: (() => void) | null;
  enter(m: PlayerMode): void;
  /** Hands and rats need time to go on: ends a pause, and says so. */
  wake(): void;
  /** Start a task; false when the hands are busy. */
  start(t: Task): boolean;
  readonly busy: boolean;
  /** Something in the cage is to be touched there: the other hand does it when only that one gets round what is in the way (or only that one `can`). */
  suit(at: Vector3, can?: (l: Limb) => boolean): void;
  /**
   * The hand that a piece of work wants, 1 the right one; 0: whichever is the better one now. It is the main one from here on. `has`: what it is to
   * have in it. It fetches that, or puts away what it still holds, before the work goes on.
   */
  hand(side: Side | 0, has?: PropId): void;
  /** Where in the cage hands are at work just now, or null: that belongs in the picture. */
  work: Vector3 | null;
}

/** 0..1 how far one looks down through the roof of the cage: hands then come from before its door, never from where the eyes are. */
export const above = (c: Ctx): number => (c.mode === 'lean' ? c.lean.above : 0);
export const nameOf = (c: Ctx, id: RatId): string => c.state.rats[id]?.name ?? 'The rat';
export const say = (c: Ctx, text: string | null): boolean => {
  if (text) c.ui().toast(text);
  return !text;
};
const HIT: NavHit = { pos: new Vector3(), normal: new Vector3(), surface: 'bedding' };
/** What a place in the room is made of, for the ear. */
export const surfaceAt = (c: Ctx, p: Vector3, zone: Where): SurfaceKind =>
  c.world.project(p, zone, HIT, 0.12) ? HIT.surface : zone === 'cage' ? 'bedding' : zone === 'bed' ? 'fabric' : zone === 'floor' ? 'floor' : 'wood';
/** A short sound of a hand at work. */
export function sound(c: Ctx, id: SoundEvent['id'], at: Vector3, gain: number, surface: SurfaceKind = 'bedding'): void {
  c.bus.emit('sound', { id, pos: [at.x, at.y, at.z], gain, pitch: 1, surface });
}
export function* wait(seconds: number): Task {
  let t = 0;
  while (t < seconds) t += yield;
}
/** Wait until something is so, but never longer than `most` seconds. */
export function* until(done: () => boolean, most: number): Task {
  let t = 0;
  while (t < most && !done()) t += yield;
}

const view = new Vector3();
/** A direction in the camera's level frame: right, up, forward. */
export function level(c: Ctx, right: number, up: number, forward: number, out: Vector3): Vector3 {
  const y = c.rig.now.yaw,
    s = Math.sin(y),
    k = Math.cos(y);
  return out.set(right * k - forward * s, up, -right * s - forward * k);
}
export const fromEye = (c: Ctx, right: number, up: number, forward: number, out: Vector3): Vector3 => {
  level(c, right, up, forward, view);
  return out.copy(c.stage.camera.position).add(view);
};
