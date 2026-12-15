// Cendrevoir: drips from the eaves. While it drizzles, and for a while after as the roofs drain (weather.mjs W.wet),
// drops fall from the eave lines of the houses: points spaced along each house's sides 0.35 m out (the overhang),
// each falling under gravity from its eave to the ground below, at its own pace (one drop every 0.6-2.6 s), seen
// within 28 m. All on the GPU, one draw; nothing when dry.
export function makeDrips(THREE, scene, P) {
  const pos = [], at = []; let s = 13; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (const p of P.plots()) {
    if (p.church || p.landmark || !(p.eaves > 2.5) || p.roof === 'flat' || p.roof === 'spire' || p.roof === 'gableFront') continue;   // gable-fronted houses drain to the side gutters
    const ux = p.ux, uz = p.uz, vx = -uz, vz = ux;
    // the two sides along the roof's fall (the long sides), 0.35 m out under the eaves
    const sides = [[vx, vz, p.hd, p.hw, ux, uz]];
    for (const sd of [-1, 1]) for (const [nx, nz, off, half, tx, tz] of sides) {
      const ox = p.cx + nx * sd * (off + 0.35), oz = p.cz + nz * sd * (off + 0.35);
      for (let t = -half + 0.4; t < half - 0.2; t += 0.7 + r() * 0.9) {
        const x = ox + tx * t, z = oz + tz * t, gy = P.terrainY(x, z);
        pos.push(x, gy + p.eaves - 0.1, z); at.push(gy, 0.6 + r() * 2.0, r(), r());
      }
    }
  }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('aD', new THREE.Float32BufferAttribute(at, 4));
  G.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const U = { uT: { value: 0 }, uK: { value: 0 }, uCam: { value: new THREE.Vector3() }, uCol: { value: new THREE.Color(0.7, 0.76, 0.82) }, uPx: { value: 1 } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 aD; uniform float uT, uK, uPx; uniform vec3 uCam; varying float vA;
      void main() {
        float per = aD.y / max(uK, 0.15), ph = fract(uT / per + aD.z), H = position.y - aD.x;   // drier roofs drip slower
        float fallT = sqrt(2.0 * H / 9.81), t = ph * per;                                     // hang, then fall
        float hang = per - fallT, tf = max(t - hang, 0.0);
        vec3 p = vec3(position.x, position.y - 0.5 * 9.81 * tf * tf, position.z);
        float d = distance(p, uCam);
        vA = uK * (1.0 - smoothstep(18.0, 28.0, d)) * step(hang * 0.7, t) * step(aD.w, 0.25 + 0.75 * uK);
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = uPx * clamp(14.0 / -mv.z, 1.0, 3.0);
        if (vA < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `uniform vec3 uCol; varying float vA; void main() { gl_FragColor = vec4(uCol, 0.75 * vA); }` });
  const pts = new THREE.Points(G, mat); pts.frustumCulled = false; pts.visible = false; scene.add(pts);
  const D = { pts, U, n: pos.length / 3 };
  // wet: 0..1 how wet the town is; rain: 0..1 drizzle now; sky: the sky light colour (the drops catch it)
  D.update = (dt, cam, wet, rain, sky) => {
    const k = Math.max(rain, Math.min(1, wet * 1.4) * 0.7);
    U.uK.value = k; pts.visible = k > 0.03; if (!pts.visible) return;
    U.uT.value += dt; cam.getWorldPosition(U.uCam.value); U.uCol.value.copy(sky).multiplyScalar(0.9).addScalar(0.08);
  };
  return D;
}
