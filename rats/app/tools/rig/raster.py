"""Small z-buffer rasteriser (numba): previews of the posed rat, and the UV-space rasterisation the texture bake uses."""
import numpy as np
from numba import njit


@njit(cache=True)
def fill(px, py, pz, tri, w, h):
    """Nearest triangle per pixel: triangle id (-1 empty) and barycentrics. Larger pz is nearer."""
    ids = np.full((h, w), -1, np.int32)
    bary = np.zeros((h, w, 3), np.float32)
    depth = np.full((h, w), -1e30)
    for t in range(tri.shape[0]):
        a, b, c = tri[t]
        ax, ay, bx, by, cx, cy = px[a], py[a], px[b], py[b], px[c], py[c]
        area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        if abs(area) < 1e-14:
            continue
        x0 = max(int(np.floor(min(ax, bx, cx))), 0); x1 = min(int(np.ceil(max(ax, bx, cx))), w - 1)
        y0 = max(int(np.floor(min(ay, by, cy))), 0); y1 = min(int(np.ceil(max(ay, by, cy))), h - 1)
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                qx, qy = x + .5, y + .5
                u = ((bx - qx) * (cy - qy) - (by - qy) * (cx - qx)) / area
                v = ((cx - qx) * (ay - qy) - (cy - qy) * (ax - qx)) / area
                s = 1 - u - v
                if u < -1e-6 or v < -1e-6 or s < -1e-6:
                    continue
                z = u * pz[a] + v * pz[b] + s * pz[c]
                if z > depth[y, x]:
                    depth[y, x] = z; ids[y, x] = t
                    bary[y, x, 0] = u; bary[y, x, 1] = v; bary[y, x, 2] = s
    return ids, bary, depth


def normals(pos, tri):
    n = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    out = np.zeros_like(pos)
    for k in range(3):
        np.add.at(out, tri[:, k], n)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-20)


def look(yaw, pitch):
    """Camera axes (right, up, toward the eye) from yaw about Y (0 = looking at the nose) and pitch, degrees."""
    y, p = np.radians([yaw, pitch])
    back = np.array([np.sin(y) * np.cos(p), np.sin(p), np.cos(y) * np.cos(p)])
    right = np.array([np.cos(y), 0, -np.sin(y)])
    return right, np.cross(back, right), back


def view(pos, tri, color=None, yaw=90, pitch=0, center=(0, .04, -.02), span=.3, w=900, h=600, cull=False, bg=.78):
    """Shaded orthographic picture (uint8). `color` is per vertex RGB 0..1. Back faces are tinted blue to show holes."""
    r, u, b = look(yaw, pitch)
    s = w / span
    q = pos - np.asarray(center)
    ids, bary, _ = fill(q @ r * s + w / 2, h / 2 - q @ u * s, q @ b, tri, w, h)
    hit = ids >= 0
    t = tri[ids[hit]]; k = bary[hit][:, :, None]
    n = normals(pos, tri)
    nn = (n[t] * k).sum(1); nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-20)
    back = (nn @ b) < -.05
    nn[back] *= -1
    key = r * -.45 + u * .7 + b * .55; key /= np.linalg.norm(key)
    lit = .22 + .7 * np.clip(nn @ key, 0, 1) + .12 * np.clip(nn @ u, 0, 1)
    c = np.full((len(t), 3), .72) if color is None else (color[t] * k).sum(1)
    c = c * lit[:, None]
    if cull is False:
        c[back] = c[back] * [.5, .6, 1.4]
    img = np.full((h, w, 3), bg)
    img[hit] = c
    return (np.clip(img, 0, 1) ** (1 / 1.6) * 255).astype(np.uint8)
