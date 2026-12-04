# Uploaded photogrammetry patches (SPLEEN VISION, CC-BY 4.0) -> tileable road texture sets.
# tools/bake/bake.html renders each scan top-down (colour + 24-bit height); this script crops the
# fully covered area, removes the large-scale tilt of the patch, makes it seamless (offset
# cross-fade on both axes), derives a normal map from the real height (metres) and a roughness
# map from height + colour, and writes WebP hi / lo like the other sets.
import json, os
import numpy as np
from PIL import Image, ImageFilter
H = os.path.dirname(os.path.abspath(__file__)); S = os.path.join(H, '..', 'assets-src', 'scans'); OUT = os.path.join(H, '..', 'assets', 'tex')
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
meta_out = {}
for name, frac in (('gravel', (1, 1)), ('mud', (0.6, 1)), ('country', (1, 0.16))):
    c, h, v, meta = load(name)
    c, h = crop(c, h, v, frac)
    mpp = meta['size'][0] / Image.open(f'{S}/{name}_col.png').size[0]           # metres per pixel
    h = detilt(h)
    for ax in (0, 1): c = seamless(c, ax, 0.35); h = seamless(h, ax, 0.35)
    # height -> normal (GL convention), real slopes
    gy, gx = np.gradient(h, mpp); n = np.dstack([-gx, gy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    hn = (h - h.min()) / (np.ptp(h) + 1e-9)
    lum = c.mean(2); rough = np.clip(0.95 - 0.25 * hn + 0.1 * (lum - lum.mean()), 0.45, 1)   # tops of stones polished a bit
    ao = np.clip(0.55 + 0.45 * (hn - np.asarray(Image.fromarray((hn * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(12))) / 255 + 0.5), 0, 1)
    arm = np.dstack([ao, rough, hn])   # B = height (0..1 over reliefMm) for road parallax; metalness unused
    q = lambda x: (np.clip(x, 0, 1) * 255).astype(np.uint8)
    save(q(c), f'scan_{name}_diff', 1024); save(q(n * 0.5 + 0.5), f'scan_{name}_nor', 1024); save(q(arm), f'scan_{name}_arm', 1024)
    metres = [c.shape[1] * mpp, c.shape[0] * mpp]
    meta_out[name] = {'metres': metres, 'reliefMm': float(np.ptp(h) * 1000)}
    print(name, 'tile', [round(m, 2) for m in metres], 'm, relief', round(np.ptp(h) * 1000), 'mm')
json.dump(meta_out, open(f'{OUT}/scans.json', 'w'), indent=1)
