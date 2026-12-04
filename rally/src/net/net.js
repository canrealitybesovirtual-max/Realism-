// Multiplayer (item 14). Peer to peer through PeerJS (the public broker only introduces the
// peers). What travels: the world code (seed + biome + weather + length + generator version),
// the race state (host decides: countdown start, finish times, results) and car poses at 20 Hz.
// Never terrain or vegetation: every client rebuilds the same stage from the seed (D-5).
// Others' cars are interpolated ghosts 100 ms behind (no car-to-car contact, as on a real
// rally stage cars run one at a time). Co-driver mode: joins a driver and rides in their car.
import * as THREE from 'three';
import { worldCode, parseWorldCode, GEN_VERSION } from '../gen/world.js';
import { buildCar } from '../car/carModel.js';
const PREFIX = 'rallyvr-';
function loadPeer() { return window.Peer ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement('script'); s.src = new URL('../../vendor/peerjs/peerjs.min.js', import.meta.url).href; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
export class Net {
  constructor() { this.conns = new Map(); this.ghosts = new Map(); this.results = []; this.sendT = 0; this.rx = 0; this.tx = 0; this.rtt = 0; this.seq = 0; }
  async open(mode, code, world, status) {
    await loadPeer(); this.role = mode;
    if (mode === 'host') {
      this.code = String(1000 + (Math.random() * 9000 | 0));
      this.peer = new window.Peer(PREFIX + this.code);
      await new Promise((res, rej) => { this.peer.on('open', res); this.peer.on('error', rej); });
      this.world = world; this.peer.on('connection', c => this.attach(c));
      status(`Hosting. Room code ${this.code}`); return world;
    }
    this.peer = new window.Peer(); await new Promise((res, rej) => { this.peer.on('open', res); this.peer.on('error', rej); });
    status(`Joining ${code}…`);
    const c = this.peer.connect(PREFIX + code, { reliable: true, metadata: { role: mode } });
    const w = await new Promise((res, rej) => { c.on('data', d => { if (d.t === 'world') res(d); }); c.on('error', rej); setTimeout(() => rej(new Error('no answer from that room')), 15000); });
    if (w.v !== GEN_VERSION) throw new Error(`The host runs generator ${w.v}, this page ${GEN_VERSION}: both reload`);
    this.attach(c); this.world = parseWorldCode(w.code); return this.world;
  }
  attach(c) {
    const id = c.peer; this.conns.set(id, c);
    const hello = () => { if (this.role === 'host') c.send({ t: 'world', code: worldCode(this.world), v: GEN_VERSION, race: this.race || null }); };
    c.open ? hello() : c.on('open', hello);
    c.on('data', d => this.onData(id, d)); c.on('close', () => { this.conns.delete(id); const g = this.ghosts.get(id); if (g) { g.car.root.parent?.remove(g.car.root); this.ghosts.delete(id); } });
  }
  onData(id, d) {
    this.rx++;
    if (d.t === 'pose') { let g = this.ghosts.get(id); if (!g) this.ghosts.set(id, g = { buf: [], car: null, name: d.n }); g.buf.push(d); if (g.buf.length > 20) g.buf.shift(); }
    else if (d.t === 'race') { this.race = d; }
    else if (d.t === 'finish' && this.role === 'host') { this.results.push({ id, time: d.time }); this.broadcast({ t: 'results', list: this.results }); }
    else if (d.t === 'results') this.results = d.list;
    else if (d.t === 'ping') this.send(id, { t: 'pong', at: d.at }); else if (d.t === 'pong') this.rtt = performance.now() - d.at;
  }
  send(id, m) { const c = this.conns.get(id); if (c?.open) { c.send(m); this.tx++; } }
  broadcast(m) { for (const id of this.conns.keys()) this.send(id, m); }
  finish(time) { if (this.role === 'host') { this.results.push({ id: 'host', time }); this.broadcast({ t: 'results', list: this.results }); } else this.broadcast({ t: 'finish', time }); }
  tick(dt, veh, st, scene) {
    this.sendT += dt;
    if (this.sendT > 0.05 && this.role !== 'codriver') { this.sendT = 0; this.broadcast({ t: 'pose', c: performance.now(), s: veh.state(), n: this.role }); }
    if ((this.seq++ & 63) === 0) this.broadcast({ t: 'ping', at: performance.now() });
    // ghosts: play 100 ms behind the newest pose, interpolated
    for (const [id, g] of this.ghosts) {
      if (!g.car) { g.car = buildCar('G' + id.slice(-2)); g.car.cockpit.visible = false; scene.add(g.car.root); }
      const b = g.buf; if (b.length < 2) continue;
      const tgt = b[b.length - 1].c - 100; let i = b.length - 2; while (i > 0 && b[i].c > tgt) i--;
      const a = b[i], c = b[i + 1], k = Math.max(0, Math.min(1, (tgt - a.c) / Math.max(1, c.c - a.c)));
      const r = g.car.root; r.position.fromArray(a.s.p).lerp(new THREE.Vector3().fromArray(c.s.p), k);
      r.quaternion.fromArray(a.s.q).slerp(new THREE.Quaternion().fromArray(c.s.q), k);
      g.car.wheels.forEach((w, n) => { w.position.y = 0.08 - c.s.L[n]; w.userData.spinner.rotation.x = c.s.spins[n]; });
      g.last = c;
    }
  }
  // Co-driver: no own physics, ride in the driver's car.
  applyDriver(veh) {
    const g = [...this.ghosts.values()][0]; if (!g?.last) return;
    veh.p.fromArray(g.last.s.p); veh.q.fromArray(g.last.s.q); veh.v.fromArray(g.last.s.v); veh.rpm = g.last.s.rpm; veh.gear = g.last.s.gear; veh.steer = g.last.s.steer;
    veh.wheels.forEach((w, n) => { w.L = g.last.s.L[n]; w.spin = g.last.s.spins[n]; });
    if (g.car) g.car.root.visible = false;
  }
  status() { return this.role === 'host' ? `room ${this.code} · ${this.conns.size} joined` : `${this.role} · ${this.conns.size ? 'connected' : 'offline'}` + (this.results.length ? ' · ' + this.results.map(r => r.time.toFixed(2)).join(' / ') : ''); }
  statsText() { return `net ${this.role} peers ${this.conns.size} rtt ${this.rtt.toFixed(0)} ms rx ${this.rx} tx ${this.tx}`; }
}
