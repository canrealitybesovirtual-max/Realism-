// Multiplayer. Peer to peer through PeerJS: the broker only introduces the peers, then the
// host and every client talk directly (star: the host relays poses between clients).
// What travels: the stage code (every client rebuilds the identical stage from it, D-5; a
// coarse road profile is compared so a generator mismatch is refused instead of racing on two
// different roads), the race state (the host decides: run number, start time on the shared
// clock, entrants, verified finish times, results) and car poses at 20 Hz.
//
// Shared clock: the host's clock. Clients estimate their offset to it from ping / pong round
// trips (src/net/clock.js), so a start time sent by the host means the same instant on every
// screen and every car leaves the line together. Stage time = shared clock - start + penalties.
// Finishes are claimed by the client (interpolated crossing time) and accepted by the host only
// if the pose track it received makes them plausible (src/net/verify.js).
// Late joiners spectate (ride along with a car on the stage) until the next start. Co-drivers
// ride in a driver's car the whole time, get the pacenotes live and can call them to the driver.
// Ghosts: other cars, played back with Hermite interpolation (src/net/interp.js), no contact.
//
// URL options: ?broker=host:port[/path] (own PeerJS server, e.g. `npx peerjs --port 9000`),
// &brokerkey=, &brokersecure=0|1, &ice=none (LAN / test: no STUN), &name=, &room= (host: ask for
// that code). Test hooks (tools/tests/net): ?mpauto=N (host starts when N drivers are loaded),
// &mpruns=K, &mplead=ms. Bump NET_PROTO when a message changes.
import * as THREE from 'three';
import { worldCode, parseWorldCode, GEN_VERSION } from '../gen/world.js';
import { buildRoad } from '../gen/road.js';
import { finishS } from '../stage/finish.js';
import { buildCar } from '../car/carModel.js';
import { ClockSync } from './clock.js';
import { PoseBuffer } from './interp.js';
import { checkFinish, RESET_PEN } from './verify.js';
import { Board } from './board.js';

export const NET_PROTO = 4;
export const START_S = 20;           // stage metres of the start line (Vehicle constructor default)
const PREFIX = 'rallyvr-';
const POSE_MS = 50, PING_MS = 1000, ROSTER_MS = 2000, TIMEOUT_MS = 8000, LOAD_TIMEOUT_MS = 30000, MAX_PEERS = 8;
const HOST_TIMEOUT_MS = 15000;   // longer: everyone hangs on the host, whose page may stand still a while (headset put down, a slow machine); one that leaves says so
const LEAD_MS = 5000;                // start announced this far ahead (covers latency + countdown)
const LATE_MS = 3000;                // a driver this late for the start spectates instead
const ARM_MS = 15000;                // the host waits this long for drivers still loading
const SEAT_MS = 45000;               // pre-start walk-round: once the host is in the car, the start waits this long at most for the others
const q0 = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();

