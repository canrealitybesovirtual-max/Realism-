import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { GameState, LampId, QualityLevel, RoomMap, Stage } from '../core/types';
import { installChunks } from './chunks';
import { daylightAt, bounceWeights, makeDaylight } from './daylight';
import { LightMaps, type LightMeta } from './lightmaps';
import { makeRoomUniforms, reflective } from './roomMaterial';
import { buildRoom } from './room';
import { Curtains } from './curtains';
import { GardenView } from './view';
import { Dust } from './dust';
import { ReflectionProbes } from './probes';
import { WallMirror } from './mirror';
import { Post } from './post';
import { AutoQuality, DETAIL_LAYER, guessLevel, LEVELS } from './quality';
import { Beam, KeyLight } from './lights';

export interface StageOptions {
  /** Folder of the room assets, with a trailing slash. */
  base?: string;
  quality?: QualityLevel | 'auto';
  onProgress?: (share: number) => void;
}

const LAMP_IDS: readonly LampId[] = ['pendant', 'ceiling', 'vanity'];
/** Colour (2700-3500 K as a half-adapted eye sees it) and radiance of each lamp group's glass. */
const LAMP: Record<LampId, { c: THREE.Color; power: number; pos: THREE.Vector3; src: number }> = {
  pendant: { c: new THREE.Color(1, 0.70, 0.43), power: 1, pos: new THREE.Vector3(0.9, 1.0, -1.48), src: 0.02 },
  ceiling: { c: new THREE.Color(1, 0.755, 0.52), power: 1, pos: new THREE.Vector3(-0.73, 3.3, -0.2), src: 0.16 },
  vanity: { c: new THREE.Color(1, 0.775, 0.56), power: 1, pos: new THREE.Vector3(-2.62, 0.93, -1.66), src: 0.02 },
};
/** Mean surface irradiance each lamp group gives the room, as a share of a bright day's. */
const LAMP_SHARE: Record<LampId, number> = { pendant: 0.05, ceiling: 0.20, vanity: 0.045 };
const PROBE_DIM: Record<LampId, number> = { pendant: 0.15, ceiling: 0.6, vanity: 0.1 };
const CAGE = new THREE.Vector3(-2.5, 1.02, 0.45), ROOM_EYE = new THREE.Vector3(-0.9, 1.45, 0.15);
const WINDOW = new THREE.Vector3(1.8, 1.45, 0.14);

