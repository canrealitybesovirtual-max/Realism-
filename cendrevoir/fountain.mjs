// Cendrevoir: the water of the Fontaine du Marche. Four iron spouts under the column throw a rope of water each that
// arcs out (leaving the spout level at ~0.9 m/s) and falls 0.65 m into the basin about 0.33 m further out: a glassy,
// twisting stream with beads running down it (camera-facing ribbon on the true parabola, GPU). Where it hits, a ring of
// droplets jumps and falls back and a patch of white churn and bubbles stays; rings of ripples run out from each of
// the four points across the basin, cross each other and die out at the coping (a ripple layer over the basin water,
// analytic: a damped travelling wave summed from the four sources, its slope lighting the crests). No CPU per frame.
export function makeFountain(THREE, scene, P) {
  const f = (P.FEATURES ?? []).find(o => o.kind === 'basin'); if (!f) return { update() {} };
  const yw = f.h - 0.22, ri = f.r - 0.26, tipR = 0.6, tipY = 1.145, v0 = 0.9;
  const T = Math.sqrt(2 * (tipY - yw) / 9.81), impR = tipR + v0 * T;
  const spouts = [0, 1, 2, 3].map(k => { const a = k * Math.PI / 2 + Math.PI / 4; return { c: Math.cos(a), s: Math.sin(a) }; });
  const U = { uTime: { value: 0 }, uLight: { value: 1 }, uHalfH: { value: 450 }, uSky: { value: new THREE.Color(0.62, 0.7, 0.78) } };
  // ---------------------------------------------------------------- the streams
  const SEG = 24, sp = [], sb = [], sd = [], idx = [];
  spouts.forEach((o, j) => {
    const base = sp.length / 3;
    for (let k = 0; k <= SEG; k++) for (const side of [-1, 1]) { sp.push(f.x + o.c * tipR, tipY, f.z + o.s * tipR); sb.push(k / SEG, side, j); sd.push(o.c, o.s); }
    for (let k = 0; k < SEG; k++) { const a = base + k * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  });
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  sg.setAttribute('aS', new THREE.Float32BufferAttribute(sb, 3)); sg.setAttribute('aD', new THREE.Float32BufferAttribute(sd, 2)); sg.setIndex(idx);
  const smat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 aS; attribute vec2 aD; uniform float uTime; varying float vT, vU, vSeed;
      void main() {
        float T = ${T.toFixed(4)}, t = aS.x * T, v0 = ${v0.toFixed(2)} + sin(uTime * 2.3 + aS.z * 2.0) * 0.015;   // the jet breathes a little
        vec3 p = position + vec3(aD.x * v0 * t, -4.905 * t * t, aD.y * v0 * t);
        vec3 tg = vec3(aD.x * v0, -9.81 * t, aD.y * v0);
        vec4 pv = modelViewMatrix * vec4(p, 1.0); vec3 tv = normalize((modelViewMatrix * vec4(tg, 0.0)).xyz);
        vec2 sd = normalize(vec2(-tv.y, tv.x) + 1e-5);
        float w = mix(0.013, 0.009, aS.x) * (1.0 + 0.18 * sin(aS.x * 40.0 - uTime * 30.0 + aS.z));       // a rope that thins as it speeds up
        pv.xy += sd * w * aS.y;
        gl_Position = projectionMatrix * pv; vT = aS.x; vU = aS.y; vSeed = aS.z;
      }`,
    fragmentShader: `uniform float uTime, uLight; uniform vec3 uSky; varying float vT, vU, vSeed;
      float hsh(float x) { return fract(sin(x * 127.1) * 43758.5); }
      float n1(float x) { float i = floor(x), f = fract(x); return mix(hsh(i), hsh(i + 1.0), f * f * (3.0 - 2.0 * f)); }
      void main() {
        float along = vT * 18.0 - uTime * 6.5 + vSeed * 31.0;
        float bead = n1(along) * 0.55 + n1(along * 2.3 + 7.0) * 0.45;              // bulges running down the rope
        float edge = abs(vU), core = 1.0 - edge;
        float a = (0.38 + 0.35 * bead) * (1.0 - edge * edge * 0.7) * smoothstep(0.0, 0.04, vT);
        vec3 c = uSky * 0.85 + vec3(0.32) * pow(core, 3.0) * (0.6 + bead) + vec3(0.12) * smoothstep(0.75, 1.0, edge);   // sky in the body, a bright core line, light at the edges
        gl_FragColor = vec4(c * uLight, a);
      }`,
  });
  const stream = new THREE.Mesh(sg, smat); stream.frustumCulled = false; stream.renderOrder = 3; scene.add(stream);
  // ---------------------------------------------------------------- splashes: drops thrown up round each impact and falling back
  const N = 26, dp = [], ds = [];
  spouts.forEach((o, j) => { for (let i = 0; i < N; i++) { dp.push(f.x + o.c * impR, yw, f.z + o.s * impR); ds.push(j * 7.31 + (i * 0.6180339) % 1, i / N); } });
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); dg.setAttribute('aSeed', new THREE.Float32BufferAttribute(ds, 2));
  const dmat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `attribute vec2 aSeed; uniform float uTime, uHalfH; varying float vA;
      void main() {
        float life = 0.28 + fract(aSeed.x * 3.7 + aSeed.y * 5.1) * 0.18, t = fract(uTime / life + aSeed.y * 1.7 + aSeed.x) * life;
        float a = fract(aSeed.x * 51.0 + aSeed.y * 9.0) * 6.2832, up = 0.7 + fract(aSeed.y * 17.3) * 0.7, ro = 0.25 + fract(aSeed.x * 23.1) * 0.35;
        vec3 p = position + vec3(cos(a) * ro * t, up * t - 4.905 * t * t, sin(a) * ro * t);
        vA = 0.75 * (1.0 - t / life);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uHalfH * 0.009 / -mv.z, 1.0, 3.0);
      }`,
    fragmentShader: `uniform float uLight; uniform vec3 uSky; varying float vA;
      void main() { vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25 || vA < 0.02) discard; gl_FragColor = vec4((uSky * 0.6 + 0.35) * uLight, vA); }`,
  });
  const drops = new THREE.Points(dg, dmat); drops.frustumCulled = false; drops.renderOrder = 3; scene.add(drops);
  // ---------------------------------------------------------------- the ripple layer over the basin water (just inside the coping)
  const disc = new THREE.CircleGeometry(ri * 1.02, 8, Math.PI / 8).rotateX(-Math.PI / 2);   // octagon, its corners at the basin's
  const src = spouts.map(o => new THREE.Vector2(o.c * impR, o.s * impR));
  const rmat = new THREE.ShaderMaterial({
    uniforms: { ...U, uSrc: { value: src } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `varying vec2 vP; varying vec3 vW; void main() { vP = position.xz; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime, uLight; uniform vec3 uSky; uniform vec2 uSrc[4]; varying vec2 vP; varying vec3 vW;
      float hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
      void main() {
        vec2 g = vec2(0.0); float foam = 0.0;
        for (int i = 0; i < 4; i++) {
          vec2 d = vP - uSrc[i]; float r = length(d) + 1e-4;
          float k = 30.0, wob = sin(r * 7.0 - uTime * 1.3 + float(i) * 2.1) * 0.9 + sin(atan(d.y, d.x) * 3.0 + uTime * 0.7 + float(i)) * 0.6;   // the drop impacts are irregular: rings wobble and break up
          float ph = k * r - uTime * 9.0 + wob, damp = exp(-r * 2.6) / sqrt(r + 0.12) * (0.6 + 0.4 * sin(r * 3.0 - uTime * 2.0 + float(i) * 1.7));
          float s = cos(ph) * k * damp - sin(ph) * 1.5 * damp;           // radial slope of a damped outgoing wave
          g += d / r * s * 0.0045;
          foam += smoothstep(0.11, 0.0, r) * (0.55 + 0.45 * hsh(floor(vP * 90.0) + floor(uTime * 12.0)));   // white churn at the hit
          foam += smoothstep(0.2, 0.05, r) * step(0.93, hsh(floor(vP * 60.0) + floor(uTime * 3.0 + float(i)))) * 0.8;   // bubbles drifting off it
        }
        vec3 V = normalize(cameraPosition - vW), N = normalize(vec3(-g.x, 1.0, -g.y));
        float sh = dot(N, normalize(vec3(0.35, 0.9, 0.2))) - dot(vec3(0.0, 1.0, 0.0), normalize(vec3(0.35, 0.9, 0.2)));   // light turned by the slope
        float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        float glint = pow(max(dot(reflect(-V, N), normalize(vec3(0.3, 0.9, 0.3))), 0.0), 60.0) * length(g) * 30.0;
        float a = clamp(abs(sh) * 4.0 + glint * 0.7 + foam * 0.8 + fres * length(g) * 5.0, 0.0, 0.6) * smoothstep(${(ri * 1.02).toFixed(3)}, ${(ri * 0.9).toFixed(3)}, length(vP));
        vec3 c = mix(sh > 0.0 ? uSky * 1.25 + 0.12 : uSky * 0.35, vec3(0.92), clamp(foam + glint, 0.0, 1.0));
        gl_FragColor = vec4(c * uLight, a);
      }`,
  });
  const rip = new THREE.Mesh(disc, rmat); rip.position.set(f.x, yw + 0.004, f.z); rip.renderOrder = 2; scene.add(rip);
  return {
    stream, drops, rip, impR, T,
    update(dt, light = 1, halfH = 450, sky) { U.uTime.value += dt; U.uLight.value = light; U.uHalfH.value = halfH; if (sky) U.uSky.value.copy(sky); },
  };
}
