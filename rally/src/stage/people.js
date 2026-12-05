// Spectators and marshals along the stage (src/stage/dressing.js places them): Grab3D CC0 characters
// (assets/characters/<type>_{0,1}.glb, A-pose, own walk / run only) driven by the vinish.dev clip library
// (assets/characters/anim_library.glb, Mixamo T-pose, CC-BY 4.0), retargeted here once per character type.
//
// Retarget (baked at load, 20 fps): per bone, the library clip's WORLD rotation change from its rest pose,
// applied to the target's rest after the target bone has been turned so it points the way the library's
// rest bone points (T-pose vs A-pose). Hips translation scaled by the hip heights. Bone map from
// assets/stage_assets.json ("retarget"): same Mixamo names without the prefix, except the spine order.
//
// Runtime: people are cloned (SkeletonUtils.clone, shared geometry / materials) only within ~170 m of the
// camera, LOD0 within 32 m, LOD1 beyond; animated at full rate within 70 m, every 3rd frame beyond,
// frozen past 120 m. When the car comes close they cheer / clap / wave / point and turn their heads to it.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';

const BASE = new URL('../../assets/characters/', import.meta.url).href;
const loader = new GLTFLoader();
export const TYPES = ['spectator_man', 'spectator_woman', 'spectator_elderly_man', 'marshal_vest', 'police_officer'];
const IDLE = ['Idle', 'Look Around', 'Talking On Phone', 'Idle'];
const REACT = ['Cheering', 'Clapping', 'Wave', 'Pointing', 'Cheering'];
const MARSHAL_REACT = ['Wave', 'Pointing'];
const SPINE = { Spine: 'Spine02', Spine1: 'Spine01', Spine2: 'Spine', Neck: 'neck', HeadTop_End: 'head_end' };
const PREF_CHILD = { Hips: 'Spine02', LeftHand: 'LeftHandMiddle1', RightHand: 'RightHandMiddle1', Spine: 'neck' };

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

// ---- library (source) --------------------------------------------------------------------------------
let libP = null;
function loadLib() {
  if (!libP) libP = loader.loadAsync(BASE + 'anim_library.glb').then(g => {
    const root = g.scene; root.updateMatrixWorld(true);
    const bones = new Map(); root.traverse(o => { if (o.isBone) bones.set(o.name.replace(/^mixamorig:?/, ''), o); });
    const rest = new Map(); for (const [n, b] of bones) rest.set(n, { q: b.getWorldQuaternion(new THREE.Quaternion()), p: b.getWorldPosition(new THREE.Vector3()) });
    return { root, bones, rest, clips: Object.fromEntries(g.animations.map(a => [a.name, a])), mixer: new THREE.AnimationMixer(root), hipsY: rest.get('Hips').p.y };
  });
  return libP;
}
// target bone name -> library bone name
function srcName(tName, srcBones) {
  for (const [s, t] of Object.entries(SPINE)) if (t === tName) return s;
  return srcBones.has(tName) ? tName : null;
}
// Bake library clips onto a character's skeleton (world-space delta retarget with rest alignment).
function bakeClips(lib, charRoot, names) {
  charRoot.updateMatrixWorld(true);
  const bones = []; charRoot.traverse(o => { if (o.isBone) bones.push(o); });   // parents before children
  const info = bones.map(b => {
    const s = srcName(b.name, lib.bones);
    return { b, s, restQ: b.getWorldQuaternion(new THREE.Quaternion()), restP: b.getWorldPosition(new THREE.Vector3()), restLocal: b.quaternion.clone(), C: new THREE.Quaternion() };
  });
  const byBone = new Map(info.map(i => [i.b, i]));
  // rest alignment: turn the target bone so its rest direction (to its main child) matches the library's
  for (const i of info) {
    if (!i.s) continue;
    const kids = i.b.children.filter(c => c.isBone && byBone.get(c)?.s);
    const kid = kids.find(c => c.name === PREF_CHILD[i.b.name]) || kids[0];
    const par = byBone.get(i.b.parent);
    if (!kid) { if (par?.s) i.C.copy(par.C); continue; }
    const sk = byBone.get(kid).s, ds = _v.copy(lib.rest.get(sk).p).sub(lib.rest.get(i.s).p), dt = _w.copy(byBone.get(kid).restP).sub(i.restP);
    if (ds.lengthSq() < 1e-8 || dt.lengthSq() < 1e-8 || i.b.name === 'Hips') continue;
    i.C.setFromUnitVectors(dt.normalize(), ds.normalize());
  }
  const hips = info.find(i => i.b.name === 'Hips'), hipK = hips ? hips.restP.y / lib.hipsY : 1;
  const hipsParentInv = hips?.b.parent ? new THREE.Matrix4().copy(hips.b.parent.matrixWorld).invert() : new THREE.Matrix4();
  const out = {};
  const W = new Map();
  for (const name of names) {
    const clip = lib.clips[name]; if (!clip) continue;
    const fps = 20, n = Math.max(2, Math.ceil(clip.duration * fps) + 1), times = new Float32Array(n);
    const qv = info.map(() => new Float32Array(n * 4)), pv = new Float32Array(n * 3);
    lib.mixer.stopAllAction(); const a = lib.mixer.clipAction(clip); a.reset().play();
    for (let f = 0; f < n; f++) {
      const t = Math.min(clip.duration, f / fps); times[f] = t;
      lib.mixer.setTime(t); lib.root.updateMatrixWorld(true);
      W.clear();
      info.forEach((i, k) => {
        const pq = W.get(i.b.parent) || (i.b.parent ? i.b.parent.getWorldQuaternion(_q3) : _q3.identity());
        let wq;
        if (i.s) {   // Wt = (animW_s * restW_s^-1) * C * restW_t
          const sb = lib.bones.get(i.s); sb.getWorldQuaternion(_q);
          wq = _q.multiply(_q2.copy(lib.rest.get(i.s).q).invert()).multiply(i.C).multiply(i.restQ).clone();
        } else wq = pq.clone().multiply(i.restLocal);
        W.set(i.b, wq);
        const lq = _q2.copy(pq).invert().multiply(wq).normalize();
        qv[k].set([lq.x, lq.y, lq.z, lq.w], f * 4);
      });
      if (hips) {
        const sp = lib.bones.get('Hips').getWorldPosition(_v).sub(lib.rest.get('Hips').p).multiplyScalar(hipK).add(hips.restP).applyMatrix4(hipsParentInv);
        pv.set([sp.x, sp.y, sp.z], f * 3);
      }
    }
    a.stop();
    const tracks = info.map((i, k) => new THREE.QuaternionKeyframeTrack(i.b.name + '.quaternion', times, qv[k]));
    if (hips) tracks.push(new THREE.VectorKeyframeTrack(hips.b.name + '.position', times, pv));
    out[name] = new THREE.AnimationClip(name, clip.duration, tracks);
  }
  return out;
}

