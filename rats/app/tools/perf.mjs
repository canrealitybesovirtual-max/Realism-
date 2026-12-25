// What the game costs, measured: what is loaded, what the graphics chip is asked to do in each view, what every pass and every kind of
// surface takes in it, what the processor does and how much it throws away. Also takes a picture of each view, always of the same moment, so
// that two builds can be laid over each other (tools/same.py).
//   tools/gate.sh browser node tools/perf.mjs --base http://127.0.0.1:PORT/ --out DIR [--q medium] [--parts load,pics,views,deep,trace,cpu,heap] [--views room,lean] [--w 1280 --h 720] [--seed 5]
//   load   bytes, requests, seconds and long tasks until the way in is open, and who took the time
//   pics   the pictures alone; compare only runs with the same --parts and --views, for every step taken moves the rats on
//   views  per view, besides: draws, triangles, changes of shader and picture, uniforms, uploads, milliseconds drawn (all in software here) and per pass
//   deep   per view: milliseconds per thing drawn (slow: waits for the chip after each)
//   cpu    milliseconds of JavaScript per frame without drawing, with 2 and with 12 rats, and which functions they go to
//   trace  two minutes of five rats' lives as short sums: the same in two builds that behave the same (tools/same.py compares)
//   heap   what is thrown away per second of play, by function; memory held after a while, pictures and shapes on the graphics chip
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const pw = createRequire('/opt/node-tools/')('playwright');
const a = process.argv.slice(2),
  opt = (k, d) => (a.includes('--' + k) ? a[a.indexOf('--' + k) + 1] : d);
const out = resolve(opt('out', '.')),
  q = opt('q', 'medium'),
  parts = opt('parts', 'load,views,cpu,heap').split(','),
  only = opt('views', '').split(',').filter(Boolean),
  W = +opt('w', 1280),
  H = +opt('h', 720),
  base = opt('base', 'http://127.0.0.1:5180/play/'),
  R = { q, W, H };
mkdirSync(out, { recursive: true });
const flags = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--js-flags=--expose-gc'];
// --kept DIR keeps the browser's own cache between runs
const kept = opt('kept', ''),
  b = kept ? null : await pw.chromium.launch({ args: flags }),
  look = { viewport: { width: W, height: H }, deviceScaleFactor: 1 },
  c = kept ? await pw.chromium.launchPersistentContext(kept, { args: flags, ...look }) : await b.newContext(look),
  p = await c.newPage(),
  cdp = await c.newCDPSession(p),
  errs = [];
