# Cut the co-driver take (freesound 833028, SentientMattress, CC-BY 4.0) into one file per call.
# Word timings come from a speech-recognition pass (faster-whisper small.en) saved in
# assets-src/audio/codriver/833028_words.json; clips are cut at the silences around each phrase.
# Output: assets/audio/codriver/<call>.ogg + index.json. python3 tools/split_codriver.py
import os, json, re, subprocess, wave, numpy as np
H = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.join(H, '..', 'assets-src', 'audio', 'codriver'); OUT = os.path.join(H, '..', 'assets', 'audio', 'codriver')
os.makedirs(OUT, exist_ok=True); SR = 44100
tmp = os.path.join(SRC, '_dec.wav'); subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', os.path.join(SRC, '833028.ogg'), '-ac', '1', '-ar', str(SR), tmp], check=True)
f = wave.open(tmp); x = np.frombuffer(f.readframes(f.getnframes()), dtype=np.int16).astype(np.float32) / 32768
words = json.load(open(os.path.join(SRC, '833028_words.json')))
# phrases from the word timings: a new call starts after punctuation, after a pause, or at "into" / "and" / "onto"
phr, cur = [], []
for k, w in enumerate(words):
    t = w[2].lower().strip(); prev = words[k - 1] if k else None
    pv = prev[2].lower().strip(' ,.') if prev else ''
    starter = (t.strip(',.') in ('opens', 'tightens', 'over', 'jump', 'crest', 'care', 'caution') and pv not in ('into', 'and', 'over', 'onto')) or \
              (t.strip(',.') in ('one', 'two', 'three', 'four', 'five', 'six', '1', '2', '3', '4', '5', '6') and pv in ('left', 'right'))
    brk = prev is not None and (starter or prev[2].rstrip()[-1:] in ',.!?' or w[0] - prev[1] > 0.3 or (t in ('into', 'and', 'onto') and prev[2].lower().strip(' ,.') != 'and'))
    if brk and cur: phr.append(cur); cur = []
    cur.append(w)
if cur: phr.append(cur)
hop = SR // 100; env = np.array([np.sqrt(np.mean(x[i:i + hop] ** 2)) for i in range(0, len(x) - hop, hop)])
def quiet(t0, t1):   # quietest 10 ms frame between two times
    i0, i1 = int(t0 * 100), max(int(t0 * 100) + 1, int(t1 * 100)); return (i0 + int(np.argmin(env[i0:i1]))) / 100
cuts = [max(0, phr[0][0][0] - 0.1)] + [quiet(phr[k][-1][1] - 0.05, phr[k + 1][0][0] + 0.05) for k in range(len(phr) - 1)] + [min(len(x) / SR, phr[-1][-1][1] + 0.3)]
regions = [[cuts[k], cuts[k + 1], ' '.join(w[2] for w in phr[k])] for k in range(len(phr))]
NUM = {'1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five', '6': 'six'}
index, used = [], {}
for a, b, text in regions:
    key = re.sub(r'[^a-z0-9]+', '_', ' '.join(NUM.get(t, t) for t in re.findall(r"[a-z0-9']+", text.lower())).replace("'", '')).strip('_')
    if not key: continue
    n = used.get(key, 0); used[key] = n + 1; name = key if not n else f'{key}_{n + 1}'
    s, e = int(a * SR), int(b * SR)
    y = x[s:e].copy(); fa, fb = int(0.005 * SR), int(0.04 * SR); y[:fa] *= np.linspace(0, 1, fa); y[-fb:] *= np.linspace(1, 0, fb)
    w = os.path.join(SRC, '_clip.wav'); o = wave.open(w, 'wb'); o.setnchannels(1); o.setsampwidth(2); o.setframerate(SR); o.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes()); o.close()
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', w, '-af', 'volume=0dB', '-c:a', 'libvorbis', '-q:a', '5', os.path.join(OUT, name + '.ogg')], check=True)
    index.append({'file': name + '.ogg', 'text': text, 'start': round(a, 2), 'dur': round((e - s) / SR, 2)})
# one peak level for all clips (consistent loudness without per-clip pumping)
json.dump({'source': 'https://freesound.org/people/SentientMattress/sounds/833028/', 'license': 'CC-BY 4.0', 'author': 'SentientMattress', 'clips': index}, open(os.path.join(OUT, 'index.json'), 'w'), indent=1)
for t in (tmp, os.path.join(SRC, '_clip.wav')):
    if os.path.exists(t): os.remove(t)
for f in os.listdir(OUT):
    if f.endswith('.ogg') and f not in {c['file'] for c in index}: os.remove(os.path.join(OUT, f))
print(len(index), 'clips'); print(', '.join(c['file'][:-4] for c in index))
