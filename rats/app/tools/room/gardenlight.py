"""The garden photograph was taken under cloud. This works out where the sun would fall in it at four hours of the day and writes the four
pictures side by side in one grey image (top left, top right, bottom left, bottom right in order of HOURS); src/render/view.ts blends them.
Trees and houses are stood up as simple solids at the places their feet have in the photograph, and the lawn is traced through them.
   python3 tools/room/gardenlight.py public/assets/room/view.webp public/assets/room/sunlit.webp"""
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sunpath import sun_direction

HOURS = (8.0, 12.3, 16.0, 18.8)
EYE = 1.5
W, H = 1024, 676
AZ, TOP, BOTTOM = np.radians(88), np.radians(60), np.radians(-56)
# Crowns: how far out, how far to the side (azimuth, degrees), middle height, radius across, radius up, foliage density per metre.
CROWNS = [(13.6, -33.5, 5.4, 4.4, 4.3, .75), (24, -1.5, 8.5, 4.4, 8.0, .8), (27, 14, 6.5, 4.5, 5.5, .8), (34, 5, 6, 6, 5, .8), (44, -61, 3.2, 3.6, 3, .9),
          (70, -44, 4, 16, 5, 1.2), (70, -20, 5, 14, 7, 1.2), (90, -72, 5, 24, 7, 1.2), (34, 41, 5, 4, 5, .8),
          (4.5, 8, 9.2, 6.4, 3.4, .30)]             # the oak whose boughs hang over the picture
# Solid blocks: x0, x1, z0, z1, height. The white house, its terrace, and the wing of our own house that stands behind the window.
BLOCKS = [(4.5, 13, 11, 40, 5.6), (3.4, 12.5, 5.2, 40, .95), (-14, -.6, -16, 16, 5.6)]


def noise(p, seed):
    """Smooth value noise on a plane, 0..1."""
    i = np.floor(p).astype(np.int64); f = p - i; f = f * f * (3 - 2 * f)
    h = lambda a, b: (np.sin((a * 127.1 + b * 311.7 + seed * 74.7)) * 43758.5453) % 1
    x, y = i[..., 0], i[..., 1]
    top = h(x, y) * (1 - f[..., 0]) + h(x + 1, y) * f[..., 0]
    low = h(x, y + 1) * (1 - f[..., 0]) + h(x + 1, y + 1) * f[..., 0]
    return top * (1 - f[..., 1]) + low * f[..., 1]


def through_crowns(p, s, own=None):
    """Share of the sun that gets through the leaves between p and the sun. Leaves come in clumps, so the shade is dappled."""
    u = np.cross(s, (0, 1, 0)); u /= np.linalg.norm(u); v = np.cross(s, u)
    plane = np.stack([p @ u, p @ v], -1)
    clump = .55 * noise(plane * 1.1, 1) + .3 * noise(plane * 2.7, 2) + .15 * noise(plane * 6.5, 3)
    # No crown is a smooth egg: its outline goes in and out by a metre.
    p = p + (u * (noise(plane * .55, 4) - .5)[..., None] + v * (noise(plane * .55, 5) - .5)[..., None]) * 3.2
    p = p + (u * (noise(plane * 1.9, 6) - .5)[..., None] + v * (noise(plane * 1.9, 7) - .5)[..., None]) * 1.1
    left = np.ones(p.shape[:-1])
    for k, (d, az, y, r, ry, dens) in enumerate(CROWNS):
        a = np.radians(az); c = np.array([np.cos(a) * d, y, np.sin(a) * d]); q = np.array([1 / r, 1 / ry, 1 / r])
        o, w = (p - c) * q, s * q
        A, B, C = w @ w, o @ w, (o * o).sum(-1) - 1
        D = B * B - A * C
        root = np.sqrt(np.maximum(D, 0)); t0, t1 = np.maximum((-B - root) / A, 0), np.maximum((-B + root) / A, 0)
        path = np.where(D > 0, t1 - t0, 0)
        if own is not None: path = np.where(own == k, path * .55, path)
        left *= np.exp(-dens * path * 2.6 * np.clip(clump - .2, .06, 1))
    return left


def past_blocks(p, s):
    free = np.ones(p.shape[:-1])
    for x0, x1, z0, z1, h in BLOCKS:
        lo, hi = np.array([x0, -1, z0]), np.array([x1, h, z1])
        t = np.stack([(lo - p) / s, (hi - p) / s])
        near, far = t.min(0).max(-1), t.max(0).min(-1)
        free[(far > np.maximum(near, 0) + .02) & (far > .05)] = 0
    return free


