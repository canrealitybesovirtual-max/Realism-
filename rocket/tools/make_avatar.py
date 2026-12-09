"""Builds rocket/assets/cooper.glb: the player character as a grey-box skinned mesh.

Source: "Cooper" by Julien Hondaa, https://sketchfab.com/3d-models/cooper-4420e8085e2f42c7a2e153df8a984faf
License: CC BY-SA 4.0. This adaptation (textures removed, re-oriented, rigged) is shared under the same license.

The source has no skeleton. This script:
  - merges the suit, helmet and visor meshes, drops textures, UVs, tangents and the ground plane,
  - converts to the game's frame: Y up, metres, facing -Z (his right = +X),
  - adds a 19-joint skeleton whose bind rotations are all identity (bone world rotation = the mocap driver delta),
  - skins every vertex to the nearest bone capsules (surface distance), blended softly where two capsules meet.
Usage: python3 make_avatar.py <cooper.glb> <out.glb>
"""
import json, struct, sys, math

def read_glb(path):
    b = open(path, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    o = 20 + jl
    bl = struct.unpack('<I', b[o:o + 4])[0]
    return j, b[o + 8:o + 8 + bl]

def accessor(j, bin_, i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    fmt = {5126: 'f', 5125: 'I', 5123: 'H', 5121: 'B'}[a['componentType']]
    size = struct.calcsize(fmt)
    stride = bv.get('byteStride', size * n)
    base = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    return [struct.unpack_from('<' + fmt * n, bin_, base + k * stride) for k in range(a['count'])]

# ---- skeleton (game frame, metres). Joint positions read off the model's front and side silhouettes (A-pose).
J = [  # name, parent, position
    ('root', -1, (0, 0, 0)),
    ('hips', 0, (0, 0.92, 0)), ('spine', 1, (0, 1.06, 0)), ('chest', 2, (0, 1.26, 0)),
    ('neck', 3, (0, 1.50, -0.02)), ('head', 4, (0, 1.60, -0.04)),
    ('thighL', 1, (-0.10, 0.90, 0)), ('calfL', 6, (-0.13, 0.50, -0.02)), ('footL', 7, (-0.14, 0.10, 0.01)),
    ('thighR', 1, (0.10, 0.90, 0)), ('calfR', 9, (0.13, 0.50, -0.02)), ('footR', 10, (0.14, 0.10, 0.01)),
    ('armL', 3, (-0.20, 1.46, 0.01)), ('foreL', 12, (-0.27, 1.17, 0.01)), ('handL', 13, (-0.32, 0.91, -0.01)),
    ('armR', 3, (0.20, 1.46, 0.01)), ('foreR', 15, (0.27, 1.17, 0.01)), ('handR', 16, (0.32, 0.91, -0.01)),
]
IDX = {n: i for i, (n, _, _) in enumerate(J)}
P = {n: p for n, _, p in J}
CAPS = [  # bone, from, to, radius (body section)
    ('hips', P['hips'], (0, 1.04, 0), 0.17), ('spine', (0, 1.04, 0), (0, 1.24, 0), 0.17), ('chest', (0, 1.24, 0), (0, 1.47, 0), 0.19),
    ('neck', P['neck'], (0, 1.57, -0.03), 0.08), ('head', P['head'], (0, 1.80, -0.04), 0.14),
]
for s in 'LR':
    CAPS += [('thigh' + s, P['thigh' + s], P['calf' + s], 0.095), ('calf' + s, P['calf' + s], P['foot' + s], 0.075),
             ('foot' + s, P['foot' + s], (P['foot' + s][0], 0.04, -0.15), 0.06),
             ('arm' + s, P['arm' + s], P['fore' + s], 0.065), ('fore' + s, P['fore' + s], P['hand' + s], 0.055),
             ('hand' + s, P['hand' + s], (P['hand' + s][0] * 1.06, 0.76, -0.02), 0.045)]

def seg_dist(p, a, b):
    ab = [b[i] - a[i] for i in range(3)]; ap = [p[i] - a[i] for i in range(3)]
    t = max(0.0, min(1.0, sum(ab[i] * ap[i] for i in range(3)) / sum(x * x for x in ab)))
    return math.dist(p, [a[i] + ab[i] * t for i in range(3)])

def weights(p):
    side = 'L' if p[0] < 0 else 'R'   # a limb never takes vertices from the other side of the body
    d = sorted((seg_dist(p, a, b) - r, bone) for bone, a, b, r in CAPS if bone[-1] not in 'LR' or bone[-1] == side)
    best = d[:3]; w = [math.exp(-(x - best[0][0]) / 0.018) for x, _ in best]; s = sum(w)
    return [(IDX[bone], wi / s) for (_, bone), wi in zip(best, w)]

def main(src, dst):
    j, bin_ = read_glb(src)
    pos, nor, idx = [], [], []
    for mi, m in enumerate(j['meshes']):
        if m.get('name') == 'Ground': continue
        for pr in m['primitives']:
            base = len(pos)
            for x, y, z in accessor(j, bin_, pr['attributes']['POSITION']): pos.append((-x, z, y))   # Z-up facing +Y -> Y-up facing -Z
            for x, y, z in accessor(j, bin_, pr['attributes']['NORMAL']): nor.append((-x, z, y))
            idx += [base + k[0] for k in accessor(j, bin_, pr['indices'])]
    # ---- skin
    jw = [weights(p) for p in pos]
    J0 = bytearray(); W0 = bytearray()
    for ws in jw:
        ws = (ws + [(0, 0.0)] * 4)[:4]; q = [round(w * 255) for _, w in ws]; q[0] += 255 - sum(q)
        J0 += bytes(j_ for j_, _ in ws); W0 += bytes(q)
    # ---- write glTF (one grey material: crew parts #b5b5b5)
    blobs, views, accs = [], [], []
    def add(data, target=None):
        off = sum(len(x) for x in blobs); pad = (-len(data)) % 4; blobs.append(bytes(data) + b'\0' * pad)
        v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(data)}
        if target: v['target'] = target
        views.append(v); return len(views) - 1
    def acc(view, ctype, count, typ, **kw):
        accs.append(dict(bufferView=view, componentType=ctype, count=count, type=typ, **kw)); return len(accs) - 1
    fl = lambda vs: b''.join(struct.pack('<3f', *v) for v in vs)
    mn = [min(p[i] for p in pos) for i in range(3)]; mx = [max(p[i] for p in pos) for i in range(3)]
    aP = acc(add(fl(pos), 34962), 5126, len(pos), 'VEC3', min=mn, max=mx)
    aN = acc(add(fl(nor), 34962), 5126, len(nor), 'VEC3')
    aJ = acc(add(J0, 34962), 5121, len(pos), 'VEC4')
    aW = acc(add(W0, 34962), 5121, len(pos), 'VEC4', normalized=True)
    aI = acc(add(struct.pack('<%dH' % len(idx), *idx), 34963), 5123, len(idx), 'SCALAR')
    ibm = b''.join(struct.pack('<16f', 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -p[0], -p[1], -p[2], 1) for _, _, p in J)
    aB = acc(add(ibm), 5126, len(J), 'MAT4')
    nodes = []
    for i, (name, par, p) in enumerate(J):
        pp = J[par][2] if par >= 0 else (0, 0, 0)
        nd = {'name': name, 'translation': [p[k] - pp[k] for k in range(3)]}
        kids = [k for k, (_, pk, _) in enumerate(J) if pk == i]
        if kids: nd['children'] = kids
        nodes.append(nd)
    nodes.append({'name': 'cooper', 'mesh': 0, 'skin': 0})
    g = {'asset': {'version': '2.0', 'generator': 'rocket/tools/make_avatar.py',
                   'extras': {'title': 'Cooper (grey-box, rigged)', 'author': 'Julien Hondaa (https://sketchfab.com/julien_hondaa)',
                              'license': 'CC-BY-SA-4.0', 'source': 'https://sketchfab.com/3d-models/cooper-4420e8085e2f42c7a2e153df8a984faf'}},
         'scene': 0, 'scenes': [{'nodes': [0, len(J)]}], 'nodes': nodes,
         'meshes': [{'name': 'cooper', 'primitives': [{'attributes': {'POSITION': aP, 'NORMAL': aN, 'JOINTS_0': aJ, 'WEIGHTS_0': aW}, 'indices': aI, 'material': 0}]}],
         'materials': [{'name': 'crew', 'pbrMetallicRoughness': {'baseColorFactor': [0.462, 0.462, 0.462, 1], 'metallicFactor': 0, 'roughnessFactor': 0.92}}],
         'skins': [{'joints': list(range(len(J))), 'inverseBindMatrices': aB, 'skeleton': 0}],
         'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': sum(len(x) for x in blobs)}]}
    js = json.dumps(g, separators=(',', ':')).encode(); js += b' ' * ((-len(js)) % 4)
    body = b''.join(blobs)
    out = struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(body)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(body), b'BIN\0') + body
    open(dst, 'wb').write(out)
    print(dst, len(out), 'bytes,', len(pos), 'verts,', len(idx) // 3, 'tris, height', round(mx[1], 3))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
