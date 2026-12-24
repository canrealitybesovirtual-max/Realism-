/**
 * Stage lab. Query: hour, lamps=pendant,ceiling,vanity, curtains=0..1, q=low|medium|high|ultra|auto, view=door|bed|cage|desk|mirror|window|tv|laptop
 * or eye=x,y,z&at=x,y,z&fov=, focus=metres, prop=1 (stand-ins that cast shadows by the cage), run=1 keeps running (speed=60 moves the clock), n=frames before stopping.
 */
import * as THREE from 'three';
import type { GameState, LampId, QualityLevel } from '../src/core/types';
import { createStage } from '../src/render/stage';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => q.has(k) ? +q.get(k)! : d;
const VIEWS: Record<string, [number[], number[], number]> = {
  door: [[1.0, 1.62, 1.2], [-1.7, 0.85, -0.5], 68], bed: [[-0.2, 1.12, -0.7], [-2.5, 0.95, -0.1], 62], cage: [[-1.55, 1.25, 0.05], [-2.54, 0.93, -0.05], 48],
  desk: [[-1.6, 1.45, 0.1], [-2.3, 0.9, -1.9], 62], mirror: [[-2.0, 1.55, 0.35], [-2.1, 1.35, -1.95], 66], window: [[-2.2, 1.6, -0.3], [1.8, 1.25, 0.2], 66],
  tv: [[-0.3, 1.6, -1.1], [-1.1, 0.9, 1.5], 72], laptop: [[0, 0, 0], [0, 0, 0], 0], alcove: [[-0.4, 1.6, -0.6], [-3.2, 1.0, 1.5], 62], floor: [[-1.75, 0.35, 0.6], [0.6, 0.15, -0.6], 60],
};
const canvas = document.getElementById('c') as HTMLCanvasElement, label = document.getElementById('t')!;
const lamps = new Set((q.get('lamps') ?? '').split(',').filter(Boolean));
const hour = num('hour', 13);
const state = {
  time: { bio: hour * 3600, speed: 1, savedAt: 0 }, rats: {}, room: { lamps: { pendant: lamps.has('pendant'), ceiling: lamps.has('ceiling'), vanity: lamps.has('vanity') } as Record<LampId, boolean>, curtains: num('curtains', 1) },
  settings: { quality: (q.get('q') ?? 'high') as QualityLevel, reducedMotion: false },
} as unknown as GameState;

const t0 = performance.now();
const stage = await createStage(canvas, { quality: state.settings.quality });
const { camera, scene, renderer } = stage;
const v = VIEWS[q.get('view') ?? 'door'], eye = q.get('eye')?.split(',').map(Number) ?? v[0], at = q.get('at')?.split(',').map(Number) ?? v[1];
camera.fov = num('fov', v[2] || 60);
stage.resize(innerWidth, innerHeight, devicePixelRatio);
if (q.get('view') === 'laptop') { const T = new THREE.Vector3(); camera.fov = stage.laptopPose(camera.aspect, camera.position, T); camera.lookAt(T); camera.updateProjectionMatrix(); }
else { camera.position.fromArray(eye); camera.lookAt(at[0], at[1], at[2]); camera.updateProjectionMatrix(); }

if (q.get('prop') !== '0') {
  // Stand-ins with rat-like size and materials, a wire frame, and a ball in the sun.
  const g = new THREE.Group(), fur = new THREE.MeshStandardMaterial({ color: 0x5b4a3c, roughness: 0.8 }), wire = new THREE.MeshStandardMaterial({ color: 0x9c9fa3, metalness: 1, roughness: 0.32 });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  add(new THREE.CapsuleGeometry(0.032, 0.12, 8, 20).rotateX(Math.PI / 2), fur, -2.42, 0.835, -0.15); add(new THREE.CapsuleGeometry(0.032, 0.12, 8, 20).rotateZ(Math.PI / 2), fur, -1.0, 0.045, 0.2);
  add(new THREE.CapsuleGeometry(0.032, 0.12, 8, 20).rotateX(Math.PI / 2), fur, -0.4, 0.52, -0.6); add(new THREE.SphereGeometry(0.04, 32, 20), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.05 }), -2.3, 0.84, 0.3);
  const bar = new THREE.CylinderGeometry(0.0011, 0.0011, 0.4, 6), rods = new THREE.InstancedMesh(bar, wire, 160), m = new THREE.Matrix4(); let k = 0;
  for (let i = 0; i < 80; i++) { m.setPosition(-2.24, 1.0, -0.5 + i * 0.0126); rods.setMatrixAt(k++, m); m.setPosition(-2.84, 1.0, -0.5 + i * 0.0126); rods.setMatrixAt(k++, m); }
  rods.castShadow = rods.receiveShadow = true; g.add(rods); scene.add(g);
}
const page = document.createElement('canvas'); page.width = 1280; page.height = 876;
{ const c = page.getContext('2d')!; c.fillStyle = '#f3efe7'; c.fillRect(0, 0, 1280, 876); c.fillStyle = '#2d3a33'; c.fillRect(0, 0, 1280, 70); c.fillStyle = '#fff'; c.font = '600 34px sans-serif'; c.fillText('Top left: Ratkeeper', 28, 47); c.fillStyle = '#333'; c.font = '28px sans-serif'; c.fillText('My rats   Adopt   Supplies   Income', 28, 130); c.strokeStyle = '#c33'; c.lineWidth = 6; c.strokeRect(3, 3, 1274, 870); }
stage.setLaptopImage(page);
if (q.has('focus')) stage.setFocus(+q.get('focus')!);

const tick = (dt: number) => { state.time.bio += dt * num('speed', 1); stage.update(dt, state); stage.render(); };
Object.assign(window, { stage, state, THREE, tick });
const w = window as unknown as { ready?: boolean };
let n = 0; const frames = num('n', 6), run = q.has('run'); let last = performance.now();
const loop = (): void => {
  const now = performance.now(), ms = now - last; last = now;
  tick(run ? Math.min(0.1, ms / 1000) : 0.25);
  if (run) stage.frame(ms, state);
  if (++n === frames) { w.ready = true; }
  const i = renderer.info;
  label.textContent = q.has('hud') ? `${stage.quality} ${ms.toFixed(0)} ms  exposure ${renderer.toneMappingExposure.toFixed(2)}  programs ${i.programs?.length}  tex ${i.memory.textures}  load ${((performance.now() - t0) / 1000).toFixed(1)} s` : '';
  if (run || n < frames) requestAnimationFrame(loop);
};
loop();
