import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { ahead } from '../core/net';
import type { GameState, LampId, QualityLevel, RoomMap, Stage } from '../core/types';
import { installChunks } from './chunks';
import { ContactShade } from './contact';
import { daylightAt, bounceWeights, makeDaylight, mixDaylight } from './daylight';
import { lightFiles, LightMaps, type LightMeta } from './lightmaps';
import { makeRoomUniforms, reflective } from './roomMaterial';
import { buildRoom } from './room';
import { Curtains } from './curtains';
import { closeFit, lightOn } from './exposure';
import { sound } from './finite';
import { FLOOR_LAMP, FloorLamp } from './floorLamp';
import { GardenView } from './view';
import { Dust } from './dust';
import { nothingYet, ReflectionProbes } from './probes';
import { WallMirror } from './mirror';
import { hiddenLast, nearFirst } from './order';
import { getBack, picture, remade } from './pictures';
import { holdTranscoder, transcoder } from './transcoder';
import { Post } from './post';
import { Tv } from './tv';
import { AutoQuality, cardName, DETAIL_LAYER, firstLevel, guessLevel, LEVELS } from './quality';
import { Beam, KeyLight, shadeOf, shadowOnly } from './lights';
import { CAGE as FOOT } from '../world/kinds';
import { EYE } from '../world/look/wire';

export interface StageOptions {
  /** Folder of the room assets, with a trailing slash. */
  base?: string;
  quality?: QualityLevel | 'auto';
  /** Hour of the day the room will first be seen at: its sunlight is loaded before the rest. */
  hour?: number;
  /** Things that may come into the room later: their shaders are made ready together with those of the room. Null as long as there are none. */
  samples?: () => THREE.Object3D | null;
  /** Puts the shader switches of a level on everything that is not the stage's own, or takes them back. */
  dress?: (q: QualityLevel) => void;
  /** What others can do for a level before the change to it, in small steps. */
  ahead?: (q: QualityLevel) => Iterator<void>;
  onProgress?: (share: number) => void;
  /** Files that others will want at this level: they follow the room's own. */
  others?: (q: QualityLevel) => string[];
}

const LAMP_IDS: readonly LampId[] = ['pendant', 'ceiling', 'vanity'];
/** Colour (2700-3500 K as a half-adapted eye sees it) and radiance of each lamp group's glass. */
const LAMP: Record<LampId, { c: THREE.Color; power: number; glass: number; pos: THREE.Vector3; src: number }> = {
  pendant: { c: new THREE.Color(1, 0.755, 0.45), power: 1, glass: 1, pos: new THREE.Vector3(0.9, 1.0, -1.48), src: 0.02 },
  ceiling: { c: new THREE.Color(1, 0.845, 0.67), power: 1, glass: 1, pos: new THREE.Vector3(-0.73, 3.3, -0.2), src: 0.16 },
  vanity: { c: new THREE.Color(1, 0.86, 0.7), power: 1, glass: 1, pos: new THREE.Vector3(-2.62, 0.93, -1.66), src: 0.02 },
};
/** Brightest a lit shade is shown, in exposed light: the weave stays visible, and by day it still plainly glows. */
const SHADE_SHOWN = 5;
/** Brightest a patch of sun on wood is shown, in exposed light: the grain of the boards stays, and white cloth in the same sun just whitens. */
const SUN_SHOWN = 1.7;
const UP = new THREE.Vector3(0, 1, 0);
/** Mean surface irradiance each lamp group gives the room, as a share of a bright day's. */
const LAMP_SHARE: Record<LampId, number> = { pendant: 0.055, ceiling: 0.26, vanity: 0.035 };
const PROBE_DIM: Record<LampId, number> = { pendant: 0.15, ceiling: 0.6, vanity: 0.1 };
/** Where moving things are lit from the light grid and reflections are taken for them. */
const CAGE = new THREE.Vector3(FOOT.x + 0.04, FOOT.y + 0.22, FOOT.z),
  ROOM_EYE = new THREE.Vector3(-0.9, 1.45, 0.15);
const WINDOW = new THREE.Vector3(1.8, 1.45, 0.14);
/** Faster than this (biological seconds per second) whole days fly past in seconds: the room rests in the even light of this hour. */
const TOO_FAST = 2000,
  CALM_HOUR = 10.5,
  CALM_TIME = 1.8;
/** Milliseconds of a frame that may go into making shaders while somebody plays, and at a time behind the loading screen. */
const SLICE = 5,
  LOADING = 30;
/** Lets the game draw a picture before the work goes on. */
const pause = (): Promise<unknown> => new Promise(f => setTimeout(f, 12));

