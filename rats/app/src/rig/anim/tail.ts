import * as THREE from 'three';
import type { Surroundings } from '../../core/types';
import { clamp, eulerQ, lerp, limitQ, ss } from './math';
import { bone, type Rig, TAIL } from './rig';
import type { Frame } from './gait';

const q = new THREE.Quaternion(),
  dq = new THREE.Quaternion(),
  held = new THREE.Quaternion(),
  par = new THREE.Quaternion(),
  inv = new THREE.Quaternion();
const d = new THREE.Vector3(),
  t = new THREE.Vector3(),
  old = new THREE.Vector3(),
  prevHeld = new THREE.Vector3(),
  prevDir = new THREE.Vector3(),
  slope = new THREE.Vector3(),
  side = new THREE.Vector3(),
  from = new THREE.Vector3(),
  asked = new THREE.Vector3(),
  tried = new THREE.Vector3(),
  g = new THREE.Vector3();
/** How far beyond its end a link feels for a wall (m, a grown rat). */
const AHEAD = 0.035;
/** Fastest a link swings about the one before it (m/s), and how small a step friction swallows (m), a grown rat. */
const SWING = 0.4,
  STICK = 0.0015;
/** How strongly a link takes its own direction again when the one before it has been bent right round: a tail does not lie in a ring. */
const UNWIND = 0.5;
const FLOPPY = 1 / 110,
  UP = new THREE.Vector3(0, 1, 0);

/** The shape the rat asks of its tail. */
export interface TailPose {
  up: number;
  side: number;
  curl: number;
  curlX: number;
  hold: number;
}

/** Tail as a hanging chain in the world: muscle holds a shape (firm at the root, limp at the tip), the rest is inertia, gravity and the ground. */
export class Tail {
  private readonly p: THREE.Vector3[] = [];
  private readonly vel: THREE.Vector3[] = [];
  private readonly want: THREE.Vector3[] = [];
  readonly out: THREE.Quaternion[] = [];
  /** There is a floor for it to lie on: in the world around it, or else the plane under the body. */
  private lies = false;
  private ready = false;
  /** The side it takes round an obstacle: the way it already bends. */
  private lean = 1;
  /** World height of what each joint would come down on. */
  private readonly under = new Float64Array(TAIL + 1);
  private around: Surroundings | null = null;
  /** How far the joint before has just moved: the next one is drawn along by it. */
  private pull = 0;
  /** The same for its root, in one step. */
  private haul = 0;
  /** Rotation of the pelvis in the world, and how far each joint bends in any direction (rad). */
  private readonly root = new THREE.Quaternion();
  private readonly reach: Float64Array;
  /** How near the middle of each link's end may come to a surface: most of the tail's own thickness there (m). */
  private readonly thick: Float64Array;
  /** How far each link has turned aside for a wall ahead (-1..1, along it one way or the other). */
  private readonly veer = new Float64Array(TAIL);
  /** Where each link last wanted to go in a step (m), and how much it is in two minds (0..1). */
  private readonly went = Array.from({ length: TAIL }, () => new THREE.Vector3());
  private readonly torn = new Float64Array(TAIL);
  /** The side each link has taken at the last thing it met head on. */
  private readonly turned = new Float64Array(TAIL);
  /** How far beyond its usual limits each joint is bent by what is in its way (1 = not at all). */
  private readonly give = new Float64Array(TAIL).fill(1);
  /** The last joint done, on the right side of every wall. */
  private readonly sure = new THREE.Vector3();
  /** 1 the right way up .. 0 on its back. */
  private upright = 1;
  /** The first joints fold far enough for a tail to lie flat behind a rat that sits upright. */
  private readonly lim: Float64Array[];
  constructor(private readonly rig: Rig) {
    const first = bone('tail1');
    this.lim = Array.from({ length: TAIL }, (_, i) => rig.lim[first + i]!.map((l, k) => (i < 4 && k < 4 ? 2.3 * l : l)));
    this.reach = Float64Array.from(this.lim, (l) => Math.min(-l[0]!, l[1]!, -l[2]!, l[3]!));
    this.thick = Float64Array.from({ length: TAIL }, (_, i) => Math.max(0.0012, 0.75 * (rig.info.tailRadius[i + 1] ?? 0.0008)));
    for (let i = 0; i <= TAIL; i++) {
      this.p.push(new THREE.Vector3());
      this.vel.push(new THREE.Vector3());
    }
    for (let i = 0; i < TAIL; i++) {
      this.out.push(new THREE.Quaternion());
      this.want.push(new THREE.Vector3());
    }
  }
  reset(): void {
    this.ready = false;
  }

