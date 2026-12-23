// Cendrevoir: whose living room is lit. The ground floors of the homes are real rooms behind real glass; their lamps used
// to burn in all eighty houses all night. Each household now has its own evening: it switches on at its own moment of
// the dusk, some are out, most go up to bed between ten and half past eleven (nightlights.mjs then has the bedroom
// lit), and a few lamps are on again for breakfast. Lit rooms are lamp-warm, the others as dark as a room is by a
// street lamp. Wherever you are at home or visiting, the light is on.
// Flats share their meshes by the street corner (apartments.mjs), so the shader asks which house a point stands in.
const N = 8, hash = s => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; };
// a household's evening: [out all evening?, the dusk it switches on at (0..1 of the night), to bed, up again (minutes)]
export function evening(id) { const u = k => ((Math.imul(hash(id) ^ (k * 2654435761), 1597334677) >>> 8) % 10000) / 10000; return [u(1) < 0.14, 0.08 + Math.pow(u(2), 1.4) * 0.6, 21.7 * 60 + u(3) * 125, 345 + u(4) * 100]; }
// how much its lamps are on (0..1): night 0..1, min = minute of the day; pure, for the tests
export function lampAt(id, night, min) {
  const [out, on, bed, up] = evening(id); if (out) return 0; const t = min >= 720 ? min : min + 1440, dusk = Math.max(0, Math.min(1, (night - on) / 0.08));
  return t < bed ? dusk * Math.min(1, (bed - t) / 3) : min > up && min < 720 ? dusk * Math.min(1, (min - up) / 3) : 0;
}
export function makeHomeLights(THREE, SHOPLIT, T, P) {
  const groups = new Map(); for (const H of T.uppers.values()) { if (H.I.public || H.I.type !== 'home') continue; const k = H.I.chunk ?? H.I.id, F = H.F, q = H.I.back / 2; if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({ id: H.id, c: [F.o[0] - F.n[0] * q, F.o[1] - F.n[1] * q], r: F.r, hw: H.hw, hd: q + 0.25, y: H.L[0].y, k: 1 }); }
  const uNight = { value: 0 }, all = [];
  for (const [key, L] of groups) { if (L.length > N) console.warn('homelight: more than', N, 'homes in', key); const l = L.slice(0, N), U = { uHc: { value: Array.from({ length: N }, (_, i) => l[i] ? new THREE.Vector4(...l[i].c, ...l[i].r) : new THREE.Vector4(1e6, 1e6, 1, 0)) }, uHe: { value: Array.from({ length: N }, (_, i) => new THREE.Vector2(l[i]?.hw ?? 0, l[i]?.hd ?? 0)) }, uHk: { value: new Float32Array(N).fill(1) }, uHN: uNight };
    for (const e of SHOPLIT) { if (e.id !== key) continue; const m = e.m, prev = m.onBeforeCompile, pk = m.customProgramCacheKey?.bind(m);
      m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); Object.assign(sh.uniforms, U);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform vec4 uHc[${N}]; uniform vec2 uHe[${N}]; uniform float uHk[${N}], uHN; varying vec3 vHL;`).replace('#include <project_vertex>', `#include <project_vertex>
          { vec2 hp = (modelMatrix * vec4(transformed, 1.0)).xz; float hb = 1e9, hk = 1.0; for (int i = 0; i < ${N}; i++) { vec2 q = hp - uHc[i].xy; float d = max(abs(dot(q, uHc[i].zw)) - uHe[i].x, abs(dot(q, vec2(-uHc[i].w, uHc[i].z))) - uHe[i].y); if (d < hb) { hb = d; hk = uHk[i]; } }
            vHL = mix(vec3(1.0), mix(vec3(0.1, 0.11, 0.15), vec3(2.3, 1.66, 0.98), hk), uHN); }`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHL;').replace('#include <opaque_fragment>', 'outgoingLight *= vHL;\n#include <opaque_fragment>'); };
      m.customProgramCacheKey = () => 'home1' + (prev ? pk?.() ?? '' : ''); m.needsUpdate = true; }
    all.push({ l, a: U.uHk.value }); }
  // (seen from the dark street a lit room is brighter than when your eyes are used to it inside: 0.62)
  function update(dt, night, min, p) { uNight.value = night; if (night <= 0) return; const s = Math.min(1, dt * 5);
    for (const G of all) for (let i = 0; i < G.l.length; i++) { const q = G.l[i], x = p.x - q.c[0], z = p.z - q.c[1], inn = Math.abs(p.y - q.y) < 2 && Math.abs(x * q.r[0] + z * q.r[1]) < q.hw + 0.2 && Math.abs(-x * q.r[1] + z * q.r[0]) < q.hd + 0.4; const t = inn ? 0.62 : lampAt(q.id, night, min); q.k += (t - q.k) * s; G.a[i] = q.k; } }
  return { update, all };
}
