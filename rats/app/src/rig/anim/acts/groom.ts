import type { ActDef, Ctx } from '../ctx';
import { bearing, clamp, hash, lerp, noise, ss, TAU } from '../math';
import { C, F, paw, type Pose } from '../pose';
import { curl, face, loaf, reach, sit, stance, tuck } from '../postures';

/** Side of the head along a stroke, in head axes: 0 nose tip, 1/3 whisker pad, 2/3 eye, 1 behind the ear. */
const PATH: readonly (readonly [number, number, number])[] = [
  [0.0055, -0.024, 0.059],
  [0.0115, -0.012, 0.047],
  [0.0175, 0.003, 0.03],
  [0.0225, 0.017, 0.006],
];
function stroke(p: Pose, i: number, k: number, s: number, off: number): void {
  const u = clamp(s, 0, 0.9999) * 3,
    a = Math.floor(u),
    f = u - a,
    A = PATH[a]!,
    B = PATH[a + 1]!,
    h = f * f * (3 - 2 * f) * 0.4 + f * 0.6;
  face(
    p,
    i,
    k,
    lerp(A[0], B[0], h) + off,
    lerp(A[1], B[1], h) + off * 0.4,
    lerp(A[2], B[2], h) + off * 0.3,
    lerp(-0.5, -1.35, s),
    lerp(-0.5, -0.1, s),
    lerp(-0.9, -1.25, s),
  );
  curl(p, i, 0.35);
}
/** One stroke: up and away from the face, down over it with the paw pressed on. x 0..1 through the cycle; reach = how far back it goes. */
function wipe(p: Pose, i: number, k: number, x: number, far: number): void {
  const down = ss(x, 0.38, 0.98),
    up = ss(x, 0, 0.42);
  stroke(p, i, k, far * (up - down), 0.0055 * Math.sin(Math.PI * clamp(x / 0.42)));
}

const LICK = 0,
  ELLIPSE = 1,
  SINGLE = 2,
  OVERHEAD = 3,
  FLANK = 4;
/** Mouth to the flank: the trunk folds round to one side, the forepaws part the fur or prop the rat. */
export function lickFlank(c: Ctx, p: Pose, k: number, side: number, t: number, far: number): void {
  const nod = Math.sin(TAU * 5.6 * t) * ss(noise(t * 0.9, 3), -0.5, -0.1),
    creep = noise(t * 0.45, 7);
  p[C.ly]! += side * k * (0.52 + 0.14 * far);
  p[C.uy]! += side * k * 0.62;
  p[C.ny]! += side * k * 0.58;
  p[C.dy]! += side * k * (0.55 + 0.1 * creep);
  p[C.lx]! += k * 0.1;
  p[C.ux]! += k * 0.06;
  p[C.nx]! += k * (0.02 + 0.05 * nod);
  p[C.dx]! += k * (0.04 + 0.12 * creep + 0.09 * nod);
  p[C.rz]! += side * k * 0.12;
  p[C.uz]! -= side * k * 0.12;
  p[C.nz]! -= side * k * 0.1;
  p[C.dz]! -= side * k * 0.3;
  p[C.ry]! -= side * k * 0.3;
  p[C.rx]! -= k * 0.16;
  p[C.hy]! -= k * 0.006;
  p[C.jaw]! += k * (0.12 + 0.09 * nod);
  p[C.lick]! += k * ss(nod, -0.2, 0.7) * 0.9;
  p[C.lid] = Math.max(p[C.lid]!, k * 0.45);
  p[C.look]! *= 1 - k;
  p[C.idle]! *= 1 - 0.8 * k;
  p[C.sniff]! *= 1 - 0.7 * k;
  c.tip.set(0, -0.0262, 0.0501);
  c.mark.set(side * lerp(0.036, 0.04, far), 0.052 + 0.012 * creep, lerp(-0.012, -0.062, far) + 0.004 * nod);
  p[C.fold] = 0.92 * k;
  // Hands off the floor: folded loosely under the chest, the near one drawn in out of the way of the head.
  const near = side > 0 ? 0 : 1,
    hold = ss(k, 0.15, 0.9);
  tuck(p, 1 - near, hold, 0.012, 0.01, 0.036, 1.4, -0.1, 0);
  tuck(p, near, hold, 0.009, 0.004, 0.036 + 0.002 * noise(t * 1.3, 8), 1.3, -0.25, 0);
  curl(p, 1 - near, 0.55);
  curl(p, near, 0.6);
}