photo = np.asarray(Image.open(sys.argv[1]).convert('RGBA').resize((W, H), Image.LANCZOS)).astype(np.float32) / 255
x, y = np.meshgrid((np.arange(W) + .5) / W, (np.arange(H) + .5) / H)
az, el = (x - .5) * 2 * AZ, TOP + (BOTTOM - TOP) * y
ray = np.stack([np.cos(el) * np.cos(az), np.sin(el), np.cos(el) * np.sin(az)], -1)
eye = np.array([0, EYE, 0])
far = np.where(ray[..., 1] < -.012, EYE / np.maximum(-ray[..., 1], .012), 1e3)
point, normal, own = eye + ray * np.minimum(far, 140)[..., None], np.zeros((H, W, 3)) + (0, 1, 0), np.full((H, W), -1)
depth = np.minimum(far, 140)
lum = photo[..., :3] @ np.array([.3, .59, .11])
green = photo[..., 1] - photo[..., 0]
ground = ray[..., 1] < -.012
# Blocks first (walls take their own face as normal), then crowns, each where the photograph shows it.
for x0, x1, z0, z1, h in BLOCKS[:2]:
    lo, hi = np.array([x0, -1, z0]), np.array([x1, h, z1])
    with np.errstate(divide='ignore', invalid='ignore'): t = np.stack([(lo - eye) / ray, (hi - eye) / ray])
    near, out = t.min(0), t.max(0).min(-1)
    axis = near.argmax(-1); n = near.max(-1)
    hit = (out > n) & (n > 0) & (n < depth)
    depth[hit] = n[hit]; point[hit] = (eye + ray * n[..., None])[hit]
    face = np.zeros((H, W, 3)); np.put_along_axis(face, axis[..., None], -np.sign(np.take_along_axis(ray, axis[..., None], -1)), -1)
    normal[hit] = face[hit] if h < 2 else (-.62, .42, -.66)      # gables and roofs look several ways: one slant for the whole house
for k, (d, a, cy, r, ry, _) in enumerate(CROWNS):
    a = np.radians(a); c = np.array([np.cos(a) * d, cy, np.sin(a) * d]); q = np.array([1 / r, 1 / ry, 1 / r])
    o, w = (eye - c) * q, ray * q
    A, B, C = (w * w).sum(-1), w @ o, o @ o - 1
    D = B * B - A * C
    t = (-B - np.sqrt(np.maximum(D, 0))) / A
    leafy = photo[..., 3] > .3
    hit = (D > 0) & (t > 0) & (t < depth) & leafy & ((el > np.radians(-7)) if k < len(CROWNS) - 1 else (el > np.radians(8)))
    depth[hit] = t[hit]; point[hit] = (eye + ray * t[..., None])[hit]; own[hit] = k
    m = (point - c) * q * q; normal[hit] = (m / np.linalg.norm(m, axis=-1, keepdims=True))[hit]
# Whatever else stands above the horizon is the far tree line or a bough: lit like a rounded thing facing us.
rest = (own < 0) & ~ground & (depth > 100)
normal[rest] = -ray[rest] * .8 + (0, .6, 0); depth[rest] = 60; point[rest] = (eye + ray * 60)[rest]
normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
detail = np.clip((lum - nd.gaussian_filter(lum, 5)) * 5 + .5, 0, 1)      # leaves that caught the sky will catch the sun
wood = own >= 0

tiles = []
for hour in HOURS:
    s = np.array(sun_direction(hour))
    lamb = (normal * s).sum(-1)
    flat = np.clip(lamb, 0, 1)
    # Leaves turn every way, and a leaf between us and the sun glows.
    leaf = np.clip(.18 + .55 * lamb, 0, 1) + .42 * np.clip((ray * s).sum(-1), 0, 1) ** 3
    leaf *= .35 + 1.3 * detail
    lit = np.where(wood | rest, leaf, flat)
    p = point + normal * .05
    lit = lit * through_crowns(p, s, own) * past_blocks(p, s)
    lit = nd.gaussian_filter(lit, .8)
    lit[photo[..., 3] < .02] = 0
    print(hour, 'mean', lit.mean().round(3), 'lawn', lit[ground].mean().round(3))
    tiles.append(lit)
sheet = np.block([[tiles[0], tiles[1]], [tiles[2], tiles[3]]])
Image.fromarray(np.uint8(np.sqrt(np.clip(sheet, 0, 1)) * 255 + .5)).save(sys.argv[2], quality=17, method=6)
print(os.path.getsize(sys.argv[2]) // 1024, 'KB')
