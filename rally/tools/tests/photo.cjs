// Photo pass: boot one stage, hold the car still and shoot it with free cameras (macro to telephoto),
// so a look can be judged against real photos from the distances a person sees it from.
//   node tools/tests/photo.cjs <name> "<query>" [shots]      shots: comma list of the presets below, or a JSON array
// env: OUT (dir, default ./photo), PORT (8811), W, H (1280 x 720), QUALITY (pc | quest), AT (stage metres, 400), FRAMES (undrawn settle frames per shot, 40)
// Shot: { n: name, f: 'car' | 'road' | 'net' (p: [road of the network ('dia', 'rest': the first of these), samples from its stop line or middle, m to the right, h]) | 'river' (p: [point of the river, h over the water, m to its side]), p: [x, y, z], l: [x, y, z], fov, cam: 'cockpit' | 'chase' | 'free', s }
//   car frame: x left, y up from the ground, z forward (m from the car's centre); road frame: [side (+ = left), height above
//   the ground there, metres ahead of the car]. cam cockpit / chase: the game's own camera (p, l unused); cockpit takes
//   yaw (deg, + = left), pitch (deg, + = up), fov and eye: [left, up, forward] (m the head has moved from its place).
//   dirt: 0..1, how dirty the car is from this shot on.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const PRESETS = [
  { n: 'chase', cam: 'chase' }, { n: 'cockpit', cam: 'cockpit' },
  { n: 'car34', f: 'car', p: [3.6, 1.35, 4.6], l: [0, 0.65, 0], fov: 40 }, { n: 'carrear', f: 'car', p: [-3.4, 1.2, -4.8], l: [0, 0.7, 0], fov: 40 },
  { n: 'carside', f: 'car', p: [6.5, 1.0, 0], l: [0, 0.65, 0], fov: 40 }, { n: 'wheel', f: 'car', p: [1.9, 0.5, 2.1], l: [0.8, 0.32, 1.12], fov: 40 },
  { n: 'paint', f: 'car', p: [1.7, 1.25, 1.9], l: [0.4, 0.8, 0.9], fov: 35 }, { n: 'glass', f: 'car', p: [0.9, 1.5, 2.6], l: [0, 1.1, 0.4], fov: 40 },
  { n: 'roadeye', f: 'road', p: [0, 1.2, 8], l: [0, 0.6, 60], fov: 60 }, { n: 'roadlow', f: 'road', p: [0.5, 0.35, 8], l: [0, 0.05, 16], fov: 50 },
  { n: 'roadmacro', f: 'road', p: [0.7, 1.0, 9], l: [0.4, 0, 10], fov: 45 }, { n: 'verge', f: 'road', p: [2.2, 0.9, 10], l: [5.5, 0.1, 13], fov: 50 },
  { n: 'vergemacro', f: 'road', p: [4.6, 0.6, 12], l: [5.6, 0, 13], fov: 45 }, { n: 'forest', f: 'road', p: [3, 1.65, 12], l: [30, 3, 20], fov: 60 },
  { n: 'trunk', f: 'road', p: [9, 1.6, 14], l: [16, 1.4, 20], fov: 50 }, { n: 'canopy', f: 'road', p: [0, 1.65, 12], l: [10, 14, 30], fov: 70 },
  { n: 'tele', f: 'road', p: [0, 2.0, 5], l: [0, 2, 300], fov: 14 }, { n: 'vista', f: 'road', p: [0, 26, 0], l: [40, 0, 400], fov: 55 },
  { n: 'aerial', f: 'road', p: [-30, 70, -40], l: [0, 0, 80], fov: 55 }, { n: 'ridge', f: 'road', p: [0, 34, 0], l: [600, 40, 900], fov: 24 },
  { n: 'sky', f: 'road', p: [0, 1.65, 8], l: [0, 60, 100], fov: 80 },
];
const [name, query = '', want = ''] = process.argv.slice(2);
const shots = want.trim().startsWith('[') ? JSON.parse(want) : want ? want.split(',').map(n => PRESETS.find(s => s.n === n) || (() => { throw new Error('no preset ' + n); })()) : PRESETS;
const OUT = process.env.OUT || 'photo', FR = +(process.env.FRAMES || 40); fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required'] });
  const page = await (await b.newContext({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 720) } })).newPage(), errs = [];
  page.on('pageerror', e => { if (!errs.includes(e.message)) console.log('page error:', e.message); errs.push(e.message); });   // at once: a stage that cannot start would only time out
  page.on('console', m => { if (m.type() === 'error' && !/favicon|AudioContext|Autoplay|speech|peerjs/i.test(m.text())) errs.push(m.text().slice(0, 300)); });
  await page.goto(`http://localhost:${process.env.PORT || 8811}/index.html?auto&nocount&nosw&km=${process.env.KM || 4}&seed=1977&quality=${process.env.QUALITY || 'pc'}&at=${process.env.AT || 400}&cam=chase&${query}`);
  const t0 = Date.now();
  for (let last = '';;) { await sleep(1500); const ph = await page.evaluate(() => { try { return __rally().st.phase + ' chunks ' + __rally().chunks.live.size; } catch { return document.getElementById('load')?.textContent || document.title; } }).catch(e => 'busy');
    if (ph !== last && process.env.V) console.log(Math.round((Date.now() - t0) / 1000), 's', ph); last = ph; if (/^run/.test(ph)) break; if (errs.some(e => /before initialization|is not defined|is not a function/.test(e)) || Date.now() - t0 > 1200000) { console.log('TIMEOUT', errs.join('\n')); process.exit(1); } }
  for (const k of (process.env.KEYS || '').split(',').filter(Boolean)) await page.keyboard.press(k);   // KEYS=KeyG,KeyL: pressed once the car stands there
  await page.evaluate(() => { __rally().renderer.domElement.id = 'photo'; });   // the picture only: no HUD, no mini-map
  await page.addStyleTag({ content: 'body * { visibility: hidden !important } #photo { visibility: visible !important }' });
  await page.evaluate(() => {
    const G = window.__rally(), V = G.camera.position.constructor, upd = G.view.update.bind(G.view), read = G.input.read.bind(G.input);
    G.input.read = (...a) => Object.assign(read(...a), { throttle: 0, brake: 0, steer: 0, handbrake: 1 });   // parked
    const ground = (x, z) => G.world.height ? G.world.height(x, z) : G.chunks.height(x, z);
    const roadPt = ([side, h, ahead]) => { const r = G.road, DS = 2, n = Math.max(0, Math.min(r.N - 2, Math.round((G.veh.s + ahead) / DS))), a = r.heading[n], x = r.x[n] + Math.sin(a) * side, z = r.z[n] - Math.cos(a) * side; return new V(x, G.veh.gc.height(x, z) + h, z); };
    const netPt = ([k, di, d, h]) => { const r = G.road, R = typeof k === 'string' ? r.net.roads.find(q => q[k]) : r.net.roads[k], i = (R.stop > 0 ? R.stop : R.mid || (R.a + R.b) >> 1) + di, a = r.heading[i]; return new V(r.x[i] - Math.sin(a) * d, r.y[i] + h, r.z[i] + Math.cos(a) * d); };
    const riverPt = ([i, h, d]) => { const q = G.road.net.rivers[0], a = Math.atan2(q.z[i + 1] - q.z[i - 1], q.x[i + 1] - q.x[i - 1]); return new V(q.x[i] - Math.sin(a) * d, q.y[i] + h, q.z[i] + Math.cos(a) * d); };
    const carPt = ([x, y, z]) => { const f = G.veh.forward, l = new V(f.z, 0, -f.x), p = G.veh.p.clone().addScaledVector(l, x).addScaledVector(f, z); p.y = G.veh.p.y - 0.5 + y; return p; };
    window.__n = 0; window.__shot = null; window.__draw = false;
    const draw = G.renderer.render.bind(G.renderer); G.renderer.render = (...a) => { if (window.__draw) draw(...a); if (window.__draw && a[1] === G.camera) window.__info = { ...G.renderer.info.render }; };   // software rendering is slow: only the last frames of a shot are drawn
    const mir = G.mirrors.update.bind(G.mirrors); G.mirrors.update = (...a) => { if (window.__draw) { G.mirrors.frame = 0; mir(...a); } };   // (else it clears its images and draws nothing: black mirrors; frame 0: all of them at once)
    G.view.update = (dt, veh, mode) => { window.__n++; const S = window.__shot; if (!S || S.cam === 'chase' || S.cam === 'cockpit') { upd(dt, veh, S?.cam === 'cockpit' ? 0 : 1);
        if (S?.eye) { const [x, y, z] = S.eye; G.camera.translateX(-x); G.camera.translateY(y); G.camera.translateZ(-z); }
        if (S?.yaw || S?.pitch) { G.camera.rotateY((S.yaw || 0) * Math.PI / 180); G.camera.rotateX((S.pitch || 0) * Math.PI / 180); }
        if (S?.fov) { G.camera.fov = S.fov; G.camera.updateProjectionMatrix(); } return; }
      const P = S.f === 'car' ? carPt : S.f === 'river' ? riverPt : S.f === 'net' ? netPt : roadPt, c = G.camera; c.position.copy(P(S.p)); c.up.set(0, 1, 0); c.lookAt(P(S.l)); c.fov = S.fov || 50; c.updateProjectionMatrix(); };
  });
  const frames = async n => { const a = await page.evaluate(() => window.__n); for (;;) { await sleep(250); if (await page.evaluate(() => window.__n) >= a + n) return; } };
  let mode = 1; await frames(20);
  for (const s of shots) {
    const w = s.cam === 'cockpit' ? 0 : 1;   // the cockpit model shows only in the cockpit view
    while (mode !== w) { await page.keyboard.press('KeyC'); await frames(2); mode = await page.evaluate(() => __rally().getCam()); }
    await page.evaluate(x => { window.__shot = x; if (x.dirt !== undefined) __rally().car.setDirt(x.dirt); }, s); await frames(s.frames || FR);
    for (let k = 0; k < 60 && await page.evaluate(() => __rally().chunks.stats.queued) > 0; k++) await frames(2);   // the view cone streams in for this camera
    await page.evaluate(() => { __rally().renderer.setSize(64, 36, false); window.__draw = true; }); await frames(3);   // tiny frames refresh every shadow cascade
    await page.evaluate(() => { window.__draw = false; __rally().renderer.setSize(innerWidth, innerHeight, false); }); await frames(1); await page.evaluate(() => { window.__draw = true; }); await frames(1); await page.evaluate(() => { window.__draw = false; });
    const f = path.join(OUT, `${name}-${s.n}.jpg`); await page.screenshot({ path: f, type: 'jpeg', quality: 93, timeout: 300000 }); const I = await page.evaluate(() => window.__info);
    console.log(f, Math.round((Date.now() - t0) / 1000), 's', I ? `${I.calls} draws, ${I.triangles} triangles (main pass)` : '');
  }
  console.log(`${Math.round((Date.now() - t0) / 1000)} s; errors: ${errs.length ? [...new Set(errs)].slice(0, 8).join('\n') : 'none'}`);
  await b.close();
})();
