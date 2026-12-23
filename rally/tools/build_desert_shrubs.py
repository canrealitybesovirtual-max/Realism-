# Desert plant cards (src/render/veg.js scrubGeo / scrubMaterial): four sprays side by side, each the fan of stems one
# card of a bush shows, drawn here from scratch (own work, no source pictures): 0 creosote (open, thin dark stems, small
# olive leaves toward the tips), 1 bur-sage (low, dense, grey-green), 2 dead shrub (bare grey twigs), 3 prickly pear (pads).
# python3 tools/build_desert_shrubs.py
import os, numpy as np
from PIL import Image, ImageDraw
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'veg', 'tex')
S, K = 512, 4                      # cell size of the 'hi' atlas, supersampling
rng = np.random.default_rng(41); N = S * K
enc = lambda c: tuple(int(round(255 * (x * 12.92 if x <= .0031308 else 1.055 * x ** (1 / 2.4) - .055))) for x in c)
U = lambda a, b: rng.uniform(a, b)

class Cell:
    def __init__(s): s.im = Image.new('RGBA', (N, N), (0, 0, 0, 0)); s.d = ImageDraw.Draw(s.im)
    def px(s, p): return (N * (.5 + p[0]), N * (1 - p[1]))
    def stem(s, p, q, w, col):     # one piece of a stem: shaded side, then a thinner lit side
        a, b = s.px(p), s.px(q); w = max(1, w * N)
        s.d.line([a, b], fill=enc(np.array(col) * .55) + (255,), width=int(round(w)))
        s.d.line([(a[0] - w * .2, a[1]), (b[0] - w * .2, b[1])], fill=enc(np.array(col) * 1.25) + (255,), width=max(1, int(round(w * .5))))
    def leaf(s, p, ang, l, w, col, m=11):
        c, sn = np.cos(ang), np.sin(ang); t = np.linspace(0, 2 * np.pi, m); x, y = np.cos(t) * l / 2 + l / 2, np.sin(t) * w / 2
        s.d.polygon([s.px((p[0] + a * c - b * sn, p[1] + a * sn + b * c)) for a, b in zip(x, y)], fill=enc(np.clip(col, .005, .9)) + (255,))

def grow(C, p, ang, l, w, lev, leafy, bark, curl=.25):
    """a stem of n joints that wanders and forks; leafy(C, point, direction, height) dresses its joints"""
    n = 5 if lev else 7
    for i in range(n):
        ang += U(-curl, curl) * .5 + (np.pi / 2 - ang) * .05; q = (p[0] + np.cos(ang) * l / n, p[1] + np.sin(ang) * l / n)
        if (q[0] / .47) ** 2 + ((q[1] - .4) / (.5 + .06 * np.sin(q[0] * 23))) ** 2 > 1 and q[1] > .25 or abs(q[0]) > .47: return   # a rounded crown
        C.stem(p, q, w * (1 - .55 * i / n), bark)
        if leafy: leafy(C, q, ang, lev)
        if lev < 3 and i > (1 if lev == 0 else 0) and rng.random() < (.85 if lev < 2 else .5):
            grow(C, q, ang + rng.choice([-1, 1]) * U(.3, .85), l * U(.32, .5), w * .55, lev + 1, leafy, bark, curl)
        p = q

def creosote():
    C = Cell()
    def leafy(C, p, a, lev):
        if p[1] < .34 + U(-.08, .1) or rng.random() < .12: return
        j = U(.32, 1.5)   # each sprig hangs in its own light or shade
        for _ in range(2 + 2 * lev):
            k = j * U(.7, 1.35); C.leaf((p[0] + U(-.024, .024), p[1] + U(-.024, .024)), a + U(-1.3, 1.3), U(.008, .015), U(.0035, .006), np.array([.104, .106, .040]) * k + np.array([.05, .04, .0]) * (rng.random() < .2))
    for a in np.linspace(-1, 1, 9): grow(C, (a * .035 + U(-.01, .01), -.01), np.pi / 2 - a * .62 + U(-.08, .08), U(.72, .98), .0085, 0, leafy, [.105, .086, .07])
    return C.im
