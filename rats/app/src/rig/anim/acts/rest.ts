import type { ActDef, Ctx } from '../ctx';
import { clamp, hash, lerp, noise, ss, TAU } from '../math';
import { C, F, paw, type Pose } from '../pose';
import { stir } from './stir';
import { asleep, curl, loaf, reach, stance, tuck } from '../postures';

/** Dream twitches: short bursts in paws, whiskers and tail tip, minutes of nothing between. */
function dream(c: Ctx, p: Pose, k: number): void {
  const b = k * ss(noise(c.u * 0.11 + 40, 31), 0.35, 0.6) * ss(noise(c.u * 1.7, 32), 0.1, 0.6),
    f = noise(c.u * 11, 33);
  p[C.whisk]! += 0.3 * b * f;
  p[C.nosex]! += 0.12 * b * noise(c.u * 9, 34);
  p[C.earL]! += 0.3 * b * noise(c.u * 7, 35);
  p[C.jaw]! += 0.04 * b * Math.max(0, f);
  p[C.tailCurl]! += 0.05 * b * f;
  for (let i = 0; i < 4; i++) {
    const o = paw(i);
    p[o + F.pitch]! += 0.35 * b * noise(c.u * 8 + i * 9, 36);
    p[o + F.y]! += 0.0025 * b * Math.max(0, noise(c.u * 10 + i * 5, 37));
  }
}

/** A ball on one hip, belly to the inside: nose at the hind feet, tail round the outside to the face. s = side the head goes. */
function ball(p: Pose, s: number, k: number): void {
  p[C.hy]! -= 0.019 * k;
  p[C.hz]! += 0.004 * k;
  p[C.rz]! += s * 0.8 * k;
  p[C.ry]! -= s * 0.9 * k;
  p[C.rx]! += 0.05 * k;
  p[C.lx]! += 0.62 * k;
  p[C.ly]! += s * 0.5 * k;
  p[C.ux]! += 0.6 * k;
  p[C.uy]! += s * 0.5 * k;
  p[C.nx]! += 0.52 * k;
  p[C.ny]! += s * 0.58 * k;
  p[C.dx]! += 0.6 * k;
  p[C.dy]! += s * 0.62 * k;
  p[C.dz]! -= s * 0.2 * k;
  for (let i = 0; i < 2; i++) {
    const low = (i === 0) === s < 0;
    tuck(p, i, k, low ? 0.008 : 0.016, low ? 0.024 : 0.02, low ? 0.05 : 0.034, low ? 0.7 : 1.1, -0.3, 0);
    curl(p, i, 0.8);
  }
  for (let i = 2; i < 4; i++) {
    const low = (i === 2) === s < 0;
    tuck(p, i, k, low ? 0.012 : 0.022, low ? 0.026 : 0.012, low ? -0.022 : -0.014, -0.1, -0.1, 0);
    curl(p, i, 0.4);
  }
  p[C.tailSide]! -= s * 0.6 * k;
  p[C.tailUp]! -= 0.5 * k;
  p[C.tailCurl]! -= s * 0.3 * k;
  p[C.tailCurlX]! -= 0.3 * k;
  p[C.tailHold] = lerp(p[C.tailHold]!, 0.8, k);
}
/** Turn round once or twice in the head, sink, tuck, sleep; now and then a sigh or a shift. */
const sleepCurl: ActDef = {
  ease: 1.1,
  pose(c, p) {
    const s = c.side,
      down = ss(c.t, 0.1, 1.6),
      sleep = ss(c.t, 1.4, 4),
      shift = ss(noise(c.u * 0.06, 41), 0.5, 0.75);
    loaf(p, 1 - down);
    ball(p, s, down * (0.94 + 0.06 * shift));
    asleep(p, sleep);
    p[C.lid] = Math.max(p[C.lid]!, 0.35 * down);
    p[C.tailHold] = 0.12 + 0.68 * down;
    p[C.breath] = 1 + 0.35 * sleep;
    p[C.lx]! += 0.05 * shift;
    dream(c, p, sleep);
  },
};
/** Asleep in the heap: half curled against a warm back, chin over the neighbour. */
const sleepPile: ActDef = {
  ease: 1.1,
  pose(c, p) {
    const s = c.hasPartner ? (c.pPos.x >= 0 ? 1 : -1) : c.side,
      down = ss(c.t, 0.1, 1.7),
      sleep = ss(c.t, 1.4, 4.2),
      v = c.rnd(2);
    ball(p, s, down * lerp(0.55, 0.85, v));
    p[C.rz]! -= s * 0.12 * down;
    p[C.lx]! -= 0.2 * down;
    p[C.rx]! -= 0.12 * down;
    p[C.hy]! += 0.003 * down;
    asleep(p, sleep);
    p[C.tailHold] = 0.35;
    p[C.breath] = 1 + 0.3 * sleep;
    dream(c, p, sleep);
  },
};
/** Warm and safe: flat out on the belly, hind legs back like a frog, chin on the floor. */
const sleepFlat: ActDef = {
  ease: 1.1,
  pose(c, p) {
    const down = ss(c.t, 0.1, 1.5),
      sleep = ss(c.t, 1.6, 4),
      s = c.side,
      one = c.rnd(1) < 0.5 ? 1 : 0;
    p[C.hy]! -= 0.02 * down;
    p[C.lx]! -= 0.04 * down;
    p[C.ux]! += 0.02 * down;
    p[C.nx]! += 0.2 * down;
    p[C.dx]! -= 0.1 * down;
    p[C.ly]! += s * 0.16 * down;
    p[C.ny]! += s * 0.12 * down;
    p[C.dz]! += s * 0.12 * down;
    p[C.rz]! += s * 0.06 * down;
    // All four lie on the ground: a sleeping rat holds nothing up.
    for (let i = 0; i < 2; i++) {
      reach(p, i, down, 0.027 + 0.006 * hash(i + 3), 0.004, 0.066 + (i ? 0.01 : 0) * one, 0, 0.35, 0);
      curl(p, i, 0.12);
    }
    for (let i = 2; i < 4; i++) {
      reach(p, i, down, 0.047, 0.0045, (i === 2) === (one === 1) ? -0.075 : -0.04, 0, 0.6, 0);
      p[paw(i) + F.out] = 0.5 * down;
    }
    asleep(p, sleep);
    p[C.lid] = Math.max(p[C.lid]!, 0.4 * down);
    p[C.breath] = 1 + 0.3 * sleep;
    dream(c, p, sleep);
  },
};
/**
 * The first days, before the legs carry: flat on a round belly, bent like a comma, arms and legs lying out to the sides and the tail
 * straight behind. Now and then one of them rows or twitches.
 */
