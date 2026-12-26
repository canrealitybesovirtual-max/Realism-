import { Vector3 } from 'three';
import type { BehaviourId, Where } from '../core/types';
import type { Agent } from './agent';
import { CRAWLS, NESTLING } from './family';
import type { Hub } from './hub';
import { wander } from './places';
import { CAGE } from '../world/kinds';
import { makeWay } from './social';
import { clamp, len, ramp, toward } from './util';

const p = new Vector3(),
  q = new Vector3(),
  v = new Vector3(),
  left = new Vector3();

// ─────────────────────────────── bodies
/**
 * A rat as six balls along its back: place ahead of the middle (m) and radius with the fur pressed flat, for a grown one.
 * Skull, neck, chest, belly, hips, rump. They lie `CORE` above the ground.
 */
const AT = [0.082, 0.05, 0.018, -0.018, -0.054, -0.08],
  THICK = [0.014, 0.022, 0.028, 0.033, 0.032, 0.022],
  BALLS = AT.length,
  MID = 3,
  CORE = 0.04;
/** From the middle to the tip of the nose and to the end of the rump. */
const NOSE = 0.1,
  RUMP = 0.1;
/** Sitting up or curled the front of a body reaches less far ahead of its middle. */
const SHORT: Partial<Record<BehaviourId, number>> = {
  groomFace: 0.62,
  groomFlank: 0.62,
  eat: 0.66,
  rearUp: 0.6,
  stand: 0.55,
  beg: 0.55,
  scratch: 0.75,
  rest: 0.86,
  sleepCurl: 0.62,
  sleepPile: 0.66,
  huddle: 0.85,
  brux: 0.86,
};
/** Things two do to each other with their bodies in touch: the story places them, and the animator fits them together. */
const CONTACT: ReadonlySet<BehaviourId> = new Set(['wrestle', 'pin', 'pinned', 'allogroom', 'groomed']);
/** Busy hands: such a rat is not moved aside lightly. */
const ROOTED: ReadonlySet<BehaviourId> = new Set(['eat', 'drink', 'allogroom', 'groomed', 'wrestle', 'pin', 'pinned', 'nurse', 'pressLever']);

/** Where a body lies in this step. */
export class Trunk {
  readonly x = new Float64Array(BALLS);
  readonly y = new Float64Array(BALLS);
  readonly z = new Float64Array(BALLS);
  readonly r = new Float64Array(BALLS);
  /** How far ahead the front reaches, 0..1, following the posture. */
  front = 1;
  /** Half the body's length and a little. */
  reach = 0.1;
  /** How readily it gives way (0 = not at all). */
  give = 1;
  /** How far it may still give in this step (m): what it walked and swept over in turning, and a little. */
  slack = 0;
  /** How much of that its middle may go. A turn that ran into somebody is turned back; it does not throw the whole rat aside. */
  stride = 0;
  /** How far others have shifted it in the last moment (m), and who did. */
  shifted = 0;
  by: Agent | null = null;
  /** The mate it is climbing over, how that lifts and tips it, and whether somebody is climbing over this one. */
  over: Agent | null = null;
  begun = false;
  ridden = false;
  readonly mount = { lift: 0, slope: 0 };
  lay(a: Agent): void {
    const B = a.body,
      // Who comes flying is already where it will land: the others make room for it.
      at = B.mode === 'air' ? a.mover.touchdown : B.pos,
      s = a.size,
      up = CORE * s;
    for (let k = 0; k < BALLS; k++) {
      const l = AT[k]! * s * (AT[k]! > 0 ? this.front : 1);
      this.x[k] = at.x + B.fwd.x * l + B.up.x * up;
      this.y[k] = at.y + B.fwd.y * l + B.up.y * up;
      this.z[k] = at.z + B.fwd.z * l + B.up.z * up;
    }
  }
  begin(a: Agent, dt: number): void {
    const s = a.size,
      m = a.rt.morph,
      stout = 1 + 0.08 * m.fat + 0.12 * m.belly;
    this.front = toward(this.front, a.mover.busy ? 1 : (SHORT[a.act.id] ?? 1), 2.5 * dt);
    this.reach = NOSE * s;
    this.give = readiness(a);
    this.ridden = false;
    this.shifted *= Math.exp(-dt / 0.35);
    // (A blind pup only wriggles, wherever it is pushed from.)
    const blind = a.days < CRAWLS,
      walked = a.body.pos.distanceTo(a.body.prevPos),
      little = (blind ? WRIGGLE : HURRY * s) * dt;
    this.slack = little + (blind ? 0 : Math.min(walked + NOSE * s * a.body.fwd.distanceTo(a.body.prevFwd), 0.02) * 1.2);
    this.stride = little + (blind ? 0 : Math.min(walked, 0.02) * 1.2);
    for (let k = 0; k < BALLS; k++) this.r[k] = THICK[k]! * s * (k === 2 || k === 3 || k === 4 ? stout : 1);
    this.lay(a);
  }
}
/** Does it take part in the pushing at all? */
const solid = (a: Agent): boolean => (a.body.mode === 'ground' || a.body.mode === 'climb' || a.body.mode === 'air') && a.hub.nav(a.zone);
/** A sleeper hardly stirs; one with its paws full stays put; a heavy rat gives less than a light one. */
function readiness(a: Agent): number {
  if (a.body.mode === 'air') return 0;
  const k = a.asleep ? 0.08 : ROOTED.has(a.act.id) ? 0.12 : a.packed ? 0.35 : a.mover.busy ? 1 : 0.5;
  return (k * 0.3) / Math.max(0.05, a.rat.weight);
}