function loadPeer() {
  if (typeof window !== 'undefined' && window.Peer) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = new URL('../../vendor/peerjs/peerjs.min.js', import.meta.url).href; s.onload = res; s.onerror = () => rej(new Error('Could not load the PeerJS library')); document.head.appendChild(s); });
}
// ?broker=host:port[/path] or a full ws(s):// / http(s):// URL
export function brokerOptions(q = q0) {
  const o = { debug: 1 }, b = q.get('broker');
  if (b) {
    const m = /^(?:(wss?|https?):\/\/)?([^:/]+)(?::(\d+))?(\/.*)?$/.exec(b.trim());
    if (m) {
      const local = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(m[2]);
      o.host = m[2]; o.secure = m[1] ? /s$/.test(m[1]) : !local; o.port = m[3] ? +m[3] : (o.secure ? 443 : 80); o.path = m[4] || '/';
    }
  }
  if (q.has('brokerkey')) o.key = q.get('brokerkey');
  if (q.has('brokersecure')) o.secure = q.get('brokersecure') !== '0';
  if (q.get('ice') === 'none') o.config = { iceServers: [] };
  return o;
}
function makePeer(id, opts) {
  return new Promise((res, rej) => {
    const p = id ? new window.Peer(id, opts) : new window.Peer(opts);
    const to = setTimeout(() => { p.destroy(); rej(Object.assign(new Error('Could not reach the matchmaking server (PeerJS broker). Check the network, or run your own and add ?broker=host:port'), { type: 'timeout' })); }, 12000);
    p.once('open', () => { clearTimeout(to); res(p); });
    p.once('error', e => { clearTimeout(to); p.destroy(); rej(e); });
  });
}
const brokerErr = e => /network|server-error|socket-error|socket-closed|timeout/.test(e?.type || '') ? new Error('Could not reach the matchmaking server (PeerJS broker). Check the network, or run your own and add ?broker=host:port') : e?.type === 'browser-incompatible' ? new Error('This browser has no WebRTC data channels: multiplayer is not available') : e;
// Coarse road profile every 200 m (x, z, y at 0.1 m). Compared with a 1 m tolerance, so float
// noise between JS engines never refuses a match, while a different generator always does.
export function stageProfile(road) {
  const pts = []; for (let s = 0; s < road.L; s += 200) { const n = Math.round(s / (road.L / (road.N - 1))); pts.push([road.x[n], road.z[n], road.y[n]].map(v => Math.round(v * 10) / 10)); }
  return { N: road.N, L: road.L, pts };
}
export function sameStage(a, b) {
  if (!a || !b || a.N !== b.N || Math.abs(a.L - b.L) > 0.5 || a.pts.length !== b.pts.length) return false;
  for (let i = 0; i < a.pts.length; i++) for (let k = 0; k < 3; k++) if (Math.abs(a.pts[i][k] - b.pts[i][k]) > 1) return false;
  return true;
}
// What a player's car looks like ({ id, paint, finish, rim, livery }), as another page may send it: only known kinds of values pass
export function carCard(c) {
  if (!c || typeof c !== 'object') return null;
  const o = { livery: c.livery !== false }, take = (k, re) => { if (typeof c[k] === 'string' && re.test(c[k]) && !(c[k] in {})) o[k] = c[k]; };
  take('id', /^[a-z0-9]{1,16}$/i); take('finish', /^[a-z]{1,16}$/); take('paint', /^#[0-9a-f]{6}$/i); take('rim', /^#[0-9a-f]{6}$/i);
  return o;
}
export const fmtTime = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const readName = () => (q0.get('name') || (typeof document !== 'undefined' && document.getElementById('pname')?.value) || (typeof localStorage !== 'undefined' && localStorage.getItem('rally.name')) || '').trim().slice(0, 16);

export class Net {
  // opts: { car: this player's car card, dress(car, card): paints a built car and gets it ready to be drawn (main.js) }; tests: { name, gen, proto, skewMs, lagMs, jitterMs, profileSalt }
  constructor(opts = {}) {
    this.opts = opts; this.gen = opts.gen || GEN_VERSION; this.proto = opts.proto || NET_PROTO;
    this.conns = new Map();          // peer id -> record (host: every client; client: the host)
    this.ghosts = new Map();         // peer id -> { buf, car, proxy, tag, name }
    this.clock = new ClockSync();
    this.race = { run: 0, phase: 'lobby', at: 0, entrants: [], finish: 0 };
    this.results = { run: 0, list: [] };
    this.roster = []; this.myRun = 0; this.spec = false; this.rideId = null; this.loaded = false;
    this.selfTrack = []; this.poseT = 0; this.pingT = 0; this.rosterT = 0; this.boardT = 0;
    this.rx = 0; this.tx = 0; this.relayed = 0; this.verdict = null; this.hostLost = false; this.callI = -1;
    this.auto = +(q0.get('mpauto') || 0); this.autoRuns = +(q0.get('mpruns') || 0); this.lead = +(q0.get('mplead') || LEAD_MS);
    this.board = new Board(); this.log = [];
    // pre-start walk-round (main.js sets walk; src/ui/prestage.js): a driver walking round the car is not seated; the
    // host starts the first run once every loaded driver is in the car (or SEAT_MS after the host got in)
    this.walk = false; this.seated = true; this.seatMs = +(q0.get('mpseat') || SEAT_MS);   // ?mpseat=ms (tests)
  }
  // main.js: the local driver got in (true) or is walking round the car (false)
  setSeated(v) {
    v = !!v; if (v === this.seated) return; this.seated = v;
    if (this.isHost) this.pushRoster(true); else this.sendHost({ t: 'seat', v });
  }
  everyoneSeated() { return this.drivers().every(d => d.loaded && d.seated !== false); }
  // ---- clocks
  local() { return performance.timeOrigin + performance.now() + (this.opts.skewMs || 0); }
  now() { return this.local() + (this.isHost ? 0 : this.clock.offset); }
  get riding() { return this.role === 'codriver' || this.spec; }
  say(text, ms = 3000) { this.log.push(text); if (this.log.length > 30) this.log.shift(); this.ctx?.note?.(text, ms); }

  // ---- connect ------------------------------------------------------------------------------
  async open(mode, code, world, status = () => {}) {
    await loadPeer(); this.role = mode; this.isHost = mode === 'host'; this.status_ = status;
    this.name = this.opts.name || readName() || (mode === 'host' ? 'Host' : 'Driver') + ' ' + (1 + (Math.random() * 89 | 0));
    try { localStorage.setItem('rally.name', this.name); } catch { /* private mode */ }
    const po = this.po = brokerOptions();
    if (this.isHost) {
      // canonical world: exactly what the stage code rebuilds on the clients (a numeric seed and
      // its text hash differently, so the host never races on a world its code cannot reproduce)
      world = parseWorldCode(worldCode(world));
      this.world = world; this.road = buildRoad(world); this.profile = stageProfile(this.road); this.finishS = finishS(this.road);
      let want = /^\d{4,6}$/.test(String(code || '')) ? String(code) : null;
      for (let tries = 0; ; tries++) {
        this.code = want || String(1000 + (Math.random() * 9000 | 0));
        try { this.peer = await makePeer(PREFIX + this.code, po); break; }
        catch (e) { if (e?.type === 'unavailable-id' && tries < 6) { want = null; continue; } throw brokerErr(e); }
      }
      this.id = this.hostId = this.peer.id;
      this.peer.on('connection', c => this.incoming(c));
      this.peer.on('disconnected', () => setTimeout(() => { if (!this.peer.destroyed) this.peer.reconnect(); }, 1500));
      this.peer.on('error', e => { if (e?.type !== 'peer-unavailable') console.warn('net', e?.type, e); });
      this.startTimers();
      status(`Hosting. Room code ${this.code}`);
      return world;
    }
    this.code = String(code || '').trim();
    if (!/^\d{4,6}$/.test(this.code)) throw new Error('Enter the room code of the host (4 digits)');
    try { this.peer = await makePeer(undefined, po); } catch (e) { throw brokerErr(e); }
    this.id = this.peer.id;
    this.peer.on('disconnected', () => setTimeout(() => { if (!this.peer.destroyed) this.peer.reconnect(); }, 1500));
    await this.dial(status, true);
    this.startTimers();
    return this.world;
  }
  // Client: connect to the host, handshake (protocol, generator, stage code, road profile).
  dial(status = () => {}, first = false) {
    status(`Joining room ${this.code}…`);
    return new Promise((res, rej) => {
      const c = this.peer.connect(PREFIX + this.code, { reliable: true, metadata: { proto: this.proto, gen: this.gen, role: this.role, name: this.name, car: carCard(this.opts.car) } });
      let done = false;
      const fail = e => { if (done) return; done = true; clearTimeout(to); this.peer.off('error', onErr); try { c.close(); } catch { /* closed */ } rej(e); };
      const onErr = e => { if (e?.type === 'peer-unavailable') fail(new Error(`No room with code ${this.code} (check the code, or the host has left)`)); else if (/network|server|socket/.test(e?.type || '')) fail(brokerErr(e)); };
      const to = setTimeout(() => fail(new Error(`Room ${this.code} did not answer`)), 15000);
      this.peer.on('error', onErr);
      c.on('error', e => fail(e instanceof Error ? e : new Error(String(e))));
      c.on('data', d => {
        if (!done) {
          if (d?.t === 'refuse') return fail(new Error(d.reason));
          if (d?.t !== 'welcome') return;
          try { this.welcome(c, d, first); } catch (e) { try { c.send({ t: 'bye', reason: e.message }); } catch { /* closed */ } setTimeout(() => fail(e), 200); return; }
          done = true; clearTimeout(to); this.peer.off('error', onErr); res();
        } else this.onData(this.hostId, d);
      });
      c.on('close', () => { if (!done) fail(new Error(`Room ${this.code} closed the connection`)); else if (this.conns.get(this.hostId)?.rel === c) this.hostGone('the host left'); });
    });
  }
  welcome(c, w, first) {
    if (w.proto !== this.proto) throw new Error(`The host runs network version ${w.proto}, this page ${this.proto}: both reload the page`);
    if (w.gen !== this.gen) throw new Error(`The host's stage generator is ${w.gen}, this page has ${this.gen}: both reload the page`);
    const world = parseWorldCode(w.code);
    if (worldCode(world) !== w.code) throw new Error(`The host's stage code ${w.code} does not read the same on this page: both reload the page`);
    if (first) {
      this.world = world; this.road = buildRoad(world); this.finishS = finishS(this.road);
      const prof = stageProfile(this.road); if (this.opts.profileSalt) prof.pts[1][0] += 50;
      if (!sameStage(prof, w.prof)) throw new Error(`Stage ${w.code} builds differently on this page than on the host's (same generator name, different code): both reload the page`);
    } else if (worldCode(this.world) !== w.code) throw new Error('The host now runs a different stage');
    this.hostId = w.host; this.id = w.you || this.id;
    const rec = { id: w.host, rel: c, fast: null, name: w.hostName, lastRx: this.local(), role: 'host' };
    this.conns.clear(); this.conns.set(w.host, rec); this.hostLost = false;
    if ((w.race?.run | 0) < this.myRun) this.myRun = 0;        // the host restarted its session
    this.applyRace(w.race); this.results = w.results || this.results; this.roster = w.roster || [];
    if (this.rideId == null) this.rideId = w.host;
    if (this.role === 'codriver') this.sendHost({ t: 'ride', id: this.rideId });
    // second, unordered channel for poses (no head-of-line blocking behind a lost packet)
    const f = this.peer.connect(PREFIX + this.code, { reliable: false, metadata: { ch: 'fast' } });
    f.on('open', () => { rec.fast = f; }); f.on('data', d => this.onData(this.hostId, d)); f.on('close', () => { if (rec.fast === f) rec.fast = null; });
    // clock: a quick burst so the offset is known before the first start
    for (let i = 0; i < 8; i++) setTimeout(() => this.sendHost({ t: 'ping', a: this.local() }, true), 60 + i * 110);
    if (this.loaded) this.sendHost({ t: 'ready', name: this.name, seat: this.seated });
    if (!first) this.say('Back in the room');
  }
  // Pings, liveness and the goodbye run on timers, not in the frame loop: while a page is still
  // loading the stage (seconds of asset work, no frames) it must keep answering.
  startTimers() {
    this.timer = setInterval(() => this.keepAlive(), PING_MS / 2);
    this.onHide = () => { try { this.broadcast({ t: 'bye', reason: 'left' }); } catch { /* closing */ } };
    if (typeof addEventListener !== 'undefined') addEventListener('pagehide', this.onHide);
  }
  keepAlive() {
    if (!this.peer || this.peer.destroyed) return;
    const L = this.local(), stood = L - (this.keepL ?? L) - PING_MS / 2; this.keepL = L;
    if (stood > 500) for (const r of this.conns.values()) r.lastRx = Math.min(L, r.lastRx + stood);   // this page stood still (building a car, a hidden tab): that silence is not theirs
    if (this.isHost) {
      for (const [id, r] of this.conns) if (L - r.lastRx > (r.loaded ? TIMEOUT_MS : LOAD_TIMEOUT_MS)) this.lost(id, 'timed out');
      return;
    }
    if (this.hostLost) return;
    if (L - (this.pingAt || 0) >= PING_MS) { this.pingAt = L; this.sendHost({ t: 'ping', a: L, rtt: this.clock.rtt, ph: this.spec ? 'spec' : this.st?.phase || 'loading', seat: this.seated }, true); }
    const h = this.conns.get(this.hostId); if (h && L - h.lastRx > HOST_TIMEOUT_MS) { this.conns.delete(this.hostId); this.hostGone('the host stopped answering'); }
  }
  hostGone(why) {
    if (this.hostLost) return; this.hostLost = true;
    for (const id of [...this.ghosts.keys()]) this.dropGhost(id);
    this.say(`Disconnected: ${why}. Trying to reconnect…`, 5000);
    let tries = 0;
    const again = () => {
      if (!this.hostLost || this.peer.destroyed) return;
      if (++tries > 6) {
        this.say('The host is gone: you are driving solo now', 6000);
        // waiting on the line or spectating: give this client its own start (times unverified)
        const ph = this.st?.phase; this.spec = false; this.gaveUp = true;
        if ((ph === 'lobby' || ph === 'spec') && this.role !== 'codriver') this.soloRun();
        return;
      }
      this.dial(() => {}, false).catch(() => setTimeout(again, 3000));
    };
    setTimeout(again, 1500);
  }
  // No host any more: this client gives itself a start (times unverified).
  soloRun() {
    if (!this.st || this.st.phase === 'loading') return;
    if (this.st.phase === 'spec' && this.veh) { this.veh.resetTo(START_S, 0); this.veh.s = START_S; }
    this.st.phase = 'lobby'; this.race = { run: this.myRun + 1, phase: 'count', at: this.now() + 4000, entrants: [this.id], finish: this.finishS };
  }
  // Host: a client knocks.
  incoming(c) {
    const md = c.metadata || {};
    if (md.ch === 'fast') {
      const rec = this.conns.get(c.peer); if (!rec) { c.on('open', () => c.close()); return; }
      c.on('open', () => { rec.fast = c; }); c.on('data', d => this.onData(c.peer, d)); c.on('close', () => { if (rec.fast === c) rec.fast = null; });
      return;
    }
    c.on('open', () => {
      let reason = null;
      if (md.proto !== this.proto) reason = `Network version differs (host ${this.proto}, yours ${md.proto ?? 'older'}): both reload the page`;
      else if (md.gen !== this.gen) reason = `Stage generator differs (host ${this.gen}, yours ${md.gen}): both reload the page`;
      else if (!this.conns.has(c.peer) && this.conns.size >= MAX_PEERS - 1) reason = `The room is full (${MAX_PEERS} players)`;
      if (reason) { this.tx++; c.send({ t: 'refuse', reason }); setTimeout(() => c.close(), 600); this.say(`${md.name || 'A player'} could not join: ${reason}`, 5000); return; }
      const old = this.conns.get(c.peer);
      const rec = old || { id: c.peer, track: [], loaded: false, ping: 0, ph: 'loading' };
      Object.assign(rec, { rel: c, fast: old?.fast || null, name: String(md.name || 'Driver').slice(0, 16), role: md.role === 'codriver' ? 'codriver' : 'driver', car: carCard(md.car), lastRx: this.local() });
      this.conns.set(c.peer, rec);
      this.tx++; c.send({ t: 'welcome', proto: this.proto, gen: this.gen, code: worldCode(this.world), prof: this.profile, you: c.peer, host: this.id, hostName: this.name, race: this.race, results: this.results, roster: this.rosterList() });
      if (!old) this.say(`${rec.name} joined${rec.role === 'codriver' ? ' as co-driver' : ''}`);
      this.pushRoster(true);
    });
    c.on('data', d => this.onData(c.peer, d));
    c.on('close', () => { const r = this.conns.get(c.peer); if (r && r.rel === c) this.lost(c.peer, 'left'); });
    c.on('error', e => console.warn('net conn', e));
  }
  lost(id, why) {
    const rec = this.conns.get(id); if (!rec) return;
    this.conns.delete(id); this.dropGhost(id);
    try { rec.rel?.close(); rec.fast?.close(); } catch { /* closed */ }
    if (!this.isHost) return;
    for (const e of this.results.list) if (e.id === id && e.st === 'racing') { e.st = 'dnf'; e.reason = why; }
    this.broadcast({ t: 'left', id, why }); this.broadcast({ t: 'results', ...this.results });
    this.pushRoster(true); this.say(`${rec.name} ${why}`);
  }
  // ---- send ---------------------------------------------------------------------------------
  rawSend(conn, m, jitter) {
    if (!conn?.open) return false; this.tx++;
    const lag = this.opts.lagMs || 0, jit = jitter ? (this.opts.jitterMs || 0) : 0;
    if (lag || jit) { setTimeout(() => { if (conn.open) conn.send(m); }, lag + Math.random() * jit); } else conn.send(m);
    return true;
  }
  sendTo(rec, m, fast = false) { return fast && rec.fast?.open ? this.rawSend(rec.fast, m, true) : this.rawSend(rec.rel, m, false); }
  sendHost(m, fast = false) { const r = this.conns.get(this.hostId); return r ? this.sendTo(r, m, fast) : false; }
  broadcast(m, fast = false, except = null) { for (const [id, r] of this.conns) if (id !== except) this.sendTo(r, m, fast); }

  // ---- receive ------------------------------------------------------------------------------
  onData(from, d) {
    if (!d || typeof d.t !== 'string') return;
    this.rx++; const rec = this.conns.get(from); if (rec) rec.lastRx = this.local();
    const now = this.now();
    switch (d.t) {
      case 'pose': {
        const id = this.isHost ? from : d.id; if (!id || id === this.id || !Array.isArray(d.p)) return;
        this.ghost(id).buf.push(d, now);
        if (this.isHost && rec) {
          if (rec.role !== 'driver') return;
          const R = this.race;
          if (d.run === R.run && R.entrants.includes(from)) { rec.track.push({ t: d.ct, s: d.s, rs: d.rs, la: now - d.ct }); if (rec.track.length > 60000) rec.track.splice(0, 20000); }
          d.id = from; this.relayed++; this.broadcast(d, true, from);
        }
        return;
      }
      case 'ping': if (this.isHost && rec) { rec.ping = d.rtt || rec.ping; rec.ph = d.ph || rec.ph; if (typeof d.seat === 'boolean') rec.seated = d.seat; this.sendTo(rec, { t: 'pong', a: d.a, h: now }, true); } return;
      case 'pong': if (!this.isHost) this.clock.add(d.a, d.h, this.local()); return;
      case 'ready': if (this.isHost && rec) { rec.loaded = true; rec.ph = 'lobby'; if (typeof d.seat === 'boolean') rec.seated = d.seat; this.pushRoster(true); } return;
      case 'seat': if (this.isHost && rec) { rec.seated = !!d.v; this.pushRoster(true); } return;
      case 'finish': if (this.isHost && rec) { const tr = rec.track; setTimeout(() => this.judge(from, tr, d, now), 600); } return;
      case 'ride': if (this.isHost && rec) { rec.rides = d.id; this.pushRoster(true); if (d.id === this.id) this.say(`${rec.name} is your co-driver`); else { const t = this.conns.get(d.id); if (t) this.sendTo(t, { t: 'note', text: `${rec.name} is your co-driver` }); } } return;
      case 'call': {
        if (this.isHost && d.to !== this.id) { const t = this.conns.get(d.to); if (t) this.sendTo(t, { t: 'call', to: d.to, text: d.text, from: rec?.name }); return; }
        this.heardCall(String(d.text || '').slice(0, 80), d.from || rec?.name); return;
      }
      case 'bye':
        if (this.isHost && rec) { if (d.reason === 'left') this.lost(from, 'left'); else this.say(`${rec.name} left: ${d.reason || ''}`, 5000); }
        else if (!this.isHost && from === this.hostId && d.reason === 'left') { this.conns.delete(this.hostId); this.hostGone('the host left'); }
        return;
      // client side
      case 'race': if (!this.isHost) this.applyRace(d); return;
      case 'results': if (!this.isHost) this.results = { run: d.run, list: d.list || [] }; return;
      case 'roster': if (!this.isHost) { this.roster = d.list || []; } return;
      case 'verdict': if (!this.isHost) this.gotVerdict(d); return;
      case 'left': if (!this.isHost) { this.dropGhost(d.id); if (this.rideId === d.id) this.nextTarget(); } return;
      case 'note': this.say(String(d.text || '').slice(0, 120), 4000); return;
    }
  }
  applyRace(r) { if (!r) return; this.race = { run: r.run | 0, phase: r.phase, at: +r.at || 0, entrants: r.entrants || [], finish: +r.finish || 0 }; }

  // the run's results for the results panels (src/ui/results.js, src/xr/vrresults.js): finishers by time, then the rest
  resultRows() {
    const order = { fin: 0, racing: 1, rej: 2, dnf: 3 }, list = this.results.list.slice().sort((a, b) => (order[a.st] - order[b.st]) || (a.time - b.time));
    const best = list[0]?.st === 'fin' ? list[0].time : 0; let pos = 0;
    return list.map(e => ({ me: e.id === this.id, name: String(e.name), pos: e.st === 'fin' ? ++pos : 0,
      text: e.st === 'fin' ? fmtTime(e.time) + (pos > 1 ? `  +${(e.time - best).toFixed(2)}` : '') : e.st === 'racing' ? 'on the stage' : e.st === 'rej' ? 'refused' : 'DNF' }));
  }
  // ---- host: roster, start, finish checks ---------------------------------------------------
  rosterList() {
    const me = { id: this.id, name: this.name, role: 'driver', host: true, loaded: this.loaded, ping: 0, ph: this.st?.phase || 'loading', seated: this.seated, car: carCard(this.opts.car) };
    return [me, ...[...this.conns.values()].map(r => ({ id: r.id, name: r.name, role: r.role, loaded: r.loaded, ping: Math.round(r.ping || 0), ph: r.ph, rides: r.rides, seated: r.seated !== false, car: r.car }))];
  }
  pushRoster(force) { if (!this.isHost) return; const list = this.rosterList(), key = JSON.stringify(list); if (!force && key === this.rosterKey) return; this.rosterKey = key; this.roster = list; this.broadcast({ t: 'roster', list }); }
  drivers() { return this.rosterList().filter(r => r.role === 'driver'); }
  requestStart() {
    const now = this.now(), R = this.race;
    const racing = (R.phase === 'count' || R.phase === 'run') ? this.results.list.filter(e => e.st === 'racing') : [];
    if (racing.length && !(this.confirmT > now)) { this.confirmT = now + 3000; this.say(`${racing.length} still on the stage: press again to restart now (they get a DNF)`, 3000); return; }
    this.confirmT = 0;
    const loading = this.drivers().filter(d => !d.loaded).length, walking = this.drivers().filter(d => d.loaded && d.seated === false).length;
    if (loading && !this.armUntil) { this.armUntil = now + ARM_MS; this.say(`Starting when everyone has loaded (${loading} still loading). Press again to start now.`, 4000); return; }
    if (walking && !this.armUntil) { this.armUntil = now + this.seatMs; this.say(`Starting when everyone is in their car (${walking} walking round). Press again to start now.`, 4000); return; }
    this.doStart();
  }
  doStart() {
    const now = this.now(), R = this.race; this.armUntil = 0;
    for (const e of this.results.list) if (e.st === 'racing') { e.st = 'dnf'; e.reason = 'restarted'; }
    const entrants = this.drivers().filter(d => d.loaded);
    if (!entrants.length) { this.say('Nobody is ready to start yet'); return; }
    this.race = { run: R.run + 1, phase: 'count', at: now + this.lead, entrants: entrants.map(d => d.id), finish: this.finishS };
    this.results = { run: this.race.run, list: entrants.map(d => ({ id: d.id, name: d.name, st: 'racing', time: 0 })) };
    for (const r of this.conns.values()) r.track = [];
    this.selfTrack = [];
    this.broadcast({ t: 'race', ...this.race }); this.broadcast({ t: 'results', ...this.results });
    this.say(`Run ${this.race.run}: start in ${(this.lead / 1000).toFixed(0)} s`, 2000);
  }
  judge(id, track, claim, now) {
    const R = this.race, e = this.results.list.find(x => x.id === id);
    const answer = v => { if (id === this.id) this.gotVerdict(v); else { const r = this.conns.get(id); if (r) this.sendTo(r, { t: 'verdict', ...v }); } };
    if (claim.run !== R.run || !e) return answer({ run: claim.run, ok: false, reason: 'that run was restarted' });
    if (e.st !== 'racing') return answer({ run: R.run, ok: false, reason: e.st === 'dnf' ? `marked DNF (${e.reason})` : 'finish already recorded' });
    const v = checkFinish(track, { at: +claim.at, pen: +claim.pen || 0, rx: now }, { at: R.at, startS: START_S, finish: R.finish, now });
    e.st = v.ok ? 'fin' : 'rej'; e.time = v.time; e.reason = v.reason; e.pen = v.pen || 0;
    this.broadcast({ t: 'results', ...this.results });
    answer({ run: R.run, ok: v.ok, time: v.time, reason: v.reason, pen: v.pen });
    this.say(`${e.name}: ${v.ok ? fmtTime(v.time) : 'finish refused: ' + v.reason}`, 4000);
  }
  gotVerdict(v) {
    this.verdict = v;
    this.say(v.ok ? `Time accepted: ${fmtTime(v.time)}${v.pen ? ` (incl. ${v.pen} s penalties)` : ''}` : `Finish not accepted: ${v.reason}`, 6000);
  }

  // ---- stage phases (main.js calls this instead of its solo phase code) ----------------------
  // st.phase: loading -> lobby -> count -> run -> done; 'spec' = spectating until the next start.
  // ctx: { loaded (bool getter), pace, note(text, ms), audio }
  phases(st, veh, inp, dt, ctx) {
    this.st = st; this.ctx = ctx; this.veh = veh; if (ctx.pace) this.pace = ctx.pace;
    if (st.finish) this.finishS = st.finish;
    if (this.isHost && !this.race.finish) this.race.finish = this.finishS;
    // shared clock: held still while this car is on the stage (clock error cancels out of the stage
    // time, a clock that moves during the run does not); elsewhere it converges fast
    this.clock.hold = st.phase === 'run' && !this.riding; this.clock.maxSlew = 25;
    const now = this.now(), R = this.race, I = veh.in;
    // veh.s was simulated up to the previous phases() call (main.js updates the car after this)
    const simT = this.simT ?? now; this.simT = now;
    const hold = thr => { I.throttle = thr; I.brake = 0; I.steer = 0; I.handbrake = 1; };
    if (st.phase === 'loading') {
      hold(0);
      if (ctx.loaded && (this.isHost || this.clock.synced || this.hostLost)) { st.phase = 'lobby'; this.loaded = true; this.board.show = true;
        if (this.walk && this.role !== 'codriver') this.seated = false;   // walks round the car first (main.js); reported with 'ready' so the host never counts it seated in between
        if (this.isHost) this.pushRoster(true); else this.sendHost({ t: 'ready', name: this.name, seat: this.seated }); if (this.gaveUp && this.role !== 'codriver') this.soloRun(); }
      return;
    }
    if (R.run > this.myRun && (R.phase === 'count' || R.phase === 'run')) this.joinRun(st, veh, now);
    if (R.phase === 'over' && st.phase === 'spec') { this.spec = false; veh.resetTo(START_S, 0); veh.s = START_S; veh.speed = 0; st.phase = 'lobby'; st.t = 0; }
    const codrv = this.role === 'codriver';
    switch (st.phase) {
      case 'lobby': hold(0); break;
      case 'count': {
        hold(codrv ? 0 : inp.throttle * 0.6); st.t = 0;
        const cd = (R.at - now) / 1000, c = Math.ceil(cd);
        if (c !== this.lastC && c <= 3 && c >= 1) { ctx.note?.(String(c), 900); ctx.audio?.beep?.(600); }
        this.lastC = c;
        if (cd <= dt / 2) this.go(st, veh, now);   // the car moves from the next update: release at the nearest frame
        break;
      }
      case 'run': {
        if (codrv) {
          hold(0); st.t = (now - R.at) / 1000;
          const mine = this.results.list.find(e => e.id === this.rideId);
          if (mine && mine.st !== 'racing') { st.phase = 'done'; st.t = mine.time || st.t; this.board.show = true; }
          break;
        }
        Object.assign(I, inp);
        st.t = (now - R.at) / 1000 + (st.pen || 0);
        const fin = this.finishS;
        if (veh.s >= fin && this.prevS < fin && this.prevS > fin - 300) {      // crossing, interpolated inside the frame
          const k = Math.max(0, Math.min(1, (fin - this.prevS) / Math.max(1e-6, veh.s - this.prevS)));
          const at = this.prevT + k * (simT - this.prevT), pen = st.pen || 0;
          st.phase = 'done'; st.t = (at - R.at) / 1000 + pen; this.verdict = null; this.board.show = true;
          ctx.note?.(`FINISH  ${fmtTime(st.t)}  ${this.hostLost ? '(not verified: no host)' : '(host checking…)'}`, 5000);
          const claim = { t: 'finish', run: this.myRun, at, pen };
          if (this.isHost) this.judge(this.id, this.selfTrack, claim, now); else this.sendHost(claim);
        }
        this.prevS = veh.s; this.prevT = simT;
        break;
      }
      case 'done': if (!codrv) { I.throttle = 0; I.brake = 0.6; I.steer = inp.steer; I.handbrake = 0; } else hold(0); break;
      case 'spec': hold(0); if (R.phase === 'run' || R.phase === 'count') st.t = Math.max(0, (now - R.at) / 1000); break;
    }
  }
  joinRun(st, veh, now) {
    const R = this.race; this.myRun = R.run; this.lastC = 99; this.verdict = null; this.callI = -1;
    if (this.role === 'codriver') { st.phase = 'count'; if (now >= R.at) this.go(st, veh, now); return; }
    if (!R.entrants.includes(this.id) || now > R.at + LATE_MS) {
      st.phase = 'spec'; this.spec = true; this.board.show = true;
      if (!this.ghosts.has(this.rideId)) this.nextTarget();
      this.say(`Run ${R.run} is under way: spectating until the next start (V: next car)`, 5000);
      return;
    }
    this.spec = false; veh.resetTo(START_S, 0); veh.s = START_S; veh.d = 0; veh.speed = 0; st.pen = 0; st.t = 0; st.phase = 'count';
    this.prevS = veh.s; this.prevT = now; this.board.show = true;
    if (now >= R.at) this.go(st, veh, now);
  }
  go(st, veh, now) {
    st.phase = 'run'; this.prevS = veh.s; this.prevT = now; if (this.role !== 'codriver') this.board.show = false;   // the co-driver reads the next notes on the board
    this.ctx?.note?.('GO', 900); this.ctx?.audio?.beep?.(1200); this.pace?.reset?.(veh.s);
  }
  // ---- keys (main.js offers every key event first) -------------------------------------------
  key(e) {
    if (e === 'KeyB') { this.board.toggle(); return true; }
    const st = this.st; if (!st) return false;
    const idle = st.phase === 'lobby' || this.race.phase === 'over' || (st.phase === 'done' && this.race.phase !== 'count');
    if (this.isHost && (e === 'Enter' || e === 'NumpadEnter' || (e === 'KeyE' && idle))) { this.requestStart(); return true; }
    if (this.gaveUp && (e === 'Enter' || e === 'NumpadEnter' || (e === 'KeyE' && idle)) && this.role !== 'codriver') { this.soloRun(); return true; }
    if (this.riding && e === 'KeyV') { this.nextTarget(); return true; }
    if (this.role === 'codriver' && (e === 'KeyE' || e === 'Space' || e === 'Enter')) { this.callNext(); return true; }
    return false;
  }
  // ---- spectating / co-driver ----------------------------------------------------------------
  nextTarget() {
    // drivers still on the stage first, then the rest
    const racing = id => this.results.list.some(e => e.id === id && e.st === 'racing') ? 0 : 1;
    const ids = this.roster.filter(r => r.role === 'driver' && r.id !== this.id).map(r => r.id).sort((a, b) => racing(a) - racing(b));
    if (!ids.length) { this.rideId = this.hostId; return; }
    const i = ids.indexOf(this.rideId); this.rideId = ids[(i + 1) % ids.length];
    if (this.role === 'codriver') this.sendHost({ t: 'ride', id: this.rideId });
    this.say(`Riding with ${this.nameOf(this.rideId)}`, 1500);
  }
  nameOf(id) { return this.roster.find(r => r.id === id)?.name || (id === this.hostId ? 'host' : String(id).slice(-4)); }
  // Copy the ridden car (co-driver, spectator) into the local vehicle: no own physics.
  applyDriver(veh) {
    const g = this.ghosts.get(this.rideId); if (!g || !g.buf.buf.length || !(this.isHost || this.clock.synced)) return false;
    if (!g.proxy) g.proxy = makeProxy(veh);
    const now = this.now(); if (now - g.at > 4) this.sampleGhost(g, now, this.frameDt || 0.016);
    const P = g.proxy; if (!g.ok) return false;
    veh.p.copy(P.p); veh.q.copy(P.q); veh.v.copy(P.v); veh.w.copy(P.w);
    veh.rpm = P.rpm; veh.gear = P.gear; veh.steer = P.steer; veh.s = P.s; veh.d = P.d; veh.speed = P.speed;
    veh.in.throttle = P.in.throttle; veh.in.brake = P.in.brake;
    veh.wheels.forEach((w, n) => { const x = P.wheels[n]; w.L = w.Lprev = x.L; w.angle = x.angle; w.spin = x.spin; });
    return true;
  }
  callNext() {
    const notes = this.pace?.notes; if (!notes?.length || !this.veh) return;
    const s = this.veh.s; let i = Math.max(this.callI + 1, 0); while (i < notes.length && notes[i].s < s - 5) i++;
    if (i >= notes.length) return; this.callI = i;
    const text = notes[i].text; this.sendHost({ t: 'call', to: this.rideId, text }); this.ctx?.note?.(`called: ${text}`, 1200);
  }
  heardCall(text, from) {
    const box = typeof document !== 'undefined' && document.getElementById('pace'); if (box) box.textContent = 'CO-DRIVER: ' + text;
    this.lastCall = text;
    if (typeof speechSynthesis !== 'undefined' && this.pace?.on !== false) { try { const u = new SpeechSynthesisUtterance(text); u.rate = 1.3; u.pitch = 1.15; u.volume = this.pace?.vol ?? 1; speechSynthesis.speak(u); } catch { /* no voice */ } }
    this.log.push(`call from ${from || 'co-driver'}: ${text}`);
  }

  // ---- per frame: poses out, housekeeping, ghosts in, board ----------------------------------
  tick(dt, veh, st, scene, rig = null, xr = false) {
    const now = this.now(); this.frameNow = now; this.frameDt = dt; this.st = st; this.veh = veh;
    if (!this.peer) return;
    // poses: drivers that are on a car (not co-drivers, not spectators)
    if (!this.riding && st.phase !== 'loading') {
      this.poseT += dt * 1000;
      if (this.poseT >= POSE_MS) { this.poseT = Math.min(this.poseT - POSE_MS, POSE_MS); this.sendPose(veh, st, now); }
    }
    const L = this.local();
    if (this.isHost) {
      this.rosterT += dt * 1000; if (this.rosterT > ROSTER_MS) { this.rosterT = 0; this.pushRoster(true); }
      const R = this.race;
      // pre-start walk-round: the host getting in arms the first start; it goes when every driver is in the car
      if (this.walk && R.run === 0 && R.phase === 'lobby' && this.seated && this.loaded && !this.armUntil) {
        this.armUntil = now + this.seatMs;
        if (!this.everyoneSeated()) this.say(`The start goes when every driver is in the car (at the latest in ${Math.round(this.seatMs / 1000)} s). Enter / A: start now.`, 5000);
      }
      if (this.armUntil && (now > this.armUntil || this.everyoneSeated())) this.doStart();
      if (R.phase === 'count' && now >= R.at) { R.phase = 'run'; this.broadcast({ t: 'race', ...R }); }
      if (R.phase === 'run' && this.results.list.length && this.results.list.every(e => e.st !== 'racing')) {
        R.phase = 'over'; this.broadcast({ t: 'race', ...R }); this.say(`Run ${R.run} complete. Enter / A: next start`, 5000);
        if (this.auto && (!this.autoRuns || R.run < this.autoRuns)) this.autoAt = now + 4000;
      }
      if (this.auto && R.run === 0 && this.drivers().filter(d => d.loaded).length >= this.auto && !this.autoAt) this.autoAt = now + 500;
      if (this.autoAt && now > this.autoAt) { this.autoAt = 0; this.doStart(); }
    }
    // ghosts (a client plays them only once its clock is synced: before that its idea of the
    // shared time can be seconds off)
    if (this.isHost || this.clock.synced) for (const [id, g] of this.ghosts) {
      if (now - g.at > 4) this.sampleGhost(g, now, dt);
      if (!g.car && scene) this.buildGhost(g, id, veh, scene);
      if (!g.car) continue;
      const ridden = this.riding && id === this.rideId;
      const stale = L - (g.seen || 0) > 6000;
      g.car.root.visible = g.ok && !ridden && !stale;
      if (g.car.root.visible) {
        try { g.car.sync(g.proxy); } catch (e) { if (!g.syncErr) { g.syncErr = true; console.warn('ghost car sync', e); } }
        if (g.tag && g.tagName !== this.nameOf(id)) setTag(g, this.nameOf(id));
      }
    }
    // board: VR panel lives in the camera rig
    if (rig && this.board.mesh && this.board.mesh.parent !== rig) rig.add(this.board.mesh);
    this.boardT += dt; if (this.boardT > 0.25) { this.boardT = 0; this.refreshBoard(st, veh, now); }
    this.board.update(xr);
  }
  sendPose(veh, st, now) {
    const w = veh.wheels, rs = Math.round((st.pen || 0) / RESET_PEN);
    const m = { t: 'pose', ct: now, run: this.myRun, ph: st.phase, s: veh.s, d: veh.d, sd: veh.speed, rs,
      p: veh.p.toArray(), q: veh.q.toArray(), v: veh.v.toArray(), w: veh.w.toArray(),
      L: w.map(x => x.L), a: w.map(x => x.angle), sp: w.map(x => x.spin), st: veh.steer, r: veh.rpm, g: veh.gear,
      th: veh.in.throttle, br: veh.in.brake, hb: veh.in.handbrake };
    if (this.isHost) {
      const R = this.race;
      if (m.run === R.run && R.entrants.includes(this.id)) this.selfTrack.push({ t: now, s: m.s, rs, la: 0 });
      m.id = this.id; this.broadcast(m, true);
    } else this.sendHost(m, true);
  }
  ghost(id) { let g = this.ghosts.get(id); if (!g) { this.ghosts.set(id, g = { buf: new PoseBuffer(POSE_MS), car: null, proxy: null, ok: false, at: -1 }); } g.seen = this.local(); return g; }
  sampleGhost(g, now, dt) { if (!g.proxy && this.veh) g.proxy = makeProxy(this.veh); if (!g.proxy) return; g.at = now; g.tr = g.buf.playTime(now, dt); g.ok = g.buf.sample(g.tr, g.proxy); }
  buildGhost(g, id, veh, scene) {
    const who = this.roster.find(r => r.id === id); if (g.building || !who) return; g.building = true;   // the roster says which car they drive, in which colours
    const card = carCard(who.car) || {};
    const done = async car => {
      if (car.cockpit) car.cockpit.visible = false;
      await this.opts.dress?.(car, card); if (this.ghosts.get(id) !== g) return;   // they left meanwhile
      g.car = car; g.proxy = g.proxy || makeProxy(veh);
      car.root.name = 'ghost-' + id; scene.add(car.root);
      const c = document.createElement('canvas'); c.width = 256; c.height = 64;
      g.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false, transparent: true }));
      g.tag.scale.set(1.8, 0.45, 1); g.tag.position.set(0, 2.1, 0); g.tagCanvas = c; car.root.add(g.tag); setTag(g, this.nameOf(id));
    };
    try { const car = buildCar('ghost-' + who.name, { id: card.id }); Promise.resolve(car).then(done).catch(e => console.warn('ghost car', e)); }
    catch (e) { console.warn('ghost car', e); }
  }
  dropGhost(id) {
    const g = this.ghosts.get(id); if (!g) return; this.ghosts.delete(id);
    if (g.car) { g.car.root.parent?.remove(g.car.root); g.tag?.material.map?.dispose(); g.tag?.material.dispose(); }
  }
  refreshBoard(st, veh, now) {
    const R = this.race, rows = [], me = this.id;
    const title = (this.isHost ? `Room ${this.code} (host)` : `Room ${this.code}`) + (R.run ? ` · run ${R.run}` : '');
    if (this.role === 'codriver') {
      rows.push([`Co-driver for ${this.nameOf(this.rideId)}`, '#ffcf4a']);
      const notes = this.pace?.notes || [], s = veh.s; let n = 0;
      for (let i = 0; i < notes.length && n < 4; i++) if (notes[i].s > s - 5) { rows.push([`${Math.max(0, Math.round((notes[i].s - s) / 10) * 10).toString().padStart(4)} m  ${notes[i].text}`, n ? '#c9d2db' : '#ffffff']); n++; }
      rows.push(['']);
    }
    if (this.results.list.length) {
      const list = this.results.list.slice(), order = { fin: 0, racing: 1, rej: 2, dnf: 3 };
      list.sort((a, b) => (order[a.st] - order[b.st]) || (a.time - b.time));
      const best = list[0]?.st === 'fin' ? list[0].time : 0; let pos = 0;
      for (const e of list) {
        const nm = (e.id === me ? '> ' : '  ') + String(e.name).padEnd(12).slice(0, 12);
        if (e.st === 'fin') rows.push([`${String(++pos).padStart(2)}. ${nm} ${fmtTime(e.time)}${pos > 1 ? `  +${(e.time - best).toFixed(2)}` : ''}  ok`, '#9be29b']);
        else if (e.st === 'racing') { const g = e.id === me ? null : this.ghosts.get(e.id); const s = e.id === me ? veh.s : g?.proxy?.s; rows.push([`    ${nm} ${R.phase === 'count' ? 'on the line' : 'racing'}${s != null ? `  ${(s / 1000).toFixed(2)} km` : ''}`]); }
        else if (e.st === 'rej') rows.push([`    ${nm} refused: ${e.reason}`, '#ff8f7a']);
        else rows.push([`    ${nm} DNF${e.reason ? ` (${e.reason})` : ''}`, '#9aa6b2']);
      }
      rows.push(['']);
    }
    for (const r of this.roster) {
      const what = r.role === 'codriver' ? `co-driver of ${this.nameOf(r.rides)}` : r.ph === 'spec' ? 'spectating' : !r.loaded ? 'loading' : r.seated === false ? 'walking round the car' : 'ready';
      rows.push([`${r.id === me ? '> ' : '  '}${String(r.name).padEnd(12).slice(0, 12)} ${what}${r.host ? ' (host)' : r.ping ? `  ${r.ping} ms` : ''}`, '#9aa6b2']);
    }
    let foot;
    if (this.hostLost) foot = 'Disconnected from the host.';
    else if (st.phase === 'spec') foot = `Spectating ${this.nameOf(this.rideId)} until the next start. V: next car. B: hide.`;
    else if (st.phase === 'loading') foot = 'Loading the stage…';
    else if (this.isHost) {
      const loading = this.drivers().filter(d => !d.loaded).length, walking = this.drivers().filter(d => d.loaded && d.seated === false).length;
      const wait = this.armUntil ? ` Start in ${Math.max(0, Math.ceil((this.armUntil - this.now()) / 1000))} s at the latest${walking ? ` (${walking} walking round)` : ''}.` : '';
      foot = R.phase === 'count' ? 'Countdown…' : R.phase === 'run' ? 'Enter twice: restart the run now. B: hide.' : !this.seated ? `Walk round your car, get in at the driver's door: the start goes when everyone is in.${loading ? ` (${loading} loading)` : ''} B: hide.` : `Enter / A: start ${R.run ? 'the next run' : 'the race'}${loading ? ` (${loading} loading)` : ''}.${wait} B: hide.`;
    } else if (this.role === 'codriver') foot = 'E / Space / A: call the next note to your driver. V: ride with another driver.';
    else foot = R.phase === 'count' || R.phase === 'run' ? 'B: hide this board.' : !this.seated ? 'Walk round your car, then get in at the driver\'s door: the host\'s start goes when everyone is in. B: hide.' : 'Waiting for the host to start. B: hide.';
    if (this.verdict && st.phase === 'done') foot = (this.verdict.ok ? `Your time is accepted: ${fmtTime(this.verdict.time)}. ` : `Your finish was refused: ${this.verdict.reason}. `) + foot;
    this.board.set(title, rows, foot);
  }
  status() {
    if (this.hostLost) return 'disconnected from the host';
    const R = this.race, n = this.conns.size;
    const who = this.isHost ? `room ${this.code} · ${n} joined` : `${this.role === 'codriver' ? 'co-driver' : this.spec ? 'spectating' : 'room ' + this.code} · rtt ${this.clock.rtt.toFixed(0)} ms`;
    return `${who}${R.run ? ` · run ${R.run}` : ''}${this.lastCall ? ' · call: ' + this.lastCall : ''}`;
  }
  statsText() { return `net ${this.role} peers ${this.conns.size} rtt ${this.clock.rtt.toFixed(0)} ms off ${this.clock.offset.toFixed(0)} ms rx ${this.rx} tx ${this.tx}`; }
  close() { try { if (this.peer && !this.peer.destroyed) this.broadcast({ t: 'bye', reason: 'left' }); } catch { /* closing */ } clearInterval(this.timer); if (this.onHide) removeEventListener('pagehide', this.onHide); try { this.peer?.destroy(); } catch { /* gone */ } this.board.dispose(); for (const id of [...this.ghosts.keys()]) this.dropGhost(id); }
}
// A stand-in vehicle for the car model's sync(): only the fields it reads, filled from poses.
function makeProxy(veh) {
  return {
    p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(), w: new THREE.Vector3(),
    steer: 0, rpm: 900, gear: 2, s: 0, d: 0, speed: 0, auto: true,
    in: { throttle: 0, brake: 0, steer: 0, handbrake: 0, clutch: 1 }, damage: { front: 0, rear: 0, left: 0, right: 0, engine: 0 },
    wheels: veh.wheels.map(w => ({ i: w.i, front: w.front, left: w.left, mount: w.mount.clone(), L: w.L, Lprev: w.L, angle: 0, spin: 0, omega: 0, contact: true, surf: w.surf, fz: 3000, slipV: 0, onRoad: true, cp: new THREE.Vector3(), n: new THREE.Vector3(0, 1, 0), info: {} })),
    get forward() { return new THREE.Vector3(0, 0, 1).applyQuaternion(this.q); },
  };
}
function setTag(g, name) {
  g.tagName = name; const c = g.tagCanvas, x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height);
  x.fillStyle = 'rgba(10,14,18,0.6)'; x.fillRect(0, 8, c.width, 48); x.fillStyle = '#ffcf4a'; x.font = '600 32px system-ui,sans-serif'; x.textAlign = 'center'; x.fillText(name, c.width / 2, 44, c.width - 16);
  g.tag.material.map.needsUpdate = true;
}
