"""Light map layout for the shell: walls, mouldings, doors, window frames and books are projected flat along the direction they
face, one rectangle per face plane, and the rectangles are packed. Relief is not unwrapped: a moulding is a picture on its wall,
and `base` (the wall's normal) tells the game which normal the baked light was gathered for, so the relief is shaded per pixel."""
import numpy as np

AXES = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], float)
PAD = 4


def faces_of(q, g):
    """(triangle group ids, base normal per group)."""
    v, t = q['v'], q['t']
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-15
    vn = q['n'][t].mean(1)
    fn[(fn * vn).sum(1) < 0] *= -1
    c = v[t].mean(1)
    if g == 'print':
        return np.zeros(len(t), int), [np.array([0, 1., 0])]
    if g == 'moulding' and 'Door' not in q['node']:
        # The wall each piece hangs on, by position; crown mouldings lean between wall and ceiling.
        W = [((1, 0, 0), c[:, 0] + 2.905, None), ((0, 0, 1), c[:, 2] + 1.955, None), ((0, 0, -1), 1.54 - c[:, 2], None), ((-1, 0, 0), 1.59 - c[:, 0], None),
             ((1, 0, 0), c[:, 0] + 3.58, c[:, 0] < -2.93), ((0, 0, 1), c[:, 2] - .64, c[:, 0] < -2.93), ((0, 0, -1), 1.73 - c[:, 2], c[:, 2] > 1.545), ((-1, 0, 0), -1.41 - c[:, 0], (c[:, 2] > 1.545) & (c[:, 0] < -1.41))]
        D = np.stack([np.where(ok if ok is not None else True, np.where(d > -.02, np.abs(d), 9), 9) for _, d, ok in W], 1)
        # pieces facing along a wall belong to it even near a corner
        N = np.array([w[0] for w in W], float)
        D += np.where(vn @ N.T < -.2, .3, 0)
        k = D.argmin(1)
        if q['node'] in ('top cornic', 'roof cornic'):
            lean = q['node'] == 'top cornic'
            base = [(lambda b: b / np.linalg.norm(b))(np.array(w[0], float) * (1 if lean else 0) + [0, -1, 0]) for w in W]
            # Its back shows from the curtain pocket: a picture of its own, or it would lie over the front.
            return np.where((vn * np.array(base)[k]).sum(1) < -.3, k + len(W), k), base + [-np.array(w[0], float) for w in W]
        return k, [np.array(w[0], float) for w in W]
    ax = (fn @ AXES.T).argmax(1)
    d = (c * AXES[ax]).sum(1)
    # parallel faces at different depths would overlap: split them by depth
    ids, base, n = np.zeros(len(t), int), [], 0
    for a in range(6):
        i = np.nonzero(ax == a)[0]
        if not len(i): continue
        o = i[np.argsort(d[i])]
        cut = np.concatenate([[0], np.cumsum(np.diff(d[o]) > .012)])
        ids[o] = n + cut
        n += cut[-1] + 1; base += [AXES[a]] * (cut[-1] + 1)
    return ids, base


def pack(sizes, W, H):
    """Skyline packing, tallest first. Returns positions (and whether turned) or None."""
    sky = [(0, 0, W)]                     # x, y, width
    pos = [None] * len(sizes)
    for i in sorted(range(len(sizes)), key=lambda i: (-max(sizes[i]), -min(sizes[i]))):
        best = None
        for turn in (0, 1):
            w, h = sizes[i][::-1] if turn else sizes[i]
            for k in range(len(sky)):
                x = sky[k][0]
                if x + w > W: break
                y, j, left = 0, k, w
                while left > 0:
                    y = max(y, sky[j][1]); left -= sky[j][2] - (0 if j > k else 0); j += 1
                    if j >= len(sky) and left > 0: y = H; break
                if y + h <= H and (best is None or (y + h, x) < best[0]): best = ((y + h, x), x, y, w, h, turn)
        if best is None: return None
        _, x, y, w, h, turn = best
        pos[i] = (x, y, turn)
        new = []
        for a, b, c in sky:
            if a + c <= x or a >= x + w: new.append((a, b, c)); continue
            if a < x: new.append((a, b, x - a))
            if a + c > x + w: new.append((x + w, b, a + c - x - w))
        new.append((x, y + h, w)); new.sort()
        sky = [new[0]]
        for s in new[1:]:
            if s[1] == sky[-1][1]: sky[-1] = (sky[-1][0], s[1], sky[-1][2] + s[2])
            else: sky.append(s)
    return pos


def flat_atlas(parts, density_of, size):
    pieces, res = [], []
    for k, (g, q) in enumerate(parts):
        ids, base = faces_of(q, g)
        vm, tt, uv, bn, off = [], np.zeros_like(q['t']), [], [], 0
        for f in np.unique(ids):
            i = np.nonzero(ids == f)[0]
            used, inv = np.unique(q['t'][i], return_inverse=True)
            b = base[f]
            up = np.array([0, 1., 0]) if abs(b[1]) < .8 else np.array([0, 0, 1.])
            r = np.cross(up, b); r /= np.linalg.norm(r); u = np.cross(b, r)
            p = np.c_[q['v'][used] @ r, q['v'][used] @ u] * density_of(q)
            lo = p.min(0)
            pieces.append((k, off, len(used), p.max(0) - lo))
            vm.append(used); tt[i] = inv.reshape(-1, 3) + off; uv.append(p - lo); bn.append(np.tile(b, (len(used), 1))); off += len(used)
        res.append([np.concatenate(vm), tt, np.concatenate(uv), np.concatenate(bn)])
    lo, hi, best = 40, 500, None
    for _ in range(10):
        s = (lo + hi) / 2
        dims = [(int(np.ceil(d[0] * s)) + 1 + PAD, int(np.ceil(d[1] * s)) + 1 + PAD) for *_, d in pieces]
        pos = pack(dims, size - 2, size - 2)
        if pos: lo, best = s, (s, pos, dims)
        else: hi = s
    s, pos, dims = best
    print('atlas 0 parts', len(parts), 'rectangles', len(pieces), 'texels/m %.0f' % s, 'use %.2f' % (sum(a * b for a, b in dims) / size ** 2))
    out = [np.zeros((len(r[0]), 2)) for r in res]
    for (k, off, n, d), (x, y, turn), (w, h) in zip(pieces, pos, dims):
        p = res[k][2][off:off + n] * s
        if turn: p = p[:, ::-1]
        out[k][off:off + n] = (p + [x + 1 + PAD / 2 + .5, y + 1 + PAD / 2 + .5]) / size
    return [(r[0], r[1], o, r[3]) for r, o in zip(res, out)]
