// post.mjs: one cheap screen pass on the computer and phone (never in the headset).
// The scene is drawn linear / HDR into a target the size of the drawing buffer; one quad then
// grades it (split toning, saturation, a Purkinje shift at night), adds a lens vignette,
// tone maps (three's own ACES + sRGB chunks), and quantises to 15-bit colour through a 4x4
// Bayer dither with a little film grain: the PS1 look, banding-free skies.
export function makePost(THREE, renderer) {
  const gl = renderer.getContext();
  const half = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: half ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: true, samples: 0 });
  rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
  // bloom: bright parts down to 1/8 size (4 taps), blurred once (25 taps close together: nine far apart drew a tartan round a shell or a fire), added back soft
  const bt = { type: rt.texture.type, depthBuffer: false };
  const rA = new THREE.WebGLRenderTarget(4, 4, bt), rB = new THREE.WebGLRenderTarget(4, 4, bt);
  const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const bright = new THREE.ShaderMaterial({ uniforms: { t: { value: rt.texture }, px: { value: new THREE.Vector2() } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
      vec3 ok(vec3 v) { return vec3(v.r < 1e3 ? max(v.r, 0.0) : (v.r > 0.0 ? 1e3 : 0.0), v.g < 1e3 ? max(v.g, 0.0) : (v.g > 0.0 ? 1e3 : 0.0), v.b < 1e3 ? max(v.b, 0.0) : (v.b > 0.0 ? 1e3 : 0.0)); }   // NaN / Inf never reach the bloom (Apple GPUs)
      void main(){ vec3 c = (ok(texture2D(t, vUv + px * vec2(-1.,-1.)).rgb) + ok(texture2D(t, vUv + px * vec2(1.,-1.)).rgb) + ok(texture2D(t, vUv + px * vec2(-1.,1.)).rgb) + ok(texture2D(t, vUv + px).rgb)) * 0.25;
        float L = dot(c, vec3(0.2126, 0.7152, 0.0722)); c *= min(1.0, 7.0 / max(L, 0.001)); gl_FragColor = vec4(c * smoothstep(${half ? '0.85, 2.2' : '0.7, 1.0'}, L), L); }` });   // 8-bit targets clamp at 1: lower thresholds
  const blur = new THREE.ShaderMaterial({ uniforms: { t: { value: rA.texture }, px: { value: new THREE.Vector2() } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
      void main(){ vec4 c = vec4(0.0); float w = 0.0;
        for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) { float k = exp(-0.42 * float(i * i + j * j)); c += texture2D(t, vUv + px * vec2(float(i), float(j)) * 1.1) * k; w += k; }
        gl_FragColor = c / w; }` });
  const U = {
    tScene: { value: rt.texture }, uRes: { value: new THREE.Vector2(4, 4) }, uTime: { value: 0 },
    uNight: { value: 0 }, uWarm: { value: 0 }, uLevels: { value: 31 }, uVig: { value: 0.32 },
    uDrip: { value: 0 },
    tBloom: { value: rB.texture }, uBloom: { value: 0.55 }, uSun: { value: new THREE.Vector3(0, 0, -1) }, uSunCol: { value: new THREE.Color(1, 0.9, 0.7) }, uSunK: { value: 0 }, uRayK: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D tScene, tBloom; uniform vec2 uRes; uniform float uTime, uNight, uWarm, uLevels, uVig, uBloom, uSunK, uRayK; uniform vec3 uSun, uSunCol; uniform float uDrip;
      varying vec2 vUv;
      float bayer(vec2 p){ ivec2 i = ivec2(mod(p, 4.0));
        int k = i.x + i.y * 4; float b[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
        return b[k] / 16.0 - 0.47; }
      float h12(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      vec3 ok(vec3 v) { return vec3(v.r < 1e3 ? max(v.r, 0.0) : (v.r > 0.0 ? 1e3 : 0.0), v.g < 1e3 ? max(v.g, 0.0) : (v.g > 0.0 ? 1e3 : 0.0), v.b < 1e3 ? max(v.b, 0.0) : (v.b > 0.0 ? 1e3 : 0.0)); }
      void main(){
        vec2 sv = vUv; float rim = 0.0, shine = 0.0;
        if (uDrip > 0.0) {                                  // just out of the canal: drops hang on the lens and run down it, each a small upside-down picture (dunk.mjs)
          float asp = uRes.x / uRes.y; for (int l = 0; l < 2; l++) { float n = l == 0 ? 7.0 : 15.0, fl = float(l); vec2 q = vec2(vUv.x * asp, vUv.y) * n; float col = floor(q.x), hc = h12(vec2(col, 3.0 + fl)), run = l == 0 ? uTime * (0.25 + 0.5 * hc) * (0.6 + 0.4 * sin(uTime * 1.3 + hc * 20.0)) : 0.0;
            q.y += run + hc * 9.0; vec2 id = floor(q), f = fract(q) - 0.5; float h = h12(id + fl * 17.0); if (h > uDrip * (l == 0 ? 0.3 : 0.34 * h12(floor(id / 3.0) + 2.0))) continue;
            vec2 o = (vec2(h12(id + 1.3), h12(id + 7.7)) - 0.5) * 0.5, d = f - o; d.y *= 0.8 - 0.25 * step(0.0, d.y); float r = length(d), R = (0.08 + 0.13 * h12(id + 4.1)) * min(1.0, uDrip * 1.6); float an = atan(d.y, d.x), hs = h12(id + 5.5) * 6.28; R *= 1.0 + 0.1 * sin(an * 2.0 + hs) + 0.06 * sin(an * 3.0 - hs);      // no two alike, none quite round
            if (r < R) { float k = r / R, lens = 1.0 - smoothstep(0.8, 1.0, k); sv += d / n * vec2(1.0 / asp, 1.0) * -(2.2 + 2.6 * k * k) * lens; rim = smoothstep(0.55, 0.9, k) * (1.0 - smoothstep(0.92, 1.0, k)) * smoothstep(-0.2, 1.0, d.y / R); shine = max(shine, smoothstep(0.2, 0.06, length(d / R - vec2(-0.32, 0.42)))); } }
          sv.x += 0.004 * uDrip * uDrip * sin(vUv.y * 24.0 + uTime * 3.0); sv = clamp(sv, 0.002, 0.998); }
        vec3 c = ok(texture2D(tScene, sv).rgb) * (1.0 - 0.35 * rim); c += (c * 0.8 + 0.05) * shine;
        c += ok(texture2D(tBloom, vUv).rgb) * uBloom;
        // sun glare: only where the sun's own pixel is open sky (read back from the bloom target)
        if (uSun.z > 0.0 && uSunK > 0.0) {
          float vis = smoothstep(${half ? '0.6, 1.6' : '0.5, 0.95'}, texture2D(tBloom, uSun.xy).a);
          vec2 d = (vUv - uSun.xy) * vec2(uRes.x / uRes.y, 1.0);
          float r = length(d);
          vec3 g = uSunCol * (0.5 * exp(-r * 6.0) + 0.08 * exp(-r * 1.6));
          vec2 gh = vUv - (1.0 - uSun.xy); gh.x *= uRes.x / uRes.y;           // two faint lens ghosts on the far side
          g += uSunCol * vec3(0.5, 0.8, 1.0) * 0.05 * smoothstep(0.07, 0.0, length(gh));
          g += uSunCol * vec3(1.0, 0.7, 0.4) * 0.035 * smoothstep(0.12, 0.08, abs(length((vUv - mix(uSun.xy, vec2(0.5), 1.4)) * vec2(uRes.x / uRes.y, 1.0)) - 0.03));
          c += g * vis * uSunK;
        }
        // sun rays (crepuscular): march toward the sun over the small image; open bright sky passes light, roofs, trees
        // and cloud cast shafts of shade between the beams
        if (uRayK > 0.0) {
          vec2 st = (uSun.xy - vUv) / 16.0, p = vUv, asp = vec2(uRes.x / uRes.y, 1.0); float ray = 0.0, w = 1.0, ws = 0.0;
          for (int i = 0; i < 16; i++) { p += st; float a = texture2D(tBloom, clamp(p, 0.001, 0.999)).a;
            ray += smoothstep(${half ? '0.3, 0.75' : '0.25, 0.6'}, a) * exp(-length((p - uSun.xy) * asp) * 3.2) * w; ws += w; w *= 0.94; }   // open sky near the sun is the source
          ray /= ws;
          vec2 dd = (vUv - uSun.xy) * asp;
          float fall = exp(-length(dd) * 1.2);
          c += uSunCol * ray * fall * uRayK * 1.05;
        }
        float L = dot(c, vec3(0.2126, 0.7152, 0.0722));
        // split tone: warm lights, cool shade (warmer at golden hour)
        float hi = smoothstep(0.05, 0.9, L);
        c *= mix(vec3(0.97, 1.0, 1.04), vec3(1.03 + 0.05 * uWarm, 1.0, 0.95 - 0.04 * uWarm), hi);
        c = mix(vec3(L), c, 1.07);                                        // a touch more saturation
        // night: rods take over, colour fades toward blue-grey (Purkinje shift)
        float wl = smoothstep(0.16, 0.5, (c.r - c.b) / (c.r + 1e-4)), rod = uNight * mix(1.0 - smoothstep(0.02, 0.35, L), 1.0 - smoothstep(0.003, 0.05, L), wl);      // (lamplight on the ground is bright enough to keep its colour: it was grey)
        c = mix(c, vec3(L) * vec3(0.75, 0.9, 1.25), rod * 0.65);
        // lens vignette (cos^4-ish), a little stronger at night
        vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y;
        c *= 1.0 - (uVig + 0.12 * uNight) * smoothstep(0.25, 1.05, length(q));
        gl_FragColor = vec4(max(c, 0.0), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // 15-bit colour with ordered dither and fine grain
        vec2 px = gl_FragCoord.xy;
        float d = bayer(px) + (h12(px + fract(uTime) * 97.0) - 0.5) * 0.35;
        gl_FragColor.rgb = floor(gl_FragColor.rgb * uLevels + 0.5 + d) / uLevels;
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
  const sunW = new THREE.Vector3(), sunD = new THREE.Vector3(0, 1, 0), sunD2 = new THREE.Vector3();
  const pscene = new THREE.Scene(); pscene.add(quad);
  const pcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const sz = new THREE.Vector2();
  let on = true, t = 0; const stat = { calls: 0, triangles: 0 };
  return {
    get on() { return on; }, set on(v) { on = v; },
    U, stat, rt,
    sun(dir, k, col) {                                     // world direction to the sun, glare strength, colour
      U.uSunK.value = k; sunD.copy(dir); if (col) U.uSunCol.value.copy(col);
    },
    rays(k) { U.uRayK.value = k; },                      // sun ray strength (low sun, clear air)
    render(scene, camera, dt = 0) {
      if (U.uSunK.value > 0) {
        const front = sunD.dot(camera.getWorldDirection(sunD2)) > 0;
        const v = sunW.setFromMatrixPosition(camera.matrixWorld).addScaledVector(sunD, 1000).project(camera);
        U.uSun.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, front && Math.abs(v.x) < 1.3 && Math.abs(v.y) < 1.3 ? 1 : -1);
        U.uRayK.value *= front ? Math.max(0, Math.min(1, 1.6 - 0.5 * Math.max(Math.abs(v.x), Math.abs(v.y)))) : 0;   // the rays fade as the sun leaves the view
      } else U.uRayK.value = 0;
      if (!on || renderer.xr.isPresenting) { renderer.info.render.frame++;   // three uploads moved instances once per frame number, and a shadow redraw leaves its number to the next frame: without this a tree could stand on the bridge for a frame
        renderer.render(scene, camera); stat.calls = renderer.info.render.calls; stat.triangles = renderer.info.render.triangles; return; }
      renderer.getDrawingBufferSize(sz);
      if (rt.width !== sz.x || rt.height !== sz.y) {
        rt.setSize(sz.x, sz.y); U.uRes.value.copy(sz);
        const bw = Math.max(2, sz.x >> 3), bh = Math.max(2, sz.y >> 3); rA.setSize(bw, bh); rB.setSize(bw, bh);
        bright.uniforms.px.value.set(1 / sz.x * 2, 1 / sz.y * 2); blur.uniforms.px.value.set(1 / bw, 1 / bh);
      }
      U.uTime.value = (t += dt);
      renderer.setRenderTarget(rt); renderer.render(scene, camera); stat.calls = renderer.info.render.calls; stat.triangles = renderer.info.render.triangles;
      quad.material = bright; renderer.setRenderTarget(rA); renderer.render(pscene, pcam);
      quad.material = blur; renderer.setRenderTarget(rB); renderer.render(pscene, pcam);
      quad.material = mat; renderer.setRenderTarget(null); renderer.render(pscene, pcam);
    },
  };
}
