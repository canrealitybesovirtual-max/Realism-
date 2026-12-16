// Cendrevoir: weather (step 6b). Mist and drizzle over the town.
// - Mist: Auto (October valley fog: thick at dawn, lifting through the morning, a clear afternoon, rising again after
//   dark) or set by hand: Clear, Light mist, Dense, Pea-soup. The fog closes in, its colour greys (lit orange-grey by the
//   town at night), the sun dims and its shadows soften, the far hills and the sky fade into it, lamp halos swell and
//   distant lit windows and halos are swallowed by it.
// - Drizzle (toggle): fine slanting streaks round you on the GPU, stopped by roofs, arcades and bridges (a top-down
//   height map of the town drawn once); rings on the canal; the streets darken and gleam as they wet (and dry slowly
//   after); a soft hiss, muffled indoors, and drips.
// - Moods from the planning chat: Bleak Mist (grey late morning, dense), Slate Dusk (19:30, light mist), Foggy Night
//   (22:30, dense). Changes tween smoothly.
// Everything here runs after daytime.mjs each frame and scales what it set.

const LEVELS = [['Clear', 0], ['Light mist', 0.36], ['Dense fog', 0.72], ['Pea-soup', 1]];
const MODES = ['Auto', ...LEVELS.map(l => l[0])];
const MOODS = [['Bleak Mist', 11, 15, 3, false], ['Slate Dusk', 19, 30, 2, false], ['Foggy Night', 22, 30, 3, false]];
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const addS = (c, g, k) => { c.r += g.r * k; c.g += g.g * k; c.b += g.b * k; return c; };   // colour + colour * k

// the fog in Auto: the valley's October pattern by the clock (minutes after midnight)
function autoFog(min) {
  const h = min / 60;
  if (h < 8.5) return lerp(0.62, 0.74, sm(4, 7, h));
  if (h < 12) return lerp(0.74, 0.04, sm(8.5, 11.5, h));
  if (h < 18.5) return 0.04;
  return lerp(0.04, 0.6, sm(19, 23.5, h));
}

