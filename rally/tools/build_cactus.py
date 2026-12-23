# Saguaro cacti for the desert (they stand where the generator puts its dead standing trees: src/gen/chunk.js
# treeField): 3 shapes as swept ribbed tubes, three LODs (sparse and simple enough to stay geometry to the horizon, no
# impostors) and one skin texture. All procedural, no source assets.
# The trunk radius is the snag's (0.19 m at scale 1): what the car hits is what the player sees.
#   python3 tools/build_cactus.py   -> assets/veg/cactus.{json,bin}, assets/veg/tex/{hi,lo}/cactus_c.webp
import json, os, numpy as np
from PIL import Image
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); V = os.path.join(R, 'assets', 'veg')
rng = np.random.default_rng(42)
lin = lambda x: np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)
enc = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 0) ** (1 / 2.4) - .055)
RIB_L = .40                                   # m of stem per texture tile; a tile is 2 ribs wide
# (height, [(leaves the trunk at, azimuth deg, reach, top, radius)])
SHAPES = [(9.6, [(3.5, 20, .62, 7.3, .135), (4.4, 205, .70, 6.5, .125), (5.3, 115, .52, 7.5, .11)]),
          (8.3, [(4.7, 75, .40, 5.5, .10)]),
          (10.3, [(3.2, 0, .66, 6.9, .14), (3.9, 140, .74, 8.0, .135), (4.6, 250, .60, 6.6, .12), (5.7, 60, .50, 7.6, .11), (6.2, 190, .46, 7.4, .10)])]

def skin(S=512):
    y, x = np.mgrid[0:S, 0:S] / S; n = lambda k, a: sum(np.sin(2 * np.pi * (x * i + y * j) + p) for i, j, p in zip(rng.integers(-k, k + 1, 9), rng.integers(-k, k + 1, 9), rng.random(9) * 6.28)) / 9 * a
    f = (x * 2) % 1; crest = 1 - np.abs(f - .5) * 2                        # 0 in the valley, 1 on the rib
    c = np.array([.070, .096, .040]) * (.34 + .90 * crest[..., None] ** .8) * (1 + n(9, .5)[..., None]); c[..., 0] *= 1 + n(5, .5); c = np.clip(c, .004, 1)
    im = c; pitch = 18                                                      # areoles every 2.2 cm along each rib, a star of spines on each
    for rib in range(2):
        for a in range(pitch):
            cx, cy = (rib + .5) / 2 * S, (a + .5) / pitch * S
            d = np.hypot(x * S - cx, (y * S - cy + S / 2) % S - S / 2); im = im * (1 - np.exp(-(d / 7) ** 2)[..., None]) + np.array([.30, .25, .17]) * np.exp(-(d / 7) ** 2)[..., None]
            for _ in range(9):
                an, ln = rng.random() * 6.28, rng.uniform(14, 40); t = np.linspace(0, 1, 80); px = (cx + np.cos(an) * ln * t).astype(int) % S; py = (cy + np.sin(an) * ln * t).astype(int) % S
                v = np.array([.30, .26, .18]) * rng.uniform(.6, 1.15)
                for dx in (0, 1): im[py, (px + dx) % S] = im[py, (px + dx) % S] * .5 + v * .5
    return im
