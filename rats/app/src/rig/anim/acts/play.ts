import type { ActDef, Ctx } from '../ctx';
import { bearing, clamp, lerp, noise, ss, TAU } from '../math';
import { C, type Pose } from '../pose';
import { curl, reach, sit, stance, tuck } from '../postures';

/** Face the partner with neck and trunk. Returns the bearing. */
function toward(c: Ctx, p: Pose, k: number): number {
  if (!c.hasPartner) return 0;
  const a = bearing(c.pHead.x, c.pHead.z, 1.4) * k;
  p[C.ly]! += a * 0.25;
  p[C.uy]! += a * 0.3;
  p[C.ny]! += a * 0.3;
  return a;
}
/**
 * Play fight on a shared clock, so two rats running it answer each other: box upright, one goes for the nape while the
 * other twists away, roles swap, spring apart.
 * side +1 attacks first.
 */
const wrestle: ActDef = {
  ease: 0.2,
  pose(c, p) {
    const T = 5.2,
      x = c.t % T,
      r = Math.floor(c.t / T),
      box = ss(x, 0.05, 0.4) * (1 - ss(x, 1.7, 2)),
      first = c.side > 0 !== (r & 1) > 0,
      a1 = ss(x, 1.8, 2.05) * (1 - ss(x, 2.9, 3.15)),
      a2 = ss(x, 3, 3.25) * (1 - ss(x, 4.15, 4.4)),
      att = first ? a1 : a2,
      def = first ? a2 : a1,
      apart = ss(x, 4.3, 4.45) * (1 - ss(x, 4.9, 5.15));
    const dist = c.hasPartner ? c.pPos.z : 0.18;
    p[C.look] = 0.5;
    p[C.idle] = 0.1;
    p[C.sniff] = 0.2;
    p[C.tailHold] = 0.45;
    p[C.earFlat] = 0.35;
    p[C.whisk] = 0.15;
    toward(c, p, 0.7 * (1 - def));
    // Boxing: up on the haunches, batting at each other's hands.
    sit(p, box, 0.72);
    p[C.rx]! += 0.14 * box;
    p[C.nx]! -= 0.06 * box;
    p[C.dx]! -= 0.12 * box;
    p[C.jaw]! += 0.08 * box;
    p[C.rz]! += 0.08 * box * noise(c.u * 1.3, 51);
    const close = clamp((dist - 0.12) / 2, 0, 0.036) * box;
    p[C.hz]! += 0.006 * box + close;
    for (let i = 2; i < 4; i++) stance(p, i, 0, close);
    if (box > 0.002) {
      // The hands push at the other's shoulders, in flurries; the whole trunk leans into each push.
      const busy = 0.45 + 0.55 * ss(noise(c.u * 1.1, 57 + c.side), -0.3, 0.3);
      const low = c.hasPartner ? clamp((0.13 - c.pHead.y) * 0.5, -0.002, 0.024) : 0;
      p[C.rx]! += 0.1 * box * noise(c.u * 1.7, 58 + c.side);
      for (let i = 0; i < 2; i++) {
        const f = busy * ss(Math.sin(TAU * 2.9 * c.t + i * Math.PI + c.side), -0.4, 1);
        tuck(p, i, clamp(box * 1.3), 0.015, 0.004 - 0.024 * f, 0.055 + 0.004 * f - low, lerp(1.2, 0.5, f), -0.1, 0);
        curl(p, i, 0.35 - 0.35 * f);
      }
    }
    // Neither ever holds still: one worries at the scruff, the other squirms.
    const w = noise(c.u * 2.7, 59 + c.side),
      v = noise(c.u * 1.9, 61 + c.side);
    // Attack: lunge, forepaws round the partner, nose to the nape.
    if (att > 0.002) {
      if (c.hasPartner) {
        c.hasLook = true;
        c.look.copy(c.pHead).lerp(c.pBack, 0.4);
        c.look.y += 0.009;
        p[C.mouth] = 0.85 * att;
      }
      p[C.hz]! += 0.016 * att;
      p[C.rx]! -= 0.2 * att;
      p[C.lx]! -= 0.12 * att;
      p[C.nx]! += (0.16 + 0.07 * Math.sin(TAU * 4 * c.t)) * att;
      p[C.dx]! += 0.22 * att;
      p[C.jaw]! += 0.1 * att;
      p[C.rz]! += 0.16 * w * att;
      p[C.uy]! += 0.12 * v * att;
      p[C.ny]! += 0.2 * v * att;
      p[C.dz]! += 0.22 * w * att;
      p[C.hz]! += 0.006 * v * att;
      const z = c.hasPartner ? clamp(c.pHead.z + 0.006, 0.06, 0.11) : 0.09,
        y = c.hasPartner ? clamp(c.pHead.y, 0.03, 0.08) : 0.055;
      for (let i = 0; i < 2; i++) {
        reach(p, i, clamp(att * 1.2), 0.022, y * (i === (c.side > 0 ? 0 : 1) ? 0.95 : 0.7), z, -0.5, -0.3, -0.5);
        curl(p, i, 0.5);
      }
    }
    // Defence: drop a shoulder, roll the neck away, fend off with the upper hand.
    if (def > 0.002) {
      const s = c.side;
      p[C.hy]! -= 0.012 * def;
      p[C.rz]! += s * 0.72 * def;
      p[C.uz]! += s * 0.45 * def;
      p[C.nz]! += s * 0.16 * def;
      p[C.dz]! += s * 0.2 * def;
      p[C.uy]! -= s * 0.35 * def;
      p[C.ny]! += s * 0.35 * def;
      p[C.nx]! -= 0.15 * def;
      p[C.jaw]! += 0.16 * def;
      p[C.lz]! += s * 0.15 * def;
      p[C.rz]! += 0.2 * w * def;
      p[C.ly]! += 0.24 * v * def;
      p[C.uy]! -= 0.2 * w * def;
      p[C.nx]! += 0.16 * v * def;
      p[C.hy]! += 0.004 * w * def;
      const i = s > 0 ? 0 : 1,
        b = Math.sin(TAU * 3.2 * c.t);
      reach(p, i, def, 0.02, 0.05 + 0.008 * b, 0.075, -0.9, 0, -0.2);
    }
    if (apart > 0.002) {
      const h = Math.sin(Math.PI * clamp((x - 4.42) / 0.3));
      p[C.hy]! += 0.014 * h - 0.006 * apart;
      p[C.hz]! -= 0.012 * apart;
      p[C.lx]! += 0.2 * apart;
      p[C.nx]! -= 0.1 * apart;
      if (h > 0) for (let i = 0; i < 4; i++) tuck(p, i, clamp(h * 2), i < 2 ? 0.019 : 0.027, 0.012, i < 2 ? 0.05 : -0.045, 0.3);
    }
    if (dist > 0.3) p[C.look] = 0.9;
  },
};
/** On top: hands holding the other's chest, back arched over it, nuzzling for the nape. */
const pin: ActDef = {
  ease: 0.26,
  pose(c, p) {
    const n = c.t * 0.6,
      dive = ss(noise(n, 52), -0.2, 0.3),
      side = noise(c.u * 0.4, 53),
      y = c.hasPartner ? clamp(c.pBack.y + 0.058, 0.035, 0.075) : 0.055,
      z = c.hasPartner ? clamp(c.pBack.z, 0.03, 0.095) : 0.06,
      x = c.hasPartner ? clamp(c.pBack.x, -0.02, 0.02) : 0;
    p[C.rx]! -= 0.44;
    p[C.hy]! += 0.008;
    p[C.hz]! += clamp(z - 0.052, -0.02, 0.03) * 0.7;
    p[C.lx]! += 0.06;
    p[C.ux]! += 0.12;
    p[C.nx]! += 0.3 + 0.2 * dive;
    p[C.dx]! += 0.26 + 0.2 * dive;
    p[C.ny]! += 0.28 * side;
    p[C.dy]! += 0.2 * side;
    p[C.dz]! += 0.2 * side;
    p[C.jaw]! += 0.07 * dive * (1 + Math.sin(TAU * 5 * c.t));
    toward(c, p, 0.6);
    const rock = noise(c.u * 1.5, 62);
    p[C.hx]! += 0.004 * rock;
    p[C.rz]! += 0.1 * rock;
    p[C.uz]! -= 0.08 * rock;
    p[C.hz]! += 0.004 * noise(c.u * 1.9, 63);
    if (c.hasPartner) {
      c.hasLook = true;
      c.look.copy(c.pHead).lerp(c.pBack, 0.45 + 0.15 * side);
      c.look.y = clamp(c.pBack.y + lerp(0.072, 0.06, dive), 0.04, 0.09);
      p[C.mouth] = 0.85;
    }
    for (let i = 0; i < 2; i++) {
      const tread = 0.004 * Math.max(0, Math.sin(TAU * 1.3 * c.t + i * Math.PI));
      reach(p, i, 1, 0.016 + (i ? -x : x), y + tread, z + (i ? 0.008 : -0.004), 0.1, 0.1, -0.15);
      curl(p, i, 0.35);
    }
    for (let i = 2; i < 4; i++) stance(p, i, 0.006, 0.0);
    p[C.look] = 0.15;
    p[C.idle] = 0.2;
    p[C.sniff] = 0.25;
    p[C.tailHold] = 0.45;
    p[C.tailSide]! += 0.2 * side;
    p[C.earFlat] = 0.2;
  },
};
/** On its back: hands and hind feet against the one on top, wriggling, snapping for its nape. */
const pinned: ActDef = {
  ease: 0.24,
  pose(c, p) {
    const s = c.side,
      over = ss(c.t, 0.02, 0.42),
      w = noise(c.u * 1.7, 54),
      kick = ss(noise(c.u * 1, 55), -0.05, 0.35),
      k = Math.sin(TAU * 4.2 * c.t);
    // Going over, it swings round to lie across the front of the other, wherever that one stands.
    if (c.hasPartner) {
      if (c.t < 0.3) {
        const b = Math.atan2(c.pPos.x, c.pPos.z);
        c.m[2] = b - ((Math.abs(b) > 0.3 ? Math.sign(b) : s) * Math.PI) / 2;
      }
      const yaw = c.soft(0, c.m[2]!, 18) * over;
      p[C.ry]! += yaw;
      p[C.hx]! -= 0.04 * Math.sin(yaw);
      p[C.hz]! += 0.04 * (1 - Math.cos(yaw));
    }
    p[C.rz]! += s * (Math.PI - 0.12) * over + 0.28 * w * over;
    p[C.hy]! += (-0.0345 + 0.012 * Math.sin(Math.PI * over)) * over;
    // The back lies along the floor from rump to shoulders; only the head comes up at the other.
    p[C.lx]! -= 0.12 * over;
    p[C.ux]! -= 0.12 * over;
    p[C.nx]! += (0.36 + 0.14 * w) * over;
    p[C.dx]! += 0.16 * over;
    p[C.ly]! += 0.3 * w * over;
    p[C.uy]! -= 0.25 * w * over;
    p[C.ny]! += 0.3 * noise(c.u * 0.7, 56) * over;
    p[C.jaw]! += (0.12 + 0.08 * ss(k, 0, 1)) * over;
    for (let i = 0; i < 2; i++) {
      const b = Math.sin(TAU * 1.9 * c.t + i * 2.6);
      tuck(p, i, over, 0.02, 0.006 + 0.005 * b, 0.05 + 0.006 * b, 0.35 + 0.3 * b, 0.1, 0);
      curl(p, i, 0.25);
    }
    for (let i = 2; i < 4; i++) {
      const b = i === 2 ? k : -k;
      tuck(p, i, over, 0.03, 0.01 - 0.006 * kick * b, -0.03 - 0.014 * kick * b, 0.25 + 0.4 * kick * b, 0.1, 0.1);
      curl(p, i, -0.2);
    }
    p[C.look] = 0;
    p[C.idle] = 0.1;
    p[C.sniff] = 0.1;
    p[C.lid] = 0.12;
    p[C.earFlat] = 0.5;
    p[C.tailHold] = 0.35;
    p[C.tailSide]! += 0.3 * w;
  },
};
export const PLAY = { wrestle, pin, pinned };
