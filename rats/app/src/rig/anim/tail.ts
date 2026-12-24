import * as THREE from 'three';
import type { RatRuntime, Surroundings } from '../../core/types';
import { clamp, eulerQ, lerp, ss } from './math';
import { type Rig, TAIL } from './rig';
import type { Frame } from './gait';

const q = new THREE.Quaternion(),
  held = new THREE.Quaternion(),
  par = new THREE.Quaternion(),
  inv = new THREE.Quaternion();
const d = new THREE.Vector3(),
  at = new THREE.Vector3(),
  from = new THREE.Vector3(),
  slope = new THREE.Vector3();

/** Sharpest bend between two links, and between the pelvis and the first (rad): thirty small vertebrae make curves, never corners. */
export const BEND = 0.64;
export const ROOT = 1.4;
/** Longest step of the simulation (s), and rounds of give and take in each. */
const TICK = 1 / 110,
  ROUNDS = 6;
/** A surface this near is reckoned with before it is touched (m, a grown rat). */
const MARGIN = 0.004;
/** Fastest the muscles swing a link about the one before it, and fastest any of it goes beyond the pace of the body (m/s, a grown rat). */
const SWING = 0.4,
  WHIP = 1;
/** Share of that pace left to it when the rat has settled down, and how long after that it lies where it lies (s). */
const REST = 0.1,
  SLEEP = 2.5;
/** Grip of dry skin on what it lies on. */
const GRIP = 0.5,
  G = 9.8;
/** The most balls of other rats a tail looks out for, how far it may be pressed into their fur (m, a grown rat), and the most surfaces it feels in a step. */
const MATES = 48,
  FUR = 0.002,
  TOUCH = 5 * TAIL;

/** Joints of the thick end that move with the body when the rest sleeps. */
const DOZE = 5;
/** How many links on it looks out for what it has to turn away from. */
const AHEAD = 3;

/** The shape the rat asks of its tail. */
export interface TailPose {
  up: number;
  side: number;
  curl: number;
  curlX: number;
  hold: number;
}

/**
 * The tail as a rod in the world: joints a fixed length apart that bend so far and no further, held in shape by muscle (firm at the root, limp at the tip),
 * drawn by the body, pulled down by gravity, slowed by what it lies on.
 * Lengths, bends and surfaces are settled together, a few rounds a step, so that a push anywhere is shared by the whole tail and comes out as a curve.
 * (Plain arrays, x y z after each other: this runs for every rat in every frame and must leave no garbage.)
 */
export class Tail {
  /** Joints in the world, where they were before this step, and their speed. */
  private readonly p = new Float64Array(3 * TAIL + 3);
  private readonly was = new Float64Array(3 * TAIL + 3);
  private readonly v = new Float64Array(3 * TAIL + 3);
  /** The held direction of each link: in the world, and as a bend of its own joint. What that bend comes to in this step. */
  private readonly want = new Float64Array(3 * TAIL);
  private readonly bent = new Float64Array(3 * TAIL);
  private readonly arc = new Float64Array(3 * TAIL);
  /** How far muscle moved the end of each link in this step, and how hard it still tries (0..1): it does not strain against what will not give. */
  private readonly went = new Float64Array(3 * TAIL);
  private readonly will = new Float64Array(TAIL).fill(1);
  /** Length of each link, how near its end may come to a surface (m), and how easily that end is moved (0..1). */
  private readonly len = new Float64Array(TAIL + 1);
  private readonly thick = new Float64Array(TAIL + 1);
  private readonly ease = new Float64Array(TAIL + 1);
  /** Whether each joint lay on or against something in the last step. */
  private readonly lies = new Uint8Array(TAIL + 1);
  /** Surfaces felt in this step: normal and distance, the joint that feels it, and whether it is the middle of the link before that joint. */
  private readonly face = new Float64Array(4 * TOUCH);
  private readonly by = new Uint8Array(TOUCH);
  private readonly mid = new Uint8Array(TOUCH);
  private faces = 0;
  /** Bodies of other rats within its reach: x, y, z, r. And the way round (x, z) the last joint took at the one it met. */
  private readonly mates = new Float64Array(MATES * 4);
  private near = 0;
  private roundX = 0;
  private roundZ = 0;
  /** The side it takes where nothing else decides: the way it already bends. */
  private lean = 1;
  /** Its foot, now and a frame ago. */
  private readonly foot = new THREE.Vector3();
  private readonly last = new THREE.Vector3();
  /** Rotation of the pelvis in the world, and the direction it gives the first link. */
  private readonly root = new THREE.Quaternion();
  private readonly stem = new THREE.Vector3();
  /** Where its foot has been of late, and how settled the rat is (0..1). */
  private readonly stay = new THREE.Vector3();
  private calm = 0;
  /** How long it has been let go (s), and where its first joints lay when it fell asleep. */
  private idle = 0;
  private readonly bed = new Float64Array(3 * DOZE);
  private ready = false;
  private fresh = false;
  /** How far anything may throw it in this step (m). */
  private most = 0;
  readonly out: THREE.Quaternion[] = Array.from({ length: TAIL }, () => new THREE.Quaternion());

