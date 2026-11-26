"""Xbox copies of the photo-scanned surface sets (cqc/textures/wood/*.jpg, cqc/textures/scan/*.jpg) at 256 px.

The Xbox profile uploads textures at 256 px at most (128 on the safety ladder), so decoding the 1024 px originals only to
shrink them cost ~60 MB of transient decode at load. The game loads textures/wood/lite and textures/scan/lite when its
texture cap is 256 or less (LOWMEM.cap), and the originals if a copy is missing.

  python3 tools/lite_scans.py      (re-runnable; writes cqc/textures/{wood,scan}/lite/*.jpg)

Colour (_diff) is resized in linear light, normal maps (_nor) are renormalised after resizing, arm (AO / roughness / metal)
is resized as data. Same file names as the originals.
"""
import os
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'cqc', 'textures')
SIZE = 256


def srgb_to_lin(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(a):
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * np.power(np.clip(a, 0, None), 1 / 2.4) - 0.055)


def resize(a, n):
    # each channel as a float image, Lanczos (box-filtered first when it is a big step)
    out = []
    for c in range(a.shape[2]):
        im = Image.fromarray(a[:, :, c].astype(np.float32), mode='F')
        out.append(np.asarray(im.resize((n, n), Image.LANCZOS)))
    return np.stack(out, axis=2)


def one(src, dst):
    im = Image.open(src).convert('RGB')
    n = min(SIZE, im.size[0], im.size[1])
    a = np.asarray(im).astype(np.float64) / 255.0
    name = os.path.basename(src)
    if name.endswith('_diff.jpg'):
        b = lin_to_srgb(np.clip(resize(srgb_to_lin(a), n), 0, 1))
    elif name.endswith('_nor.jpg'):
        v = resize(a * 2 - 1, n)
        v /= np.maximum(np.linalg.norm(v, axis=2, keepdims=True), 1e-6)
        b = v * 0.5 + 0.5
    else:
        b = resize(a, n)
    out = Image.fromarray((np.clip(b, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB')
    out.save(dst, quality=90, subsampling=0, optimize=True)
    return n


def main():
    for d in ('wood', 'scan'):
        src_dir = os.path.join(ROOT, d)
        dst_dir = os.path.join(src_dir, 'lite')
        os.makedirs(dst_dir, exist_ok=True)
        for f in sorted(os.listdir(src_dir)):
            if not f.endswith('.jpg'):
                continue
            n = one(os.path.join(src_dir, f), os.path.join(dst_dir, f))
            print(f'{d}/lite/{f} {n} px {os.path.getsize(os.path.join(dst_dir, f)) // 1024} KB')


if __name__ == '__main__':
    main()
