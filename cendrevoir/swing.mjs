// Cendrevoir: what hangs, swings. One small pendulum solver for the things worked out one by one (shop signs, the boards behind
// the shop doors, the things the doors throw about), and one place that hangs the rest of the town's cloth, baskets, chains and
// leaves on the same wind (wind.mjs): washing, awning and market valances, hanging baskets, ivy, potted plants, weeds.
//   pendulum { x, z: where it hangs; w0: its own swing (rad/s); z0: damping; gain: how far 1 (m/s)^2 of wind on its face pushes
//   it (rad); face: how much of the wind meets it, with its side (-1..1); max: how far it can go }
import { WINDGLSL } from './wind.mjs';
export const pendulum = (L, o = {}) => ({ x: 0, z: 0, w0: Math.sqrt(9.81 / L), z0: 0.05, gain: 0, face: 1, max: 0.8, a: 0, v: 0, ...o });
const _w = [0, 0, 0, 0, 0, 0];
// one step: `push` is an extra angular acceleration (the point it hangs from being moved); stops at its end softly
export function swingStep(p, dt, WIND, push = 0) {
  const q = WIND && p.gain ? WIND.at(p.x, p.z, _w)[3] : 0, n = Math.max(1, Math.ceil(dt * p.w0 / 0.3)), h = dt / n, w2 = p.w0 * p.w0, F = w2 * p.gain * p.face * q * Math.abs(q);
  for (let i = 0; i < n; i++) { p.v += (-w2 * Math.sin(p.a) + F * Math.cos(p.a) * Math.cos(p.a) - 2 * p.z0 * p.w0 * p.v + push) * h; p.a += p.v * h; }
  if (Math.abs(p.a) > p.max) { p.a = Math.sign(p.a) * p.max; p.v *= -0.25; } return p.a;
}

