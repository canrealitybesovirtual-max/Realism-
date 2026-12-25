import * as THREE from 'three';

/** After so many frames that do not show it the mirror's picture is let go: with its samples ten megabytes on a small screen, more on a large one. */
const LONG = 600;

/** The mirror wall over the dressing table: a true planar reflection when quality allows, else the room's cube photograph. */
export class WallMirror {
  private rt: THREE.WebGLRenderTarget;
  private cam = new THREE.PerspectiveCamera();
  private mat: THREE.ShaderMaterial;
  private plane = new THREE.Plane();
  private clip = new THREE.Vector4();
  private q = new THREE.Vector4();
  private frustum = new THREE.Frustum();
  private m = new THREE.Matrix4();
  private bounds: THREE.Box3;
  private corner = new THREE.Vector4();
  private crop = new THREE.Matrix4();
  /** Share of the frame's resolution, 0 = use the cube. */
  scale = 0.6;

  constructor(
    readonly mesh: THREE.Mesh,
    private z: number,
    private cube: () => THREE.CubeTexture,
    probe: THREE.Vector3,
    boxMin: THREE.Vector3,
    boxMax: THREE.Vector3,
  ) {
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, resolveDepthBuffer: false });
    mesh.geometry.computeBoundingBox();
    this.bounds = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
    this.mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        tPlane: { value: this.rt.texture },
        uTex: { value: new THREE.Matrix4() },
        uPlanar: { value: 1 },
        uSoft: { value: 1 },
        tCube: { value: null },
        uFlat: { value: new THREE.Color() },
        uProbe: { value: probe },
        uMin: { value: boxMin },
        uMax: { value: boxMax },
      },
      vertexShader: /* glsl */ `uniform mat4 uTex; varying vec4 vP; varying vec3 vW, vN;
void main() {
	vec4 w = modelMatrix * vec4( position, 1.0 );
	vW = w.xyz;
	vN = normalize( mat3( modelMatrix ) * normal );
	vP = uTex * w;
	gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: /* glsl */ `uniform sampler2D tPlane;
