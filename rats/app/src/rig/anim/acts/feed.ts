import type { ActDef, Ctx } from '../ctx';
import { clamp, hash, lerp, noise, ss, TAU } from '../math';
import { C, F, paw, type Pose } from '../pose';
import { curl, face, loaf, pawsUp, reach, sit, stance } from '../postures';
import { stir } from './stir';

/** Rise until the mouth can be about y metres up at z ahead; the last bit is done by the mouth reach. */
function riseTo(p: Pose, y: number, z: number): number {
  const up = clamp((y - 0.034) / 0.1),
    a = up * 0.95;
  p[C.rx]! -= a;
  p[C.hy]! += up * 0.004 - 0.004;
  p[C.hz]! += clamp(z - 0.1, -0.03, 0.02) * 0.4 + up * 0.004;
  p[C.lx]! -= up * 0.1;
  p[C.nx]! += 0.02;
  p[C.dx]! += up * 0.25;
  if (up > 0.12) for (let i = 2; i < 4; i++) stance(p, i, 0.004, 0.008 * up);
  return up;
}

/**
 * On its haunches, food in both hands in front of the chest. low 0 = at the teeth, 1 = held under the chin while it chews or looks about.
 */
export function sitWith(c: Ctx, p: Pose, low: number, jaw: number): void {
  // Now bent over the food in a ball, now up with it in front of the chest: chest, hands and food rise two centimetres.
  sit(p, 1, 0.05 + 0.05 * noise(c.u * 0.2, 5) + 0.2 * ss(noise(c.u * 0.23, 11 + 90 * c.rnd(3)), -0.05, 0.4));
  // Short arms and a big head: a young one bows down to its hands.
  const bow = c.morph.pup * (1 - low);
  p[C.nx]! += 0.35 * bow - 0.16 * low;
  p[C.dx]! += 0.2 * (1 - low) - 0.1 * low + 0.3 * bow;
  // The hands shuffle the piece round, one after the other, every second or so.
  const small = c.holding === 'treat' ? 0.0012 : 0,
    tw = c.t * 0.85,
    n = Math.floor(tw),
    dir = hash(n) < 0.5 ? -1 : 1,
    roll = dir * Math.sin(Math.PI * ss(tw - n, 0.55, 1)) * 0.0021;
  for (let i = 0; i < 2; i++) {
    const r = i ? -roll : roll;
    face(p, i, 1, 0.0066 - small - 0.4 * r, -0.029 + r + 0.0006 * jaw, 0.043 - 0.6 * r, -0.85, -0.25, -1.35);
    const o = paw(i);
    p[o + F.head] = 1 - low;
    p[o + F.x] = (0.0066 - small - 0.4 * r) * (i ? -1 : 1);
    p[o + F.y] = 0.003 + r;
    p[o + F.z] = 0.062 - 0.6 * r;
    curl(p, i, 1 + 40 * r);
    // Elbows out: the upper arms lie against the cheeks and hardly any daylight shows between jaw and arm.
    p[o + F.out] = 0.9;
  }
}

