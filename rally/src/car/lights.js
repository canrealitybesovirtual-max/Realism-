// Headlamp control for the player's car (docs/VISUALS.md "Headlamps"). The lamps themselves: src/car/lamps.js.
//  Auto: on at the start when the conditions call for them (the 'Night' time of day, the sun under 12 deg, rain,
//    fog or snow), as a rally crew would run them: main beam on a clear night (nobody comes the other way on a stage),
//    low beam in fog, rain and snowfall, where a high beam lights the air in front of the driver instead of the road.
//    The player's switch takes over from the first press.
//  Controls: L lamps on / off, H high beam (desktop); pad D-pad up: tap lamps, hold 0.5 s high beam; VR: left stick
//    pushed forward: tap lamps, hold 0.5 s high beam (the left stick only steers sideways; ignored while walking
//    round the car). High beam switches the lamps on; with the lights upgrade fitted, its bar / pod comes on with it.
//  The beam in the air (PC, src/car/lamps.js) is on in fog, rain and snow: the air's scattering from the weather.
import { LAMPS } from '../render/lamps.js';
import { LOOK } from '../render/look.js';

const WET_AIR = { fog: 1, rain: 1.5, snow: 1.5 };   // beam-in-air scattering, x the fog extinction (drops and flakes scatter more than haze)

export class Headlights {
  // car: buildCar's car (car.lamps), world (weather), q (quality: lampBeam), note (HUD), outside(): walking round the car
  constructor({ car, world, q, note, outside }) {
    this.L = car.lamps; this.note = note; this.outside = outside || (() => false); this.manual = false;
    const sunEl = Math.asin(Math.max(-1, Math.min(1, LOOK.sunDir.y))) * 180 / Math.PI;
    this.why = LOOK.night ? 'night' : WET_AIR[world.weather] ? world.weather : sunEl < 12 ? 'low sun' : '';
    LAMPS.autoOn = !!this.why;
    if (!this.L) return;
    this.L.state.on = LAMPS.autoOn; this.L.state.high = !!LOOK.night && !WET_AIR[world.weather];
    if (q.lampBeam && WET_AIR[world.weather]) this.L.setBeam(true, WET_AIR[world.weather]);
  }
  get on() { return !!this.L?.state.on; }
  get high() { return !!this.L?.state.high; }
  set(on, high) {
    if (!this.L) return;
    const st = this.L.state; st.on = on; st.high = on && high; this.manual = true;
    const kit = st.high && st.kit ? (st.kit === 1 ? ' + light bar' : ' + light pod') : '';
    this.note?.(!on ? 'Lights off' : st.high ? 'High beam' + kit : 'Lights on');
  }
  // main.js offers every input event; true when it was a lamp control
  key(e) {
    const vr = e === 'VRLamp' || e === 'VRLampHigh';
    if (vr && this.outside()) return true;   // the left stick walks while outside the car
    if (e === 'KeyL' || e === 'VRLamp') { this.set(!this.on, false); return true; }
    if (e === 'KeyH' || e === 'VRLampHigh') { this.set(true, !this.high); return true; }
    if (e === 'KeyG' && this.L?.bar) { const st = this.L.state; st.bar = !st.bar ? 1 : st.bar === 1 ? 2 : 0; this.note?.(['Light bar off', 'Light bar on', 'Light bar and siren'][st.bar]); return true; }
    return false;
  }
  // tests / profiler
  status() {
    const st = this.L?.state || {};
    return { on: !!st.on, high: !!st.high, brake: +(st.brake || 0).toFixed(2), kit: st.kit || 0, beam: !!st.beam, auto: !this.manual, why: this.why,
      lit: LAMPS.lit, sets: LAMPS.sets, perSet: LAMPS.perSet, exposure: +(LOOK.exposure || 0).toPrecision(4) };
  }
}
