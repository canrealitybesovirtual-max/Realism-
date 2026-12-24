// Cendrevoir: the town's six cats (step 12, the animals; there are no people). Each has its own coat and a few
// favourite spots near each other (a doorstep, the well kerb, a bench in the sun, the wharf by the boats); it rests
// there sitting, as a loaf or curled up asleep, now and then gets up and walks to another of its spots (a straight
// way checked clear of buildings and steps at load, a jump at the end onto a bench or a kerb). It watches you when
// you are near (the head turns to you), wakes if you come close, and runs off if you rush at it.
// They get up, turn and walk on planted feet, jump up onto the bench and lie down again (body and poses: fauna.mjs, one draw).
import { fauna, COL } from './fauna.mjs';
import { POSES } from './fauna-shapes.mjs';
export function makeCats(THREE, scene, P, groundY) {
  // ------------------------------------------------ the cats
  const doorOut = (id, d = 0.9) => { const D = P.DOORS.find(x => x.id === id); return D ? [D.p[0] + D.n[0] * d, D.p[1] + D.n[1] * d] : null; };
  const bench = P.BENCHES.find(b => b.p[1] > 0 && b.p[0] > 10) ?? P.BENCHES[0];
  const CATS = [
    { coat: ['#a8764c', '#80512f'], tab: 0.75, bib: 1, spots: [doorOut('boulangerie'), [-20.5, -19.6], [-26, -19.4]] },                    // ginger tabby at the bakery
    { coat: ['#1c1a1b', '#0f0e0f'], tab: 0, bib: 0, spots: [[-24, -96], [-30, -93], [-16, -98]] },                                          // black, on the Belvedere
    { coat: ['#73757a', '#4a4c51'], tab: 0.35, bib: 1, spots: [[-101.5, -62.5], [-98.4, -56.6], [-93, -63]] },                              // grey, Old Well Court
    { coat: ['#2a211c', '#a8642f'], tab: 0, bib: 1, tor: 1, spots: [[-38, -7.4], [-41.5, -7.6], [-45, -7.4]] },                                   // tortie on the wharf
    { coat: ['#1b1a1c', '#100f10'], tab: 0, bib: 1, spots: [[bench.p[0], bench.p[1] + 0.1], [bench.p[0] + 3, bench.p[1] + 0.9], [bench.p[0] - 2.5, bench.p[1] + 1]] },   // tuxedo on a quay bench
    { coat: ['#7d6a52', '#33281f'], tab: 0.85, bib: 0, spots: [[30, 40], [36, 44], [27, 50]] },                                                 // brown tabby, Cour Est
  ].map(c => ({ ...c, spots: c.spots.filter(Boolean) }));
  const N = CATS.length, B = fauna(THREE, scene).add('cat', N, { range: 110 }), KS = fauna(THREE, scene);
  // each pose, and the same with the eyes shut (a blink)
  const PO = {}; for (const [k, r] of Object.entries(POSES.cat)) { PO[k] = r; const s = r.slice(); s[31] = 6; PO[k + '_'] = s; }
  const gy = (x, z) => groundY(x, z) + (KS.snow ? KS.snow(x, z) * 0.7 : 0);
  const PLOTS = P.plots(); const inPlot = (x, z) => PLOTS.some(pl => P.inObb(pl, x, z, 0.15));
  // a way between two spots: straight, clear of buildings, no step over 0.3 m but the last 0.6 m (a jump up or down)
  const clearWay = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.ceil(L / 0.4)); let yp = groundY(a[0], a[1]);
    for (let i = 1; i <= n; i++) { const t = i / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, y = groundY(x, z);
      if (inPlot(x, z)) return false; if (Math.abs(y - yp) > (L * (1 - t) < 0.6 ? 1.0 : 0.3)) return false; yp = y; } return true; };
  const cats = CATS.map((c, i) => {
    const sp = c.spots.filter(s => !inPlot(s[0], s[1])), links = sp.map((a, ia) => sp.map((b, ib) => ia !== ib && clearWay(a, b) ? ib : -1).filter(k => k >= 0));
    const s0 = sp[0], pose = ['sit', 'loaf', 'curl'][i % 3];
    return { ...c, sp, links, at: 0, x: s0[0], z: s0[1], y: groundY(s0[0], s0[1]), yaw: (i * 2.1) % 6.28, st: 'rest', pose, t: 0, tRest: 25 + i * 11, hy: 0, hp: 0, path: null, ph: i * 1.7, i, v: 0, bl: 0, q: { x: 0, y: 0, z: 0, yaw: 0, sc: [1.04, 0.94, 1, 0.92, 1.06, 0.98][i % 6], pose: PO[pose], hy: 0, hp: 0, hr: 0, eL: 0, eR: 0, ts: [0, 0, 0, 0], tu: [0, 0, 0, 0], gnd: gy, air: false, hop: 0, breath: 0, rate: 3 } };
  });
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, ease = (a, b, k) => a + (b - a) * Math.min(1, k), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  CATS.forEach((c, i) => B.color(i, COL(c.coat[0]), COL(c.coat[1]), 3 + i * 7.3, c.tab + c.bib * 2 + (c.tor ? 4 : 0)));
  const go = (c, to, speed) => { c.path = { b: [c.sp[to][0], c.sp[to][1]], y: groundY(c.sp[to][0], c.sp[to][1]), to, v: speed }; c.st = 'up'; c.t = 0; };
  const farthest = (c, pos) => c.links[c.at].reduce((b, k) => Math.hypot(c.sp[k][0] - pos.x, c.sp[k][1] - pos.z) > Math.hypot(c.sp[b][0] - pos.x, c.sp[b][1] - pos.z) ? k : b);
  function update(dt, pos, running, rain = 0) {                // no cat sits out in the rain: they are gone indoors (never while you watch one close by), back when it has stopped
    for (const c of cats) {
      const q = c.q, dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), near = Math.abs(pos.y - c.y) < 2.4;
      c.t += dt; let want = 0, pose = c.pose; q.air = false; q.hop = 0; q.stretch = 0; q.rate = 3;
      const shy = rain > 0.05; if (shy !== !!c.hid && (d > 12 || (d > 3 && !KS.sees(c.x, c.z)))) c.hid = shy; if (shy && !c.hid && c.st === 'rest' && c.t > 3 && c.links[c.at].length) go(c, farthest(c, pos), 2.3);
      if (c.hid) { B.hide(c.i); continue; }
      if (c.st === 'rest') {
        if (near && d < 2.4 && c.pose === 'curl') { c.pose = 'loaf'; c.t = 0; }            // wakes up
        if (((near && (d < 1.3 || (running && d < 3.5))) || KS.scared(c.x, c.y, c.z, 1.6)) && c.links[c.at].length) { go(c, farthest(c, pos), 2.3); c.t = 9; }          // runs off: to the spot farthest from you
        else if (c.t > c.tRest && c.links[c.at].length && !(near && d < 5)) go(c, c.links[c.at][Math.floor(rnd() * c.links[c.at].length)], 0.5);
      } else {                                                                              // on its feet: turn to the way, walk, jump the last step up or down
        const p = c.path, ex = p.b[0] - c.x, ez = p.b[1] - c.z, l = Math.hypot(ex, ez), run = p.v > 1; pose = run ? 'run' : 'walk'; q.rate = run ? 9 : 4;
        if (c.st === 'jump') { const j = c.j; j.t += dt / j.T; const u = Math.min(1, j.t); c.x = j.x + (p.b[0] - j.x) * u; c.z = j.z + (p.b[1] - j.z) * u; c.y = j.y + (p.y - j.y) * u + 4 * u * (1 - u) * j.h; q.air = true; q.stretch = 0.25 * Math.sin(Math.PI * u); q.tuck = Math.sin(Math.PI * u); pose = 'run'; if (u >= 1) c.st = 'end'; }
        else if (c.st === 'end') { c.st = 'rest'; c.at = p.to; c.t = 0; c.v = 0; c.tRest = 30 + rnd() * 70; c.pose = ['sit', 'loaf', 'sit', 'curl'][Math.floor(rnd() * 4)]; c.y = p.y; pose = c.pose; }
        else { const off = wrap(Math.atan2(ex, ez) - c.yaw), up = c.st === 'up' && c.t < 0.7; if (!up) { c.yaw += Math.max(-1, Math.min(1, off * 3)) * dt * (run ? 9 : 2.6); if (Math.abs(off) < 0.5) c.st = 'walk'; want = Math.abs(off) < 0.9 ? p.v * Math.min(1, 0.25 + l * 1.4) : 0.06; }
          c.v = ease(c.v, want, dt * (run ? 7 : 4)); const st = Math.min(l, c.v * dt), hop = Math.abs(p.y - groundY(c.x, c.z)) > 0.2; if (l > 1e-4) { c.x += Math.sin(c.yaw) * st; c.z += Math.cos(c.yaw) * st; }
          if (hop && l < 0.62 && Math.abs(off) < 0.35 && !up) { c.st = 'jump'; c.j = { x: c.x, y: c.y, z: c.z, t: 0, T: 0.34 + 0.12 * Math.abs(p.y - c.y), h: 0.12 + Math.max(0, p.y - c.y) * 0.3 }; } else { c.y = ease(c.y, gy(c.x, c.z), dt * 12); if (l < 0.07) c.st = 'end'; } }
      }
      // the head: toward you within 7 m (not asleep), else a slow look about; ears turn, eyes blink, the tail tip twitches
      const asleep = c.pose === 'curl' && c.st === 'rest'; let ty = Math.sin(c.t * 0.3 + c.ph) * 0.5, tp = Math.sin(c.t * 0.23 + c.ph) * 0.08;
      if (near && d < 7 && c.st === 'rest') { const a = wrap(Math.atan2(dx, dz) - c.yaw); if (Math.abs(a) < 2.2) { ty = a; tp = -Math.atan2(pos.y + 1.6 - (c.y + 0.3), Math.max(d, 0.6)) * 0.75; } }
      if (asleep || c.st !== 'rest') { ty = 0; tp = 0; } c.hy = ease(c.hy, Math.max(-1.25, Math.min(1.25, ty)), dt * 4); c.hp = ease(c.hp, Math.max(-0.75, Math.min(0.4, tp)), dt * 4);
      if ((c.bl -= dt) < -0.12) c.bl = 2 + rnd() * 5; q.pose = PO[c.bl < 0 && !asleep ? pose + '_' : pose];
      const tw = Math.sin(c.t * 2.1 + c.ph) * Math.max(0, Math.sin(c.t * 0.37 + c.ph)); q.ts[2] = 0.12 * tw; q.ts[3] = 0.4 * tw; q.ts[1] = c.st === 'rest' ? 0 : 0.18 * Math.sin(c.t * 2.4); q.eL = 0.5 * Math.max(0, Math.sin(c.t * 0.9 + c.ph) - 0.8) * 5; q.eR = 0.5 * Math.max(0, Math.sin(c.t * 0.7 + c.ph * 2) - 0.8) * 5;
      q.breath = Math.sin(c.t * (asleep ? 2 : 2.8)); q.x = c.x; q.y = c.y; q.z = c.z; q.yaw = c.yaw; q.hy = c.hy; q.hp = c.hp; q.sy = q.air ? undefined : c.y; q.shk = q.air ? 0.3 : 1; B.quad(c.i, q, dt);
    }
    B.end(pos.x, pos.z);
  }
  update(0, { x: 1e5, y: 0, z: 1e5 }, false); for (const c of cats) c.hid = false;
  return { update, cats, list: () => cats.map(c => [+c.x.toFixed(1), +c.z.toFixed(1), +c.y.toFixed(2), c.pose, c.st, c.sp.length, c.links.map(l => l.length).join('')]) };
}
