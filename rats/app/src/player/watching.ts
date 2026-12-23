/** Whom the close view follows: the chosen rat, or else whoever is worth watching, and for long enough that it never feels restless. */
import { Vector3 } from 'three';
import type { BehaviourId, Minds, RatId, RatRuntime, RatView } from '../core/types';
import { WALL, type CageSpace } from './reach';
import { smooth } from './rig';

/** What the camera should show. */
export interface Shot {
  /** Middle of the rat, or of two that are together. */ readonly at: Vector3;
  /** Nose direction, level. */ readonly facing: Vector3;
  /** Metres from side to side, and from the ground to the ears. */ width: number;
  height: number;
  /** 0..1 how fast it is going about. */ pace: number;
  /** Nobody is in sight: this is where they hide. */ hidden: boolean;
  /** Chosen by the player. */ chosen: boolean;
  /** Backs and heads of everybody in the cage, for keeping clear of. */ readonly others: Vector3[];
}

/** Worth more than sitting about. */
const LIVELY: Partial<Record<BehaviourId, number>> = {
  eat: 0.5,
  drink: 0.5,
  groomFace: 0.45,
  groomFlank: 0.45,
  scratch: 0.45,
  rearUp: 0.5,
  climb: 0.35,
  dig: 0.55,
  carry: 0.6,
  nest: 0.5,
  stretch: 0.5,
  yawn: 0.6,
  wrestle: 0.9,
  pin: 0.9,
  pinned: 0.9,
  chase: 0.6,
  popcorn: 0.8,
  wheel: 0.7,
  chew: 0.4,
  allogroom: 0.7,
  groomed: 0.7,
  beg: 0.6,
  spin: 0.8,
  stand: 0.7,
  jump: 0.5,
  pressLever: 0.8,
  fetch: 0.8,
  nurse: 0.7,
  peek: 0.5,
  sniff: 0.3,
  walk: 0.25,
  sleepCurl: 0.1,
  sleepPile: 0.2,
  sleepFlat: 0.1,
};
/** Seconds one rat is watched before another may take over. */
const STAY = 9,
  TOGETHER = 0.2;

export class Watching {
  who: RatId | null = null;
  readonly shot: Shot = {
    at: new Vector3(),
    facing: new Vector3(0, 0, 1),
    width: 0.2,
    height: 0.07,
    pace: 0,
    hidden: true,
    chosen: false,
    others: [],
  };
  private since = 0;
  private next = 0;
  private unseen = 0;
  private readonly spare: Vector3[] = [];
  private readonly head = new Vector3();

  /** Forget whom one was watching, for a fresh look into the cage. */
  reset(): void {
    this.who = null;
    this.next = 0;
  }

  /** `chosen` is followed whatever else goes on; `closer`: because the player picked it to look at, not only because a hand is with it. */
  update(dt: number, minds: Minds, views: ReadonlyMap<RatId, RatView>, space: CageSpace, chosen: RatId | null, closer: boolean): void {
    const { shot } = this,
      all = minds.runtimes;
    this.since += dt;
    let n = 0;
    for (const [id, rt] of all) {
      const view = views.get(id);
      if (rt.rat.where !== 'cage' || !view) continue;
      for (let i = 0; i < 2; i++, n++) {
        const p = (shot.others[n] = this.spare[n] ??= new Vector3());
        if (i) view.headPos(p);
        else p.copy(rt.body.pos).y += 0.03;
      }
    }
    shot.others.length = n;
    const pick = chosen ? all.get(chosen) : undefined;
    const told = pick?.rat.where === 'cage';
    shot.chosen = told && closer;
    if (told) {
      this.who = chosen;
      this.since = 0;
    }
    const now = this.who ? all.get(this.who) : undefined,
      gone = !now || now.rat.where !== 'cage';
    this.unseen = !gone && this.inside(now, space) ? this.unseen + dt : 0;
    if (!told && (gone || (this.next -= dt) <= 0)) {
      this.next = 0.5;
      this.choose(minds, space, gone);
    }
    const rt = this.who ? all.get(this.who) : undefined;
    if (!rt) {
      shot.hidden = true;
      shot.pace = 0;
      return;
    }
    this.frame(rt, views.get(rt.rat.id), minds, space, dt, gone);
  }

