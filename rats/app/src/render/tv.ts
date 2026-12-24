import * as THREE from 'three';
import { SCREEN, type Tuner } from '../core/tv';
import { swap } from './chunks';

/** Brightest white of the picture, in exposed light: by day it has to stand against the window. */
const NIGHT = 2.1,
  DAY = 2.9;
/** Black on a lit panel is not quite black. */
const PANEL = 0.004;
/** Seconds the name of a channel stays up. */
const NAMED = 3.4;
/** The light comes from the whole screen: gathered this far behind it, it falls off as softly as from something that wide. */
const BEHIND = 0.42;
/** Eyes set themselves to the picture, not to its true strength: the room gets this much more of it than the picture on the glass would give. */
const SPILL = 6;
const BAR = { w: 640, h: 132 } as const;
const { x: X, y: Y, z: Z, w: W, h: H } = SCREEN;

/** The flat screen on the wall: old film in its own shape on black glass, the name of the channel, and the light all that throws into the room. */
export class Tv {
  readonly light = new THREE.SpotLight(0xffffff, 0, 0, Math.PI / 2, 1, 2);
  private readonly u = {
    uPic: { value: null as THREE.Texture | null },
    uBar: { value: null as THREE.Texture | null },
    /** picture, panel, share of the screen's width the picture takes, name */
    uTv: { value: new THREE.Vector4(0, 0, 0.75, 0) },
    /** 0 while the photographs for reflections are taken: box projection would lay a second screen on the floor. */
    uTvLook: { value: 1 },
  };
  private readonly bar = document.createElement('canvas').getContext('2d')!;
  private readonly name: THREE.CanvasTexture;
  private readonly dark = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  private film: THREE.VideoTexture | null = null;
  private telly: Tuner | null = null;
  private power = 0;
  private fade = 0;
  private named = 0;
  private tuned = 0;
  private said = '';

  constructor(mesh: THREE.Mesh, scene: THREE.Scene) {
    const { bar, dark, light, u } = this,
      m = mesh.material as THREE.MeshPhysicalMaterial;
    dark.needsUpdate = true;
    u.uPic.value = dark;
    bar.canvas.width = BAR.w;
    bar.canvas.height = BAR.h;
    this.name = new THREE.CanvasTexture(bar.canvas);
    u.uBar.value = this.name;
    light.position.set(X, Y, Z + BEHIND);
    light.target.position.set(X, Y - 0.15, Z - 1);
    scene.add(light, light.target);
    light.target.updateMatrixWorld();
    mesh.onBeforeRender = (_r, _s, cam) => {
      u.uTvLook.value = (cam as THREE.PerspectiveCamera).fov < 0 ? 0 : 1;
    };
    const compile = m.onBeforeCompile;
    m.onBeforeCompile = (s, r) => {
      compile.call(m, s, r);
      Object.assign(s.uniforms, u);
      s.fragmentShader = swap(
        swap(s.fragmentShader, '#include <common>', `#include <common>\nuniform sampler2D uPic, uBar; uniform vec4 uTv; uniform float uTvLook;`),
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
if ( uTvLook * uTv.y > 0.0 ) {
  vec2 sc = vec2( ${(X + W / 2).toFixed(4)} - vRoomPos.x, vRoomPos.y - ${(Y - H / 2).toFixed(4)} ) / vec2( ${W}, ${H} ), px = fwidth( sc ) + 1e-5;
  vec2 at = vec2( ( sc.x - 0.5 ) / uTv.z + 0.5, sc.y );
  vec2 edge = smoothstep( vec2( 0.0 ), px * vec2( 1.0 / uTv.z, 1.0 ) + 0.002, min( at, 1.0 - at ) );
  // Film for a screen, seen through the film of this picture: a steeper curve gives it its own blacks back.
  vec3 pic = pow( texture2D( uPic, at ).rgb, vec3( 2.75 ) ) * edge.x * edge.y * uTv.x;
  vec2 b = ( sc - vec2( 0.03, 0.8 ) ) / vec2( 0.5, 0.5 * ${((BAR.h / BAR.w) * (W / H)).toFixed(4)} );
  if ( uTv.w > 0.0 && b.x > 0.0 && b.y > 0.0 && b.x < 1.0 && b.y < 1.0 ) {
    vec4 t = texture2D( uBar, b );
    pic = mix( pic, pow( t.rgb, vec3( 2.75 ) ) * uTv.y, t.a * uTv.w );
  }
  totalEmissiveRadiance += pic + uTv.y * ${PANEL};
}`,
      );
    };
    m.customProgramCacheKey = () => 'tv1';
  }

  watch(t: Tuner): void {
    this.telly = t;
    this.film = new THREE.VideoTexture(t.video);
    this.film.colorSpace = THREE.NoColorSpace;
    this.film.generateMipmaps = false;
  }

  update(dt: number, exposure: number, day: number): void {
    const { telly: t, u, light } = this,
      v = u.uTv.value;
    if (!t) return;
    // A panel comes up in a third of a second and goes out at once.
    this.power = THREE.MathUtils.clamp(this.power + (t.on ? dt / 0.35 : -dt / 0.1), 0, 1);
    if (this.power === 0) {
      v.set(0, 0, v.z, 0);
      light.intensity = 0;
      this.fade = 0;
      if (!t.on) this.tuned = -1; // the name comes up again with the next picture
      return;
    }
    if (t.tuned !== this.tuned) {
      this.tuned = t.tuned;
      this.named = NAMED;
      if (!t.ready) this.fade = 0;
    }
    const line = t.lost ? 'No signal' : t.channel.from,
      say = `${t.channel.num}|${t.channel.name}|${line}`;
    if (say !== this.said) {
      this.said = say;
      this.write(t.channel.num, t.channel.name, line);
    }
    // Without a picture the name stays up, or the screen would look broken.
    if (t.ready) this.named = Math.max(0, this.named - dt);
    this.fade = t.ready ? Math.min(1, this.fade + dt / 0.25) : 0;
    u.uPic.value = t.ready ? this.film : this.dark;
    if (t.ready) {
      const { videoWidth: w, videoHeight: h } = t.video;
      v.z = Math.min(1, (h ? w / h : t.channel.shape) / (W / H));
    }
    const shown = ((NIGHT + (DAY - NIGHT) * day) / Math.max(exposure, 0.05)) * this.power;
    v.x = shown * this.fade;
    v.y = shown;
    v.w = Math.min(1, this.named / 0.4);
    light.intensity = shown * W * H * v.z * (0.02 + t.glow * this.fade) * SPILL;
  }

  /** Number, name, and what one is really looking at. */
  private write(num: number, name: string, line: string): void {
    const g = this.bar,
      font = 'Commissioner, system-ui, sans-serif';
    g.clearRect(0, 0, BAR.w, BAR.h);
    g.fillStyle = 'rgba(14, 15, 18, 0.97)';
    g.beginPath();
    g.roundRect(2, 2, BAR.w - 4, BAR.h - 4, 16);
    g.fill();
    g.textBaseline = 'middle';
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.font = `600 62px ${font}`;
    g.fillText(String(num), 66, BAR.h / 2 + 3);
    g.fillStyle = 'rgba(255, 255, 255, 0.25)';
    g.fillRect(128, 28, 2, BAR.h - 56);
    g.textAlign = 'left';
    g.fillStyle = '#ffffff';
    g.font = `600 40px ${font}`;
    g.fillText(name, 154, 48, BAR.w - 176);
    g.fillStyle = '#b9bdc6';
    g.font = `400 27px ${font}`;
    g.fillText(line, 154, 93, BAR.w - 176);
    this.name.needsUpdate = true;
  }
}