// ─────────────────────────────── keeping them apart
/** Overlap that is left alone (m), and how fast one that is already there is undone (m/s, and per metre of it). */
const SLOP = 0.001,
  EASE = 0.06,
  URGE = 6,
  HURRY = 0.32,
  /** The same for a blind pup. */
  WRIGGLE = 0.03,
  ROUNDS = 4;
/** Overlap allowed between sleepers settled into each other. */
const SNUG = 0.01,
  /** And where one squeezes past another in bed. */
  SQUASH = 0.018;
/** (Length of a body about its middle)^2 / 12 or so: how a push at one end turns it instead of moving it. */
const SPIN = 0.0032;
/** How deep each pair lay in each other after the last step, by their places in the list. */
let was = new Float32Array(0);
let wide = 0;
const near: number[] = [];

/**
 * Two bodies are never in the same place. Whoever runs into another is stopped and slides along it; both give way by weight and
 * by what they are doing, and what one cannot give because of a wall the other has to. An overlap that is already there (two that
 * let go of each other after a pin) is undone at walking speed, so nothing jumps.
 */
export function separate(hub: Hub, dt: number): void {
  const L = hub.list,
    n = L.length;
  if (wide !== n) {
    wide = n;
    if (was.length < n * n) was = new Float32Array(n * n);
    was.fill(0);
  }
  for (const a of L) a.trunk.begin(a, dt);
  company(L);
  near.length = 0;
  for (let i = 1; i < n; i++)
    for (let j = 0; j < i; j++) {
      const a = L[i]!,
        b = L[j]!,
        k = i * n + j;
      if (a.zone !== b.zone || !solid(a) || !solid(b) || !close(a, b)) was[k] = 0;
      // (When they let go of each other, one is over the other's back, or a pup is too big to lie under its mother: that is where the easing apart begins.)
      else if (joined(a, b) || passing(a, b) || brood(a, b)) was[k] = depth(a.trunk, b.trunk);
      else near.push(i, j);
    }
  for (let round = 0; round < ROUNDS && near.length; round++) {
    let calm = true;
    for (let e = 0; e < near.length; e += 2) {
      const i = near[e]!,
        j = near[e + 1]!;
      if (press(L[i]!, L[j]!, i * n + j, dt, round === ROUNDS - 1)) calm = false;
    }
    if (calm) break;
  }
  for (const a of L) {
    clamber(a, dt);
    stepAside(a);
  }
  for (const a of L)
    if (a.body.mode === 'ground' && a.mover.phase !== 'path' && (a.mover.phase === 'turn' || Math.abs(a.body.turn) > 0.4)) swing(a, dt);
}
/** How deep two bodies lie in each other (m). */
function depth(A: Trunk, B: Trunk): number {
  let deep = 0;
  for (let i = 0; i < BALLS; i++)
    for (let j = 0; j < BALLS; j++) deep = Math.max(deep, A.r[i]! + B.r[j]! - Math.hypot(A.x[i]! - B.x[j]!, A.y[i]! - B.y[j]!, A.z[i]! - B.z[j]!));
  return deep;
}
const close = (a: Agent, b: Agent): boolean => {
  const A = a.trunk,
    B = b.trunk,
    r = A.reach + B.reach + 0.02;
  return Math.abs(A.x[MID]! - B.x[MID]!) < r && Math.abs(A.z[MID]! - B.z[MID]!) < r && Math.abs(A.y[MID]! - B.y[MID]!) < r;
};
/** Busy with each other's bodies right now, or one on top of the other. */
const joined = (a: Agent, b: Agent): boolean => !!a.duet && a.duet === b.duet && CONTACT.has(a.act.id) && CONTACT.has(b.act.id);

/** A mother lies on her small pups and steps over them; they are under her, not beside her. */
const brood = (a: Agent, b: Agent): boolean => (b.rat.motherId === a.id && b.days < NESTLING) || (a.rat.motherId === b.id && a.days < NESTLING);

