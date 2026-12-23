"""Inside of the mouth: cheeks, palate and throat lofted from the lips' inner edge, a tongue, and the four orange incisors.
Everything sits inside the closed head, so nothing shows until the jaw drops. Colours are linear, per vertex."""
import numpy as np

GUM, DEEP = np.array([.50, .17, .17]), np.array([.10, .018, .020])
TONGUE = np.array([.60, .22, .22])
ENAMEL, ROOT, BACK = np.array([.72, .33, .055]), np.array([.62, .36, .13]), np.array([.72, .60, .42])


class Part:
    def __init__(self):
        self.P, self.C, self.J, self.T = [], [], [], []

    def add(self, P, C, jaw, T):
        base = sum(map(len, self.P))
        self.P.append(np.asarray(P, float)); self.C.append(np.broadcast_to(C, (len(P), 3)).copy())
        self.J.append(np.broadcast_to(jaw, len(P)).astype(float).copy()); self.T.append(np.asarray(T) + base)

    def done(self):
        return map(np.concatenate, (self.P, self.C, self.J, self.T))


def grid(rows, cols, close, flip=False):
    T = []
    for i in range(rows - 1):
        for k in range(cols if close else cols - 1):
            a, b = i * cols + k, i * cols + (k + 1) % cols
            T += [(a, b, a + cols), (b, b + cols, a + cols)]
    T = np.array(T)
    return T[:, ::-1] if flip else T


def loft(ring, jaw, rings):
    """Rings from the lips (first, exact) back to the throat. `ring` runs from mid upper lip round the left corner to mid lower lip."""
    n = len(ring)
    ang = np.arange(n) / n * 2 * np.pi                          # 0 top, pi bottom
    c0 = ring.mean(0)
    P, J, C = [ring], [jaw], [np.tile(GUM * .9, (n, 1))]
    for i in range(1, rings + 1):
        s = i / rings
        z = np.interp(s, [0, 1], [c0[2] - .0006, .0790])
        y = np.interp(s, [0, .25, 1], [.0251, .0262, .0320])
        up, dn = np.interp(s, [0, .25, .6, 1], [.0012, .0040, .0036, .0010]), np.interp(s, [0, .25, .6, 1], [.0010, .0028, .0036, .0010])
        w = np.interp(s, [0, .3, .7, 1], [.0032, .0036, .0034, .0010])
        side = np.sign(np.sin(ang)) * np.abs(np.sin(ang)) ** .8
        vert = np.cos(ang)
        q = np.stack([w * side, y + np.where(vert > 0, up, dn) * vert, np.full(n, z) + .0004 * vert], 1)
        k = min(1, s / .22)
        P.append(ring * (1 - k) + q * k)
        J.append(jaw * (1 - .55 * s) + .275 * s)                 # the throat rides half way between skull and jaw
        C.append(np.tile(GUM * (1 - s) ** 1.6 + DEEP * (1 - (1 - s) ** 1.6), (n, 1)))
    P.append(P[-1].mean(0, keepdims=True) - [0, 0, .001]); J.append(np.array([.45])); C.append(DEEP[None])
    T = grid(rings + 1, n, True)
    last = rings * n
    cap = [(last + k, last + (k + 1) % n, last + n) for k in range(n)]
    return np.vstack(P), np.concatenate(J), np.vstack(C), np.vstack([T, cap])


def incisor(root, curve, w, t, seg, sides):
    """One curved chisel tooth. `curve` points run gum to tip in the YZ plane, offset sideways by root x."""
    curve = np.array(curve)
    s = np.linspace(0, len(curve) - 1, seg + 1)
    line = np.stack([np.interp(s, np.arange(len(curve)), curve[:, k]) for k in range(2)], 1)
    d = np.gradient(line, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True)
    front = np.stack([-d[:, 1], d[:, 0]], 1)
    front *= np.sign(front[:, 1:2] + 1e-9)                       # toward +Z: the enamel side
    P, C = [], []
    a = np.arange(sides) / sides * 2 * np.pi
    for i in range(seg + 1):
        f = i / seg
        bevel = np.clip((f - .72) / .28, 0, 1)                   # ground away behind the cutting edge
        x = np.cos(a) * w * (1 - .10 * bevel)
        y = np.sin(a)
        th = np.where(y > 0, .5 * y, .5 * y * (1 - .93 * bevel)) * t
        P.append(np.stack([root + x * (1 - .12 * y * y), line[i, 0] + front[i, 0] * th, line[i, 1] + front[i, 1] * th], 1))
        C.append(np.where((y > -.2)[:, None], ROOT * (1 - min(f * 2.5, 1)) + ENAMEL * min(f * 2.5, 1), BACK))
    P.append(np.array([[root, *line[-1]]]) + [0, *(front[-1] * t * .2)]); C.append(ENAMEL[None])
    m = seg * sides
    T = np.vstack([grid(seg + 1, sides, True), [(m + k, m + (k + 1) % sides, m + sides) for k in range(sides)]])
    return np.vstack(P), np.vstack(C), T


