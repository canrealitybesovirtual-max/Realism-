#!/usr/bin/env python3
"""CQC trailer edit: turns trailer.js frames into an MP4 (30 fps, 1280x720, H.264 + AAC).

  python3 cqc/tools/trailer_edit.py <frames dir> <out.mp4> [--title title.png] [--end end.png] [--max 55]

Clips = runs of drawn frames (log.json). Sound: the recorded AK takes on every shot the player fired, an impact and a
grunt / body fall on every kill, the room-tone bed under it, all from cqc/sounds. Title and end cards fade in / out.
"""
import json, os, random, shutil, subprocess, sys, tempfile
import numpy as np

FPS, SR = 30, 44100
HERE = os.path.dirname(os.path.abspath(__file__))
SND = os.path.join(HERE, '..', 'sounds')
args = sys.argv[1:]
src, out = args[0], args[1]
opt = lambda k, d=None: args[args.index('--' + k) + 1] if '--' + k in args else d
MAXS = float(opt('max', 55))
random.seed(7)

log = json.load(open(os.path.join(src, 'log.json')))
# clips: consecutive drawn frames
clips, cur = [], []
for r in log:
    if r['n'] >= 0: cur.append(r)
    elif cur: clips.append(cur); cur = []
if cur: clips.append(cur)
clips = [c for c in clips if len(c) >= 20]
# keep the intro (first clip, at most 4 s) and the fights; trim each fight clip to its action (first shot - 1 s .. last kill + 1.5 s)
keep = []
for k, c in enumerate(clips):
    if k == 0: keep.append(c[:120]); continue
    sh = [j for j in range(1, len(c)) if c[j]['shots'] > c[j - 1]['shots'] or c[j]['kills'] > c[j - 1]['kills']]
    if not sh: c = c[:60] if len(c) > 60 else c
    else: c = c[max(0, sh[0] - 30): min(len(c), sh[-1] + 45)]
    keep.append(c)
total = sum(len(c) for c in keep)
while total > MAXS * FPS and len(keep) > 2:       # too long: drop the quietest clip (fewest shots per frame)
    k = min(range(1, len(keep)), key=lambda i: (keep[i][-1]['shots'] - keep[i][0]['shots']) / len(keep[i]))
    total -= len(keep[k]); del keep[k]
print('clips', [len(c) for c in keep], 'total', total / FPS, 's')

tmp = tempfile.mkdtemp()
seq = os.path.join(tmp, 'seq'); os.makedirs(seq)
events, n = [], 0
for c in keep:
    for j, r in enumerate(c):
        shutil.copy(os.path.join(src, 'f%05d.jpg' % r['n']), os.path.join(seq, '%05d.jpg' % n))
        if j > 0:
            for _ in range(min(3, r['shots'] - c[j - 1]['shots'])): events.append((n / FPS, 'shot'))
            if r['kills'] > c[j - 1]['kills']: events.append((n / FPS, 'kill'))
        n += 1

def load(name):
    p = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(SND, name), '-f', 's16le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True)
    return np.frombuffer(p.stdout, np.int16).astype(np.float32) / 32768

TITLE_S = 3.0 if opt('title') else 0
END_S = 4.0 if opt('end') else 0
dur = TITLE_S + n / FPS + END_S
mix = np.zeros(int((dur + 2) * SR), np.float32)
def put(x, t, g):
    i = int(t * SR); x = x[: len(mix) - i]; mix[i:i + len(x)] += x * g
ak = [load('ak%d.mp3' % i) for i in range(1, 6)]
fle = [load('impFle%d.mp3' % i) for i in range(1, 6)]
gr = [load('grunt%d.mp3' % i) for i in range(1, 8)]
fall = load('fall.mp3')
bed = load('ambServer.mp3')
for t, kind in events:
    t += TITLE_S
    if kind == 'shot': put(random.choice(ak), t, 0.55)
    else:
        put(random.choice(fle), t, 0.35); put(random.choice(gr), t + 0.05, 0.4); put(fall, t + 0.7, 0.5)
reps = int(np.ceil(len(mix) / len(bed)))
put(np.tile(bed, reps)[: len(mix)], 0, 0.18)
peak = np.max(np.abs(mix)) or 1
mix = np.tanh(mix / peak * 1.6) / np.tanh(1.6) * 0.89          # soft limiter
fade = int(0.8 * SR); mix[-fade - 2 * SR:-2 * SR] *= np.linspace(1, 0, fade); mix[-2 * SR:] = 0
mix = mix[: int(dur * SR)]
wav = os.path.join(tmp, 'a.raw'); (mix * 32767).astype(np.int16).tofile(wav)

ins, fil, k = [], [], 0
if opt('title'):
    ins += ['-loop', '1', '-t', str(TITLE_S), '-framerate', str(FPS), '-i', opt('title')]
    fil.append(f'[{k}:v]scale=1280:720,format=yuv420p,fade=in:0:15,fade=out:{int(TITLE_S*FPS)-12}:12[v{k}]'); k += 1
ins += ['-framerate', str(FPS), '-i', os.path.join(seq, '%05d.jpg')]
fil.append(f'[{k}:v]scale=1280:720,format=yuv420p,fade=in:0:8[v{k}]'); k += 1
if opt('end'):
    ins += ['-loop', '1', '-t', str(END_S), '-framerate', str(FPS), '-i', opt('end')]
    fil.append(f'[{k}:v]scale=1280:720,format=yuv420p,fade=in:0:15,fade=out:{int(END_S*FPS)-20}:20[v{k}]'); k += 1
fil.append(''.join(f'[v{i}]' for i in range(k)) + f'concat=n={k}:v=1:a=0[v]')
cmd = ['ffmpeg', '-y', '-v', 'error'] + ins + ['-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', wav,
       '-filter_complex', ';'.join(fil), '-map', '[v]', '-map', f'{k}:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18',
       '-r', str(FPS), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-shortest', '-movflags', '+faststart', out]
subprocess.run(cmd, check=True)
shutil.rmtree(tmp)
print('wrote', out, round(dur, 1), 's', len(events), 'sound events')