def sage():
    C = Cell()
    def leafy(C, p, a, lev):
        if rng.random() < .12: return
        j = U(.4, 1.35)
        for _ in range(3 + 2 * lev):
            k = j * U(.75, 1.3) * (.6 + .5 * min(1, p[1] / .5)); C.leaf((p[0] + U(-.022, .022), p[1] + U(-.022, .022)), a + U(-1.4, 1.4), U(.010, .019), U(.0045, .008), np.array([.205, .212, .142]) * k)
    for a in np.linspace(-1, 1, 13): grow(C, (a * .05 + U(-.01, .01), -.01), np.pi / 2 - a * .95 + U(-.1, .1), U(.36, .56) * (1.2 - .3 * abs(a)), .007, 0, leafy, [.19, .165, .13])
    return C.im
def dead():
    C = Cell()
    for a in np.linspace(-1, 1, 10): grow(C, (a * .04, -.01), np.pi / 2 - a * .75 + U(-.1, .1), U(.55, .85), .0085, 0, None, [.215, .175, .135], .4)
    return C.im
def pear():
    C = Cell()
    def pad(p, ang, l, lev):
        w = l * U(.62, .78); base = np.array([.125, .165, .07]) * U(.8, 1.15)
        for k in range(6): C.leaf((p[0] + .004 * k * np.cos(ang + 1.6) * .3, p[1] + .0015 * k), ang, l * (1 - .05 * k), w * (1 - .1 * k), base * (.62 + .1 * k), 28)   # rounded: darker rim
        c, s = np.cos(ang), np.sin(ang)
        for i in range(1, 6):   # areoles with pale spines
            for j in range(-2, 3):
                x, y = l * (i + .5 * (j & 1)) / 6, w * j / 5.4
                if (x / l * 2 - 1) ** 2 + (y / w * 2) ** 2 < .82: q = (p[0] + x * c - y * s, p[1] + x * s + y * c); C.leaf(q, U(0, 6.28), .008, .0028, [.5, .44, .3])
        if lev < 2:
            for _ in range(rng.integers(1, 4)):
                t = U(-.7, .7); q = (p[0] + (l * .93) * np.cos(ang + t * .35), p[1] + (l * .93) * np.sin(ang + t * .35))
                if abs(q[0]) < .36 and q[1] < .74: pad(q, ang + t, l * U(.72, .95), lev + 1)
    for a in (-.9, -.35, .3, .85): pad((a * .12, -.02), np.pi / 2 - a * .8, U(.22, .28), 0)
    return C.im

cells = [f() for f in (creosote, sage, dead, pear)]
for q, size in (('hi', S), ('lo', S)):
    out = np.zeros((size, size * 4, 4), 'f4')
    for i, im in enumerate(cells):
        a = np.asarray(im, 'f4') / 255; k = N // size; pm = a.copy(); pm[..., :3] = np.where(a[..., :3] <= .04045, a[..., :3] / 12.92, ((a[..., :3] + .055) / 1.055) ** 2.4) * a[..., 3:]
        pm = pm.reshape(size, k, size, k, 4).mean((1, 3)); al = pm[..., 3:]; col = pm[..., :3] / np.maximum(al, 1e-4)
        mean = pm[..., :3].sum((0, 1)) / al.sum(); fill = col * (al > .02) + mean * (al <= .02)   # colour under the empty part: the plant's mean (no dark fringe in the mips)
        for _ in range(6):   # grow the edge colours outward a little
            b = sum(np.roll(fill, (y, x), (0, 1)) for y in (-1, 0, 1) for x in (-1, 0, 1)) / 9; fill = np.where(al > .02, col, b)
        out[:, i * size:(i + 1) * size, :3] = np.where(fill <= .0031308, fill * 12.92, 1.055 * np.maximum(fill, 0) ** (1 / 2.4) - .055); out[:, i * size:(i + 1) * size, 3] = al[..., 0] ** (1 if i < 2 else .7)   # thin bare twigs survive the mips
    p = os.path.join(R, q, 'desert_shrubs_c.webp'); Image.fromarray((np.clip(out, 0, 1) * 255 + .5).astype('u1'), 'RGBA').save(p, quality=86 if q == 'hi' else 72, method=6, exact=True); print(p, os.path.getsize(p) // 1024, 'KB', [round(float((out[:, i * size:(i + 1) * size, 3] > .45).mean()), 3) for i in range(4)])
