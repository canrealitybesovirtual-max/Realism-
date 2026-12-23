// Contact sheet of the finished GLBs in the engine that will draw them: ?lod=0&cols=3&shots=pose|coat|yaw,pitch|x,y,z|span|morph=1~morph=.5;... (empty fields take defaults)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const q = new URLSearchParams(location.search), base = '/assets/rat/';
const COATS = {
  black: { base: [.020, .016, .014], hood: 0, white: 0 }, hooded: { base: [.020, .016, .014], hood: 1, white: 0 },
  agouti: { base: [.115, .068, .032], hood: 0, white: 0 }, berkshire: { base: [.115, .068, .032], hood: 0, white: 1 },
  white: { base: [.80, .77, .70], hood: 0, white: 0 }, blue: { base: [.13, .135, .15], hood: 0, white: 0 },
};
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight); document.body.append(renderer.domElement);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.autoClear = false;
const scene = new THREE.Scene(); scene.background = new THREE.Color(.42, .41, .40);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .03).texture; scene.environmentIntensity = .55;
const sun = new THREE.DirectionalLight(0xfff1dd, 2.6); sun.position.set(.25, .5, .3); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -.2, right: .2, top: .2, bottom: -.2, near: .1, far: 1 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .0006;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9a948a, roughness: .9 })); floor.receiveShadow = true;
scene.add(sun, floor);

const ktx = q.has('ktx') && new KTX2Loader().setTranscoderPath('/node_modules/three/examples/jsm/libs/basis/').detectSupport(renderer);   // ?ktx: the KTX2 files instead of the WebP ones
const tex = async name => { const t = await (ktx ? ktx.loadAsync(base + name + '.ktx2') : new THREE.TextureLoader().loadAsync(base + name + '.webp')); t.flipY = false; t.anisotropy = 8; return t; };
const [detail, normal, orm, masks, flow, poses, gltf] = await Promise.all([...['detail', 'normal', 'orm', 'masks', 'flow'].map(tex),
  fetch('./poses.json').then(r => r.json()), new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${base}rat_lod${q.get('lod') ?? 0}.glb`)]);
const coat = { uBase: { value: new THREE.Color() }, uHood: { value: 0 }, uWhite: { value: 0 }, uMasks: { value: masks }, uDetail: { value: detail } };
const fur = new THREE.MeshPhysicalMaterial({ normalMap: normal, roughnessMap: orm, aoMap: orm, roughness: 1, sheen: .35, sheenRoughness: .6, side: THREE.FrontSide });
fur.map = detail;
fur.onBeforeCompile = s => {
  Object.assign(s.uniforms, coat);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uBase; uniform float uHood, uWhite; uniform sampler2D uMasks;')
    .replace('#include <map_fragment>', `vec4 m = texture2D(uMasks, vMapUv); float d = texture2D(map, vMapUv).r * 2.;
      vec3 c = mix(uBase, vec3(.78, .75, .68), max(uHood * (1. - smoothstep(.47, .53, m.g)), uWhite * smoothstep(.47, .53, m.b)));
      diffuseColor.rgb = mix(c, vec3(.60, .33, .27), m.r) * mix(d, 1., .15);`);
};
const rat = gltf.scene, bones = {}, meshes = [];
rat.traverse(o => {
  if (o.isBone) bones[o.name] = o;
  if (o.isSkinnedMesh) { meshes.push(o); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; if (o.material.name === 'fur') o.material = fur; }
});
const rest = bones.root.position.clone();
scene.add(rat);
window.rat = { bones, meshes, scene };

const AXIS = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }, turn = new THREE.Quaternion();
function set(pose, look, morphs) {
  for (const b of Object.values(bones)) b.quaternion.identity();
  const p = poses[pose] ?? {};
  bones.root.position.copy(rest); if (p['root@']) bones.root.position.add(new THREE.Vector3(...p['root@']));
  for (const [k, turns] of Object.entries(p)) if (bones[k]) for (const [a, d] of turns) bones[k].quaternion.multiply(turn.setFromAxisAngle(AXIS[a], d * Math.PI / 180));
  for (const [k, v] of Object.entries(morphs)) { const [b, a] = k.split('.'); if (a) bones[b].quaternion.multiply(turn.setFromAxisAngle(AXIS[a], v * Math.PI / 180)); }   // jaw.x=10 turns a bone
  const c = COATS[look] ?? COATS.agouti;
  coat.uBase.value.setRGB(...c.base); coat.uHood.value = c.hood; coat.uWhite.value = c.white;
  for (const m of meshes) m.morphTargetInfluences.forEach((_, i) => { m.morphTargetInfluences[i] = morphs[Object.keys(m.morphTargetDictionary)[i]] ?? 0; });
  floor.visible = !q.has('nofloor');
}
const shots = (q.get('shots') ?? 'rest|agouti|60,12').split(';'), cols = +(q.get('cols') ?? Math.ceil(Math.sqrt(shots.length))), rows = Math.ceil(shots.length / cols);
const w = innerWidth / cols, h = innerHeight / rows, cam = new THREE.PerspectiveCamera(24, w / h, .02, 5);
renderer.setScissorTest(true);
shots.forEach((s, i) => {
  const [pose, look, dir, at, span, morph] = s.split('|').concat(Array(6).fill('')).map((v, k) => v || ['rest', 'agouti', '60,12', '0,.042,-.01', '.24', ''][k]);
  set(pose, look, Object.fromEntries(morph.split('~').filter(Boolean).map(m => { const [k, v] = m.split('='); return [k, +(v ?? 1)]; })));
  const [yaw, pitch] = dir.split(',').map(v => v * Math.PI / 180), c = new THREE.Vector3(...at.split(',').map(Number)), dist = +span / 2 / Math.tan(12 * Math.PI / 180) / (w / h);
  cam.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(c); cam.lookAt(c);
  const x = (i % cols) * w, y = innerHeight - (Math.floor(i / cols) + 1) * h;
  renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.clear(); renderer.render(scene, cam);
});
window.labReady = true;
