# Brush card atlas (src/render/veg.js brush kind): the soft growth along a forest edge, 4 x 2 cells, one plant per cell,
# standing on the lower edge of its cell. brush_c: summer; brush_snow_c: the same edge in winter. Every plant is built in
# 3D at true size by tools/plantkit.py and photographed from the side: grown twigs with ambientCG's photographed leaves
# (CC0: LeafSet005 / 009 / 013 / 024), the firs and the pine are Poly Haven's scanned saplings (CC0: fir_sapling,
# fir_sapling_medium), fronds and juniper sprays are drawn. Light that reaches the inside and the foot is part of the
# colour, so a card carries the depth of a bush; snow is what fell on the plant from above. Plain albedo (sRGB).
#   cells: 0 birch   1 rowan   2 young fir   3 bracken   4 raspberry   5 nettle and grass   6 juniper, heather   7 hazel
#   winter: 0 1 3 4 6 bare twigs and stalks   2 5 7 young firs under snow
# python3 tools/build_brush.py [out dir] [summer|snow]     (SRC=<assets-src dir>, default rally/assets-src)
import os, sys, numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plantkit import Plant, sprites, tone_leaf, flat_leaf, arc, at, ats, enc, unit
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); SRC = os.path.join(os.environ.get('SRC', os.path.join(R, 'assets-src')), 'veg')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(R, 'assets', 'veg', 'tex'); ONLY = sys.argv[2] if len(sys.argv) > 2 else ''
S = 1024   # drawn size of a cell; shipped at 512 (hi) and 256 (lo)
UP = np.array([0, 1., 0])

def shoots(p, H, stems, lean, twig, gap, low=.05, wide=.1, sub=2):
    """stool of stems (H tall, leaning out up to `lean` degrees), side twigs from `low` of the height up, their own twigs; returns (stem lines, twigs)"""
    r, lines, tw = p.r, [], []
    for i in range(stems):
        az = i * 2.4 + p.u(-.4, .4); le = np.radians(lean) * ((i + .5) / stems) ** .6; b = np.array([np.cos(az), 0, np.sin(az)]) * p.u(0, wide); L = H * p.u(.78, 1.) * (1 - .25 * (i + .5) / stems)
        s = arc(r, b, az, np.pi / 2 - le * .5, L, le * .9, 16, .06); lines.append((s, .002 + .0028 * H, .0013))
        for t in np.arange(low, 1., gap / L):
            q, d = at(s, t); a2 = p.u(0, 6.283); l = twig * (1.12 - .72 * t) * p.u(.6, 1.2); k = arc(r, q, a2, p.u(.35, 1.05), l, p.u(.2, .9), 8, .1); lines.append((k, .0018, .0008)); tw.append((k, t))
            for _ in range(sub): q2, d2 = at(k, p.u(.2, .8)); k2 = arc(r, q2, a2 + p.u(-1.3, 1.3), p.u(.1, .9), l * p.u(.35, .65), p.u(.1, .7), 6, .1); lines.append((k2, .0012, .0007)); tw.append((k2, t))
        tw.append((s[-5:], 1.))
    return lines, tw
def leaf_spots(p, tw, gap, start=.15):
    """where leaves sit: alternately along the twigs, blade out to the side and drooping, its face to the sky and outward"""
    P, D, F = [], [], []
    for k, _ in tw:
        L = np.linalg.norm(np.diff(k, axis=0), axis=1).sum(); n = max(2, int(L / gap)); side = 1
        for j in range(n):
            q, d = at(k, start + (1 - start) * (j + .5) / n); s = unit(np.cross(d, UP)) * side; side = -side; P.append(q); D.append(unit(d * p.u(.3, 1.1) + s * p.u(.5, 1.1) - UP * p.u(-.1, .7) + p.r.normal(0, .18, 3))); F.append(unit(UP * p.u(.4, 1.2) + q * [1, 0, 1] * 1.1 + p.r.normal(0, .33, 3)))
    return np.array(P), np.array(D), np.array(F)
