import * as THREE from 'three';
import type { Act, BehaviourId, Morph, RatRuntime } from '../../core/types';
import { hash, spring } from './math';
import { C, F, N, paw, type Pose } from './pose';
import type { Rig } from './rig';

/** What an action sees. All points are in the rat's model space (adult-sized metres: +Z nose, +Y up, +X left, ground at y 0). */
export class Ctx {
  /** Seconds since the action began (runs smoothly between simulation steps), frame time, and planned length. */
  t = 0;
  dt = 0;
  dur = Infinity;
  /** The same clock from a random starting point: what drifts and twitches by this never repeats from one run, or one rat, to the next. */
  get u(): number {
    return this.t + this.start;
  }
  private start = 0;
  id: BehaviourId = 'idle';
  /** -1 right, +1 left (drawn at random when the mind leaves it at 0). */
  side = 1;
  power = 0.6;
  holding: Act['holding'] = null;
  /** Point being worked on or looked at. */
  hasLook = false;
  readonly look = new THREE.Vector3(0, 0.03, 0.2);
  /** For C.fold: a point of the head (head axes, from the head joint) and where it should touch, on the hips or flank (as in the standing rat). */
  readonly tip = new THREE.Vector3(0, -0.0262, 0.0501);
  readonly mark = new THREE.Vector3(0.04, 0.045, -0.03);
  /** For C.mouth: the middle of what the teeth are to close on or to lay down, from their tips (head axes). Nothing: the tips themselves. */
  readonly bitten = new THREE.Vector3();
  /** The other rat: its ground point, nose direction, middle of the skull and skin of the back (RatView.headPos, backPos). */
  hasPartner = false;
  readonly pPos = new THREE.Vector3();
  readonly pFwd = new THREE.Vector3(0, 0, 1);
  readonly pHead = new THREE.Vector3();
  readonly pBack = new THREE.Vector3();
  /** Gravity direction, body speed (body units / s, signed), turn rate, vertical speed in the air. */
  readonly down = new THREE.Vector3(0, -1, 0);
  speed = 0;
  turn = 0;
  vy = 0;
  air = false;
  mood: RatRuntime['mood'] = { fear: 0, joy: 0, arousal: 0.4, sleepiness: 0 };
  morph!: Morph;
  /** Senior stiffness and lack of coordination, 0..1. */
  stiff = 0;
  clumsy = 0;
  /** Free memory of the running action, cleared when it begins. */
  readonly m = new Float64Array(32);
  private seed = 1;
  begin(id: BehaviourId, seed: number, side: number): void {
    this.id = id;
    this.seed = seed;
    this.t = 0;
    this.m.fill(0);
    this.start = 997 * this.rnd(98);
    this.side = side || (this.rnd(99) < 0.5 ? -1 : 1);
  }
  /** Fixed random number k of this run of the action, 0..1. */
  rnd(k: number): number {
    return hash(this.seed * 31 + k * 101);
  }
  /** A value that follows its target softly (critically damped); uses two memory slots. The first call starts on the target. */
  soft(slot: number, target: number, omega: number): number {
    if (this.t === 0) this.m[slot] = target;
    return spring(this.m, slot, target, omega, this.dt);
  }
  /** Step sequencer in memory slots 0-3 (phase, time in it, its length, how many so far). Returns the phase; next() gives the coming [phase, length]. */
  seq(first: number, length: number, next: (phase: number, n: number) => number): number {
    const m = this.m;
    if (m[2] === 0) {
      m[0] = first;
      m[2] = length;
    }
    m[1]! += this.dt;
    if (m[1]! >= m[2]!) {
      m[1]! -= m[2]!;
      m[3]!++;
      m[2] = Math.max(0.02, next(m[0]!, m[3]!));
      m[0] = this.after;
    }
    return m[0]!;
  }
  /** Set by a next() callback: the phase to go to. */
  after = 0;
  vary(k: number, a: number, b: number): number {
    return a + (b - a) * this.rnd(k);
  }
}
export type ActFn = (c: Ctx, p: Pose) => void;
/** ease: seconds to settle into the action from whatever came before. */
export interface ActDef {
  pose: ActFn;
  ease: number;
}

/** The standing rat every action starts from. */
export function restPose(rig: Rig): Pose {
  const p = new Float64Array(N);
  p[C.look] = 0.9;
  p[C.sniff] = 0.45;
  p[C.idle] = 1;
  p[C.breath] = 1;
  p[C.tailHold] = 0.12;
  p[C.whisk] = 0.05;
  const names = ['fingers_l', 'fingers_r', 'toes_l', 'toes_r'];
  names.forEach((n, i) => {
    const at = rig.info.joints.find(j => j.name === n)!.at,
      o = paw(i);
    p[o + F.x] = p[o + F.sx] = at[0];
    p[o + F.y] = at[1];
    p[o + F.z] = p[o + F.sz] = at[2];
    p[o + F.hy] = -0.02;
    p[o + F.hz] = 0.05;
  });
  return p;
}
