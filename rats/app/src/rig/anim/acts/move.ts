import type { ActDef, Ctx } from '../ctx';
import { clamp, hash, lerp, noise, ss, TAU } from '../math';
import { C, F, paw, type Pose } from '../pose';
import { sitWith } from './feed';
import { curl, loaf, pawsUp, reach, sit, stance, tuck } from '../postures';

/** Food in its hands and something to look at: it stays as it sat, chews what is in its mouth and has its nose and ears elsewhere. */
function pauseMeal(c: Ctx, p: Pose, alert: number): boolean {
  if ((c.holding !== 'pellet' && c.holding !== 'treat') || c.air || Math.abs(c.speed) > 0.03) return false;
  const chew = 1 - ss(c.t, 1.2, 1.8),
    jaw = Math.sin(TAU * 4.6 * c.t);
  sitWith(c, p, 1, 0);
  p[C.nx]! -= 0.16 * alert;
  p[C.dx]! -= 0.12 * alert - 0.05 * noise(c.u * 0.5, 8);
  p[C.ny]! += 0.22 * alert * noise(c.u * 0.45, 9);
  p[C.jaw]! += chew * (0.05 + 0.05 * jaw);
  p[C.sniff] = lerp(0.3, 0.9, alert);
  p[C.whisk] = 0.05 + 0.08 * alert;
  p[C.look] = 0.8;
  p[C.idle] = 0.5;
  return true;
}

/** Standing about: the carriage of head and back keeps changing a little, a hand comes up now and then, weight goes from foot to foot. */
const idle: ActDef = {
  ease: 0.3,
  pose(c, p) {
    if (pauseMeal(c, p, 0.35)) return;
    const calm = 1 - clamp(Math.abs(c.speed) * 12),
      a = noise(c.u * 0.21, c.rnd(1) * 90),
      b = noise(c.u * 0.17, 60 + c.rnd(2) * 90);
    loaf(p, calm * (0.18 + 0.3 * ss(b, 0.1, 0.8)));
    p[C.nx]! += calm * (0.1 * a + 0.04);
    p[C.dx]! += calm * 0.05 * b;
    p[C.lx]! += calm * 0.06 * (0.5 + 0.5 * b);
    p[C.tailCurl]! += 0.05 * calm * noise(c.u * 0.05, 61);
    const lift = c.soft(4, calm > 0.9 && noise(c.u * 0.31, 62) > 0.62 ? 1 : 0, 9);
    if (lift > 0.002) {
      const i = c.side > 0 ? 0 : 1;
      tuck(p, i, lift, 0.013, 0.013, 0.056, 0.7, 0, 0);
      curl(p, i, 0.4);
      p[C.hx]! -= c.side * 0.003 * lift;
    }
    for (let i = 0; i < 4; i++) stance(p, i, 0.004 * calm * noise(c.u * 0.13 + i * 7, 63), 0.007 * calm * noise(c.u * 0.11 + i * 7, 64));
    p[C.sniff] = 0.42 + 0.25 * a;
    p[C.whisk] = 0.05;
  },
};
/** Reading the floor: nose a few millimetres up, sweeping; or the head up into the air stream; or straight at a thing. */
const sniff: ActDef = {
  ease: 0.3,
  pose(c, p) {
    if (pauseMeal(c, p, 1)) return;
    const air = c.hasLook ? 0 : c.soft(4, noise(c.u * 0.35, 5 + c.rnd(1) * 70) > 0.32 ? 1 : 0, 7),
      low = 1 - air,
      calm = 1 - clamp(Math.abs(c.speed) * 9),
      sw = noise(c.u * 0.75, 6 + c.rnd(2) * 70);
    p[C.sniff] = 1;
    p[C.whisk] = 0.14;
    p[C.look] = c.hasLook ? 1 : 0.25;
    p[C.idle] = 0.55;
    if (c.hasLook) {
      p[C.hz]! += 0.007 * calm;
      p[C.hy]! -= 0.003;
      p[C.nx]! += 0.02 * Math.sin(TAU * 1.1 * c.t);
      return;
    }
    p[C.hz]! += 0.005 * low * calm;
    p[C.hy]! -= 0.0035 * low;
    p[C.ux]! += 0.1 * low - 0.1 * air;
    p[C.nx]! += 0.2 * low - 0.32 * air;
    p[C.dx]! += 0.13 * low - 0.2 * air + 0.05 * noise(c.u * 1.3, 7);
    p[C.uy]! += 0.12 * sw * low;
    p[C.ny]! += 0.34 * sw * low + 0.2 * sw * air;
    p[C.dy]! += 0.28 * sw * low;
    p[C.hx]! += 0.004 * sw * low * calm;
    p[C.dz]! -= 0.12 * sw * low;
  },
};
const walk: ActDef = {
  ease: 0.22,
  pose(c, p) {
    const v = Math.abs(c.speed),
      probe = 1 - ss(v, 0.16, 0.34);
    p[C.nx]! += 0.1 * probe * (0.6 + 0.6 * noise(c.u * 0.5, 8)) - 0.03;
    p[C.dx]! += 0.05 * probe;
    p[C.ny]! += 0.14 * probe * noise(c.u * 0.7, 9);
    p[C.sniff] = 0.35 + 0.45 * probe;
    p[C.whisk] = 0.1;
    p[C.look] = 0.75;
    p[C.idle] = 0.7 * probe;
  },
};
const chase: ActDef = {
  ease: 0.16,
  pose(_, p) {
    p[C.nx]! -= 0.05;
    p[C.whisk] = 0.22;
    p[C.sniff] = 0.3;
    p[C.look] = 0.85;
    p[C.idle] = 0.1;
    p[C.earFlat] = 0.12;
  },
};
/** In the wheel the back follows the curve and the eyes stay on the rim ahead. */
const wheel: ActDef = {
  ease: 0.25,
  pose(c, p) {
    const r = ss(Math.abs(c.speed), 0.05, 0.4);
    p[C.lx]! -= 0.1 * r;
    p[C.ux]! -= 0.1 * r;
    p[C.nx]! -= 0.12 * r;
    p[C.look] = 0.25;
    p[C.idle] = 0.2;
    p[C.sniff] = 0.2;
    p[C.whisk] = 0.2;
    p[C.tailUp]! += 0.1 * r;
  },
};

