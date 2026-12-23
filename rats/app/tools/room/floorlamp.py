"""The brass floor lamp beside the cage as triangles, from the numbers the game builds it with (src/render/floorLamp.json)."""
import json, os
import numpy as np

J = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'render', 'floorLamp.json')))


def lathe(profile, seg=48):
    """Surface of revolution about +Y: positions, outward normals, triangles."""
    p = np.array(profile, float); m = len(p)
    d = np.gradient(p, axis=0); nr, ny = d[:, 1], -d[:, 0]
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False); c, s = np.cos(a), np.sin(a)
    v = np.stack([np.outer(c, p[:, 0]), np.tile(p[:, 1], (seg, 1)), np.outer(s, p[:, 0])], 2).reshape(-1, 3)
    n = np.stack([np.outer(c, nr), np.tile(ny, (seg, 1)), np.outer(s, nr)], 2).reshape(-1, 3)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    t = []
    for i in range(seg):
        j = (i + 1) % seg
        for k in range(m - 1):
            q = i * m + k, j * m + k, j * m + k + 1, i * m + k + 1
            t += [(q[0], q[2], q[1]), (q[0], q[3], q[2])]
    return v + np.array(J['at']), n, np.array(t)


def parts():
    s, b = J['shade'], J['bulb']
    f = np.linspace(-np.pi / 2, np.pi / 2, 13)
    return dict(brass=lathe(J['brass']), shade=lathe([(s['r0'], s['y0']), (s['r1'], s['y1'])]),
                bulb=lathe([(b['r'] * np.cos(x), b['y'] + b['r'] * np.sin(x)) for x in f], 24))
