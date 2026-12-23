"""Closest points on the skin, so added geometry (lids, whiskers, mouth) can borrow weights, UVs and morphs from it."""
import numpy as np
from scipy.spatial import cKDTree


def closest(P, T, Q, allow=None, k=24):
    """For each Q the closest triangle (index into T) and barycentrics. `allow` masks triangles."""
    use = np.arange(len(T)) if allow is None else np.where(allow)[0]
    A, B, C = P[T[use, 0]], P[T[use, 1]], P[T[use, 2]]
    _, cand = cKDTree((A + B + C) / 3).query(Q, k)
    best, bary, dist = np.zeros(len(Q), int), np.zeros((len(Q), 3)), np.full(len(Q), 1e9)
    for j in range(k):
        i = cand[:, j]
        w = _bary(Q, A[i], B[i], C[i])
        d = np.linalg.norm(w[:, :1] * A[i] + w[:, 1:2] * B[i] + w[:, 2:] * C[i] - Q, axis=1)
        m = d < dist
        best[m], bary[m], dist[m] = use[i[m]], w[m], d[m]
    return best, bary, dist


def _bary(q, a, b, c):
    e0, e1, v = b - a, c - a, q - a
    d00, d01, d11 = (e0 * e0).sum(1), (e0 * e1).sum(1), (e1 * e1).sum(1)
    d20, d21 = (v * e0).sum(1), (v * e1).sum(1)
    den = np.maximum(d00 * d11 - d01 * d01, 1e-30)
    y, z = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
    w = np.clip(np.stack([1 - y - z, y, z], 1), 0, 1)            # clamped projection: exact inside, near enough at edges
    return w / w.sum(1, keepdims=True)


def ray_x(P, T, y, z):
    """Outer skin point on the left side at height y, station z: (triangle, barycentrics, x)."""
    a, b, c = (P[T[:, k]] for k in range(3))
    det = (b[:, 2] - a[:, 2]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 2] - a[:, 2])
    det = np.where(np.abs(det) < 1e-16, 1e-16, det)
    v = ((z - a[:, 2]) * (c[:, 1] - a[:, 1]) - (y - a[:, 1]) * (c[:, 2] - a[:, 2])) / det
    w = ((b[:, 2] - a[:, 2]) * (y - a[:, 1]) - (b[:, 1] - a[:, 1]) * (z - a[:, 2])) / det
    u = 1 - v - w
    x = u * a[:, 0] + v * b[:, 0] + w * c[:, 0]
    x = np.where((u >= -1e-9) & (v >= -1e-9) & (w >= -1e-9), x, -1)
    t = int(np.argmax(x))
    return t, np.array([u[t], v[t], w[t]]), x[t]