  /** base: tail root joint, qPelvis: pelvis rotation, both model space. ground: whether the plane under the body is there to lie on. */
  update(
    dt: number,
    f: Frame,
    base: THREE.Vector3,
    qPelvis: THREE.Quaternion,
    s: TailPose,
    length: number,
    ground: boolean,
    around: Surroundings | null,
  ): void {
    const L = f.scale * length,
      p = this.p;
    this.around = around;
    held.copy(f.q).multiply(qPelvis);
    this.root.copy(held);
    // On its back a rat does not hold its tail in the air: what is up there falls.
    const hold = s.hold * (this.upright = ss(d.set(0, 1, 0).applyQuaternion(held).y, -0.7, 0.05));
    // The held shape, joint by joint, in the world.
    for (let i = 0; i < TAIL; i++) {
      const bend = i === 0 ? 1 : 0;
      held.multiply(eulerQ(s.up * bend + s.curlX * (i > 0 ? 1 : 0), s.side * bend + s.curl * (i > 0 ? 1 : 0), 0, q));
      this.want[i]!.copy(this.rig.tailDir[i]!).applyQuaternion(held);
    }
    old.copy(p[0]!);
    p[0]!.copy(base).multiplyScalar(f.scale).applyQuaternion(f.q).add(f.pos);
    this.haul = old.distanceTo(p[0]!);
    const fresh = !this.ready;
    if (fresh) {
      this.ready = true;
      for (let i = 0; i < TAIL; i++) {
        p[i + 1]!.copy(p[i]!).addScaledVector(this.want[i]!, this.rig.tailLen[i]! * L);
        this.vel[i + 1]!.set(0, 0, 0);
      }
    }
    this.lies = ground || !!around;
    const tip = d.subVectors(p[TAIL]!, p[1]!).dot(f.left);
    if (Math.abs(tip) > 0.01) this.lean = Math.sign(tip);
    // A tail that has only just come to be is given a moment to find its place first.
    const steps = fresh ? 40 : clamp(Math.ceil(dt / FLOPPY), 1, 5),
      h = fresh ? FLOPPY : Math.min(dt, 0.05) / steps;
    this.haul = fresh ? Infinity : this.haul / steps;
    for (let k = 0; k < steps && h > 0; k++) this.step(h, f, L, hold, ground);
    // Each bone points along its link: the smallest turn from its parent.
    par.copy(f.q).multiply(qPelvis);
    for (let i = 0; i < TAIL; i++) {
      const o = this.out[i]!;
      d.subVectors(p[i + 1]!, p[i]!).normalize();
      o.setFromUnitVectors(this.rig.tailDir[i]!, d.applyQuaternion(inv.copy(par).invert()));
      limitQ(o, this.lim[i]!, this.give[i]!);
      par.multiply(o);
    }
  }

  /** Looked for a little above, so that a joint that has just sunk in still finds the surface. */
  private feel(i: number, f: Frame): void {
    const q = this.p[i]!;
    this.under[i] = this.around!.height(q.x, q.y + 0.01 * f.scale, q.z);
  }

