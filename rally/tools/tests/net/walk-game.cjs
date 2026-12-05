// The multiplayer walk-round in the REAL game page (src/main.js mpLobby): the host (?prestage forces the walk under
// ?auto) stands outside the car in the lobby, the start waits until it gets in (entry animation, skipped), then the
// host's countdown starts and the run goes. SwiftShader, slow: run it alone.
// Usage (from rally/, static server on :8811): node tools/tests/net/walk-game.cjs
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const netmod = require('net');
const BASE = process.env.BASE || 'http://localhost:8811';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (c, m, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m} ${x}`); if (!c) fails++; };
const freePort = () => new Promise(res => { const s = netmod.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
async function waitFor(page, fn, ms, what) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await page.evaluate(fn); if (v) return v; } catch { /* busy */ } await sleep(1000); } throw new Error('timeout: ' + what); }
(async () => {
  const port = await freePort();
  const broker = spawn('bash', ['-lc', process.env.PEERJS || `npx --yes -p peer@1 peerjs --port ${port} --host 127.0.0.1`], { stdio: 'ignore', detached: true });
  for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => { const s = netmod.connect(port, '127.0.0.1', () => { s.end(); res(); }); s.on('error', rej); }); break; } catch { await sleep(500); } }
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  try {
    const host = await (await browser.newContext({ viewport: { width: 480, height: 270 } })).newPage();
    host.on('pageerror', e => errs.push(e.message)); host.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
    await host.goto(`${BASE}/index.html?auto&prestage&mp=host&room=4741&broker=127.0.0.1:${port}&ice=none&mplead=4000&km=2&quality=quest&name=WalkHost`);
    await waitFor(host, () => { const G = window.__rally?.(); return G?.st?.phase === 'lobby' && G.prestage.active; }, 900000, 'lobby walk');
    let r = await host.evaluate(() => { const G = __rally(); return { seated: G.net.seated, drv: G.car.crew.driver.root.visible, walk: G.net.walk, run: G.net.race.run }; });
    check(r.walk && !r.seated && !r.drv && r.run === 0, 'lobby: the host walks round the car (driver seat empty, not seated, no start)', JSON.stringify(r));
    await sleep(4000);
    check(await host.evaluate(() => __rally().net.race.run === 0), 'no start while the host is outside');
    await host.evaluate(() => { const G = __rally(); G.prestage.getIn(); });
    await waitFor(host, () => __rally().entry.active, 60000, 'entry');
    check(true, 'get in: the entry animation runs in the lobby', JSON.stringify(await host.evaluate(() => __rally().st.phase)));
    await host.evaluate(() => __rally().entry.skip());
    await waitFor(host, () => __rally().net.seated, 120000, 'seated');
    await waitFor(host, () => __rally().net.race.run === 1, 60000, 'start');
    check(true, 'in the car (only driver): the host-authoritative start goes');
    await waitFor(host, () => __rally().st.phase === 'run', 120000, 'run');
    r = await host.evaluate(() => { const G = __rally(); return { drv: G.car.crew.driver.root.visible, pre: G.prestage.active, ent: G.entry.active }; });
    check(r.drv && !r.pre && !r.ent, 'run: driver in the seat, walk-round and entry over', JSON.stringify(r));
  } catch (e) { check(false, e.message); }
  check(!errs.length, 'no page errors', errs.slice(0, 3).join(' | '));
  await browser.close(); try { process.kill(-broker.pid); } catch { /* gone */ }
  process.exit(fails ? 1 : 0);
})();
