// Cuts the trailer: joins the filmed shots, hears them again, writes the words over them and lays the music under.
//   tools/gate.sh browser node tools/cut.mjs <board.json> --film <dir of film.mjs> --music <wav> --out <film.mp4> [--w 1920 --h 1080]
//     [--from 0 --to 2880]  only this stretch of the film     [--crf 15]     [--base url]  a development server that is running already
//     [--hold]  shots that are not filmed yet are shown as they are: their nearest picture stands still (a rough cut)
// The board: shots { id, from, to } in frames, where two overlap one dissolves into the other; words { from, to, line, place, title }; poster { at };
// sound { game, music (dB), dip (dB), of: { sound id: s it is given room }, level: { sound id: how loud next to what it is in the game } }.
// The game's sounds are what its bus said while the shot was lived through (<shot>.json); they go through its own mixer in lab/audio.ts,
// heard from where the camera was. Needs ffmpeg.
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
const pw = createRequire('/opt/node-tools/')('playwright'),
  a = process.argv.slice(2),
  opt = (k, d) => (a.includes('--' + k) ? a[a.indexOf('--' + k) + 1] : d),
  board = JSON.parse(readFileSync(a[0], 'utf8')),
  FPS = board.fps,
  W = +opt('w', 1920),
  H = +opt('h', 1080),
  from = +opt('from', 0),
  to = +opt('to', board.frames),
  N = to - from,
  film = resolve(opt('film', 'film')),
  out = resolve(opt('out', 'trailer.mp4')),
  work = `${out}.work`,
  SR = 48000,
  at = f => Math.round((f / FPS) * SR),
  shots = board.shots.filter(s => s.to > from && s.from < to).sort((p, q) => p.from - q.from),
  ff = (...x) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...x.map(String)], { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 2 ** 30 });
rmSync(work, { recursive: true, force: true });
mkdirSync(`${work}/frames`, { recursive: true });
mkdirSync(dirname(out), { recursive: true });

// ─── pictures: one name for every frame of the film
const picture = (s, n) => {
  const dir = `${film}/${s.id}`,
    name = k => `${dir}/${String(k).padStart(4, '0')}`;
  for (const e of ['png', 'jpg']) if (existsSync(`${name(n)}.${e}`)) return `${name(n)}.${e}`;
  if (!a.includes('--hold')) throw new Error(`${s.id}: picture ${n} is missing`);
  const all = existsSync(dir) ? readdirSync(dir).filter(f => /^\d+\.(png|jpg)$/.test(f)) : [];
  if (!all.length) throw new Error(`${s.id}: no picture at all`);
  return `${dir}/${all.sort((p, q) => Math.abs(parseInt(p) - n) - Math.abs(parseInt(q) - n))[0]}`;
};
const size = `scale=${W}:${H}:flags=lanczos`,
  put = f => `${work}/frames/${String(f - from).padStart(5, '0')}.png`,
  made = new Map();
for (let f = from; f < to; f++) {
  const on = shots.filter(s => f >= s.from && f < s.to);
  if (!on.length || on.length > 2) throw new Error(`frame ${f} belongs to ${on.length} shots`);
  const [s, next] = on.map(o => picture(o, f - o.from));
  if (next) {
    const k = (f - on[1].from + 1) / (on[0].to - on[1].from + 1),
      e = k * k * (3 - 2 * k);
    ff('-i', s, '-i', next, '-lavfi', `[0]${size},format=gbrp[a];[1]${size},format=gbrp[b];[a][b]blend=all_expr=A*${1 - e}+B*${e}`, put(f));
  } else if (s.endsWith('.png') || made.has(s)) symlinkSync(made.get(s) ?? s, put(f));
  else {
    ff('-i', s, put(f));
    made.set(s, put(f));
  }
}

// ─── a page for the sounds and the letters
let base = opt('base', ''),
  server = null;
if (!base) {
  const { createServer } = await import('vite');
  server = await createServer({ cacheDir: `${work}/.vite`, server: { host: '127.0.0.1', port: 5301, hmr: false }, logLevel: 'error' });
  await server.listen();
  base = server.resolvedUrls.local[0];
}
const browser = await pw.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const open = async (page, w = W, h = H) => {
  const p = await browser.newPage({ viewport: { width: w, height: h } });
  p.on('pageerror', e => console.log('! ' + e.message));
  // Chance falls the same way every time.
  await p.addInitScript(() => {
    let n = 11;
    Math.random = () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296;
  });
  await p.goto(`${base}lab/${page}.html`);
  await p.waitForFunction('window.ready', null, { timeout: 60000 });
  return p;
};
/** Seconds a shot is heard on after it is gone, and how long two shots run into each other at a cut. */
const TAIL = 0.6,
  JOIN = 0.35;
