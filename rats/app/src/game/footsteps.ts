import type * as THREE from 'three';
import type { BehaviourId, Bus, RatId, RatRuntime, RatView, SoundEvent, SurfaceKind } from '../core/types';

/** Paws heard further away than this are lost in the room tone; the small sounds of the mouth and tongue sooner. */
const EAR = 2.6,
  NEAR = 1.7;

/** What can be heard for as long as a rat is at it, told to the mixer again every `BEAT` seconds. */
const BUSY: Partial<Record<BehaviourId, readonly [SoundEvent['id'], number]>> = {
  sniff: ['sniff', 0.55],
  groomFace: ['groom', 0.8],
  groomFlank: ['groom', 0.7],
  allogroom: ['groom', 0.7],
  drink: ['lap', 0.8],
};
const BEAT = 0.3;

/** Bodies moving about in what they lie on: how loud, and the shortest and longest wait between two rustles. */
const STIR: Partial<Record<BehaviourId, readonly [number, number, number]>> = {
  nest: [0.8, 0.45, 1.3],
  wrestle: [0.6, 0.4, 1.5],
  pin: [0.35, 0.7, 2.2],
  stretch: [0.3, 1, 3],
  flop: [0.45, 2, 6],
};
/** Settling down gives one soft rustle. */
const SETTLES = new Set<BehaviourId>(['sleepCurl', 'sleepPile', 'sleepFlat', 'rest', 'huddle']);

interface Feet {
  down: [boolean, boolean, boolean, boolean];
  air: boolean;
  hands: boolean;
  rest: number;
  fall: number;
  act: BehaviourId;
  beat: number;
  stir: number;
}

/** Paws, landings and the small sounds of a busy rat, taken from what its body is really doing on screen. */
export class Footsteps {
  private readonly feet = new Map<RatId, Feet>();
  private readonly e: SoundEvent = { id: 'step', pos: [0, 0, 0], gain: 1, pitch: 1 };
  private seed = 0x51f2a7;

  constructor(private readonly bus: Bus) {}

  update(dt: number, camera: THREE.Camera, runtimes: ReadonlyMap<RatId, RatRuntime>, views: ReadonlyMap<RatId, RatView>): void {
    for (const id of this.feet.keys()) if (!runtimes.has(id)) this.feet.delete(id);
    for (const [id, rt] of runtimes) {
      const paws = views.get(id)?.paws,
        b = rt.body;
      if (!paws) continue;
      let f = this.feet.get(id);
      if (!f)
        this.feet.set(
          id,
          (f = { down: [true, true, true, true], air: false, hands: false, rest: 0, fall: 0, act: rt.act.id, beat: this.rnd() * BEAT, stir: 1 }),
        );
      const far = b.pos.distanceTo(camera.position),
        weight = Math.min(1.6, rt.rat.weight / 0.3);
      this.walk(dt, f, rt, paws, far < EAR, weight);
      this.busy(dt, f, rt, far < NEAR, weight);
    }
  }

  private walk(dt: number, f: Feet, rt: RatRuntime, paws: readonly boolean[], near: boolean, weight: number): void {
    const b = rt.body,
      air = b.mode === 'air',
      wheel = b.mode === 'wheel';
    f.rest -= dt;
    if (air) f.fall = Math.max(f.fall, -b.vy);
    // From a hop off the shelf to a jump down from the bed.
    else if (f.air && near) this.play('land', b, Math.sqrt(weight) * (0.18 + 0.32 * Math.min(1.8, f.fall)), b.surface);
    if (!air) f.fall = 0;
    f.air = air;
    // In the hands or on the shoulder paws are silent.
    const walks = (b.mode === 'ground' || b.mode === 'climb' || wheel) && Math.abs(b.speed) + Math.abs(b.turn) * 0.05 > 0.03;
    for (let i = 0; i < 4; i++) {
      const was = f.down[i]!,
        now = paws[i]!;
      f.down[i] = now;
      if (!now || was || !walks || !near || f.rest > 0) continue;
      f.rest = 0.035;
      const pace = wheel ? 0.2 : 0.22 + Math.min(0.6, Math.abs(b.speed) * 0.9);
      this.play('step', b, Math.sqrt(weight) * pace * (i < 2 ? 0.8 : 1), wheel ? 'plastic' : b.surface);
    }
  }

  private busy(dt: number, f: Feet, rt: RatRuntime, near: boolean, weight: number): void {
    const b = rt.body,
      act = rt.act.id,
      soft = b.surface === 'bedding' || b.surface === 'fabric';
    const began = act !== f.act,
      size = Math.sqrt(weight);
    f.act = act;
    const hands = b.mode === 'held' || b.mode === 'ride';
    if (hands !== f.hands) {
      f.hands = hands;
      // Your sleeve as it is taken up, and what it is set down in.
      if (near) this.play('rustle', b, 0.35, hands || !soft ? 'fabric' : b.surface);
    }
    if (!near || (b.mode !== 'ground' && !hands)) return;
    const on = BUSY[act];
    if (on && (f.beat -= dt) <= 0) {
      f.beat = BEAT;
      this.play(on[0], b, on[1] * size * (0.7 + 0.3 * rt.act.power), undefined);
    }
    const s = STIR[act];
    if (s && soft) {
      if (began) f.stir = s[1] * this.rnd();
      if ((f.stir -= dt) <= 0) {
        f.stir = s[1] + (s[2] - s[1]) * this.rnd();
        this.play('rustle', b, s[0] * size * (0.6 + 0.4 * this.rnd()), b.surface);
      }
    } else if (began && soft && SETTLES.has(act)) this.play('rustle', b, 0.3 * size, b.surface);
  }

  private rnd(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** One event is reused: whoever listens takes from it what it needs at once. */
  private play(id: SoundEvent['id'], b: RatRuntime['body'], gain: number, surface: SurfaceKind | undefined): void {
    const { e } = this,
      p = e.pos!;
    p[0] = b.pos.x;
    p[1] = b.pos.y + 0.02;
    p[2] = b.pos.z;
    e.id = id;
    e.gain = gain;
    e.surface = surface;
    this.bus.emit('sound', e);
  }
}
