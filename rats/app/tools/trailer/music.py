"""The two minutes of the trailer out of "Glad To Be Stuck Inside" (HoliznaCC0, CC0): whole bars of the recording, joined just before a downbeat.

    python edit.py candidates/Glad_To_Be_Stuck_Inside.mp3      ->  small-hours-trailer.wav (48 kHz stereo, 120.0 s, -20 LUFS) and small-hours-trailer.json
"""
import json, subprocess, sys
import numpy as np, pyloudnorm, soundfile as sf

SR, BPM = 48000, 85.0
BAR = 4 * 60 / BPM
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', sys.argv[1], '-ar', str(SR), '-ac', '2', '-f', 'f64le', '-'], capture_output=True, check=True).stdout
x = np.frombuffer(raw).reshape(-1, 2)
N = 120 * SR
at = lambda bar: round(bar * BAR * SR)
# Film bars 0-28: the recording from its beginning. 28-36: its bars 36-44. 36-41: its own ending, 52-57. The bars before 28, 36, 44 and 52 are the
# same bar played again (they agree to 0.94-0.98), so half a tenth of a second of one can become the other unheard.
parts = [(0, 0, 28), (28, 36, 44), (36, 52, 57)]
out, fade = np.zeros((N, 2)), round(0.05 * SR)
up = np.linspace(0, 1, fade)[:, None]
for i, (to, a, b) in enumerate(parts):
    s = x[at(a) - (fade if i else 0): min(at(b), len(x))].copy()
    if i: s[:fade] *= up
    if i < 2: s[-fade:] *= 1 - up
    k = at(to) - (fade if i else 0)
    out[k:k + len(s)] += s[: N - k]
# The ending of the recording is faded out within 14 s. Lifted again a little (from bar 38 on), so that the last chord does not come out of nothing ...
t = np.arange(N) / SR / BAR
lift = 10 ** (np.interp(t, [37.5, 38.5, 40, 41], [0, 5, 9, 9]) / 20)
out *= lift[:, None]
# ... and the last chord of the band once more, on the title: struck softly, left to ring, and gone before the end.
end = x[at(52) + 96: at(54)].copy()
end[:240] *= np.linspace(0, 1, 240)[:, None]
u = np.arange(len(end)) / len(end)
end *= (10 ** (-3 / 20) * np.cos(np.pi / 2 * np.clip((u - 0.25) / 0.75, 0, 1)) ** 1.5)[:, None]
k = at(40) + 96
tail = np.arange(N - at(40)) / SR
out[at(40):] *= np.exp(-tail / 0.8)[:, None]
out[k:k + len(end)] += end
meter = pyloudnorm.Meter(SR)
out *= 10 ** ((-20 - meter.integrated_loudness(out)) / 20)
assert len(out) == N and abs(out).max() < 0.95
sf.write('small-hours-trailer.wav', out, SR, subtype='PCM_24')
beats = [round(k * 60 / BPM, 4) for k in range(170)]
json.dump({
    'file': 'small-hours-trailer.wav', 'seconds': 120.0, 'rate': SR, 'bpm': BPM, 'key': 'G major (G for two bars, E minor for two)', 'lufs': round(meter.integrated_loudness(out), 2),
    'peak_db': round(20 * np.log10(abs(out).max()), 2),
    'source': {'title': 'Glad To Be Stuck Inside', 'artist': 'HoliznaCC0', 'album': 'Lo-fi And Chill', 'licence': 'CC0 1.0',
               'page': 'https://freemusicarchive.org/music/holiznacc0/lo-fi-and-chill/glad-to-be-stuck-insidemp3/'},
    'cut': [{'film_bar': f, 'source_bars': [a, b]} for f, a, b in parts] + [{'film_bar': 40, 'source_bars': [52, 54]}],
    'parts': [
        {'name': n, 'bar': b, 'at': round(b * BAR, 3), 'frame': round(b * BAR * 24), 'what': w} for b, n, w in [
            (0, 'dusk', 'a warm pad swells out of nothing'), (4, 'lamp', 'drums and piano come in'), (8, 'awake', 'hats and bass: everything plays'),
            (20, 'hush', 'hats and bass rest'), (24, 'play', 'everything again'), (28, 'hush 2', 'hats and bass rest'),
            (32, 'evening', 'everything for the last time'), (36, 'asleep', 'only the pad, G then E minor'), (40, 'title', 'one last soft G, ringing out')]],
    'bars': [round(k * BAR, 4) for k in range(43)], 'beats': beats}, open('small-hours-trailer.json', 'w'), indent=1)
