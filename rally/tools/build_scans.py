# Uploaded photogrammetry patches (SPLEEN VISION, CC-BY 4.0) -> tileable road texture sets.
# tools/bake/bake.html renders each scan top-down (colour + 24-bit height); this script crops the
# fully covered area, removes the large-scale tilt of the patch, makes it seamless (offset
# cross-fade on both axes), derives a normal map from the real height (metres) and a roughness
# map from height + colour, and writes WebP hi / lo like the other sets.
#   python3 tools/build_scans.py [gravel mud country]      SCANS=<dir with the baked scans>
# The gravel scan's mesh is far coarser than its photo: triangles wider than a chipping, all split along the same
# diagonal, so lit with it the pebbles ran together in slanting smears. stones() finds the stones in the photo instead
# and gives each one a body of its own; the mesh only says how high and how tilted each lies.
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi
H = os.path.dirname(os.path.abspath(__file__)); S = os.environ.get('SCANS') or os.path.join(H, '..', 'assets-src', 'scans'); OUT = os.path.join(H, '..', 'assets', 'tex')
def load(name):
    c = np.asarray(Image.open(f'{S}/{name}_col.png').convert('RGB')).astype(np.float32) / 255
    h8 = np.asarray(Image.open(f'{S}/{name}_hgt.png').convert('RGB')).astype(np.float64)
    meta = json.load(open(f'{S}/{name}_meta.json'))
    hh = (h8[..., 0] * 65536 + h8[..., 1] * 256 + h8[..., 2]) / 16777215 * (meta['yr'][1] - meta['yr'][0])
    valid = ~((c[..., 0] > .95) & (c[..., 2] > .95) & (c[..., 1] < .05)) & (h8.sum(2) > 0)
    return c, hh, valid, meta
