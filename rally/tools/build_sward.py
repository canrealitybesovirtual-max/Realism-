# Ground-cover card atlas (src/render/veg.js cover kind): 8 strips, each 2.4 m of cover seen from the side, that
# wrap around in u, painted back to front from ambientCG's photographed blades / seed heads / leaves (CC0:
# Foliage001-007, LeafSet005 / 020 / 022). Colour is stored as a ratio: every strip's mean (linear, alpha weighted)
# is 0.25 grey, so the shader multiplies by 4 x the sward tone of the ground it stands on (materials.js swardTone)
# and the cover can never differ from the terrain in colour, only in detail. (Strip 7: mean 0.125 and a tone of its own,
# since white flowers do not take the colour of the ground; the printed mean colour x 2 is COVER.tone[7] in veg.js.)
#   strips (top row first): 0 turf  1 meadow  2 dry meadow  3 seed heads  4 dwarf shrub (blueberry / heath)
#                           5 broad-leaved weeds  6 dry bunch grass  7 flowering meadow (white umbels, buttercups, fireweed)
# python3 tools/build_sward.py      (SRC=<assets-src dir>, default rally/assets-src)
import os, numpy as np
from PIL import Image
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); A = os.path.join(os.environ.get('SRC', os.path.join(R, 'assets-src')), 'veg', 'acg')
W, H, PXM = 4096, 512, 4096 / 2.4           # paint size of a strip (twice the 'hi' size), horizontal pixels per metre
rng = np.random.default_rng(1977)
lin = lambda x: np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)
enc = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 0) ** (1 / 2.4) - .055)

