"""Step 1 of the room build: read the source models, drop triangles nobody can ever see, group what is left by
runtime material, unwrap two light map atlases with xatlas. Writes <work>/room.npz used by bake.py and pack.py.
   python3 -I tools/room/prep.py <work dir>"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: F401
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np
import xatlas
from glb import load, local, accessor, placed
from groups import GROUPS, LAMPS, SKIP, group_of, density_of

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(os.path.join(HERE, '..', '..', 'assets-src'))
work = sys.argv[1]
os.makedirs(work, exist_ok=True)
PLACE = {'bedroom': None, 'laptop': placed(-2.2, 0.73, -1.62), 'cage_table': placed(-2.54, 0, 0.45, np.pi / 2)}


def prims(model):
    """Every primitive in world space with its material's texture transform already applied to the UVs."""
    j, b = load(f'{SRC}/{model}.glb')
    out = []

    def uv_matrix(m):
        t = m.get('pbrMetallicRoughness', {}).get('baseColorTexture') or m.get('normalTexture') or {}
        e = t.get('extensions', {}).get('KHR_texture_transform')
        if not e:
            return np.eye(3), t.get('texCoord', 0)
        (ox, oy), r, (sx, sy) = e.get('offset', [0, 0]), e.get('rotation', 0), e.get('scale', [1, 1])
        c, s = np.cos(r), np.sin(r)
        T = np.array([[1, 0, ox], [0, 1, oy], [0, 0, 1.]])
        R = np.array([[c, s, 0], [-s, c, 0], [0, 0, 1.]])
        return T @ R @ np.diag([sx, sy, 1.]), t.get('texCoord', 0)

    def walk(i, P):
        n = j['nodes'][i]
        M = P @ local(n)
        if 'mesh' in n:
            for p in j['meshes'][n['mesh']]['primitives']:
                a = p['attributes']
                mat = j['materials'][p['material']]
                v = accessor(j, b, a['POSITION']).astype(float) @ M[:3, :3].T + M[:3, 3]
                nr = accessor(j, b, a['NORMAL']).astype(float) @ np.linalg.inv(M[:3, :3])
                nr /= np.linalg.norm(nr, axis=1, keepdims=True) + 1e-12
                U, tc = uv_matrix(mat)
                uv = accessor(j, b, a[f'TEXCOORD_{tc}']).astype(float)
                uv = np.c_[uv, np.ones(len(uv))] @ U.T
                t = accessor(j, b, p['indices']).astype(np.int64).reshape(-1, 3)
                out.append(dict(model=model, node=n.get('name', '').strip(), mat=mat['name'], v=v, n=nr, uv=uv[:, :2], t=t))
        for c in n.get('children', []):
            walk(c, M)
    for r in j['scenes'][j.get('scene', 0)]['nodes']:
        walk(r, np.eye(4) if PLACE[model] is None else PLACE[model])
    return out


def orient(p, seen_from):
    """Some pieces were modelled inside out, some with mixed winding. Each connected surface gets one consistent winding, facing the
    side most of its area is seen from (seen_from: +1 front, -1 back, 0 unknown, per triangle), and normals to match."""
    t, v = p['t'], p['v']
    weld = np.unique(np.round(v, 5), axis=0, return_inverse=True)[1].reshape(-1)[t]
    edges = {}
    for i, (a, b, c) in enumerate(weld):
        for e in ((a, b), (b, c), (c, a)):
            if e[0] != e[1]: edges.setdefault((min(e), max(e)), []).append((i, e[0] < e[1]))
    near = [[] for _ in t]
    for es in edges.values():
        if len(es) == 2 and es[0][0] != es[1][0]:
            (i, x), (j, y) = es
            near[i].append((j, x != y)); near[j].append((i, x != y))
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); area = np.linalg.norm(fn, axis=1)
    turn, done = np.ones(len(t)), np.zeros(len(t), bool)
    for start in range(len(t)):
        if done[start]: continue
        done[start] = True; isle = [start]
        for i in isle:
            for j, same in near[i]:
                if not done[j]: done[j] = True; turn[j] = turn[i] if same else -turn[i]; isle.append(j)
        isle = np.array(isle)
        if (turn[isle] * seen_from[isle] * area[isle]).sum() < 0: turn[isle] *= -1
    p['t'] = np.where((turn < 0)[:, None], t[:, ::-1], t)
    acc = np.zeros_like(p['n'])
    for k in range(3): np.add.at(acc, t[:, k], fn * turn[:, None])
    back = (acc * p['n']).sum(1) < 0
    p['n'] = np.where(back[:, None], -p['n'], p['n'])
    if (turn < 0).any() or back.any(): print('oriented', p['node'], p['mat'], int((turn < 0).sum()), 'of', len(t), 'normals', int(back.sum()), 'of', len(back))


