"""Where a rat can walk on the bedroom floor, measured from the room model itself.

Writes src/world/data/floor.json: a 2 cm grid with two bit masks.
  solid: something stands in the first 7 cm above the floor (a rat cannot pass)
  over:  something hangs 7-60 cm above the floor (cover: under the table, the desk, the shelf)
usage: python3 -I tools/cage/floor_mask.py
"""
import base64, json, math, os, struct
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.normpath(os.path.join(HERE, '..', '..'))
CT = {5126: ('<f4', 4), 5125: ('<u4', 4), 5123: ('<u2', 2), 5121: ('u1', 1)}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
X0, Z0, STEP, NX, NZ = -3.6, -2.0, 0.02, 266, 190


def load(path):
    f = open(path, 'rb').read()
    n = struct.unpack('<I', f[12:16])[0]
    return json.loads(f[20:20 + n]), f[28 + n:]


def accessor(j, b, i):
    a = j['accessors'][i]
    v = j['bufferViews'][a['bufferView']]
    t, s = CT[a['componentType']]
    c = NC[a['type']]
    o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    st = v.get('byteStride', 0) or s * c
    raw = np.frombuffer(b, np.uint8, count=st * (a['count'] - 1) + s * c, offset=o)
    idx = np.arange(a['count'])[:, None] * st + np.arange(s * c)[None]
    return raw[idx].copy().view(t).reshape(a['count'], c).astype(np.float64)


def local(n):
    if 'matrix' in n:
        return np.array(n['matrix'], float).reshape(4, 4).T
    m = np.eye(4)
    x, y, z, w = n.get('rotation', [0, 0, 0, 1])
    s = n.get('scale', [1, 1, 1])
    r = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * \
                 (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    m[:3, :3] = r * np.array(s)[None]
    m[:3, 3] = n.get('translation', [0, 0, 0])
    return m


def triangles(path, place=np.eye(4)):
    j, b = load(path)
    out = []
    def walk(i, m):
        n = j['nodes'][i]
        m = m @ local(n)
        if 'mesh' in n:
            for p in j['meshes'][n['mesh']]['primitives']:
                P = accessor(j, b, p['attributes']['POSITION'])
                P = P @ m[:3, :3].T + m[:3, 3]
                I = accessor(j, b, p['indices'])[:, 0].astype(int) if 'indices' in p else np.arange(len(P))
                out.append(P[I].reshape(-1, 3, 3))
        for c in n.get('children', []):
            walk(c, m)
    for r in j['scenes'][j.get('scene', 0)]['nodes']:
        walk(r, place)
    return np.concatenate(out)


def slab(T, y0, y1):
    """Cells touched by any triangle inside the height slab (triangles are clipped to it, then sampled at half a cell)."""
    g = np.zeros((NZ, NX), bool)
    T = T[(T[:, :, 1].max(1) > y0) & (T[:, :, 1].min(1) < y1)]
    size = np.maximum(np.linalg.norm(T[:, 1] - T[:, 0], axis=1), np.linalg.norm(T[:, 2] - T[:, 0], axis=1))
    size = np.maximum(size, np.linalg.norm(T[:, 2] - T[:, 1], axis=1))
    k = np.clip(np.ceil(size / (STEP * 0.5)), 1, 600).astype(int)
    for n in np.unique(k):
        t = T[k == n]
        i, l = np.meshgrid(np.arange(n + 1), np.arange(n + 1), indexing='ij')
        q = i + l <= n
        a, c = i[q] / n, l[q] / n
        for s in range(0, len(t), 400):
            u = t[s:s + 400]
            P = u[:, None, 0] * (1 - a - c)[None, :, None] + u[:, None, 1] * a[None, :, None] + u[:, None, 2] * c[None, :, None]
            P = P[(P[..., 1] > y0) & (P[..., 1] < y1)]
            x = np.floor((P[:, 0] - X0) / STEP).astype(int)
            z = np.floor((P[:, 2] - Z0) / STEP).astype(int)
            o = (x >= 0) & (x < NX) & (z >= 0) & (z < NZ)
            g[z[o], x[o]] = True
    return g


def main():
    A = os.path.join(APP, 'assets-src')
    r = math.pi / 2
    table = np.array([[math.cos(r), 0, math.sin(r), -2.54], [0, 1, 0, 0], [-math.sin(r), 0, math.cos(r), 0.45], [0, 0, 0, 1]], float)
    T = np.concatenate([triangles(os.path.join(A, 'bedroom.glb')), triangles(os.path.join(A, 'cage_table.glb'), table)])
    solid, over = slab(T, 0.035, 0.08), slab(T, 0.08, 0.80)
    pack = lambda g: base64.b64encode(np.packbits(g.ravel(), bitorder='little').tobytes()).decode()
    out = {'x0': X0, 'z0': Z0, 'step': STEP, 'nx': NX, 'nz': NZ, 'solid': pack(solid), 'over': pack(over)}
    json.dump(out, open(os.path.join(APP, 'src', 'world', 'data', 'floor.json'), 'w'))
    print('solid', solid.mean(), 'over', over.mean())
    if os.environ.get('PREVIEW'):
        from PIL import Image
        im = np.zeros((NZ, NX, 3), np.uint8) + 255
        im[over] = [150, 190, 255]
        im[solid] = [40, 40, 40]
        Image.fromarray(im).resize((NX * 4, NZ * 4), 0).save(os.environ['PREVIEW'])


if __name__ == '__main__':
    main()
