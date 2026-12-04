# ambientCG (CC0) PBR sets for procedural stage props -> assets/tex/props/<name>_{diff,nor,rough}.webp
# (diff carries the opacity map in alpha where the set has one: spectator tape, sign plate).
# python3 tools/build_prop_textures.py
import os
from PIL import Image
H = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.join(H, '..', 'assets-src', 'decals', 'ambientcg'); OUT = os.path.join(H, '..', 'assets', 'tex', 'props')
os.makedirs(OUT, exist_ok=True)
SETS = {  # name: (ambientCG id, px)
  'tape_red_white': ('Tape002', 1024), 'tape_yellow_black': ('Tape001', 1024), 'sign_warning_plate': ('Sign001', 512),
  'straw': ('ThatchedRoof001A', 1024), 'plastic_textured': ('Plastic006', 512), 'rubber': ('Rubber004', 512),
}
for name, (aid, px) in SETS.items():
    d = os.path.join(SRC, aid); p = lambda m: os.path.join(d, f'{aid}_2K-JPG_{m}.jpg')
    col = Image.open(p('Color')).convert('RGB').resize((px, px), Image.LANCZOS)
    if os.path.exists(p('Opacity')):
        col = col.convert('RGBA'); col.putalpha(Image.open(p('Opacity')).convert('L').resize((px, px), Image.LANCZOS))
    col.save(os.path.join(OUT, f'{name}_diff.webp'), 'WEBP', quality=88)
    Image.open(p('NormalGL')).convert('RGB').resize((px, px), Image.LANCZOS).save(os.path.join(OUT, f'{name}_nor.webp'), 'WEBP', quality=90)
    Image.open(p('Roughness')).convert('L').resize((px // 2, px // 2), Image.LANCZOS).save(os.path.join(OUT, f'{name}_rough.webp'), 'WEBP', quality=88)
    print(name, aid, px)