/** The cephalocaudal chain: paws licked, quick ellipses over the nose (6-7 Hz), single strokes, big strokes over the ears, then the flank. */
const groomFace: ActDef = {
  ease: 0.34,
  pose(c, p) {
    const m = c.m,
      slow = 1 + 0.35 * c.stiff;
    const phase = c.seq(LICK, c.vary(1, 1.1, 2.4), (was, n) => {
      const r = c.rnd(n + 10);
      c.after =
        was === LICK ? ELLIPSE : was === ELLIPSE ? SINGLE : was === SINGLE ? OVERHEAD : was === OVERHEAD ? (r < 0.62 ? FLANK : LICK) : LICK;
      return c.after === LICK
        ? 0.8 + 1.4 * r
        : c.after === ELLIPSE
          ? (5 + Math.floor(5 * r)) * 0.155 * slow
          : c.after === SINGLE
            ? (1 + Math.floor(2.6 * r)) * 0.3 * slow
            : c.after === OVERHEAD
              ? (3 + Math.floor(3.6 * r)) * 0.42 * slow
              : 2.4 + 3 * r;
    });
    const at = m[1]!,
      body = c.soft(4, phase === FLANK ? 1 : 0, 7),
      up = 1 - body,
      side = hash(m[3]! + 3) < 0.5 ? -c.side : c.side;
    m[6] = phase === FLANK ? side : m[6] || c.side;
    sit(p, 0.92 * up + 0.52 * body, 0.06);
    const bow = c.soft(8, phase === OVERHEAD ? 1 : phase === SINGLE ? 0.55 : phase === ELLIPSE ? 0.3 : 0, 16);
    // Upright enough to have both hands free, the chin drawn in to them.
    p[C.rx]! -= up * 0.12;
    p[C.nx]! += up * (0.12 + 0.12 * bow + 0.2 * c.morph.pup);
    p[C.dx]! += up * (0.32 + 0.1 * bow + 0.15 * c.morph.pup);
    p[C.look]! *= 0.12;
    p[C.idle]! *= 0.35;
    p[C.sniff] = 0.2;
    p[C.lid] = Math.max(p[C.lid]!, up * (0.25 + 0.45 * bow));
    p[C.earFlat]! += 0.35 * bow * up;
    // Weights of the four kinds of paw work, eased into one another.
    const wl = c.soft(10, phase === LICK ? 1 : 0, 20),
      we = c.soft(12, phase === ELLIPSE ? 1 : 0, 26),
      ws = c.soft(14, phase === SINGLE ? 1 : 0, 26),
      wo = c.soft(16, phase === OVERHEAD ? 1 : 0, 24),
      sum = Math.max(0.001, wl + we + ws + wo);
    const hz = 5.8,
      lk = Math.sin(TAU * hz * c.t),
      el = at / (0.155 * slow),
      sn = at / (0.3 * slow),
      ov = at / (0.42 * slow),
      amp = 0.75 + 0.35 * hash(Math.floor(ov) + m[3]! * 7);
    for (let i = 0; i < 2; i++) {
      const lead = (i === 0) === hash(Math.floor(sn) + m[3]!) < 0.5 ? 1 : 0.28,
        q = paw(i),
        k = up;
      let far = 0,
        ph = 0;
      far += we * (0.2 + 0.05 * Math.sin(el));
      ph += we * (el % 1);
      far += ws * (0.42 + 0.14 * Math.floor(sn)) * lead;
      ph += ws * (sn % 1);
      far += wo * amp;
      ph += wo * ((ov + (i ? 0.03 : 0)) % 1);
      wipe(p, i, k, ph / Math.max(0.001, we + ws + wo), far / sum);
      // Licking: paws held at the mouth, turned a little against each other.
      const L = wl / sum,
        tw = 0.0022 * Math.sin(TAU * 1.6 * c.t + i * 2.4);
      p[q + F.hx] = lerp(p[q + F.hx]!, (0.0062 + tw) * (i ? -1 : 1), L);
      p[q + F.hy] = lerp(p[q + F.hy]!, -0.0335 + 0.0014 * lk + tw, L);
      p[q + F.hz] = lerp(p[q + F.hz]!, 0.05 - tw, L);
    }
    p[C.jaw]! += up * wl * (0.1 + 0.07 * lk);
    p[C.lick]! += up * wl * ss(lk, -0.3, 0.8);
    p[C.dx]! += up * (wl * 0.03 * lk - 0.12 * wo * Math.sin(TAU * ov) - 0.05 * we * Math.sin(TAU * el));
    p[C.nx]! -= up * wo * 0.07 * Math.sin(TAU * ov + 0.4);
    p[C.dy]! += up * ws * 0.14 * (hash(Math.floor(sn) + m[3]!) < 0.5 ? -1 : 1) * Math.sin(Math.PI * (sn % 1));
    p[C.dz]! += up * 0.05 * noise(c.u * 0.8, 5);
    if (body > 0.002) lickFlank(c, p, body, m[6]!, c.u, 0.4);
  },
};

