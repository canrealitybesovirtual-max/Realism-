// Bakes the Mixamo "Not So Scary Zombie Pack" (FBX, X Bot + 24 clips) into models/npc/zanim.json + zanim.bin for zc-npc.mjs.
// node tools/bake_zanim.mjs <folder with the FBX files> [player]
// (player: the Mixamo Pro Rifle Pack locomotion -> models/npc/panim.*, for the player body, zc-player.mjs)   (run where three@0.170 is installed; r170 FBXLoader needs the Mixamo
// footer patch noted in cqc's tools/bake_mocap.mjs). Units: metres in the X Bot's own size (1.82 m to the head top).
// Per clip: 30 fps, local bone quaternions as int16 (x 32767), hips position (m). Root motion over the ground is taken out
// (linear drift of the hips from the first to the last frame), so every clip plays standing in place.
import fs from 'fs'; import path from 'path'; import * as THREE from 'three'; import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
const dir = process.argv[2], out = new URL('../models/npc/', import.meta.url).pathname, L = new FBXLoader();
const load = f => { const b = fs.readFileSync(path.join(dir, f)); return L.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); };
const X = load('X Bot.fbx'); const bones = []; X.traverse(n => { if (n.isBone && !bones.find(b => b.name === n.name)) bones.push(n); });
const idx = new Map(bones.map((b, i) => [b.name, i]));
const J = { fps: 30, bones: bones.map(b => ({ n: b.name.replace('mixamorig', ''), p: idx.has(b.parent && b.parent.name) ? idx.get(b.parent.name) : -1,
  t: b.position.toArray().map(v => +(v * 0.01).toFixed(5)), q: b.quaternion.toArray().map(v => +v.toFixed(6)) })), clips: [] };
const NAMES = {   // file -> short label shown over the NPC
  'zombie idle.fbx': 'idle', 'zombie idle (2).fbx': 'idle 2', 'zombie idle (3).fbx': 'idle 3', 'zombie idle (4).fbx': 'idle 4', 'zombie scratch idle.fbx': 'scratch idle',
  'zombie agonizing.fbx': 'agonizing', 'zombie turn.fbx': 'turn', 'zombie transition.fbx': 'transition', 'zombie transition (2).fbx': 'transition 2',
  'walking.fbx': 'walk', 'walking (2).fbx': 'walk 2', 'zombie running.fbx': 'run', 'zombie stumbling.fbx': 'stumble and fall',
  'zombie attack.fbx': 'attack', 'zombie punching.fbx': 'punch', 'zombie punching (2).fbx': 'punch 2', 'zombie headbutt.fbx': 'headbutt',
  'zombie kicking.fbx': 'kick', 'zombie kicking (2).fbx': 'kick 2', 'zombie reaction hit.fbx': 'hit reaction', 'zombie reaction hit (2).fbx': 'hit reaction 2',
  'zombie stand up.fbx': 'stand up', 'zombie stand up (2).fbx': 'stand up 2', 'zombie stand up (3).fbx': 'stand up 3',
  // second batch (uploaded separately)
  'Thriller_Idle.fbx': 'thriller idle', 'Zombie_Scream.fbx': 'scream', 'Zombie_Attack.fbx': 'attack 2', 'Zombie_Neck_Bite.fbx': 'neck bite',
  'Zombie_Reaction_Hit.fbx': 'hit reaction 3', 'Zombie_Crawl.fbx': 'crawl', 'Zombie_Dying.fbx': 'dying', 'Zombie_Death.fbx': 'death', 'Zombie_Stand_Up.fbx': 'stand up 4' };
const DIRS = ['forward', 'forward right', 'right', 'backward right', 'backward', 'backward left', 'left', 'forward left'];
const PLAYER = process.argv[3] === 'player', OUT = PLAYER ? 'panim' : 'zanim';
if (PLAYER) { for (const k in NAMES) delete NAMES[k];
  Object.assign(NAMES, { 'idle.fbx': 'idle', 'idle aiming.fbx': 'idle aim', 'idle crouching.fbx': 'crouch idle', 'idle crouching aiming.fbx': 'crouch idle aim' });
  for (const [i, d] of DIRS.entries()) { NAMES['walk ' + d + '.fbx'] = 'walk' + i; NAMES['run ' + d + '.fbx'] = 'run' + i; NAMES['walk crouching ' + d + '.fbx'] = 'cwalk' + i; }
  NAMES['sprint forward.fbx'] = 'sprint0'; }
const Q = [], H = []; let qo = 0, ho = 0;
for (const [file, n] of Object.entries(NAMES)) {
  const o = load(file), clip = o.animations[0], ob = []; o.traverse(b => { if (b.isBone) ob[idx.get(b.name)] = b; });
  const mixer = new THREE.AnimationMixer(o); mixer.clipAction(clip).play();
  const tracked = [...new Set(clip.tracks.filter(t => t.name.endsWith('.quaternion')).map(t => idx.get(t.name.split('.')[0])))].sort((a, b) => a - b);
  const N = Math.max(2, Math.round(clip.duration * 30) + 1), hp = [];
  for (let f = 0; f < N; f++) { mixer.setTime(Math.min(clip.duration, f / 30)); for (const i of tracked) for (const v of ob[i].quaternion.toArray()) Q.push(Math.round(v * 32767)); hp.push(ob[0].position.toArray().map(v => v * 0.01)); }
  const a = hp[0], b = hp[N - 1];   // in place: linear ground drift out
  for (let f = 0; f < N; f++) { const k = f / (N - 1); H.push(hp[f][0] - (a[0] + (b[0] - a[0]) * k), hp[f][1], hp[f][2] - (a[2] + (b[2] - a[2]) * k)); }
  const dist = Math.hypot(b[0] - a[0], b[2] - a[2]);   // ground travel of the take (m): speed of a gait
  J.clips.push({ n, file, dur: +clip.duration.toFixed(3), N, bones: tracked, qo, ho, d: +dist.toFixed(3) }); qo += N * tracked.length * 4; ho += N * 3;
  console.log(n.padEnd(16), clip.duration.toFixed(2) + ' s', N, 'frames', tracked.length, 'bones');
}
J.qn = qo; J.hn = ho;
fs.writeFileSync(out + OUT + '.json', JSON.stringify(J));
const buf = Buffer.alloc(qo * 2 + ho * 4); Int16Array.from(Q).forEach((v, i) => buf.writeInt16LE(v, i * 2)); Float32Array.from(H).forEach((v, i) => buf.writeFloatLE(v, qo * 2 + i * 4));
fs.writeFileSync(out + OUT + '.bin', buf); console.log('wrote', (buf.length / 1e6).toFixed(2), 'MB');
