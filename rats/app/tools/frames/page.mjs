// The browser side of tools/frames.mjs: the copy of the game it runs in, a clock and a chance that are the same in every run, and
// drawing that can be left out until somebody wants to look.
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { FLAGS, helpers, pw } from '../drive.mjs';

/** The game of this very working copy, on a port of its own; nothing is watched, so edits do not reload a page at work. */
export async function serve(root) {
  const s = await createServer({
    root,
    cacheDir: join(tmpdir(), 'rats-frames', createHash('md5').update(root).digest('hex').slice(0, 10)),
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, fs: { strict: false } },
  });
  await s.listen();
  return { base: `http://127.0.0.1:${s.httpServer.address().port}/`, close: () => s.close() };
}

/** Runs before anything of the page. `stub`: shaders are not made and nothing is drawn until `__draw()` is asked for. */
function before({ stub }) {
  const P = WebGL2RenderingContext.prototype;
  window.__stub = stub;
  const off = (k, instead) => {
    const real = P[k];
    P[k] = function (...x) {
      return window.__stub ? instead?.call(this, real, x) : real.apply(this, x);
    };
  };
  for (const k of ['linkProgram', 'compileShader', 'useProgram', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'])
    off(k);
  for (const k of ['clear', 'blitFramebuffer', 'generateMipmap', 'readPixels']) off(k);
  off('getProgramParameter', function (real, x) {
    return x[1] === 0x8b82 || x[1] === 0x91b1 ? true : x[1] === 0x8b86 || x[1] === 0x8b89 ? 0 : real.apply(this, x);
  });
  off('getShaderParameter', () => true);
  off('getProgramInfoLog', () => '');
  off('getShaderInfoLog', () => '');
  off('getError', () => 0);
  const context = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (k, ...x) {
    const c = context.call(this, k, ...x);
    if (k === 'webgl2' && c && this.id === 'view') window.__gl = c;
    return c;
  };
  // Pressing and dragging do everything: a headless page may not take the mouse.
  Object.defineProperty(document, 'pointerLockElement', { get: () => null });
  Element.prototype.requestPointerLock = () => Promise.reject(new Error('off'));
  // The page's time only moves with the steps it is told to take (the loading bar aside), and chance begins anew with the record.
  const real = performance.now.bind(performance),
    T0 = 1.8e12;
  let held = null,
    r = 1;
  window.__now = real;
  window.__tick = ms => (held = (held ?? 1e5) + ms);
  window.__chance = seed => (r = seed);
  performance.now = () => held ?? real();
  Date.now = () => T0 + Math.floor(held ?? real());
  Math.random = () => ((r = (r * 48271) % 2147483647) - 1) / 2147483646;
  let game;
  Object.defineProperty(window, '__rats', {
    get: () => game,
    set: g => {
      game = g;
      g.start = () => {};
    },
  });
}

export async function open({ base, stub, W, H, touch, seed, query, quality, log }) {
  const b = await pw.chromium.launch({ args: FLAGS }),
    errs = new Map(),
    note = t => errs.set(t, (errs.get(t) ?? 0) + 1);
  const c = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch }),
    p = await c.newPage();
  await p.addInitScript(before, { stub });
  p.on('console', m => {
    const t = m.text();
    if (/ReadPixels|parallel_shader|does not belong|CONTEXT_LOST|Context (Lost|Restored)/i.test(t)) return;
    if (m.type() === 'error' || m.type() === 'warning') note(`${m.type()}: ${t.slice(0, 400)}`);
    else if (log) console.log(t);
  });
  p.on('pageerror', e => note('page: ' + String(e.stack || e).slice(0, 700)));
  p.on('response', r => r.status() >= 400 && !/favicon/.test(r.url()) && note(`${r.status()} ${r.url()}`));
  await p.goto(`${base}index.html?dev&fresh&seed=${seed}${query}`, { timeout: 60000 });
  await p.waitForFunction(() => document.querySelector('.sc-go') || document.querySelector('.failed'), null, { timeout: 300000, polling: 100 });
  const level = await p.evaluate(async q => {
    const g = window.__rats;
    __tick(0);
    g.state.settings.quality = q;
    // Another level is made ready a little at a time, and shown from one picture to the next.
    for (let i = 0; i < 300 && g.stage.quality !== q; i++) {
      g.stage.update(0.01, g.state);
      g.stage.frame(16, g.state);
      await new Promise(f => setTimeout(f, 10));
    }
    return g.stage.quality;
  }, quality);
  if (level !== quality) console.log(`the level is ${level}, not ${quality}`);
  await p.click('.sc-go');
  await p.waitForFunction(() => window.__rats.player.mode === 'walk', null, { timeout: 20000, polling: 30 });
  await p.evaluate(record, '/tools/frames/record.ts');
  await p.evaluate(helpers);
  return { b, p, errs };
}

