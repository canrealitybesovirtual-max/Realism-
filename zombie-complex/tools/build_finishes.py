#!/usr/bin/env python3
"""Build the finish texture strips for zc-look.mjs from photo scans.

Usage: python3 zombie-complex/tools/build_finishes.py <polyhaven-src-dir>
  <src> holds Poly Haven 1k maps (CC0): {name}_diff.jpg, {name}_nor_gl.jpg, {name}_arm.jpg for
  painted_plaster_wall, concrete_wall_008, concrete_floor_worn_001, concrete_slab_wall
  (https://polyhaven.com/a/<name>). Metal sets come from cqc/textures/scan (ambientCG CC0).

Writes zombie-complex/textures/finish_{alb,nor,orm}.jpg: vertical strips of 11 layers of S x S (layers 0-9 = LAY 0-9, layer 10 = LAY.wpaint 12; order as in
zc-build.mjs). Each layer is stored flipped vertically, so the first row of the strip is t = 0 and the GL normal map's
green points toward +t.
  alb: albedo / mean, partly desaturated (the vertex colour sets the hue), x0.5, sRGB-encoded (mean 0.5 linear).
  nor: tangent-space normal (GL), xy boosted per finish.
  orm: R ambient occlusion (cavity), G roughness, B height (0.5 = surface; parallax depth, low spots hold water;
       layer 10: the paint's chip mask instead).
  FIN_SIZE=1024 FIN_SUFFIX=_hd with the 2k maps (+ {name}_disp.png heights) builds the PC set.
"""
import sys, os
import numpy as np
from PIL import Image

S = int(os.environ.get('FIN_SIZE', '512'))       # FIN_SIZE=1024 FIN_SUFFIX=_hd for the PC set (2k sources)
SUF = os.environ.get('FIN_SUFFIX', '')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(ROOT)
SRC = sys.argv[1] if len(sys.argv) > 1 else '.'
SCAN = os.path.join(REPO, 'cqc', 'textures', 'scan')
rng = np.random.default_rng(7)


def s2l(x): return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)
def l2s(x): x = np.clip(x, 0, 1); return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


def load(path, lin=False):
    im = Image.open(path).convert('RGB')
    if im.size[0] != S:
        if lin:
            a = s2l(np.asarray(im).astype(np.float64) / 255)
            ch = [np.asarray(Image.fromarray(a[..., i].astype(np.float32), 'F').resize((S, S), Image.LANCZOS)) for i in range(3)]
            return np.clip(np.stack(ch, -1), 0, 1)
        im = im.resize((S, S), Image.LANCZOS)
    a = np.asarray(im).astype(np.float64) / 255
    return s2l(a) if lin else a


def albedo(lin, desat=0.5, contrast=1.0, cap=2.0):
    m = lin.reshape(-1, 3).mean(0)
    r = lin / m
    lum = (r * np.array([0.2126, 0.7152, 0.0722])).sum(-1, keepdims=True)
    r = lum + (r - lum) * (1 - desat)
    r = 1 + (r - 1) * contrast
    r = np.where(r > 1, 1 + (cap - 1) * np.tanh((r - 1) / max(cap - 1, 1e-3)), r)   # soft cap on bright chips
    r = r / r.reshape(-1, 3).mean(0)
    return np.clip(r * 0.5, 0, 1)


def normal(n, boost=1.0):
    v = n * 2 - 1
    v[..., :2] *= boost
    v /= np.linalg.norm(v, axis=-1, keepdims=True)
    return v * 0.5 + 0.5


def blur(a, r):                                         # periodic box blur (seamless)
    for ax in (0, 1):
        acc = np.zeros_like(a)
        for k in range(-r, r + 1): acc += np.roll(a, k, axis=ax)
        a = acc / (2 * r + 1)
    return a


def height_to_normal(h, k):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * k
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * k
    # image rows go down; GL normal green = +v up -> -dy in image space before the layer flip below
    v = np.stack([-dx, dy, np.ones_like(h)], -1)
    v /= np.linalg.norm(v, axis=-1, keepdims=True)
    return v * 0.5 + 0.5