def sprites(name, minpx=20):
    """every separate plant part of an atlas: float RGBA (linear), upright, tight box"""
    d = os.path.join(A, name, name + '_1K-JPG'); c = Image.open(d + '_Color.jpg').convert('RGB'); o = Image.open(d + '_Opacity.jpg').convert('L')
    m = np.asarray(o.resize((256, 256), Image.BOX)) > 40; lab = np.zeros(m.shape, int); out = []; n = 0
    c, o = np.asarray(c) / 255., np.asarray(o) / 255.; k = o.shape[0] // 256
    for y0, x0 in zip(*np.nonzero(m)):
        if lab[y0, x0]: continue
        n += 1; st = [(y0, x0)]; lab[y0, x0] = n; ys, xs = [], []
        while st:
            y, x = st.pop(); ys.append(y); xs.append(x)
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    a, b = y + dy, x + dx
                    if 0 <= a < 256 and 0 <= b < 256 and m[a, b] and not lab[a, b]: lab[a, b] = n; st.append((a, b))
        y0, y1, x0, x1 = min(ys) * k, (max(ys) + 1) * k, min(xs) * k, (max(xs) + 1) * k
        if max(y1 - y0, x1 - x0) < minpx * k / 4: continue
        a = o[y0:y1, x0:x1] * (lab[y0 // k:y1 // k, x0 // k:x1 // k] == n).repeat(k, 0).repeat(k, 1)
        s = np.dstack([lin(c[y0:y1, x0:x1]), a])
        if s.shape[1] > s.shape[0]: s = np.rot90(s, 1).copy()
        if s[:s.shape[0] // 4, :, 3].sum() > s[-s.shape[0] // 4:, :, 3].sum() * 1.6 and name in ('Foliage006', 'Foliage008'): s = s[::-1]   # thick end down
        out.append(s)
    return out

def resize(s, w, h):
    pm = s.copy(); pm[..., :3] *= pm[..., 3:]
    r = np.dstack([np.asarray(Image.fromarray(pm[..., i].astype(np.float32), 'F').resize((max(2, w), max(4, h)), Image.LANCZOS)) for i in range(4)])
    r[..., 3] = np.clip(r[..., 3], 0, 1); r[..., :3] = np.maximum(r[..., :3], 0) / np.maximum(r[..., 3:], .02); return r

class Strip:
    def __init__(s): s.c = np.zeros((H, W, 3)); s.a = np.zeros((H, W))
    def put(s, sp, x, w, h, lean=0., bend=0., tint=(1, 1, 1), base=0, root=.55):
        """one part standing at column x, h px tall; lean / bend: sideways shift of its tip in px (straight / quadratic)"""
        r = resize(sp, int(round(w)), int(round(h))); hh, ww = r.shape[:2]
        for j in range(hh):
            y = H - 1 - base - (hh - 1 - j)
            if y < 0 or y >= H: continue
            t = (hh - 1 - j) / hh; ix = (int(round(x + lean * t + bend * t * t - ww / 2)) + np.arange(ww)) % W
            a = r[j, :, 3]; col = r[j, :, :3] * tint * (root + (1 - root) * min(1, t * 1.7 + .05))
            s.c[y, ix] = s.c[y, ix] * (1 - a[:, None]) + col * a[:, None]; s.a[y, ix] = s.a[y, ix] + a * (1 - s.a[y, ix])

def norm(sp, L=.13):   # bring a sprite to a common mean luminance, keep its own hue and detail
    m = (sp[..., :3] * sp[..., 3:]).sum((0, 1)) / sp[..., 3].sum(); s = sp.copy(); s[..., :3] *= L / (m @ [.3, .59, .11]); return s
pick = lambda l: l[rng.integers(len(l))]
tone = {'green': np.array([.075, .125, .030]), 'fresh': np.array([.115, .165, .040]), 'olive': np.array([.135, .140, .052]), 'straw': np.array([.33, .26, .125]), 'rust': np.array([.20, .115, .05])}
def tinted(sp, key, v=1.):   # a blade's detail (luminance ratio) in a wanted hue
    L = (sp[..., :3] @ [.3, .59, .11]); m = (L * sp[..., 3]).sum() / sp[..., 3].sum(); s = sp.copy()
    s[..., :3] = (L / m)[..., None] * (tone[key] * .82 + sp[..., :3] / m * (tone[key] @ [.3, .59, .11]) * .18) * v; return s

F1, F6 = [s for s in sprites('Foliage001')], [s for s in sprites('Foliage006') if s.shape[0] > 6 * s.shape[1]]
SEED = [s for s in sprites('Foliage002') if s.shape[0] > 300]; PAN = [s for s in sprites('Foliage003') if s.shape[0] > 300]
FINE = [s for s in sprites('Foliage004') if s.shape[0] > 200]; THIN = [s for s in sprites('Foliage007') if s.shape[0] > 100]
DOCK = [s for s in sprites('LeafSet020') if s.shape[0] > 300]; OVAL = [s for s in sprites('LeafSet022') if s.shape[0] > 150]; NET = [s for s in sprites('LeafSet005') if s.shape[0] > 150]
BL = F6 + F1

def blades(st, n, hm, h0, h1, wmm, mix, lean, bend, base_v=(.5, 1.05), power=1., xs=None, cl=None):
    """n blades back to front (back ones darker); heights h0..h1 m of a strip hm m high"""
    for i in range(n):
        d = i / n; h = (h0 + (h1 - h0) * rng.random() ** power) / hm * H; x = rng.random() * W if xs is None else xs[i % len(xs)] + rng.normal() * cl
        if xs is None and cl is not None: h *= .72 + .5 * cl[int(x) % W]
        k = rng.choice(list(mix), p=np.array(list(mix.values())) / sum(mix.values())); v = (base_v[0] + (base_v[1] - base_v[0]) * d) * rng.uniform(.8, 1.2)
        ln = rng.normal() * lean * PXM + (0 if xs is None else (x - xs[i % len(xs)]) * 1.4)   # fans: outer blades lean outward
        st.put(tinted(pick(BL if rng.random() < .8 else THIN), k, v), x, rng.uniform(*wmm) / 1000 * PXM, min(h, H * .97), ln, rng.normal() * bend * PXM, base=-2)

def wave(n, amp):   # wrap-around height variation along the strip
    x = np.arange(W) / W * 2 * np.pi; return .5 + sum(amp * np.sin(x * k + rng.random() * 6.28) / (1 + .3 * i) for i, k in enumerate(rng.integers(2, 17, n)))

def turf():
    s = Strip(); w = wave(6, .22); blades(s, 2900, .22, .05, .20, (2.2, 4.6), {'green': 5, 'fresh': 3, 'olive': 3, 'straw': 1.4, 'rust': .3}, .035, .05, power=1.3, cl=w)
    for _ in range(26): x = rng.random() * W; [s.put(tinted(norm(pick(OVAL)), 'green', rng.uniform(.7, 1.1)), x + rng.normal() * 14, 14, 30, rng.normal() * 12, 0, base=int(rng.uniform(20, 150))) for _ in range(3)]   # clover
    return s
def meadow():
    s = Strip(); w = wave(6, .24); blades(s, 2300, .42, .10, .38, (2.4, 5.2), {'green': 5, 'fresh': 3, 'olive': 3, 'straw': 1.8, 'rust': .4}, .06, .10, power=1.15, cl=w)
    for _ in range(70): s.put(tinted(pick(FINE + THIN), rng.choice(['olive', 'straw', 'fresh']), 1.05), rng.random() * W, rng.uniform(9, 20), rng.uniform(.3, .41) / .42 * H * .95, rng.normal() * 50, rng.normal() * 60)
    return s
def drymeadow():
    s = Strip(); w = wave(6, .24); blades(s, 1900, .5, .10, .42, (2.0, 4.4), {'olive': 3, 'straw': 5, 'green': 1.6, 'rust': 1.}, .07, .13, power=1.1, cl=w)
    for _ in range(150): s.put(tinted(pick(FINE + THIN + PAN), 'straw', rng.uniform(.8, 1.15)), rng.random() * W, rng.uniform(10, 30), rng.uniform(.3, .49) / .5 * H * .95, rng.normal() * 60, rng.normal() * 70)
    return s
def seedheads():
    s = Strip(); blades(s, 800, .85, .12, .45, (2.2, 4.6), {'olive': 3, 'straw': 3, 'green': 3}, .08, .12)
    for i in range(120): h = rng.uniform(.45, .83) / .85 * H * .97; k = rng.choice(['straw', 'olive', 'rust'], p=[.62, .28, .10]); sp = pick(SEED if rng.random() < .55 else PAN); s.put(tinted(sp, k, rng.uniform(.75, 1.2)), rng.random() * W, rng.uniform(26, 48), h, rng.normal() * 70, rng.normal() * 60)
    return s
def dwarf():      # blueberry / lingonberry: thin forked twigs with small oval leaves, 12-28 cm
    s = Strip(); stick = np.dstack([np.full((60, 3), .055), np.full((60, 3), .042), np.full((60, 3), .025), np.ones((60, 3))])
    for i in range(620):
        d = i / 620; x = rng.random() * W; h = rng.uniform(.08, .265) / .28 * H; ln = rng.normal() * 95; bd = rng.normal() * 50; v = (.4 + .7 * d) * rng.uniform(.8, 1.2); s.put(stick, x, 2.6, h * .93, ln, bd)
        for t in np.arange(.2, 1.0, .075):
            k = rng.choice(['green', 'fresh', 'olive', 'rust'], p=[.55, .2, .19, .06]); side = rng.choice([-1, 1]); s.put(tinted(norm(pick(OVAL)), k, v * (.55 + .5 * t)), x + ln * t + bd * t * t + side * 3, rng.uniform(12, 20), rng.uniform(16, 32), side * rng.uniform(10, 30), 0, base=int(h * t - 6), root=.85)
    return s
def weeds():      # dock / dandelion rosettes, nettle stems, a few umbels, low grass between
    s = Strip(); blades(s, 1000, .45, .06, .2, (2.4, 4.6), {'green': 4, 'fresh': 3, 'olive': 2}, .05, .06)
    for i in range(95): x = rng.random() * W; [s.put(tinted(norm(pick(DOCK)), rng.choice(['green', 'fresh', 'olive']), (.55 + .5 * i / 95) * rng.uniform(.85, 1.15)), x, rng.uniform(30, 58), rng.uniform(.10, .24) / .45 * H, rng.normal() * 170, rng.normal() * 60) for _ in range(5)]
    for i in range(34):
        x = rng.random() * W; h = rng.uniform(.22, .42) / .45 * H; ln = rng.normal() * 40
        s.put(np.dstack([np.full((60, 3), .10), np.full((60, 3), .12), np.full((60, 3), .04), np.ones((60, 3))]), x, 5, h, ln, 0)
        for t in np.arange(.3, 1.0, .11):
            for sd in (-1, 1): s.put(tinted(norm(pick(NET)), 'green' if rng.random() < .7 else 'fresh', .6 + .5 * t), x + ln * t + sd * 5, 24 * (1.25 - .5 * t), 42 * (1.2 - .5 * t), sd * 46, 0, base=int(h * t - 14), root=.85)
    return s
def bunch():      # dry bunch grass: separate fans with gaps
    s = Strip(); xs = (np.arange(9) + rng.uniform(.25, .75, 9)) / 9 * W; blades(s, 1500, .45, .12, .40, (1.8, 3.6), {'straw': 6, 'olive': 1.3, 'rust': 1.}, .03, .10, xs=xs, cl=38)
    for i in range(46): x = xs[i % 9]; o = rng.normal() * 34; s.put(tinted(pick(FINE + THIN), 'straw', 1.), x + o, rng.uniform(8, 16), rng.uniform(.3, .44) / .45 * H * .95, o * 2.2, rng.normal() * 50)
    return s
def flowers():    # drawn flowers over low meadow grass, 0.6 m high: cow parsley umbels, buttercups, a few spikes of fireweed
    s = Strip(); hm = .6; ypm = H / hm; disc = np.hypot(*np.mgrid[-1:1:24j, -1:1:24j]); disc = np.clip((1 - disc) * 6, 0, 1); w = wave(6, .24)
    blades(s, 1500, hm, .08, .34, (2.4, 4.8), {'green': 6, 'fresh': 3, 'olive': 2, 'straw': .8}, .06, .10, cl=w)
    dot = lambda x, y, d, c, sq=1.: s.put(np.dstack([np.full((24, 24, 3), c), disc]), x, d * PXM, d * sq * ypm, base=int(y), root=1)
    stem = lambda x, h, ln, c=(.085, .115, .035), d=2.4: s.put(np.dstack([np.full((60, 3, 3), c), np.ones((60, 3))]), x, d / 1000 * PXM, h, ln, 0)
    for i in range(30):   # umbels: a flat head of small white florets on thin rays
        x = rng.random() * W; h = rng.uniform(.34, .56) * ypm; ln = rng.normal() * 60; stem(x, h - .035 * ypm, ln); hx = x + ln
        for _ in range(int(rng.integers(6, 10))):
            r = rng.uniform(-.036, .036) * PXM; y = h - .006 * ypm * (r / (.036 * PXM)) ** 2 * 4 + rng.normal() * 2; s.put(np.dstack([np.full((30, 3, 3), (.10, .13, .045)), np.ones((30, 3))]), hx, 2, y - (h - .035 * ypm), r, 0, base=int(h - .035 * ypm))
            for _ in range(9): dot(hx + r + rng.normal() * 9, y + rng.normal() * 2.5, rng.uniform(.003, .0055), np.array([.62, .64, .55]) * rng.uniform(.6, 1.1))
    for i in range(46):   # buttercups
        x = rng.random() * W; h = rng.uniform(.22, .44) * ypm; ln = rng.normal() * 70; stem(x, h, ln, d=1.6); dot(x + ln, h - 3, rng.uniform(.011, .017), (.60, .43, .015), .8); dot(x + ln, h - 1, .006, (.34, .24, .01), .7)
    for i in range(7):    # fireweed
        x = rng.random() * W; h = rng.uniform(.46, .58) * ypm; ln = rng.normal() * 30; stem(x, h, ln, (.10, .085, .04), 3)
        for t in np.linspace(.55, 1, 34): dot(x + ln * t + rng.normal() * 22 * (1.25 - t), h * t - 4, rng.uniform(.008, .014) * (1.5 - t), np.array([.34, .075, .27]) * rng.uniform(.7, 1.2))
    return s

out = np.zeros((8 * H, W, 4)); cov = []
for k, f in enumerate([turf, meadow, drymeadow, seedheads, dwarf, weeds, bunch, flowers]):
    s = f(); a = s.a; m = (s.c * a[..., None]).sum((0, 1)) / a.sum()
    mean = .25
    if f is flowers: mean = .125; m = np.maximum(m, [0, 0, .075])   # room for the blue in white
    c = s.c / np.where(a[..., None] > .02, a[..., None], 1) * (mean / m)   # mean -> grey
    out[k * H:(k + 1) * H, :, :3] = np.where(a[..., None] > .02, c, mean); out[k * H:(k + 1) * H, :, 3] = a; cov.append(round(float(a.mean()), 2))
    print(f.__name__, 'coverage', cov[-1], 'base row', round(float(a[-40:].mean()), 2), 'mean colour', np.round(m, 3))
# colour bled into the transparent texels (blurred colour, premultiplied) so mips keep the blade colour
rgb, al = out[..., :3], out[..., 3]
def box(x, r=12):   # box blur, wrapping across, clamped up / down
    for ax, mode in ((0, 'edge'), (1, 'wrap')):
        c = np.cumsum(np.pad(x, [(r + 1, r) if i == ax else (0, 0) for i in range(x.ndim)], mode), ax); n = x.shape[ax]; x = (np.take(c, range(2 * r + 1, 2 * r + 1 + n), ax) - np.take(c, range(n), ax)) / (2 * r + 1)
    return x
for k in range(8):
    sl = slice(k * H, (k + 1) * H); w = al[sl]; num = box(rgb[sl] * w[..., None]); den = box(w)
    bl = np.where(den[..., None] > .004, num / np.maximum(den[..., None], .004), .25); rgb[sl] = np.where(w[..., None] > .6, rgb[sl], bl * (1 - w[..., None] / .6) + rgb[sl] * w[..., None] / .6)
for q, px in (('hi', 2048), ('lo', 1024)):
    f = 4096 // px; pm = np.dstack([rgb * np.maximum(al, .02)[..., None], np.maximum(al, .02), al]); sm = pm.reshape(4096 // f, f, 4096 // f, f, 5).mean((1, 3)); c = sm[..., :3] / sm[..., 3:4]
    im = (np.dstack([np.clip(enc(np.clip(c, 0, 1)), 0, 1), sm[..., 4]]) * 255 + .5).astype(np.uint8)
    p = os.path.join(R, 'assets', 'veg', 'tex', q, 'sward_c.webp'); Image.fromarray(im, 'RGBA').save(p, quality=74, alpha_quality=75, method=6, exact=True); print(p, os.path.getsize(p) // 1024, 'KB')
