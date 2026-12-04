# Runtime textures from assets-src: WebP at two sizes (hi = PC, lo = Quest), plus the
# needle-card atlas keyed out of the scanned fir twig texture (D-4).
# python3 tools/build_textures.py
import json, os
import numpy as np
from PIL import Image, ImageFilter
H = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.join(H, '..', 'assets-src'); OUT = os.path.join(H, '..', 'assets', 'tex')
SIZES = {'hi': 1024, 'lo': 512}

# ---- Ground layer arrays (terrain material, src/render/materials.js groundArrays) -------------
# Each ground set becomes two RGB images that the runtime stacks into two texture arrays:
#   g_<id>_c : albedo, de-lit (large-scale shading blotches flattened so tiling does not show)
#              and colour-balanced toward a northern-forest palette (target mean sRGB, chroma blend)
#   g_<id>_n : R,G = tangent normal (GL), B = height (displacement, 1..99 percentile stretch)
# Height drives the height-based layer blend and the hex-tiling blend weights.
# python3 tools/build_textures.py --ground
GROUND = {   # id: (target mean sRGB or None = keep, chroma blend 0..1, flatten 0..1)
    'forrest_ground_03': ((84, 70, 54), .5, .65),   # needle / cone litter
    'forest_leaves_02': ((88, 94, 46), .45, .6),    # feather-moss carpet with twigs
    'sparse_grass': ((90, 96, 56), .4, .6),         # verge / clearing grass
    'stony_dirt_path': ((92, 80, 66), .4, .6),      # bare cut-bank soil
    'forest_ground_04': ((112, 98, 80), .3, .6),    # dry soil (mountain)
    'mud_forest': ((52, 45, 37), .4, .6),           # moist ditch mud with leaves
    'brown_mud_rocks_01': ((104, 98, 88), .35, .6), # shoulder: loose stones in soil
    'lichen_rock': ((98, 99, 94), .3, .55),         # cut-bank rock (granite with lichen)
    'rock_boulder_dry': ((118, 116, 110), .3, .55),
    'snow_02': (None, 0, .5), 'snow_03': ((186, 186, 190), .2, .5),
    'grass_ground': ((98, 96, 60), .35, .6), 'leafy_grass': ((80, 94, 46), .35, .6),
    'brown_mud_02': ((78, 66, 52), .35, .6), 'mossy_rock': ((92, 98, 80), .3, .55),
    'red_sand': (None, 0, .6), 'sandy_gravel_02': (None, 0, .6), 'dry_ground_rocks': (None, 0, .6),
    'rock_face': (None, 0, .55), 'rocky_gravel': (None, 0, .6),
}
def srgb2lin(x): return np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)
def lin2srgb(x): x = np.clip(x, 0, 1); return np.where(x <= .0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - .055)
def blur_wrap(x, r):   # gaussian blur of a tileable image (FFT: wraps exactly)
    fy = np.fft.fftfreq(x.shape[0])[:, None]; fx = np.fft.fftfreq(x.shape[1])[None, :]
    return np.real(np.fft.ifft2(np.fft.fft2(x) * np.exp(-2 * (np.pi * r) ** 2 * (fx * fx + fy * fy)))).astype(np.float32)
def ground():
    import subprocess
    meta = {}
    for gid, (tgt, chroma, flat) in GROUND.items():
        p = lambda m: os.path.join(SRC, 'tex', f'{gid}_{m}.jpg')
        if not os.path.exists(p('diff')) or not os.path.exists(p('disp')): print('missing', gid); continue
        S = 1024   # work size (hi output)
        a = srgb2lin(np.asarray(Image.open(p('diff')).convert('RGB').resize((S, S), Image.LANCZOS)).astype(np.float32) / 255)
        L = a @ np.array([.2126, .7152, .0722], np.float32)
        lo = blur_wrap(L, S / 12)                                     # shading / staining at 1/12 tile and up
        a *= ((L.mean() / np.maximum(lo, 1e-4)) ** flat)[..., None]   # flatten it (partly)
        if tgt is not None:
            t = srgb2lin(np.array(tgt, np.float32) / 255); m = a.reshape(-1, 3).mean(0)
            a *= (t @ [.2126, .7152, .0722]) / (m @ [.2126, .7152, .0722])                       # luminance to target
            m = a.reshape(-1, 3).mean(0); a *= ((t / t.sum()) / (m / m.sum())) ** chroma           # chroma toward target
        c = (lin2srgb(a) * 255 + .5).astype(np.uint8)
        nrm = np.asarray(Image.open(p('nor')).convert('RGB').resize((S, S), Image.LANCZOS)).astype(np.float32)
        h = np.asarray(Image.open(p('disp')).convert('L').resize((S, S), Image.LANCZOS)).astype(np.float32)
        lo_, hi_ = np.percentile(h, [1, 99]); h = np.clip((h - lo_) / max(hi_ - lo_, 1), 0, 1) * 255
        n = np.dstack([nrm[..., 0], nrm[..., 1], h]).astype(np.uint8)
        for k, s in SIZES.items():
            os.makedirs(os.path.join(OUT, k), exist_ok=True)
            Image.fromarray(c).resize((s, s), Image.LANCZOS).save(os.path.join(OUT, k, f'g_{gid}_c.webp'), 'WEBP', quality=90, method=6)
            Image.fromarray(n).resize((s, s), Image.LANCZOS).save(os.path.join(OUT, k, f'g_{gid}_n.webp'), 'WEBP', quality=92, method=6)
        try: info = json.loads(subprocess.run(['curl', '-sfL', f'https://api.polyhaven.com/info/{gid}'], capture_output=True).stdout)
        except Exception: info = {}
        dims = info.get('dimensions') or [2000, 2000]
        meta[gid] = {'metres': round(dims[0] / 1000, 3), 'authors': ', '.join(info.get('authors', {}).keys()) or 'Poly Haven', 'mean': [int(x) for x in c.reshape(-1, 3).mean(0)]}
        print('ground', gid, meta[gid])
    json.dump(meta, open(os.path.join(OUT, 'ground.json'), 'w'), indent=1)
import sys
if '--ground' in sys.argv: ground(); raise SystemExit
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
mask = np.clip(np.maximum(e * 1.6, dark) * 5.0 - 0.35, 0, 1)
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
ground()
print('textures written to', OUT)
