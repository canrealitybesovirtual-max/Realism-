"""Makes the close-up detail tiles: what wood pores, fleece fibres and paper pulp look like from a hand's breadth away.

Each is a small seamless height picture (grey). The game turns it into a normal map as it loads and also uses it to
darken pores and gaps. usage: python3 -I tools/cage/details.py
"""
import os
import numpy as np
from PIL import Image

OUT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'cage'))
N = 512


def noise(rng, fx, fy):
    """Seamless band-limited noise: fx, fy are the finest waves across the tile in each direction."""
    f = np.fft.fft2(rng.standard_normal((N, N)))
    kx, ky = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N)
    a = np.fft.ifft2(f * np.exp(-((kx / fx) ** 2 + (ky / fy) ** 2))).real
    return a / a.std()


def stroke(img, pts, width, height, over=False):
    """Draws one fibre as a rounded ridge on the wrapped tile; `over` lays it on top of what is there."""
    r = int(np.ceil(width * 1.6)) + 1
    base = np.array(img[np.round(pts[:, 1]).astype(int) % N, np.round(pts[:, 0]).astype(int) % N]).mean() * .72 if over else 0
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    for x, y in pts:
        ix, iy = int(np.floor(x)), int(np.floor(y))
        d = np.hypot(xx + ix - x, yy + iy - y) / width
        h = np.sqrt(np.clip(1 - d * d, 0, 1)) * height + base
        rows, cols = (yy + iy) % N, (xx + ix) % N
        img[rows, cols] = np.where(d < 1, np.maximum(img[rows, cols], h) if height > 0 else np.minimum(
            img[rows, cols], -np.sqrt(np.clip(1 - d * d, 0, 1)) * -height), img[rows, cols])


def curve(rng, x, y, a, length, bend, wander, step=0.8):
    n = max(2, int(length / step))
    turn = rng.normal(0, bend) + np.cumsum(rng.normal(0, wander, n))
    ang = a + np.cumsum(np.full(n, 1) * turn) * step
    return np.stack([x + np.cumsum(np.cos(ang)) * step, y + np.cumsum(np.sin(ang)) * step], 1)


def wood():
    """Birch across 7 cm: long fibres, and fine vessels cut open as short dark dashes along the grain (the U axis)."""
    rng = np.random.default_rng(4)
    h = 0.16 * noise(rng, 5, 150) + 0.10 * noise(rng, 14, 240) + 0.07 * noise(rng, 3, 40)
    pores = np.zeros((N, N))
    for _ in range(620):
        stroke(pores, curve(rng, rng.uniform(0, N), rng.uniform(0, N), rng.normal(0, .02),
               rng.gamma(3, 6.5), 0, .0006), rng.uniform(.7, 1.25), -rng.uniform(.5, 1.25))
    return h + pores


def fleece():
    """Brushed polyester across 3 cm: a matted felt of crimped fibres in little pills."""
    rng = np.random.default_rng(8)
    pill = noise(rng, 11, 11)
    h = .22 * pill
    for i in range(3000):
        x, y = rng.uniform(0, N, 2)
        p = curve(rng, x, y, rng.uniform(0, 6.283), rng.uniform(26, 80), .009, .009, 1.1)
        stroke(h, p, rng.uniform(1.0, 1.7), rng.uniform(.25, .75), over=True)
    return h


def pulp():
    """Pressed paper pulp across 4 cm: short flat fibres lying every way, more of them along the web."""
    rng = np.random.default_rng(15)
    h = .3 * noise(rng, 26, 26) + .2 * noise(rng, 90, 90)
    for i in range(2600):
        x, y = rng.uniform(0, N, 2)
        p = curve(rng, x, y, rng.normal(0, .8) + (np.pi if rng.random() < .5 else 0), rng.uniform(8, 42), .012, .004)
        stroke(h, p, rng.uniform(.7, 1.5), rng.uniform(.08, .42), over=True)
    return h


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name, make in (('wood_d', wood), ('fleece_d', fleece), ('card_d', pulp)):
        h = make()
        lo, hi = np.percentile(h, [.2, 99.8])
        m = np.median(h)
        s = max(hi - m, m - lo)
        g = np.clip(.5 + (h - m) / (2 * s), 0, 1)
        path = os.path.join(OUT, name + '.webp')
        Image.fromarray((g * 255 + .5).astype(np.uint8)).convert('RGB').save(path, quality=80, method=6)
        print(name, os.path.getsize(path) // 1024, 'KB', 'mean', g.mean().round(3))
