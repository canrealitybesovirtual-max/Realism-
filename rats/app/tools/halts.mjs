// Halts while playing: plays with real steps, a sixtieth of a second each, and lists every frame that holds the processor up, with its cause.
//   tools/gate.sh browser node tools/halts.mjs --base http://127.0.0.1:PORT/ [--out DIR] [--q medium] [--over 4] [--only door,tv] [--top 9]
// Drawing calls do nothing here, so what is counted is the game's own work: milliseconds the page's thread was really running (not waiting for
// others on the machine), split into `simulate`, `draw` and what ran before the frame (events, timers, promises, files unpacked), and what was
// sent to the graphics chip. A frame that spends its time in `uniform…` or `useProgram` waits for the chip, which is software here.
// A build made with `--minify false` gives the functions their names. halts.json in DIR keeps all frames.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const pw = createRequire('/opt/node-tools/')('playwright');
const a = process.argv.slice(2),
  opt = (k, d) => (a.includes('--' + k) ? a[a.indexOf('--' + k) + 1] : d);
const out = resolve(opt('out', '.')),
  q = opt('q', 'medium'),
  over = +opt('over', 4),
  top = +opt('top', 9),
  only = opt('only', '').split(',').filter(Boolean),
  base = opt('base', 'http://127.0.0.1:5180/play/');