const groomFlank: ActDef = {
  ease: 0.4,
  pose(c, p) {
    // Works along one side, from the shoulder back to the hip and thigh; changes side after a while.
    const n = Math.floor(c.t / c.vary(1, 4, 7)),
      s = c.soft(4, (n & 1 ? -1 : 1) * c.side, 5),
      far = 0.5 + 0.5 * noise(c.u * 0.22, 9),
      k = Math.abs(s);
    // Down on its haunches and rolled up round the spot, not standing over it.
    const low = 0.46 + 0.18 * far;
    sit(p, low, 0);
    p[C.hy]! -= 0.026 * (1 - low);
    p[C.lx]! += 0.2 * (1 - low);
    lickFlank(c, p, k, Math.sign(s) || 1, c.u, far);
    // Reaching the thigh it lifts that hind leg out of the way.
    const lift = c.soft(6, far > 0.72 ? 1 : 0, 6),
      i = s > 0 ? 2 : 3;
    if (lift > 0.01) {
      tuck(p, i, lift, 0.07, -0.004, 0.004, -0.2, 0.7, 0.2);
      p[paw(i) + F.out] = 1 * lift;
      curl(p, i, -0.2);
      p[C.rz]! += -Math.sign(s) * 0.12 * lift;
    }
  },
};

