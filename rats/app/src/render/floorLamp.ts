import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { slab } from './room';
import { reflective, type RoomUniforms } from './roomMaterial';
import shape from './floorLamp.json';

/**
 * A brass reading lamp with a linen shade between the cage table and the desk: the light the rats' evenings are seen by.
 * Its light on the room is baked from the same numbers (tools/room/floorlamp.py), so shape and pool of light belong together.
 */
const { r0, y0, r1, y1 } = shape.shade,
  BULB = shape.bulb;
const v2 = (p: number[][]): THREE.Vector2[] => p.map(([x, y]) => new THREE.Vector2(x, y));

/** Where its light comes from: seen from the cage, the open lower rim of the shade. */
export const FLOOR_LAMP = new THREE.Vector3(shape.at[0], shape.at[1] + 1.3, shape.at[2]);

export class FloorLamp {
  readonly group = new THREE.Group();
  /** What the player points at. */
  readonly touch: THREE.Mesh;
  readonly brass: THREE.MeshStandardMaterial;
  private readonly shade: THREE.MeshStandardMaterial;
  private readonly bulb: THREE.MeshStandardMaterial;
  private readonly glow = new THREE.Color();
  private power = 0;

  constructor(u: RoomUniforms) {
    const g = this.group;
    g.name = 'floor lamp';
    g.position.fromArray(shape.at);
    this.brass = reflective(
      new THREE.MeshStandardMaterial({ color: new THREE.Color(0.78, 0.6, 0.36), metalness: 1, roughness: 0.26, name: 'lamp brass' }),
      u,
    );
    this.shade = linenShade(u);
    this.bulb = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.8, 0.79, 0.77), roughness: 0.25, emissive: 0x000000, name: 'lamp bulb' });
    const cord = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.1, 0.075, 0.05), roughness: 0.75, name: 'lamp cord' });

    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, shadow = true): THREE.Mesh => {
      const m = new THREE.Mesh(geometry, material);
      m.castShadow = shadow;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };
    add(brassGeometry(), this.brass);
    const cloth = add(
      new THREE.LatheGeometry(
        v2([
          [r0, y0],
          [r1, y1],
        ]),
        72,
      ),
      this.shade,
    );
    add(tapes(), this.shade);
    add(new THREE.SphereGeometry(BULB.r, 24, 16).translate(0, BULB.y, 0), this.bulb, false);
    add(cordGeometry(), cord, false);
    add(socketGeometry(), new THREE.MeshStandardMaterial({ color: new THREE.Color(0.8, 0.785, 0.755), roughness: 0.34, name: 'socket' }), false);
    g.add(contactShade());

    // Reflection photographs see a dimmer lamp: smeared over a coarse picture it would whiten every polished board.
    cloth.onBeforeRender = (_r, _s, cam) => this.shine((cam as THREE.PerspectiveCamera).fov < 0 ? 0.35 : 1);

    this.touch = new THREE.Mesh(touchGeometry(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, visible: false }));
    this.touch.visible = false;
    this.touch.name = 'floor lamp';
    g.add(this.touch);
    g.traverse(o => {
      o.updateMatrix();
      o.matrixAutoUpdate = false;
    });
    g.updateMatrixWorld(true);
  }

  /** Light colour and radiance of the shade. */
  set(colour: THREE.Color, power: number): void {
    this.glow.copy(colour);
    this.power = power;
    this.shine(1);
  }
  private shine(k: number): void {
    this.shade.emissive.copy(this.glow);
    this.shade.emissiveIntensity = this.power * k;
    this.bulb.emissive.copy(this.glow);
    this.bulb.emissiveIntensity = this.power * k * 6;
  }
}

