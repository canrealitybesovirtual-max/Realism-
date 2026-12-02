# Phase 0 tracer: 1999 DND guide floor plans (scans) -> rooms in plan metres.
# Usage: python3 -I trace_plans.py <scan dir> <out dir>
# Scans are reference only (never shipped). Grid: 7 x 7 bays, inner face of the outer wall on grid lines 0 and 7.
import sys, json, cv2, numpy as np
SRC, OUT = sys.argv[1], sys.argv[2]
BAY = 6.5                     # m (22 ft bays less the wall; interior 45.5 m, ~154 ft outside)
PPM = 20                      # raster px per metre
LO, HI = -1.5, 47.0           # raster extent (m)
CAL = {  # interior column centres (px) on grid lines 1..6, x and y, measured from each scan
 'l400': ('fpi-000.png', [204.5,306.2,409.6,512.2,614.2,716.8], [294.0,395.8,497.3,598.2,699.3,799.8]),
 'l300': ('fpi-001.png', [134.8,243.7,346.7,454.7,560.4,663.7], [236.1,337.9,440.2,543.0,644.9,749.4]),
 'l200': ('fpi-002.png', [143.1,249.0,350.5,459.2,566.5,671.8], [252.7,354.9,458.8,561.7,662.4,767.5]),
 'l100': ('fpi-003.png', [148.9,253.9,360.0,467.1,573.5,678.5], [244.1,347.7,451.3,551.2,655.4,760.1])}
N = int((HI - LO) * PPM)
def rectify(key):
    f, X, Y = CAL[key]
    im = cv2.imread(f'{SRC}/{f}', 0)
    # piecewise-linear map through the measured columns (handles scanner stretch), extrapolated past grid 1 and 6
    gx = np.arange(1, 7) * BAY; gy = np.arange(1, 7) * BAY
    m = LO + (np.arange(N) + 0.5) / PPM
    def interp(m, g, p):
        a0, b0 = np.polyfit(g[:2], p[:2], 1); a1, b1 = np.polyfit(g[-2:], p[-2:], 1)
        out = np.interp(m, g, p)
        out = np.where(m < g[0], a0 * m + b0, out); out = np.where(m > g[-1], a1 * m + b1, out); return out
    px = interp(m, gx, np.array(X)); py = interp(m, gy, np.array(Y))
    mx, my = np.meshgrid(px.astype(np.float32), py.astype(np.float32))
    return cv2.remap(im, mx, my, cv2.INTER_LINEAR, borderValue=255)
if __name__ == '__main__':
    for k in CAL:
        r = rectify(k); cv2.imwrite(f'{OUT}/{k}_rect.png', r)
        print(k, r.shape)
