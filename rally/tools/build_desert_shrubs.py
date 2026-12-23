# Desert plant atlas (src/render/veg.js bushGeo / bushMaterial, src/gen/scrub.js SCRUB_KIND), 2048 x 768, own work, no source
# pictures: every plant is grown in 3D at true size (tools/plantkit.py) and photographed from the side.
#   upper 512 px, what one card near the eye shows: a branch of creosote (512 x 512), of a dead shrub (512 x 512), and
#     512 x 256 each, slices through whole plants: brittlebush over bur-sage, prickly pear over bunch grass
#   lower 256 px, eight whole plants for the one card of a distant one: 3 x creosote, dead, brittlebush, bur-sage, pear, grass
# python3 tools/build_desert_shrubs.py [preview.png]
import os, sys, numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plantkit import Plant, flat_leaf, arc, at, ats, unit, enc
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'veg', 'tex')
UP = np.array([0, 1., 0])

def fork(p, L, T, base, az, el, l, r, lev, deep, start, step, turn=.5):
    """a crooked stem that forks from `start` of its length on; L: lines to draw, T: twigs that carry leaves"""
    k = arc(p.r, base, az, el, l, p.u(-.25, .3), 12, .2); L.append((k, r, r * .5)); T.append((k, lev))
    if lev < deep:
        for t in np.arange(start, .98, step * p.u(.8, 1.2)):
            q, d = at(k, t); e = np.arcsin(np.clip(d[1], -1, 1)); a = np.arctan2(d[2], d[0])
            fork(p, L, T, q, a + p.u(-1, 1) * turn * 2, e + p.u(-.75, .45) * turn, l * p.u(.3, .5) * (1.15 - .45 * t), r * .6, lev + 1, deep, .22, step * 1.5, turn)