P = [p for m in PLACE for p in prims(m)]

# ── which triangles can be seen from anywhere a camera or a rat can be
occl = [p for p in P if 'curtain' not in p['node']]
V, T, own, off = [], [], [], 0
for k, p in enumerate(occl):
    V.append(p['v']); T.append(p['t'] + off); own += [(k, i) for i in range(len(p['t']))]; off += len(p['v'])
V, T = np.concatenate(V), np.concatenate(T)
bvh = BVHTree.FromPolygons(V.tolist(), T.tolist())
eyes = []
for x in np.arange(-3.45, 1.45, 0.35):
    for z in np.arange(-1.85, 1.7, 0.35):
        for y in (0.06, 0.35, 0.62, 1.0, 1.5, 2.2, 3.0):
            if z > 1.5 and not (x < -1.45): continue
            if x < -2.85 and z < 0.68: continue
            eyes.append((x, y, z))
eyes = np.array(eyes)
# Only points that can be reached from the middle of the room: a point inside the mattress would see everything inside out.
reach = np.zeros(len(eyes), bool)
queue = [int(np.argmin(np.linalg.norm(eyes - (-0.8, 1.5, 0.2), axis=1)))]; reach[queue[0]] = True
for i in queue:
    d = eyes - eyes[i]; L = np.linalg.norm(d, axis=1)
    for j in np.nonzero(~reach & (L < 1.05))[0]:
        if bvh.ray_cast(Vector(eyes[i]), Vector(d[j] / L[j]), L[j])[0] is None: reach[j] = True; queue.append(int(j))
print('eyes', len(eyes), 'reachable', int(reach.sum()))
eyes = eyes[reach]
rng = np.random.default_rng(1)
A, B, C = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
FN = np.cross(B - A, C - A); area = np.linalg.norm(FN, axis=1) / 2; FN /= 2 * area[:, None] + 1e-15
seen = np.zeros(len(T), bool)
front = np.ones(len(T))                  # +1 seen from the side its winding faces, -1 from behind
rounds = 3 + np.minimum(80, area / 0.02 ** 2).astype(int)      # big triangles get many sample points
for r in range(rounds.max()):
    todo = np.nonzero(~seen & (rounds > r))[0]
    if not len(todo): continue
    w = rng.dirichlet((1.2, 1.2, 1.2), len(todo)) if r else np.full((len(todo), 3), 1 / 3)
    pt = w[:, :1] * A[todo] + w[:, 1:2] * B[todo] + w[:, 2:] * C[todo]
    for q, i in enumerate(todo):
        d = eyes - pt[q]
        L = np.sqrt((d * d).sum(1))
        side = (d @ FN[i]) / L
        cand = np.nonzero(np.abs(side) > 0.03)[0]
        cand = cand[np.argsort(L[cand] + rng.random(len(cand)) * 1.5)][:60 if r else 40]
        for e in cand:
            u = d[e] / L[e]
            o = pt[q] + FN[i] * np.sign(side[e]) * 2e-4
            if bvh.ray_cast(Vector(o), Vector(u), L[e])[0] is None:
                seen[i] = True; front[i] = np.sign(side[e])
                break
print('triangles', len(T), 'seen', int(seen.sum()), 'area seen %.1f of %.1f m2' % (area[seen].sum(), area.sum()))
vis = [np.zeros(len(p['t']), bool) for p in occl]
side_of = [np.ones(len(p['t'])) for p in occl]
for (k, i), s, f in zip(own, seen, front):
    vis[k][i] = s; side_of[k][i] = f
