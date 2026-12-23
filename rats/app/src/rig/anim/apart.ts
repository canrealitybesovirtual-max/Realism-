import * as THREE from 'three';
import type { BehaviourId, RatRuntime } from '../../core/types';
import type { Frame } from './gait';
import { clamp } from './math';
import { C, F, paw, type Pose } from './pose';
import { bone } from './rig';

const PELVIS = bone('pelvis'),
  S1 = bone('spine1'),
  S2 = bone('spine2'),
  S3 = bone('spine3'),
  S4 = bone('spine4'),
  NECK = bone('neck'),
  HEAD = bone('head');

/** The soft parts of a rat as balls: the joint that carries them, where from it (standing rat, m), and radius with the fur pressed flat. */
const FLESH = [
  { joint: HEAD, at: new THREE.Vector3(0, -0.016, 0.05), r: 0.0085 },
  { joint: HEAD, at: new THREE.Vector3(0, -0.003, 0.022), r: 0.0175 },
  { joint: NECK, at: new THREE.Vector3(0, -0.006, 0.002), r: 0.0225 },
  { joint: S4, at: new THREE.Vector3(0, -0.0115, 0.002), r: 0.027 },
  { joint: S2, at: new THREE.Vector3(0, -0.016, 0), r: 0.031 },
  { joint: PELVIS, at: new THREE.Vector3(0, -0.008, 0.004), r: 0.0315 },
  { joint: PELVIS, at: new THREE.Vector3(0, -0.014, -0.022), r: 0.023 },
] as const;
const PARTS = FLESH.length;
/** The first ball of the back, and the first and last that may be fat or carry a litter. */
const BACK = 2,
  BELLY = 4,
  HIPS = 5;
const ASLEEP: ReadonlySet<BehaviourId> = new Set(['sleepCurl', 'sleepPile', 'sleepFlat', 'huddle', 'nurse']);
/** Sleepers sink into each other's fur this much further (share of the radius). */
const NESTLE = 0.86;

/**
 * What a body can give. Shifts of the trunk (m) along an axis, then turns (rad): the joints that share one, about their parent's x or y.
 * `ease`: how willingly (1 / stiffness, moving the whole body = 1). `most`: how far, either way.
 */
const SHIFTS = [
  { ch: C.hx, x: 1, y: 0, z: 0, ease: 1, lo: -0.028, hi: 0.028 },
  { ch: C.hy, x: 0, y: 1, z: 0, ease: 1, lo: -0.014, hi: 0.055 },
  { ch: C.hz, x: 0, y: 0, z: 1, ease: 0.6, lo: -0.03, hi: 0.03 },
] as const;
const TURNS = [
  { ch: C.rx, joints: [PELVIS], up: true, ease: 110, most: 0.4 },
  { ch: C.ry, joints: [PELVIS], up: false, ease: 110, most: 0.4 },
  { ch: C.lx, joints: [S1, S2], up: true, ease: 130, most: 0.4 },
  { ch: C.ly, joints: [S1, S2], up: false, ease: 130, most: 0.4 },
  { ch: C.ux, joints: [S3, S4], up: true, ease: 130, most: 0.4 },
  { ch: C.uy, joints: [S3, S4], up: false, ease: 130, most: 0.4 },
  { ch: C.nx, joints: [NECK], up: true, ease: 260, most: 0.5 },
  { ch: C.ny, joints: [NECK], up: false, ease: 260, most: 0.5 },
  { ch: C.dx, joints: [HEAD], up: true, ease: 260, most: 0.55 },
  { ch: C.dy, joints: [HEAD], up: false, ease: 260, most: 0.6 },
] as const;
const S = SHIFTS.length,
  T = TURNS.length;
/** How briskly it gives way (1/s), how it eases back once there is room, and how fast it may be bent at most (m/s for a shift, rad/s). */
const YIELD = 45,
  EASE = 3,
  SWAY = 0.5,
  TURN = 9;

const at = new THREE.Vector3(),
  n = new THREE.Vector3(),
  d = new THREE.Vector3(),
  arm = new THREE.Vector3(),
  axis = new THREE.Vector3(),
  inv = new THREE.Quaternion();

/**
 * Keeps the drawn bodies of two rats out of each other. `src/mind/crowd` keeps their places apart; what is left (heads that cross,
 * a wrestle, a heap, one climbing over another) is a matter of posture: trunk, back, neck and head of both give way until fur
 * touches fur. The animator calls, once per frame each: `stance` before the paws are placed, `step` when the trunk is posed
 * (walls come after it and have the last word), and `record` when the pose is final. `backs` is the ground for one that clambers.
 */
export class Apart {
  private readonly give = new Float64Array(S + T);
  /** What was added in this frame, and by how much each turn moves the ball at hand along its way out. */
  private readonly now = new Float64Array(S + T);
  private readonly lever = new Float64Array(T);
  /** Where the flesh lay before the walls had their say, and how far they moved it (world). */
  private readonly before = new Float64Array(PARTS * 3);
  private readonly moved = new Float64Array(PARTS * 3);
  private met = false;
  private alpha = 1;
  constructor(
    private readonly P: readonly THREE.Vector3[],
    private readonly Q: readonly THREE.Quaternion[],
    /** Works out joints from channels again. */
    private readonly spine: (p: Pose) => void,
  ) {}

