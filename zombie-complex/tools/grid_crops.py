# Metre grid over a rectified plan, cropped into quadrants at 2x, for hand tracing.
import sys, cv2, numpy as np
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from trace_plans import PPM, LO
D, key = sys.argv[1], sys.argv[2]
im = cv2.cvtColor(cv2.imread(f'{D}/{key}_rect.png', 0), cv2.COLOR_GRAY2BGR)
S = 2; im = cv2.resize(im, None, fx=S, fy=S, interpolation=cv2.INTER_CUBIC)
p = lambda m: int(round((m - LO) * PPM * S))
for m in range(0, 47):
    c = (0, 0, 230) if m % 5 == 0 else (235, 170, 120); t = 2 if m % 5 == 0 else 1
    cv2.line(im, (p(m), 0), (p(m), im.shape[0]), c, t); cv2.line(im, (0, p(m)), (im.shape[1], p(m)), c, t)
for (qx, qy) in [(0, 0), (1, 0), (0, 1), (1, 1)]:
    x0, y0 = -1 + qx * 23, -1 + qy * 23
    cr = im[p(y0):p(y0 + 25), p(x0):p(x0 + 25)].copy()
    for m in range(x0 + 1, x0 + 25):
        if m % 5 == 0: cv2.putText(cr, str(m), (p(m) - p(x0) + 3, 16), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 230), 2)
    for m in range(y0 + 1, y0 + 25):
        if m % 5 == 0: cv2.putText(cr, str(m), (3, p(m) - p(y0) - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 230), 2)
    cv2.imwrite(f'{D}/{key}_q{qx}{qy}.png', cr)
