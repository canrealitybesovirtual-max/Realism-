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
  const U = {
    tScene: { value: rt.texture }, uRes: { value: new THREE.Vector2(4, 4) }, uTime: { value: 0 },
    uNight: { value: 0 }, uWarm: { value: 0 }, uLevels: { value: 31 }, uVig: { value: 0.32 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D tScene; uniform vec2 uRes; uniform float uTime, uNight, uWarm, uLevels, uVig;
      varying vec2 vUv;
      float bayer(vec2 p){ ivec2 i = ivec2(mod(p, 4.0));
        int k = i.x + i.y * 4; float b[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
        return b[k] / 16.0 - 0.47; }
      float h12(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec3 c = texture2D(tScene, vUv).rgb;
        float L = dot(c, vec3(0.2126, 0.7152, 0.0722));
        // split tone: warm lights, cool shade (warmer at golden hour)
        float hi = smoothstep(0.05, 0.9, L);
        c *= mix(vec3(0.97, 1.0, 1.04), vec3(1.03 + 0.05 * uWarm, 1.0, 0.95 - 0.04 * uWarm), hi);
        c = mix(vec3(L), c, 1.07);                                        // a touch more saturation
        // night: rods take over, colour fades toward blue-grey (Purkinje shift)
        float rod = uNight * (1.0 - smoothstep(0.02, 0.35, L));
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
  const pscene = new THREE.Scene(); pscene.add(quad);
  const pcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const sz = new THREE.Vector2();
  let on = true, t = 0; const stat = { calls: 0, triangles: 0 };
  return {
    get on() { return on; }, set on(v) { on = v; },
    U, stat,
    render(scene, camera, dt = 0) {
      if (!on || renderer.xr.isPresenting) { renderer.render(scene, camera); stat.calls = renderer.info.render.calls; stat.triangles = renderer.info.render.triangles; return; }
      renderer.getDrawingBufferSize(sz);
      if (rt.width !== sz.x || rt.height !== sz.y) { rt.setSize(sz.x, sz.y); U.uRes.value.copy(sz); }
      U.uTime.value = (t += dt);
      renderer.setRenderTarget(rt); renderer.render(scene, camera); stat.calls = renderer.info.render.calls; stat.triangles = renderer.info.render.triangles;
      renderer.setRenderTarget(null); renderer.render(pscene, pcam);
    },
  };
}
