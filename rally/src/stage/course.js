// Keeping to the stage. The car's stage position is its nearest point on the road, so driving across country between
// two legs of the road used to skip everything in between (splits and up to kilometres of stage) for free. Real
// rallies time you out for it; here a cut costs more than it can save, and a reset goes back to where the car left.
//   cut      the car comes back on the road further on than it can have driven since it left: a time penalty, the
//            missed metres at 12 m/s (43 km/h), in steps of 5 s (multiplayer counts penalties in 5 s: src/net/net.js)
//   there    the position can be believed: false out in the wood when the nearest road is a leg the car never drove
//            to (no split or finish counts until it is back on the road)
//   wrong    driving back down the stage for 3 s: a warning, every 6 s
// step() is called once a frame while the clock runs. Pure arithmetic: tools/tests/course.mjs.
const FREE = 40, STEP_S = 5, V_CUT = 12;   // m gained that nobody minds (the inside of a corner), s, m/s
export class Course {
  constructor(s = 0) { this.out = { cut: 0, missed: 0, there: true, wrong: false }; this.start(s); }
  start(s) { this.offT = 0; this.at(s); }   // a new run
  at(s) { this.left = this.prev = s; this.driven = this.back = 0; }
  // s: stage position (m), on: on the road, v: speed along the car (m/s), dt (s)
  step(s, on, v, dt) {
    const o = this.out, ds = s - this.prev; this.prev = s; o.cut = o.missed = 0; o.wrong = false;
    this.driven += Math.abs(v) * dt; if (!on) this.offT += dt;
    const missed = this.missed(s); o.there = on || missed <= FREE;
    if (on) {
      if (missed > FREE) { o.missed = Math.round(missed); o.cut = STEP_S * Math.ceil(missed / V_CUT / STEP_S); }
      this.left = s; this.driven = 0;
    }
    if (ds < -2 * dt && ds > -5) this.back += dt; else if (ds > 0) this.back = 0;
    if (this.back > 3) { this.back = -3; o.wrong = true; }
    return o;
  }
  missed(s) { return s - this.left - this.driven * 1.1; }
  // where a reset puts the car back: 10 m before where it is, or before where it left the road if it has cut since
  resetS(s) { const r = Math.max(10, (this.missed(s) > FREE ? this.left : s) - 10); this.at(r); return r; }   // (the time spent off the road still counts)
}
