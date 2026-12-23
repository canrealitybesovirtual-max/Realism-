/** The player's hands in every pose, in the real room light beside the cage. ?q=low..ultra &hour= &poses=relaxed,offer,... &turn=yaw,pitch,roll (degrees) &lamps= &left */
import * as THREE from 'three';
import { newGame } from '../src/core/state';
import { HOUR, type LampId, type QualityLevel } from '../src/core/types';
import { loadHand } from '../src/player/hand/model';
import { POSES, type PoseId } from '../src/player/hand/poses';
import { Props, type PropId } from '../src/player/hand/props';
import { makeBus } from '../src/core/bus';
import { makeRng } from '../src/core/rng';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createWorld } from '../src/world/world';
import { createStage } from '../src/render/stage';

const q = new URLSearchParams(location.search), num = (k: string, d: number): number => q.has(k) ? Number(q.get(k)) : d, quality = (q.get('q') ?? 'high') as QualityLevel;
const state = newGame(5); state.settings.quality = quality; state.time.bio += (num('hour', 14) - ((state.time.bio / HOUR) % 24)) * HOUR; for (const l of (q.get('lamps') ?? '').split(',').filter(Boolean)) state.room.lamps[l as LampId] = true;
const stage = await createStage(document.getElementById('c') as HTMLCanvasElement, { quality }), hands = await loadHand(q.has('small')), ids = (q.get('poses') ?? Object.keys(POSES).join(',')).split(',') as PoseId[];
const loader = new GLTFLoader(), world = await createWorld({ map: stage.map, bus: makeBus(), rng: makeRng(1), loadModel: async u => (await loader.loadAsync(u)).scene }), props = new Props(world.materials);
const HOLDS: Partial<Record<PoseId, PropId>> = { pinch: 'treat', clicker: 'clicker', clickerDown: 'clicker', grip: 'brush' };
stage.resize(innerWidth, innerHeight, 1); const cols = Math.min(num('cols', 4), ids.length), gap = num('gap', 0.2), [yaw, pitch, roll] = (q.get('turn') ?? '0,0,0').split(',').map(v => Number(v) * Math.PI / 180);
const at = new THREE.Vector3(-1.95, 1.15, 0.45), eye = new THREE.Vector3(-1.0, 1.25, 0.45), c = stage.camera; c.position.copy(eye); c.lookAt(at); c.fov = num('fov', 34); c.updateProjectionMatrix();
const arms = ids.map((id, i) => {
  const arm = hands.arm(q.has('left') ? -1 : 1); arm.bend(POSES[id]); const x = (i % cols - (cols - 1) / 2) * gap, y = (Math.floor(i / cols) - (Math.ceil(ids.length / cols) - 1) / 2) * -gap;
  const wrist = at.clone().add(new THREE.Vector3(0.09, y, -x)), turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch!, Math.PI / 2 + yaw!, roll!, 'YXZ'));
  const back = new THREE.Vector3(0, 0, 1).applyQuaternion(turn), elbow = wrist.clone().addScaledVector(back, 0.22).add(new THREE.Vector3(0, -0.05, 0));
  arm.place(wrist, turn, elbow, elbow.clone().add(new THREE.Vector3(0.1, -0.05, 0))); arm.root.visible = true; props.equip(arm); props.show(arm, HOLDS[id] ?? null); if (q.has('bare')) arm.root.getObjectByName('sleeve')!.visible = false; stage.scene.add(arm.root); return arm;
});
for (let i = 0; i < 8; i++) { stage.update(0.25, state); stage.render(); }
Object.assign(window, { stage, arms, props, THREE, POSES, state, draw: () => { stage.update(0.02, state); stage.render(); }, ready: true });