/** Sitting up with the food in both hands, turning it, gnawing in bursts, pausing to chew and look round. At a bowl it eats head down. */
const eat: ActDef = {
  ease: 0.4,
  pose(c, p) {
    const bite = c.soft(4, noise(c.u * 0.62, 3 + Math.floor(c.rnd(1) * 50)) > -0.28 ? 1 : 0, 9),
      th = (c.m[6]! += TAU * lerp(4.4, 5.6, bite) * c.dt),
      jaw = Math.sin(th);
    p[C.sniff] = 0.15;
    p[C.lid] = 0.06;
    // From a bowl: nose among the pellets, nudging them about, then the head comes up to munch.
    if (!c.holding && c.hasLook) {
      const seat = c.rnd(2) * 90,
        turn = c.t * 0.42 + seat,
        down = c.soft(8, hash(Math.floor(turn)) < 0.36 ? 0 : 1, 6);
      const across = noise(c.u * 0.55, 6 + seat),
        root = down * ss(noise(c.u * 0.7, 8 + seat), -0.1, 0.4);
      c.look.x += 0.014 * across + 0.003 * root * Math.sin(TAU * 2.2 * c.t);
      c.look.z += 0.01 * noise(c.u * 0.45, 7 + seat);
      riseTo(p, c.look.y, c.look.z);
      p[C.mouth] = down;
      p[C.hy]! -= 0.004;
      p[C.hx]! += 0.004 * across;
      p[C.uy]! += 0.07 * across;
      p[C.look] = 0.35 * (1 - down);
      p[C.idle] = 0.4 * (1 - down);
      p[C.nx]! += 0.18 * down - 0.1 * (1 - down) + 0.022 * jaw * lerp(0.4, 1, down);
      p[C.dx]! += 0.35 * down;
      p[C.dz]! += 0.1 * root * Math.sin(TAU * 1.6 * c.t);
      p[C.jaw]! += 0.09 + 0.09 * jaw;
      p[C.nosex]! += 0.05 * jaw;
      stance(p, 0, 0.003, 0.004);
      stance(p, 1, 0.003, -0.003);
      return;
    }
    sitWith(c, p, 0.35 * (1 - bite), jaw);
    p[C.look] = 0.18;
    p[C.idle] = 0.35 + 0.3 * (1 - bite);
    p[C.jaw]! += 0.07 + (0.075 + 0.03 * bite) * jaw;
    p[C.dx]! += 0.016 * bite * jaw;
    p[C.ux]! += 0.006 * bite * jaw;
    p[C.rz]! += 0.035 * noise(c.u * 0.33, 9);
    p[C.nosex]! += 0.05 * jaw;
    p[C.whisk]! += 0.05 * jaw;
    p[C.earFlat] = 0.08;
  },
};

/** The highest mark (m) a rat laps at with all four paws on the ground: its forelegs are straight then, neck and chin up. */
const UPRIGHT = 0.105;
/** How far under and behind the ball its mouth is before the first lap and after the last (m). */
const OFF = 0.018;
/** Gets its mouth up to about there. Returns 1 when it sits up on the haunches for that, 0 with its hands on the ground. */
function upTo(c: Ctx, p: Pose, y: number, z: number): number {
  // (Made up its mind when it began: a crumb of bedding more or less under its feet does not have it jump up.)
  if (c.t === 0) c.m[8] = y > UPRIGHT ? 1 : 0;
  if (!c.m[8]) {
    riseTo(p, y - 0.043, z);
    return 0;
  }
  const tall = clamp(0.4 + (y - 0.096) / 0.18),
    near = clamp(z - 0.064 + 0.085 * (tall - 0.4), -0.02, 0.025);
  sit(p, 1, tall);
  p[C.hz]! += near;
  // Its weight is over its feet.
  for (let i = 2; i < 4; i++) stance(p, i, 0.002, near);
  p[C.nx]! -= 0.2;
  p[C.dx]! -= 0.3;
  pawsUp(p, 1);
  return 1;
}
/**
 * Tongue on the ball of the spout, 6-7 laps a second in bouts, jaw and head going along with every one. It stands under it with its hands on the ground, neck and chin up.
 * What hangs too high for that (for a young one) is drunk sitting up on the haunches, the hands loose before the chest: either way something carries its front.
 */
