// Sky dome (analytic scattering gradient + sun + moving cloud layer), matching fog,
// sun light whose shadow box follows the car, and IBL from a Poly Haven HDR.
import * as THREE from 'three';
import { U } from './materials.js';
import { hdr } from './assets.js';

export function makeSky(scene, renderer, B, weather, q) {
  const sunDir = new THREE.Vector3(-0.45, 0.62, 0.35).normalize();
  const overcast = weather === 'clear' ? 0 : weather === 'overcast' ? 0.7 : 1;
  const fogCol = new THREE.Color().fromArray(B.fog).multiplyScalar(1 - overcast * 0.25);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSun: { value: sunDir }, uOver: { value: overcast }, uFog: { value: fogCol }, uTime: U.uTime },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    fragmentShader: `uniform vec3 uSun, uFog; uniform float uOver, uTime; varying vec3 vD;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fb(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++){ s += a * n(p); p *= 2.03; a *= .5; } return s; }
      void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.);
        vec3 zen = vec3(.16,.32,.62), hor = vec3(.62,.74,.86);
        vec3 c = mix(hor, zen, pow(y, .45)); float sd = max(dot(d, uSun), 0.);
        c += vec3(1., .85, .6) * (pow(sd, 6.) * .25 + pow(sd, 900.) * 40.);
        // clouds: a plane at altitude seen in perspective
        vec2 cp = d.xz / max(d.y, .04) * 1.4 + uTime * .006;
        float cl = smoothstep(.45 - uOver * .35, .85, fb(cp)) * smoothstep(0., .12, d.y);
        vec3 cc = mix(vec3(1.), vec3(.55,.58,.62), uOver) * (.75 + .25 * pow(sd, 4.));
        c = mix(c, cc, cl * (.75 + uOver * .25));
        c = mix(c, vec3(.58,.6,.63), uOver * .8);
        c = mix(uFog, c, smoothstep(-.02, .18, d.y));         // haze into fog colour at the horizon
        gl_FragColor = vec4(c, 1.); }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), mat); dome.frustumCulled = false; dome.renderOrder = -1;
  scene.add(dome);
  scene.fog = new THREE.FogExp2(fogCol, 0.0006); scene.background = null;
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6 * (1 - overcast * 0.75));
  sun.position.copy(sunDir).multiplyScalar(200);
  sun.castShadow = q.shadows > 0;
  if (sun.castShadow) {
    sun.shadow.mapSize.set(q.shadows, q.shadows);
    const S = q.shadowBox; Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 1, far: 600 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
  }
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbfd3ea, 0x3a3428, 0.25 + overcast * 0.2); scene.add(hemi);
  const pm = new THREE.PMREMGenerator(renderer);
  hdr(B.ibl).then(t => { scene.environment = pm.fromEquirectangular(t).texture; scene.environmentIntensity = 0.55 + overcast * 0.25; t.dispose(); }).catch(() => {});
  return {
    dome, sun, hemi, fogCol, sunDir,
    follow(p) { dome.position.copy(p); sun.target.position.copy(p); sun.position.copy(p).addScaledVector(sunDir, 250); },
  };
}
