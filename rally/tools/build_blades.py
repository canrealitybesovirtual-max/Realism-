# Grass blade atlas from ambientCG photographed blades (CC0): Foliage001 (broad blades), Foliage006
# (blades + bent blades), Foliage002 (seed heads), Foliage007 (thin stems) -> 2 x 2 atlas (colour +
# opacity in alpha, GL normal), plus the bounding rect of every blade (connected components of the
# opacity). Output: assets/veg/tex/{hi,lo}/blades_{c,n}.webp, assets-src/veg/blades.json
# python3 tools/build_blades.py
import json, os, numpy as np
from PIL import Image
R = os.path.join(os.path.dirname(__file__), '..'); A = os.path.join(R, 'assets-src', 'veg', 'acg')
SRC = [('Foliage001', 'blade'), ('Foliage006', 'blade'), ('Foliage002', 'seed'), ('Foliage007', 'thin')]
S = 1024; col = np.zeros((2 * S, 2 * S, 4), np.uint8); nor = np.zeros((2 * S, 2 * S, 4), np.uint8); nor[..., :] = (128, 128, 255, 255)
rects = []
def label(mask):
    h, w = mask.shape; lab = np.zeros((h, w), np.int32); n = 0; out = []
    for y0 in range(h):
        for x0 in range(w):
            if mask[y0, x0] and not lab[y0, x0]:
                n += 1; st = [(y0, x0)]; lab[y0, x0] = n; xs = [x0, x0]; ys = [y0, y0]; c = 0
                while st:
                    y, x = st.pop(); c += 1; xs[0] = min(xs[0], x); xs[1] = max(xs[1], x); ys[0] = min(ys[0], y); ys[1] = max(ys[1], y)
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
                        yy, xx = y + dy, x + dx
                        if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not lab[yy, xx]: lab[yy, xx] = n; st.append((yy, xx))
                out.append((xs[0], ys[0], xs[1], ys[1], c))
    return out
for k, (name, typ) in enumerate(SRC):
    d = os.path.join(A, name); c = np.array(Image.open(os.path.join(d, f'{name}_1K-JPG_Color.jpg')).convert('RGB'))
    o = np.array(Image.open(os.path.join(d, f'{name}_1K-JPG_Opacity.jpg')).convert('L')); nm = np.array(Image.open(os.path.join(d, f'{name}_1K-JPG_NormalGL.jpg')).convert('RGB'))
    # bleed colour into transparent texels (no dark fringes in mips)
    m = o > 100; mean = c[m].mean(0); cb = c.copy(); cb[~m] = mean.astype(np.uint8)
    ox, oy = (k % 2) * S, (k // 2) * S
    col[oy:oy + S, ox:ox + S, :3] = cb; col[oy:oy + S, ox:ox + S, 3] = o; nor[oy:oy + S, ox:ox + S, :3] = nm
    small = o[::4, ::4] > 60
    for (x0, y0, x1, y1, cnt) in label(small):
        if cnt < 25 or (y1 - y0) < 20: continue
        x0, y0, x1, y1 = x0 * 4 - 3, y0 * 4 - 3, x1 * 4 + 6, y1 * 4 + 6
        x0, y0, x1, y1 = max(0, x0), max(0, y0), min(S, x1), min(S, y1)
        # uv: v up, image row 0 at top (flipY texture); atlas rows: k//2 = 0 is the top half
        u0, u1 = (ox + x0) / (2 * S), (ox + x1) / (2 * S); v1, v0 = 1 - (oy + y0) / (2 * S), 1 - (oy + y1) / (2 * S)
        rects.append({ 'type': typ, 'src': name, 'uv': [u0, v0, u1, v1], 'aspect': (x1 - x0) / (y1 - y0), 'horizontal': (x1 - x0) > (y1 - y0) })
for q, px in (('hi', 2048), ('lo', 1024)):
    os.makedirs(os.path.join(R, 'assets', 'veg', 'tex', q), exist_ok=True)
    Image.fromarray(col, 'RGBA').resize((px, px), Image.LANCZOS).save(os.path.join(R, 'assets', 'veg', 'tex', q, 'blades_c.webp'), quality=90, alpha_quality=100)
    Image.fromarray(nor, 'RGBA').convert('RGB').resize((px, px), Image.LANCZOS).save(os.path.join(R, 'assets', 'veg', 'tex', q, 'blades_n.webp'), quality=90)
json.dump(rects, open(os.path.join(R, 'assets-src', 'veg', 'blades.json'), 'w'))
from collections import Counter; print(len(rects), Counter((r['type'], r['horizontal']) for r in rects))
