"""Body shapes as displacement fields over space, so skin, eyes, teeth and whiskers all move together:
pup (two weeks old), newborn (on top of pup), fat, thin and belly (late pregnancy). Joints, feet, eyes and ear openings stay where the skeleton has them."""
import numpy as np
from scipy.sparse import diags
from scipy.sparse.linalg import splu


def st(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(x, c, w):
    return np.exp(-((x - c) / w) ** 2)


BACK = np.array([(-.110, .0310), (-.095, .0440), (-.085, .0620), (-.075, .0755), (-.060, .0842), (-.040, .0880), (-.020, .0862), (0, .0805), (.020, .0745),
                 (.040, .0695), (.055, .0670), (.070, .0585), (.085, .0475), (.095, .0400), (.106, .0315)])
UNDER = np.array([(-.110, .0150), (-.090, .0200), (-.080, .0213), (-.060, .0190), (-.050, .0193), (-.040, .0182), (-.020, .0127), (-.010, .0122), (.005, .0140),
                  (.020, .0197), (.040, .0190), (.060, .0200), (.080, .0217), (.092, .0214), (.100, .0260)])


class Shapes:
    """`limb` is each skin vertex's leg share (0 body, 1 leg), used to keep feet planted and to thicken legs round their bones."""

    def __init__(self, rat, W, names, J, f):
        self.rat, self.f = rat, f
        I = {k: i for i, k in enumerate(names)}
        self.legs = [[f'{b}_{s}' for b in c] for c in (('femur', 'tibia', 'foot', 'toes'), ('humerus', 'radius', 'hand', 'fingers')) for s in 'lr']
        self.limb = sum(W[:, I[b]] for leg in self.legs for b in leg)
        low = sum(W[:, I[b]] for leg in self.legs for b in leg[1:])
        self.foot = sum(W[:, I[b]] for leg in self.legs for b in leg[2:])
        self.tail = sum(W[:, I[f'tail{i}']] for i in range(2, 13))
        self.ear = W[:, I['ear_l']] + W[:, I['ear_r']]
        self.low = low
        self.J, self.I, self.W = J, I, W
        L, A = rat.cotan()
        self.blur = lambda d, mm2: splu((diags(A) + L * mm2).tocsc()).solve(A[:, None] * d)
        self.N = self._normals(rat.P, rat.T)

    @staticmethod
    def _normals(P, T):
        n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        out = np.stack([np.bincount(T.ravel(), np.repeat(n[:, k], 3), len(P)) for k in range(3)], 1)
        return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-20)

    def _round(self, P):
        """Height in the local cross-section, 0 under the belly to 1 at the spine."""
        top, bot = np.interp(P[:, 2], *BACK.T), np.interp(P[:, 2], *UNDER.T)
        return np.clip((P[:, 1] - bot) / (top - bot), 0, 1)

    def bones_out(self, k):
        """Push leg skin away from its bones by the fraction k."""
        d = np.zeros_like(self.rat.P)
        for leg in self.legs:
            pts = [self.J[self.I[b]] for b in leg]
            for i, b in enumerate(leg[:3]):
                a, e = pts[i], pts[i + 1]
                u = e - a
                t = np.clip((self.rat.P - a) @ u / (u @ u), 0, 1)
                r = self.rat.P - a - t[:, None] * u
                d += self.W[:, self.I[b], None] * r * k[min(i, 2)]
        return d

    def pup_head(self, P):
        """Blunt, short muzzle and a domed skull. Pure function of position: eyes, teeth and whiskers use it too."""
        x, y, z = P.T
        d = np.zeros_like(P)
        f = st(.0760, .1065, z)
        cut = np.where(z > .0800, (z - .0800) * .36 * st(.0800, .0900, z), 0)
        mid = np.interp(z, [.080, .1065], [.0360, .0305])
        d[:, 2] = -cut
        d[:, 0] += x * .20 * f
        d[:, 1] += (y - mid) * .10 * f + .0008 * f
        dome = bump(z, .066, .015) * st(.040, .058, y)
        d[:, 1] += .0034 * dome
        cheek = bump(z, .066, .014) * bump(y, .034, .013)
        d[:, 0] += np.sign(x) * .0016 * cheek * st(.006, .016, np.abs(x))
        eye = np.min([np.linalg.norm(P - self.J[self.I[f'eye_{s}']], axis=1) for s in 'lr'], axis=0)
        return d * st(.0052, .0100, eye)[:, None]

    def pup(self):
        P, N = self.rat.P, self.N
        x, y, z = P.T
        h = self._round(P)
        trunk = st(-.100, -.075, z) * (1 - st(.030, .055, z)) * (1 - self.low)
        side = np.clip(np.abs(N[:, 0]), 0, 1)
        d = N * (trunk * (.0012 + .0040 * bump(z, -.008, .024) * side * (1 - .5 * h)))[:, None]
        d[:, 1] -= trunk * .0050 * bump(z, -.006, .030) * (1 - st(.0, .45, h))           # full round belly
        neck = bump(z, .036, .016) * (1 - self.limb) * (1 - self.ear)                    # no neck to speak of
        d += N * (neck * .0036 * (.5 + .5 * h))[:, None]
        d[:, 1] -= .0045 * bump(z, -.052, .022) * st(.6, 1, h)                          # back not yet arched over the hips
        d += self.bones_out([.03, .13, .16])
        d *= (1 - self.tail)[:, None]
        r = np.interp(z, [-.28, -.10], [0, .10]) * self.tail                             # stubby cone of a tail root
        d[:, 0] += x * r
        d += self.pup_head(P) * (1 - self.ear)[:, None]
        return self.close_mouth(self.settle(d))

    def close_mouth(self, d):
        """The adult's chin lies well behind the upper lip; a pup's meets it. Raise the lower lip to the upper and let the chin follow."""
        P, lips, lower = self.rat.P, self.f['lips'], self.f['lower']
        up, low = lips[~lower], lips[lower]
        by_x = up[np.argsort(np.abs(P[up, 0]))]
        Q = P + d
        goal = np.stack([np.interp(np.abs(P[low, 0]), np.abs(P[by_x, 0]), Q[by_x, k]) for k in (1, 2)], 1) + [.0003, -.0011]        # just inside it
        lift = goal - Q[low][:, 1:]
        far = np.stack([self.rat.geodesic(np.array([v])) for v in low], 1)              # mm from every lower-lip vertex
        w = np.exp(-(far / 1.2) ** 2) + 1e-12
        chin = (1 - st(.4, 5., far.min(1))) * np.clip(self.W[:, self.I['jaw']] * 1.6, 0, 1)
        chin[low] = 1
        out = d.copy()
        out[:, 1:] += (w @ lift / w.sum(1, keepdims=True)) * chin[:, None]
        return (out + out[self.rat.mir] * [-1, 1, 1]) / 2

    def newborn_head(self, P):
        """What the first days add: a stub of a muzzle as deep as it is long, full cheeks, a low brow. Pure function of position."""
        x, y, z = P.T
        d = np.zeros_like(P)
        f = st(.0740, .1000, z)
        mid = np.interp(z, [.074, .1065], [.0350, .0300])
        d[:, 2] = -np.where(z > .0780, (z - .0780) * .30 * st(.0780, .0920, z), 0)
        d[:, 0] = x * .20 * f
        d[:, 1] = (y - mid) * .20 * f
        cheek = bump(z, .066, .016) * bump(y, .032, .014)
        d[:, 0] += np.sign(x) * .0017 * cheek * st(.006, .016, np.abs(x))
        eye = np.min([np.linalg.norm(P - self.J[self.I[f'eye_{s}']], axis=1) for s in 'lr'], axis=0)
        return d * st(.0050, .0100, eye)[:, None]

    def newborn(self):
        """A smooth sausage: head, neck and back run into each other, the belly is tight with milk."""
        P, N = self.rat.P, self.N
        z = P[:, 2]
        h = self._round(P)
        trunk = st(-.100, -.075, z) * (1 - st(.036, .060, z)) * (1 - self.low)
        side = np.clip(np.abs(N[:, 0]), 0, 1)
        neck = bump(z, .034, .018) * (1 - self.limb) * (1 - self.ear)
        d = N * (neck * (.0042 + .0020 * h))[:, None]
        d += N * (trunk * (.0012 + .0022 * bump(z, .000, .030) * side))[:, None]
        d[:, 1] -= .0040 * bump(z, -.045, .028) * st(.55, 1, h) * (1 - self.tail)       # no hump over the hips
        d += self.bones_out([.02, .12, .16])
        d *= (1 - self.tail)[:, None]
        d += self.newborn_head(P) * (1 - self.ear)[:, None]
        return self.settle(d)

    def fat(self):
        P, N = self.rat.P, self.N
        x, y, z = P.T
        h = self._round(P)
        trunk = st(-.108, -.082, z) * (1 - st(.028, .060, z)) * (1 - self.low)
        side = np.clip(np.abs(N[:, 0]), 0, 1)
        amt = trunk * (.0022 + .0068 * side * bump(h, .36, .34) * (bump(z, -.018, .036) + .55 * bump(z, -.058, .020)))
        d = N * amt[:, None]
        d[:, 1] -= trunk * .0048 * bump(z, -.014, .034) * (1 - st(0, .4, h))             # belly hangs nearly to the ground
        neck = bump(z, .040, .015) * (1 - self.limb) * (1 - self.ear)
        d += N * (neck * (.0036 + .0024 * (1 - h)))[:, None]                             # jowls and neck roll
        cheek = bump(z, .062, .012) * bump(y, .034, .013) * st(.006, .016, np.abs(x)) * (1 - self.ear)
        d[:, 0] += np.sign(x) * .0018 * cheek
        d += self.bones_out([.10, .09, .02])
        r = np.interp(z, [-.28, -.16, -.09], [0, .10, .22]) * self.tail
        d[:, 0] += x * r
        return self.settle(d)

    def thin(self):
        P, N = self.rat.P, self.N
        x, y, z = P.T
        ax = np.abs(x)
        h = self._round(P)
        trunk = st(-.100, -.080, z) * (1 - st(.032, .056, z)) * (1 - self.low)
        side = np.clip(np.abs(N[:, 0]), 0, 1)
        d = -N * (trunk * .0012 * (1 - st(.86, 1, h)))[:, None]
        d -= N * (trunk * .0062 * side * bump(z, -.026, .013) * bump(h, .42, .22))[:, None]      # hollow between ribs and hip
        d[:, 1] += trunk * .0050 * bump(z, -.028, .020) * (1 - st(0, .35, h))                    # tucked-up belly
        saddle = trunk * bump(ax, .0150, .0085) * st(.72, .90, h) * st(-.078, -.050, z)
        d -= N * (.0017 * saddle)[:, None]                                                       # spine stands up between the muscles
        for s in (1, -1):                                                                       # hip bones and shoulder blades catch the light
            d += N * (.0018 * bump(np.linalg.norm(P - [s * .0205, .0745, -.0585], axis=1), 0, .0065))[:, None]
            d += N * (.0011 * bump(np.linalg.norm(P - [s * .0185, .0600, .0200], axis=1), 0, .0060))[:, None]
        neck = bump(z, .036, .014) * (1 - self.limb) * (1 - self.ear)
        d -= N * (neck * .0022 * side)[:, None]
        rib = np.cos((z - .001) / .0052 * 2 * np.pi) * bump(z, -.004, .011) * bump(h, .45, .18) * side
        d += N * (trunk * .00028 * rib)[:, None]
        d += self.bones_out([-.13, -.10, -.02])
        return self.settle(d * (1 - self.ear)[:, None], 2.)

    def belly(self):
        P, N = self.rat.P, self.N
        x, y, z = P.T
        h = self._round(P)
        trunk = st(-.080, -.060, z) * (1 - st(.004, .030, z)) * (1 - self.low)
        side = np.clip(np.abs(N[:, 0]), 0, 1)
        d = np.zeros_like(P)
        pear = bump(z, -.023, .021) + .45 * bump(z, -.045, .014)
        out = trunk * pear * bump(h, .30, .30)
        d[:, 0] += np.sign(x) * .0125 * out * st(.002, .024, np.abs(x)) * (.35 + .65 * side)
        d[:, 1] -= trunk * .0058 * bump(z, -.022, .024) * (1 - st(.05, .5, h))
        return self.settle(d, 14)

    def settle(self, d, mm2=5.):
        """Blur over the skin, keep the soles on the ground and the belly off it, and never cross the midline."""
        d = self.blur(d * (1 - .85 * self.foot * (self.rat.P[:, 1] < .004))[:, None], mm2)
        y = self.rat.P[:, 1] + d[:, 1]
        floor = np.where(self.limb + self.tail > .5, 0, .0045)
        d[:, 1] += np.clip(np.minimum(floor, self.rat.P[:, 1]) - y, 0, None)
        d = (d + d[self.rat.mir] * [-1, 1, 1]) / 2
        d[np.linalg.norm(d, axis=1) < 2e-6] = 0
        return d