def dress(p, spots, sprs, size, ratio, px, curl=.3):
    P, D, F = spots; which = p.r.integers(0, len(sprs), len(P))
    for i, s in enumerate(sprs):
        m = which == i
        if m.any(): p.leaves(P[m], D[m], F[m], size * p.u(.6, 1.15, m.sum()), size * ratio * p.u(.85, 1.1, m.sum()), s, px, p.u(.72, 1.3, m.sum()), curl)

def leafy(seed, H, sprs, size, ratio, stems, lean, twig, gap, lgap, bark, **k):
    p = Plant(seed); px = H * 1.1 / S; lines, tw = shoots(p, H, stems, lean, twig, gap, **k); p.stems(lines, px, bark); dress(p, leaf_spots(p, tw, lgap), sprs, size, ratio, px); return p
def compound(seed, H, sprs, stems, lean, twig, gap, lgap, bark, blade, pairs, let, ratio, **k):
    """leaves of several leaflets: `pairs` pairs and one at the end on a stalk of length `blade` (rowan 6 pairs, raspberry 1)"""
    p = Plant(seed); px = H * 1.1 / S; lines, tw = shoots(p, H, stems, lean, twig, gap, **k); P, D, F = leaf_spots(p, tw, lgap); A, B, C, st = [], [], [], []
    for q, d, f in zip(P, D, F):
        l = blade * p.u(.7, 1.15); s = unit(np.cross(d, f)); ax = [q + d * l * t - UP * l * .35 * t * t for t in np.linspace(0, 1, 6)]; st.append((np.array(ax), .0009, .0007))
        for j in range(pairs):
            t = 1 if pairs == 0 else .28 + .62 * j / max(1, pairs - 1) if pairs > 1 else .62; c = q + d * l * t - UP * l * .35 * t * t
            for e in (-1, 1): A.append(c); B.append(unit(s * e + d * .45 - UP * .15)); C.append(f + p.r.normal(0, .15, 3))
        A.append(ax[-1]); B.append(d - UP * .5); C.append(f)
    p.stems(lines + st, px, bark); dress(p, (np.array(A), np.array(B), np.array(C)), sprs, let, ratio, px, .2); return p
