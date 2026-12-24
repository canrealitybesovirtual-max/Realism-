"""Skin weights. Each body part's share of the skin is a smooth field solved on the surface itself (biharmonic fit to
soft anatomical seeds), so it never leaks across the gap between a leg or an ear and the body. Inside a limb or along
the spine the share is split between bones by the bisector planes of the joints."""
import numpy as np
from scipy.sparse import diags
from scipy.sparse.linalg import splu
import mesh


def ramp(t):
    """0 below -1, 1 above +1, smooth to the second derivative."""
    t = np.clip(t * .5 + .5, 0, 1)
    return t * t * t * (t * (6 * t - 15) + 10)


def seg_dist(P, a, b):
    d = b - a
    t = np.clip((P - a) @ d / (d @ d), 0, 1)
    return np.linalg.norm(P - a - t[:, None] * d, axis=1), t


class Fields:
    def __init__(self, rat):
        self.rat = rat
        L, A = rat.cotan()
        self.A, self.B = A, (L @ diags(1 / A) @ L) + L * 1e-4

    def solve(self, value, conf):
        """Smoothest field near `value` where `conf` (1/mm^4: 1e-1 pins, 1e-6 barely hints) says so."""
        C = conf * self.A
        x = splu((self.B + diags(C)).tocsc()).solve(C * value)
        return np.clip(x, 0, 1)


def seeds(n, *rules, base=0., hint=1e-7):
    """Later rules win. Each rule: (mask, value, confidence)."""
    v, c = np.full(n, base), np.full(n, hint)
    for m, val, conf in rules:
        v[m] = val if np.isscalar(val) else val[m]
        c[m] = conf
    return v, c


def chain(P, J, idx, half, end=None, reach=None, sink=None):
    """Split along a bone chain. Returns weights (n, len(idx)); joint k>0 blends bone k-1 into k over `half[k]` metres.
    `reach[k]` = (near, far) distance from bones k.. beyond which its skin belongs to the bone before (belly behind a leg).
    `sink[k]` = how far past joint k the change-over lies: the upper shank of a rat hides in the loose skin of its haunch."""
    out = np.ones((len(P), len(idx)))
    for k in range(1, len(idx)):
        a, b = J[idx[k - 1]], J[idx[k]]
        d0 = (b - a) / np.linalg.norm(b - a)
        c = J[idx[k + 1]] if k + 1 < len(idx) else (end if end is not None else b + d0)
        d1 = (c - b) / np.linalg.norm(c - b)
        n = (d0 + d1) / np.linalg.norm(d0 + d1)
        t = ramp(((P - b) @ n - (sink[k] if sink else 0)) / half[k])
        if reach and reach[k]:
            near, far = reach[k]
            pts = [J[i] for i in idx[k:]] + [end]
            d = np.min([seg_dist(P, p, q)[0] for p, q in zip(pts, pts[1:])], axis=0)
            t = t * (1 - ramp((d - near) / (far - near) * 2 - 1))
        out[:, k:] *= t[:, None]
        out[:, k - 1] *= 1 - t
    return out


def lip_sides(rat):
    """Removing the source's tiny mouth leaves two open borders: the lips' inner edge and the socket of its lower tooth.
    Returns the lip loop in order, a mask of its lower-lip half, the two corners' indices, and the socket loop."""
    e = np.vstack([rat.T[:, [0, 1]], rat.T[:, [1, 2]], rat.T[:, [2, 0]]])
    _, inv, cnt = np.unique(np.sort(e, 1), axis=0, return_inverse=True, return_counts=True)
    nxt = dict(e[cnt[inv.ravel()] == 1])
    loops = []
    while nxt:
        loop = [next(iter(nxt))]
        while (k := nxt.pop(loop[-1])) != loop[0]:
            loop.append(k)
        loops.append(np.array(loop))
    lips, socket = sorted(loops, key=len, reverse=True)
    P = rat.P[lips]
    lips = np.roll(lips, -np.argmax(P[:, 1] - 1e3 * (P[:, 0] != 0)))                # start at the middle of the upper lip
    P = rat.P[lips]
    half = len(lips) // 2
    c0 = np.argmin(P[:half, 2])                                                  # rearmost point of each side is the corner
    c1 = half + np.argmin(P[half:, 2])
    lower = np.zeros(len(lips), bool); lower[c0 + 1:c1] = True
    return lips, lower, np.array([c0, c1]), socket


