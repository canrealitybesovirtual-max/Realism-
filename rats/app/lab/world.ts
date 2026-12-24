/**
 * Looks at the world module on its own: ?view=cage|front|top|maze|<item kind>, &tall, &bedding=paper|hemp|aspen|none, &soil=0..1, &door, &divider,
 * &variant=n, &wear=0..1, &amount=0..1, &dist=m, &az=deg, &el=deg, &runs, &load, &digs, &bars, &full, &shadow=0, &q=low..ultra
 */
import { ACESFilmicToneMapping, AmbientLight, CanvasTexture, Color, DirectionalLight, Mesh, MeshStandardMaterial, Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeBus } from '../src/core/bus';
import { makeRng } from '../src/core/rng';
import { newGame } from '../src/core/state';
import type { Housing, ItemKind, MazeRun, PlacedItem, RoomMap, Where } from '../src/core/types';
import { CAGE, CAPACITY, MAZE, MAZE_X0, MAZE_Z0, isMaze } from '../src/world/kinds';
import { createWorld } from '../src/world/world';

const q = new URLSearchParams(location.search), num = (k: string, d: number): number => q.has(k) ? Number(q.get(k)) : d, view = q.get('view') ?? 'cage';
const r = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(innerWidth, innerHeight); r.setPixelRatio(num('dpr', devicePixelRatio)); document.body.append(r.domElement);
r.toneMapping = ACESFilmicToneMapping; r.toneMappingExposure = num('ev', 0.72); r.shadowMap.enabled = q.get('shadow') !== '0'; r.shadowMap.type = PCFShadowMap;
const scene = new Scene(); scene.background = new Color(0xb9b2a8); scene.environment = new PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.62;
const sun = new DirectionalLight(0xfff1dc, 3.1); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.004; sun.shadow.radius = 3; scene.add(sun, sun.target, new AmbientLight(0xffffff, 0.05));

const map = await (await fetch('/assets/room/map.json')).json() as RoomMap, state = newGame(7), h = state.housing;
h.cage = q.has('tall') ? 'tall' : 'standard'; h.bedding = (q.get('bedding') ?? 'paper') as Housing['bedding']; h.beddingClean = 1 - num('soil', 0); h.doorOpen = q.has('door'); h.divider = q.has('divider');
const item = (kind: ItemKind, zone: Where, x: number, z: number, yaw = 0, o: Partial<PlacedItem> = {}): PlacedItem => { const i: PlacedItem = { id: `i${state.next++}`, kind, zone, x, y: CAGE.y + 0.03, z, yaw, wear: num('wear', 0.25), amount: (CAPACITY[kind] ?? 0) * num('amount', 0.85), variant: num('variant', 0), ...o }; state.items.push(i); return i; };
let focus: PlacedItem | null = null; const kinds: readonly ItemKind[] = ['foodBowl', 'waterBottle', 'wheel', 'tunnel', 'hammock', 'nestBox', 'chewBlock', 'digBox', 'shelf', 'ramp', 'rope', 'lever', 'gap', 'ball', 'treat', 'nesting'];
if (q.has('full')) { item('shelf', 'cage', CAGE.x0, -0.15, 0, { y: 1.02 }); item('ramp', 'cage', -2.6, -0.15); item('rope', 'cage', -2.45, -0.03); item('ball', 'cage', -2.32, -0.03); item('treat', 'cage', -2.4, 0.05); }
if ((kinds as readonly string[]).includes(view)) {
  state.items.length = 0; const yaw = num('yaw', view === 'waterBottle' || view === 'shelf' ? 0 : 0.6);
  focus = item(view as ItemKind, 'cage', view === 'waterBottle' ? CAGE.x1 : view === 'shelf' ? CAGE.x0 : -2.54, CAGE.z + (view === 'waterBottle' ? 0.37 : 0.02), yaw, { y: view === 'shelf' ? 1.0 : CAGE.y + 0.03 });
  if (view === 'treat') for (let i = 0; i < 5; i++) item('treat', 'cage', -2.54 + 0.011 * Math.cos(i * 1.3), CAGE.z + 0.02 + 0.012 * Math.sin(i * 1.3), i); if (view === 'ramp') item('shelf', 'cage', CAGE.x0, CAGE.z + 0.02, 0, { y: 1.0 });
}
if (view === 'maze') {
  const C = MAZE.cell, w = (i: number, j: number, along: boolean): PlacedItem => item('mazeWall', 'maze', MAZE_X0 + (along ? i : i + 0.5) * C, MAZE_Z0 + (along ? j + 0.5 : j) * C, along ? Math.PI / 2 : 0);
  for (const [i, j, a] of [[1, 0, 1], [1, 1, 1], [1, 2, 1], [2, 2, 0], [2, 3, 1], [2, 4, 1], [3, 1, 1], [3, 2, 1], [3, 5, 0], [4, 5, 0], [5, 4, 1], [5, 3, 1], [4, 1, 0], [5, 1, 0], [6, 2, 1], [6, 3, 1], [6, 6, 0], [7, 6, 0], [6, 6, 1], [3, 6, 1], [3, 7, 1], [1, 6, 0]] as const) w(i, j, a === 1);
  item('mazeStart', 'maze', MAZE_X0 + 0.07, MAZE_Z0 + 0.07); item('mazeGoal', 'maze', MAZE_X0 + 1.1, MAZE_Z0 + 1.1);
}

