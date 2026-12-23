"""Reads the source rat out of its GLB with numpy only: positions, UVs, triangles and the embedded images."""
import json, struct
import numpy as np

SCALE = 2.6   # street_rat.glb to a 300 g adult


def load(path):
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    doc, blob = json.loads(raw[20:20 + n]), raw[20 + n + 8:]

    def view(i):
        v = doc['bufferViews'][i]
        o = v.get('byteOffset', 0)
        return blob[o:o + v['byteLength']], v.get('byteStride')

    def accessor(i):
        a = doc['accessors'][i]
        kind = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a['componentType']]
        width = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
        data, stride = view(a['bufferView'])
        size = np.dtype(kind).itemsize * width
        off, stride = a.get('byteOffset', 0), stride or size
        buf = np.frombuffer(data, np.uint8)
        rows = np.arange(a['count'])[:, None] * stride + off + np.arange(size)
        return buf[rows].copy().view(kind).reshape(a['count'], width)

    prim = doc['meshes'][0]['primitives'][0]
    pos = accessor(prim['attributes']['POSITION']).astype(np.float64) * SCALE
    uv = accessor(prim['attributes']['TEXCOORD_0']).astype(np.float64)
    nor = accessor(prim['attributes']['NORMAL']).astype(np.float64)
    tri = accessor(prim['indices']).reshape(-1, 3).astype(np.int64)
    images = {im['name']: view(im['bufferView'])[0] for im in doc['images']}
    return pos, nor, uv, tri, images


def weld(pos, eps=1e-7):
    """Vertices split only for UVs share one welded id, so weights and morphs can never tear a seam."""
    key = np.round(pos / eps).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return first, inv.reshape(-1)
