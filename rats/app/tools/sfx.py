#!/usr/bin/env python3
"""Builds the sound files from CC0 field recordings (freesound.org) and a few modelled impacts.

    python3 tools/sfx.py <work dir>     (downloads the sources there once, needs ffmpeg and numpy)

Writes public/assets/sfx/sfx.mp3 (every short sound in one file), src/audio/sprite.json (where each take is)
and the outdoor loops day.mp3, street.mp3, evening.mp3, rain.mp3. Sources and licences: docs/LICENSES.md.
"""
import json, os, re, subprocess, sys
import numpy as np

SR = 44100
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rat-sfx'
RAW = os.path.join(WORK, 'raw')
os.makedirs(RAW, exist_ok=True)
rng = np.random.default_rng(20261223)

# ── sources ──────────────────────────────────────────────────────────────
def curl(url, out=None):
    r = subprocess.run(['curl', '-sL', '-m', '120', '-A', 'Mozilla/5.0', url] + (['-o', out] if out else []), capture_output=True)
    return r.stdout.decode('utf8', 'replace')

def source(i):
    """Download one freesound recording, refusing anything whose page does not carry the CC0 deed."""
    f = f'{RAW}/{i}.ogg'
    if not os.path.exists(f):
        page = curl(f'https://freesound.org/s/{i}/')
        if 'creativecommons.org/publicdomain/zero/1.0' not in page: raise SystemExit(f'{i} is not CC0')
        url = next(u for a, u in re.findall(r'data-sound-id="(\d+)".{0,2500}?data-ogg="([^"]*)"', page, re.S) if a == str(i))
        curl(url.replace('-lq.', '-hq.'), f)
    return f

cache = {}
def load(i, channels=1):
    if (i, channels) not in cache:
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', source(i), '-ac', str(channels), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
        x = np.frombuffer(raw, np.float32).astype(np.float64)
        cache[i, channels] = x if channels == 1 else x.reshape(-1, channels)
    return cache[i, channels]

# ── tools ────────────────────────────────────────────────────────────────
def band(x, lo=0, hi=0, order=4):
    """Zero-phase band limit with Butterworth-shaped slopes."""
    n = len(x); pad = 4096
    y = np.fft.rfft(np.pad(x, (pad, pad)))
    f = np.fft.rfftfreq(n + 2 * pad, 1 / SR) + 1e-3
    if lo: y *= 1 / np.sqrt(1 + (lo / f) ** (2 * order))
    if hi: y *= 1 / np.sqrt(1 + (f / hi) ** (2 * order))
    return np.fft.irfft(y, n + 2 * pad)[pad:pad + n]