export function makeWeather(THREE, o) {
  const { scene, renderer, M, rig, sun, hemi, camera, P, night: NIGHT, vibes, phone } = o;
  const W = { mode: 0, rain: false, k: autoFog(390), rk: 0, wet: 0, lastMin: null, mood: -1 };
  const fogBase = new THREE.Color(), grey = new THREE.Color(), glow = new THREE.Color(0.075, 0.058, 0.04);

  // ------------------------------------------------ the veil over the sky dome (the dome ignores fog)
  const VU = { uCol: { value: new THREE.Color() }, uK: { value: 0 } };
  const veil = new THREE.Mesh(new THREE.SphereGeometry(2100, 24, 12), new THREE.ShaderMaterial({ uniforms: VU, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
    vertexShader: `varying float vH; void main() { vH = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uCol; uniform float uK; varying float vH;
      void main() { float a = clamp(uK * mix(1.7, 0.95, pow(max(vH, 0.0), 0.5)), 0.0, 1.0); gl_FragColor = vec4(uCol, a); }` }));
  veil.renderOrder = -0.9; veil.frustumCulled = false; rig.add(veil);

  // the rainbow: after a shower, with the sun out behind you and under 42 degrees, on the rain moving away opposite the
  // sun. Primary bow at 40.6-42.3 degrees from the antisolar point (red outside), the fainter secondary at 50.4-53.5
  // (colours reversed), brighter sky inside the primary; smeared by the sun's half-degree disc. Over the clouds, hidden
  // by buildings (depth test), faded by mist.
  const BU = { uAnti: { value: new THREE.Vector3(0, 0, 1) }, uK: { value: 0 } };
  const bow = new THREE.Mesh(new THREE.SphereGeometry(1700, 64, 32), new THREE.ShaderMaterial({ uniforms: BU, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: true, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uAnti; uniform float uK; varying vec3 vD;
      vec3 spec(float t) { return clamp(vec3(1.5 - abs(t * 4.0 - 0.6), 1.5 - abs(t * 4.0 - 1.9), 1.5 - abs(t * 4.0 - 3.3)), 0.0, 1.0) * vec3(1.0, 0.85, 1.0); }   // 0 red .. 1 violet
      void main() {
        vec3 d = normalize(vD); if (d.y < -0.02) discard;
        float th = degrees(acos(clamp(dot(d, uAnti), -1.0, 1.0)));
        vec3 c = vec3(0.0);
        float t1 = (42.4 - th) / 1.9; c += spec(t1) * smoothstep(-0.15, 0.08, t1) * smoothstep(1.15, 0.85, t1);
        float t2 = (th - 50.3) / 3.2; c += 0.22 * spec(t2) * smoothstep(-0.15, 0.08, t2) * smoothstep(1.15, 0.85, t2);
        c += vec3(0.9, 0.92, 1.0) * 0.18 * smoothstep(41.0, 30.0, th) * smoothstep(0.0, 40.0, th);   // the brighter sky inside the bow
        c *= smoothstep(-0.02, 0.06, d.y);
        gl_FragColor = vec4(c * uK, 1.0);
      }` }));
  bow.renderOrder = -0.85; bow.frustumCulled = false; bow.visible = false; rig.add(bow);

  // the far hills ignore scene fog (their haze is baked); let the mist swallow them
  const HU = { uVC: { value: new THREE.Color() }, uVR: { value: new THREE.Vector3(70, 900, 0) } };
  for (const m of [M.hills, M.vines, M.valley]) {
    if (!m) continue;
    const prev = m.onBeforeCompile, key = m.customProgramCacheKey?.() || 'hills';
    m.onBeforeCompile = (sh, r) => {
      if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev(sh, r);
      Object.assign(sh.uniforms, HU);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uVC, uVR;')
        .replace('#include <dithering_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, uVC, smoothstep(uVR.x, uVR.y, length(vViewPosition)) * uVR.z);\n#include <dithering_fragment>');
    };
    m.customProgramCacheKey = () => key + '-6b'; m.needsUpdate = true;
  }

  // ------------------------------------------------ the roofs: a top-down height map of the town, drawn once on demand
  const R = { tex: null, b: new THREE.Vector4(0, 0, 1, 1) };
  const RU = { uRoof: { value: null }, uRoofB: { value: R.b }, uRoofOn: { value: 0 } };
  function roofMap() {
    if (R.tex) return;
    const T0 = P.TOWN, x0 = T0.x0 - 20, z0 = T0.z0 - 20, w = T0.x1 - T0.x0 + 40, h = T0.z1 - T0.z0 + 40, N = 1024;
    const rt = new THREE.WebGLRenderTarget(N, N, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
    const cam = new THREE.OrthographicCamera(0, w, 0, -h, 1, 200);    // looking straight down: x right, z down the image
    cam.position.set(x0, 120, z0); cam.up.set(0, 0, -1); cam.lookAt(x0, 0, z0); cam.updateMatrixWorld(); cam.layers.set(5);
    const town = [];
    scene.traverse(m => { if (m.isMesh && !m.isInstancedMesh && m.parent === scene && !m.matrixAutoUpdate && !(m.material?.name === 'hills') && m.material !== M.hills && m.material !== M.vines && m.material !== M.valley && m.material !== M.water) { m.layers.enable(5); town.push(m); } });
    const om = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
      vertexShader: `varying float vY; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying float vY; void main() { float v = clamp((vY + 8.0) / 72.0, 0.0, 1.0) * 255.0; gl_FragColor = vec4(floor(v) / 255.0, fract(v), 0.0, 1.0); }` });
    const keep = { bg: scene.background, fog: scene.fog, om: scene.overrideMaterial, rt: renderer.getRenderTarget(), xr: renderer.xr.enabled, cc: renderer.getClearColor(new THREE.Color()), ca: renderer.getClearAlpha() };
    scene.background = null; scene.fog = null; scene.overrideMaterial = om; renderer.xr.enabled = false;
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, cam);
    renderer.setRenderTarget(keep.rt); renderer.setClearColor(keep.cc, keep.ca); scene.background = keep.bg; scene.fog = keep.fog; scene.overrideMaterial = keep.om; renderer.xr.enabled = keep.xr;
    for (const m of town) m.layers.disable(5);
    om.dispose();
    R.tex = rt.texture; R.rt = rt; R.b.set(x0, z0, 1 / w, 1 / h);
    RU.uRoof.value = R.tex; RU.uRoofOn.value = 1;
  }
  const ROOF_GL = `uniform sampler2D uRoof; uniform vec4 uRoofB; uniform float uRoofOn;
    float roofY(vec2 xz) { vec2 uv = (xz - uRoofB.xy) * uRoofB.zw; if (uRoofOn < 0.5 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return -50.0;
      vec4 c = texture2D(uRoof, vec2(uv.x, 1.0 - uv.y)); return (c.r * 255.0 + c.g) / 255.0 * 72.0 - 8.0; }`;

  // ------------------------------------------------ drizzle: streaks in a box that travels with you
  const N = phone ? 1800 : 5200, BOX = [22, 13, 22];
  const DU = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uCol: { value: new THREE.Color() }, uK: { value: 0 }, uFar: { value: 900 }, ...RU };
  const drops = (() => {
    const pos = new Float32Array(N * 6 * 3), cs = new Float32Array(N * 6 * 2), seed = new Float32Array(N * 6 * 4);
    let sd = 7; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < N; i++) {
      const s = [r(), r(), r(), r()];
      const cn = [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]];
      for (let v = 0; v < 6; v++) { const k = i * 6 + v; seed.set(s, k * 4); cs.set(cn[v], k * 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.BufferAttribute(cs, 2)); g.setAttribute('aS', new THREE.BufferAttribute(seed, 4));
    g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({ uniforms: DU, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec2 aC; attribute vec4 aS; uniform float uTime, uFar; uniform vec3 uCam; varying float vA; varying float vS;
        ${ROOF_GL}
        void main() {
          vec3 B = vec3(${BOX.map(v => v.toFixed(1)).join(',')});
          float sp = 3.6 + 1.4 * aS.w;                                    // drizzle and light rain: 3-5 m/s
          vec3 vel = vec3(1.1, -sp, 0.45);                                  // the wind from the west-south-west leans it
          vec3 w0 = aS.xyz * B + vel * uTime;
          vec3 p = uCam + mod(w0 - uCam + 0.5 * B, B) - 0.5 * B;
          vec3 dir = normalize(vel), tail = p - dir * (0.11 + 0.08 * aS.w) * aC.x;
          vec3 v = normalize(tail - cameraPosition), side = normalize(cross(dir, v));
          float d = length(tail - cameraPosition);
          tail += side * aC.y * (0.0015 + d * 0.0024);                     // about a pixel wide at any distance
          vA = smoothstep(0.35, 1.2, d) * (1.0 - smoothstep(6.0, 11.0, d)) * exp(-d / max(uFar * 0.35, 4.0));
          if (p.y < roofY(p.xz) + 0.05) vA = 0.0;                          // under a roof, an arcade or a bridge: no rain
          vS = aC.x;
          gl_Position = projectionMatrix * viewMatrix * vec4(tail, 1.0);
          if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: `uniform vec3 uCol; uniform float uK; varying float vA; varying float vS;
        void main() { gl_FragColor = vec4(uCol, vA * uK * (0.24 - 0.16 * vS)); }` });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 9; scene.add(mesh);
    return mesh;
  })();

  // ------------------------------------------------ wet streets and walls, rain rings on the canal (uniforms into tex.mjs)
  const WU = M.weatherU;                 // shared uniforms of the weathering shader (uWet, uWetSky) and the water's uRain
  const wu = M.water.userData.u;

  // ------------------------------------------------ sound: the hiss of drizzle (muffled indoors) and drips
  const S = {};
  function audio(ctx) {
    if (S.ctx || !ctx) return; S.ctx = ctx;
    try {
      const len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048; d[i] = (b0 + b1 + b2 + w * 0.18) * 0.55; }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
      S.lp = ctx.createBiquadFilter(); S.lp.type = 'lowpass'; S.lp.frequency.value = 8000;
      S.g = ctx.createGain(); S.g.gain.value = 0;
      src.connect(hp).connect(S.lp).connect(S.g).connect(ctx.master || ctx.destination); src.start();
      S.out = ctx.createGain(); S.out.gain.value = 0.5; S.out.connect(ctx.master || ctx.destination); S.next = 0;
    } catch { }
  }
  function drip(inside) {                 // one drop off a gutter, a sill or a branch
    const c = S.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), f = 1400 + Math.random() * 2600;
    o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.03);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime((inside ? 0.012 : 0.03) * (0.4 + Math.random() * 0.6), t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    const pan = c.createStereoPanner ? c.createStereoPanner() : null; if (pan) pan.pan.value = Math.random() * 1.6 - 0.8;
    o.connect(g); (pan ? g.connect(pan) : g).connect(S.out); o.start(t); o.stop(t + 0.09);
  }

  // ------------------------------------------------ the frame (after daytime.mjs)
  const target = (min) => {
    const base = W.mode === 0 ? autoFog(min) : LEVELS[W.mode - 1][1];
    return Math.min(1, base + (W.rain ? 0.12 : 0));
  };
  function update(dt, pos, inside, min, nightK, dmin) {
    W.k += (target(min) - W.k) * Math.min(1, dt * 0.35);
    W.rk += ((W.rain ? 1 : 0) - W.rk) * Math.min(1, dt * 0.45);
    if (W.rk > 0.5 && W.rain) W.wasRain = true;                       // a shower that has stopped leaves a rainbow for about a minute and a half
    if (!W.rain && W.wasRain) { W.wasRain = false; W.bowT = 90; }
    W.bowT = Math.max(0, (W.bowT || 0) - dt);
    const k = W.k, rk = W.rk;
    // wetness in game time: soaked in about 10 minutes of drizzle, dry again over an hour and a half
    const gm = dmin > 0 && dmin < 30 ? dmin : 0;                     // (a jump of the clock does not count)
    W.wet = W.rain ? Math.min(1, W.wet + gm / 10) : Math.max(0, W.wet - gm / 90);
    // fog: distance, colour (greyer the thicker; lit warm by the town at night)
    const far = 900 * Math.pow(50 / 900, k) * (1 - 0.18 * rk);
    scene.fog.far = far; scene.fog.near = far * 0.06;
    fogBase.copy(scene.fog.color);
    const l = 0.2126 * fogBase.r + 0.7152 * fogBase.g + 0.0722 * fogBase.b;
    grey.setRGB(l, l * 1.01, l * 1.03).multiplyScalar(1 + 0.12 * (1 - nightK));
    addS(scene.fog.color.lerp(grey, Math.min(1, 0.75 * k + 0.4 * rk)), glow, nightK * Math.min(1, k * 1.4));
    // the sun through the mist and cloud, its shadows softer; the sky a little brighter and flatter
    const sunK = (1 - 0.86 * sm(0.1, 0.85, k)) * (1 - 0.85 * rk);   // drizzle comes from an overcast sky
    sun.intensity *= sunK; sun.shadow.intensity = 0.25 + 0.75 * sunK;
    hemi.intensity *= 1 + 0.12 * k; hemi.color.lerp(grey, 0.35 * Math.max(k, rk));
    wu.uSunCol.value.multiplyScalar(sunK); wu.uSkyHor.value.lerp(scene.fog.color, k); wu.uSkyTop.value.lerp(scene.fog.color, Math.min(1, k * 1.2 + rk * 0.4));
    vibes?.setFogSun?.(sunK); vibes?.setCanalMist?.(Math.min(1, k * 1.6 + 0.6 * nightK + 0.3 * rk));
    if (o.day) { const c = (1 - rk) * (1 - sm(0.05, 0.45, k)); o.day.stars.material.opacity *= c; o.day.disc.material.opacity *= c; if (o.day.moon) { o.day.moon.U.uK.value *= 0.15 + 0.85 * c; o.day.moon.halo.material.opacity *= 1 + 1.5 * Math.min(1, k * 2) * (1 - rk); o.day.moon.halo.scale.multiplyScalar(1 + k); } }   // no stars or sun disc through cloud or thick mist
    if (o.day) {
      const sd = o.day.D.sunDir, el = o.day.D.el, bk = Math.min(1, W.bowT / 12) * Math.min(1, (90 - W.bowT) / 6) * sm(1, 4, el) * (1 - sm(36, 42, el)) * (1 - sm(0.05, 0.4, k)) * (1 - rk);
      BU.uK.value = 0.45 * (W.bowForce ?? bk); bow.visible = BU.uK.value > 0.002; if (bow.visible) BU.uAnti.value.copy(sd).negate();
    }
    // the sky veil, the hills, the lamps and windows
    VU.uCol.value.copy(scene.fog.color); VU.uK.value = Math.min(1, k * 1.25 + rk * 0.7); veil.visible = VU.uK.value > 0.003;
    HU.uVC.value.copy(scene.fog.color); HU.uVR.value.set(scene.fog.near, far * 1.6, sm(0.03, 0.3, k) * 0.97 + 0.03 * rk);
    NIGHT?.setFog?.(k, far); o.valley?.setFog?.(k, far);
    // drizzle
    if (rk > 0.01 && !R.tex) roofMap();
    DU.uTime.value += dt; DU.uK.value = rk; DU.uFar.value = far; camera.getWorldPosition(DU.uCam.value);
    addS(DU.uCol.value.copy(scene.fog.color).multiplyScalar(1.25), glow, nightK * 3);
    drops.geometry.setDrawRange(0, rk > 0.01 ? 6 * Math.ceil(N * Math.min(1, rk * 1.2)) : 0);
    if (WU) { WU.uWet.value = W.wet; addS(WU.uWetSky.value.copy(scene.fog.color), glow, nightK * 2.5); }
    wu.uRain.value = rk;
    // sound
    if (S.ctx && S.ctx.state === 'running' && S.g) {
      const t = S.ctx.currentTime;
      S.g.gain.setTargetAtTime(rk * (inside ? 0.05 : 0.11), t, 0.5); S.lp.frequency.setTargetAtTime(inside ? 700 : 7500, t, 0.4);
      if (W.rain && (S.next -= dt) <= 0) { S.next = 0.15 + Math.random() * (inside ? 1.6 : 0.7); drip(inside); }
    }
  }
  function cycle() { W.mode = (W.mode + 1) % MODES.length; return 'Mist: ' + MODES[W.mode]; }
  function toggleRain() { W.rain = !W.rain; return W.rain ? 'Drizzle' : 'Drizzle stops'; }
  function mood(day) {                     // the chat's three presets, one after another
    W.mood = (W.mood + 1) % MOODS.length; const [name, h, m, lvl, rain] = MOODS[W.mood];
    day.setTime(h, m); W.mode = lvl; W.rain = rain; return name;
  }
  function label() { const n = W.mode === 0 ? (W.k < 0.18 ? 'Clear' : W.k < 0.5 ? 'Light mist' : W.k < 0.86 ? 'Dense fog' : 'Pea-soup') : MODES[W.mode]; return W.rain ? (n === 'Clear' ? 'Overcast, drizzle' : n + ', drizzle') : n; }
  return { W, update, cycle, toggleRain, mood, label, audio, roofMap, RU, R, drops, bow };
}
