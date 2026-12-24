"""Step 3a: geometry and textures -> <work>/pack/room.glb (uncompressed; pack.mjs compresses it).
   python3 -I tools/room/pack.py <work dir>"""
import io, json, os, struct, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from glb import load
from groups import GROUPS

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(os.path.join(HERE, '..', '..', 'assets-src'))
work = sys.argv[1]
os.makedirs(f'{work}/pack', exist_ok=True)
D = np.load(f'{work}/room.npz')
COLS = ('v', 'n', 'base', 'uv', 'uv1', 't', 'm')
HID = {k: D[f'hidden/all/{k}'] for k in COLS}
RINGS = dict(sheet=99, pillow=2, blanket=3, weave=2, velvet=2, moulding=1, wall=1, rug=1)
key = lambda v: [tuple(x) for x in np.round(v * 2e4).astype(int)]


def get(kind, g):
    q = {k: D[f'{kind}/{g}/{k}'].copy() for k in COLS}
    return mend(q, RINGS[g], GROUPS[g]['atlas']) if kind == 'baked' and g in RINGS else q


def mend(q, rings, atlas):
    """The visibility test drops a few slivers deep in folds that a grazing look still finds. Triangles that were left out but touch
    what is kept come back, lit like the brightest point they touch. The whole sheet comes back: it shows through chinks in the blanket."""
    day = np.load(f'{work}/clean_day{atlas}.npy')[..., 1]
    px = np.minimum((q['uv1'] * len(day)).astype(int), len(day) - 1); lit = day[px[:, 1], px[:, 0]]
    at = {}
    for i, k in enumerate(key(q['v'])):
        if k not in at or lit[i] > lit[at[k]]: at[k] = i
    mats, new = set(q['m']), []
    todo = [i for i in range(len(HID['t'])) if HID['m'][i] in mats]
    hk = key(HID['v'])
    for _ in range(rings):
        got, left = [], []
        for i in todo:
            src = max((at[hk[j]] for j in HID['t'][i] if hk[j] in at), key=lambda x: lit[x], default=None)
            (left.append(i) if src is None else got.append((i, src)))
        for i, src in got:
            new.append((i, src))
            for j in HID['t'][i]: at.setdefault(hk[j], src)
        todo = left
    if not new: return q
    t, src = HID['t'][[i for i, _ in new]], np.array([s for _, s in new]).repeat(3)
    j = t.ravel()
    add = dict(v=HID['v'][j], n=HID['n'][j], uv=HID['uv'][j], base=q['base'][src], uv1=q['uv1'][src], t=np.arange(len(j)).reshape(-1, 3), m=HID['m'][[i for i, _ in new]])
    print('mended', len(new), 'triangles')
    return join([q, add])


SRCS = {m: load(f'{SRC}/{m}.glb') for m in ('bedroom', 'laptop', 'cage_table')}


def tex(model, mat, slot):
    j, b = SRCS[model]
    m = next(m for m in j['materials'] if m['name'] == mat)
    t = m.get('normalTexture') if slot == 'n' else m['pbrMetallicRoughness']['baseColorTexture' if slot == 'b' else 'metallicRoughnessTexture']
    im = j['images'][j['textures'][t['index']]['source']]
    bv = j['bufferViews'][im['bufferView']]
    return Image.open(io.BytesIO(b[bv.get('byteOffset', 0):][:bv['byteLength']])).convert('RGB')


def per_vertex(q, table):
    """One colour per vertex from the source material of its triangles."""
    c = np.ones((len(q['v']), 3))
    for name, rgb in table.items():
        c[q['t'][q['m'] == name].ravel()] = rgb
    return c


def join(qs):
    o, r = 0, {}
    keys = [k for k in qs[0] if k not in ('t', 'm')]
    for k in keys: r[k] = np.concatenate([q[k] for q in qs])
    r['t'] = np.concatenate([q['t'] + s for q, s in zip(qs, np.cumsum([0] + [len(q['v']) for q in qs[:-1]]))])
    r['m'] = np.concatenate([q['m'] for q in qs])
    return r