/** Long and low out of a hole: hind feet left behind, neck out, ready to be gone. */
const peek: ActDef = {
  ease: 0.45,
  pose(c, p) {
    const out = c.soft(4, noise(c.u * 0.33, 10 + c.rnd(1) * 60) > -0.2 ? 1 : 0.25, 6),
      flinch = c.soft(6, hash(Math.floor(c.t / 1.7) + 3) < 0.22 && c.t % 1.7 < 0.3 ? 1 : 0, 18),
      k = clamp(out - 0.8 * flinch);
    p[C.hy]! -= 0.016;
    p[C.hz]! += 0.004 * k - 0.01 * (1 - k);
    p[C.lx]! += lerp(0.24, -0.18, k);
    p[C.ux]! += lerp(0.12, -0.1, k);
    p[C.nx]! += lerp(-0.1, 0.12, k);
    p[C.dx]! -= 0.12 * k;
    for (let i = 0; i < 2; i++) stance(p, i, 0, i === (c.side > 0 ? 0 : 1) ? 0.013 : 0.002);
    for (let i = 2; i < 4; i++) stance(p, i, 0.003, -0.012);
    p[C.sniff] = 0.9;
    p[C.whisk] = 0.2;
    p[C.idle] = 0.8;
    p[C.earL]! += 0.2;
    p[C.earR]! += 0.2;
    p[C.ny]! += 0.2 * noise(c.u * 0.6, 11);
  },
};
const freeze: ActDef = {
  ease: 0.12,
  pose(c, p) {
    const k = 0.5 + 0.5 * c.power;
    p[C.hy]! -= 0.009 * k;
    p[C.lx]! += 0.16 * k;
    p[C.ux]! += 0.05;
    p[C.nx]! -= 0.1;
    p[C.idle] = 0;
    p[C.sniff] = 0;
    p[C.breath] = 0.55;
    p[C.look] = 0.35;
    p[C.whisk] = 0.2;
    p[C.earL] = p[C.earR] = 0.28;
    p[C.tailHold] = 0.4;
    p[C.hy]! += 0.0002 * k * Math.sin(TAU * 11 * c.t) * (1 - ss(c.t, 0.4, 3));
  },
};
/** The reflex: everything flexes within 60 ms, sometimes a hop back, then a crouch with ears up. */
const startle: ActDef = {
  ease: 0.05,
  pose(c, p) {
    const x = c.t,
      jolt = ss(x, 0, 0.045) * (1 - ss(x, 0.12, 0.34)),
      w = c.power,
      hop = w > 0.55 && !c.air ? Math.max(0, 1 - ((x - 0.14) / 0.085) ** 2) * (0.5 + w) : 0;
    p[C.hy]! += -0.013 * jolt * w - 0.008 * ss(x, 0.1, 0.4) + 0.017 * hop;
    p[C.lx]! += 0.34 * jolt * w + 0.12;
    p[C.ux]! += 0.24 * jolt * w;
    p[C.nx]! -= 0.26 * jolt * w + 0.05;
    p[C.dx]! += 0.1 * jolt;
    p[C.rx]! -= 0.1 * hop;
    p[C.lid] = 0.9 * ss(x, 0.01, 0.04) * (1 - ss(x, 0.08, 0.2));
    p[C.earFlat] = 0.9 * jolt;
    p[C.earL] = p[C.earR] = 0.3 * ss(x, 0.3, 0.6);
    p[C.whisk] = 0.25 * ss(x, 0.3, 0.6) - 0.3 * jolt;
    p[C.idle] = 0.15 * ss(x, 0.8, 1.6);
    p[C.sniff] = 0.7 * ss(x, 0.7, 1.5);
    p[C.look] = ss(x, 0.15, 0.4);
    p[C.tailHold] = 0.6;
    p[C.tailUp]! += 0.2 * jolt;
    if (hop > 0)
      for (let i = 0; i < 4; i++) {
        const o = paw(i);
        reach(p, i, clamp(hop * 2), Math.abs(p[o + F.x]!) + 0.006, 0.004 + 0.013 * hop, p[o + F.z]! + (i < 2 ? -0.004 : 0.002), 0.3);
      }
  },
};

