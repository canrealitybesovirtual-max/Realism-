// Shared race clock. The host's clock is the reference; every other client estimates
// offset = hostClock - localClock from ping / pong round trips (NTP style: the host's time is
// taken to be read half way through the round trip). The samples with the smallest round trip
// are the most accurate, so the estimate averages only those close to the fastest one.
// Pure module (no DOM), unit-tested in Node (tools/tests/net/unit.mjs).
export class ClockSync {
  // maxSlew: ms the offset may move per sample once synced; hold: freeze the offset (net.js
  // holds it while the driver is on the stage: the stage time is shared clock - start, so a clock
  // error cancels out but a clock that moves during the run does not)
  constructor(keep = 16) { this.keep = keep; this.samples = []; this.offset = 0; this.rtt = 0; this.n = 0; this.target = 0; this.maxSlew = 4; this.hold = false; }
  // t0: local send time, hostT: host clock when it answered, t1: local receive time (all ms)
  add(t0, hostT, t1) {
    const rtt = t1 - t0; if (!(rtt >= 0) || !Number.isFinite(hostT)) return false;
    const s = this.samples; s.push({ rtt, off: hostT + rtt / 2 - t1 }); if (s.length > this.keep) s.shift();
    let min = Infinity; for (const x of s) min = Math.min(min, x.rtt);
    // only the near-fastest round trips: extra delay is usually on one leg, so slower samples
    // carry a bias of half their extra delay
    let sum = 0, w = 0; for (const x of s) if (x.rtt <= min + Math.max(3, min * 0.15)) { sum += x.off; w++; }
    this.target = sum / w; this.rtt = min; this.n++;
    // first samples set the clock outright; later ones slew it (at most 4 ms per sample), so the
    // race clock never jumps while a stage is being timed
    if (this.n <= 3) this.offset = this.target;
    else if (!this.hold) this.offset += Math.max(-this.maxSlew, Math.min(this.maxSlew, this.target - this.offset));
    return true;
  }
  get synced() { return this.n >= 3; }
}
