#!/usr/bin/env python3
# Repaints the Fabia's livery map: the makers' and sponsors' lettering goes (our own names are sharp decals,
# src/car/decals.js), and every border between two colours is redrawn as a smooth line with exact coverage in the pixels it
# crosses, stored lossless, so the paint shader can cut it with a knife close up (carModel.js GRIME.paint).
#   python3 tools/build_livery.py      reads assets-src/cars/fabia_r5.glb, writes the map into assets/cars/fabia.glb (1024 px)
#                                      and assets/cars/fabia_lod1.glb (512 px). Needs numpy, scipy, Pillow.
import io, json, os, struct
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ni

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.environ.get('SRC', os.path.join(ROOT, 'assets-src/cars/fabia_r5.glb')); OUT = [('fabia.glb', 1024), ('fabia_lod1.glb', 512)]
S, K = 1024, 8   # map size, fine grid cells per pixel
PAL = np.array([[240, 247, 239], [58, 180, 74], [33, 33, 33]], float)   # the source's white, green, black
NEW = np.array([[241, 244, 240], [58, 180, 74], [33, 33, 33]], float)   # ours: a more neutral white
W, G, B = 0, 1, 2
# lettering painted over with the colour it stands on: colour, polygon (pixels of the 1024 map)
COVER = [
    (W, [(136, 447), (158, 447), (158, 553), (141, 546.5), (136, 543)]), (W, [(137.3, 698), (158, 697), (160, 793), (141.4, 793)]),   # bumper, both corners
    (B, [(101, 473), (113, 473), (113, 541), (101, 541)]), (B, [(104, 698), (116, 698), (116, 767), (104, 767)]),                      # beside the intake
    (W, [(83, 472), (92, 472), (86, 504), (73.5, 504)]), (W, [(76, 737), (87, 737), (94, 770), (84, 770)]), (G, [(99, 460), (106, 460), (106, 466), (99, 466)]),
    (B, [(346, 338), (494, 338), (494, 371.5), (478, 380.5), (346, 369)]), (G, [(492, 403), (604, 421), (604, 432), (492, 412.5)]),     # left doors
    (B, [(543, 380), (618, 388), (618, 399.3), (543, 389.8)]), (B, [(682, 460.3), (726, 470.6), (726, 481), (700, 478), (682, 471)]), (G, [(508, 350), (533, 350), (533, 357), (508, 357)]),
    (B, [(362, 870), (498, 870), (512, 877.8), (512, 903), (362, 903)]), (G, [(501, 832), (613, 812.5), (613, 823), (501, 842)]),       # right doors
    (B, [(552, 854.5), (628, 850), (628, 864), (552, 864)]), (B, [(695, 773), (742, 768), (742, 779), (695, 786)]), (G, [(543, 884.5), (562, 884.5), (562, 890), (543, 890)]),
    (G, [(187, 610), (290, 610), (290, 634), (187, 634)]), (G, [(503, 590), (521, 590), (521, 654), (503, 654)]), (G, [(524, 594), (580, 594), (580, 652), (524, 652)]),   # bonnet, roof
    (G, [(520, 534), (609, 534), (609, 547), (520, 547)]), (G, [(534, 694), (608, 694), (608, 708), (534, 708)]),                       # roof rails
    (G, [(802, 534), (819, 534), (819, 606), (802, 606)]), (G, [(802, 643), (818, 643), (818, 707), (802, 707)]), (B, [(872.7, 558), (887, 558), (887, 682), (872.7, 682)]),   # tailgate
    (B, [(924, 562), (946, 562), (946, 670), (924, 670)]), (B, [(960, 583), (973, 583), (973, 650), (960, 650)]), (B, [(955, 810), (990, 810), (990, 830), (955, 830)]), (B, [(955, 988), (990, 988), (990, 1005), (955, 1005)]),   # rear bumper, wing plates
    (W, [(358, 560), (386, 560), (386, 684), (358, 684)]),   # number plate (our own lies over it)
]


def read_glb(path):
    d = open(path, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n])
    return j, d[28 + n:28 + n + struct.unpack('<I', d[20 + n:24 + n])[0]]


def image_index(j, material):   # the picture a material's base colour comes from
    m = next(m for m in j['materials'] if m['name'] == material); t = j['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]
    return t['source'] if 'source' in t else t['extensions']['EXT_texture_webp']['source']


def view(j, b, i):
    v = j['bufferViews'][i]; o = v.get('byteOffset', 0); return b[o:o + v['byteLength']]


lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)


