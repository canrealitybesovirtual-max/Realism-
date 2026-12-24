import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { LampId, RoomMap, Stage } from '../core/types';
import { roomMaterial, reflective, type RoomUniforms } from './roomMaterial';
import { velvet } from './velvet';

/** Everything static in the room, built from the packed model: about twenty draw calls. */
export interface Room {
  group: THREE.Group;
  get(name: string): THREE.Mesh;
  /** Materials that reflect the room probe. */
  shiny: THREE.MeshStandardMaterial[];
  lampGlass: Record<LampId, THREE.MeshStandardMaterial>;
  fixtures: Stage['fixtures'];
  display: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  textures: THREE.Texture[];
}

const LAMP_OF: Record<LampId, string> = { pendant: 'lamp_pendant', ceiling: 'lamp_ceiling', vanity: 'lamp_vanity' };
const col = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
type P = THREE.MeshPhysicalMaterialParameters;

/** Surface recipes. `atlas` 0 = shell light map, 1 = floor and furniture, null = none. */
const LOOK: Record<string, { atlas: 0 | 1 | null; p: P; maps?: string; bump?: number }> = {
  wall: { atlas: 0, p: { color: col(0.86, 0.85, 0.828), roughness: 0.78 } },
  moulding: { atlas: 0, p: { color: col(0.875, 0.866, 0.846), roughness: 0.48 } },
  joinery: { atlas: 0, p: { color: col(0.865, 0.856, 0.836), roughness: 0.34 } },
  floor: { atlas: 1, maps: 'bnr', bump: 0.55, p: { color: col(1.25, 1.12, 1.0), roughness: 1.15, clearcoat: 0.2, clearcoatRoughness: 0.2 } },
  rug: {
    atlas: 1,
    maps: 'bn',
    bump: 1.0,
    p: { color: col(1.05, 1.0, 0.95), roughness: 0.95, sheen: 0.4, sheenRoughness: 0.7, sheenColor: col(0.34, 0.32, 0.3) },
  },
  wood: { atlas: 1, maps: 'br', p: { color: col(1.7, 1.55, 1.45), roughness: 1.3, clearcoat: 0.55, clearcoatRoughness: 0.09 } },
  velvet: {
    atlas: 1,
    maps: 'n',
    bump: 0.6,
    p: {
      color: col(0.135, 0.0105, 0.018),
      roughness: 0.95,
      specularIntensity: 0.25,
      sheen: 1,
      sheenRoughness: 0.42,
      sheenColor: col(0.24, 0.028, 0.042),
    },
  },
  metal: { atlas: null, p: { color: 0xffffff, vertexColors: true, metalness: 1, roughness: 0.2 } },
  sheet: { atlas: 1, p: { color: col(0.84, 0.83, 0.81), roughness: 0.86, sheen: 0.25, sheenRoughness: 0.5, sheenColor: col(0.4, 0.4, 0.4) } },
  linen: {
    atlas: 1,
    maps: 'bn',
    bump: 0.8,
    p: { color: 0xffffff, vertexColors: true, roughness: 0.95, sheen: 0.35, sheenRoughness: 0.6, sheenColor: col(0.35, 0.33, 0.3) },
  },
  marble: { atlas: 1, maps: 'b', p: { color: 0xffffff, roughness: 0.07 } },
  lacquer: { atlas: 1, p: { color: col(0.78, 0.775, 0.76), roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.05 } },
  black: { atlas: 1, p: { color: col(0.018, 0.018, 0.019), roughness: 0.32 } },
  print: { atlas: 0, maps: 'b', p: { color: col(0.92, 0.92, 0.92), roughness: 0.42 } },
  table: { atlas: 1, maps: 'bnrm', p: { color: col(0.74, 0.76, 0.86), roughness: 1, metalness: 1 } },
  laptop: { atlas: null, maps: 'bnrm', p: { color: 0xffffff, roughness: 1, metalness: 1 } },
};
/** Cheap enough and flat enough to leave out of the sun's shadow map. */
const NO_SHADOW = new Set(['wall', 'moulding', 'floor', 'rug', 'print', 'laptop', 'marble']);

/** Solid parts of the window in its plane: y from, to, z from, to; a few millimetres in from their edges. */
const SASHES = [
  [0.0, 2.9, -1.258, -1.109],
  [0.0, 2.9, -0.43, -0.226],
  [0.0, 2.9, 0.503, 0.707],
  [0.0, 2.9, 1.387, 1.535],
  [0.0, 0.103, -1.2, 1.5],
  [2.748, 2.9, -1.2, 1.5],
] as const;

