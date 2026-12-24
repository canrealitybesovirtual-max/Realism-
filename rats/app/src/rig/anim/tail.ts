import * as THREE from 'three';
import type { RatRuntime, Surroundings } from '../../core/types';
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
  kept = new THREE.Vector3(),
  g = new THREE.Vector3();
/** How far beyond its end a link feels for a wall (m, a grown rat). */
const AHEAD = 0.035;
/** Fastest a link swings about the one before it and the tip about the root (m/s), and how small a step friction swallows (m), a grown rat. */
const SWING = 0.4,
  WHIP = 0.9,
  STICK = 0.0015;
/** How strongly a link takes its own direction again when the one before it has been bent right round: a tail does not lie in a ring. */
const UNWIND = 0.5;
/** How far it may wind round before that is too much (rad). */
const WOUND = 2.4;
/** The turn from one direction to another, seen from above (rad); links that stand on end have none. */
const yaw = (a: THREE.Vector3, b: THREE.Vector3): number => {
  const x = a.z * b.x - a.x * b.z,
    y = a.x * b.x + a.z * b.z;
  return x * x + y * y < 0.01 ? 0 : Math.atan2(x, y);
};
const FLOPPY = 1 / 110,
  UP = new THREE.Vector3(0, 1, 0);

/** The most balls of other rats a tail looks out for, and how far it may be pressed into their fur (m, a grown rat). */
const MATES = 48,
  FUR = 0.002;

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
  /** This step (s), the length of the link at hand and how near its end may come to things (m). */
  private h = 0;
  private len = 0;
  private r = 0;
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
  /** How far the links so far have wound round to one side (rad, seen from above). */
  private wound = 0;
  /** The last joint done, on the right side of every wall. */
  private readonly sure = new THREE.Vector3();
  /** Bodies of other rats within its reach: x, y, z, r. And the way round the last joint took at the one it met. */
  private readonly mates = new Float64Array(MATES * 4);
  private near = 0;
  private readonly by = new THREE.Vector3();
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
    mates: readonly RatRuntime[] | undefined,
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
    this.meet(mates, 0.22 * L);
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
    this.h = h;
    this.sure.copy(p[0]!);
    this.pull = this.haul;
    this.by.set(0, 0, 0);
    this.wound = 0;
    prevDir.copy(this.rig.tailDir[0]!).applyQuaternion(this.root);
    prevHeld.copy(this.want[0]!);
    for (let i = 0; i < TAIL; i++) {
      const a = p[i]!,
        b = p[i + 1]!,
        u = this.vel[i + 1]!,
        want = this.want[i]!,
        x = i / (TAIL - 1);
      this.r = 1.15 * this.thick[i]! * f.scale;
      const len = (this.len = this.rig.tailLen[i]! * L),
        // Lying on something it does not whip about.
        lying = this.lies ? clamp(1 - this.over(i + 1, b, f) / 0.004) : 0;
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
          lie = clamp(1 - (this.over(i, a, f) - 0.004) / 0.02) * clamp(1 - hold * 1.6);
        if (up > -0.12) t.addScaledVector(f.up, (-0.12 - up) * lie * clamp(i / 3)).normalize();
      }
      const stiff = lerp(lerp(90, 7, Math.pow(x, 0.6)), lerp(140, 60, x), hold) * lerp(0.12, 1, this.upright);
      // Wound up as far as a tail goes, it runs on straight.
      const on = this.wound * yaw(prevDir, t) > 0 ? ss(Math.abs(this.wound), WOUND, WOUND + 1.6) : 0;
      if (on > 0) t.lerp(prevDir, on).normalize();
      if (a0) this.steer(i, t, a, old, f);
      b.lerp(t.multiplyScalar(len).add(a), 1 - Math.exp(-h * (stiff + 60 * on)));
      if (a0) this.feel(i + 1, f);
      let met = false;
      if (this.lies) {
        const y = this.over(i + 1, b, f);
        if (y < 0) {
          met = true;
          const up = this.lift(b, -y, f);
          d.subVectors(b, old);
          d.addScaledVector(up, -d.dot(up));
          b.addScaledVector(d, -(1 - Math.exp(-h * 30)));
        }
      }
      const most = Math.min(SWING * h * f.scale + this.pull, WHIP * h * f.scale + this.haul);
      this.rest(b, old, most, f, met);
      this.flex(i, d.subVectors(b, a).normalize());
      b.copy(a).addScaledVector(d, len);
      const mate = this.near > 0 && i > 0 && this.part(i, b, a, f);
      if (a0) {
        // What is solid has the last word, even over how far a joint likes to bend.
        if (this.fit(i, b, a, f)) this.turned[i]! *= 1 - h;
        else met = true;
        if (!mate) this.calm(i, b, a, old, f);
        // (Out of a coil it may slip faster.)
        this.linger(i, b, a, old, most * (1 + 3 * ss(Math.abs(this.wound), 1.4, 3)), f);
        d.subVectors(b, a).normalize();
        this.give[i] = clamp(Math.acos(clamp(d.dot(prevDir), -1, 1)) / this.reach[i]!, 1, 3.4);
      }
      u.subVectors(b, old).multiplyScalar(1 / h);
      if (met) u.multiplyScalar(0.5);
      else if (u.lengthSq() > 9) u.setLength(3);
      if (i > 0) this.wound += yaw(prevDir, d);
      prevHeld.copy(want);
      prevDir.copy(d);
    }
  }
  /** Notes the bodies of the others that lie within its reach. */
  private meet(mates: readonly RatRuntime[] | undefined, reach: number): void {
    this.near = 0;
    if (!mates) return;
    const m = this.mates,
      o = this.p[0]!;
    for (const x of mates) {
      const w = x.flesh;
      if (!w) continue;
      for (let k = 0; k < 28 && this.near < MATES; k += 4) {
        const far = reach + w[k + 3]!;
        if ((w[k]! - o.x) ** 2 + (w[k + 1]! - o.y) ** 2 + (w[k + 2]! - o.z) ** 2 > far * far) continue;
        for (let j = 0; j < 4; j++) m[this.near * 4 + j] = w[k + j]!;
        this.near++;
      }
    }
  }
  /** Round or over the body of another rat, not through it. All joints that meet one go round it on the same side. True when it met one. */
  private part(i: number, b: THREE.Vector3, a: THREE.Vector3, f: Frame): boolean {
    const len = this.len,
      thin = this.r - FUR * f.scale,
      m = this.mates;
    let met = false;
    for (let n = 0; n < 2; n++) {
      let deep = 0,
        at = 0;
      for (let k = 0; k < this.near * 4; k += 4) {
        const R = m[k + 3]! + thin,
          x = b.x - m[k]!,
          y = b.y - m[k + 1]!,
          z = b.z - m[k + 2]!,
          d2 = x * x + y * y + z * z;
        if (d2 >= R * R) continue;
        const over = R - Math.sqrt(d2);
        if (over > deep) {
          deep = over;
          at = k;
        }
      }
      if (deep < 1e-4) break;
      met = true;
      side.set(b.x - m[at]!, b.y - m[at + 1]!, b.z - m[at + 2]!);
      const R = m[at + 3]! + thin;
      // Lying lower than its middle there is no way down: the floor is there. It slides aside along it.
      if (side.y < 0.35 * R) {
        const flat = Math.sqrt(R * R - Math.min(side.y * side.y, 0.98 * R * R));
        g.set(side.x, 0, side.z).multiplyScalar(1 / R).addScaledVector(this.by, 0.8);
        if (g.lengthSq() < 1e-4) g.copy(f.left).multiplyScalar(this.lean);
        g.normalize();
        this.by.copy(g);
        // From where it is, along that way, to the edge.
        const x = side.x * g.x + side.z * g.z;
        b.addScaledVector(g, Math.sqrt(Math.max(0, flat * flat - side.x * side.x - side.z * side.z + x * x)) - x);
      } else b.addScaledVector(side.normalize(), deep);
      b.sub(a).setLength(len).add(a);
    }
    if (!met) {
      this.by.multiplyScalar(0.6);
      return false;
    }
    d.subVectors(b, a).normalize();
    this.give[i] = clamp(Math.acos(clamp(d.dot(prevDir), -1, 1)) / this.reach[i]!, 1, 3.4);
    return true;
  }
  /** Where two places are equally good a link would go to and fro between them: one that turns back on itself stays where it lay, while it can. */
  private calm(i: number, b: THREE.Vector3, a: THREE.Vector3, was: THREE.Vector3, f: Frame): void {
    const { h, len } = this;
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
    if (!this.clear(i, tried, f) || tried.distanceTo(side) < 0.0005 + 0.0025 * this.torn[i]!) this.sure.copy(b.copy(side));
  }
  /** A place far from where the joint was is not jumped to: it goes there at the pace of a swinging tail, as long as there is air on the way. */
  private linger(i: number, b: THREE.Vector3, a: THREE.Vector3, was: THREE.Vector3, most: number, f: Frame): void {
    const len = this.len;
    const go = b.distanceTo(was);
    if (go <= most) return;
    tried.lerpVectors(was, b, most / go).sub(a);
    if (tried.lengthSq() < 0.09 * len * len) return;
    kept.copy(tried.setLength(len).add(a));
    if (this.clear(i, tried, f) && tried.distanceTo(kept) > 0.0015 * f.scale) return;
    if (this.across(tried.copy(kept), a)) return;
    this.sure.copy(b.copy(kept));
  }
  /** What touches the floor sticks a little and creeps to rest, and no link swings faster than muscle and gravity move it. */
  private rest(b: THREE.Vector3, was: THREE.Vector3, most: number, f: Frame, touches: boolean): void {
    const go = side.subVectors(b, was).length(),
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
  private shut(a: THREE.Vector3, off: THREE.Vector3, along: THREE.Vector3, way: number): number {
    const r = this.r;
    from.copy(a).addScaledVector(off, 2 * r).addScaledVector(along, way);
    asked.copy(from);
    return this.around!.push(from, this.sure, r) ? Math.min(1, from.distanceTo(asked) / Math.abs(way)) : 0;
  }
  /** The bend round a corner begins well before it: a link from a that wants to go toward `to` and would meet a wall not far ahead turns to run along it. */
  private steer(i: number, to: THREE.Vector3, a: THREE.Vector3, was: THREE.Vector3, f: Frame): void {
    const { h, len } = this;
    const far = AHEAD * f.scale;
    side.copy(a).addScaledVector(to, len + far);
    g.copy(side);
    if (!this.around!.push(side, this.sure, this.r)) return;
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
    along += this.unwind(g);
    along += 2 * (this.shut(a, side, g, -len - far) - this.shut(a, side, g, len + far));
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
  private fit(i: number, b: THREE.Vector3, a: THREE.Vector3, f: Frame): boolean {
    const len = this.len;
    let free = true;
    for (let n = 0; n < 9; n++) {
      asked.copy(b);
      if (!this.clear(i, b, f) && !this.across(b, a)) break;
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
          way = (on + 0.6 * this.turned[i]! + 0.05 * this.lean * g.dot(f.left) + this.unwind(g) < 0 ? -1 : 1) * (n < 6 ? 1 : -1);
        if (n < 6 || deep > 0.001) this.turned[i] = way;
        if (on * way < 0.3) d.addScaledVector(g, (0.3 * way - on) * len);
      }
      if (d.lengthSq() < 1e-12) d.copy(f.left);
      d.setLength(Math.sqrt(len * len - off * off));
      b.copy(a).addScaledVector(side, off).add(d);
    }
    this.sure.copy(b);
    // One that still has not got out counts, for the next joint, as being where it should be.
    if (!free) this.clear(i, this.sure, f);
    return free;
  }
  /** A link whose ends are both clear can still cut across an edge: then its end moves until its middle is clear as well. */
  private across(b: THREE.Vector3, a: THREE.Vector3): boolean {
    if (!this.around) return false;
    tried.addVectors(a, b).multiplyScalar(0.5);
    from.copy(tried);
    if (!this.around.push(tried, this.sure, 0.8 * this.r)) return false;
    b.addScaledVector(tried.sub(from), 2);
    return true;
  }
  /** Takes the end b of joint i out of the floor and, above all, out of walls, back to the side the tail comes from. True when it was in something. */
  private clear(i: number, b: THREE.Vector3, f: Frame): boolean {
    from.copy(this.sure);
    let hit = false;
    // Where a round side comes down to the floor, one pushes it into the other: out of the wedge in a few steps.
    for (let n = 0; n < 4; n++) {
      const wall = this.around?.push(b, from, this.r) ?? false,
        y = this.lies ? this.over(i + 1, b, f) : 0,
        sunk = y < -0.0004;
      if (!wall && !sunk) break;
      hit = true;
      if (!sunk) break;
      this.lift(b, -y, f);
    }
    return hit;
  }
  /** How much rather a link that is wound up would go along `way` than back (-1..1). */
  private unwind(way: THREE.Vector3): number {
    const w = this.wound;
    return Math.abs(w) < 1.5 ? 0 : -Math.sign(w * yaw(prevDir, way)) * ss(Math.abs(w), 1.5, WOUND + 1);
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
  private over(i: number, q: THREE.Vector3, f: Frame): number {
    return (this.around ? q.y - this.under[i]! : d.subVectors(q, f.pos).dot(f.up)) - this.r;
  }
}
