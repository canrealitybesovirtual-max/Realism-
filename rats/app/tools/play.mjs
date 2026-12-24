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
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
const pw = createRequire('/opt/node-tools/')('playwright');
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
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--js-flags=--expose-gc'],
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
    cells.push({
      input: await sharp(await p.screenshot({ timeout: 120000 }))
        .resize(w, h)
        .png()
        .toBuffer(),
      left: (i % cols) * w,
      top: Math.floor(i / cols) * h,
    });
  }
  await ev(() => {
    window.__setup = null;
  });
  await sharp({ create: { width: cols * w, height: Math.ceil(count / cols) * h, channels: 3, background: '#111' } })
    .composite(cells)
    .jpeg({ quality: 88 })
    .toFile(`${out}/${n}.jpg`);
  console.log(`film ${n} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
};
try {
  const keep = has('keep');
  await p.goto(`${opt('base', 'http://127.0.0.1:5180/play/')}index.html?dev${keep ? '' : '&fresh'}&seed=${opt('seed', 5)}${opt('query', '')}`, {
    timeout: 60000,
  });
  await p.waitForFunction(() => document.querySelector('.sc-go') || document.querySelector('.failed'), null, { timeout: 170000, polling: 200 });
  await p.evaluate(q => {
    const g = (window.g = window.__rats);
    g.stop();
    g.log = [];
    for (const k of ['sound', 'alert', 'born', 'died', 'skill', 'mazeDone', 'reach', 'changed'])
      g.bus.on(k, e => {
        if (k !== 'sound' || !['step', 'wheel', 'sniff', 'chew'].includes(e.id)) {
          g.log.push([+(performance.now() / 1000).toFixed(1), k, JSON.parse(JSON.stringify(e))]);
          if (g.log.length > 400) g.log.shift();
        }
      });
    let free = null;
    const cam = g.stage.camera,
      V = cam.position.constructor,
      h = new V(),
      sim = g.simulate.bind(g);
    const hold = () => {
      if (free) {
        cam.position.copy(free.eye);
        cam.fov = free.fov;
        cam.updateProjectionMatrix();
        cam.lookAt(free.at);
        cam.updateMatrixWorld();
        g.stage.setFocus(free.focus);
      }
    };
    g.simulate = dt => {
      sim(dt);
      hold();
    };
    g.run = (s, each) => {
      for (let i = 0, n = Math.round(s * 60); i < n; i++) {
        g.simulate(1 / 60);
        each?.(i / 60);
      }
    };
    g.see = (n = 3) => {
      hold();
      for (let i = 0; i < n; i++) {
        if (free) for (const [id, rt] of g.minds.runtimes) g.views.get(id).update(rt, 1, 0, cam, x => g.views.get(x) ?? null);
        g.draw(0.1);
      }
    };
    g.look = (eye, at, fov = 45, focus = null) => {
      free = eye ? { eye: new V(...eye), at: new V(...at), fov, focus } : null;
      hold();
    };
    g.near = (id, dist = 0.3, az = 0.6, el = 0.2, fov = 40) => {
      const f = g.minds.runtimes.get(id).body.fwd;
      g.views.get(id).headPos(h);
      const t = Math.atan2(f.x, f.z) + az;
      g.look(
        [h.x + Math.sin(t) * Math.cos(el) * dist, h.y + Math.sin(el) * dist, h.z + Math.cos(t) * Math.cos(el) * dist],
        [h.x - f.x * 0.05, h.y - 0.01, h.z - f.z * 0.05],
        fov,
        dist,
      );
    };
    g.wire = on => {
      g.world.materials.wire.visible = on;
    };
    g.hud = on => {
      document.getElementById('ui').style.visibility = on ? '' : 'hidden';
    };
    g.rat = patch => {
      const src = Object.values(g.state.rats)[0],
        r = Object.assign(structuredClone(src), { id: `r${g.state.next++}`, learn: null, bonds: {}, places: [] }, patch);
      g.state.rats[r.id] = r;
      g.bus.emit('changed', { what: 'rats' });
      return r.id;
    };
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
