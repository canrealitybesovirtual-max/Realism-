"""Pose test: python3 tools/rig/check.py <work dir> [picture.png]. Skins the full mesh into every test pose and prints edge stretch.
p99.9 = the ratio only one edge in a thousand exceeds; inverted = share of skin area turned inside out against its rest facing in bone space."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
import pose, raster

d = np.load(os.path.join(sys.argv[1], 'check.npz'))
P, T, W, J, par, names = d['P'], d['T'], d['W'], d['J'], list(d['par']), list(d['names'])
e = np.unique(np.sort(np.vstack([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1), axis=0)
print('influences per vertex', np.bincount((W > 0).sum(1)), ' sum error', np.abs(W.sum(1) - 1).max(), ' mirror error',
      max(np.abs(W[:, names.index(a + '_l')].sum() - W[:, names.index(a + '_r')].sum()) for a in ('femur', 'humerus', 'ear')))
cases = [(k, None) for k in pose.POSES] + [(p, m) for m in ('pup', 'fat', 'thin', 'belly', 'newborn') for p in ('curl', 'rear', 'stretch')]
shots, worst = [], 0
for k, m in cases:
    rest = P + (d['m_' + m] if m else 0)
    Q = pose.skin(rest, W, names, par, J, pose.POSES[k])
    hi, top, who, at, lo = pose.stretch(rest, Q, e, W, names)
    R, _ = pose.bones(names, par, J, pose.POSES[k])
    n0, n1 = (np.cross(X[T[:, 1]] - X[T[:, 0]], X[T[:, 2]] - X[T[:, 0]]) for X in (rest, Q))
    turned = np.einsum('ij,jkl,il->ik', W[T].mean(1), R, n0)
    bad = np.linalg.norm(n0, axis=1)[(turned * n1).sum(1) < 0].sum() / np.linalg.norm(n0, axis=1).sum()
    print(f"{k + ('+' + m if m else ''):16s} p99.9 {hi:.2f}  max {top:.2f} at {who} {np.round(at)}  shortest p0.1 {lo:.2f}  inverted {bad * 100:.2f}%")
    for yaw, pitch in ((65, 10), (30, -40)):
        shots.append(raster.view(Q, T, None, yaw, pitch, (0, .045, -.01), .25, 480, 320))
if len(sys.argv) > 2:
    w = 6; rows = -(-len(shots) // w)
    sheet = np.full((rows * 320, w * 480, 3), 200, np.uint8)
    for i, s in enumerate(shots):
        sheet[i // w * 320:i // w * 320 + 320, i % w * 480:i % w * 480 + 480] = s
    Image.fromarray(sheet).save(sys.argv[2])
