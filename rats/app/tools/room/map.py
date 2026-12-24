"""Writes public/assets/room/map.json: furniture boxes, bed / desk height grids at 2 cm, walkable outline.
   python3 -I tools/room/map.py   (needs bpy's mathutils for the BVH)"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: F401  (makes mathutils importable)
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np
from glb import meshes, placed
from floorlamp import J as LAMP

APP = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
SRC = os.path.join(APP, 'assets-src')
room = meshes(f'{SRC}/bedroom.glb')
laptop = meshes(f'{SRC}/laptop.glb', placed(-2.2, 0.73, -1.62))
table = meshes(f'{SRC}/cage_table.glb', placed(-2.54, 0, 0, np.pi / 2))
FLOOR = 0.01


def tree(ms):
    v, t, off = [], [], 0
    for _, _, p, i in ms:
        v += p.tolist(); t += (i + off).tolist(); off += len(p)
    return BVHTree.FromPolygons(v, t)


def grid(tr, x0, x1, z0, z1, top, ok):
    """Straight-down rays from `top`; ok(height, normal_y) says whether a rat could stand there."""
    st = 0.02
    nx, nz = int(round((x1 - x0) / st)) + 1, int(round((z1 - z0) / st)) + 1
    h = np.full((nz, nx), np.nan)
    for k in range(nz):
        for i in range(nx):
            p, n, _, _ = tr.ray_cast(Vector((x0 + i * st, top, z0 + k * st)), Vector((0, -1, 0)), top)
            if p is not None and ok(p.y, abs(n.y)):
                h[k, i] = p.y
    # A spot next to a drop of more than 12 cm within one cell belongs to the drop, not the surface.
    out = h.copy()
    for k in range(nz):
        for i in range(nx):
            if np.isnan(h[k, i]):
                continue
            nb = h[max(0, k - 1):k + 2, max(0, i - 1):i + 2]
            if np.nanmax(nb) - h[k, i] > 0.12:
                out[k, i] = np.nan
    return {'x0': x0, 'z0': z0, 'step': st, 'nx': nx, 'nz': nz,
            'h': [None if np.isnan(v) else round(float(v), 4) for v in out.ravel()]}


by = {}
for m in room:
    by.setdefault(m[0], []).append(m)
bed_nodes = ['Plane.004', 'Scene N', 'Scene N.004', 'Scene N.005', 'Scene N.007', 'Shawl']
bed = grid(tree([m for n in bed_nodes for m in by[n]]), -1.24, 0.60, -1.74, 0.20, 1.2,
           lambda y, ny: 0.36 < y < 0.75 and ny > 0.3)
desk_nodes = ['Plane.015', 'book_softcover_01_cover45', 'magazine_01_cover22', 'Circle.010', 'Circle.007']
desk = grid(tree([m for n in desk_nodes for m in by[n]] + laptop), -2.88, -1.46, -1.93, -1.41, 1.3,
            lambda y, ny: 0.70 < y < 0.775 and ny > 0.7)


def bounds(ms):
    p = np.concatenate([m[2] for m in ms])
    return p.min(0), p.max(0)


def box(name, ms, solid=True, lo=None, hi=None):
    a, b = bounds(ms)
    a = [a[i] if lo is None or lo[i] is None else lo[i] for i in range(3)]
    b = [b[i] if hi is None or hi[i] is None else hi[i] for i in range(3)]
    return {'name': name, 'min': [round(float(x), 3) for x in a], 'max': [round(float(x), 3) for x in b], 'solid': solid}


(LX, _, LZ), FOOT = LAMP['at'], .135
round3 = lambda *v: [round(float(x), 3) for x in v]
boxes = [
    box('bed', by['Plane.004'] + by['Scene N.004'], lo=(None, 0, None), hi=(None, 0.52, None)),
    box('headboard', by['Plane.006']),
    box('desk', by['Plane.015'], lo=(None, 0, None)),
    box('desk drawers', by['Plane.017'], lo=(None, 0, None)),
    box('stool', by['Circle.008'], lo=(None, 0, None)),
    box('nightstand', by['Plane.001'], lo=(None, 0, None)),
    box('tv shelf', by['Tv shelf']),
    box('tv', by['TV']),
    box('cage table', table, lo=(None, 0, None)),
    {'name': 'cage', 'min': [-2.85, 0.80, -0.51], 'max': [-2.23, 1.27, 0.51], 'solid': True},
    box('vanity lamp', by['Circle.007'] + by['Circle.010'], solid=False),
    box('laptop', laptop, solid=False),
    box('pendant lamp', by['Hanging light'], solid=False),
    box('door', by['Door base'], solid=False),
    # The brass lamp the game builds itself (src/render/floorLamp.json).
    {'name': 'floor lamp', 'min': round3(LX - FOOT, 0, LZ - FOOT), 'max': round3(LX + FOOT, 1.505, LZ + FOOT), 'solid': True},
    # Heavy cloth hangs in front of the glass wall: the player stops at it.
    box('curtain', by['curtain'], lo=(1.43, 0, None)),
]

# Walls: wall line pulled in by the skirting. Alcove beside the cage table (x -3.58..-2.9, z 0.64..1.72).
outline = [-2.89, -1.94, 1.42, -1.94, 1.42, 1.52, -1.43, 1.52, -1.43, 1.71, -3.56, 1.71, -3.56, 0.66, -2.89, 0.66,
           *round3(-2.89, LZ + FOOT, LX + FOOT, LZ + FOOT, LX + FOOT, LZ - FOOT, -2.89, LZ - FOOT)]      # round the foot of the floor lamp
json.dump({'boxes': boxes, 'bed': bed, 'desk': desk, 'floorY': FLOOR, 'outline': outline},
          open(f'{APP}/public/assets/room/map.json', 'w'), separators=(',', ':'))
for b in boxes:
    print(b)
for n, g in (('bed', bed), ('desk', desk)):
    a = np.array([np.nan if v is None else v for v in g['h']]).reshape(g['nz'], g['nx'])
    print(n, a.shape, 'stand', int((~np.isnan(a)).sum()), 'min/max', np.nanmin(a), np.nanmax(a))
    for r in a[::6]:
        print(''.join('.' if np.isnan(v) else str(int(np.clip((v - np.nanmin(a)) / (np.nanmax(a) - np.nanmin(a) + 1e-9) * 9.99, 0, 9))) for v in r[::2]))

# Where are the walls and the mirror?
for m in by['walls'] + by['Clost doors'] + by['Window frame'] + by['Windows']:
    v, t = m[2], m[3]
    n = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); a = np.linalg.norm(n, axis=1) / 2
    n = n / (2 * a[:, None] + 1e-12); planes = {}
    for q in range(len(t)):
        ax = int(np.argmax(abs(n[q]))); k = (ax, int(np.sign(n[q][ax])), round(float(v[t[q]][:, ax].mean()), 2)); r = planes.setdefault(k, [0, np.full(3, 9.), np.full(3, -9.)])
        r[0] += a[q]; r[1] = np.minimum(r[1], v[t[q]].min(0)); r[2] = np.maximum(r[2], v[t[q]].max(0))
    if '-v' in sys.argv:
        print(m[0], m[1])
        for k, r in sorted(planes.items(), key=lambda x: -x[1][0])[:16]:
            print('  ', 'xyz'[k[0]], k[1], k[2], 'area %.2f' % r[0], r[1].round(2), r[2].round(2))