def tube(path, rad, ribs, per, base):
    """swept tube along path (n x 3) with ribs; per = vertices per rib (1: smooth); colour: corky grey-brown foot"""
    n = len(path); T = np.gradient(path, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    up = np.array([1., 0, 0]) if abs(T[0][0]) < .8 else np.array([0, 0, 1.]); P, UV, C = [], [], []; L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]); m = ribs * per
    for i in range(n):
        x = up - T[i] * (up @ T[i]); x /= np.linalg.norm(x); up = x; z = np.cross(T[i], x)
        for j in range(m + 1):
            a = j / m * 2 * np.pi; k = 1 if per < 2 else (1.0 if j % per == per // 2 else .80); r = rad[i] * (k if per > 1 else .93)
            P.append(path[i] + (x * np.cos(a) + z * np.sin(a)) * r); UV.append([j / m * ribs / 2, L[i] / RIB_L])
            cork = np.clip((1.15 - P[-1][1] + .35 * np.sin(a * 3 + 1) + .2 * np.sin(a * 7 + i)) / .9, 0, 1) * base; g = 1 + .10 * np.sin(L[i] * 2.1 + a) + .22 * max(0, i / n - .8)
            C.append((1 - cork) * np.array([1.02, 1., .95]) * g + cork * np.array([1.55, 1.02, 1.15]))
    # wound to face outward: the normals and the lit side follow from it
    I = [(q, q + 1, q + m + 1, q + 1, q + m + 2, q + m + 1) for i in range(n - 1) for q in range(i * (m + 1), i * (m + 1) + m)]
    return np.array(P), np.array(UV), np.array(C), np.array(I).reshape(-1, 3)
def dome(r, n, top=.35):   # radius along a stem that closes in a rounded tip over the last `top` metres
    return lambda s, L: r * np.sqrt(np.clip(1 - np.clip((s - (L - top)) / top, 0, 1) ** 2, .0004, 1))
def shape(H, arms, lod):
    rings, per, ribs, aribs, cap, ar = ((26, 2, 17, 11, 7, 18), (9, 1, 10, 7, 4, 10), (3, 1, 6, 5, 3, 7))[lod]; parts = []
    s = np.concatenate([np.linspace(0, 1, rings + 1 - cap // 2)[:-1] * (H - .3), H - .3 * np.cos(np.linspace(0, np.pi / 2, cap))]); s[0] = -.5
    r = dome(.19, 1, .3)(s, H) * (1 + .10 * np.sin(np.clip(s / H, 0, 1) * np.pi)) * np.where(s < .3, .96, 1)
    parts.append(tube(np.stack([.06 * np.sin(s * .5), s, .05 * np.sin(s * .37 + 1)], 1), r, ribs, per, 1.))
    for h0, az, out, top, ra in arms:
        if lod == 2: out += .14   # far away the gap between arm and trunk is a pixel or two: kept open
        e = min(out, .42); a1 = out - e + .5 * np.pi * e; Ls = a1 + (top - h0 - e); d = np.concatenate([np.linspace(0, a1 + .1, ar - cap - 1), [(a1 + Ls) / 2], Ls - .22 * np.cos(np.linspace(0, np.pi / 2, cap))])   # rings where it bends and where the tip rounds
        t = np.clip((d - (out - e)) / e, 0, np.pi / 2); X = np.where(d < out - e, d, out - e + e * np.sin(t)) ; Y = h0 + e * (1 - np.cos(t)) + np.maximum(0, d - a1)
        rr = dome(ra, 1, .22)(d, Ls) * (1 - .22 * np.exp(-(d / .25) ** 2)); a = np.radians(az)
        parts.append(tube(np.stack([X * np.cos(a) + .04 * np.sin(Y), Y, X * np.sin(a)], 1), rr, aribs, per, 0.))
    P, UV, C, I, o = [], [], [], [], 0
    for p, u, c, i in parts: P.append(p); UV.append(u); C.append(c); I.append(i + o); o += len(p)
    P, UV, C, I = map(np.concatenate, (P, UV, C, I)); N = np.zeros_like(P); fn = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
    for k in range(3): np.add.at(N, I[:, k], fn)
    key = np.round(P, 4); _, inv = np.unique(key, axis=0, return_inverse=True); S = np.zeros((inv.max() + 1, 3)); np.add.at(S, inv.ravel(), N); N = S[inv.ravel()]   # weld the seam
    return P, N / np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None], UV, C, I
tex = skin(); blob = bytearray(); J = {'trees': []}
def put(a, t): o = len(blob); blob.extend(a.astype(t).tobytes()); return [o, a.size]
for q, px in (('hi', 512), ('lo', 256)): Image.fromarray((enc(tex.reshape(px, 512 // px, px, 512 // px, 3).mean((1, 3))) * 255).astype(np.uint8)).save(f'{V}/tex/{q}/cactus_c.webp', quality=86)
for k, (H, arms) in enumerate(SHAPES):
    lods = []
    for l in range(3):
        P, N, UV, C, I = shape(H, arms, l); lods.append({'pos': put(P, 'f4'), 'nor': put(N, 'f4'), 'uv': put(UV, 'f4'), 'col': put(C, 'f4'), 'idx': put(I, 'u4')}); print('cactus', k, 'lod', l, len(I), 'triangles')
    J['trees'].append({'height': H, 'radius': float(np.hypot(P[:, 0], P[:, 2]).max()), 'lods': lods})
open(V + '/cactus.bin', 'wb').write(blob); json.dump(J, open(V + '/cactus.json', 'w')); print(len(blob) // 1024, 'KB')
