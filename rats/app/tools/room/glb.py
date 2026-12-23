"""Minimal glTF binary reader: world-space triangles per node, Y up, metres."""
import json, struct
import numpy as np

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def load(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    return json.loads(b[20:20 + n]), b[20 + n + 8:]


def local(n):
    if 'matrix' in n:
        return np.array(n['matrix'], float).reshape(4, 4).T
    x, y, z, w = n.get('rotation', [0, 0, 0, 1])
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4)
    M[:3, :3] = R * np.array(n.get('scale', [1, 1, 1]))
    M[:3, 3] = n.get('translation', [0, 0, 0])
    return M


def accessor(j, bin_, i):
    a = j['accessors'][i]
    bv = j['bufferViews'][a['bufferView']]
    c, dt = NC[a['type']], np.dtype(CT[a['componentType']])
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride', 0) or c * dt.itemsize
    if stride == c * dt.itemsize:
        v = np.frombuffer(bin_, dt, a['count'] * c, off).reshape(a['count'], c)
    else:
        raw = np.frombuffer(bin_, np.uint8, stride * (a['count'] - 1) + c * dt.itemsize, off)
        v = np.stack([np.frombuffer(raw[k * stride:k * stride + c * dt.itemsize].tobytes(), dt) for k in range(a['count'])])
    return v


def meshes(path, place=None):
    """[(node name, material name, positions Nx3, triangles Mx3)] in world space."""
    j, bin_ = load(path)
    out = []

    def walk(i, P):
        n = j['nodes'][i]
        M = P @ local(n)
        if 'mesh' in n:
            for p in j['meshes'][n['mesh']]['primitives']:
                v = accessor(j, bin_, p['attributes']['POSITION']).astype(float)
                t = accessor(j, bin_, p['indices']).astype(np.int64).reshape(-1, 3)
                out.append((n.get('name', ''), j['materials'][p['material']]['name'], v @ M[:3, :3].T + M[:3, 3], t))
        for c in n.get('children', []):
            walk(c, M)
    for r in j['scenes'][j.get('scene', 0)]['nodes']:
        walk(r, np.eye(4) if place is None else place)
    return out


def placed(x, y, z, yaw=0.0):
    c, s = np.cos(yaw), np.sin(yaw)
    return np.array([[c, 0, s, x], [0, 1, 0, y], [-s, 0, c, z], [0, 0, 0, 1]], float)
