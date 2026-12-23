// Cendrevoir: standing water in the low spots of the paving (step 20). Gutters dip toward their drain grates, and a
// grate half choked with leaves holds a puddle: an irregular sheet a few millimetres deep lying over and beside it,
// longer along the gutter than across it. The water is a mirror of the sky at a slant (Schlick Fresnel, n = 1.33) and
// nearly clear from above (the setts and the grate show through, darkened), with a band of damp setts round its edge.
// After rain the sheets grow to their full size; on a dry day they shrink back into the deepest part (uWet).
// One merged mesh, one draw, no shadow; the sky colours are the canal water's own uniforms, so it follows the day.
import { RAIN_DECL, RINGS } from './rainglsl.mjs';
export function makePuddles(THREE, scene, P, WU, grates, LU) {
  const hs = (a, b) => { const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return h - Math.floor(h); };
  const pos = [], edge = [], idx = [];
  const list = [];
  for (const g of grates) {
    if (hs(g.x, g.z) > 0.42) continue;                                   // about two drains in five are choked
    const k = hs(g.z, g.x), L = 0.7 + k * 1.1, W = 0.32 + hs(g.x * 2, g.z) * 0.3, off = (hs(g.x, g.z * 3) - 0.35) * L * 0.6;   // half-length, half-width (m), centre along the gutter
    list.push({ x: g.x + Math.sin(g.yaw) * off, z: g.z + Math.cos(g.yaw) * off, y: g.y, yaw: g.yaw, L, W, seed: k * 100 });
  }
  const NS = 22;
  for (const p of list) {
    const base = pos.length / 3, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    pos.push(p.x, p.y + 0.007, p.z); edge.push(0);
    for (let i = 0; i < NS; i++) {
      const a = i / NS * Math.PI * 2, wob = 1 + 0.22 * Math.sin(a * 3 + p.seed) + 0.12 * Math.sin(a * 5 + p.seed * 1.7) + 0.07 * Math.sin(a * 9 + p.seed * 2.3);
      for (const [ring, sc] of [[0.72, 0.72], [1.18, 1.18]]) {                // water's outer zone, then the damp rim beyond it
        const lx = Math.sin(a) * p.W * wob * sc, lz = Math.cos(a) * p.L * wob * sc;
        pos.push(p.x + lx * c + lz * s, p.y + 0.007, p.z - lx * s + lz * c); edge.push(ring);
      }
    }
    for (let i = 0; i < NS; i++) { const j = (i + 1) % NS, a0 = base + 1 + i * 2, a1 = base + 1 + j * 2;
      idx.push(base, a0, a1, a0, a1 + 1, a1, a0, a0 + 1, a1 + 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1)); geo.setIndex(idx);
  const U = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uWet: { value: 0 }, uLight: { value: 1 } }]);
  U.uSkyTop = WU.uSkyTop; U.uSkyHor = WU.uSkyHor; U.uSunCol = WU.uSunCol; U.uSun = WU.uSun; U.uTime = WU.uTime;
  U.uLmp = LU?.uLmp ?? { value: Array.from({ length: 8 }, () => new THREE.Vector3(0, -999, 0)) }; U.uLmpK = LU?.uLmpK ?? { value: 0 };   // the 8 lamps nearest you (shared with the wet setts)
  for (const k of ['uRainI', 'uRT', 'uPudL', 'uGustB', 'uPud', 'uStep', 'uRoof', 'uRoofB', 'uRoofOn']) U[k] = LU[k];   // drops and your steps ring it (rainglsl.mjs)
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, premultipliedAlpha: true, depthWrite: false, fog: true,
    polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4,
    vertexShader: `
      attribute float aEdge; varying float vE; varying vec3 vW;
      #include <fog_pars_vertex>
      void main() { vE = aEdge; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 uSkyTop, uSkyHor, uSunCol, uSun; uniform float uWet, uLight, uTime; uniform vec3 uLmp[8]; uniform float uLmpK; varying float vE; varying vec3 vW;
      #include <fog_pars_fragment>
      ${RAIN_DECL}${RINGS}
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float n = vn(vW.xz * 7.0) * 0.6 + vn(vW.xz * 19.0) * 0.4;           // a ragged shoreline, not the polygon's
        float shore = 0.2 + 0.64 * smoothstep(0.0, 0.7, uWet) + 0.1 * uPudL + (n - 0.5) * 0.22;                   // water reaches out to here (edge 0 centre .. 1.2 rim)
        float e = vE;
        if (e > shore + 0.28) discard;
        float water = 1.0 - smoothstep(shore - 0.03, shore + 0.03, e);
        float damp = (1.0 - smoothstep(shore, shore + 0.28, e)) * (1.0 - water);
        vec3 V = normalize(cameraPosition - vW);
        vec2 sl = vec2(vn(vW.xz * 23.0 + uTime * 0.05) - 0.5, vn(vW.zx * 23.0 - uTime * 0.04) - 0.5) * 0.04;   // the faintest stir of the surface
        float pd = distance(cameraPosition, vW); if (pd < 24.0) sl += (stepRings(vW.xz, uRT) + (uRainI > 0.02 ? rainRings(vW.xz, uRT, uRainI) * 0.6 : vec2(0.0))) * -0.45 * (1.0 - smoothstep(12.0, 24.0, pd));
        vec3 N = normalize(vec3(sl.x, 1.0, sl.y)); float c = max(dot(V, N), 0.0);
        float fr = 0.02 + 0.98 * pow(1.0 - c, 5.0);
        vec3 R = reflect(-V, N);
        vec3 sky = mix(uSkyHor, uSkyTop, smoothstep(0.3, 0.9, R.y));
        vec3 env = uRoofOn > 0.5 && pd < 40.0 ? townMirror(vW, R, sky, uLmpK) : mix(vec3(0.075, 0.07, 0.065) * uLight, sky, smoothstep(0.12, 0.38, R.y));   // low rays meet the facades across the way, steep ones the sky
        float glint = pow(max(dot(R, normalize(uSun)), 0.0), 600.0) * step(0.0, uSun.y) * 6.0;
        vec3 col = env * fr * (0.6 + 0.5 * uWet) + uSunCol * glint + sky * (clamp((-sl.x * 0.8 + sl.y * 0.6) * 0.4, 0.0, 0.3) + bounce(vW.xz, uRT, uRainI, pd) * 0.4);
        if (uLmpK > 0.01) { float S = 0.0;                                  // the street lamps mirrored: a still puddle gives a sharp image
          for (int i = 0; i < 8; i++) { vec3 l = normalize(uLmp[i] - vW); float dd = distance(uLmp[i], vW); S += pow(max(dot(R, l), 0.0), 400.0) / (1.0 + dd * dd * 0.004); }
          col += vec3(1.0, 0.72, 0.42) * S * 5.0 * uLmpK * (0.3 + 0.7 * fr); }                          // the sky is several times brighter than the stone                         // what the surface sends back
        float a = water * (0.42 + 0.32 * smoothstep(0.0, 0.5, uWet) + 0.24 * fr) + damp * 0.38;                    // under it the setts go dark as water fills every pore
        gl_FragColor = vec4(col * water, max(a, glint * water));    // premultiplied: the reflection adds, alpha darkens what is under
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            float ff = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          #else
            float ff = smoothstep(fogNear, fogFar, vFogDepth);
          #endif
          gl_FragColor *= 1.0 - ff;                                         // the puddle fades into the air with the ground under it
        #endif
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 2; mesh.frustumCulled = list.length > 0; scene.add(mesh);
  return { n: list.length, pools: list, get shore() { const k = Math.min(1, U.uWet.value / 0.7); return 0.2 + 0.64 * k * k * (3 - 2 * k) + 0.1 * U.uPudL.value; }, list: list.map(p => [+p.x.toFixed(1), +p.z.toFixed(1)]), update(wet, light) { U.uWet.value = wet; U.uLight.value = light; } };
}
