# Runtime audio from the freesound sources in assets-src/audio/<kind>/<id>.ogg (and the owner's full-quality WAVs in
# assets-src/audio/owner/) -> assets/audio/<kind>/<name>.ogg
#  - one-shot banks (BANKS): several takes in one file + json, drawn at random at runtime (exhaust pops, crackle)
#  - engine grain pools (GRAIN_POOLS below, played by src/fx/engine-grains.js): real takes with every firing
#    cycle marked and labelled with its rpm; the old steady-rpm loops (mode cut) remain as the fallback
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
OWNER_814 = 'owner/freesound_814880__monte32__rally-car-takeoff.wav'       # full-quality WAV of freesound 814880 (CC0)
OWNER_WRX = 'owner/freesound_273334__ulose2piranha__wrx-exhaust-sounds.wav'  # full-quality WAV of freesound 273334 (CC0)
OWNER_GRAVEL = 'owner/freesound_336787__luminadii__count-down-and-drive-away-car-rally-gravel.wav'   # CC BY 4.0
JOBS = [
  # engine (rpm values are estimates from the firing frequency, 4-cyl assumption)
  ('engine/rallycross_idle_1650', 'engine/179668', 'cut', (5.9, 9.35), 1, -20),
  ('engine/rally_ext_1330', 'engine/814880', 'cut', (87.25, 88.4), 1, -20),
  ('engine/rally_ext_2500', 'engine/814880', 'cut', (41.8, 45.85), 1, -18),
  ('engine/rally_ext_4000', 'engine/814880', 'cut', (60.9, 61.8), 1, -17),
  ('engine/rally_ext_5600', 'engine/814880', 'cut', (99.3, 100.7), 1, -16),
  ('engine/rally_ext_6150', 'engine/814880', 'cut', (20.8, 21.9), 1, -16),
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
  # owner recording 336787 (luminadii, CC BY 4.0): the gravel thrown up by a rally car's launch (3.85-6.0 s, a
  # one-shot), and its steadiest spray (4.15-5.65 s) high-passed above the engine as the wheelspin spray loop
  ('surface/gravel_launch_336787', OWNER_GRAVEL, 'clip', (3.85, 6.0), 1, -18),
  ('surface/gravel_spray_336787', OWNER_GRAVEL, 'tone', (4.15, 5.65, 900), 1, -20),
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
  # start clock: a real recorded beeper (385928, CC0): the short count beep and the long GO tone
  ('start/beep_count', 'start/385928', 'clip', (0.0, 0.56), 1, -18),
  ('start/beep_go', 'start/385928', 'clip', (2.985, 3.95), 1, -18),
  ('misc/flag_waving', 'misc/221090', 'loop', 10, 2, -22),
  ('misc/helicopter_bell407', 'misc/348991', 'loop', 30, 2, -20),
]
# ---- engine grain pools (src/fx/engine-grains.js) ------------------------------------------------------
# A pool is real engine sound with every firing cycle marked and labelled with its rpm. At runtime the
# grain player strings together runs of a few consecutive cycles picked at random from cycles near the
# wanted rpm, resampled to it and joined at cycle starts (phase-aligned), so nothing ever repeats at a
# loop period. Material: windows of real recordings where one engine line can be followed (steady, rising
# or, for overrun, falling revs: a sweep is fine, every cycle carries its own rpm).
#   segment = (source, start s, end s, (lo, hi) Hz band of the tracked engine line, rpm per Hz of that line)
#   firing line (2nd order of a 4-cylinder) -> 30 rpm / Hz; its 2x harmonic -> 15
#   a 6th field 'hs' tracks the fundamental by harmonic summation (hs_track) instead of one spectral line:
#   needed for fast sweeps (a launch, a free rev) where the single-line tracker loses the line
OWNER_DYNO = 'owner/freesound_496171_editboy23_dyno_turbo.wav'
GRAIN_POOLS = {
  # on load: the rally cars of 814880 (owner's full-quality WAV): steady holds, pulls and three launches
  'engine/grains_on': ([
    (OWNER_814, 86.9, 88.55, (72, 108), 30),    # ~2650 rpm (the old "1330" window: firing 88 Hz)
    (OWNER_814, 42.2, 46.7, (72, 100), 30),     # ~2500 held (launch control)
    (OWNER_814, 60.7, 62.25, (235, 300), 15),   # ~4000 (2x firing line tracked)
    (OWNER_814, 96.95, 100.9, (88, 200), 30),   # 3400 -> 5600 pull
    (OWNER_814, 91.0, 93.4, (66, 260), 30),     # 2600 -> 7000 pull
    (OWNER_814, 94.0, 95.5, (150, 260), 30),    # 5450 -> 7000 pull
    (OWNER_814, 20.0, 22.2, (190, 262), 30),    # 7100 -> 6000
    (OWNER_814, 35.0, 35.9, (50, 200), 30, 'hs'),     # launch: 1650 -> 5200
    (OWNER_814, 12.55, 14.15, (55, 230), 30, 'hs'),   # pull 1800 -> 6650
    (OWNER_814, 70.85, 71.4, (70, 190), 30, 'hs'),    # pull 2450 -> 5100
  ], -18, 3.5),
  # overrun (throttle shut, revs falling): the dyno lift (owner 496171, 5800 -> 1700), lifts of the 814880 cars,
  # and the WRX's free-rev decays (owner 273334: boxer burble, 3000 -> 1000)
  'engine/grains_off': ([
    # only the top of the dyno lift (5830 -> 4750): below that its 2nd firing harmonic dominates (the fundamental
    # 6 dB under it, the dyno's intake / turbo), which reads as an octave jump next to the rally cars' overrun
    (OWNER_DYNO, 25.6, 26.2, (80, 440), 15),
    (OWNER_814, 3.9, 5.6, (90, 170), 30, 'hs'),       # 4650 -> 3300
    (OWNER_814, 71.4, 72.45, (110, 185), 30, 'hs'),   # 5250 -> 3700
    (OWNER_814, 61.0, 62.4, (95, 145), 30, 'hs'),     # 4050 -> 3200
    (OWNER_WRX, 10.2, 12.3, (22, 110), 30, 'hs'),     # 2950 -> 950
    (OWNER_WRX, 26.0, 27.5, (25, 110), 30, 'hs'),     # 3150 -> 1400
  ], -22, 2.5),
  # interior (cabin layer under the exterior engine): an onboard acceleration take (152661, 1950 -> 4200 rpm)
  'engine/grains_cabin': ([
    ('engine/152661', 2.6, 5.5, (60, 112), 30),
    ('engine/152661', 6.3, 8.4, (108, 150), 30),
    ('engine/152661', 9.1, 13.8, (95, 132), 30),
    ('engine/152661', 14.3, 20.6, (112, 150), 30),
    ('engine/152661', 21.6, 24.8, (100, 125), 30),
  ], -18, 2),
  # idle: a rally car's lumpy idle (179668, ~1700 rpm) and the 814880 car's idle before its launch
  'engine/grains_idle': ([
    ('engine/179668', 40.0, 49.0, (46, 68), 30),
    ('engine/179668', 31.0, 36.3, (46, 68), 30),
    (OWNER_814, 0.05, 1.08, (46, 68), 30),
  ], -20, 0),
  # exterior exhaust (outside the car only): the WRX boxer's tailpipe (owner 273334, 3" turbo-back): its idle
  # burble (~750 rpm) and free revs up to ~3300 rpm; faded out above ~4500 rpm at runtime
  'engine/grains_exh': ([
    (OWNER_WRX, 0.3, 6.8, (20, 32), 30, 'hs'),
    (OWNER_WRX, 7.0, 7.8, (20, 60), 30, 'hs'),
    (OWNER_WRX, 9.4, 10.2, (20, 115), 30, 'hs'),
    (OWNER_WRX, 14.9, 17.0, (45, 120), 30, 'hs'),
  ], -20, 3),
}
# ---- one-shot banks (several takes in one file + a json of their [start, length] in samples) --------------
# The runtime draws a random take each time and never the same one twice in a row.
#   pops: single exhaust bangs of the 814880 cars (overrun / anti-lag; a few are the car's own doubles / triples),
#     each from its onset with its natural tail: the exhaust ring and the overrun burble after it (0.45 s, the
#     last 45 % a cos^2 fade), so a bang rings out instead of stopping dead on the transient
#   crackle: the launch-control / anti-lag crackle runs of 814880 (44-47.6, 49.1-50.45, 51.75-53.4, 96.5-97.6 s),
#     cut into short runs of 2-3 small pops each (onset to just before the 3rd / 4th onset, 0.15-0.4 s, same fade)
#   stones: single stone / gravel hits (cut at their onsets, so a hit never lands on silence)
BANKS = {
  'antilag/pops_814880': (OWNER_814, [(t, 0.45) for t in (4.952, 7.69, 19.228, 44.935, 66.288, 67.178, 89.379, 90.334, 91.961, 94.0,
                                      95.781, 104.051, 104.644, 105.81)], -16),
  'antilag/crackle_814880': (OWNER_814, ('runs', [(44.0, 47.6), (49.1, 50.45), (51.75, 53.4), (96.5, 97.6)], 0.15, 0.4), -16),
  # stones thrown at the underbody / wheel arches: every hit of two recorded stone takes (CC0), one take each
  'surface/stones_179365': ('stones/179365', ('onsets', 0, 14.7, 0.2), -18),
  'surface/gravel_179341': ('stones/179341', ('onsets', 0, 12.45, 0.2), -18),
}
def line_track(x, band, n=4096, hop=128):
    # strongest continuous spectral line inside band (Viterbi over log-frequency, parabolic refinement)
    lo, hi = band; nfft = 4 * n; hw = np.hanning(n); m = len(x); pad = np.pad(x, (n // 2, n // 2))
    T = 1 + (m - 1) // hop; f = np.fft.rfftfreq(nfft, 1 / SR); kb = np.where((f >= lo) & (f <= hi))[0]
    A = np.empty((len(kb), T), np.float32)
    for j in range(T): A[:, j] = np.log(np.abs(np.fft.rfft(pad[j * hop:j * hop + n] * hw, nfft))[kb] + 1e-7)
    L = np.log(f[kb]); jump = (L[:, None] - L[None, :]) ** 2 * 4e4
    D = A.copy(); B = np.zeros(A.shape, np.int32)
    for j in range(1, T): M = D[:, j - 1][None, :] - jump; B[:, j] = M.argmax(1); D[:, j] += M.max(1)
    p = np.zeros(T, int); p[-1] = D[:, -1].argmax()
    for j in range(T - 1, 0, -1): p[j - 1] = B[p[j], j]
    q = np.clip(p, 1, len(kb) - 2); a, b, c = A[q - 1, np.arange(T)], A[q, np.arange(T)], A[q + 1, np.arange(T)]
    d = np.clip(0.5 * (a - c) / (a - 2 * b + c - 1e-9), -0.5, 0.5)
    fr = f[kb][q] + d * (f[1] - f[0])
    return np.interp(np.arange(m), np.arange(T) * hop, fr)            # Hz per sample
def hs_track(x, band, H=4, n=8192, hop=256, jump=3e3):
    # fundamental inside band by harmonic summation of the log spectrum (H harmonics, weights 1/sqrt(h)) and a
    # Viterbi path; follows fast sweeps (a launch, a free rev) that the single-line tracker loses
    lo, hi = band; nfft = 4 * n; hw = np.hanning(n); pad = np.pad(x, (n // 2, n // 2)); m = len(x)
    T = 1 + (m - 1) // hop; f = np.fft.rfftfreq(nfft, 1 / SR); df = f[1]
    cand = np.exp(np.linspace(np.log(lo), np.log(hi), 300)); S = np.zeros((len(cand), T), np.float32); k = np.arange(nfft // 2 + 1)
    for j in range(T):
        a = np.log(np.abs(np.fft.rfft(pad[j * hop:j * hop + n] * hw, nfft)) + 1e-7); a -= np.median(a[:int(2000 / df)])
        for h in range(1, H + 1): S[:, j] += np.interp(cand * h / df, k, a) / np.sqrt(h)
    L = np.log(cand); J = (L[:, None] - L[None, :]) ** 2 * jump
    D = S.copy(); B = np.zeros(S.shape, np.int32)
    for j in range(1, T): M = D[:, j - 1][None, :] - J; B[:, j] = M.argmax(1); D[:, j] += M.max(1)
    p = np.zeros(T, int); p[-1] = D[:, -1].argmax()
    for j in range(T - 1, 0, -1): p[j - 1] = B[p[j], j]
    fr = np.convolve(np.pad(cand[p], (4, 4), 'edge'), np.ones(9) / 9, 'valid')
    return np.interp(np.arange(m), np.arange(T) * hop, fr)
def cycle_marks(x, line, per_firing):
    # phase of the tracked line by heterodyning (integrated frequency + the measured residual phase), so the
    # marks sit at the same point of every cycle; per_firing = line cycles per firing cycle (1 or 2)
    ph = 2 * np.pi * np.cumsum(line) / SR
    z = x * np.exp(-1j * ph); w = int(SR / line.min() * 2)
    k = np.ones(w) / w; zf = np.convolve(z.real, k, 'same') + 1j * np.convolve(z.imag, k, 'same')
    # residual phase smoothed over ~6 cycles: it only trims the slow drift of the integrated frequency, so a
    # noisy moment (weak line, a crackle) cannot add or drop a cycle
    r = np.unwrap(np.angle(zf)); w6 = int(SR / np.median(line) * 6); r = np.convolve(np.pad(r, (w6, w6), 'edge'), np.ones(w6) / w6, 'same')[w6:-w6]
    P = (ph + r) / (2 * np.pi)
    P = np.maximum.accumulate(P)                                       # never runs backwards
    c = np.floor(P[w:-w]).astype(int); e = w + np.where(np.diff(c) > 0)[0] + 1
    return e[::per_firing]
_dec = {}
def decoded(src):   # mono at SR, cached (several pools cut the same take)
    if src not in _dec: _dec[src] = decode(os.path.join(SRC, src if os.path.splitext(src)[1] else src + '.ogg'), 1)[:, 0]
    return _dec[src]
def onsets(x, a, b, thr=9):
    # exhaust bang onsets: > thr dB jumps of the 4 ms energy above 1.5 kHz over its 0.3 s running mean
    y = x[int(a * SR):int(b * SR)].astype(np.float64)
    Y = np.fft.rfft(y); Y[:int(1500 * len(y) / SR)] = 0; hp = np.fft.irfft(Y, len(y))
    def ma(v, n): c = np.cumsum(np.r_[np.zeros(n // 2 + 1), v, np.full(n // 2 + 1, v[-1])]); return ((c[n:] - c[:-n]) / n)[:len(v)]
    le = 10 * np.log10(ma(hp ** 2, int(0.004 * SR)) + 1e-14); d = le - ma(le, int(0.3 * SR)); out, nxt = [], 0
    for i in np.where(d > thr)[0]:
        if i < nxt: continue
        k = i + np.argmax(d[i:i + int(0.03 * SR)]); out.append(a + k / SR); nxt = k + int(0.06 * SR)
    return out
def bank(name, src, takes, lufs):
    # takes: [(onset s, length s)], ('onsets', a, b, max length): each hit cut at the next onset, or ('runs',
    # [(a, b)], min, max): runs of 2-3 hits (from an onset to just before the onset 2-3 later, min-max s long).
    # Each take from 8 ms before its onset, faded in 3 ms and out over its last 45 % (cos^2: the tail rings out),
    # peak-levelled; joined with short silences into one file + json [start, length] (samples at SR)
    x = decoded(src)
    if takes[0] == 'onsets':
        _, a, b, mx = takes; t = onsets(x, a, b); takes = [(t[i], min(mx, (t[i + 1] if i + 1 < len(t) else b) - t[i] - 0.004)) for i in range(len(t))]
        takes = [k for k in takes if k[1] > 0.04]
    elif takes[0] == 'runs':
        _, regs, mn, mx = takes; takes = []
        for a, b in regs:
            t = onsets(x, a, b) + [b + 0.3]; i = 0
            while i < len(t) - 2:
                j = i + 2 + (i // 2) % 2                                # 2 or 3 hits, alternating
                d = min(mx, t[min(j, len(t) - 1)] - t[i] - 0.004)
                if d >= mn: takes.append((t[i], d))
                i = j
    out, meta, pos = [], [], 0; gap = np.zeros(int(0.05 * SR), np.float32)
    for t, d in takes:
        y = x[int((t - 0.008) * SR):int((t + d) * SR)].astype(np.float32).copy(); y -= y.mean()
        f = int(0.003 * SR); y[:f] *= np.linspace(0, 1, f); g = int(len(y) * 0.45); y[-g:] *= np.cos(np.linspace(0, np.pi / 2, g)) ** 2
        y *= 0.7 / (np.abs(y).max() + 1e-9); meta.append([pos, len(y)]); out += [y, gap]; pos += len(y) + len(gap)
    y = np.concatenate(out)[:, None]; path = os.path.join(OUT, name + '.ogg')
    w = os.path.join(TMP, 'enc.wav'); fw = wave.open(w, 'wb'); fw.setnchannels(1); fw.setsampwidth(2); fw.setframerate(SR); fw.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes()); fw.close()
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', w, '-c:a', 'libvorbis', '-q:a', '5', path], check=True)
    with open(os.path.join(OUT, name + '.json'), 'w') as fj: json.dump({'sr': SR, 'shots': meta}, fj, separators=(',', ':'))
    return '%d takes %.1fs' % (len(meta), len(y) / SR)
TM_EDGES = 250 * 2 ** (np.arange(0, 19) / 3)                            # 1/3-octave bands 250 Hz - 16 kHz
def band_shape(x):
    # long-term spectral shape: 1/3-octave band powers above 250 Hz relative to the power below 250 Hz (dB)
    n = 8192; f = np.fft.rfftfreq(n, 1 / SR); P = np.zeros(len(f))
    for i in range(0, max(1, len(x) - n), n // 2): P += np.abs(np.fft.rfft(np.pad(x[i:i + n], (0, max(0, n - len(x[i:i + n])))) * np.hanning(n))) ** 2
    lo = P[(f > 20) & (f < 250)].sum() + 1e-12
    return np.array([10 * np.log10(P[(f >= TM_EDGES[k]) & (f < TM_EDGES[k + 1])].sum() / lo + 1e-12) for k in range(len(TM_EDGES) - 1)])
def tone_match(xs):
    # one timbre per pool: the windows come from different cars, mic distances and moments (a launch-control
    # crackle, a close pass, the dyno's turbo hiss), and the grain player joins runs of them every few cycles,
    # so a bright window between dark ones is a hiss / click at every join. Each window's long-term spectrum
    # above 250 Hz is pulled to the pool's darker windows (30th percentile shape per band): zero-phase FFT EQ,
    # smooth over 1/3 octaves, -24..+3 dB; below 250 Hz (the firing line and its first harmonic) untouched
    sh = np.array([band_shape(x) for x in xs]); tgt = np.percentile(sh, 30, axis=0); fc = np.sqrt(TM_EDGES[:-1] * TM_EDGES[1:])
    out = []
    for x, s in zip(xs, sh):
        g = np.clip(tgt - s, -24, 3); f = np.fft.rfftfreq(len(x), 1 / SR)
        gd = np.interp(np.log(np.maximum(f, 1)), np.log(np.r_[200, fc]), np.r_[0, g])   # 0 dB below 200 Hz
        out.append(np.fft.irfft(np.fft.rfft(x) * 10 ** (gd / 20), len(x)))
    return out
def grain_pool(name, segs, level, slope):
    out, meta = [], []; pos = 0; gap = np.zeros(2048, np.float32)
    raw = []
    for seg in segs:
        src, a, b = seg[:3]; x = decoded(src)[int(a * SR):int(b * SR)].astype(np.float64); raw.append(x - x.mean())
    eq = tone_match(raw)
    for seg, x0, x in zip(segs, raw, eq):
        src, a, b, band, rph = seg[:5]
        line = hs_track(x0, band) if seg[5:] == ('hs',) else line_track(x0, band); per = 2 if rph == 15 else 1
        e = cycle_marks(x0, line, per)                                 # marks from the raw take (same phase)
        rpm = rph * line[e[:-1]]                                       # label from the tracked line (smooth)
        # level: each cycle's loudness (0.25 s smoothed) set to the pool's curve over rpm (louder at high
        # revs), keeping the fast cycle-to-cycle variation of the take
        r = np.array([np.sqrt((x[e[i]:e[i + 1]] ** 2).mean()) for i in range(len(e) - 1)])
        k = max(1, int(0.25 * len(r) / ((e[-1] - e[0]) / SR)))
        sm = np.exp(np.convolve(np.log(np.r_[r[:k], r, r[-k:]] + 1e-6), np.ones(2 * k + 1) / (2 * k + 1), 'same')[k:-k])
        tgt = 10 ** ((level + slope * np.clip((rpm - 2500) / 4000, -0.5, 1.2)) / 20)
        g = np.clip(tgt / sm, 10 ** (-15 / 20), 10 ** (15 / 20))
        gs = np.interp(np.arange(e[0], e[-1]), e[:-1], g)
        y = (x[e[0]:e[-1]] * gs).astype(np.float32)
        marks = (e - e[0]).tolist()
        y[:64] *= np.linspace(0, 1, 64); y[-64:] *= np.linspace(1, 0, 64)   # no step at the segment ends
        meta.append({'at': pos, 'marks': marks, 'rpm': [int(round(v)) for v in rpm], 'src': src, 't': [a, b]})
        out += [y, gap]; pos += len(y) + len(gap)
    y = np.concatenate(out)[:, None]; pk = np.abs(y).max()
    if pk > 0.95: y *= 0.95 / pk; print(name, 'peak scaled', pk)
    path = os.path.join(OUT, name + '.ogg'); os.makedirs(os.path.dirname(path), exist_ok=True)
    w = os.path.join(TMP, 'enc.wav'); f = wave.open(w, 'wb'); f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR)
    f.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes()); f.close()
    # static gain only (no loudnorm: its dynamic mode would undo the per-cycle levels); 16-bit WAV kept for the
    # mark check, the runtime reads the Ogg (decoders give sample-exact starts for Vorbis)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', w, '-c:a', 'libvorbis', '-q:a', '6', path], check=True)
    with open(os.path.join(OUT, name + '.json'), 'w') as fj: json.dump({'sr': SR, 'segs': meta}, fj, separators=(',', ':'))
    lo = min(min(s['rpm']) for s in meta); hi = max(max(s['rpm']) for s in meta); nc = sum(len(s['rpm']) for s in meta)
    return '%.1fs %d cycles %d-%d rpm' % (len(y) / SR, nc, lo, hi)
import sys
ONLY = sys.argv[1:]   # optional name filters: python3 tools/build_audio.py engine/grains
report = []
for name, src, mode, arg, ch, lufs in JOBS:
    if ONLY and not any(o in name for o in ONLY): continue
    p = os.path.join(SRC, src if os.path.splitext(src)[1] else src + '.ogg')
    if not os.path.exists(p) or os.path.getsize(p) < 1000: report.append((name, 'MISSING')); continue
    x = decode(p, ch)
    if mode == 'cut': y = loopify(x[int(arg[0] * SR):int(arg[1] * SR)], 0.12 if arg[1] - arg[0] < 1.5 else 0.25)
    elif mode == 'loop': y = loopify(steadiest(x, arg + 0.5), 0.5)
    elif mode == 'clip': y = fade(x[int(arg[0] * SR):int(arg[1] * SR)])
    elif mode == 'tone': y = loopify(highpass(x[int(arg[0] * SR):int(arg[1] * SR)], arg[2]), 0.3)
    elif mode == 'hpclip': y = fade(highpass(x[int(arg[0] * SR):int(arg[1] * SR)], arg[2]), 0.03, 0.6)
    else:
        y = trim(x)
        if arg and len(y) > arg * SR: y = fade(y[:int(arg * SR)])
    out = os.path.join(OUT, name + '.ogg'); encode(y, out, lufs)
    report.append((name, '%.1fs' % (len(y) / SR), '%d KB' % (os.path.getsize(out) // 1024)))
for name, (segs, level, slope) in GRAIN_POOLS.items():
    if ONLY and not any(o in name for o in ONLY): continue
    report.append((name, grain_pool(name, segs, level, slope), '%d KB' % (os.path.getsize(os.path.join(OUT, name + '.ogg')) // 1024)))
for name, (src, takes, lufs) in BANKS.items():
    if ONLY and not any(o in name for o in ONLY): continue
    report.append((name, bank(name, src, takes, lufs), '%d KB' % (os.path.getsize(os.path.join(OUT, name + '.ogg')) // 1024)))
for r in report: print(*r)