/** b hangs from the teeth of a: her head does not make way for it. */
const carries = (a: Agent, b: Agent): boolean => !!b.rt.teeth && b.act.partner === a.id;
/** Who is within reach of whom: the animator fits their bodies together. */
function company(L: readonly Agent[]): void {
  for (const a of L) {
    const list = (a.rt.near ??= []),
      A = a.body.pos;
    let n = 0;
    for (const b of L) {
      const B = b.body.pos,
        r = 0.13 * (a.size + b.size);
      if (
        a !== b &&
        a.zone === b.zone &&
        Math.abs(A.x - B.x) <= r &&
        Math.abs(A.z - B.z) <= r &&
        Math.abs(A.y - B.y) <= r &&
        !carries(a, b) &&
        !carries(b, a)
      )
        list[n++] = b.rt;
    }
    // (Cut to length only at the end: a list that is emptied first is made anew in every step.)
    if (list.length > n) list.length = n;
  }
}

// ─────────────────────────────── over the top
/** Height of a rat's back (m), and how far from its flank the climb begins (m). */
const BACK = 0.074,
  FOOT = 0.045,
  /** Where the climber feels for the back under it, ahead of its middle and behind it (m). */
  HEAD = 0.074,
  HIPS = 0.056,
  /** How fast it hoists itself up, and how fast it goes along up there (m/s). */
  CLIMB = 0.32,
  STROLL = 0.18;
/** One of them is on its way over the other. */
const passing = (a: Agent, b: Agent): boolean => (a.trunk.over === b && a.mover.busy) || (b.trunk.over === a && b.mover.busy);
/** Is there head room, level ground, and a mate that lies or stands still enough? */
function climbable(a: Agent, o: Agent): boolean {
  const t = o.trunk;
  return (
    !a.mover.tight &&
    Number.isNaN(a.mover.toDoor(0.25, q, v)) &&
    a.body.mode === 'ground' &&
    o.body.mode === 'ground' &&
    a.body.up.y > 0.93 &&
    o.body.up.y > 0.93 &&
    Math.abs(a.body.pos.y - o.body.pos.y) < 0.02 &&
    a.cover < 0.7 &&
    o.cover < 0.7 &&
    !t.over &&
    !t.ridden &&
    !a.trunk.ridden &&
    a.size < 1.5 * o.size &&
    !(o.duet && CONTACT.has(o.act.id))
  );
}
/** How high the back of `t` stands under a point, sloping off to the ground round it. */
function back(t: Trunk, size: number, x: number, z: number): number {
  let h = 0;
  for (let k = 0; k < BALLS; k++) {
    const r = t.r[k]!;
    h = Math.max(h, (k ? 1 : 0.7) * (1 - ramp(len(x - t.x[k]!, z - t.z[k]!), 0.45 * r, r + FOOT * size)));
  }
  return h * BACK * size;
}
/** Do two bodies, seen from above, lie across each other? */
function across(A: Trunk, B: Trunk): boolean {
  for (let i = 0; i < BALLS; i++)
    for (let j = 0; j < BALLS; j++) if (len(A.x[i]! - B.x[j]!, A.z[i]! - B.z[j]!) < A.r[i]! + B.r[j]! - 0.004) return true;
  return false;
}
/** Carry a rat up over the mate in its way and down again: its middle rises with the back under its paws, and it tips with the slope. */
function clamber(a: Agent, dt: number): void {
  const t = a.trunk,
    m = t.mount,
    o = t.over,
    B = a.body;
  let lift = 0,
    slope = 0;
  if (o) {
    const u = o.trunk,
      s = a.size,
      fore = back(u, o.size, B.pos.x + B.fwd.x * HEAD * s, B.pos.z + B.fwd.z * HEAD * s),
      hind = back(u, o.size, B.pos.x - B.fwd.x * HIPS * s, B.pos.z - B.fwd.z * HIPS * s),
      belly = back(u, o.size, B.pos.x, B.pos.z);
    lift = Math.max(belly, (fore * HIPS + hind * HEAD) / (HEAD + HIPS));
    slope = clamp(Math.atan2(fore - hind, (HEAD + HIPS) * s), -0.5, 0.5);
    u.ridden = true;
    const on = across(t, u) && !joined(a, o);
    t.begun ||= on;
    if (o.zone !== a.zone || o.body.mode !== 'ground' || B.mode !== 'ground' || (!on && (t.begun || a.passing <= 0 || joined(a, o)))) {
      t.over = null;
      if (t.begun) a.passing = 0;
    }
  }
  const k = 1 - Math.exp(-dt / 0.05);
  m.lift += clamp((lift - m.lift) * k, -CLIMB * dt, CLIMB * dt);
  m.slope += clamp((slope - m.slope) * k, -4 * dt, 4 * dt);
  if (!t.over && m.lift < 0.0005) {
    m.lift = m.slope = 0;
    a.rt.mount = undefined;
  } else a.rt.mount = m;
}

