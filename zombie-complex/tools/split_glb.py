# Split a multi-object GLB (Sketchfab packs) into importer folders: <out>/<id>/<id>.gltf + .bin + images, keeping only
# the mesh nodes whose name matches a pattern (their parent transforms kept, every other branch pruned). Duplicate
# materials (same factors, textures, flags) are merged so a pack exported with one material per part draws once.
# Usage: python3 -I zombie-complex/tools/split_glb.py <src.glb> <out dir> <id> <node-name regex> [<id> <regex> ...]
import sys, json, struct, os, re
src, out = sys.argv[1], sys.argv[2]; pairs = list(zip(sys.argv[3::2], sys.argv[4::2]))
b = open(src, 'rb').read(); l = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + l]); o = 20 + l
bl = struct.unpack('<I', b[o:o + 4])[0]; BIN = b[o + 8:o + 8 + bl]
def export(id, rx):
    j = json.loads(json.dumps(J)); R = re.compile(rx)
    par = {}
    for i, n in enumerate(j['nodes']):
        for c in n.get('children', []): par[c] = i
    keep = set(); tg = [i for i, n in enumerate(j['nodes']) if 'mesh' in n and R.search(n.get('name', ''))]
    def sub(i):
        keep.add(i)
        for c in j['nodes'][i].get('children', []): sub(c)
    for t in tg:
        sub(t); p = t
        while p in par: p = par[p]; keep.add(p)
    for i, n in enumerate(j['nodes']):
        if 'children' in n: n['children'] = [c for c in n['children'] if c in keep]
        if i not in keep: n.pop('mesh', None)
        elif 'mesh' in n and i not in tg and not any(R.search(j['nodes'][t].get('name', '')) for t in [i]):
            # a mesh on a kept ancestor that is not a target: drop it
            if i not in set(tg): n.pop('mesh', None)
    for s in j['scenes']: s['nodes'] = [r for r in s['nodes'] if r in keep]
    # merge duplicate materials
    sig = {}; remap = {}
    for i, m in enumerate(j.get('materials', [])):
        k = json.dumps({kk: v for kk, v in m.items() if kk != 'name'}, sort_keys=True)
        remap[i] = sig.setdefault(k, i)
    for m in j['meshes']:
        for p in m['primitives']:
            if 'material' in p: p['material'] = remap[p['material']]
    d = os.path.join(out, id); os.makedirs(d, exist_ok=True)
    open(os.path.join(d, id + '.bin'), 'wb').write(BIN); j['buffers'] = [{'byteLength': len(BIN), 'uri': id + '.bin'}]
    for k, im in enumerate(j.get('images', [])):
        bv = j['bufferViews'][im['bufferView']]; ext = '.png' if im.get('mimeType') == 'image/png' else '.jpg'
        fn = f'img{k}{ext}'; open(os.path.join(d, fn), 'wb').write(BIN[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])
        im.pop('bufferView'); im.pop('mimeType', None); im['uri'] = fn
    for m in j.get('materials', []): m.get('extensions', {}).pop('KHR_materials_specular', None)
    j.pop('extensionsUsed', None); j.pop('extensionsRequired', None)
    json.dump(j, open(os.path.join(d, id + '.gltf'), 'w'))
    print(id, 'targets', len(tg), 'materials used', len(set(remap.values())))
for id, rx in pairs: export(id, rx)