// ---- character types ----------------------------------------------------------------------------------
const types = new Map();
function loadType(type) {
  if (!types.has(type)) types.set(type, Promise.all([loader.loadAsync(BASE + type + '_0.glb'), loader.loadAsync(BASE + type + '_1.glb'), loadLib()]).then(([g0, g1, lib]) => {
    const names = [...new Set([...IDLE, ...REACT, ...MARSHAL_REACT])];
    const prep = g => { g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; if (o.material) { o.material.envMapIntensity = 0.8; } } }); return g.scene; };
    const s0 = prep(g0), s1 = prep(g1);
    return { s0, s1, clips0: bakeClips(lib, s0, names), clips1: bakeClips(lib, s1, names) };
  }));
  return types.get(type);
}
export const preloadPeople = list => Promise.all([...new Set(list)].map(loadType));

// One person: a lazily cloned LOD0 / LOD1 pair, one active at a time.
class Person {
  constructor(spec, T, rnd) {
    Object.assign(this, spec); this.T = T; this.rnd = rnd;
    this.root = new THREE.Group(); this.root.position.set(spec.x, spec.y, spec.z); this.root.rotation.y = spec.yaw;
    const k = 0.94 + rnd() * 0.12; this.root.scale.setScalar(spec.type === 'spectator_elderly_man' ? k * 0.97 : k);
    this.lod = -1; this.objs = [null, null]; this.state = 'idle'; this.react = 0; this.calm = 0; this.look = 0; this.acc = 0;
    this.idle = spec.role === 'marshal' ? 'Idle' : IDLE[(rnd() * IDLE.length) | 0];
    this.cheer = spec.role === 'marshal' ? MARSHAL_REACT[(rnd() * 2) | 0] : REACT[(rnd() * REACT.length) | 0];
    this.phase = rnd() * 10; this.delay = 0.1 + rnd() * 0.6;
  }
  obj(l) {
    if (!this.objs[l]) {
      const src = l ? this.T.s1 : this.T.s0, o = skClone(src), clips = l ? this.T.clips1 : this.T.clips0;
      if (l) o.traverse(m => { if (m.isMesh) m.castShadow = false; });   // far LOD: no shadow pass draw (contact is lost in the cascade anyway)
      const mixer = new THREE.AnimationMixer(o), acts = {};
      for (const [n, c] of Object.entries(clips)) acts[n] = mixer.clipAction(c);
      // three re-uploads every skinned mesh's bone texture on every render (main, mirror) even when the pose did not
      // change; a person far away animates every 3rd frame or not at all. Upload only after a pose change.
      // Meshes of one character bound to the same bones share one skeleton (one bone texture, not one per mesh).
      const skm = [], sks = new Set(); o.traverse(m => { if (m.isSkinnedMesh) skm.push(m); });
      for (let i = 1; i < skm.length; i++) for (let j = 0; j < i; j++) { const a = skm[j].skeleton, b = skm[i].skeleton;
        if (a !== b && a.bones.length === b.bones.length && a.bones.every((x, k) => x === b.bones[k]) && a.boneInverses.every((M, k) => M.equals(b.boneInverses[k]))) { skm[i].skeleton = a; break; } }
      for (const m of skm) sks.add(m.skeleton);
      for (const sk of sks) { const up = sk.update.bind(sk); sk.dirty = true; sk.update = () => { if (sk.dirty) { up(); sk.dirty = false; } }; }
      const bones = {}; o.traverse(b => { if (b.isBone) bones[b.name] = b; });
      const head = bones.Head, neck = bones.neck;
      this.objs[l] = { o, mixer, acts, head, neck, cur: null, headRest: head ? head.getWorldQuaternion(new THREE.Quaternion()) : null, sks: [...sks] };
      this.play(this.objs[l], this.state === 'react' ? this.cheer : this.idle, 0, this.phase);
    }
    return this.objs[l];
  }
  play(L, name, fade = 0.4, t) {
    const a = L.acts[name] || L.acts.Idle; if (!a || L.cur === a) return;
    a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.play(); if (t !== undefined) a.time = t % a.getClip().duration;
    if (L.cur && fade > 0) L.cur.crossFadeTo(a, fade, false); else if (L.cur) L.cur.stop();
    L.cur = a;
  }
  setLod(l, parent) {
    if (l === this.lod) return;
    const prev = this.lod >= 0 ? this.objs[this.lod] : null;
    if (prev) this.root.remove(prev.o);
    this.lod = l;
    if (l < 0) { if (this.root.parent) parent.remove(this.root); return; }
    const L = this.obj(l); this.root.add(L.o);
    if (prev?.cur && L.cur) L.cur.time = prev.cur.time % L.cur.getClip().duration;
    if (!this.root.parent) parent.add(this.root);
  }
}