/** Pushed along further than one leans: whoever was only standing about walks off instead of being slid over the floor. */
function stepAside(a: Agent): void {
  const t = a.trunk;
  if (t.shifted < 0.022 || !t.by) return;
  t.shifted = 0;
  if (a.duet || a.hold > 1 || a.asleep || a.packed || a.mover.busy || a.body.mode !== 'ground' || ROOTED.has(a.act.id)) return;
  a.begin('makeWay', 1, makeWay(a, t.by));
}
/** One pair: true while they still had to be moved. */
function press(a: Agent, b: Agent, key: number, dt: number, last: boolean): boolean {
  const A = a.trunk,
    B = b.trunk;
  let deep = 0,
    sum = 0,
    x = 0,
    y = 0,
    z = 0,
    armA = 0,
    armB = 0;
  for (let i = 0; i < BALLS; i++)
    for (let j = 0; j < BALLS; j++) {
      const dx = A.x[i]! - B.x[j]!,
        dy = A.y[i]! - B.y[j]!,
        dz = A.z[i]! - B.z[j]!,
        r = A.r[i]! + B.r[j]!,
        l2 = dx * dx + dy * dy + dz * dz;
      if (l2 >= r * r) continue;
      const l = Math.sqrt(l2),
        o = r - l,
        k = l > 1e-5 ? o / l : 0;
      deep = Math.max(deep, o);
      sum += o;
      // Every pair of balls that touch counts by its depth, so the direction turns gradually as the bodies slide.
      x += dx * k;
      y += dy * k;
      z += dz * k;
      armA += AT[i]! * a.size * o;
      armB += AT[j]! * b.size * o;
    }
  const heap = a.packed && b.packed;
  let free = SLOP + (inBed(a, b) || inBed(b, a) ? SQUASH : heap ? SNUG : 0) * 0.5 * (a.size + b.size);
  if (deep <= free) {
    was[key] = 0;
    return false;
  }
  // What was there before may stay a little longer; what came in this step has to go.
  const old = was[key]!;
  if (deep > old + 0.03) was[key] = deep;
  free = Math.max(free, was[key]! - (EASE + URGE * was[key]!) * (heap ? 0.3 : 1) * dt);
  const over = deep - free;
  if (last) was[key] = deep;
  if (over < 1e-5) return false;
  armA /= sum;
  armB /= sum;
  // Straight on top of each other, or exactly in the same place: one goes left, the other right.
  let l = len(x, y, z);
  if (l < 1e-6) {
    x = a.body.fwd.z;
    y = 0;
    z = -a.body.fwd.x;
    l = 1;
  }
  x /= l;
  y /= l;
  z /= l;
  const u = a.body.up,
    steep = x * u.x + y * u.y + z * u.z;
  if (Math.abs(steep) > 0.7) {
    // One stands above the other (on a shelf, over an edge): nothing to push. In the very same spot: one goes on, the other back.
    v.subVectors(a.body.pos, b.body.pos);
    if (Math.abs(v.dot(u)) > 0.025) return false;
    v.copy(a.body.fwd).multiplyScalar(v.dot(a.body.fwd) < 0 ? -1 : 1);
    x = v.x;
    y = v.y;
    z = v.z;
  }
  const g = A.give + B.give;
  if (g <= 0) return false;
  let rest = over;
  const share = over * (A.give / g);
  if (A.give > 0) rest -= yieldTo(a, A, x, y, z, B.give > 0 ? share : over, armA);
  if (B.give > 0) rest -= yieldTo(b, B, -x, -y, -z, rest, armB);
  // (The one with its back to the wall has given what it could; the first takes the remainder.)
  if (A.give > 0 && rest > 0.0002) rest -= yieldTo(a, A, x, y, z, rest, armA);
  // Both cornered: they slide past each other, each the way more of it already lies. (Blind pups lie in a heap, and wriggle out of it.)
  if (last && rest > 0.001 && a.days > CRAWLS && b.days > CRAWLS) {
    const by = Math.min(rest, 0.15 * dt),
      tx = -z,
      tz = x;
    v.subVectors(a.body.pos, b.body.pos);
    const way = v.x * tx + v.z * tz < 0 ? -by : by;
    if (A.give > 0) shove(a, tx * way, 0, tz * way);
    if (B.give > 0) shove(b, -tx * way, 0, -tz * way);
  }
  was[key] = Math.max(free, free + rest);
  A.by = b;
  B.by = a;
  return true;
}
/** Move a body so that its flesh `arm` ahead of the middle goes `by` metres along (x, y, z). Returns how far it went. */
function yieldTo(a: Agent, t: Trunk, x: number, y: number, z: number, by: number, arm: number): number {
  by = Math.min(by, t.slack);
  if (by <= 0) return 0;
  const B = a.body,
    f = B.fwd,
    onGround = B.mode === 'ground';
  left.crossVectors(B.up, f);
  const side = x * left.x + y * left.y + z * left.z,
    k = SPIN * a.size * a.size,
    lever = onGround ? (arm * arm * side * side) / k : 0,
    push = Math.min(by / (1 + lever), t.stride);
  if (push <= 0) return 0;
  const bx = B.pos.x,
    by0 = B.pos.y,
    bz = B.pos.z;
  if (!shove(a, x * push, y * push, z * push)) return 0;
  a.pressed = a.hub.clock;
  if (lever > 0) {
    const turn = clamp((push * arm * side) / k, -0.06, 0.06);
    f.addScaledVector(left, turn);
    f.addScaledVector(B.up, -f.dot(B.up)).normalize();
  }
  t.lay(a);
  if (a.mover.shifting) {
    // The place it is easing to goes along, where there is floor for it.
    const h = a.hub.hit,
      to = a.mover.touchdown;
    p.set(to.x + B.pos.x - bx, to.y, to.z + B.pos.z - bz);
    const floor = a.hub.world.project(p, a.zone, h, 0.04) && Math.abs(h.pos.y - to.y) < 0.03;
    a.mover.jostle(B.pos.x - bx, B.pos.y - by0, B.pos.z - bz, floor ? h.pos : null);
  }
  const went = len(B.pos.x - bx, B.pos.y - by0, B.pos.z - bz);
  t.shifted += went;
  t.slack -= went + push * lever;
  t.stride -= went;
  return (B.pos.x - bx) * x + (B.pos.y - by0) * y + (B.pos.z - bz) * z + push * lever;
}
/** Shift a body along what it stands on, sliding along whatever is in the way. False when it cannot give at all. */
function shove(a: Agent, x: number, y: number, z: number): boolean {
  const B = a.body,
    h = a.hub.hit;
  if (B.mode === 'ground') {
    p.copy(B.pos);
    p.x += x;
    p.z += z;
    if (a.hub.world.project(p, a.zone, h, 0.04) && Math.abs(h.pos.y - B.pos.y) < 0.03) {
      const step = len(x, z);
      if (step < 1e-7) return false;
      let gx = h.pos.x - B.pos.x,
        gz = h.pos.z - B.pos.z;
      // Who sits closer to a wall than one would walk is not moved out into the room for it.
      if (gx * x + gz * z <= 0) return false;
      const l = len(gx, gz),
        k = l > step ? step / l : 1;
      gx *= k;
      gz *= k;
      B.pos.x += gx;
      B.pos.z += gz;
      if (!a.mover.busy) B.pos.y += (h.pos.y - B.pos.y) * 0.3;
      return true;
    }
  }
  // On the wire, a ramp or a rope there is only the way it came: it is held up, or backs off.
  const along = x * B.fwd.x + y * B.fwd.y + z * B.fwd.z;
  if (along >= 0) return false;
  B.pos.addScaledVector(B.fwd, along);
  return true;
}