def bracken(seed, H, px):
    p = Plant(seed); r = p.r; A, B, C, Z, st = [], [], [], [], []
    for k in range(36):   # triangular fronds on bare stalks, arching out and over, twice divided into leaflets; each is turned its own way
        az, h = k * 2.4 + p.u(-.5, .5), H * p.u(.10, .62) * (1 - .35 * (k % 3 == 2)); b = np.array([np.cos(az), 0, np.sin(az)]) * p.u(0, .26); s = arc(r, b, az, p.u(1.15, 1.5), h, .2, 8, .07)
        L = H * p.u(.32, .50); f = arc(r, s[-1], az + p.u(-.5, .5), p.u(.5, 1.25), L, p.u(.5, 1.3), 14, .07); st += [(s, .0032, .0024), (f, .0022, .0007)]; roll = p.u(-.7, .7); m0 = 12
        for j in range(1, m0 + 1):
            for e in (-1, 1):
                t = (j - .5 * (e > 0) + p.u(-.15, .15)) / (m0 + .5); q, d = at(f, max(.02, t)); n = unit(np.cross(np.cross(d, UP), d)); sd = np.cross(d, n); sd, n = sd * np.cos(roll) + n * np.sin(roll), n * np.cos(roll) - sd * np.sin(roll)
                pl = L * .46 * (1 - t) ** .9 * min(1, .7 + 1.6 * t) * p.u(.75, 1.15) + .008; pd = unit(sd * e + d * p.u(.25, .55) - UP * p.u(.0, .35)); m = max(3, int(pl / .0105)); x = (np.arange(m) + .5) / m
                pn = q + pd * (pl * x)[:, None] - UP * (pl * .22 * x ** 2)[:, None]; st.append((np.vstack([q, pn]), .0008, .0005)); o = unit(np.cross(pd, n)); l2 = (.021 * (1 - .75 * x) + .004) * (1.15 - .5 * t)
                for g in (-1, 1): A.append(pn); B.append(o * g + pd * .55 + r.normal(0, .12, (m, 3))); C.append(n + r.normal(0, .25, (m, 3))); Z.append(l2 * p.u(.8, 1.2, m))
    p.stems(st, px, (.12, .13, .045)); A, B, C, Z = map(np.concatenate, (A, B, C, Z)); col = [flat_leaf(c, 12, 6) for c in ((.088, .150, .032), (.076, .130, .028), (.112, .158, .040))]
    w = np.repeat(r.integers(0, 3, len(A) // 40 + 1), 40)[:len(A)]; [p.leaves(A[w == i], B[w == i], C[w == i], Z[w == i], Z[w == i] * .40, col[i], px, p.u(.7, 1.3, (w == i).sum()), .3) for i in range(3)]; return p
def nettles(seed, H, sprs, px):
    p = Plant(seed); r = p.r; A, B, C, Z, st, gr = [], [], [], [], [], []
    for k in range(34):   # upright stems with crossed pairs of toothed leaves, grass between them
        az, rad = k * 2.4, .06 + .36 * np.sqrt(k / 34); h = H * p.u(.62, 1.) * (1 - .9 * (rad - .06) ** 1.5); s = arc(r, np.array([np.cos(az), 0, np.sin(az)]) * rad, az, 1.5, h, .12, 14, .05); st.append((s, .0028, .0016)); m = int(h / .055); a0 = p.u(0, 6)
        for j in range(1, m + 1):
            q, d = at(s, min(.995, .06 + .94 * j / m)); L = .098 * (1.05 - .62 * (j / m) ** 2) * (.7 + .3 * min(1, 6 * j / m))
            for e in (0, np.pi): a = a0 + j * 1.57 + e; o = np.array([np.cos(a), .15 - .5 * p.u(.2, 1), np.sin(a)]); A.append(q); B.append(o); C.append(UP + o * .4 + r.normal(0, .15, 3)); Z.append(L * p.u(.8, 1.15))
    for k in range(260): a = p.u(0, 6.283); rad = .42 * np.sqrt(p.u(0, 1)); gr.append((arc(r, np.array([np.cos(a), 0, np.sin(a)]) * rad, p.u(0, 6.283), p.u(1.2, 1.55), H * p.u(.25, .6), p.u(.3, 1.), 9, .04), .0017, .0007))
    p.stems(st, px, (.085, .11, .035)); [p.stems([g], px, c) for g, c in zip(gr, [(.115, .135, .042), (.16, .145, .07), (.095, .125, .036)] * 90)]
    A, B, C, Z = map(np.array, (A, B, C, Z)); w = r.integers(0, len(sprs), len(A)); [p.leaves(A[w == i], B[w == i], C[w == i], Z[w == i], Z[w == i] * .56, s, px, p.u(.75, 1.25, (w == i).sum()), .35) for i, s in enumerate(sprs) if (w == i).any()]; return p
def juniper(seed, H, px, tone=(.074, .104, .048)):
    p = Plant(seed); r = p.r; lines, tw = shoots(p, H * .95, 15, 42, .24, .045, .03, .16, 3); p.stems(lines, px, (.075, .055, .04))
    P, D = [], []   # needles all round every shoot
    for k, _ in tw:
        L = np.linalg.norm(np.diff(k, axis=0), axis=1).sum(); n = int(L / .0011)
        q, d = ats(k, p.u(.05, 1, n)); P.append(q); D.append(unit(d * .9 + unit(r.normal(0, 1, (n, 3)))))
    P, D = np.concatenate(P), np.concatenate(D); p.needles(P, D, .012, px, tone, p.u(.6, 1.45, len(P)) * np.repeat(p.u(.8, 1.2, len(P) // 200 + 1), 200)[:len(P)])
    A, B = [], []   # heather at its foot
    for k in range(170): a = p.u(0, 6.283); rad = .5 * np.sqrt(p.u(0, 1)); s = arc(r, np.array([np.cos(a), 0, np.sin(a)]) * rad, a, p.u(.9, 1.5), H * p.u(.14, .34), .4, 7, .1); p.stems([(s, .0014, .0008)], px, (.075, .055, .036)); q, d = ats(s, p.u(.2, 1, 70)); A.append(q); B.append(unit(d + unit(r.normal(0, 1, (70, 3)))))
    A = np.concatenate(A); p.needles(A, np.concatenate(B), .006, px, (.088, .098, .048), p.u(.6, 1.4, len(A)), 2); return p
def fir(seed, model, node, H, tone, px, turn=0., wide=1.):
    """Poly Haven's scanned fir at height H, its green moved toward the big firs' (src/render/treelook.js)"""
    f = {'sapling': ('ph_fir_sapling', 'fir_sapling_1k.gltf', (1.30, .955, .74)), 'medium': ('ph_fir_sapling_medium', 'fir_sapling_medium_1k.gltf', (8.75, 7.7, 5.76))}[model]
    def grade(c, name):
        if 'twig' not in name: return np.clip(c, .02, .2) * [1., .8, .65]
        L = c @ [.3, .59, .11]; return np.asarray(tone) * (np.clip(L / .10, .45, 1.9) ** .8)[:, None]
    p = Plant(seed); p.mesh(os.path.join(SRC, f[0], f[1]), node, H / f[2][node], px, grade, turn)
    if wide != 1.: p.P = [q * np.array([wide, 1, wide], 'f4') for q in p.P]; p.leafP = [q * [wide, 1, wide] for q in p.leafP]
    return p

def card(p, snow=None, k=2.2, foot=0.):
    """photograph the plant into its cell, the lowest `foot` metres left out (bare stem)"""
    p.shade(k); P = np.concatenate(p.P); P = P[P[:, 1] > foot]; x0, x1 = P[:, 0].min(), P[:, 0].max(); top = P[:, 1].max()
    if snow: p.snow(**snow); F, o, v, iso = p.F; on = np.nonzero((F > iso).any(2)); top = max(top, o[1] + v * (on[1].max() + 1)); x0, x1 = min(x0, o[0] + v * on[0].min()), max(x1, o[0] + v * (on[0].max() + 1))
    m = (x1 - x0) * .012; im = p.draw(S, x0 - m, x1 + m, top * 1.012, foot); print('  cell', round((x1 - x0) / (top - foot), 2), 'x', round(top, 2), 'cover', round(im[..., 3].mean(), 2), flush=True); return im, (x1 - x0 + 2 * m) / (top * 1.012 - foot)

def finish(cells, name):
    pm = np.zeros((S * 2, S * 4, 4), 'f4')
    for i, (im, _) in enumerate(cells): im = im.copy(); im[..., :3] *= im[..., 3:]; im[:, :10] = im[:, -10:] = im[:8] = 0; pm[S * (i // 4):S * (i // 4 + 1), S * (i % 4):S * (i % 4 + 1)] = im
    print(name, 'width / height', [round(float(w), 2) for _, w in cells])
    box = lambda a, n: a.reshape(a.shape[0] // n, n, a.shape[1] // n, n, -1).mean((1, 3))
    for q, sz in (('hi', 512), ('lo', 256)):
        r = box(pm, S // sz); fill, w = r[..., :3].copy(), r[..., 3:].copy()   # colour of the plant spreads into the empty pixels: no dark or pale rim where the picture is filtered
        for n in (4, 16, 64): f = np.stack([np.asarray(Image.fromarray(c, 'F').resize((sz * 4, sz * 2), Image.BILINEAR)) for c in np.moveaxis(box(r, n), 2, 0).copy()], -1); fill += f[..., :3] * .02; w += f[..., 3:] * .02
        col = np.where(r[..., 3:] > .5, r[..., :3] / np.maximum(r[..., 3:], 1e-4), fill / np.maximum(w, 1e-4)); d = os.path.join(OUT, q); os.makedirs(d, exist_ok=True)
        f = os.path.join(d, name + '.webp'); Image.fromarray((np.dstack([np.clip(enc(col), 0, 1), r[..., 3:]]) * 255 + .5).astype(np.uint8), 'RGBA').save(f, quality=84, method=6, exact=True); print(f, os.path.getsize(f) // 1024, 'KB')
        # the alpha that keeps the cover of the full picture at each mip level (veg.js brushMaterial)
        for i in range(8):
            a = r[sz * (i // 4):sz * (i // 4 + 1), sz * (i % 4):sz * (i % 4 + 1), 3:]; c = a.mean(); t = []
            for l in range(6): b = np.sort(box(a, 2 ** l).ravel()); t.append(round(float(b[min(len(b) - 1, int(len(b) * (1 - c)))]), 2))
            print(' ', q, i, 'cover', round(float(c), 2), 'mean', np.round(pm[S * (i // 4):S * (i // 4 + 1), S * (i % 4):S * (i % 4 + 1), :3].sum((0, 1)) / pm[S * (i // 4):S * (i // 4 + 1), S * (i % 4):S * (i % 4 + 1), 3].sum(), 3), 'alpha by mip', t)

leafset = lambda n, *t: [tone_leaf(s, k) for s in sprites(os.path.join(SRC, 'acg', n)) for k in t]
px = lambda h: h * 1.1 / S
SUMMER = [lambda: card(leafy(1, 1.9, leafset('LeafSet024', (.092, .150, .034), (.108, .160, .038), (.074, .126, .030)), .052, .78, 9, 24, .42, .075, .034, (.13, .085, .07))),
    lambda: card(compound(2, 1.8, leafset('LeafSet013', (.072, .124, .036), (.088, .136, .036)), 9, 26, .34, .085, .075, (.12, .105, .085), .15, 6, .046, .32)),
    lambda: card(fir(3, 'medium', 2, 1.8, (.070, .096, .037), px(1.8), .6, 1.05), k=1.6, foot=.16),
    lambda: card(bracken(4, 1.0, px(1.0)), k=1.6),
    lambda: card(compound(5, 1.05, leafset('LeafSet024', (.068, .122, .032), (.084, .136, .036), (.12, .155, .075)), 14, 62, .24, .06, .06, (.13, .10, .055), .07, 1, .068, .66, wide=.3)),
    lambda: card(nettles(6, 1.05, leafset('LeafSet005', (.060, .110, .030), (.074, .124, .034)), px(1.05))),
    lambda: card(juniper(7, .9, px(.9)), k=1.6),
    lambda: card(leafy(8, 1.8, leafset('LeafSet009', (.068, .120, .030), (.084, .134, .032)) + leafset('LeafSet024', (.068, .120, .030)), .088, .80, 9, 30, .42, .095, .058, (.11, .09, .066)))]
def bare(seed, H, stems, lean, twig, gap, bark, load, drift):
    p = Plant(seed); p.stems(shoots(p, H, stems, lean, twig, gap, .1, .12, 3)[0], px(H), bark); return card(p, dict(load=load, vox=.009, sv=.75, sh=1.1, iso=.17, cover=.10, drift=drift), .6)
WINTER = [lambda: bare(1, 1.5, 9, 24, .40, .07, (.105, .072, .056), .55, .06), lambda: bare(2, 1.2, 7, 34, .36, .07, (.10, .075, .060), .55, .06),
    lambda: card(fir(3, 'medium', 2, 1.8, (.056, .078, .034), px(1.9), .6, 1.), dict(load=.9, vox=.0125, sv=1.0, sh=1.9, drift=.09), 1.6, .10),
    lambda: bare(4, .8, 12, 44, .24, .055, (.15, .105, .062), .6, .06), lambda: bare(5, 1.0, 9, 50, .3, .06, (.12, .07, .055), .6, .07),
    lambda: card(fir(6, 'sapling', 0, 1.0, (.056, .078, .034), px(1.1), 0., 1.05), dict(load=1.3, vox=.0095, sv=1.4, sh=2.3, drift=.11), 1.6),
    lambda: bare(7, .6, 13, 55, .2, .05, (.15, .115, .07), .65, .09),
    lambda: card(fir(8, 'medium', 1, 1.8, (.056, .078, .034), px(1.9), 2.2, .85), dict(load=1.1, vox=.0125, sv=1.0, sh=2.0, drift=.09), 1.6, .10)]
if __name__ == '__main__':
    if ONLY != 'snow': finish([f() for f in SUMMER], 'brush_c')
    if ONLY != 'summer': finish([f() for f in WINTER], 'brush_snow_c')
