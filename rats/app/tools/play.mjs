// Drives the real game headless, step by step, and takes pictures. For playtesting.
//   tools/gate.sh browser node tools/play.mjs <steps.mjs> [--base http://127.0.0.1:PORT/] [--w 1100 --h 700] [--touch] [--q high] [--query "&seed=7"] [--gpu "Intel Iris"] [--out dir]
// steps.mjs: export default async ({ p, ev, shot, film }) => { ... }
//   ev(fn, arg)            runs fn(arg) in the page. There, `g` is the Game (src/game/game.ts) with these extras:
//     g.run(seconds, each?)   simulate without drawing (fast), 60 steps a second, real player / minds / ui
//     g.see(n = 3)            draw n frames (light, exposure and probes settle over a few)
//     g.look(eye, at, fov)    put a free camera anywhere: [x,y,z] arrays; g.look(null) gives the camera back to the player
//     g.near(id, dist, az, el, fov)  free camera round a rat's head: az 0 = straight at its face, PI/2 = its left side
//     g.wire(on)              hide or show the cage bars; g.hud(on) hide or show the interface
//     g.rat(patch)            add another rat (fields merged over a new one); g.log   bus events since the start
//   --gpu NAME pretends to be that graphics chip, so automatic quality starts where it would there (with --q auto)
//   --init FILE runs that script in the page before anything else
//   shot(name)             screenshot of the page
//   film(name, { seconds, fps, cols, w, setup })   contact sheet of simulated time (setup(i) runs in the page before each frame, e.g. to follow a rat)
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { FLAGS, helpers, pw, sheet } from './drive.mjs';
const a = process.argv.slice(2),
  opt = (k, d) => {
    const i = a.indexOf('--' + k);
    return i < 0 ? d : a[i + 1];
  },
  has = k => a.includes('--' + k);
const W = +opt('w', 1100),
  H = +opt('h', 700),
  out = resolve(opt('out', '.')),
  q = opt('q', 'medium'),
  errs = new Map();
mkdirSync(out, { recursive: true });
const b = await pw.chromium.launch({
  args: FLAGS,
});
const c = await b.newContext({
  viewport: { width: W, height: H },
  deviceScaleFactor: +opt('dpr', 1),
  hasTouch: has('touch'),
  isMobile: has('touch'),
});
if (opt('gpu', ''))
  await c.addInitScript(
    name => {
      const P = WebGL2RenderingContext.prototype,
        real = P.getParameter;
      P.getParameter = function (k) {
        return k === 0x9246 || k === 0x1f01 ? name : real.call(this, k);
      };
    },
    opt('gpu', ''),
  );
if (opt('init', '')) await c.addInitScript({ path: resolve(opt('init', '')) });
const p = await c.newPage(),
  note = t => errs.set(t, (errs.get(t) ?? 0) + 1);
p.on('console', m => {
  const t = m.text();
  if (m.type() === 'error' || (m.type() === 'warning' && !/ReadPixels|parallel_shader/.test(t))) note(`${m.type()}: ${t.slice(0, 500)}`);
  else if (has('log')) console.log(t);
});
p.on('pageerror', e => note('page: ' + String(e.stack || e).slice(0, 800)));
p.on('response', r => {
  if (r.status() >= 400 && !/favicon/.test(r.url())) note(`${r.status()} ${r.url()}`);
});
let bad = false;
const t0 = Date.now(),
  ev = (f, x) => p.evaluate(f, x);
const shot = async (n, o = {}) => {
  await p.screenshot({ path: `${out}/${n}.png`, timeout: 120000, ...o });
  console.log(`shot ${n} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
};
const film = async (n, { seconds = 4, fps = 4, cols = 4, w = 400, setup = null } = {}) => {
  const count = Math.round(seconds * fps),
    h = Math.round((w * H) / W),
    cells = [];
  if (setup) await p.evaluate(`window.__setup = ${setup.toString()}`);
  for (let i = 0; i < count; i++) {
    await ev(
      ([dt, i]) => {
        g.run(dt);
        window.__setup?.(i);
        g.see(1);
      },
      [1 / fps, i],
    );
    cells.push(
      await sharp(await p.screenshot({ timeout: 120000 }))
        .resize(w, h)
        .png()
        .toBuffer(),
    );
  }
  await ev(() => {
    window.__setup = null;
  });
  await sheet(`${out}/${n}.jpg`, cells, w, h, cols);
  console.log(`film ${n} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
};
try {
  const keep = has('keep');
  await p.goto(`${opt('base', 'http://127.0.0.1:5180/play/')}index.html?dev${keep ? '' : '&fresh'}&seed=${opt('seed', 5)}${opt('query', '')}`, {
    timeout: 60000,
  });
  await p.waitForFunction(() => document.querySelector('.sc-go') || document.querySelector('.failed'), null, { timeout: 170000, polling: 200 });
  await p.evaluate(helpers);
  await p.evaluate(q => {
    g.log = [];
    for (const k of ['sound', 'alert', 'born', 'died', 'skill', 'mazeDone', 'reach', 'changed'])
      g.bus.on(k, e => {
        if (k !== 'sound' || !['step', 'wheel', 'sniff', 'chew'].includes(e.id)) {
          g.log.push([+(performance.now() / 1000).toFixed(1), k, JSON.parse(JSON.stringify(e))]);
          if (g.log.length > 400) g.log.shift();
        }
      });
    if (q !== 'auto') {
      g.state.settings.quality = q;
      g.stage.frame(16, g.state);
    }
  }, q);
  await p.waitForTimeout(q === 'high' || q === 'ultra' ? 3500 : 500);
  if (!has('intro')) {
    await p.click('.sc-go');
    await p.waitForTimeout(1200);
  }
  console.log(`ready (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  const step = await import(pathToFileURL(resolve(a[0])).href);
  await step.default({ p, ev, shot, film });
} catch (e) {
  bad = true;
  console.log('driver: ' + String(e.message).slice(0, 800));
  await p.screenshot({ path: `${out}/fail.png` }).catch(() => {});
}
await b.close();
console.log(
  errs.size
    ? [...errs]
        .slice(0, 25)
        .map(([t, n]) => `${n}x ${t}`)
        .join('\n')
    : 'no page errors',
);
process.exit(bad ? 1 : 0);
