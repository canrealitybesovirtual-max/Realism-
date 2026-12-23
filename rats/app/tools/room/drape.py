"""How the heavy curtain is drawn aside. src/render/curtains.ts does the same in its vertex shader."""
import numpy as np

SPLIT = 0.12            # z where the cloth parts
LEFT, RIGHT = -1.29, 1.53   # hanging edges of the closed curtain
OPEN_LEFT, OPEN_RIGHT = (-1.235, -0.86), (1.155, 1.53)   # z range of each bunch when fully open
CENTRE, OPEN_CENTRE = 1.56, 1.62


def part(q):
    """Cuts the cloth at SPLIT: every triangle belongs to one half; the half (1 left, 0 right) goes into uv1.x of its own vertices."""
    t = q['t']
    left = q['v'][t][:, :, 2].mean(1) < SPLIT
    out, off = {k: [] for k in q}, 0
    for side in (True, False):
        used, inv = np.unique(t[left == side], return_inverse=True)
        for k in q:
            if k == 't': out[k].append(inv.reshape(-1, 3) + off)
            elif k == 'uv1': out[k].append(np.tile([float(side), 0.], (len(used), 1)))
            elif k == 'm': out[k].append(q[k][left == side])
            else: out[k].append(q[k][used])
        off += len(used)
    return {k: np.concatenate(v) for k, v in out.items()}


def bunch(v, side, open_):
    v = v.copy()
    left = side > .5
    for on, (a, b), (oa, ob) in ((left, (LEFT, SPLIT), OPEN_LEFT), (~left, (SPLIT, RIGHT), OPEN_RIGHT)):
        z = v[on, 2]
        s = (z - a) / (b - a)
        v[on, 2] = z + (oa + s * (ob - oa) - z) * open_
    v[:, 0] += (OPEN_CENTRE - CENTRE) * open_ + (v[:, 0] - CENTRE) * -0.12 * open_
    return v
