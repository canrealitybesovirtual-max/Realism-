"""Eyeballs that bulge like a rat's, and real lids: rows of skin folded under the rim that the blink morph unrolls over the eye."""
import numpy as np
from scipy.sparse import diags
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree
import mesh
from morphs import st
from skeleton import eye_sphere

BULGE = .0007        # the source eye sits flush; living rats' eyes stand proud of the lids
RETRACT = .0011     # a rat pulls its eye in when it blinks; it also keeps the straight morph path clear of the ball
GAP = .00012         # skin thickness over the eyeball


def axes(rat, c):
    """Opening axis of the left eye, and a frame in it: u toward the nose-side corner line, w upward."""
    rim = rat.has([mesh.SOCKET['l']]) & ~rat.only([mesh.SOCKET['l']])
    ax = (rat.P[rim] - c).mean(0); ax /= np.linalg.norm(ax)
    u = np.cross([0, 1, 0], ax); u /= np.linalg.norm(u)          # points forward (+Z) and inward for the left eye
    return ax, u, np.cross(ax, u), np.where(rim)[0]


def fit(rat):
    """Moves the eyeball out and lets the lids hug it. Edits the surface; returns the left eye's centre and radius."""
    c, R = eye_sphere(rat)
    ax, _, _, rim = axes(rat, c)
    c = c + ax * BULGE
    keep = ~rat.only([mesh.SOCKET['l']]) & ~rat.only([mesh.SOCKET['r']])
    for side in (1, -1):
        v = rat.P - c * [side, 1, 1]
        d = np.linalg.norm(v, axis=1)
        need = np.clip(R + GAP - d, 0, None) * keep
        near = (d < R + .004) & keep
        tree = cKDTree(rat.P[need > 0])                          # let the push fade over 2 mm of surrounding skin
        dist, i = tree.query(rat.P)
        soft = need[need > 0][i] * np.exp(-(dist / .0011) ** 2)
        rat.P += (v / d[:, None]) * (np.maximum(need, soft * near))[:, None]
    rat.pos = rat.P[rat.inv]
    return c, R


def ball(c, R, ax, n=20, rings=12):
    """Sphere with its pole at the pupil. uv = (angle, 0 at the pupil .. 1 at the back)."""
    u = np.cross([0, 1, 0], ax); u /= np.linalg.norm(u); w = np.cross(ax, u)
    N, uv, T = [], [], []
    for i in range(rings + 1):
        th = np.pi * (i / rings) ** 1.15
        for k in range(n + 1):
            a = 2 * np.pi * k / n
            N.append(np.cos(th) * ax + np.sin(th) * (np.cos(a) * u + np.sin(a) * w)); uv.append((k / n, th / np.pi))
    for i in range(rings):
        for k in range(n):
            p, q = i * (n + 1) + k, (i + 1) * (n + 1) + k
            if i: T.append((p, q, p + 1))
            if i < rings - 1: T.append((p + 1, q, q + 1))
    N = np.array(N); T = np.array(T)
    f = np.cross(N[T[:, 1]] - N[T[:, 0]], N[T[:, 2]] - N[T[:, 0]])
    if (f * N[T].mean(1)).sum() < 0: T = T[:, ::-1]
    return c + N * R, N, np.array(uv), T


