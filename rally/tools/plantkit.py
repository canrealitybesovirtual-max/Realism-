# Plants as 3D point clouds, photographed from the side: the shared part of the card tools (build_brush.py). A plant is built
# at true size (m) from scanned leaves on grown twigs or from a scanned plant's mesh, shaded by how much sky and light reach
# each place inside it, snowed on from above where wanted, and drawn into a card with a depth buffer.
import json, os, numpy as np
from PIL import Image
from scipy import ndimage as nd

lin = lambda x: np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)
enc = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055)
LUM = np.array([.3, .59, .11])
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

def sprites(path, minpx=60):
    """every separate plant part of an ambientCG leaf atlas as linear RGBA, long axis up, tight box, widest part low (stalk down)"""
    d = os.path.join(path, os.path.basename(path) + '_1K-JPG'); c = np.asarray(Image.open(d + '_Color.jpg').convert('RGB')) / 255.; o = np.asarray(Image.open(d + '_Opacity.jpg').convert('L')) / 255.
    lab, n = nd.label(o > .3); out = []
    for sy, sx in nd.find_objects(lab):
        if max(sy.stop - sy.start, sx.stop - sx.start) < minpx: continue
        s = np.dstack([lin(c[sy, sx]), o[sy, sx]])
        out.append(np.rot90(s).copy() if s.shape[1] > s.shape[0] else s)
    return out

def tone_leaf(sp, tone, keep=.25):
    """a scanned leaf toned to a wanted mean colour, its own light and dark kept"""
    L = sp[..., :3] @ LUM; a = sp[..., 3]; m = (L * a).sum() / a.sum(); own = sp[..., :3] / max(m, 1e-3) * (np.asarray(tone) @ LUM)
    return np.dstack([(L / m)[..., None] * np.asarray(tone) * (1 - keep) + own * keep, a])

def flat_leaf(tone, h=24, w=10, point=1.4):
    """a plain leaflet: pointed ellipse with a lighter midrib"""
    y, x = np.mgrid[0:h, 0:w]; t = (y + .5) / h; r = np.abs((x + .5) / w - .5) * 2; a = (r < np.sin(np.pi * t ** (1 / point)) ** .8).astype(float)
    return np.dstack([np.asarray(tone) * (1.1 - .25 * r)[..., None], a])

def arc(r, base, az, el, L, droop, n=12, wob=.12):
    """a shoot from base: heading az, elevation el (radians), bending down by droop over its length, a little crooked"""
    e = el - droop * np.linspace(0, 1, n) + r.normal(0, wob, n).cumsum() * .5; a = az + r.normal(0, wob, n).cumsum() * .7
    d = np.stack([np.cos(e) * np.cos(a), np.sin(e), np.cos(e) * np.sin(a)], 1) * (L / n); return np.vstack([base, base + d.cumsum(0)])
def at(p, t): x = t * (len(p) - 1); i = min(len(p) - 2, int(x)); return p[i] + (p[i + 1] - p[i]) * (x - i), unit(p[i + 1] - p[i])
def ats(p, t): x = t * (len(p) - 1); i = np.minimum(len(p) - 2, x.astype(int)); return p[i] + (p[i + 1] - p[i]) * (x - i)[:, None], unit(p[i + 1] - p[i])   # many at once