  private step(h: number, f: Frame, L: number, hold: number, ground: boolean): void {
    const p = this.p,
      a0 = this.around;
    this.sure.copy(p[0]!);
    this.pull = this.haul;
    prevDir.copy(this.rig.tailDir[0]!).applyQuaternion(this.root);
    prevHeld.copy(this.want[0]!);
    for (let i = 0; i < TAIL; i++) {
      const a = p[i]!,
        b = p[i + 1]!,
        u = this.vel[i + 1]!,
        want = this.want[i]!,
        x = i / (TAIL - 1);
      const r = 1.15 * this.thick[i]! * f.scale,
        len = this.rig.tailLen[i]! * L,
        // Lying on something it does not whip about.
        lying = this.lies ? clamp(1 - this.over(i + 1, b, f, r) / 0.004) : 0;
      old.copy(b);
      u.multiplyScalar(Math.exp(-h * (14 + 60 * lying)));
      u.addScaledVector(g.set(0, -9.8, 0), h * 0.9);
      b.addScaledVector(u, h);
      // Follow the held bend from wherever the joint before it really points.
      if (i === 0) t.copy(want);
      else
        t.copy(want)
          .applyQuaternion(dq.setFromUnitVectors(prevHeld, prevDir))
          .lerp(want, Math.max(hold * 0.6, UNWIND * ss(-prevDir.dot(prevHeld), -0.5, 0.65)))
          .normalize();
      if (ground && i > 0 && f.up.y > 0.8) {
        // What lies on the floor stays lying: muscle that lifts the whole tail has to be asked for.
        const up = t.dot(f.up),
          lie = clamp(1 - (this.over(i, a, f, r) - 0.004) / 0.02) * clamp(1 - hold * 1.6);
        if (up > -0.12) t.addScaledVector(f.up, (-0.12 - up) * lie * clamp(i / 3)).normalize();
      }
      const stiff = lerp(lerp(90, 7, Math.pow(x, 0.6)), lerp(140, 60, x), hold) * lerp(0.12, 1, this.upright);
      if (a0) this.steer(i, h, t, a, old, f, len, r);
      b.lerp(t.multiplyScalar(len).add(a), 1 - Math.exp(-h * stiff));
      if (a0) this.feel(i + 1, f);
      let met = false;
      if (this.lies) {
        const y = this.over(i + 1, b, f, r);
        if (y < 0) {
          met = true;
          const up = this.lift(b, -y, f);
          d.subVectors(b, old);
          d.addScaledVector(up, -d.dot(up));
          b.addScaledVector(d, -(1 - Math.exp(-h * 30)));
        }
      }
      this.rest(b, old, h, f, met);
      this.flex(i, d.subVectors(b, a).normalize());
      b.copy(a).addScaledVector(d, len);
      if (a0) {
        // What is solid has the last word, even over how far a joint likes to bend.
        if (this.fit(i, b, a, f, r, len)) this.turned[i]! *= 1 - h;
        else met = true;
        this.calm(i, b, a, old, h, f, r, len);
        d.subVectors(b, a).normalize();
        this.give[i] = clamp(Math.acos(clamp(d.dot(prevDir), -1, 1)) / this.reach[i]!, 1, 3.4);
      }
      u.subVectors(b, old).multiplyScalar(1 / h);
      if (met) u.multiplyScalar(0.5);
      else if (u.lengthSq() > 9) u.setLength(3);
      prevHeld.copy(want);
      prevDir.copy(d);
    }
  }
  /** Where two places are equally good a link would go to and fro between them: one that turns back on itself stays where it lay, while it can. */
  private calm(i: number, b: THREE.Vector3, a: THREE.Vector3, was: THREE.Vector3, h: number, f: Frame, r: number, len: number): void {
    const last = this.went[i]!;
    side.subVectors(b, was);
    if (side.dot(last) < -1e-7) this.torn[i] = Math.min(1, this.torn[i]! + 0.35);
    else this.torn[i]! *= Math.exp(-h * 1.5);
    last.copy(side);
    if (this.torn[i]! < 0.3) return;
    d.subVectors(was, a).normalize();
    if (d.dot(prevDir) < Math.cos(Math.min(3, this.reach[i]! * this.give[i]! + 0.1))) return;
    side.copy(a).addScaledVector(d, len);
    tried.copy(side);
    if (!this.clear(i, tried, f, r) || tried.distanceTo(side) < 0.0005 + 0.0025 * this.torn[i]!) this.sure.copy(b.copy(side));
  }
  /** What touches the floor sticks a little and creeps to rest, and no link swings faster than muscle and gravity move it. */
  private rest(b: THREE.Vector3, was: THREE.Vector3, h: number, f: Frame, touches: boolean): void {
    const go = side.subVectors(b, was).length(),
      most = SWING * h * f.scale + this.pull,
      stick = touches ? STICK * f.scale : 0,
      k = go > most ? most / go : go < stick ? go / stick : 1;
    this.pull = go * k;
    if (k < 1) b.copy(was).addScaledVector(side, k);
  }
  /** No sharper a bend from the link before (prevDir) than the joint likes. */
  private flex(i: number, to: THREE.Vector3): void {
    const most = this.reach[i]!,
      k = to.dot(prevDir);
    if (k > Math.cos(most)) return;
    to.addScaledVector(prevDir, -k);
    const l = to.length();
    if (l > 1e-5) to.multiplyScalar(Math.sin(most) / l).addScaledVector(prevDir, Math.cos(most));
  }
  /** How much of the way from a along g, a little off the wall, is shut off by something else (0..1). */
  private shut(a: THREE.Vector3, off: THREE.Vector3, along: THREE.Vector3, way: number, r: number): number {
    from.copy(a).addScaledVector(off, 2 * r).addScaledVector(along, way);
    asked.copy(from);
    return this.around!.push(from, this.sure, r) ? Math.min(1, from.distanceTo(asked) / Math.abs(way)) : 0;
  }
  /** The bend round a corner begins well before it: a link from a that wants to go toward `to` and would meet a wall not far ahead turns to run along it. */
  private steer(i: number, h: number, to: THREE.Vector3, a: THREE.Vector3, was: THREE.Vector3, f: Frame, len: number, r: number): void {
    const far = AHEAD * f.scale;
    side.copy(a).addScaledVector(to, len + far);
    g.copy(side);
    if (!this.around!.push(side, this.sure, r)) return;
    side.sub(g);
    // (What presses it down, the round underside of a tunnel, shuts the way just as much: there is a floor below.)
    const down = Math.max(0, -side.y);
    side.y = 0;
    const flat = side.length();
    if (flat < 1e-5) return;
    const deep = flat + down;
    side.multiplyScalar(1 / flat);
    const into = Math.max(0, -to.dot(side));
    // Along the wall, whichever way it already goes and there is room: not on into the corner.
    g.set(side.z, 0, -side.x);
    let along = to.dot(g) + (0.3 * g.dot(from.subVectors(was, a))) / len + 0.1 * this.lean * g.dot(f.left) + 0.5 * this.veer[i]!;
    along += 2 * (this.shut(a, side, g, -len - far, r) - this.shut(a, side, g, len + far, r));
    // It makes up its mind about a side and stays with it.
    const s = (this.veer[i]! += ((along < 0 ? -1 : 1) * clamp(deep / far) * into - this.veer[i]!) * (1 - Math.exp(-h * 14))),
      k = Math.abs(s);
    to.addScaledVector(side, k)
      .addScaledVector(g, s)
      .normalize();
  }
  /**
   * Finds the end b of joint i a place outside everything, at its full length from a; True when it was in nothing.
   * What it is in decides how far off it lies, and it goes on along that the way it went.
   */
  private fit(i: number, b: THREE.Vector3, a: THREE.Vector3, f: Frame, r: number, len: number): boolean {
    let free = true;
    for (let n = 0; n < 9; n++) {
      asked.copy(b);
      if (!this.clear(i, b, f, r) && !this.across(b, a, r)) break;
      free = false;
      const deep = side.subVectors(b, asked).length();
      if (deep < 0.0003) break;
      side.multiplyScalar(1 / deep);
      const off = clamp(d.subVectors(b, a).dot(side), -len, len);
      d.addScaledVector(side, -d.dot(side));
      // Meeting it nearly head on, it keeps to the side it has once chosen; between two walls it may have to go back the other way.
      g.set(side.z, 0, -side.x);
      const flat = g.length();
      if (flat > 0.1) {
        g.multiplyScalar(1 / flat);
        const on = d.dot(g) / len,
          way = (on + 0.6 * this.turned[i]! + 0.05 * this.lean * g.dot(f.left) < 0 ? -1 : 1) * (n < 6 ? 1 : -1);
        if (n < 6 || deep > 0.001) this.turned[i] = way;
        if (on * way < 0.3) d.addScaledVector(g, (0.3 * way - on) * len);
      }
      if (d.lengthSq() < 1e-12) d.copy(f.left);
      d.setLength(Math.sqrt(len * len - off * off));
      b.copy(a).addScaledVector(side, off).add(d);
    }
    this.sure.copy(b);
    // One that still has not got out counts, for the next joint, as being where it should be.
    if (!free) this.clear(i, this.sure, f, r);
    return free;
  }
  /** A link whose ends are both clear can still cut across an edge: then its end moves until its middle is clear as well. */
  private across(b: THREE.Vector3, a: THREE.Vector3, r: number): boolean {
    if (!this.around) return false;
    tried.addVectors(a, b).multiplyScalar(0.5);
    from.copy(tried);
    if (!this.around.push(tried, this.sure, 0.8 * r)) return false;
    b.addScaledVector(tried.sub(from), 2);
    return true;
  }
  /** Takes the end b of joint i out of the floor and, above all, out of walls, back to the side the tail comes from. True when it was in something. */
  private clear(i: number, b: THREE.Vector3, f: Frame, r: number): boolean {
    from.copy(this.sure);
    let hit = false;
    // Where a round side comes down to the floor, one pushes it into the other: out of the wedge in a few steps.
    for (let n = 0; n < 4; n++) {
      const wall = this.around?.push(b, from, r) ?? false,
        y = this.lies ? this.over(i + 1, b, f, r) : 0,
        sunk = y < -0.0004;
      if (!wall && !sunk) break;
      hit = true;
      if (!sunk) break;
      this.lift(b, -y, f);
    }
    return hit;
  }
  /** Brings a point up out of the ground by y: straight up, or back out of a slope too steep to lie on. Returns the way it went. */
  private lift(b: THREE.Vector3, y: number, f: Frame): THREE.Vector3 {
    const a = this.around;
    if (a && y > 0.005 * f.scale) {
      a.ground(b, slope);
      if (slope.y < 0.6) {
        b.addScaledVector(slope, y * slope.y);
        return slope;
      }
    }
    const up = a ? UP : f.up;
    b.addScaledVector(up, y);
    return up;
  }
  /** Height of joint i, now at q, over the ground, less its thickness r. */
  private over(i: number, q: THREE.Vector3, f: Frame, r: number): number {
    return (this.around ? q.y - this.under[i]! : d.subVectors(q, f.pos).dot(f.up)) - r;
  }
}
