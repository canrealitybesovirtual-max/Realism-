#!/usr/bin/env python3
"""Convert CQC kit pieces exported from the running CQC page (scratch kitx.cjs -> kit.json) into
zombie-complex/models/kit.json + kit.bin + kit/*.jpg|png.

Usage: python3 zombie-complex/tools/import_cqc_kit.py <kit.json>
Per proto: parts merged by material; crates moved to stand on y 0 and their lid (top boards, cleats, nails over
the top 45 mm) split into a 'lid' part (hinged at the back edge, -z, by the runtime); the locker turned to face +z;
the wall vent moved so its back sits on z 0.
"""
import sys, os, json, base64, io, struct
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'models'); TEX = os.path.join(OUT, 'kit')
src = json.load(open(sys.argv[1]))
os.makedirs(TEX, exist_ok=True)

texfile = {}
def tex(tid, alpha=False):
    if not tid: return None
    if tid in texfile: return texfile[tid]
    t = src['tex'][tid]; im = Image.open(io.BytesIO(base64.b64decode(t['url'].split(',')[1])))
    name = f"t{len(texfile)}." + ('png' if alpha else 'jpg')
    (im.convert('RGBA') if alpha else im.convert('RGB')).save(os.path.join(TEX, name), **({} if alpha else {'quality': 90}))
    texfile[tid] = {'file': 'kit/' + name, 'srgb': t['srgb']}
    return texfile[tid]

def arr(q, k, w):
    return np.array(q[k], np.float32).reshape(-1, w) if q.get(k) else None

blob = bytearray(); man = {'protos': {}}
def add_part(p, n, uv, col, mat, extra):
    o = len(blob)
    for a in (p, n, uv, col):
        if a is not None: blob.extend(np.ascontiguousarray(a, np.float32).tobytes())
    d = {'o': o, 'n': int(len(p)), 'uv': uv is not None, 'col': col is not None, 'mat': mat}; d.update(extra); return d

for name, parts in src['protos'].items():
    if not parts: continue
    P = np.concatenate([arr(q, 'pos', 3) for q in parts])
    lo, hi = P.min(0), P.max(0)
    crate = name.startswith('crate')
    shift = np.array([0, -lo[1], 0], np.float32) if crate else np.zeros(3, np.float32)
    if name == 'vent': shift = np.array([0, 0, -lo[2]], np.float32)
    rot = name == 'locker'
    groups = {}
    for q in parts:
        m = q['mat']; key = json.dumps({k: m[k] for k in ('type', 'color', 'rough', 'metal', 'vc', 'map', 'normalMap', 'roughMap', 'metalMap', 'transparent', 'emissive')}, sort_keys=True)
        g = groups.setdefault(key, {'m': m, 'p': [], 'n': [], 'uv': [], 'col': []})
        pp = arr(q, 'pos', 3) + shift; nn = arr(q, 'nrm', 3); uu = arr(q, 'uv', 2); cc = arr(q, 'col', 3)
        if rot: pp = np.stack([-pp[:, 2], pp[:, 1], pp[:, 0]], 1); nn = np.stack([-nn[:, 2], nn[:, 1], nn[:, 0]], 1)
        n = len(pp)
        g['p'].append(pp); g['n'].append(nn if nn is not None else np.tile([0, 1, 0], (n, 1)))
        g['uv'].append(uu if uu is not None else np.zeros((n, 2))); g['col'].append(cc if cc is not None else np.ones((n, 3)))
    out = []
    top = (hi[1] - lo[1]) if crate else 0
    for g in groups.values():
        m = g['m']; p = np.concatenate(g['p']); n = np.concatenate(g['n']); uv = np.concatenate(g['uv']); col = np.concatenate(g['col'])
        mat = {'color': m['color'], 'rough': m['rough'], 'metal': m['metal'], 'vc': m['vc'], 'transparent': m['transparent'], 'opacity': m['opacity'],
               'map': tex(m['map'], m['transparent']), 'normalMap': tex(m['normalMap']), 'ns': m['ns'], 'roughMap': tex(m['roughMap']), 'metalMap': tex(m['metalMap'])}
        hasuv = any(x is not None for x in [m['map'], m['normalMap'], m['roughMap']])
        if crate:                                            # split the lid: triangles whose centre is in the top 45 mm
            c = p.reshape(-1, 3, 3).mean(1)[:, 1]; lid = np.repeat(c > top - 0.045, 3)
            for sel, ex in ((~lid, {}), (lid, {'lid': True})):
                if sel.any(): out.append(add_part(p[sel], n[sel], uv[sel] if hasuv else None, col[sel] if m['vc'] else None, mat, ex))
        else:
            out.append(add_part(p, n, uv if hasuv else None, col if m['vc'] else None, mat, {}))
    P2 = np.concatenate([a for g in groups.values() for a in g['p']])
    man['protos'][name] = {'parts': out, 'min': P2.min(0).round(4).tolist(), 'max': P2.max(0).round(4).tolist()}
    print(name, len(out), 'parts', P2.min(0).round(3), P2.max(0).round(3))
open(os.path.join(OUT, 'kit.bin'), 'wb').write(bytes(blob))
json.dump(man, open(os.path.join(OUT, 'kit.json'), 'w'))
print('bin', len(blob) // 1024, 'KB, textures', len(texfile))
