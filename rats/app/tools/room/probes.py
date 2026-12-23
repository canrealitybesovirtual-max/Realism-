"""A grid of tiny icosahedra baked together with the room: twenty irradiance readings per grid point, fitted with second-order
spherical harmonics in the layout three's light probe grid shader reads. Moving things (rats, cage, toys) are lit from this."""
import numpy as np

MIN, MAX, N = np.array([-3.45, 0.06, -1.88]), np.array([1.63, 2.51, 1.64]), np.array([14, 8, 11])
g = (1 + 5 ** .5) / 2
IV = np.array([(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)], float)
IV /= np.linalg.norm(IV[0])
IT = np.array([(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
               (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)])
DIR = IV[IT].mean(1); DIR /= np.linalg.norm(DIR, axis=1, keepdims=True)
COUNT = int(np.prod(N))
CELL = 2                                   # pixels per reading: the triangle covers the first texel
COLS = 256
RES = (COLS * CELL, (COUNT * 20 + COLS - 1) // COLS * CELL)


def positions():
    """x fastest, then y, then z: the texel order of a 3D texture."""
    ax = [np.linspace(MIN[i], MAX[i], N[i]) for i in range(3)]
    z, y, x = np.meshgrid(ax[2], ax[1], ax[0], indexing='ij')
    return np.c_[x.ravel(), y.ravel(), z.ravel()]


def build(mesh, material):
    p = positions()
    tri = IV[IT] * 0.003                    # 20 x 3 x 3
    v = (p[:, None, None, :] + tri[None]).reshape(-1, 3)
    n = np.broadcast_to(DIR[None, :, None, :], (COUNT, 20, 3, 3)).reshape(-1, 3)
    k = np.arange(COUNT * 20)
    c = np.c_[(k % COLS) * CELL, (k // COLS) * CELL].astype(float)
    corner = np.array([(0, 0), (CELL * 1.0, 0), (0, CELL * 1.0)]) + 0.0
    uv = (c[:, None, :] + corner[None]).reshape(-1, 2) / np.array(RES)
    o = mesh('probes', v, np.arange(len(v)).reshape(-1, 3), {'uv': uv, 'uv1': uv}, n, [material('probe', colour=(.8, .8, .8))])
    o.hide_render = True
    return o


def solve(raw):
    """raw image (rows top first) of radiosity/albedo -> COUNT x 9 x 3 coefficients giving irradiance."""
    k = np.arange(COUNT * 20)
    px, py = (k % COLS) * CELL, (k // COLS) * CELL
    E = raw[py, px].astype(float) * np.pi
    x, y, z = DIR.T
    B = np.stack([np.full(20, .886227), 2 * .511664 * y, 2 * .511664 * z, 2 * .511664 * x, 2 * .429043 * x * y, 2 * .429043 * y * z,
                  .743125 * z * z - .247708, 2 * .429043 * x * z, .429043 * (x * x - y * y)], 1)
    return np.einsum('ij,pjc->pic', np.linalg.pinv(B), E.reshape(COUNT, 20, 3))
