"""The view from the window: a crop of Poly Haven's CC0 "Lythwood Terrace" panorama with its overcast sky keyed out (alpha 0),
so the game can light the garden and paint the sky for any hour.
   python3 tools/room/backdrop.py lythwood_terrace_4k.hdr <out.webp>"""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd


def read_hdr(p):
    b = open(p, 'rb').read(); i = b.index(b'\n\n') + 2; j = b.index(b'\n', i); l = b[i:j].split(); H, W = int(l[1]), int(l[3])
    d = np.frombuffer(b, np.uint8, offset=j + 1); o = np.zeros((H, W, 4), np.uint8); k = 0
    for y in range(H):
        k += 4
        for c in range(4):
            x = 0
            while x < W:
                n = int(d[k]); k += 1
                if n > 128: o[y, x:x + n - 128, c] = d[k]; k += 1; x += n - 128
                else: o[y, x:x + n, c] = d[k:k + n]; k += n; x += n
    return o[..., :3].astype(np.float32) * np.ldexp(1.0, o[..., 3:].astype(int) - 136).astype(np.float32)


a = read_hdr(sys.argv[1])[340:1660, 500:2500]                     # azimuth +-88 deg, elevation +60 .. -56 deg
L = a @ np.array([.2126, .7152, .0722], np.float32)
H = np.zeros(L.shape, bool); H[470:, 1330:] = True               # the white house: bright, but darker than the sky
alpha = np.where(H, np.clip((L - 1.15) / .8, 0, 1), np.clip((L - .32) / 1.6, 0, 1))
alpha[1024 - 340 - 8:] = 0                                        # nothing below the horizon is sky
# Land colour near the sky comes from land well away from it, so leaf and roof edges carry no white halo.
solid = (alpha < .02) & ~nd.binary_dilation(alpha > .25, iterations=2)
tips = (alpha < .02) & ~solid & (L < .12)                         # thin twigs have no inside: their darkest pixels will do
solid |= tips
idx = nd.distance_transform_edt(~solid, return_distances=False, return_indices=True)
land = a[idx[0], idx[1]]
land = np.where(solid[..., None], a, land)
print('land percentiles', np.percentile((land @ np.array([.2126, .7152, .0722])), [1, 50, 90, 99, 99.9]), 'sky share', alpha.mean())
SCALE = 0.9
rgb = np.clip(land / SCALE, 0, 1) ** (1 / 2.2)
far = nd.distance_transform_edt(~solid) > 6
rgb[far] = .2                                                     # never shown: flat, so it costs nothing in the file
# Resized apart: an RGBA resize would multiply the colour by alpha.
up = lambda x: np.asarray(Image.fromarray(np.uint8(np.clip(x, 0, 1) * 255 + .5)).resize((2048, 1352), Image.LANCZOS))
im = Image.fromarray(np.dstack([up(rgb), up(1 - alpha)]), 'RGBA')  # alpha 1 = land, 0 = sky
im.save(sys.argv[2], quality=78, alpha_quality=85, method=6, exact=True)
if len(sys.argv) > 3:
    prev = np.asarray(Image.open(sys.argv[2]).convert('RGBA'), float) / 255
    s = np.array([.35, .5, .8])
    Image.fromarray(np.uint8((prev[..., :3] * prev[..., 3:] + s * (1 - prev[..., 3:])) * 255)).save(sys.argv[3])