/** Stand, shade carrier, finial and pull chain in one draw. */
function brassGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [new THREE.LatheGeometry(v2(shape.brass), 48)];
  const ring = (r: number, y: number, w = 0.0016): THREE.BufferGeometry =>
    new THREE.TorusGeometry(r, w, 8, 72).rotateX(Math.PI / 2).translate(0, y, 0);
  parts.push(ring(r1 - 0.002, y1 - 0.004), ring(r0 - 0.002, y0 + 0.004));
  // Harp: a hoop from the socket round the bulb to the spokes of the upper ring.
  const top = y1 - 0.012,
    hoop = new THREE.CatmullRomCurve3(
      [
        [0.016, 1.262],
        [0.042, 1.285],
        [0.052, 1.345],
        [0.045, 1.42],
        [0.022, top - 0.008],
        [0, top],
      ].map(([x, y]) => new THREE.Vector3(x, y, 0)),
    );
  for (const side of [0, Math.PI]) parts.push(new THREE.TubeGeometry(hoop, 24, 0.0019, 6).rotateY(side));
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.LineCurve3(new THREE.Vector3(0, top, 0), new THREE.Vector3(r1 - 0.002, y1 - 0.004, 0));
    parts.push(new THREE.TubeGeometry(spoke, 1, 0.0014, 6).rotateY(0.4 + (i * Math.PI * 2) / 3));
  }
  parts.push(
    new THREE.LatheGeometry(
      v2([
        [0, top - 0.004],
        [0.011, top - 0.004],
        [0.012, top],
        [0.005, top + 0.004],
        [0.004, top + 0.012],
        [0.008, top + 0.02],
        [0.0085, top + 0.026],
        [0.006, top + 0.032],
        [0, top + 0.035],
      ]),
      20,
    ),
  );
  // Pull chain: beads on a thread, with a drop to take hold of.
  const x = 0.03,
    z = 0.012;
  parts.push(new THREE.CylinderGeometry(0.0022, 0.0022, 0.02, 8).rotateZ(Math.PI / 2).translate(0.022, 1.248, z));
  for (let i = 0; i < 30; i++) parts.push(new THREE.SphereGeometry(0.0013, 6, 4).translate(x, 1.245 - i * 0.0037, z));
  parts.push(
    new THREE.LatheGeometry(
      v2([
        [0, 1.112],
        [0.0045, 1.116],
        [0.0052, 1.122],
        [0.0034, 1.131],
        [0.0014, 1.138],
        [0, 1.138],
      ]),
      12,
    ).translate(x, 0, z),
  );
  return mergeGeometries(parts.map(p => (p.index ? p.toNonIndexed() : p)))!;
}

/** A little more than the lamp itself, foot, rod and shade each for itself: past the thin rod one points at the desk behind it. */
export const touchGeometry = (): THREE.BufferGeometry =>
  new THREE.LatheGeometry(
    v2([
      [0.15, 0],
      [0.15, 0.05],
      [0.045, 0.06],
      [0.045, y0 - 0.02],
      [r0 + 0.03, y0 - 0.02],
      [r1 + 0.03, y1 + 0.03],
      [0, y1 + 0.03],
    ]),
    12,
  );

/** Folded tape round both rims. */
function tapes(): THREE.BufferGeometry {
  const slope = (r1 - r0) / (y1 - y0);
  const band = (y: number, h: number): THREE.BufferGeometry => {
    const r = (q: number): number => r0 + (q - y0) * slope;
    return new THREE.LatheGeometry(
      v2([
        [r(y) - 0.0012, y],
        [r(y) + 0.0013, y + 0.0004],
        [r(y + h) + 0.0013, y + h - 0.0004],
        [r(y + h), y + h],
      ]),
      72,
    );
  };
  return mergeGeometries([band(y0 - 0.0006, 0.011), band(y1 - 0.0104, 0.011)])!;
}

/** The wall socket behind the cage table that the lamp hangs on: its middle on the face of the panel, in the room. */
const SOCKET = new THREE.Vector3(-2.911, 0.3, -0.1).sub(new THREE.Vector3().fromArray(shape.at));

/** The flex leaves the foot towards the wall, follows the skirting behind the cage table and climbs to its plug. */
function cordGeometry(): THREE.BufferGeometry {
  const { x, y, z } = SOCKET,
    wall = x + 0.028;
  const line = new THREE.CatmullRomCurve3(
    [
      [-0.1, 0.006, 0.09],
      [-0.15, 0.004, 0.14],
      [wall + 0.035, 0.004, 0.26],
      [wall + 0.004, 0.004, 0.37],
      [wall, 0.004, 0.5],
      [wall, 0.005, z - 0.07],
      [wall, 0.03, z - 0.012],
      [wall, 0.1, z],
      [wall, y - 0.06, z],
      [x + 0.032, y - 0.022, z],
    ].map(p => new THREE.Vector3().fromArray(p)),
  );
  // The plug: a round body with a short collar for the flex.
  const plug = new THREE.CylinderGeometry(0.0175, 0.0195, 0.03, 28).rotateZ(-Math.PI / 2).translate(x + 0.024, y, z),
    collar = new THREE.CylinderGeometry(0.0075, 0.0048, 0.02, 14).translate(x + 0.032, y - 0.022, z);
  return mergeGeometries([new THREE.TubeGeometry(line, 72, 0.0032, 7), plug, collar])!;
}

