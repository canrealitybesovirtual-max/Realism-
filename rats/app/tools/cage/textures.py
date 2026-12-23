"""Prepares the cage's textures as WebP from CC0 scans (see docs/LICENSES.md) and the baked bedding tiles.

usage: python3 -I tools/cage/textures.py <folder with the downloads and bed/>
Expects oak_veneer_02_*.jpg, polar_fleece_*.jpg (Poly Haven), Ground048/, Cardboard004/ (ambientCG) and bed/<kind>_{c,nh}.png.
"""
import os, sys
import numpy as np
from PIL import Image

SRC = sys.argv[1]; OUT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'cage')); os.makedirs(OUT, exist_ok=True)
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 0, None) ** (1 / 2.4) - .055)
read = lambda p, size: np.asarray(Image.open(os.path.join(SRC, p)).convert('RGB').resize((size, size), Image.LANCZOS), float) / 255
def save(a, name, q=86): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(OUT, name + '.webp'), quality=q, method=6); print(name, os.path.getsize(os.path.join(OUT, name + '.webp')) // 1024, 'KB')
def neutral(c, target, contrast, keep):
    """Even out a scan to a chosen mean colour, keeping its grain (contrast) and a share of its own hue shifts (keep)."""
    c = lin(c); m = c.reshape(-1, 3).mean(0); y = (c / m).mean(-1, keepdims=True); d = c / m
    return srgb(np.array(target) * np.clip((y * (1 - keep) + d * keep), 0, None) ** contrast)
def renorm(n, k=1.0):
    v = n * 2 - 1; v[..., :2] *= k; v /= np.linalg.norm(v, axis=-1, keepdims=True); return v * .5 + .5

save(neutral(read('oak_veneer_02_Diffuse.jpg', 1024), (.66, .525, .385), 1.5, .5), 'wood_c'); save(renorm(read('oak_veneer_02_nor_gl.jpg', 1024), 1.6), 'wood_n', 88)
save(neutral(read('polar_fleece_Diffuse.jpg', 1024), (.72, .72, .72), 1.5, 0), 'fleece_c'); save(renorm(read('polar_fleece_nor_gl.jpg', 1024), 1.9), 'fleece_n', 88)
save(neutral(read('Cardboard004/Cardboard004_1K-JPG_Color.jpg', 512), (.50, .375, .25), .8, .3), 'card_c'); save(read('Cardboard004/Cardboard004_1K-JPG_NormalGL.jpg', 512), 'card_n', 86)
save(neutral(read('Ground048/Ground048_1K-JPG_Color.jpg', 512), (.062, .040, .027), 1.0, .8), 'soil_c'); save(read('Ground048/Ground048_1K-JPG_NormalGL.jpg', 512), 'soil_n', 86)
for k in ('paper', 'hemp', 'aspen'):
    if not os.path.exists(os.path.join(SRC, 'bed', k + '_c.png')): print('no', k); continue
    c = read(f'bed/{k}_c.png', 1024)
    if k == 'paper':  # light passes through soft pulp, so its gaps are never really dark
        c = lin(c); y = np.maximum(c.mean(-1, keepdims=True), 1e-4); m = y.mean(); c = srgb(c / y * m * (y / m) ** .5 * 1.12 * np.array([1.02, 1.0, .955]))
    save(c, k + '_c', 88)
    nh = read(f'bed/{k}_nh.png', 1024)
    if k == 'paper': nh[..., :2] = .5 + (nh[..., :2] - .5) * .62
    h = nh[..., 2]; lo, hi = np.percentile(h, [1, 99.5]); nh[..., 2] = np.clip((h - lo) / (hi - lo), 0, 1); save(nh, k + '_nh', 88)
