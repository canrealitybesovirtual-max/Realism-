// Integration smoke test of src/main.js in multiplayer: the REAL game page (index.html, full
// renderer in SwiftShader: slow, ~1 fps) hosts, a cheap harness page (no renderer) joins and
// drives a 2 km stage. Checks the main.js hooks: lobby phase, start, shared countdown, the
// joiner's finish verified by the real host, the joiner's ghost car in the real scene, the board.
// Heavy: run it alone. Usage (from rally/, static server on :8811): node tools/tests/net/game-smoke.cjs
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const netmod = require('net');
const BASE = process.env.BASE || 'http://localhost:8811';
const sleep = ms => new Promise(r => setTimeout(r, ms));
// the joiner's car; CAR=rallycar: another model than the host's (its first draw holds SwiftShader up for ~10 s)
const CAR = process.env.CAR || 'fabia';
let fails = 0; const check = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const freePort = () => new Promise(res => { const s = netmod.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
async function waitFor(page, fn, arg, ms, what) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await page.evaluate(fn, arg); if (v) return v; } catch { /* busy */ } await sleep(1000); } throw new Error('timeout: ' + what); }
(async () => {
  const port = await freePort();
  const broker = spawn('bash', ['-lc', process.env.PEERJS || `npx --yes -p peer@1 peerjs --port ${port} --host 127.0.0.1`], { stdio: 'ignore', detached: true });
  for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => { const s = netmod.connect(port, '127.0.0.1', () => { s.end(); res(); }); s.on('error', rej); }); break; } catch { await sleep(500); } }
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const t0 = Date.now();
  try {
    const host = await (await browser.newContext({ viewport: { width: 480, height: 270 } })).newPage();
    host.on('pageerror', e => errs.push('host pageerror ' + e.message)); host.on('console', m => { if (m.type() === 'error') errs.push('host ' + m.text().slice(0, 200)); });
    await host.goto(`${BASE}/index.html?auto&mp=host&room=4720&broker=127.0.0.1:${port}&ice=none&mpauto=2&mplead=6000&km=2&quality=quest&name=RealHost`);
    const joiner = await (await browser.newContext()).newPage();
    joiner.on('pageerror', e => errs.push('joiner pageerror ' + e.message));
    await joiner.goto(`${BASE}/tools/tests/net/harness.html?broker=127.0.0.1:${port}&ice=none&km=2&role=join&room=4720&name=Harness&car=${CAR}&paint=%230b4ea2`);
    await waitFor(joiner, () => H.state === 'open', null, 120000, 'joiner open');
    check(true, `harness joined the real game's room in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    const lobby = await waitFor(host, () => { const G = window.__rally?.(); return G?.st?.phase !== 'loading' && G?.st?.phase; }, null, 600000, 'real host loaded');
    check(!!lobby, `real host left loading after ${((Date.now() - t0) / 1000).toFixed(0)} s (phase ${lobby})`);
    const brd = await host.evaluate(() => { const e = document.getElementById('mpBoard'); return e && getComputedStyle(e).display !== 'none' && e.textContent; });
    check(/Room 4720/.test(brd || ''), `real host shows the board: "${(brd || '').slice(0, 90)}"`);
    const go = await waitFor(joiner, () => H.events.find(e => e.k === 'go'), null, 120000, 'GO on joiner');
    const hostPh = await waitFor(host, () => { const p = window.__rally().st.phase; return (p === 'run' || p === 'count') && p; }, null, 60000, 'host count/run');
    check(!!go && !!hostPh, `shared start: harness GO, real host in "${hostPh}"`);
    // the joiner's ghost car in the real scene
    const ghost = await waitFor(host, () => { const G = window.__rally(); let o = null; G.scene.traverse(x => { if (/^ghost-/.test(x.name)) o = x; }); return o && o.visible && { name: o.name, p: o.position.toArray().map(v => +v.toFixed(1)) }; }, null, 120000, 'ghost car');
    check(!!ghost, `joiner's ghost car drawn in the real host's scene (${ghost.name} at ${ghost.p})`);
    const look = await host.evaluate(() => { const c = [...window.__rally().net.ghosts.values()][0].car, m = []; c.exterior.forEach(x => x.traverse(o => { if (o.isMesh) m.push(o.material.color.getHexString()); })); return { id: c.id, m }; });
    check(look.id === CAR && look.m.includes('0b4ea2'), `it is the joiner's own car in its own colour (${look.id}, ${[...new Set(look.m)].join(' ')})`);
    const v = await waitFor(joiner, () => H.st?.verdict, null, 400000, 'verdict');
    check(v.ok, `real host verified the joiner's finish: ${v.ok ? v.time.toFixed(2) + ' s' : v.reason}`);
    const res = await host.evaluate(() => window.__rally().net.results.list.map(e => `${e.name} ${e.st}`).join(', '));
    console.log('  host results:', res, '| host HUD:', await host.evaluate(() => document.getElementById('hud').textContent.slice(-80)));
  } catch (e) { check(false, 'exception: ' + e.message); }
  console.log(errs.length ? 'errors:\n' + errs.slice(0, 12).join('\n') : 'no page errors');
  console.log(`${fails ? fails + ' FAILED' : 'all passed'} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  await browser.close(); try { process.kill(-broker.pid, 'SIGTERM'); } catch { broker.kill('SIGTERM'); }   // the whole group: npx runs the server as a child process.exit(fails ? 1 : 0);
})();