class Plant:
    """points: position (x right, y up, z to the eye), albedo, normal (either side); group: what is shaded as one (a leaf)"""
    def __init__(s, seed): s.r = np.random.default_rng(seed); s.P, s.C, s.N, s.G, s.A = [], [], [], [], []; s.ng = 0; s.leafP, s.leafA = [], []
    def u(s, a, b, n=None): return s.r.uniform(a, b, n)
    def _add(s, P, C, N, G): s.P.append(P.astype('f4')); s.C.append(C.astype('f4')); s.N.append(N.astype('f4')); s.G.append(G.astype('i4') + s.ng)
    def leaves(s, at, along, face, length, width, sprite, px, gain=None, curl=.25):
        """n leaves at `at`, growing along `along`, facing `face`; length / width in m; px: m per drawn pixel; curl: droop of the tip"""
        n = len(at); along = unit(along); side = unit(np.cross(along, face)); nor = np.cross(side, along); length = np.broadcast_to(length, n); width = np.broadcast_to(width, n); gain = np.ones(n) if gain is None else gain
        m, k = max(3, int(length.max() / px * 1.5)), max(3, int(width.max() / px * 1.5)); v, u = np.meshgrid((np.arange(m) + .5) / m, (np.arange(k) + .5) / k - .5, indexing='ij'); H, W = sprite.shape[:2]
        tx = sprite[np.minimum(H - 1, ((1 - v) * H).astype(int)), np.minimum(W - 1, ((u + .5) * W).astype(int))]; ok = tx[..., 3] > .5; v, u, tx = v[ok], u[ok], tx[ok]
        c = curl * s.u(.4, 1.6, n)[:, None]
        P = at[:, None] + along[:, None] * (v * length[:, None])[..., None] + side[:, None] * (u * width[:, None])[..., None] + nor[:, None] * ((np.abs(u) * .5 * width[:, None]) - c * v ** 2 * length[:, None] * .5)[..., None]
        Nn = nor[:, None] + along[:, None] * (c * v)[..., None]; gid = np.repeat(np.arange(n), len(v))
        s._add(P.reshape(-1, 3), (tx[None, :, :3] * gain[:, None, None]).reshape(-1, 3), unit(Nn).reshape(-1, 3), gid); s.leafP.append(at + along * length[:, None] * .5); s.leafA.append(length * width * .6); s.ng += n
    def stems(s, lines, px, col):
        """tubes: each (points k x 3, radius at the start, radius at the end)"""
        for p, r0, r1 in lines:
            d = np.linalg.norm(np.diff(p, axis=0), axis=1); L = np.r_[0, np.cumsum(d)]; m = max(2, int(L[-1] / px * 1.6)); t = np.linspace(0, L[-1], m); q = np.stack([np.interp(t, L, p[:, i]) for i in range(3)], 1); r = r0 + (r1 - r0) * t / max(L[-1], 1e-6)
            k = max(1, int(2 * max(r0, r1) / px * 1.6)); o = (np.arange(k) + .5) / k * 2 - 1; ax = unit(np.gradient(q, axis=0) if m > 1 else q); sd = unit(np.cross(ax, [0, 0, 1.])); f = np.sqrt(1 - o ** 2)
            P = q[:, None] + sd[:, None] * (o[None] * r[:, None])[..., None] + np.array([0, 0, 1.]) * (f[None] * r[:, None])[..., None]; N = sd[:, None] * o[None, :, None] + np.array([0, 0, 1.]) * f[None, :, None]
            s._add(P.reshape(-1, 3), np.broadcast_to(np.asarray(col) * s.u(.8, 1.2), (m * k, 3)), N.reshape(-1, 3), np.repeat(np.arange(m) // 12, k)); g = m // 12 + 1; s.leafP.append(q[np.minimum(m - 1, np.arange(g) * 12)]); s.leafA.append(np.full(g, 24 * px * r.mean())); s.ng += g
    def needles(s, at, along, length, px, col, gain, w=1):
        n = len(at); m = max(3, int(np.max(length) / px * 1.5)); t = np.linspace(0, 1, m); P = at[:, None] + unit(along)[:, None] * (t * np.broadcast_to(length, n)[:, None])[..., None]
        if w > 1: P = np.concatenate([P, P + np.array([px, 0, 0])], 1); m *= 2
        s._add(P.reshape(-1, 3), (np.asarray(col) * gain[:, None, None] * np.ones((1, m, 1))).reshape(-1, 3), np.broadcast_to([0, .6, .8], (n * m, 3)), np.repeat(np.arange(n) // 24, m)); g = (n - 1) // 24 + 1
        s.leafP.append(at[::24]); s.leafA.append(np.full(g, 24 * np.mean(length) * .0016)); s.ng += g
    def mesh(s, gltf, node, scale, px, grade, turn=0.):
        """a scanned plant (glTF of Poly Haven), stood at the origin; grade(colour, material name) -> albedo"""
        g = json.load(open(gltf)); d = os.path.dirname(gltf); B = np.fromfile(os.path.join(d, g['buffers'][0]['uri']), 'u1'); T = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}; D = {5126: 'f4', 5125: 'u4', 5123: 'u2'}
        def acc(i): a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; k = T[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); dt = np.dtype(D[a['componentType']]); return np.frombuffer(B, dt, a['count'] * k, o).reshape(-1, k)
        for pr in g['meshes'][g['nodes'][node]['mesh']]['primitives']:
            M = g['materials'][pr['material']]; img = g['images'][g['textures'][M['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]['uri']; tex = lin(np.asarray(Image.open(os.path.join(d, img)).convert('RGB')) / 255.); H, W = tex.shape[:2]
            P = acc(pr['attributes']['POSITION']) * scale; c, z = np.cos(turn), np.sin(turn); P = np.stack([P[:, 0] * c + P[:, 2] * z, P[:, 1], P[:, 2] * c - P[:, 0] * z], 1); UV = acc(pr['attributes']['TEXCOORD_0']); I = acc(pr['indices']).reshape(-1, 3); a, b, e = P[I[:, 0]], P[I[:, 1]], P[I[:, 2]]
            nn = np.cross(b - a, e - a); ar = np.linalg.norm(nn, axis=1) / 2; k = np.maximum(1, np.ceil(ar / px ** 2 * 2.2)).astype(int); t = np.repeat(np.arange(len(I)), k); u, v = s.r.random(len(t)), s.r.random(len(t)); f = u + v > 1; u[f], v[f] = 1 - u[f], 1 - v[f]; w = np.stack([1 - u - v, u, v], 1)[..., None]
            uv = (UV[I[t]] * w).sum(1) % 1; col = tex[np.minimum(H - 1, (uv[:, 1] * H).astype(int)), np.minimum(W - 1, (uv[:, 0] * W).astype(int))]
            ok = col.max(1) > .012; t, w, col = t[ok], w[ok], col[ok]   # the picture's empty black between the needles
            s._add((np.stack([a[t], b[t], e[t]], 1) * w).sum(1), grade(col, M['name']), unit(nn)[t], t // 16); ng = len(I) // 16 + 1; s.leafP.append(a[::16]); s.leafA.append(np.add.reduceat(ar, np.arange(0, len(I), 16))[:len(a[::16])] * .5); s.ng += ng if ng == len(a[::16]) else len(a[::16])

    def shade(s, k=1.6, cell=.05, lo=.22, whole=False):
        """light that reaches a place inside the plant from the upper sky, 1 outside; leaves lying flat take more of it than upright ones; whole: worked out once per leaf (many times faster)"""
        LP, LA = np.concatenate(s.leafP), np.concatenate(s.leafA); o = LP.min(0) - .3; n = np.ceil((LP.max(0) + .3 - o) / cell).astype(int); V = np.zeros(n); np.add.at(V, tuple(((LP - o) / cell).astype(int).T), LA / cell ** 3); V = nd.gaussian_filter(V, .7); P = LP if whole else np.concatenate(s.P); T = np.zeros(len(P))
        dirs = [(0, 1, 0), (.7, .7, 0), (-.7, .7, 0), (0, .7, .7), (0, .7, -.7), (0, .25, .97), (.6, .5, .6), (-.6, .5, .6)]
        for d in dirs:
            tau = np.zeros(len(P))
            for q in range(1, 13): tau += nd.map_coordinates(V, ((P + np.array(d) * cell * (q - .2) - o) / cell - .5).T, order=1, mode='constant')
            T += np.exp(-k * .5 * tau * cell)
        T /= len(dirs); T = T[np.concatenate(s.G)] if whole else T; N = np.concatenate(s.N); s.light = (lo + (1 - lo) * T ** .9) * (.72 + .36 * np.abs(N[:, 1])); return s.light
    def snow(s, load=1., vox=.0125, sv=1.1, sh=2.2, iso=.16, drift=.1, cover=.12):
        """snow that fell straight down on the plant: each boug holds some of what reaches it; smoothed into pads; a drift round the foot"""
        P = np.concatenate(s.P); o = np.array([P[:, 0].min() - .12, -.06, P[:, 2].min() - .12]); n = np.ceil((np.array([P[:, 0].max() + .12, P[:, 1].max() + .16, P[:, 2].max() + .12]) - o) / vox).astype(int); O = np.zeros(n, 'f4'); np.add.at(O, tuple(((P - o) / vox).astype(int).clip(0, n - 1).T), 1); O = np.minimum(1, nd.uniform_filter(O, (3, 1, 3)) * 1.2 * (vox / .0125) ** -2)
        fl = np.ones((n[0], n[2]), 'f4'); S = np.zeros(n, 'f4')
        for y in range(n[1] - 2, 0, -1): h = np.minimum(1, O[:, y] * cover * 6) * fl; S[:, y + 1] += h * load; S[:, min(n[1] - 1, y + 2)] += h * load * .8; fl = np.clip(fl - h * .75, 0, 1); fl = nd.uniform_filter(fl, 3)
        F = nd.gaussian_filter(S, (sh, sv, sh)); x, z = [(np.arange(n[i]) + .5) * vox + o[i] for i in (0, 2)]; X, Z = np.meshgrid(x, z, indexing='ij'); R = np.hypot(X, Z * .9) / max(.2, np.percentile(np.abs(P[:, 0]), 92)); W = nd.gaussian_filter(s.r.standard_normal((n[0], n[2])), 9); W /= W.std()
        g = drift * np.clip(1.15 - R ** 2 * .75, 0, 1) ** 1.5 * (1 + .22 * W); yy = (np.arange(n[1]) + .5) * vox + o[1]; F = np.maximum(F, iso * np.clip(1 + (g[:, None] - yy[None, :, None]) / (2 * vox), 0, 3) * (g[:, None] > .012)); s.F = (F, o, vox, iso)
    def draw(s, size, x0, x1, y1, view_y0=0.):
        """the card: linear premultiplied-free RGBA of size x size, the plant's box x0..x1, 0..y1"""
        P, C = np.concatenate(s.P), np.concatenate(s.C) * s.light[:, None]; sx, sy = size / (x1 - x0), size / (y1 - view_y0); X, Y = ((P[:, 0] - x0) * sx).astype(int), size - 1 - ((P[:, 1] - view_y0) * sy).astype(int); k = (X >= 0) & (X < size) & (Y >= 0) & (Y < size); X, Y, z, C = X[k], Y[k], P[k, 2], C[k]
        q = np.argsort(z, kind='stable'); im = np.zeros((size, size, 4)); zb = np.full((size, size), -1e9); im[Y[q], X[q], :3] = C[q]; im[Y[q], X[q], 3] = 1; zb[Y[q], X[q]] = z[q]
        if hasattr(s, 'F'):
            F, o, vox, iso = s.F; n = F.shape; yi, xi = np.mgrid[0:size, 0:size]; gx = ((xi + .5) / sx + x0 - o[0]) / vox - .5; gy = ((size - .5 - yi) / sy + view_y0 - o[1]) / vox - .5; zs = np.full((size, size), -1e9); hit = np.zeros((size, size), bool); prev = np.zeros((size, size))
            for zi in range(n[2] - 1, -1, -1):   # from the front: the first place where the snow is dense enough
                f = nd.map_coordinates(F[:, :, zi], (gx, gy), order=1, mode='constant'); new = ~hit & (f > iso); zs[new] = (zi + (f[new] - iso) / np.maximum(f[new] - prev[new], 1e-6)) * vox + o[2]; hit |= new; prev = f
            G = [nd.gaussian_filter(F, 1.0, order=od) for od in ((1, 0, 0), (0, 1, 0), (0, 0, 1))]; at = (gx[hit], gy[hit], (zs[hit] - o[2]) / vox); N = unit(-np.stack([nd.map_coordinates(g, at, order=1) for g in G], 1))
            up = np.clip(.5 + .5 * N[:, 1], 0, 1); near = np.clip(.75 + .25 * N[:, 2], 0, 1); deep = np.zeros((size, size, 4)); deep[hit, :3] = np.array([.50, .57, .68]) * .8 + (np.array([.84, .86, .885]) - np.array([.50, .57, .68]) * .8) * (up ** 1.4 * near)[:, None]; deep[hit, 3] = 1; im = np.where((zs > zb)[..., None], deep, im); s.snowmask = zs > zb
        return im