/** The ends that sweep, as `project` keeps them clear of a wall. */
const ENDS = [NOSE - 0.012, -RUMP + 0.036] as const,
  /** How far they stay off the wire (m). */
  WIRE = 0.012;
/** Turning, nose and rump sweep out a circle: near a wall the whole body moves off it as far as they need. */
function swing(a: Agent, dt: number): void {
  const B = a.body,
    h = a.hub.hit,
    s = a.size;
  if (B.up.y < 0.9 || a.cover > 0.95) return;
  // (In the cage that is the wire. Over an edge or a dish a nose may hang, and round smaller things the body bends.)
  const wired = a.zone === 'cage';
  let x = 0,
    z = 0;
  for (const l of ENDS) {
    p.copy(B.pos).addScaledVector(B.fwd, l * s);
    if (wired) {
      x += clamp(p.x, CAGE.x0 + WIRE, CAGE.x1 - WIRE) - p.x;
      z += clamp(p.z, CAGE.z0 + WIRE, CAGE.z1 - WIRE) - p.z;
      continue;
    }
    if (!a.hub.world.project(p, a.zone, h, 0.08) || Math.abs(h.pos.y - B.pos.y) > 0.03) continue;
    x += h.pos.x - p.x;
    z += h.pos.z - p.z;
  }
  const l = len(x, z);
  if (l < 0.002) return;
  const most = Math.min(l, (a.days < CRAWLS ? WRIGGLE : 0.2) * dt) / l;
  shove(a, x * most, 0, z * most);
}

