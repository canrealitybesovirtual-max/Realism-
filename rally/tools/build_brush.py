# Brush card atlas (src/render/veg.js brush kind): the soft growth along a forest edge, 4 x 2 cells, one plant group
# per cell, standing on the lower edge of its cell. brush_c: summer; brush_snow_c: the same edge in winter, bare twigs and
# young spruces with snow lying on them. Leaves are ambientCG's photographed ones (CC0: LeafSet005 / 009 / 013 / 020 / 024,
# Foliage002 / 003), set on drawn twigs; needles, bracken and heather are drawn. Painted back to front, the inside and
# the foot dark, so a card carries the depth of a bush. Colours are plain albedo (sRGB).
#   cells: 0 birch   1 rowan   2 young spruce   3 bracken   4 raspberry   5 nettle and willowherb   6 juniper, heather   7 hazel
#   winter: 0 1 3 4 6 bare twigs   2 5 7 young spruce
# python3 tools/build_brush.py [out dir]     (SRC=<assets-src dir>, default rally/assets-src)
import os, sys, math, numpy as np
from PIL import Image, ImageDraw
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); A = os.path.join(os.environ.get('SRC', os.path.join(R, 'assets-src')), 'veg', 'acg')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(R, 'assets', 'veg', 'tex')
S = 1024   # paint size of a cell; shipped at 512 (hi) and 256 (lo)
lin = lambda x: np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)
enc = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055)
rgb = lambda c: tuple(int(v) for v in np.clip(enc(np.asarray(c, float)) * 255 + .5, 0, 255))
LUM = np.array([.3, .59, .11])

def sprites(name, minpx=60):
    """every separate plant part of a scan atlas as linear RGBA, upright (long axis vertical), tight box"""
    d = os.path.join(A, name, name + '_1K-JPG'); c = np.asarray(Image.open(d + '_Color.jpg').convert('RGB')) / 255.; o = np.asarray(Image.open(d + '_Opacity.jpg').convert('L')) / 255.
    k = o.shape[0] // 256; m = o[::k, ::k] > .3; seen = np.zeros(m.shape, bool); out = []
    for y0, x0 in zip(*np.nonzero(m)):
        if seen[y0, x0]: continue
        st, part = [(y0, x0)], []; seen[y0, x0] = True
        while st:
            y, x = st.pop(); part.append((y, x))
            for a, b in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                if 0 <= a < 256 and 0 <= b < 256 and m[a, b] and not seen[a, b]: seen[a, b] = True; st.append((a, b))
        ys, xs = [p[0] for p in part], [p[1] for p in part]; y1, y2, x1, x2 = min(ys) * k, (max(ys) + 1) * k, min(xs) * k, (max(xs) + 1) * k
        if max(y2 - y1, x2 - x1) < minpx: continue
        s = np.dstack([lin(c[y1:y2, x1:x2]), o[y1:y2, x1:x2]])
        if s.shape[1] > s.shape[0]: s = np.rot90(s).copy()
        out.append(s)
    return out