export async function createStage(canvas: HTMLCanvasElement, opts: StageOptions = {}): Promise<Stage> {
  installChunks();
  const base = opts.base ?? `${import.meta.env.BASE_URL}assets/room/`;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x000000, 1);
  const touch = matchMedia('(pointer: coarse)').matches;
  const auto = new AutoQuality(guessLevel(renderer.getContext()), touch);
  let level: QualityLevel = opts.quality && opts.quality !== 'auto' ? opts.quality : auto.level;
  let spec = LEVELS[level];

  // ── load
  let done = 0; const step = <T>(p: Promise<T>, w: number): Promise<T> => p.then(v => { done += w; opts.onProgress?.(Math.min(1, done)); return v; });
  const json = <T>(f: string) => fetch(base + f).then(r => { if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.json() as Promise<T>; });
  const ktx = new KTX2Loader().setTranscoderPath(`${base}basis/`).detectSupport(renderer);
  const gltf = new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder);
  const bitmap = new THREE.ImageBitmapLoader(); bitmap.setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const [map, meta, probeRaw, model, viewImg] = await Promise.all([
    step(json<RoomMap>('map.json'), 0.02), step(json<LightMeta>('light.json'), 0.01),
    step(fetch(`${base}probes.bin`).then(r => r.arrayBuffer()), 0.05), step(gltf.loadAsync(`${base}room.glb`), 0.42), step(bitmap.loadAsync(`${base}view.webp`), 0.1)]);
  ktx.dispose();
  const half = new Uint16Array(probeRaw), probeData = new Float32Array(half.length);
  for (let i = 0; i < half.length; i++) probeData[i] = THREE.DataUtils.fromHalfFloat(half[i]);
  const lights = new LightMaps(renderer, meta, probeData, base);
  await step(lights.load(spec.lightmap), 0.4);

  // ── scene
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.02, 40);
  camera.position.set(0.2, 1.6, 1.1); camera.lookAt(-2.2, 0.95, 0.1);
  camera.layers.enable(DETAIL_LAYER);
  scene.add(camera, lights.grid);
  const uni = makeRoomUniforms(); uni.uProbe.value.copy(ROOM_EYE);
  const room = buildRoom(model.scene, uni, lights.maps, map);
  scene.add(room.group);
  const curtains = new Curtains(room.get('curtain'), room.get('sheer'), null);
  const viewTex = new THREE.Texture(viewImg as unknown as HTMLImageElement); viewTex.needsUpdate = true;
  const view = new GardenView(viewTex); scene.add(view.group);
  reflective(view.glassMaterial, uni); room.shiny.push(view.glassMaterial);
  const beam = new Beam(scene), key = new KeyLight(scene, room.group, [curtains.heavy]);
  const unmirrored: THREE.Object3D[] = [];
  const px = { value: 700 };
  const dust = new Dust(LEVELS.ultra.dust, beam.light, px); scene.add(dust.points); unmirrored.push(dust.points);
  const probes = new ReflectionProbes(renderer, scene, unmirrored);
  probes.add(CAGE, t => { scene.environment = t.texture; });
  probes.add(ROOM_EYE, t => { for (const m of room.shiny) m.envMap = t.texture; });
  const mirror = new WallMirror(room.get('mirror'), -1.956, () => probes.raw(1), ROOM_EYE, uni.uBoxMin.value, uni.uBoxMax.value);
  const post = new Post(renderer);
  // The probes see dimmer lamps and a dimmer screen: smeared over a coarse reflection they would whiten every polished board.
  room.display.onBeforeRender = (_r, _s, cam) => { room.display.material.emissiveIntensity = (cam as THREE.PerspectiveCamera).fov < 0 ? screen * 0.2 : screen; };
  for (const id of LAMP_IDS) room.get(`lamp_${id}`).onBeforeRender = (_r, _s, cam) => {
    room.lampGlass[id].emissiveIntensity = LAMP[id].power * lamp[id] * lamp[id] * ((cam as THREE.PerspectiveCamera).fov < 0 ? PROBE_DIM[id] : 1);
  };

  // ── state that follows the clock and the switches
  const day = makeDaylight(), bounce = new Float32Array(6), flat = new THREE.Color(), tmp = new THREE.Color(), v = new THREE.Vector3(), fwd = new THREE.Vector3();
  const lamp: Record<LampId, number> = { pendant: 0, ceiling: 0, vanity: 0 };
  const light: Stage['light'] = { keyDir: new THREE.Vector3(1, 0.3, 0), keyColor: new THREE.Color(), ambient: new THREE.Color(), day: 1, atCage: 1 };
  const dayMean = meta.mean.day;
  for (const id of LAMP_IDS) LAMP[id].power = LAMP_SHARE[id] * dayMean / meta.mean[id];
  let time = 0, exposure = -1, sunHeld = 1, into = 0, screen = 0, focus: number | null = null, focusAt = 1, focusAmt = 0, urgent = 0, first = true;
  let width = 960, height = 540, dpr = 1, laptopTex: THREE.CanvasTexture | null = null;
  const listeners: ((q: QualityLevel) => void)[] = [];

  function lampLevel(id: LampId, on: boolean, dt: number): void {
    // Filament-like: quick rise, slower fade, colour runs from ember to full.
    const t = on ? 1 : 0, was = lamp[id];
    lamp[id] = first ? t : was + (t - was) * (1 - Math.exp(-dt * (on ? 9 : 14)));
    if (Math.abs(lamp[id] - t) < 0.004) lamp[id] = t; else urgent = 0.4;
  }

  const lum = (c: THREE.Color): number => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;

  function setLights(dt: number, s: GameState): void {
    daylightAt((s.time.bio / 3600) % 24, day);
    const moved = curtains.update(first ? 0 : dt, s.room.curtains, s.settings.reducedMotion);
    for (const id of LAMP_IDS) lampLevel(id, s.room.lamps[id], dt);
    // How much of the window the cloth leaves free. A closed curtain still glows and leaks along its edges.
    const o = curtains.open, free = 0.035 + 0.965 * Math.pow(o, 0.8);
    lights.set(0, tmp.copy(day.sky).multiplyScalar(free));
    for (let i = 0; i < 3; i++) {
      const id = LAMP_IDS[i], k = lamp[id], L = LAMP[id], g = room.lampGlass[id];
      lights.set(1 + i, warm(id, k, tmp), L.power * k * k);
      g.emissive.copy(tmp);
      uni.uSrc.value[i + 1].set(L.pos.x, L.pos.y, L.pos.z, L.power * k * k * L.src);
    }
    into = THREE.MathUtils.smoothstep(day.dir.x, 0.03, 0.16);
    bounceWeights(day.beamHour, bounce);
    for (let i = 0; i < 6; i++) lights.set(4 + i, tmp.copy(day.beam).multiplyScalar(bounce[i] * Math.pow(o, 0.9)));

    // Sunlit white paint is far brighter than the room. Held back like the garden, a sun patch keeps its grain instead of clipping.
    const patch = day.beam.g * into * 0.25 * Math.max(exposure, 0);
    sunHeld = 3.4 / (patch + 3.4);
    beam.aim(day.dir, tmp.copy(day.beam).multiplyScalar(into * sunHeld), moved || first, dt, spec.sunEvery);
    view.update(day, time);
    // The lamps' share of uSrc is set above: sources for the normal-map response and for the light that moving things block.
    uni.uSrc.value[0].set(WINDOW.x, WINDOW.y, WINDOW.z, lum(day.sky) * free * 2.4);
  }
  function warm(id: LampId, k: number, out: THREE.Color): THREE.Color {
    const c = LAMP[id].c; return out.setRGB(c.r, c.g * (0.72 + 0.28 * k), c.b * (0.4 + 0.6 * k));
  }

  function adapt(dt: number): void {
    // The eye opens up in the dark, but not all the way: night should look like night.
    const level = lights.level() / dayMean + 0.055 * day.beam.g * into * curtains.open + 1e-4;
    const want = 2.3 / (dayMean * (Math.pow(level, 0.80) + 0.062));
    exposure = exposure < 0 ? want : exposure * Math.pow(want / exposure, 1 - Math.exp(-dt * (want < exposure ? 3.2 : 1.1)));
    renderer.toneMappingExposure = exposure; uni.uKnee.value = exposure / 3.6;
    // Two exposures in one picture: the garden is held back until it reads, instead of burning out behind the room.
    const k = exposure * (day.sky.g + 0.4 * day.beam.g * 0.15);
    view.held = 1.55 / (k + 1.55);
    // Night sky through cloth: hardly blue any more, or unlit folds would glow like ink beside a lamp.
    const back = curtains.uniforms.uBack.value.copy(day.sky), grey = lum(back);
    back.lerp(tmp.setRGB(grey, grey, grey), 0.55 * day.night).multiplyScalar(2.2 * Math.pow(view.held, 0.7) * (1 - 0.6 * day.night));
  }

  /** Draws the shadow maps once into being: a lit material cannot be drawn without them. */
  function warmShadows(): void {
    const t = new THREE.WebGLRenderTarget(1, 1);
    renderer.shadowMap.needsUpdate = true;
    scene.overrideMaterial = new THREE.MeshBasicMaterial();
    renderer.setRenderTarget(t); renderer.render(scene, camera); renderer.setRenderTarget(null);
    scene.overrideMaterial.dispose(); scene.overrideMaterial = null; t.dispose();
  }

  function apply(q: QualityLevel): void {
    level = q; spec = LEVELS[q];
    const sun = beam.size(spec.sun), near = key.size(spec.key);
    if ((sun || near) && !first) warmShadows();
    probes.resize(spec.cube); dust.count(spec.dust); mirror.scale = spec.mirror;
    post.configure({ samples: spec.samples, ao: spec.ao, bloom: spec.bloom, dof: spec.dof });
    const an = Math.min(spec.anisotropy, renderer.capabilities.getMaxAnisotropy());
    for (const t of room.textures) if (t.anisotropy !== an) { t.anisotropy = an; t.needsUpdate = true; }
    stage.resize(width, height, dpr);
  }
  async function change(q: QualityLevel): Promise<void> {
    if (q === level) { stage.resize(width, height, dpr); return; }
    const need = LEVELS[q].lightmap, had = spec.lightmap;
    apply(q);
    listeners.forEach(f => f(q));
    // The running set stays until the new one is in; if it cannot be fetched (offline) the room simply keeps it.
    if (need !== had) await lights.load(need).catch(() => undefined);
  }

  const stage: Stage = {
    renderer, scene, camera, map, light, fixtures: room.fixtures,
    get quality() { return level; },
    laptopPose(aspect, outPos, outTarget) {
      const g = room.display.geometry; if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox!; b.getCenter(outTarget).applyMatrix4(room.display.matrixWorld);
      const n = v.set(0, 0.0872, 0.9962), h = 0.2099, w = 0.3057, fov = 34;
      // Fit the panel's height or width, whichever is tighter, with a margin of bezel around it.
      const t = Math.tan(fov * Math.PI / 360), d = Math.max(h / 2 * 1.1 / t, w / 2 * 1.08 / (t * aspect));
      outPos.copy(outTarget).addScaledVector(n, d);
      return fov;
    },
    setLaptopImage(c) {
      const m = room.display.material;
      if (laptopTex?.image !== c) {
        laptopTex?.dispose();
        laptopTex = new THREE.CanvasTexture(c); laptopTex.flipY = false; laptopTex.colorSpace = THREE.SRGBColorSpace;
        laptopTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        const had = !!m.emissiveMap; m.emissiveMap = laptopTex; if (!had) m.needsUpdate = true;
      }
      laptopTex!.needsUpdate = true;
    },
    setFocus(m) { focus = m; if (m !== null) { if (focusAmt < 0.02) focusAt = m; } },
    update(dt, state) {
      time += dt; urgent = Math.max(0, urgent - dt);
      setLights(dt, state);
      if (first) lights.flush(); else lights.update();
      // Shadows from moving things: from the strongest source, around the cage or whatever the player leans over.
      camera.getWorldDirection(fwd);
      key.update(dt, camera.position, fwd, CAGE, uni.uSrc.value, lights);
      uni.uKeyShare.value = key.share;
      light.keyDir.copy(key.dir); light.keyColor.copy(key.light.color).multiplyScalar(key.light.intensity);
      lights.irradiance(CAGE, v.set(0, 1, 0), light.ambient);
      light.day = day.day * (0.1 + 0.9 * curtains.open);
      light.atCage = 1 - Math.exp(-(light.ambient.g + light.keyColor.g) / dayMean * 1.6);
      lights.irradiance(ROOM_EYE, v.set(0, 1, 0), flat); uni.uEnvE.value = Math.max(1e-5, flat.g * 0.62);
      mirror.setFlat(flat.multiplyScalar(0.18));
      dust.update(time, tmp.copy(day.beam).multiplyScalar(into * sunHeld));
      screen = laptopTex ? 2.1 / Math.max(exposure, 0.05) : 0;
      const f = focus !== null ? 1 : 0; focusAmt += (f - focusAmt) * (1 - Math.exp(-dt * 5));
      if (focus !== null) focusAt += (focus - focusAt) * (1 - Math.exp(-dt * 7));
      post.setFocus(focusAt, focusAmt);
      adapt(dt);
      if (first) { warmShadows(); probes.flush(lights.version); first = false; } else probes.update(dt, lights.version, urgent > 0);
    },
    render() {
      camera.updateMatrixWorld();
      px.value = height * dpr * auto.scale / (2 * Math.tan(camera.fov * Math.PI / 360));
      mirror.render(renderer, scene, camera, renderer.domElement.width, renderer.domElement.height, unmirrored);
      if (spec.post) post.render(scene, camera);
      else { renderer.setRenderTarget(null); renderer.render(scene, camera); }
    },
    resize(w, h, ratio) {
      width = Math.max(1, w); height = Math.max(1, h); dpr = ratio;
      const k = Math.min(ratio, spec.dpr) * auto.scale;
      renderer.setPixelRatio(k); renderer.setSize(width, height, false);
      post.resize(renderer.domElement.width, renderer.domElement.height);
      camera.aspect = width / height; camera.updateProjectionMatrix();
    },
    frame(ms, state) {
      const q = state.settings.quality;
      if (q !== 'auto') { if (q !== level) { auto.scale = 1; auto.level = q; void change(q); } return; }
      if (auto.frame(ms)) void change(auto.level);
      else if (auto.level !== level) auto.level = level;
    },
    on(_what, f) { listeners.push(f); },
  };
  apply(level);
  return stage;
}
