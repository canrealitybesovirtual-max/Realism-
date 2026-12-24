#!/usr/bin/env python3
"""Lays the pictures of two builds over each other. usage: tools/same.py DIR_BEFORE DIR_AFTER [--write DIR]
Per picture: the largest difference of any pixel (of 255), the mean, the share of pixels off by more than 2 and by more than 8, and the
largest difference after a blur of 9 pixels, which is what an eye could notice. If both were run with the part "trace", also says whether the rats lived the same two minutes. --write saves the difference, ten times as strong."""
import sys, os, json
import numpy as np
from PIL import Image, ImageFilter
a, b = sys.argv[1:3]
w = sys.argv[sys.argv.index('--write') + 1] if '--write' in sys.argv else None
T = [json.load(open(f'{d}/perf.json')).get('trace') if os.path.exists(f'{d}/perf.json') else None for d in (a, b)]
if all(T):
    odd = next((i for i, (p, q) in enumerate(zip(*T)) if p != q), None)
    print('lives: the same for', len(T[0]), 'seconds' if odd is None else f'seconds asked, but they part at second {odd}:\n  {T[0][odd]}\n  {T[1][odd]}')
names = sorted(n for n in os.listdir(a) if n.endswith('.png') and os.path.exists(f'{b}/{n}'))
print(f"{'picture':22} {'max':>4} {'mean':>7} {'>2 %':>7} {'>8 %':>7} {'soft':>5}")
for n in names:
    x, y = (Image.open(f'{d}/{n}').convert('RGB') for d in (a, b))
    if x.size != y.size:
        print(f'{n:22} sizes differ {x.size} {y.size}'); continue
    d = np.abs(np.asarray(x, np.int16) - np.asarray(y, np.int16)).max(2)
    p, q = (np.asarray(i.filter(ImageFilter.BoxBlur(4)), np.int16) for i in (x, y))
    s = np.abs(p - q).max()
    print(f'{n:22} {d.max():4} {d.mean():7.3f} {100 * (d > 2).mean():7.3f} {100 * (d > 8).mean():7.3f} {s:5}')
    if w:
        os.makedirs(w, exist_ok=True); Image.fromarray(np.clip(d * 10, 0, 255).astype(np.uint8)).save(f'{w}/{n}')