const drink: ActDef = {
  ease: 0.38,
  pose(c, p) {
    const y = c.hasLook ? c.look.y : 0.05,
      z = c.hasLook ? c.look.z : 0.09,
      up = upTo(c, p, y, z);
    // A few seconds of laps, a moment to swallow, and again; every other time the head comes away and it looks and sniffs about.
    const stop = c.seq(0, c.vary(20, 1.8, 3.6), (was, n) => {
        c.after = was ? 0 : 1;
        return was ? c.vary(20 + n, 2, 4.8) : c.vary(20 + n, 0.35, 0.7) + (c.rnd(60 + n) < 0.45 ? c.vary(80 + n, 0.7, 1.4) : 0);
      }),
      about = c.soft(12, stop && c.m[2]! > 0.75 ? 1 : 0, 9),
      pause = c.soft(4, stop, 16),
      // It comes to the ball from below and behind, and goes off it the same way: never with its nose through the spout.
      off = 1 - ss(c.t, 0.3, 0.6) * (Number.isFinite(c.dur) ? 1 - ss(c.t, c.dur - 0.32, c.dur - 0.04) : 1),
      on = (1 - pause) * (1 - off),
      th = (c.m[6]! += TAU * (6.6 + 0.35 * noise(c.u * 0.8, 22)) * c.dt),
      // Out fast and curling round the ball, back slower.
      l = Math.sin(th + 0.35 * Math.sin(th)),
      gulp = pause * Math.max(0, Math.sin(TAU * 3.1 * c.m[1]!)) * (1 - ss(c.m[1]!, 0.35, 0.65));
    p[C.mouth] = 1 - 0.7 * about;
    p[C.look] = 0;
    p[C.idle] = 0.12 + 0.75 * about;
    p[C.sniff] = 0.08 + 0.5 * about;
    p[C.lid] = 0.24 * on + 0.05;
    const chin = up ? 0 : ss(y, 0.03, 0.075);
    p[C.dx]! -= 0.36 * chin + 0.06 - 0.3 * about;
    p[C.nx]! -= 0.2 * chin - 0.12 * about;
    p[C.hy]! += 0.006 * chin;
    // (Drawn back a little and bowed, whenever its mouth is not at the ball.)
    const free = Math.max(off, about);
    p[C.hz]! += 0.006 * chin - 0.022 * free;
    p[C.nx]! += 0.25 * free;
    p[C.ny]! += (c.rnd(100 + c.m[3]!) - 0.5) * 1.7 * about;
    if (c.hasLook) {
      // The ball lies on the tongue, not on the teeth: the mouth is held just behind it and dips into every lap.
      c.look.y -= 0.0033 * (up || chin) - 0.0033 + 0.0012 * on * (1 - l) + 0.005 * pause;
      c.look.z -= 0.0045 + 0.0016 * on * (1 - l) + 0.007 * pause;
      c.look.y -= OFF * free;
      c.look.z -= OFF * free;
    }
    if (!up) for (let i = 2; i < 4; i++) stance(p, i, 0.002, -0.008 * chin);
    p[C.jaw]! += on * (0.13 + 0.1 * l) + 0.09 * gulp;
    p[C.lick]! += on * ss(l, -0.5, 0.6) + 0.7 * gulp;
    p[C.dx]! -= 0.03 * on * l - 0.05 * gulp;
    p[C.ux]! += 0.006 * on * l;
    p[C.nosex]! += 0.05 * on * l;
    p[C.whisk]! += 0.1 * on + 0.05 * on * l;
    p[C.earFlat] = 0.12 * on;
    p[C.rz]! += 0.03 * noise(c.u * 0.3, 23);
    p[C.hx]! += 0.002 * noise(c.u * 0.22, 24);
  },
};

/** Something is held out to it between two fingers: it leans over, opens its mouth a little and sets its teeth to it, slowly. */
const take: ActDef = {
  ease: 0.26,
  pose(c, p) {
    if (c.hasLook) upTo(c, p, c.look.y, c.look.z);
    const on = ss(c.t, 0.02, 0.3);
    p[C.mouth] = on;
    p[C.look] = 1 - on;
    p[C.idle] = 0.15;
    p[C.sniff] = 0.8 - 0.5 * on;
    p[C.whisk] = 0.2;
    p[C.jaw]! += (c.holding ? 0.12 : 0.24) * on;
  },
};

/** Gnawing something fixed: teeth on it, head tilted, hands braced against it. */
const chew: ActDef = {
  ease: 0.36,
  pose(c, p) {
    const on = c.soft(4, noise(c.u * 0.5, 13) > -0.4 ? 1 : 0, 9),
      th = (c.m[6]! += TAU * 5.4 * c.dt),
      j = Math.sin(th),
      tilt = c.soft(8, noise(c.u * 0.3, 15) > 0 ? 1 : -1, 5) * c.side,
      look = c.hasLook;
    // Every second or two the teeth are set anew a little further along, with a tug of the whole body.
    const seat = c.rnd(1) * 90,
      turn = c.t * 0.62 + seat,
      n = Math.floor(turn),
      x = turn - n;
    const along = c.soft(10, 0.005 * (2 * hash(n) - 1), 16),
      up = c.soft(12, 0.002 * (2 * hash(7 * n + 3) - 1), 16);
    const tug = Math.sin(Math.PI * ss(x, 0.02, 0.3)) + 0.55 * on * Math.max(0, noise(c.u * 1.7, 17 + seat));
    if (look) {
      c.look.x += along;
      c.look.y += up;
    }
    p[C.hz]! -= 0.009 * tug;
    p[C.hy]! -= 0.003 * tug;
    p[C.rx]! -= 0.05 * tug;
    p[C.lx]! += 0.09 * tug;
    p[C.rz]! += 0.05 * tilt * tug;
    p[C.hx]! += 0.004 * noise(c.u * 0.5, 18 + seat);
    if (look) {
      riseTo(p, c.look.y, c.look.z);
      p[C.mouth] = 1 - 0.25 * (1 - on);
    } else {
      sit(p, 0.2, 0);
      p[C.nx]! += 0.2;
    }
    p[C.look] = look ? 0 : 0.3;
    p[C.idle] = 0.2;
    p[C.sniff] = 0.2 + 0.4 * (1 - on);
    p[C.dz]! += 0.3 * tilt;
    p[C.nz]! += 0.12 * tilt;
    p[C.ny]! += 0.1 * tilt;
    p[C.lid] = 0.12;
    p[C.jaw]! += 0.12 + 0.13 * on * j;
    p[C.nx]! += 0.035 * on * j;
    p[C.dz]! += 0.04 * on * Math.sin(th * 0.5);
    p[C.ux]! += 0.014 * on * Math.sin(th * 0.5);
    if (look) {
      const i = tilt > 0 ? 1 : 0,
        k = ss(c.t, 0.15, 0.5);
      reach(p, i, k, 0.017 + Math.abs(c.look.x) * 0.5, Math.max(0.006, c.look.y * 0.55), c.look.z - 0.006, -0.45, -0.1, -0.2);
      curl(p, i, 0.5);
    }
  },
};

