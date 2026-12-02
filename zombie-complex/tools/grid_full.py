import sys, cv2, numpy as np
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from trace_plans import PPM, LO
D, key = sys.argv[1], sys.argv[2]; S = 1.5
im = cv2.cvtColor(cv2.imread(f'{D}/{key}_rect.png', 0), cv2.COLOR_GRAY2BGR)
im = cv2.resize(im, None, fx=S, fy=S, interpolation=cv2.INTER_AREA)
p = lambda m: int(round((m - LO) * PPM * S))
for m in range(0, 47):
    c = (0, 0, 230) if m % 5 == 0 else (240, 190, 150); t = 2 if m % 5 == 0 else 1
    cv2.line(im, (p(m), 0), (p(m), im.shape[0]), c, t); cv2.line(im, (0, p(m)), (im.shape[1], p(m)), c, t)
    if m % 5 == 0: cv2.putText(im, str(m), (p(m) + 3, 14), 0, 0.5, (0, 0, 230), 2); cv2.putText(im, str(m), (2, p(m) - 3), 0, 0.5, (0, 0, 230), 2)
cv2.imwrite(f'{D}/{key}_grid.png', im)
