"""Light on the plaster relief. The baker gathers light for the wall behind a moulding, but its rays start on the moulding itself, so every
slope blocks part of its own sky: drawn on the wall that looks like graphite rubbed into the grooves, and the strip of wall that lies under a
moulding is black and bleeds out along its edge. Here the wall gets its open light back, and mouldings take the light of the wall round
them with a soft share of their own crevice shade. The game's normal maps and vertex normals do the modelling.
Beside a moulding the wall stands in its grazing shade (a lamp on the floor throws one a hand's breadth long): drawn on flat paint that is a
grey smear no object explains, so there too the light is that of the wall further off. And nothing on a pale wall in a pale room is black."""
import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree

SHELL = ('wall', 'moulding', 'joinery', 'print')
REACH = .14            # a moulding stands no further off its wall
LIKE = .36             # metres to look for open wall round a moulding
NEAR = .26             # closer than this its light alone counts: the foot of the skirting stands so far from the first really open wall
CLEAR = (.0, .032)     # from here to here from a moulding the wall's own light comes to count
WIDE = .28             # reach of the light round about, and the share of it that is left in the deepest shade
LEAST = .24


def raster(room, size):
    """Per texel: which group it belongs to (-1 none), its place in the room and the normal the light was gathered for."""
    own = np.full((size, size), -1, np.int8)
    pos, base = np.zeros((size, size, 3), np.float32), np.zeros((size, size, 3), np.float32)
    for g, name in enumerate(SHELL):
        v, t, uv, b = (room[f'baked/{name}/{k}'] for k in ('v', 't', 'uv1', 'base'))
        q = uv[t] * size - .5
        for i, (p0, p1, p2) in enumerate(q):
            lo = np.maximum(np.floor(np.minimum(np.minimum(p0, p1), p2)).astype(int), 0)
            hi = np.minimum(np.ceil(np.maximum(np.maximum(p0, p1), p2)).astype(int), size - 1)
            e1, e2 = p1 - p0, p2 - p0
            det = e1[0] * e2[1] - e1[1] * e2[0]
            if abs(det) < 1e-9: continue
            x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
            dx, dy = x - p0[0], y - p0[1]
            u, w = (dx * e2[1] - dy * e2[0]) / det, (dy * e1[0] - dx * e1[1]) / det
            grow = .6 * np.hypot(*(np.abs(e1) + np.abs(e2))) / abs(det)
            m = (u > -grow) & (w > -grow) & (u + w < 1 + grow)
            if not m.any(): continue
            a = v[t[i]]
            u, w, x, y = u[m][:, None], w[m][:, None], x[m], y[m]
            own[y, x] = g
            pos[y, x] = a[0] * (1 - u - w) + a[1] * u + a[2] * w
            base[y, x] = b[t[i, 0]]
    return own, pos, base


def buried(room, own, pos, base):
    """Wall texels with a moulding, a door or a book case right in front of them."""
    import bpy  # noqa: F401  (brings mathutils)
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    v = np.concatenate([room['baked/moulding/v'], room['baked/joinery/v']])
    t = np.concatenate([room['baked/moulding/t'], room['baked/joinery/t'] + len(room['baked/moulding/v'])])
    tree = BVHTree.FromPolygons(v.tolist(), t.tolist())
    out = np.zeros(own.shape, bool)
    for y, x in np.argwhere(own == 0):
        n = Vector(base[y, x])
        out[y, x] = tree.ray_cast(Vector(pos[y, x]) - n * .004, n, REACH)[0] is not None
    return out


