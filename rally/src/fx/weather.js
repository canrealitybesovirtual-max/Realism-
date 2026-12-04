// Rain streaks / snowflakes in a box that travels with the camera, fog, and the shared
// wetness / snow uniforms the road, terrain and tyre model read. Changing weather only changes
// uniforms and particles, never the world.
import * as THREE from 'three';
import { U } from '../render/materials.js';
import { WEATHER } from '../gen/world.js';
export class Weather {
  constructor(scene, camera, world, q) {
    this.W = { ...WEATHER[world.weather] }; this.q = q; this.scene = scene;
    U.uWet.value = this.W.wet; U.uRain.value = this.W.rain; U.uSnow.value = this.W.snowfall * 0.6;
    scene.fog.density = this.W.fog * q.fog;
    const n = this.W.rain ? q.rain : this.W.snowfall ? q.rain * 0.6 : 0; this.n = n;
    if (!n) return;
    const snow = !this.W.rain;
    const g = new THREE.BufferGeometry(), p = new Float32Array(n * 6);
    let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) { const x = (r() - 0.5) * 40, y = r() * 24, z = (r() - 0.5) * 40, L = snow ? 0.02 : 0.45; p.set([x, y, z, x + (snow ? 0.02 : 0.03), y - L, z], i * 6); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: U.uTime, uC: { value: new THREE.Vector3() }, uSnow: { value: snow ? 1 : 0 } },
      vertexShader: `uniform float uT, uSnow; uniform vec3 uC; varying float vA;
        void main(){ vec3 p = position; float sp = uSnow > .5 ? 1.3 : 11.; p.y -= uT * sp; p.y = mod(p.y - uC.y + 12., 24.) + uC.y - 12.;
          p.x = mod(p.x - uC.x + 20. + (uSnow > .5 ? sin(uT + p.y) * .6 : 0.), 40.) + uC.x - 20.; p.z = mod(p.z - uC.z + 20., 40.) + uC.z - 20.;
          vec4 mv = modelViewMatrix * vec4(p, 1.); vA = smoothstep(20., 4., length(mv.xyz)); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: 'uniform float uSnow; varying float vA; void main(){ gl_FragColor = vec4(vec3(.85,.88,.92), vA * (uSnow > .5 ? .9 : .35)); }' });
    this.mesh = new THREE.LineSegments(g, m); this.mesh.frustumCulled = false; scene.add(this.mesh);
  }
  update(dt, veh, cam) { if (this.mesh) cam.getWorldPosition(this.mesh.material.uniforms.uC.value); }
}