// ─────────────────────────────── room
/** Half the room a rat that has nothing to do with it needs beside a place where others romp (m). */
const ELBOW = 0.055;
/** Somebody arrives (from the rescue, from your hands, after time away): nobody begins inside somebody else. It gets a free place close by. */
export function findRoom(a: Agent, least: number): void {
  const { hub, body, zone } = a;
  if (a.days < NESTLING || !hub.nav(zone)) return;
  for (const o of hub.list)
    if (o !== a && o.zone === zone && o.days >= NESTLING && o.body.pos.distanceTo(body.pos) < least * (a.size + o.size)) {
      if (openSpot(hub, zone, body.pos, 0.065 * a.size, left, 0.42, [a, a])) a.place(left);
      return;
    }
}
/** Would two rolling about here (`r` metres round `at`) bump into somebody else? */
function bystander(hub: Hub, zone: Where, at: Vector3, r: number, a: Agent, b: Agent): boolean {
  for (const o of hub.list)
    if (o !== a && o !== b && o.zone === zone && Math.abs(o.body.pos.y - at.y) < 0.06) {
      const to = o.mover.busy ? o.mover.goal : o.body.pos,
        reach = r + ELBOW * o.size;
      if (len(o.body.pos.x - at.x, o.body.pos.z - at.z) < reach || len(to.x - at.x, to.z - at.z) < reach) return true;
    }
  return false;
}
/** Is there free floor on this level all round a spot, `r` metres of it? */
export function roomFor(hub: Hub, zone: Where, at: Vector3, r: number): boolean {
  const h = hub.hit;
  for (let i = 0; i < 9; i++) {
    const w = (i * Math.PI) / 4,
      l = i < 8 ? r - 0.026 : 0;
    q.set(at.x + Math.sin(w) * l, at.y, at.z + Math.cos(w) * l);
    if (!hub.world.project(q, zone, h, 0.05) || len(h.pos.x - q.x, h.pos.z - q.z) > 0.004 || Math.abs(h.pos.y - at.y) > 0.03) return false;
  }
  return hub.world.cover(at, zone) < 0.95;
}
/** The nearest place within `reach` of `at` with that much free floor round it; for `two` who want to romp, also clear of everybody else. */
export function openSpot(hub: Hub, zone: Where, at: Vector3, r: number, out: Vector3, reach = 0.4, two?: readonly [Agent, Agent]): boolean {
  if (!(two && bystander(hub, zone, at, r, ...two)) && roomFor(hub, zone, at, r)) {
    out.copy(at);
    return true;
  }
  for (let ring = 0.06; ring <= reach; ring += 0.06)
    for (let i = 0, n = Math.round(ring / 0.01); i < n; i++) {
      const w = (i / n) * 2 * Math.PI;
      p.set(at.x + Math.sin(w) * ring, at.y, at.z + Math.cos(w) * ring);
      if ((two && bystander(hub, zone, p, r, ...two)) || !roomFor(hub, zone, p, r)) continue;
      hub.world.project(p, zone, hub.hit, 0.05);
      out.copy(hub.hit.pos);
      return true;
    }
  return false;
}

