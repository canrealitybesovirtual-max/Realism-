// Cendrevoir: a starling murmuration. On October evenings the starlings gather over the reed beds at the east end of
// the Lac du Val, a kilometre west of the walls, and wheel in a flock of a few thousand from half an hour before sunset
// until they drop into the reeds at dusk. Seen from the Belvedere and the west quays as a dark, pulsing cloud against
// the sunset. All on the GPU: each bird has a fixed place in the flock's own shape; the shape stretches, turns, folds
// and runs with density waves (the way a murmuration's ripples pass through it), its centre drifts in slow loops over
// the shore at 50-160 m, and at the end the flock pours down into the reeds and is gone. Real seconds drive the motion
// (the clock only sets when it happens), so the flight speed stays real at any time speed.
export function makeMurmur(THREE, scene, P) {
  const N = 4200, L = P.VALLEY.lake, C0 = new THREE.Vector3(L.x + L.rx * 0.82, 0, L.z - 40);   // the reeds at the lake's east end
  const a = new Float32Array(N * 3), b = new Float32Array(N);
  let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < N; i++) {                                          // a place inside a unit ball, denser toward the middle
    let x, y, z; do { x = r() * 2 - 1; y = r() * 2 - 1; z = r() * 2 - 1; } while (x * x + y * y + z * z > 1);
    const k = Math.pow(r(), 0.35); a.set([x * k, y * k, z * k], i * 3); b[i] = r();
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.BufferAttribute(a, 3)); G.setAttribute('aS', new THREE.BufferAttribute(b, 1));
  G.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const U = { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uK: { value: 0 }, uDrop: { value: 0 }, uPx: { value: 1 }, uCol: { value: new THREE.Color(0x141210) } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `attribute float aS; uniform float uT, uK, uDrop, uPx; uniform vec3 uC; varying float vA;
      mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
      mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
      void main() {
        vec3 u = position;
        float t = uT;
        // the shape: an ellipsoid that breathes, stretches into a ribbon and back, and folds over itself
        float st = 0.5 + 0.5 * sin(t * 0.11 + 1.3), fold = sin(t * 0.07 + 0.4);
        vec3 R = mix(vec3(105.0, 38.0, 70.0), vec3(190.0, 20.0, 40.0), st) * (1.0 - 0.55 * uDrop);
        vec3 p = u * R;
        p.y += fold * 0.012 * p.x * p.x / max(R.x, 1.0) * 6.0 - fold * 14.0;  // the flock bends into a hook
        // density waves: ripples that run through it, compressing and stretching the birds
        vec3 wd = normalize(vec3(cos(t * 0.05), 0.25 * sin(t * 0.09), sin(t * 0.05)));
        float ph = dot(u, wd) * 6.0 - t * 1.6;
        p += wd * 9.0 * sin(ph) + vec3(0.0, 5.0 * cos(ph * 0.7 + aS * 2.0), 0.0);
        // each bird jitters about its place
        p += vec3(sin(t * (1.7 + aS) + aS * 40.0), sin(t * (2.3 + aS) + aS * 17.0) * 0.6, cos(t * (1.9 + aS) + aS * 9.0)) * 2.2;
        p = rotY(t * 0.045 + 0.6 * sin(t * 0.021)) * rotX(0.25 * sin(t * 0.06)) * p;
        // pouring into the reeds at the end: the lower birds go first
        float drop = clamp(uDrop * 1.8 - (u.y * 0.5 + 0.5) * 0.8, 0.0, 1.0);
        vec3 w = uC + p * (1.0 - 0.8 * drop); w.y = mix(w.y, uC.y - 60.0 - 40.0 * aS, drop * drop);
        vA = uK * (1.0 - smoothstep(0.75, 1.0, drop)) * step(aS, 0.15 + 0.85 * uK);
        vec4 mv = viewMatrix * vec4(w, 1.0);
        gl_PointSize = uPx * clamp(240.0 / -mv.z, 1.0, 3.0);
        gl_Position = projectionMatrix * mv;
        if (vA < 0.01 || w.y < 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `uniform vec3 uCol; varying float vA; void main() { gl_FragColor = vec4(uCol, 0.95 * vA); }` });
  const pts = new THREE.Points(G, mat); pts.frustumCulled = false; pts.visible = false; scene.add(pts);
  const sm = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const M = { pts, U, force: null, k: 1 };                                  // k: the season (they gather from October to early March)
  // min: local minutes; sunsetMin: today's sunset; fog: the fog colour (the birds go grey in haze); mist: 0..1; rain: 0..1
  M.update = (dt, min, sunsetMin, fog, mist, rain) => {
    const rel = (M.force ?? min) - sunsetMin;                            // minutes after sunset
    const k = sm(-34, -24, rel) * (1 - sm(22, 30, rel)) * (1 - sm(0.2, 0.6, mist)) * (1 - rain) * M.k;
    U.uDrop.value = sm(14, 28, rel);
    U.uK.value = k; pts.visible = k > 0.01;
    if (!pts.visible) return;
    U.uT.value += dt;
    const t = U.uT.value;                                                 // the centre: slow loops over the shore
    U.uC.value.set(C0.x + 140 * Math.sin(t * 0.031) + 60 * Math.sin(t * 0.083 + 1), P.valleyY(C0.x, C0.z) + 95 + 45 * Math.sin(t * 0.047 + 2), C0.z + 110 * Math.sin(t * 0.026 + 0.7) + 40 * Math.cos(t * 0.071));
    U.uCol.value.setRGB(0.05, 0.045, 0.045).lerp(fog, 0.22);                 // a kilometre of air greys them a little
  };
  return M;
}