meshes, images = {}, {}
lin = lambda s: tuple((np.array(s) / 255.) ** 2.2)

# ── the shell: one paint material, tint per vertex (walls, mouldings) and one for joinery
wall, mould = get('baked', 'wall'), get('baked', 'moulding')
meshes['wall'] = wall
meshes['moulding'] = mould
meshes['joinery'] = get('baked', 'joinery')
meshes['floor'] = get('baked', 'floor')
images['floor_b'], images['floor_n'], images['floor_r'] = (tex('bedroom', 'g_Floor', k) for k in 'bnr')

# ── bedding: one linen material, tint per vertex; the weave repeats every 5 cm of cloth
sheet, pillow, blanket, weave = (get('baked', g) for g in ('sheet', 'pillow', 'blanket', 'weave'))


def lend(cloths, under):
    """The simplified layers of folded cloth meet with hair cracks, and through them the underside of the layer, baked black, showed as
    dark dashes. A dark triangle whose face lies against another layer can only be seen through such a crack, so it takes the
    light of the nearest cloth that is lit."""
    import bpy  # noqa: F401  (brings mathutils)
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    from scipy.spatial import cKDTree
    all_ = join([*cloths, under])
    v, t = all_['v'], all_['t']
    day = np.load(f'{work}/clean_day1.npy')[..., 1]
    uv1, mid = all_['uv1'][t].mean(1), v[t].mean(1)
    lit = day[(uv1[:, 1] * len(day)).astype(int), (uv1[:, 0] * len(day)).astype(int)]
    dark = lit < .35 * np.median(lit)
    bright = np.nonzero(lit > .5 * np.median(lit))[0]
    near = cKDTree(mid[bright])
    dark[sum(len(q['t']) for q in cloths):] = False
    tree = BVHTree.FromPolygons(v.tolist(), t.tolist())
    W = np.array([(1, 1, 1), (4, 1, 1), (1, 4, 1), (1, 1, 4), (3, 3, 1), (1, 3, 3), (3, 1, 3)], float); W /= W.sum(1, keepdims=True)
    take = {}
    for i in np.nonzero(dark)[0]:
        n = all_['n'][t[i]].mean(0); n /= np.linalg.norm(n) + 1e-9
        open_ = sum(tree.ray_cast(Vector(p + n * 6e-5), Vector(n), .015)[2] is None for p in W @ v[t[i]])
        if open_ > (3 if n[1] < -.7 else 0): continue  # an underside on the bed is never looked at from below
        far, j = near.query(mid[i])
        if far < .3: take[int(i)] = uv1[bright[j]]
    o = 0
    for q in cloths:
        k = [i for i in take if o <= i < o + len(q['t'])]; o += len(q['t'])
        if not k: continue
        rows = np.array(k) - (o - len(q['t'])); j = q['t'][rows].ravel(); base = len(q['v'])
        uv1 = np.repeat([take[i] for i in k], 3, 0)
        for c in ('v', 'n', 'base', 'uv'): q[c] = np.r_[q[c], q[c][j]]
        q['uv1'] = np.r_[q['uv1'], uv1]
        q['t'][rows] = np.arange(len(j)).reshape(-1, 3) + base
    print('covered folds relit', len(take))


lend([pillow, blanket, weave], sheet)


