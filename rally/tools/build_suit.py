#!/usr/bin/env python3
"""Cloth of the crew's overalls -> assets/characters/suit_cloth.webp (512 x 1024, own work, numpy only).

    python3 tools/build_suit.py [out.webp]

One sheet, wrapping left to right round the limb, with three bands down it (BANDS, the same as in src/people/suit.js):
sleeve (shoulder -> knitted cuff), trouser leg (hip -> ankle), body (hips -> collar).
  R, G = slope of the cloth round / along the limb, 0.5 = flat, +-0.5 = +-SLOPE
  B    = light reaching the cloth: hollows of the folds, seams and knit darker (0.8 = open cloth)
The folds are laid one by one, as cloth buckles: short pinched ridges that run across the limb where a joint squeezes the
sleeve (elbow, wrist, knee, groin), longer slanted ones where it hangs or is pulled, each round on top, with one flank
steeper than the other and tapering ends.
"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

W, H, SLOPE = 512, 1024, 0.9
SOFT = .0007   # m: how soft the valley between two folds is
#         rows        length  girth (m)
BANDS = [((0, 512), 0.62, 0.30), ((512, 832), 0.95, 0.50), ((832, 1024), 0.62, 1.05)]
rng = np.random.default_rng(1977)


def folds(rows, length, girth, zones):
    """height in metres; zones: (centre v 0..1, spread, count, mean slant rad, slant spread, ridge length m, width m, height m)"""
    n = rows[1] - rows[0]
    u, v = np.meshgrid((np.arange(W) + .5) / W * girth, (np.arange(n) + .5) / n * length)
    S = np.ones((n, W))
    for c, spread, count, slant, dslant, L, w, a in zones:
        for _ in range(count):
            u0, v0 = rng.uniform(0, girth), (c + rng.normal() * spread) * length
            th = slant * rng.choice([-1, 1]) + rng.normal() * dslant
            l, ww, aa = L * rng.uniform(.6, 1.5), w * rng.uniform(.7, 1.4), a * rng.uniform(.5, 1.2)
            du = (u - u0 + girth / 2) % girth - girth / 2
            dv = v - v0
            s, t = du * np.cos(th) + dv * np.sin(th), -du * np.sin(th) + dv * np.cos(th)
            t = t + rng.normal() * .3 * s * s / l + .3 * ww * np.sin(s / l * 5 + rng.uniform(0, 6))   # the ridge wanders
            e = np.clip(1 - (s / l) ** 2, 0, 1) ** 1.2
            k = np.where(t > 0, 1., rng.uniform(.5, .85))   # one flank steeper
            r = aa * e * np.exp(-(t / (ww * k)) ** 2)
            # cloth does not add up where two folds meet: the higher one wins, and the valley between them is the sharp part
            S += np.exp(r / SOFT) - 1
    h = SOFT * np.log(S)
    return h


out = np.zeros((H, W, 3))
Z = [
    # sleeve: elbow at .47, cuff from .915; the cloth gathers above the cuff
    [(.47, .06, 26, .18, .22, .07, .010, .0044), (.84, .04, 26, .15, .22, .06, .008, .0036), (.66, .09, 14, .75, .25, .10, .013, .0034), (.22, .11, 14, .7, .3, .11, .015, .0036), (.5, .3, 30, .5, .6, .035, .006, .0010)],
    # leg: groin at 0, knee at .5
    [(.03, .05, 20, .4, .25, .14, .019, .0060), (.5, .06, 28, .2, .25, .11, .015, .0060), (.93, .05, 22, .15, .22, .10, .014, .0054), (.27, .1, 16, .8, .3, .16, .022, .0054), (.72, .1, 16, .8, .3, .13, .020, .0050)],
    # body: folded at the waist, pulled from the arms
    [(.12, .08, 30, .12, .2, .20, .021, .0075), (.4, .12, 20, .5, .35, .18, .024, .0060), (.85, .08, 22, .9, .3, .16, .021, .0055)],
]
for (rows, length, girth), zones in zip(BANDS, Z):
    n = rows[1] - rows[0]
    h = folds(rows, length, girth, zones)
    pv, pu = length / n, girth / W
    v = ((np.arange(n) + .5) / n)[:, None]
    u = (np.arange(W) + .5) / W * girth
    ao_extra = np.ones((n, W))
    if rows[0] == 0:   # sleeve: the knitted cuff, ribs along the arm
        cuff = np.clip((v - .915) / .012, 0, 1)
        ribs = .5 + .5 * np.cos(u / girth * 2 * np.pi * 64)[None, :]
        rows_k = .5 + .5 * np.cos(v * length / .0024 * 2 * np.pi)
        h = h * (1 - cuff) + cuff * (ribs * .0009 + rows_k * .00012 + .25 * h)
        ao_extra *= 1 - cuff * (.38 * (1 - ribs))
        d = np.abs(v - .915) * length   # the seam that joins it
        h -= .0014 * np.exp(-(d / .0016) ** 2); ao_extra *= 1 - .45 * np.exp(-(d / .0018) ** 2)
    sl_u = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * pu)
    sl_v = np.gradient(h, axis=0) / pv
    out[rows[0]:rows[1], :, 0] = .5 + .5 * np.clip(sl_u / SLOPE, -1, 1)
    out[rows[0]:rows[1], :, 1] = .5 + .5 * np.clip(sl_v / SLOPE, -1, 1)
    sg = .014
    low = gaussian_filter(h, (sg / pv, sg / pu), mode=('nearest', 'wrap'))
    ao = np.clip(1 + (h - low) * 170, .4, 1.2) * ao_extra
    # the weave: threads a little lighter and darker than their neighbours (the finest the sheet can carry)
    threads = lambda a, b: gaussian_filter(rng.normal(size=(n, W)), (a, b), mode='wrap')
    grain = threads(.35, 1.5) + threads(1.1, .45); grain /= grain.std()
    twill = np.sin((np.arange(W)[None, :] / 4 + np.arange(n)[:, None] * pv / pu / 4) * 2 * np.pi)   # diagonal ribs, 4 pixels round the limb
    out[rows[0]:rows[1], :, 2] = np.clip(.8 * ao * (1 + .05 * grain + .035 * twill), 0, 1)
    # hardly any slope with it: a texel is a millimetre, three threads wide, and low sun on slopes that coarse reads as fur
    out[rows[0]:rows[1], :, 0] += .006 * grain * (1 - .7 * (ao_extra < 1))

p = sys.argv[1] if len(sys.argv) > 1 else __file__.rsplit('/tools/', 1)[0] + '/assets/characters/suit_cloth.webp'
Image.fromarray((np.clip(out, 0, 1) * 255 + .5).astype('uint8')).save(p, quality=92, method=6)