for p, m, f in zip(occl, vis, side_of):
    # Keep whole small objects: holes in them would show in reflections and shadows.
    p['vis'] = m if m.mean() < 0.97 else np.ones_like(m)
    orient(p, np.where(m, f, 0))
for p in P:
    if 'vis' not in p:
        p['vis'] = np.ones(len(p['t']), bool)


def compact(p, keep):
    t = p['t'][keep]
    used, inv = np.unique(t, return_inverse=True)
    return dict(p, v=p['v'][used], n=p['n'][used], uv=p['uv'][used], t=inv.reshape(-1, 3))


baked, loose, hidden = {}, {}, []
for p in P:
    g = group_of(p)
    if g in SKIP:
        loose.setdefault(g, []).append(p); continue
    q = compact(p, p['vis'])
    if len(q['t']):
        baked.setdefault(g, []).append(q)
    if not p['vis'].all():
        hidden.append(compact(p, ~p['vis']))

# ── light map layout
from flatpack import flat_atlas

out = {}


def put(g, q, vm, idx, uv1, **extra):
    out.setdefault(g, []).append(dict(v=q['v'][vm], n=q['n'][vm], uv=q['uv'][vm], uv1=uv1, t=idx.astype(np.int64), mat=q['mat'], node=q['node'], **{k: x for k, x in extra.items()}))


parts = [(g, q) for g, qs in baked.items() if GROUPS[g]['atlas'] == 0 for q in qs]
for (g, q), (vm, idx, uv1, base) in zip(parts, flat_atlas(parts, density_of, 2048)):
    put(g, q, vm, idx, uv1, base=base)

parts = [(g, q) for g, qs in baked.items() if GROUPS[g]['atlas'] == 1 for q in qs]


def pack(tpu):
    at = xatlas.Atlas()
    for g, q in parts:
        at.add_mesh((q['v'] * density_of(q)).astype(np.float32), q['t'].astype(np.uint32), q['n'].astype(np.float32))
    co = xatlas.ChartOptions(); co.max_iterations = 3; co.normal_deviation_weight = 1.0; co.max_cost = 6.0; co.straightness_weight = 3.0
    po = xatlas.PackOptions(); po.padding = 4; po.texels_per_unit = tpu; po.bilinear = True; po.create_image = False
    po.rotate_charts = True; po.bruteForce = False; po.resolution = 0
    at.generate(co, po)
    return at


lo, hi, best = 60, 420, None
for _ in range(7):
    mid = (lo + hi) / 2
    at = pack(mid)
    if max(at.width, at.height) <= 2048: lo, best = mid, (at, mid)
    else: hi = mid
at, tpu = best
print('atlas 1 parts', len(parts), 'charts', at.chart_count, 'size', at.width, at.height, 'texels/m %.0f' % tpu, 'use %.2f' % at.get_utilization(0))
for i, (g, q) in enumerate(parts):
    vm, idx, uv1 = at[i]
    put(g, q, vm, idx, uv1 * [at.width / 2048, at.height / 2048], base=q['n'][vm])


def merge(qs):
    o, r = 0, dict(v=[], n=[], base=[], uv=[], uv1=[], t=[], m=[])
    for q in qs:
        for k in ('v', 'n', 'uv'):
            r[k].append(q[k])
        r['base'].append(q.get('base', q['n']))
        r['uv1'].append(q.get('uv1', np.zeros((len(q['v']), 2))))
        r['t'].append(q['t'] + o); r['m'] += [q['mat']] * len(q['t']); o += len(q['v'])
    return {k: np.concatenate(v) if k != 'm' else np.array(v) for k, v in r.items()}


save = {}
for kind, d in (('baked', out), ('loose', loose), ('hidden', {'all': hidden})):
    for g, qs in d.items():
        m = merge(qs)
        print(kind, g, 'tris', len(m['t']), 'verts', len(m['v']))
        for k, v in m.items():
            save[f'{kind}/{g}/{k}'] = v
np.savez_compressed(f'{work}/room.npz', **save)
