import {
  CustomBlending,
  CylinderGeometry,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  MeshDepthMaterial,
  MeshStandardMaterial,
  OneFactor,
  Quaternion,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Camera,
} from 'three';
import { NOISE, type Live, type Shader } from './glsl';

/** Bars as [x0,y0,z0, x1,y1,z1, radius] in the frame rat_cage.glb was modelled in. */
export type Bar = [number, number, number, number, number, number, number];

/** Unit shapes: a bar, and the bead of metal where two bars were spot welded (a short swelling along the upright). */
export const bar = (): BufferGeometry => new CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0);
const BEAD = [
  [0.5, 0],
  [1, 0.5],
  [0.5, 1],
] as const;
export const bead = (): BufferGeometry =>
  new LatheGeometry(
    BEAD.map(([r, y]) => new Vector2(r, y)),
    5,
  );

/** Between the bars of a wall, and the thinnest bar that belongs to the frame rather than to the mesh. */
const PITCH = 0.0126;
export const STOUT = 0.0015;
/**
 * How long a bar stays in the picture as the cage gets smaller: every second one goes first (0), then every fourth (1) and so on, while those
 * that stay take over their share of the metal. So a far cage still shows wires instead of an even grey pane. The frame (9) always stays.
 * With it, the way its neighbours lie, since a wall seen from the side is crowded much sooner than one seen from the front.
 */
function rank(b: Bar): [x: number, y: number, z: number, rank: number] {
  const rise = Math.abs(b[1] - b[4]);
  const upright = rise > 0.002;
  const front = Math.abs(b[2]) > 0.29 && Math.abs(b[2] - b[5]) < 0.02;
  const level = Math.abs(b[0] - b[3]) > 0.02;
  // Along x on the long walls, along z on the ends, and across whichever way a bar of the roof runs.
  const way = upright ? (front ? 0 : 2) : front ? 1 : level ? 2 : 0;
  // The beads of the welds go with the upright they sit on.
  if (b[6] > STOUT && (rise < 0.002 || rise > 0.02)) return [0, 0, 0, 9];
  const i = Math.abs(Math.round(b[way]! / PITCH)) % 8;
  return [+(way === 0), +(way === 1), +(way === 2), i === 0 ? 3 : i === 4 ? 2 : i % 2 === 0 ? 1 : 0];
}

/**
 * Steel wire. From across the room a bar is thinner than a pixel, and rows of such bars behind each other crawl and draw bows and blots that are
 * not there. So each is drawn a pixel wider on either side and every pixel works out how much of it the bar really covers: the thin bar becomes
 * a faint even line. Where bars would lie closer than three pixels, some hand their share over to the others (see `rank`).
 * How much of a pixel is wire is added to the alpha of the picture: the occlusion pass must not shade between bars (see post.ts).
 */
export function wireMaterial(u: Live): MeshStandardMaterial {
  const wire = new MeshStandardMaterial({
    name: 'wire',
    color: 0xb4b7ba,
    metalness: 1,
    roughness: 0.34,
    transparent: true,
    blending: CustomBlending,
  });
  wire.blendSrcAlpha = wire.blendDstAlpha = OneFactor;
  wire.onBeforeCompile = (s: Shader) => {
    s.uniforms.uRes = u.uRes;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aRank; uniform float uRes; varying vec4 vWire;')
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed=position;
        {
          vec4 c=modelViewMatrix*(instanceMatrix*vec4(0.,position.y,0.,1.));
          float w=projectionMatrix[2][3]<-.5?-c.z:1., px=2.*max(w,.01)/(projectionMatrix[1][1]*uRes);
          float r=length(instanceMatrix[0].xyz), wide=r/px, share=1.;
          vec3 side=mat3(modelViewMatrix)*aRank.xyz;
          float crowd=max(0.,log2(3.*px/(${PITCH}*max(.08,length(cross(side,normalize(c.xyz)))))));
          // The frame is what the eye makes out first: it keeps more of its weight than its width alone would give it.
          if(aRank.w>8.) wide=max(wide,mix(wide,.4,min(1.,crowd)));
          else { wide*=exp2(min(crowd,3.)); share=clamp(aRank.w+1.-crowd,0.,1.); }
          // The eight-sided bar must reach out to the last pixel on its flats too.
          transformed.xz*=(wide+1.)*1.08*px/r;
          vec3 off=mat3(modelViewMatrix)*(mat3(instanceMatrix)*vec3(transformed.x,0.,transformed.z)), way=cross(mat3(modelViewMatrix)*instanceMatrix[1].xyz,c.xyz);
          vWire=vec4(position.y*length(instanceMatrix[1].xyz),dot(off,way)/(max(length(way),1e-6)*px),wide,share);
        }`,
      );
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vWire;\n${NOISE}`).replace(
      '#include <roughnessmap_fragment>',
      `float roughnessFactor=roughness*(.8+.45*vn(vec3(vWire.x*300.,1.,2.)));
        diffuseColor.a*=vWire.w*(smoothstep(-1.,1.,vWire.y+vWire.z)-smoothstep(-1.,1.,vWire.y-vWire.z));
        if(diffuseColor.a<.02) discard;`,
    );
  };
  wire.customProgramCacheKey = () => 'rat-wire';
  return wire;
}