def plain(x, floor=0.03):
    """Take steady whistles out of a recording: whatever stands above its neighbours in the long-run spectrum is brought level with them."""
    n = 16384; p = np.mean([np.abs(np.fft.rfft(np.hanning(n) * x[j:j + n])) ** 2 for j in range(0, len(x) - n, n // 2)], 0)
    w = 420; q = np.pad(p, w, 'edge'); mid = np.array([np.median(q[j:j + 2 * w + 1]) for j in range(len(p))])
    g = np.clip(np.sqrt(mid / p), floor, 1); g = np.minimum(np.minimum(g, np.roll(g, 1)), np.roll(g, -1))
    return np.fft.irfft(np.fft.rfft(x) * np.interp(np.fft.rfftfreq(len(x), 1 / SR), np.fft.rfftfreq(n, 1 / SR), g), len(x))

def fade(x, a=0.002, b=0.012):
    x = x.copy(); h = len(x) // 2; na, nb = min(h, max(2, int(a * SR))), min(h, max(2, int(b * SR)))
    x[:na] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(na) / na)
    x[-nb:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(1, nb + 1) / nb)
    return x

def rate(x, k):
    """Play k times faster (pitch goes up with it)."""
    if k > 1: x = band(x, 0, SR / 2 / k * 0.95, 8)
    return np.interp(np.arange(0, len(x) - 1, k), np.arange(len(x)), x)

def cut(i, a, b, lo=0, hi=0, k=1.0, fa=0.003, fb=0.015):
    x = band(load(i)[int(a * SR):int(b * SR)], lo, hi)
    if k != 1: x = rate(x, k)
    return fade(band(x, 0, hi) if hi and k > 1 else x, fa, fb)      # played faster it would hiss: the upper limit holds for what is heard

def tame(x, over=11, by=0.25, win=0.004):
    """Hold single hard cracks back: what stands more than `over` dB above the usual level of the loud moments grows only `by` as fast."""
    n = int(win * SR) | 1; e = np.sqrt(np.convolve(x * x, np.hanning(n) / np.hanning(n).sum(), 'same') + 1e-14); e = np.maximum.reduce([np.roll(e, k) for k in (-n // 2, 0, n // 2)])
    top = np.sqrt((x * x).mean()) * 10 ** (over / 20); g = np.minimum(1, (e / top) ** (by - 1)); return x * np.convolve(g, np.ones(n) / n, 'same')

def denoise(x, noise, amount=1.6):
    """Spectral gate with a noise print from a quiet stretch of the same recording."""
    n, h = 1024, 256; w = np.hanning(n)
    fr = lambda s: np.stack([np.fft.rfft(w * s[j:j + n]) for j in range(0, len(s) - n, h)])
    p = np.sqrt((np.abs(fr(noise)) ** 2).mean(0))
    s = np.pad(x, (n, n)); S = fr(s); m = np.abs(S)
    g = np.clip(1 - amount * p / np.maximum(m, 1e-12), 0.02, 1)
    g[1:-1] = (g[:-2] + 2 * g[1:-1] + g[2:]) / 4
    out = np.zeros(len(s)); norm = np.zeros(len(s))
    for j, row in enumerate(S * g): out[j * h:j * h + n] += w * np.fft.irfft(row, n); norm[j * h:j * h + n] += w * w
    return (out / np.maximum(norm, 1e-6))[n:n + len(x)]

def loud(x):
    """A-weighted level of the loudest 50 ms, dB."""
    f = np.fft.rfftfreq(len(x), 1 / SR) + 1e-6; f2 = f * f
    a = 12194 ** 2 * f2 * f2 / ((f2 + 20.6 ** 2) * np.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2)) * 1.2589
    y = np.fft.irfft(np.fft.rfft(x) * a, len(x)) ** 2
    n = int(0.05 * SR); c = np.concatenate([[0], np.cumsum(y)])
    e = (c[n:] - c[:-n]).max() / n if len(y) > n else c[-1] / n
    return 10 * np.log10(e + 1e-14)

def soften(x, crest=19):
    """Round off needle peaks: nothing rises more than `crest` dB above the level of the loudest 50 ms. Ticks stay ticks, but close by they no longer prick."""
    top = 10 ** ((loud(x) + crest) / 20); n = int(0.0012 * SR) | 1; e = np.abs(np.pad(x, n))
    e = np.lib.stride_tricks.sliding_window_view(np.pad(e, n // 2), n).max(1); g = np.convolve(np.minimum(1, top / np.maximum(e, 1e-9)), np.hanning(n) / np.hanning(n).sum(), 'same'); return x * g[n:-n]

def ticks(i, a, b, lo=900, gap=0.09, above=14, count=99):
    """Onset times of separate impacts, loudest first choice kept in time order."""
    x = np.abs(band(load(i)[int(a * SR):int(b * SR)], lo)); n = 220
    e = 10 * np.log10(np.convolve(x * x, np.ones(n) / n, 'same')[::44] + 1e-14); base = np.median(e); out = []
    for j in np.argsort(-e):
        if e[j] < base + above or len(out) >= count: break
        if all(abs(j - o) * 44 / SR > gap for o in out): out.append(j)
    return [a + o * 44 / SR for o in sorted(out)]

def modes(freqs, decays, gains, dur):
    t = np.arange(int(dur * SR)) / SR
    return sum(g * np.sin(2 * np.pi * f * t + rng.uniform(0, 0.6)) * np.exp(-t / d) for f, d, g in zip(freqs, decays, gains))

def conv(x, ir, n=None):
    m = len(x) + len(ir); y = np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m)
    return y[:n] if n else y

def unit(x): return x / (np.abs(x).max() + 1e-12)
def rnd(a, b): return float(rng.uniform(a, b))
def noise(dur): return rng.standard_normal(int(dur * SR))

def place(out, x, t, g=1.0):
    """Mix x into a loop buffer at t seconds, wrapping round the end so the loop has no seam."""
    j = (int(t * SR) + np.arange(len(x))) % len(out); np.add.at(out, j, g * x)

def wrap(x, over=0.25):
    """Turn a stretch into a seamless loop by folding its tail over its head (equal power)."""
    n = int(over * SR); w = np.linspace(0, np.pi / 2, n)
    if x.ndim > 1: w = w[:, None]
    y = x[:-n].copy(); y[:n] = y[:n] * np.sin(w) + x[-n:] * np.cos(w)
    return y

# ── voices ───────────────────────────────────────────────────────────────
takes, loops = {}, {}
SQ = 143125   # a hand-tame pet rat, close microphone
SQUEAK = [(0.055, 0.135), (0.615, 0.70), (2.685, 2.765), (3.935, 4.03), (5.745, 5.845), (6.385, 6.52), (6.905, 7.065), (8.54, 8.70), (9.35, 9.56), (9.795, 9.985)]
takes['squeak'] = [cut(SQ, a, b, 1300, 9500, 1, 0.004, 0.025) for a, b in SQUEAK[3:]]
SC = 728086   # a rat protesting loudly
takes['squeal'] = [cut(SC, a, b, 1200, 8500, 1.12, 0.006, 0.06) for a, b in [(7.16, 7.70), (8.69, 9.20), (10.28, 10.68), (12.78, 13.16), (16.62, 17.18)]]

def peep(f0, f1, dur, bend, breath):
    """The soft upward 'bwip' of social grooming: 0.1 s, 2.2 to 4.3 kHz, two or three harmonics and a little breath."""
    n = int(dur * SR); u = np.arange(n) / n
    f = f0 + (f1 - f0) * u ** bend; f *= 1 + 0.006 * band(rng.standard_normal(n), 0, 60) * 8
    ph = 2 * np.pi * np.cumsum(f) / SR
    env = np.sin(np.pi * u ** 0.8) ** 1.4
    x = np.sin(ph) + 0.34 * np.sin(2 * ph + 0.4) + 0.1 * np.sin(3 * ph)
    return fade((x + breath * unit(band(rng.standard_normal(n), 2500, 8000))) * env, 0.004, 0.012)
takes['chirp'] = [peep(rnd(2150, 2700), rnd(3500, 4400), rnd(0.075, 0.115), rnd(0.8, 1.5), rnd(0.05, 0.14)) for _ in range(4)] \
    + [cut(SQ, a, b, 1600, 7500, rnd(1.12, 1.25), 0.008, 0.03) for a, b in SQUEAK[:4]]
PUP = load(841571); quiet = PUP[int(4.5 * SR):int(5.3 * SR)]; pup = denoise(PUP, quiet)
takes['pup'] = [fade(band(pup[int(a * SR):int(b * SR)], 2000, 11000), 0.006, 0.03) for a, b in
    [(1.46, 1.62), (1.66, 1.82), (1.86, 2.03), (2.10, 2.30), (3.32, 3.50), (3.58, 3.86), (3.94, 4.16)]]
takes['sneeze'] = [cut(742465, a, b, 450, 8000, k, 0.004, 0.05) for a, b, k in [(3.80, 3.97, 1.5), (0.36, 0.60, 2.0), (1.06, 1.30, 1.9), (2.42, 2.62, 2.1)]]

# ── paws: one real claw tick each, coloured by what it lands on ──────────
CLAW = 569255
claw = [cut(CLAW, t - 0.004, t + 0.03, 1500, 14000, rnd(1.05, 1.35), 0.001, 0.015) for t in ticks(CLAW, 0, 18, 2000, 0.12, 22, 24)]
def tick(j): return unit(claw[j % len(claw)])
pad = lambda lo, hi, d: unit(fade(band(noise(d), lo, hi) * np.exp(-np.arange(int(d * SR)) / SR / (d / 4)), 0.002, d / 3))
def step(kind, j):
    c = tick(j); n = int(0.12 * SR); out = np.zeros(n)
    def add(x, g): m = min(n, len(x)); out[:m] += g * x[:m]
    j1 = lambda f: f * rnd(0.93, 1.08)
    if kind == 'wire':      # thin steel bars: a bright short ring
        add(c, 0.5); add(unit(conv(c, modes([j1(2350), j1(4180), j1(6900), j1(9800)], [0.022, 0.016, 0.010, 0.006], [1, 0.8, 0.5, 0.3], 0.1))), 0.55); add(pad(150, 700, 0.03), 0.16)
    elif kind == 'metal':
        add(c, 0.6); add(unit(conv(c, modes([j1(1650), j1(3300), j1(5400)], [0.018, 0.013, 0.008], [1, 0.7, 0.4], 0.1))), 0.4); add(pad(150, 700, 0.03), 0.2)
    elif kind == 'plastic': # hollow tray
        add(c, 0.5); add(unit(conv(c, modes([j1(620), j1(1180), j1(2050)], [0.013, 0.010, 0.006], [1, 0.8, 0.5], 0.08))), 0.6); add(pad(180, 900, 0.03), 0.25)
    elif kind == 'wood':
        add(c, 0.45); add(unit(conv(c, modes([j1(430), j1(910), j1(1720)], [0.012, 0.008, 0.005], [1, 0.8, 0.5], 0.07))), 0.6); add(pad(150, 700, 0.03), 0.25)
    elif kind == 'floor':   # a solid floor gives less back than a shelf
        add(c, 0.6); add(unit(conv(c, modes([j1(300), j1(720)], [0.008, 0.005], [1, 0.6], 0.05))), 0.35); add(pad(120, 500, 0.03), 0.25)
    elif kind == 'card':
        add(band(c, 0, 5000), 0.35); add(unit(conv(c, modes([j1(260), j1(540), j1(980)], [0.012, 0.009, 0.005], [1, 0.8, 0.4], 0.07))), 0.7); add(pad(500, 3500, 0.04), 0.2)
    elif kind == 'bedding': # paper shreds giving under a paw
        t = rnd(12.2, 22.5); x = band(load(658429)[int(t * SR):int(t * SR) + n], 500, 9000)
        add(unit(x * np.exp(-(((np.arange(n) / SR - 0.035) / 0.026) ** 2))), 0.8); add(pad(150, 500, 0.05), 0.12)
    else:                   # fabric, rug, skin
        add(pad(140, 900, 0.045), 0.7); add(pad(900, 3500, 0.03), 0.14)
    return fade(out, 0.001, 0.03)
for s, many in (('wire', 9), ('metal', 7), ('plastic', 9), ('wood', 9), ('floor', 7), ('card', 7), ('bedding', 14), ('fabric', 7)):
    takes['step.' + s] = [step(s, 3 * j) for j in range(many)]

def land(hard, j, on='fabric'):
    """A 300 g body arriving: four paws within 25 ms and a low soft thump."""
    n = int(0.22 * SR); out = np.zeros(n); t = np.arange(n) / SR
    f = rnd(95, 125) if hard else rnd(70, 95)
    out += (0.8 if hard else 0.5) * np.sin(2 * np.pi * (f * t - 60 * t * t)) * np.exp(-t / (0.028 if hard else 0.04)) * (1 - np.exp(-t / 0.002))
    out[:int(0.09 * SR)] += (0.5 if hard else 0.6) * pad(150 if hard else 180, 900, 0.09)
    for k in range(4):
        x = step('plastic' if hard else on, j * 5 + k); a = int(rnd(0, 0.028) * SR); out[a:a + len(x)] += (0.5 if hard else 0.4) * x
    return fade(out, 0.001, 0.05)
takes['land.hard'] = [land(True, j) for j in range(4)]; takes['land.soft'] = [land(False, j) for j in range(4)]; takes['land.bedding'] = [land(False, j, 'bedding') for j in range(5)]

# ── things the rats and the player handle ────────────────────────────────
takes['rustle.paper'] = [cut(344244, a, a + d, 350, 10000, 1, 0.04, 0.12) for a, d in [(0.5, 0.42), (1.5, 0.55), (2.6, 0.5), (4.4, 0.45), (5.6, 0.6), (6.7, 0.5)]]
NEST = load(541229); nest = denoise(NEST, NEST[int(26.6 * SR):int(28.4 * SR)], 1.3)               # a hamster making its nest
takes['rustle.bedding'] = [fade(band(nest[int(a * SR):int((a + d) * SR)], 350, 8500), 0.06, 0.2) for a, d in
    [(21.5, 0.8), (22.5, 0.6), (23.4, 0.9), (24.5, 0.7), (28.8, 0.9), (30.1, 0.7), (31.6, 1.0), (32.9, 0.6), (35.0, 0.8)]]
takes['rustle.cloth'] = [cut(435290, a, b, 200, 7000, 1, 0.05, 0.15) for a, b in [(0.05, 0.6), (1.4, 2.0), (3.1, 3.7), (4.9, 5.5)]]

def ball(g=1.0):
    """The steel ball in a sipper tube: a couple of tiny knocks a few milliseconds apart."""
    out = np.zeros(int(0.09 * SR)); t = 0.0
    for k in range(rng.integers(2, 4)):
        x = modes([rnd(2300, 2600), rnd(5600, 6300), rnd(8600, 9500), rnd(11500, 12800)], [0.010, 0.007, 0.005, 0.003], [0.5, 1, 0.7, 0.35], 0.045) + 0.3 * pad(3000, 12000, 0.045)
        x = fade(x, 0.0004, 0.01); a = int(t * SR); m = min(len(x), len(out) - a); out[a:a + m] += g * (0.62 ** k) * x[:m]; t += rnd(0.007, 0.017)
    return out
def lick():
    """One touch of the tongue: the ball jumps in the spout and settles."""
    out = np.pad(ball(), (0, int(0.06 * SR))); x = ball(rnd(0.15, 0.35)); a = int(rnd(0.03, 0.05) * SR); out[a:a + len(x)] += x
    b = modes([rnd(390, 440), rnd(900, 1050)], [0.02, 0.012], [1, 0.5], 0.1); out[:len(b)] += 0.10 * b   # felt through the bottle
    return fade(out, 0.0006, 0.04)
takes['bottle'] = [lick() for _ in range(8)]
takes['lever'] = [cut(637671, t - 0.012, t + 0.11, 250, 7000, 1.0, 0.004, 0.05) for t in ticks(637671, 0, 10.8, 900, 0.6, 20, 6)][:5]
takes['door'] = [cut(594453, 2.64, 3.5, 250, 9000, 1, 0.004, 0.25), cut(594453, 8.86, 9.55, 250, 9000, 1, 0.004, 0.2), cut(594453, 13.66, 14.4, 250, 9000, 1, 0.004, 0.25),
                 cut(478030, 4.82, 5.6, 250, 9000, 1, 0.004, 0.25), cut(478030, 20.28, 21.1, 250, 9000, 1, 0.004, 0.25)]
CK = ticks(513862, 0, 4.7, 900, 0.1, 20, 12)                                                  # press and release of the metal tongue
takes['clicker'] = [cut(513862, a - 0.006, b + 0.09, 500, 9000, 1, 0.003, 0.05) for a, b in zip(CK[::2], CK[1::2])]
def morsel():
    """A dry biscuit put down or dropped: a few light knocks close together."""
    out = np.zeros(int(0.3 * SR)); t = 0.0
    for k in range(rng.integers(3, 5)): x = 0.55 * step('card', rng.integers(24)) + 0.45 * step('wood', rng.integers(24)); a = int(t * SR); m = min(len(x), len(out) - a); out[a:a + m] += 0.6 ** k * x[:m]; t += rnd(0.03, 0.06) * 0.8 ** k
    return fade(out, 0.001, 0.05)
takes['treat'] = [morsel() for _ in range(4)]
takes['pour'] = [cut(137243, a, a + 1.5, 300, 9000, 0.85, 0.15, 0.5) for a in (3.2, 6.3, 9.4)]
WALK = [t for t in ticks(635054, 1.5, 7.8, 60, 0.45, 8, 12)]
takes['footfall.wood'] = [cut(635054, t - 0.06, t + 0.24, 60, 4500, 1, 0.02, 0.12) for t in WALK][:8]
takes['footfall.rug'] = [cut(853599, t - 0.08, t + 0.26, 70, 3500, 1, 0.03, 0.14) for t in ticks(853599, 0, 24, 200, 0.55, 5, 8)]
takes['switch'] = [cut(352866, t - 0.006, t + 0.10, 300, 8500, 0.9, 0.002, 0.05) for t in ticks(352866, 0, 18, 900, 0.5, 20, 6)]
def curtain(a, b, c):
    x = cut(435290, a, a + 1.3, 200, 7000, 1, 0.2, 0.5); y = cut(668998, b, c, 500, 7000, 0.8, 0.05, 0.2); y = 0.6 * y * np.abs(x).max() / np.abs(y).max()
    out = x.copy(); s = int(0.2 * SR); m = min(len(y), len(out) - s); out[s:s + m] += y[:m]; return out
takes['curtain'] = [curtain(8.0, 0.08, 0.62), curtain(10.1, 0.80, 1.35), curtain(12.3, 0.08, 0.62)]

# The roof of the nest box: a small wooden lid lifted off or laid down, and two fingers tapped on it.
takes['lid.open'] = [cut(676420, a, b, 120, 4500, 0.9, 0.02, 0.10) for a, b in [(8.88, 9.32), (11.36, 11.76), (16.28, 16.64), (19.02, 19.46), (27.34, 27.74)]]
takes['lid.shut'] = [cut(676420, t - 0.12, t + 0.24, 120, 4500, 0.9, 0.03, 0.12) for t in (7.66, 15.07, 17.82, 20.43, 23.34, 28.84)]                 # wood meets wood 0.13 s in
KNOCK = cut(742356, 0.03, 0.17, 120, 4500, 1.15, 0.002, 0.06)
def tap():
    out = np.zeros(int(0.42 * SR))
    for t, g in ((0, 1), (rnd(0.14, 0.18), rnd(0.6, 0.85))): x = rate(KNOCK, rnd(0.94, 1.08)); a = int(t * SR); m = min(len(x), len(out) - a); out[a:a + m] += g * x[:m]
    return fade(out, 0.002, 0.05)
takes['tap'] = [tap() for _ in range(4)]
takes['water'] = [tame(cut(335755, a, a + 2.1, 150, 6000, 1, 0.12, 0.6)) for a in (1.50, 3.65, 6.10)]                                       # poured into a bottle, gulp by gulp

# ── interface: felt-tipped mallets on small wooden bars ──────────────────
def bar(f, dur=0.9, g=1.0):
    x = modes([f, 3.93 * f, 9.4 * f], [0.20 * (440 / f) ** 0.5, 0.045, 0.012], [1, 0.16, 0.03], dur)
    n = int(0.05 * SR); x[:n] += 0.12 * unit(band(noise(0.05), 200, 1400)) * np.exp(-np.arange(n) / SR / 0.008)
    return g * fade(x, 0.004, 0.2)
def tune(notes):
    n = int((max(t for _, t, _ in notes) + 0.95) * SR); out = np.zeros(n)
    for f, t, g in notes: x = bar(f, 0.9, g); a = int(t * SR); out[a:a + len(x)] += x
    return fade(out, 0.002, 0.2)
G4, A4, B4, D5, E5, G5 = 392.0, 440.0, 493.9, 587.3, 659.3, 784.0
takes['key'] = [cut(118206, t - 0.004, t + 0.07, 250, 6500, 1, 0.001, 0.04) for t in (2.76, 4.85, 6.92, 10.83, 12.83, 18.29)]            # a trackpad pressed
takes['type'] = [cut(853602, t - 0.006, t + 0.075, 200, 6500, 1, 0.002, 0.04) for t in (1.38, 2.19, 2.84, 3.28, 3.71, 4.82, 5.18, 5.67, 5.91, 6.12)]   # keys of a laptop
takes['chime'] = [tune([(G4, 0, 0.8), (D5, 0.13, 1)]), tune([(A4, 0, 0.8), (E5, 0.13, 1)])]
takes['coin'] = [tune([(B4, 0, 0.9), (G5, 0.08, 0.7)]), tune([(D5, 0, 0.9), (G5, 0.08, 0.7)])]
def birth(order):
    out = tune([(G4, 0, 0.45), (B4, 0.22, 0.45), (D5, 0.44, 0.5)]); out = np.pad(out, (0, int(0.5 * SR)))
    for k, j in enumerate(order): x = 0.5 * unit(takes['pup'][j]); a = int((0.55 + 0.27 * k + rnd(0, 0.06)) * SR); out[a:a + len(x)] += x
    return out
takes['birth'] = [birth((0, 3, 4)), birth((1, 5, 2))]

# ── sounds that go on ────────────────────────────────────────────────────
RUSK = tame(band(load(143250), 350, 9500))                                                      # a rat gnawing a rusk
loops['chew'] = wrap(RUSK[int(2.95 * SR):int(15.9 * SR)], 0.12)

BITE = [t for t in ticks(143250, 2.9, 16, 900, 0.1, 12, 40)]
def gnaw():
    """The incisors drawn over wood: runs of five to seven strokes a second, each a dry scrape in the block's own low voice."""
    out = np.zeros(int(11.0 * SR)); t = 0.05
    while t < 10.4:
        end = min(t + rnd(0.7, 2.2), 10.6); hz = rnd(5.0, 7.0)
        while t < end:
            b = BITE[rng.integers(len(BITE))]; x = unit(fade(RUSK[int((b - 0.03) * SR):int((b + 0.05) * SR)], 0.012, 0.03)); x = rate(x, rnd(0.8, 1.1))
            block = modes([rnd(380, 450), rnd(690, 860), rnd(1180, 1480), rnd(2000, 2500)], [0.007, 0.005, 0.004, 0.003], [1, 0.8, 0.6, 0.35], 0.05)       # the teeth meet it elsewhere each time
            x = 0.55 * unit(conv(x, block)) + 0.45 * unit(band(np.pad(x, (0, len(block))), 0, 4200)); place(out, x, t, rnd(0.35, 1) ** 1.3); t += rnd(0.88, 1.14) / hz
        t += rnd(0.25, 0.9)
    return out
loops['gnaw'] = tame(gnaw())

GR = load(219140)                                                                              # a rat bruxing: single grinds of the incisors
grind = [unit(fade(band(GR[int(a * SR):int(b * SR)], 1100, 12000), 0.0015, 0.008)) for a, b in [(0.050, 0.062), (0.190, 0.202), (0.2285, 0.242), (0.281, 0.297), (0.307, 0.3195)]]
def brux():
    out = np.zeros(int(9.0 * SR)); t = 0.05
    while t < 8.6:
        end = min(t + rnd(0.7, 2.0), 8.7); hz = rnd(6.5, 11)
        while t < end:
            g = rnd(0.35, 1) ** 1.5; place(out, rate(grind[rng.integers(5)], rnd(0.9, 1.35)), t, g)
            if rng.random() < 0.45: place(out, rate(grind[rng.integers(5)], rnd(1.1, 1.5)), t + rnd(0.014, 0.03), 0.6 * g)
            t += rnd(0.7, 1.45) / hz
        t += rnd(0.15, 0.6)
    e = np.convolve(np.abs(out), np.hanning(4000) / 2000, 'same'); return out + 1.5 * e * unit(band(noise(9.0), 3000, 9000))   # the grinding between the ticks
loops['brux'] = brux()

FUR = [t for t in ticks(695629, 7.3, 11.9, 2500, 0.2, 3, 16)]
stroke = [unit(cut(695629, t - 0.06, t + 0.06, 900, 7000, 1.7, 0.012, 0.02)) for t in FUR]
def scratch():
    out = np.zeros(int(8.4 * SR)); t = 0.0
    while t < 8.1:
        end = t + rnd(0.6, 1.1); hz = rnd(11.5, 13.5); k = 0
        while t < min(end, 8.25):
            x = stroke[rng.integers(len(stroke))]; place(out, x * np.exp(-np.linspace(0, rnd(1.2, 2.6), len(x))), t, rnd(0.45, 1) * (1 if k else 0.6)); place(out, tick(rng.integers(24)), t + 0.02, rnd(0.03, 0.10)); place(out, pad(130, 650, 0.04), t + 0.012, rnd(0.18, 0.34)); t += rnd(0.93, 1.07) / hz; k += 1
        t += rnd(0.18, 0.45)
    return out
loops['scratch'] = scratch()

TONGUE = ticks(791359, 0.6, 14.5, 1500, 0.07, 8, 60)
def tongue(k): t = TONGUE[rng.integers(len(TONGUE))]; return unit(cut(791359, t - 0.022, t + 0.05, 700, 8000, k, 0.008, 0.025))
def lap():
    """Quick wet licks, six or seven a second, each knocking the steel ball in the spout; a breath now and then, and a bubble rising in the bottle."""
    out = np.zeros(int(11.0 * SR)); t = 0.05
    while t < 10.6:
        end = min(t + rnd(1.6, 3.4), 10.7); hz = rnd(6.1, 6.9)
        while t < end:
            place(out, tongue(rnd(1.3, 1.6)), t, rnd(0.25, 0.6))
            if rng.random() < 0.86: place(out, unit(ball()), t + rnd(0.008, 0.02), rnd(0.12, 0.5) ** 1.2)
            t += rnd(0.93, 1.09) / hz
        t += rnd(0.18, 0.4)
    bub = unit(fade(rate(band(load(395556)[int(3.1 * SR):int(3.45 * SR)], 200, 5000), 1.5), 0.01, 0.04))
    for t in (2.6, 7.3): place(out, bub, t, 0.3); place(out, rate(bub, 1.25), t + 0.19, 0.2)
    return out
loops['lap'] = lap()

def sniff():
    """Bursts of quick breaths, in and out, six to ten a second, with rests; every burst from another place and at another pace."""
    s = band(load(353107)[int(0.56 * SR):int(2.02 * SR)], 1200, 7500); s = s / np.sqrt(np.convolve(s * s, np.ones(8820) / 8820, 'same') + 1e-7)
    out = np.zeros(int(10.5 * SR)); t = 0.02
    while t < 9.8:
        k = rnd(1.05, 1.75); d = min(rnd(0.55, 1.4), len(s) / SR); a = rnd(0, len(s) / SR - d); x = rate(s[int(a * SR):int((a + d) * SR)], k)
        if t + len(x) / SR > 10.4: break
        place(out, fade(band(x, 0, 7500), 0.05, 0.08), t, rnd(0.6, 1)); t += len(x) / SR + rnd(0.15, 0.8)
    return out
loops['sniff'] = sniff()

def groom():
    """Washing: short runs of small damp licks, then the forepaws drawn over the fur, with little rests between."""
    out = np.zeros(int(12.0 * SR)); t = 0.05
    soft = [unit(cut(695629, t - 0.08, t + 0.09, 500, hi, k, 0.05, 0.07)) for t in FUR for hi, k in ((4200, 1.05), (5500, 1.3), (6500, 1.6))]
    while t < 11.2:
        end = min(t + rnd(0.7, 2.1), 11.5)
        if rng.random() < 0.55:
            hz = rnd(5.6, 7.0)
            while t < end: place(out, tongue(rnd(1.15, 1.45)), t, rnd(0.3, 0.8)); t += rnd(0.88, 1.14) / hz
        else:
            hz = rnd(3.8, 5.2)
            while t < end: place(out, soft[rng.integers(len(soft))], t, 0.8 * rnd(0.3, 1) ** 1.4); t += rnd(0.8, 1.25) / hz
        t += rnd(0.2, 0.75)
    return out
loops['groom'] = groom()

SHRED = [t for t in ticks(658429, 11.8, 23, 700, 0.16, 5, 30)]
def dig():
    """Both forepaws raking, 8-9 strokes a second for about a second, then a breath and a push."""
    bed = wrap(band(load(541229)[int(28.5 * SR):int(34.3 * SR)], 400, 9000), 0.3); bed *= 0.05 / np.sqrt((bed * bed).mean()); out = 0.35 * np.tile(bed, 2); t = 0.0; n = len(out) / SR
    while t < n - 0.25:
        end = min(t + rnd(0.7, 1.3), n - 0.2); hz = rnd(7.8, 9.2)
        while t < end: a = rng.choice(SHRED); place(out, 0.3 * unit(cut(658429, a - 0.045, a + 0.055, 450, 9000, rnd(1.0, 1.2), 0.012, 0.025)), t, rnd(0.6, 1)); t += rnd(0.92, 1.08) / hz
        t += rnd(0.12, 0.3)
    return out
loops['dig'] = dig()

def wheel():
    """A solid plastic running wheel, 0.28 m across, at 1 m/s: rolling rumble that breathes once a turn, air, and a faint axle."""
    turn = np.pi * 0.28; n = int(4 * turn * SR); ov = int(0.3 * SR); th = 2 * np.pi * np.arange(n) / (turn * SR)
    f = lambda lo, hi: wrap(band(rng.standard_normal(n + ov), lo, hi, 2), 0.3)
    rms = lambda x: x / np.sqrt((x * x).mean())
    x = 1.0 * rms(f(70, 330)) * (1 + 0.35 * np.sin(th) + 0.15 * np.sin(2 * th + 1)) + 0.22 * rms(f(350, 1500)) * (1 + 0.45 * np.sin(th + 0.7)) + 0.035 * rms(f(1500, 6000)) * (1 + 0.5 * np.sin(th + 1.2))
    axle = unit(band(noise(0.06), 900, 2600) * np.hanning(int(0.06 * SR)))
    for k in range(4): place(x, axle, (k + 0.31) * turn, 0.5); place(x, axle, (k + 0.36) * turn, 0.28)
    return x
loops['wheel'] = wheel()

# ── pack ─────────────────────────────────────────────────────────────────
GUARD = 0.06
def pack():
    parts, sprite, t = [], {'takes': {}, 'loops': {}}, 0.0
    def push(x):
        nonlocal t; parts.append(x); t += len(x) / SR
    click = np.zeros(int(0.2 * SR)); click[int(0.1 * SR)] = 0.9; push(click)       # decoders add different leading silence: this mark says how much
    push(np.zeros(int(0.1 * SR)))
    for name, xs in takes.items():
        xs = [soften(x) for x in xs]; xs = [x * 10 ** (-loud(x) / 20) for x in xs]; k = 0.7 / max(np.abs(x).max() for x in xs)
        sprite['takes'][name] = {'db': round(20 * np.log10(k), 1), 'at': []}
        for x in xs:
            sprite['takes'][name]['at'].append([round(t, 4), round(len(x) / SR, 4)]); push(x * k); push(np.zeros(int(GUARD * SR)))
    for name, x in loops.items():
        x = soften(x, 20)
        k = 0.7 / np.abs(x).max(); g = int(GUARD * SR); y = x * k; push(np.concatenate([y[-g:], y, y[:g]]))
        a = t - len(x) / SR - GUARD; sprite['loops'][name] = {'db': round(loud(y), 1), 'at': [round(a, 5), round(len(x) / SR, 5)]}; push(np.zeros(int(GUARD * SR)))
    return np.concatenate(parts), sprite

def mp3(x, path, kbps):
    ch = 1 if x.ndim == 1 else x.shape[1]
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-map_metadata', '-1', path], input=x.astype(np.float32).tobytes(), check=True)

def outdoor(i, a, dur, lo, hi):
    """A stereo stretch folded into a loop, padded with its own ends so a decoder's leading silence does not matter."""
    x = load(i, 2)[int(a * SR):int((a + dur + 3) * SR)]; return wrap(np.stack([band(x[:, c], lo, hi, 2) for c in (0, 1)], 1), 3.0)
def crickets(dur):
    """Field crickets well down the garden: each calls for a few seconds and rests longer, none in step with another, blurred by leaves and distance."""
    n = int(dur * SR); far = outdoor(648470, 6, dur, 700, 5500)[:n]
    x = np.stack([level(plain(far[:, c]), -52) for c in (0, 1)], 1)
    for f, every, g, pan, dull in ((4420, 0.41, 0.0075, 0.25, 4200), (4610, 0.52, 0.0060, 0.80, 3800), (4260, 0.60, 0.0060, 0.55, 3600), (4730, 0.46, 0.0040, 0.10, 3400), (4520, 0.71, 0.0040, 0.95, 3400)):
        y = np.zeros(n); t = rnd(0, 6)
        while t < dur - 1:
            rest = t + rnd(3, 8); swell = rnd(0.5, 1)
            while t < min(rest, dur - 1):
                for p in range(rng.integers(3, 5)):
                    m = int(0.017 * SR); u = np.arange(m) / m
                    place(y, swell * np.sin(2 * np.pi * f * (1 + 0.01 * (u - 0.5)) * u * 0.017) * np.sin(np.pi * u) ** 1.2, t + p * 0.031, 0.6 + 0.13 * p)
                t += every * rnd(0.86, 1.22)
            t += rnd(3, 11)
        y = band(y, 0, dull, 1); k = int(0.45 * SR); tail = np.exp(-np.arange(k) / SR / 0.11) * rng.standard_normal(k); y = 0.6 * y + 0.055 * conv(y, tail, n)
        x[:, 0] += g * np.cos(pan * np.pi / 2) * y; x[:, 1] += g * np.sin(pan * np.pi / 2) * y
    return x
def level(x, db): return x * 10 ** ((db - 10 * np.log10((x * x).mean())) / 20)
def loopfile(name, x):
    p = int(0.3 * SR); x = np.clip(x, -0.98, 0.98); mp3(np.concatenate([x[-p:], x, x[:p]]), f'{out}/{name}.mp3', 80); return {'s': round(len(x) / SR, 5), 'db': round(10 * np.log10((x * x).mean()), 1)}

if __name__ == '__main__':
    out = f'{APP}/public/assets/sfx'; os.makedirs(out, exist_ok=True)
    x, sprite = pack(); mp3(x, f'{out}/sfx.mp3', 96)
    day = level(outdoor(691629, 30, 45, 120, 9000), -27)                                       # garden and street of a German suburb
    street = level(outdoor(403489, 20, 40, 60, 1800), -30)                                    # a quiet street at night
    evening = level(crickets(46.0), -36)
    rain = level(outdoor(416209, 12, 40, 120, 9000), -27)                                      # rain on a window, heard from inside
    sprite['beds'] = {'day': loopfile('day', day), 'street': loopfile('street', street), 'evening': loopfile('evening', evening), 'rain': loopfile('rain', rain)}
    json.dump(sprite, open(f'{APP}/src/audio/sprite.json', 'w'), separators=(',', ':'))
    print('sprite', round(len(x) / SR, 1), 's', {k: len(v['at']) for k, v in sprite['takes'].items()}, sprite['beds'])
    print({f: os.path.getsize(f'{out}/{f}') // 1024 for f in os.listdir(out)}, 'KB')
    if '--wav' in sys.argv:
        os.makedirs(f'{WORK}/out', exist_ok=True)
        for k, v in takes.items(): mp3(np.concatenate([np.concatenate([unit(t), np.zeros(8820)]) for t in v]), f'{WORK}/out/{k}.mp3', 192)
        for k, v in loops.items(): mp3(unit(v), f'{WORK}/out/{k}.mp3', 192)
