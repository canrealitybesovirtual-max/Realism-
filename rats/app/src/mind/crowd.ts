import { Vector3 } from 'three';
import type { Agent } from './agent';
import type { Hub } from './hub';
import { makeWay } from './social';
import { clamp, len } from './util';

const d = new Vector3(),
  p = new Vector3();

/** How freely a rat can go on, 0..1: it slows behind others and lets higher ranks pass first. */
export function lookAhead(a: Agent): number {
  if (a.passing > 0 || a.duet) return 1;
  const B = a.body;
  let free = 1;
  for (const o of a.hub.list) {
    if (o === a || o.zone !== a.zone || (o.packed && a.packed)) continue;
    d.subVectors(o.body.pos, B.pos);
    const l = d.length(),
      R = 0.066 * (a.size + o.size);
    if (l > R + 0.06 || l < 1e-4) continue;
    const ahead = d.dot(B.fwd) / l;
    if (ahead < 0.45) continue;
    const rank = a.rat.bonds[o.id]?.dominance ?? 0;
    // Two noses meeting: the one that outranks the other keeps going, the other waits.
    const meets = o.mover.busy && o.body.fwd.dot(B.fwd) < -0.3;
    free = Math.min(free, clamp((l - R * (meets && rank > 0.05 ? 0.55 : 0.85)) / 0.05));
  }
  return free;
}

/** The one standing in the way steps aside if it has nothing better to do and does not outrank the other. */
export function askRoom(a: Agent): void {
  for (const o of a.hub.list) {
    if (o === a || o.zone !== a.zone || o.hold > 0 || o.asleep || o.duet || o.mover.busy || o.body.mode !== 'ground') continue;
    d.subVectors(o.body.pos, a.body.pos);
    const l = d.length();
    if (l < 0.2 && d.dot(a.body.fwd) > 0.4 * l && (a.rat.bonds[o.id]?.dominance ?? 0) > -0.1) {
      o.begin('makeWay', 1, makeWay(o, a));
      return;
    }
  }
}

const HALF = [0.042, -0.042];
/** Giving way: speed per metre of overlap (1/s), the most of it (m/s), and how soon a body follows a push (s). */
const YIELD = 7,
  HURRY = 0.14,
  LAG = 0.09;
/**
 * Bodies do not pass through each other: whoever overlaps is eased apart, the more the deeper it is, so that nothing trembles;
 * pushes from two sides cancel out. A sleeping heap may touch and lean, and who squeezes past somebody rubs along the fur.
 */
export function separate(hub: Hub, dt: number): void {
  const L = hub.list;
  for (let i = 1; i < L.length; i++) for (let j = 0; j < i; j++) press(L[i]!, L[j]!);
  const k = 1 - Math.exp(-dt / LAG);
  for (const a of L) {
    const s = a.push,
      v = len(s.x, s.z),
      cut = v > HURRY ? HURRY / v : 1;
    s.vx += (s.x * cut - s.vx) * k;
    s.vz += (s.z * cut - s.vz) * k;
    s.x = s.z = 0;
    if (len(s.vx, s.vz) < 0.003) continue;
    if (!solid(a) || !nudge(a, s.vx * dt, s.vz * dt)) s.vx = s.vz = 0;
  }
}
function press(a: Agent, b: Agent): void {
  if (a.zone !== b.zone || (a.duet && a.duet === b.duet) || !solid(a) || !solid(b)) return;
  const pa = a.body.pos,
    pb = b.body.pos,
    reach = 0.08 * (a.size + b.size);
  if (Math.abs(pa.x - pb.x) > reach || Math.abs(pa.z - pb.z) > reach || Math.abs(pa.y - pb.y) > 0.045) return;
  const heap = a.packed && b.packed,
    past = a.passing > 0 || b.passing > 0,
    r = (heap || past ? 0.021 : 0.03) * (a.size + b.size),
    k = heap ? 0.35 : 1;
  let deep = 0,
    nx = 0,
    nz = 0;
  // Two discs along each body.
  for (const s of HALF)
    for (const t of HALF) {
      const x = pa.x + a.body.fwd.x * s * k * a.size - pb.x - b.body.fwd.x * t * k * b.size,
        z = pa.z + a.body.fwd.z * s * k * a.size - pb.z - b.body.fwd.z * t * k * b.size,
        l = len(x, z),
        o = r - l;
      if (o <= 0) continue;
      deep = Math.max(deep, o);
      // Each touching pair counts by its depth, so the direction turns gradually as bodies slide along each other.
      nx += l > 1e-4 ? (o * x) / l : o;
      nz += l > 1e-4 ? (o * z) / l : 0;
    }
  const n = len(nx, nz);
  if (deep < 0.0015 || n < 1e-6) return;
  const go = ((heap ? 0.25 : 1) * YIELD * (deep - 0.001)) / n,
    ma = weight(a),
    mb = weight(b),
    sum = ma + mb;
  a.push.x += (nx * go * mb) / sum;
  a.push.z += (nz * go * mb) / sum;
  b.push.x -= (nx * go * ma) / sum;
  b.push.z -= (nz * go * ma) / sum;
}
const solid = (a: Agent): boolean =>
  a.body.mode === 'ground' && a.mover.phase !== 'air' && a.mover.phase !== 'blend' && a.body.up.y > 0.85 && a.hub.nav(a.zone);
/** Who gives: the one standing about moves more readily than one asleep; a heavy rat less than a light one. */
const weight = (a: Agent): number => a.rat.weight * (a.asleep ? 4 : a.packed ? 2.5 : 1);
/** Shift a body along the ground, sliding along whatever is in the way. False when it cannot give at all. */
function nudge(a: Agent, x: number, z: number): boolean {
  const B = a.body,
    h = a.hub.hit;
  p.copy(B.pos);
  p.x += x;
  p.z += z;
  if (!a.hub.world.project(p, a.zone, h, 0.04)) return false;
  if (a.mover.busy) {
    if (len(h.pos.x - p.x, h.pos.z - p.z) > 0.02) return false;
    B.pos.x = p.x;
    B.pos.z = p.z;
    return true;
  }
  // (Who sits closer to a wall than one would walk is not moved out into the room for it.)
  const step = len(x, z);
  let gx = h.pos.x - B.pos.x,
    gz = h.pos.z - B.pos.z;
  const ahead = (gx * x + gz * z) / step;
  if (ahead <= 0) return false;
  const l = len(gx, gz);
  if (l > step) {
    gx *= step / l;
    gz *= step / l;
  }
  B.pos.x += gx;
  B.pos.z += gz;
  B.pos.y += (h.pos.y - B.pos.y) * 0.3;
  return true;
}
