# Runtime textures from assets-src: WebP at two sizes (hi = PC, lo = Quest), plus the
# needle-card atlas keyed out of the scanned fir twig texture (D-4).
# python3 tools/build_textures.py
import json, os
import numpy as np
from PIL import Image, ImageFilter
H = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.join(H, '..', 'assets-src'); OUT = os.path.join(H, '..', 'assets', 'tex')
SIZES = {'hi': 1024, 'lo': 512}
def save(im, name, alpha=False):
    for k, s in SIZES.items():
        os.makedirs(os.path.join(OUT, k), exist_ok=True)
        im.resize((s, s), Image.LANCZOS).save(os.path.join(OUT, k, name + '.webp'), 'WEBP', quality=88 if not alpha else 92, method=6)
man = json.load(open(os.path.join(H, 'assets.json')))
for tid in man['textures']:
    for m in ('diff', 'nor', 'arm'):
        p = os.path.join(SRC, 'tex', f'{tid}_{m}.jpg')
        if os.path.exists(p): save(Image.open(p).convert('RGB'), f'{tid}_{m}')
B = os.path.join(SRC, 'models', 'fir_tree_01', 'textures')
for m, s in (('diff', 'diff'), ('nor_gl', 'nor'), ('arm', 'arm')):
    save(Image.open(os.path.join(B, f'fir_tree_01_bark_{m}_1k.jpg')).convert('RGB'), f'bark_{s}')
# Needle cards: needles are the high-frequency, darker detail on a smeared background.
tw = Image.open(os.path.join(B, 'fir_tree_01_twig_diff_1k.jpg')).convert('RGB')
a = np.asarray(tw).astype(np.float32) / 255; L = a.mean(2)
g = lambda x, r: np.asarray(Image.fromarray(np.clip(x * 255, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255
bl = g(L, 6); e = g(np.clip(np.abs(L - bl) * 6, 0, 1), 1.2); dark = np.clip((bl - L) * 9, 0, 1)
mask = np.clip(np.maximum(e * 1.6, dark) * 2.6 - 0.45, 0, 1)
boxes = [(300, 400, 660, 790), (650, 450, 990, 850), (660, 30, 960, 390), (180, 40, 440, 320)]
atlas = np.zeros((1024, 1024, 4), np.float32)
for i, (x0, y0, x1, y1) in enumerate(boxes):
    c = a[y0:y1, x0:x1]; m = mask[y0:y1, x0:x1].copy()
    h, w = m.shape; yy, xx = np.mgrid[0:h, 0:w]
    m *= np.clip(1.6 - 1.9 * np.hypot((xx - w / 2) / (w / 2), (yy - h / 2) / (h / 2)), 0, 1)   # drop the box corners
    col = Image.fromarray((c * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS)
    mm = Image.fromarray((m * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS)
    cx, cy = (i % 2) * 512, (i // 2) * 512
    atlas[cy:cy + 512, cx:cx + 512, :3] = np.asarray(col) / 255 * 0.92
    atlas[cy:cy + 512, cx:cx + 512, 3] = np.asarray(mm) / 255
# Bleed colour into transparent texels so mips do not halo.
rgb = atlas[..., :3] * atlas[..., 3:]; wsum = atlas[..., 3:].copy()
for r in (2, 6, 16):
    br = np.dstack([g(rgb[..., k], r) for k in range(3)]); bw = g(wsum[..., 0], r)[..., None]
    fill = br / np.maximum(bw, 1e-3); atlas[..., :3] = np.where(atlas[..., 3:] > 0.05, atlas[..., :3], fill)
save(Image.fromarray((np.clip(atlas, 0, 1) * 255).astype(np.uint8), 'RGBA'), 'needles', alpha=True)
print('textures written to', OUT)
