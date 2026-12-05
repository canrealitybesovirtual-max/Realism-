// VR wheel / seat tests (Node, no browser): node tools/tests/vr.mjs   (cwd: rally/)
// 1. WheelGrab maths: one hand, two hands, re-grab without jumps, lock slip, angle wrap, release.
// 2. Steering ratio: the wheel angle maps to the same road-wheel angle at every speed (Vehicle run).
// 3. VRSeat end to end with a stub renderer / XR frame: recentre, rig placement (incl. horizon
//    lock), controller poses in the reference space -> car -> wheel frame -> input.vrWheel.
import * as THREE from 'three';
import { WheelGrab, WHEEL, steerFromWheel, wheelFromRoad, speedFactor } from '../../src/xr/wheel.js';
import { Vehicle, CAR } from '../../src/car/vehicle.js';
import { makeWorld } from '../../src/gen/world.js';

let fails = 0, n = 0;
const ok = (c, msg, extra = '') => { n++; if (!c) { fails++; console.log('FAIL', msg, extra); } else console.log('ok  ', msg, extra); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const R = 0.17;
const at = (ang, r = R, z = 0) => ({ x: Math.cos(ang) * r, y: Math.sin(ang) * r, z });

// ---------------------------------------------------------------- 1. grab maths
{
  const w = new WheelGrab(R);
  // a hand near the rim without squeezing does not grab; squeezing does
  w.update({ left: { grip: 0, p: at(Math.PI) } }); ok(!w.held, 'open hand on the rim does not grab');
  w.update({ left: { grip: 1, p: at(Math.PI) } }); ok(w.held && w.hands.left.held, 'squeeze on the rim grabs');
  ok(w.events().some(e => e.type === 'grab'), 'grab event');
  // turn the hand 0.5 rad counter-clockwise (driver view) across the +-pi seam: wheel follows
  let th = 0; for (let i = 1; i <= 20; i++) th = w.update({ left: { grip: 1, p: at(Math.PI - 0.025 * i) } });   // clockwise -> negative
  ok(near(th, -0.5, 1e-9), 'one hand clockwise 0.5 rad -> theta -0.5 (seam crossed)', th.toFixed(4));
  for (let i = 1; i <= 40; i++) th = w.update({ left: { grip: 1, p: at(Math.PI - 0.5 + 0.025 * i) } });
  ok(near(th, 0.5, 1e-9), 'back counter-clockwise 1.0 rad -> theta +0.5', th.toFixed(4));
  // second hand joins at 3 o'clock: no jump
  const L = at(Math.PI), Rr = at(0);
  th = w.update({ left: { grip: 1, p: at(Math.PI) }, right: { grip: 1, p: at(0) } });
  ok(near(th, 0.5, 1e-9) && w.mode === 'both', 'second hand joins without a jump', th.toFixed(4));
  // both turn 0.3 rad more counter-clockwise
  for (let i = 1; i <= 10; i++) th = w.update({ left: { grip: 1, p: at(Math.PI + 0.03 * i) }, right: { grip: 1, p: at(0.03 * i) } });
  ok(near(th, 0.8, 1e-9), 'two hands +0.3 rad -> 0.8', th.toFixed(4));
  // two hands with the hub mis-placed 3 cm (recentre error): the line between the hands still turns the wheel exactly
  const off = { x: 0.03, y: -0.02, z: 0.01 }, sh = p => ({ x: p.x + off.x, y: p.y + off.y, z: p.z + off.z });
  const w2 = new WheelGrab(R); w2.update({ left: { grip: 1, p: sh(at(Math.PI)) }, right: { grip: 1, p: sh(at(0)) } });
  let t2 = 0; for (let i = 1; i <= 10; i++) t2 = w2.update({ left: { grip: 1, p: sh(at(Math.PI + 0.06 * i)) }, right: { grip: 1, p: sh(at(0.06 * i)) } });
  ok(near(t2, 0.6, 1e-9), 'two hands with a 3.7 cm hub error still exact', t2.toFixed(5));
  // left lets go: right alone carries on without a jump
  th = w.update({ left: { grip: 0.1, p: at(Math.PI + 0.3) }, right: { grip: 1, p: at(0.3) } });
  ok(near(th, 0.8, 1e-9) && w.mode === 'right', 'one hand releases: no jump', th.toFixed(4));
  // turn past the lock: clamps, hand slips, turning back reduces the angle at once
  for (let i = 1; i <= 40; i++) th = w.update({ right: { grip: 1, p: at(0.3 + 0.05 * i) } });
  ok(near(th, WHEEL.lock, 1e-12), 'clamped at the lock', th.toFixed(3));
  ok(w.events().some(e => e.type === 'lock'), 'lock event (haptic tick)');
  th = w.update({ right: { grip: 1, p: at(0.3 + 0.05 * 40 - 0.1) } });
  ok(near(th, WHEEL.lock - 0.1, 1e-9), 'slipped hand: back off the lock immediately', th.toFixed(4));
  // a hand pulled away from the rim lets go
  th = w.update({ right: { grip: 1, p: { x: 0.5, y: 0.2, z: 0.3 } } });
  ok(!w.held, 'hand pulled 0.3 m off the rim lets go');
  // re-grab while the wheel shows some angle (free): no jump
  w.update({}, 0.42); th = w.update({ left: { grip: 1, p: at(2.0) } }, 0.42);
  ok(near(th, 0.42, 1e-9), 're-grab keeps the shown angle', th.toFixed(4));
  ok(!new WheelGrab(R).canGrab({ x: 0, y: 0, z: 0 }), 'hub centre is not the rim');
}
// ---------------------------------------------------------------- 1b. tracking edge cases
{
  // a tracked hand pushed straight through the hub must not flip the wheel half a turn
  const w = new WheelGrab(R); w.update({ left: { grip: 1, p: at(Math.PI) } }); let th = 0;
  for (let i = 0; i <= 40; i++) th = w.update({ left: { grip: 1, p: { x: -R + 2 * R * i / 40, y: 0.002, z: 0 } } });
  ok(Math.abs(th) < 0.1, 'hand pushed through the hub: no half-turn flip', th.toFixed(3));
  // two hands close together with 1 mm tracking noise: no jitter from the short line between them
  const w2 = new WheelGrab(R), P = at(Math.PI / 2 + 0.05), Q = at(Math.PI / 2 - 0.05); w2.update({ left: { grip: 1, p: P }, right: { grip: 1, p: Q } });
  let mx = 0, s = 7; const nz = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.002;
  for (let i = 0; i < 200; i++) mx = Math.max(mx, Math.abs(w2.update({ left: { grip: 1, p: { x: P.x + nz(), y: P.y + nz(), z: 0 } }, right: { grip: 1, p: { x: Q.x + nz(), y: Q.y + nz(), z: 0 } } })));
  ok(mx < 0.02, 'hands 1.6 cm apart, 1 mm noise: wheel steady', mx.toFixed(4));
  // both hands on the same spot: the degenerate line does not spin the wheel
  const w3 = new WheelGrab(R), C = at(Math.PI / 2); w3.update({ left: { grip: 1, p: C }, right: { grip: 1, p: { ...C } } });
  const t3 = w3.update({ left: { grip: 1, p: { x: C.x + 0.001, y: C.y, z: 0 } }, right: { grip: 1, p: { x: C.x, y: C.y + 0.001, z: 0 } } });
  ok(Math.abs(t3) < 0.02, 'coincident hands: no spin', t3.toFixed(4));
  // tracking lost while holding: the hand lets go
  const w4 = new WheelGrab(R); w4.update({ left: { grip: 1, p: at(Math.PI) } }); w4.update({ left: { grip: 1, p: null } });
  ok(!w4.held, 'tracking lost: hand lets go');
}
// ---------------------------------------------------------------- 2. ratio vs the vehicle
{
  const W0 = makeWorld({ seed: 1977, biome: 'tarmac', weather: 'clear' });
  ok(near(steerFromWheel(WHEEL.lock, 0), 1) && near(wheelFromRoad(CAR.maxSteer, CAR.maxSteer), WHEEL.lock), 'full lock both ways at rest');
  for (const target of [0, 15, 30]) {
    const v = new Vehicle(W0, null, null, 'awd', { ground: { height: () => 0, surf: () => 'asphalt' } });
    const FR = 1 / 72, theta = 0.35; let road = [];
    for (let i = 0; i < 72 * 14; i++) {
      const sp = v.speed, t = i * FR, steerOn = t > 11;
      v.in.throttle = sp < target - 0.5 ? 1 : sp < target ? 0.3 : 0; v.in.brake = 0; v.in.handbrake = 0;
      v.in.steer = steerOn ? steerFromWheel(theta, sp) : 0;
      v.update(FR); if (t > 13) road.push(v.steer);
    }
    const got = road.reduce((a, b) => a + b, 0) / road.length, want = theta / WHEEL.lock * CAR.maxSteer;
    ok(Math.abs(got - want) < 0.004, `wheel 0.35 rad -> road angle at ${Math.round(Math.abs(v.speed) * 3.6)} km/h`, `${got.toFixed(4)} vs ${want.toFixed(4)} (factor ${speedFactor(v.speed).toFixed(2)})`);
  }
}
// ---------------------------------------------------------------- 3. VRSeat end to end (stubbed XR)
{
  const ctx = new Proxy({}, { get: (o, k) => k === 'measureText' ? () => ({ width: 0 }) : k in o ? o[k] : () => {}, set: (o, k, v) => { o[k] = v; return true; } });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }), getElementById: () => null, body: { appendChild() {} } };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const { VRSeat } = await import('../../src/xr/vr.js');
  // car as in carModel.js: cockpit group, wheel group with a torus rim, eye
  const cogH = CAR.cogH, root = new THREE.Group(), cock = new THREE.Group(); root.add(cock);
  const sw = new THREE.Group(); sw.position.set(0.37, 0.92 - cogH, 0.12); sw.rotation.x = -0.42; cock.add(sw);
  sw.add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.016, 10, 40)));
  // cockpit levers as src/car/controls.js exposes them: knobs at fixed car-space points
  const knobs = { handbrake: new THREE.Vector3(0.02, 0.35, 0.05), shifter: new THREE.Vector3(0.08, 0.38, 0.2) };
  const controls = { parts: { handbrake: { a: 0 }, shifter: { a: 0 } }, hold: { handbrake: null, shifter: null }, grip: (n, out = new THREE.Vector3()) => root.localToWorld(out.copy(knobs[n])) };
  const car = { root, sw, eye: new THREE.Vector3(0.37, 1.13 - cogH, -0.3), cockpit: cock, controls };
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), rig = new THREE.Group(); rig.add(camera); scene.add(rig);
  // stub XR: reference-space poses we control
  const head = { p: new THREE.Vector3(0.1, 1.25, 0.05), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.4) };   // seated user 1.2 m up, turned 23 deg
  const ctrl = { left: { p: new THREE.Vector3(), q: new THREE.Quaternion(), grip: 0 }, right: { p: new THREE.Vector3(), q: new THREE.Quaternion(), grip: 0 } };
  const tf = (p, q) => ({ transform: { position: p, orientation: q } });
  const sources = ['left', 'right'].map(h => ({ handedness: h, gripSpace: h, gamepad: { buttons: [{ value: 0 }, { get value() { return ctrl[h].grip; } }], axes: [0, 0, 0, 0] } }));
  const frame = { session: { inputSources: sources }, getViewerPose: () => tf(head.p, head.q), getPose: (sp) => tf(ctrl[sp].p, ctrl[sp].q) };
  const listeners = {};
  const renderer = { xr: { isPresenting: true, getFrame: () => frame, getReferenceSpace: () => ({ addEventListener() {} }), addEventListener: (t, f) => (listeners[t] = f), setFoveation() {}, getSession: () => frame.session } };
  const input = { vrWheel: null, xrStick: 0, ev: [] };
  const q = { name: 'Quest 3', foveation: 0.6 };
  const seat = new VRSeat({ renderer, rig, camera, scene, car, q, input });
  ok(Math.abs(seat.radius - 0.17) < 0.01, 'rim radius measured from the wheel mesh', seat.radius.toFixed(3));
  listeners.sessionstart();
  // the car somewhere, yawed, pitched and rolled
  const veh = { p: new THREE.Vector3(120, 35, -40), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.08, 1.1, 0.21, 'YXZ')), speed: 0, steer: 0, v: new THREE.Vector3(), w: new THREE.Vector3(), wheels: [], gear: 2, rpm: 900 };
  const place = () => { seat.place(veh); root.position.copy(veh.p); root.quaternion.copy(veh.q); scene.updateMatrixWorld(true); };
  place(); seat.preInput(0.3, veh); place();   // first frames: recentre happens
  // after the recentre the head must be at the car's eye, looking forward (car +z)
  const headW = head.p.clone().applyMatrix4(seat.seat.matrixWorld), eyeW = car.eye.clone().applyQuaternion(veh.q).add(veh.p);
  ok(headW.distanceTo(eyeW) < 1e-6, 'recentre: head at the driver eye', headW.distanceTo(eyeW).toExponential(1));
  const lookW = new THREE.Vector3(0, 0, -1).applyQuaternion(head.q).applyQuaternion(seat.seat.getWorldQuaternion(new THREE.Quaternion()));
  const carF = new THREE.Vector3(0, 0, 1).applyQuaternion(veh.q);
  const yawErr = Math.atan2(lookW.x, lookW.z) - Math.atan2(carF.x, carF.z);
  ok(Math.abs(Math.atan2(Math.sin(yawErr), Math.cos(yawErr))) < 1e-6, 'recentre: looking along the car');
  // put the controllers on the rim (world -> reference space through the rig and seat), at 9 and 3 o'clock
  const refFromWorld = () => new THREE.Matrix4().copy(seat.seat.matrixWorld).invert();
  const rimWorld = ang => new THREE.Vector3(Math.cos(ang) * 0.17, Math.sin(ang) * 0.17, 0).applyMatrix4(seat.wheelM).applyQuaternion(veh.q).add(veh.p);
  const setHands = (aL, aR, g = 1) => { const M = refFromWorld(); ctrl.left.p.copy(rimWorld(aL)).applyMatrix4(M); ctrl.right.p.copy(rimWorld(aR)).applyMatrix4(M); ctrl.left.grip = ctrl.right.grip = g; };
  // where is "left" for the driver? the rim point at angle pi must be on the driver's left
  const lw = rimWorld(Math.PI).sub(eyeW), carLeft = new THREE.Vector3(1, 0, 0).applyQuaternion(veh.q);
  ok(lw.dot(carLeft) > 0.12, 'wheel frame: angle pi is on the driver\'s left');
  setHands(Math.PI, 0); seat.preInput(1 / 72, veh);
  ok(seat.held && seat.grab.mode === 'both', 'both controllers grab the rim');
  for (let i = 1; i <= 30; i++) { setHands(Math.PI + 0.02 * i, 0.02 * i); place(); seat.preInput(1 / 72, veh); }
  ok(near(seat.theta, 0.6, 1e-6), 'hands turn 0.6 rad counter-clockwise -> wheel +0.6 (left)', seat.theta.toFixed(5));
  ok(near(input.vrWheel, steerFromWheel(0.6, 0), 1e-9), 'input.vrWheel = steer for that angle', input.vrWheel.toFixed(4));
  // car moves and rotates (hands held fixed relative to the car): steering must not change
  veh.p.add(new THREE.Vector3(3, 0.4, 2)); veh.q.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, 0.3, -0.1))); place();
  setHands(Math.PI + 0.6, 0.6); seat.preInput(1 / 72, veh);
  ok(near(seat.theta, 0.6, 1e-6), 'car moves / rotates: wheel angle unchanged', seat.theta.toFixed(5));
  // per-frame update (wheel visual, gloves, HUD, haptics, vignette) runs without errors
  veh.s = 1234; veh.auto = true; veh.wheels = [0, 1, 2, 3].map(i => ({ L: 0.3, contact: true, surf: 'gravel', onRoad: true, slipV: 1 })); veh.speed = 20; veh.v.set(0, 0, 20);
  let upd = true; try { for (let i = 0; i < 10; i++) seat.update(1 / 72, veh, { phase: 'run', t: 12.3 }, { L: 12000 }, () => {}); } catch (e) { upd = e.message; }
  ok(upd === true, 'update(): HUD, crew hands, haptics, vignette run', upd === true ? '' : upd);
  ok(near(-sw.rotation.z, 0.6, 1e-9), 'visible wheel follows the hands');
  ok(!seat.gloves && !scene.getObjectByName('vr-glove-left') && !root.getObjectByName('vr-glove-left'), 'no glove meshes (the driver character\'s own arms are used)');
  camera.position.copy(head.p); seat.update(1 / 72, veh, { phase: 'run', t: 12.3 }, { L: 12000 }, () => {});   // three copies the viewer pose into the camera (seat space)
  const ch = seat.crewHands(), rimL = rimWorld(Math.PI + 0.6);
  ok(ch?.left?.rim && ch.left.p.distanceTo(rimL) < 0.005, 'character\'s left hand goes on the rim where the controller holds it', ch?.left ? ch.left.p.distanceTo(rimL).toExponential(1) + ' m' : 'none');
  ok(ch.eye.distanceTo(head.p.clone().applyMatrix4(seat.seat.matrixWorld)) < 1e-6, 'crewHands().eye is the head in world space');
  // horizon lock: rig drops the roll; the hands still land on the rim
  seat.opt.horizon = true; place();
  const rigUp = new THREE.Vector3(0, 1, 0).applyQuaternion(rig.quaternion), rigR = new THREE.Vector3(1, 0, 0).applyQuaternion(rig.quaternion);
  ok(Math.abs(rigR.y) < 1e-9, 'horizon lock: rig has no roll', `rig right.y ${rigR.y.toExponential(1)}`);
  const rigBack = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.quaternion), carB = new THREE.Vector3(0, 0, -1).applyQuaternion(veh.q);
  ok(rigBack.distanceTo(carB) < 1e-9, 'horizon lock: keeps heading and pitch');
  setHands(Math.PI + 0.7, 0.7); seat.preInput(1 / 72, veh);
  ok(near(seat.theta, 0.7, 1e-6), 'horizon lock: wheel still tracks the hands', seat.theta.toFixed(5));
  // let go: wheel self-centres, steering returns to the stick
  ctrl.left.grip = ctrl.right.grip = 0; let k = 0;
  while (input.vrWheel != null && k < 400) { seat.preInput(1 / 72, veh); k++; }
  ok(k > 5 && k < 400 && !seat.held, 'released wheel self-centres then hands back to the stick', `${(k / 72).toFixed(2)} s`);
  // not gripping: the hands stay on the wheel animation (null) while the controllers are near where the animated
  // hands are on the rim (here the home grip at 9 / 3 on the turning wheel), whatever the stick does; a controller
  // taken clearly off the wheel (> 25 cm) gets its free hand, back on the wheel inside 18 cm
  const upd1 = () => seat.update(1 / 72, veh, { phase: 'run', t: 1 }, { L: 12000 }, () => {});
  const homeW = side => rimWorld((side === 'left' ? Math.PI : 0) + seat.theta);
  const ctrlAt = (side, w) => ctrl[side].p.copy(w).applyMatrix4(refFromWorld());
  ctrlAt('left', homeW('left').add(new THREE.Vector3(0, 0.05, 0.08))); ctrlAt('right', homeW('right')); ctrl.left.grip = ctrl.right.grip = 0;
  input.xrStick = 0.5; seat.preInput(1 / 72, veh); input.xrStick = 0; upd1();
  ok(seat.crewHands().left === null && seat.crewHands().right === null, 'stick steering: idle hands play the wheel animation');
  for (let i = 0; i < 300; i++) seat.preInput(1 / 72, veh); upd1();
  ok(seat.crewHands().left === null && seat.crewHands().right === null, 'no stick input for 4 s: hands still on the wheel (controllers near the rim)');
  ctrlAt('left', homeW('left').add(new THREE.Vector3(0, 0.2, 0))); seat.preInput(1 / 72, veh); upd1();
  ok(seat.crewHands().left === null, 'controller 20 cm off the rim point: still on the wheel');
  ctrlAt('left', homeW('left').add(new THREE.Vector3(0, -0.3, -0.1))); seat.preInput(1 / 72, veh); upd1();
  const fr = seat.crewHands().left;
  ok(fr && !fr.rim && !fr.lever && Math.abs(fr.fingers.length() - 1) < 1e-6, 'controller > 25 cm away: free hand follows the controller (palm, grip axes)');
  ctrl.left.grip = 0.6; sources[0].gamepad.buttons[0].value = 0.8; seat.preInput(1 / 72, veh); upd1();
  ok(Math.abs(seat.crewHands().left.trigger - 0.8) < 1e-6 && Math.abs(seat.crewHands().left.squeeze - 0.6) < 1e-6, 'free hand carries trigger / grip for the finger pose');
  ctrl.left.grip = 0; sources[0].gamepad.buttons[0].value = 0;
  ctrlAt('left', homeW('left').add(new THREE.Vector3(0, 0.2, 0))); seat.preInput(1 / 72, veh); upd1();
  ok(seat.crewHands().left !== null, 'hysteresis: 20 cm away after leaving: still free');
  ctrlAt('left', homeW('left').add(new THREE.Vector3(0, 0.1, 0))); seat.preInput(1 / 72, veh); upd1();
  ok(seat.crewHands().left === null, 'back within 18 cm of the rim point: hand returns to the wheel');
  // levers: squeeze at the handbrake knob, pull back 11 cm -> full handbrake; release -> null
  const toRef = w => w.clone().applyMatrix4(refFromWorld());
  const kw = n => knobs[n].clone().applyQuaternion(veh.q).add(veh.p), back = d => new THREE.Vector3(0, 0, -d).applyQuaternion(veh.q);
  ctrl.right.p.copy(toRef(kw('handbrake'))); ctrl.right.grip = 1; place(); seat.preInput(1 / 72, veh);
  ok(seat.lever.right?.name === 'handbrake', 'squeeze at the handbrake knob grabs the lever');
  ctrl.right.p.copy(toRef(kw('handbrake').add(back(0.055)))); seat.preInput(1 / 72, veh);
  ok(near(input.vrHandbrake, 0.5, 0.02) && near(controls.hold.handbrake, input.vrHandbrake, 1e-9), 'half pull -> handbrake 0.5 (lever follows)', String(input.vrHandbrake?.toFixed(3)));
  ctrl.right.p.copy(toRef(kw('handbrake').add(back(0.2)))); seat.preInput(1 / 72, veh);
  ok(input.vrHandbrake === 1, 'full pull -> handbrake 1');
  ctrl.right.grip = 0; seat.preInput(1 / 72, veh);
  ok(input.vrHandbrake === null && controls.hold.handbrake === null && !seat.lever.right, 'release: lever back to the buttons');
  // sequential: pull back = upshift (KeyE), back to the middle re-arms, push forward = downshift (KeyQ)
  input.ev.length = 0; ctrl.right.p.copy(toRef(kw('shifter'))); ctrl.right.grip = 1; seat.preInput(1 / 72, veh);
  ok(seat.lever.right?.name === 'shifter', 'squeeze at the gear lever grabs it');
  ctrl.right.p.copy(toRef(kw('shifter').add(back(0.045)))); seat.preInput(1 / 72, veh); seat.preInput(1 / 72, veh);
  ok(input.ev.join() === 'KeyE', 'pull back -> one upshift', input.ev.join());
  ctrl.right.p.copy(toRef(kw('shifter'))); seat.preInput(1 / 72, veh);
  ctrl.right.p.copy(toRef(kw('shifter').add(back(-0.045)))); seat.preInput(1 / 72, veh);
  ok(input.ev.join() === 'KeyE,KeyQ', 'push forward -> downshift', input.ev.join());
  seat.opt.seqPull = false; ctrl.right.p.copy(toRef(kw('shifter'))); seat.preInput(1 / 72, veh); ctrl.right.p.copy(toRef(kw('shifter').add(back(0.045)))); seat.preInput(1 / 72, veh);
  ok(input.ev.join() === 'KeyE,KeyQ,KeyQ', 'option: push = upshift (pull = downshift)', input.ev.join());
  seat.opt.seqPull = true; ctrl.right.grip = 0; seat.preInput(1 / 72, veh); input.ev.length = 0;
  // in-world pause panel (src/xr/vrpanel.js): opens with the pause menu, a ray + trigger on 'Resume' closes it
  const pause = { isOpen: true, sub: false, closed: 0, h: { canRestart: () => true, restart() {}, reset() {}, quit() {} }, m: { close() {} }, close() { this.isOpen = false; this.closed++; } };
  seat.pause = pause; seat.update(1 / 72, veh, { phase: 'run', t: 1 }, { L: 12000 }, () => {});
  ok(seat.panel?.open && seat.panel.mesh.visible, 'pause open in VR -> in-world panel shown');
  { const m = seat.panel.mesh, n = new THREE.Vector3(0, 0, 1).applyQuaternion(m.quaternion), u = new THREE.Vector3(1, 0, 0).applyQuaternion(m.quaternion), w = new THREE.Vector3(0, 1, 0).applyQuaternion(m.quaternion);
    const eyeC = car.eye.clone(); ok(n.dot(eyeC.sub(m.position)) > 0.4, 'panel faces the eye, about half a metre ahead');
    const at = m.position.clone().addScaledVector(u, 0).addScaledVector(w, (0.5 - (92 + 32) / 704) * 0.495);   // 'Resume' row centre
    seat.hands.right.ray = { o: at.clone().addScaledVector(n, 0.4), d: n.clone().negate() }; seat.hands.right.ok = true;
    sources[1].gamepad.buttons[0].value = 0; seat.update(1 / 72, veh, { phase: 'run', t: 1 }, { L: 12000 }, () => {});
    ok(seat.panel.hover === undefined || pause.closed === 0, 'pointing alone does not press');
    sources[1].gamepad.buttons[0].value = 1; seat.update(1 / 72, veh, { phase: 'run', t: 1 }, { L: 12000 }, () => {});
    ok(pause.closed === 1, 'trigger on Resume closes the pause menu');
    seat.update(1 / 72, veh, { phase: 'run', t: 1 }, { L: 12000 }, () => {}); sources[1].gamepad.buttons[0].value = 0;
    ok(!seat.panel.mesh.visible, 'panel hidden after resume'); }
  // seat: right stick up / down = height, left / right = fore / aft, only standing still in the cockpit, not while walking outside
  { const ax = sources[1].gamepad.axes, y0 = seat.opt.seatY || 0, z0 = seat.opt.seatZ || 0; veh.speed = 0; seat.view = 0; seat.outside = false;
    ax[2] = 1; for (let i = 0; i < 36; i++) seat.preInput(1 / 72, veh); ax[2] = 0; seat.preInput(1 / 72, veh);
    ok(near(seat.opt.seatZ - z0, 0.03, 0.002) && near(seat.opt.seatY, y0, 1e-9), 'right stick right (standing): seat 3 cm forward, height unchanged', (seat.opt.seatZ - z0).toFixed(4));
    place(); ok(near(rig.position.clone().sub(veh.p).applyQuaternion(veh.q.clone().invert()).z, car.eye.z + seat.opt.seatZ, 1e-6), 'the rig eye moves with the seat fore / aft');
    ax[3] = -1; for (let i = 0; i < 36; i++) seat.preInput(1 / 72, veh); ax[3] = 0; seat.preInput(1 / 72, veh);
    ok(near(seat.opt.seatY - y0, 0.03, 0.002), 'right stick up (standing): seat 3 cm higher', (seat.opt.seatY - y0).toFixed(4));
    const z1 = seat.opt.seatZ; veh.speed = 10; ax[2] = 1; for (let i = 0; i < 20; i++) seat.preInput(1 / 72, veh); veh.speed = 0;
    seat.outside = true; for (let i = 0; i < 20; i++) seat.preInput(1 / 72, veh); ax[2] = 0; seat.outside = false;
    ok(seat.opt.seatZ === z1, 'no seat change while moving or walking round the car');
    seat.opt.seatY = y0; seat.opt.seatZ = z0; place(); }
  // system recentre ('reset') -> next frame re-seats
  head.p.set(-0.2, 1.1, 0.3); seat.recentre(); seat.preInput(1 / 72, veh); place();
  ok(head.p.clone().applyMatrix4(seat.seat.matrixWorld).distanceTo(car.eye.clone().applyQuaternion(veh.q).add(veh.p)) < 1e-6, 'recentre again after the user moved');
}
console.log(`\n${n - fails}/${n} passed`); process.exit(fails ? 1 : 0);