/** The bars' own shadow material: shared with plain meshes, three would look its program up again at every change between the two. */
const barDepth = new MeshDepthMaterial();
/** Name of the camera the player looks through (render/stage.ts). */
export const EYE = 'eye';
/** How far the eye goes before the bars are put in order again. */
const STEP = 0.03;

/** Bars drawn from the farthest to the nearest: a faint one laid down first would cut out those behind it. */
export function wires(unit: BufferGeometry, list: readonly Bar[], material: MeshStandardMaterial, u: Live): InstancedMesh {
  const n = list.length,
    g = new InstancedMesh(unit, material, n),
    ranks = new Float32Array(list.flatMap(rank)),
    order = new InstancedBufferAttribute(ranks.slice(), 4);
  g.name = 'wire';
  g.instanceMatrix.setUsage(DynamicDrawUsage);
  unit.setAttribute('aRank', order.setUsage(DynamicDrawUsage));
  const a = new Vector3(),
    d = new Vector3(),
    q = new Quaternion(),
    up = new Vector3(0, 1, 0),
    M = new Matrix4(),
    s = new Vector3();
  list.forEach((b, i) => {
    a.set(b[0], b[1], b[2]);
    d.set(b[3], b[4], b[5]).sub(a);
    const l = d.length();
    q.setFromUnitVectors(up, d.normalize());
    g.setMatrixAt(i, M.compose(a, q, s.set(b[6], l, b[6])));
  });
  g.castShadow = g.receiveShadow = true;
  g.customDepthMaterial = barDepth;
  g.renderOrder = 6;
  g.computeBoundingSphere();

  const placed = Float32Array.from(g.instanceMatrix.array),
    turn = Uint16Array.from({ length: n }, (_, i) => i),
    far = new Float32Array(n),
    eye = new Vector3(),
    last = new Vector3(Infinity, 0, 0),
    farther = (i: number, j: number): number => far[j]! - far[i]!;
  const sort = (camera: Camera): void => {
    if (eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(M.copy(g.matrixWorld).invert()).distanceToSquared(last) < STEP * STEP) return;
    last.copy(eye);
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      a.set(placed[o + 12]!, placed[o + 13]!, placed[o + 14]!);
      d.set(placed[o + 4]!, placed[o + 5]!, placed[o + 6]!);
      // To the point of the bar nearest the eye.
      const t = Math.min(1, Math.max(0, s.copy(eye).sub(a).dot(d) / d.lengthSq()));
      far[i] = a.addScaledVector(d, t).distanceToSquared(eye);
    }
    turn.sort(farther);
    const m = g.instanceMatrix.array,
      k = order.array;
    for (let i = 0; i < n; i++) {
      const from = turn[i]!;
      for (let c = 0; c < 16; c++) m[i * 16 + c] = placed[from * 16 + c]!;
      for (let c = 0; c < 4; c++) k[i * 4 + c] = ranks[from * 4 + c]!;
    }
    g.instanceMatrix.needsUpdate = order.needsUpdate = true;
  };
  g.onBeforeRender = (r, _, camera) => {
    // A thin bar's share of a pixel depends on how many pixels tall the picture is.
    u.uRes.value = r.getRenderTarget()?.viewport.w ?? r.domElement.height;
    // Mirrors show the cage small: they take the order the eye has.
    if (camera.name === EYE) sort(camera);
  };
  return g;
}
