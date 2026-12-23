"""Splits rat_cage.glb into what the game draws.

Writes public/assets/cage/cage.glb (tray, corner clips, handle: plain float geometry, no textures; its seed cups and perches are not used)
and src/world/data/wires.json (every bar as end points and radius, drawn instanced with a width that never drops below a pixel).
usage: python3 -I tools/cage/pack_cage.py
"""
import json, os, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from floor_mask import APP, accessor, load

j, b = load(os.path.join(APP, 'assets-src', 'rat_cage.glb'))
node = {n['name']: n for n in j['nodes'] if 'mesh' in n}


def prims(name):
    n = node[name]
    t = np.array(n.get('translation', [0, 0, 0]))
    q = n.get('rotation', [0, 0, 0, 1])
    x, y, z, w = q
    r = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * \
                 (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    for p in j['meshes'][n['mesh']]['primitives']:
        a = p['attributes']
        yield accessor(j, b, a['POSITION']) @ r.T + t, accessor(j, b, a['NORMAL']) @ r.T, accessor(j, b, p['indices'])[:, 0].astype(int)


def parts(P, I):
    _, inv = np.unique(np.round(P, 5), axis=0, return_inverse=True)
    inv = inv.ravel()
    par = np.arange(inv.max() + 1)
    def find(x):
        while par[x] != x:
            par[x] = par[par[x]]
            x = par[x]
        return x
    for t in inv[I].reshape(-1, 3):
        r = find(t[0])
        par[find(t[1])] = r
        par[find(t[2])] = r
    lab = np.array([find(x) for x in inv])
    return [lab == l for l in dict.fromkeys(lab)]


def wires(name):
    out = []
    for P, _, I in prims(name):
        for m in parts(P, I):
            q = P[m]
            lo, hi = q.min(0), q.max(0)
            s = hi - lo
            k = int(np.argmax(s))
            c = (lo + hi) / 2
            r = float(np.delete(s, k).mean() / 2)
            a, e = c.copy(), c.copy()
            a[k], e[k] = lo[k], hi[k]
            out.append([round(float(v), 4) for v in (*a, *e, r)])
    return out


W = wires('cage_wires')
D = wires('cage_door')
json.dump({'cage': [v for w in W for v in w], 'door': [v for w in D for v in w]}, open(
    os.path.join(APP, 'src', 'world', 'data', 'wires.json'), 'w'), separators=(',', ':'))

groups = {'tray': ['Plane.006'], 'handle': ['Plane.002'], 'clips': ['Plane.003', 'Plane.004', 'Plane.005', 'Plane.013']}
out = {'asset': {'version': '2.0', 'generator': 'rats pack_cage.py'}, 'scene': 0, 'scenes': [
    {'nodes': []}], 'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': [], 'buffers': []}
blob = b''


def push(arr, kind, comp, target):
    global blob
    d = arr.tobytes()
    blob += b'\0' * (-len(blob) % 4)
    out['bufferViews'].append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(d), 'target': target})
    blob += d
    a = {'bufferView': len(out['bufferViews']) - 1, 'componentType': comp, 'count': len(arr) if kind != 'SCALAR' else arr.size, 'type': kind}
    if kind == 'VEC3':
        a['min'], a['max'] = arr.min(0).tolist(), arr.max(0).tolist()
    out['accessors'].append(a)
    return len(out['accessors']) - 1


tris = 0
for name, src in groups.items():
    P, N, I = [], [], []
    base = 0
    for s in src:
        for p, n, i in prims(s):
            P.append(p)
            N.append(n)
            I.append(i + base)
            base += len(p)
    P, N, I = np.concatenate(P), np.concatenate(N), np.concatenate(I)
    tris += len(I) // 3
    out['meshes'].append({'name': name, 'primitives': [{'attributes': {'POSITION': push(P.astype('<f4'), 'VEC3', 5126, 34962),
                         'NORMAL': push(N.astype('<f4'), 'VEC3', 5126, 34962)}, 'indices': push(I.astype('<u2'), 'SCALAR', 5123, 34963)}]})
    out['nodes'].append({'name': name, 'mesh': len(out['meshes']) - 1})
    out['scenes'][0]['nodes'].append(len(out['nodes']) - 1)
out['buffers'] = [{'byteLength': len(blob)}]
js = json.dumps(out, separators=(',', ':')).encode()
js += b' ' * (-len(js) % 4)
blob += b'\0' * (-len(blob) % 4)
path = os.path.join(APP, 'public', 'assets', 'cage', 'cage.glb')
os.makedirs(os.path.dirname(path), exist_ok=True)
open(
    path,
    'wb').write(
        struct.pack(
            '<III',
            0x46546C67,
            2,
            28 +
            len(js) +
            len(blob)) +
            struct.pack(
                '<II',
                len(js),
                0x4E4F534A) +
                js +
                struct.pack(
                    '<II',
                    len(blob),
                    0x004E4942) +
                     blob)
print(len(W), 'wires', len(D), 'door wires', tris, 'triangles', os.path.getsize(path), 'bytes')
