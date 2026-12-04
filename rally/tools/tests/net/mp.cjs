// Multiplayer end-to-end test: a local PeerJS broker (npm package `peer`, started with npx on a
// free port), headless Chromium pages running tools/tests/net/harness.html (the real src/net
// code with no renderer). Checks: handshake refusals (generator, protocol, stage profile, no
// room), shared start time with a skewed / lagged client, ghost interpolation accuracy, co-driver
// ride + live calls, host finish verification (a teleporting client is refused), late join
// (spectate, then race the next run), disconnects (client leaves mid-run, host leaves).
// Usage (from rally/, with the static server on :8811): node tools/tests/net/mp.cjs
// Env: BASE=http://localhost:8811 PEERJS="<command to run the peerjs server>" KM=2
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const netmod = require('net');
const BASE = process.env.BASE || 'http://localhost:8811', KM = process.env.KM || '2';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const out = []; let fails = 0;
const check = (c, msg) => { const l = `${c ? 'PASS' : 'FAIL'}  ${msg}`; console.log(l); out.push(l); if (!c) fails++; };
const freePort = () => new Promise(res => { const s = netmod.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
async function waitFor(page, fn, arg, ms = 30000, what = '') {
  const t = Date.now();
  while (Date.now() - t < ms) { try { const v = await page.evaluate(fn, arg); if (v) return v; } catch { /* page busy */ } await sleep(250); }
  throw new Error('timeout waiting for ' + (what || fn.toString().slice(0, 80)));
}
const st = p => p.evaluate(() => window.H && { state: H.state, error: H.error, st: H.st, events: H.events.slice(-40), log: H.log.slice(-12) });

(async () => {
  const port = await freePort();
  const cmd = process.env.PEERJS || `npx --yes -p peer@1 peerjs --port ${port} --host 127.0.0.1 --expire_timeout 5000`;
  const broker = spawn('bash', ['-lc', cmd.replace('{port}', port)], { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  broker.stdout.on('data', d => process.env.VERBOSE && process.stdout.write('[broker] ' + d));
  broker.stderr.on('data', d => process.env.VERBOSE && process.stdout.write('[broker!] ' + d));
  for (let i = 0; i < 60; i++) { try { await new Promise((res, rej) => { const s = netmod.connect(port, '127.0.0.1', () => { s.end(); res(); }); s.on('error', rej); }); break; } catch { await sleep(500); } }
  console.log(`broker on 127.0.0.1:${port}`);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required'] });
  const pages = {}, errs = {};
  const open = async (name, params) => {
    const ctx = await browser.newContext(); const p = await ctx.newPage(); pages[name] = p; errs[name] = [];
    p.on('pageerror', e => errs[name].push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs[name].push(m.text().slice(0, 200)); });
    await p.goto(`${BASE}/tools/tests/net/harness.html?broker=127.0.0.1:${port}&ice=none&km=${KM}&name=${name}&${params}`);
    return p;
  };
  const tStart = Date.now();
  try {
    // ---- A. handshake refusals --------------------------------------------------------------
    const h0 = await open('H0', 'role=host&room=4712');
    await waitFor(h0, () => H.state === 'open', null, 20000, 'refusal host open');
    const refusals = [['gen', 'gen=rally-gen-X', /generator/], ['proto', 'proto=2', /network version/i], ['stage', 'salt=1', /builds differently/], ['room', 'room=9999', /No room with code 9999/]];
    for (const [what, prm, re] of refusals) {
      const p = await open('R_' + what, `role=join&${what === 'room' ? '' : 'room=4712&'}${prm}`);
      const r = await waitFor(p, () => H.state === 'refused' && H.error, null, 25000, 'refusal ' + what);
      check(re.test(r), `refused (${what}): "${r}"`);
      await p.context().close(); delete pages['R_' + what];
    }
    await h0.context().close(); delete pages.H0;

    // ---- B. the race ------------------------------------------------------------------------
    const host = await open('Host', 'role=host&room=4711&mpauto=3&mpruns=2&mplead=4000');
    await waitFor(host, () => H.state === 'open', null, 20000, 'host open');
    const joiner = await open('Joiner', 'role=join&room=4711&skew=7000&lag=35&jitter=45&cars=1');   // cars=1: ghosts use the real car model
    const cheat = await open('Cheat', 'role=join&room=4711&jump=400:1500');
    const codrv = await open('Codriver', 'role=codriver&room=4711');
    for (const [n, p] of [['Joiner', joiner], ['Cheat', cheat], ['Codriver', codrv]]) await waitFor(p, () => H.state === 'open', null, 25000, n + ' open');
    // run 1 GO on every racing page
    const goOf = (p, run) => waitFor(p, r => { const g = H.events.filter(e => e.k === 'go'); return g.length >= r && g[r - 1]; }, run, 40000, 'GO');
    const goH = await goOf(host, 1), goJ = await goOf(joiner, 1), goC = await goOf(cheat, 1), goD = await goOf(codrv, 1);
    const g1 = [goH, goJ, goC, goD].map(a => a.real), spread = Math.max(...g1) - Math.min(...g1);
    check(spread < 60, `run 1: all four pages say GO within ${spread.toFixed(1)} ms of each other (joiner clock +7 s skew, 35 ms lag + 45 ms jitter on poses)`);
    // the joiner's 35 ms lag (+0-45 ms jitter on the unordered channel) is on its outgoing leg only:
    // NTP-style sync assumes symmetric legs and is off by half the asymmetry (17.5 ms+) by design,
    // plus event-loop delay on a loaded test machine; real links are far more symmetric. Stage
    // times do not depend on it (start and finish are read on the same client clock).
    const sj = await st(joiner); check(Math.abs(sj.st.off + 7000) < 17.5 + 20, `joiner clock offset ${sj.st.off.toFixed(1)} ms (truth -7000 ms, error ${(sj.st.off + 7000).toFixed(1)} ms), rtt ${sj.st.rtt.toFixed(0)} ms`);
    // late joiner ~20 s into run 1
    await sleep(20000);
    const late = await open('Late', 'role=join&room=4711');
    await waitFor(late, () => H.state === 'open', null, 25000, 'late open');
    const spec = await waitFor(late, () => H.st?.phase === 'spec' && H.st, null, 20000, 'late spectating');
    check(spec.riding && !!spec.rideId, `late joiner spectates run 1 riding ${spec.rideId?.slice(-6)}`);
    await sleep(4000);
    // co-driver calls a note to the host (the driver it rides with)
    await codrv.evaluate(() => H.key('KeyE'));
    const call = await waitFor(host, () => H.st?.lastCall, null, 10000, 'call heard');
    const sent = await codrv.evaluate(() => H.log.filter(t => t.startsWith('called: ')).pop());
    check(sent && sent === 'called: ' + call, `co-driver live call reached the driver: "${call}"`);
    const cdb = await codrv.evaluate(() => H.st.board);
    check(/Co-driver for Host/.test(cdb) && /\d+ m  \S/.test(cdb), `co-driver board shows the live pacenotes ahead: ${(cdb.split('\u0002')[1] || '').slice(0, 60)}`);
    const cars = await joiner.evaluate(() => [...H.net.ghosts.values()].map(g => g.car ? (g.car.root.parent ? 'in scene' : 'detached') + (g.car.root.visible ? ' visible' : ' hidden') + ' ' + g.car.root.children.length + ' parts' : 'no car'));
    check(cars.length >= 2 && cars.filter(c => /in scene visible/.test(c)).length >= 1, `ghost cars built with the real car model (buildCar): ${cars.join(', ')}`);
    const lateRide = await late.evaluate(() => { const t = H.truth.slice(-1)[0]; return t && t[4]; });
    check(lateRide > 300, `spectator rides along the stage (at ${lateRide?.toFixed(0)} m)`);
    // run 1 results
    const res1 = await waitFor(host, () => H.st?.race?.run === 1 && H.st.race.phase === 'over' && H.st.results, null, 150000, 'run 1 over');
    const by = (r, n) => r.list.find(e => e.name === n);
    check(by(res1, 'Host')?.st === 'fin' && by(res1, 'Joiner')?.st === 'fin', `run 1: Host ${by(res1, 'Host')?.time?.toFixed(2)} s and Joiner ${by(res1, 'Joiner')?.time?.toFixed(2)} s accepted`);
    check(by(res1, 'Cheat')?.st === 'rej' && /jumped/.test(by(res1, 'Cheat')?.reason), `run 1: teleporting Cheat refused: ${by(res1, 'Cheat')?.reason}`);
    const vj = (await st(joiner)).st.verdict, vc = (await st(cheat)).st.verdict;
    check(vj?.ok === true && vc?.ok === false, `verdicts reach the clients (joiner ok ${vj?.ok}, cheat ok ${vc?.ok}: ${vc?.reason})`);
    // same distance at the same speed profile: the two honest times should match closely
    check(Math.abs(by(res1, 'Host').time - by(res1, 'Joiner').time) < 0.25, `identical rail drives get identical times: ${(by(res1, 'Host').time - by(res1, 'Joiner').time).toFixed(3)} s apart`);
    const codDone = await waitFor(codrv, () => H.st?.phase === 'done' && H.st, null, 10000, 'codriver done');
    check(!!codDone, 'co-driver page ends the run with its driver');
    // ghost accuracy: joiner's view of the host car vs where the host really was at that time
    // run 1 window only: from the host's GO to its finish
    const win = await host.evaluate(() => { const g = H.events.find(e => e.k === 'go'), d = H.events.find(e => e.k === 'phase' && e.phase === 'done'); return [g.shared, d.shared]; });
    const hostTruth = await host.evaluate(w => H.truth.filter(t => t[0] >= w[0] && t[0] <= w[1]), win);
    const hostId = await host.evaluate(() => H.id);
    const ghostStats = async (p, label) => {
      const g = await p.evaluate(([id, w]) => H.ghosts.filter(x => x[0] === id && x[2] >= w[0] && x[2] <= w[1]), [hostId, win]);
      const T = hostTruth; let j = 0, errs = [], acc = [], prev = null, bad = [];
      for (const [, sh, tr, x, y, z, delay, vx, vz] of g) {
        while (j < T.length - 2 && T[j + 1][0] < tr) j++;
        const a = T[j], b = T[j + 1]; if (!a || !b || tr < a[0] || tr > b[0] || a[4] < 25 || a[4] > 1900) continue;
        const u = (tr - a[0]) / (b[0] - a[0]), e = Math.hypot(a[1] + (b[1] - a[1]) * u - x, a[3] + (b[3] - a[3]) * u - z); errs.push(e);
        if (e > 1 && process.env.DEBUG) bad.push([((tr - T[0][0]) / 1000).toFixed(2), a[4].toFixed(0), e.toFixed(2), (b[0] - a[0]).toFixed(0), ((sh - tr)).toFixed(0)]);
        // acceleration of the drawn ghost: change of its (Hermite) velocity per playback second
        if (prev && tr - prev[0] >= 10) { acc.push(Math.hypot(vx - prev[1], vz - prev[2]) / ((tr - prev[0]) / 1000)); prev = [tr, vx, vz]; } else if (!prev) prev = [tr, vx, vz];
      }
      errs.sort((a, b) => a - b); const pct = q => errs[Math.min(errs.length - 1, Math.floor(errs.length * q))] || 0;
      if (bad.length) console.log(`  ${label}: ${bad.length} frames over 1 m [t s, stage m, err m, truth gap ms, delay ms]:`, JSON.stringify(bad.slice(0, 6)), '...', JSON.stringify(bad.slice(-3)));
      acc.sort((a, b) => a - b); const ap = q => acc[Math.min(acc.length - 1, Math.floor(acc.length * q))] || 0;
      const r = { n: errs.length, med: pct(0.5), p95: pct(0.95), max: errs[errs.length - 1] || 0, a99: ap(0.99), aMax: acc[acc.length - 1] || 0, aMed: ap(0.5), delay: g.length ? g[g.length - 1][6] : 0 };
      console.log(`  ${label}: ${r.n} frames, error median ${(r.med * 100).toFixed(1)} cm, p95 ${(r.p95 * 100).toFixed(1)} cm, max ${(r.max * 100).toFixed(1)} cm, playback delay ${r.delay.toFixed(0)} ms, ghost accel median ${r.aMed.toFixed(1)} / p99 ${r.a99.toFixed(1)} / max ${r.aMax.toFixed(1)} m/s²`);
      return r;
    };
    const gj = await ghostStats(joiner, 'joiner sees host'), gd = await ghostStats(codrv, 'co-driver rides with host');
    check(gj.n > 1000 && gj.p95 < 0.6, `ghost interpolation (Hermite, jittered link): p95 error ${(gj.p95 * 100).toFixed(1)} cm at speed`);
    check(gd.n > 1000 && gd.p95 < 0.6, `co-driver ride follows the driver: p95 error ${(gd.p95 * 100).toFixed(1)} cm`);
    check(gj.a99 < 20, `ghost motion is smooth: acceleration p99 ${gj.a99.toFixed(1)} m/s², max ${gj.aMax.toFixed(1)} m/s² (the rail car itself: up to ~9 m/s² braking, ~9 m/s² cornering)`);
    // ---- run 2: the late joiner races; the cheat page drops out mid-run
    const goL = await waitFor(late, () => H.events.find(e => e.k === 'go'), null, 30000, 'late GO run 2');
    const go2 = await Promise.all([host, joiner, cheat].map(p => waitFor(p, () => { const g = H.events.filter(e => e.k === 'go'); return g.length >= 2 && g[1]; }, null, 20000, 'GO run 2')));
    const s2 = [goL.real, ...go2.map(g => g.real)]; check(Math.max(...s2) - Math.min(...s2) < 60, `run 2: late joiner starts with the others (spread ${(Math.max(...s2) - Math.min(...s2)).toFixed(1)} ms)`);
    await sleep(15000);
    const tClose = Date.now(); await cheat.context().close(); delete pages.Cheat;
    const left = await waitFor(host, () => { const e = H.st?.results?.list?.find(x => x.name === 'Cheat'); return e && e.st === 'dnf' && e; }, null, 20000, 'cheat DNF');
    check(/left|timed out/.test(left.reason), `client closing its page mid-run: DNF (${left.reason}) after ${((Date.now() - tClose) / 1000).toFixed(1)} s`);
    const res2 = await waitFor(host, () => H.st?.race?.run === 2 && H.st.race.phase === 'over' && H.st.results, null, 150000, 'run 2 over');
    check(['Host', 'Joiner', 'Late'].every(n => by(res2, n)?.st === 'fin'), `run 2 results: ${res2.list.map(e => `${e.name} ${e.st}${e.time ? ' ' + e.time.toFixed(2) : ''}`).join(', ')}`);
    const lateEv = await late.evaluate(() => H.events.filter(e => e.k === 'phase').map(e => e.phase).join(' > '));
    check(/spec > lobby > count > run > done/.test(lateEv), `late joiner phases: ${lateEv}`);
    const brd = await waitFor(joiner, () => /ok/.test(H.st.board) && /Late/.test(H.st.board) && H.st.board, null, 6000, 'board').catch(() => joiner.evaluate(() => H.st.board));
    check(/Host/.test(brd) && /Late/.test(brd) && /ok/.test(brd), 'results board lists the drivers and verified times' + (/ok/.test(brd) ? '' : ': ' + brd.replace(/[\u0001\u0002]/g, ' | ')));
    const vrHook = await host.evaluate(() => { const m = H.net.board.mesh; return m && m.parent && m.parent.type + ':' + m.name; });
    check(vrHook === 'Group:mpBoard', `VR board panel hangs in the camera rig (${vrHook})`);
    if (process.env.DUMP) require('fs').writeFileSync(process.env.DUMP, JSON.stringify({ host: await host.evaluate(() => ({ id: H.id, truth: H.truth, events: H.events })), joiner: await joiner.evaluate(() => ({ ghosts: H.ghosts, events: H.events })), late: await late.evaluate(() => ({ ghosts: H.ghosts, events: H.events })) }));
    // ---- host leaves
    const tH = Date.now(); await host.context().close(); delete pages.Host;
    const lost = await waitFor(joiner, () => H.st?.hostLost && H.log.find(t => /Disconnected/.test(t)), null, 20000, 'host lost');
    check(!!lost, `host closing its page: clients notice in ${((Date.now() - tH) / 1000).toFixed(1)} s ("${lost}")`);
  } catch (e) {
    check(false, 'exception: ' + e.message);
    for (const [n, p] of Object.entries(pages)) { try { console.log(n, JSON.stringify(await st(p)).slice(0, 1500)); } catch { /* closed */ } }
  }
  for (const [n, e] of Object.entries(errs)) if (e.length) console.log(`console errors on ${n}:`, e.slice(0, 6));
  console.log(`${fails ? fails + ' FAILED' : 'all passed'} in ${((Date.now() - tStart) / 1000).toFixed(0)} s`);
  await browser.close(); try { process.kill(-broker.pid, 'SIGTERM'); } catch { broker.kill('SIGTERM'); }   // the whole group: npx runs the server as a child
  process.exit(fails ? 1 : 0);
})();