def rounded(q, longest, rounds=2):
    """Splits every edge of folded cloth longer than `longest` and bends the new points out along the normals at its ends (the curve a PN
    triangle gives), so folds are round where the simplified model had flat facets and straight creases."""
    for _ in range(rounds):
        v, t = q['v'], q['t']
        weld = np.unique(np.round(v, 5), axis=0, return_inverse=True)[1].reshape(-1)
        fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
        # One normal per place, whatever the seams: both sides of an edge must bend it the same way.
        acc = np.zeros((weld.max() + 1, 3))
        for k in range(3): np.add.at(acc, weld[t[:, k]], fn)
        n = (acc / (np.linalg.norm(acc, axis=1, keepdims=True) + 1e-12))[weld]
        E = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
        long_ = np.linalg.norm(v[E[:, 0]] - v[E[:, 1]], axis=1) > longest
        und = np.sort(E[long_], 1); uniq, inv = np.unique(und, axis=0, return_inverse=True)
        a, b = uniq.T; d = v[b] - v[a]
        bend = ((d * n[b]).sum(1)[:, None] * n[b] - (d * n[a]).sum(1)[:, None] * n[a]) / 8
        flat = (n[a] * n[b]).sum(1) < .2                              # a hem or a hard fold stays where it is
        bend[flat] = 0
        mid = {k: (q[k][a] + q[k][b]) / 2 for k in q if k not in ('t', 'm')}
        mid['v'] = mid['v'] + bend
        for k in ('n', 'base'): mid[k] /= np.linalg.norm(mid[k], axis=1, keepdims=True) + 1e-12
        at = np.full(len(E), -1); at[long_] = inv.reshape(-1) + len(v)
        m0, m1, m2 = at.reshape(3, -1)
        T, M = [], []
        for i, (x, y, z) in enumerate(t):
            p, r, s = m0[i], m1[i], m2[i]; c = sum(int(k >= 0) for k in (p, r, s))
            if c == 0: new = [(x, y, z)]
            elif c == 3: new = [(x, p, s), (p, y, r), (s, r, z), (p, r, s)]
            else:
                while not (p >= 0 and (c == 1 or r >= 0)): x, y, z, p, r, s = y, z, x, r, s, p
                new = [(x, p, z), (p, y, z)] if c == 1 else [(p, y, r), (x, p, r), (x, r, z)]
            T += new; M += [q['m'][i]] * len(new)
        q = dict(q, **{k: np.concatenate([q[k], mid[k]]) for k in mid}, t=np.array(T), m=np.array(M))
    v, t = q['v'], q['t']
    weld = np.unique(np.round(v, 5), axis=0, return_inverse=True)[1].reshape(-1)
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); acc = np.zeros((weld.max() + 1, 3))
    for k in range(3): np.add.at(acc, weld[t[:, k]], fn)
    n = acc[weld] / (np.linalg.norm(acc[weld], axis=1, keepdims=True) + 1e-12)
    # The model's own normals where they agree with the surface as it now is.
    q['n'] = np.where(((n * q['n']).sum(1) > .3)[:, None], n * .7 + q['n'] * .3, q['n'])
    q['n'] /= np.linalg.norm(q['n'], axis=1, keepdims=True) + 1e-12
    print('rounded to', len(t), 'triangles')
    return q


def soften(q, times=6):
    """Creases of the thrown cloth were sharp as in folded paper. Its points move toward the mean of their neighbours and half-way back (Taubin's
    smoothing keeps the size), hems along the hem only, and the normals follow."""
    v, t = q['v'].copy(), q['t']
    weld = np.unique(np.round(v, 5), axis=0, return_inverse=True)[1].reshape(-1); n = weld.max() + 1
    p = np.zeros((n, 3)); p[weld] = v
    E = np.sort(weld[np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])], 1); E = E[E[:, 0] != E[:, 1]]
    uniq, used = np.unique(E, axis=0, return_counts=True)
    hem = np.zeros(n, bool); hem[uniq[used == 1].ravel()] = True
    keep = (used == 1) | ~(hem[uniq[:, 0]] & hem[uniq[:, 1]])
    a, b = uniq[keep].T; rim = used[keep] == 1
    to_a, to_b = ~hem[a] | rim, ~hem[b] | rim                     # a point of the hem listens to the hem alone
    count = np.zeros(n); np.add.at(count, a[to_a], 1); np.add.at(count, b[to_b], 1)
    was = p.copy()
    for k in range(times * 2):
        s = np.zeros((n, 3)); np.add.at(s, a[to_a], p[b[to_a]]); np.add.at(s, b[to_b], p[a[to_b]])
        p += (.55 if k % 2 == 0 else -.4) * np.where(count[:, None] > 0, s / np.maximum(count, 1)[:, None] - p, 0)
    off = p - was; far = np.linalg.norm(off, axis=1, keepdims=True)
    p = was + off * np.minimum(1, .012 / np.maximum(far, 1e-9))   # never through what lies under it
    q['v'] = p[weld]
    fn = np.cross(q['v'][t[:, 1]] - q['v'][t[:, 0]], q['v'][t[:, 2]] - q['v'][t[:, 0]]); acc = np.zeros((n, 3))
    for k in range(3): np.add.at(acc, weld[t[:, k]], fn)
    m = acc[weld] / (np.linalg.norm(acc[weld], axis=1, keepdims=True) + 1e-12)
    q['n'] = np.where(((m * q['n']).sum(1) < 0)[:, None], -m, m)
    print('softened by up to %.1f mm, %.1f mm in the mean' % (far.max() * 1000, far.mean() * 1000))
    return q


