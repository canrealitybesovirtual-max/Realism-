# Ground set g_turf (terrain grass layer, src/render/materials.js GSET): short grass seen from above, 2 m tile, painted
# blade by blade from the dark moss at the bottom to the lit blades on top, each storey shading the one below. The lawn
# and leaf scans used before have no blades in them, so bare ground between the plants read as smooth clay.
#   g_turf_c: albedo (the shader takes it as a ratio to its mean x the sward tone), g_turf_n: R,G normal (GL), B height
# python3 tools/build_turf.py
import os, numpy as np
from PIL import Image, ImageDraw
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'tex')
S, M = 3072, 2.0; PM = S / M; rng = np.random.default_rng(608)   # px, metres, px per m
enc = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 0) ** (1 / 2.4) - .055)

def blur(x, r):   # two box blurs, wrapping
    for _ in range(2):
        for ax in (0, 1):
            c = np.cumsum(np.pad(x, [(r + 1, r) if i == ax else (0, 0) for i in range(x.ndim)], 'wrap'), ax, dtype=np.float64); n = x.shape[ax]
            x = ((np.take(c, range(2 * r + 1, 2 * r + 1 + n), ax) - np.take(c, range(n), ax)) / (2 * r + 1)).astype(np.float32)
    return x
def noise(cells):   # wrapping value noise, 0..1
    g = rng.random((cells, cells)); t = np.arange(S) * cells / S; i = t.astype(int); f = t - i; f = f * f * (3 - 2 * f); j = (i + 1) % cells
    a = g[np.ix_(i, i)] * (1 - f) + g[np.ix_(i, j)] * f; b = g[np.ix_(j, i)] * (1 - f) + g[np.ix_(j, j)] * f
    return (a * (1 - f[:, None]) + b * f[:, None]).astype(np.float32)

lush, dry = noise(5) * .6 + noise(11) * .4, noise(7) * .6 + noise(17) * .4
GREEN, STRAW = np.array([.082, .118, .030]), np.array([.235, .195, .095])
base = .6 + .8 * noise(170) * noise(61); col = base[..., None] * np.array([.030, .036, .013], np.float32); hgt = .05 + .1 * noise(170)
STOREYS = 9
for s in range(STOREYS):
    up = s / (STOREYS - 1); im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); hm = Image.new('L', (S, S), 0); d, dh = ImageDraw.Draw(im), ImageDraw.Draw(hm)
    for _ in range(6200):
        x, y = rng.random(2) * S; l = lush[int(y), int(x)]; dr = dry[int(y), int(x)]
        if rng.random() > .55 + 1.2 * l - .45 * up: continue   # thin spots stay short: moss and shade show between the blades
        dead = rng.random() < (.10 + .5 * max(0, dr - .5) * 2) * (1.25 - .7 * up); a = rng.random() * 6.2832; bend = rng.normal() * (.5 if dead else .9)
        ln = PM * rng.uniform(.035, .085) * (.7 + .6 * up) * (1.3 if dead else 1); w = PM * rng.uniform(.0013, .0024) * (.6 if dead else 1)
        c = (STRAW * rng.uniform(.55, 1.15) if dead else GREEN * rng.uniform(.55, 1.35) * [rng.uniform(.8, 1.25), 1, rng.uniform(.7, 1.2)]) * (.5 + .62 * up)
        t = np.linspace(0, 1, 6); an = a + bend * t; px, py = x + np.cumsum(np.cos(an)) * ln / 6, y + np.cumsum(np.sin(an)) * ln / 6
        ww = w * np.minimum(1, (1.04 - t) * 2.2) * np.minimum(1, .5 + t * 3); nx, ny = -np.sin(an), np.cos(an)
        hv = int(255 * min(1, .12 + .62 * up + .1 * rng.random()))
        for ox in ((0, S) if px.min() < 8 else (0, -S) if px.max() > S - 8 else (0,)):
            for oy in ((0, S) if py.min() < 8 else (0, -S) if py.max() > S - 8 else (0,)):
                for side, k in ((1, 1.12), (-1, .82)):   # keeled blade: one half lit, one in shade
                    q = [(px[i] + ox + nx[i] * ww[i] * side, py[i] + oy + ny[i] * ww[i] * side) for i in range(6)] + [(px[i] + ox, py[i] + oy) for i in range(5, -1, -1)]
                    d.polygon(q, tuple(int(v) for v in np.clip(enc(c * k), 0, 1) * 255) + (255,))
                dh.line([(px[i] + ox, py[i] + oy) for i in range(6)], hv, max(1, int(w * 2)))
    a = np.asarray(im, np.float32) / 255; al = a[..., 3]; sh = blur(np.roll(al, (5, 5), (0, 1)), 7); col *= (1 - .42 * np.minimum(1, sh * 1.3))[..., None]
    c = np.where(a[..., :3] <= .04045, a[..., :3] / 12.92, ((a[..., :3] + .055) / 1.055) ** 2.4); col = col * (1 - al[..., None]) + c * al[..., None]
    h = np.asarray(hm, np.float32) / 255; hgt = np.where(h > 0, np.maximum(h, hgt), hgt)
hgt = blur(hgt, 1); low = blur(hgt, 40); hg = np.clip(.5 + (hgt - low) * 1.1 + (low - low.mean()) * .8, 0, 1)
gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)); gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)); k = 2.2; nz = 1 / np.sqrt(1 + (gx * k) ** 2 + (gy * k) ** 2)
n = np.dstack([.5 - gx * k * nz * .5, .5 + gy * k * nz * .5, hg])
L = col @ np.array([.3, .59, .11]); print('mean', col.mean((0, 1)).round(4), 'contrast', round(float(L.std() / L.mean()), 2), 'height', hg.mean().round(2), hg.std().round(2))
def write(a, s, p, q):
    f = S // s; a = a.reshape(s, f, s, f, 3).mean((1, 3)) if S % s == 0 else np.asarray(a); Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(p, 'WEBP', quality=q, method=6); print(p, os.path.getsize(p) // 1024, 'KB')
for q, s in (('hi', 1024), ('lo', 512)):
    f = S // s; write(enc(col.reshape(s, f, s, f, 3).mean((1, 3))).repeat(f, 0).repeat(f, 1), s, os.path.join(OUT, q, 'g_turf_c.webp'), 88); write(n, s, os.path.join(OUT, q, 'g_turf_n.webp'), 88)