const loader = new GLTFLoader(), world = await createWorld({ map, bus: makeBus(), rng: makeRng(1), bedding: h.bedding, loadModel: async url => (await loader.loadAsync(url)).scene });
world.setQuality((q.get('q') ?? 'high') as 'high'); world.sync(state); scene.add(world.root);

// Plain table top, floor and wall, so that light has something to bounce off and fall on.
const plank = (w: number, d: number, y: number, x: number, z: number, c: number): Mesh => { const m = new Mesh(new PlaneGeometry(w, d), new MeshStandardMaterial({ color: c, roughness: 0.7 })); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); return m; };
if (view === 'maze') plank(6, 6, 0.01, -0.4, 0.8, 0x8d7664); else {
  const t = plank(0.706, 1.134, CAGE.y, CAGE.x, CAGE.z, 0xffffff); const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; g.fillStyle = '#a9764f'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${60 + Math.random() * 60},${30 + Math.random() * 30},10,.09)`; g.fillRect(Math.random() * 256, Math.random() * 256, 90, 1); } const tx = new CanvasTexture(c); tx.colorSpace = SRGBColorSpace; tx.wrapS = tx.wrapT = RepeatWrapping; (t.material as MeshStandardMaterial).map = tx;
  const wall = new Mesh(new PlaneGeometry(6, 4), new MeshStandardMaterial({ color: 0xd8d2c8, roughness: 0.9 })); wall.rotation.y = Math.PI / 2; wall.position.set(-2.95, 1.5, CAGE.z); wall.receiveShadow = true; scene.add(wall);
}
const cam = new PerspectiveCamera(num('fov', 40), innerWidth / innerHeight, 0.01, 40), target = new Vector3(CAGE.x, CAGE.y + 0.17, CAGE.z); let dist = num('dist', 1.45), az = num('az', 62), el = num('el', 20);
if (view === 'maze') { target.set(MAZE.x, 0.05, MAZE.z); dist = num('dist', 2.1); az = num('az', 200); el = num('el', 48); }
else if (view === 'front') { az = 90; el = 8; dist = num('dist', 1.3); } else if (view === 'top') { az = 90; el = 75; }
else if (focus) { target.set(focus.x, focus.y + num('up', view === 'wheel' ? 0.14 : view === 'nestBox' ? 0.07 : view === 'waterBottle' ? 0.13 : view === 'hammock' ? -0.01 : view === 'rope' ? 0.16 : view === 'treat' || view === 'nesting' ? 0 : 0.03), focus.z); dist = num('dist', view === 'treat' ? 0.09 : ['wheel', 'rope', 'hammock', 'nestBox', 'digBox', 'tunnel', 'gap'].includes(view) ? 0.55 : 0.25); az = num('az', 60); el = num('el', 24); if (!q.has('bars')) world.root.traverse(o => { if (o.renderOrder === 6) o.visible = false; }); }
if (q.has('target')) target.fromArray(q.get('target')!.split(',').map(Number));
const A = (az * Math.PI) / 180, E = (el * Math.PI) / 180; cam.position.set(target.x + Math.sin(A) * Math.cos(E) * dist, target.y + Math.sin(E) * dist, target.z + Math.cos(A) * Math.cos(E) * dist); cam.lookAt(target);
const S = view === 'maze' ? 0.95 : focus && !q.has('bars') ? 0.4 : 0.72; Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 0.1, far: 6 }); sun.target.position.copy(view === 'maze' ? target : focus ? target : new Vector3(CAGE.x, CAGE.y + 0.15, CAGE.z)); sun.position.copy(sun.target.position).add(new Vector3(1.9, 1.7, -0.9));
if (q.has('runs')) { const runs: MazeRun[] = [], rg = makeRng(4); for (let k = 0; k < 5; k++) { const p = world.path(new Vector3(MAZE_X0 + 0.07, MAZE.y, MAZE_Z0 + 0.07), new Vector3(MAZE_X0 + 1.12, MAZE.y, MAZE_Z0 + 1.12), 'maze', { climb: false, jump: 0, radius: 0.034 }); if (!p) break; const path: number[] = []; for (let i = 1; i < p.length; i++) { const a = p[i - 1]!.pos, b = p[i]!.pos, n = Math.ceil(a.distanceTo(b) / 0.02); for (let s = 0; s < n; s++) path.push(a.x + ((b.x - a.x) * s) / n + rg.gauss(0, 0.004) * (5 - k), a.z + ((b.z - a.z) * s) / n + rg.gauss(0, 0.004) * (5 - k)); } runs.push({ ratId: 'r', bio: k, seconds: 1, length: 1, errors: 0, path }); } world.showRuns(runs); }
if (q.has('load')) for (const a of world.affordances('cage')) if (a.itemId === focus?.id || a.kind === 'sleep') a.users.add('r1');
if (q.has('digs')) for (const a of world.affordances('cage')) if (a.kind === 'dig') for (let i = 0; i < 400; i++) world.use(a, 'x', 0.1, state);
const controls = new OrbitControls(cam, r.domElement); controls.target.copy(target);
for (let i = 0; i < 180; i++) world.update(1 / 60, state);
r.render(scene, cam); r.info.autoReset = false;
const tick = (): void => { world.update(1 / 60, state); controls.update(); r.info.reset(); r.shadowMap.needsUpdate = false; r.render(scene, cam); Object.assign(window, { stats: { calls: r.info.render.calls, triangles: r.info.render.triangles, programs: r.info.programs?.length } }); };
tick(); Object.assign(window, { ready: true, world, state, scene, cam, r, Object3D }); if (!q.has('still')) r.setAnimationLoop(tick);