// ─────────────────────────────── on the way
/** How much room it leaves beside a mate it walks round (m). */
const BERTH = 0.006;
/** How freely a rat can go on, 0..1. It steps round whoever is in its way, falls in behind one going its way, and waits where there is no room. */
export function lookAhead(a: Agent, dt: number): number {
  const m = a.mover,
    B = a.body,
    s = a.size;
  let veer = 0,
    free = 1;
  // Somebody's paws are on its back: it stands still for them.
  if (a.trunk.ridden) return 0;
  if (m.phase === 'aim') return landing(a) ? 1 : 0;
  // Whoever sits before its nose is not in its way when it is about to turn round.
  if (m.behind > 1.2) return atDoor(a);
  if (!(a.duet && CONTACT.has(a.act.id))) {
    left.crossVectors(B.up, B.fwd);
    let first = 1e9,
      who: Agent | null = null,
      off = 0,
      thick = 0;
    for (const o of a.hub.list) {
      if (o === a || o.zone !== a.zone || !solid(o) || Math.abs(o.body.pos.y - B.pos.y) > 0.06 || (o.packed && a.packed) || inBed(a, o)) continue;
      if (a.trunk.over === o) continue;
      const t = o.trunk,
        far = B.pos.distanceTo(o.body.pos);
      if (far > 0.4) continue;
      for (let k = 0; k < BALLS; k++) {
        const x = t.x[k]! - B.pos.x,
          y = t.y[k]! - B.pos.y,
          z = t.z[k]! - B.pos.z,
          f = x * B.fwd.x + y * B.fwd.y + z * B.fwd.z,
          l = x * left.x + y * left.y + z * left.z,
          r = t.r[k]!,
          gap = f - NOSE * s - r;
        if (f < 0.05 * s || gap > 0.13 || Math.abs(l) > r + 0.03 * s) continue;
        if (gap < first) {
          first = gap;
          who = o;
          off = l;
          thick = r;
        }
      }
    }
    if (who) {
      const o = who.body,
        same = o.fwd.dot(B.fwd),
        pace = o.speed * same;
      if (same > 0.4 && pace > 0.04) free *= clamp((first + 0.01) / 0.05 + (pace / Math.max(0.05, m.pace)) * 0.5);
      else {
        // Both keep to the same side of each other, as seen by either, so two that meet do not dance.
        const side = Math.abs(off) < 0.006 ? -1 : off > 0 ? -1 : 1;
        veer = roomBeside(a, side * (thick + 0.028 * s + BERTH - Math.abs(off)));
        if (!veer) veer = roomBeside(a, -side * (thick + 0.028 * s + BERTH + Math.abs(off)));
        const wait = clamp((first - 0.004) / 0.05);
        // In a tube or a doorway there is no way round: the stronger pushes on, the other gives ground.
        free *= veer || (m.tight && !(who.mover.busy && outranks(who, a))) ? Math.max(0.4, wait) : wait;
        // It has waited long enough: over the top, as rats do.
        if (a.passing > 0 && first < 0.02 && !a.trunk.over && climbable(a, who)) {
          a.trunk.over = who;
          a.trunk.begun = false;
          veer = 0;
        }
      }
    }
  }
  free = Math.min(free, atDoor(a));
  // Up there it goes with care, but it does not stop.
  if (a.trunk.over) free = Math.min(Math.max(free, 0.4), STROLL / Math.max(0.05, m.pace));
  m.veer = toward(m.veer, veer, (veer ? 0.3 : 0.12) * dt);
  return free;
}
/** Squeezing past (or over) one that lies in the house or the heap with it: in there bodies give. */
const inBed = (a: Agent, o: Agent): boolean => a.passing > 0 && o.packed && a.cover > 0.8 && o.cover > 0.8;
const outranks = (a: Agent, b: Agent): boolean => {
  const d = a.rat.bonds[b.id]?.dominance ?? 0;
  return d !== 0 ? d > 0 : a.rat.weight !== b.rat.weight ? a.rat.weight > b.rat.weight : a.id > b.id;
};
/** A doorway holds one rat: whoever finds it taken, or meets one with a better claim, waits a body's length off. */
function atDoor(a: Agent): number {
  const m = a.mover,
    d = m.toDoor(0.26, q, v);
  if (!(d > NOSE * a.size * 0.8)) return 1;
  v.normalize();
  let taken = false;
  for (const o of a.hub.list) {
    if (o === a || o.zone !== a.zone || !solid(o)) continue;
    const t = o.trunk,
      busy = o.mover.busy;
    let inside = false;
    for (let k = 0; k < BALLS; k++) {
      const x = t.x[k]! - q.x,
        z = t.z[k]! - q.z;
      // In the opening itself, or in the tube behind it and on the way out.
      if (Math.abs(t.y[k]! - q.y) < 0.08 && len(x, z) < 0.045) inside = true;
      const deep = x * v.x + z * v.z;
      if (busy && o.mover.tight && deep > 0 && deep < 0.36 && Math.abs(x * v.z - z * v.x) < 0.05) inside = true;
    }
    if (inside && !(busy && o.body.fwd.dot(v) > 0.3)) taken = true;
    // Somebody else is making for it too: the nearer goes first.
    if (!inside && busy) {
      const e = o.mover.toDoor(0.26, p, left);
      if (e === e && p.distanceToSquared(q) < 1e-4 && (e < d - 0.03 || (e < d + 0.03 && outranks(o, a)))) taken = true;
    }
    if (taken) return clamp((d - (NOSE + 0.06) * a.size) / 0.05);
  }
  return 1;
}
/** Is there room where it is about to leap to? */
function landing(a: Agent): boolean {
  const at = a.mover.landing;
  for (const o of a.hub.list) {
    if (o === a || o.zone !== a.zone || o.body.mode === 'air') continue;
    const t = o.trunk;
    if (Math.abs(o.body.pos.y - at.y) > 0.05) continue;
    for (let k = 0; k < BALLS; k++) if (len(t.x[k]! - at.x, t.z[k]! - at.z) < t.r[k]! + 0.045 * a.size) return false;
  }
  return true;
}
const PROBE = [0.03, 0.1] as const;
/** Can it swing out by `by` metres (left +) here? Returns that, or 0. */
function roomBeside(a: Agent, by: number): number {
  const B = a.body,
    h = a.hub.hit;
  if (B.mode !== 'ground' || a.mover.tight || Math.abs(by) > 0.09) return 0;
  for (const ahead of PROBE) {
    p.copy(B.pos)
      .addScaledVector(B.fwd, ahead * a.size)
      .addScaledVector(left, by);
    if (!a.hub.world.project(p, a.zone, h, 0.04) || len(h.pos.x - p.x, h.pos.z - p.z) > 0.006 || Math.abs(h.pos.y - B.pos.y) > 0.03) return 0;
  }
  return by;
}

/** Is there open floor between a rat and a place close by, and no wall? (Both ends may lie against something.) */
export function openWay(a: Agent, to: Vector3): boolean {
  const from = a.body.pos,
    h = a.hub.hit,
    n = Math.ceil(from.distanceTo(to) / 0.02);
  for (let i = 1; i < n; i++) {
    const k = i / n;
    if (k < 0.25 || k > 0.75) continue;
    q.lerpVectors(from, to, k);
    if (!a.hub.world.project(q, a.zone, h, 0.05) || len(h.pos.x - q.x, h.pos.z - q.z) > 0.02) return false;
  }
  return true;
}
/**
 * The one standing in the way steps aside if it has nothing better to do and does not outrank the other. Whoever lies in bed stays there,
 * and only shuffles over, half asleep, as far as the other needs.
 */