/** What a player does, one after the other. Each runs in the page, with the helpers `help` puts there. */
const STEPS = {
  walk: async () => {
    await play(1);
    key('KeyW');
    await play(3, t => t > 0.5 && t < 1.5 && move([400 + t * 200, 300]));
  },
  lean: async () => {
    act('lean in', () => g.player.enter('lean'));
    await play(3);
    act('step back', () => g.player.enter('walk'));
    await play(2);
    act('lean in again', () => g.player.enter('lean'));
    await play(2);
  },
  door: async () => {
    for (const t of ['open the door', 'close the door', 'open the door']) {
      does(t);
      await play(3);
    }
  },
  treats: async () => {
    act('take a treat', () => g.player.setTool('treat'));
    await play(0.5);
    move(where(-2.42, 0.83, -0.02));
    await play(0.5);
    does('leave the treat');
    await play(3);
    does('leave the treat');
    await play(4);
    act('hand', () => g.player.setTool('hand'));
    await play(1);
  },
  'bowl moved': async () => {
    const i = item('foodBowl');
    act('tap the bowl', () => tap(where(i.x, i.y + 0.03, i.z)));
    await play(0.5);
    does('move the');
    await play(0.5);
    for (let k = 0; k < 12; k++) {
      move(where(-2.45 - 0.02 * k, 0.83, 0.18 - 0.03 * k));
      await play(0.15);
    }
    does('put the');
    await play(3);
  },
  'toy taken out': async () => {
    const i = item('chewBlock');
    act('tap the block', () => tap(where(i.x, i.y + 0.03, i.z)));
    await play(0.5);
    does('move the');
    await play(0.4);
    does('take it out');
    await play(2);
  },
  'toy placed': async () => {
    g.state.economy.money = 5000;
    act('put the block in', () => g.commands.place('chewBlock', 'cage', -2.395, 0.83, -0.405, 0.62));
    await play(2);
    act('buy a hammock', () => g.commands.buy('hammock'));
    await play(1);
    act('hang the hammock', () => g.commands.place('hammock', 'cage', -2.62, 1.0, 0.3, 0));
    await play(3);
  },
  'hammock gone': async () => {
    act('take the hammock down', () => g.commands.store(g.state.items.filter(i => i.kind === 'hammock').at(-1).id));
    await play(2);
    for (const up of [true, false]) {
      act(`nest box lid ${up ? 'up' : 'down'}`, () => g.world.setLid(item('nestBox').id, up, g.state));
      await play(2);
    }
  },
  bedding: async () => {
    act('clean the cage', () => g.commands.cleanCage());
    await play(2);
    for (const kind of ['hemp', 'aspen', 'paper']) {
      g.state.economy.stock[`bedding${kind[0].toUpperCase()}${kind.slice(1)}`] = 3;
      act(kind, () => g.commands.setBedding(kind));
      await play(1);
      await wait(1500);
      await play(2);
    }
  },
  'pick up': async () => {
    const r = Object.values(g.state.rats)[0];
    r.trust = 0.95;
    act('choose a rat', () => g.player.select(r.id));
    await play(2);
    does('pick up');
    await play(5);
    act('step back', () => g.player.enter('walk'));
    await play(2);
    does('shoulder');
    await play(3);
    act('put it back', () => g.player.carryHome());
    await play(3);
  },
  'on the bed': async () => {
    const r = Object.values(g.state.rats)[0];
    act('onto the bed', () => {
      g.minds.stimulus({ kind: 'release', ratId: r.id, zone: 'bed' });
      Object.assign(r, { where: 'bed', pos: [-0.4, 0.5, -0.7] });
      g.minds.sync({ ...g.state, rats: {} });
      g.minds.sync(g.state);
      g.bus.emit('changed', { what: 'rats' });
    });
    await play(8);
    act('put it back', () => g.player.carryHome());
    await play(3);
  },
  lamps: async () => {
    for (const l of ['ceiling', 'vanity', 'pendant']) {
      act(l, () => g.commands.setLamp(l, !g.state.room.lamps[l]));
      await play(2);
    }
  },
  curtains: async () => {
    for (const open of [0, 1]) {
      act(open ? 'open the curtains' : 'draw the curtains', () => g.commands.setCurtains(open));
      await play(4);
    }
  },
  tv: async () => {
    for (let i = 0; i < 9; i++) {
      act(`channel ${i}`, () => g.commands.setTv(true, i));
      await play(1.5);
      await wait(300);
    }
    act('television off', () => g.commands.setTv(false));
    await play(1);
  },
  laptop: async () => {
    act('open the laptop', () => g.player.enter('laptop'));
    await play(2.5);
    for (const app of ['Adopt', 'Supplies', 'My rats', 'Breeding', 'Training', 'Homes', 'Settings']) {
      press(app);
      await play(1.2);
      await wait(150);
    }
    act('close the laptop', () => g.ui.closeLaptop());
    await play(2);
  },
  adopt: async () => {
    for (let i = 0; i < 2; i++) {
      act('adopt', () => g.commands.adopt(g.state.economy.listings[0].id));
      await play(4);
    }
  },
  pups: async () => {
    const m = Object.values(g.state.rats).find(r => r.sex === 'f'),
      now = g.state.time.bio;
    m.where = 'cage';
    m.pregnancy = { fatherId: 'x', sire: structuredClone(m.genome), conceived: now - 21.9 * 86400, due: now + 20, litter: 8, coi: 0 };
    await play(8);
  },
  'tall cage': async () => {
    act('a taller cage', () => g.commands.upgradeCage());
    await play(3);
    for (const on of [true, false]) {
      act(`divider ${on ? 'in' : 'out'}`, () => g.commands.setDivider(on));
      await play(2);
    }
  },
  maze: async () => {
    act('to the maze', () => {
      Object.assign(g.state.economy.stock, { mazeWall: 30, mazeStart: 1, mazeGoal: 1 });
      g.player.enter('maze');
    });
    await play(3);
    does('let');
    await play(6);
    act('stand up', () => g.player.enter('walk'));
    await play(3);
  },
  speed: async () => {
    for (const s of [60, 1440, 10080, 60, 10]) {
      act(`speed ${s}`, () => g.commands.setSpeed(s));
      await play(5);
    }
  },
  hours: async () => {
    act('speed 60', () => g.commands.setSpeed(60));
    g.state.time.bio = Math.floor(g.state.time.bio / 86400) * 86400 + 12.5 * 3600;
    for (let k = 0; k < 9; k++) {
      g.state.time.bio += 1800;
      await play(2);
    }
    act('speed 10', () => g.commands.setSpeed(10));
  },
  quality: async () => {
    for (const to of ['high', 'medium', 'low', 'medium']) {
      g.state.settings.quality = to;
      act(to, () => g.stage.frame(16, g.state));
      for (let k = 0; k < 60 && g.stage.quality !== to; k++) {
        await play(0.3);
        await wait(60);
      }
      await play(2);
    }
  },
  quiet: async () => {
    act('lean in', () => g.player.enter('lean'));
    await play(20);
  },
};

