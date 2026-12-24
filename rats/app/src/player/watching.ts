/**
 * Whom the close view follows: the chosen rat, or else whoever is worth watching and really to be seen, and for long enough that it never feels
 * restless. When all of them are out of sight there is nobody, and the picture shows the cage as a whole until one comes out.
 */
import { Vector3 } from 'three';
import type { BehaviourId, Minds, RatId, RatRuntime, RatView } from '../core/types';
import { WALL } from './reach';
import { smooth } from './rig';
import { FACE, PARTS, partsOf, type Sight } from './sight';

/** What the camera should show. */
export interface Shot {
  /** Middle of the rat, or of two that are together. */ readonly at: Vector3;
  /** Nose direction, level. */ readonly facing: Vector3;
  /** Metres from side to side, and from the ground to the ears. */ width: number;
  height: number;
  /** 0..1 how fast it is going about. */ pace: number;
  /** It gathers for a leap or is in the air: `at` runs ahead to where it comes down, and the picture has room for both ends. */ leap: boolean;
  /** The one it follows is in a hide and cannot be seen: `at` is the way out and `facing` where that looks. */ hidden: boolean;
  /** Nobody is to be seen: the whole cage, then. `at` is still about where one of them is. */ empty: boolean;
  /** Its head, nose, shoulders, middle and rump (see `PARTS`). */ readonly parts: readonly Vector3[];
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
/** Seconds one rat is watched before another may take over, and how close two are that belong in one picture. */
const STAY = 9,
  TOGETHER = 0.2;
/** Share of a rat that must be in view for it to be followed at all, and the least that keeps the view on it. */
const SHOWS = 0.45,
  STILL = 0.3;
/** Seconds the view waits for one that went out of sight. Then it looks elsewhere for a while: longer when that one is in its hide. */
const PATIENCE = 1.8,
  AWAY = 5,
  AT_HOME = 25;
/** Shorter hops are not followed, and how far toward the landing the view goes at once. */
const HOP = 0.1,
  AHEAD = 0.65;
/** Seconds a face in the doorway of the nest box holds the view by itself. */
const PEEP = 8;

export class Watching {
  who: RatId | null = null;
  readonly shot: Shot = {
    at: new Vector3(),
    facing: new Vector3(0, 0, 1),
    width: 0.2,
    height: 0.07,
    pace: 0,
    leap: false,
    hidden: false,
    empty: true,
    parts: PARTS.map(() => new Vector3()),
    chosen: false,
    others: [],
  };
  private since = 0;
  private next = 0;
  /** Seconds the followed one has been out of sight, or little more than a face. */
  private unseen = 0;
  private peeping = 0;
  private clock = 0;
  /** When each of them was last given up. */
  private readonly lost = new Map<RatId, number>();
  private hiding = false;
  /** Somebody has come into view while the whole cage is shown: they are given a moment to make up their mind. */
  private eager = 0;
  private readonly spare: Vector3[] = [];
  private readonly parts = PARTS.map(() => new Vector3());
  private readonly door = new Vector3();
  private readonly way = new Vector3();

  /** Forget whom one was watching, for a fresh look into the cage. */
  reset(): void {
    this.who = null;
    this.lost.clear();
    this.next = this.unseen = this.peeping = 0;
    this.eager = 1;
    this.hiding = false;
  }

  /**
   * `chosen` is followed whatever else goes on; `closer`: because the player picked it to look at, not only because a hand is with it.
   * `eye` is where the camera is now, `top` the height of the roof.
   */
  update(
    dt: number,
    minds: Minds,
    views: ReadonlyMap<RatId, RatView>,
    sight: Sight,
    eye: Vector3,
    top: number,
    chosen: RatId | null,
    closer: boolean,
  ): void {
    const { shot } = this,
      all = minds.runtimes;
    this.since += dt;
    this.clock += dt;
    this.company(minds, views);
    const pick = chosen ? all.get(chosen) : undefined,
      told = pick?.rat.where === 'cage';
    shot.chosen = told && closer;
    let jump = false;
    if (told && this.who !== chosen) {
      this.take(chosen);
      jump = true;
    }
    const now = this.who ? all.get(this.who) : undefined,
      gone = !now || now.rat.where !== 'cage';
    if (!gone) {
      partsOf(now, views.get(this.who!), shot.parts);
      const within = sight.within(now),
        seen = sight.share(eye, shot.parts, shot.others, within ? 2 : PARTS.length),
        // On its way to a new view the camera is not yet where it can see.
        settled = this.since > 2.2;
      this.unseen = seen < STILL ? this.unseen + (settled ? dt : 0) : 0;
      this.peeping = within && seen <= FACE ? this.peeping + dt : 0;
    }
    if (!told && ((gone && this.who) || (this.next -= dt) <= 0)) {
      this.next = 0.5;
      const was = this.who;
      if (was && (this.unseen > PATIENCE || this.peeping > PEEP)) this.lost.set(was, this.clock);
      this.choose(minds, views, sight, top);
      jump ||= this.who !== was;
    }
    const rt = this.who ? all.get(this.who) : undefined;
    shot.empty = !rt;
    if (!rt) {
      this.hiding = shot.hidden = shot.leap = false;
      shot.pace = 0;
      for (const o of all.values())
        if (o.rat.where === 'cage') {
          shot.at.copy(o.body.pos);
          break;
        }
      return;
    }
    if (jump) partsOf(rt, views.get(rt.rat.id), shot.parts);
    this.frame(rt, minds, sight, top, dt, jump, told);
  }

