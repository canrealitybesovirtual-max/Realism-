"""Build rocket/assets/earth_dem.bin.gz from NOAA ETOPO1 (public domain) netCDF grids fetched from ERDDAP:
  global 0.1 deg: https://coastwatch.pfeg.noaa.gov/erddap/griddap/etopo180.nc?altitude[(-90):6:(90)][(-180):6:(180)]
  local 1 arc-min around Kourou: ...?altitude[(1.2):1:(9.2)][(-56.8):1:(-48.8)]
Usage: python3 make_dem.py global.nc local.nc out.bin.gz
Format (little-endian): magic 'DEM1', then per grid: int32 nlat, int32 nlon, float32 lat0, lon0, dlat, dlon,
then nlat*nlon int16 heights (m) row-delta coded. Ocean (ETOPO <= 0 m) is stored as -1; land as max(h, 1).
"""
import struct, sys, gzip, numpy as np

def read_nc(path):   # minimal netCDF-3 classic reader: returns {var: array}
    b = open(path, 'rb').read(); p = 4
    def u32():
        nonlocal p; v = struct.unpack('>I', b[p:p + 4])[0]; p += 4; return v
    def name():
        nonlocal p; n = u32(); s = b[p:p + n].decode(); p += (n + 3) // 4 * 4; return s
    TS = {1: 'b', 2: 'c', 3: 'h', 4: 'i', 5: 'f', 6: 'd'}; SZ = {1: 1, 2: 1, 3: 2, 4: 4, 5: 4, 6: 8}
    def atts():
        nonlocal p; tag = u32(); n = u32()
        for _ in range(n):
            name(); t = u32(); k = u32(); p += (k * SZ[t] + 3) // 4 * 4
    u32()  # numrecs
    tag = u32(); n = u32(); dims = []
    for _ in range(n): dims.append((name(), u32()))
    atts()
    tag = u32(); n = u32(); out = {}
    for _ in range(n):
        nm = name(); nd = u32(); ids = [u32() for _ in range(nd)]; atts(); t = u32(); vs = u32(); off = u32()
        shape = [dims[i][1] for i in ids]; cnt = int(np.prod(shape))
        out[nm] = np.frombuffer(b, dtype='>' + TS[t], count=cnt, offset=off).reshape(shape)
    return out

def grid(path):
    v = read_nc(path); lat = v['latitude'].astype(float); lon = v['longitude'].astype(float); h = v['altitude'].astype(np.int32)
    q = np.where(h <= 0, -1, np.maximum(h, 1)).astype(np.int16)
    d = q.copy(); d[:, 1:] = q[:, 1:] - q[:, :-1]
    return struct.pack('<iiffff', len(lat), len(lon), lat[0], lon[0], lat[1] - lat[0], lon[1] - lon[0]) + d.astype('<i2').tobytes()

if __name__ == "__main__":
    open(sys.argv[3], 'wb').write(gzip.compress(b'DEM1' + grid(sys.argv[1]) + grid(sys.argv[2]), 9))