def outward(P, T):
    """Winding so that a closed-ish part faces away from its own centre line."""
    c = P.mean(0)
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    return T if (n * (P[T].mean(1) - c)).sum() > 0 else T[:, ::-1]


def tongue(nz, nx):
    """A flat spoon of muscle from the throat to just behind the lower incisors, slightly grooved."""
    P, C = [], []
    a = np.arange(nx) / nx * 2 * np.pi
    for i in range(nz + 1):
        s = i / nz
        z = .0815 + s * .0092
        w = .0021 * np.sqrt(np.clip(1 - max(0, (s - .72) / .28) ** 2, .02, 1)) * (.8 + .2 * min(1, s * 4))
        y0 = np.interp(s, [0, .5, 1], [.0268, .0250, .0249])
        t = .0010 * np.sqrt(np.clip(1 - max(0, (s - .8) / .2) ** 2, .05, 1))
        groove = .00022 * np.exp(-(np.cos(a) / .3) ** 2) * (np.sin(a) > 0) * (s > .1)
        P.append(np.stack([w * np.cos(a), y0 + t * np.sin(a) - groove, np.full(nx, z)], 1))
        C.append(np.tile(TONGUE * (.55 + .45 * min(1, s * 1.8)), (nx, 1)))
    P += [P[-1].mean(0, keepdims=True), P[0].mean(0, keepdims=True)]; C += [TONGUE[None], DEEP[None]]
    m = nz * nx
    T = np.vstack([grid(nz + 1, nx, True), [(m + k, m + (k + 1) % nx, m + nx) for k in range(nx)], [((k + 1) % nx, k, m + nx + 1) for k in range(nx)]])
    return np.vstack(P), np.vstack(C), T


def build(lips, lip_jaw, detail=2):
    """lips: ordered loop positions; lip_jaw: jaw weight of each. Returns P, colour, jaw weight, triangles, and the lick morph."""
    out = Part()
    rings, seg, sides, tz, tx = {2: (9, 9, 10, 10, 12), 1: (5, 5, 6, 5, 8), 0: (2, 2, 4, 2, 4)}[detail]
    P, J, C, T = loft(lips, lip_jaw, rings)
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    inward = ((P[T].mean(1) - [0, .0262, .088]) * n * [1, 1, 0]).sum()
    out.add(P, C, J, T[:, ::-1] if inward > 0 else T)            # seen from inside the mouth
    for s in (1, -1):
        up = [(.0292, .0936), (.0284, .0950), (.0266, .0960), (.0243, .0962)]
        lo = [(.0234, .0908), (.0244, .0927), (.0260, .0940), (.0278, .0945)]
        # a tenth of the jaw's turn on the upper pair stands in for the upper lip drawing back off them
        for curve, w, t, jaw in ((up, .00062, .0011, .1), (lo, .00054, .0010, 1)):
            P, C, T = incisor(s * w * 1.04, curve, w, t, seg, sides)
            out.add(P, C, jaw, outward(P, T))
    base = sum(map(len, out.P))
    P, C, T = tongue(tz, tx)
    out.add(P, C, 1, outward(P, T))
    P_all, C, J, T = out.done()
    lick = np.zeros_like(P_all)
    s = np.clip((P[:, 2] - .0815) / .0092, 0, 1)
    lick[base:base + len(P)] = np.stack([P[:, 0] * -.12 * s, .0151 * s - .0138 * s * s, .0115 * s], 1)   # up over the lower teeth, then down
    return P_all, C, J, T, lick