def vnoise(p, s):                                       # periodic value noise on the S grid, period p cells
    g = rng.random((p, p)) if s is None else np.random.default_rng(s).random((p, p))
    u = np.arange(S) / S * p
    i0 = np.floor(u).astype(int); f = u - i0; f = f * f * (3 - 2 * f); i1 = (i0 + 1) % p; i0 %= p
    a = g[np.ix_(i0, i0)]; b = g[np.ix_(i0, i1)]; c = g[np.ix_(i1, i0)]; d = g[np.ix_(i1, i1)]
    fx = f[None, :]; fy = f[:, None]
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy


def fbm(p, oct, s):
    v = 0; n = 0; a = 0.5
    for o in range(oct): v = v + vnoise(p * 2 ** o, s + o) * a; n += a; a *= 0.5
    return v / n


def disp(path):
    # height (Poly Haven 16-bit PNG), resized, normalised: mean 0.5, 2.5 sigma = full range
    im = Image.open(path)
    a = np.asarray(im).astype(np.float64)
    if a.ndim == 3: a = a[..., 0]
    a = np.asarray(Image.fromarray(a.astype(np.float32), 'F').resize((S, S), Image.LANCZOS)).astype(np.float64)
    a = (a - a.mean()) / max(a.std(), 1e-6)
    return np.clip(0.5 + a / 5.0, 0, 1)


def scanset(name, src, desat, contrast, nboost, rough=None, ao_pow=1.0, nor='nor_gl', cap=2.0):
    d = load(os.path.join(src, f'{name}_diff.jpg'), lin=True)
    n = load(os.path.join(src, f'{name}_{nor}.jpg'))
    arm = load(os.path.join(src, f'{name}_arm.jpg'))
    alb = albedo(d, desat, contrast, cap)
    lum = alb.mean(-1)
    ao = np.clip(arm[..., 0], 0, 1) ** ao_pow
    r = arm[..., 1] if rough is None else rough(arm[..., 1], lum)
    dp = os.path.join(src, f'{name}_disp.png')
    if os.path.exists(dp): h = disp(dp)                                  # B = height (parallax depth; low spots hold water)
    else: h = np.clip(0.5 - ((blur(lum, 6) - lum) * 4 + (1 - ao) * 2) * 0.5, 0, 1)
    return alb, normal(n, nboost), np.stack([ao, np.clip(r, 0.03, 1), h], -1)


