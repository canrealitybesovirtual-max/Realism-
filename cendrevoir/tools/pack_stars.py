# Packs the Yale Bright Star Catalogue (5th ed., Hoffleit & Warren; via brettonw/YaleBrightStarCatalog bsc5-short.json)
# into cendrevoir/starsdata.mjs: every star to visual magnitude 6.2, as base64 Int16 quadruples
# (RA x 100 deg, Dec x 100 deg, V x 100, temperature / 10 K). Usage: python3 pack_stars.py bsc5-short.json
import json, sys, re, base64, struct
stars = json.load(open(sys.argv[1]))
def ra(s):
    h, m, sec = [float(x) for x in re.findall(r'[\d.]+', s)]
    return (h + m / 60 + sec / 3600) * 15
def dec(s):
    d, m, sec = [float(x) for x in re.findall(r'[\d.]+', s)]
    v = d + m / 60 + sec / 3600
    return -v if s.strip().startswith('-') else v
out = []
for st in stars:
    if 'RA' not in st or 'V' not in st: continue
    v = float(st['V'])
    if v > 6.2: continue
    k = float(st.get('K') or 5800)
    out.append((round(ra(st['RA']) * 100) - 18000, round(dec(st['Dec']) * 100), round(v * 100), round(min(k, 30000) / 10)))
out.sort(key=lambda r: r[2])
b = b''.join(struct.pack('<4h', *r) for r in out)
js = ('// Yale Bright Star Catalogue (5th edition, Hoffleit & Warren, NASA ADC / CDS), stars to magnitude 6.2, packed by\n'
      '// tools/pack_stars.py: base64 Int16 x 4 per star: RA x 100 - 18000 (deg), Dec x 100 (deg), V x 100, temperature / 10 (K).\n'
      f'export const STAR_N = {len(out)};\nexport const STARS_B64 = "{base64.b64encode(b).decode()}";\n')
open(sys.argv[2] if len(sys.argv) > 2 else 'starsdata.mjs', 'w').write(js)
print(len(out), 'stars', len(js), 'bytes')