/** Forepaws rake the bedding back in turns; every so often the hind feet kick the heap away. */
const dig: ActDef = {
  ease: 0.25,
  pose(c, p) {
    const phase = c.seq(0, c.vary(1, 0.9, 1.7), (was, n) => {
      const r = c.rnd(n);
      c.after = was === 0 ? (r < 0.7 ? 1 : 2) : was === 1 ? (r < 0.75 ? 0 : 2) : 0;
      return c.after === 0 ? 0.8 + 1.2 * r : c.after === 1 ? 0.5 : 0.5 + 0.7 * r;
    });
    const rake = c.soft(4, phase === 0 ? 1 : 0, 16),
      kick = c.soft(6, phase === 1 ? 1 : 0, 24),
      hz = lerp(5.6, 3.6, c.stiff) * (0.85 + 0.3 * c.power),
      th = (c.m[8]! += TAU * hz * c.dt),
      turn = 0.25 * noise(c.u * 0.35, 17);
    p[C.rx]! += 0.03 + 0.05 * kick;
    p[C.hy]! += 0.003 + 0.007 * kick;
    p[C.ux]! += 0.06;
    p[C.lx]! += 0.05 + 0.2 * kick;
    p[C.nx]! += 0.32;
    p[C.dx]! += 0.24;
    p[C.uy]! += turn;
    p[C.ny]! += turn;
    p[C.look] = 0.1;
    p[C.idle] = 0.3;
    p[C.sniff] = 0.8 - 0.5 * rake;
    p[C.lid] = 0.25 * rake;
    p[C.earFlat] = 0.3 * rake;
    for (let i = 0; i < 2; i++) {
      const a = th + i * Math.PI,
        z = Math.sin(a),
        pull = Math.cos(a); // pull < 0 while the paw comes back along the ground
      reach(p, i, rake, 0.011 + 0.003 * z, 0.0035 + 0.012 * ss(pull, -0.1, 0.8), 0.05 + 0.019 * z, 0.45 - 0.45 * z, -0.12, 0);
      curl(p, i, 0.35 - 0.3 * z);
    }
    p[C.uz]! += 0.06 * rake * Math.sin(th);
    p[C.uy]! += 0.05 * rake * Math.cos(th);
    p[C.nx]! += 0.03 * rake * Math.sin(2 * th);
    const kt = (c.m[10] = phase === 1 ? c.m[1]! / 0.5 : c.m[10]!);
    for (let i = 2; i < 4; i++) {
      const u = clamp(kt * 2 - (i - 2) * 0.8),
        k = kick * Math.sin(Math.PI * clamp(u * 1.05));
      if (k > 0.001) {
        reach(p, i, k, 0.026, 0.004 + 0.012 * u, -0.045 - 0.055 * u, 0.4 + 0.6 * u);
        curl(p, i, -0.3);
      }
    }
    p[C.rz]! += 0.06 * kick * Math.sin(Math.PI * 2 * kt);
  },
};