/** In the page: every step is written down, and one plays with the game's own keys, pointer and buttons. */
async function record(url) {
  const { Recorder } = await import(url),
    g = window.__rats,
    rec = (g.rec = new Recorder(g)),
    sim = g.simulate.bind(g),
    dom = g.stage.renderer.domElement;
  __chance(77);
  g.simulate = dt => {
    __tick(dt * 1000);
    sim(dt);
    rec.step();
  };
  dom.setPointerCapture = () => {};
  const fire = (to, kind, type, o) => {
    const e = new kind(type, { bubbles: true, cancelable: true, ...o });
    Object.defineProperty(e, 'timeStamp', { value: performance.now() });
    to.dispatchEvent(e);
  };
  const last = { x: 0, y: 0 };
  Object.defineProperty(g, 'busy', { get: () => rec.busy });
  g.offers = () => rec.now.map(q => q.text);
  g.press = (text, most = 1) => {
    const find = () => rec.now.find(q => (typeof text === 'string' ? q.text === text : text.test(q.text)));
    for (let i = 0; i < most * 60 && !find(); i++) g.simulate(1 / 60);
    const q = find();
    rec.note('press', q ? q.text : `${text} (not offered)`, !!q);
    q?.act();
    return !!q;
  };
  g.key = (code, how = 'tap') => {
    rec.note('key', code, how);
    if (how !== 'up') fire(window, KeyboardEvent, 'keydown', { code });
    if (how !== 'down') fire(window, KeyboardEvent, 'keyup', { code });
  };
  g.pointer = (what, x, y, { touch = false, id = 1, button = 0 } = {}) => {
    const r = dom.getBoundingClientRect(),
      clientX = r.left + x * r.width,
      clientY = r.top + y * r.height;
    rec.note('pointer', what, +x.toFixed(3), +y.toFixed(3));
    fire(dom, PointerEvent, `pointer${what}`, {
      pointerId: id,
      pointerType: touch ? 'touch' : 'mouse',
      isPrimary: true,
      button: what === 'move' ? -1 : button,
      buttons: what === 'up' ? 0 : 1,
      clientX,
      clientY,
      movementX: clientX - last.x,
      movementY: clientY - last.y,
    });
    last.x = clientX;
    last.y = clientY;
  };
  g.wheel = steps => {
    rec.note('wheel', steps);
    fire(dom, WheelEvent, 'wheel', { deltaY: -100 * steps });
  };
  g.at = what => rec.place(what);
  g.shows = what => rec.shows(what);
  g.hover = (what, o) => {
    const [x, y] = rec.shows(what);
    g.pointer('move', x, y, o);
  };
  g.click = (what, { hold = 0.06, ...o } = {}) => {
    const [x, y] = Array.isArray(what) && what.length === 2 ? what : rec.shows(what);
    g.pointer('move', x, y, o);
    g.pointer('down', x, y, o);
    g.run(hold);
    g.pointer('up', x, y, o);
  };
  /** Drags the view, unhurried, until something is in the middle of it. */
  g.face = (what, most = 4) => {
    const cam = g.stage.camera,
      r = dom.getBoundingClientRect(),
      wrap = a => Math.atan2(Math.sin(a), Math.cos(a)),
      off = () => {
        const [x, y, z] = rec.place(what).map((v, i) => v - cam.position.getComponent(i));
        return [wrap(Math.atan2(-x, -z) - cam.rotation.y), Math.atan2(y, Math.hypot(x, z)) - cam.rotation.x];
      };
    let px = 0.5,
      py = 0.5,
      sx = 0,
      sy = 0;
    g.pointer('down', px, py);
    for (let i = 0; i < most * 60; i++) {
      const [a, b] = off();
      if (Math.hypot(a, b) < 0.02) break;
      // (A drag to the right turns to the right: the yaw falls. Begins and ends softly.)
      const top = 0.03 * Math.min(1, (i + 1) / 20),
        go = (e, k) => Math.max(-top, Math.min(top, e * k));
      sx += (go(-a, 0.09) - sx) * 0.3;
      sy += (go(-b, 0.09) - sy) * 0.3;
      px += (sx * 420) / r.width;
      py += (sy * 420) / r.height;
      g.pointer('move', px, py);
      g.simulate(1 / 60);
    }
    g.pointer('up', px, py);
    return off();
  };
  /** Turns to something and walks there, up to so many metres before it. */
  g.go = (what, near = 0.9, most = 8) => {
    g.face(what);
    const cam = g.stage.camera,
      far = () => {
        const [x, , z] = rec.place(what);
        return Math.hypot(x - cam.position.x, z - cam.position.z);
      };
    g.key('KeyW', 'down');
    const there = g.until(() => far() < near, most);
    g.key('KeyW', 'up');
    return there;
  };
  g.until = (done, most = 10, each) => {
    for (let i = 0; i < most * 60; i++) {
      if (done()) return i / 60;
      g.simulate(1 / 60);
      each?.(i / 60);
    }
    if (done()) return most;
    rec.note('vain', `${most} s`, String(done).slice(0, 160));
    return false;
  };
  g.mark = text => rec.note('mark', text);
}

/** From here on pictures are drawn: the graphics are taken away and given back once, and the game builds everything on the chip anew. */
export async function wake(p) {
  await p.evaluate(async () => {
    if (!window.__stub) return;
    window.__stub = false;
    const x = __gl.getExtension('WEBGL_lose_context');
    x.loseContext();
    await new Promise(f => setTimeout(f, 60));
    x.restoreContext();
  });
  await p.waitForFunction(() => !g.dark, null, { timeout: 200000, polling: 50 });
}
export const APP = resolve(import.meta.dirname, '../..');
