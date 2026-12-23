"""Bakes the coat maps in UV space from positions, skin weights and geodesic fields, so nothing shows a seam.
detail   grey, 0.5 = neutral: fur strands (or skin creases, claws) with the brown and every slow colour change divided out
normal   the source's GL normal map
orm      R baked creases occlusion, G roughness, B 0
masks    R bare skin, G hood + shoulders + back stripe, B white belly and feet (both signed distance, 0.5 = edge, 1/40 per mm), A fur length
flow     RG = lie of the fur along normalize(dP/du), normalize(dP/dv), encoded *0.5+0.5; B = fur length again, so a fur shell needs one sample"""
import io
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.sparse import diags
from scipy.sparse.linalg import splu
import mesh, raster
from morphs import BACK, UNDER, st, bump

SD = 40.                                                       # mm of distance that 0..1 spans


def lattice(q, seed):
    """Smooth 3D value noise, -1..1."""
    i = np.floor(q).astype(np.int64); f = q - i; f = f * f * f * (f * (6 * f - 15) + 10)
    def h(o):
        k = (i + o).astype(np.uint64)
        n = (k[:, 0] * 73856093 ^ k[:, 1] * 19349663 ^ k[:, 2] * 83492791 ^ np.uint64(seed * 2654435761)) & np.uint64(0xffffffff)
        n = (n ^ (n >> np.uint64(15))) * np.uint64(0x2c1b3c6d) & np.uint64(0xffffffff)
        n = (n ^ (n >> np.uint64(12))) * np.uint64(0x297a2d39) & np.uint64(0xffffffff)
        return ((n ^ (n >> np.uint64(15))) & np.uint64(0xffff)).astype(float) / 32767.5 - 1
    out = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if c else 1 - f[:, 2])
                out = out + w * h(np.array([a, b, c]))
    return out


def smax(a, b, k):
    h = np.clip(.5 + .5 * (a - b) / k, 0, 1)
    return b + (a - b) * h + k * h * (1 - h)


def height(P):
    top, bot = np.interp(P[:, 2], *BACK.T), np.interp(P[:, 2], *UNDER.T)
    return (P[:, 1] - bot) / (top - bot), (top - bot) * 1e3


def hood(P):
    """Hooded pattern: signed distance in mm, positive on the coloured hood and stripe."""
    q = P * 1e3
    wob = 2.6 * lattice(q / 13, 3) + 1.3 * lattice(q / 6, 4) + .5 * lattice(q / 2.6, 5)
    h, _ = height(P); h = np.clip(h, 0, 1)
    edge = 1 + 21 * (1 - h) ** 1.4                             # further forward low on the shoulder
    front = q[:, 2] - edge
    chest = (h - .20) * 60 + np.clip(q[:, 2] - 52, 0, 30)      # white chest between the front legs, coloured chin
    sock = q[:, 1] - 17
    body = -smax(-front, -smax(chest, -20 + 0 * h, 1), 6)
    arm = (q[:, 2] < 60) & (np.abs(q[:, 0]) > 8)
    body = np.where(arm, -smax(-body, -sock, 4), body)
    stripe = 5.6 + 1.6 * lattice(np.stack([q[:, 2] / 17, 0 * h, 0 * h], 1), 9) - np.abs(q[:, 0])
    stripe = np.where(h > .6, stripe, -30)
    stripe = -smax(-stripe, -(q[:, 2] + 92), 4)
    return smax(body, stripe, 5) + wob


def under(P, legs):
    """Berkshire belly, chin and socks: signed distance in mm, positive on the white part."""
    q = P * 1e3
    wob = 2.0 * lattice(q / 12, 13) + 1.0 * lattice(q / 5, 14) + .4 * lattice(q / 2.4, 15)
    h, H = height(P)
    line = np.interp(q[:, 2], [-95, -70, -30, 10, 45, 75, 100], [.08, .11, .19, .15, .17, .15, .19])
    belly = (line - h) * H
    sock = 11.5 - q[:, 1]
    return smax(np.where(legs > .75, np.minimum(belly, 0) - 6 * (legs - .75) * 4, belly), np.where(legs > .3, sock, -30), 3) + wob