def leaf_on(p, T, px, gap, size, wide, tone, frm=.1, sprig=22, up=.8, own=1):
    """small leaves along the twigs from `frm` of each on; each sprig hangs in its own light"""
    A, B, C = [], [], []
    for k, lev in T:
        n = int(np.linalg.norm(np.diff(k, axis=0), axis=1).sum() / gap) * (lev >= own)
        if n: q, d = ats(k, p.r.uniform(frm if lev > 1 else .45, 1, n)); o = unit(p.r.normal(0, 1, (n, 3))); A.append(q + o * size * .4); B.append(unit(d * .7 + o)); C.append(unit(p.r.normal(0, .6, (n, 3)) + [0, up, .5]))
    A, B, C = map(np.concatenate, (A, B, C)); n = len(A); g = np.repeat(p.r.uniform(.75, 1.25, n // sprig + 1), sprig)[:n] * p.r.uniform(.75, 1.25, n)
    p.leaves(A, B, C, size * p.r.uniform(.7, 1.3, n), size * wide, flat_leaf(tone, 12, 6), px, g * np.where(p.r.random(n) < .08, 1.35, 1), .2)

CREO, CBARK, DEAD = (.175, .185, .058), (.235, .205, .170), (.36, .315, .255)
def branch(seed, dead):
    """one card: the few crooked stems on one side of a shrub, bare below, leafy toward the ends; 1 x 1 m"""
    p = Plant(seed); px = 1 / 1024; L, T = [], []
    for a, l in ((-.46, .64), (-.20, .74), (.04, .78), (.28, .70), (.52, .58)) if not dead else ((-.62, .62), (-.28, .76), (.04, .74), (.34, .70), (.70, .54)):
        fork(p, L, T, np.array([a * .05, 0, 0]), p.u(-.35, .35) + (0 if a > 0 else np.pi), np.pi / 2 - abs(a) * 1.05, l, .0060 if dead else .0052, 0, 3, .28, .115 if dead else .095, .62)
    p.stems(L, px, DEAD if dead else CBARK)
    if not dead: leaf_on(p, T, px, .0068, .0118, .5, CREO, .3)
    p.shade(1.1, .05, .42, True); return p, (-.5, .5, 1.)
def shrub(seed, dead, H=1.25, wide=1.):
    """the whole of it: stems on every side from upright to well out to the ground, none like the next; radius 1 m, height H"""
    p = Plant(seed); px = 2.3 / 512; L, T = [], []; n = 17
    for i in range(n):
        t = (i + .5) / n; tilt = .08 + 1.12 * t ** .8 + p.u(-.12, .12); az = i * 2.4 + p.u(-.4, .4); s = p.u(.66, 1.12)
        fork(p, L, T, np.array([np.cos(az), 0, np.sin(az)]) * .1 * t, az, np.arctan2(np.cos(tilt) * H, np.sin(tilt) * wide), s * np.hypot(np.cos(tilt) * H, np.sin(tilt) * wide) * .80, .010, 0, 3, .3, .125 if not dead else .15, .6)
    p.stems(L, px, DEAD if dead else CBARK)
    if not dead: leaf_on(p, T, px, .013, .026, .55, CREO, .25)
    p.shade(1.1, .09, .36, True); return p, (-1.15, 1.15, 1.12 * H)

def mound(seed, whole, tone, size, wide, h, stalks, twiggy, ragged):
    """a low cushion: leaves in rosettes on the ends of many short stems that reach the outline from the ground up; radius 1 (x .5 m)"""
    p = Plant(seed); R0 = .5; px = 2.2 * R0 / (512 if whole else 1024); L, T = [], []; n = 150 if whole else 95
    for i in range(n):
        az = p.u(0, 2 * np.pi); y = p.u(0, 1) ** .8; z = (.99 if whole else .55); d = np.array([np.cos(az) * np.sqrt(1 - y * y), y * h, np.sin(az) * np.sqrt(1 - y * y) * z]) * R0 * p.u(1 - ragged, 1.03)
        k = np.linspace(0, 1, 7)[:, None]; c = d * k + np.array([0, .16, 0]) * R0 * k * (1 - k) + p.r.normal(0, .010, (7, 3)) * k; L.append((c, .0032, .0016)); T.append((c, 1))
        for _ in range(3): q, dd = at(c, p.u(.55, .95)); e = arc(p.r, q, np.arctan2(dd[2], dd[0]) + p.u(-1.4, 1.4), p.u(-.1, 1.2), R0 * p.u(.12, .26), .2, 6, .2); L.append((e, .0018, .0011)); T.append((e, 2))
    p.stems(L, px, (.30, .26, .20))
    A, B, C = [], [], []
    for k, lev in T:   # a rosette at each end, dry leaves further in
        m = 9 if lev == 2 else 12; q, d = ats(k, 1 - p.r.random(m) ** 1.6 * (.5 if lev == 2 else .35)); o = unit(p.r.normal(0, 1, (m, 3))); A.append(q); B.append(unit(d * .55 + o * .9 + UP * .2)); C.append(unit(o * .5 + [0, .8, .4]))
    A, B, C = map(np.concatenate, (A, B, C)); n = len(A); keep = (A[:, 1] > .012) & (p.r.random(n) > twiggy); A, B, C = A[keep], B[keep], C[keep]; n = len(A)
    p.leaves(A, B, C, size * p.r.uniform(.6, 1.25, n), size * wide, flat_leaf(tone, 14, 9), px, np.repeat(p.r.uniform(.8, 1.2, n // 9 + 1), 9)[:n] * p.r.uniform(.8, 1.2, n), .3)
    for i in range(stalks):   # dry flower stalks over the leaves
        x = p.u(-.8, .8); f = arc(p.r, np.array([x * R0 * .8, h * R0 * np.sqrt(1 - x * x) * .75, p.u(-.2, .2)]), p.u(0, 6.28), 1.45, R0 * p.u(.3, .48), p.u(-.2, .5), 7, .1); p.stems([(f, .0014, .001)], px, (.40, .32, .17)); a = np.repeat(f[-1:], 7, 0); o = unit(p.r.normal(0, 1, (7, 3))); p.leaves(a, o, o[::-1] + UP, .018, .008, flat_leaf((.42, .30, .10), 8, 5), px)
    p.shade(1.5, .04, .22, True); return p, (-1.1 * R0, 1.1 * R0, (h + (.36 if stalks else .12)) * R0)
def brittle(whole): return mound(51, whole, (.37, .375, .26), .040, .52, .80, 16, .0, .30)
def sage(whole): return mound(53, whole, (.25, .262, .155), .024, .5, .74, 0, .08, .42)

def pear(whole):
    """prickly pear: flat pads that grow out of each other's rims, every way round, some with fruit; radius 1 (x .5 m)"""
    p = Plant(57); R0 = .5; px = 2.2 * R0 / (512 if whole else 1024)
    def pad(q, az, el, l, lev):
        u = unit(np.array([np.cos(az) * np.cos(el), np.sin(el), np.sin(az) * np.cos(el)])); tw = p.u(0, 3.14); s = unit(np.cross(u, UP) + 1e-3); f = np.cross(s, u); s, f = s * np.cos(tw) + f * np.sin(tw), f * np.cos(tw) - s * np.sin(tw); w = l * p.u(.68, .84); n = int(l * w / px ** 2 * 7)
        a, b = p.u(0, 6.283, n), np.sqrt(p.r.random(n)); d = np.stack([b * np.cos(a), b * np.sin(a), np.sqrt(1 - b * b) * np.where(p.r.random(n) < .5, 1, -1)], 1); th = l * .11; P = q + u * l * .5 + d[:, :1] * u * l * .5 + d[:, 1:2] * s * w * .5 * (1 + .12 * d[:, :1]) + d[:, 2:] * f * th; N = unit(d[:, :1] * u / l + d[:, 1:2] * s / w + d[:, 2:] * f / (2 * th)); tone = np.array([.150, .205, .085]) * p.u(.85, 1.2)
        rim = np.clip(np.hypot(d[:, 0], d[:, 1]) ** 6, 0, 1)[:, None]; C = tone * (.82 + .3 * np.abs(N @ np.array([.2, .75, .6]))[:, None]) * (1 - .12 * rim) + rim * np.array([.05, .02, .01])
        a, b = d[:, 0] * 4.2, d[:, 1] * 3.6; spine = ((np.abs(a - np.round(a)) < .1) & (np.abs(b + .5 * (np.round(a) % 2) - np.round(b + .5 * (np.round(a) % 2))) < .1))[:, None]; C = np.where(spine, np.array([.52, .46, .32]), C)
        p._add(P, C, N, np.zeros(n, int)); p.leafP.append(q + u * l * np.linspace(.1, .9, 6)[:, None]); p.leafA.append(np.full(6, l * w / 7)); p.ng += 1
        if lev > 1 and p.u(0, 1) < .5:   # fruit on the rim
            for a in p.u(-.8, .8, 3): c = q + u * l * (.5 + .52 * np.cos(a)) + s * w * .52 * np.sin(a); d = unit(p.r.normal(0, 1, (900, 3))); p._add(c + d * [.011, .017, .011], np.array([.20, .035, .045]) * (.7 + .5 * np.abs(d[:, 1:2])), d, np.zeros(900, int)); p.leafP.append(c[None]); p.leafA.append(np.array([.0008])); p.ng += 1
        if lev < 3:
            for _ in range(p.r.integers(1, 4 if lev < 2 else 3)): a = p.u(-.95, .95); c = q + u * l * (.5 + .47 * np.cos(a)) + s * w * .47 * np.sin(a); v = unit(u * np.cos(a) + s * np.sin(a) * .8 + UP * .25 + p.r.normal(0, .25, 3)); (c[1] < .62 * R0 and np.hypot(c[0], c[2]) < .72 * R0) and pad(c - v * .008, np.arctan2(v[2], v[0]), np.arcsin(np.clip(v[1], -.2, 1)), l * p.u(.8, 1.02), lev + 1)
    for i in range(9 if whole else 6): az = i * 2.4 + p.u(-.4, .4); r = np.sqrt((i + .4) / 9) * .5 * R0; pad(np.array([np.cos(az) * r, -.015, np.sin(az) * r * (1 if whole else .4)]), az, p.u(.7, 1.35), p.u(.13, .175), 0)
    p.shade(1.2, .05, .3); return p, (-1.1 * R0, 1.1 * R0, 1.05 * R0)
def grass(whole):
    """dry bunch grass: a fountain of thin blades out of a tight foot, a few seed heads; radius 1 (x .35 m)"""
    p = Plant(61); R0 = .35; px = 2.2 * R0 / (512 if whole else 1024); L = []
    for i in range(620 if whole else 330):
        az = p.u(0, 6.283); t = p.u(0, 1) ** .7; r = .05 * p.u(0, 1); l = R0 * p.u(.75, 1.3) * (1 - .15 * t); f = arc(p.r, np.array([np.cos(az) * r, -.005, np.sin(az) * r]), az, 1.5 - .85 * t, l, p.u(.3, 1.3) * t + .1, 10, .06); L.append(((f, .0013, .0006), np.array([.46, .365, .19]) * (p.u(.65, 1.15) if p.u(0, 1) < .8 else .5)))
    for s, c in L: p.stems([s], px, c)
    p.shade(1.1, .04, .35, True); return p, (-1.1 * R0, 1.1 * R0, 1.28 * R0)

def shot(pb, w, h, size=1024):
    """the plant's box drawn at `size` px and averaged down to w x h, linear, not premultiplied"""
    p, (x0, x1, y1) = pb; im = p.draw(size, x0, x1, y1); im[:, :size // 128] = im[:, -size // 128:] = im[:size // 128] = 0; im[..., :3] *= im[..., 3:]; im = im.reshape(h, size // h, w, size // w, 4).mean((1, 3)); im[..., :3] /= np.maximum(im[..., 3:], 1e-4); return im
def tone_to(im, mean): m = (im[..., :3] * im[..., 3:]).sum((0, 1)) / im[..., 3].sum(); im[..., :3] *= mean / m; return im
mean = lambda im: (im[..., :3] * im[..., 3:]).sum((0, 1)) / im[..., 3].sum()

near = [shot(branch(41, False), 512, 512), shot(branch(45, True), 512, 512)] + [shot(f(False), 512, 256) for f in (brittle, sage, pear, grass)]
far = [shot(p, 256, 256, 512) for p in (shrub(71, False), shrub(72, False, 1.25, .85), shrub(73, False, 1.25, 1.1), shrub(75, True, 1.05), brittle(True), sage(True), pear(True), grass(True))]
for i, im in enumerate(far): tone_to(im, mean(near[max(0, i - 2)]) * .92)   # one colour at every distance: the near cards darken toward the middle of the crown (veg.js), the far one brings its own shade
def fill(im, k):   # colour under the empty part: the plant's mean, its edge colours grown outward a little (no dark fringe in the mips)
    a, col = im[..., 3:], im[..., :3]; f = np.where(a > .02, col, mean(im))
    for _ in range(6): b = sum(np.roll(f, (y, x), (0, 1)) for y in (-1, 0, 1) for x in (-1, 0, 1)) / 9; f = np.where(a > .02, col, b)
    return np.dstack([enc(f), a ** k])   # thin twigs survive the mips
out = np.zeros((768, 2048, 4))
for (x, y), im, k in zip(((0, 0), (512, 0), (1024, 0), (1024, 256), (1536, 0), (1536, 256)), near, (.85, .6, 1, .9, 1, .7)): out[y:y + im.shape[0], x:x + im.shape[1]] = fill(im, k)
for i, im in enumerate(far): out[512:, i * 256:(i + 1) * 256] = fill(im, (.7, .7, .7, .55, 1, .9, 1, .7)[i])
im = Image.fromarray((np.clip(out, 0, 1) * 255 + .5).astype('u1'), 'RGBA')
for q, Q in (('hi', 86), ('lo', 72)): p = os.path.join(R, q, 'desert_shrubs_c.webp'); im.save(p, quality=Q, method=6, exact=True); print(p, os.path.getsize(p) // 1024, 'KB')
print('mean', [np.round(mean(i), 3).tolist() for i in near], 'cover', [round(float((i[..., 3] ** .7 > .45).mean()), 2) for i in near + far])
if len(sys.argv) > 1: b = Image.new('RGBA', im.size, (196, 158, 118, 255)); b.alpha_composite(im); b.convert('RGB').save(sys.argv[1])