/** Trotting off with something in the teeth, head high. */
const carry: ActDef = {
  ease: 0.25,
  pose(c, p) {
    const big = c.holding === 'paper' || c.holding === 'ball';
    p[C.nx]! -= 0.24;
    p[C.dx]! += 0.06;
    p[C.ux]! -= 0.05;
    p[C.jaw]! += big ? 0.2 : 0.12;
    p[C.sniff] = 0.12;
    p[C.look] = 0.45;
    p[C.idle] = 0.3;
    p[C.whisk] = 0.25;
    p[C.tailUp]! += 0.08;
  },
};
/**
 * A ball in its teeth, or a treat. With a place to look at it bends down and puts its open mouth there: the teeth close on what lies there, or let go of what
 * they hold, a little before half time, and it comes up again.
 */
const fetch: ActDef = {
  ease: 0.22,
  pose(c, p) {
    carry.pose(c, p);
    const x = c.hasLook ? clamp(c.t / c.dur) : 0,
      down = ss(x, 0.02, 0.34) * (1 - ss(x, 0.5, 0.95));
    p[C.jaw] = (c.bitten.z < 0.01 ? 0.45 : 1) * (c.holding ? 0.26 : 0.32 * ss(x, 0.08, 0.34) * (1 - ss(x, 0.48, 0.72)));
    p[C.mouth] = down;
    // (Chin up: the ball hangs clear of the ground while it runs.)
    if (c.holding === 'ball') {
      p[C.nx]! -= 0.22 * (1 - down);
      p[C.dx]! -= 0.08 * (1 - down);
    }
    p[C.look]! *= 1 - down;
    p[C.idle]! *= 1 - down;
    if (!c.holding) p[C.sniff] = 0.6 * (1 - down);
  },
};

/** Building: shove the heap forward with nose and hands, tug at strands with a shake of the head, pat it down, shred a piece. */
const nest: ActDef = {
  ease: 0.35,
  pose(c, p) {
    const phase = c.seq(0, c.vary(1, 0.9, 1.4), (_, n) => {
      const r = c.rnd(n);
      c.after = r < 0.4 ? 0 : r < 0.7 ? 1 : r < 0.86 ? 2 : 3;
      return c.after === 0 ? 1 + 0.6 * r : c.after === 1 ? 0.9 + 0.6 * r : c.after === 2 ? 0.8 : 1.8;
    });
    const push = c.soft(4, phase === 0 ? 1 : 0, 9),
      tug = c.soft(6, phase === 1 ? 1 : 0, 9),
      pat = c.soft(8, phase === 2 ? 1 : 0, 9),
      shred = c.soft(10, phase === 3 ? 1 : 0, 8),
      th = (c.m[12]! += TAU * lerp(1.5, 3.2, pat + tug) * c.dt),
      s = Math.sin(th),
      a = 0.3 * noise(c.u * 0.3, 19);
    p[C.look] = 0.1;
    p[C.idle] = 0.4;
    p[C.sniff] = 0.5;
    p[C.uy]! += a;
    p[C.ny]! += a;
    p[C.ux]! += 0.14 * (push + pat);
    p[C.nx]! += 0.18 * (push + tug);
    p[C.dx]! += 0.18 * push + 0.12 * tug;
    p[C.rx]! += 0.06 * push;
    p[C.hz]! += push * 0.009 * ss(s, -0.6, 0.6);
    p[C.hz]! -= tug * (0.006 + 0.004 * s);
    p[C.jaw]! += 0.1 * (tug + push);
    p[C.ny]! += tug * 0.2 * Math.sin(2.3 * th);
    p[C.dz]! += tug * 0.22 * Math.sin(2.3 * th + 0.5);
    p[C.nx]! -= tug * 0.12 * ss(s, -0.5, 0.5);
    const u = push + pat;
    if (u > 0.002)
      for (let i = 0; i < 2; i++) {
        const b = i ? -s : s;
        reach(
          p,
          i,
          clamp(u) * (1 - shred),
          0.015,
          0.005 + 0.008 * pat * ss(b, 0, 1) + 0.004 * push * ss(b, 0, 1),
          0.052 + 0.016 * push * b,
          -0.15 + 0.2 * pat,
        );
        curl(p, i, 0.15);
      }
    if (shred > 0.002) {
      sit(p, shred, 0.05);
      const j = Math.sin(TAU * 4.6 * c.t);
      for (let i = 0; i < 2; i++) {
        face(p, i, clamp(shred + u), 0.008, -0.036 - 0.004 * ss(s, 0, 1) * (i ? 1 : 0.3), 0.048, -0.35, -0.5, -0.9);
        curl(p, i, 0.7);
      }
      p[C.jaw]! += shred * (0.1 + 0.08 * j);
    }
  },
};