function splayed(c: Ctx, p: Pose, k: number): void {
  const bent = c.side * lerp(0.1, 0.45, c.rnd(11));
  p[C.hy]! -= 0.012 * k;
  p[C.rx]! += 0.34 * k;
  p[C.lx]! -= 0.38 * k;
  p[C.ux]! -= 0.26 * k;
  p[C.nx]! += 0.22 * k;
  p[C.ly]! += 0.5 * bent * k;
  p[C.uy]! += 0.5 * bent * k;
  p[C.ny]! += 0.7 * bent * k;
  for (let i = 0; i < 4; i++) {
    const hind = i > 1,
      row = ss(noise(c.u * 0.23 + i * 13, 50), 0.15, 0.55),
      a = row * noise(c.u * 1.6 + i * 7, 51),
      lie = c.rnd(12 + i);
    // Hands reach the ground beside the chest, no further; hind legs lie like a frog's, the knee out.
    if (hind) reach(p, i, k, 0.053 + 0.003 * a, 0.005 + 0.003 * row, lerp(-0.046, -0.062, lie) + 0.012 * a, 0, lerp(0.6, 1.1, lie), 0);
    else reach(p, i, k, 0.036 + 0.002 * a, 0.004 + 0.004 * row, lerp(0.056, 0.04, lie) + 0.012 * a, 0, lerp(0.4, 1.2, lie), 0);
    if (hind) p[paw(i) + F.out] = 0.7 * k;
    curl(p, i, 0.1 * lie);
  }
  p[C.tailCurl] = lerp(p[C.tailCurl]!, 0.03 * bent, k);
  p[C.tailSide]! += 0.6 * (c.rnd(16) - 0.5) * k;
  p[C.tailHold] = lerp(p[C.tailHold]!, 0.6, k);
}
/** Pups and cold rats packed together, awake or dozing. */
const huddle: ActDef = {
  ease: 0.8,
  pose(c, p) {
    const s = c.hasPartner ? (c.pPos.x >= 0 ? 1 : -1) : c.side,
      doze = 0.5 + 0.5 * noise(c.u * 0.12, 43);
    loaf(p, 1.25);
    p[C.rz]! -= s * 0.12;
    p[C.hx]! += s * 0.005;
    p[C.lx]! += 0.2;
    p[C.ux]! += 0.14;
    p[C.rx]! -= 0.2;
    p[C.hy]! += 0.003;
    p[C.nx]! += 0.02 + 0.08 * doze;
    p[C.dx]! += 0.08 * doze;
    p[C.ny]! += s * 0.16;
    p[C.lid] = 0.25 + 0.6 * doze;
    p[C.idle] = 0.35 * (1 - doze);
    p[C.look] = 0.3 * (1 - doze);
    p[C.sniff] = 0.18 * (1 - doze);
    p[C.earFlat] = 0.3;
    p[C.tailCurl] = -s * 0.14;
    p[C.tailHold] = 0.3;
    if (c.morph.pup > 0.5) {
      p[C.nx]! += 0.12 * noise(c.u * 0.6, 44);
      p[C.ny]! += 0.2 * noise(c.u * 0.5, 45);
    }
    stir(c, p, 0.75 * (1 - 0.6 * doze) * (1 - c.morph.pink));
    if (c.morph.pink > 0) splayed(c, p, c.morph.pink);
  },
};
/** Sitting quietly folded up, eyes drifting shut, ears still working. */
const rest: ActDef = {
  ease: 0.7,
  pose(c, p) {
    const deep = ss(c.t, 1.5, 9) * (0.65 + 0.35 * noise(c.u * 0.1, 46));
    loaf(p, 1);
    p[C.nx]! += 0.05 + 0.2 * deep;
    p[C.dx]! += 0.03 + 0.06 * deep;
    p[C.lid] = clamp(0.12 + 0.55 * deep + 0.3 * c.mood.sleepiness);
    p[C.idle] = 0.6 - 0.35 * deep;
    p[C.look] = 0.75 - 0.5 * deep;
    p[C.sniff] = 0.28 * (1 - deep);
    p[C.tailCurl] = c.side * 0.09;
    p[C.tailHold] = 0.25;
    p[C.earFlat] = 0.12 * deep;
    p[C.lx]! += 0.08 * deep;
    p[C.ux]! += 0.08 * deep;
    stir(c, p, 1 - 0.45 * deep);
  },
};
/** Tips over onto one side and lets everything go. */
const flop: ActDef = {
  ease: 0.3,
  pose(c, p) {
    const s = c.side,
      bend = ss(c.t, 0.05, 0.4),
      over = ss(c.t, 0.3, 0.85),
      limp = ss(c.t, 1.2, 3),
      loose = ss(c.t, 0.02, 0.4),
      ext = 0.5 + 0.5 * noise(c.u * 0.14, 47);
    p[C.hy]! -= 0.012 * bend + 0.013 * over;
    p[C.hx]! += s * 0.012 * over;
    p[C.rz]! -= s * (0.25 * bend + 1.12 * over);
    p[C.lx]! += 0.1 * bend - 0.1 * over * ext;
    p[C.ux]! += 0.1 * bend - 0.05 * over;
    p[C.uz]! -= s * 0.12 * over;
    p[C.nz]! -= s * 0.1 * over;
    p[C.dz]! += s * 0.3 * over;
    p[C.nx]! -= 0.05 * over;
    p[C.ly]! += s * 0.08 * over;
    for (let i = 0; i < 2; i++) {
      const low = (i === 0) === s > 0;
      tuck(p, i, loose, low ? 0.012 : 0.013, 0.012, 0.068 + (low ? -0.004 : 0.004) + 0.006 * ext, 0.55, 0, 0);
      curl(p, i, 0.6);
    }
    for (let i = 2; i < 4; i++) {
      const low = (i === 2) === s > 0;
      tuck(p, i, loose, low ? 0.02 : 0.02, 0.008 + 0.004 * ext, -0.034 + (low ? 0.008 : -0.014) - 0.01 * ext, 0.25, 0, 0);
      curl(p, i, 0.35);
    }
    p[C.lid] = 0.2 * over + 0.6 * limp * (0.7 + 0.3 * noise(c.u * 0.2, 48));
    p[C.idle] = 1 - 0.8 * over;
    p[C.look] = 0.9 - 0.7 * over;
    p[C.sniff] = 0.3 * (1 - limp);
    p[C.breath] = 1.2;
    p[C.tailHold] = 0.12;
    stir(c, p, 0.7 * limp);
  },
};