/** Counts what is sent to the graphics chip and lets nothing be drawn while `stub` is set. */
function watch() {
  const P = WebGL2RenderingContext.prototype,
    N = (window.N = { stub: false, bytes: 0, shaders: 0, big: [] });
  const wrap = (k, f) => {
    const real = P[k];
    P[k] = function (...x) {
      f(x);
      return real.apply(this, x);
    };
  };
  for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const real = P[k];
    P[k] = function (...x) {
      if (!N.stub) real.apply(this, x);
    };
  }
  const sent = (what, n) => {
    N.bytes += n;
    if (n > 65536) N.big.push(`${what} ${Math.round(n / 1024)}K`);
  };
  /** Pictures come as an array, or as something of the page's own with a width and a height. */
  const picture = (what, src, w, h) => sent(what, src?.byteLength ?? (src ? (src.videoWidth || src.width) * (src.videoHeight || src.height) * 4 : 0));
  wrap('texImage2D', x => picture('texImage2D', x.length < 9 ? x[5] : x[8]));
  wrap('texSubImage2D', x => picture('texSubImage2D', x.length < 9 ? x[6] : x[8]));
  wrap('texImage3D', x => picture('texImage3D', x[9]));
  wrap('texSubImage3D', x => picture('texSubImage3D', x[10]));
  wrap('compressedTexSubImage2D', x => picture('compressedTexSubImage2D', x[7]));
  wrap('bufferData', x => sent('bufferData', x[1]?.byteLength ?? x[1] ?? 0));
  wrap('bufferSubData', x =>
    sent('bufferSubData', x[2]?.BYTES_PER_ELEMENT ? (x[4] || x[2].length) * x[2].BYTES_PER_ELEMENT : (x[2]?.byteLength ?? 0)),
  );
  wrap('linkProgram', () => N.shaders++);
  Object.defineProperty(document, 'pointerLockElement', { get: () => null });
  Element.prototype.requestPointerLock = () => Promise.reject(new Error('off'));
  let game,
    r = 1;
  Math.random = () => ((r = (r * 48271) % 2147483647) - 1) / 2147483646;
  // The game never runs by itself: `play` takes its steps.
  Object.defineProperty(window, '__rats', {
    get: () => game,
    set: x => {
      game = x;
      x.start = () => {};
    },
  });
}

/** Helpers for the steps. */
function help(q) {
  const game = (window.g = window.__rats),
    canvas = game.stage.renderer.domElement;
  game.state.settings.hints = false;
  game.state.settings.quality = q;
  N.stub = true;
  let offers = [],
    go = null;
  const ask = game.ui.prompts.bind(game.ui);
  game.ui.prompts = l => ask((offers = l));
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => go();
  const next = () =>
    new Promise(f => {
      go = f;
      port2.postMessage(0);
    });
  /** Per frame: [bytes sent, shaders made, what was large, what the player did]. */
  window.frames = [];
  const frame = (name, simulate, draw) => {
    performance.mark('a');
    const back = simulate();
    performance.mark('b');
    draw?.();
    performance.mark('c');
    frames.push([N.bytes, N.shaders, N.big, name]);
    // What is sent between two frames counts for the second.
    Object.assign(N, { bytes: 0, shaders: 0, big: [] });
    return back;
  };
  window.act = (name, f) => frame(name, f);
  window.play = async (seconds, each) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      each?.(i / 60);
      frame(
        '',
        () => game.simulate(1 / 60),
        () => game.draw(1 / 60),
      );
      await next();
    }
  };
  window.wait = ms => new Promise(f => setTimeout(f, ms));
  window.key = code => {
    for (const type of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
  };
  const point = (type, [clientX, clientY]) =>
    canvas.dispatchEvent(new PointerEvent(type, { clientX, clientY, pointerId: 1, pointerType: 'mouse', bubbles: true, button: 0 }));
  window.move = at => point('pointermove', at);
  window.tap = at => ['pointermove', 'pointerdown', 'pointerup'].forEach(type => point(type, at));
  window.where = (x, y, z) => {
    const v = game.stage.camera.position.clone().set(x, y, z).project(game.stage.camera);
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  };
  window.item = kind => game.state.items.find(i => i.kind === kind);
  const one = (list, text, name, use) => {
    const x = list.find(o => name(o).toLowerCase().includes(text.toLowerCase()));
    if (x) act(name(x).trim(), () => use(x));
    else console.log(`nothing says "${text}"`);
  };
  window.does = text =>
    one(
      offers,
      text,
      o => o.text,
      o => o.act(),
    );
  window.press = text =>
    one(
      [...document.querySelectorAll('button')],
      text,
      e => e.getAttribute('aria-label') ?? e.textContent,
      e => e.click(),
    );
}

