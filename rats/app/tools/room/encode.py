"""Step 3b: denoise the raw bakes and write what the game loads: lm2k/, lm1k/ (RGBM on square roots, webp), light.json, probes.bin.
   python3 tools/room/encode.py <work dir> [layer,layer..] [--again]     --again: from the denoised pictures of the last run
   needs numpy, scipy, pillow, pyoidn"""
import functools, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pyoidn
import probes
from relief import Relief

work = sys.argv[1]
OUT = os.path.join(HERE, '..', '..', 'public', 'assets', 'room')
SUN = ['sun_130', 'sun_140', 'sun_155', 'sun_170', 'sun_182', 'sun_192']
LAYERS = ['day', 'pendant', 'ceiling', 'vanity'] + SUN
# The hanging lamps and the floor lamp beside the cage share a switch and a layer: radiance of each one's glass or shade in that layer.
TOGETHER = {'pendant': {'pendant': 70.0, 'floor': 1.0}}
args = [a for a in sys.argv[2:] if a[0] != '-']; again = '--again' in sys.argv
only = args[0].split(',') if args else LAYERS
room = np.load(f'{work}/room.npz')
from groups import GROUPS


def aux(size):
    r = []
    for a in (0, 1):
        n, c = np.load(f'{work}/raw_normal{a}.npy').astype(np.float32), np.load(f'{work}/raw_albedo{a}.npy').astype(np.float32)
        k = n.shape[0] // size
        if k > 1: n, c = (x.reshape(size, k, size, k, 3).mean((1, 3)) for x in (n, c))
        r.append((np.ascontiguousarray(n * 2 - 1, np.float32), np.ascontiguousarray(c, np.float32)))
    return r


def covered(a, size):
    """Which texels carry surface (from the UV triangles), slightly grown."""
    from PIL import ImageDraw
    im = Image.new('L', (size, size)); d = ImageDraw.Draw(im)
    for g, s in GROUPS.items():
        if s['atlas'] != a: continue
        uv, t = room[f'baked/{g}/uv1'] * size, room[f'baked/{g}/t']
        for q in uv[t]: d.polygon([tuple(p) for p in q], fill=255, outline=255)
    # Slivers narrower than a texel were never sampled by the baker: they count as empty and take their neighbour's light.
    n = np.load(f'{work}/raw_normal{a}.npy').sum(2) > .05
    k = n.shape[0] // size
    if k > 1: n = n.reshape(size, k, size, k).any((1, 3))
    m = (np.asarray(im) > 0) & n
    print('atlas', a, size, 'covered %.3f' % m.mean(), 'never sampled', int(((np.asarray(im) > 0) & ~n).sum()))
    return m


def denoise(img, n, c):
    """OIDN with the surface normal and albedo as guides: they keep neighbouring charts apart."""
    return pyoidn.denoise(img, c, n, hdr=True, clean_aux=True)


def fill(img, mask):
    """Empty texels take the nearest surface texel, so filtering at chart edges never reaches black."""
    i = nd.distance_transform_edt(~mask, return_distances=False, return_indices=True)
    return img[i[0], i[1]]


def soft_fill(img, mask):
    """For the denoiser: empty texels take a smooth average of their surroundings, never streaks of single noisy texels."""
    out, left, w = img.copy(), ~mask, mask.astype(np.float32)
    for s in (2.5, 8, 32, 128):
        b = nd.gaussian_filter(w, s, truncate=3)
        ok = left & (b > 0.02)
        for c in range(3): out[..., c][ok] = nd.gaussian_filter(img[..., c] * w, s, truncate=3)[ok] / b[ok]
        left &= ~ok
    out[left] = 0
    return out


