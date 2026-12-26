// Every single step of the real game, written down, judged, and drawn again from wherever one wants to look.
//   tools/gate.sh browser node tools/frames.mjs <steps.mjs> [--stub] [--out dir] [--w 960 --h 600] [--touch] [--q medium] [--seed 5] [--query "&..."] [--record] [--log] [--base URL]
// It serves this working copy by itself (nothing to start, no port to choose) and opens it with a clock and a chance of its own: the same steps
// give the same record to the last bit (the number at the end says so). --stub leaves all drawing out until a strip is asked for: the page
// is open in 6 s and a minute of play costs seconds; the first picture then takes about 40 s, each one after it 1 to 2 s.
// steps.mjs: export default async ({ ev, run, strip, watch, shot, findings, p }) => { ... }
//   ev(fn, arg)       runs fn(arg) in the page, where `g` is the game (src/game/game.ts) with what tools/play.mjs has (g.run, g.rat, ...) and
//     g.press(/text/, most = 1)   the button that says so (false, and a finding, when it is not offered within that many seconds); g.offers() all
//     g.key('KeyE', 'tap'|'down'|'up')   a key;   g.wheel(steps)
//     g.pointer('move'|'down'|'up', x, y, { touch, id })   0..1 from the left and from the top of the picture
//     g.hover(what), g.click(what, { hold: s, touch })     the pointer on something: 'r12', 'wheel', 'i7', 'hand', 'door' or [x, y, z]
//     g.face(what), g.go(what, near = 0.9)   drags the view to something; and walks there
//     g.at(what), g.shows(what)   where that is, in the room and in the picture
//     g.until(() => so, most, each?)   runs until it is so; false, and a finding, when it never is;   g.busy   hands at work
//     g.mark('text')              a line in the story;   g.rec.frames   everything written down so far (FrameNow in frames/record.ts)
//   run(s)            the same as g.run
//   strip(name, { from, to, every, list, view, az, el, dist, fov, still, wire, w, h, cols })   contact sheet of steps already taken, each with its number.
//       from / to: numbers of steps (below 0: from the end); every: 1 = all of them; list: just these
//       view: 'eyes' (the player's own, the default), or what a free camera keeps to: 'hand', 'off', 'right', 'left', 'rat', 'r12', 'i7', 'wheel', [x, y, z]
//       az, el: degrees; az 0 looks from the room at the cage (from +X), 90 from the television, -90 from the headboard; dist in metres; still: it does not follow
//       wire: false hides the bars
//   watch(name, { from, to, every, fps, ... })   the same as an mp4 (fps: 60 / every unless given; less is slow motion)
//   shot(name)        the page as it stands, buttons and all
//   findings()        what the judge says so far
// Leaves in the out directory: findings.txt, story.txt (what happened, in words, by step), the pictures, and with --record everything as record.json.gz.
// Limits, each with its reason, stand at the top of tools/frames/judge.mjs.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { sheet } from './drive.mjs';
import { judge, line, story } from './frames/judge.mjs';
import { APP, open, serve, wake } from './frames/page.mjs';

