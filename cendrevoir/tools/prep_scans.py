"""Prepare CC0 photo scans (Poly Haven, ambientCG) for Cendrevoir: crop to seamless tiles, recolour to the town's
palette, resize with wrap-around, write small JPEGs and a JS block of data URLs.

Usage: python3 prep_scans.py <src dir> <out.js>, then replace the SCANS block in index.html with out.js.
<src dir> holds <id>_diff.jpg and <id>_nor_gl.jpg for every Poly Haven id used below (1k JPGs from
https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/<id>/<id>_diff_1k.jpg and .._nor_gl_1k.jpg) and
marble/Marble021_1K-JPG_Color.jpg (https://ambientcg.com/get?file=Marble021_1K-JPG.zip)."""
import numpy as np, base64, io, sys, json
from PIL import Image, ImageFilter

SRC = sys.argv[1]; OUT = sys.argv[2]

def load(p): return np.asarray(Image.open(p).convert('RGB')).astype(np.float32)

def wrap_resize(a, size):
    """resize a tileable image so its edges still meet: pad with wrapped copies, resize, crop the middle."""
    h, w = a.shape[:2]
    big = np.tile(a, (3, 3, 1))
    im = Image.fromarray(np.clip(big, 0, 255).astype(np.uint8))
    im = im.resize((size * 3, size * 3), Image.LANCZOS)
    return np.asarray(im).astype(np.float32)[size:2 * size, size:2 * size]

def course_crop(a, top_skip):
    """crop whole courses (shadow lines of a slate / tile roof) so the vertical repeat falls on a course line."""
    L = a.mean(axis=(1, 2))
    # course period by autocorrelation of the row profile
    x = L[top_skip:] - L[top_skip:].mean()
    ac = np.correlate(x, x, 'full')[len(x) - 1:]
    p = int(np.argmax(ac[15:120]) + 15)
    # darkest row (shadow line) near the top and its matching line an even number of courses down
    y0 = top_skip + int(np.argmin(L[top_skip:top_skip + p]))
    n = (len(L) - y0) // p
    n -= n % 2
    y1 = y0 + n * p
    # refine y1 onto the nearest shadow line
    lo, hi = max(y1 - 6, y0 + 1), min(y1 + 6, len(L))
    y1 = lo + int(np.argmin(L[lo:hi]))
    return a[y0:y1], p, y0, y1

def recolour(a, target, desat=0.0, contrast=1.0):
    m = a.reshape(-1, 3).mean(0)
    if desat:
        lum = (a * [0.299, 0.587, 0.114]).sum(2, keepdims=True)
        a = a * (1 - desat) + lum * desat
        m = a.reshape(-1, 3).mean(0)
    a = m + (a - m) * contrast
    return np.clip(a * (np.array(target) / m), 0, 255)

def mono(a, target, contrast=1.0, keep=0.0):
    """luminance of the scan coloured with one target colour (keep = share of the scan's own hue kept)."""
    lum = (a * [0.299, 0.587, 0.114]).sum(2, keepdims=True)
    lm = lum.mean()
    v = 1 + (lum / lm - 1) * contrast
    out = np.array(target) * v
    if keep: out = out * (1 - keep) + recolour(a, target) * keep
    return np.clip(out, 0, 255)

def blur(a, r):
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(r))).astype(np.float32)

def two_tone(a, dark, light):
    """checkerboard: squares classed by their blurred brightness, the scan's own grain kept on top."""
    lum = (a * [0.299, 0.587, 0.114]).sum(2, keepdims=True)
    b = (blur(np.repeat(lum, 3, 2), 9)[..., :1])
    lo, hi = np.percentile(b, 20), np.percentile(b, 80)
    t = np.clip((b - lo) / (hi - lo), 0, 1)
    t = t * t * (3 - 2 * t)
    detail = np.clip(lum / np.maximum(b, 1), 0.6, 1.5)
    base = np.array(dark) * (1 - t) + np.array(light) * t
    return np.clip(base * (1 + (detail - 1) * 0.8), 0, 255)

def rot90(a): return np.ascontiguousarray(np.rot90(a, -1))

def rot_normal(n):
    """rotate a GL normal map 90° clockwise with its image: tangent (x) and bitangent (y) swap."""
    n = rot90(n)
    r, g, b = n[..., 0], n[..., 1], n[..., 2]
    return np.stack([g, 255 - r, b], -1)

def soften_normal(n, k):
    v = n / 127.5 - 1
    v[..., :2] *= k
    v /= np.linalg.norm(v, axis=2, keepdims=True)
    return (v + 1) * 127.5

def jpg(a, q):
    b = io.BytesIO()
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(b, 'JPEG', quality=q, optimize=True, progressive=True)
    return b.getvalue()

out = {}; sizes = {}; meta = {}
def emit(key, a, q=80):
    d = jpg(a, q); out[key] = 'data:image/jpeg;base64,' + base64.b64encode(d).decode(); sizes[key] = len(d)

