#!/usr/bin/env node
/* CQC trailer capture: plays the game headless (the autorun bot is the player) on a fixed 1/30 s clock and saves
 * every frame, so the video is smooth however slowly the test browser draws.
 *
 *   node cqc/tools/trailer.js --out <dir> [--frames 2400] [--rooms 4] [--gun akmn] [--size 1280x720] [--view both|fp|tp] [--switch 210]
 *
 * The bot aims and turns like a player (autorun cfg.smooth). --view: fp = your own view (the arms view), tp = over the
 * shoulder of your soldier holding the gun as the other player sees you in multiplayer, both (default) = switching every
 * --switch drawn frames.
 *
 * Writes <dir>/f00000.jpg ... and <dir>/log.json (per frame: bot state, room, shots fired, kills, men's shots).
 * The game's clock (THREE.Clock) and performance.now are replaced by a virtual clock after the start, so every
 * system (physics, AI timers, animation) moves exactly 1/30 s per saved frame. HTML overlays are not captured.
 */
'use strict';
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { installBot } = require('./autorun.js');

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1]; };
const OUT = path.resolve(arg('out', 'trailer-frames')), FRAMES = +arg('frames', 2400), ROOMS = +arg('rooms', 4);
const SIZE = String(arg('size', '1280x720')).split('x').map(Number), FPS = 30;
const ROOT = path.resolve(__dirname, '..', '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const port = 8600 + Math.floor(Math.random() * 300);
  const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  process.on('exit', () => { try { srv.kill(); } catch (e) { /* gone */ } });
  await sleep(800);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const page = await (await browser.newContext({ viewport: { width: SIZE[0], height: SIZE[1] }, deviceScaleFactor: 1 })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 200)));
  page.on('crash', () => errs.push('PAGE CRASHED'));
  await page.goto(`http://127.0.0.1:${port}/cqc/index.html?dev&legal=skip&device=pc&lite=off&stills=off`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__cqcDev && window.__cqcDev.isReady && window.__cqcDev.isReady(), null, { timeout: 900000, polling: 1000 });
  { const pc = await page.$('#playPC'); if (pc && await pc.isVisible()) await pc.click(); } await sleep(500);
  const solo = await page.$('[data-play="solo"]'); if (solo && await solo.isVisible()) await solo.click();
  await page.waitForFunction(() => window.__cqcDev.isStarted(), null, { timeout: 300000 });
  await sleep(15000);                                            // background warm-ups
  await page.evaluate(installBot, { rooms: ROOMS, gun: arg('gun', 'akmn'), timeout: 1e9, hold: 0, smooth: true });
  await page.evaluate((fps) => {
    const D = window.__cqcDev, AR = window.__AR, R = D.renderer;
    R.setAnimationLoop(null);
    // virtual clock: everything that reads time moves 1/fps per frame
    const base = performance.now(); let vt = 0;
    const realNow = performance.now.bind(performance);
    performance.now = () => base + vt;
    D.THREE.Clock.prototype.getDelta = function () { const n = performance.now(), d = (n - (this._vlast || n)) / 1000; this._vlast = n; return d; };
    // fixed quality: render scale 1, no auto changes
    if (D.perf) { D.perf.mode = 'fixed'; D.perf.holdUntil = 1e12; }
    R.setPixelRatio(1); window.dispatchEvent(new Event('resize'));
    const cv = R.domElement;
    window.__TR = {
      realNow,
      frame(draw, tp) {
        vt += 1000 / fps; AR.gt += 1 / fps;
        try { AR.step(); AR.ease(); } catch (e) { AR.notes.push('bot: ' + e.message); }
        window.__cqcTP = { on: !!tp };
        AR.realTick = draw;
        D.tickSafe(base + vt, null);
        AR.realTick = false; AR.ticks++;
        const c = D.stream.current;
        return { img: draw ? cv.toDataURL('image/jpeg', 0.9) : null, st: AR.st, slot: c && c.slot, kind: c && c.kind, shots: D.loop.run.shots,
          kills: D.ENEMY.list.filter((e) => e.dead).length, alive: D.ENEMY.list.filter((e) => c && e.room === c && !e.dead).length,
          ads: !!D.deskInput.ads, tp: !!tp, done: AR.done, combat: AR.combat, w: cv.width, h: cv.height };
      },
    };
  }, FPS);
  // only frames worth using are drawn: the safe room intro, door breaches, fights (and 1.5 s after a kill)
  const DRAW = new Set(['open', 'through', 'fight']), INTRO = +arg('intro', 150);
  const VIEW = String(arg('view', 'both')), SWITCH = +arg('switch', 210);
  const log = []; const t0 = Date.now(); let n = 0, prev = { st: '', kills: 0 }, killT = -999;
  for (let i = 0; i < FRAMES; i++) {
    const draw = i < INTRO || DRAW.has(prev.st) || i - killT < 45;
    let r;
    const tp = VIEW === 'tp' || (VIEW === 'both' && Math.floor(n / SWITCH) % 2 === 1);
    try { r = await page.evaluate((a) => window.__TR.frame(a[0], a[1]), [draw, tp]); } catch (e) { errs.push('frame ' + i + ': ' + e.message); break; }
    if (r.kills > prev.kills) killT = i;
    r.i = i; r.n = r.img ? n : -1;
    if (r.img) { fs.writeFileSync(path.join(OUT, 'f' + String(n).padStart(5, '0') + '.jpg'), Buffer.from(r.img.slice(r.img.indexOf(',') + 1), 'base64')); n++; }
    delete r.img; log.push(r); prev = r;
    if (i % 60 === 0) { console.log(`[trailer] frame ${i} drawn ${n} ${((Date.now() - t0) / 1000).toFixed(0)}s ${r.st} slot ${r.slot} (${r.kind}) shots ${r.shots} kills ${r.kills} ${r.w}x${r.h}`); fs.writeFileSync(path.join(OUT, 'log.json'), JSON.stringify(log)); }
    if (r.done) { console.log('[trailer] bot done'); break; }
  }
  fs.writeFileSync(path.join(OUT, 'log.json'), JSON.stringify(log));
  console.log('[trailer] frames', log.length, 'errors', errs.length, errs.slice(0, 5));
  await browser.close(); process.exit(0);
})();