def vinyl():
    # 12 in vinyl composition tiles (VCT), 2 x 2 per 0.61 m: each tile its own tone and marble streak direction, dark and
    # light chips through the body, waxed (glossy) with dull traffic wear, scuffs and heel marks, 1.5 mm bevel joints
    T = S // 2; y, x = np.mgrid[0:S, 0:S]
    tx, ty = x // T, y // T
    tone = np.array([[0.0, 0.07], [-0.06, 0.03]])[ty, tx]
    u = x / S * 2 * np.pi; v = y / S * 2 * np.pi
    turn = np.array([[0.0, 1.0], [1.0, 0.0]])[ty, tx]                      # alternate tiles quarter-turned (the laying pattern)
    w = fbm(8, 4, 61); w2 = fbm(16, 3, 67)
    along = np.where(turn > 0.5, u, v)
    streak = np.sin(along * 6 + w * 9 + w2 * 4) * 0.5 + 0.5               # marbled streaks
    streak = streak ** 3
    fl = vnoise(S // 3, 31); fl2 = vnoise(S // 5, 37)
    chips = (fl > 0.86) * 0.22 - (fl2 > 0.88) * 0.25
    scuff = fbm(6, 3, 41); heel = np.clip((vnoise(40, 71) - 0.93) * 12, 0, 1) * (vnoise(9, 73) > 0.5)
    jd = np.minimum(np.minimum(x % T, T - 1 - x % T), np.minimum(y % T, T - 1 - y % T)).astype(float)
    joint = np.clip(jd / (2.2 * S / 512), 0, 1)
    val = (1 + tone + chips + streak * 0.16 - 0.08 + (scuff - 0.5) * 0.14 - heel * 0.35) * (0.4 + 0.6 * joint)
    alb = np.repeat((val * 0.5)[..., None], 3, -1); alb[..., 2] *= 0.96; alb[..., 0] *= 1.01
    h = joint * 0.55 + (fl - 0.5) * 0.03 + (scuff - 0.5) * 0.06 + streak * 0.02
    traffic = fbm(3, 3, 79)                                               # wax worn off in lanes
    rough = np.where(joint < 1, 0.8, 0.14 + traffic * 0.32 + (scuff - 0.5) * 0.2 + heel * 0.3)
    return np.clip(alb, 0, 1), height_to_normal(h, 3.0 * S / 512), np.stack([0.5 + 0.5 * joint, np.clip(rough, 0.06, 1), np.clip(0.25 + h * 0.6, 0, 1)], -1)


def rubber():
    g = vnoise(220, 51); m = fbm(5, 3, 53)
    v = 1 + (g - 0.5) * 0.12 + (m - 0.5) * 0.1
    alb = np.repeat((v * 0.5)[..., None], 3, -1)
    return np.clip(alb, 0, 1), height_to_normal(g * 0.4, 2.0), np.stack([np.ones((S, S)) * 0.95, 0.8 + (m - 0.5) * 0.15, 0.5 + (g - 0.5) * 0.3], -1)


def flat(r):
    return np.ones((S, S, 3)) * 0.5, np.stack([np.full((S, S), .5), np.full((S, S), .5), np.ones((S, S))], -1), np.stack([np.ones((S, S)), np.full((S, S), r), np.full((S, S), .5)], -1)


def build():
    L = [None] * 11
    # 0 painted concrete walls (eggshell paint over plaster)
    L[0] = scanset('painted_plaster_wall', SRC, 0.6, 1.6, 1.6, rough=lambda r, l: 0.62 + (r - 0.92) * 2.5 + (0.5 - l) * 0.4)
    # 1 painted board-formed ceiling
    L[1] = scanset('concrete_wall_008', SRC, 0.75, 1.3, 2.0, rough=lambda r, l: 0.84 + (r - 0.74) * 1.5)
    # 2 sealed concrete floor: worn sealer, glossy lanes from the scan's own roughness, extra spread
    L[2] = scanset('concrete_floor_worn_001', SRC, 0.7, 1.35, 2.2, rough=lambda r, l: 0.28 + (r - 0.45) * 2.4 + (0.5 - l) * 0.5, cap=1.12)
    L[3] = vinyl()
    # 4 galvanised steel, 5 painted steel: ambientCG scans
    L[4] = scanset('steel', SCAN, 0.9, 1.4, 1.0, rough=lambda r, l: 0.3 + (r - 0.3) * 1.3, nor='nor')
    L[5] = scanset('paint', SCAN, 0.85, 0.6, 1.2, rough=lambda r, l: 0.42 + (r - 0.55) * 1.2, nor='nor', cap=1.08)
    L[6] = rubber()
    # 7 raw board-formed concrete
    L[7] = scanset('concrete_slab_wall', SRC, 0.55, 1.5, 2.2, rough=lambda r, l: 0.86 + (r - 0.86) * 2 + (0.5 - l) * 0.3, ao_pow=1.5)
    L[8] = flat(0.5)
    L[9] = flat(0.4)
    # 10 worn safety paint (yellow rails, orange stair, posts): paint body from the painted-metal scan, its bare-metal
    # chips as a mask in B (the shader shows steel / concrete there)
    pd = load(os.path.join(SCAN, 'paint_diff.jpg'), lin=True); pn = load(os.path.join(SCAN, 'paint_nor.jpg')); pa = load(os.path.join(SCAN, 'paint_arm.jpg'))
    chip = np.clip((blur(pa[..., 2], 1) - 0.25) * 2.5, 0, 1)
    al = albedo(pd, 0.9, 0.55, 1.08)
    L[10] = (al, normal(pn, 1.4), np.stack([pa[..., 0], np.clip(0.48 + (pa[..., 1] - 0.56) * 1.2 - chip * 0.12, 0.05, 1), chip], -1))
    out = os.path.join(ROOT, 'textures'); os.makedirs(out, exist_ok=True)
    for i, key in enumerate(['alb', 'nor', 'orm']):
        strip = np.concatenate([L[l][i][::-1] for l in range(11)], 0)    # flip each layer: first row = t 0
        if key == 'alb': strip = l2s(strip)
        Image.fromarray((np.clip(strip, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, f'finish_{key}{SUF}.jpg'), quality=92, subsampling=0 if key != 'alb' else 2)
        print(key, strip.shape, [round(float(L[l][i].mean()), 3) for l in range(11)])


build()
