# Walls and spaces from a rectified plan (see trace_plans.py). Writes <key>_spaces.json and an overlay for checking.
import sys, json, cv2, numpy as np
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from trace_plans import BAY, PPM, LO, N
D, key = sys.argv[1], sys.argv[2]
im = cv2.imread(f'{D}/{key}_rect.png', 0)
dark = (im < 140).astype(np.uint8)
m2p = lambda m: int(round((m - LO) * PPM))
W = 7 * BAY
# mask columns and their flare circles
for i in range(1, 7):
    for j in range(1, 7):
        pass
# straight wall pieces: opening with long line kernels removes text, arcs, swings
L = int(1.0 * PPM)
h = cv2.morphologyEx(dark, cv2.MORPH_OPEN, np.ones((1, L), np.uint8))
v = cv2.morphologyEx(dark, cv2.MORPH_OPEN, np.ones((L, 1), np.uint8))
walls = h | v
# outer box (inner face on grid 0 / 7)
o0, o1 = m2p(0) - 1, m2p(W) + 1
walls[:o0, :] = 1; walls[o1:, :] = 1; walls[:, :o0] = 1; walls[:, o1:] = 1
# close door gaps along wall lines (colinear bridging up to G)
G = int(1.9 * PPM)
hc = cv2.morphologyEx(h, cv2.MORPH_CLOSE, np.ones((1, G), np.uint8))
vc = cv2.morphologyEx(v, cv2.MORPH_CLOSE, np.ones((G, 1), np.uint8))
closed = walls | hc | vc
for i in range(1, 7):
    for j in range(1, 7):
        cv2.circle(closed, (m2p(i * BAY), m2p(j * BAY)), int(0.45 * PPM), 1, -1)
closed = cv2.dilate(closed, np.ones((3, 3), np.uint8))
free = (1 - closed).astype(np.uint8)
n, lab, st, cen = cv2.connectedComponentsWithStats(free, connectivity=4)
sp = []
for i in range(1, n):
    x, y, w, hh, a = st[i]
    if a < 1.0 * PPM * PPM: continue                     # < 1 m2: noise
    if x <= 0 or y <= 0: continue
    sp.append({'id': len(sp), 'lab': i, 'x': x, 'y': y, 'w': w, 'h': hh, 'a': int(a), 'fill': a / (w * hh)})
cv2.imwrite(f'{D}/{key}_walls.png', (255 - walls * 255).astype(np.uint8))
# overlay
col = cv2.cvtColor(im, cv2.COLOR_GRAY2BGR)
rng = np.random.default_rng(1)
ov = col.copy()
for s in sp:
    c = [int(v) for v in rng.integers(60, 230, 3)]
    ov[lab == s['lab']] = c
col = cv2.addWeighted(col, 0.55, ov, 0.45, 0)
for s in sp:
    cv2.putText(col, str(s['id']), (s['x'] + 2, s['y'] + 12), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (0, 0, 200), 1)
cv2.imwrite(f'{D}/{key}_spaces.png', col)
np.save(f'{D}/{key}_lab.npy', lab)
json.dump([{k: (float(v) if isinstance(v, (np.floating, float)) else int(v)) for k, v in s.items()} for s in sp], open(f'{D}/{key}_spaces.json', 'w'))
print(key, 'spaces', len(sp))