export function buildRoom(gltf: THREE.Object3D, u: RoomUniforms, maps: [THREE.Texture, THREE.Texture], map: RoomMap): Room {
  const group = new THREE.Group();
  group.name = 'room';
  const by = new Map<string, THREE.Mesh>();
  gltf.updateMatrixWorld(true);
  gltf.traverse(o => {
    if ((o as THREE.Mesh).isMesh) by.set(o.name || o.parent!.name, o as THREE.Mesh);
  });
  const get = (n: string): THREE.Mesh => {
    const m = by.get(n);
    if (!m) throw new Error(`room.glb has no mesh "${n}"`);
    return m;
  };
  const shiny: THREE.MeshStandardMaterial[] = [],
    textures = new Set<THREE.Texture>();

  for (const [name, m] of by) {
    // Bake the dequantisation transform out of the hierarchy: one flat list of static meshes.
    const world = m.matrixWorld.clone();
    group.add(m);
    m.matrix.copy(world);
    m.matrixAutoUpdate = false;
    m.matrixWorldNeedsUpdate = true;
    m.name = name;
    const src = m.material as THREE.MeshStandardMaterial;
    const look = LOOK[name === 'lid' ? 'laptop' : name];
    if (!look) continue;
    const p: P = { ...look.p },
      has = look.maps ?? '';
    if (has.includes('b')) p.map = src.map;
    if (has.includes('n')) {
      p.normalMap = src.normalMap;
      p.normalScale = new THREE.Vector2(look.bump ?? 1, look.bump ?? 1);
    }
    if (has.includes('r')) p.roughnessMap = src.roughnessMap;
    if (has.includes('m')) p.metalnessMap = src.metalnessMap;
    const physical = !!(p.clearcoat || p.sheen);
    const mat = physical ? new THREE.MeshPhysicalMaterial(p) : new THREE.MeshStandardMaterial(p as THREE.MeshStandardMaterialParameters);
    mat.name = name;
    // The curtain-facing sides of thin cloth and door leaves are modelled once: both sides show.
    mat.side = name === 'wall' || name === 'moulding' || name === 'floor' ? THREE.FrontSide : THREE.DoubleSide;
    // Metal and the laptop have no light map: the probe grid lights them like moving things.
    m.material = look.atlas === null ? reflective(mat, u) : roomMaterial(mat, u, maps[look.atlas], look.atlas === 0);
    if (name === 'velvet') velvet(mat);
    shiny.push(mat);
    m.receiveShadow = true;
    m.castShadow = !NO_SHADOW.has(name);
    for (const t of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap])
      if (t) {
        textures.add(t);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
      }
  }

  // Cloth is bent in its vertex shader, which thinks in room coordinates.
  for (const n of ['curtain', 'sheer']) unpack(get(n));

  // Lamp glass: opal when off, lit from inside when on.
  const lampGlass = {} as Room['lampGlass'];
  for (const id of ['pendant', 'ceiling', 'vanity'] as const) {
    const g = (lampGlass[id] = new THREE.MeshStandardMaterial({
      color: col(0.72, 0.71, 0.69),
      roughness: 0.3,
      emissive: 0x000000,
      name: `lamp ${id}`,
      side: THREE.DoubleSide,
    }));
    get(LAMP_OF[id]).material = g;
  }
  const tv = get('tvglass');
  tv.material = reflective(new THREE.MeshPhysicalMaterial({ color: col(0.004, 0.004, 0.0045), roughness: 0.09, clearcoat: 0, name: 'tv glass' }), u);
  shiny.push(tv.material as THREE.MeshStandardMaterial);
  const display = get('display') as Room['display'];
  display.material = reflective(
    new THREE.MeshPhysicalMaterial({
      color: 0x030303,
      roughness: 0.3,
      specularIntensity: 0.5,
      emissive: 0xffffff,
      emissiveIntensity: 0,
      name: 'laptop screen',
    }),
    u,
  );
  // The film curve lifts and flattens the picture; a steeper one here keeps print on the page readable.
  const compile = display.material.onBeforeCompile;
  display.material.onBeforeCompile = (s, r) => {
    compile.call(display.material, s, r);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
#ifdef USE_EMISSIVEMAP
  totalEmissiveRadiance *= pow( emissiveColor.rgb, vec3( 0.45 ) );
#endif`,
    );
  };
  display.material.customProgramCacheKey = () => 'display1';
  shiny.push(display.material);

  // Triangles nobody can see were left out of the model, and here and there a hairline is open between the pieces. Behind the walls and their
  // mouldings it is as light as the paint, so no dark dots show; under the floor boards and the hems of cloth it is dark.
  const B = [-3.64, -0.012, -1.99, 1.79, 3.43, 1.77],
    shell = new THREE.BoxGeometry(B[3] - B[0], B[4] - B[1], B[5] - B[2]);
  shell.translate((B[0] + B[3]) / 2, (B[1] + B[4]) / 2, (B[2] + B[5]) / 2);
  shell.setIndex(Array.from(shell.index!.array).slice(6)); // the first side (+X) is the window
  const tint = (g: THREE.BufferGeometry, side: THREE.Color, floor = side): THREE.BufferGeometry => {
    const n = g.getAttribute('normal'),
      c = new Float32Array(n.count * 3);
    for (let i = 0; i < n.count; i++) (n.getY(i) < -0.5 ? floor : side).toArray(c, i * 3);
    return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  };
  const paint = col(0.8, 0.8, 0.8),
    parts = [tint(shell, paint, col(0.004, 0.004, 0.004))];
  // Posts and rails of the window: the garden must not shine through their seams.
  for (const [y0, y1, z0, z1] of SASHES)
    parts.push(
      tint(new THREE.PlaneGeometry(z1 - z0, y1 - y0).rotateY(Math.PI / 2).translate(1.829, (y0 + y1) / 2, (z0 + z1) / 2), paint),
    );
  // Rug and boards end in a ragged line a hand's breadth under the bed. What shows of the gap from close by is shaded rug, not a black tooth.
  // Its normals point down, away from sun and window: nothing here casts a shadow on it.
  const rug = tint(new THREE.PlaneGeometry(2, 1.2).rotateX(Math.PI / 2).translate(-0.3, 0.0088, -0.38), col(0.165, 0.162, 0.15)),
    n = rug.getAttribute('normal');
  for (let i = 0; i < n.count; i++) n.setY(i, 1);
  parts.push(rug);
  const dark = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true, reflectivity: 0, side: THREE.BackSide }));
  dark.matrixAutoUpdate = false;
  dark.name = 'backing';
  group.add(dark);

  // Boxes the player can point at; the merged meshes are not worth raycasting.
  const proxy = (name: string, pad = 0): THREE.Mesh => {
    const b = map.boxes.find(x => x.name === name)!;
    const s = [0, 1, 2].map(i => b.max[i] - b.min[i] + pad * 2);
    const m = new THREE.Mesh(new THREE.BoxGeometry(s[0], s[1], s[2]));
    m.visible = false;
    m.name = name;
    m.position.set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
    m.updateMatrixWorld();
    m.matrixAutoUpdate = false;
    group.add(m);
    return m;
  };
  const plate = switchPlate();
  group.add(plate);
  const pendant = proxy('pendant lamp', 0.03);
  const fixtures: Room['fixtures'] = {
    lamps: { pendant: [pendant], ceiling: [plate], vanity: [proxy('vanity lamp', 0.01)] },
    curtains: [proxy('curtain')],
    laptop: proxy('laptop'),
    screen: display,
    door: proxy('door'),
    stool: proxy('stool'),
    bed: [proxy('bed')],
  };
  return { group, get, shiny, lampGlass, fixtures, display, textures: [...textures] };
}