for (const s of shots) {
  const book = `${film}/${s.id}.json`;
  if (!existsSync(book)) {
    if (a.includes('--hold')) continue;
    throw new Error(`${s.id}: nobody wrote down what was heard (film.mjs --rehearse)`);
  }
  s.book = JSON.parse(readFileSync(book, 'utf8'));
  s.wav = `${film}/${s.id}.pcm`;
  if (existsSync(s.wav) && statSync(s.wav).mtimeMs > Math.max(statSync(book).mtimeMs, statSync(a[0]).mtimeMs)) continue;
  const p = await open('audio', 300, 200),
    { trace } = s.book,
    // (An ear a hand's breadth from a running wheel hears little else.)
    ev = trace.ev.map(([t, id, pos, gain, ...how]) => [t, id, pos, gain * (board.sound?.level?.[id] ?? 1), ...how]),
    pcm = await p.evaluate(([t, sr]) => window.renderTrace(t, sr), [{ ...trace, ev, seconds: trace.seconds + TAIL }, SR]);
  writeFileSync(s.wav, Buffer.from(pcm, 'base64'));
  await p.close();
}
const words = (board.words ?? []).filter(t => t.to > from && t.from < to),
  p = words.length ? await open('words') : null;
for (const [i, t] of words.entries()) {
  await p.evaluate(x => window.words(x), t);
  await p.screenshot({ path: `${work}/words${i}.png`, omitBackground: true });
}
await browser.close();
await server?.close();

// ─── sound
const mix = [new Float64Array(at(N)), new Float64Array(at(N))],
  sound = { game: 0, music: 0, dip: -4, of: {}, ...board.sound },
  db = x => 10 ** (x / 20),
  wave = (t, len) => Math.sin((Math.PI / 2) * Math.min(1, Math.max(0, t / len)));
/** Music gives way a little where a small sound matters: down within a tenth of a second, back up over most of one. */
const room = new Float64Array(N + 1);
for (const s of shots) {
  if (!s.wav) continue;
  const raw = readFileSync(s.wav),
    pcm = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2),
    lead = Math.round(s.book.lead * SR),
    gain = db(sound.game + (s.gain ?? 0)) / 32768,
    start = at(s.from - from),
    end = at(s.to - from),
    half = (JOIN * SR) / 2;
  for (let i = Math.max(0, start - lead); i < Math.min(at(N), start - lead + pcm.length / 2); i++) {
    const k = wave(i - (start - half), 2 * half) * wave(end + half - i, 2 * half) * gain,
      j = 2 * (i - start + lead);
    mix[0][i] += pcm[j] * k;
    mix[1][i] += pcm[j + 1] * k;
  }
  for (const [t, id] of s.book.trace.ev) {
    const f = s.from - from + (t - s.book.lead) * FPS,
      long = sound.of[id];
    if (!long || f < s.from - from || f >= s.to - from) continue;
    for (let q = Math.max(0, Math.floor(f - 3)); q <= Math.min(N, f + (long + 0.8) * FPS); q++) {
      const after = (q - f) / FPS;
      room[q] = Math.max(room[q], after < 0 ? 1 + after / 0.125 : after < long ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (after - long)) / 0.8));
    }
  }
}
if (opt('music', '')) {
  const raw = ff('-i', opt('music', ''), '-ss', from / FPS, '-t', N / FPS, '-ar', SR, '-ac', 2, '-f', 'f64le', '-'),
    m = new Float64Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)),
    /** A stretch out of the middle does not begin or end with a knock. */
    edge = 0.02 * SR;
  for (let i = 0; i < Math.min(at(N), m.length / 2); i++) {
    const f = (i / SR) * FPS,
      q = Math.floor(f),
      dip = room[q] + ((room[q + 1] ?? room[q]) - room[q]) * (f - q),
      k = db(sound.music + sound.dip * dip) * (from ? wave(i, edge) : 1) * (to < board.frames ? wave(at(N) - i, edge) : 1);
    mix[0][i] += m[2 * i] * k;
    mix[1][i] += m[2 * i + 1] * k;
  }
}
/** Loudness and highest true peak, as the broadcasters measure them (EBU R 128). */
const measure = file => {
  const t = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr,
    end = t.slice(t.lastIndexOf('Summary:'));
  return { lufs: +/I:\s+(-?[\d.]+) LUFS/.exec(end)[1], peak: +/Peak:\s+(-?[\d.]+|-inf) dBFS/.exec(end)[1] };
};
const plain = `${work}/mix.f32`,
  wav = `${work}/mix.wav`,
  all = new Float32Array(2 * at(N));