def footprint(j, b):   # which pixels the paint's triangles use (LOD0)
    im = Image.new('L', (S, S)); dr = ImageDraw.Draw(im); node = next(n for n in j['nodes'] if n.get('name') == 'paint')
    kind = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5122: '<i2', 5126: '<f4'}
    for p in j['meshes'][node['mesh']]['primitives']:
        a = j['accessors'][p['attributes']['TEXCOORD_0']]; v = j['bufferViews'][a['bufferView']]; t = np.dtype(kind[a['componentType']]); st = v.get('byteStride') or 2 * t.itemsize
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0); uv = np.stack([np.ndarray((a['count'],), t, b, o + k * t.itemsize, (st,)) for k in (0, 1)], 1).astype(float)
        if a.get('normalized'): uv /= np.iinfo(t).max
        x = p['indices']; ai = j['accessors'][x]; vi = j['bufferViews'][ai['bufferView']]
        ix = np.frombuffer(b, kind[ai['componentType']], ai['count'], vi.get('byteOffset', 0) + ai.get('byteOffset', 0)).reshape(-1, 3)
        for q in uv[ix] * S: dr.polygon([tuple(c) for c in q], fill=255, outline=255)
    return np.array(im) > 0


def repaint(img, used):
    m = Image.new('L', (S * 4, S * 4), 255); d = ImageDraw.Draw(m)
    for c, poly in COVER: d.polygon([(x * 4, y * 4) for x, y in poly], fill=c)
    m = np.array(m); c = img.astype(float)
    for k in (W, G, B): a = (m == k).reshape(S, 4, S, 4).mean((1, 3))[..., None]; c = c * (1 - a) + PAL[k] * a
    # flat livery (within 3 px of a pure palette colour) is rebuilt, the baked parts of the atlas stay as they are
    pure = np.min(np.linalg.norm(c[:, :, None] - PAL, axis=-1), -1) < 26; pure = ni.binary_opening(pure, np.ones((3, 3))); flat = ni.binary_dilation(pure, np.ones((3, 3)), 3) & ni.binary_dilation(used, iterations=3)
    # each pixel's share of the three colours (its place in the triangle they span), 0..1
    A = np.vstack([PAL.T / 255, np.ones(3) * 4]); sh = np.clip(np.concatenate([c / 255, np.full((S, S, 1), 4.0)], -1) @ np.linalg.pinv(A).T, 0, 1); sh /= sh.sum(-1, keepdims=True)
    out = c / 255
    cov = np.zeros((S, S, 3)); T = 128; P = 8   # tiles with a margin: the fine grid is 8192 px wide
    for y in range(0, S, T):
        for x in range(0, S, T):
            y0, y1, x0, x1 = max(0, y - P), min(S, y + T + P), max(0, x - P), min(S, x + T + P)
            if not flat[y:y + T, x:x + T].any(): continue
            f = np.stack([ni.gaussian_filter(ni.zoom(sh[y0:y1, x0:x1, k], K, order=1, grid_mode=True, mode='nearest'), 1.05 * K, mode='nearest') for k in range(3)], -1).argmax(-1)
            for k in range(3):   # crumbs of a former letter go to what surrounds them
                l, n = ni.label(f != k); size = np.bincount(l.ravel()); small = (size < 14 * K * K) & (np.arange(n + 1) > 0); f[small[l]] = k
            w = np.stack([(f == k).reshape((y1 - y0), K, (x1 - x0), K).mean((1, 3)) for k in range(3)], -1); cov[y:y + T, x:x + T] = w[y - y0:y - y0 + T, x - x0:x - x0 + T]
    out = np.where(flat[..., None], srgb(cov @ lin(NEW / 255)), out)
    # what no triangle uses takes the colour of the nearest used pixel: clean mipmaps, small file
    keep = ni.binary_dilation(used, iterations=2); iy, ix = ni.distance_transform_edt(~keep, return_distances=False, return_indices=True)
    return out[iy, ix]


def main():
    js, bs = read_glb(SRC); img = np.array(Image.open(io.BytesIO(view(js, bs, js['images'][image_index(js, 'mat_18')]['bufferView']))).convert('RGB'))
    used = footprint(*read_glb(os.path.join(ROOT, 'assets/cars/fabia.glb'))); art = repaint(img, used)
    for name, px in OUT:
        path = os.path.join(ROOT, 'assets/cars', name); j, b = read_glb(path); k = S // px
        a = srgb(lin(art).reshape(px, k, px, k, 3).mean((1, 3))); buf = io.BytesIO(); Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(buf, 'WEBP', lossless=True, quality=100, method=6)
        at = j['images'][image_index(j, 'Car_body')]['bufferView']; parts, o = [], 0   # all views again, this one new
        for i, v in enumerate(j['bufferViews']):
            q = buf.getvalue() if i == at else view(j, b, i); v['byteOffset'] = o; v['byteLength'] = len(q); q += b'\0' * (-len(q) % 4); parts.append(q); o += len(q)
        j['buffers'][0]['byteLength'] = o; t = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode(); t += b' ' * (-len(t) % 4); bin_ = b''.join(parts)
        open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(t) + len(bin_)) + struct.pack('<II', len(t), 0x4E4F534A) + t + struct.pack('<II', len(bin_), 0x004E4942) + bin_)
        print(name, px, 'px,', len(buf.getvalue()), 'bytes')


if __name__ == '__main__': main()
