/**
 * Look lab: rats as the game draws them, in a plain studio or in the real room.
 * rats=black,agouti.hooded.rex,...   colour (black chocolate blue lilac agouti champagne fawn siamese himalayan albino ...) plus hooded berkshire rex rex2 dumbo buck
 * age=days (one for all, or a list)   seed=n   gap=m between rats   row=n per row
 * view=face|three|side|back|top|front|rear or eye=x,y,z&at=x,y,z   d=distance m   fov   focus rat i=0
 * light=neutral|evening|low   or   stage (real room) with hour, lamps=vanity,..., q=quality, fur=quality of the rats alone
 * act=behaviour id   hold=pellet, treat,...   t=seconds simulated before the shot (rats fur=low: no shells)   touch=1|2   speed=m/s   portraits=size   hud=1   run=1
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Act, BehaviourId, GameState, Genome, Morph, QualityLevel, Rat, RatRuntime, RatView } from '../src/core/types';
import { installChunks } from '../src/render/chunks';
import { loadRatFactory } from '../src/rig/model';
import { coatOf } from '../src/sim/coat';
import { frameWeight, morphOf } from '../src/sim/lifecycle';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => q.has(k) ? +q.get(k)! : d, vec = (k: string) => q.get(k)?.split(',').map(Number);
const canvas = document.getElementById('c') as HTMLCanvasElement, label = document.getElementById('t')!, quality = (q.get('q') ?? 'high') as QualityLevel;
const names = (q.get('rats') ?? 'agouti').split(','), ages = (q.get('age') ?? '200').split(',').map(Number);

function genome(words: string[]): Genome {
  const w = new Set(words), pair = (on: boolean, a: string, b: string): [string, string] => on ? [a, a] : [b, b];
  const ag = ['agouti', 'fawn', 'cinnamon', 'blueagouti'].some(k => w.has(k)), pink = ['champagne', 'fawn', 'silver'].some(k => w.has(k)), blue = ['blue', 'lilac', 'silver', 'blueagouti'].some(k => w.has(k)), choc = ['chocolate', 'lilac', 'cinnamon'].some(k => w.has(k));
  const c: [string, string] = w.has('albino') ? ['c', 'c'] : w.has('himalayan') ? ['ch', 'c'] : w.has('siamese') ? ['ch', 'ch'] : ['C', 'C'];
  const z = [0, 0];
  return {
    loci: { A: pair(ag, 'A', 'a'), B: pair(choc, 'b', 'B'), D: pair(blue, 'd', 'D'), P: pair(pink, 'p', 'P'), C: c, H: w.has('hooded') ? ['h', 'h'] : w.has('berkshire') ? ['H', 'h'] : ['H', 'H'], Re: w.has('rex2') ? ['Re', 'Re'] : w.has('rex') ? ['Re', 're'] : ['re', 're'], Du: pair(w.has('dumbo'), 'du', 'Du') },
    poly: { size: z, bold: z, curious: z, social: z, food: z, calm: z, hardy: z },
  };
}
const DAY = 86400;
function makeRat(i: number): { rat: Rat; morph: Morph } {
  const words = names[i]!.split('.'), g = genome(words), sex = words.includes('buck') ? 'm' : 'f', id = `lab-${num('seed', 1) + i}`, age = ages[Math.min(i, ages.length - 1)]!;
  const rat = {
    id, name: id, sex, genome: g, coat: coatOf(g, sex, id), born: -age * DAY, lifespan: 900 * DAY, adultWeight: sex === 'm' ? 0.48 : 0.31, weight: 0, health: 1, illness: null, pregnancy: null, weights: [], needs: { hunger: 0.2 },
    personality: { bold: .5, curious: .5, social: .5, food: .5, calm: .5 }, pos: [0, 0, 0], yaw: 0, neutered: false, lastLitter: -1e12,
  } as unknown as Rat;
  rat.weight = frameWeight(sex, rat.adultWeight, age);
  const morph = morphOf(rat, 0);
  for (const [k, v] of (q.get('morph') ?? '').split('~').filter(Boolean).map(s => s.split('='))) (morph as unknown as Record<string, number>)[k!] = +v!;
  return { rat, morph };
}

let renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, draw: (dt: number) => void; const place = new THREE.Vector3(), t0 = performance.now();
if (q.get('light') === 'stage') {
  const { createStage } = await import('../src/render/stage');
  const lamps = new Set((q.get('lamps') ?? '').split(',')), state = { time: { bio: num('hour', 13) * 3600, speed: 1, savedAt: 0 }, rats: {}, room: { lamps: { pendant: lamps.has('pendant'), ceiling: lamps.has('ceiling'), vanity: lamps.has('vanity') }, curtains: num('curtains', 1) }, settings: { quality, reducedMotion: false } } as unknown as GameState;
  const stage = await createStage(canvas, { quality }); ({ renderer, scene, camera } = stage); stage.resize(innerWidth, innerHeight, devicePixelRatio);
  place.fromArray(vec('place') ?? [-2.45, 0.83, 0]);
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.02, 1.0), new THREE.MeshStandardMaterial({ color: 0xcdbb9c, roughness: 0.95 })); tray.position.copy(place).y -= 0.01; tray.receiveShadow = true; if (!q.has('place')) scene.add(tray);
  if (q.has('focus')) stage.setFocus(num('focus', 0.3));
  draw = dt => { stage.update(dt || 0.2, state); stage.render(); };
} else {
  installChunks();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); renderer.setPixelRatio(devicePixelRatio); renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.CustomToneMapping; renderer.shadowMap.enabled = true; scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.02, 20);
  const evening = q.get('light') === 'evening', low = q.get('light') === 'low';
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.02).texture; scene.environmentIntensity = evening ? 0.10 : low ? 0.12 : 0.5;
  scene.background = new THREE.Color(evening ? 0x2a1c12 : 0x8d8a85);
  const key = new THREE.DirectionalLight(evening ? 0xffb26e : 0xfff0e0, evening ? 1.1 : low ? 0.5 : 3.2); key.position.set(...(vec('key') ?? [0.8, 1.1, 0.5]) as [number, number, number]); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -0.6, right: 0.6, top: 0.6, bottom: -0.6, near: 0.1, far: 4 }); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.002; key.shadow.radius = 4;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9b8d7a, roughness: 0.95 })); floor.receiveShadow = true;
  scene.add(key, floor); renderer.toneMappingExposure = evening ? 1.9 : 1.05;
  draw = () => renderer.render(scene, camera);
}

const factory = await loadRatFactory({ renderer, quality: (q.get('fur') ?? quality) as QualityLevel });
if (q.has('portraits')) {
  const box = document.getElementById('p')!; box.style.display = 'flex'; const at = performance.now();
  for (let i = 0; i < names.length; i++) { const { rat, morph } = makeRat(i), img = new Image(); img.src = await factory.portrait(rat, morph, num('portraits', 200)); img.title = names[i]!; box.append(img); await img.decode(); }
  label.textContent = `${((performance.now() - at) / names.length).toFixed(0)} ms each`;
  Object.assign(window, { ready: true });
} else {
  const act: Act = { id: (q.get('act') ?? 'idle') as BehaviourId, t: 0, dur: 60, power: 0.7, look: null, partner: null, holding: (q.get('hold') as Act['holding']) ?? null, side: 1 };
  const rts: RatRuntime[] = [], views: RatView[] = [], gap = num('gap', 0.16), yaw = num('yaw', 0), speed = num('speed', 0);
  names.forEach((_, i) => {
    const { rat, morph } = makeRat(i), row = num('row', 99), x = (i % row - (Math.min(row, names.length) - 1) / 2) * gap, back = Math.floor(i / row) * -0.3, p = new THREE.Vector3(x * Math.cos(yaw) + back * Math.sin(yaw), 0, -x * Math.sin(yaw) + back * Math.cos(yaw)).add(place), f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), up = new THREE.Vector3(0, 1, 0);
    const rt: RatRuntime = { rat, morph, act: { ...act }, gaze: null, mood: { fear: 0, joy: 0.5, arousal: 0.4, sleepiness: 0 }, body: { pos: p, prevPos: p.clone(), up, prevUp: up.clone(), fwd: f, prevFwd: f.clone(), speed, turn: 0, mode: 'ground', surface: 'wood', vy: 0 } };
    const view = factory.create(rat, morph); scene.add(view.root); rts.push(rt); views.push(view);
  });
  const step = (dt: number): void => rts.forEach((rt, i) => {
    rt.act.t += dt; rt.body.prevPos.copy(rt.body.pos); rt.body.pos.addScaledVector(rt.body.fwd, speed * dt);
    if (q.has('touch')) { const p = views[i]!.backPos(new THREE.Vector3()); views[i]!.touch(p, 0.016, new THREE.Vector3(q.get('touch') === '2' ? 1 : 0, 0, q.get('touch') === '2' ? 0 : -1)); }
    views[i]!.update(rt, 1, dt, camera, id => views.find(v => v.id === id) ?? null);
  });
  // Camera about the head or the body of the chosen rat.
  const i = num('i', 0), s = rts[i]!.morph.scale, view = q.get('view') ?? 'three', aim = (): void => {
    const V: Record<string, [number, number, number]> = { face: [38, 10, 1], front: [4, 8, 1], three: [48, 22, 0], side: [90, 10, 0], back: [150, 42, 0], top: [100, 70, 0], rear: [172, 20, 0], close: [100, 40, 2] };
    const [a, b, head] = V[view]!, c = new THREE.Vector3(); if (head === 1) views[i]!.headPos(c); else if (head === 2) views[i]!.backPos(c); else { views[i]!.backPos(c); c.y -= 0.035 * s; }
    const A = a * Math.PI / 180 + yaw, B = b * Math.PI / 180, d = num('d', 0.6), e = vec('eye'), at = vec('at');
    camera.fov = num('fov', 40); camera.position.set(Math.sin(A) * Math.cos(B), Math.sin(B), Math.cos(A) * Math.cos(B)).multiplyScalar(d).add(c); if (e) camera.position.set(e[0]!, e[1]!, e[2]!).add(place);
    if (at) c.set(at[0]!, at[1]!, at[2]!).add(place); camera.lookAt(c); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  };
  step(1 / 60); aim(); for (let t = 0; t < num('t', 1.2); t += 1 / 30) step(1 / 30); aim(); step(1 / 30);
  Object.assign(window, { views, rts, camera, scene, renderer, THREE, step, aim, draw });
  let n = 0; const run = q.has('run');
  const loop = (): void => {
    const at = performance.now(); if (run) step(1 / 60); draw(n ? 1 / 30 : 0);
    if (q.has('hud')) { const f = renderer.info; label.textContent = `${quality}  ${(performance.now() - at).toFixed(0)} ms  calls ${f.render.calls}  tris ${(f.render.triangles / 1000).toFixed(0)}k  programs ${f.programs?.length}  ${((performance.now() - t0) / 1000).toFixed(1)} s`; }
    if (++n === num('n', q.get('light') === 'stage' ? 4 : 2)) Object.assign(window, { ready: true });
    if (run || n < num('n', q.get('light') === 'stage' ? 4 : 2)) requestAnimationFrame(loop);
  };
  loop();
}
