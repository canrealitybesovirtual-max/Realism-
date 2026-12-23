"""Joint positions, measured on this mesh (metres, adult scale, +Z nose, +Y up, +X left). See docs in rig.json."""
import numpy as np

MID = {                                                       # name: (parent, position)
    'root':   (None,     (0, 0, 0)),
    'pelvis': ('root',   (0, .0600, -.0600)),
    'spine1': ('pelvis', (0, .0655, -.0440)),
    'spine2': ('spine1', (0, .0665, -.0255)),
    'spine3': ('spine2', (0, .0635, -.0070)),
    'spine4': ('spine3', (0, .0585, .0110)),
    'neck':   ('spine4', (0, .0535, .0300)),
    'head':   ('neck',   (0, .0505, .0465)),
    'jaw':    ('head',   (0, .0390, .0610)),
    'nose':   ('head',   (0, .0325, .0970)),
}
SIDE = {                                                      # left side; mirrored for _r
    'ear':     ('head',    (.0148, .0625, .0500)),
    'eye':     ('head',    None),                             # filled from the eyeball fit
    'whisk':   ('head',    (.0072, .0290, .0915)),
    'scapula': ('spine4',  (.0120, .0610, .0200)),
    'humerus': ('scapula', (.0190, .0365, .0325)),
    'radius':  ('humerus', (.0238, .0205, .0130)),
    'hand':    ('radius',  (.0176, .0060, .0310)),
    'fingers': ('hand',    (.0157, .0030, .0468)),
    'femur':   ('pelvis',  (.0125, .0500, -.0600)),
    'tibia':   ('femur',   (.0305, .0310, -.0400)),
    'foot':    ('tibia',   (.0224, .0072, -.0560)),
    'toes':    ('foot',    (.0235, .0033, -.0385)),
}


def tail_curve(P, n=12):
    """Centre line of the tail from cross-sections, then n joints evenly spaced along it."""
    mid = P[np.abs(P[:, 0]) < 1e-6]
    zs = np.linspace(-.0890, -.2775, 60)
    c = []
    for z in zs:
        band = mid[np.abs(mid[:, 2] - z) < .0045]
        lo, hi = band[band[:, 1] < np.median(band[:, 1])], band[band[:, 1] >= np.median(band[:, 1])]
        f = lambda b: np.interp(z, *b[np.argsort(b[:, 2])][:, [2, 1]].T)
        c.append((0, (f(lo) + f(hi)) / 2, z))
    c = np.array(c)
    c[:, 1] = np.convolve(np.pad(c[:, 1], 3, 'reflect', reflect_type='odd'), np.ones(7) / 7, 'valid')
    c = np.vstack([[0, .0405, -.0790], c, [0, .0008, -.2792]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))])
    at = np.linspace(0, s[-1], n + 1)
    return np.stack([np.interp(at, s, c[:, k]) for k in range(3)], 1)


def eye_sphere(rat):
    """Centre (left) and radius of the source eyeball, least squares."""
    e = rat.eyeball['l']
    s = np.linalg.lstsq(np.c_[2 * e, np.ones(len(e))], (e ** 2).sum(1), rcond=None)[0]
    return s[:3], float(np.sqrt(s[3] + s[:3] @ s[:3]))


def build(rat, eye):
    """Returns ordered names, parents (index, -1 for root), positions, and the tail tip."""
    names, par, at = [], [], []

    def add(name, parent, p):
        names.append(name); par.append(names.index(parent) if parent else -1); at.append(np.array(p, float))

    for k, (p, x) in MID.items():
        add(k, p, x)
    for s, sign in (('l', 1), ('r', -1)):
        for k, (p, x) in SIDE.items():
            x = eye if x is None else np.array(x)
            add(f'{k}_{s}', f'{p}_{s}' if p in SIDE else p, x * [sign, 1, 1])
    t = tail_curve(rat.P)
    for i in range(12):
        add(f'tail{i + 1}', 'pelvis' if i == 0 else f'tail{i}', t[i])
    return names, par, np.array(at), t[12]