export function makeSwing(THREE, o) {
  const { WIND, CLUT, FURN, DSIGN, MONU } = o, U = { uWetC: { value: 0 } };
  // cloth and leaves -------------------------------------------------- (W.x light, W.y heavier, in (m/s)^2; wet cloth weighs three times as much)
  const HEAVY = 'uniform float uWetC;\n', heavy = '(1.0 - 0.66 * uWetC)';
  // a valance: its hem (the lower vertices of the hanging strips) lifts and flaps, a wave running along it
  const valance = (m, key) => m && WIND.hook(m.material, key, `if (abs(normal.y) < 0.2 && uv.y < 0.5) { vec4 W = windAt(wp.xz); vec3 fn = normalize(mat3(wM) * normal); float fc = dot(fn.xz, uWi.zw), l = windLift(W.x * ${heavy}, 6.0);
      float r = sin(uWi.y * 5.2 - dot(wp.xz, vec2(5.1, 4.3))) * 0.6 + sin(uWi.y * 8.7 + dot(wp.xz, vec2(7.7, -6.1))) * 0.4;
      wo += vec3(uWi.z, 0.0, uWi.w) * (0.1 * abs(fc) * l) + fn * (r * (0.012 + 0.05 * l)); wo.y += 0.03 * l * abs(fc); }`, U, HEAVY);
  // hanging baskets: iron, moss and flowers swing as one about the hook in the lamp's bracket (2.95 m)
  const ANG = '0.42 * W.y / (abs(W.y) + 26.0)', about = 'float an = ' + ANG + '; vec2 bd = uWi.zw; float dn = 2.95 - wp.y;';
  let done = false;
  function hang() {                                        // once everything else has set up its materials
    done = true; valance(CLUT.aw?.canvas, 'val'); valance(CLUT.market?.canopy, 'mval');
    WIND.hook(CLUT.hang?.basket, 'bask', `if (position.y < 2.9 && position.x > 0.285) { vec4 W = windAt(wp.xz); ${about} wo += vec3(bd.x, 0.0, bd.y) * dn * sin(an) - vec3(0.0, dn * (cos(an) - 1.0), 0.0); }`);
    // potted plants (stems held in the pot; those in the baskets swing with them); a passer-by brushes them aside
    WIND.hook(CLUT.year?.plantMat, 'pot', `
#ifdef USE_INSTANCING
{ vec4 W = windAt(wp.xz); if (wM[3].y > 1.6 && wM[3].y < 2.75) { ${about} wo += vec3(bd.x, 0.0, bd.y) * dn * sin(an); }
      float up = clamp(position.y - 0.18, 0.0, 0.5); wo += vec3(uWi.z, 0.0, uWi.w) * (up * 0.09 * windLift(W.x, 6.0)) + vec3(sin(uWi.y * 6.1 + dot(wp, vec3(7.0, 5.0, 6.0))) * up * 0.018 * (0.4 + windLift(W.x, 6.0))); wo += brushAt(wp) * min(0.16, up * 0.7); }
#endif
`);
    // the ivy on the quay walls: rooted under the coping, loose at the hem; a shoulder going along it sets it moving
    WIND.hook(CLUT.hang?.ivy, 'ivy', `{ vec4 W = windAt(wp.xz); float dp = clamp(-wp.y, 0.0, 2.6), ri = sin(uWi.y * 2.9 - wp.x * 1.7 + wp.y * 2.1); float l = windLift(W.y, 9.0), out_ = -sign(wp.z);
      wo += vec3(uWi.z * 0.03 * l * dp, 0.0, out_ * dp * l * (0.03 + 0.022 * ri)); wo.x += sin(uWi.y * 5.3 + wp.x * 9.0 + wp.y * 7.0) * 0.006 * (0.4 + l); vec3 b = brushAt(wp); wo += vec3(b.x * 0.1, b.y * 0.05, out_ * (length(b.xz) * 0.09)); }`);
    // the war memorial's chains: they stir when a leg brushes them
    WIND.hook(MONU?.chain, 'chain', `{ vec4 W = windAt(wp.xz); float dp = clamp((${(MONU?.top ?? 0.8).toFixed(3)} - wp.y) * 2.4, 0.0, 1.0); wo += vec3(uWi.z, 0.0, uWi.w) * (dp * 0.008 * sin(uWi.y * 4.1 + wp.x + wp.z) * windLift(W.y, 12.0)); wo += vec3(1.0, 0.0, 1.0) * brushAt(wp) * dp * 0.13; }`);
  }
  // one by one ------------------------------------------------------- the painted signs on their links (they swing along the wall,
  // about the arm: only the wind along the street reaches their face), about 9 kg of iron and enamel
  const SG = FURN.signs.map(s => pendulum(0.42, { x: s.x, z: s.z, z0: 0.035, gain: 0.0085, face: 0.93 * s.n[1] + 0.36 * s.n[0], max: 0.6 }));
  // the OUVERT / FERME boards on their cords: still behind the glass until the door they hang on moves
  const BD = DSIGN.signs.map(s => pendulum(0.19, { z0: 0.09, max: 0.55 }));
  function update(dt, eye, wet) {
    if (!done) hang(); U.uWetC.value += (Math.min(1, wet) - U.uWetC.value) * Math.min(1, dt * 0.5);
    if (dt <= 0) return; dt = Math.min(dt, 0.05);
    SG.forEach((p, i) => { if (Math.hypot(p.x - eye.x, p.z - eye.z) < 70) FURN.signs[i].S.rotation.z = swingStep(p, dt, WIND); });
    BD.forEach((p, i) => { const s = DSIGN.signs[i], v = s.D.v ?? 0, acc = (v - (p.v0 ?? 0)) / dt; p.v0 = v; if (!acc && Math.abs(p.a) + Math.abs(p.v) < 1e-4) return;
      const sg = -s.D.sgn * s.inS; swingStep(p, dt, null, Math.max(-60, Math.min(60, sg * acc * s.D.w * 0.5 / 0.19)));
      if (p.a < 0) { p.a = 0; if (p.v < 0) p.v *= -0.35; }                                       // it taps against the glass behind it
      s.piv.rotation.x = -s.inS * p.a; });
  }
  return { update, SG, BD, U, get done() { return done; } };
}
export { WINDGLSL };