p.on('pageerror', e => errs.push(String(e).slice(0, 300)));
p.on('console', m => m.type() === 'error' && errs.push(m.text().slice(0, 300)));
/** Counts what is asked of the graphics chip. */
await p.addInitScript(() => {
  const P = WebGL2RenderingContext.prototype,
    N = (window.__n = { draws: 0, tris: 0, programs: 0, uniforms: 0, binds: 0, fbos: 0, uploads: 0, bytes: 0, tex: 0, buf: 0, rb: 0 }),
    M = (window.__m = { tex: new Map(), buf: new Map(), rb: new Map(), stub: false, onFbo: null });
  const wrap = (k, f) => {
    const real = P[k];
    if (real)
      P[k] = function (...x) {
        return f.call(this, real, x);
      };
  };
  const count = (gl, mode, n, inst = 1) => {
    N.draws++;
    if (mode === 4) N.tris += (n / 3) * inst;
  };
  wrap('drawElements', function (r, x) {
    count(this, x[0], x[1]);
    if (!M.stub) r.apply(this, x);
  });
  wrap('drawArrays', function (r, x) {
    count(this, x[0], x[2]);
    if (!M.stub) r.apply(this, x);
  });
  wrap('drawElementsInstanced', function (r, x) {
    count(this, x[0], x[1], x[4]);
    if (!M.stub) r.apply(this, x);
  });
  wrap('drawArraysInstanced', function (r, x) {
    count(this, x[0], x[2], x[3]);
    if (!M.stub) r.apply(this, x);
  });
  wrap('useProgram', function (r, x) {
    N.programs++;
    return r.apply(this, x);
  });
  wrap('bindTexture', function (r, x) {
    N.binds++;
    return r.apply(this, x);
  });
  wrap('bindFramebuffer', function (r, x) {
    N.fbos++;
    M.onFbo?.(this, x);
    return r.apply(this, x);
  });
  for (const k of Object.getOwnPropertyNames(P))
    if (/^uniform/.test(k) && k !== 'uniformBlockBinding')
      wrap(k, function (r, x) {
        N.uniforms++;
        return r.apply(this, x);
      });
  const TB = {
    0x8058: 4,
    0x8c43: 4,
    0x881a: 8,
    0x8814: 16,
    0x8c3a: 4,
    0x822d: 2,
    0x822e: 4,
    0x8229: 1,
    0x822b: 2,
    0x822f: 4,
    0x81a5: 2,
    0x81a6: 4,
    0x8cac: 4,
    0x88f0: 4,
    0x1908: 4,
    0x1907: 3,
    0x8d9f: 0,
    0x881b: 6,
    0x8e8c: 1,
    0x8e8d: 1,
    0x9278: 1,
    0x9274: 0.5,
    0x83f3: 1,
    0x83f0: 0.5,
    0x8c4f: 1,
    0x8c4d: 0.5,
    0x93b0: 1,
    0x93d0: 1,
    0x9279: 1,
    0x9275: 0.5,
  };
  const bound = new WeakMap(),
    slot = gl => bound.get(gl) ?? (bound.set(gl, { tex: {}, buf: {}, rb: null }), bound.get(gl));
  const realBind = P.bindTexture;
  P.bindTexture = function (t, x) {
    slot(this).tex[t] = x;
    return realBind.call(this, t, x);
  };
  const cube = t => (t >= 0x8515 && t <= 0x851a ? 0x8513 : t);
  const size = (gl, t, level, w, h, d, f) => {
    const x = slot(gl).tex[cube(t)];
    if (!x) return;
    const m = M.tex.get(x) ?? {};
    m[`${t}:${level}`] = w * h * d * (TB[f] ?? 4);
    M.tex.set(x, m);
  };
  wrap('texImage2D', function (r, x) {
    N.uploads++;
    const s = x.length < 9 ? x[5] : null;
    const w = s ? (s.videoWidth ?? s.width) : x[3],
      h = s ? (s.videoHeight ?? s.height) : x[4];
    size(this, x[0], x[1], w, h, 1, x[2]);
    if (s || x[8]) N.bytes += w * h * (TB[x[2]] ?? 4);
    return r.apply(this, x);
  });
  wrap('texSubImage2D', function (r, x) {
    N.uploads++;
    const s = x.length < 9 ? x[6] : null;
    N.bytes += (s ? s.width * s.height : x[4] * x[5]) * 4;
    return r.apply(this, x);
  });
  wrap('compressedTexSubImage2D', function (r, x) {
    N.uploads++;
    N.bytes += x[7]?.byteLength ?? 0;
    return r.apply(this, x);
  });
  wrap('compressedTexImage2D', function (r, x) {
    N.uploads++;
    size(this, x[0], x[1], x[3], x[4], 1, x[2]);
    return r.apply(this, x);
  });
  wrap('texStorage2D', function (r, x) {
    for (let l = 0, w = x[3], h = x[4]; l < x[1]; l++) {
      for (const t of x[0] === 0x8513 ? [0, 1, 2, 3, 4, 5].map(i => 0x8515 + i) : [x[0]]) size(this, t, l, w, h, 1, x[2]);
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
    }
    return r.apply(this, x);
  });
  wrap('texStorage3D', function (r, x) {
    for (let l = 0, w = x[3], h = x[4]; l < x[1]; l++) {
      size(this, x[0], l, w, h, x[5], x[2]);
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
    }
    return r.apply(this, x);
  });
  wrap('texImage3D', function (r, x) {
    size(this, x[0], x[1], x[3], x[4], x[5], x[2]);
    return r.apply(this, x);
  });
  wrap('deleteTexture', function (r, x) {
    M.tex.delete(x[0]);
    return r.apply(this, x);
  });
  wrap('bindBuffer', function (r, x) {
    slot(this).buf[x[0]] = x[1];
    return r.apply(this, x);
  });
  wrap('bufferData', function (r, x) {
    const s = slot(this).buf[x[0]],
      n = typeof x[1] === 'number' ? x[1] : (x[1]?.byteLength ?? 0);
    N.buf += n;
    if (s) M.buf.set(s, n);
    return r.apply(this, x);
  });
  wrap('bufferSubData', function (r, x) {
    N.buf += x[2]?.BYTES_PER_ELEMENT ? (x[4] ?? x[2].length) * x[2].BYTES_PER_ELEMENT : (x[2]?.byteLength ?? 0);
    return r.apply(this, x);
  });
  wrap('deleteBuffer', function (r, x) {
    M.buf.delete(x[0]);
    return r.apply(this, x);
  });
  wrap('bindRenderbuffer', function (r, x) {
    slot(this).rb = x[1];
    return r.apply(this, x);
  });
  wrap('renderbufferStorage', function (r, x) {
    M.rb.set(slot(this).rb, x[2] * x[3] * (TB[x[1]] ?? 4));
    return r.apply(this, x);
  });
  wrap('renderbufferStorageMultisample', function (r, x) {
    M.rb.set(slot(this).rb, x[1] * x[3] * x[4] * (TB[x[2]] ?? 4));
    return r.apply(this, x);
  });
  wrap('deleteRenderbuffer', function (r, x) {
    M.rb.delete(x[0]);
    return r.apply(this, x);
  });
  Object.defineProperty(document, 'pointerLockElement', { get: () => null });
  Element.prototype.requestPointerLock = function () {
    return Promise.reject(new Error('off'));
  };
  // The same clock and the same chance in every run: the page's time only moves with the steps it is told to take (the loading bar aside).
  const real = (window.__now = performance.now.bind(performance)),
    T0 = 1.8e12;
  let held = null;
  window.__tick = ms => (held = (held ?? 1e5) + ms);
  performance.now = () => held ?? real();
  Date.now = () => T0 + Math.floor(held ?? real());
  let r = 1;
  Math.random = () => ((r = (r * 48271) % 2147483647) - 1) / 2147483646;
  // Files still on their way: the light of an hour is fetched when that hour comes, and a picture waits for it.
  window.__coming = 0;
  for (const k of ['fetch', 'createImageBitmap']) {
    const f = window[k].bind(window);
    window[k] = (...x) => (__coming++, f(...x).finally(() => setTimeout(() => __coming--, 200)));
  }
  let game;
  Object.defineProperty(window, '__rats', {
    get: () => game,
    set: g => {
      game = g;
      g.start = () => __tick(0);
    },
  });
  window.__long = [];
  new PerformanceObserver(l => {
    for (const e of l.getEntries()) __long.push([Math.round(e.startTime), Math.round(e.duration)]);
  }).observe({ type: 'longtask', buffered: true });
});
const bytes = {};
cdp.on('Network.responseReceived', e => (bytes[e.requestId] = { url: e.response.url.replace(base, ''), n: 0 }));
cdp.on('Network.loadingFinished', e => bytes[e.requestId] && (bytes[e.requestId].n = e.encodedDataLength));
await cdp.send('Network.enable');
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 400 });
/** Self time by function, in ms. */
const top = (prof, n = 45) => {
  const at = new Map(prof.nodes.map(x => [x.id, x])),
    t = new Map();
  let all = 0,
    idle = 0;
  prof.samples.forEach((id, i) => {
    const { functionName: f, url, lineNumber: l, columnNumber: co } = at.get(id).callFrame,
      d = (prof.timeDeltas[i] ?? 0) / 1000;
    if (f === '(idle)') {
      idle += d;
      return;
    }
    all += d;
    const k = `${f || '(anonymous)'} ${url ? `${l + 1}:${co + 1}` : ''}`;
    t.set(k, (t.get(k) ?? 0) + d);
  });
  return {
    busy: +all.toFixed(1),
    idle: +idle.toFixed(1),
    by: [...t]
      .sort((x, y) => y[1] - x[1])
      .slice(0, n)
      .map(([k, v]) => [k, +v.toFixed(1)]),
  };
};
const ev = (f, x) => p.evaluate(f, x),
  t0 = Date.now(),
  said = s => console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s  ${s}`);
let ok = true;
try {
  if (parts.includes('load')) await cdp.send('Profiler.start');
  await p.goto(`${base}index.html?dev&fresh&seed=${opt('seed', 5)}`, { timeout: 120000 });
  await p.waitForFunction(() => document.querySelector('.sc-go') || document.querySelector('.failed'), null, { timeout: 400000, polling: 200 });
  if (parts.includes('load')) {
    const prof = (await cdp.send('Profiler.stop')).profile,
      files = Object.values(bytes).sort((x, y) => y.n - x.n);
    R.load = {
      ready: Date.now() - t0,
      requests: files.length,
      bytes: files.reduce((n, f) => n + f.n, 0),
      files: files.slice(0, 60).map(f => [f.url, f.n]),
      long: await ev(() => __long),
      ...top(prof),
    };
    said(`load ${(R.load.bytes / 1048576).toFixed(1)} MB in ${R.load.requests} requests, ready after ${R.load.ready} ms, busy ${R.load.busy} ms`);
  }
  await ev(q => {
    const g = (window.g = window.__rats);
    const cam = g.stage.camera,
      V = cam.position.constructor,
      sim = g.simulate.bind(g);
    let free = null;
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
      __tick(dt * 1000);
      sim(dt);
      hold();
    };
    g.run = s => {
      for (let i = 0, n = Math.round(s * 60); i < n; i++) g.simulate(1 / 60);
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
    g.clock = (h, l) => {
      g.state.time.bio = Math.floor(g.state.time.bio / 86400) * 86400 + h * 3600;
      for (const k in g.state.room.lamps) g.state.room.lamps[k] = l;
    };
    g.rat = patch => {
      const src = Object.values(g.state.rats)[0],
        r = Object.assign(structuredClone(src), { id: `r${g.state.next++}`, learn: null, bonds: {}, places: [] }, patch);
      g.state.rats[r.id] = r;
      g.bus.emit('changed', { what: 'rats' });
      return r.id;
    };
    g.state.settings.hints = false;
    g.state.settings.quality = q;
    g.stage.frame(16, g.state);
  }, q);
  for (let i = 0; i < 200 && (await ev(() => g.stage.quality)) !== q; i++) {
    await p.waitForTimeout(100);
    await ev(() => {
      g.stage.update(0.01, g.state);
      g.stage.frame(16, g.state);
    });
  }
  await p.click('.sc-go');
  await p.waitForTimeout(1500);
  await ev(() => {
    document.getElementById('ui').style.visibility = 'hidden';
    g.run(2);
  });
  said(`playing at ${await ev(() => g.stage.quality)}`);
  /** Views: [hour, lamps, eye, at, fov, focus, seconds to live first]. The same seed and steps give the same moment. */
  const VIEWS = {
    room: [18.8, false, [0.95, 1.55, 1.35], [-1.7, 0.8, -0.85], 62, null, 3],
    lamps: [20.8, true, [-0.35, 1.42, 0.75], [-2.5, 0.9, -0.45], 50, null, 3],
    window: [13, false, [-1.6, 1.5, 0.9], [1.7, 1.1, -0.2], 62, null, 2],
    mirror: [20.8, true, [-0.4, 1.5, -0.2], [-1.956, 1.25, -1.3], 60, null, 2],
    tv: [23, false, [-0.9, 1.35, -1.9], [-0.5, 0.95, 1.45], 65, null, 2],
    lean: [20.8, true, [-1.78, 1.06, -0.05], [-2.5, 0.88, -0.05], 48, 0.72, 4],
    day: [15.6, false, [-1.85, 1.08, 0.12], [-2.5, 0.86, 0], 40, 0.66, 4],
    moon: [1.5, false, [-1.8, 1.12, 0.1], [-2.5, 0.88, -0.05], 48, 0.72, 3],
    close: [16.5, false, null, null, 36, null, 6],
    crowd: [20.8, true, [-1.78, 1.06, -0.05], [-2.5, 0.88, -0.05], 48, 0.72, 5],
  };
  const names = Object.keys(VIEWS).filter(n => !only.length || only.includes(n));
  if (['pics', 'views', 'deep'].some(x => parts.includes(x))) {
    R.views = {};
    for (const n of names) {
      const [hour, lit, eye, at, fov, focus, live] = VIEWS[n];
      await ev(
        async ([n, hour, lit, eye, at, fov, focus, live]) => {
          g.clock(hour, lit);
          // The same number of steps however long the files take, or the reflections would be of different moments.
          for (let i = 0; i < 3; i++) {
            g.stage.update(0.01, g.state);
            for (let calm = 0; calm < 4; calm = __coming ? 0 : calm + 1) await new Promise(f => setTimeout(f, 60));
          }
          if (n === 'crowd') while (Object.keys(g.state.rats).length < 12) g.rat({ name: 'x' + g.state.next });
          if (eye) g.look(eye, at, fov, focus);
          else {
            const [id, rt] = [...g.minds.runtimes][0],
              V = g.stage.camera.position.constructor,
              h = new V();
            for (let k = 0; k < 160; k++) {
              g.run(0.25);
              if (
                rt.body.speed < 0.02 &&
                !/sleep|hide/.test(rt.act.id) &&
                rt.body.pos.x > -2.8 &&
                rt.body.pos.x < -2.3 &&
                Math.abs(rt.body.pos.z) < 0.4
              )
                break;
            }
            g.views.get(id).headPos(h);
            const f = rt.body.fwd,
              t = Math.atan2(f.x, f.z) + 0.75,
              d = 0.25;
            g.look([h.x + Math.sin(t) * 0.97 * d, h.y + 0.06, h.z + Math.cos(t) * 0.97 * d], [h.x, h.y - 0.01, h.z], fov, d);
          }
          g.state.room.tv = { on: false, channel: 9 };
          g.run(live);
          for (let i = 0; i < 30; i++) g.stage.update(0.15, g.state);
          g.see(4);
        },
        [n, hour, lit, eye, at, fov, focus, live],
      );
      if (!parts.includes('deep')) await p.screenshot({ path: `${out}/${n}.png`, timeout: 120000 });
      if (parts.includes('views')) {
        R.views[n] = await ev(() => {
          const gl = g.stage.renderer.getContext(),
            px = new Uint8Array(4),
            done = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          const Z = () => {
              for (const k in __n) __n[k] = 0;
            },
            F = 4;
          // what one frame asks for, as an average of four (some things are done every other frame)
          Z();
          for (let i = 0; i < F; i++) {
            g.simulate(1 / 60);
            g.draw(1 / 60);
          }
          const asks = Object.fromEntries(Object.entries(__n).map(([k, v]) => [k, Math.round(v / F)]));
          const wait = () => {
            const x = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
            done();
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, x);
          };
          const times = [];
          for (let i = 0; i < 5; i++) {
            wait();
            const t = __now();
            g.draw(1 / 60);
            wait();
            times.push(__now() - t);
          }
          // per pass: the chip is waited for whenever another picture is drawn into
          const pass = {};
          let name = 'before',
            t = 0,
            busy = false;
          const real = WebGL2RenderingContext.prototype.bindFramebuffer;
          const names = new Map(),
            label = fb => {
              if (!fb) return 'canvas';
              if (!names.has(fb)) {
                const v = gl.getParameter(gl.VIEWPORT);
                names.set(fb, `${names.size}`);
              }
              return names.get(fb);
            };
          const close = () => {
            gl.flush();
            const v = gl.getParameter(gl.VIEWPORT);
            busy = true;
            const r = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
            real.call(gl, gl.READ_FRAMEBUFFER, null);
            done();
            real.call(gl, gl.READ_FRAMEBUFFER, r);
            busy = false;
            const now = __now();
            if (__n.draws > last) {
              const k = `${name} ${v[2]}x${v[3]}`;
              pass[k] ??= { ms: 0, draws: 0, tris: 0 };
              pass[k].ms += now - t;
              pass[k].draws += __n.draws - last;
              pass[k].tris += __n.tris - tl;
            }
            last = __n.draws;
            tl = __n.tris;
            t = __now();
          };
          let last = 0,
            tl = 0;
          __m.onFbo = (_g, x) => {
            if (busy || x[0] === gl.READ_FRAMEBUFFER) return;
            close();
            name = label(x[1]);
          };
          Z();
          wait();
          t = __now();
          for (let i = 0; i < 2; i++) g.draw(1 / 60);
          close();
          __m.onFbo = null;
          for (const k in pass) {
            pass[k].ms = +(pass[k].ms / 2).toFixed(1);
            pass[k].draws /= 2;
            pass[k].tris = Math.round(pass[k].tris / 2);
          }
          return { asks, ms: +times.sort((a, b) => a - b)[2].toFixed(1), pass };
        });
        const v = R.views[n];
        said(
          `${n.padEnd(7)} ${String(v.ms).padStart(7)} ms  draws ${v.asks.draws}  tris ${(v.asks.tris / 1000).toFixed(0)}k  programs ${v.asks.programs}  uniforms ${v.asks.uniforms}  textures ${v.asks.binds}  targets ${v.asks.fbos}  uploads ${v.asks.uploads}  buffers ${(v.asks.buf / 1024).toFixed(0)} KB`,
        );
      }
      if (parts.includes('deep')) {
        const d = await ev(() => {
          const r = g.stage.renderer,
            gl = r.getContext(),
            px = new Uint8Array(4),
            real = r.renderBufferDirect,
            by = {};
          const wait = () => {
            const x = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, x);
          };
          r.renderBufferDirect = function (cam, scene, geo, mat, obj, group) {
            wait();
            const n = __n.tris,
              t = __now();
            real.call(r, cam, scene, geo, mat, obj, group);
            wait();
            const T = r.getRenderTarget(),
              k = `${T ? `${T.width}x${T.height}${T.samples ? 'x' + T.samples : ''}` : 'canvas'} | ${obj.name || obj.parent?.name || obj.type} | ${mat.name || mat.type}`;
            by[k] ??= { ms: 0, n: 0, tris: 0 };
            by[k].ms += __now() - t;
            by[k].n++;
            by[k].tris += __n.tris - n;
          };
          for (let i = 0; i < 2; i++) g.draw(1 / 60);
          r.renderBufferDirect = real;
          return Object.entries(by)
            .map(([k, v]) => [k, +(v.ms / 2).toFixed(2), v.n / 2, Math.round(v.tris / 2)])
            .sort((a, b) => b[1] - a[1])
            .slice(0, 45);
        });
        R.views[n] = { ...R.views[n], deep: d };
        console.log(
          `-- ${n}: things drawn, ms, times, triangles\n` +
            d
              .slice(0, 28)
              .map(x => `${String(x[1]).padStart(7)}  ${String(x[2]).padStart(4)}  ${String(x[3]).padStart(7)}  ${x[0]}`)
              .join('\n'),
        );
      }
    }
  }
  if (parts.includes('trace')) {
    // Two minutes in the lives of five rats, once a second: every position, what each does, and the whole state, as short sums.
    R.trace = await ev(() => {
      const sum = t => {
        let h = 2166136261;
        for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
        return (h >>> 0).toString(36);
      };
      g.clock(19, true);
      g.look([-1.78, 1.06, -0.05], [-2.5, 0.88, -0.05], 48, 0.72);
      while (Object.keys(g.state.rats).length < 5) g.rat({ name: 'x' + g.state.next });
      __m.stub = true;
      const out = [];
      for (let s = 0; s < 120; s++) {
        for (let i = 0; i < 60; i++) {
          g.simulate(1 / 60);
          if (i % 15 === 0) g.draw(1 / 15);
        }
        const bodies = [...g.minds.runtimes].map(([id, rt]) => {
          const p = rt.body.pos,
            bones = [];
          g.views.get(id).root.traverse(o => {
            if (o.isBone) bones.push(...o.matrixWorld.elements.map(x => x.toFixed(5)));
          });
          return [id, rt.act.id, p.x.toFixed(6), p.y.toFixed(6), p.z.toFixed(6), sum(bones.join())].join(' ');
        });
        out.push({ bodies, state: sum(JSON.stringify(g.state, (k, v) => (k === 'savedAt' ? 0 : v))) });
      }
      __m.stub = false;
      return out;
    });
    said(`trace ${R.trace.length} s, last ${R.trace.at(-1).state}: ${R.trace.at(-1).bodies.join(' | ')}`);
  }
  if (parts.includes('cpu') || parts.includes('heap')) {
    await ev(() => {
      g.clock(20, true);
      g.look([-1.78, 1.06, -0.05], [-2.5, 0.88, -0.05], 48, 0.72);
      g.run(2);
      g.see(2);
    });
    for (const many of [2, 12]) {
      if (many > 2)
        await ev(() => {
          while (Object.keys(g.state.rats).length < 12) g.rat({ name: 'x' + g.state.next });
          g.run(3);
          g.see(2);
        });
      const go = secs =>
        ev(secs => {
          __m.stub = true;
          const s = [],
            d = [];
          for (let i = 0; i < secs * 60; i++) {
            const t = __now();
            g.simulate(1 / 60);
            const u = __now();
            g.draw(1 / 60);
            s.push(u - t);
            d.push(__now() - u);
          }
          __m.stub = false;
          const f = x => {
            x.sort((a, b) => a - b);
            return {
              mean: +(x.reduce((n, v) => n + v, 0) / x.length).toFixed(3),
              p50: +x[x.length >> 1].toFixed(3),
              p99: +x[Math.floor(x.length * 0.99)].toFixed(3),
              max: +x.at(-1).toFixed(2),
            };
          };
          return { simulate: f(s), draw: f(d) };
        }, secs);
      await go(3);
      if (parts.includes('cpu')) {
        const plain = await go(12);
        await cdp.send('Profiler.start');
        await go(12);
        R[`cpu${many}`] = { ...plain, ...top((await cdp.send('Profiler.stop')).profile, 60) };
        said(`${many} rats: simulate ${JSON.stringify(plain.simulate)} draw ${JSON.stringify(plain.draw)}`);
        console.log(
          R[`cpu${many}`].by
            .slice(0, 22)
            .map(([k, v]) => `${String(v).padStart(8)} ms  ${k}`)
            .join('\n'),
        );
      }
      if (parts.includes('heap')) {
        await cdp.send('HeapProfiler.enable');
        await cdp.send('HeapProfiler.startSampling', {
          samplingInterval: 4096,
          includeObjectsCollectedByMajorGC: true,
          includeObjectsCollectedByMinorGC: true,
        });
        await go(10);
        const { profile } = await cdp.send('HeapProfiler.stopSampling'),
          by = new Map();
        const walk = n => {
          const { functionName: f, lineNumber: l, columnNumber: co, url } = n.callFrame,
            k = `${f || '(anonymous)'} ${url ? `${l + 1}:${co + 1}` : ''}`;
          by.set(k, (by.get(k) ?? 0) + n.selfSize);
          n.children.forEach(walk);
        };
        walk(profile.head);
        const all = [...by.values()].reduce((x, y) => x + y, 0);
        R[`waste${many}`] = {
          perFrame: Math.round(all / 600),
          by: [...by]
            .sort((x, y) => y[1] - x[1])
            .slice(0, 40)
            .map(([k, v]) => [k, Math.round(v / 600)]),
        };
        said(`${many} rats: ${(all / 600 / 1024).toFixed(1)} KB thrown away per frame`);
        console.log(
          R[`waste${many}`].by
            .slice(0, 16)
            .map(([k, v]) => `${String(v).padStart(8)} B  ${k}`)
            .join('\n'),
        );
      }
    }
  }
  if (parts.includes('heap')) {
    R.memory = await ev(() => {
      gc();
      gc();
      const sum = m => {
        let n = 0;
        for (const v of m.values()) n += typeof v === 'number' ? v : Object.values(v).reduce((x, y) => x + y, 0);
        return Math.round(n / 1048576);
      };
      return {
        heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576),
        texturesMB: sum(__m.tex),
        buffersMB: sum(__m.buf),
        renderbuffersMB: sum(__m.rb),
        textures: g.stage.renderer.info.memory.textures,
        geometries: g.stage.renderer.info.memory.geometries,
        programs: g.stage.renderer.info.programs.length,
      };
    });
    said(JSON.stringify(R.memory));
  }
} catch (e) {
  ok = false;
  console.log('perf: ' + String(e.message).slice(0, 700));
}
await (b ?? c).close();
R.errors = errs;
writeFileSync(`${out}/perf.json`, JSON.stringify(R, null, 1));
if (errs.length) console.log(errs.slice(0, 8).join('\n'));
process.exit(ok && !errs.length ? 0 : 1);
