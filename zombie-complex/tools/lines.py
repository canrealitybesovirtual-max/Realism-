# Find wall lines crossing a band of a rectified plan. lines.py <dir> <key> v|h <a0> <a1> <b0> <b1> [cover]
# v: vertical lines (x positions) whose dark pixels cover >= cover of the y range [b0,b1], searched over x in [a0,a1]
import sys, cv2, numpy as np
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from trace_plans import PPM, LO
D, key, o = sys.argv[1], sys.argv[2], sys.argv[3]
a0, a1, b0, b1 = map(float, sys.argv[4:8]); cov = float(sys.argv[8]) if len(sys.argv) > 8 else 0.6
im = cv2.imread(f'{D}/{key}_rect.png', 0); d = (im < 170).astype(np.float32)
p = lambda m: int(round((m - LO) * PPM))
band = d[p(b0):p(b1), p(a0):p(a1)] if o == 'v' else d[p(a0):p(a1), p(b0):p(b1)].T
f = band.mean(0)
out = []; i = 0
while i < len(f):
    if f[i] >= cov:
        j = i
        while j + 1 < len(f) and f[j + 1] >= cov: j += 1
        out.append(f'{a0 + ((i + j) / 2 + 0.5) / PPM:.2f}({(j - i + 1) / PPM:.2f})'); i = j + 1
    else: i += 1
print(' '.join(out))
