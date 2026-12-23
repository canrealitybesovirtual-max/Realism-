import * as THREE from 'three';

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
  /** Share of the frame's resolution, 0 = use the cube. */
  scale = 0.6;

  constructor(readonly mesh: THREE.Mesh, private z: number, private cube: () => THREE.CubeTexture, probe: THREE.Vector3, boxMin: THREE.Vector3, boxMax: THREE.Vector3) {
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    mesh.geometry.computeBoundingBox();
    this.bounds = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
    this.mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { tPlane: { value: this.rt.texture }, uTex: { value: new THREE.Matrix4() }, uPlanar: { value: 1 }, tCube: { value: null }, uFlat: { value: new THREE.Color() }, uProbe: { value: probe }, uMin: { value: boxMin }, uMax: { value: boxMax } },
      vertexShader: /* glsl */`uniform mat4 uTex; varying vec4 vP; varying vec3 vW, vN;
void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vW = w.xyz; vN = normalize( mat3( modelMatrix ) * normal ); vP = uTex * w; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */`uniform sampler2D tPlane; uniform samplerCube tCube; uniform float uPlanar; uniform vec3 uProbe, uMin, uMax, uFlat; varying vec4 vP; varying vec3 vW, vN;
void main() {
  vec3 c;
  // Only the flat wall panel (z = const, facing the room) has a planar picture; small vanity mirrors use the cube.
  if ( uPlanar > 1.5 ) c = uFlat;
  else if ( uPlanar > 0.5 && vW.z < ${(z + 0.02).toFixed(4)} ) c = texture2DProj( tPlane, vP ).rgb;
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
    mesh.onBeforeRender = (_r, _s, camera) => {
      this.mat.uniforms.uPlanar.value = (camera as THREE.PerspectiveCamera).fov < 0 ? 2 : this.scale > 0 && this.active === camera ? 1 : 0;
      this.mat.uniformsNeedUpdate = true;
    };
  }
  /** Mean light of the room, for the probes. */
  setFlat(c: THREE.Color): void { this.mat.uniforms.uFlat.value.copy(c); }
  private active: THREE.Camera | null = null;

  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, w: number, h: number, hide: THREE.Object3D[]): void {
    this.mat.uniforms.tCube.value = this.cube();
    this.active = null;
    if (this.scale <= 0 || cam.position.z <= this.z + 0.01) return;
    this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.m);
    if (!this.frustum.intersectsBox(this.bounds)) return;
    const tw = Math.max(64, Math.round(w * this.scale)), th = Math.max(64, Math.round(h * this.scale));
    if (this.rt.width !== tw || this.rt.height !== th) this.rt.setSize(tw, th);
    // Mirror the camera about z = const. Reflecting the world matrix flips handedness, so mirror position and orientation apart.
    const c = this.cam;
    c.position.set(cam.position.x, cam.position.y, 2 * this.z - cam.position.z);
    const o = cam.quaternion;
    c.quaternion.set(-o.z, o.w, -o.x, o.y);       // reflected view axis and up, still a proper rotation
    c.scale.set(1, 1, 1);
    c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    c.projectionMatrix.copy(cam.projectionMatrix);
    this.mat.uniforms.uTex.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // Near plane on the glass, so nothing behind the wall gets in (Lengyel's oblique clipping).
    this.plane.setComponents(0, 0, 1, -this.z - 0.004).applyMatrix4(c.matrixWorldInverse);
    const pl = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant), e = c.projectionMatrix.elements, q = this.q;
    q.set((Math.sign(pl.x) + e[8]) / e[0], (Math.sign(pl.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    pl.multiplyScalar(2 / pl.dot(q));
    e[2] = pl.x; e[6] = pl.y; e[10] = pl.z + 1; e[14] = pl.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();

    const auto = r.shadowMap.autoUpdate, need = r.shadowMap.needsUpdate, rt = r.getRenderTarget();
    r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false;
    for (const h of hide) h.visible = false;
    this.mesh.visible = false;
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, c); r.setRenderTarget(rt);
    this.mesh.visible = true;
    for (const h of hide) h.visible = true;
    r.shadowMap.autoUpdate = auto; r.shadowMap.needsUpdate = need;
    this.active = cam;
  }
}