/** Up on the hind feet, free or with the hands walking up a wall; the nose works the air, then down again. */
const rearUp: ActDef = {
  ease: 0.42,
  pose(c, p) {
    const wall = c.hasLook && c.look.z > 0.03 && c.look.z < 0.17 && Math.abs(c.look.x) < 0.05 && c.look.y > 0.07 ? 1 : 0,
      end = Number.isFinite(c.dur) ? 1 - ss(c.t, c.dur - 0.4, c.dur) : 1,
      up = ss(c.t, 0.05, 0.6 + 0.4 * c.stiff) * end,
      tall = wall ? clamp((c.look.y - 0.07) / 0.09, 0.25, 1) : 0.4 + 0.42 * c.power * (1 - 0.6 * c.stiff),
      sway = noise(c.u * 0.6, 12),
      sc = noise(c.u * 0.5, 13);
    sit(p, up, tall);
    p[C.sniff] = 0.95;
    p[C.whisk] = 0.12;
    p[C.look] = wall ? 0.4 : 0.8;
    p[C.idle] = 0.6;
    p[C.nx]! -= 0.12 * up;
    p[C.dx]! -= (0.12 + 0.1 * sc) * up;
    p[C.dy]! += 0.3 * sc * up;
    p[C.rx]! += 0.05 * sway * up;
    p[C.hz]! += 0.002 * sway * up;
    p[C.rz]! += 0.05 * noise(c.u * 0.45, 14) * up;
    if (!wall) {
      pawsUp(p, up, 0.003);
      for (let i = 0; i < 2; i++) p[paw(i) + F.y]! += 0.003 * noise(c.u * 0.7 + i * 5, 15);
      return;
    }
    // Hands climb the wall in two or three placements.
    // Step in and lean so that the shoulders end a forearm's length from the wall.
    const shift = clamp(c.look.z - 0.05, -0.01, 0.045),
      hip = -0.067 + shift,
      pitch = Math.acos(clamp((c.look.z - 0.046 - hip) / 0.095, 0.25, 0.96));
    p[C.hz]! += up * shift;
    p[C.rx]! += up * (1.16 - 0.06 * tall - pitch - 0.12);
    for (let i = 2; i < 4; i++) stance(p, i, 0, shift * up);
    for (let i = 0; i < 2; i++) {
      const u = clamp((c.t - 0.3 - i * 0.16) / 0.42, 0, 2.999),
        n = Math.floor(u),
        x = u - n,
        a = ss(x, 0.25, 0.95),
        goal = lerp(0.055, Math.min(c.look.y - 0.012, 0.045 + 0.1 * Math.sin(pitch) + 0.02), (n + a) / 3) + (i ? 0.007 : 0),
        off = Math.sin(Math.PI * a) * 0.009;
      reach(p, i, ss(c.t, 0.12 + i * 0.1, 0.42 + i * 0.1) * end, 0.02 + (i ? -c.look.x : c.look.x), goal, c.look.z - 0.0045 - off, -1.45, 0, 0);
      curl(p, i, 0.1);
    }
  },
};
/** The trick: straight up and held, hands folded, small corrections all the time. With little heart (power) it only gets its hands off the ground. */
const stand: ActDef = {
  ease: 0.36,
  pose(c, p) {
    const up = ss(c.t, 0.02, 0.55 + 0.4 * c.stiff),
      bal = noise(c.u * 1.1, 16),
      hi = (0.95 - 0.35 * c.stiff) * clamp(c.power / 0.8);
    sit(p, up, hi);
    p[C.look] = 0.85;
    p[C.sniff] = 0.6;
    p[C.idle] = 0.35;
    p[C.rx]! += 0.05 * bal * up;
    p[C.lx]! -= 0.04 * bal * up;
    p[C.nx]! += 0.05 * up;
    p[C.dx]! += 0.12 * up;
    p[C.rz]! += 0.05 * noise(c.u * 0.9, 17) * up;
    pawsUp(p, up, 0.0015 + 0.0015 * bal);
    p[C.tailHold] = 0.5;
    p[C.tailSide]! += 0.15 * bal;
    for (let i = 2; i < 4; i++) stance(p, i, 0.003, 0.008 * up + 0.003 * noise(c.u * 0.5 + i * 9, 18));
  },
};
/** Asking: up and leaning toward the hand, reaching with one paw then the other. */
const beg: ActDef = {
  ease: 0.34,
  pose(c, p) {
    const up = ss(c.t, 0.02, 0.5 + 0.4 * c.stiff),
      th = c.t * 0.75,
      n = Math.floor(th),
      x = th - n,
      i = hash(n + 5) < 0.5 ? 0 : 1,
      k = up * ss(x, 0.1, 0.4) * (1 - ss(x, 0.7, 1));
    // For what is held low it stays on its rump; only what is out of reach brings it up.
    const tall = c.hasLook ? lerp(0.14, 0.7, ss(c.look.y, 0.09, 0.19)) : 0.6;
    sit(p, up, tall);
    p[C.look] = 1;
    p[C.sniff] = 0.9;
    p[C.whisk] = 0.16;
    p[C.idle] = 0.4;
    p[C.rx]! += 0.08 * up;
    p[C.hz]! += 0.004 * up;
    pawsUp(p, up, 0.002);
    p[C.nx]! -= (0.06 + 0.4 * (0.62 - tall)) * up;
    p[C.dx]! -= 0.5 * (0.62 - tall) * up;
    const o = paw(i);
    p[o + F.z]! += 0.02 * k;
    p[o + F.y]! += 0.002 * k;
    p[o + F.pitch]! -= 0.7 * k;
    p[o + F.curl]! -= 0.4 * k;
    p[C.uy]! += (i ? 0.1 : -0.1) * k;
    p[C.rz]! += 0.04 * noise(c.u * 0.8, 19) * up;
  },
};
/** Chasing its own flank: the whole body wound into the turn. */
const spin: ActDef = {
  ease: 0.16,
  pose(c, p) {
    const s = c.side,
      k = ss(c.t, 0, 0.18) * ss(Math.abs(c.turn), 0.6, 2.4);
    p[C.ly]! += s * 0.42 * k;
    p[C.uy]! += s * 0.42 * k;
    p[C.ny]! += s * 0.4 * k;
    p[C.dy]! += s * 0.3 * k;
    p[C.ry]! -= s * 0.42 * k;
    p[C.rz]! += s * 0.1 * k;
    p[C.hy]! -= 0.004 * k;
    p[C.look] = 0.7 * (1 - k) + 0.1;
    p[C.sniff] = 0.3;
    p[C.idle] = 0.2;
    p[C.tailSide]! -= s * 0.35 * k;
    p[C.tailHold] = 0.45;
  },
};