/** Plate and raised rim of the socket. */
function socketGeometry(): THREE.BufferGeometry {
  const rim = new THREE.LatheGeometry(
    v2([
      [0.0205, 0.004],
      [0.0205, 0.0095],
      [0.0225, 0.0105],
      [0.0245, 0.0095],
      [0.0255, 0.005],
    ]),
    40,
  ).rotateX(Math.PI / 2);
  return mergeGeometries([slab(0.078, 0.078, 0.005, 0.007), rim.toNonIndexed()])!
    .rotateY(Math.PI / 2)
    .translate(SOCKET.x, SOCKET.y, SOCKET.z);
}

/** The bakes of sky and sun do not know the lamp: a soft dark ring where the foot meets the floor. */
function contactShade(): THREE.Mesh {
  const n = 128,
    c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d')!,
    fade = ctx.createRadialGradient(n / 2, n / 2, n * 0.3, n / 2, n / 2, n / 2);
  fade.addColorStop(0, 'rgba(0,0,0,.4)');
  fade.addColorStop(0.3, 'rgba(0,0,0,.14)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, n, n);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 0.44).rotateX(-Math.PI / 2).translate(0, 0.0012, 0),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      name: 'lamp contact shade',
    }),
  );
  m.renderOrder = 1;
  return m;
}

/** Linen over a frame: thread and slubs in colour and glow, brightest level with the bulb, brighter still on the inside. */
function linenShade(u: RoomUniforms): THREE.MeshStandardMaterial {
  const w = 512,
    h = 256,
    c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!,
    img = ctx.createImageData(w, h);
  let s = 4711;
  const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  const warp = Float32Array.from({ length: w }, () => rnd()),
    weft = Float32Array.from({ length: h }, () => rnd());
  const slub = Float32Array.from({ length: h }, () => (rnd() > 0.86 ? rnd() : 0)),
    at = Float32Array.from({ length: h }, () => rnd() * w);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = Math.min(Math.abs(x - at[y]), w - Math.abs(x - at[y])),
        thick = slub[y] * Math.max(0, 1 - d / 70);
      const k = 236 - 16 * warp[x] - 20 * weft[y] - 26 * thick - 6 * rnd(),
        i = (y * w + x) * 4;
      img.data[i] = k;
      img.data[i + 1] = k * 0.985;
      img.data[i + 2] = k * 0.955;
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  t.anisotropy = 4;
  const m = reflective(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.9, 0.87, 0.81),
      map: t,
      emissiveMap: t,
      emissive: 0x000000,
      roughness: 0.95,
      side: THREE.DoubleSide,
      name: 'lamp shade',
    }),
    u,
  );
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    compile.call(m, shader, r);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
  // The cloth is lit most level with the bulb. What comes through goes mostly straight on: where the line of sight passes the bulb there is a
  // hot spot, near white, and toward the rims and the outline the shade sinks into the colour of the linen.
  vec3 toBulb = vec3( ${shape.at[0].toFixed(3)}, ${(shape.at[1] + BULB.y).toFixed(3)}, ${shape.at[2].toFixed(3)} ) - vRoomPos;
  float up = toBulb.y / ${((r0 + r1) / 2).toFixed(3)}, past = length( cross( toBulb, normalize( vRoomPos - cameraPosition ) ) ) / 0.062;
  float lit = 0.72 / pow( 1.0 + up * up, 1.5 ) + 0.75 / ( 1.0 + past * past );
  totalEmissiveRadiance *= mix( vec3( 1.0, 0.74, 0.46 ), vec3( 1.0, 0.95, 0.86 ), min( 1.0, lit ) ) * lit * ( gl_FrontFacing ? 1.0 : 1.7 );`,
    );
  };
  m.customProgramCacheKey = () => 'lampshade2';
  return m;
}