  /** Backs and heads of all that are in the cage. */
  private company(minds: Minds, views: ReadonlyMap<RatId, RatView>): void {
    const { others } = this.shot;
    let n = 0;
    for (const [id, rt] of minds.runtimes) {
      const view = views.get(id);
      if (rt.rat.where !== 'cage' || !view) continue;
      for (let i = 0; i < 2; i++, n++) {
        const p = (others[n] = this.spare[n] ??= new Vector3());
        if (i) view.headPos(p);
        else p.copy(rt.body.pos).y += 0.03;
      }
    }
    others.length = n;
  }
  private take(who: RatId | null): void {
    this.who = who;
    this.since = this.unseen = this.peeping = 0;
    this.hiding = false;
  }

  private choose(minds: Minds, views: ReadonlyMap<RatId, RatView>, sight: Sight, top: number): void {
    let best = 0,
      who: RatId | null = null;
    for (const [id, rt] of minds.runtimes) {
      if (rt.rat.where !== 'cage' || this.clock - (this.lost.get(id) ?? -99) < (sight.within(rt) ? AT_HOME : AWAY)) continue;
      partsOf(rt, views.get(id), this.parts);
      const shows = sight.best(rt, this.parts, top);
      if (shows < SHOWS) continue;
      // Half a rat is less than half as good to look at, a face in a doorway is a promise.
      let s = 0.1 + 1.3 * shows * shows;
      s += ((LIVELY[rt.act.id] ?? 0) + Math.min(0.4, Math.abs(rt.body.speed)) * 0.5) * shows;
      // One that comes up to the wire comes to see you.
      s += 0.9 * smooth(0.2, 0.09, WALL - rt.body.pos.x) * (this.since > 3 ? 1 : 0.2) * shows;
      if (id === this.who) s += this.since < STAY ? 0.9 : 0.35;
      if (s > best) {
        best = s;
        who = id;
      }
    }
    if (who === this.who && who) return;
    if (!this.who && who) {
      // From the whole cage in again only for one that stays out.
      if (++this.eager < 2) {
        this.next = 0.4;
        return;
      }
    } else this.eager = 0;
    this.take(who);
  }

  private frame(rt: RatRuntime, minds: Minds, sight: Sight, top: number, dt: number, jump: boolean, told: boolean): void {
    const { shot } = this,
      s = rt.morph.scale,
      b = rt.body,
      head = shot.parts[0]!;
    // Of a chosen one that is in its hide the way out is shown, for that is where it will be.
    const shut = told && shot.chosen && sight.mouth(b.pos, this.door, this.way);
    if (!shut) this.hiding = false;
    else {
      const shows = sight.best(rt, shot.parts, top);
      this.hiding = this.hiding ? shows < SHOWS : shows < STILL || this.unseen > PATIENCE;
    }
    shot.hidden = this.hiding;
    shot.facing.set(b.fwd.x, 0, b.fwd.z);
    if (this.hiding) {
      shot.at.copy(this.door);
      shot.facing.copy(this.way);
      for (const p of shot.parts) p.copy(this.door).addScaledVector(this.way, 0.01);
    } else {
      shot.at.copy(b.pos).addScaledVector(b.up, 0.032 * s);
      shot.at.y += 0.6 * Math.max(0, head.y - shot.at.y - 0.02 * s);
      // When only its face looks out, the face is the picture.
      if (this.peeping > 0.3) shot.at.lerp(head, 0.7);
      if (shot.facing.lengthSq() < 0.05) shot.facing.set(0, 0, 0);
      else shot.facing.normalize();
    }
    // One that stands up to look about is as tall as it is long.
    let tall = Math.max(0.07 * s, head.y - b.pos.y + 0.025 * s);
    shot.width = 0.2 * s;
    // Where a leap goes is known before it starts: the eyes are there first.
    const to = rt.leap;
    shot.leap = !this.hiding && !!to && to.distanceTo(b.pos) > HOP;
    if (shot.leap) {
      shot.at.lerp(this.door.copy(to!).setY(to!.y + 0.032 * s), AHEAD);
      shot.width += 0.8 * Math.abs(to!.z - b.pos.z);
      tall += 0.6 * Math.abs(to!.y - b.pos.y);
    }
    shot.height += (tall - shot.height) * (jump ? 1 : 1 - Math.exp(-dt * 6));
    // Two that are together belong in one picture.
    if (!shot.chosen && !this.peeping && !shot.leap) {
      let near: RatRuntime | null = null,
        d = TOGETHER;
      for (const o of minds.runtimes.values()) {
        if (o === rt || o.rat.where !== 'cage' || sight.within(o)) continue;
        const e = o.body.pos.distanceTo(b.pos);
        // One much nearer the wire than the other would be out of the picture, and out of focus; so would one on another storey.
        if (e < d && Math.abs(o.body.pos.x - b.pos.x) < 0.07 && Math.abs(o.body.pos.y - b.pos.y) < 0.05) {
          d = e;
          near = o;
        }
      }
      if (near) {
        shot.at.lerp(near.body.pos, 0.5 * (1 - d / TOGETHER));
        shot.width += d * 0.6;
      }
    }
    // In the wheel it runs without getting anywhere.
    const pace = b.mode === 'wheel' ? 0 : Math.min(1, Math.abs(b.speed) / 0.5);
    shot.pace = jump ? pace : shot.pace + (pace - shot.pace) * (1 - Math.exp(-dt * 0.8));
  }
}