/** Paw on its way from where it stands to a place in the air. */
function flyPaw(p: Pose, i: number, k: number, x: number, y: number, z: number, pitch: number, bend: number, body: number): void {
  const o = paw(i);
  p[o + F.x] = lerp(p[o + F.x]!, i & 1 ? -x : x, k);
  p[o + F.y] = lerp(p[o + F.y]!, y, k);
  p[o + F.z] = lerp(p[o + F.z]!, z, k);
  p[o + F.pitch] = pitch * k;
  p[o + F.curl] = bend * k;
  p[o + F.body] = body * k;
}
/** Gather, bob to judge the distance, spring, reach for the far side, take the landing in elbows and knees. */
const jump: ActDef = {
  ease: 0.18,
  pose(c, p) {
    const m = c.m;
    if (c.air) {
      m[4] = 1;
      m[5]! += c.dt;
      m[6] = 0;
    } else if (m[4]) m[6]! += c.dt;
    p[C.look] = 0.8;
    p[C.idle] = 0.1;
    p[C.sniff] = 0.3;
    p[C.tailHold] = 0.55;
    const gone = ss(m[5]!, 0, 0.07),
      fly = gone * (1 - ss(m[6]!, 0, 0.12)),
      rise = m[4] ? c.soft(7, ss(c.vy, -0.6, 0.9), 30) : 1,
      // Straight up beside something it stretches after its nose; a leap across keeps the back level.
      steep = c.soft(10, c.air ? ss(c.vy, 0.5, 1.4) * (1 - ss(c.speed, 0.5, 1.1)) : 0, 26),
      first = 1 - ss(m[5]!, 0.02, 0.14);
    if (gone < 1) {
      const crouch = ss(c.t, 0.02, 0.26) * (1 - gone),
        bob = Math.sin(TAU * 2.6 * c.t) * crouch * (1 - ss(c.t, 0.4, 0.5));
      p[C.hy]! -= 0.012 * crouch;
      p[C.hz]! -= 0.008 * crouch;
      p[C.lx]! += 0.3 * crouch;
      p[C.rx]! -= 0.1 * crouch;
      p[C.nx]! -= 0.12 * crouch - 0.05 * bob;
      p[C.hy]! += 0.0015 * bob;
      for (let i = 2; i < 4; i++) stance(p, i, 0, 0.007 * crouch);
    }
    if (fly > 0) {
      p[C.rx]! += fly * (lerp(0.12, -0.34, rise) - 0.55 * steep);
      p[C.lx]! += fly * lerp(0.26, -0.3, rise);
      p[C.ux]! += fly * lerp(0.05, -0.12, rise);
      p[C.nx]! += fly * lerp(-0.24, 0.12, rise);
      p[C.dx]! -= fly * 0.08 * (1 - rise);
      p[C.tailUp]! += 0.15 * fly;
      for (let i = 0; i < 2; i++)
        flyPaw(p, i, fly, 0.016, lerp(0.004, 0.018, rise), lerp(0.078, 0.07, rise), lerp(-0.25, 0.3, rise), lerp(-0.2, 0.4, rise), rise);
      for (let i = 2; i < 4; i++)
        flyPaw(
          p,
          i,
          fly,
          0.023,
          lerp(0.007, lerp(0.02, -0.004, first), rise),
          lerp(-0.034, lerp(-0.075, -0.1, first), rise),
          lerp(-0.1, 1.0, rise),
          lerp(0, -0.4, rise),
          1,
        );
    }
    if (m[4]) {
      const x = m[6]!,
        a = ss(x, 0, 0.08) * (1 - ss(x, 0.1, 0.36));
      p[C.hy]! -= 0.01 * a;
      p[C.ux]! += 0.1 * a;
      p[C.nx]! -= 0.12 * a;
    }
  },
};
/** Joy: straight up off all fours, a twist in the air, a kick, land and off again. The hop is made here unless the body is already in the air. */
const popcorn: ActDef = {
  ease: 0.1,
  pose(c, p) {
    // Hops of its own, one after another, or the one the body is thrown into (vertical speed tells how far along it is).
    const m = c.m;
    if (c.air) {
      m[4] = 1;
      m[5] = Math.max(m[5]!, c.vy, 0.05);
      m[6] = 0;
    } else m[6]! += c.dt;
    const P = 0.52,
      own = m[4] ? 0 : 1,
      n = own ? Math.floor(c.t / P) : 0,
      x = (c.t - n * P) / P,
      s = hash(n + 2) < 0.5 ? -c.side : c.side,
      high = (0.7 + 0.6 * hash(n + 9)) * (0.5 + 0.7 * c.power) * (1 - 0.6 * c.stiff),
      more = n === 0 || hash(n * 3 + Math.floor(c.rnd(1) * 99)) < 0.6 ? 1 : 0;
    const load = own * ss(x, 0, 0.14) * (1 - ss(x, 0.18, 0.26)) * more,
      fly = own ? clamp((x - 0.2) / 0.5) : c.air ? clamp(0.5 - (0.5 * c.vy) / m[5]!) : 1,
      air = 4 * fly * (1 - fly) * more,
      land = own
        ? ss(x, 0.68, 0.76) * (1 - ss(x, 0.8, 1)) * more
        : ss(m[6]!, 0, 0.04) * (1 - ss(m[6]!, 0.06, 0.2)) * (1 - ss(fly, 0, 0.01) + ss(fly, 0.99, 1)),
      tw = Math.sin(Math.PI * fly) * more;
    p[C.hy]! += own * 0.042 * high * air - 0.013 * load - 0.012 * land;
    p[C.lx]! += 0.24 * load + 0.2 * land - 0.2 * tw;
    p[C.rx]! -= 0.1 * load - 0.12 * Math.sin(TAU * fly) * tw;
    p[C.nx]! -= 0.18 * tw;
    p[C.ry]! += s * 0.42 * tw;
    p[C.ly]! -= s * 0.35 * tw;
    p[C.uz]! += s * 0.3 * tw;
    p[C.lz]! += s * 0.2 * tw;
    p[C.rz]! -= s * 0.32 * tw;
    p[C.dy]! += s * 0.3 * tw;
    p[C.dz]! += s * 0.25 * tw;
    p[C.idle] = 0.2;
    p[C.look] = 0.3;
    p[C.sniff] = 0.3;
    p[C.tailHold] = 0.3 + 0.35 * tw;
    p[C.tailUp]! += 0.3 * tw;
    p[C.tailSide]! += s * 0.4 * tw;
    const k = clamp(air * 3);
    if (k > 0)
      for (let i = 0; i < 4; i++) {
        const out = i < 2 ? 0.02 : 0.03,
          kick = i > 1 && (i === 2) === s > 0 ? 1 : 0.3;
        tuck(
          p,
          i,
          k,
          out,
          i < 2 ? 0.014 : 0.012 - 0.004 * kick,
          i < 2 ? 0.054 : lerp(-0.038, -0.082, kick * tw),
          i < 2 ? 0.5 : 0.3 + 0.6 * kick * tw,
          0,
          0,
        );
      }
  },
};

