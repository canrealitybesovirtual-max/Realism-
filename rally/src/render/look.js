// Lighting / atmosphere / post (docs/VISUALS.md). Everything here is about depth and light:
//  - Cascaded shadow maps (3 on PC, 2 on Quest): crisp contact shadows at the wheels, forest
//    shadow across the road 100+ m out, no shimmering (CSM snaps to texels).
//  - Height fog with sun in-scatter and aerial perspective, replacing three's fog chunks for
//    every material (valleys hold haze, ridges stay clear, distance turns blue, glow toward the sun).
//  - AgX tone mapping (film-like highlight roll-off for sun on gravel / wet road).
//  - Desktop only: GTAO (ground-truth ambient occlusion), subtle bloom, SMAA. In VR the post
//    chain is skipped (baked AO + shadows carry it) to hold frame rate.
import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const LOOK = { csm: null, composer: null, prepped: new WeakSet(), sunDir: new THREE.Vector3(-0.45, 0.62, 0.35).normalize() };

// ---- height fog: installed before anything compiles ------------------------------------------
export function installFog(sunDir, falloff = 0.012, sunCol = [1.0, 0.86, 0.66]) {
  const f = n => n.toFixed(4);
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogW;\n#endif';
  THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogW = (inverse(viewMatrix) * mvPosition).xyz;\n#endif';
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; varying vec3 vFogW;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #else
      uniform float fogNear; uniform float fogFar;
    #endif
  #endif`;
  // exponential height fog integrated along the view ray (Quilez), + sun in-scatter, + blue shift
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
    {
      vec3 rd = vFogW - cameraPosition; float dist = length(rd); rd /= max(dist, 1e-4);
      #ifdef FOG_EXP2
        float dens = fogDensity;
      #else
        float dens = 1.5 / fogFar;
      #endif
      float b = ${f(falloff)}, h0 = cameraPosition.y;
      float ry = abs(rd.y) < 1e-3 ? 1e-3 * sign(rd.y + 1e-6) : rd.y;
      float fogAmt = dens * exp(-b * (h0 - 40.)) * (1. - exp(-ry * dist * b)) / (ry * b);
      fogAmt = 1. - exp(-max(fogAmt, 0.));
      float sunAmt = pow(max(dot(rd, vec3(${f(sunDir.x)}, ${f(sunDir.y)}, ${f(sunDir.z)})), 0.), 8.);
      vec3 fc = mix(fogColor, fogColor * vec3(${sunCol.map(f).join(',')}) * 1.6, sunAmt);
      // aerial perspective: far things lose contrast and turn bluish before the fog swallows them
      float aer = 1. - exp(-dist * 0.00018);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(.82, .9, 1.05) + vec3(.02, .03, .05), aer);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fc, fogAmt);
    }
  #endif`;
}

export function setupLook(renderer, scene, camera, q, sky) {
  renderer.toneMapping = THREE.AgXToneMapping;
  if (q.shadows > 0) {
    const csm = new CSM({
      camera, parent: scene, cascades: q.cascades, maxFar: q.shadowFar, mode: 'practical', shadowMapSize: q.shadows,
      lightDirection: LOOK.sunDir.clone().negate(), lightIntensity: sky.sun.intensity, lightNear: 1, lightFar: q.shadowFar * 2.2, lightMargin: 60, shadowBias: -0.00025, fade: true,
    });
    csm.lights.forEach(l => { l.color.copy(sky.sun.color); l.shadow.normalBias = 0.5; l.shadow.radius = 2; });
    sky.sun.castShadow = false; sky.sun.intensity = 0; LOOK.csm = csm;
  }
  if (!q.post) return;
  const comp = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 }));
  comp.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, innerWidth, innerHeight); ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12 }); ao.blendIntensity = 0.85;
  comp.addPass(ao);
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.18, 0.5, 0.92); comp.addPass(bloom);
  comp.addPass(new OutputPass());
  comp.addPass(new SMAAPass(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio()));
  addEventListener('resize', () => comp.setSize(innerWidth, innerHeight));
  LOOK.composer = comp;
}
// Every material that receives the sun goes through here once (chains our own shader edits).
export function prepObject(obj) {
  const csm = LOOK.csm; if (!csm) return;
  obj.traverse(o => {
    if (!o.isMesh) return; const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) {
      if (!m || LOOK.prepped.has(m) || m.isShaderMaterial || m.isMeshBasicMaterial) continue;
      LOOK.prepped.add(m);
      const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
      csm.setupMaterial(m); const mine = m.onBeforeCompile;
      m.onBeforeCompile = (s, r) => { prev?.call(m, s, r); mine.call(m, s, r); };
      m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : '') + '|csm';
      m.needsUpdate = true;
    }
  });
}
export function lookUpdate(camera) { if (LOOK.csm) { LOOK.csm.camera = camera; LOOK.csm.update(); } }
export function render(renderer, scene, camera) {
  if (LOOK.composer && !renderer.xr.isPresenting) LOOK.composer.render(); else renderer.render(scene, camera);
}