  /** The paws come along with a trunk that was pushed aside. */
  stance(p: Pose): void {
    for (let i = 0; i < 4; i++) {
      const o = paw(i);
      p[o + F.sx]! += this.give[0]!;
      p[o + F.sz]! += this.give[2]!;
    }
  }

  /**
   * Bend and shift the trunk (channels `p`) away from the mates near by.
   * What it gives is carried from frame to frame, grows while flesh meets flesh and fades when there is room.
   */
  step(rt: RatRuntime, f: Frame, p: Pose, head: number, dt: number, alpha: number): void {
    const { give: g, P, Q } = this,
      fade = Math.exp(-dt * EASE);
    let any = false;
    this.alpha = alpha;
    this.now.fill(0);
    for (let i = 0; i < S + T; i++) {
      g[i] = Math.abs(g[i]!) < 1e-5 ? 0 : g[i]! * fade;
      if (g[i]) any = true;
    }
    if (any) this.pose(p, g);
    any = false;
    const mates = rt.near;
    this.met = !!mates?.length;
    if (!mates?.length) {
      this.moved.fill(0);
      return;
    }
    inv.copy(f.q).invert();
    const fat = stout(rt),
      k = 1 - Math.exp(-dt * YIELD),
      sleepy = ASLEEP.has(rt.act.id);
    for (let i = 0; i < PARTS; i++) {
      const b = FLESH[i]!,
        h = b.joint === HEAD ? head : 1;
      place(i, f, P, Q, head, at);
      // The walls will move it as they did a moment ago.
      at.x += this.moved[i * 3]!;
      at.y += this.moved[i * 3 + 1]!;
      at.z += this.moved[i * 3 + 2]!;
      if (!meets(size(i, head, fat) * f.scale, rt, mates, sleepy, alpha)) continue;
      n.applyQuaternion(inv).multiplyScalar(1 / f.scale);
      at.copy(b.at).multiplyScalar(h).applyQuaternion(Q[b.joint]!).add(P[b.joint]!);
      this.answer(b.joint, k, dt);
      any = true;
    }
    if (any) this.pose(p, this.now);
    for (let i = 0; i < PARTS; i++) place(i, f, P, Q, head, at).toArray(this.before, i * 3);
  }
  private pose(p: Pose, by: Float64Array): void {
    for (let i = 0; i < S; i++) p[SHIFTS[i]!.ch]! += by[i]!;
    for (let i = 0; i < T; i++) p[TURNS[i]!.ch]! += by[S + i]!;
    this.spine(p);
  }

  /**
   * Give way along n (model space, as long as it has to go), for a ball at `at` on `joint`: least work over all shifts and bends
   * that move it, less what the balls before it have already brought about.
   */
  private answer(joint: number, k: number, dt: number): void {
    const { P, Q, lever: l, now } = this,
      deep = n.length();
    if (deep < 1e-6) return;
    n.multiplyScalar(1 / deep);
    let all = 0,
      gone = 0;
    for (let i = 0; i < S; i++) {
      const s = SHIFTS[i]!,
        by = n.x * s.x + n.y * s.y + n.z * s.z;
      all += s.ease * by * by;
      gone += now[i]! * by;
    }
    for (let i = 0; i < T; i++) {
      const t = TURNS[i]!;
      let by = 0;
      for (const j of t.joints) {
        // (Trunk and head are one chain: each joint hangs from the one before it.)
        if (j > joint) break;
        axis.set(t.up ? 1 : 0, t.up ? 0 : 1, 0);
        if (j !== PELVIS) axis.applyQuaternion(Q[j - 1]!);
        by += axis.dot(arm.subVectors(at, P[j]!).cross(n)) / t.joints.length;
      }
      l[i] = by;
      all += t.ease * by * by;
      gone += now[S + i]! * by;
    }
    const go = (deep * k - gone) / Math.max(all, 0.05);
    if (go <= 0) return;
    for (let i = 0; i < S; i++) {
      const s = SHIFTS[i]!;
      this.add(i, s.ease * (n.x * s.x + n.y * s.y + n.z * s.z) * go, SWAY * dt, s.lo, s.hi);
    }
    for (let i = 0; i < T; i++) {
      const t = TURNS[i]!;
      this.add(S + i, t.ease * l[i]! * go, TURN * dt, -t.most, t.most);
    }
  }
  private add(i: number, by: number, most: number, lo: number, hi: number): void {
    const { give: g, now } = this,
      old = g[i]!;
    g[i] = clamp(old + clamp(now[i]! + by, -most, most) - now[i]!, lo, hi);
    now[i]! += g[i]! - old;
  }