/** Places in LAYERS of the sun hours that have any weight. */
function sunLayers(weights: Float32Array): number[] {
  return [0, 1, 2, 3, 4, 5].filter(i => weights[i] > 0).map(i => 4 + i);
}

/** Two things with the same name are drawn by the same shader: what three looks at in a mesh when it picks one. */
function shaderOf(o: THREE.Mesh): string {
  const { attributes: a, morphAttributes: m } = o.geometry,
    x = o as unknown as THREE.InstancedMesh & THREE.SkinnedMesh;
  return [
    [o.material].flat().map(k => k.uuid),
    o.type,
    x.isInstancedMesh,
    !!x.instanceColor,
    Object.keys(a).map(k => k + a[k].itemSize),
    Object.keys(m).map(k => k + m[k as 'position']!.length),
    o.receiveShadow,
    o.layers.mask,
  ].join();
}

/** Where the textures of a model are in its file. Asked for out here, or the file would be held for as long as the stage. */
const placesOf = (list: readonly THREE.Texture[], { parser }: GLTF): number[] => list.map(t => parser.associations.get(t)!.textures!);

/** Asked to change this, three would make a new picture on the chip and send it all of the pixels again: a halt whenever the level changes. */
function sharpen({ state, properties, getContext }: THREE.WebGLRenderer, t: THREE.Texture, anisotropy: number): void {
  if (t.anisotropy === anisotropy) return;
  t.anisotropy = anisotropy;
  const made = (properties.get(t) as { __webglTexture?: WebGLTexture }).__webglTexture,
    gl = getContext(),
    ext = gl.getExtension('EXT_texture_filter_anisotropic');
  if (!made || !ext) return;
  state.bindTexture(gl.TEXTURE_2D, made);
  gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, anisotropy);
  state.unbindTexture();
}

