# The shared picture of the traffic cars (tools/pack_traffic.mjs): body maps of the car pack (alpha: paint), its lamps, the
# truck's parts of the Yokohama map's vehicle picture, a white patch.   python3 tools/pack_traffic_tex.py <the same folder, with veh.png>
import sys, json, struct, io, os
from PIL import Image
src = sys.argv[1]; A = json.load(open(f'{src}/atlas.json')); d = open(f'{src}/traffic-pack.glb', 'rb').read(); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n]); B = d[28 + n:]
def pic(mat):
    t = next(m for m in j['materials'] if m['name'] == mat)['pbrMetallicRoughness']['baseColorTexture']['index']; bv = j['bufferViews'][j['images'][j['textures'][t]['extensions']['EXT_texture_webp']['source']]['bufferView']]
    o = bv.get('byteOffset', 0); return Image.open(io.BytesIO(B[o:o + bv['byteLength']])).convert('RGBA')
im = Image.new('RGBA', (A['AW'], A['AH']), (255, 255, 255, 255)); v = Image.open(f'{src}/veh.png').convert('RGBA'); W, H = v.size
P = {k: pic(f'body_{k}') for k in ('minivan', 'pickup', 'sedan', 'suv')}; P['optics'] = pic('optics_head'); P['veh'] = v.crop((int(W * .3125), 0, int(W * .75), H // 2))
for k, p in P.items():
    x, y, w, h = A['rect'][k]; im.paste(p.resize((w, h), Image.LANCZOS) if p.size != (w, h) else p, (x, y))
here = os.path.dirname(os.path.abspath(__file__))
for q, s in (('hi', 1), ('lo', 2)):   # colour and mask are scaled apart (no premultiplying)
    c, a = im.convert('RGB'), im.getchannel('A'); o = Image.merge('RGBA', (*c.resize((im.width // s, im.height // s), Image.BOX).split(), a.resize((im.width // s, im.height // s), Image.BOX)))
    f = f'{here}/../assets/tex/{q}/traffic.webp'; o.save(f, quality=86, alpha_quality=90, exact=True, method=6); print(f, os.path.getsize(f) >> 10, 'KB')