  /** Note where this body is now, for the others. */
  record(rt: RatRuntime, f: Frame, head: number): void {
    const w = (rt.flesh ??= new Float64Array(PARTS * 4 + 6)),
      B = rt.body,
      fat = stout(rt);
    for (let i = 0; i < PARTS; i++) {
      place(i, f, this.P, this.Q, head, at);
      w[i * 4] = at.x;
      w[i * 4 + 1] = at.y;
      w[i * 4 + 2] = at.z;
      w[i * 4 + 3] = size(i, head, fat) * f.scale;
      if (!this.met) continue;
      for (let k = 0; k < 3; k++) this.moved[i * 3 + k]! += (w[i * 4 + k]! - this.before[i * 3 + k]! - this.moved[i * 3 + k]!) * 0.5;
    }
    at.lerpVectors(B.prevPos, B.pos, this.alpha).toArray(w, PARTS * 4);
    B.fwd.toArray(w, PARTS * 4 + 3);
  }
}

const stout = (rt: RatRuntime): number => 1 + 0.07 * Math.max(0, rt.morph.fat) + 0.12 * rt.morph.belly;
/** Radius of ball i before the rat is scaled. */
const size = (i: number, head: number, fat: number): number =>
  FLESH[i]!.r * (FLESH[i]!.joint === HEAD ? head : i === BELLY || i === HIPS ? fat : 1);

/** The middle of ball i of this rat, in the world. */
function place(
  i: number,
  f: Frame,
  P: readonly THREE.Vector3[],
  Q: readonly THREE.Quaternion[],
  head: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const b = FLESH[i]!;
  out.copy(b.at);
  if (b.joint === HEAD) out.multiplyScalar(head);
  out.applyQuaternion(Q[b.joint]!).add(P[b.joint]!);
  return out.multiplyScalar(f.scale).applyQuaternion(f.q).add(f.pos);
}
/** Has it turned far since its flesh was noted? */
const turned = (o: RatRuntime, w: Float64Array): boolean => {
  const f = o.body.fwd,
    i = PARTS * 4 + 3;
  return f.x * w[i]! + f.y * w[i + 1]! + f.z * w[i + 2]! < 0.85;
};
/**
 * Is a ball of radius r at `at` in somebody else? `n` = its way out, half of it: the other gives as well.
 * Who is the lower of the two has the floor under it and goes aside instead of down.
 */
function meets(r: number, rt: RatRuntime, mates: readonly RatRuntime[], sleepy: boolean, alpha: number): boolean {
  n.set(0, 0, 0);
  let met = false;
  for (const o of mates) {
    const w = o.flesh;
    // Not drawn for a while (out of sight): nobody knows how it lies there.
    if (!w || turned(o, w)) continue;
    // (Whose turn is still to come in this frame has moved on since its flesh was noted.)
    const { prevPos: b0, pos: b1 } = o.body,
      mx = at.x - (b0.x + (b1.x - b0.x) * alpha - w[PARTS * 4]!),
      my = at.y - (b0.y + (b1.y - b0.y) * alpha - w[PARTS * 4 + 1]!),
      mz = at.z - (b0.z + (b1.z - b0.z) * alpha - w[PARTS * 4 + 2]!);
    const soft = sleepy && ASLEEP.has(o.act.id) ? NESTLE : 1;
    const u = rt.mount || o.mount ? null : rt.body.up;
    let deep = 0;
    for (let k = 0; k < PARTS * 4; k += 4) {
      const x = mx - w[k]!,
        y = my - w[k + 1]!,
        z = mz - w[k + 2]!,
        sum = (r + w[k + 3]!) * soft,
        l2 = x * x + y * y + z * z;
      if (l2 >= sum * sum) continue;
      const l = Math.sqrt(l2),
        over = sum - l;
      if (over <= deep) continue;
      deep = over;
      d.set(x, y, z);
      const down = u ? d.dot(u) : 0;
      if (u && down < 0) {
        d.addScaledVector(u, -down);
        const flat = d.length();
        d.multiplyScalar(flat > 1e-5 ? Math.min(over, 0.5 * (Math.sqrt(sum * sum - down * down) - flat)) / flat : 0);
      } else d.multiplyScalar(l > 1e-5 ? (0.5 * over) / l : 0);
    }
    if (deep === 0) continue;
    n.add(d);
    met = true;
  }
  return met;
}

/**
 * The ground as the paws of one that clambers over its mates find it: `y` and `normal` are that of the place (NaN: none there).
 * Returns the height of the back it would step on instead, where there is one within reach of the paw, and writes its slope.
 */
export function backs(rt: RatRuntime, p: THREE.Vector3, y: number, normal: THREE.Vector3): number {
  if (!rt.mount || !rt.near) return y;
  let top = Number.isNaN(y) ? -Infinity : y;
  for (const o of rt.near) {
    const f = o.flesh;
    if (!f) continue;
    for (let k = BACK; k <= HIPS; k++) {
      const x = p.x - f[k * 4]!,
        z = p.z - f[k * 4 + 2]!,
        r = f[k * 4 + 3]! + 0.004,
        h2 = r * r - x * x - z * z;
      if (h2 <= 0) continue;
      const h = Math.sqrt(h2),
        over = f[k * 4 + 1]! + h;
      if (over <= top || Math.abs(over - p.y) > 0.045) continue;
      top = over;
      normal.set(x, h + 0.5 * r, z).normalize();
    }
  }
  return top === -Infinity ? NaN : top;
}
