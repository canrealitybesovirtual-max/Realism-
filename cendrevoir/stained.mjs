// Cendrevoir: coloured light from Saint-Val's windows. When the sun is out, each window it shines through throws its
// glass onto the floor, the pews and the piers: ruby, cobalt and gold patches that stretch long in the morning and
// evening, creep across the nave as the sun moves, and fade under cloud. Worked out per pixel in the church's own
// (unlit, light-baked) interior materials: from each point the ray toward the sun is tested against the 29 window
// openings (nave.mjs WINS: their inside faces and inward normals); where it passes through one, the glass colour there
// (the same stained-glass texture, at its scale, with the mullion's shadow and the pointed head) tints the light that
// lands. Only the church's materials carry it (shop interiors use clones), and a box test skips everything outside.
export function makeStainedLight(THREE, M, church, getDay, getSun, TILE) {
  const W = (church?.windows ?? []).slice(0, 32), N = W.length; if (!N) return { update() {} };
  const O = [], U = [], V = [], NI = [];
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y1 = 0;
  for (const w of W) {
    const [a, b, , d] = w.q;                                                   // bottom-left, bottom-right, top-right, top-left (inside face)
    O.push(new THREE.Vector3(...a)); U.push(new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])); V.push(new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2]));
    NI.push(new THREE.Vector3(w.n[0], 0, w.n[1]));
    for (const p of w.q) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); y1 = Math.max(y1, p[1]); }
  }
  const pad = 1.5, UN = {
    uSWo: { value: O }, uSWu: { value: U }, uSWv: { value: V }, uSWn: { value: NI },
    uSSun: { value: new THREE.Vector3(0, 1, 0) }, uSK: { value: 0 }, uSCol: { value: new THREE.Color(1, 1, 1) },
    uSBox0: { value: new THREE.Vector3(x0 - pad, -1, z0 - pad) }, uSBox1: { value: new THREE.Vector3(x1 + pad, y1 + 14, z1 + pad) },
    uSGlass: { value: M.i_stain?.map ?? null }, uSTile: { value: 1 / (TILE.i_stain || 2) },
  };
  const PARS = `
    uniform vec3 uSWo[${N}], uSWu[${N}], uSWv[${N}], uSWn[${N}], uSSun, uSCol, uSBox0, uSBox1; uniform float uSK, uSTile; uniform sampler2D uSGlass; varying vec3 vSW;
    vec3 stainedLight(vec3 p, vec3 n) {
      if (uSK < 0.003 || any(lessThan(p, uSBox0)) || any(greaterThan(p, uSBox1))) return vec3(0.0);
      float ndl = dot(n, uSSun); if (ndl <= 0.02) return vec3(0.0);
      vec3 acc = vec3(0.0);
      for (int i = 0; i < ${N}; i++) {
        float dn = dot(uSSun, uSWn[i]); if (dn >= -0.02) continue;                // the sun is behind this window's wall
        float t = dot(uSWo[i] - p, uSWn[i]) / dn; if (t <= 0.05) continue;
        vec3 h = p + uSSun * t - uSWo[i];
        float lu = dot(uSWu[i], uSWu[i]), lv = dot(uSWv[i], uSWv[i]), a = dot(h, uSWu[i]) / lu, b = dot(h, uSWv[i]) / lv;
        if (a < 0.0 || a > 1.0 || b < 0.0 || b > 1.0) continue;
        float top = 0.72; if (b > top) { float k = (b - top) / (1.0 - top); if (abs(a - 0.5) > 0.5 * (1.0 - k * k * 0.92) - k * 0.04) continue; }   // the pointed head
        float wu = sqrt(lu), wv = sqrt(lv), mull = smoothstep(0.012, 0.03, abs(a - 0.5) * wu);   // the mullion's shadow (two lights)
        float edge = smoothstep(0.0, 0.05, min(min(a, 1.0 - a) * wu, b * wv));        // the stone reveal softens the rim
        vec3 g = texture2D(uSGlass, vec2(a * wu, b * wv) * uSTile, 1.6 + min(t * 0.08, 1.0)).rgb;   // blurred with distance: the sun is a disc, the lead lines melt
        g = max(mix(vec3(dot(g, vec3(0.333))), g, 1.7), 0.0);                        // the glass colour, not the leading's grey
        acc += g * g * 2.1 * mull * edge;
      }
      return acc * ndl * uSK * uSCol;
    }`;
  const patch = (mat, key) => {
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      prev?.(sh, r);
      Object.assign(sh.uniforms, UN);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSW;').replace('#include <project_vertex>', '#include <project_vertex>\nvSW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + PARS).replace('#include <opaque_fragment>', `{
          vec3 sn = normalize(cross(dFdx(vSW), dFdy(vSW)));
          #ifdef USE_MAP
            vec3 alb = sampledDiffuseColor.rgb;
          #else
            vec3 alb = vec3(0.78);
          #endif
          outgoingLight += alb * stainedLight(vSW, sn);
        }
        #include <opaque_fragment>`);
    };
    const pk = mat.customProgramCacheKey?.bind(mat);
    mat.customProgramCacheKey = () => (pk ? pk() : '') + '|stained' + key + N;
    mat.needsUpdate = true;
  };
  for (const k of ['i_flags', 'i_ashlar', 'i_oak', 'i_plain']) if (M[k]) patch(M[k], k);
  function update() {
    const D = getDay().D, sun = getSun(); UN.uSSun.value.copy(D.sunDir);
    const el = D.el, vis = Math.max(0, Math.min(1, (el - 2) / 8));             // low sun through the glass, gone at dusk
    UN.uSK.value = vis * Math.min(1.4, sun.intensity / 1.6);                    // cloud and mist dim the sun's lamp (weather.mjs)
    UN.uSCol.value.copy(sun.color);
  }
  return { update, U: UN, n: N };
}