def P(id, k): return load(f'{SRC}/{id}_{k}.jpg')

# --- roofs: whole courses, ridge row dropped (roof_slates_03 has a ridge on top) ---
def roof(key, id, target, top, size=512, contrast=1.0, desat=0.0, nk=1.0):
    d = P(id, 'diff'); n = P(id, 'nor_gl')
    dc, p, y0, y1 = course_crop(d, top)
    nc = n[y0:y1]
    meta[key] = {'src': id, 'courses': (y1 - y0) / p, 'rows': [y0, y1]}
    dc = recolour(dc, target, desat, contrast)
    emit(key, wrap_resize(dc, size), 80)
    emit(key + 'N', soften_normal(wrap_resize(nc, size), nk), 78)

roof('slate', 'roof_slates_03', (58, 61, 66), 70, desat=0.35, contrast=0.9)
roof('clay', 'roof_tiles', (100, 62, 49), 0, desat=0.3, contrast=0.85)
roof('stoneSlate', 'roof_slates_02', (84, 78, 68), 0, desat=0.2, contrast=0.9)

def flat(key, id, fn, size=512, q=80, nsize=512, nk=1.0, normal=True, rot=False):
    d = fn(P(id, 'diff'))
    if rot: d = rot90(d)
    emit(key, wrap_resize(d, size), q)
    if normal:
        n = P(id, 'nor_gl')
        if rot: n = rot_normal(n)
        emit(key + 'N', soften_normal(wrap_resize(n, nsize), nk), 76)

flat('plaster', 'painted_plaster_wall', lambda a: recolour(a, (236, 233, 226), desat=0.85, contrast=1.15), nk=0.8)
flat('grass', 'leafy_grass', lambda a: recolour(a, (58, 64, 48), desat=0.25, contrast=0.9), nsize=256)
flat('leaves', 'forest_leaves_03', lambda a: mono(a, (40, 54, 36), contrast=1.0, keep=0.15), size=256, nsize=256)
flat('setts', 'cobblestone_pavement', lambda a: recolour(a, (96, 93, 88), desat=0.7, contrast=0.75), size=1024, q=78, nk=0.8)
flat('asphalt', 'clean_asphalt', lambda a: recolour(a, (74, 77, 80), desat=0.6, contrast=0.8), normal=False)
flat('flags', 'rectangular_paving', lambda a: recolour(a, (112, 111, 107), desat=0.85, contrast=0.8), nk=0.7)
flat('checker', 'checkered_pavement_tiles', lambda a: two_tone(a, (150, 108, 82), (226, 214, 192)), normal=False)
flat('oak', 'oak_wood_planks', lambda a: recolour(a, (96, 66, 42), desat=0.1, contrast=1.0), rot=True, normal=False)
flat('boards', 'white_planks_clean', lambda a: recolour(a, (228, 220, 202), desat=0.6, contrast=1.1), nk=0.8)

# masonry: dressed ashlar (sandstone_blocks_08), jointless dressed stone (sandstone_blocks_04), coursed rubble (white_sandstone_bricks_03)
flat('ashlar', 'sandstone_blocks_08', lambda a: recolour(a, (160, 156, 149), desat=0.75, contrast=1.25), size=1024, q=78, nk=0.8)
flat('dressed', 'sandstone_blocks_04', lambda a: recolour(a, (139, 133, 122), desat=0.75, contrast=1.0), nk=0.5)
flat('rubble', 'white_sandstone_bricks_03', lambda a: recolour(a, (146, 134, 112), desat=0.45, contrast=1.0), size=1024, q=78)

# marble from ambientCG Marble021 (no joints: counter and table tops are single slabs)
md = load(f'{SRC}/marble/Marble021_1K-JPG_Color.jpg')
emit('marble', wrap_resize(recolour(md, (238, 232, 220), desat=0.2, contrast=1.1), 512), 82)

with open(OUT, 'w') as f:
    f.write('// Photo-scanned CC0 textures, recoloured to the town and embedded so the page stays one file. Poly Haven:\n')
    f.write('// roof_slates_03, roof_tiles, roof_slates_02, painted_plaster_wall, leafy_grass, forest_leaves_03, cobblestone_pavement,\n')
    f.write('// clean_asphalt, rectangular_paving, checkered_pavement_tiles, oak_wood_planks, white_planks_clean, sandstone_blocks_08,\n')
    f.write('// sandstone_blocks_04, white_sandstone_bricks_03; ambientCG: Marble021. Keys ending in N are their normal maps.\n')
    f.write('const SCANS = {\n')
    for k, v in out.items(): f.write(f"    {k}: '{v}',\n")
    f.write('};\n')
tot = sum(sizes.values())
print(json.dumps(sizes, indent=0)); print('total KB', tot // 1024, 'base64 KB', tot * 4 // 3 // 1024)
print(json.dumps(meta))
