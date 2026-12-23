import { Vector3 } from 'three';
import type { Agent } from './agent';
import type { Hub } from './hub';
import { makeWay } from './social';
import { clamp, len } from './util';

const d = new Vector3(), p = new Vector3();

/** How freely a rat can go on, 0..1: it slows behind others and lets higher ranks pass first. */
export function lookAhead(a: Agent): number {
  if (a.passing > 0 || a.duet) return 1; const B = a.body; let free = 1;
  for (const o of a.hub.list) {
    if (o === a || o.zone !== a.zone || o.packed && a.packed) continue; d.subVectors(o.body.pos, B.pos); const l = d.length(), R = 0.066 * (a.size + o.size); if (l > R + 0.06 || l < 1e-4) continue;
    const ahead = d.dot(B.fwd) / l; if (ahead < 0.45) continue; const rank = a.rat.bonds[o.id]?.dominance ?? 0;
    // Two noses meeting: the one that outranks the other keeps going, the other waits.
    const meets = o.mover.busy && o.body.fwd.dot(B.fwd) < -0.3; free = Math.min(free, clamp((l - R * (meets && rank > 0.05 ? 0.55 : 0.85)) / 0.05));
  }
  return free;
}

/** The one standing in the way steps aside if it has nothing better to do and does not outrank the other. */
export function askRoom(a: Agent): void {
  for (const o of a.hub.list) {
    if (o === a || o.zone !== a.zone || o.hold > 0 || o.asleep || o.duet || o.mover.busy || o.body.mode !== 'ground') continue; d.subVectors(o.body.pos, a.body.pos); const l = d.length();
    if (l < 0.2 && d.dot(a.body.fwd) > 0.4 * l && (a.rat.bonds[o.id]?.dominance ?? 0) > -0.1) { o.begin('makeWay', 1, makeWay(o, a)); return; }
  }
}

const HALF = [0.042, -0.042];
/** Bodies do not pass through each other: whoever overlaps is eased apart. A sleeping heap may touch and lean. */
export function separate(hub: Hub, dt: number): void {
  const L = hub.list;
  for (let i = 0; i < L.length; i++) for (let j = 0; j < i; j++) {
    const a = L[i]!, b = L[j]!; if (a.zone !== b.zone || a.duet && a.duet === b.duet || !solid(a) || !solid(b)) continue;
    const pa = a.body.pos, pb = b.body.pos, reach = 0.08 * (a.size + b.size); if (Math.abs(pa.x - pb.x) > reach || Math.abs(pa.z - pb.z) > reach || Math.abs(pa.y - pb.y) > 0.045) continue;
    const heap = a.packed && b.packed, r = (heap ? 0.021 : 0.03) * (a.size + b.size); let deep = 0, nx = 0, nz = 0;
    // Two discs along each body.
    for (const s of HALF) for (const t of HALF) { const k = heap ? 0.35 : 1, x = pa.x + a.body.fwd.x * s * k * a.size - pb.x - b.body.fwd.x * t * k * b.size, z = pa.z + a.body.fwd.z * s * k * a.size - pb.z - b.body.fwd.z * t * k * b.size, l = len(x, z), o = r - l; if (o > deep) { deep = o; nx = l > 1e-4 ? x / l : 1; nz = l > 1e-4 ? z / l : 0; } }
    if (deep < 0.0015) continue; const go = Math.min(deep, dt * (heap ? 0.03 : 0.16)), ma = weight(a), mb = weight(b), sum = ma + mb; nudge(a, nx, nz, (go * mb) / sum); nudge(b, -nx, -nz, (go * ma) / sum);
  }
}
const solid = (a: Agent): boolean => a.passing <= 0 && a.body.mode === 'ground' && a.mover.phase !== 'air' && a.mover.phase !== 'blend' && a.body.up.y > 0.85 && a.hub.nav(a.zone);
/** Who gives: the one standing about moves more readily than one asleep; a heavy rat less than a light one. */
const weight = (a: Agent): number => a.rat.weight * (a.asleep ? 4 : a.packed ? 2.5 : 1);
function nudge(a: Agent, x: number, z: number, by: number): void {
  const B = a.body, h = a.hub.hit; p.copy(B.pos); p.x += x * by; p.z += z * by;
  if (a.mover.busy) { B.pos.x = p.x; B.pos.z = p.z; if (a.hub.world.project(p, a.zone, h, 0.04) && len(h.pos.x - p.x, h.pos.z - p.z) < 0.02) return; B.pos.x -= x * by; B.pos.z -= z * by; return; }
  if (a.hub.world.project(p, a.zone, h, 0.04) && len(h.pos.x - p.x, h.pos.z - p.z) < 0.002 + by) { B.pos.x = h.pos.x; B.pos.z = h.pos.z; B.pos.y += (h.pos.y - B.pos.y) * 0.3; }
}