/** Hind foot at the ear or neck, 8-10 strokes a second in short bursts, then the toes are licked clean. */
const scratch: ActDef = {
  ease: 0.26,
  pose(c, p) {
    const s = c.side,
      i = s > 0 ? 2 : 3,
      near = s > 0 ? 0 : 1;
    const phase = c.seq(0, c.vary(1, 0.9, 1.6), (was, n) => {
      c.after = was === 0 ? (c.rnd(n) < 0.45 ? 2 : 1) : was === 2 ? 1 : 0;
      return c.after === 0 ? 0.6 + 1.1 * c.rnd(n + 5) : c.after === 1 ? 0.22 : 0.9;
    });
    const go = c.soft(4, phase === 0 && c.t > 0.22 ? 1 : 0, 20),
      lick = c.soft(6, phase === 2 ? 1 : 0, 9),
      f = lerp(9.2, 7, c.stiff),
      a = TAU * f * c.t,
      beat = Math.sin(a);
    sit(p, 0.42, 0);
    p[C.rz]! -= s * 0.2;
    p[C.hx]! -= s * 0.007;
    p[C.hy]! -= 0.002;
    p[C.ly]! += s * 0.42;
    p[C.uy]! += s * 0.32;
    p[C.lz]! += s * 0.1;
    p[C.ny]! += s * lerp(0.1, 0.42, lick);
    p[C.nz]! -= s * 0.25 * (1 - lick);
    p[C.dz]! -= s * 0.48 * (1 - lick);
    p[C.dy]! += s * lerp(-0.3, 0.5, lick);
    p[C.dx]! += lerp(0.2, 0.55, lick);
    p[C.nx]! += 0.3 * lick;
    p[C.look]! *= 0.1;
    p[C.idle]! *= 0.3;
    p[C.sniff] = 0.1;
    p[C.lid] = 0.62 * (1 - lick) + 0.2;
    if (s > 0) p[C.earL]! -= 0.4;
    else p[C.earR]! -= 0.4;
    p[C.earFlat] = 0.4;
    // The whole rat shakes with it.
    p[C.dx]! += 0.03 * go * beat;
    p[C.uz]! += 0.02 * go * Math.cos(a);
    p[C.rz]! += 0.022 * go * Math.sin(a - 0.6);
    p[C.hx]! += 0.0012 * go * Math.sin(a - 0.3);
    p[C.tailSide]! += 0.015 * go * beat;
    const w = c.vary(3, 0, 1) + 0.3 * noise(c.u * 0.7, 2);
    // The stroke: claws rake down and back over the fur behind the ear, or on the neck.
    c.tip.set(s * 0.021, 0.004, 0.002);
    c.mark.set(s * 0.044, 0.054, 0.016);
    p[C.fold] = 0.9 * (1 - lick) * ss(c.t, 0, 0.3);
    face(
      p,
      i,
      1,
      0.04,
      lerp(0.013, -0.003, w) + 0.0075 * go * beat,
      lerp(0.001, 0.004, w) + 0.0065 * go * Math.cos(a),
      -1.15 + 0.25 * go * beat,
      -0.55,
      -0.7,
    );
    const q = paw(i);
    p[q + F.body] = 1;
    p[q + F.x] = s * 0.034;
    p[q + F.y] = 0.05;
    p[q + F.z] = -0.005;
    p[q + F.hx] = lerp(p[q + F.hx]!, s * 0.006, lick);
    p[q + F.hy] = lerp(p[q + F.hy]!, -0.034, lick);
    p[q + F.hz] = lerp(p[q + F.hz]!, 0.054, lick);
    curl(p, i, 0.5 - 0.3 * go);
    // The knee swings well clear of the flank.
    p[q + F.out] = 1.2 * (1 - 0.6 * lick);
    if (lick > 0) {
      const l = Math.sin(TAU * 5.5 * c.t);
      p[C.jaw]! += lick * (0.12 + 0.07 * l);
      p[C.lick]! += lick * ss(l, -0.2, 0.8);
    }
    stance(p, near, 0.004, 0.006);
    stance(p, 1 - near, 0.006, 0.0);
    stance(p, 5 - i, 0.006, 0.004);
  },
};

/** Grinding the incisors when at ease; the jaw muscle runs behind the eye and makes it pulse. */
const brux: ActDef = {
  ease: 0.5,
  pose(c, p) {
    loaf(p, 0.9);
    const on = c.soft(4, noise(c.u * 0.55, 4) > -0.35 ? 1 : 0, 6),
      a = TAU * (9 + 0.8 * noise(c.u, 6)) * 1,
      th = (c.m[6]! += a * c.dt);
    p[C.jaw]! += on * (0.035 + 0.035 * Math.sin(th));
    p[C.bulge]! += on * (0.45 + 0.55 * Math.sin(th - 0.4)) * ss(noise(c.u * 0.3, 8), -0.6, 0.1);
    p[C.nosex]! += 0.03 * on * Math.sin(th);
    p[C.lid] = 0.22 + 0.16 * noise(c.u * 0.25, 1);
    p[C.sniff] = 0.08;
    p[C.idle] = 0.4;
    p[C.look] = 0.45;
    p[C.earFlat] = 0.15;
    p[C.dx]! += 0.05;
  },
};