/** Hands forward, chest down, rump high; then weight forward and each hind leg drawn out behind with the toes spread. */
const stretch: ActDef = {
  ease: 0.35,
  pose(c, p) {
    const T = Math.min(Number.isFinite(c.dur) ? c.dur : 3.8, 5.5),
      x = c.t / T,
      bow = ss(x, 0.02, 0.24) * (1 - ss(x, 0.42, 0.58)),
      back = ss(x, 0.46, 0.64) * (1 - ss(x, 0.88, 1)),
      q = noise(c.u * 9, 49) * 0.006,
      s = c.side;
    p[C.hz]! -= 0.02 * bow;
    p[C.hy]! += 0.006 * bow;
    p[C.rx]! += 0.36 * bow;
    p[C.lx]! -= 0.26 * bow;
    p[C.ux]! -= (0.12 + q) * bow;
    p[C.nx]! -= 0.34 * bow;
    p[C.dx]! -= 0.22 * bow;
    for (let i = 0; i < 2; i++) stance(p, i, 0.003 * bow, 0.024 * bow);
    p[C.hz]! += 0.024 * back;
    p[C.hy]! -= 0.006 * back;
    p[C.lx]! -= 0.34 * back;
    p[C.ux]! -= 0.12 * back;
    p[C.nx]! -= 0.2 * back;
    p[C.dx]! += 0.1 * back;
    for (let i = 0; i < 2; i++) stance(p, i, 0, 0.014 * back);
    // One hind leg after the other trails out behind, the toes dragging, then lifted off.
    for (let i = 2; i < 4; i++) {
      const first = (i === 2) === s > 0,
        a = first ? ss(x, 0.5, 0.64) * (1 - ss(x, 0.72, 0.8)) : ss(x, 0.7, 0.8) * (1 - ss(x, 0.92, 1));
      if (a > 0) {
        tuck(p, i, a, 0.02, 0.016, -0.11, 2.35, 0, 0);
        curl(p, i, -0.1);
      }
    }
    p[C.jaw]! += 0.42 * hum(x, 0.12, 0.36);
    p[C.lick]! += 0.4 * hum(x, 0.16, 0.34);
    p[C.lid] = 0.75 * bow + 0.3 * back;
    p[C.earFlat] = 0.6 * bow;
    p[C.look] = 0.2;
    p[C.idle] = 0.3;
    p[C.sniff] = 0.1;
    p[C.tailHold] = 0.12 + 0.6 * (bow + back);
    p[C.tailUp]! += 0.25 * bow + 0.15 * back;
  },
};
const hum = (x: number, a: number, b: number): number => Math.sin(Math.PI * clamp((x - a) / (b - a))) ** 2;

