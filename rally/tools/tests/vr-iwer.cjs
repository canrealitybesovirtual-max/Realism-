// VR in a real browser with the IWER WebXR emulator (Meta, vendor/iwer): the game page enters an
// emulated Quest 3 session (?emulate), the test puts both controllers on the steering wheel rim,
// squeezes, turns them, and checks the wheel angle, the steering input, the car's road wheels,
// the dash HUD, haptic pulses, the jolt vignette, frame rate / foveation, recentre. Heavy
// (SwiftShader, ~1 fps): run it alone. Usage (from rally/, static server on :8811):
//   node tools/tests/vr-iwer.cjs [--shot out.png]
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8811';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (c, m, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m} ${x}`); if (!c) fails++; };
const shotArg = process.argv.indexOf('--shot'), SHOT = shotArg > 0 ? process.argv[shotArg + 1] : null;
async function waitFor(page, fn, arg, ms, what) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await page.evaluate(fn, arg); if (v) return v; } catch { /* busy */ } await sleep(1000); } throw new Error('timeout: ' + what); }
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const errs = [], t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(0) + ' s';
  try {
    const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
    page.on('pageerror', e => errs.push('pageerror ' + e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
    await page.goto(`${BASE}/index.html?emulate&quality=quest&km=2&nocount&fb=0.3`);
    await waitFor(page, () => !!window.__iwer, null, 60000, 'emulator installed');
    await page.evaluate(() => { __iwer.stereoEnabled = false; });   // one view: half the SwiftShader cost
    check(true, 'IWER installed', T());
    await page.focus('#vr'); await page.keyboard.press('Enter');   // a real key press: the session is requested inside this user gesture
    // loading in the headset: the session starts at once and the stage map board is drawn in front of the head (src/ui/mapboard.js)
    const ld = await waitFor(page, () => { const L = window.__rallyLoading?.(); return L?.vload && L.board.m && L.presenting && { prog: L.board.frac, inScene: !!L.board.group.parent, z: L.board.group.position.z }; }, null, 600000, 'VR loading panel with the map');
    check(ld.inScene && ld.z < -1, 'VR loading: session presenting during the load, map panel in front of the head', JSON.stringify(ld) + ' ' + T());
    const pres = await waitFor(page, () => { const G = window.__rally?.(); return G?.renderer?.xr?.isPresenting && G.st.phase !== 'loading' && G.st.phase; }, null, 900000, 'presenting + stage loaded');
    check(true, `XR session presenting, stage phase ${pres}`, T());
    // the pre-stage walk round the car (src/ui/prestage.js) comes first now: get in at once, no countdown wait
    if (pres === 'prestage') {
      const b = await page.evaluate(() => { const G = __rally(), L = __rallyLoading(); return { onBoard: L.board.group.parent === G.scene, ready: G.st.ready, d: L.board.group.position.distanceTo(G.veh.p) }; });
      check(b.onBoard && b.d < 8, 'pre-stage: the map board stands beside the car', JSON.stringify(b));
      // walking: left stick forward moves where the head looks (the rig is turned toward the car), right = strafe right
      const walk = async (x, y) => { const p0 = await page.evaluate(() => __rally().prestage.p.toArray()); await page.evaluate(([x, y]) => __iwer.controllers.left.updateAxes('thumbstick', x, y), [x, y]);
        const f0 = await page.evaluate(() => __rally().renderer.info.render.frame); await waitFor(page, f => __rally().renderer.info.render.frame >= f + 4, f0, 180000, 'walk frames');
        await page.evaluate(() => __iwer.controllers.left.updateAxes('thumbstick', 0, 0));
        return page.evaluate(p0 => { const G = __rally(), p = G.prestage.p, d = G.camera.getWorldDirection(p.clone()); const mx = p.x - p0[0], mz = p.z - p0[2], L = Math.hypot(mx, mz) || 1; return { fwd: (mx * d.x + mz * d.z) / L / Math.hypot(d.x, d.z), right: (mx * -d.z + mz * d.x) / L / Math.hypot(d.x, d.z), moved: Math.hypot(mx, mz) }; }, p0); };
      const wf = await walk(0, -1); check(wf.moved > 0.02 && wf.fwd > 0.95, 'VR pre-stage: left stick forward walks where the head looks', JSON.stringify(wf));
      const wr = await walk(1, 0); check(wr.moved > 0.02 && wr.right > 0.95, 'VR pre-stage: left stick right strafes to the right', JSON.stringify(wr));
      await waitFor(page, () => __rally().st.ready, null, 900000, 'stage ready in the pre-stage');
      // getting in (src/ui/entry.js): the rig walks to the door and ducks in, the door opens, edges fade; A skips
      const r0 = await page.evaluate(() => { const G = __rally(); G.prestage.getIn(); return { phase: G.st.phase, p: G.rig.position.toArray(), drv: G.car.crew.driver.root.visible }; });
      const f1 = await page.evaluate(() => __rally().renderer.info.render.frame); await waitFor(page, f => __rally().renderer.info.render.frame >= f + 16, f1, 180000, 'entry frames');
      const r1 = await page.evaluate(() => { const G = __rally(), up = new G.rig.position.constructor(0, 1, 0).applyQuaternion(G.rig.quaternion);
        return { phase: G.st.phase, t: G.entry.t, door: G.car.door?.a ?? null, upY: up.y, drv: G.car.crew.driver.root.visible }; });
      check(r0.phase === 'entry' && !r0.drv, 'VR get in: entry phase, the seat empty until the player is in it', JSON.stringify(r0.phase));
      check(r1.phase === 'entry' && r1.door > 0.3 && r1.upY > 0.999, 'VR get in: the door opens, the horizon stays level while moving', JSON.stringify(r1));
      await page.evaluate(() => __iwer.controllers.right.updateButtonValue('a-button', 1)); await sleep(1500); await page.evaluate(() => __iwer.controllers.right.updateButtonValue('a-button', 0));
      await waitFor(page, () => __rally().st.phase === 'count', null, 300000, 'entry skipped -> countdown');
      const r2 = await page.evaluate(() => { const G = __rally(); G.st.cd = 0.01; return { door: G.car.door?.a ?? null, drv: G.car.crew.driver.root.visible, vig: G.vrs.forceVig }; });
      check(r2.door === 0 && r2.drv && !r2.vig, 'VR get in: A skips to the seat (door shut, driver in, no fade), countdown', JSON.stringify(r2));
      await waitFor(page, () => __rally().st.phase === 'run', null, 300000, 'in the car, run'); check(true, 'pre-stage: got in, run', T()); }
    const info = await page.evaluate(() => { const G = __rally(), s = G.renderer.xr.getSession(); return { rate: G.vrs.rate, sup: s.supportedFrameRates ? [...s.supportedFrameRates] : null, fov: G.renderer.xr.getFoveation?.(), hud: G.vrs.hud.mesh.visible, vrdom: G.renderer.xr.isPresenting }; });
    const fc0 = await page.evaluate(() => window.__fc0 = __rally().renderer.info.render.frame); await sleep(20000);
    console.log('info  XR frames in 20 s:', await page.evaluate(() => __rally().renderer.info.render.frame - window.__fc0));
    check(info.rate === 72 || !info.sup, 'Quest profile asks for 72 Hz', JSON.stringify(info));
    check(Math.abs((info.fov ?? 0.6) - 0.6) < 1e-6 || info.fov >= 0.6, 'foveation from quality.js (0.6) applied', String(info.fov));
    // instrumentation: count haptic pulses
    await page.evaluate(() => { const v = __rally().vrs; window.__fc = 0; const pi = v.preInput.bind(v); v.preInput = (...a) => { window.__fc++; return pi(...a); }; window.__pulses = []; const p = v.pulse.bind(v); v.pulse = (s, a, ms) => { __pulses.push([s, +a.toFixed(2), ms]); p(s, a, ms); }; });
    // after recentre the emulated head must be at the car's eye
    await sleep(2500);
    // three's user camera holds the viewer pose in the reference space (the seat's local space); IWER
    // keeps one session rAF callback, so the test must not add its own
    const seat = await page.evaluate(() => { const G = __rally(), vp = G.camera.position, hw = G.vrs.seat.localToWorld(vp.clone());
      const eye = G.car.eye.clone().applyQuaternion(G.veh.q).add(G.veh.p); return { d: hw.distanceTo(eye), ref: [vp.x, vp.y, vp.z], dev: [__iwer.position.x, __iwer.position.y, __iwer.position.z] }; });
    check(seat.d < 0.02, 'recentre: emulated head sits at the driver eye', seat.d.toFixed(4) + ' m');
    // controllers onto the rim at 9 and 3 o'clock, squeezed, then turned counter-clockwise 0.9 rad in 9 steps
    const put = (a) => page.evaluate(([a, ref, dev]) => { const G = __rally(), v = G.vrs, ofs = [dev[0] - ref[0], dev[1] - ref[1], dev[2] - ref[2]];
      const inv = v.seat.matrixWorld.clone().invert();
      for (const [side, ang] of [['left', Math.PI + a], ['right', a]]) {
        const p = G.camera.position.clone().set(Math.cos(ang) * v.radius, Math.sin(ang) * v.radius, 0).applyMatrix4(v.wheelM).applyQuaternion(G.veh.q).add(G.veh.p).applyMatrix4(inv);
        const c = __iwer.controllers[side]; c.position.set(p.x + ofs[0], p.y + ofs[1], p.z + ofs[2]); c.updateButtonValue('squeeze', 1);
      } return true; }, [a, seat.ref, seat.dev]);
    const frames = async n => { const f0 = await page.evaluate(() => window.__fc); await waitFor(page, ([f, k]) => window.__fc >= f + k, [f0, n], 180000, 'frames'); };
    await put(0); await frames(3);
    // the player's body in the car frame (src/car/carModel.js crew): hips, ankles vs the pedal pads
    const body = () => page.evaluate(() => { const G = __rally(), d = G.car.crew?.driver; if (!d) return null; const r = G.car.root, loc = b => r.worldToLocal(b.getWorldPosition(G.camera.position.clone()));
      // the ball-of-foot target src/car/carModel.js puts on the throttle pad (14 cm up the pedal, 2.5 cm off its face)
      const ctl = G.car.controls, pad = n => { const P = ctl.parts[n]; P.pivot.updateWorldMatrix(true, false); const up = P.grip.clone().normalize(), nn = up.clone().set(0, up.z, -up.y);
        return r.worldToLocal(up.multiplyScalar(0.14).addScaledVector(nn, 0.025).applyMatrix4(P.pivot.matrixWorld)); };
      return { hips: loc(d.bones.hips).toArray(), rf: loc(d.bones.Right.toe).toArray(), gas: ctl ? pad('gas').toArray() : null, speed: G.veh.speed }; });
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const body0 = await body();
    const g1 = await page.evaluate(() => ({ held: __rally().vrs.held, mode: __rally().vrs.grab.mode, th: __rally().vrs.theta }));
    check(g1.held && g1.mode === 'both', 'both emulated controllers grab the rim', JSON.stringify(g1));
    for (let i = 1; i <= 9; i++) { await put(0.1 * i); await frames(1); }
    await frames(2);
    const g2 = await page.evaluate(() => { const G = __rally(); return { th: G.vrs.theta, inp: G.input.vrWheel, steer: G.veh.steer, sw: G.car.sw ? -G.car.sw.rotation.z : null, gl: (() => { const c = G.vrs.crewHands(), d = G.car.crew?.driver; if (!c?.left?.rim || !c?.right?.rim || !d) return false; const hp = d.bones.Left.hand.getWorldPosition(c.eye.clone()); return +hp.distanceTo(c.left.p).toFixed(3); })(), hud: G.vrs.hud.mesh.visible, hudKey: G.vrs.hud.key }; });
    check(Math.abs(g2.th - 0.9) < 0.03, 'hands turned 0.9 rad CCW -> wheel angle', g2.th.toFixed(3));
    check(g2.inp > 0.3 && g2.steer > 0.1, 'steering input left, road wheels follow', `input ${g2.inp?.toFixed(3)} road ${g2.steer.toFixed(3)} rad`);
    check(g2.sw == null || Math.abs(g2.sw - g2.th) < 1e-6, 'visible wheel follows the hands');
    check(g2.gl !== false && g2.gl < 0.15 && g2.hud && /\|/.test(g2.hudKey), 'driver\'s own hands on the rim (wrist within 15 cm of the grip) and dash HUD drawn', g2.gl + ' m ' + g2.hudKey);
    // drive a little: throttle via the right trigger, surface rumble pulses
    await page.evaluate(() => __iwer.controllers.right.updateButtonValue('trigger', 1));
    await waitFor(page, () => Math.abs(__rally().veh.speed) > 6, null, 300000, 'car moving');
    const body1 = await body();
    if (body0 && body1) {
      check(dist(body0.hips, body1.hips) < 0.01, 'driving: the body stays in the seat (hips vs rest, car frame)', dist(body0.hips, body1.hips).toFixed(4) + ' m at ' + (body1.speed * 3.6).toFixed(0) + ' km/h');
      check(dist(body1.rf, body1.gas) < 0.06 && dist(body0.rf, body0.gas) < 0.06, 'driving: right foot (ball) on the throttle pad', dist(body1.rf, body1.gas).toFixed(3) + ' m');
    } else check(false, 'driver body present');
    const pul = await page.evaluate(() => window.__pulses.slice(-20));
    check(pul.some(p => p[2] === 60), 'surface rumble pulses while moving', JSON.stringify(pul.slice(-4)));
    check(await page.evaluate(() => window.__pulses.some(p => p[2] === 18)), 'grab tick pulse');
    // jolt vignette and impact haptics
    await page.evaluate(() => __rally().vrs.impact(0.9)); await frames(1);
    const vg = await page.evaluate(() => ({ vis: __rally().vrs.vig.visible, s: __rally().vrs.vigS, last: window.__pulses.slice(-2) }));
    check(vg.vis && vg.s > 0.3, 'impact: vignette closes in', vg.s.toFixed(2));
    if (SHOT) { try { await page.screenshot({ path: SHOT, timeout: 240000 }); console.log('screenshot', SHOT); } catch (e) { console.log('screenshot skipped:', e.message.split('\n')[0]); } }
    // release: wheel returns to centre and hands steering back
    await page.evaluate(() => { __iwer.controllers.left.updateButtonValue('squeeze', 0); __iwer.controllers.right.updateButtonValue('squeeze', 0); });
    await waitFor(page, () => __rally().input.vrWheel == null, null, 600000, 'self-centre');
    check(true, 'released wheel self-centres and hands steering back', T());
    // recentre: right stick click held 0.6 s
    await page.evaluate(() => { __iwer.position.set(__iwer.position.x + 0.15, __iwer.position.y - 0.1, __iwer.position.z); __iwer.controllers.right.updateButtonValue('thumbstick', 1); });
    await waitFor(page, () => __rally().input.rsHeld, null, 600000, 'stick held 0.6 s'); await page.evaluate(() => __iwer.controllers.right.updateButtonValue('thumbstick', 0)); await frames(4);   // tap = camera, hold 0.6 s = recentre
    const rc = await page.evaluate(() => { const G = __rally(); return G.vrs.seat.localToWorld(G.camera.position.clone()).distanceTo(G.car.eye.clone().applyQuaternion(G.veh.q).add(G.veh.p)); });
    check(rc < 0.03, 'right stick click recentres after the head moved 18 cm', rc.toFixed(4) + ' m');
  } catch (e) { check(false, 'run: ' + e.message); }
  const bad = errs.filter(e => !/favicon|404/.test(e));
  check(bad.length === 0, 'no page errors', bad.slice(0, 5).join(' | '));
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
