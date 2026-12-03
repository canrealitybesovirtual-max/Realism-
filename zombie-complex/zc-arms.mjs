// Guns (Zombie Complex player; was the apartment's): the CQC Glock 17, AKM and AWM (../cqc/models), baked into one held-gun
// frame (grip at HOLD, bore along -z), held in front of the camera on a computer and in the right
// hand in a headset. Hitscan rounds: the nearest of an enemy capsule (three raycast) and the
// complex's colliders (Rapier ray); a hole and a puff of dust where they hit a wall.
// Computer: 1 Glock, 2 AKM, 3 AWM, Q put it away; click fires (hold for the AKM), right button
// aims (AWM: 6x scope, wheel zooms 3-25x), R reloads. Headset: right grip button cycles
// Glock / AKM / AWM / none, trigger fires, A reloads.
// Bake numbers are the old studio range's (measured from the CQC models).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const HOLD = [0, -0.012, 0.02];
const GUNS = {
  g17: { label: 'Glock 17', file: '../cqc/models/g17-glb.glb', bake: { S: 0.113, yb: 1.11, z0: -0.302 },
    parts: (n) => (/frame_0$/.test(n) ? 'body' : /slide_0$/.test(n) ? 'slide' : /^mag_full_g17/.test(n) ? 'mag' : null),
    palm: [0, -0.06, 0.01], muzzle: [0, 0, -0.13], eye: [0, 0.01385, 0.473], cap: 17, rpm: 0, rec: { rise: 0.06, kick: 0.035 },
    snd: ['pistol1'], rate: 1, reload: 1.3, hip: [0.17, -0.18, -0.36], mag: ['glkMagOut1', 'glkMagIn1'], spread: 0.012 },
  akmn: { label: 'AKM', file: '../cqc/models/akmn-glb.glb', bake: { S: 1, yb: 0.085, z0: -0.264 },
    parts: (n) => { const p = n.split('~')[0]; return p === 'mag' || p === 'rounds' ? 'mag' : p === 'ch' ? 'slide' : 'body'; },
    palm: [0, -0.088, 0.004], muzzle: [0, 0, -0.615], eye: [0, 0.047, 0.06], cap: 30, rpm: 600, rec: { rise: 0.018, kick: 0.02 },
    snd: ['ak1', 'ak2', 'ak3', 'ak4', 'ak5'], rate: 1, reload: 2.0, hip: [0.15, -0.17, -0.26], mag: ['akMagOut1', 'akMagIn1'], spread: 0.02 },
  awp: { label: 'AWM', file: '../cqc/models/awp-glb.glb', bake: { S: 0.76, yb: 0.111, z0: 0.013 },
    parts: (n) => { const p = n.split('~')[0]; return p === 'mag' || p === 'rounds' ? 'mag' : p === 'bolt' || p === 'shroud' ? 'slide' : 'body'; },
    palm: [0, -0.088, 0.004], muzzle: [0, 0, -0.958], eye: [0, 0.09, 0.12], cap: 5, rpm: 0, bolt: 1.1, rec: { rise: 0.05, kick: 0.06 },
    snd: ['awp1'], rate: 1, reload: 2.2, hip: [0.16, -0.19, -0.2], mag: ['akMagOut2', 'akMagIn1'], spread: 0.04, scope: true },
};
const ORDER = ['g17', 'akmn', 'awp'];
const TRAVEL = { g17: 0.045, akmn: 0.11, awp: 0.085 };   // slide / charging handle / bolt travel (m)

