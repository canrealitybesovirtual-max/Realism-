# Runtime audio from the freesound sources in assets-src/audio/<kind>/<id>.ogg -> assets/audio/<kind>/<name>.ogg
#  - engine loops: steady-rpm windows cut from real recordings (rpm estimated from the firing frequency,
#    4-cylinder assumption) and made seamless with an equal-power crossfade
#  - loops (surfaces, weather, ambience, crowd): the steadiest window of the take, crossfaded
#  - one-shots: silence trimmed, faded
# all loudness-normalised (EBU R128, ffmpeg loudnorm), Ogg Vorbis 44.1 kHz. python3 tools/build_audio.py [name filter ...]
import os, json, subprocess, wave, numpy as np
H = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.join(H, '..', 'assets-src', 'audio'); OUT = os.path.join(H, '..', 'assets', 'audio')
TMP = os.path.join(SRC, '_tmp'); os.makedirs(TMP, exist_ok=True)
SR = 44100
def decode(path, ch):
    w = os.path.join(TMP, 'dec.wav'); subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', path, '-ac', str(ch), '-ar', str(SR), w], check=True)
    f = wave.open(w); x = np.frombuffer(f.readframes(f.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    return x.reshape(-1, ch)
def encode(x, out, lufs, q=5):
    os.makedirs(os.path.dirname(out), exist_ok=True); w = os.path.join(TMP, 'enc.wav')
    y = np.clip(x, -1, 1); f = wave.open(w, 'wb'); f.setnchannels(y.shape[1]); f.setsampwidth(2); f.setframerate(SR); f.writeframes((y * 32767).astype(np.int16).tobytes()); f.close()
    af = f'loudnorm=I={lufs}:TP=-1.5:LRA=11' if len(y) > SR * 0.5 else 'volume=0dB'
    if len(y) <= SR * 0.5:   # loudnorm needs > 0.4 s: peak-normalise short one-shots instead
        pk = np.abs(y).max() or 1; y = y / pk * 0.7; f = wave.open(w, 'wb'); f.setnchannels(y.shape[1]); f.setsampwidth(2); f.setframerate(SR); f.writeframes((y * 32767).astype(np.int16).tobytes()); f.close()
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', w, '-af', af, '-ar', str(SR), '-c:a', 'libvorbis', '-q:a', str(q), out], check=True)
def loopify(x, xf=0.25):
    n = int(xf * SR); n = min(n, len(x) // 4)
    head, body, tail = x[:n], x[n:len(x) - n], x[len(x) - n:]
    t = np.linspace(0, 1, n)[:, None]; mix = tail * np.cos(t * np.pi / 2) + head * np.sin(t * np.pi / 2)
    return np.concatenate([body, mix])          # end flows into the start without a click
def steadiest(x, dur):
    n = int(dur * SR)
    if len(x) <= n: return x
    hop = SR // 4; best, bi = 1e9, 0
    e = np.sqrt(np.convolve((x ** 2).mean(1), np.ones(SR // 8) / (SR // 8), 'same'))
    for i in range(0, len(x) - n, hop):
        seg = e[i:i + n]; m = seg.mean()
        if m < 1e-3: continue
        score = seg.std() / m - 0.3 * np.log10(m)   # steady and not too quiet
        if score < best: best, bi = score, i
    return x[bi:bi + n]
def trim(x, thr_db=-45, pad=0.03):
    a = np.abs(x).max(1); thr = a.max() * 10 ** (thr_db / 20); idx = np.where(a > thr)[0]
    if not len(idx): return x
    s, e = max(0, idx[0] - int(pad * SR)), min(len(x), idx[-1] + int(pad * 4 * SR))
    y = x[s:e].copy(); f = min(len(y) // 4, int(0.01 * SR)); y[:f] *= np.linspace(0, 1, f)[:, None]; g = min(len(y) // 4, int(0.08 * SR)); y[-g:] *= np.linspace(1, 0, g)[:, None]
    return y
def overrun(x, rpm, seed):
    # off-load (overrun) version of a seamless on-load engine loop, for the load crossfade at runtime.
    # On overrun the throttle is shut: the cylinders fire weakly and unevenly (burble, an occasional
    # skipped or late firing), the low-end punch drops and intake / exhaust flow noise is left.
    # Every step is periodic over the loop (an integer number of firing cycles, FFT filtering), so the
    # result loops as seamlessly as the source.
    rng = np.random.default_rng(seed); n = len(x); ff = rpm / 30.0                # 4-cyl: 2 firings / rev
    K = max(4, int(round(n * ff / SR))); L = n / K                                 # whole firing cycles
    u = rng.random(K); g = 0.5 + 0.3 * rng.random(K); g[u < 0.12] = 0.12; g[u > 0.94] = 1.35   # skip / burble pop
    t = (np.arange(n) / L) % K; k0 = np.floor(t).astype(int); fr = t - k0       # position within each cycle
    w = 0.5 - 0.5 * np.cos(np.pi * np.clip((fr - 0.85) / 0.15, 0, 1))           # 15 % ramp into the next cycle
    env = g[k0] * (1 - w) + g[(k0 + 1) % K] * w
    y = x[:, 0] * env
    f = np.fft.rfftfreq(n, 1 / SR); Y = np.fft.rfft(y)
    fc = max(900.0, ff * 7)
    H = 1 / np.sqrt(1 + (f / fc) ** 4)                                            # 2nd-order low-pass
    H *= np.where(f < ff * 1.6, 10 ** (-5 / 20), 1.0)                             # less low-end punch
    y = np.fft.irfft(Y * H, n)
    hiss = np.fft.irfft(np.fft.rfft(rng.standard_normal(n)) * np.exp(-((np.log(np.maximum(f, 1) / 1800)) ** 2) / 0.35), n)
    y = y + hiss / (np.abs(hiss).max() + 1e-9) * np.abs(y).max() * 0.12 * env
    return y[:, None]
def highpass(x, hz):
    # zero-phase FFT high-pass (4th order magnitude): strips the engine from a turbo / gear whine take
    f = np.fft.rfftfreq(len(x), 1 / SR); H = 1 / np.sqrt(1 + (hz / np.maximum(f, 1)) ** 8)
    return np.stack([np.fft.irfft(np.fft.rfft(x[:, c]) * H, len(x)) for c in range(x.shape[1])], 1).astype(np.float32)
def fade(x, a=0.02, b=0.3):
    y = x.copy(); fa, fb = int(a * SR), min(int(b * SR), len(y) // 3); y[:fa] *= np.linspace(0, 1, fa)[:, None]; y[-fb:] *= np.linspace(1, 0, fb)[:, None]; return y
# [out name, kind/src id, mode, args, channels, LUFS]
#   mode 'cut': args = (start, end) seconds, looped;   'loop': args = window seconds;   'shot': args = max seconds (None = whole)
#   'clip': args = (start, end) one-shot excerpt
#   'tone': args = (start, end, high-pass Hz) looped after a high-pass (turbo whistle, gear whine: the runtime
#           sets the pitch with playbackRate);  'hpclip': args = (start, end, high-pass Hz) one-shot excerpt
#   a src with an extension is a file under assets-src/audio (owner uploads), else <kind>/<freesound id>.ogg
JOBS = [
  # engine (rpm values are estimates from the firing frequency, 4-cyl assumption)
  ('engine/rallycross_idle_1650', 'engine/179668', 'cut', (5.9, 9.35), 1, -20),
  ('engine/rally_ext_1330', 'engine/814880', 'cut', (87.25, 88.4), 1, -20),
  ('engine/rally_ext_2500', 'engine/814880', 'cut', (41.8, 45.85), 1, -18),
  ('engine/rally_ext_4000', 'engine/814880', 'cut', (60.9, 61.8), 1, -17),
  ('engine/rally_ext_5600', 'engine/814880', 'cut', (99.3, 100.7), 1, -16),
  ('engine/rally_ext_6150', 'engine/814880', 'cut', (20.8, 21.9), 1, -16),
  # off-load (overrun) loops at the same rpm points, derived from the on-load windows (overrun())
  ('engine/rally_off_1330', 'engine/814880', 'off', (87.25, 88.4, 1330), 1, -24),
  ('engine/rally_off_2500', 'engine/814880', 'off', (41.8, 45.85, 2500), 1, -22),
  ('engine/rally_off_4000', 'engine/814880', 'off', (60.9, 61.8, 4000), 1, -21),
  ('engine/rally_off_5600', 'engine/814880', 'off', (99.3, 100.7, 5600), 1, -20),
  ('engine/rally_off_6150', 'engine/814880', 'off', (20.8, 21.9, 6150), 1, -20),
  ('engine/onboard_3100', 'engine/481726', 'cut', (8.0, 21.3), 1, -18),
  ('engine/interior_3100', 'engine/152661', 'cut', (9.05, 10.1), 1, -18),
  ('engine/interior_4000', 'engine/152661', 'cut', (18.95, 20.1), 1, -17),
  ('engine/turbo_dyno_4900', 'engine/496171', 'cut', (11.25, 13.25), 1, -16),
  ('engine/turbo_dyno_5350', 'engine/496171', 'cut', (16.25, 18.4), 1, -16),
  ('engine/wrx_idle_revs', 'engine/273334', 'shot', None, 1, -18),
  ('engine/dyno_rev_sweep', 'engine/496171', 'shot', None, 1, -16),
  ('engine/rallycross_start', 'engine/179667', 'shot', None, 2, -18),
  ('engine/rally_passby', 'engine/377133', 'shot', None, 2, -18),
  ('engine/racing_passby', 'engine/319397', 'shot', None, 2, -18),
  ('engine/ascona_passby_distant', 'engine/536281', 'shot', None, 2, -20),
  ('engine/onboard_contact_mini', 'engine/669622', 'shot', None, 1, -18),
  ('engine/underhood_accel', 'engine/141240', 'shot', 40, 1, -18),
  ('turbo/spool_blowoff', 'turbo/659544', 'shot', None, 1, -18),
  # turbo from the owner's copy of freesound 496171 (dyno pull, CC0): whistle held at full boost (24.0-25.45 s,
  # compressor tone ~10.5 kHz), the spool-down whistle after the lift (30.4-33.6 s, 12.9 -> 8.5 kHz)
  ('turbo/whistle_496171', 'owner/freesound_496171_editboy23_dyno_turbo.wav', 'tone', (24.0, 25.45, 3500), 1, -26),
  ('turbo/spooldown_496171', 'owner/freesound_496171_editboy23_dyno_turbo.wav', 'hpclip', (30.4, 33.6, 4500), 1, -26),
  # straight-cut reverse gear whine (freesound 275805, CC BY 3.0): steady window, ~365 Hz mesh tone + harmonics
  ('gearbox/whine_275805', 'gearbox/275805', 'tone', (5.6, 7.1, 220), 1, -24),
  ('antilag/antilag_bangs', 'antilag/797835', 'shot', None, 1, -16),
  ('antilag/backfire_1', 'antilag/105351', 'shot', None, 1, -16),
  ('antilag/backfire_2', 'antilag/385935', 'shot', None, 1, -16),
  ('antilag/backfire_reverb', 'antilag/675723', 'shot', None, 1, -16),
  ('gearbox/shift_lotus_up', 'gearbox/697836', 'shot', None, 1, -20),
  ('gearbox/shift_lotus_down', 'gearbox/697837', 'shot', None, 1, -20),
  ('gearbox/gear_select', 'gearbox/629324', 'shot', None, 1, -20),
  ('gearbox/column_select', 'gearbox/118243', 'shot', None, 1, -20),
  ('gearbox/shift_elantra', 'gearbox/116598', 'shot', None, 1, -20),
  # surfaces
  ('surface/gravel_tyres_1', 'gravel/251661', 'loop', 10, 1, -20),
  ('surface/gravel_tyres_2', 'gravel/251662', 'loop', 16, 1, -20),
  ('surface/gravel_road', 'gravel/341069', 'loop', 6, 1, -20),
  ('surface/gravel_long', 'gravel/521272', 'loop', 30, 1, -20),
  ('surface/gravel_wheelspin', 'gravel/152657', 'shot', None, 1, -18),
  ('surface/forest_road_gravel', 'gravel/411206', 'loop', 20, 1, -20),
  ('surface/gravel_interior', 'gravel/784177', 'loop', 30, 1, -20),
  ('surface/stones_hits', 'stones/179365', 'shot', None, 1, -18),
  ('surface/gravel_impacts', 'stones/179341', 'shot', None, 1, -18),
  ('surface/tarmac_interior_1', 'tarmac/383476', 'loop', 30, 1, -20),
  ('surface/tarmac_interior_2', 'tarmac/50910', 'loop', 30, 1, -20),
  ('surface/tarmac_interior_3', 'tarmac/179121', 'loop', 30, 1, -20),
  ('surface/tyre_squeak', 'skid/104026', 'shot', None, 1, -16),
  ('surface/handbrake_turn_1', 'skid/76804', 'shot', None, 1, -16),
  ('surface/handbrake_turn_2', 'skid/76805', 'shot', None, 1, -16),
  ('surface/handbrake_turn_3', 'skid/71741', 'shot', None, 1, -16),
  ('surface/tyre_squeal', 'skid/71739', 'shot', None, 1, -16),
  ('surface/mud_stuck_wheelspin', 'mud/675266', 'shot', 45, 1, -18),
  ('surface/mud_pool_loop', 'mud/783118', 'loop', 12, 1, -20),
  ('surface/puddle_splash', 'mud/563021', 'shot', None, 1, -16),
  ('surface/puddle_car', 'mud/18412', 'shot', None, 1, -18),
  ('surface/offroad_4x4_dirt_puddles', 'mud/668552', 'loop', 40, 1, -20),
  ('surface/snow_ice_tyres', 'snow/71099', 'loop', 8, 1, -20),
  ('surface/wet_snow_cars', 'snow/66048', 'loop', 20, 2, -20),
  ('surface/snow_crunch_steps', 'snow/559459', 'loop', 15, 1, -20),
  # impacts / glass
  ('impact/car_crash', 'impact/237375', 'shot', None, 1, -14),
  ('impact/car_crash_glass', 'impact/592388', 'shot', None, 1, -14),
  ('impact/metal_hit', 'impact/321482', 'shot', None, 1, -14),
  ('impact/hood_impact', 'impact/329516', 'shot', None, 1, -14),
  ('impact/fast_collision', 'impact/332056', 'shot', None, 1, -14),
  ('impact/collision', 'impact/332058', 'shot', None, 1, -14),
  ('impact/clank_collision', 'impact/151624', 'shot', None, 1, -14),
  ('impact/tree_trunk_hits', 'impact/550918', 'shot', None, 1, -14),
  ('impact/rock_smash', 'impact/512243', 'shot', None, 1, -14),
  ('impact/tree_falling', 'impact/139952', 'shot', None, 1, -16),
  ('glass/glass_break', 'glass/221528', 'shot', None, 1, -14),
  ('glass/glass_smash', 'glass/244238', 'shot', None, 1, -14),
  ('glass/breaking_glass_long', 'glass/204777', 'shot', None, 1, -16),
  # weather / ambience
  ('ambience/rain_on_car_hood', 'rain/79872', 'loop', 25, 2, -22),
  ('ambience/rain_inside_car', 'rain/219245', 'loop', 40, 2, -22),
  ('ambience/rain_light_rural', 'rain/200273', 'loop', 40, 2, -24),
  ('ambience/rain_heavy', 'rain/507902', 'loop', 40, 2, -22),
  ('ambience/wind_strong', 'wind/459981', 'loop', 30, 2, -22),
  ('ambience/wind_inside_car', 'wind/82267', 'loop', 40, 2, -22),
  ('ambience/wind_in_trees', 'wind/150174', 'loop', 40, 2, -24),
  ('ambience/wind_strong_2', 'wind/97397', 'loop', 25, 2, -22),
  ('ambience/forest_spring_afternoon', 'forest/385280', 'loop', 60, 2, -26),
  ('ambience/wind_trees_birds', 'forest/538197', 'loop', 30, 2, -26),
  ('ambience/forest_day', 'forest/517042', 'loop', 60, 2, -26),
  ('ambience/mountain_wind_birds', 'forest/288899', 'loop', 60, 2, -26),
  # spectators
  ('crowd/large_crowd_distance', 'crowd/360703', 'loop', 45, 2, -22),
  ('crowd/roaring_crowd', 'crowd/130568', 'shot', None, 2, -18),
  ('crowd/crowd_cheering', 'crowd/365132', 'shot', None, 2, -18),
  ('crowd/cheer_clap', 'crowd/221568', 'shot', None, 2, -18),
  ('crowd/applause_large', 'crowd/160493', 'loop', 30, 2, -20),
  ('crowd/rallycross_passby_commentator', 'crowd/179666', 'shot', None, 2, -18),
  ('crowd/airhorn', 'crowd/64476', 'shot', None, 1, -16),
  ('crowd/airhorn_short', 'crowd/68999', 'shot', None, 1, -16),
  # start / misc
  ('start/short_beep_countdown', 'start/368779', 'shot', None, 1, -16),
  ('start/countdown_signal', 'start/385928', 'shot', None, 1, -16),
  ('start/race_countdown', 'start/434795', 'shot', None, 1, -16),
  ('misc/flag_waving', 'misc/221090', 'loop', 10, 2, -22),
  ('misc/helicopter_bell407', 'misc/348991', 'loop', 30, 2, -20),
]
import sys
ONLY = sys.argv[1:]   # optional name filters: python3 tools/build_audio.py engine/rally_off
report = []
for name, src, mode, arg, ch, lufs in JOBS:
    if ONLY and not any(o in name for o in ONLY): continue
    p = os.path.join(SRC, src if os.path.splitext(src)[1] else src + '.ogg')
    if not os.path.exists(p) or os.path.getsize(p) < 1000: report.append((name, 'MISSING')); continue
    x = decode(p, ch)
    if mode == 'cut': y = loopify(x[int(arg[0] * SR):int(arg[1] * SR)], 0.12 if arg[1] - arg[0] < 1.5 else 0.25)
    elif mode == 'off': y = overrun(loopify(x[int(arg[0] * SR):int(arg[1] * SR)], 0.12 if arg[1] - arg[0] < 1.5 else 0.25), arg[2], arg[2])
    elif mode == 'loop': y = loopify(steadiest(x, arg + 0.5), 0.5)
    elif mode == 'clip': y = fade(x[int(arg[0] * SR):int(arg[1] * SR)])
    elif mode == 'tone': y = loopify(highpass(x[int(arg[0] * SR):int(arg[1] * SR)], arg[2]), 0.3)
    elif mode == 'hpclip': y = fade(highpass(x[int(arg[0] * SR):int(arg[1] * SR)], arg[2]), 0.03, 0.6)
    else:
        y = trim(x)
        if arg and len(y) > arg * SR: y = fade(y[:int(arg * SR)])
    out = os.path.join(OUT, name + '.ogg'); encode(y, out, lufs)
    report.append((name, '%.1fs' % (len(y) / SR), '%d KB' % (os.path.getsize(out) // 1024)))
for r in report: print(*r)
