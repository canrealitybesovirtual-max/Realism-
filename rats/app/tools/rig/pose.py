"""Linear blend skinning with identity rest rotations, exactly as three.js will do it, and the extreme test poses."""
import numpy as np


def quat(axis, deg):
    a = np.array(axis, float); a /= np.linalg.norm(a)
    h = np.radians(deg) / 2
    return np.array([*(a * np.sin(h)), np.cos(h)])


def mul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz])


def mat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def bones(names, par, J, pose):
    """World rotation and position per joint. pose: {bone: [(axis, degrees), ...]} applied right to left; 'root@' moves the root."""
    R, X = [], []
    for i, n in enumerate(names):
        r = np.eye(3)
        for axis, deg in pose.get(n, []):
            r = r @ mat(quat({'x': (1, 0, 0), 'y': (0, 1, 0), 'z': (0, 0, 1)}[axis], deg))
        if par[i] < 0:
            R.append(r); X.append(J[i] + np.array(pose.get('root@', (0, 0, 0))))
        else:
            p = par[i]
            R.append(R[p] @ r); X.append(X[p] + R[p] @ (J[i] - J[p]))
    return np.array(R), np.array(X)


def skin(P, W, names, par, J, pose):
    R, X = bones(names, par, J, pose)
    out = np.zeros_like(P)
    for i in range(len(names)):
        m = W[:, i] > 0
        if m.any():
            out[m] += W[m, i, None] * ((P[m] - J[i]) @ R[i].T + X[i])
    return out


def both(**k):
    out = {}
    for n, v in k.items():
        out[n + '_l'] = v
        out[n + '_r'] = [(a, d if a == 'x' else -d) for a, d in v]
    return out


# Positive x = nose down / a leg swings back; positive y = nose to the rat's left; positive z = left side up.
POSES = {
    'rest': {},
    'crouch': {'root@': (0, -.012, 0), 'spine1': [('x', 12)], 'spine2': [('x', 10)], 'spine4': [('x', -12)], 'neck': [('x', -14)], 'head': [('x', 8)],
               **both(femur=[('x', -38)], tibia=[('x', 46)], foot=[('x', -14)], scapula=[('x', 14)], humerus=[('x', 22)], radius=[('x', -52)], hand=[('x', 18)])},
    'stretch': {'root@': (0, -.012, 0), 'pelvis': [('x', 8)], 'spine1': [('x', -14)], 'spine2': [('x', -10)], 'spine3': [('x', -8)], 'spine4': [('x', 6)], 'neck': [('x', 10)], 'head': [('x', -10)],
                **both(femur=[('x', 58)], tibia=[('x', -52)], foot=[('x', 60)], toes=[('x', -30)], scapula=[('x', -20)], humerus=[('x', -62)], radius=[('x', 30)], hand=[('x', 20)])},
    'rear': {'root': [('x', -62)], 'pelvis': [('x', 0)], 'spine1': [('x', -6)], 'spine2': [('x', 8)], 'spine3': [('x', 8)], 'spine4': [('x', 10)], 'neck': [('x', 22)], 'head': [('x', 24)], 'tail1': [('x', 45)],
             **both(femur=[('x', 44)], tibia=[('x', 4)], foot=[('x', 14)], scapula=[('x', 4)], humerus=[('x', -14)], radius=[('x', -48)], hand=[('x', 62)], fingers=[('x', 30)])},
    'curl': {'pelvis': [('y', -8)], 'spine1': [('x', 20), ('y', 16)], 'spine2': [('x', 20), ('y', 18)], 'spine3': [('x', 18), ('y', 18)], 'spine4': [('x', 14), ('y', 16)], 'neck': [('x', 24), ('y', 22)], 'head': [('x', 26), ('y', 18)],
             'tail1': [('y', -26)], **{f'tail{i}': [('y', -20)] for i in range(2, 13)},
             **both(femur=[('x', -34)], tibia=[('x', 30)], foot=[('x', -10)], humerus=[('x', 18)], radius=[('x', -40)], hand=[('x', 40)])},
    'bend': {'pelvis': [('y', -12)], 'spine1': [('y', 20)], 'spine2': [('y', 22)], 'spine3': [('y', 22)], 'spine4': [('y', 18)], 'neck': [('y', 24)], 'head': [('y', 24)]},
    'arch': {'spine1': [('x', 20)], 'spine2': [('x', 18)], 'spine3': [('x', 14)], 'spine4': [('x', 10)], 'neck': [('x', -20)], 'head': [('x', -20)]},
    'twist': {'spine1': [('z', 14)], 'spine2': [('z', 14)], 'spine3': [('z', 14)], 'spine4': [('z', 14)], 'neck': [('z', 18)], 'head': [('z', 24)]},
    'hind_fwd': both(femur=[('x', -62)], tibia=[('x', 28)], foot=[('x', 10)]),
    'hind_back': both(femur=[('x', 75)], tibia=[('x', -62)], foot=[('x', 72)], toes=[('x', -50)]),
    'hind_up': both(femur=[('x', -70)], tibia=[('x', 58)], foot=[('x', -28)], toes=[('x', 30)]),
    'hind_out': both(femur=[('z', 48), ('y', 28)], tibia=[('x', -30)], foot=[('z', -28)]),
    'fore_fwd': both(scapula=[('x', -24)], humerus=[('x', -70)], radius=[('x', 40)], hand=[('x', 30)], fingers=[('x', -20)]),
    'fore_back': both(scapula=[('x', 18)], humerus=[('x', 42)], radius=[('x', 42)], hand=[('x', 25)], fingers=[('x', 45)]),
    'fore_up': both(scapula=[('x', -10)], humerus=[('x', -44)], radius=[('x', -70)], hand=[('x', 40)], fingers=[('x', 40)]),
    'fore_out': both(scapula=[('z', 10)], humerus=[('z', 46), ('y', 24)], radius=[('x', -20)], hand=[('z', -26)]),
    'head_l': {'neck': [('y', 34)], 'head': [('y', 42), ('x', 8)]},
    'head_up': {'neck': [('x', -30)], 'head': [('x', -34)]},
    'head_down': {'neck': [('x', 32)], 'head': [('x', 36)], 'spine4': [('x', 12)]},
    'jaw': {'jaw': [('x', 35)], 'nose': [('x', -14)], 'head': [('x', -14)]},
    'tail': {'tail1': [('x', -30), ('y', 20)], **{f'tail{i}': [('x', -6), ('y', 28)] for i in range(2, 13)}},
    'ears': {'ear_l': [('y', 40), ('x', -25)], 'ear_r': [('y', 40), ('x', 30)], 'whisk_l': [('y', 28)], 'whisk_r': [('y', -28)]},
}


def stretch(P, Q, edges, W, names):
    """Edge length ratios (edges over 0.3 mm): 99.9th percentile, max with its bones, 0.1th percentile."""
    a = np.linalg.norm(P[edges[:, 0]] - P[edges[:, 1]], axis=1)
    b = np.linalg.norm(Q[edges[:, 0]] - Q[edges[:, 1]], axis=1)
    k = a > 3e-4
    r = np.where(k, b / a, 1)
    i = edges[np.argmax(r), 0]
    top = '+'.join(names[t] for t in np.argsort(-W[i])[:3] if W[i, t] > 0)
    return np.percentile(r[k], 99.9), r.max(), top, P[i] * 1e3, np.percentile(r[k], .1)
