"""Feet, hands and muzzle of the scan, brought to the shape of a living rat's. The scan stands on rounded rockers: its heels curl up, its ankles are
as thick as the foot is high, and hand and lower arm lie on the ground as one flipper. A 300 g rat has a flat sole of 40 mm from heel to claws with
the ankle right over the heel, and an 18 mm hand below a wrist that is held clear of the ground. Seen from above its head is a wedge: beyond the eyes
it narrows all the way to the nose, where the scan has a box.
Shaped on the left side of the welded surface and mirrored."""
import numpy as np
from scipy.sparse import diags
from scipy.sparse.linalg import splu
import mesh


def st(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


SOLE = .0005


def hind(P, leg):
    """Sole on the ground up to a real heel, a slim ankle over it, the outer toes a little closer."""
    x, y, z = P.T
    d = np.zeros_like(P)
    # Heel: the bottom line of the scan, let down to the ground and rounded off over the last few millimetres.
    was = np.interp(z, [-.0690, -.0680, -.0656, -.0635, -.0620, -.0590, -.0560, -.0530, -.0500, -.0440], [.0190, .0170, .0105, .0078, .0065, .0036, .0021, .0011, .0004, .0004])
    now = np.interp(z, [-.0690, -.0680, -.0656, -.0635, -.0620, -.0590, -.0440], [.0130, .0100, .0038, .0014, .0007, .0004, .0004])
    d[:, 1] = (now - was) * (1 - st(.006, .024, y))
    # Ankle and lower shin: drawn in from the front toward the tendon, and from both sides.
    slim = st(.0050, .0125, y) * (1 - st(.0165, .0290, y)) * st(-.0400, -.0475, z)
    d[:, 2] += slim * (np.minimum(-.0655 + (z + .0655) * .62, z) - z)
    mid = np.interp(y, [.006, .030], [.0226, .0265])
    d[:, 0] += slim * (x - mid) * -.24
    # First and fifth toe: from a hand's splay to a foot's.
    side = st(.0062, .0078, np.abs(x - .0232)) * st(-.0385, -.0290, z) * (y < .012)
    d[:, 0] += side * np.where(x > .0232, -.0019, .0016)
    d[:, 2] += side * .0006
    return d * leg[:, None]


def fore(P, arm):
    """The wrist off the ground, the lower arm straight down to it, the hand an eighth smaller."""
    x, y, z = P.T
    d = np.zeros_like(P)
    # Underside of the lower arm and heel of the hand.
    was = np.interp(z, [.002, .005, .008, .011, .014, .017, .020, .023, .026, .029, .041], [.0218, .0168, .0142, .0108, .0079, .0058, .0039, .0023, .0013, .0006, .0005])
    now = np.interp(z, [.002, .005, .008, .011, .014, .017, .020, .023, .026, .029, .032, .035, .038, .041, .044],
                    [.0218, .0172, .0151, .0127, .0108, .0093, .0080, .0069, .0060, .0052, .0045, .0036, .0024, .0011, .0005])
    d[:, 1] = (now - was) * (1 - st(.007, .021, y))
    # Hand: smaller about the wrist, standing on the same ground.
    k = st(.0360, .0420, z) * (y < .012)
    d[:, 0] += k * (x - .0163) * -.10
    d[:, 2] += k * (z - .0370) * -.13
    d[:, 1] += k * (y - SOLE) * -.10
    # The fore end of the lower arm is no thicker than its bones ask.
    thin = st(.0200, .0330, z) * (1 - st(.0400, .0440, z)) * (1 - st(.012, .022, y))
    d[:, 0] += thin * (x - .0168) * -.10
    return d * arm[:, None]


def muzzle(P):
    d = np.zeros_like(P)
    d[:, 0] = P[:, 0] * -.15 * st(.0800, .0920, P[:, 2]) * (1 - st(.0985, .1075, P[:, 2]))
    return d


def near(P, pts, full, none):
    """1 within `full` metres of a line of points, 0 beyond `none`: the belly beside a leg stays what it is."""
    pts = [np.array(p) for p in pts]
    far = np.min([np.linalg.norm(P - a - np.clip((P - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)[:, None] * (b - a), axis=1) for a, b in zip(pts, pts[1:])], axis=0)
    return 1 - st(full, none, far)


def living(rat):
    """Moves the surface in place."""
    P, left = rat.P, rat.P[:, 0] > 0
    claw = rat.has(mesh.CLAWS)
    leg = rat.has(mesh.HINDLEG['l'] + mesh.FOOT['l']) | (claw & left & (P[:, 2] < 0))
    arm = rat.has(mesh.FORELEG['l'] + mesh.HAND['l']) | (claw & left & (P[:, 2] > 0))
    d = hind(P, leg * near(P, [(.0265, .0300, -.0480), (.0226, .0080, -.0590), (.0232, .0030, -.0380), (.0232, .0020, -.0260)], .0095, .0150)) \
        + fore(P, arm * near(P, [(.0230, .0205, .0130), (.0168, .0050, .0370), (.0150, .0030, .0580)], .0085, .0135))
    L, A = rat.cotan()
    d = splu((diags(A) + L * .8).tocsc()).solve(A[:, None] * d)
    rat.P += d + d[rat.mir] * [-1, 1, 1] + muzzle(P)
    rat.pos = rat.P[rat.inv]