/**
 * Up on the lever with both hands, weight on it, off again; the head dips to where the reward comes. One press takes the whole of the act;
 * with little heart (power under a half) the hands only rest on the paddle.
 */
const pressLever: ActDef = {
  ease: 0.2,
  pose(c, p) {
    const once = Number.isFinite(c.dur),
      u = Math.min(c.t, 1e6) / (once ? c.dur : c.vary(1, 1.05, 1.3) * (1 + 0.4 * c.stiff)),
      x = once ? Math.min(u, 1) : u - Math.floor(u),
      up = ss(x, 0.05, 0.32) * (1 - ss(x, 0.72, 0.95)),
      press = c.power < 0.5 ? 0 : ss(x, 0.4, 0.48) * (1 - ss(x, 0.62, 0.74));
    const L = c.look,
      y = c.hasLook ? L.y : 0.05,
      z = c.hasLook ? L.z : 0.11,
      X = c.hasLook ? L.x : 0;
    p[C.rx]! -= up * clamp(0.18 + y * 4.2, 0, 0.75);
    p[C.hy]! += 0.002 * up - 0.004 * press;
    p[C.hz]! += up * clamp(z - 0.105, -0.02, 0.02) + 0.004 * press;
    p[C.lx]! += 0.05 * up;
    p[C.nx]! += 0.18 * up + 0.12 * press;
    p[C.dx]! += 0.22 * up;
    p[C.look] = 0.25;
    p[C.sniff] = 0.5;
    p[C.idle] = 0.3;
    for (let i = 0; i < 2; i++) {
      const d = ss(up, 0.12 + i * 0.1, 0.9);
      reach(p, i, d, 0.0095 + (i ? -X : X), y + 0.0035 + 0.01 * (1 - ss(up, 0.7, 1)) - 0.0075 * press, z - 0.004, 0.05 - 0.35 * press, 0, 0);
      curl(p, i, 0.15);
    }
  },
};

/** Mother crouched over the litter with the back arched, or a pup at the teat treading with its hands. */
const nurse: ActDef = {
  ease: 0.7,
  pose(c, p) {
    if (c.morph.pup > 0.45) {
      const t = Math.sin(TAU * 1.5 * c.t),
        suck = Math.sin(TAU * 2.4 * c.t);
      loaf(p, 0.6);
      p[C.rx]! -= 0.12;
      p[C.nx]! -= 0.3;
      p[C.dx]! -= 0.2 - 0.04 * suck;
      p[C.jaw]! += 0.14 + 0.05 * suck;
      p[C.idle] = 0.15;
      p[C.look] = 0;
      p[C.sniff] = 0.1;
      p[C.rz]! += 0.06 * noise(c.u * 0.5, 4);
      for (let i = 0; i < 2; i++) {
        reach(p, i, 0.9, 0.016, 0.016 + 0.004 * (i ? t : -t), 0.07 + 0.005 * (i ? -t : t), -0.8);
      }
      return;
    }
    const lick = c.soft(4, noise(c.u * 0.16, 23) > 0.25 ? 1 : 0, 3),
      l = Math.sin(TAU * 5 * c.t);
    p[C.lx]! += 0.52;
    p[C.ux]! += 0.34;
    p[C.rx]! -= 0.42;
    p[C.hy]! -= 0.011;
    p[C.nx]! += lerp(-0.02, 0.35, lick);
    p[C.dx]! += lerp(0.05, 0.4, lick);
    p[C.ny]! += c.side * 0.35 * lick;
    for (let i = 0; i < 4; i++) stance(p, i, i < 2 ? 0.008 : 0.013, i < 2 ? -0.004 : 0.008);
    p[C.lid] = 0.3 + 0.25 * (1 - lick);
    p[C.look] = 0.25;
    p[C.idle] = 0.25;
    p[C.sniff] = 0.12;
    stir(c, p, 0.8 * (1 - lick));
    p[C.jaw]! += lick * (0.1 + 0.07 * l);
    p[C.lick]! += lick * ss(l, -0.2, 0.8);
  },
};
export const FEED = { eat, drink, take, chew, dig, carry, fetch, nest, pressLever, nurse };