for (let i = 0; i < at(N); i++) {
  all[2 * i] = mix[0][i];
  all[2 * i + 1] = mix[1][i];
}
writeFileSync(plain, Buffer.from(all.buffer));
let gain = 0,
  now;
for (let k = 0; k < 5; k++) {
  // The limiter works at four times the rate, so that it sees what lies between two samples.
  ff(
    '-f',
    'f32le',
    '-ar',
    SR,
    '-ac',
    2,
    '-i',
    plain,
    '-af',
    `volume=${gain}dB,aresample=${4 * SR},alimiter=limit=${db(-1.6)}:attack=4:release=60:level=0,aresample=${SR}`,
    '-c:a',
    'pcm_f32le',
    wav,
  );
  now = measure(wav);
  if (Math.abs(-16 - now.lufs) < 0.1) break;
  gain += -16 - now.lufs;
}
console.log(`sound: ${now.lufs} LUFS, true peak ${now.peak} dB (${gain.toFixed(1)} dB up)`);

// ─── the film
const pics = words.map((t, i) => ['-loop', 1, '-framerate', FPS, '-t', (t.to - t.from) / FPS, '-i', `${work}/words${i}.png`]).flat(),
  ease = t => t.ease ?? 18;
let last = 'v';
const layers = words.map((t, i) => {
  const d = ease(t) / FPS,
    long = (t.to - t.from) / FPS,
    next = `w${i}`,
    line = `[${i + 2}]format=rgba,fade=in:st=0:d=${d}:alpha=1,fade=out:st=${(long - d).toFixed(4)}:d=${d}:alpha=1,setpts=PTS+${((t.from - from) / FPS).toFixed(5)}/TB[t${i}];[${last}][t${i}]overlay=eof_action=pass:format=gbrp[${next}]`;
  last = next;
  return line;
});
const dark = [
    board.fadeIn && from < board.fadeIn && `fade=in:s=${-from}:n=${board.fadeIn}`,
    board.fadeOut && to > board.frames - board.fadeOut && `fade=out:s=${board.frames - board.fadeOut - from}:n=${board.fadeOut}`,
  ].filter(Boolean),
  graph = [
    `[0]${size},format=gbrp[v]`,
    ...layers,
    `[${last}]${[...dark, 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int', 'format=yuv420p'].join(',')}[out]`,
  ].join(';');
ff(
  ...['-framerate', FPS, '-start_number', 0, '-i', `${work}/frames/%05d.png`, '-i', wav, ...pics],
  ...['-filter_complex', graph, '-map', '[out]', '-map', '1:a', '-frames:v', N],
  ...['-c:v', 'libx264', '-preset', 'slow', '-crf', opt('crf', 15), '-profile:v', 'high', '-x264-params', 'aq-mode=3:aq-strength=0.9:deblock=-1,-1'],
  ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'],
  ...['-c:a', 'aac', '-b:a', '256k', '-ar', SR, '-movflags', '+faststart', out],
);
if (board.poster && board.poster.at >= from && board.poster.at < to)
  ff(
    '-ss',
    (board.poster.at - from + 0.5) / FPS,
    '-i',
    out,
    '-frames:v',
    1,
    '-vf',
    'scale=960:-2:flags=lanczos',
    '-q:v',
    3,
    out.replace(/\.mp4$/, '.jpg'),
  );
const end = measure(out);
console.log(`${out}: ${N} frames, ${(statSync(out).size / 1e6).toFixed(1)} MB, ${end.lufs} LUFS, true peak ${end.peak} dB`);
if (!a.includes('--keep')) rmSync(work, { recursive: true, force: true });