class Leaf:
    """a scanned leaf toned to a wanted colour (its own light and dark kept), stalk end down; rotated copies are cached"""
    def __init__(s, sp, tone, keep=.25):
        L = sp[..., :3] @ LUM; a = sp[..., 3]; m = (L * a).sum() / a.sum(); own = sp[..., :3] / max(m, 1e-3) * (np.asarray(tone) @ LUM)
        c = (L / m)[..., None] * np.asarray(tone) * (1 - keep) + own * keep
        s.im = Image.fromarray((np.dstack([np.clip(enc(c), 0, 1), a]) * 255).astype(np.uint8), 'RGBA'); s.bank = {}
    def at(s, w, h, ang, v):
        k = (int(w / 2), int(h / 3), int(round(ang / 12)) % 30, int(v * 8))
        if k not in s.bank:
            w, h, v = k[0] * 2 + 2, k[1] * 3 + 3, (k[3] + .5) / 8; im = s.im.resize((w, h), Image.LANCZOS); r, g, b, a = im.split(); f = v ** (1 / 2.2)
            im = Image.merge('RGBA', [x.point(lambda q: min(255, q * f)) for x in (r, g, b)] + [a]); p = Image.new('RGBA', (2 * h + 4, 2 * h + 4), rgb([x * v for x in (.06, .09, .02)]) + (0,)); p.paste(im, (h + 2 - w // 2, 2))   # stalk end at the centre
            s.bank[k] = p.rotate(k[2] * 12, Image.BICUBIC)
        return s.bank[k]

class Cell:
    def __init__(s, seed): s.im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); s.d = ImageDraw.Draw(s.im); s.r = np.random.default_rng(seed)
    def u(s, a, b): return float(s.r.uniform(a, b))
    def pick(s, l): return l[s.r.integers(len(l))]
    def leaf(s, lf, x, y, ln, wd, ang, v):   # ang: degrees from upright, + = to the left
        im = lf.at(wd, ln, ang, v); s.im.alpha_composite(im, (int(x) - im.width // 2, int(y) - im.height // 2)) if im.width // 2 <= x < S - im.width // 2 and im.height // 2 <= y < S - im.height // 2 else None
    def stroke(s, pts, w0, w1, c):
        n = len(pts) - 1
        for i in range(n): s.d.line([pts[i], pts[i + 1]], fill=rgb(c), width=max(1, int(round(w0 + (w1 - w0) * i / n))))
def shade(y, depth):   # light at height y (0 foot .. 1 top) and paint depth (0 back .. 1 front)
    return (.26 + .74 * depth) * (.36 + .7 * min(1, max(0, y) * 1.45))
H = lambda y: 1 - y / S   # height fraction of a pixel row

def curve(x, y, ang, ln, bend, n=14):   # a twig: from (x, y), start angle (degrees from upright, + left), bends by `bend` over its length
    p = [(x, y)]
    for i in range(n): a = math.radians(ang + bend * i / n); x -= math.sin(a) * ln / n; y -= math.cos(a) * ln / n; p.append((x, y))
    return p
snowc, snowd = [.82, .845, .88], [.50, .56, .66]
def lay_snow(c, p, w, share):   # snow resting on the upper side of a twig: runs of uneven thickness, blue-grey underneath
    i = 0
    while i < len(p) - 2:
        n = int(c.u(2, 6)); run = p[i:i + n + 1]
        if c.u(0, 1) < share and len(run) > 1:
            q = [(x + c.u(-1, 1), y - w * .45, w * c.u(.55, 1.2) * (1 if 0 < k < len(run) - 1 else .6)) for k, (x, y) in enumerate(run)]
            for col, dy, f in ((snowd, .22, 1.), (snowc, -.12, .86)):
                v = c.u(.9, 1.); cc = rgb([k * v for k in col])
                for (x0, y0, r0), (x1, y1, r1) in zip(q, q[1:]):
                    for e in np.linspace(0, 1, max(2, int(math.hypot(x1 - x0, y1 - y0) / (w * .4)) + 1)): x, y, r = x0 + (x1 - x0) * e, y0 + (y1 - y0) * e + dy * w, (r0 + (r1 - r0) * e) * f; c.d.ellipse([x - r * 1.1, y - r * .8, x + r * 1.1, y + r * .8], fill=cc)
        i += n + int(c.u(0, 3))

def shrub(c, leaves, stems, top, twig, size, step, bark, spread=26, every=.055, tri=False, snow=False):
    """many-stemmed bush: stems fan out of one stool, side twigs carry leaves alternately (tri: raspberry's leaves of three)"""
    jobs = []
    for i in range(stems):
        a = (i / max(1, stems - 1) - .5) * 2 * spread + c.u(-6, 6); ln = S * top * c.u(.72, 1.02) * (1 - .2 * abs(a) / spread); p = curve(S * .5 + a * 2.6 + c.u(-26, 26), S + 6, a * .55, ln, a * c.u(.3, 1.1), 20); jobs.append((c.u(0, 1), p, ln))
    jobs.sort(key=lambda j: j[0])
    for k, (dep, p, ln) in enumerate(jobs):
        dep = (k + .5) / len(jobs); bc = lambda y, f=1.: [v * shade(H(y), dep) * f * 1.3 for v in bark]
        for i in range(len(p) - 1): c.stroke(p[i:i + 2], 9 * (1 - i / 22), 8 * (1 - i / 22), bc(p[i][1]))
        if snow: lay_snow(c, p[4:], 7, .3)
        for t in np.arange(.1, 1.0, every):
            q = p[int(t * (len(p) - 1))]; side = c.pick([-1, 1]); ta = side * c.u(28, 74); tl = twig * S * c.u(.6, 1.15) * (1.1 - .5 * t); tw = curve(q[0], q[1], ta, tl, -side * c.u(5, 45), 10); c.stroke(tw, 4, 1.6, bc(q[1], 1.1))
            if snow:
                for m in range(3): z = tw[int(c.u(2, 9))]; s2 = curve(z[0], z[1], ta * .5 + c.u(-50, 50), tl * .5, c.u(-20, 20), 8); c.stroke(s2, 2.4, 1.2, bc(z[1], 1.1)); lay_snow(c, s2, 5.5, .35)
                lay_snow(c, tw, 7.5, .5); continue
            n = max(2, int(tl / step))
            for j in range(n + 1):
                x, y = tw[min(10, int(round((j + .6) / (n + .6) * 10)))]; dr = ta + (c.u(-24, 24) if j == n else c.pick([-1, 1]) * c.u(24, 88)); v = shade(H(y), dep) * c.u(.6, 1.4); L = size * c.u(.75, 1.25)
                for da, f in ((58, .86), (-58, .86), (0, 1.)) if tri else ((0, 1.),): c.leaf(c.pick(leaves), x, y, L * f, L * f * c.u(.5, .82), dr + da + c.u(-8, 8), min(1.5, v))

def pinnate(c, leaves, stems=6, top=.93):   # rowan: leaves of 6-7 pairs of narrow leaflets
    for k in range(stems):
        a = (k / (stems - 1) - .5) * 52 * c.pick([1, -1]); dep = (k + .5) / stems; p = curve(S * .5 + a * 2 + c.u(-20, 20), S + 6, a * .5, S * top * c.u(.7, 1) * (1 - .1 * abs(a) / 26), a * .7, 20)
        for i in range(len(p) - 1): c.stroke(p[i:i + 2], 9 * (1 - i / 23), 8 * (1 - i / 23), [v * shade(H(p[i][1]), dep) * 1.4 for v in (.11, .095, .075)])
        for t in np.arange(.14, 1.02, .058):
            q = p[int(min(.999, t) * 20)]; side = c.pick([-1, 1]); la = side * c.u(25, 95); r = curve(q[0], q[1], la, S * c.u(.13, .185), side * c.u(10, 50), 9); v = shade(H(q[1]), dep) * c.u(.8, 1.2); c.stroke(r, 2.6, 1.6, [x * v for x in (.12, .13, .045)])
            for j in range(2, 10):
                x, y = r[j]; da = la + side * 30 * j / 9
                for sd in (-1, 1): c.leaf(c.pick(leaves), x, y, S * .042 * (1 - .035 * abs(j - 5)), S * .0135, da + sd * 62 + c.u(-9, 9), min(1.5, v * c.u(.85, 1.15)))
            c.leaf(c.pick(leaves), *r[9], S * .042, S * .0135, la + side * 38, min(1.5, v))

def spruce(c, tone, top=.96, wide=.40, snow=False):   # whorls of drooping boughs, needles along every shoot
    cx, n = S * .5, 24
    c.stroke(curve(cx, S + 4, 0, S * top, 0), 13, 3, [.05, .038, .028]); boughs = []
    for i in range(2600): t = c.u(0, .93); w = S * wide * .55 * (1 - t) ** .85; x, y = cx + c.u(-1, 1) * w, S - S * top * t; na = math.radians(c.u(-140, 140)); c.d.line([(x, y), (x - math.sin(na) * 22, y - math.cos(na) * 22)], fill=rgb([z * c.u(.16, .34) for z in tone]), width=4)   # the dark inside
    for i in range(n):
        t = i / (n - 1); y = S - S * top * (.03 + .93 * t); L = S * wide * (1 - t) ** .8 + S * .035
        for m in range(5): boughs.append((t + c.u(-.02, .02), c.u(-1, 1), y + c.u(-10, 10), L * c.u(.72, 1.08)))
    boughs.sort(key=lambda b: (int(b[0] * 7), abs(b[1]) < .5))   # the ones toward the eye last, from the foot up
    for t, f, y, L in boughs:
        side = 1 if f > 0 else -1; k = max(.22, abs(f)) ** .6; front = 1 - abs(f); p = curve(cx, y, -side * (74 - 26 * t), L * k, -side * c.u(18, 42) * (1.2 - t), 12)
        if front > .5: p = [(x, yy + (q / 12) ** 1.4 * L * .34 * front) for q, (x, yy) in enumerate(p)]   # foreshortened, pointing at the eye
        sh = (.42 + .58 * front) * (.55 + .5 * t); c.stroke(p, 5, 2, [.06 * sh, .045 * sh, .03 * sh]); m = max(4, int(L * k / 15))
        for j in range(1, m + 1):
            x, yy = p[min(12, int(round(j / m * 12)))]; out = j / m
            for sd in (-1, 1):
                sl = L * .30 * (1.12 - out) + 10; sa = -side * (74 - 26 * t) + sd * c.u(38, 62); q = curve(x, yy, sa, sl, c.u(-14, 14), 6); lit = sh * (.62 + .55 * out)
                c.stroke(q, 2.4, 1.6, [.075 * lit, .055 * lit, .032 * lit])
                for g in np.arange(0, 1.0, 4.2 / max(sl, 8)):
                    gx, gy = q[min(5, int(g * 6))]; h2 = q[min(6, int(g * 6) + 1)]; e = g * 6 - int(g * 6); gx += (h2[0] - gx) * e; gy += (h2[1] - gy) * e
                    for s2 in (-1, 1): na = math.radians(sa + s2 * c.u(26, 62)); nl = c.u(7.5, 12.5); v = lit * c.u(.7, 1.35) * (1.25 if g > .8 else 1); c.d.line([(gx, gy), (gx - math.sin(na) * nl, gy - math.cos(na) * nl)], fill=rgb([z * v for z in tone]), width=2)
        if snow and c.u(0, 1) < (.45 if front > .6 else .9): lay_snow(c, p[2 if front < .6 else 5:], c.u(10, 17) * (.7 + .5 * (1 - t)), .75)

def bracken(c, fronds=13):   # triangular fronds on bare stalks, arching out and over, thrice divided
    for k in range(fronds):
        dep = (k + .5) / fronds; a = c.pick([-1, 1]) * c.u(6, 40); st = S * c.u(.14, .46) * (1 - .25 * dep); x0 = S * .5 + a * 4 + c.u(-110, 110); p0 = curve(x0, S + 6, a * .5, st, a * .4, 6); L = S * c.u(.36, .54); fl = c.u(.4, .95)   # fl: how open the frond faces the eye
        ax = curve(*p0[-1], a * .9, L, a * c.u(1.2, 2.2), 24); end = a * .9 + a * 1.7; v0 = shade(H(p0[-1][1]) + .22, dep)
        c.stroke(p0, 7, 5, [x * v0 for x in (.12, .13, .04)]); hue = (.19, .15, .05) if k % 6 == 4 else c.pick([(.092, .150, .032), (.078, .130, .028), (.110, .158, .036)])
        for i in range(1, 24):
            t = i / 24; pl = L * .5 * (1 - t) ** .8 * fl * c.u(.85, 1.12) + 5; x, y = ax[i]; dirn = a * .9 + (end - a * .9) * t
            for sd in (-1, 1):
                pa = dirn + sd * c.u(56, 74); q = curve(x, y, pa, pl, -sd * c.u(8, 26), 10); v = v0 * c.u(.62, 1.25) * (1 if sd * a < 0 else .72)   # one half of the blade is turned from the light
                for e in range(10): w = (pl * .13 + 3) * (1 - e / 10) + 1; c.d.line([q[e], q[e + 1]], fill=rgb([z * v * .55 for z in hue]), width=int(w))
                for j in range(max(2, int(pl / 9))):
                    e = j / max(2, int(pl / 9)); gx, gy = q[min(10, int(e * 10))]; ln = (pl * .17 + 5) * (1 - e) + 4
                    for s2 in (-1, 1): na = math.radians(pa + s2 * c.u(50, 70)); tx, ty = gx - math.sin(na) * ln, gy - math.cos(na) * ln; nx, ny = math.cos(na) * 3, -math.sin(na) * 3; f = v * c.u(.7, 1.35); c.d.polygon([(gx + nx, gy + ny), (tx, ty), (gx - nx, gy - ny)], fill=rgb([z * f for z in hue]))
        c.stroke(ax, 4, 1.5, [x * v0 for x in (.14, .16, .05)])

def weeds(c, net, seed, stems=19):   # nettles with their pairs of toothed leaves, willowherb spikes and grass heads between
    for i in range(22): x = S * c.u(.08, .92); h = S * c.u(.5, .72); p = curve(x, S + 4, c.u(-8, 8), h, c.u(-10, 10), 12); c.stroke(p, 3, 2, [.10, .10, .04]); L = S * c.u(.2, .28); c.leaf(c.pick(seed), *p[-1], L, L * .16, c.u(-14, 14), c.u(.5, 1.))
    for i in range(stems):
        dep = (i + .5) / stems; x = S * c.u(.08, .92); h = S * c.u(.45, .9) * (1 - .5 * abs(x / S - .5)); herb = i % 5 == 3; p = curve(x, S + 4, c.u(-10, 10), h, c.u(-16, 16), 22); v0 = .35 + .65 * dep
        c.stroke(p, 5, 2.5, [z * v0 for z in ((.13, .07, .045) if herb else (.085, .115, .035))])
        for j in range(3, 23, 1 if herb else 2):
            t = min(1, j / 22 + c.u(-.01, .01)); qx, qy = p[min(22, j)]; v = shade(H(qy), dep) * c.u(.7, 1.3)
            if herb and t > .66:
                for _ in range(7): r = c.u(3, 6.5); ex, ey = qx + c.u(-1, 1) * 30 * (1.25 - t), qy + c.u(-10, 10); f = c.u(.6, 1.15) * v; c.d.ellipse([ex - r, ey - r, ex + r, ey + r], fill=rgb([z * f for z in (.26, .085, .20)]))
                continue
            for sd in ((-1, 1) if herb else (-1, 1, c.pick([-.35, .35]))): L = S * (.128 if not herb else .085) * (1.12 - .6 * t) * c.u(.75, 1.2) * (1 if abs(sd) == 1 else .75); c.leaf(c.pick(net), qx, qy, L, L * (c.u(.36, .52) if not herb else .2), sd * (c.u(60, 125) if not herb else c.u(35, 60)), min(1.5, v * c.u(.8, 1.2)))

def heath(c):   # juniper: dense upright sprays; heather mats at its foot
    tone, r = (.058, .082, .040), []
    for i in range(420): x = c.u(-1, 1); r.append((abs(x) * .4 + c.u(0, 1), x))
    for k, (_, x) in enumerate(sorted(r, key=lambda q: -q[0])):
        dep = k / 420; b = S * c.u(.05, .62) * (1 - x * x * .6); q = curve(S * .5 + x * S * .27, S - b, -x * 30 + c.u(-16, 16), S * c.u(.09, .19), -x * 12 + c.u(-20, 20), 9); lit = shade(H(q[-1][1]), dep) * c.u(.7, 1.3)
        for i in range(9):
            for e in (0, .5):
                gx, gy = q[i][0] + (q[i + 1][0] - q[i][0]) * e, q[i][1] + (q[i + 1][1] - q[i][1]) * e
                for s2 in (-1, 1, -1): na = math.radians(-x * 30 + s2 * c.u(18, 58)); nl = c.u(7, 12); f = lit * c.u(.7, 1.4); c.d.line([(gx, gy), (gx - math.sin(na) * nl, gy - math.cos(na) * nl)], fill=rgb([z * f for z in tone]), width=2)
    for i in range(300):
        dep = i / 300; x = S * c.u(.03, .97); q = curve(x, S + 4, c.u(-20, 20), S * c.u(.07, .2), c.u(-20, 20), 8); v = (.45 + .55 * dep); fl = c.u(0, 1) < .3; c.stroke(q, 2.4, 1.4, [.06 * v, .042 * v, .03 * v])
        for j in range(2, 9):
            for _ in range(5): f = v * c.u(.6, 1.3); rr = c.u(1.6, 3.4); ex, ey = q[j][0] + c.u(-7, 7), q[j][1] + c.u(-7, 7); c.d.ellipse([ex - rr, ey - rr, ex + rr, ey + rr], fill=rgb([z * f for z in ((.17, .09, .13) if fl and j > 3 else (.075, .080, .032))]))

def finish(cells, name):
    im = Image.new('RGBA', (S * 4, S * 2)); box = []   # every plant fills its cell; its width / height goes to veg.js BRUSH.w
    for i, c in enumerate(cells):
        m = np.asarray(c.im)[..., 3]; xs = np.nonzero(m.max(0) > 60)[0]; y0 = max(0, np.nonzero(m.max(1) > 60)[0][0] - 8); x0, x1 = max(0, xs[0] - 8), min(S, xs[-1] + 9); box.append(float(round((x1 - x0) / (S - y0), 2)))
        im.paste(c.im.crop((x0, y0, x1, S)).resize((S - 24, S - 12), Image.LANCZOS), (S * (i % 4) + 12, S * (i // 4) + 12))
    print(name, 'width / height', box)
    a = np.asarray(im).astype(np.float32) / 255; al = a[..., 3:]; pm = np.dstack([lin(a[..., :3]) * al, al])
    for q, sz in (('hi', 512), ('lo', 256)):
        r = np.stack([np.asarray(Image.fromarray(pm[..., i], 'F').resize((sz * 4, sz * 2), Image.BOX)) for i in range(4)], -1); al2 = np.clip(r[..., 3] * 1.25, 0, 1); col = r[..., :3] / np.maximum(r[..., 3:], 1e-3)
        # colour of the plant spreads into the empty pixels: no dark or pale rim where the picture is filtered
        fill, w = r[..., :3].copy(), r[..., 3:].copy()
        for n in (4, 16, 64): f = np.stack([np.asarray(Image.fromarray(r[..., i], 'F').resize((sz * 4 // n, sz * 2 // n), Image.BOX).resize((sz * 4, sz * 2), Image.BILINEAR)) for i in range(4)], -1); fill += f[..., :3] * .02; w += f[..., 3:] * .02
        col = np.where(r[..., 3:] > .5, col, fill / np.maximum(w, 1e-4)); px = np.dstack([np.clip(enc(col), 0, 1), al2]); d = os.path.join(OUT, q); os.makedirs(d, exist_ok=True)
        f = os.path.join(d, name + '.webp'); Image.fromarray((px * 255 + .5).astype(np.uint8), 'RGBA').save(f, quality=84, method=6, exact=True); print(f, os.path.getsize(f) // 1024, 'KB')
    for i, c in enumerate(cells): m = pm[S * (i // 4):S * (i // 4 + 1), S * (i % 4):S * (i % 4 + 1)]; print(name, i, 'cover', round(float(m[..., 3].mean()), 2), 'mean', np.round(m[..., :3].sum((0, 1)) / m[..., 3].sum(), 3))

if __name__ == '__main__':
    oval, serr, net, seed, narrow = [sprites(n) for n in ('LeafSet024', 'LeafSet009', 'LeafSet005', 'Foliage002', 'LeafSet013')]; seed = [s for s in seed if s.shape[0] > 500]
    T = lambda l, *t: [Leaf(s, k) for s in l for k in t]
    C = [Cell(100 + i) for i in range(8)]
    shrub(C[0], T(oval, (.092, .150, .032), (.112, .162, .036), (.072, .124, .028)), 9, .95, .20, 27, 19, (.13, .075, .06))
    pinnate(C[1], T(narrow, (.070, .122, .034), (.088, .136, .034)))
    spruce(C[2], (.052, .086, .032))
    bracken(C[3])
    shrub(C[4], T(oval, (.068, .122, .032), (.086, .138, .036), (.13, .16, .08)), 10, .74, .19, 44, 40, (.13, .10, .05), 40, .075, True)
    weeds(C[5], T(net, (.058, .108, .028), (.074, .124, .032)), T(seed, (.24, .185, .095), (.16, .15, .06)))
    heath(C[6])
    shrub(C[7], T(serr + oval, (.066, .118, .028), (.084, .134, .030)), 8, .97, .21, 42, 32, (.10, .082, .06), 30)
    finish(C, 'brush_c')
    W = [Cell(200 + i) for i in range(8)]
    for i, (n, t, tw) in {0: (9, .95, .24), 1: (7, .9, .2), 3: (11, .6, .16), 4: (8, .72, .22), 6: (12, .5, .14)}.items(): shrub(W[i], None, n, t, tw, 0, 1, (.10, .068, .052), 30, .05, False, True)
    for i, (t, w) in {2: (.96, .40), 5: (.7, .42), 7: (.95, .32)}.items(): spruce(W[i], (.044, .068, .030), t, w, True)
    finish(W, 'brush_snow_c')