def encode(img, mask, path, quality=94):
    """quality None = lossless and without grain (the game irons out the steps): for the walls, where blocks of compression would show."""
    # Beyond the reach of filtering an empty texel only has to compress well.
    far = nd.distance_transform_edt(~mask) > 10
    img = np.where(far[..., None], soft_fill(img, mask), img)
    top = float(np.percentile(img.max(2), 99.995)) or 1e-6
    e = np.clip(img / top, 0, 1)
    peak = nd.maximum_filter(e.max(2), 9)
    peak = np.maximum(nd.gaussian_filter(peak, 5), e.max(2))
    m = np.ceil(np.clip(np.sqrt(peak), 3 / 255, 1) * 17) / 17                    # coarse steps: alpha is stored without loss, colour absorbs them
    rgb = np.sqrt(np.clip(e / (m * m)[..., None], 0, 1))
    rng = np.random.default_rng(7)
    q = np.uint8(np.clip(rgb * 255 + .5 + (rng.random(rgb.shape[:2])[..., None] - .5) * (.9 if quality else 0), 0, 255))
    how = dict(quality=quality, method=4) if quality else dict(lossless=True, quality=80, method=6)
    Image.fromarray(np.dstack([q, np.uint8(m * 255 + .5)]), 'RGBA').save(path, alpha_quality=100, exact=True, **how)
    return top


def pale(img, keep):
    """Bounce light on the white walls loses part of its colour: the bake sees the bare red-brown cage table and boards, but a cage full of
    pale bedding stands there, and white paint that turns pink behind it reads as a fault."""
    y = (img @ np.array([.2126, .7152, .0722], np.float32))[..., None]
    return y + (img - y) * keep


def raw_of(l, tail):
    return sum(np.load(f'{work}/raw_{k}{tail}.npy').astype(np.float32) * w for k, w in TOGETHER.get(l, {l: 1.0}).items())


masks = {s: [covered(a, s) for a in (0, 1)] for s in (2048, 1024)}
relief = functools.cache(lambda size: Relief(room, size))
guides = {} if again else {s: aux(s) for s in (2048, 1024)}
os.makedirs(f'{OUT}/lm2k', exist_ok=True); os.makedirs(f'{OUT}/lm1k', exist_ok=True)
lj = f'{OUT}/light.json'
meta = json.load(open(lj)) if os.path.exists(lj) else dict(scale={}, mean={})
area = {}
for a in (0, 1):
    S = []
    for g, s in GROUPS.items():
        if s['atlas'] == a:
            v, t = room[f'baked/{g}/v'], room[f'baked/{g}/t']
            S.append((np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1).sum() / 2))
    area[a] = sum(S)
