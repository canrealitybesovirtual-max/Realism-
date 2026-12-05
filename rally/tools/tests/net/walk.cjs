// Multiplayer pre-start walk-round (src/net/net.js walk / setSeated, src/main.js mpLobby): every driver walks
// round the car in the lobby and gets in; the host's countdown starts only when all loaded drivers are seated,
// or the seat wait (?mpseat ms) after the host got in runs out, which starts the ones still walking too (main.js
// seats them). Harness pages (tools/tests/net/harness.html ?walk) with a local PeerJS broker, like mp.cjs.
// Usage (from rally/, static server on :8811): node tools/tests/net/walk.cjs
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const netmod = require('net');
const BASE = process.env.BASE || 'http://localhost:8811';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const freePort = () => new Promise(res => { const s = netmod.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
async function waitFor(page, fn, arg, ms = 30000, what = '') {
  const t = Date.now();
  while (Date.now() - t < ms) { try { const v = await page.evaluate(fn, arg); if (v) return v; } catch { /* busy */ } await sleep(200); }
  throw new Error('timeout waiting for ' + what);
}
const S = p => p.evaluate(() => H.st);
(async () => {
  const port = await freePort();
  const broker = spawn('bash', ['-lc', process.env.PEERJS || `npx --yes -p peer@1 peerjs --port ${port} --host 127.0.0.1 --expire_timeout 5000`], { stdio: 'ignore', detached: true });
  for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => { const s = netmod.connect(port, '127.0.0.1', () => { s.end(); res(); }); s.on('error', rej); }); break; } catch { await sleep(500); } }
  const browser = await chromium.launch({ args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const errs = [];
  const open = async (name, prm) => { const p = await (await browser.newContext()).newPage(); p.on('pageerror', e => errs.push(name + ' ' + e.message));
    await p.goto(`${BASE}/tools/tests/net/harness.html?broker=127.0.0.1:${port}&ice=none&km=2&walk&name=${name}&${prm}`); await waitFor(p, () => H.state === 'open', null, 25000, name + ' open'); return p; };
  try {
    // ---- 1: everyone gets in -> the start
    const host = await open('Host', 'role=host&room=4731&mplead=3000&mpseat=60000');
    const a = await open('A', 'role=join&room=4731'), b = await open('B', 'role=join&room=4731');
    await waitFor(host, () => H.st?.roster?.length === 3 && H.st.roster.every(r => r.loaded), null, 30000, 'all loaded');
    let r = await S(host);
    check(r.roster.every(x => x.seated === false) && r.phase === 'lobby', 'lobby: every driver walking round the car (roster: not seated)');
    await host.evaluate(() => H.seat()); await sleep(2500);
    r = await S(host);
    check(r.race.phase === 'lobby' && r.race.run === 0, 'host in the car, two still walking: no start yet');
    await a.evaluate(() => H.seat()); await sleep(1500);
    check((await S(host)).race.run === 0, 'one still walking: no start yet');
    const tSeat = Date.now(); await b.evaluate(() => H.seat());
    await waitFor(host, () => H.st.race.run === 1 && H.st.race.phase !== 'lobby', null, 8000, 'start after the last seat');
    check(Date.now() - tSeat < 4000, `the countdown starts when the last driver is in (${Date.now() - tSeat} ms)`);
    for (const [n, p] of [['A', a], ['B', b]]) { await waitFor(p, () => H.st.phase === 'run', null, 15000, n + ' run'); }
    check(true, 'all three drivers on the stage together (host-authoritative start)');
    for (const p of [host, a, b]) await p.context().close();
    // ---- 2: one never gets in -> the seat wait after the host got in starts the race anyway (he is an entrant)
    const h2 = await open('Host2', 'role=host&room=4732&mplead=3000&mpseat=5000');
    const c = await open('C', 'role=join&room=4732');
    await waitFor(h2, () => H.st?.roster?.length === 2 && H.st.roster.every(r => r.loaded), null, 30000, 'loaded 2');
    const t2 = Date.now(); await h2.evaluate(() => H.seat());
    await waitFor(h2, () => H.st.race.run === 1, null, 12000, 'timeout start');
    const dt2 = Date.now() - t2; check(dt2 > 4000 && dt2 < 8000, `walker never gets in: the start goes after the host's seat wait (${dt2} ms)`);
    const e = await h2.evaluate(() => H.st.race.entrants.length); check(e === 2, 'the walker is an entrant (seated by main.js when the countdown begins)');
    await waitFor(c, () => H.st.phase === 'count' || H.st.phase === 'run', null, 10000, 'walker joins the run');
    check(true, 'the walker joins the countdown');
    // ---- 3: Enter on the host while others walk arms the start; a second Enter starts at once
    const h3 = await open('Host3', 'role=host&room=4733&mplead=3000&mpseat=60000');
    const d = await open('D', 'role=join&room=4733');
    await waitFor(h3, () => H.st?.roster?.length === 2 && H.st.roster.every(r => r.loaded), null, 30000, 'loaded 3');
    await h3.evaluate(() => H.key('Enter')); await sleep(800);
    check((await S(h3)).race.run === 0, 'host Enter with drivers walking: armed, not started');
    await h3.evaluate(() => H.key('Enter'));
    await waitFor(h3, () => H.st.race.run === 1, null, 5000, 'forced start'); check(true, 'second Enter starts now');
  } catch (e) { check(false, 'walk test: ' + e.message); }
  check(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
  await browser.close(); try { process.kill(-broker.pid); } catch { /* gone */ }
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