def cloth_uv(q, period):
    """The sheet and the white pillows have no usable texture scale: planar-map them from their own surface."""
    n = np.abs(q['n'])
    ax = n.argmax(1)
    p = q['v']
    uv = np.where((ax == 1)[:, None], p[:, [0, 2]], np.where((ax == 0)[:, None], p[:, [2, 1]], p[:, [0, 1]]))
    q['uv'] = uv / period


def uv_period(q):
    a, b, c = (q['v'][q['t'][:, i]] for i in range(3)); u, v, w = (q['uv'][q['t'][:, i]] for i in range(3))
    A = np.linalg.norm(np.cross(b - a, c - a), axis=1).sum()
    U = np.abs((v - u)[:, 0] * (w - u)[:, 1] - (v - u)[:, 1] * (w - u)[:, 0]).sum()
    return (A / max(U, 1e-9)) ** .5


for n, q in (('sheet', sheet), ('pillow', pillow), ('blanket', blanket), ('weave', weave), ('floor', meshes['floor']), ('velvet', get('baked', 'velvet')), ('rug', get('baked', 'rug')), ('wood', get('baked', 'wood')), ('marble', get('baked', 'marble'))):
    print('texture period', n, '%.3f m' % uv_period(q))
for q, c in ((sheet, (.86, .85, .83)), (pillow, (.84, .81, .77)), (blanket, lin((232, 210, 186))), (weave, lin((206, 205, 202)))):
    q['c'] = np.tile(c, (len(q['v']), 1))
meshes['sheet'] = sheet                                    # smooth percale, no weave texture
del sheet['c']
b_, p_, w_ = rounded(blanket, .045, 1), pillow, soften(rounded(weave, .028))
s = uv_period(pillow) / max(uv_period(weave), 1e-6)
if s > 3 or s < .3: pillow['uv'] *= s
meshes['linen'] = join([b_, p_, w_])
grey = tex('bedroom', 'g_Vail', 'b').convert('L')
g = np.asarray(grey, float); images['linen_b'] = Image.fromarray(np.uint8(np.clip(g / g.mean() * 236, 0, 255))).convert('RGB')
images['linen_n'] = tex('bedroom', 'g_Vail', 'n')

for g in ('velvet', 'wood', 'marble', 'rug', 'table'):
    meshes[g] = get('baked', g)
images['velvet_n'] = tex('bedroom', 'g_Red_Fabric', 'n')
images['wood_b'], images['wood_r'] = tex('bedroom', 'g_Wood', 'b'), tex('bedroom', 'g_Wood', 'r')
images['marble_b'] = tex('bedroom', 'g_black marble', 'b')
images['rug_b'], images['rug_n'] = tex('bedroom', 'g_Rug', 'b'), tex('bedroom', 'g_Rug', 'n')
images['table_b'], images['table_n'], images['table_r'] = (tex('cage_table', 'wooden_table_02', k) for k in 'bnr')
meshes['lacquer'] = get('baked', 'lacquer')
gold = get('loose', 'gold'); gold['c'] = per_vertex(gold, {'g_Glold': (.86, .68, .42), 'g_TV steel': (.62, .63, .64)}); meshes['metal'] = gold
meshes['black'] = get('baked', 'black')