for l in LAYERS:
    if l not in only or not os.path.exists(f'{work}/raw_{l}1.npy'): continue
    means, scales = [], []
    for a in (0, 1):
        if again:
            x = np.load(f'{work}/clean_{l}{a}.npy').astype(np.float32); size = x.shape[0]; mask = masks[size][a]
        else:
            raw = raw_of(l, a) * np.pi      # radiosity / albedo -> irradiance
            size = raw.shape[0]
            n, c = guides[size][a]; mask = masks[size][a]
            x = denoise(np.ascontiguousarray(soft_fill(raw, mask)), np.ascontiguousarray(fill(n, mask)), np.ascontiguousarray(fill(c, mask)))
            x = np.clip(fill(x, mask), 0, None)
            np.save(f'{work}/clean_{l}{a}.npy', x.astype(np.float16))
        if a == 0: x = pale(relief(size)(x), .7 if l.startswith('sun_') else .45)
        means.append(float((x @ np.array([.2126, .7152, .0722]))[mask].mean()))
        if size == 2048:
            w = mask.astype(np.float32); y = x * w[..., None]
            half = y.reshape(1024, 2, 1024, 2, 3).sum((1, 3)) / np.maximum(w.reshape(1024, 2, 1024, 2).sum((1, 3)), 1e-6)[..., None]
            half = fill(half, w.reshape(1024, 2, 1024, 2).sum((1, 3)) > 0)
            s = encode(x, mask, f'{OUT}/lm2k/{l}_{a}.webp'); np.save(f'{work}/half.npy', half)
            top = encode(half, masks[1024][a], f'{OUT}/lm1k/{l}_{a}.webp', None if a == 0 else 92)
            scales.append((s, top))
        else:
            s = encode(x, mask, f'{OUT}/lm1k/{l}_{a}.webp', 88); scales.append((s, s))
    meta['scale'][l] = [s[0] for s in scales]; meta.setdefault('scale1k', {})[l] = [s[1] for s in scales]
    meta['mean'][l] = (means[0] * area[0] + means[1] * area[1]) / (area[0] + area[1])
    print(l, 'mean', meta['mean'][l], 'peak', meta['scale'][l], [os.path.getsize(f'{OUT}/{d}/{l}_{a}.webp') // 1024 for d in ('lm2k', 'lm1k') if os.path.exists(f'{OUT}/{d}/{l}_0.webp') for a in (0, 1)])

# ── probe grid: points buried in furniture copy their nearest free neighbours
p = probes.positions()
rm = json.load(open(f'{OUT}/map.json'))
inside = np.zeros(len(p), bool)
SOLID = {'headboard', 'nightstand', 'stool', 'tv shelf', 'desk drawers', 'tv'}
for b in rm['boxes']:
    lo, hi = np.array(b['min']), np.array(b['max'])
    if b['name'] == 'bed': lo = np.array([lo[0], .15, lo[2]])
    elif b['name'] == 'desk': lo = np.array([lo[0], .58, lo[2]])
    elif b['name'] not in SOLID: continue
    inside |= ((p > lo) & (p < hi)).all(1)
from floorlamp import J as lamp                                                 # a reading taken inside the shade would light the cage like a furnace
inside |= (np.hypot(p[:, 0] - lamp['at'][0], p[:, 2] - lamp['at'][2]) < .21) & (np.abs(p[:, 1] - 1.36) < .17)
inside |= (p[:, 0] < -2.92) & (p[:, 2] < .62)                                   # behind the wall beside the alcove
inside |= (p[:, 2] > 1.53) & (p[:, 0] > -1.4)
nx, ny, nz = probes.N


def calm(c):
    """A reading far above everything round it is a stray lamp ray: take the neighbours' mean. The higher bands are eased so that
    a fold facing away from a lamp fades to dark instead of ringing below zero in one colour before the others."""
    g = c.reshape(nz, ny, nx, 9, 3)
    e = np.pad(g, [(1, 1)] * 3 + [(0, 0)] * 2, mode='edge')
    m = slice(1, -1)
    near = np.stack([e[2:, m, m], e[:-2, m, m], e[m, 2:, m], e[m, :-2, m], e[m, m, 2:], e[m, m, :-2]])
    l0 = near[..., 0, 1]; other = np.where(np.isclose(l0, g[..., 0, 1]), -1, l0)
    stray = g[..., 0, 1] > 1.3 * other.max(0)
    g = np.where(stray[..., None, None], near.mean(0), g)
    g = g * np.array([1, .93, .93, .93, .72, .72, .72, .72, .72])[:, None]
    return g.reshape(-1, 9, 3)


idx = nd.distance_transform_edt(inside.reshape(nz, ny, nx), sampling=(1, 1.6, 1), return_distances=False, return_indices=True)
take = (idx[0] * ny + idx[1]) * nx + idx[2]
sh = []
for l in LAYERS:
    f = f'{work}/raw_{l}_probes.npy'
    sh.append(calm(probes.solve(raw_of(l, '_probes'))[take.ravel()]) if os.path.exists(f) else np.zeros((probes.COUNT, 9, 3)))
np.concatenate([s.reshape(-1) for s in sh]).astype(np.float16).tofile(f'{OUT}/probes.bin')
meta['emit'] = TOGETHER['pendant']
meta['probes'] = dict(min=probes.MIN.tolist(), max=probes.MAX.tolist(), n=probes.N.tolist())
json.dump(meta, open(lj, 'w'))
print('probes', os.path.getsize(f'{OUT}/probes.bin') // 1024, 'KB')