def occlusion(P, T, N, n=220, size=420):
    """Share of the sky each vertex sees, from depth maps in many directions."""
    k = np.arange(n) + .5
    z = 1 - 2 * k / n; a = k * np.pi * (1 + 5 ** .5)
    D = np.stack([np.sqrt(1 - z * z) * np.cos(a), z, np.sqrt(1 - z * z) * np.sin(a)], 1)
    keep = P[:, 2] > -.13                                       # the tail tip never shades anything: spend the pixels on the body
    c = P[keep].mean(0); s = size / .27
    see, tot = np.zeros(len(P)), np.zeros(len(P))
    for d in D:
        r = np.cross([0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0], d); r /= np.linalg.norm(r); u = np.cross(d, r)
        q = P - c
        px, py, pz = q @ r * s + size / 2, q @ u * s + size / 2, q @ d
        _, _, depth = raster.fill(px, py, pz, T, size, size)
        w = np.clip(N @ d, 0, 1)
        near = map_coordinates(depth, [np.clip(py - .5, 0, size - 1), np.clip(px - .5, 0, size - 1)], order=0)
        free = 1 - np.clip((near - pz - .0014) / .0016, 0, 1)
        see += w * free; tot += w
    return np.where(tot > 0, see / np.maximum(tot, 1e-9), 1)


