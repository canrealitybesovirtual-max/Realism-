// Small real-time effects, all cheap: one draw each, no per-frame allocation.
// - Torch beam: a faint additive cone round the torch's hot spot, brighter near the lens, dust density drifting in it.
// - Dust motes: points in a box in front of you, lit only where the torch cone reaches them (the beam shows in the dust).
// - Drips: drops forming on damp ceilings (the same leak noise as the level shader's wet patches; the whole basement),
//   swelling, falling and hitting the floor (or the flood water: a ripple). onDrip(x, y, z, water) for the sound.
import * as THREE from 'three';

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vnoise = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1); return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy; };
const fbm = (x, y) => vnoise(x, y) * 0.55 + vnoise(x * 2.07 + 17.3, y * 2.07 + 17.3) * 0.3 + vnoise(x * 4.31 + 5.1, y * 4.31 + 5.1) * 0.15;
export const leakAt = (x, z) => fbm(x * 0.16 + 3.7, z * 0.16 + 3.7);   // ~ the level shader's zleak

export function createFX({ scene, torch, LOOK, headset = false }) {
  const U = { uTime: LOOK.uTime, uTorchPos: LOOK.uTorchPos, uTorchDir: LOOK.uTorchDir, uTorchOn: LOOK.uTorchOn, uDamp: { value: 0 }, uPx: { value: 800 }, uCam: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector3(0, 0, -1) } };

  // ---- beam: open cone from the lens along -z (torch's own frame), the hot spot only (the falloff is in the fog)
  const L = 7, R = Math.tan(0.3) * L;
  const cg = new THREE.CylinderGeometry(0.025, R, L, 28, 10, true); cg.translate(0, -L / 2, 0); cg.rotateX(Math.PI / 2);   // apex at 0, opens toward -z
  const beam = new THREE.Mesh(cg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, toneMapped: true,
    vertexShader: `varying vec3 vW; varying float vT; varying vec3 vN; varying vec3 vV;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vT = -position.z / ${L.toFixed(1)}; vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz);
  gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime, uTorchOn, uDamp; varying vec3 vW; varying float vT; varying vec3 vN; varying vec3 vV;
float h(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1, 0, 0)), f.x), mix(h(i + vec3(0, 1, 0)), h(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h(i + vec3(0, 0, 1)), h(i + vec3(1, 0, 1)), f.x), mix(h(i + vec3(0, 1, 1)), h(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
void main() {
  // the far wall of the cone seen from inside: the light you look through grows with how deep that wall is (path length)
  float d = length(cameraPosition - vW), path = smoothstep(0.0, 4.5, d);
  float t = clamp(vT, 0.0, 1.0), along = smoothstep(0.0, 0.06, t) * pow(1.0 - t, 1.6);
  float dust = 0.55 + 0.45 * n3(vW * 1.3 + vec3(0.0, uTime * 0.05, uTime * 0.03));
  float near = smoothstep(0.9, 2.2, length(cameraPosition - vW));          // never across your eyes
  vec3 unusedN = vN + vV;
  float a = uTorchOn * along * near * path * dust * (0.02 + 0.035 * uDamp);
  a = a > 0.0 && a < 1.0 ? a : 0.0;                                     // no NaN / inf ever reaches the additive blend
  gl_FragColor = vec4(vec3(1.0, 0.94, 0.85) * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` }));
  beam.frustumCulled = false; beam.renderOrder = 5; torch.add(beam);   // the torch looks along -z of its parent (the camera)
  beam.position.set(0, 0, 0);

  // ---- dust motes (world space, wrapped in a 5 m box 2.4 m ahead of you; lit by the cone)
  const NM = headset ? 700 : 1600, mp = new Float32Array(NM * 3), ms = new Float32Array(NM);
  let sd = 12345; const rnd = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < NM; i++) { mp[3 * i] = rnd(); mp[3 * i + 1] = rnd(); mp[3 * i + 2] = rnd(); ms[i] = 0.35 + rnd() * rnd() * 1.3; }   // mostly fine, a few coarse
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3)); mg.setAttribute('aS', new THREE.BufferAttribute(ms, 1));
  const motes = new THREE.Points(mg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aS; uniform float uTime, uPx, uTorchOn, uDamp; uniform vec3 uCam, uFwd, uTorchPos, uTorchDir; varying float vB;
void main() {
  vec3 c = uCam + uFwd * 2.4, drift = vec3(0.011, -0.006, 0.008) * aS;
  vec3 p = c + (fract(position + drift * uTime + sin(uTime * 0.3 * aS + position.zxy * 6.28) * 0.004 - c / 5.0) - 0.5) * 5.0;   // world-anchored, wrapped round you
  vec3 d = p - uTorchPos; float l = length(d), cs = dot(d / l, uTorchDir);
  vB = uTorchOn * smoothstep(0.86, 0.95, cs) / (1.0 + l * l * 0.18) * smoothstep(0.25, 0.6, l) * (0.55 + 0.9 * uDamp);
  vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
  float px = 0.0016 * aS * uPx * projectionMatrix[1][1] / -mv.z;     // ~1-3 mm specks: under a pixel they keep 1 px and dim by area
  vB *= min(1.0, px) * (0.6 + 0.4 * sin(uTime * (1.3 + aS) + position.x * 40.0));   // a fleck catches the light as it turns
  gl_PointSize = vB > 0.0015 ? clamp(px, 1.0, 2.5) : 0.0; }`,
    fragmentShader: `varying float vB;
void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard;
  gl_FragColor = vec4(vec3(0.62, 0.55, 0.46) * vB * (1.0 - 0.6 * r) * 1.5, 1.0);   // dull grey-brown grit, not snow
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` }));
  motes.frustumCulled = false; motes.renderOrder = 6; scene.add(motes);

  // ---- drips: world-anchored sources on a 14 m tile (the nearest copy of each), only where the ceiling is damp
  const ND = 48, T = 14, dp = new Float32Array(ND * 3), da = new Float32Array(ND * 4), src = [];   // da: top y, floor y, phase, on
  for (let i = 0; i < ND; i++) src.push({ sx: rnd() * T, sz: rnd() * T, per: 5 + rnd() * 9, ph: rnd(), last: 0, x: 0, z: 0 });   // a drop every 5-14 s
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3).setUsage(THREE.DynamicDrawUsage)); dg.setAttribute('aD', new THREE.BufferAttribute(da, 4).setUsage(THREE.DynamicDrawUsage));
  const drips = new THREE.Points(dg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 aD; uniform float uPx, uTorchOn; uniform vec3 uTorchPos, uTorchDir; varying float vB; varying float vF;
void main() {
  float t = aD.z, fall = max(0.0, t - 0.7) / 0.3;                       // 70 % of the cycle hanging and swelling, then falling
  float drop = aD.x - aD.y, y = aD.x - 4.9 * pow(fall * sqrt(drop / 4.9), 2.0);
  vec3 p = vec3(position.x, max(y, aD.y), position.z);
  vec3 d = p - uTorchPos; float l = length(d), cs = dot(d / l, uTorchDir);
  vB = (0.35 + 2.5 * uTorchOn * smoothstep(0.86, 0.95, cs) / (1.0 + l * l * 0.12)) * aD.w * step(aD.y + 0.01, y);
  vF = fall;
  vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = aD.w > 0.5 ? clamp((0.004 + 0.003 * min(t / 0.7, 1.0)) * uPx * projectionMatrix[1][1] / -mv.z, 1.0, 7.0) : 0.0; }`,
    fragmentShader: `varying float vB; varying float vF;
void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; q.x *= 1.0 + vF * 1.6; float r = dot(q, q); if (r > 1.0 || vB < 0.001) discard;
  float spec = smoothstep(0.5, 0.0, length(q - vec2(-0.3, -0.35)));     // a highlight: water, not a speck
  gl_FragColor = vec4(vec3(0.55, 0.62, 0.66) * vB * 0.5 + vec3(1.0) * spec * vB * 0.6, 0.8 * (1.0 - r * 0.5));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` }));
  drips.frustumCulled = false; drips.renderOrder = 6; scene.add(drips);

  // tick: camera position / forward, the floor and ceiling of where you are, basement?, the flood water level, time
  function tick(dt, cam, fwd, floorY, ceilY, basement, waterY, pxH, onDrip, here = null) {
    U.uCam.value.copy(cam); U.uFwd.value.copy(fwd); U.uPx.value = pxH;
    U.uDamp.value += ((basement ? 1 : 0) - U.uDamp.value) * Math.min(1, dt * 0.7);
    const now = LOOK.uTime.value, thr = basement ? 0.62 : 0.76;   // only the wettest patches leak (rare upstairs)
    for (let i = 0; i < ND; i++) {
      const s = src[i], x = s.sx + T * Math.round((cam.x - s.sx) / T), z = s.sz + T * Math.round((cam.z - s.sz) / T);
      const on = leakAt(x, z) > thr && Math.abs(x - cam.x) < 7 && Math.abs(z - cam.z) < 7 && (!here || here(x, z)) ? 1 : 0;   // only in the space you are in (its ceiling and floor)
      const t = (now / s.per + s.ph) % 1, cyc = Math.floor(now / s.per + s.ph);
      dp[3 * i] = x; dp[3 * i + 1] = ceilY; dp[3 * i + 2] = z;
      const fy = basement && waterY > floorY ? waterY : floorY;
      da[4 * i] = ceilY - 0.02; da[4 * i + 1] = fy; da[4 * i + 2] = t; da[4 * i + 3] = on;
      if (cyc !== s.last) { if (on && s.on && onDrip && Math.abs(x - s.x) < 0.01 && Math.abs(z - s.z) < 0.01) onDrip(x, fy, z, basement && waterY > floorY); s.last = cyc; }   // a cycle ended: it hit
      s.on = on; s.x = x; s.z = z;
    }
    dg.attributes.position.needsUpdate = true; dg.attributes.aD.needsUpdate = true;
  }
  return { tick, beam, motes, drips };
}
