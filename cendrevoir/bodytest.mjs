// Cendrevoir: the small loose things (bodies.mjs), the wind's record (wind.mjs), the pendulum (swing.mjs), petanque's arithmetic
import { makeBodies, PHYS } from './bodies.mjs';
import { makeWind } from './wind.mjs';
import { pendulum, swingStep } from './swing.mjs';
import { count, whoPlays, MARKS } from './petanque-rules.mjs';
import { breaks, fallOf } from './goods.mjs';
export function testBodies(THREE, RAPIER, P, fail) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), g = world.createRigidBody(RAPIER.RigidBodyDesc.fixed()); world.createCollider(RAPIER.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 60), g);
  const WIND = makeWind(THREE); WIND.update(1 / 60, 0, { x: 0, y: 0, z: 0 }); const B = makeBodies(THREE, { RAPIER, world, P, LOCK: { levelAt: () => -3.9 }, WIND, lite: false });
  // how far things run from 3 m/s on level setts, how high they bounce from a metre
  const run = (k, col, mass, r, v, y = r) => { let q = null, top = 0, fell = false; const b = B.spawn({ ...PHYS[k], col, mass, r, pos: { x: 0, y, z: 60 }, v: { x: v, y: 0, z: 0 }, show: t => { if (t.y < r * 1.3) fell = true; else if (fell) top = Math.max(top, t.y - r); }, rest: (_, t) => { q = t; } }); for (let i = 0; i < 1500 && b.on; i++) { B.pre(1 / 60, { x: -50, y: 0, z: 60 }); world.step(); B.foot.x = 0; B.foot.z = 60; B.update(1 / 60); B.foot.x = -50; } return { d: q?.x ?? NaN, y: (q?.y ?? NaN) - r, top }; };
  const D = RAPIER.ColliderDesc, a = run('apple', D.ball(0.034), 0.15, 0.034, 3), f = run('football', D.ball(0.11), 0.43, 0.11, 3), p = run('paper', D.ball(0.028), 0.006, 0.027, 3), fb = run('football', D.ball(0.11), 0.43, 0.11, 0.2, 1.11), ab = run('apple', D.ball(0.034), 0.15, 0.034, 0.2, 1.03);
  console.log(`bodies: from 3 m/s an apple runs ${a.d.toFixed(1)} m, a football ${f.d.toFixed(1)}, crumpled paper ${p.d.toFixed(1)}; dropped a metre the football bounces ${(fb.top * 100).toFixed(0)} cm, the apple ${(ab.top * 100).toFixed(0)}`);
  if (!(a.d > 2 && a.d < 9 && f.d > a.d && f.d < 16 && p.d < 2.2 && p.d > 0.2)) fail('how far loose things roll'); if (!(fb.top > 0.25 && fb.top < 0.65 && ab.top < 0.2)) fail('how high they bounce'); if ([a, f, p].some(q => Math.abs(q.y) > 0.012)) fail('a loose thing does not lie on the ground'); if (B.live.length) fail('bodies left over');
  // the wind: the same gust, later downwind; never against itself for long; calm and storm within reason
  let max = [0, 0, 0], lag = 0, n = 0; const up = [], dn = []; for (let i = 0; i < 4000; i++) { WIND.update(1 / 60, 0, { x: 0, y: 0, z: 0 }); const u = WIND.at(-30, 11.6).slice(), d = WIND.at(30, -11.6).slice(); up.push(u[3]); dn.push(d[3]); u.slice(0, 3).forEach((v, k) => { max[k] = Math.max(max[k], v); if (!Number.isFinite(v)) n++; }); }
  { let best = 1e9; for (let l = 0; l < 1500; l += 10) { let e = 0; for (let i = 1600; i < 4000; i += 20) e += (dn[i] - up[i - l]) ** 2; if (e < best) { best = e; lag = l / 60; } } } console.log(`wind: a gust takes ${lag.toFixed(1)} s over 64 m; breeze up to ${max.map(v => v.toFixed(1)).join(' / ')} (m/s)2`); if (n || lag < 8 || lag > 13 || max[0] > 14) fail('the wind record');
  WIND.update(1 / 60, 1, { x: 0, y: 0, z: 0 }); if (!(WIND.at(0, 0)[5] > 2.5)) fail('a storm is not in the record at once');
  const s = pendulum(0.42, { z0: 0.035 }); s.a = 0.3; let zc = 0, l = s.a, t = 0; for (; zc < 4 && t < 30; t += 1 / 60) { swingStep(s, 1 / 60, null); if (l > 0 && s.a <= 0) zc++; l = s.a; } const T = t / 3.25; console.log(`pendulum: 42 cm swings in ${T.toFixed(2)} s`); if (Math.abs(T - 1.3) > 0.1 || Math.abs(s.a) > 0.3) fail('pendulum period');
  // petanque
  const c = count([{ team: 0, d: 0.2 }, { team: 0, d: 0.4 }, { team: 1, d: 0.5 }, { team: 0, d: 0.7 }]); if (c.team !== 0 || c.points !== 2) fail('petanque points'); if (whoPlays([{ team: 0, d: 0.2 }], [2, 3], 0) !== 1 || whoPlays([{ team: 0, d: 0.2 }, { team: 1, d: 0.1 }], [2, 2], 1) !== 0 || whoPlays([{ team: 0, d: 0.2 }], [2, 0], 0) !== 0) fail('petanque turn'); if (MARKS(13).length !== 13) fail('petanque tally');
  if (breaks({ n: 'RIESLING', from: 'EPICERIE SCHMITT' }) !== '~shards.g' || breaks({ n: 'BAGUETTE', from: 'BOULANGERIE MOREAU' }) || breaks({ n: 'RIESLING', k: '~shards.g' })) fail('what breaks'); if (!(fallOf({ n: 'BAGUETTE' }).re < 0.1)) fail('bread is soft');
}