/** Nibbling another rat's fur: head and neck, then along the back; one or both forepaws steady it. */
const allogroom: ActDef = {
  ease: 0.4,
  pose(c, p) {
    const u = 0.5 + 0.5 * noise(c.u * 0.28, 11),
      nib = Math.sin(TAU * 6.2 * c.t) * ss(noise(c.u * 0.8, 12), -0.55, -0.2);
    p[C.look] = 0;
    p[C.idle] = 0.2;
    p[C.sniff] = 0.35;
    p[C.lid] = 0.3;
    if (!c.hasPartner) {
      if (c.hasLook) p[C.mouth] = 0.9;
      else p[C.nx]! += 0.2;
      p[C.nx]! += 0.03 * nib;
      p[C.jaw]! += 0.08 + 0.05 * nib;
      p[C.lick]! += 0.7 * ss(nib, -0.2, 0.7);
      return;
    } // a hand held out
    // Work point: skin over the nape or back of the partner.
    const x = lerp(c.pHead.x, c.pBack.x, u),
      y = lerp(c.pHead.y + 0.014, c.pBack.y, u),
      z = lerp(c.pHead.z, c.pBack.z, u),
      d = Math.hypot(x, z) || 1;
    c.look.set(x - (x / d) * 0.008, y + 0.001 * nib, z - (z / d) * 0.008);
    c.hasLook = true;
    p[C.mouth] = 0.95;
    const yaw = bearing(x, z, 0.9);
    p[C.ly]! += yaw * 0.25;
    p[C.uy]! += yaw * 0.3;
    p[C.ny]! += yaw * 0.25;
    p[C.rx]! -= 0.12;
    p[C.nx]! += 0.1;
    p[C.dx]! += 0.3;
    // Close up it rises over the other and works downward on the fur, instead of pushing its face through it.
    const over = c.soft(6, clamp((0.14 - Math.hypot(d, y - 0.04)) / 0.035), 5);
    p[C.rx]! -= 0.36 * over;
    p[C.hz]! -= 0.018 * over;
    p[C.hy]! += 0.004 * over;
    p[C.lx]! += 0.12 * over;
    p[C.nx]! += 0.34 * over;
    p[C.dx]! += 0.42 * over;
    p[C.jaw]! += 0.1 + 0.07 * nib;
    p[C.lick]! += 0.6 * ss(nib, 0, 0.8);
    p[C.nx]! += 0.02 * nib;
    const i = x > 0 ? 0 : 1,
      on = c.soft(4, noise(c.u * 0.3, 14) > -0.25 ? 1 : 0, 6);
    reach(p, i, on, Math.abs(x) * 0.62 + 0.008, y * 0.62 + 0.006, z * 0.68 + 0.012, -0.5, 0, -0.3);
    curl(p, i, 0.4);
  },
};
/** Being groomed: flattens, offers the neck, eyes half shut. */
const groomed: ActDef = {
  ease: 0.6,
  pose(c, p) {
    const s = c.hasPartner ? (c.pHead.x > 0 ? 1 : -1) : c.side,
      melt = ss(c.t, 0, 2.5);
    loaf(p, 0.7 + 0.5 * melt);
    p[C.nx]! += 0.22 * melt;
    p[C.dx]! += 0.12;
    p[C.nz]! -= s * 0.2 * melt;
    p[C.dz]! -= s * 0.25 * melt;
    p[C.dy]! -= s * 0.14 * melt;
    p[C.lid] = 0.45 + 0.35 * melt * (0.6 + 0.4 * noise(c.u * 0.3, 2));
    p[C.look] = 0.1;
    p[C.idle] = 0.25;
    p[C.sniff] = 0.12;
    p[C.earFlat] = 0.35 * melt;
    p[C.dx]! += 0.012 * Math.sin(TAU * 2.1 * c.t);
  },
};
export const GROOM = { groomFace, groomFlank, scratch, brux, allogroom, groomed };
