// Cendrevoir: the sun through shop and house windows. The interiors' daylight is baked (soft, from the openings); when
// the sun itself shines on the front, its light comes in through the glass as a bright warm patch: on the floor, up
// the counter's front, across a table, the shape of the window with its glazing bars and the stallriser's shadow
// under a shopfront, long and low in the morning or evening, gone when the sun moves round or goes in. Per pixel in
// each interior's own material clones (index.html SHOPLIT): the ray toward the sun is tested against that room's
// openings (interior.mjs sunWins: inside quads, inward normal); one shared program, per-material uniforms.
export function makeSunPatches(THREE, SHOPLIT, interiors, getDay, getSun) {
  const byId = Object.fromEntries(interiors.filter(i => i.sunWins?.length).map(i => [i.id, i]));
  const NMAX = 6, shared = { uPSun: { value: new THREE.Vector3(0, 1, 0) }, uPK: { value: 0 }, uPCol: { value: new THREE.Color(1, 1, 1) } };
  const PARS = `
    uniform vec3 uPWo[${NMAX}], uPWu[${NMAX}], uPWv[${NMAX}], uPWn[${NMAX}], uPSun, uPCol; uniform vec4 uPWx[${NMAX}]; uniform int uPN; uniform float uPK; varying vec3 vPW;
    vec3 sunPatch(vec3 p, vec3 n) {
      float ndl = dot(n, uPSun); if (uPK < 0.003 || ndl <= 0.02) return vec3(0.0);
      float acc = 0.0;
      for (int i = 0; i < ${NMAX}; i++) {
        if (i >= uPN) break;
        float dn = dot(uPSun, uPWn[i]); if (dn >= -0.02) continue;              // the sun is behind this front
        float t = dot(uPWo[i] - p, uPWn[i]) / dn; if (t <= 0.02) continue;
        vec3 h = p + uPSun * t - uPWo[i];
        float lu = dot(uPWu[i], uPWu[i]), lv = dot(uPWv[i], uPWv[i]), a = dot(h, uPWu[i]) / lu, b = dot(h, uPWv[i]) / lv;
        if (a < 0.0 || a > 1.0 || b < 0.0 || b > 1.0) continue;
        float wu = sqrt(lu), wv = sqrt(lv), y = b * wv, blur = 0.004 + t * 0.006;   // the sun is a disc: edges soften with distance
        float k = smoothstep(uPWx[i].y - blur, uPWx[i].y + blur, y);                 // a shopfront's stallriser: no sun below it
        k *= smoothstep(0.0, blur * 4.0, min(min(a, 1.0 - a) * wu, (1.0 - b) * wv)); // the reveal and frame
        if (uPWx[i].x > 0.5) {                                                      // a house casement: meeting stiles and two glazing bars
          k *= smoothstep(0.018, 0.018 + blur, abs(a - 0.5) * wu);
          k *= smoothstep(0.012, 0.012 + blur, (0.5 - abs(fract(b * 3.0) - 0.5)) * wv / 3.0);
        } else {                                                                    // shop glazing: slim mullions about every 0.9 m, a transom
          float nm = max(1.0, floor(wu / 0.9 + 0.5)), m = abs(fract(a * nm) - 0.5) * wu / nm;
          k *= 1.0 - smoothstep(wu / nm * 0.5 - 0.03 - blur, wu / nm * 0.5 - 0.03 + blur, m);
          k *= smoothstep(0.02, 0.02 + blur, abs(y - (wv - 0.5)));
        }
        acc = max(acc, k);
      }
      return uPCol * (acc * ndl * uPK);
    }`;
  let n = 0;
  for (const e of SHOPLIT) {
    const I = byId[e.id]; if (!I || I.sunOff?.includes(e.mat) || e.mat === 'i_mirror') continue;
    const W = I.sunWins, mk = () => Array.from({ length: NMAX }, () => new THREE.Vector3()), O = mk(), Uu = mk(), Vv = mk(), Nn = mk(), X = Array.from({ length: NMAX }, () => new THREE.Vector4());
    W.forEach((w, i) => { const [a, b, , d] = w.q; O[i].set(...a); Uu[i].set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); Vv[i].set(d[0] - a[0], d[1] - a[1], d[2] - a[2]); Nn[i].set(w.n[0], 0, w.n[1]); X[i].set(w.house ? 1 : 0, w.house ? 0 : 0.55, 0, 0); });
    const U = { uPWo: { value: O }, uPWu: { value: Uu }, uPWv: { value: Vv }, uPWn: { value: Nn }, uPWx: { value: X }, uPN: { value: W.length } };
    const mat = e.m, prev = mat.onBeforeCompile; if (e.mat === 'i_oak') mat.defines = { ...(mat.defines || {}), OAKC: 1 };
    mat.onBeforeCompile = (sh, r) => {
      prev?.(sh, r);
      Object.assign(sh.uniforms, shared, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPW;').replace('#include <project_vertex>', '#include <project_vertex>\nvPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + PARS).replace('#include <opaque_fragment>', `{
          vec3 pn = normalize(cross(dFdx(vPW), dFdy(vPW)));
          #ifdef ROOMS
            // a whole room in one mesh (roommerge.mjs): the same three cases as below, by the layer of its texture (0 painted, 1 oak)
            float vmx = max(max(vColor.r, vColor.g), max(vColor.b, 0.02)); vec3 alb = vLy < 0.5 ? min(vColor.rgb * 1.7, vec3(0.8)) : vLy < 1.5 ? sampledDiffuseColor.rgb * 0.6 * vColor.rgb / vmx : sampledDiffuseColor.rgb * mix(vec3(1.0), vColor.rgb / vmx, 0.6);
          #elif defined(USE_MAP)
            vec3 alb = sampledDiffuseColor.rgb;
          #else
            vec3 alb = vec3(0.75);
          #endif
          #ifdef ROOMS
          #elif defined(OAKC) && defined(USE_COLOR)
            alb *= 0.6 * vColor.rgb / max(max(vColor.r, vColor.g), max(vColor.b, 0.02));   // a pale grain that takes its colour from the piece: without it the sun turns oak white
          #elif defined(USE_COLOR) && !defined(USE_MAP)
            alb = min(vColor.rgb * 1.7, vec3(0.8));   // painted things: their own colour (the baked light in it is about 0.6 this near a window), so red cloth in the sun is bright red, not white
          #elif defined(USE_COLOR)
            alb *= mix(vec3(1.0), vColor.rgb / max(max(vColor.r, vColor.g), max(vColor.b, 0.02)), 0.6);
          #endif
          outgoingLight += alb * sunPatch(vPW, pn);
        }
        #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => 'sunpatch1';
    mat.needsUpdate = true; n++;
  }
  function update() {
    const D = getDay().D, sun = getSun(); shared.uPSun.value.copy(D.sunDir);
    shared.uPK.value = Math.max(0, Math.min(1, (D.el - 1) / 6)) * Math.min(1.5, sun.intensity / 1.4) * 1.1;   // cloud, mist and rain dim the sun's lamp
    shared.uPCol.value.copy(sun.color);
  }
  return { update, n, shared };
}