  constructor(private readonly rig: Rig) {}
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
    const { p, v, want, bent, len, thick, rig, foot, root } = this,
      L = f.scale * length;
    for (let i = 1; i <= TAIL; i++) {
      len[i] = rig.tailLen[i - 1]! * L;
      thick[i] = f.scale * Math.max(0.0014, 0.85 * (rig.info.tailRadius[i] ?? 0.0008));
    }
    root.copy(f.q).multiply(qPelvis);
    held.copy(root);
    this.stem.copy(rig.tailDir[0]!).applyQuaternion(held);
    // On its back a rat does not hold its tail in the air: what is up there falls.
    const upright = ss(d.set(0, 1, 0).applyQuaternion(held).y, -0.7, 0.05),
      hold = s.hold * upright;
    // The held shape, link by link, in the world.
    for (let i = 0; i < TAIL; i++) {
      eulerQ(i ? s.curlX : s.up, 0, 0, q);
      // Sideways is along the floor, however the rat lies or sits; only of a tail that hangs straight down its back says which way that is.
      const { x, y, z, w } = held,
        dir = rig.tailDir[i]!;
      d.set(2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w));
      d.addScaledVector(dir, -d.dot(dir));
      d.y += 0.2;
      q.multiply(par.setFromAxisAngle(d.normalize(), i ? s.curl : s.side));
      d.copy(rig.tailDir[i]!)
        .applyQuaternion(q)
        .toArray(bent, 3 * i);
      d.copy(rig.tailDir[i]!)
        .applyQuaternion(held.multiply(q))
        .toArray(want, 3 * i);
    }
    this.last.copy(foot);
    foot.copy(base).multiplyScalar(f.scale).applyQuaternion(f.q).add(f.pos);
    const fresh = (this.fresh = !this.ready);
    if (fresh) {
      this.ready = true;
      this.last.copy(foot);
      foot.toArray(p);
      v.fill(0);
      this.lies.fill(0);
      this.lean = s.side + s.curl < 0 ? -1 : 1;
      this.place(around);
    }
    this.meet(mates, 0.22 * L);
    const tip = d
      .fromArray(p, 3 * TAIL)
      .sub(at.fromArray(p, 3))
      .dot(f.left);
    if (Math.abs(tip) > 0.01) this.lean = Math.sign(tip);
    // A rat that has settled down lets its tail go: it stays as it lies.
    if (fresh) {
      this.stay.copy(foot);
      this.calm = 0;
    }
    this.stay.lerp(foot, 1 - Math.exp(-dt * 3));
    const still = 1 - ss(this.stay.distanceTo(foot) / f.scale, 0.002, 0.008);
    this.calm += (still - this.calm) * (1 - Math.exp(-dt * (still > this.calm ? 1.5 : 12)));
    // Then it sleeps, and costs nothing: only its thick end still goes along with the breathing.
    this.idle = !fresh && this.calm > 0.95 && this.tone(hold) < 0.1 && !(this.idle > SLEEP && this.pressed()) ? this.idle + dt : 0;
    if (this.idle > SLEEP) {
      if (this.idle - dt <= SLEEP) for (let k = 0; k < 3 * DOZE; k++) this.bed[k] = p[k]!;
      v.fill(0);
      for (let i = 0, k = 0; i < DOZE; i++, k += 3) {
        const g = 1 - i / DOZE;
        p[k] = this.bed[k]! + (foot.x - this.bed[0]!) * g;
        p[k + 1] = this.bed[k + 1]! + (foot.y - this.bed[1]!) * g;
        p[k + 2] = this.bed[k + 2]! + (foot.z - this.bed[2]!) * g;
      }
      this.bones();
      return;
    }
    // A tail that has only just come to be is given a moment to find its place first.
    const steps = fresh ? 40 : clamp(Math.ceil(dt / TICK), 1, 5),
      h = fresh ? TICK : Math.min(dt, 0.05) / steps;
    for (let k = 1; k <= steps && h > 0; k++) {
      d.lerpVectors(this.last, foot, k / steps);
      this.step(h, f, hold, upright, ground, around, d.x, d.y, d.z);
    }
    this.bones();
  }

  /** Each bone points along its link: the smallest turn from its parent. */
  private bones(): void {
    const { p, rig, root } = this;
    par.copy(root);
    for (let i = 0; i < TAIL; i++) {
      const o = this.out[i]!;
      d.fromArray(p, 3 * i + 3)
        .sub(at.fromArray(p, 3 * i))
        .normalize();
      o.setFromUnitVectors(rig.tailDir[i]!, d.applyQuaternion(inv.copy(par).invert()));
      par.multiply(o);
    }
  }

  /** Lays a tail that has only just come to be: as it is held, and round what is in its way, always on the side where there is room. */
  private place(around: Surroundings | null): void {
    const { p, want, len, thick } = this;
    // (How far it has turned away from the way it is held, and to which side it likes to.)
    let turned = 0;
    const side = this.lean;
    for (let i = 1, k = 3; i <= TAIL; i++, k += 3) {
      from.fromArray(p, k - 3);
      d.fromArray(want, k - 3);
      let best = Infinity,
        way = turned;
      for (let n = 0; n < TURNS.length && best > 1e-4; n++) {
        const a = turned + side * TURNS[n]!;
        slope.copy(d).applyAxisAngle(UP, a);
        at.copy(from).addScaledVector(slope, len[i]!);
        const { x, y, z } = at;
        let deep = Math.abs(TURNS[n]!) * 1e-5;
        if (around) {
          if (around.push(at, from, thick[i]!)) deep += Math.hypot(at.x - x, at.z - z);
          at.set(x, Math.max(y, around.height(x, y + 0.02, z) + thick[i]!), z);
        }
        if (deep >= best) continue;
        best = deep;
        way = a;
        at.toArray(p, k);
      }
      turned = way;
    }
  }

  private step(
    h: number,
    f: Frame,
    hold: number,
    upright: number,
    ground: boolean,
    around: Surroundings | null,
    x: number,
    y: number,
    z: number,
  ): void {
    const { p, was, v, ease, lies, face, by, went, will } = this;
    was.set(p);
    this.most = this.fresh ? Infinity : WHIP * h * f.scale;
    p[0] = x;
    p[1] = y;
    p[2] = z;
    const drag = Math.exp(-h * (20 + 30 * this.calm)),
      fall = G * h * h;
    for (let i = 1, k = 3; i <= TAIL; i++, k += 3) {
      const loss = lies[i] ? 0.5 : drag;
      p[k]! += v[k]! * loss * h;
      p[k + 1]! += v[k + 1]! * loss * h - fall;
      p[k + 2]! += v[k + 2]! * loss * h;
      ease[i] = lerp(0.1, 1, i / TAIL) * (lies[i] ? 0.6 : 1);
    }
    this.muscle(h, f, hold, upright);
    this.touch(f, ground, around);
    for (let n = 0; n < ROUNDS; n++) {
      this.settle(hold);
      if (n & 1) this.lay();
    }
    this.grip(h, hold);
    this.lay();
    this.slow();
    for (let i = 1, k = 3; i <= TAIL; i++, k += 3) {
      const a = (p[k]! - was[k]!) / h,
        b = (p[k + 1]! - was[k + 1]!) / h,
        c = (p[k + 2]! - was[k + 2]!) / h,
        go = Math.sqrt(a * a + b * b + c * c),
        g = go > 3 ? 3 / go : 1;
      v[k] = a * g;
      v[k + 1] = b * g;
      v[k + 2] = c * g;
    }
    for (let i = 0, k = 0; i < TAIL; i++, k += 3) {
      const a = went[k]!,
        b = went[k + 1]!,
        c = went[k + 2]!,
        // (Of what it asked for, the part that came about.)
        got = a * (p[k + 3]! - was[k + 3]!) + b * (p[k + 4]! - was[k + 4]!) + c * (p[k + 5]! - was[k + 5]!),
        all = a * a + b * b + c * c;
      const to = all > 1e-14 ? clamp(got / all, lerp(0.5, 0.05, Math.sqrt(i / TAIL)), 1) : 1;
      will[i]! += (to - will[i]!) * (1 - Math.exp(-h * (to < will[i]! ? 12 : 3)));
    }
    // What pushes it out of something does not throw it.
    for (let n = 0, e = 0; n < this.faces; n++, e += 4) {
      const k = 3 * by[n]!,
        go = face[e]! * v[k]! + face[e + 1]! * v[k + 1]! + face[e + 2]! * v[k + 2]!;
      if (!lies[by[n]!] || go < 0) continue;
      v[k]! -= go * face[e]!;
      v[k + 1]! -= go * face[e + 1]!;
      v[k + 2]! -= go * face[e + 2]!;
    }
  }

  /**
   * Muscle draws every link toward the held shape: each joint bends as asked from wherever the link before it really points,
   * and the firmer the hold, the more the whole keeps its direction in the world.
   */
  private muscle(h: number, f: Frame, hold: number, upright: number): void {
    const { p, was, want, bent, arc, len, lies, root, rig, will, went } = this;
    let { x: qx, y: qy, z: qz, w: qw } = root,
      px = 0,
      py = 0,
      pz = 0,
      pull = Infinity;
    const swing = SWING * h * f.scale,
      firm = hold * this.tone(hold);
    for (let i = 0, k = 0; i < TAIL; i++, k += 3) {
      // The asked for direction, carried along by the bends so far.
      let x = bent[k]!,
        y = bent[k + 1]!,
        z = bent[k + 2]!,
        a = 2 * (qy * z - qz * y),
        b = 2 * (qz * x - qx * z),
        c = 2 * (qx * y - qy * x),
        tx = x + qw * a + qy * c - qz * b,
        ty = y + qw * b + qz * a - qx * c,
        tz = z + qw * c + qx * b - qy * a;
      arc[k] = tx - px;
      arc[k + 1] = ty - py;
      arc[k + 2] = tz - pz;
      // The thick end is moved by the body; the rest only bends, and is pointed somewhere as far as it is held.
      const near = clamp(1 - i / 4),
        own = i ? 0.6 * firm * clamp(1 + tx * want[k]! + ty * want[k + 1]! + tz * want[k + 2]!) : 0,
        force = Math.max(near, own);
      tx = tx * near + want[k]! * own;
      ty = ty * near + want[k + 1]! * own;
      tz = tz * near + want[k + 2]! * own;
      // What lies on the floor stays lying: muscle that lifts the whole tail has to be asked for.
      if (lies[i] && ty > -0.1 * force) ty -= (ty + 0.1 * force) * clamp(1 - 1.6 * hold) * clamp(i / 3);
      const l = len[i + 1]! / Math.sqrt(tx * tx + ty * ty + tz * tz + 1e-12),
        u = i / (TAIL - 1),
        stiff = lerp(90 - 83 * Math.sqrt(u), 140 - 80 * u, hold) * lerp(0.12, 1, upright),
        m = (1 - Math.exp(-h * stiff)) * will[i]! * force;
      a = (p[k]! + tx * l - p[k + 3]!) * m;
      b = (p[k + 1]! + ty * l - p[k + 4]!) * m;
      c = (p[k + 2]! + tz * l - p[k + 5]!) * m;
      const most = pull + swing,
        go = Math.sqrt(a * a + b * b + c * c),
        g = go > most ? most / go : 1;
      went[k] = a *= g;
      went[k + 1] = b *= g;
      went[k + 2] = c *= g;
      x = p[k + 3]! += a;
      y = p[k + 4]! += b;
      z = p[k + 5]! += c;
      a = x - was[k + 3]!;
      b = y - was[k + 4]!;
      c = z - was[k + 5]!;
      pull = Math.sqrt(a * a + b * b + c * c);
      x -= p[k]!;
      y -= p[k + 1]!;
      z -= p[k + 2]!;
      const e = 1 / Math.sqrt(x * x + y * y + z * z + 1e-12);
      px = x * e;
      py = y * e;
      pz = z * e;
      // On to the next joint: turned by the least that takes this link from its rest to where it points.
      const r = rig.tailDir[i]!;
      a = 2 * (qy * r.z - qz * r.y);
      b = 2 * (qz * r.x - qx * r.z);
      c = 2 * (qx * r.y - qy * r.x);
      x = r.x + qw * a + qy * c - qz * b;
      y = r.y + qw * b + qz * a - qx * c;
      z = r.z + qw * c + qx * b - qy * a;
      a = y * pz - z * py;
      b = z * px - x * pz;
      c = x * py - y * px;
      const w = Math.max(1 + x * px + y * py + z * pz, 0.01),
        n = 1 / Math.sqrt(a * a + b * b + c * c + w * w);
      x = (w * qx + a * qw + b * qz - c * qy) * n;
      y = (w * qy + b * qw + c * qx - a * qz) * n;
      z = (w * qz + c * qw + a * qy - b * qx) * n;
      qw = (w * qw - a * qx - b * qy - c * qz) * n;
      qx = x;
      qy = y;
      qz = z;
    }
  }

  /** How much of the muscle beyond the thick end is at work. */
  private tone(hold: number): number {
    return 1 - this.calm * (1 - ss(hold, 0.45, 0.8));
  }

  /** Notes every surface near a joint or the middle of a link, as the plane it may not cross. Each is looked for from the joint before, which is on the right side of every wall. */
  private touch(f: Frame, ground: boolean, around: Surroundings | null): void {
    const { p, thick, lies } = this,
      m = MARGIN * f.scale;
    this.faces = 0;
    this.roundX = this.roundZ = 0;
    from.fromArray(p);
    for (let i = 1, k = 3; i <= TAIL; i++, k += 3) {
      const r = thick[i]!,
        n = this.faces;
      lies[i] = 0;
      // (What is felt last has the last word: the floor, not a flank that gives.)
      if (this.near) this.part(i, r - FUR * f.scale, m);
      at.fromArray(p, k);
      if (around) {
        if (around.push(at, from, r + m)) this.plane(i, 0, p[k]!, p[k + 1]!, p[k + 2]!, m);
        const y = around.height(at.x, at.y + 0.003 * f.scale, at.z) + r;
        const deep = y - p[k + 1]!;
        if (deep > -m) {
          // Deep in a slope too steep to lie on the way out is back, not up.
          slope.set(0, 1, 0);
          if (deep > 0.005 * f.scale && (around.ground(at, slope), slope.y >= 0.6)) slope.set(0, 1, 0);
          this.note(i, 0, slope.x, slope.y, slope.z, slope.x * p[k]! + slope.y * y + slope.z * p[k + 2]!);
          at.y = Math.max(at.y, y);
        }
        // A link whose ends are both clear can still cut across an edge.
        if (this.faces > n || lies[i - 1]) {
          d.fromArray(p, k - 3)
            .add(at)
            .multiplyScalar(0.5);
          const { x, y: h, z } = d;
          if (around.push(d, from, 0.8 * r + m)) {
            at.copy(d);
            this.plane(i, 1, x, h, z, m);
            at.fromArray(p, k);
            around.push(at, from, r);
          }
        }
        from.copy(at);
      } else if (ground) {
        const { up, pos } = f,
          c = up.dot(pos) + r;
        if (up.dot(at) < c + m) this.note(i, 0, up.x, up.y, up.z, c);
      }
    }
  }
  /** The surface that moved the point (x, y, z) to `at`, which is m further than it had to go. */
  private plane(i: number, mid: number, x: number, y: number, z: number, m: number): void {
    const a = at.x - x,
      b = at.y - y,
      c = at.z - z,
      l = Math.sqrt(a * a + b * b + c * c);
    if (l > 1e-7) this.note(i, mid, a / l, b / l, c / l, (a * at.x + b * at.y + c * at.z) / l - m);
  }
  private note(i: number, mid: number, x: number, y: number, z: number, c: number): void {
    const n = this.faces,
      { face: e, p } = this,
      k = 3 * i;
    if (n === TOUCH) return;
    let on = x * p[k]! + y * p[k + 1]! + z * p[k + 2]!;
    if (mid) on = 0.5 * (on + x * p[k - 3]! + y * p[k - 2]! + z * p[k - 1]!);
    e[4 * n] = x;
    e[4 * n + 1] = y;
    e[4 * n + 2] = z;
    // (Out of something it has got deep into it comes at the pace of a swinging tail as well.)
    e[4 * n + 3] = Math.min(c, on + this.most);
    this.by[n] = i;
    this.mid[n] = mid;
    this.faces = n + 1;
    if (on < c + 0.0008) this.lies[i] = 1;
  }

  /** One round of give and take: surfaces, sharpest bends, lengths. */
  private settle(hold: number): void {
    const { p, len, ease, face, by, mid, arc } = this;
    for (let n = 0, e = 0; n < this.faces; n++, e += 4) {
      const k = 3 * by[n]!,
        x = face[e]!,
        y = face[e + 1]!,
        z = face[e + 2]!;
      let deep = face[e + 3]! - (x * p[k]! + y * p[k + 1]! + z * p[k + 2]!);
      if (mid[n]) {
        deep = 0.5 * (deep + face[e + 3]! - (x * p[k - 3]! + y * p[k - 2]! + z * p[k - 1]!));
        if (deep > 0 && k > 3) {
          p[k - 3]! += x * deep;
          p[k - 2]! += y * deep;
          p[k - 1]! += z * deep;
        }
      }
      if (deep <= 0) continue;
      p[k]! += x * deep;
      p[k + 1]! += y * deep;
      p[k + 2]! += z * deep;
    }
    const soft = this.tone(hold);
    // Bends. The nearer one is to the sharpest there may be, the more it is shared out over the links around it.
    for (let i = 1, k = 3; i < TAIL; i++, k += 3) {
      const a = len[i]!,
        b = len[i + 1]!,
        x0 = p[k]! - p[k - 3]!,
        y0 = p[k + 1]! - p[k - 2]!,
        z0 = p[k + 2]! - p[k - 1]!,
        x1 = p[k + 3]! - p[k]!,
        y1 = p[k + 4]! - p[k + 1]!,
        z1 = p[k + 5]! - p[k + 2]!;
      const c = (x0 * x1 + y0 * y1 + z0 * z1) / (a * b),
        // 0 straight .. 1 as sharp as it goes.
        t = Math.max(0, (1 - c) / (1 - COS)),
        s = t > 1 ? 1 : Math.min(1, soft * (lerp(0.1, 0.012, i / TAIL) + 0.15 * hold) + 0.5 * t * t),
        o = t > 1 ? 1 - Math.sqrt(1 / t) : 1,
        wa = i > 1 ? ease[i - 1]! : 0,
        wm = 4 * ease[i]!,
        wb = ease[i + 1]!,
        g = (s * o) / (wa + wm + wb),
        bend = t > 1 ? 0 : b * (1 - t);
      const x = ((x0 * b) / a + bend * arc[k]! - x1) * g,
        y = ((y0 * b) / a + bend * arc[k + 1]! - y1) * g,
        z = ((z0 * b) / a + bend * arc[k + 2]! - z1) * g;
      if (wa) {
        p[k - 3]! += x * wa;
        p[k - 2]! += y * wa;
        p[k - 1]! += z * wa;
      }
      p[k]! -= 0.5 * x * wm;
      p[k + 1]! -= 0.5 * y * wm;
      p[k + 2]! -= 0.5 * z * wm;
      p[k + 3]! += x * wb;
      p[k + 4]! += y * wb;
      p[k + 5]! += z * wb;
    }
    for (let i = 1, k = 3; i <= TAIL; i++, k += 3) {
      const x = p[k]! - p[k - 3]!,
        y = p[k + 1]! - p[k - 2]!,
        z = p[k + 2]! - p[k - 1]!,
        l = Math.sqrt(x * x + y * y + z * z + 1e-12),
        wa = i > 1 ? ease[i - 1]! : 0,
        wb = ease[i]!,
        g = (len[i]! / l - 1) / (wa + wb);
      p[k]! += x * g * wb;
      p[k + 1]! += y * g * wb;
      p[k + 2]! += z * g * wb;
      if (i === 1) continue;
      p[k - 3]! -= x * g * wa;
      p[k - 2]! -= y * g * wa;
      p[k - 1]! -= z * g * wa;
    }
  }

  /** Dry friction: what lies on something and is hardly moved stays where it was. */
  private grip(h: number, hold: number): void {
    const { p, was, lies } = this,
      most = GRIP * G * h * h * clamp(1.2 - hold);
    for (let i = 1, k = 3; i <= TAIL; i++, k += 3) {
      if (!lies[i]) continue;
      const x = p[k]! - was[k]!,
        z = p[k + 2]! - was[k + 2]!,
        go = Math.sqrt(x * x + z * z),
        g = go > most ? most / go : 1;
      p[k]! -= x * g;
      p[k + 2]! -= z * g;
    }
  }

  /**
   * However far it has to go, it gets there at the pace of a swinging tail: round what is in the way, or for a moment, when that throws it about, through it.
   * Behind a rat that rests nothing hurries: where there is no good place for it, a tail settles for the one it has.
   */
  private slow(): void {
    const { p, was } = this,
      most = this.most * lerp(1, REST, this.calm),
      x = p[0]! - was[0]!,
      y = p[1]! - was[1]!,
      z = p[2]! - was[2]!;
    for (let turn = 1; turn < 3; turn++) {
      let far = 0;
      for (let k = 3; k <= 3 * TAIL; k += 3)
        far = Math.max(far, (p[k]! - was[k]! - x) ** 2 + (p[k + 1]! - was[k + 1]! - y) ** 2 + (p[k + 2]! - was[k + 2]! - z) ** 2);
      const s = most / Math.sqrt(far);
      if (!(s * turn < 1)) return;
      for (let k = 3; k <= 3 * TAIL; k += 3) {
        p[k] = lerp(was[k]! + x, p[k]!, s);
        p[k + 1] = lerp(was[k + 1]! + y, p[k + 1]!, s);
        p[k + 2] = lerp(was[k + 2]! + z, p[k + 2]!, s);
      }
      if (turn > 1) this.faces = 0;
      this.lay();
    }
  }

  /** Lays it out link by link from the root: every length exact, no bend too sharp, and within that on the right side of every surface. */
  private lay(): void {
    const { p, len, face, by, mid, faces } = this;
    let ax = this.stem.x,
      ay = this.stem.y,
      az = this.stem.z,
      n = 0;
    for (let i = 1, k = 3; i <= TAIL; i++, k += 3) {
      const X = p[k - 3]!,
        Y = p[k - 2]!,
        Z = p[k - 1]!,
        l = len[i]!,
        most = i > 1 ? BEND : ROOT,
        C = Math.cos(most),
        S = Math.sin(most);
      let x = p[k]! - X,
        y = p[k + 1]! - Y,
        z = p[k + 2]! - Z,
        g = 1 / Math.sqrt(x * x + y * y + z * z + 1e-12);
      x *= g;
      y *= g;
      z *= g;
      while (n < faces && by[n]! < i) n++;
      for (let turn = 0; turn < 3; turn++) {
        // (What the next links feel counts as well: a curve has to begin before the wall.)
        for (let j = n; j < faces && by[j]! < i + AHEAD; j++) {
          if (mid[j] && by[j]! > i) continue;
          const e = 4 * j,
            u = face[e]!,
            v = face[e + 1]!,
            w = face[e + 2]!,
            c = u * x + v * y + w * z;
          let m = (face[e + 3]! - (u * X + v * Y + w * Z)) / (mid[j] ? 0.5 * l : l);
          if (m > 0 && by[j]! > i) continue;
          // No steeper toward it than the links after this one can still turn away from it.
          if (m < 0 && !mid[j]) {
            const near = (1 + m * BEND) * EASE;
            m = near < -BEND * EASE ? -1 : near * BEND * EASE - EASE * Math.sqrt(1 - near * near);
          }
          if (c >= m) continue;
          // Up to the surface, on along it the way it went.
          const o = Math.min(m, 1);
          g = Math.sqrt(Math.max(1 - o * o, 0) / Math.max(1 - c * c, 1e-9));
          x = u * o + (x - u * c) * g;
          y = v * o + (y - v * c) * g;
          z = w * o + (z - w * c) * g;
        }
        const c = ax * x + ay * y + az * z;
        if (c >= C) break;
        g = S / Math.sqrt(Math.max(1 - c * c, 1e-9));
        x = ax * C + (x - ax * c) * g;
        y = ay * C + (y - ay * c) * g;
        z = az * C + (z - az * c) * g;
      }
      g = 1 / Math.sqrt(x * x + y * y + z * z);
      ax = x * g;
      ay = y * g;
      az = z * g;
      p[k] = X + ax * l;
      p[k + 1] = Y + ay * l;
      p[k + 2] = Z + az * l;
    }
  }

  /** Whether another rat has come to lie on it. */
  private pressed(): boolean {
    const { p, mates: m, thick } = this;
    for (let j = 0; j < 4 * this.near; j += 4)
      for (let i = DOZE; i <= TAIL; i++) {
        const k = 3 * i;
        if ((p[k]! - m[j]!) ** 2 + (p[k + 1]! - m[j + 1]!) ** 2 + (p[k + 2]! - m[j + 2]!) ** 2 < Math.max(0, m[j + 3]! + thick[i]! - 3 * FUR) ** 2)
          return true;
      }
    return false;
  }

  /** Notes the bodies of the others that lie within its reach. */
  private meet(mates: readonly RatRuntime[] | undefined, reach: number): void {
    this.near = 0;
    if (!mates) return;
    const m = this.mates,
      { x, y, z } = this.foot;
    for (const o of mates) {
      const w = o.flesh;
      if (!w) continue;
      for (let k = 0; k < 28 && this.near < MATES; k += 4) {
        const far = reach + w[k + 3]!;
        if ((w[k]! - x) ** 2 + (w[k + 1]! - y) ** 2 + (w[k + 2]! - z) ** 2 > far * far) continue;
        for (let j = 0; j < 4; j++) m[this.near * 4 + j] = w[k + j]!;
        this.near++;
      }
    }
  }
  /** Round or over the body of another rat, not through it. All joints that meet one go round it on the same side. */
  private part(i: number, r: number, margin: number): void {
    const { p, mates: m } = this,
      k = 3 * i;
    let deep = -margin,
      at = -1;
    for (let j = 0; j < 4 * this.near; j += 4) {
      const x = p[k]! - m[j]!,
        y = p[k + 1]! - m[j + 1]!,
        z = p[k + 2]! - m[j + 2]!,
        R = m[j + 3]! + r,
        d2 = x * x + y * y + z * z;
      if (d2 >= (R - deep) * (R - deep)) continue;
      deep = R - Math.sqrt(d2);
      at = j;
    }
    if (at < 0) {
      this.roundX *= 0.6;
      this.roundZ *= 0.6;
      return;
    }
    const X = m[at]!,
      Y = m[at + 1]!,
      Z = m[at + 2]!,
      R = m[at + 3]! + r;
    let x = p[k]! - X,
      y = p[k + 1]! - Y,
      z = p[k + 2]! - Z,
      far = R;
    // Lying lower than its middle there is no way down: the floor is there. It slides aside along it.
    if (y < 0.35 * R) {
      far = Math.sqrt(R * R - Math.min(y * y, 0.98 * R * R));
      x = x / R + 0.8 * this.roundX;
      z = z / R + 0.8 * this.roundZ;
      y = 0;
      if (x * x + z * z < 1e-4) x = 0.1 * this.lean;
    }
    const l = 1 / Math.sqrt(x * x + y * y + z * z);
    x *= l;
    y *= l;
    z *= l;
    if (!y) {
      this.roundX = x;
      this.roundZ = z;
    }
    this.note(i, 0, x, y, z, x * X + y * Y + z * Z + far);
  }
}
const UP = new THREE.Vector3(0, 1, 0),
  TURNS = [0, 0.3, -0.3, 0.6, -0.6];
const COS = Math.cos(BEND),
  EASE = 1 / Math.sqrt(1 + BEND * BEND);