def lids(rat, c, R, rows):
    """Left eye. Returns dict: verts at rest and closed, triangles (negative index ~v = welded rim vertex v), which rim vertex and how far
    in each belongs to (look), skin points just outside the rim (probe), and how the skin round the eye moves when it shuts."""
    ax, u, w, rim = axes(rat, c)
    v = rat.P[rim] - c
    ang = np.arctan2(v @ w, v @ u)
    order = np.argsort(ang); rim, ang, v = rim[order], ang[order], v[order]
    th = np.arccos(np.clip(v @ ax / np.linalg.norm(v, axis=1), -1, 1))
    # work in the flat polar chart of the sphere: q = theta * (cos, sin)
    q = th[:, None] * np.stack([np.cos(ang), np.sin(ang)], 1)
    a, b = np.argmax(q[:, 0]), np.argmin(q[:, 0])                # front and rear corners of the eye
    para = lambda x: (q[b, 1] + (q[a, 1] - q[b, 1]) * (x - q[b, 0]) / (q[a, 0] - q[b, 0])
                      - .30 * (1 - ((2 * x - q[a, 0] - q[b, 0]) / (q[a, 0] - q[b, 0])) ** 2))   # closed lids meet low, sagging a little
    out = lambda q, r: c + r * (np.cos(np.linalg.norm(q, axis=1))[:, None] * ax
                                + (np.sinc(np.linalg.norm(q, axis=1) / np.pi))[:, None] * (q[:, :1] * u + q[:, 1:] * w))
    n = len(rim)
    upper = [(a + k) % n for k in range((b - a) % n + 1)]        # counter-clockwise from the front corner over the top
    lower = [(b + k) % n for k in range((a - b) % n + 1)]
    rest, shut, look, tri, slit = [], [], [], [], []
    rimshut = rat.P[rim].copy()
    share = .34                                                   # of the way covered by the rim skin itself
    for cols, over in ((upper, .05), (lower, .0)):
        inner = cols[1:-1]
        p = q[inner]
        goal = np.stack([p[:, 0] * .97, para(p[:, 0]) - over], 1)
        rimq = p + (goal - p) * share
        rimshut[inner] = out(rimq, np.full((len(inner), 1), R + GAP * 2.4))
        base = len(rest)
        for k in range(1, rows + 1):
            f = k / rows
            back = p * (1 + .16 * np.minimum(f, 1 - f * .35) / np.linalg.norm(p, axis=1)[:, None])
            rest += list(out(back, np.full((len(p), 1), R + GAP * .4)))
            e = rimq + (goal - rimq) * f                          # shut lids lie in a gentler curve than the open eye
            flat = .00055 * np.cos(np.linalg.norm(e, axis=1, keepdims=True)) * st(0, .8, np.array(f))
            shut += list(out(e, R + GAP * (2.4 - f * .9) - flat + (.00016 if over else -.00016) * f))
            slit += list(np.tile([[-1 if over else 1, f ** 4 * .9]], (len(p), 1)))
            look += [(j, f) for j in inner]
        m = len(inner)
        at = lambda k, j: (~rim[cols[j]] if (k == 0 or j in (0, m + 1)) else base + (k - 1) * m + j - 1)
        for k in range(rows):
            for j in range(m + 1):
                quad = [at(k, j), at(k, j + 1), at(k + 1, j + 1), at(k + 1, j)]
                for t in ((0, 1, 2), (0, 2, 3)):
                    f = [quad[i] for i in t]
                    if len(set(f)) == 3: tri.append(f)
    # shaded so the edges roll in toward the slit
    slit = np.array(slit)
    normal = np.array(shut) - c; normal /= np.linalg.norm(normal, axis=1, keepdims=True)
    normal += slit[:, :1] * slit[:, 1:] * w; normal /= np.linalg.norm(normal, axis=1, keepdims=True)
    # the skin 2 mm outside the rim, folded inward, clothes the lids: `probe` is that point for each rim vertex
    probe = out(q * (1 + .46 / th[:, None]), np.full((n, 1), R + .0006))
    # the skin round the eye follows the rim, dying out over ~3 mm
    near = rat.geodesic(rim)
    pin = (near > 4.2) & ~np.isin(np.arange(rat.n), rim)
    L, A = rat.cotan()
    M = (L @ diags(1 / A) @ L + L * .05 + diags(np.where(pin | (near == 0), 1e3, 0) * A)).tocsc()
    move = np.zeros((rat.n, 3)); move[rim] = rimshut - rat.P[rim]
    around = splu(M).solve((1e3 * A)[:, None] * move)
    around[pin | rat.only([mesh.SOCKET['l']])] = 0
    around[rim] = move[rim]
    return dict(around=around, rest=np.array(rest), shut=np.array(shut), tri=np.array(tri), look=np.array(look), probe=probe, normal=normal, rim=rim, axis=ax)