export async function createStage(canvas: HTMLCanvasElement, opts: StageOptions = {}): Promise<Stage> {
  const base = opts.base ?? `${import.meta.env.BASE_URL}assets/room/`;
  let level: QualityLevel = opts.quality && opts.quality !== 'auto' ? opts.quality : firstLevel();
  // A canvas without alpha: fur and fluff write their cover into it, and the page would shine through their edges. Only low draws the room into it
  // and needs it to smooth edges and to have depth; to every other level it is given one finished picture.
  const low = level === 'low',
    context = canvas.getContext('webgl2', { alpha: false, antialias: low, depth: low, powerPreference: 'high-performance' }) ?? undefined,
    smooth = context?.getContextAttributes()?.antialias ?? low;
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  installChunks(/direct3d/.test(cardName(renderer.getContext())));
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x000000, 1);
  renderer.setOpaqueSort(nearFirst);
  renderer.capabilities.getMaxAnisotropy(); // three remembers the first answer, and a lost context would say 0: every texture blurred for good
  // Light is summed in floating point pictures. Every WebGL 2 device of the last ten years can draw into them.
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float'))
    throw new Error('WebGL: no floating point pictures');
  const auto = new AutoQuality(guessLevel(renderer.getContext()), matchMedia('(pointer: coarse)').matches);
  if (opts.quality === undefined || opts.quality === 'auto') level = auto.level; // the card that draws has the last word
  let spec = LEVELS[level];

  // ── load
  let done = 0;
  const step = <T>(p: Promise<T>, w: number): Promise<T> =>
    p.then(v => {
      done += w;
      opts.onProgress?.(Math.min(1, done));
      return v;
    });
  const json = <T>(f: string) =>
    fetch(base + f).then(r => {
      if (!r.ok) throw new Error(`${f}: ${r.status}`);
      return r.json() as Promise<T>;
    });
  const roomModel = () => new GLTFLoader().setKTX2Loader(transcoder(renderer)).setMeshoptDecoder(MeshoptDecoder).loadAsync(`${base}room.glb`);
  const soon = sunLayers(bounceWeights(daylightAt(opts.hour ?? CALM_HOUR, makeDaylight()).beamHour, new Float32Array(6)));
  ahead([`${base}room.glb`, ...lightFiles(base, spec.lightmap, soon), ...(opts.others?.(level) ?? [])]);
  const [map, meta, probeRaw, model, photo, sunlit] = await Promise.all([
    step(json<RoomMap>('map.json'), 0.02),
    step(json<LightMeta>('light.json'), 0.01),
    step(
      fetch(`${base}probes.bin`).then(r => {
        if (!r.ok) throw new Error(`probes.bin: ${r.status}`);
        return r.arrayBuffer();
      }),
      0.05,
    ),
    step(roomModel(), 0.42),
    step(picture(`${base}view.webp`), 0.07),
    step(picture(`${base}sunlit.webp`), 0.03),
  ]);
  const half = new Uint16Array(probeRaw),
    probeData = new Float32Array(half.length);
  for (let i = 0; i < half.length; i++) probeData[i] = THREE.DataUtils.fromHalfFloat(half[i]);
  const lights = new LightMaps(renderer, meta, probeData, base);
  await step(lights.load(spec.lightmap, soon), 0.4);

  // ── scene
  const lens = new THREE.Vector3(),
    scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(62, 1, 0.02, 40);
  // Several pictures are taken of it in a frame: `update` brings all its places up to date once for all of them.
  scene.matrixWorldAutoUpdate = false;
  camera.name = EYE;
  camera.position.set(0.2, 1.6, 1.1);
  camera.lookAt(-2.2, 0.95, -0.1);
  camera.layers.enable(DETAIL_LAYER);
  camera.userData.lens = lens; // what is out of focus can be drawn with less care (rig/view.ts)
  scene.add(camera, lights.grid);
  const uni = makeRoomUniforms();
  uni.uProbe.value.copy(ROOM_EYE);
  const room = buildRoom(model.scene, uni, lights.maps, map);
  scene.add(room.group);
  const sheets = placesOf(room.textures, model);
  remade(room.textures, async () => {
    const all = (await (await roomModel()).parser.getDependencies('texture')) as THREE.Texture[];
    return sheets.map(i => all[i]);
  });
  const curtains = new Curtains(room.get('curtain'), room.get('sheer'), null);
  const view = new GardenView(photo, sunlit);
  scene.add(view.group);
  reflective(view.glassMaterial, uni);
  const stand = new FloorLamp(uni);
  scene.add(stand.group);
  hiddenLast(scene);
  room.shiny.push(stand.brass);
  room.fixtures.lamps.pendant.push(stand.touch);
  // Straight to the canvas (low) there is no grain from the picture chain: the walls have their own, or smooth light shows its 8-bit steps.
  for (const m of room.shiny) m.dithering = true;
  const beam = new Beam(scene),
    key = new KeyLight(scene, room.group, [curtains.heavy, stand.group]);
  shadowOnly(beam.wall, beam, key);
  const contact = new ContactShade(scene);
  const px = { value: 700 };
  const dust = new Dust(LEVELS.ultra.dust, beam.light, px);
  const photographs = (size: number, rounds = 0): ReflectionProbes => {
    const p = new ReflectionProbes(renderer, scene, size, rounds);
    p.add(CAGE, t => {
      scene.environment = t.texture;
    });
    p.add(ROOM_EYE, t => {
      for (const m of room.shiny) m.envMap = t.texture;
      view.glassMaterial.envMap = t.texture;
    });
    return p;
  };
  let probes = photographs(spec.cube),
    /** Those of the level that is on its way, if it wants another size. */
    coming: ReflectionProbes | null = null;
  scene.environment = nothingYet(spec.cube);
  probes.wear();
  const mirror = new WallMirror(room.get('mirror'), -1.956, () => probes.raw(1), ROOM_EYE, uni.uBoxMin.value, uni.uBoxMax.value);
  const post = new Post(renderer, !smooth);
  const tv = new Tv(room.get('tvglass'), scene);
  // The probes see dimmer lamps, or smeared over a coarse reflection they would whiten every polished board; and no laptop screen,
  // which box projection would throw on the wall behind it: a violet pool on desk and floor that no screen makes.
  room.display.onBeforeRender = (_r, _s, cam) => {
    const probe = (cam as THREE.PerspectiveCamera).fov < 0;
    room.display.material.emissiveIntensity = probe ? 0 : screen;
    // A new picture is sent to the chip when somebody looks at it, not every time its clock moves on.
    if (!probe && laptopNew) {
      laptopNew = false;
      laptopTex!.needsUpdate = true;
    }
  };
  for (const id of LAMP_IDS)
    room.get(`lamp_${id}`).onBeforeRender = (_r, _s, cam) => {
      room.lampGlass[id].emissiveIntensity = LAMP[id].glass * lamp[id] * lamp[id] * ((cam as THREE.PerspectiveCamera).fov < 0 ? PROBE_DIM[id] : 1);
    };

  // ── state that follows the clock and the switches
  const day = makeDaylight(),
    clock = makeDaylight(),
    rest = daylightAt(CALM_HOUR, makeDaylight()),
    bounce = new Float32Array(6),
    flat = new THREE.Color(),
    tmp = new THREE.Color(),
    stood = new THREE.Vector3(),
    faced = new THREE.Quaternion(),
    v = new THREE.Vector3(),
    fwd = new THREE.Vector3();
  const lamp: Record<LampId, number> = { pendant: 0, ceiling: 0, vanity: 0 };
  const light: Stage['light'] = {
    keyDir: new THREE.Vector3(1, 0.3, 0),
    keyColor: new THREE.Color(),
    ambient: new THREE.Color(),
    day: 1,
    atCage: 1,
  };
  const dayMean = meta.mean.day;
  for (const id of LAMP_IDS) {
    LAMP[id].power = (LAMP_SHARE[id] * dayMean) / meta.mean[id];
    LAMP[id].glass = LAMP[id].power * (id === 'pendant' ? meta.emit.pendant : 1);
  }
  /** Shaders for another level are on their way, and the level that is ready to be put on with the next picture. */
  let making = false,
    next: QualityLevel | null = null,
    sweep = 0,
    calm = 0,
    time = 0,
    exposure = -1,
    sunHeld = 1,
    into = 0,
    screen = 0,
    focus: number | null = null,
    free = 1,
    close = 1,
    focusAt = 1,
    focusAmt = 0,
    urgent = 0,
    first = true,
    rested = false;
  let width = 960,
    height = 540,
    dpr = 1,
    laptopTex: THREE.CanvasTexture | null = null,
    laptopNew = false;
  const listeners: ((q: QualityLevel) => void)[] = [];

  function lampLevel(id: LampId, on: boolean, dt: number): void {
    // Filament-like: quick rise, slower fade, colour runs from ember to full.
    const t = on ? 1 : 0,
      was = lamp[id];
    lamp[id] = first ? t : was + (t - was) * (1 - Math.exp(-dt * (on ? 9 : 14)));
    if (Math.abs(lamp[id] - t) < 0.004) lamp[id] = t;
    else urgent = 0.4;
  }

  const lum = (c: THREE.Color): number => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;

  function setLights(dt: number, s: GameState): void {
    const fast = s.time.speed > TOO_FAST;
    calm = first ? (fast ? 1 : 0) : THREE.MathUtils.clamp(calm + (fast ? dt : -dt) / CALM_TIME, 0, 1);
    // On the way into the calm the clock's light stands still, or a night would flash by during the fade.
    if (!fast || first) daylightAt((s.time.bio / 3600) % 24, clock);
    mixDaylight(clock, rest, THREE.MathUtils.smoothstep(calm, 0, 1), day);
    // Beside a lit lamp the moon does not show: no pale stripes on lamplit walls.
    day.beam.multiplyScalar(1 - 0.996 * day.night * Math.max(lamp.pendant, lamp.ceiling));
    const moved = curtains.update(first ? 0 : dt, s.room.curtains, s.settings.reducedMotion);
    for (const id of LAMP_IDS) lampLevel(id, s.room.lamps[id], dt);
    // How much of the window the cloth leaves free. A closed curtain still glows, and eyes used to the dark get more from it.
    const o = curtains.open,
      cloth = 0.13 + 0.17 * day.night,
      free = cloth + (1 - cloth) * Math.pow(o, 0.8);
    // Through closed cloth the day comes in the colour of the cloth.
    tmp.copy(day.sky).multiplyScalar(free);
    tmp.g *= 1 - 0.12 * (1 - o);
    tmp.b *= 1 - 0.24 * (1 - o);
    lights.set(0, tmp);
    for (let i = 0; i < 3; i++) {
      const id = LAMP_IDS[i],
        k = lamp[id],
        L = LAMP[id],
        g = room.lampGlass[id];
      lights.set(1 + i, warm(id, k, tmp), L.power * k * k);
      g.emissive.copy(tmp);
      uni.uSrc.value[i + 1].set(L.pos.x, L.pos.y, L.pos.z, L.power * k * k * L.src);
    }
    const glow = LAMP.pendant.power * meta.emit.floor * lamp.pendant * lamp.pendant;
    stand.set(warm('pendant', lamp.pendant, tmp), (SHADE_SHOWN * glow) / (glow * Math.max(exposure, 10) + 1.5));
    uni.uSrc.value[4].set(FLOOR_LAMP.x, FLOOR_LAMP.y, FLOOR_LAMP.z, glow * 0.06);
    lights.fill = 0.24 * day.night * (1 - Math.max(lamp.pendant, lamp.ceiling, 0.5 * lamp.vanity));
    into = THREE.MathUtils.smoothstep(day.dir.x, 0.03, 0.16);
    bounceWeights(day.beamHour, bounce);
    // The eye takes some of the sun's warmth for white: patches of sun stay golden, the light they throw about tints the walls less.
    const sun = lum(day.beam);
    flat.setRGB(sun, sun, sun).lerp(day.beam, 0.85);
    for (let i = 0; i < 6; i++) lights.set(4 + i, tmp.copy(flat).multiplyScalar(bounce[i] * Math.pow(o, 0.9)));

    // Sunlit white paint is far brighter than the room. Held back like the garden, a sun patch keeps its grain instead of clipping.
    const patch = day.beam.g * into * 0.25 * Math.max(exposure, 0);
    sunHeld = SUN_SHOWN / (patch + SUN_SHOWN);
    // Drawn curtains meet: the shadow map is too coarse for the seam between them and would strew specks of light along the wall.
    const slit = THREE.MathUtils.smoothstep(o, 0, 0.1);
    // What a lit lamp leaves of the moon is less than the screen can show: switched off, no pixel and no shadow map is asked for it.
    const held = into * sunHeld * slit,
      seen = exposure < 0 || Math.max(day.beam.r, day.beam.b) * held * exposure > 5e-4;
    beam.aim(day.dir, tmp.copy(day.beam).multiplyScalar(seen ? held : 0), 1 + 0.9 * day.night, moved || first, dt, spec.sunEvery);
    view.update(day, time);
    // The lamps' share of uSrc is set above: sources for the normal-map response and for the light that moving things block.
    uni.uSrc.value[0].set(WINDOW.x, WINDOW.y, WINDOW.z, lum(day.sky) * free * 2.4);
  }
  function warm(id: LampId, k: number, out: THREE.Color): THREE.Color {
    const c = LAMP[id].c;
    return out.setRGB(c.r, c.g * (0.72 + 0.28 * k), c.b * (0.4 + 0.6 * k));
  }

  /** Would the beam reach this place through the open window? Posts and curtains are not asked. */
  function sunAt(p: THREE.Vector3): boolean {
    const t = (WINDOW.x - p.x) / Math.max(day.dir.x, 1e-3),
      y = p.y + day.dir.y * t,
      z = p.z + day.dir.z * t;
    return y > 0 && y < 2.86 && z > -1.21 && z < 1.49;
  }

  function adapt(dt: number, s: GameState): void {
    // The eye opens up in the dark, but not all the way: night should look like night.
    const level = lights.level() / dayMean + 0.01 * day.beam.g * into * curtains.open + 1e-4;
    // A sun patch in the room makes the eye close a little; early in the morning the light is soft without one.
    const soft = Math.max(into, 0.85 - 0.5 * THREE.MathUtils.smoothstep(day.altitude, 15, 50));
    let want = (3.9 + (4.1 - 2.3 * soft * day.day) * day.day) / (dayMean * (Math.pow(level, 0.76) + 0.02));
    // By the moon alone it gives a little more, or a dark rat would be a hole in the picture.
    want *= 1 + (0.3 + 0.4 * focusAmt) * day.night * (1 - Math.max(lamp.pendant, lamp.ceiling, lamp.vanity));
    // Looking closely by day the eye settles on what it looks at: the far end of the room is dim, and a pale coat in the low sun is not.
    if (focusAmt > 0.01 && day.day > 0) {
      v.copy(camera.position).addScaledVector(fwd, Math.min(focusAt, 1.5));
      const there = lum(lights.irradiance(v, UP, flat)) + (sunAt(v) ? lum(day.beam) * into * sunHeld * curtains.open * 0.7 : 0);
      const fit = 7 / Math.max(there, 1e-6);
      want *= Math.pow(THREE.MathUtils.clamp(fit / want, 0.5, 1.5), 0.55 * focusAmt * day.day);
    }
    const lamps = Math.max(lamp.pendant, lamp.ceiling, lamp.vanity) * (1 - day.day);
    let fit = 1;
    if (focusAmt > 0.01 && lamps > 0) {
      v.copy(camera.position).addScaledVector(fwd, Math.min(focusAt, 1.5));
      const there = lightOn(lum(lights.irradiance(v, UP, flat)), lum(light.keyColor), free);
      fit = Math.pow(closeFit(there * want), focusAmt * lamps);
    }
    // Quick while one leans in or back; then so slow that a rat may run in and out of the light without the picture breathing with it.
    const calmly = exposure < 0 ? 1 : 1 - Math.exp(-dt * (0.35 + 2.5 * Math.min(1, 4 * Math.abs((focus === null ? 0 : 1) - focusAmt))));
    if (sound('light on what is looked at', fit)) close *= Math.pow(fit / close, calmly);
    want *= close;
    if (!sound('exposure', want)) want = exposure > 0 ? exposure : 40;
    const rush = 1 + Math.min(3, s.time.speed / 400); // dusk in five seconds: the eye keeps up
    exposure = exposure < 0 ? want : exposure * Math.pow(want / exposure, 1 - Math.exp(-dt * (want < exposure ? 3.2 : 1.1) * rush));
    renderer.toneMappingExposure = exposure;
    // By lamplight white walls are held lower than by day: the lit shade is the brightest thing in the room, not the plaster beside it.
    uni.uKnee.value = exposure / (2.6 + 3.4 * day.day);
    post.glow = 1 - 0.55 * day.day;
    // Two exposures in one picture: the garden is held back until it reads, instead of burning out behind the room.
    const k = exposure * (day.sky.g + 0.4 * day.beam.g * 0.15);
    view.held = (2.4 + 3 * day.day * (1 - day.dusk)) / (k + 2.1);
    // From dusk on, a lamp-lit room is far brighter than the garden: the glass turns dark and gives the room back.
    const lit = 1 - (dayMean * lum(day.sky)) / Math.max(lights.level(), 1e-9);
    view.held *= 1 / (1 + day.dusk * (0.6 + 9 * THREE.MathUtils.clamp(lit, 0, 1)));
    // Night sky through cloth: hardly blue any more, or unlit folds would glow like ink beside a lamp.
    const back = curtains.uniforms.uBack.value.copy(day.sky),
      grey = lum(back);
    back.lerp(tmp.setRGB(grey, grey, grey), 0.55 * day.night).multiplyScalar(2.2 * Math.pow(view.held, 0.7) * (1 - 0.6 * day.night));
  }

  /** Draws the shadow maps once into being: a lit material cannot be drawn without them. What else this draws is nothing, and of one shader for all. */
  const plain = new THREE.RawShaderMaterial({
      vertexShader: 'void main() { gl_Position = vec4( 2.0 ); }',
      fragmentShader: 'void main() { gl_FragColor = vec4( 0.0 ); }',
    }),
    dot = new THREE.WebGLRenderTarget(1, 1),
    nobody = new THREE.OrthographicCamera();
  nobody.layers.mask = camera.layers.mask;
  function warmShadows(): void {
    renderer.shadowMap.needsUpdate = true;
    scene.overrideMaterial = plain;
    renderer.setRenderTarget(dot);
    renderer.render(scene, nobody);
    renderer.setRenderTarget(null);
    scene.overrideMaterial = null;
  }

  function apply(q: QualityLevel): void {
    level = q;
    spec = LEVELS[q];
    const sun = beam.size(spec.sun),
      near = key.size(spec.key);
    if ((sun || near) && !first) warmShadows();
    dust.count(spec.dust);
    room.whole.value = spec.whole;
    mirror.scale = spec.mirror;
    mirror.every = spec.mirrorEvery;
    if (!spec.mirror) mirror.letGo();
    post.configure({ samples: spec.samples, ao: spec.ao, bloom: spec.bloom, dof: spec.dof });
    post.spare(spec.post, spec.ao > 0);
    for (const t of room.textures) sharpen(renderer, t, Math.min(spec.anisotropy, renderer.capabilities.getMaxAnisotropy()));
  }
  /**
   * Makes the shaders of a level ready, a few at a time (`slice`: milliseconds), while the present level goes on being drawn or files still come
   * in. All are asked for before the first is waited for, so the driver can work on many side by side. Those for the canvas and those for the
   * pictures before it differ. Resolves once the graphics chip has them all; `told` how many it has.
   */
  async function shaders(q: QualityLevel, slice = SLICE, told?: (share: number) => void): Promise<void> {
    const all = renderer.info.programs as unknown as { isReady(): boolean }[],
      to = LEVELS[q].post ? [post.target] : [post.target, null],
      kinds = new Map<string, THREE.Mesh>(),
      lamps: THREE.Object3D[] = [],
      gather = (o: THREE.Object3D): void => {
        const m = o as THREE.Mesh;
        if (m.material && [m.material].flat().some(k => k.visible)) kinds.set(shaderOf(m), m);
      };
    if (LEVELS[q].cube !== spec.cube) {
      coming = photographs(LEVELS[q].cube, probes.rounds);
      while (!coming.ready) await pause();
    }
    const dress = (x: QualityLevel): void => {
      if (q !== level) opts.dress?.(x);
      if (coming) (x === q ? coming : probes).wear();
    };
    scene.traverse(gather);
    opts.samples?.()?.traverse(gather);
    scene.traverseVisible(o => {
      if ((o as THREE.Light).isLight || (o as { isLightProbeGrid?: boolean }).isLightProbeGrid) lamps.push(o);
    });
    // The scene with nothing in it but its light: three looks through all of it anew for every shader.
    const lit = Object.assign(Object.create(scene) as THREE.Scene, {
        traverseVisible: (f: (o: THREE.Object3D) => void) => lamps.forEach(f),
      }),
      things = [...kinds.values()],
      // The shadows of all plain meshes are drawn by one material of three's, with the shader made for the first of them.
      first = things.find(m => m.castShadow && !m.customDepthMaterial);
    post.define(LEVELS[q]);
    post.warm(dust.scene, LEVELS[q].post, LEVELS[q].ao > 0);
    post.define(spec);
    for (let i = 0; i < things.length; ) {
      dress(q);
      const until = performance.now() + slice;
      do {
        const mesh = things[i],
          one = { traverse: (f: (o: THREE.Object3D) => void) => f(mesh), traverseVisible: () => {} } as unknown as THREE.Object3D,
          own = mesh.material;
        // Mirror and reflections leave out what is on the layer of details, and all pictures what is only there for its shadow.
        for (const t of mesh.userData.shade ? [] : mesh.layers.isEnabled(0) ? to : to.slice(-1)) {
          renderer.setRenderTarget(t);
          renderer.compile(one, camera, lit);
        }
        if (mesh === first || (mesh.castShadow && mesh.customDepthMaterial)) {
          mesh.material = shadeOf(mesh);
          renderer.setRenderTarget(dot);
          renderer.compile(one, camera, lit);
          mesh.material = own;
        }
      } while (++i < things.length && performance.now() < until);
      renderer.setRenderTarget(null);
      dress(level);
      await pause();
    }
    // With a lost context they are all gone, and the list with them: whoever brings the picture back has them made again.
    for (let had = -1; renderer.info.programs === (all as unknown); await pause()) {
      const done = all.filter(p => p.isReady()).length;
      if (done !== had) told?.((had = done) / all.length);
      if (done === all.length) return;
    }
  }
  async function change(q: QualityLevel): Promise<void> {
    if (q === level) {
      stage.resize(width, height, dpr);
      return;
    }
    making = true;
    try {
      await shaders(q);
      const work = opts.ahead?.(q);
      for (let until = 0; work && !work.next().done; )
        if (performance.now() > until) {
          await pause();
          until = performance.now() + SLICE;
        }
    } catch (e) {
      console.warn('Shaders ahead of time:', e); // they are then made when first drawn
    }
    making = false;
    next = q;
  }
  /** From one picture to the next: the new size wipes the canvas, so this comes right before it is drawn again. */
  function swap(q: QualityLevel): void {
    const had = spec.lightmap;
    next = null;
    apply(q);
    if (coming) {
      coming.wear();
      probes.dispose();
      probes = coming;
      coming = null;
    }
    listeners.forEach(f => f(q));
    stage.resize(width, height, dpr);
    // The running set stays until the new one is in; if it cannot be fetched (offline) the room simply keeps it.
    if (spec.lightmap !== had) void lights.load(spec.lightmap, sunLayers(bounce)).catch(() => undefined);
  }

  const stage: Stage = {
    renderer,
    scene,
    camera,
    map,
    light,
    fixtures: room.fixtures,
    get quality() {
      return level;
    },
    curtainEdge: (side, y, out) => curtains.edge(side, y, out),
    laptopPose(aspect, outPos, outTarget) {
      const g = room.display.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox!;
      b.getCenter(outTarget).applyMatrix4(room.display.matrixWorld);
      const n = v.set(0, 0.0872, 0.9962),
        h = 0.2099,
        w = 0.3057,
        fov = 34;
      // Fit the panel's height or width, whichever is tighter, with a margin of bezel around it.
      const t = Math.tan((fov * Math.PI) / 360),
        d = Math.max(((h / 2) * 1.1) / t, ((w / 2) * 1.08) / (t * aspect));
      outPos.copy(outTarget).addScaledVector(n, d);
      return fov;
    },
    setLaptopImage(c) {
      const m = room.display.material;
      if (laptopTex?.image !== c) {
        laptopTex?.dispose();
        laptopTex = new THREE.CanvasTexture(c);
        laptopTex.flipY = false;
        laptopTex.colorSpace = THREE.SRGBColorSpace;
        laptopTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        m.emissiveMap = laptopTex;
      }
      laptopNew = true;
    },
    watch(t) {
      tv.watch(t);
    },
    setFocus(m, lit = 1) {
      if (!sound('focus', m ?? 1, lit)) return;
      focus = m;
      free = lit;
      if (m !== null) {
        if (focusAmt < 0.02) focusAt = m;
      }
    },
    update(dt, state) {
      if (next) swap(next);
      const { position: p, quaternion: q } = camera;
      if (sound('camera', p.x + p.y + p.z, q.x + q.y + q.z + q.w)) {
        stood.copy(p);
        faced.copy(q);
      } else {
        p.copy(stood);
        q.copy(faced);
      }
      time += dt;
      if (!rested && time > 5) {
        rested = true;
        void lights.rest();
      }
      urgent = Math.max(0, urgent - dt);
      setLights(dt, state);
      if (first) lights.flush();
      else lights.update();
      contact.update(camera.position);
      if ((sweep -= dt) <= 0) {
        sweep = 1;
        key.spareWire(scene);
      }
      // Shadows from moving things: from the strongest source, around the cage or whatever the player leans over.
      camera.getWorldDirection(fwd);
      key.update(dt, camera.position, fwd, CAGE, uni.uSrc.value, lights, spec.keyEvery);
      uni.uKeyShare.value = key.share;
      light.keyDir.copy(key.dir);
      light.keyColor.copy(key.light.color).multiplyScalar(key.light.intensity);
      lights.irradiance(CAGE, v.set(0, 1, 0), light.ambient);
      light.day = day.day * (0.1 + 0.9 * curtains.open);
      light.atCage = 1 - Math.exp((-(light.ambient.g + light.keyColor.g) / dayMean) * 1.6);
      lights.irradiance(ROOM_EYE, v.set(0, 1, 0), flat);
      uni.uEnvE.value = Math.max(1e-5, flat.g * 0.62);
      mirror.setFlat(flat.multiplyScalar(0.18));
      dust.update(time, tmp.copy(day.beam).multiplyScalar(into * sunHeld), exposure);
      screen = laptopTex ? 2.6 / Math.max(exposure, 0.05) : 0;
      tv.update(dt, exposure, light.day);
      const f = focus !== null ? 1 : 0;
      focusAmt += (f - focusAmt) * (1 - Math.exp(-dt * 5));
      if (focus !== null) focusAt += (focus - focusAt) * (1 - Math.exp(-dt * 7));
      post.setFocus(focusAt, focusAmt);
      adapt(dt, state);
      scene.updateMatrixWorld();
      if (first) {
        warmShadows();
        for (const p of [probes, coming]) p?.flush(lights.version, lights.level());
        first = false;
      } else (coming && !coming.ready ? coming : probes).update(dt, lights.version, urgent > 0, lights.level());
      scene.environmentIntensity = probes.gain(0, lights.level());
      const shine = probes.gain(1, lights.level());
      for (const m of room.shiny) m.envMapIntensity = shine;
      view.glassMaterial.envMapIntensity = shine * view.held; // what the pane mirrors is held back with what it shows
    },
    render() {
      camera.updateMatrixWorld();
      px.value = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
      mirror.render(renderer, scene, camera, renderer.domElement.width, renderer.domElement.height);
      if (spec.post) {
        dust.over(post.lens(lens), post.depth, camera);
        post.render(scene, camera, dust.scene);
      } else {
        dust.over(lens.setScalar(0), null, camera);
        post.direct(scene, camera, dust.scene);
      }
    },
    resize(w, h, ratio) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      dpr = ratio;
      renderer.setDrawingBufferSize(width, height, Math.min(ratio, spec.dpr) * auto.scale);
      post.resize(renderer.domElement.width, renderer.domElement.height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },
    frame(ms, state) {
      if (making || next) return;
      const q = state.settings.quality;
      if (q !== 'auto') {
        if (q !== level) {
          auto.scale = 1;
          auto.level = q;
          void change(q);
        }
        return;
      }
      if (auto.frame(ms)) void change(auto.level);
      else if (auto.level !== level) auto.level = level;
    },
    on(_what, f) {
      listeners.push(f);
    },
    ready: told => shaders(level, LOADING, told),
    async revive() {
      lights.forget();
      rested = false;
      const letGo = holdTranscoder();
      try {
        await Promise.all([getBack(), lights.load(spec.lightmap, sunLayers(bounce))]);
      } finally {
        letGo();
      }
      beam.light.shadow.needsUpdate = key.light.shadow.needsUpdate = true;
      mirror.letGo();
      first = true; // light, shadow maps and reflections are made anew, as at the start
    },
  };
  apply(level);
  stage.resize(width, height, dpr);
  // The driver can begin with the room while everything else is still on its way. (What fails here is asked for again by `ready`.)
  void shaders(level, LOADING).catch(() => undefined);
  return stage;
}
