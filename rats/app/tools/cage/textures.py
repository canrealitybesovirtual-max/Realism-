"""Prepares the cage's textures as WebP from CC0 scans (see docs/LICENSES.md) and the baked bedding tiles.

usage: python3 -I tools/cage/textures.py <folder with the downloads and bed/>
Looks for white_maple_veneer_*_2k.jpg, polar_fleece_*.jpg (Poly Haven), Ground048/, Paper004/ (ambientCG) and bed/<kind>_{c,nh}.png;
what is not there is left as it was.
"""
import os
import sys
import numpy as np
from PIL import Image

SRC = sys.argv[1]
OUT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'cage'))


def lin(a):
    return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)


def srgb(a):
    return np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 0, None) ** (1 / 2.4) - .055)


def have(p):
    return os.path.exists(os.path.join(SRC, p))


def read(p, size):
    img = Image.open(os.path.join(SRC, p)).convert('RGB').resize((size, size), Image.LANCZOS)
    return np.asarray(img, float) / 255


def save(a, name, q=86):
    path = os.path.join(OUT, name + '.webp')
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(path, quality=q, method=6)
    print(name, os.path.getsize(path) // 1024, 'KB')


def neutral(c, target, contrast, keep):
    """Even out a scan to a chosen mean colour, keeping its grain (contrast) and a share of its own hue shifts (keep)."""
    c = lin(c)
    d = c / c.reshape(-1, 3).mean(0)
    y = d.mean(-1, keepdims=True)
    return srgb(np.array(target) * np.clip(y * (1 - keep) + d * keep, 0, None) ** contrast)


def renorm(n, k=1.0):
    v = n * 2 - 1
    v[..., :2] *= k
    return v / np.linalg.norm(v, axis=-1, keepdims=True) * .5 + .5


def pulp(c):
    """Light passes through soft paper, so its gaps are never really dark: lifts the shadows and evens the tone."""
    c = lin(c)
    y = np.maximum(c.mean(-1, keepdims=True), 1e-4)
    tone = (y / y.mean()) ** .45
    return srgb(tone / tone.mean() * .70 * np.array([1.03, 1.0, .935]) * (c / y) ** .5)


os.makedirs(OUT, exist_ok=True)
if have('white_maple_veneer_diff_2k.jpg'):
    # The whole 1 m sheet shown at 60 cm, turned to the honey tone of oiled birch.
    save(neutral(read('white_maple_veneer_diff_2k.jpg', 1024), (.68, .515, .345), 2.1, .55), 'wood_c', 90)
    save(renorm(read('white_maple_veneer_nor_gl_2k.jpg', 1024), 1.3), 'wood_n', 88)
if have('polar_fleece_Diffuse.jpg'):
    save(neutral(read('polar_fleece_Diffuse.jpg', 1024), (.72, .72, .72), 1.5, 0), 'fleece_c')
    save(renorm(read('polar_fleece_nor_gl.jpg', 1024), 1.9), 'fleece_n', 88)
if have('Paper004'):
    # Kraft paper with the fine ribs of the web, for the wound cardboard tube.
    save(neutral(read('Paper004/Paper004_1K-JPG_Color.jpg', 1024), (.55, .41, .275), 1.0, .5), 'card_c', 84)
    save(renorm(read('Paper004/Paper004_1K-JPG_NormalGL.jpg', 512), .8), 'card_n', 84)
if have('Ground048'):
    save(neutral(read('Ground048/Ground048_1K-JPG_Color.jpg', 512), (.062, .040, .027), 1.0, .8), 'soil_c')
    save(read('Ground048/Ground048_1K-JPG_NormalGL.jpg', 512), 'soil_n', 86)
for kind in ('paper', 'hemp', 'aspen'):
    if not have(f'bed/{kind}_c.png'):
        continue
    c = read(f'bed/{kind}_c.png', 1024)
    nh = read(f'bed/{kind}_nh.png', 1024)
    if kind == 'paper':
        c = pulp(c)
        nh[..., :2] = .5 + (nh[..., :2] - .5) * .5
    h = nh[..., 2]
    lo, hi = np.percentile(h, [1, 99.5])
    nh[..., 2] = np.clip((h - lo) / (hi - lo), 0, 1)
    save(c, kind + '_c', 88)
    save(nh, kind + '_nh', 88)