export class Crowd {
  // specs: [{ type, role, x, y, z, yaw, spot }]
  constructor(scene, specs, seed, q) {
    this.scene = scene; this.q = q; this.group = new THREE.Group(); this.group.name = 'people'; scene.add(this.group);
    let s = (seed ^ 0x51ed) >>> 0; const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 >>> 0) / 4294967296);   // visuals only
    this.people = []; this.ready = preloadPeople(specs.map(p => p.type)).then(() => Promise.all(specs.map(async sp => this.people.push(new Person(sp, await loadType(sp.type), rnd))))).then(() => this.warmUp(specs));
    const quest = /quest/i.test(q.name);   // profile name is 'Quest 3'
    this.quest = quest; this.frame = 0; this.near = quest ? 80 : 170; this.lod0 = quest ? 18 : 32;   // Quest: fewer skinned draws
    // at most this many people drawn (nearest first; each is a skinned draw + bone upload), and at most
    // max0 of them at full LOD: the start area alone has ~40 people inside the Quest draw distance
    this.max = quest ? 18 : 60; this.max0 = quest ? 6 : 16; this.rank = [];
    this.carD = 1e9;
  }
  // shader warm-up: one LOD0 and one LOD1 clone of each type, out of sight under the first spot, in the scene
  // while main.js precompiles and for the first few drawn frames (shadow-depth variants), so the first
  // spectator in range does not compile a skinned program mid-drive
  async warmUp(specs) {
    const sp = specs[0]; if (!sp) return;
    this.warm = []; this.warmSeen = 0;
    for (const type of new Set(specs.map(p => p.type))) {
      const T = await loadType(type);
      for (const l of [0, 1]) { const o = skClone(l ? T.s1 : T.s0); if (l) o.traverse(m => { if (m.isMesh) m.castShadow = false; }); o.position.set(sp.x, sp.y - 400, sp.z); this.warm.push(o); }
    }
    let first = null; this.warm[0].traverse(m => { if (!first && m.isSkinnedMesh) first = m; });
    // removed after 3 drawn frames by the renderer itself (Crowd.update does not run while the stage is far away)
    if (first) first.onBeforeRender = () => { if (++this.warmSeen >= 3 && this.warm) { this.group.remove(...this.warm); this.warm = null; } };
    else { this.warm = null; return; }
    this.group.add(...this.warm);
  }
  // cam: camera world position; car: car position (Vector3); dt: s. onCheer(spot) once per spot per pass.
  update(dt, cam, car, carV) {
    this.frame++;
    const near = this.near, R = this.rank; R.length = 0; let made = 0;
    for (const p of this.people) {
      const dx = p.x - cam.x, dz = p.z - cam.z; p.d = Math.sqrt(dx * dx + dz * dz);
      if (p.tree === undefined && p.d <= near) { const c = this.clear ? this.clear(p.x, p.z) : true; if (c !== null) p.tree = c; }   // trunk check once the chunk is live (dressing.js)
      if (p.tree && p.d <= near) R.push(p); else p.setLod(-1, this.group);
    }
    R.sort((a, b) => a.d - b.d);
    for (let i = 0; i < R.length; i++) {
      const p = R[i], d = p.d;
      let l = i >= this.max ? -1 : d < this.lod0 && i < this.max0 ? 0 : 1;
      // at most one new clone (SkeletonUtils.clone + a new bone texture) per frame; the rest keep their LOD a frame longer
      if (l >= 0 && !p.objs[l] && made++ > 0) l = p.lod >= 0 ? p.lod : -1;
      p.setLod(l, this.group);
      if (l < 0) continue;
      // reaction to the car: close and coming, or passing
      const cx = p.x - car.x, cz = p.z - car.z, cd = Math.sqrt(cx * cx + cz * cz), closing = (cx * carV.x + cz * carV.z) > 0;
      const L = p.objs[l];
      if (cd < 75 && (closing || cd < 30) && carV.lengthSq() > 9) { p.react += dt; p.calm = 0; } else { p.calm += dt; }
      if (p.state === 'idle' && p.react > p.delay) { p.state = 'react'; p.play(L, p.cheer, 0.3); }
      else if (p.state === 'react' && p.calm > 3.5 + p.delay * 3) { p.state = 'idle'; p.react = 0; p.play(L, p.idle, 0.8); }
      p.look += ((cd < 90 ? 1 : 0) - p.look) * Math.min(1, dt * 3);
      // animation rate by distance
      p.acc += dt;
      const every = d < (this.quest ? 30 : 70) ? 1 : d < 70 ? 2 : d < 120 ? 3 : 0;   // Quest: 36 Hz animation past 30 m
      if (every && (this.frame % every === 0)) { L.mixer.update(p.acc); p.acc = 0; if (p.look > 0.01 && d < 70) this.headLook(p, L, car); for (const sk of L.sks) sk.dirty = true; }
    }
  }
  // head / neck turn toward the car (additive on the clip, clamped relative to the body)
  headLook(p, L, car) {
    if (!L.head) return;
    p.root.updateMatrixWorld(true);
    const hp = L.head.getWorldPosition(_v), dir = _w.set(car.x - hp.x, car.y + 0.6 - hp.y, car.z - hp.z).normalize();
    const bodyQ = p.root.getWorldQuaternion(_q3);
    const loc = dir.clone().applyQuaternion(_q.copy(bodyQ).invert());
    const yaw = THREE.MathUtils.clamp(Math.atan2(loc.x, loc.z), -1.3, 1.3) * p.look, pitch = THREE.MathUtils.clamp(Math.atan2(-loc.y, Math.hypot(loc.x, loc.z)), -0.5, 0.4) * p.look;
    // current head facing relative to the body, from the clip
    const rel = _q.copy(bodyQ).invert().multiply(L.head.getWorldQuaternion(_q2)).multiply(_q2.copy(L.headRest).invert());   // head turn vs its rest, body frame
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(rel), cy = Math.atan2(f.x, f.z), cp = Math.atan2(-f.y, Math.hypot(f.x, f.z));
    const dy = yaw - cy, dp = pitch - cp;
    for (const [b, k] of [[L.neck, 0.35], [L.head, 0.65]]) {
      if (!b) continue;
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(bodyQ);
      const add = new THREE.Quaternion().setFromAxisAngle(UP, dy * k).multiply(new THREE.Quaternion().setFromAxisAngle(right, dp * k));
      const wq = b.getWorldQuaternion(new THREE.Quaternion()).premultiply(add);
      const pw = b.parent.getWorldQuaternion(new THREE.Quaternion());
      b.quaternion.copy(pw.invert().multiply(wq)); b.updateMatrixWorld(true);
    }
  }
  // people near a point (for the audio crowd beds)
  dispose() { this.scene.remove(this.group); }
}
