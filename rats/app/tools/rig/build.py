"""Rat body build, step 1 of 2: python3 tools/rig/build.py <work dir>   (needs numpy, scipy, numba, pillow)
Reads assets-src/street_rat.glb and writes raw parts, texture PNGs and rig.json into the work dir; pack.mjs makes the GLBs."""
import json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from PIL import Image
import eyes, mesh, morphs, mouth, pose, shape, skeleton, surface, textures, weights, whiskers, rigdata

MORPHS = ['blink_l', 'blink_r', 'pup', 'fat', 'thin', 'belly', 'newborn']
LIDS = {'0': 6, '1': 4, '2': 2}                                # lid rows per level of detail


class Out:
    """Collects typed arrays into one binary with a JSON index."""

    def __init__(self):
        self.blob, self.index, self.at = [], {}, 0

    def put(self, name, a, kind):
        a = np.ascontiguousarray(a, kind)
        self.index[name] = dict(at=self.at, n=int(a.size), type={'<f4': 'f32', '<u4': 'u32', '|u1': 'u8', '<u2': 'u16'}[a.dtype.str])
        raw = a.tobytes(); raw += b'\0' * (-len(raw) % 4)
        self.blob.append(raw); self.at += len(raw)

    def part(self, name, P, N, T, W, morph, uv=None, color=None, strand=None, lock=None, extra=()):
        """morph: list of (dP, dN or None) in the order of MORPHS + extra."""
        assert len(P) == len(N) == len(W) and T.max() < len(P), name
        order = np.argsort(-W, 1)[:, :4]
        w = np.take_along_axis(W, order, 1)
        self.put(f'{name}.position', P, '<f4'); self.put(f'{name}.normal', N, '<f4'); self.put(f'{name}.index', T, '<u4')
        self.put(f'{name}.joints', np.where(w > 0, order, 0), '|u1'); self.put(f'{name}.weights', w / w.sum(1, keepdims=True), '<f4')
        if uv is not None: self.put(f'{name}.uv', uv, '<f4')
        if color is not None: self.put(f'{name}.color', color, '<f4')
        if strand is not None: self.put(f'{name}.strand', strand, '<f4')
        if lock is not None: self.put(f'{name}.lock', lock, '|u1')
        for k, (dP, dN) in zip(MORPHS + list(extra), morph):
            self.put(f'{name}.{k}.position', dP, '<f4')
            self.put(f'{name}.{k}.normal', np.zeros_like(P) if dN is None else dN, '<f4')


def mirror(a):
    return a * [-1, 1, 1]