/** Head back, jaw wide, tongue curling, eyes squeezed shut; a chew or two after. */
const yawn: ActDef = {
  ease: 0.3,
  pose(c, p) {
    const T = clamp(Number.isFinite(c.dur) ? c.dur : 2, 1.5, 2.6),
      x = c.t / T,
      open = ss(x, 0.12, 0.46) * (1 - ss(x, 0.62, 0.8)),
      after = ss(x, 0.8, 0.86) * (1 - ss(x, 0.96, 1.05));
    loaf(p, 0.35);
    p[C.nx]! -= 0.32 * open;
    p[C.dx]! -= 0.34 * open;
    p[C.ux]! -= 0.1 * open;
    p[C.jaw]! += 0.6 * open + after * (0.05 + 0.05 * Math.sin(TAU * 4 * c.t));
    p[C.nosex]! -= 0.22 * open;
    p[C.lick]! += 0.55 * ss(open, 0.5, 1) + 0.7 * after * ss(Math.sin(TAU * 2 * c.t), 0, 1);
    p[C.lid] = Math.max(0.9 * ss(open, 0.15, 0.7), 0.25);
    p[C.earFlat] = 0.7 * open;
    p[C.whisk]! -= 0.25 * open;
    p[C.look] = 0.2;
    p[C.idle] = 0.3 * (1 - open);
    p[C.sniff] = 0.1 * (1 - open);
  },
};
export const REST = { sleepCurl, sleepPile, sleepFlat, huddle, rest, flop, stretch, yawn };