mkdirSync(out, { recursive: true });
const b = await pw.chromium.launch({
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
const p = await (await b.newContext({ viewport: { width: 1100, height: 640 }, deviceScaleFactor: 1 })).newPage(),
  cdp = await p.context().newCDPSession(p),
  began = Date.now(),
  said = s => console.log(`${((Date.now() - began) / 1000).toFixed(0)} s  ${s}`),
  errs = [],
  all = {};
p.on('pageerror', e => errs.push(String(e.stack ?? e).slice(0, 500)));
p.on('console', m =>
  m.type() === 'error' ? errs.push(m.text().slice(0, 300)) : m.type() === 'log' && console.log('   page:', m.text().slice(0, 200)),
);
await p.addInitScript(watch);
try {
  await p.goto(`${base}index.html?dev&fresh&seed=5`, { timeout: 120000 });
  await p.waitForFunction(() => document.querySelector('.sc-go') || document.querySelector('.failed'), null, { timeout: 500000, polling: 300 });
  await p.evaluate(help, q);
  for (let i = 0; i < 200 && (await p.evaluate(() => g.stage.quality)) !== q; i++) {
    await p.evaluate(() => (g.stage.update(0.01, g.state), g.stage.frame(16, g.state)));
    await p.waitForTimeout(100);
  }
  await p.click('.sc-go');
  await p.waitForTimeout(1500);
  said(`playing at ${await p.evaluate(() => g.stage.quality)}`);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
  for (const [name, step] of Object.entries(STEPS)) if (!only.length || only.includes(name)) await measure(name, step);
} catch (e) {
  errs.push('halts: ' + String(e.message).slice(0, 700));
}
await b.close();
writeFileSync(`${out}/halts.json`, JSON.stringify(all));
if (errs.length) console.log(errs.slice(0, 8).join('\n'));
process.exit(errs.length ? 1 : 0);

async function measure(name, step) {
  await p.evaluate(() => ((frames.length = 0), performance.clearMarks()));
  await b.startTracing(p, { categories: ['blink.user_timing'] });
  await cdp.send('Profiler.start');
  await p.evaluate(step).catch(e => console.log(`   ${name} stopped: ${String(e.message).slice(0, 300)}`));
  const { profile } = await cdp.send('Profiler.stop'),
    trace = JSON.parse((await b.stopTracing()).toString()).traceEvents;
  // `ts` is the clock of the profile too; `tts` is the thread's own, which stands still while others have the processor.
  const marks = trace.filter(e => /^[abc]$/.test(e.name) && e.cat.includes('user_timing')).sort((x, y) => x.ts - y.ts);
  const list = (await p.evaluate(() => frames)).map(([bytes, shaders, big, did], i) => {
    const [s, d, e] = marks.slice(i * 3, i * 3 + 3),
      last = i ? marks[i * 3 - 1] : s,
      ms = (x, y) => (y.tts - x.tts) / 1000;
    return { i, last: last.ts, from: s.ts, to: e.ts, simulate: ms(s, d), draw: ms(d, e), before: ms(last, s), bytes, shaders, big, did };
  });
  all[name] = list;
  const work = list.map(f => f.simulate + f.draw).sort((x, y) => x - y),
    at = share => work[Math.min(work.length - 1, Math.floor(work.length * share))].toFixed(1);
  said(
    `== ${name}: ${list.length} frames, median ${at(0.5)} ms, 99 % under ${at(0.99)}, worst ${at(1)}; over ${over} ms: ${work.filter(w => w > over).length}`,
  );
  const sum = f => f.simulate + f.draw + f.before,
    causes = tree(profile);
  list
    .filter(f => sum(f) > over || f.shaders || f.bytes > 262144)
    .sort((x, y) => sum(y) - sum(x))
    .slice(0, 40)
    .forEach((f, k) => {
      const ms = ['simulate', 'draw', 'before'].map(x => `${x} ${f[x].toFixed(1)}`).join(', ');
      console.log(`  #${f.i} ${ms}; sent ${Math.round(f.bytes / 1024)}K${f.shaders ? `, SHADERS ${f.shaders}` : ''} ${f.big.join(', ')} ${f.did}`);
      if (k < top) console.log(f.before > f.simulate + f.draw ? causes(f.last, f.from) : causes(f.from, f.to));
    });
}

/** Which functions ran between two moments (microseconds), by the profile. */
function tree(profile) {
  const nodes = new Map(profile.nodes.map(n => [n.id, n])),
    up = new Map(profile.nodes.flatMap(n => (n.children ?? []).map(k => [k, n.id]))),
    path = id => (id ? [...path(up.get(id)), id] : []);
  let t = profile.startTime;
  const samples = profile.samples.map((id, i) => ({ at: (t += profile.timeDeltas[i]), id, us: profile.timeDeltas[i + 1] ?? 0 }));
  return (from, to) => {
    const ms = new Map(),
      under = new Map();
    let total = 0;
    for (const { at, id, us } of samples) {
      if (at < from || at >= to) continue;
      const w = Math.min(us, to - at) / 1000;
      total += w;
      path(id).forEach((k, i, all) => {
        ms.set(k, (ms.get(k) ?? 0) + w);
        const over = all[i - 1] ?? 0;
        under.set(over, (under.get(over) ?? new Set()).add(k));
      });
    }
    const lines = [],
      walk = (id, deep) => {
        for (const k of [...(under.get(id) ?? [])].sort((x, y) => ms.get(y) - ms.get(x))) {
          if (ms.get(k) < Math.max(0.6, 0.12 * total)) continue;
          const { functionName: f, lineNumber } = nodes.get(k).callFrame;
          lines.push(`      ${'  '.repeat(deep)}${ms.get(k).toFixed(1)} ${f || '(anonymous)'}:${lineNumber + 1}`);
          walk(k, deep + 1);
        }
      };
    walk(0, 0);
    return lines.slice(0, 26).join('\n');
  };
}
