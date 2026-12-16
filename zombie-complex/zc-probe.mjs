// Reflection probe for the room you are in. The bunker's light is baked, so a cube captured from the room's middle
// (128 px, six faces over six frames, the torch off) and prefiltered with PMREM is what wet floors, metal, glass and
// polished paint really mirror. Box-projected onto the room's bounding box, so the reflection sits on the walls instead
// of floating at infinity. Specular occlusion from the baked AO keeps corners and undersides from shining.
// The PMREM targets are made once at start (same size: the shader defines never change, so a new capture never
// recompiles anything). Up to 4 captures are kept (the rooms you were just in); a blackout recaptures.
import * as THREE from 'three';

export const PROBE = {
  uPrP: { value: new THREE.Vector3() }, uPrB0: { value: new THREE.Vector3(-1e4, -1e4, -1e4) }, uPrB1: { value: new THREE.Vector3(1e4, 1e4, 1e4) },
  uPrK: { value: 0 },                                        // 0 = no capture yet (the old fake gloss stays), 1 = probe
};
// replaces three's envmap_physical_pars_fragment: diffuse IBL is off (the lightmap is the diffuse light); radiance is
// box-projected from zcPW (world position, set by each hook before the lights)
export const PROBE_PARS = `
uniform vec3 uPrP, uPrB0, uPrB1; uniform float uPrK;
vec3 zcPW = vec3(0.0);
#ifdef USE_ENVMAP
  vec3 getIBLIrradiance( const in vec3 normal ) { return vec3( 0.0 ); }
  vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
  #ifdef ENVMAP_TYPE_CUBE_UV
    vec3 r = reflect( - viewDir, normal );
    r = normalize( mix( r, normal, roughness * roughness ) );
    r = inverseTransformDirection( r, viewMatrix );
    vec3 inb = step( uPrB0, zcPW ) * step( zcPW, uPrB1 );
    if ( inb.x * inb.y * inb.z > 0.5 ) {                  // box projection: where the ray leaves the room, seen from the probe
      vec3 t1 = ( uPrB1 - zcPW ) / r, t0 = ( uPrB0 - zcPW ) / r, tf = max( t1, t0 );
      float t = min( min( tf.x, tf.y ), tf.z );
      r = normalize( mix( zcPW + r * t - uPrP, r, roughness * roughness ) );
    }
    return textureCubeUV( envMap, envMapRotation * r, roughness ).rgb * envMapIntensity;
  #else
    return vec3( 0.0 );
  #endif
  }
#endif
`;
// specular occlusion (Lagarde): from an AO value, the view angle and roughness
export const PROBE_SO = `float zcSO(float ao, vec3 n, vec3 v, float r) { float nv = clamp(dot(n, v), 0.0, 1.0); return clamp(pow(nv + ao, exp2(-16.0 * r - 1.0)) - 1.0 + ao, 0.0, 1.0); }`;

export function createProbe({ renderer, scene, torch, size = 128, keep = 4, setEnv = null, root = null }) {   // root (CQC): only that group is captured, and the host puts the texture on its own materials (no scene.environment swap: that recompiled every material)   // setEnv(tex): the host puts it where it wants (CQC: only while you are inside); default scene.environment
  const env = setEnv || ((t) => { scene.environment = t; });
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false });
  { const rt = renderer.getRenderTarget(); for (let f = 0; f < 6; f++) { renderer.setRenderTarget(cube, f); renderer.clear(); } renderer.setRenderTarget(rt); }
  const slots = [];
  for (let i = 0; i < keep; i++) slots.push({ rt: pmrem.fromCubemap(cube.texture), key: null, pos: new THREE.Vector3(), b0: new THREE.Vector3(), b1: new THREE.Vector3(), black: -1, used: 0 });
  const cc = new THREE.CubeCamera(0.08, 60, cube); scene.add(cc);
  if (!setEnv) scene.environment = slots[0].rt.texture; else setEnv(slots[0].rt.texture);
  let job = null, cur = null, use = 0;
  // want(key, pos, b0, b1, black): the probe the frame should use; starts a capture when it is not cached
  function want(key, pos, b0, b1, black) {
    const s = slots.find(s => s.key === key && s.black === black && s.pos.distanceToSquared(pos) < 0.04);
    if (s) { if (s !== cur) show(s); return; }
    if (job && job.key === key && job.black === black && job.pos.distanceToSquared(pos) < 0.04) return;
    const slot = slots.find(s => s !== cur && s.key === null) || slots.filter(s => s !== cur).sort((a, b) => a.used - b.used)[0];
    job = { key, pos: pos.clone(), b0: b0.clone(), b1: b1.clone(), black, slot, face: 0 };
  }
  function show(s) { cur = s; s.used = ++use; env(s.rt.texture); PROBE.uPrP.value.copy(s.pos); PROBE.uPrB0.value.copy(s.b0); PROBE.uPrB1.value.copy(s.b1); PROBE.uPrK.value = 1; }
  const cams = cc.children;
  // one face a frame, then the prefilter; call before the main render
  function tick() {
    if (!job) return;
    const xr = renderer.xr.enabled, rt = renderer.getRenderTarget(), ti = torch ? torch.intensity : 0, bg = scene.background;
    renderer.xr.enabled = false; if (torch) torch.intensity = 0;
    try {
      if (job.face < 6) {
        cc.position.copy(job.pos); cc.updateMatrixWorld(true);
        const e0 = scene.environment; if (!root) scene.environment = cur ? cur.rt.texture : e0;
        renderer.setRenderTarget(cube, job.face); const mwa = root ? root.matrixWorldAutoUpdate : true; if (root) root.matrixWorldAutoUpdate = false;   // the frame already updated it (~1500 nodes a face)
        try { renderer.render(root || scene, cams[job.face]); } finally { if (root) root.matrixWorldAutoUpdate = mwa; } scene.environment = e0;
        job.face++;
      } else {
        pmrem.fromCubemap(cube.texture, job.slot.rt);
        const s = job.slot; s.key = job.key; s.black = job.black; s.pos.copy(job.pos); s.b0.copy(job.b0); s.b1.copy(job.b1); job = null; show(s);
      }
    } finally { renderer.setRenderTarget(rt); renderer.xr.enabled = xr; if (torch) torch.intensity = ti; scene.background = bg; }
  }
  return { want, tick, busy: () => !!job, slots };
}