class Relief:
    def __init__(self, room, size):
        self.own, self.pos, self.base = raster(room, size)
        self.wall = self.own == 0
        # One texel more than what is covered: its edge already sees the moulding from below. The foot of the wall ends under the boards
        # (y 0.01), where no lamp shines and the sky does from below: the skirting must not take its light from there.
        self.shut = (nd.binary_dilation(buried(room, self.own, self.pos, self.base), iterations=1) | (self.pos[..., 1] < .02)) & self.wall
        self.open = self.wall & ~self.shut
        self.size = size
        self.raised = (self.own == 1) | (self.own == 2)
        # Places are compared together with the direction they face, so a corner does not lend its light round itself.
        key = lambda m: np.c_[self.pos[m], self.base[m] * .5]
        tree = cKDTree(key(self.open))
        off = cKDTree(key(self.raised)).query(key(self.open), distance_upper_bound=CLEAR[1])[0]
        t = np.clip((np.minimum(off, 1) - CLEAR[0]) / (CLEAR[1] - CLEAR[0]), 0, 1)
        self.trust = (t * t * (3 - 2 * t)).astype(np.float32)
        # Asked are the nearest texels of any use and, apart from them, the nearest of really open wall, or a strip between two mouldings
        # would answer for everything round it.
        sets = [(g, cKDTree(key(self.open)[g])) for g in (np.flatnonzero(self.trust > .12), np.flatnonzero(self.trust > .9))]
        def near(m, k, reach):
            r = [(d, np.where(np.isfinite(d), g[np.minimum(i, len(g) - 1)], 0)) for g, (d, i) in ((g, t.query(m, k=k, distance_upper_bound=reach)) for g, t in sets)]
            return np.concatenate([a[0] for a in r], 1), np.concatenate([a[1] for a in r], 1)
        self.near_shut = near(key(self.shut), 14, .5)
        self.beside = self.trust < 1
        self.near_beside = near(key(self.open)[self.beside], 14, .4)
        self.near_raised = near(key(self.raised), 14, LIKE)
        # Light round about: a thin sample of the open wall does.
        some = np.flatnonzero(self.trust > .5)[::97]
        self.all = self.wall | self.raised
        d, i = cKDTree(key(self.open)[some]).query(key(self.all), k=48, distance_upper_bound=2.2 * WIDE)
        self.about = (np.where(np.isfinite(d), np.exp(-(np.minimum(d, 9) / WIDE) ** 2), 0).astype(np.float32), some[np.minimum(i, len(some) - 1)])
        print('relief', size, 'open wall', int(self.open.sum()), 'under mouldings', int(self.shut.sum()), 'raised', int(self.raised.sum()),
              'of them beside a wall', int(np.isfinite(self.near_raised[0]).any(1).sum()))

    def lend(self, lit, near):
        """Mean light of the open wall texels round each place, nearer and brighter ones first (the edge of a shadow belongs to the thing that
        throws it, not to the moulding next to it), and whether there were any."""
        d, i = near
        ok = np.isfinite(d)
        w = np.where(ok, self.trust[i] * (lit @ np.array([.2126, .7152, .0722], np.float32) + 1e-9)[i] ** 1.5 / (d + .02) ** 2, 0)
        s = w.sum(1)
        return (lit[np.where(ok, i, 0)] * w[..., None]).sum(1) / np.maximum(s, 1e-9)[:, None], s > 0

    def __call__(self, img):
        x = img.copy()
        lit = img[self.open]
        lent, ok = self.lend(lit, self.near_shut)
        x[self.shut] = np.where(ok[:, None], lent, x[self.shut])
        lent, ok = self.lend(lit, self.near_beside)
        t = np.where(ok, self.trust[self.beside], 1)[:, None]
        own = lit.copy()
        own[self.beside] = lit[self.beside] * t + lent * (1 - t)
        x[self.open] = own
        # Pieces with no wall behind them (cornices, doors, window frames) measure their crevices against their own open parts.
        Y = np.array([.2126, .7152, .0722], np.float32)
        r = self.raised.astype(np.float32)
        lum = (img @ Y) * r
        px = self.size / 2048
        wide = lambda a: nd.gaussian_filter(a, 9 * px, truncate=2.5)
        weight = lum ** 2 + 1e-12 * r
        own_env = np.stack([wide(img[..., c] * weight) for c in range(3)], -1) / np.maximum(wide(weight), 1e-20)[..., None]
        env = own_env[self.raised]
        lent, ok = self.lend(lit, self.near_raised)
        far = self.near_raised[0].min(1)
        k = np.where(ok, 1 - np.clip((far - NEAR) / (LIKE - NEAR), 0, 1), 0)[:, None]
        env = env * (1 - k) + lent * k
        full = np.zeros_like(img)
        full[self.raised] = env
        fine = lambda a: nd.gaussian_filter(a, .8 * px + .25, truncate=3)
        share = np.where(self.raised, lum / np.maximum(full @ Y, 1e-9), 0)
        share = fine(np.clip(share, 0, 1.15) * r) / np.maximum(fine(r), 1e-6)
        soft = np.where(share < 1, 1 - .2 * np.maximum(1 - share, 0) ** 1.3, 1 + .4 * (share - 1))
        x[self.raised] = (full * soft[..., None])[self.raised]
        # Brighter places count for more: behind a screen that hangs before the wall it is dark round about as well.
        w, i = self.about
        s = w.sum(1)
        glow = w * ((lit @ Y) + 1e-9)[i]
        total = np.maximum(glow.sum(1), 1e-12)
        about = np.zeros((len(w), 3), np.float32)
        for c in range(3): about[:, c] = (lit[:, c][i] * glow).sum(1) / total
        here = x[self.all]
        y, least = here @ Y, LEAST * (about @ Y) * (s > .05)
        # Where the shade is deeper than that, the light of the wall round about fills it, colour and all.
        fill = np.maximum(np.sqrt(y * y + least * least) - y, 0) / np.maximum(about @ Y, 1e-9)
        x[self.all] = here + about * fill[:, None]
        return x