def main(work):
    os.makedirs(work, exist_ok=True)
    rat = mesh.Rat(os.path.join(HERE, '../../assets-src/street_rat.glb'))
    shape.living(rat)
    eye, R = eyes.fit(rat)
    names, par, J, tip = skeleton.build(rat, eye)
    I = {k: i for i, k in enumerate(names)}
    W, f = weights.build(rat, names, J, tip)
    shapes = morphs.Shapes(rat, W, names, J, f)
    N = shapes.N
    normals = lambda P: morphs.Shapes._normals(P, rat.T)
    body = {k: getattr(shapes, k)() for k in MORPHS[2:]}
    lid = {k: eyes.lids(rat, eye, R, rows) for k, rows in LIDS.items()}
    body['blink_l'] = lid['0']['around']; body['blink_r'] = mirror(body['blink_l'][rat.mir])
    dN = {k: normals(rat.P + body[k]) - N for k in MORPHS}
    out = Out()

    # ── skin
    inv, P, uv, T = rat.inv, rat.pos, rat.uv, rat.tri
    lock = np.zeros(rat.n, bool); lock[f['lips']] = lock[f['socket']] = lock[lid['0']['rim']] = lock[rat.mir[lid['0']['rim']]] = True
    # close the socket left by the source's lower tooth with a fan
    ring = f['socket']; loop = list(ring)
    plug = [len(P), len(P) + 1]
    split = {}                                                  # welded -> render vertex, for each half of the lip island
    for i in np.where(np.isin(inv, ring))[0]:
        split[(int(inv[i]), int(rat.isl[i]))] = i
    fan = []
    for a, b in zip(loop, loop[1:] + loop[:1]):
        h = 0 if (a, mesh.LIPS[0]) in split and (b, mesh.LIPS[0]) in split else 1
        fan.append((split[(b, mesh.LIPS[h])], split[(a, mesh.LIPS[h])], plug[h]))
    ext = lambda v, avg: np.vstack([v, [avg, avg]])
    ringmean = lambda v: v[ring].mean(0)
    uv = np.vstack([uv, [np.mean([uv[split[k]] for k in split if k[1] == i], axis=0) for i in mesh.LIPS]])
    P = ext(P, ringmean(rat.P)); T = np.vstack([T, fan])
    out.part('body', P, ext(N[inv], ringmean(N) / np.linalg.norm(ringmean(N))), T, ext(W[inv], ringmean(W)),
             [(ext(body[k][inv], ringmean(body[k])), ext(dN[k][inv], ringmean(dN[k]))) for k in MORPHS], uv=uv,
             lock=np.r_[lock[inv], True, True])

    # ── lids: per level of detail, sharing the rim vertices of the skin
    skin_tris = ~np.isin(rat.isl[rat.tri[:, 0]], [mesh.SOCKET['l'], mesh.SOCKET['r']])
    head_vertex = {int(inv[i]): i for i in range(len(inv)) if rat.isl[i] in (8, 9)}
    ring_uv = lambda v: np.array([rat.uv[head_vertex[int(i)]] for i in v])
    around = lambda a: (np.roll(a, 1, 0) + 2 * a + np.roll(a, -1, 0)) / 4                  # even out neighbours along the lid edge
    for level, L in lid.items():
        n = len(L['rest'])
        nor = L['normal']
        head = np.zeros((2 * n, len(names))); head[:, I['head']] = 1
        side = lambda tri, flip: np.array([[(-1 - head_vertex[int(rat.mir[~v] if flip else ~v)]) if v < 0 else v + n * flip for v in (q[::-1] if flip else q)] for q in tri])
        j, f_in = L['look'][:, 0].astype(int), L['look'][:, 1:]
        uvs = []
        for flip, want in ((False, 1), (True, -1)):
            probe = mirror(L['probe']) if flip else L['probe']
            t, b, _ = surface.closest(rat.P, rat.T, probe, skin_tris & ((rat.P[rat.T, 0] * want).min(1) > 0))
            step = (rat.uv[rat.tri[t]] * b[..., None]).sum(1) - ring_uv(rat.mir[L['rim']] if flip else L['rim'])
            step = around(around(step))
            uvs.append(ring_uv(rat.mir[L['rim']] if flip else L['rim'])[j] + step[j] * f_in * 1.5)
        d = L['shut'] - L['rest']; z = np.zeros_like(d)
        near = {k: body[k][L['rim']][j] for k in MORPHS[2:]}
        out.part(f'lids{level}', np.vstack([L['rest'], mirror(L['rest'])]), np.vstack([nor, mirror(nor)]), np.zeros((1, 3), int), head,
                 [(np.vstack([d, z]), None), (np.vstack([z, mirror(d)]), None)] + [(np.vstack([near[k], mirror(near[k])]), None) for k in MORPHS[2:]],
                 uv=np.vstack(uvs))
        out.put(f'lids{level}.link', (np.vstack([side(L['tri'], 0), side(L['tri'], 1)]) + 2 ** 20), '<u4')   # below 2^20: skin vertex 2^20-1-v

    # ── eyeballs, mouth and whiskers
    lips = f['lips']
    rng = lambda: np.random.default_rng(11)
    for level, (n, rings) in {'0': (28, 16), '1': (16, 9), '2': (10, 6)}.items():
        q, nor, euv, tri = eyes.ball(eye, R, lid['0']['axis'], n, rings)
        w = np.zeros((2 * len(q), len(names))); w[:len(q), I['eye_l']] = 1; w[len(q):, I['eye_r']] = 1
        back = np.tile(-lid['0']['axis'] * eyes.RETRACT, (len(q), 1)); z = np.zeros_like(q)
        out.part(f'eyes{level}', np.vstack([q, mirror(q)]), np.vstack([nor, mirror(nor)]), np.vstack([tri, tri[:, ::-1] + len(q)]), w,
                 [(np.vstack([back, z]), None), (np.vstack([z, mirror(back)]), None)] + [(np.vstack([z, z]), None)] * len(MORPHS[2:]), uv=np.vstack([euv, euv]))

        q, col, jaw, tri, lick = mouth.build(rat.P[lips], W[lips, I['jaw']], 2 - int(level))
        w = np.zeros((len(q), len(names))); w[:, I['jaw']] = jaw; w[:, I['head']] = 1 - jaw; w[:len(lips)] = W[lips]
        young = {'pup': shapes.pup_head(q), 'newborn': shapes.newborn_head(q)}
        inner = lambda k: np.vstack([body[k][lips], young.get(k, np.zeros_like(q))[len(lips):]])
        z = np.zeros_like(q)
        out.part(f'mouth{level}', q, morphs.Shapes._normals(q, tri), tri, w, [(z, None), (z, None)] + [(inner(k), None) for k in MORPHS[2:]] + [(lick, None)],
                 color=col, extra=['lick'])

        q, nor, col, tri, w, root = whiskers.build(rat, names, 2 - int(level), rng())
        t, b, _ = surface.closest(rat.P, rat.T, root)
        z = np.zeros_like(q)
        out.part(f'whiskers{level}', q, nor, tri, w, [(z, None), (z, None)] + [((body[k][rat.T[t]] * b[..., None]).sum(1), None) for k in MORPHS[2:]], strand=col)

    # ── textures and rig data
    up = np.setdiff1d(np.arange(len(lips)), np.r_[np.where(f['lower'])[0], f['corner']])
    bake = textures.Bake(rat, W, names, J, N, shapes)
    for k, img in bake.run((rat.geodesic(np.r_[lips[f['lower']], f['socket']]), rat.geodesic(lips[up]))).items():
        Image.fromarray(img).save(os.path.join(work, k + '.png'))
    rig = rigdata.describe(rat, W, names, par, J, tip, eye, R, lid['0']['axis'], f)
    json.dump(pose.POSES, open(os.path.join(HERE, 'poses.json'), 'w'), separators=(',', ':'))
    json.dump(rig, open(os.path.join(work, 'rig.json'), 'w'), indent=1)
    json.dump(dict(arrays=out.index, morphs=MORPHS, joints=[dict(name=n, parent=p, at=[round(float(x), 6) for x in j]) for n, p, j in zip(names, par, J)]),
              open(os.path.join(work, 'parts.json'), 'w'))
    open(os.path.join(work, 'parts.bin'), 'wb').write(b''.join(out.blob))
    np.savez(os.path.join(work, 'check.npz'), P=rat.P, T=rat.T, W=W, J=J, par=np.array(par), names=np.array(names), N=N, **{'m_' + k: body[k] for k in MORPHS})
    print('built', len(P), 'skin vertices,', len(T), 'triangles')


if __name__ == '__main__':
    main(sys.argv[1])
