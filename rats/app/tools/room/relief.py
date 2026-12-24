"""Light on the plaster relief. The baker gathers light for the wall behind a moulding, but its rays start on the moulding itself, so every
slope blocks part of its own sky: drawn on the wall that looks like graphite rubbed into the grooves, and the strip of wall that lies under a
moulding is black and bleeds out along its edge. Here the wall gets its open light back, and mouldings take the light of the wall round
them with a soft share of their own crevice shade. The game's normal maps and vertex normals do the modelling."""
import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree

SHELL = ('wall', 'moulding', 'joinery', 'print')
REACH = .14            # a moulding stands no further off its wall
LIKE = .22             # metres to look for open wall round a moulding
NEAR = .12             # closer than this its light alone counts: the foot of the skirting stands so far from the first open strip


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
        self.near_shut = tree.query(key(self.shut), k=12, distance_upper_bound=.5)
        self.near_raised = tree.query(key(self.raised), k=16, distance_upper_bound=LIKE)
        print('relief', size, 'open wall', int(self.open.sum()), 'under mouldings', int(self.shut.sum()), 'raised', int(self.raised.sum()),
              'of them beside a wall', int(np.isfinite(self.near_raised[0][:, 0]).sum()))

    def lend(self, lit, near):
        """Mean light of the open wall texels round each place, nearer ones first, and whether there were any."""
        d, i = near
        ok = np.isfinite(d)
        w = np.where(ok, 1 / (d + .01) ** 2, 0)
        s = w.sum(1)
        return (lit[np.where(ok, i, 0)] * w[..., None]).sum(1) / np.maximum(s, 1e-9)[:, None], s > 0

    def __call__(self, img):
        x = img.copy()
        lit = img[self.open]
        lent, ok = self.lend(lit, self.near_shut)
        x[self.shut] = np.where(ok[:, None], lent, x[self.shut])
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
        far = self.near_raised[0][:, 0]
        k = np.where(ok, 1 - np.clip((far - NEAR) / (LIKE - NEAR), 0, 1), 0)[:, None]
        env = env * (1 - k) + lent * k
        full = np.zeros_like(img)
        full[self.raised] = env
        fine = lambda a: nd.gaussian_filter(a, .8 * px + .25, truncate=3)
        share = np.where(self.raised, lum / np.maximum(full @ Y, 1e-9), 0)
        share = fine(np.clip(share, 0, 1.15) * r) / np.maximum(fine(r), 1e-6)
        soft = np.where(share < 1, 1 - .3 * np.maximum(1 - share, 0) ** 1.3, 1 + .5 * (share - 1))
        x[self.raised] = (full * soft[..., None])[self.raised]
        return x