  private choose(minds: Minds, space: CageSpace, gone: boolean): void {
    let best = -1,
      who: RatId | null = null;
    for (const [id, rt] of minds.runtimes) {
      if (rt.rat.where !== 'cage') continue;
      const den = this.den(rt, space);
      // At the hole of the nest box there is at least a face to see.
      let s = den === null ? 1.2 : den === 'nestBox' ? 0.35 : 0;
      s += (LIVELY[rt.act.id] ?? 0) + Math.min(0.4, rt.body.speed) * 0.5;
      // One that comes up to the wire comes to see you.
      const visit = smooth(0.2, 0.09, WALL - rt.body.pos.x) * (this.since > 3 ? 1 : 0.2);
      s += 0.9 * visit;
      if (id === this.who) s += this.since < STAY && this.unseen < 1.5 ? 0.9 : 0.35;
      if (s > best) {
        best = s;
        who = id;
      }
    }
    if (who === this.who && !gone) return;
    this.who = who;
    this.since = 0;
    this.unseen = 0;
  }

  private frame(rt: RatRuntime, view: RatView | undefined, minds: Minds, space: CageSpace, dt: number, jump: boolean): void {
    const { shot } = this,
      s = rt.morph.scale,
      b = rt.body;
    shot.at.copy(b.pos).addScaledVector(b.up, 0.032 * s);
    // One that stands up to look about is as tall as it is long.
    let tall = 0.07 * s;
    if (view) {
      view.headPos(this.head);
      tall = Math.max(tall, this.head.y - b.pos.y + 0.025 * s);
      shot.at.y += 0.6 * Math.max(0, this.head.y - shot.at.y - 0.02 * s);
    }
    shot.height += (tall - shot.height) * (jump ? 1 : 1 - Math.exp(-dt * 6));
    shot.facing.set(b.fwd.x, 0, b.fwd.z);
    if (shot.facing.lengthSq() < 0.05) shot.facing.set(0, 0, 0);
    else shot.facing.normalize();
    const den = this.den(rt, space);
    shot.hidden = den !== null;
    // The nest box has its hole toward the room; of a rat in the tunnel there is little to see from this side.
    shot.width = den === 'tunnel' && !shot.chosen ? 0.6 : 0.2 * s;
    // Two that are together belong in one picture.
    if (!shot.chosen && !shot.hidden) {
      let near: RatRuntime | null = null,
        d = TOGETHER;
      for (const o of minds.runtimes.values()) {
        if (o === rt || o.rat.where !== 'cage' || this.inside(o, space)) continue;
        const e = o.body.pos.distanceTo(b.pos);
        // One much nearer the wire than the other would be out of the picture, and out of focus.
        if (e < d && Math.abs(o.body.pos.x - b.pos.x) < 0.07) {
          d = e;
          near = o;
        }
      }
      if (near) {
        shot.at.lerp(near.body.pos, 0.5 * (1 - d / TOGETHER));
        shot.width += d * 0.6;
      }
    }
    const pace = Math.min(1, Math.abs(b.speed) / 0.5);
    shot.pace = jump ? pace : shot.pace + (pace - shot.pace) * (1 - Math.exp(-dt * 0.8));
  }

  /** In the nest box or the tunnel. */
  private inside(rt: RatRuntime, space: CageSpace): boolean {
    return this.den(rt, space) !== null;
  }
  private den(rt: RatRuntime, space: CageSpace): 'nestBox' | 'tunnel' | null {
    const p = rt.body.pos;
    for (const o of space.placed) {
      if (o.kind !== 'nestBox' && o.kind !== 'tunnel') continue;
      for (const b of o.boxes) {
        const x = (p.x - b.x) * b.c - (p.z - b.z) * b.s,
          z = (p.x - b.x) * b.s + (p.z - b.z) * b.c;
        if (Math.abs(x) < b.hx && Math.abs(z) < b.hz && p.y < b.y + b.hy * 0.8) return o.kind;
      }
    }
    return null;
  }
}