def build(rat, names, J, tip):
    P, n, F = rat.P, rat.n, Fields(rat)
    x, y, z = P.T
    I = {k: i for i, k in enumerate(names)}
    j = lambda k: J[I[k]]
    W = np.zeros((n, len(names)))
    left = x > 0

    # ── trunk, head and tail along the midline
    deep = 1 - np.clip((y - .020) / .035, 0, 1)                                    # 1 along the belly, 0 from half-way up
    fwd = chain(P, J, [I[k] for k in ('pelvis', 'spine1', 'spine2', 'spine3', 'spine4', 'neck', 'head')],
                [0, .015, .016, .016, .015, .013 * (1 + .8 * deep), .012 * (1 + .8 * deep)])
    # The belly hangs from pubis and breastbone, not from single vertebrae: a round back shortens all of it evenly and folds none of it.
    loin, rib = np.clip((z + .064) / .052, 0, 1), np.clip((z + .022) / .052, 0, 1)
    slung = np.zeros_like(fwd); slung[:, 0] = 1 - loin; slung[:, 2] = loin - rib; slung[:, 4] = rib
    trunk4 = fwd[:, :5].sum(1, keepdims=True)
    fwd[:, :5] += deep[:, None] * (slung[:, :5] * trunk4 - fwd[:, :5])
    tail = [I['pelvis']] + [I[f'tail{i}'] for i in range(1, 13)]
    # Each joint of the tail bends almost the whole of both its neighbours: a string of twelve sticks would show its corners.
    back = chain(P, J, tail, [0, .0135, .0140] + [.0155] * 10, tip)
    trunk = np.zeros_like(W)
    for k, c in zip(('pelvis', 'spine1', 'spine2', 'spine3', 'spine4', 'neck', 'head'), fwd.T):
        trunk[:, I[k]] = c
    trunk[:, I['pelvis']] = fwd[:, 0] * back[:, 0]
    for i in range(1, 13):
        trunk[:, tail[i]] = fwd[:, 0] * back[:, i]

    # ── hind leg: lower leg and foot all leg, thigh mostly, fading over the hip, flank fold and groin
    leg = rat.has(mesh.HINDLEG['l'] + mesh.FOOT['l']) | (rat.has(mesh.CLAWS) & left & (z < 0))
    d, t = seg_dist(P, j('femur_l'), j('tibia_l'))
    ds, _ = seg_dist(P, j('tibia_l'), j('foot_l'))
    v, c = seeds(n,
                 (~left, 0, 1e-2), (np.abs(x) < .003, .16, 3e-5),
                 (left & leg & (x > .027) & (d < .021) & (t > .35), .9, 1e-4),
                 (left & leg & (y < .0145) & (x > .0125), .9, 5e-5), (left & leg & (y < .0110), 1, 1e-1),
                 (z > -.004, 0, 1e-2), (y > .077, 0, 1e-2), (z < -.085, 0, 1e-2))
    hind = F.solve(v, c)
    hc = chain(P, J, [I['femur_l'], I['tibia_l'], I['foot_l'], I['toes_l']], [0, .0100, .0075, .0036],
               j('toes_l') + [0, 0, .01], [None, (.0105, .019), (.0075, .014), None], [0, .0090, 0, 0])

    # ── front leg and shoulder blade
    arm = rat.has(mesh.FORELEG['l'] + mesh.HAND['l']) | (rat.has(mesh.CLAWS) & left & (z > 0))
    d, t = seg_dist(P, j('humerus_l'), j('radius_l'))
    v, c = seeds(n,
                 (~left | (np.abs(x) < .005), 0, 1e-2),
                 (left & (x > .022) & (d < .0145) & (t > .3), .9, 2e-4),
                 (z > .052, 0, 1e-2), (z < -.010, 0, 1e-2), (y > .060, 0, 3e-3),
                 (left & arm & (y < .0125) & (x > .0095), .96, 3e-4), (left & arm & (y < .0095), 1, 1e-1))
    fore = F.solve(v, c)
    fc = chain(P, J, [I['humerus_l'], I['radius_l'], I['hand_l'], I['fingers_l']], [0, .0105, .0062, .0034],
               j('fingers_l') + [0, 0, .01], [None, (.0105, .018), (.0068, .0115), None])
    d, t = seg_dist(P, j('scapula_l'), j('humerus_l'))
    v, c = seeds(n,
                 (~left | (np.abs(x) < .004), 0, 1e-2),
                 (left & (d < .0125) & (x > .012), .62, 5e-4),
                 (z > .050, 0, 1e-2), (z < -.012, 0, 1e-2), (left & (y < .020), 0, 1e-3))
    blade = F.solve(v, c) * (1 - fore)

    # ── head parts
    ear_only = rat.only(mesh.EAR['l'])
    base = rat.geodesic(np.where(rat.has(mesh.EAR['l']) & ~ear_only)[0])
    ear = F.solve(*seeds(n, (~ear_only & (base > 5), 0, 1e-1), (ear_only & (base > 4), 1, 1e-1)))
    nose = F.solve(*seeds(n, (z < .0925, 0, 1e-1), (rat.has(mesh.NOSE), 1, 1e-1)))
    pad = np.linalg.norm(P - [.0098, .0300, .0925], axis=1)
    lips, lower, corner, socket = lip_sides(rat)
    whisk = F.solve(*seeds(n, (pad < .0035, .62, 1e-2), (pad > .010, 0, 1e-1), (x < .003, 0, 1e-1)))
    hinge, crn = j('jaw'), P[lips[corner]].mean(0) * [0, 1, 1]
    u = (crn - hinge) / np.linalg.norm(crn - hinge)
    below = -((P - hinge) @ np.array([0, u[2], -u[1]])) * 1e3   # mm under the hinge-to-lip-corner plane
    along = (P - hinge) @ u * 1e3
    dc = rat.geodesic(lips[corner])
    up = np.setdiff1d(np.arange(len(lips)), np.r_[np.where(lower)[0], corner])
    dl, du = rat.geodesic(np.r_[lips[lower], socket]), rat.geodesic(lips[up])
    lip = np.minimum(dl, du) < 5.5
    jaw = F.solve(*seeds(n,
                         (below < -2.5, 0, 1e-2),
                         ((below > np.interp(z, [.068, .091], [4.5, .8])) & (along > 7), 1, 3e-3),
                         ((below > 1.0) & (np.abs(x) < .0085) & (z > .078) & (dc > 2.6), 1, 1e-2),
                         (lip & (dl < du - 1) & (dc > 1.8), 1, 1e-1), (lip & (dl > du + 1) & (dc > 1.8) & (below < 1.0), 0, 1e-1),
                         ((z < .050) | (y < .015), 0, 1e-1)))

    mir = lambda f: (f, f[rat.mir])
    hind, fore, blade, ear, whisk = map(mir, (hind, fore, blade, ear, whisk))
    hc, fc = mir(hc), mir(fc)
    rest = np.ones(n)
    for s, k in ((0, 'l'), (1, 'r')):
        for bone, share in ((f'ear_{k}', ear[s]), (f'whisk_{k}', whisk[s] * (1 - nose) * (1 - jaw)), (f'scapula_{k}', blade[s])):
            W[:, I[bone]] = share; rest -= share
        for bones, c, share in ((('femur', 'tibia', 'foot', 'toes'), hc[s], hind[s]), (('humerus', 'radius', 'hand', 'fingers'), fc[s], fore[s])):
            for b, w in zip(bones, c.T):
                W[:, I[f'{b}_{k}']] = w * share
            rest -= share
    W[:, I['nose']] = nose; W[:, I['jaw']] = jaw; rest -= nose + jaw
    W += trunk * np.clip(rest, 0, 1)[:, None]
    return finish(rat, F, W), {'hind': hind[0], 'fore': fore[0], 'blade': blade[0], 'jaw': jaw, 'nose': nose, 'whisk': whisk[0], 'ear': ear[0], 'lips': lips, 'lower': lower, 'corner': corner, 'socket': socket}


def finish(rat, F, W, keep=4):
    """A last light diffusion over the skin, then the four strongest bones per vertex, normalised."""
    L, A = rat.cotan()
    sm = splu((diags(A) + L * 1.2).tocsc())                                        # ~1 mm blur
    W = np.clip(sm.solve(A[:, None] * W), 0, None)
    W /= W.sum(1, keepdims=True)
    order = np.argsort(-W, 1)
    cut = np.take_along_axis(W, order[:, keep:keep + 1], 1)                         # subtract the 5th weight: bones leave smoothly
    W = np.clip(W - cut, 0, None)
    W[W < .004] = 0
    return W / W.sum(1, keepdims=True)