/** Packed 16-bit positions and normals back to floats in room space. */
function unpack(m: THREE.Mesh): void {
  const g = m.geometry;
  for (const k of ['position', 'normal', 'uv']) {
    const a = g.getAttribute(k);
    if (!a) continue;
    const f = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
    g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
  }
  g.applyMatrix4(m.matrix);
  m.matrix.identity();
  m.matrixWorld.identity();
}

/** A plate with round corners and a small bevel, lying in x and y, its front towards +z. */
export function slab(w: number, h: number, d: number, r: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape(),
    x = w / 2,
    y = h / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r);
  s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r);
  s.quadraticCurveTo(-x, -y, -x + r, -y);
  return new THREE.ExtrudeGeometry(s, {
    depth: d,
    bevelEnabled: true,
    bevelSize: 0.0012,
    bevelThickness: 0.0012,
    bevelSegments: 3,
    curveSegments: 6,
  });
}

/** A rocker switch beside the door: the ceiling lights need something to press. Bevelled plate, rocker, two screws' worth of depth. */
function switchPlate(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'light switch';
  const mat = new THREE.MeshPhysicalMaterial({ color: col(0.8, 0.785, 0.755), roughness: 0.32, clearcoat: 0.4, clearcoatRoughness: 0.2 });
  const frame = new THREE.Mesh(slab(0.082, 0.082, 0.005, 0.006), mat),
    key = new THREE.Mesh(slab(0.056, 0.056, 0.004, 0.003), mat);
  key.position.z = 0.0062;
  key.rotation.x = 0.035;
  g.add(frame, key);
  g.position.set(0.235, 1.1, 1.539);
  g.rotation.y = Math.PI;
  g.traverse(o => {
    o.updateMatrix();
    o.matrixAutoUpdate = false;
  });
  return g;
}
