# Wall water runs (GRAPHICS_PLAN.md phase 6): three CC0 ambientCG "Leaking" surfaces (wet streak photos) packed into one
# tileable RGB texture: each channel = how wet (1 = a run), from the scan's roughness (wet = smooth) normalised to its dry
# background. The level shader reads one channel per wall stretch instead of evaluating streak noise.
# Usage: python3 -I zombie-complex/tools/build_streaks.py <dir with Leaking017A/, Leaking016A/, Leaking012A/ (1K-JPG zips unpacked)>
import sys, os, numpy as np
from PIL import Image
src = sys.argv[1]; out = os.path.join(os.path.dirname(__file__), '..', 'textures', 'streaks.jpg')
ch = []
for a in ['Leaking017A', 'Leaking016A', 'Leaking012A']:
    r = np.asarray(Image.open(f'{src}/{a}/{a}_1K-JPG_Roughness.jpg').convert('L').resize((512, 512), Image.LANCZOS), np.float32) / 255
    bg = np.percentile(r, 80)
    w = np.clip((bg - r) / max(bg, 1e-3), 0, 1) ** 0.8
    ch.append((w * 255).astype(np.uint8))
Image.fromarray(np.stack(ch, -1)).save(out, quality=90)
print('wrote', out, [float(c.mean() / 255) for c in ch])