# ── books and magazines share one 2 x 2 atlas
pr = get('baked', 'print')
names = ['g_book_hardcover_01_cover83', 'g_book_softcover_01_cover45', 'g_magazine_01_cover22', 'g_magazine_01_cover50']
at = Image.new('RGB', (1024, 1024))
for i, n in enumerate(names):
    at.paste(tex('bedroom', n, 'b').resize((512, 512), Image.LANCZOS), (i % 2 * 512, i // 2 * 512))
    vi = np.unique(pr['t'][pr['m'] == n])
    pr['uv'][vi] = (np.clip(pr['uv'][vi], .002, .998) + [i % 2, i // 2]) / 2
meshes['print'], images['print_b'] = pr, at

# ── laptop: body and lid share a 2 x 1 atlas; the display itself becomes one quad with 0..1 UVs
body, lid = get('loose', 'laptop'), get('loose', 'screen')
v, t = lid['v'], lid['t']
fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); ar = np.linalg.norm(fn, axis=1) / 2
cu = lid['uv'][t].mean(1)
front = (cu[:, 0] < .53) & (cu[:, 1] > .08) & (cu[:, 1] < .48)          # the picture area of the lid texture
k = np.nonzero(front)[0][np.argsort(-ar[front])]
print('display triangles', len(k), 'area', ar[k].sum(), 'uv', lid['uv'][t[k]].reshape(-1, 2).min(0), lid['uv'][t[k]].reshape(-1, 2).max(0))
n = fn[k[0]] / np.linalg.norm(fn[k[0]])
k = np.array([i for i in k if ar[i] > 1e-4 and fn[i] @ n / (2 * ar[i]) > .9999 and abs((v[t[i, 0]] - v[t[k[0], 0]]) @ n) < 1e-4])
pts = v[np.unique(t[k])]
uvs = lid['uv'][np.unique(t[k])]
# Least squares: position as a linear function of the picture's UV, then evaluate at the picture's corners.
A = np.c_[uvs, np.ones(len(uvs))]
M = np.linalg.lstsq(A, pts, rcond=None)[0]
print('fit error', np.abs(A @ M - pts).max())
PIC = json.load(open(f'{HERE}/screen_uv.json'))              # picture rectangle inside the lid texture
# The picture is stored upside down: its bottom right corner is the screen's top left.
c = np.array([(PIC['u1'], PIC['v1']), (PIC['u0'], PIC['v1']), (PIC['u0'], PIC['v0']), (PIC['u1'], PIC['v0'])])
q = np.c_[c, np.ones(4)] @ M
qn = np.cross(q[1] - q[0], q[2] - q[0]); qn /= np.linalg.norm(qn)
if qn[2] < 0: qn = -qn
q += qn * 0.0004
order = [(0, 2, 1), (0, 3, 2)]
if np.dot(np.cross(q[2] - q[0], q[1] - q[0]), qn) < 0: order = [(0, 1, 2), (0, 2, 3)]
meshes['display'] = dict(v=q, n=np.tile(qn, (4, 1)), uv=np.array([(0, 0), (1, 0), (1, 1), (0, 1)], float), uv1=np.zeros((4, 2)), t=np.array(order), m=np.array(['d'] * 2))
print('display', q.round(4).tolist(), 'normal', qn.round(3), 'size', np.linalg.norm(q[1] - q[0]), np.linalg.norm(q[3] - q[0]))
body['uv'] = np.clip(body['uv'], 0, 1) * [.5, 1]; lid['uv'] = np.clip(lid['uv'], 0, 1) * [.5, 1] + [.5, 0]
meshes['laptop'], meshes['lid'] = body, lid
for s in 'bnr':
    a = Image.new('RGB', (2048, 1024)); a.paste(tex('laptop', 'laptop14_body.001_Baked', s), (0, 0)); a.paste(tex('laptop', 'laptop14_screen.001_Baked', s), (1024, 0)); images[f'laptop_{s}'] = a

for g in ('lamp_pendant', 'lamp_ceiling', 'lamp_vanity', 'curtain', 'sheer', 'mirror', 'tvglass'):
    meshes[g] = get('loose', g)
from drape import part
meshes['curtain'] = part(meshes['curtain'])
for g in ('curtain', 'sheer'): print(g, 'uv range', meshes[g]['uv'].min(0), meshes[g]['uv'].max(0))

# ── write
js = dict(asset=dict(version='2.0', generator='rats room pack'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[], textures=[], images=[], samplers=[dict(wrapS=10497, wrapT=10497)])
buf = bytearray()


def view(data, target=None):
    while len(buf) % 4: buf.append(0)
    js['bufferViews'].append(dict(buffer=0, byteOffset=len(buf), byteLength=len(data), **({'target': target} if target else {})))
    buf.extend(data)
    return len(js['bufferViews']) - 1


def acc(a, typ, ct, target):
    x = dict(bufferView=view(a.tobytes(), target), componentType=ct, count=len(a), type=typ)
    if typ == 'VEC3' and ct == 5126 and target == 34962: x['min'], x['max'] = a.min(0).tolist(), a.max(0).tolist()
    if typ == 'SCALAR': x['count'] = a.size
    js['accessors'].append(x)
    return len(js['accessors']) - 1


ti = {}
for n, im in images.items():
    b = io.BytesIO(); im.save(b, 'PNG')
    js['images'].append(dict(name=n, mimeType='image/png', bufferView=view(b.getvalue())))
    js['textures'].append(dict(source=len(js['images']) - 1, sampler=0)); ti[n] = len(js['textures']) - 1
for n, q in meshes.items():
    m = dict(name=n, pbrMetallicRoughness={})
    k = {'lid': 'laptop'}.get(n, n)
    if f'{k}_b' in ti: m['pbrMetallicRoughness']['baseColorTexture'] = dict(index=ti[f'{k}_b'])
    if f'{k}_r' in ti: m['pbrMetallicRoughness']['metallicRoughnessTexture'] = dict(index=ti[f'{k}_r'])
    if f'{k}_n' in ti: m['normalTexture'] = dict(index=ti[f'{k}_n'])
    js['materials'].append(m)
    f = lambda a: a.astype(np.float32)
    at = dict(POSITION=acc(f(q['v']), 'VEC3', 5126, 34962), NORMAL=acc(f(q['n']), 'VEC3', 5126, 34962))
    if any(x in m or x in m['pbrMetallicRoughness'] for x in ('normalTexture', 'baseColorTexture')) or n in ('display', 'curtain', 'sheer'):
        at['TEXCOORD_0'] = acc(f(q['uv']), 'VEC2', 5126, 34962)
    if q['uv1'].any(): at['TEXCOORD_1'] = acc(f(q['uv1']), 'VEC2', 5126, 34962)
    if n in ('wall', 'moulding', 'joinery', 'print'):
        # Normal the baked light was gathered for: the wall behind the relief.
        b8 = np.c_[np.round(q['base'] * 127), np.zeros(len(q['v']))].astype(np.int8)
        at['_BASE'] = acc(b8, 'VEC4', 5120, 34962); js['accessors'][at['_BASE']]['normalized'] = True
    if 'c' in q: at['COLOR_0'] = acc(f(q['c']), 'VEC3', 5126, 34962)
    js['meshes'].append(dict(name=n, primitives=[dict(attributes=at, indices=acc(q['t'].astype(np.uint32).ravel(), 'SCALAR', 5125, 34963), material=len(js['materials']) - 1)]))
    js['nodes'].append(dict(name=n, mesh=len(js['meshes']) - 1)); js['scenes'][0]['nodes'].append(len(js['nodes']) - 1)
while len(buf) % 4: buf.append(0)
js['buffers'] = [dict(byteLength=len(buf))]
h = json.dumps(js, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
with open(f'{work}/pack/room.glb', 'wb') as fo:
    fo.write(struct.pack('<4sII', b'glTF', 2, 28 + len(h) + len(buf)) + struct.pack('<I4s', len(h), b'JSON') + h + struct.pack('<I4s', len(buf), b'BIN\0') + buf)
print('tris', sum(len(q['t']) for q in meshes.values()), 'bytes', os.path.getsize(f'{work}/pack/room.glb'))