def crop(c, h, v, frac):
    # largest fully covered rectangle of aspect frac (integral image, grid of centres)
    bad = np.pad((~v).astype(np.int64).cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    cnt = lambda y0, x0, y1, x1: bad[y1, x1] - bad[y0, x1] - bad[y1, x0] + bad[y0, x0]
    H_, W_ = v.shape; best = None
    for r in range(min(H_, W_) // 2, 16, -8):
        hy, hx = int(r * frac[1]), int(r * frac[0])
        for cy in range(hy, H_ - hy, 16):
            for cx in range(hx, W_ - hx, 16):
                if cnt(cy - hy, cx - hx, cy + hy, cx + hx) == 0: best = (cy, cx, hy, hx); break
            if best: break
        if best: break
    if not best: raise SystemExit('no covered area')
    cy, cx, hy, hx = best; return c[cy - hy:cy + hy, cx - hx:cx + hx], h[cy - hy:cy + hy, cx - hx:cx + hx]
def detilt(h):
    yy, xx = np.mgrid[0:h.shape[0], 0:h.shape[1]]; A = np.c_[xx.ravel(), yy.ravel(), np.ones(h.size)]
    k = np.linalg.lstsq(A, h.ravel(), rcond=None)[0]; return h - (A @ k).reshape(h.shape)
def seamless(a, axis, band):
    # cross-fade the image with itself shifted by half, weighted toward the shifted copy near the seams
    n = a.shape[axis]; s = np.roll(a, n // 2, axis=axis)
    t = np.abs(np.arange(n) - (n - 1) / 2) / ((n - 1) / 2)      # 0 centre .. 1 edges
    w = np.clip((t - (1 - band)) / band, 0, 1); w = w * w * (3 - 2 * w)
    shape = [1] * a.ndim; shape[axis] = n; w = w.reshape(shape)
    return a * (1 - w) + s * w
def save(img, name, size):
    for k, s in {'hi': size, 'lo': size // 2}.items():
        os.makedirs(f'{OUT}/{k}', exist_ok=True); Image.fromarray(img).resize((s, s), Image.LANCZOS).save(f'{OUT}/{k}/{name}.webp', 'WEBP', quality=90, method=6)
def up(a, n):
    P = 16; z = n / a.shape[0]; b = np.pad(a, [(P, P)] * 2 + [(0, 0)] * (a.ndim - 2), mode='wrap')   # tileable: resized with its neighbours
    f = lambda x: np.asarray(Image.fromarray(x.astype(np.float32)).resize((round(b.shape[1] * z), round(b.shape[0] * z)), Image.BICUBIC))
    o = np.dstack([f(b[..., k]) for k in range(a.shape[2])]) if a.ndim == 3 else f(b); q = round(P * z); return o[q:q + n, q:q + n]
def stones(c, h, metres, N=1024):
    # colour and mesh height (m) of a tile -> colour, height rebuilt stone by stone (m), the same as 0..1; all N x N
    c = np.clip(up(c, N), 0, 1); h0 = up(h, N); mpp = metres / N; P = 96   # all below runs on a wrapped border, cut off again
    pad = lambda a: np.pad(a, P, mode='wrap'); g = ndi.gaussian_filter
    L = pad(c.mean(2)); hs = pad(h0); L = L / g(L, 40) * L.mean(); sm = g(L, 1.3)
    # the gaps between stones are thin dark lines: what a closing fills up, and whatever is dark altogether
    gap = (ndi.grey_closing(sm, 15) - sm > 0.1) | (sm < 0.6 * g(L, 14))
    d = g(ndi.distance_transform_edt(~gap), 2.0) + 0.6 * g(L, 2.5)
    # every pixel climbs to the nearest summit of the distance to a gap: one summit, one stone
    H_, W_ = d.shape; at = np.arange(d.size).reshape(d.shape); to = at.copy(); top = d.copy()
    for y in (-1, 0, 1):
        for x in (-1, 0, 1): v = np.roll(d, (y, x), (0, 1)); k = v > top; top[k] = v[k]; to[k] = np.roll(at, (y, x), (0, 1))[k]
    to = to.ravel()
    for _ in range(12): to = to[to]
    lab = np.unique(to, return_inverse=True)[1].reshape(d.shape); ids = np.arange(lab.max() + 1)
    lab = np.where(gap, -1, lab); lab = ndi.median_filter(lab, 5)
    # each stone: how far a pixel lies inside it, its size, its seat (the scan's height there) and the way it leans
    rim = (ndi.minimum_filter(lab, 3) != lab) | (lab < 0); e = ndi.distance_transform_edt(~rim); lb = np.maximum(lab, 0)
    per = lambda a: np.bincount(lab[lab >= 0], a[lab >= 0], len(ids)) / np.maximum(np.bincount(lab[lab >= 0], minlength=len(ids)), 1)
    r = np.zeros(len(ids)); np.maximum.at(r, lab[lab >= 0], e[lab >= 0]); r = np.maximum(r, 1)
    yy, xx = np.mgrid[0:H_, 0:W_]; cy, cx = per(yy), per(xx); low = g(hs, 9); seat = per(hs - low); gy, gx = np.gradient(g(hs, 2.5), mpp)
    ty, tx = (np.clip(per(t), -0.5, 0.5) * 0.8 for t in (gy, gx))
    R = r[lb]; t = np.clip(e / (0.55 * R + 1), 0, 1); body = np.sqrt(1 - (1 - t) ** 2)                # steep sides, a broad back
    size = np.clip((R - 1.2) / 3, 0, 1) * (lab >= 0)                                                 # specks stay part of the fines
    z = low + size * body * (0.8 * R * mpp + np.clip(seat[lb], -0.001, 0.008) + ((yy - cy[lb]) * ty[lb] + (xx - cx[lb]) * tx[lb]) * mpp)
    z = g(z, 0.9) + (g(L, 0.8) - g(L, 3)) * 0.0007 * np.clip(e / 4, 0, 1)                             # a broken face's own grain
    z = z[P:-P, P:-P]; print('stones', len(ids), 'radius mm', np.percentile(r * mpp * 1000, [25, 50, 75, 95, 99]).round(1))
    # 0..1: the mesh's own spread of heights, so a fill level in the road shader still buries the same share of the ground
    hn = np.empty(z.size); hn[np.argsort(z, axis=None)] = np.sort((h0 - h.min()) / (np.ptp(h) + 1e-9), axis=None)
    return c, z, hn.reshape(z.shape)
meta_out = json.load(open(f'{OUT}/scans.json')) if os.path.exists(f'{OUT}/scans.json') else {}
want = sys.argv[1:] or ['gravel', 'mud', 'country']
for name, frac in (('gravel', (1, 1)), ('mud', (0.6, 1)), ('country', (1, 0.16))):
    if name not in want: continue
    c, h, v, meta = load(name)
    c, h = crop(c, h, v, frac)
    mpp = meta['size'][0] / Image.open(f'{S}/{name}_col.png').size[0]           # metres per pixel
    h = detilt(h)
    for ax in (0, 1): c = seamless(c, ax, 0.35); h = seamless(h, ax, 0.35)
    metres = [c.shape[1] * mpp, c.shape[0] * mpp]
    relief = float(np.ptp(h) * 1000); hn = (h - h.min()) / (np.ptp(h) + 1e-9)
    if name == 'gravel': c, h, hn = stones(c, h, metres[0]); mpp = metres[0] / c.shape[0]
    # height -> normal (GL convention), real slopes
    gy, gx = np.gradient(h, mpp); n = np.dstack([-gx, gy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    lum = c.mean(2); rough = np.clip(0.95 - 0.25 * hn + 0.1 * (lum - lum.mean()), 0.45, 1)   # tops of stones polished a bit
    ao = np.clip(0.55 + 0.45 * (hn - np.asarray(Image.fromarray((hn * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(12))) / 255 + 0.5), 0, 1)
    arm = np.dstack([ao, rough, hn])   # B = height (0..1 over reliefMm) for road parallax; metalness unused
    q = lambda x: (np.clip(x, 0, 1) * 255).astype(np.uint8)
    save(q(c), f'scan_{name}_diff', 1024); save(q(n * 0.5 + 0.5), f'scan_{name}_nor', 1024); save(q(arm), f'scan_{name}_arm', 1024)
    meta_out[name] = {'metres': metres, 'reliefMm': relief}
    print(name, 'tile', [round(m, 2) for m in metres], 'm, relief', round(relief), 'mm')
json.dump(meta_out, open(f'{OUT}/scans.json', 'w'), indent=1)