export function createArms({ scene, camera, renderer, rig, player, hub, enemies }) {
  const tpl = {}, state = { cur: null, rounds: {}, aim: 0, mag: 6, reloading: 0, nextShot: 0, kick: 0, trigger: false };
  const holder = new THREE.Group(); camera.add(holder);           // computer: in front of the eye
  const loader = new GLTFLoader();
  const hold = (d, a) => new THREE.Vector3(a[0] - d.palm[0] + HOLD[0], a[1] - d.palm[1] + HOLD[1], a[2] - d.palm[2] + HOLD[2]);
  function toFloat(g) {
    for (const n of ['position', 'normal', 'uv']) {
      const a = g.attributes[n]; if (!a || (a.array instanceof Float32Array && !a.normalized && !a.isInterleavedBufferAttribute)) continue;
      const out = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c);
      g.setAttribute(n, new THREE.BufferAttribute(out, a.itemSize));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    return g;
  }
  function load(type) {
    if (tpl[type]) return tpl[type];
    const d = GUNS[type], B = d.bake;
    return (tpl[type] = loader.loadAsync(d.file).then((gltf) => {
      const src = gltf.scene; src.updateMatrixWorld(true);
      const D = new THREE.Matrix4().set(-B.S, 0, 0, 0, 0, B.S, 0, -B.S * B.yb, 0, 0, -B.S, B.S * B.z0, 0, 0, 0, 1)
        .premultiply(new THREE.Matrix4().makeTranslation(HOLD[0] - d.palm[0], HOLD[1] - d.palm[1], HOLD[2] - d.palm[2]));
      const obj = new THREE.Group(), _m = new THREE.Matrix4();
      let eye = hold(d, d.eye);
      src.traverse((o) => {
        if (!o.isMesh) return;
        const part = d.parts(o.name); if (!part) return;
        const g = toFloat(o.geometry.clone()).applyMatrix4(_m.multiplyMatrices(D, o.matrixWorld));
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) { m.side = part === 'mag' ? THREE.DoubleSide : THREE.FrontSide; if (/glass/i.test(m.name || '') || o.name.startsWith('glass')) { m.transparent = true; m.depthWrite = false; } }
        const mesh = new THREE.Mesh(g, o.material); mesh.raycast = () => {}; mesh.userData.part = part; mesh.userData.name = o.name;
        obj.add(mesh);
      });
      if (d.scope) {   // the sight line is the scope axis (rear cluster of the scope glass)
        let y0 = Infinity, y1 = -Infinity, zMax = -Infinity; const zc = hold(d, [0, 0, -0.08]).z;
        obj.children.forEach((m) => { if (!m.userData.name.startsWith('glass')) return; const A = m.geometry.attributes.position; for (let i = 0; i < A.count; i++) { const z = A.getZ(i); if (z > zc) { y0 = Math.min(y0, A.getY(i)); y1 = Math.max(y1, A.getY(i)); zMax = Math.max(zMax, z); } } });
        if (isFinite(zMax)) eye = new THREE.Vector3(0, (y0 + y1) / 2, zMax + 0.085);
      }
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: '#ffd9a0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      flash.position.copy(hold(d, d.muzzle)).add(new THREE.Vector3(0, 0, -0.04)); flash.scale.setScalar(type === 'g17' ? 0.12 : 0.22); flash.visible = false; obj.add(flash);
      // moving parts: the slide / charging handle / bolt (racks along +z) and the magazine (comes out, its top is the magwell)
      const slideG = new THREE.Group(), magG = new THREE.Group();
      for (const m of [...obj.children]) { if (m.userData.part === 'slide') slideG.add(m); else if (m.userData.part === 'mag') magG.add(m); }
      obj.add(slideG, magG);
      const bb = g => new THREE.Box3().setFromObject(g), mb = bb(magG), sbb = bb(slideG);
      const magTop = new THREE.Vector3((mb.min.x + mb.max.x) / 2, mb.max.y, (mb.min.z + mb.max.z) / 2), magSize = mb.getSize(new THREE.Vector3());
      // where the left hand pulls: pistol = the slide's rear serrations, AKM = the charging handle (right side), AWM = the bolt handle
      const handle = type === 'g17' ? new THREE.Vector3(0, (sbb.min.y + sbb.max.y) / 2, sbb.max.z - 0.012) : new THREE.Vector3(sbb.max.x, (sbb.min.y + sbb.max.y) / 2, (sbb.min.z + sbb.max.z) / 2);
      obj.traverse((o) => { o.frustumCulled = false; });
      return { d, obj, eye, muzzle: hold(d, d.muzzle), flash, slideG, magG, magTop, magSize, magCtr: mb.getCenter(new THREE.Vector3()), handle, travel: TRAVEL[type] };
    }));
  }
  const flashTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,250,230,1)'); g.addColorStop(0.25, 'rgba(255,190,90,0.8)'); g.addColorStop(1, 'rgba(255,120,30,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();

  // ---- sound ----------------------------------------------------------------------------------
  let ctx = null; const bufs = {};
  const actx = () => { if (!ctx) { try { ctx = new AudioContext(); } catch (e) { return null; } } if (ctx.state === 'suspended') ctx.resume(); return ctx; };
  function sound(name) {
    if (bufs[name]) return;
    bufs[name] = 1;
    fetch('../cqc/sounds/' + name + '.mp3').then((r) => r.arrayBuffer()).then((a) => actx().decodeAudioData(a)).then((b) => { bufs[name] = b; }).catch(() => { delete bufs[name]; });
  }
  function play(name, rate = 1, gain = 0.8) {
    const c = actx(), b = bufs[name]; if (!c || !b || b === 1) return;
    const s = c.createBufferSource(); s.buffer = b; s.playbackRate.value = rate * (0.97 + Math.random() * 0.06);
    const g = c.createGain(); g.gain.value = gain; s.connect(g).connect(c.destination); s.start();
  }

  // ---- impacts: bullet holes and dust ----------------------------------------------------------
  const holeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(8,7,6,1)'); g.addColorStop(0.28, 'rgba(25,22,20,0.95)'); g.addColorStop(0.45, 'rgba(90,84,76,0.45)'); g.addColorStop(1, 'rgba(120,110,100,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const holeMat = new THREE.MeshBasicMaterial({ map: holeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const holeGeo = new THREE.PlaneGeometry(0.035, 0.035), holes = [];
  for (let i = 0; i < 80; i++) { const m = new THREE.Mesh(holeGeo, holeMat); m.visible = false; m.raycast = () => {}; scene.add(m); holes.push(m); }
  let holeI = 0;
  const dustTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(225,218,205,0.8)'); g.addColorStop(1, 'rgba(225,218,205,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const dusts = [];
  for (let i = 0; i < 16; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, transparent: true, depthWrite: false })); s.visible = false; s.raycast = () => {}; scene.add(s); dusts.push({ s, t: 9, v: new THREE.Vector3() }); }
  let dustI = 0;
  function impact(p, n) {
    const h = holes[holeI++ % holes.length];
    h.position.copy(p).addScaledVector(n, 0.002); h.lookAt(p.clone().add(n)); h.rotateZ(Math.random() * 6.28); h.scale.setScalar(0.8 + Math.random() * 0.5); h.visible = true;
    const u = dusts[dustI++ % dusts.length]; u.s.position.copy(p).addScaledVector(n, 0.03); u.v.copy(n).multiplyScalar(0.5); u.t = 0; u.s.visible = true;
  }

  // ---- shooting ----------------------------------------------------------------------------------
  const ray = new THREE.Raycaster(); ray.far = 300;
  function shoot(origin, dir) {
    let best = null;
    ray.set(origin, dir);
    const eh = ray.intersectObjects(enemies.proxies(), false)[0];
    if (eh) best = { d: eh.distance, fn: () => eh.object.userData.onBulletHit({ dir, point: eh.point }) };
    const R = player.RAPIER, r = new R.Ray(origin, dir);
    const wh = player.world.castRayAndGetNormal(r, 300, true, undefined, undefined, player.body);
    if (wh && (!best || wh.timeOfImpact < best.d)) {
      const p = origin.clone().addScaledVector(dir, wh.timeOfImpact), n = new THREE.Vector3(wh.normal.x, wh.normal.y, wh.normal.z);
      best = { d: wh.timeOfImpact, fn: () => impact(p, n) };
    }
    if (best) best.fn();
  }
  // ---- per-gun state: chamber, magazine in the gun, rounds in it, slide / bolt position, locked open; spare magazines
  const G = {}; for (const k of ORDER) G[k] = { chamber: true, magIn: true, rounds: GUNS[k].cap - 1, slideT: 0, locked: false };
  state.spares = 5;   // full magazines in your pouches (each gun takes its own; refilled by picking up ... later)
  const cur = () => state.cur && tpl[state.cur] && tpl[state.cur].v;
  const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion();
  function fire() {
    const T = cur(); if (!T || state.anim || state.boltT > 0 || state.trans) return;
    const d = T.d, g = G[state.cur];
    if (!g.chamber) { play('dry1', 1, 0.5); state.trigger = false; return; }
    g.chamber = false;
    play(d.snd[Math.floor(Math.random() * d.snd.length)], d.rate * (T.can ? 0.85 : 1), T.can ? 0.22 : 0.75);
    T.flash.visible = !T.can; T.flash.material.rotation = Math.random() * 6.28; state.flashT = 0.045;
    const xr = renderer.xr.isPresenting;
    if (xr) { T.obj.updateMatrixWorld(true); _o.copy(T.muzzleEnd || T.muzzle).applyMatrix4(T.obj.matrixWorld); _d.set(0, 0, -1).transformDirection(T.obj.matrixWorld); }
    else {
      camera.getWorldPosition(_o); camera.getWorldDirection(_d);
      const sp = d.spread * (1 - state.aim);           // hip fire scatters, aimed fire goes to the dot
      _d.x += (Math.random() - 0.5) * sp; _d.y += (Math.random() - 0.5) * sp; _d.z += (Math.random() - 0.5) * sp; _d.normalize();
      player.look.pitch = Math.min(1.45, player.look.pitch + d.rec.rise * (T.comp ? 0.65 : 1) * (0.6 + 0.4 * Math.random()));
      player.look.yaw += (Math.random() - 0.5) * d.rec.rise * 0.4;
    }
    state.kick = 1; state.recoil = Math.min(1.5, (state.recoil || 0) + (state.cur === 'g17' ? 0.5 : state.cur === 'awp' ? 1.2 : 0.7));
    shoot(_o, _d);
    if (d.bolt) {   // bolt action: worked by hand (computer: automatic after 0.35 s)
      state.boltT = d.bolt; state.boltAuto = !xr;
    } else if (g.magIn && g.rounds > 0) { g.rounds--; g.chamber = true; state.cycle = 1; }   // the slide cycles, the next round goes in
    else if (state.cur === 'g17') g.locked = true;   // empty: the slide locks back
    else state.cycle = 1;
    if (xr) pulse(0.8, 40);
  }
  // ---- dropped magazines: real rigid bodies (Rapier), gone after 40 s, at most 10
  const drops = [];
  function magClone(T) { const grp = new THREE.Group(); for (const m of T.magG.children) { const c = new THREE.Mesh(m.geometry, m.material); c.raycast = () => {}; c.position.copy(T.magCtr).negate(); grp.add(c); } return grp; }   // origin = the magazine's centre
  function dropMag(T, pos, quat, vel) {
    const grp = magClone(T), R = player.RAPIER;
    const b = player.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setRotation(quat).setLinvel(vel.x, vel.y, vel.z).setAngvel({ x: (Math.random() - 0.5) * 4, y: (Math.random() - 0.5) * 4, z: (Math.random() - 0.5) * 4 }));
    player.world.createCollider(R.ColliderDesc.cuboid(T.magSize.x / 2, T.magSize.y / 2, T.magSize.z / 2).setDensity(900).setFriction(0.8).setRestitution(0.15), b);
    scene.add(grp); drops.push({ grp, b, t: 0 }); if (drops.length > 10) killDrop(drops.shift());
  }
  const dropFromGun = (T, vel) => { T.obj.updateMatrixWorld(true); dropMag(T, T.obj.localToWorld(T.magCtr.clone()), T.obj.getWorldQuaternion(new THREE.Quaternion()), vel); };
  function killDrop(D) { D.grp.removeFromParent(); try { player.world.removeRigidBody(D.b); } catch (e) {} }
  // ---- a magazine in your left hand (reloads)
  let handMag = null;
  // ---- reload / rack: timelines that move your left hand (computer); the headset does them by hand
  const ease = t => t * t * (3 - 2 * t);
  function reload() {
    const T = cur(); if (!T || state.anim || renderer.xr.isPresenting) return;
    const g = G[state.cur]; if (g.magIn && g.rounds >= T.d.cap - (g.chamber ? 1 : 0) && !g.locked) return;
    if (state.spares <= 0) { play('dry1', 0.8, 0.4); return; }
    state.anim = { kind: 'reload', t: 0, rack: !g.chamber, ev: {} };
  }
  function rack() { const T = cur(); if (!T || state.anim || renderer.xr.isPresenting || T.d.bolt) return; state.anim = { kind: 'rack', t: 0, ev: {} }; }
  function doRack(T) {   // the slide / handle goes back and home: a chambered round flies out, the next one goes in
    const g = G[state.cur];
    if (g.chamber) { g.chamber = false; play('pickup1', 1.6, 0.3); }
    if (g.magIn && g.rounds > 0) { g.rounds--; g.chamber = true; }
    g.locked = false; play(state.cur === 'g17' ? 'glkRackFwd1' : 'akRackFwd1', 1, 0.6);
  }
  // ---- carrying: every gun lives on your body when not in your hands (zc-player.mjs carry: Glock in the right-hip holster,
  // AKM slung across the chest, AWM on your back); drawing / putting away moves it between there and your hand (0.35 s)
  let carryAt = null;   // (type, outPos, outQuat) world, set by the player body
  const TR = 0.35;
  function preload() { for (const k of ORDER) { GUNS[k].snd.forEach(sound); GUNS[k].mag.forEach(sound); load(k).then(v => { tpl[k].v = v; }); }
    ['dry1', 'smgBoltBack', 'smgBoltFwd', 'pickup1', 'glkRackBack1', 'glkRackFwd1', 'akRackBack1', 'akRackFwd1'].forEach(sound); }
  function equip(type) {
    if (state.trans) { state.next = type; return; }
    if (handMag) { handMag.removeFromParent(); handMag = null; } state.anim = null; L.mode = null;
    if (state.cur && type !== state.cur) { state.trans = { dir: -1, t: 0 }; state.next = type; play('pickup1', 0.9, 0.4); return; }   // put the current one away first
    if (!type || type === state.cur) return;
    const v = tpl[type] && tpl[type].v; if (!v) { load(type).then(w => { tpl[type].v = w; equip(type); }); return; }
    state.cur = type; state.aim = 0; state.trans = { dir: 1, t: 0 }; place(); play('pickup1', 1, 0.5); hud();
  }
  function place() {
    const T = cur(); if (!T) return;
    if (renderer.xr.isPresenting && grip) grip.add(T.obj); else holder.add(T.obj);
  }
  const _cp = new THREE.Vector3(), _cq = new THREE.Quaternion(), _pm = new THREE.Matrix4(), _cm = new THREE.Matrix4(), _cs = new THREE.Vector3(1, 1, 1);
  function carryTick(dt) {
    // guns on the body
    for (const k of ORDER) { const v = tpl[k] && tpl[k].v; if (!v || k === state.cur) continue;
      if (v.obj.parent !== scene) { scene.add(v.obj); v.obj.rotation.set(0, 0, 0); v.obj.visible = true; v.slideG.position.z = 0; }
      if (carryAt) { carryAt(k, v.obj.position, v.obj.quaternion); v.magG.visible = G[k].magIn; } else v.obj.visible = false; }
    // drawing / putting away: blend the gun's pose in the hand with its carry pose
    const T = cur(); if (!state.trans || !T || !carryAt) { if (state.trans && !T) state.trans = null; return; }
    const tr = state.trans; tr.t += dt; let k = ease(Math.min(1, tr.t / TR)); if (tr.dir < 0) k = 1 - k;
    carryAt(state.cur, _cp, _cq); T.obj.parent.updateMatrixWorld(true); _pm.copy(T.obj.parent.matrixWorld).invert();
    _cm.compose(_cp, _cq, _cs).premultiply(_pm); _cm.decompose(_cp, _cq, _cs);
    T.obj.position.lerpVectors(_cp, T.obj.position, k); T.obj.quaternion.slerpQuaternions(_cq, T.obj.quaternion, k);
    if (tr.t >= TR) { state.trans = null; if (tr.dir < 0) { const nx = state.next; state.cur = null; state.next = null; hud(); if (nx) equip(nx); } }
  }
  preload();

  // ---- attachments (the CQC gunsmith parts: cqc/models/att/*.glb, origins on the mating face, front -z, metres)
  // slots per gun: muzzle device on the muzzle, optic on top (Glock: on the slide, rides with it), weapon light under the bore
  // (the torch moves onto it). Effects: a can = quiet report, no flash; a comp = less muzzle rise; a flash hider = small flash.
  // Optics move the sight line (desktop aim) to their window. Choices kept in localStorage zc.att.v1. Gunsmith panel: G.
  const SLOTS = {
    g17: { muzzle: [null, ['g17', 'comp'], ['g17', 'canSB100'], ['g17', 'canMD3']], optic: [null, ['g17', 'dot']], light: [null, 'light'] },
    akmn: { muzzle: [null, ['akm', 'fh'], ['akm', 'comp'], ['akm', 'ats5']], optic: [null, ['akm', 'dot'], ['akm', 'holo'], ['akm', 'x2']], light: [null, 'light'] },
    awp: { muzzle: [null, ['akm', 'ats5']], optic: [null], light: [null] } };
  const ATT_NAME = { comp: 'compensator', canSB100: 'compact can', canMD3: 'can (MD3)', fh: 'flash hider', ats5: 'suppressor (ATS-5)', dot: 'red dot', holo: 'holographic', x2: '2x prism', light: 'weapon light' };
  let attSel = {}; try { attSel = JSON.parse(localStorage.getItem('zc.att.v1') || '{}'); } catch (e) {}
  for (const k of ORDER) attSel[k] = Object.assign({ muzzle: 0, optic: 0, light: 0 }, attSel[k] || {});
  const ATT = {}; const attLoad = Promise.all([['g17', '../cqc/models/att/g17-att.glb'], ['akm', '../cqc/models/att/akm-att.glb']].map(([k, f]) => loader.loadAsync(f).then(g => { ATT[k] = {}; g.scene.traverse(o => { if (o.isMesh) ATT[k][o.name] = o; }); }).catch(e => console.warn('att', k, e))));
  const lightProto = (() => { const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.5, metalness: 0.6 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.085, 16), m); body.rotation.x = Math.PI / 2; body.position.z = -0.042; g.add(body);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.017, 0.022, 16), m); head.rotation.x = Math.PI / 2; head.position.z = -0.09; g.add(head);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.017, 16), new THREE.MeshBasicMaterial({ color: 0xfff6dc })); lens.position.z = -0.1015; lens.rotation.y = Math.PI; g.add(lens);
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.014, 0.04), m); clamp.position.set(0, 0.018, -0.03); g.add(clamp); return g; })();
  // a gun's measured top (y of its highest point over a z range) and bottom under the bore, in its held frame
  function topY(T, z0, z1, group) { let y = -Infinity; (group || T.obj).traverse(o => { if (!o.isMesh || o.userData.att) return; const A = o.geometry.attributes.position; for (let i = 0; i < A.count; i++) { const z = A.getZ(i); if (z > z0 && z < z1 && Math.abs(A.getX(i)) < 0.012) y = Math.max(y, A.getY(i)); } }); return y; }
  function botY(T, z0, z1) { let y = Infinity; T.obj.traverse(o => { if (!o.isMesh || o.userData.att || o.parent === T.magG) return; const A = o.geometry.attributes.position; for (let i = 0; i < A.count; i++) { const z = A.getZ(i); if (z > z0 && z < z1 && Math.abs(A.getX(i)) < 0.012) y = Math.min(y, A.getY(i)); } }); return y; }
  async function attApply(type) {
    await attLoad; const T = tpl[type] && await tpl[type]; if (!T) return; const v = T.v || T, S = SLOTS[type], sel = attSel[type];
    v.attG = v.attG || []; for (const m of v.attG) m.removeFromParent(); v.attG = [];
    const add = (spec, parent, pos) => { if (!spec) return null; let o; if (spec === 'light') o = lightProto.clone(); else { const src = ATT[spec[0]] && ATT[spec[0]][spec[1]]; if (!src) return null; o = new THREE.Group(); const m = new THREE.Mesh(src.geometry, src.material); o.add(m);
        if (spec[1] === 'dot' || spec[1] === 'holo') { const gl = ATT[spec[0]][spec[1] === 'dot' ? (spec[0] === 'g17' ? 'dotGlass' : 'dot') : 'holo']; } if (spec[1] === 'ats5' && ATT.akm.ats5Sleeve) o.add(new THREE.Mesh(ATT.akm.ats5Sleeve.geometry, ATT.akm.ats5Sleeve.material)); if (spec[0] === 'g17' && spec[1] === 'dot' && ATT.g17.dotGlass) o.add(new THREE.Mesh(ATT.g17.dotGlass.geometry, ATT.g17.dotGlass.material)); }
      o.traverse(c => { c.userData.att = 1; c.frustumCulled = false; c.raycast = () => {}; }); o.position.copy(pos); parent.add(o); v.attG.push(o); return o; };
    // muzzle: on the bore at the muzzle point
    const mz = S.muzzle[sel.muzzle]; v.can = !!(mz && /can|ats5/.test(mz[1])); v.comp = !!(mz && mz[1] === 'comp'); v.fh = !!(mz && mz[1] === 'fh');
    const mo = add(mz, v.obj, v.muzzle.clone()); v.muzzleEnd = mo ? v.muzzle.clone().add(new THREE.Vector3(0, 0, -new THREE.Box3().setFromObject(mo).getSize(new THREE.Vector3()).z)) : v.muzzle.clone();
    v.flash.position.copy(v.muzzleEnd).add(new THREE.Vector3(0, 0, -0.03)); v.flash.scale.setScalar((type === 'g17' ? 0.12 : 0.22) * (v.fh ? 0.5 : v.comp ? 1.2 : 1));
    // optic: Glock on the slide's top rear (rides with the slide); AKM on the dust cover's rear; the sight line goes through its window
    const op = S.optic[sel.optic]; v.eyeOpt = null;
    if (op) { const zr = HOLD[2] - 0.02, onSlide = type === 'g17', y = onSlide ? topY(v, zr - 0.06, zr, v.slideG) : topY(v, v.eye.z - 0.2, v.eye.z - 0.08);
      const pz = onSlide ? zr - 0.03 : v.eye.z - 0.14, o = add(op, onSlide ? v.slideG : v.obj, new THREE.Vector3(0, y, pz));
      if (o) { const win = op[1] === 'holo' ? [0, 0.0387, -0.033] : op[1] === 'x2' ? [0, 0.0198, 0.036] : onSlide ? [0, 0.014, -0.012] : [0, 0.0198, -0.0127]; v.eyeOpt = new THREE.Vector3(0, y + win[1], pz + win[2] + (op[1] === 'x2' ? 0.06 : 0.25)); } }
    // light: under the bore, a third of the way back from the muzzle
    v.lightO = null; if (S.light[sel.light]) { const lz = type === 'g17' ? v.muzzle.z + 0.06 : v.muzzle.z * 0.55 + HOLD[2] * 0.45, y = botY(v, lz - 0.02, lz + 0.02); v.lightO = add('light', v.obj, new THREE.Vector3(0, (isFinite(y) ? y : -0.03) - 0.02, lz + 0.05)); }
    try { localStorage.setItem('zc.att.v1', JSON.stringify(attSel)); } catch (e) {}
  }
  for (const k of ORDER) attApply(k);
  function attSet(type, slot, i) { attSel[type][slot] = i; attApply(type); play('pickup1', 1.4, 0.4); }
  // gunsmith panel (computer): G
  const smith = document.createElement('div');
  smith.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);min-width:420px;background:rgba(14,15,16,0.94);color:#ddd;font:14px system-ui,sans-serif;padding:16px 18px;border:1px solid #3a3d40;border-radius:6px;z-index:20;display:none';
  document.body.appendChild(smith);
  function smithDraw() { const t = state.cur || 'g17'; const S = SLOTS[t];
    smith.innerHTML = `<div style="font-weight:700;font-size:16px;margin-bottom:8px">Gunsmith · ${GUNS[t].label}</div>` + ORDER.map(k => `<button data-g="${k}" style="margin:0 6px 10px 0;padding:4px 10px;background:${k === t ? '#5b6' : '#2a2d30'};color:#eee;border:0;border-radius:4px;cursor:pointer">${GUNS[k].label}</button>`).join('') +
      Object.entries(S).map(([slot, opts]) => `<div style="margin:8px 0 4px;color:#9aa">${slot}</div>` + opts.map((o, i) => `<button data-s="${slot}" data-i="${i}" style="margin:2px 6px 2px 0;padding:5px 10px;background:${attSel[t][slot] === i ? '#d8a23a' : '#2a2d30'};color:${attSel[t][slot] === i ? '#111' : '#eee'};border:0;border-radius:4px;cursor:pointer">${o ? ATT_NAME[o === 'light' ? 'light' : o[1]] : 'none'}</button>`).join('')).join('') +
      '<div style="margin-top:12px;color:#889;font-size:12px">G or Esc closes · click the view to carry on</div>';
    smith.dataset.t = t; }
  smith.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const t = smith.dataset.t;
    if (b.dataset.g) { if (state.cur !== b.dataset.g) equip(b.dataset.g); smith.dataset.t = b.dataset.g; setTimeout(smithDraw, 50); return; }
    attSet(t, b.dataset.s, +b.dataset.i); smithDraw(); });
  addEventListener('keydown', e => { if (e.code === 'KeyG' && !renderer.xr.isPresenting) { const open = smith.style.display === 'none'; smith.style.display = open ? 'block' : 'none'; if (open) { smithDraw(); document.exitPointerLock && document.exitPointerLock(); } } else if (e.code === 'Escape') smith.style.display = 'none'; });


  // ---- input ----------------------------------------------------------------------------------
  const desk = () => document.pointerLockElement && !renderer.xr.isPresenting;
  addEventListener('keydown', (e) => {
    if (!desk() || e.repeat || e.shiftKey) return;
    const i = { Digit1: 0, Digit2: 1, Digit3: 2 }[e.code];
    if (i !== undefined) equip(state.cur === ORDER[i] ? null : ORDER[i]);
    else if (e.code === 'KeyQ') equip(null);   // back in its holster / on its sling
    else if (e.code === 'KeyR') reload();
    else if (e.code === 'KeyV') rack();
  });
  addEventListener('mousedown', (e) => {
    if (!desk()) return;
    if (e.button === 0 && state.cur && !hub.aimed()) { state.trigger = true; fire(); }
    if (e.button === 2) state.aimHeld = true;
  });
  addEventListener('mouseup', (e) => { if (e.button === 0) state.trigger = false; if (e.button === 2) state.aimHeld = false; });
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('wheel', (e) => { if (desk() && state.cur === 'awp' && state.aim > 0.5) state.mag = Math.max(3, Math.min(25, state.mag * (e.deltaY > 0 ? 0.85 : 1.18))); });

  // headset: the right hand's grip space holds the gun (right grip cycles guns), trigger fires, A drops the magazine,
  // B releases a locked slide; the left hand takes a magazine from the pouch on your left hip, pushes it into the magwell,
  // grabs the slide / charging handle / bolt and pulls it back to rack, or holds the handguard
  let grip = null, gripL = null, ctrlR = null, ctrlL = null, ctrlI = -1, gpPrev = {};
  const L = { mode: null, start: new THREE.Vector3(), t0: 0 };   // left hand: null | 'mag' | 'rack' | 'guard'
  const grips = [];
  for (let i = 0; i < 2; i++) {
    const g = renderer.xr.getControllerGrip(i), c = renderer.xr.getController(i);
    rig.add(g); grips.push(g);
    c.addEventListener('connected', (ev) => { if (ev.data.handedness === 'right') { grip = g; ctrlR = ev.data; ctrlI = i; place(); } else { gripL = g; ctrlL = ev.data; } });
    c.addEventListener('selectstart', () => { if (i === ctrlI && state.cur && !hub.aimed(i)) { state.trigger = true; fire(); } });
    c.addEventListener('selectend', () => { if (i === ctrlI) state.trigger = false; });
    c.addEventListener('squeezestart', () => { if (i === ctrlI) rightGrab(g); else leftGrab(g); });
    c.addEventListener('squeezeend', () => { if (i === ctrlI) { if (state.cur) equip(null); } else leftLet(g); });
  }
  const _w = new THREE.Vector3(), _w2 = new THREE.Vector3();
  function rightGrab(g) {   // the gun whose holster / sling spot your right hand closes on (within 25 cm)
    if (!carryAt || state.cur) return; g.getWorldPosition(_w); let best = 0.25, k = null;
    for (const t of ORDER) { if (!(tpl[t] && tpl[t].v)) continue; carryAt(t, _w2, _cq); const d = _w.distanceTo(_w2); if (d < best) { best = d; k = t; } }
    if (k) { equip(k); pulse(0.4, 20); }
  }
  function leftGrab(g) {
    const T = cur(); g.getWorldPosition(_w);
    if (pouch && _w.distanceTo(pouch) < 0.16 && state.spares > 0 && !handMag) { state.spares--; if (T) { handMag = magClone(T); g.add(handMag); handMag.position.set(0, -0.02, -0.03); } L.mode = 'mag'; pulseL(0.4, 20); play('pickup1', 1.2, 0.4); return; }
    if (!T) return;
    T.obj.updateMatrixWorld(true);
    if (_w.distanceTo(_w2.copy(T.handle).applyMatrix4(T.obj.matrixWorld)) < 0.1) { L.mode = 'rack'; L.start.copy(_w); pulseL(0.3, 15); return; }
    const guard = _w2.set(0, T.muzzle.y - 0.045, T.muzzle.z * 0.5 + HOLD[2] * 0.5).applyMatrix4(T.obj.matrixWorld);
    if (_w.distanceTo(guard) < 0.16 || (state.cur === 'g17' && _w.distanceTo(_w2.set(0, HOLD[1], HOLD[2]).applyMatrix4(T.obj.matrixWorld)) < 0.14)) L.mode = 'guard';
  }
  function leftLet(g) {
    const T = cur();
    if (L.mode === 'mag' && handMag) { if (T) dropMag(T, handMag.getWorldPosition(new THREE.Vector3()), handMag.getWorldQuaternion(new THREE.Quaternion()), new THREE.Vector3()); handMag.removeFromParent(); handMag = null; }   // let go of a magazine: it falls
    if (L.mode === 'rack' && T) { const gg = G[state.cur]; if (gg.slideT > 0.85) { doRack(T); if (T.d.bolt) state.boltT = 0; } gg.slideT = 0; }
    L.mode = null;
  }
  renderer.xr.addEventListener('sessionstart', place);
  renderer.xr.addEventListener('sessionend', place);
  function pulse(k, ms) { const a = ctrlR && ctrlR.gamepad && ctrlR.gamepad.hapticActuators && ctrlR.gamepad.hapticActuators[0]; if (a && a.pulse) a.pulse(k, ms); }
  function pulseL(k, ms) { const a = ctrlL && ctrlL.gamepad && ctrlL.gamepad.hapticActuators && ctrlL.gamepad.hapticActuators[0]; if (a && a.pulse) a.pulse(k, ms); }
  let pouch = null;   // world position of the magazine pouch (the player body sets it each frame: setPouch)

  // ---- HUD and scope ----------------------------------------------------------------------------
  const hudEl = document.createElement('div');
  hudEl.style.cssText = 'position:fixed;right:16px;bottom:64px;font:600 14px system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000;pointer-events:none;text-align:right;z-index:6';
  document.body.appendChild(hudEl);
  const scopeEl = document.createElement('div');
  scopeEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;display:none;z-index:4;background:radial-gradient(circle at 50% 50%, transparent 0 38vmin, #000 38.5vmin)';
  scopeEl.innerHTML = '<svg style="position:absolute;left:50%;top:50%;width:76vmin;height:76vmin;transform:translate(-50%,-50%)" viewBox="-100 -100 200 200"><g stroke="#000" stroke-width="0.6" fill="#000"><line x1="-100" y1="0" x2="-4" y2="0"/><line x1="4" y1="0" x2="100" y2="0"/><line x1="0" y1="-100" x2="0" y2="-4"/><line x1="0" y1="4" x2="0" y2="100"/>' +
    [-40, -30, -20, -10, 10, 20, 30, 40].map((v) => `<circle cx="${v}" cy="0" r="1"/><circle cx="0" cy="${v}" r="1"/>`).join('') + '</g></svg>';
  document.body.appendChild(scopeEl);
  let hudText = '';
  function hud() {
    const g = state.cur && G[state.cur], t = state.cur ? `${GUNS[state.cur].label} · ${g.magIn ? g.rounds : '-'}+${g.chamber ? 1 : 0} · mags ${state.spares}${g.locked ? ' · locked open' : ''}` : (document.pointerLockElement ? '1 Glock · 2 AKM · 3 AWM' : '');
    if (t !== hudText) { hudText = t; hudEl.textContent = t; }
  }
  const baseFov = camera.fov;

  // ---- per frame --------------------------------------------------------------------------------
  const hipV = new THREE.Vector3(), adsV = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _gq = new THREE.Quaternion();
  // left-hand points in the gun's frame (world each frame): handguard / pistol cup, magazine bottom, slide handle
  const P = {
    guard: (T, out) => state.cur === 'g17' ? out.set(HOLD[0] - 0.035, HOLD[1] - 0.045, HOLD[2]) : out.set(0, T.muzzle.y - 0.045, T.muzzle.z * 0.5 + HOLD[2] * 0.5),
    well: (T, out) => out.copy(T.magCtr).add(_b.set(0, -T.magSize.y * 0.5, 0)),
    under: (T, out) => out.copy(T.magCtr).add(_b.set(0, -T.magSize.y * 0.5 - 0.1, 0.03)),
    handle: (T, out) => out.copy(T.handle).add(_b.set(state.cur === 'g17' ? 0 : 0.02, 0, G[state.cur].slideT * T.travel)),
  };
  const toW = (T, f) => { const v = f(T, new THREE.Vector3()); return T.obj.localToWorld(v); };
  // timelines: [time, where] (where: a P key or 'pouch'), events at times
  const TL = {
    reload: (a) => [[0, 'guard'], [0.3, 'well'], [0.65, 'pouch'], [1.0, 'under'], [1.15, 'well'], ...(a.rack ? [[1.4, 'handle'], [1.6, 'handle'], [1.85, 'guard']] : [[1.4, 'guard']])],
    rack: () => [[0, 'guard'], [0.25, 'handle'], [0.45, 'handle'], [0.7, 'guard']],
  };
  function animTick(T, dt) {
    const a = state.anim, g = G[state.cur]; a.t += dt; const key = TL[a.kind](a), end = key[key.length - 1][0];
    const ev = (t, f) => { if (a.t >= t && !a.ev[t]) { a.ev[t] = 1; f(); } };
    if (a.kind === 'reload') {
      ev(0.3, () => { if (g.magIn) { dropFromGun(T, _a.set(0, -0.5, 0)); g.magIn = false; } play(T.d.mag[0], 1, 0.6); });
      ev(0.65, () => { state.spares--; handMag = magClone(T); scene.add(handMag); play('pickup1', 1.3, 0.3); });
      ev(1.15, () => { if (handMag) { handMag.removeFromParent(); handMag = null; } g.magIn = true; g.rounds = T.d.cap; play(T.d.mag[1], 1, 0.6); });
      if (a.rack) { ev(1.4, () => play(state.cur === 'g17' ? 'glkRackBack1' : 'akRackBack1', 1, 0.6)); ev(1.6, () => doRack(T)); g.slideT = a.t > 1.4 && a.t < 1.6 ? ease((a.t - 1.4) / 0.2) : 0; }
    } else { ev(0.25, () => play(state.cur === 'g17' ? 'glkRackBack1' : 'akRackBack1', 1, 0.6)); ev(0.45, () => doRack(T)); g.slideT = a.t > 0.25 && a.t < 0.45 ? ease((a.t - 0.25) / 0.2) : 0; }
    // left hand between keyframes
    let k = 0; while (k + 1 < key.length && key[k + 1][0] <= a.t) k++;
    const at = w => w === 'pouch' ? (pouch ? _b.copy(pouch) : toW(T, P.guard)) : toW(T, P[w]);
    const A = at(key[k][1]).clone(), B = k + 1 < key.length ? at(key[k + 1][1]) : A;
    const u = k + 1 < key.length ? ease(Math.min(1, (a.t - key[k][0]) / (key[k + 1][0] - key[k][0]))) : 1;
    state.Lw.copy(A).lerp(B, u);
    if (handMag) { handMag.position.copy(state.Lw).add(_a.set(0, 0.06, 0)); handMag.quaternion.copy(T.obj.getWorldQuaternion(_gq)); }
    if (a.t >= end) { state.anim = null; g.slideT = 0; }
  }
  state.Lw = new THREE.Vector3();
  function update(dt, now) {
    const T = cur(), g = state.cur && G[state.cur], xr = renderer.xr.isPresenting;
    for (let i = drops.length - 1; i >= 0; i--) { const D = drops[i]; D.t += dt; const p = D.b.translation(), q = D.b.rotation(); D.grp.position.set(p.x, p.y, p.z); D.grp.quaternion.set(q.x, q.y, q.z, q.w); if (D.t > 40) { killDrop(D); drops.splice(i, 1); } }
    if (state.flashT > 0) { state.flashT -= dt; if (state.flashT <= 0 && T) T.flash.visible = false; }
    state.recoil = Math.max(0, (state.recoil || 0) - dt * 5);
    if (T && state.trigger && T.d.rpm && now >= state.nextShot && g.chamber) { fire(); state.nextShot = now + 60 / T.d.rpm; }
    state.kick = Math.max(0, state.kick - dt * 9);
    if (T) {
      // bolt (computer: worked for you), the slide's short cycle after a shot, a locked slide, the magazine shown or not
      if (state.boltT > 0) { state.boltT -= dt; if (xr) state.boltT = 0; else { const t = T.d.bolt - state.boltT; g.slideT = t > 0.3 && t < 0.7 ? Math.sin((t - 0.3) / 0.4 * Math.PI) : 0; if (t > 0.3 && !state.bb) { state.bb = 1; play('smgBoltBack', 0.8, 0.5); } if (state.boltT <= 0) { state.bb = 0; doRack(T); play('smgBoltFwd', 0.8, 0.5); } } }
      state.cycle = Math.max(0, (state.cycle || 0) - dt * 12);
      if (state.anim) animTick(T, dt);
      T.slideG.position.z = T.travel * Math.max(g.slideT, g.locked ? 1 : 0, Math.sin(state.cycle * Math.PI));
      T.magG.visible = g.magIn;
      // headset: A drops the magazine, B releases a locked slide, the left hand racks / inserts
      if (xr) {
        const gp = ctrlR && ctrlR.gamepad, aB = !!(gp && gp.buttons[4] && gp.buttons[4].pressed), bB = !!(gp && gp.buttons[5] && gp.buttons[5].pressed);
        if (aB && !gpPrev.a && g.magIn) { dropFromGun(T, _a.set(0, -0.4, 0)); g.magIn = false; play(T.d.mag[0], 1, 0.6); pulse(0.3, 20); }
        if (bB && !gpPrev.b && g.locked && g.magIn && g.rounds > 0) { g.locked = false; g.rounds--; g.chamber = true; play('glkRackFwd1', 1, 0.6); pulse(0.4, 25); }
        gpPrev.a = aB; gpPrev.b = bB;
        if (L.mode === 'rack' && gripL) { T.obj.updateMatrixWorld(true); gripL.getWorldPosition(_a).sub(L.start); const back = _b.set(0, 0, 1).transformDirection(T.obj.matrixWorld); const was = g.slideT;
          g.slideT = Math.max(0, Math.min(1, _a.dot(back) / T.travel)); if (g.slideT > 0.85 && was <= 0.85) { play(state.cur === 'g17' ? 'glkRackBack1' : 'akRackBack1', 1, 0.6); pulseL(0.5, 25); } }
        if (L.mode === 'mag' && handMag && !g.magIn) { T.obj.updateMatrixWorld(true); const top = handMag.localToWorld(_a.set(0, T.magSize.y / 2, 0)), well = T.obj.localToWorld(_b.copy(T.magTop));
          if (top.distanceTo(well) < 0.07) { handMag.removeFromParent(); handMag = null; L.mode = null; g.magIn = true; g.rounds = T.d.cap; play(T.d.mag[1], 1, 0.6); pulseL(0.6, 30); pulse(0.3, 20); } }
      }
    }
    const aimT = T && !xr && state.aimHeld && !state.anim ? 1 : 0;
    state.aim += (aimT - state.aim) * Math.min(1, dt * 12);
    let fov = baseFov;
    if (T && !xr) {
      hipV.fromArray(T.d.hip); adsV.copy(T.eyeOpt || T.eye).negate();
      T.obj.position.lerpVectors(hipV, adsV, state.aim);
      T.obj.position.z += state.kick * T.d.rec.kick;
      const rl = state.anim && state.anim.kind === 'reload' ? Math.sin(Math.min(1, state.anim.t / 1.6) * Math.PI) : 0;   // reload: gun comes in, magwell turned to you
      T.obj.position.y -= rl * 0.06; T.obj.position.x -= rl * 0.04;
      T.obj.rotation.set(state.kick * T.d.rec.rise * 1.2 + rl * 0.25, rl * 0.3, rl * 0.45);
      const scoped = T.d.scope && state.aim > 0.85;
      scopeEl.style.display = scoped ? 'block' : 'none';
      T.obj.visible = !scoped;
      fov = scoped ? 2 * Math.atan(Math.tan(baseFov * Math.PI / 360) / state.mag) * 180 / Math.PI : baseFov - state.aim * (T.d.scope ? 0 : 14);
    } else { scopeEl.style.display = 'none'; if (T) { T.obj.position.set(0, 0, state.kick * T.d.rec.kick); T.obj.rotation.set(state.kick * 0.1, 0, 0); T.obj.visible = true; } }
    if (!xr && Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    carryTick(dt);
    if (torchRef) { const want = T && T.lightO && !state.trans ? T.lightO : torchRef.userData.home;   // the torch rides on the weapon light
      if (want && torchRef.parent !== want) { want.add(torchRef, torchRef.target); if (want === torchRef.userData.home) { torchRef.position.copy(torchRef.userData.hp); torchRef.target.position.copy(torchRef.userData.tp); } else { torchRef.position.set(0, 0, -0.105); torchRef.target.position.set(0, 0, -1.1); } } }
    hud();
  }
  // where your hands go: R on the grip, L on the handguard / cupping (fitted), or free (reload / rack / your left controller)
  const _hR = new THREE.Vector3(), _hL = new THREE.Vector3(), _lq = new THREE.Quaternion(), HANDS = { R: _hR, L: _hL, q: new THREE.Quaternion(), kind: 'rifle', trig: 0, Lfit: true, Lq: null };
  function hands() {
    const T = cur(); if (!T || !T.obj.parent || !T.obj.visible) return null;
    T.obj.updateMatrixWorld(true); T.obj.getWorldQuaternion(HANDS.q); HANDS.kind = state.cur === 'g17' ? 'pistol' : 'rifle'; HANDS.trig = state.trigger ? 1 : 0;
    _hR.set(HOLD[0], HOLD[1], HOLD[2]); T.obj.localToWorld(_hR);
    if (state.anim) { _hL.copy(state.Lw); HANDS.Lfit = false; HANDS.Lq = null; }
    else if (renderer.xr.isPresenting && L.mode !== 'guard') { if (!gripL) return HANDS.L = null, HANDS; gripL.getWorldPosition(_hL); HANDS.Lfit = false; HANDS.Lq = gripL.getWorldQuaternion(_lq); }
    else { P.guard(T, _hL); T.obj.localToWorld(_hL); HANDS.Lfit = true; HANDS.Lq = null; }
    HANDS.L = _hL; HANDS.Lmag = !!handMag; return HANDS;
  }
  let torchRef = null;
  const setPouch = v => { pouch = v; }, setCarry = f => { carryAt = f; }, setTorch = t => { torchRef = t; t.userData.home = t.parent; t.userData.hp = t.position.clone(); t.userData.tp = t.target.position.clone(); }, setTorchHome = () => { if (torchRef) { torchRef.userData.home = torchRef.parent; torchRef.userData.hp = torchRef.position.clone(); torchRef.userData.tp = torchRef.target.position.clone(); } };
  return { update, equip, reload, rack, fire, state, GUNS, hands, setPouch, setCarry, setTorch, setTorchHome, G, attSet, SLOTS };
}