const a = process.argv.slice(2),
  opt = (k, d) => (a.includes('--' + k) ? a[a.indexOf('--' + k) + 1] : d),
  has = k => a.includes('--' + k),
  W = +opt('w', 960),
  H = +opt('h', 600),
  out = resolve(opt('out', '.')),
  t0 = Date.now(),
  said = s => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)} s  ${s}`);
mkdirSync(out, { recursive: true });
const server = await serve(APP),
  { b, p, errs } = await open({
    base: opt('base', server.base),
    stub: has('stub'),
    W,
    H,
    touch: has('touch'),
    seed: opt('seed', 5),
    query: opt('query', ''),
    quality: opt('q', 'medium'),
    log: has('log'),
  });
said('open');
const ev = (f, x) => p.evaluate(f, x);

/** Everything written down so far; the page only sends what is new. */
const frames = [];
let joints = [];
async function record() {
  joints = joints.length ? joints : await ev(() => Object.keys([...g.views.values()][0].body.bones));
  for (;;) {
    const more = await ev(n => g.rec.frames.slice(n, n + 600), frames.length);
    for (const f of more) frames.push(Object.assign(f, { joints }));
    if (more.length < 600) return frames;
  }
}
const chosen = ({ from = 0, to = -1, every = 6, list }, n) => {
  const at = i => Math.max(0, Math.min(n - 1, i < 0 ? n + i : i));
  if (list) return list.map(at);
  const l = [];
  for (let i = at(from); i <= at(to); i += every) l.push(i);
  return l;
};
let awake = !has('stub');
/** Draws steps, a few at a time. */
async function* pictures(list, o) {
  if (!awake) {
    await wake(p);
    awake = true;
    said('drawing');
  }
  for (let i = 0; i < list.length; i += 4)
    for (const u of await ev(([l, o]) => g.rec.draw(l, o), [list.slice(i, i + 4), o])) yield Buffer.from(u.slice(u.indexOf(',') + 1), 'base64');
}
const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
async function strip(name, o = {}) {
  const all = await record(),
    list = chosen(o, all.length),
    eyes = !o.view || o.view === 'eyes',
    w = o.w ?? 400,
    h = o.h ?? Math.round(eyes ? (w * H) / W : w * 0.75),
    cells = [];
  if (list.length > 80) throw new Error(`strip ${name}: ${list.length} pictures are too many to look at`);
  for await (const pic of pictures(list, { ...o, w, h })) {
    const f = all[list[cells.length]],
      said = eyes
        ? all
            .slice(Math.max(0, f.n - 150), f.n + 1)
            .flatMap(x => x.ev ?? [])
            .findLast(e => /^(toast|hush)$/.test(e[0]))
        : null,
      toast = said?.[0] === 'toast' ? said[1] : null,
      text = (y, t, s = 13) =>
        `<text x="5" y="${y}" font-family="sans-serif" font-size="${s}" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${esc(t)}</text>`;
    const rat = Object.entries(f.rats)
      .map(([id, r]) => `${id} ${r.act}`)
      .join(', ');
    cells.push(
      await sharp(pic)
        .composite([
          {
            input: Buffer.from(
              `<svg width="${w}" height="${h}">${text(15, `#${f.n}  ${f.t.toFixed(2)} s${f.busy ? '  busy' : ''}${f.holding ? `  holds ${f.holding}` : ''}`)}${text(h - 5, toast ?? rat, 11)}</svg>`,
            ),
          },
        ])
        .jpeg({ quality: 90 })
        .toBuffer(),
    );
  }
  await sheet(`${out}/${name}.jpg`, cells, w, h, o.cols ?? 4);
  said(`strip ${name}.jpg, ${list.length} pictures`);
}
async function watch(name, o = {}) {
  const every = o.every ?? 2,
    all = await record(),
    list = chosen({ ...o, every }, all.length),
    w = (o.w ?? 640) & ~1,
    h = (o.h ?? Math.round((w * H) / W)) & ~1,
    m = spawn(
      'ffmpeg',
      `-y -loglevel error -f image2pipe -c:v mjpeg -r ${o.fps ?? 60 / every} -i - -c:v libx264 -crf 18 -pix_fmt yuv420p`
        .split(' ')
        .concat(`${out}/${name}.mp4`),
      { stdio: ['pipe', 'inherit', 'inherit'] },
    ),
    end = new Promise(f => m.on('close', f));
  for await (const pic of pictures(list, { ...o, w, h })) if (!m.stdin.write(pic)) await new Promise(f => m.stdin.once('drain', f));
  m.stdin.end();
  if (await end) throw new Error('ffmpeg failed');
  said(`watch ${name}.mp4, ${list.length} pictures`);
}
async function shot(name) {
  if (!awake) (await wake(p), (awake = true));
  await ev(() => g.see(3));
  await p.screenshot({ path: `${out}/${name}.png`, timeout: 120000 });
  said(`shot ${name}.png`);
}
let bad = false;
try {
  const steps = await import(pathToFileURL(resolve(a[0])).href);
  await steps.default({ p, ev, run: s => ev(s => g.run(s), s), strip, watch, shot, findings: async () => judge(await record()).findings });
} catch (e) {
  bad = true;
  console.log('steps: ' + String(e.stack ?? e).slice(0, 1200));
}
await record();
await b.close();
await server.close();
if (frames.length) {
  const { findings, left } = judge(frames),
    text = [
      `${findings.length} findings in ${frames.length} steps (${(frames.length / 60).toFixed(1)} s)`,
      ...findings.map(line),
      ...left.map(([why, n]) => `left out ${n} times: ${why}`),
    ].join('\n');
  writeFileSync(`${out}/findings.txt`, text + '\n');
  writeFileSync(`${out}/story.txt`, story(frames) + '\n');
  if (has('record')) writeFileSync(`${out}/record.json.gz`, gzipSync(JSON.stringify(frames)));
  console.log(text);
  said(`record ${createHash('md5').update(JSON.stringify(frames)).digest('hex').slice(0, 12)}`);
}
if (errs.size)
  console.log(
    [...errs]
      .slice(0, 20)
      .map(([t, n]) => `${n}x ${t}`)
      .join('\n'),
  );
process.exit(bad ? 1 : 0);