/** Through a gap: flat as it goes, elbows out, whiskers back. */
const squeeze: ActDef = {
  ease: 0.3,
  pose(c, p) {
    p[C.hy]! -= 0.021;
    p[C.lx]! -= 0.14;
    p[C.ux]! -= 0.04;
    p[C.nx]! += 0.24;
    p[C.dx]! -= 0.06;
    for (let i = 0; i < 4; i++) stance(p, i, i < 2 ? 0.008 : 0.01, i < 2 ? 0.006 : -0.006);
    p[C.earFlat] = 0.85;
    p[C.whisk] = -0.28;
    p[C.sniff] = 0.6;
    p[C.look] = 0.4;
    p[C.idle] = 0.2;
    p[C.ly]! += 0.05 * Math.sin(TAU * 0.9 * c.t);
    p[C.tailHold] = 0.25;
  },
};
/** On the bars: belly close, limbs wide, fingers hooked, head turning for the next hold. */
const climb: ActDef = {
  ease: 0.3,
  pose(c, p) {
    const still = 1 - clamp(Math.abs(c.speed) * 25);
    p[C.hy]! -= 0.009;
    p[C.lx]! += 0.06;
    p[C.nx]! -= 0.12;
    p[C.dx]! -= 0.1;
    p[C.look] = 0.8;
    p[C.sniff] = 0.55;
    p[C.idle] = 0.5;
    p[C.dy]! += 0.32 * still * noise(c.u * 0.5, 20);
    // Holding still it hangs in its hands, shifts its weight and tries the air on every side.
    p[C.ny]! += 0.22 * still * noise(c.u * 0.37, 24);
    p[C.nx]! += 0.16 * still * noise(c.u * 0.45, 25);
    p[C.uy]! += 0.1 * still * noise(c.u * 0.29, 26);
    p[C.hx]! += 0.003 * still * noise(c.u * 0.33, 27);
    p[C.hz]! += 0.004 * still * noise(c.u * 0.27, 28);
    for (let i = 0; i < 4; i++) {
      stance(p, i, i < 2 ? 0.008 : 0.009, i < 2 ? 0.01 * (i ? 1 : 0.2) * still + 0.004 : -0.004 * (i === 2 ? 1 : 0) * still);
      curl(p, i, i < 2 ? 0.4 : 0.22);
    }
    p[C.tailHold] = 0.3;
  },
};

