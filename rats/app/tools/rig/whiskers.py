"""Vibrissae: five rows of long tapering hairs on each whisker pad, plus the sparse ones over the eye and on the cheek.
Row and column layout, lengths and curvature follow the rat's mystacial array (rows A to E, longest at the back)."""
import numpy as np
import surface

# row: (height on the pad, columns, upward angle in degrees at the root)
ROWS = [(.0372, 4, 34), (.0345, 5, 20), (.0317, 6, 6), (.0289, 7, -8), (.0262, 6, -24)]
LENGTH = np.array([.050, .043, .034, .025, .018, .0125, .0085])
ABOVE_EYE = [((.0104, .0528, .0812), .026, (.75, .62, -.12)), ((.0092, .0540, .0795), .019, (.62, .78, -.22)), ((.0111, .0520, .0790), .013, (.85, .50, -.30))]
CHEEK = [((.0165, .0330, .0665), .020, (.88, -.12, -.46))]


def strand(root, d, bend, L, r0, seg, sides):
    """Tapered tube along a slow circular bend. Returns positions, normals, strand data (0 at the root to 1 at the tip, radius / 0.1 mm)."""
    d = d / np.linalg.norm(d)
    bend = bend - d * (bend @ d); bend /= np.linalg.norm(bend)
    t = np.linspace(0, 1, seg + 1) ** .85
    k = .60                                                       # radians turned by the tip; the curl gathers toward the end
    ang = k * t ** 1.7
    step = np.diff(t, prepend=0) * L
    dirs = np.cos(ang)[:, None] * d + np.sin(ang)[:, None] * bend
    line = root + np.cumsum(step[:, None] * (dirs + np.vstack([dirs[:1], dirs[:-1]])) / 2, axis=0)
    side = np.cross(d, bend)
    r = np.maximum(r0 * (1 - t) ** .8, 4e-6)
    P, N, C, T = [], [], [], []
    for i in range(seg + 1):
        up = np.cross(side, dirs[i])
        for a in (np.arange(sides) / sides * 2 * np.pi if sides > 2 else (0, np.pi)):
            n = np.cos(a) * side + np.sin(a) * up
            P.append(line[i] + n * r[i]); N.append(n); C.append((t[i], r[i] / 1e-4))
    w = sides if sides > 2 else 1
    for i in range(seg):
        for j in range(w):
            a, b = i * sides + j, i * sides + (j + 1) % sides
            T += [(a, b, a + sides), (b, b + sides, a + sides)]
    return np.array(P), np.array(N), np.array(C), np.array(T)


def build(rat, names, detail, rng):
    """Left side and its mirror. Returns P, N, strand data, T, W and the skin point each hair grows from (triangle, barycentrics)."""
    seg, sides, few = {2: (9, 3, 1), 1: (5, 3, 2), 0: (3, 2, 3)}[detail]
    I = {k: i for i, k in enumerate(names)}
    hairs = []
    for r, (y, cols, lift) in enumerate(ROWS):
        for c in range(cols):
            z = .0868 + c * .0021 + (r % 2) * .0008 - abs(r - 2) * .0004
            yy = y - c * .00085 - (z - .0868) * (.30 if r < 2 else .12)
            yy += rng.normal(0, .00015); z += rng.normal(0, .0002)
            t, b, x = surface.ray_x(rat.P, rat.T, yy, z)
            while x < .0045:                                      # below the lip here: move up onto the pad
                yy += .0004
                t, b, x = surface.ray_x(rat.P, rat.T, yy, z)
            L = LENGTH[c] * rng.uniform(.88, 1.08) * (1 - .10 * abs(r - 2))
            back = np.radians(np.interp(c, [0, 6], [24, -18]) + rng.normal(0, 4))  # a fan as wide as the body: rear hairs swept a little back, front ones forward
            up = np.radians(lift * np.interp(c, [0, 6], [1, .7]) + rng.normal(0, 3))
            d = np.array([np.cos(back) * np.cos(up), np.sin(up), -np.sin(back) * np.cos(up)])
            bend = np.array([-.2, -.8 + .15 * r, -.6])
            hairs.append((c, L, 'whisk', (t, b), d, bend))
    for group, bone in ((ABOVE_EYE, 'head'), (CHEEK, 'head')):
        for p, L, d in group:
            t, b, _ = surface.closest(rat.P, rat.T, np.array([p]))
            hairs.append((0 if L > .015 else 1, L, bone, (int(t[0]), b[0]), np.array(d), np.array([-.2, -.6, -.7])))
    if few > 1:                                                   # distant rats keep only the longest hairs
        hairs = [h for i, h in enumerate(sorted(hairs, key=lambda h: -h[1])) if h[1] > (.017 if few == 2 else .024) and (few == 2 or i % 2 == 0)]
    P, N, C, T, W, root = [], [], [], [], [], []
    for c, L, bone, (t, b), d, bend in hairs:
        skin = b @ rat.P[rat.T[t]]
        r0 = np.interp(L, [.008, .050], [.028e-3, .088e-3]) * (1 if detail else 1.6)
        p, n, col, tri = strand(skin - d / np.linalg.norm(d) * .0012, d, bend, L, r0, max(3, round(seg * np.interp(L, [.01, .045], [.55, 1]))), sides)
        for s, side in ((1, 'l'), (-1, 'r')):
            base = sum(map(len, P))
            P.append(p * [s, 1, 1]); N.append(n * [s, 1, 1]); C.append(col); T.append((tri if s > 0 else tri[:, ::-1]) + base)
            w = np.zeros((len(p), len(names))); w[:, I[f'whisk_{side}' if bone == 'whisk' else bone]] = 1
            W.append(w); root += [skin * [s, 1, 1]] * len(p)
    return tuple(map(np.concatenate, (P, N, C, T, W))) + (np.array(root),)
