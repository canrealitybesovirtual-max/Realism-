// Films shots of the trailer with the running game, picture by picture (24 a second, the same from run to run).
//   tools/gate.sh browser node tools/film.mjs <board.json> <shot,shot|all> [--out dir] [--w 1920 --h 1080] [--q ultra] [--base url]
//     --rehearse        live through the shot without drawing it: writes <out>/<shot>.json, who went where and what was heard (tools/cut.mjs hears it again)
//     --at 0,36,71      only these pictures, to look at a framing (with --jpg small files); --at x4: four of them, evenly spread
//     --part 0:60       only this stretch of the shot, so that several processes can share a long one
//     --base            a development server that is running already (npx vite --port N); without it one is started and stopped again
// Pictures go to <out>/<shot>/0000.png and so on, without loss. Those that are there already are not taken again, so a broken run simply goes on.
// What happens in a shot is written in lab/shots.ts, how it is seen in the board.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const pw = createRequire('/opt/node-tools/')('playwright');
const a = process.argv.slice(2),
  opt = (k, d) => (a.includes('--' + k) ? a[a.indexOf('--' + k) + 1] : d),
  has = k => a.includes('--' + k),
  board = JSON.parse(readFileSync(a[0], 'utf8')),
  want = a[1] === 'all' ? board.shots.map(s => s.id) : a[1].split(','),
  W = +opt('w', 1920),
  H = +opt('h', 1080),
  out = resolve(opt('out', 'film')),
  since = Date.now(),
  say = t => console.log(`${((Date.now() - since) / 1000).toFixed(0).padStart(5)} s  ${t}`);
mkdirSync(out, { recursive: true });

// (Each its own: several of these run side by side.)
const cache = resolve(out, `.vite-${process.pid}`);
let base = opt('base', ''),
  server = null;