export function askRoom(a: Agent): void {
  for (const o of a.hub.list) {
    if (o === a || o.zone !== a.zone || o.duet || o.mover.busy || o.body.mode !== 'ground') continue;
    p.subVectors(o.body.pos, a.body.pos);
    if (p.length() > 0.22) continue;
    // (Below the edge it is about to leap from, too.)
    p.addScaledVector(a.body.up, -p.dot(a.body.up));
    if (p.dot(a.body.fwd) < 0.4 * p.length()) continue;
    if (o.packed) {
      if (o.fear >= 0.3) continue;
      // Between walls there is nowhere to shuffle to: for one shut in behind it, it gets up, lets it out, and comes back to bed. (For one that
      // only looks round in there it sleeps on.)
      if (!o.berth) {
        if (moveOver(o, a)) return;
      } else if (a.cover > 0.8 && a.mover.toDoor(0.3, to, v) >= 0) {
        o.begin('makeWay', 1, clearOut(o));
        return;
      }
      continue;
    }
    if (o.hold > 0 || o.asleep) continue;
    if ((a.rat.bonds[o.id]?.dominance ?? 0) > -0.1) {
      o.begin('makeWay', 1, a.mover.tight || o.cover > 0.95 ? clearOut(o) : makeWay(o, a));
      return;
    }
  }
}
/** How far from the way of the other a body has to lie from end to end, and how far one shuffles at a time (m). */
const ASIDE = 0.06,
  SHUFFLES = [0.03, 0.055, 0.085] as const;
const from = new Vector3(),
  to = new Vector3();
/** How far a place lies beside the way of a rat that wants past (from its middle to the doorway, or a body's length ahead), not counted above `ASIDE`. */
const besideWay = (o: Agent, x: number, z: number): number => {
  const l = 0.055 * o.size,
    f = o.body.fwd;
  return Math.min(offWay(x, z), offWay(x + l * f.x, z + l * f.z), offWay(x - l * f.x, z - l * f.z));
};
const offWay = (x: number, z: number): number => {
  const dx = to.x - from.x,
    dz = to.z - from.z,
    k = clamp(((x - from.x) * dx + (z - from.z) * dz) / Math.max(1e-6, dx * dx + dz * dz));
  return Math.min(ASIDE, len(x - from.x - k * dx, z - from.z - k * dz));
};
/** One that lies in the way moves over in its bed, to where it leaves the most room without lying on the others. */
function moveOver(o: Agent, a: Agent): boolean {
  const { hub } = o,
    h = hub.hit,
    B = o.body,
    door = a.mover.toDoor(0.3, to, v);
  from.copy(a.body.pos);
  if (door !== door) to.copy(from).addScaledVector(a.body.fwd, 0.16 * a.size);
  const crowded = (x: number, z: number): number => {
    let bad = 0;
    for (const m of hub.list)
      if (m !== o && m !== a && m.zone === o.zone && Math.abs(m.body.pos.y - B.pos.y) < 0.05)
        bad += Math.max(0, 0.045 * (m.size + o.size) - len(m.body.pos.x - x, m.body.pos.z - z));
    return bad;
  };
  let top = besideWay(o, B.pos.x, B.pos.z) - 0.5 * crowded(B.pos.x, B.pos.z) + 0.012,
    found = false;
  for (let i = 0; i < 12; i++)
    for (const r of SHUFFLES) {
      const w = (i * Math.PI) / 6;
      p.set(B.pos.x + Math.sin(w) * r, B.pos.y, B.pos.z + Math.cos(w) * r);
      if (!hub.world.project(p, o.zone, h, 0.03) || Math.abs(h.pos.y - B.pos.y) > 0.015 || len(h.pos.x - p.x, h.pos.z - p.z) > 0.015) continue;
      const s = besideWay(o, h.pos.x, h.pos.z) - 0.5 * crowded(h.pos.x, h.pos.z) - 0.15 * r;
      // (Not out through the doorway, though.)
      if (s <= top || (o.cover > 0.8 && hub.world.cover(h.pos, o.zone) < 0.8)) continue;
      top = s;
      found = true;
      q.copy(h.pos);
    }
  if (!found) return false;
  o.mover.settle(q, B.fwd, B.up, 0.5 + 14 * q.distanceTo(B.pos));
  if (o.asleep) o.set('rest', { power: 0.3 });
  return true;
}
/** Out of a tunnel or a doorway, whichever way leads out. */
function* clearOut(o: Agent): ReturnType<typeof makeWay> {
  const to = new Vector3();
  if (wander(o, to, 0.5)) yield* o.go(to, { gait: 'walk' });
  yield* o.pause(o.hub.rng.range(0.3, 0.9));
}