class Bake:
    def __init__(self, rat, W, names, J, N, shapes):
        self.rat, self.W, self.I, self.J, self.N, self.s = rat, W, {k: i for i, k in enumerate(names)}, J, N, shapes
        self.L, self.A = rat.cotan()

    def soft(self, v, mm2):
        return splu((diags(self.A) + self.L * mm2).tocsc()).solve(self.A * v if v.ndim == 1 else self.A[:, None] * v)

    # ── per-vertex fields
    def skin(self):
        r = self.rat
        ear, inner_ear = r.only(mesh.EAR['l'] + mesh.EAR['r']), r.has(mesh.EAR_IN + mesh.EAR_RIM)
        root = r.geodesic(np.where(~ear)[0])
        hard = r.has(mesh.NOSE) | r.has(mesh.CLAWS) | r.only([mesh.SOCKET['l'], mesh.SOCKET['r']])
        paws = r.has(mesh.HAND['l'] + mesh.HAND['r'] + mesh.FOOT['l'] + mesh.FOOT['r'])
        v = (hard | paws).astype(float)
        inner = r.has(mesh.LIPS) & (np.minimum(*self.lipd) < 1.3)
        v[inner] = 1
        v = np.maximum(v, ear * np.where(inner_ear, st(1, 4, root), st(3, 9, root)))        # fur climbs the root of the ear
        v = np.maximum(v, 1 - st(-.122, -.098, r.P[:, 2]))      # the tail turns from fur to scales over 2 cm
        near = r.has([i for part in (mesh.HAND, mesh.FOOT, mesh.FORELEG, mesh.HINDLEG) for s in 'lr' for i in part[s]])
        return np.clip(np.where(near, self.soft(v, 2.2), self.soft(v, .5)), 0, 1)   # fur thins out over the wrist and hock

    def fur(self, skin):
        r, z = self.rat, self.rat.P[:, 2]
        per = dict(head=.40, jaw=.28, nose=.12, whisk=.16, ear=.10, eye=.1, neck=.72, spine4=.86, spine3=.94, spine2=1, spine1=1, pelvis=1, scapula=.84,
                   humerus=.60, radius=.30, hand=.08, fingers=.05, femur=.88, tibia=.46, foot=.10, toes=.05, tail1=.72, root=0)
        k = np.array([per.get(n.rstrip('_lr') if n[-2:] in ('_l', '_r') else n, .12) for n in self.I])
        v = self.W @ k
        h, _ = height(r.P)
        v *= np.where(self.s.limb < .5, .66 + .34 * st(.05, .4, h), 1)
        v *= 1 - .62 * st(.076, .094, z)
        rim = r.geodesic(np.where(r.has([mesh.SOCKET['l'], mesh.SOCKET['r']]))[0])
        v *= .22 + .78 * st(.2, 5, rim)
        v = self.soft(v, 3)
        return np.clip(v * (1 - skin) ** .7, 0, 1)

    def lie(self):
        """Direction the coat lies: nose to tail, sweeping down the flanks and along the legs."""
        r, I, J = self.rat, self.I, self.J
        P, N = r.P, self.N
        dirs = np.zeros((len(I), 3))
        for n, i in I.items():
            dirs[i] = (0, 0, -1)
        for s in 'lr':
            for chain in (('femur', 'tibia', 'foot', 'toes'), ('humerus', 'radius', 'hand', 'fingers')):
                for a, b in zip(chain, chain[1:]):
                    d = J[I[f'{b}_{s}']] - J[I[f'{a}_{s}']]
                    dirs[I[f'{a}_{s}']] = d / np.linalg.norm(d)
                dirs[I[f'{chain[-1]}_{s}']] = (0, -.1, 1)
            dirs[I[f'femur_{s}']] = (0, -.62, -.78); dirs[I[f'humerus_{s}']] = (0, -.62, -.78); dirs[I[f'scapula_{s}']] = (0, -.35, -.94)
            sx = 1 if s == 'l' else -1
            dirs[I[f'ear_{s}']] = np.array([sx * .45, .85, -.25])
        for k in range(1, 12):
            d = J[I[f'tail{k + 1}']] - J[I[f'tail{k}']]; dirs[I[f'tail{k}']] = d / np.linalg.norm(d)
        dirs[I['tail12']] = dirs[I['tail11']]
        d = self.W @ dirs
        h, _ = height(P)
        flank = (1 - self.s.limb) * bump(h, .45, .33) * st(-.10, -.07, P[:, 2]) * (1 - st(.05, .085, P[:, 2]))
        d[:, 1] -= .42 * flank
        face = st(.074, .100, P[:, 2]) * (1 - self.s.limb)       # fans out from the nose
        axis = np.stack([0 * h, np.interp(P[:, 2], [.07, .106], [.040, .0305]), P[:, 2]], 1)
        out = P - axis
        d += out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9) * (.55 * face)[:, None]
        for _ in range(3):
            d -= N * (d * N).sum(1, keepdims=True)
            d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
            d = self.soft(d, 2)
        d -= N * (d * N).sum(1, keepdims=True)
        return d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)

    def scales(self, t, b):
        """A rat's tail is ringed with small overlapping scales, about eleven rows to the centimetre. Groove depth 0..1 and the
        slope it adds to the normal map (x along +u, y along -v, the glTF convention)."""
        r = self.rat
        P = (r.P[t] * b[..., None]).sum(1)
        amt = 1 - st(-.150, -.108, P[:, 2])
        axis = np.array([self.J[self.I[f'tail{i}']] for i in range(1, 13)] + [[0, .0008, -.2792]])
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(axis, axis=0), axis=1))]) * 1e3
        along = np.interp(-P[:, 2], -axis[:, 2], s)
        cy = np.interp(-P[:, 2], -axis[:, 2], axis[:, 1])
        turn = np.arctan2(P[:, 0], P[:, 1] - cy)
        row = along / .92
        half = np.floor(row) % 2 * .5
        across = np.cos((turn / (2 * np.pi) * 18 + half) * 2 * np.pi)      # scale tips stagger from ring to ring
        f = (row + .10 * across) % 1
        groove = np.exp(-(np.minimum(f, 1 - f) / .17) ** 2)
        slant = np.where(f < .5, -1, 1) * groove * np.minimum(f, 1 - f) / .17 * 2
        lie = np.gradient(axis, axis=0); lie /= np.linalg.norm(lie, axis=1, keepdims=True)
        d = np.stack([np.interp(-P[:, 2], -axis[:, 2], lie[:, k]) for k in range(3)], 1)
        k = .30 * amt * slant
        return groove * amt, (k * (d * self.tex_u).sum(1), -k * (d * self.tex_v).sum(1))

    def frames(self):
        """Unit dP/du and dP/dv of every triangle."""
        r = self.rat
        p, uv = r.pos[r.tri], r.uv[r.tri]
        e1, e2 = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]
        a1, a2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
        det = a1[:, 0] * a2[:, 1] - a1[:, 1] * a2[:, 0]
        det = np.where(np.abs(det) < 1e-14, 1e-14, det)[:, None]
        return [x / np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-12)
                for x in ((e1 * a2[:, 1:] - e2 * a1[:, 1:]) / det, (e2 * a1[:, :1] - e1 * a2[:, :1]) / det)]

    # ── images
    def texels(self, size):
        r = self.rat
        u = r.uv * size
        ids, bary, _ = raster.fill(u[:, 0], u[:, 1], np.zeros(len(u)), r.tri, size, size)
        hit = ids >= 0
        near = distance_transform_edt(~hit, return_distances=False, return_indices=True)
        return hit, r.T[ids[hit]], bary[hit].astype(float), near, ids[hit]

    @staticmethod
    def spread(img, near):
        """Fill the gutters from the nearest island texel, so mip levels never pull in a foreign colour."""
        return img[near[0], near[1]]

    def run(self, lipd):
        r = self.rat
        self.lipd = lipd
        load = lambda k: np.asarray(Image.open(io.BytesIO(r.images['street_rat_' + k])).convert('RGB')).astype(float) / 255
        skin = self.skin(); fur = self.fur(skin); lie = self.lie()
        ao = occlusion(r.P, r.T, self.N)
        ao = np.clip(self.soft(ao, .6), 0, 1)
        # detail
        size = 2048
        fu, fv = self.frames()
        hit, t, b, near, tid = self.texels(size)
        self.tex_u, self.tex_v = fu[tid], fv[tid]
        lum = (load('diff') ** 2.2 @ [.25, .6, .15])[hit]
        num = np.bincount(t.ravel(), (b * lum[:, None]).ravel(), r.n); den = np.bincount(t.ravel(), b.ravel(), r.n)
        mean = np.where(den > 0, num / np.maximum(den, 1e-9), 0)
        slow = self.soft(mean, 14) / np.clip(self.soft((den > 0) * 1., 14), .2, None)
        sk = skin > .8
        skinlevel = np.zeros(r.n)
        paw = r.P[:, 1] < .013
        parts = [r.has(mesh.NOSE), r.has(mesh.EAR['l'] + mesh.EAR['r']), r.P[:, 2] < -.095, paw & (r.P[:, 2] > 0), paw & (r.P[:, 2] < 0) & (r.P[:, 2] > -.08)]
        rest = sk & ~np.any(parts, 0)
        for m in (*parts, rest):
            skinlevel[m] = np.average(mean[m & (den > 0)], weights=self.A[m & (den > 0)])
        tailish = parts[2]
        level = slow * (1 - skin) + np.where(skinlevel > 0, skinlevel, slow) * skin
        level = np.where(tailish, slow, level)
        lev = (level[t] * b).sum(1)
        s_t = (skin[t] * b).sum(1)
        d = lum / np.maximum(lev, 1e-4)
        d = np.where(s_t > .5, d, d ** 1.08) * .5
        det, on = np.zeros((size, size)), hit.astype(float)
        det[hit] = d
        patch = gaussian_filter(det, 10) / np.maximum(gaussian_filter(on, 10), 1e-3)     # also flatten thumb-sized blotches: they read as dirt on white
        det[hit] *= (.5 / np.maximum(patch[hit], .1)) ** (.8 * (1 - s_t))
        off = np.zeros((size, size)); off[hit] = (det[hit] - .5) ** 2
        rough_fur = np.sqrt(gaussian_filter(off, 14) / np.maximum(gaussian_filter(on, 14), 1e-3))[hit]
        det[hit] = .5 + (det[hit] - .5) * (1 - (1 - np.minimum(1, .085 / np.maximum(rough_fur, 1e-3))) * (1 - s_t))   # even strand contrast everywhere
        ring, slope = self.scales(t, b)
        hole = np.clip(self.soft(r.only(mesh.NOSTRIL).astype(float), .15), 0, 1)
        det[hit] *= 1 - .8 * (hole[t] * b).sum(1)
        det[hit] *= 1 - .20 * ring
        nor = load('nor_gl') * 2 - 1
        nor[hit, 0] += slope[0]; nor[hit, 1] += slope[1]
        nor /= np.linalg.norm(nor, axis=2, keepdims=True)
        det, nor = self.spread(np.clip(det, 0, 1), near), self.spread(nor * .5 + .5, near)
        rough = load('rough')[..., 1]
        orm = np.zeros((size, size, 3))
        orm[hit, 0] = .25 + .75 * np.clip((ao[t] * b).sum(1) * 1.12, 0, 1); orm[..., 1] = rough
        level = gaussian_filter(rough * on, 10) / np.maximum(gaussian_filter(on, 10), 1e-3)
        orm[hit, 1] = rough[hit] * s_t + (.74 + .5 * (rough - level)[hit]) * (1 - s_t)       # strands only: the source's shiny patches look wet
        orm = self.spread(orm, near); orm[..., 2] = 0
        # masks and flow
        size = 1024
        hit, t, b, near, tid = self.texels(size)
        P = (r.P[t] * b[..., None]).sum(1)
        mix = lambda v: (v[t] * b).sum(1)
        enc = lambda mm: np.clip(.5 + mm / SD, 0, 1)
        masks = np.zeros((size, size, 4))
        masks[hit] = np.stack([mix(skin), enc(hood(P)), enc(under(P, mix(self.s.limb))), mix(fur)], 1)
        masks = self.spread(masks, near)
        d = (lie[t] * b[..., None]).sum(1)
        Tu, Tv = fu[tid], fv[tid]
        # solve d = r Tu + g Tv in the plane (the two are not always square to each other)
        uu, vv, k = (d * Tu).sum(1), (d * Tv).sum(1), (Tu * Tv).sum(1)
        q = np.maximum(1 - k * k, .05)
        rg = np.stack([(uu - k * vv) / q, (vv - k * uu) / q], 1)
        rg /= np.maximum(np.linalg.norm(rg, axis=1, keepdims=True), 1e-9)
        flow = np.zeros((size, size, 3))
        flow[hit] = np.column_stack([rg * .5 + .5, mix(fur)])
        flow = self.spread(flow, near)
        self.fields = dict(skin=skin, fur=fur, lie=lie, ao=ao)
        q8 = lambda x: np.round(np.clip(x, 0, 1) * 255).astype(np.uint8)
        return dict(detail=q8(np.repeat(det[..., None], 3, 2)), normal=q8(nor), orm=q8(orm), masks=q8(masks), flow=q8(flow))
