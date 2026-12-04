# CQC 3.90: ambientCG CC0 scans for attachment bodies -> cqc/textures/scan/{anod,poly,rubber}_{diff,nor,arm}.jpg (512 px)
# Metal046A (worn dark metal: anodised / cerakote bodies, cans), Plastic012A (pebbled polymer: grips, stocks, furniture),
# Rubber004 (fine rubber: pads, caps, covers). Colour made neutral grey at sRGB mean 220 (the materials tint it, x 1/0.716
# in linear), roughness re-centred on each finish's real value, AO from the displacement's cavities, GL normals as shot.
# usage: python3 tools/prep_att_scans.py <folder with the unzipped 1K-JPG sets>
import sys, os, numpy as np
from PIL import Image
src, out = sys.argv[1], os.path.join(os.path.dirname(__file__), '..', 'cqc', 'textures', 'scan')
S = 512
def ld(p, mode='RGB'): return np.asarray(Image.open(p).convert(mode).resize((S, S), Image.LANCZOS), dtype=np.float32) / 255
def save(a, p): Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)).save(p, quality=92)
def s2l(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def l2s(c): return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 0), 1 / 2.4) - 0.055)
for key, name, rough, rc, aok in [('anod', 'Metal046A', 0.42, 0.8, 0.5), ('poly', 'Plastic012A', 0.62, 0.7, 0.45), ('rubber', 'Rubber004', 0.86, 0.5, 0.35)]:
    d = os.path.join(src, name); f = lambda s: os.path.join(d, f'{name}_1K-JPG_{s}.jpg')
    col = s2l(ld(f('Color'))); lum = col @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    g = lum / max(1e-4, lum.mean()) * s2l(np.float32(220 / 255))       # neutral grey, linear mean = sRGB 220
    save(np.repeat(l2s(np.clip(g, 0, 1))[..., None], 3, 2), os.path.join(out, key + '_diff.jpg'))
    save(ld(f('NormalGL')), os.path.join(out, key + '_nor.jpg'))
    r = ld(f('Roughness'), 'L'); r = np.clip(rough + (r - r.mean()) * rc, 0.04, 1)
    h = ld(f('Displacement'), 'L'); from PIL import ImageFilter
    hb = np.asarray(Image.fromarray((h * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(6)), np.float32) / 255
    ao = np.clip(1 - aok * np.maximum(0, hb - h) * 6, 0.35, 1)          # cavities darker than their surroundings
    save(np.stack([ao, r, np.zeros_like(r)], 2), os.path.join(out, key + '_arm.jpg'))
    print(key, name, 'rough mean', round(float(r.mean()), 3), 'ao mean', round(float(ao.mean()), 3))
