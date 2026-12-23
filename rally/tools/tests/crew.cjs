// The driver's body in the car (tools/tests/crew.html, headless Chromium): the body must stay in the seat
// at any speed / acceleration / cornering (hips within 1 cm of rest, car frame), the feet on the pedal pads,
// the hands on the rim (and shuffling instead of crossing the face on big lock), the VR head offset bending
// only the spine, the free VR hands on the controllers; screenshots from the eye and outside.
// Usage (from rally/, static server on :8811): node tools/tests/crew.cjs [--shots dir]
const { createRequire } = require('module');
const { chromium } = createRequire((process.env.PW_ROOT || '/opt/node22/lib/node_modules') + '/')('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE || 'http://localhost:8811';
const si = process.argv.indexOf('--shots'), SHOTS = si > 0 ? process.argv[si + 1] : null;
let fails = 0; const check = (c, m, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m} ${x}`); if (!c) fails++; };
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  try {
    await page.goto(`${BASE}/tools/tests/crew.html`); await page.waitForFunction(() => window.ready, null, { timeout: 180000 });
    const shot = async (name, o) => { if (!SHOTS) return; const d = await page.evaluate(o => bench.shot(o), o); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, name + '.jpg'), Buffer.from(d.split(',')[1], 'base64')); };
    // per-frame probe: hips / feet / hands in the car frame + their targets (pedal pads, rim)
    await page.evaluate(() => {
      const THREE = bench.car.root.position.constructor, car = bench.car, d = car.crew.driver, r = car.root;
      window.probe = () => { r.updateMatrixWorld(true); const L = b => r.worldToLocal(b.getWorldPosition(new THREE())).toArray();
        // the ball-of-foot target src/car/carModel.js puts on a pedal pad (14 cm up the pedal, 2.5 cm off its face)
        const pad = n => { const P = car.controls.parts[n]; P.pivot.updateWorldMatrix(true, false); const up = P.grip.clone().normalize(), nn = new THREE(0, up.z, -up.y);
          return r.worldToLocal(up.multiplyScalar(0.14).addScaledVector(nn, 0.025).applyMatrix4(P.pivot.matrixWorld)).toArray(); };
        return { hips: L(d.bones.hips), lf: L(d.bones.Left.foot), rf: L(d.bones.Right.foot), rtoe: L(d.bones.Right.toe), lh: L(d.bones.Left.hand), rh: L(d.bones.Right.hand), gas: pad('gas'), brake: pad('brake'), co: L(car.crew.codriver.bones.hips), speed: bench.veh.speed }; };
      window.drive = (n, dt, o) => { let worst = { hips: 0, co: 0, foot: 0 }; const p0 = window.p0;
        for (let i = 0; i < n; i++) { bench.run(1, dt, o); const p = probe();
          worst.hips = Math.max(worst.hips, Math.hypot(p.hips[0] - p0.hips[0], p.hips[1] - p0.hips[1], p.hips[2] - p0.hips[2]));
          worst.co = Math.max(worst.co, Math.hypot(p.co[0] - p0.co[0], p.co[1] - p0.co[1], p.co[2] - p0.co[2]));
          const pad = (o && o.brake) ? p.brake : p.gas; worst.foot = Math.max(worst.foot, Math.hypot(p.rtoe[0] - pad[0], p.rtoe[1] - pad[1], p.rtoe[2] - pad[2])); }
        return { worst, last: probe() }; };
    });
    await page.evaluate(() => { bench.setView('cockpit'); bench.run(40, 1 / 72); window.p0 = probe(); });
    const p0 = await page.evaluate(() => window.p0);
    check(d3(p0.rtoe, p0.gas) < 0.04, 'rest: right foot on the throttle pad', d3(p0.rtoe, p0.gas).toFixed(3) + ' m');
    // glove hands (src/people/hands.js) on the wrists, sleeves closed round them, fingers round the rim
    const gl = await page.evaluate(() => { const d = bench.car.crew.driver, THREE = bench.car.root.position.constructor; if (!d.gloves) return null; bench.car.root.updateMatrixWorld(true);
      // how far from the wrist the overall reaches that moves with the hand bone: the knitted cuff, not the model's mitten
      const cuff = (d, S, h) => { let m, far = 0, p = new THREE(); d.model.traverse(o => { if (o.isSkinnedMesh) m = o; }); m.skeleton.update(); const g = m.geometry.attributes, hands = new Set(m.skeleton.bones.map((b, i) => b.name.startsWith('mixamorig' + S + 'Hand') ? i : -1));
        for (let i = 0; i < g.position.count; i++) { let w = 0; for (let j = 0; j < 4; j++) if (hands.has(g.skinIndex.getComponent(i, j))) w += g.skinWeight.getComponent(i, j); if (w > 0.9) far = Math.max(far, m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld).distanceTo(h)); } return far; };
      return ['Left', 'Right'].map(S => { const g = d.gloves[S], w = new THREE().setFromMatrixPosition(g.group.matrixWorld), h = d.bones[S].hand.getWorldPosition(new THREE());
        return { off: w.distanceTo(h), curl: g.cur[6].angleTo(g.loc0[6].q) + g.cur[7].angleTo(g.loc0[7].q), reach: cuff(d, S, h) }; }); });
    check(gl && gl.every(g => g.off < 0.02 && g.reach > 0.02 && g.reach < 0.07), 'glove hands on both wrists, knitted cuffs round them, no mitten', JSON.stringify(gl));
    check(gl && gl.every(g => g.curl > 0.8), 'gloves: fingers bent round the rim', gl ? gl.map(g => g.curl.toFixed(2)).join(' / ') + ' rad' : '');
    await shot('fp_rest', { v: 'fp' }); await shot('fp_rest_down', { v: 'fp', pitch: -1.0 });
    // accelerate to 110 km/h at 72 Hz, cruise, brake hard, corner; then the same at 30 fps (frame-time lag scales with dt)
    for (const [hz, label] of [[72, '72 Hz'], [30, '30 fps']]) {
      const acc = await page.evaluate(([dt]) => drive(Math.round(4.5 / dt), dt, { a: 7, throttle: 1 }), [1 / hz]);
      check(acc.last.speed * 3.6 > 100 && acc.worst.hips < 0.01, `${label} accelerating to ${(acc.last.speed * 3.6).toFixed(0)} km/h: hips stay in the seat`, acc.worst.hips.toFixed(4) + ' m');
      check(acc.worst.foot < 0.05, `${label} accelerating: right foot stays on the throttle`, acc.worst.foot.toFixed(3) + ' m');
      check(acc.worst.co < 0.01, `${label} co-driver stays in his seat`, acc.worst.co.toFixed(4) + ' m');
      if (hz === 72) { await page.evaluate(() => bench.setView('cockpit')); await shot('fp_110kmh', { v: 'fp' }); await page.evaluate(() => bench.setView('chase')); await shot('out_110kmh', { v: 'side' }); await shot('out_110kmh_cut', { v: 'side', hide: 'all' }); await page.evaluate(() => bench.setView('cockpit')); }
      const brk = await page.evaluate(([dt]) => drive(Math.round(1.5 / dt), dt, { a: -10, brake: 1 }), [1 / hz]);
      check(brk.worst.hips < 0.01, `${label} braking hard: hips stay`, brk.worst.hips.toFixed(4) + ' m');
      const bf = d3(brk.last.rtoe, brk.last.brake);   // after the 0.16 s move across from the throttle
      check(bf < 0.05, `${label} braking: right foot on the brake pad`, bf.toFixed(3) + ' m');
      const cor = await page.evaluate(([dt]) => drive(Math.round(2 / dt), dt, { yawRate: 0.5 }), [1 / hz]);
      check(cor.worst.hips < 0.01, `${label} cornering at ${(cor.last.speed * 3.6).toFixed(0)} km/h: hips stay`, cor.worst.hips.toFixed(4) + ' m');
      if (hz === 72) await shot('fp_corner', { v: 'fp' });
      await page.evaluate(() => { bench.veh.speed = 0; bench.run(20, 1 / 72); });
    }
    // big lock with the animated hands: they shuffle instead of crossing in front of the eyes
    const lock = await page.evaluate(() => { bench.veh.speed = 8; let maxUp = -1; for (let i = 0; i < 160; i++) { bench.run(1, 1 / 72, { yawRate: 1.6 }); const p = probe(); maxUp = Math.max(maxUp, p.lh[1], p.rh[1]); } const w = bench.car.sw; return { maxUp, top: w.position.y + bench.car.crew.rimR * Math.cos(w.rotation.x), sh: bench.car.crew.shuffle, rz: w.rotation.z }; });
    check(lock.sh.Left.n + lock.sh.Right.n > 0 && lock.maxUp < lock.top + 0.07, 'full lock: hands re-grip the rim (shuffle), a wrist never higher than the hand on the rim top needs', (lock.maxUp - lock.top).toFixed(3) + ' m over it ' + JSON.stringify(lock.sh) + ' wheel ' + lock.rz.toFixed(2) + ' rad');
    await shot('fp_full_lock', { v: 'fp' });
    await page.evaluate(() => { bench.veh.speed = 0; bench.run(60, 1 / 72); });
    // VR: the head leans back 15 cm / forward 15 cm: the spine follows, the hips do not
    for (const z of [-0.15, 0.15, -0.3]) {
      const v = await page.evaluate(([z]) => { bench.setVR(true, [0.03, 0, z]); bench.run(40, 1 / 72); return probe(); }, [z]);
      check(d3(v.hips, p0.hips) < 0.01, `VR head ${z > 0 ? 'forward' : 'back'} ${Math.abs(z * 100)} cm: hips stay`, d3(v.hips, p0.hips).toFixed(4) + ' m');
      if (z === -0.15) { await shot('vr_lean_back_down', { v: 'fp', pitch: -1.0 }); await shot('vr_lean_back_fwd', { v: 'fp', pitch: -0.3 }); }
    }
    // VR free hands on the controllers (car frame palm centres), one open, one closed
    const fh = await page.evaluate(() => { const hs = { right: { p: [0.12, 0.25, -0.05], fingers: [0, -0.3, 1], thumb: [-1, 0.3, 0], curl: 0 }, left: { p: [0.55, 0.3, 0.0], fingers: [0, 0, 1], thumb: [0, 1, 0], curl: 1 } };
      bench.setVR(true, [0, 0, 0], hs); bench.run(40, 1 / 72); const p = probe(); return { p, hs }; });
    // the wrist sits ~9.5 cm behind the palm centre: check the hand bone is within 14 cm of the controller
    check(d3(fh.p.lh, fh.hs.left.p) < 0.14 && d3(fh.p.rh, fh.hs.right.p) < 0.14, 'VR free hands follow the controllers', d3(fh.p.lh, fh.hs.left.p).toFixed(3) + ' / ' + d3(fh.p.rh, fh.hs.right.p).toFixed(3) + ' m');
    await shot('vr_free_hands', { v: 'fp', pitch: -0.7 });
    await page.evaluate(() => { bench.setVR(false); bench.setView('chase'); bench.run(30, 1 / 72); });
    await shot('out_rest', { v: 'side' }); await shot('out_rest_cut', { v: 'side', hide: 'all' }); await shot('out_top_cut', { v: 'free', cam: [0.32, 1.4, -0.2], target: [0.32, 0.35, -0.15], hide: 'all' });
    await shot('out_codriver', { v: 'co', hide: 'all' }); await shot('out_front', { v: 'front' });
    await shot('out_hand_left', { v: 'free', cam: [0.85, 0.55, 0.3], target: [0.55, 0.36, 0.0], hide: 'all' });
  } catch (e) { check(false, 'run: ' + e.message.split('\n')[0]); }
  check(errs.length === 0, 'no page errors', errs.slice(0, 4).join(' | '));
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