/** On a shoulder: low, claws in the cloth, the trunk and tail working against every sway. */
const ride: ActDef = {
  ease: 0.35,
  pose(c, p) {
    const lx = c.soft(4, clamp(c.down.x * 1.6, -0.4, 0.4), 9),
      lz = c.soft(6, clamp(c.down.z * 1.4, -0.35, 0.35), 9);
    loaf(p, 0.8);
    p[C.rz]! += -lx * 0.7;
    p[C.hx]! -= lx * 0.03;
    p[C.uz]! -= lx * 0.3;
    p[C.dz]! -= lx * 0.5;
    p[C.rx]! -= lz * 0.4;
    p[C.nx]! -= 0.06 + lz * 0.3;
    p[C.tailSide]! += lx * 1.0;
    p[C.tailHold] = 0.35;
    p[C.look] = 0.85;
    p[C.idle] = 0.8;
    p[C.sniff] = 0.6;
    // Up here there is a lot to smell: the head goes round the room, over the edge, up to an ear, and the weight shifts after it.
    const a = noise(c.u * 0.32, 71),
      b = noise(c.u * 0.27, 72),
      up = ss(noise(c.u * 0.19, 73), 0.1, 0.5);
    p[C.uy]! += 0.14 * a;
    p[C.ny]! += 0.3 * a;
    p[C.dy]! += 0.3 * noise(c.u * 0.6, 74);
    p[C.nx]! += 0.14 * b - 0.2 * up;
    p[C.dx]! += 0.12 * b;
    p[C.ux]! -= 0.08 * up;
    p[C.hx]! += 0.004 * a;
    p[C.hy]! += 0.004 * up;
    p[C.rz]! -= 0.05 * a;
    for (let i = 0; i < 4; i++) {
      const z = i < 2 ? 0.0465 : -0.036;
      reach(p, i, 1, i < 2 ? 0.021 : 0.028, 0.002, z + 0.002 * noise(c.u * 0.4 + i * 3, 21), 0, 0.1);
      curl(p, i, 0.35);
    }
  },
};
/** In the hands. Trusting: a warm loaf over the fingers. Afraid: rigid, legs spread for a hold, tail going round like a propeller. */
const held: ActDef = {
  ease: 0.35,
  pose(c, p) {
    const tense = c.soft(4, clamp(Math.max(c.mood.fear * 1.15, c.power > 0.8 ? c.power : 0)), 5),
      calm = 1 - tense,
      sq = noise(c.u * 1.6, 22) * tense,
      th = (c.m[6]! += TAU * 1.6 * c.dt * tense);
    p[C.hy]! += lerp(-0.016, -0.004, tense);
    p[C.lx]! += lerp(0.04, -0.12, tense) + 0.15 * sq;
    p[C.ux]! += lerp(0.04, -0.12, tense);
    p[C.ly]! += 0.3 * sq;
    p[C.uy]! -= 0.2 * sq;
    p[C.nx]! += lerp(0.04, -0.2, tense);
    p[C.dx]! += 0.04 * calm;
    p[C.rz]! += 0.1 * sq;
    for (let i = 0; i < 2; i++) {
      tuck(
        p,
        i,
        1,
        lerp(0.018, 0.031, tense),
        lerp(0.03, 0.012, tense),
        lerp(0.056, 0.074, tense) + 0.006 * sq * (i ? 1 : -1),
        lerp(0.2, -0.2, tense),
        0.1 * tense,
        0.2 * tense,
      );
      curl(p, i, lerp(0.35, -0.35, tense));
    }
    for (let i = 2; i < 4; i++) {
      tuck(
        p,
        i,
        1,
        lerp(0.029, 0.044, tense),
        lerp(0.028, 0.012, tense),
        lerp(-0.034, -0.052, tense) + 0.012 * noise(c.u * 2.2 + i * 4, 23) * tense,
        lerp(-0.1, 0.35, tense),
        0.2 * tense,
        0.2 * tense,
      );
      curl(p, i, lerp(0.15, -0.5, tense));
    }
    // At ease it still noses about: along the fingers, up the sleeve, round to see what is coming.
    const a = calm * noise(c.u * 0.3, 75),
      b = calm * noise(c.u * 0.36, 76),
      nosy = calm * ss(noise(c.u * 0.17, 77), -0.2, 0.3);
    p[C.uy]! += 0.12 * a;
    p[C.ny]! += 0.28 * a;
    p[C.dy]! += 0.22 * calm * noise(c.u * 0.55, 78);
    p[C.nx]! += 0.14 * b - 0.12 * nosy;
    p[C.dx]! += 0.1 * b;
    p[C.rz]! += 0.05 * a;
    p[C.ly]! += 0.07 * b;
    p[C.lid] = 0.28 * calm * (1 - 0.7 * nosy);
    p[C.look] = lerp(0.55, 0.8, tense);
    p[C.idle] = lerp(0.6, 0.9, tense);
    p[C.sniff] = lerp(0.35 + 0.4 * nosy, 0.8, tense);
    p[C.breath] = lerp(1, 0.7, tense);
    p[C.earFlat] = 0.35 * tense;
    p[C.bulge] = 0.25 * tense;
    p[C.tailHold] = lerp(0.1, 0.5, tense);
    p[C.tailSide]! += 0.45 * tense * Math.cos(th);
    p[C.tailUp]! += 0.35 * tense * Math.sin(th) + 0.1 * tense;
  },
};
export const MOVE = {
  idle,
  sniff,
  walk,
  chase,
  wheel,
  peek,
  freeze,
  startle,
  rearUp,
  stand,
  beg,
  spin,
  jump,
  popcorn,
  squeeze,
  climb,
  ride,
  held,
};