uniform samplerCube tCube;
uniform float uPlanar, uSoft;
uniform vec3 uProbe, uMin, uMax, uFlat;
varying vec4 vP;
varying vec3 vW, vN;
// The picture has fewer pixels than the screen: read plainly, every one of them stands on an edge as a tooth. Four looks weigh sixteen of them
// by a smooth bell (a cubic spline), which old glass may well be: a little soft.
vec3 smoothly( vec2 uv ) {
  vec2 size = vec2( textureSize( tPlane, 0 ) ), p = uv * size - 0.5, i = floor( p ), f = p - i, g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0, w1 = ( 4.0 - 3.0 * f * f * ( 2.0 - f ) ) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3, l = ( i - 0.5 + w1 / a ) / size, h = ( i + 1.5 + w3 / b ) / size;
  return a.y * ( a.x * texture2D( tPlane, l ).rgb + b.x * texture2D( tPlane, vec2( h.x, l.y ) ).rgb )
    + b.y * ( a.x * texture2D( tPlane, vec2( l.x, h.y ) ).rgb + b.x * texture2D( tPlane, h ).rgb );
}
void main() {
  vec3 c;
  // Only the flat wall panel (z = const, facing the room) has a planar picture; small vanity mirrors use the cube.
  if ( uPlanar > 1.5 ) c = uFlat;
  else if ( uPlanar > 0.5 && vW.z < ${(z + 0.02).toFixed(4)} ) c = uSoft > 0.5 ? smoothly( vP.xy / vP.w ) : texture2DProj( tPlane, vP ).rgb;
  else {
    vec3 i = normalize( vW - cameraPosition ), n = normalize( vN ); if ( dot( n, i ) > 0.0 ) n = - n;
    vec3 d = reflect( i, n ), p = clamp( vW, uMin + 0.01, uMax - 0.01 ), t = max( ( uMax - p ) / d, ( uMin - p ) / d );
    c = textureCube( tCube, p + d * min( min( t.x, t.y ), t.z ) - uProbe ).rgb;
  }
  gl_FragColor = vec4( c * vec3( 0.90, 0.925, 0.915 ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    mesh.material = this.mat;
    // The probes photograph the room with the mirror as a plain grey wall: it would otherwise read the picture being taken.
    // Not even bound: a texture in use while it is drawn into is a GL error, and the driver then drops the whole mesh.
    mesh.onBeforeRender = (_r, _s, camera) => {
      const probing = (camera as THREE.PerspectiveCamera).fov < 0;
      this.mat.uniforms.uPlanar.value = probing ? 2 : this.scale > 0 && this.active === camera ? 1 : 0;
      this.mat.uniforms.uSoft.value = this.scale < 0.9 ? 1 : 0;
      this.mat.uniforms.tCube.value = probing ? null : this.cube();
      this.mat.uniformsNeedUpdate = true;
    };
  }
  /** Mean light of the room, for the probes. */
  setFlat(c: THREE.Color): void {
    this.mat.uniforms.uFlat.value.copy(c);
  }
  private active: THREE.Camera | null = null;
  /** While the player hardly moves, the mirror's picture is drawn anew only every so many frames. */
  every = 1;
  private turn = 0;
  private readonly stood = new THREE.Vector3(1e3, 0, 0);
  private readonly faced = new THREE.Quaternion();
  private zoom = 0;
  /** Frames since anybody looked into it. */
  private unseen = 0;

  /** Is the last picture still good for this eye? */
  private holds(cam: THREE.PerspectiveCamera): boolean {
    const near = cam.position.distanceToSquared(this.stood) < 1e-5 && Math.abs(cam.quaternion.dot(this.faced)) > 0.999998 && cam.fov === this.zoom;
    if (near && ++this.turn < this.every) return true;
    this.turn = 0;
    this.stood.copy(cam.position);
    this.faced.copy(cam.quaternion);
    this.zoom = cam.fov;
    return false;
  }

  /** Lets go of the picture. It is made again when somebody looks into the mirror. */
  letGo(): void {
    this.rt.dispose();
    this.zoom = 0;
  }

  /** Narrows the picture to the pixels the mirror can show, without moving any of them. */
  private fit(c: THREE.PerspectiveCamera, w: number, h: number): void {
    const { rt, corner: p, bounds: b } = this;
    let x0 = 1,
      x1 = -1,
      y0 = 1,
      y1 = -1;
    this.m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z, 1).applyMatrix4(this.m);
      if (p.w < 0.02) {
        // A corner beside or behind the eye: no simple outline.
        x0 = y0 = -1;
        x1 = y1 = 1;
        break;
      }
      x0 = Math.min(x0, p.x / p.w);
      x1 = Math.max(x1, p.x / p.w);
      y0 = Math.min(y0, p.y / p.w);
      y1 = Math.max(y1, p.y / p.w);
    }
    // Two pixels of margin for the filter.
    const left = Math.max(0, Math.floor((x0 * 0.5 + 0.5) * w) - 2),
      right = Math.min(w, Math.ceil((x1 * 0.5 + 0.5) * w) + 2),
      low = Math.max(0, Math.floor((y0 * 0.5 + 0.5) * h) - 2),
      high = Math.min(h, Math.ceil((y1 * 0.5 + 0.5) * h) + 2),
      pw = Math.max(1, right - left),
      ph = Math.max(1, high - low),
      sx = w / pw,
      sy = h / ph;
    rt.viewport.set(left, low, pw, ph);
    rt.scissor.copy(rt.viewport);
    rt.scissorTest = true;
    this.crop.set(sx, 0, 0, sx * (1 - (2 * left + pw) / w), 0, sy, 0, sy * (1 - (2 * low + ph) / h), 0, 0, 1, 0, 0, 0, 0, 1);
    c.projectionMatrix.premultiply(this.crop);
  }

  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, w: number, h: number): void {
    this.active = null;
    if (this.scale <= 0 || cam.position.z <= this.z + 0.01) return;
    this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.m);
    if (!this.frustum.intersectsBox(this.bounds)) {
      if (++this.unseen === LONG) this.letGo();
      return;
    }
    this.unseen = 0;
    const tw = Math.max(64, Math.round(w * this.scale)),
      th = Math.max(64, Math.round(h * this.scale));
    if (this.rt.width !== tw || this.rt.height !== th) {
      this.rt.setSize(tw, th);
      this.zoom = 0;
    }
    if (this.holds(cam)) {
      this.active = cam;
      return;
    }
    // Mirror the camera about z = const. Reflecting the world matrix flips handedness, so mirror position and orientation apart.
    const c = this.cam;
    c.position.set(cam.position.x, cam.position.y, 2 * this.z - cam.position.z);
    const o = cam.quaternion;
    c.quaternion.set(-o.z, o.w, -o.x, o.y); // reflected view axis and up, still a proper rotation
    c.scale.set(1, 1, 1);
    c.updateMatrixWorld();
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    c.projectionMatrix.copy(cam.projectionMatrix);
    this.mat.uniforms.uTex.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(c.projectionMatrix)
      .multiply(c.matrixWorldInverse);
    // Near plane on the glass, so nothing behind the wall gets in (Lengyel's oblique clipping).
    this.plane.setComponents(0, 0, 1, -this.z - 0.004).applyMatrix4(c.matrixWorldInverse);
    const pl = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant),
      e = c.projectionMatrix.elements,
      q = this.q;
    q.set((Math.sign(pl.x) + e[8]) / e[0], (Math.sign(pl.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    pl.multiplyScalar(2 / pl.dot(q));
    e[2] = pl.x;
    e[6] = pl.y;
    e[10] = pl.z + 1;
    e[14] = pl.w;
    // Only the part of the picture that the mirror covers is drawn; what lies beyond it is culled before it costs anything.
    this.fit(c, tw, th);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();

    const auto = r.shadowMap.autoUpdate,
      need = r.shadowMap.needsUpdate,
      rt = r.getRenderTarget();
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = false;
    this.mesh.visible = false;
    r.setRenderTarget(this.rt);
    r.render(scene, c);
    // Still the same moment for the picture that comes next: bones, instances and films need not be brought up to date again.
    r.info.render.frame--;
    r.setRenderTarget(rt);
    this.mesh.visible = true;
    r.shadowMap.autoUpdate = auto;
    r.shadowMap.needsUpdate = need;
    this.active = cam;
  }
}
