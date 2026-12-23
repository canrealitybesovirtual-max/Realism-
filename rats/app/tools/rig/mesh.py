"""The source rat as a clean, welded, symmetric surface with its UV islands named, plus surface operators."""
import numpy as np
from scipy.sparse import coo_matrix, diags
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree
import glb

# UV islands of street_rat.glb (numbered in vertex order by `islands`), left side then right side.
MOUTH = [74, 75, 76, 77, 78, 79, 80, 81, 82]          # the source's thimble-sized mouth: replaced by mouth.py
EYEBALL = {'l': 37, 'r': 72}
SOCKET = {'l': 36, 'r': 71}
NOSE = [38, 39, 40, 73]
NOSTRIL = [39, 73]
LIPS = [41, 42]
EAR = {'l': [30, 31, 32], 'r': [67, 68, 69]}
EAR_IN = [32, 69]
EAR_RIM = [31, 68]
HAND = {'l': [0], 'r': [43]}
FOOT = {'l': [16, 17], 'r': [54, 55]}
CLAWS = [3, 4, 5, 6, 7, 13, 14, 15, 18, 19, 22, 23, 24, 25, 26, 27, 28, 33,
         46, 47, 48, 49, 50, 51, 52, 53, 56, 57, 60, 61, 62, 63, 64, 65, 66, 70]
FORELEG = {'l': [1, 2], 'r': [44, 45]}
HINDLEG = {'l': [20, 21], 'r': [58, 59]}
TAIL = [34, 35]


def islands(tri, n):
    e = np.vstack([tri[:, [0, 1]], tri[:, [1, 2]]])
    _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(n, n)), False)
    return lab


class Rat:
    """`pos/uv/tri/isl` are the split render vertices, `P/T` the welded surface, `inv` render -> welded."""

    def __init__(self, path):
        pos, _, uv, tri, self.images = glb.load(path)
        lab = islands(tri, len(pos))
        keep = ~np.isin(lab, MOUTH + list(EYEBALL.values()))
        self.eyeball = {s: pos[lab == i] for s, i in EYEBALL.items()}
        used = np.where(keep)[0]
        new = np.full(len(pos), -1); new[used] = np.arange(len(used))
        tri = tri[keep[tri[:, 0]]]
        self.pos, self.uv, self.isl, self.tri = pos[used], uv[used], lab[used], new[tri]
        first, self.inv = glb.weld(self.pos)
        self.P, self.T = self.pos[first].copy(), self.inv[self.tri]
        self.n = len(self.P)
        self._mirror()
        self.pos = self.P[self.inv]
        self.has = lambda ids: np.bincount(self.inv, np.isin(self.isl, ids), self.n) > 0    # welded vertices touching islands
        self.only = lambda ids: np.bincount(self.inv, ~np.isin(self.isl, ids), self.n) == 0

    def _mirror(self):
        """The source is symmetric to 0.09 mm; make it exact, so weights and morphs mirror exactly too."""
        d, m = cKDTree(self.P).query(self.P * [-1, 1, 1])
        assert d.max() < 2e-4 and (m[m] == np.arange(self.n)).mean() > .999
        self.P = (self.P + self.P[m] * [-1, 1, 1]) / 2
        self.P[m == np.arange(self.n), 0] = 0
        self.mir = m

    def edges(self):
        e = np.sort(np.vstack([self.T[:, [0, 1]], self.T[:, [1, 2]], self.T[:, [2, 0]]]), 1)
        return np.unique(e, axis=0)

    def cotan(self, P=None):
        """Cotangent stiffness matrix and vertex areas, lengths in millimetres."""
        P, T, n = (self.P if P is None else P) * 1e3, self.T, self.n
        rows, cols, vals = [], [], []
        for k in range(3):
            i, j, o = T[:, k], T[:, (k + 1) % 3], T[:, (k + 2) % 3]
            a, b = P[i] - P[o], P[j] - P[o]
            c = (a * b).sum(1) / np.maximum(np.linalg.norm(np.cross(a, b), axis=1), 1e-9)
            c = np.clip(c, 1e-3, 50) / 2                                             # keeps slivers and obtuse corners stable
            rows += [i, j]; cols += [j, i]; vals += [c, c]
        W = coo_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(n, n)).tocsr()
        L = diags(np.asarray(W.sum(1)).ravel()) - W
        area = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1) / 6
        A = np.bincount(T.ravel(), np.repeat(area, 3), n)
        return L.tocsc(), np.maximum(A, 1e-6)

    def geodesic(self, src):
        """Distance along the surface (edge graph, mm) from a set of welded vertices."""
        e = self.edges()
        d = np.linalg.norm(self.P[e[:, 0]] - self.P[e[:, 1]], axis=1) * 1e3
        g = coo_matrix((d, (e[:, 0], e[:, 1])), shape=(self.n, self.n)).tocsr()
        return dijkstra(g, False, indices=np.atleast_1d(src), min_only=True)