if (!base) {
  const { createServer } = await import('vite');
  server = await createServer({ cacheDir: cache, server: { host: '127.0.0.1', port: 5300, hmr: false }, logLevel: 'error' });
  await server.listen();
  base = server.resolvedUrls.local[0];
}
const browser = await pw.chromium.launch({
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
let bad = 0;
/** What a computer that begins at a level calls its graphics (render/quality.ts). */
const CARD = { low: 'SwiftShader', medium: 'Intel Iris', high: 'Radeon Pro 580', ultra: 'NVIDIA GeForce RTX 4090' };

/** The game with the shot set up in it and its clock standing still. */
async function stage(shot, w, h, blind = false) {
  const p = await browser.newPage({ viewport: { width: w, height: h } });
  const note = t => {
    bad++;
    say('! ' + t);
  };
  p.on('console', m => m.type() === 'error' && note(m.text().slice(0, 400)));
  p.on('pageerror', e => note(String(e.stack || e).slice(0, 600)));
  const q = blind ? 'low' : opt('q', shot.q ?? 'ultra');
  await p.addInitScript(
    ({ card, blind }) => {
      // The game chooses the level of detail by the graphics card: told of the right one it starts there, and makes light and shaders only once.
      const P = WebGL2RenderingContext.prototype,
        real = P.getParameter;
      P.getParameter = function (k) {
        return k === 0x9246 ? card : real.call(this, k);
      };
      // What is only lived through is not drawn, and its shaders are not made.
      if (blind) {
        const off = ['linkProgram', 'compileShader', 'useProgram', 'clear', 'blitFramebuffer', 'generateMipmap', 'readPixels'];
        for (const f of off.concat('drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced')) P[f] = () => {};
        const ask = P.getProgramParameter;
        P.getProgramParameter = function (x, k) {
          return k === 0x8b82 || k === 0x91b1 ? true : k === 0x8b86 || k === 0x8b89 ? 0 : ask.call(this, x, k);
        };
        P.getShaderParameter = () => true;
        P.getProgramInfoLog = P.getShaderInfoLog = () => '';
        P.getError = () => 0;
      }
      // No picture by itself, no sound card, and chance that falls the same way every time.
      window.requestAnimationFrame = () => 0;
      delete window.AudioContext;
      delete window.webkitAudioContext;
      let n = 7;
      Math.random = () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296;
    },
    { card: CARD[q], blind },
  );
  await p.goto(`${base}index.html?dev&fresh&seed=${shot.seed ?? 1}`, { timeout: 300000 });
  await p.waitForFunction(() => window.__rats && (document.querySelector('.sc-go') || document.querySelector('.failed')), null, {
    timeout: 600000,
    polling: 100,
  });
  await p.evaluate(() => document.querySelector('.sc-go').click());
  await p.waitForFunction(() => window.__rats.player.mode === 'walk', null, { timeout: 200000, polling: 50 });
  await p.evaluate(
    async ([shot, q]) => {
      const { Film } = await import('/lab/film.ts'),
        { SHOTS } = await import('/lab/shots.ts'),
        g = window.__rats,
        play = SHOTS[shot.play ?? shot.id];
      if (!play) throw new Error(`lab/shots.ts knows no ${shot.play ?? shot.id}`);
      if (g.stage.quality !== q) throw new Error(`the room is drawn at ${g.stage.quality}, not ${q}`);
      g.state.settings.quality = q;
      window.film = new Film(g);
      await film.open(shot, play);
    },
    [shot, q],
  );
  return p;
}

for (const id of want) {
  const shot = board.shots.find(s => s.id === id);
  if (!shot) throw new Error(`no shot ${id} on the board`);
  const count = shot.to - shot.from,
    book = `${out}/${id}.json`,
    dir = `${out}/${id}`;
  try {
    // A camera that goes with a rat has to know its way beforehand.
    if (has('rehearse') || (shot.cam?.on && !existsSync(book))) {
      const p = await stage(shot, W, H, true);
      const r = await p.evaluate(async () => {
        while (film.left > 0) await film.next(false);
        return film.record();
      });
      writeFileSync(book, JSON.stringify(r));
      await p.close();
      say(`${id}: rehearsed, ${r.pictures} pictures, ${r.trace.ev.length} sounds`);
      if (has('rehearse')) continue;
    }
    const ext = has('jpg') ? 'jpg' : 'png',
      name = n => `${dir}/${String(n).padStart(4, '0')}.${ext}`,
      [from, to] = opt('part', `0:${count}`).split(':').map(Number),
      at = opt('at', ''),
      list = at
        ? at[0] === 'x'
          ? Array.from({ length: +at.slice(1) }, (_, i) => Math.round((i * (count - 1)) / (at.slice(1) - 1)))
          : at.split(',').map(Number)
        : Array.from({ length: Math.min(to, count) - from }, (_, i) => from + i),
      todo = has('again') ? list : list.filter(n => !existsSync(name(n)));
    if (!todo.length) {
      say(`${id}: all there`);
      continue;
    }
    mkdirSync(dir, { recursive: true });
    const p = await stage(shot, W, H);
    if (shot.cam?.on) await p.evaluate(w => film.follow(w), JSON.parse(readFileSync(book, 'utf8')).ways);
    say(`${id}: staged`);
    await p.evaluate(() => film.settle());
    say(`${id}: ready, ${todo.length} of ${count} pictures to take`);
    let took = 0,
      began = Date.now();
    for (let n = -(shot.lead ?? 12), last = Math.max(...todo); n <= last; n++) {
      const wanted = todo.includes(n);
      if (wanted && !took) began = Date.now();
      const png = await p.evaluate(
        async ([see, keep, type]) => {
          if (see && !keep) await film.catchUp();
          await film.next(see, keep);
          return see ? film.picture(type, 0.92) : null;
        },
        [wanted, !has('at'), ext === 'jpg' ? 'image/jpeg' : 'image/png'],
      );
      if (!wanted) continue;
      // Written whole or not at all.
      writeFileSync(name(n) + '.part', Buffer.from(png, 'base64'));
      renameSync(name(n) + '.part', name(n));
      if (++took % 24 === 0) say(`${id}: ${took}/${todo.length}, ${((Date.now() - began) / 1000 / took).toFixed(2)} s a picture`);
    }
    say(`${id}: done, ${((Date.now() - began) / 1000 / took).toFixed(2)} s a picture`);
    // Everybody must have gone the same way as in the book the sounds are taken from.
    const lived = await p.evaluate(() => film.record());
    if (existsSync(book)) {
      const { ways } = JSON.parse(readFileSync(book, 'utf8'));
      let off = 0;
      for (const [who, w] of Object.entries(lived.ways)) w.forEach((x, i) => (off = Math.max(off, Math.abs(x - (ways[who]?.[i] ?? Infinity)))));
      if (off > 0.002) throw new Error(`not the same as when it was rehearsed (${(off * 1000).toFixed(1)} mm); rehearse again and film it anew`);
      say(`${id}: as rehearsed`);
    } else if (Math.max(...todo) === count - 1) writeFileSync(book, JSON.stringify(lived));
    await p.close();
  } catch (e) {
    bad++;
    say(`${id}: ${String(e.message).slice(0, 700)}`);
  }
}
await browser.close();
await server?.close();
rmSync(cache, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
