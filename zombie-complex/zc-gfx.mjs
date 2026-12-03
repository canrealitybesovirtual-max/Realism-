// Graphics manager (GRAPHICS_PLAN.md phase 2). Watches real frame times and moves one quality level at a time, with
// hysteresis so it never flickers between levels:
//  - down: the last 1.5 s averaged over 112 % of the frame budget, or 1 frame in 6 was late (a dropped frame)
//  - up: 8 s under 80 % of the budget, and never back up to a level that failed within the last 20 s
//  - a change waits 2 s (down) / 6 s (up) after the previous one
// Levels 0 (lightest) .. 4 (richest). What a level sets is in the profile (quest / mobile / desktop); every knob is
// applied through set(): render scale (PC pixel ratio; in VR the framebuffer scale is fixed at session start, so it is
// chosen from the level then), XR foveation (live), probe recapture spacing, planar mirror, torch shadow size and update
// rate, dust density, prop LOD distance, shader detail (a uniform: no recompile, no hitch).
// In VR it also picks the refresh rate: starts at 72 Hz, tries 90 Hz after 15 s at the top level with no late frames,
// and drops back to 72 for a minute if 90 cannot be held.
export const PROFILES = {
  quest: { name: 'Quest 3', start: 3, xrScale: [0.8, 0.9, 1.0, 1.0, 1.1], fov: [1.0, 0.85, 0.65, 0.5, 0.35], probe: [12, 8, 4, 4, 4], mirror: [0, 0, 0, 0, 0],
    shadow: [0, 0, 0, 0, 0], dust: [0.3, 0.5, 0.7, 0.85, 1], lod: [0.6, 0.75, 0.9, 1, 1.15], detail: [0, 0.4, 0.7, 1, 1], pr: [1, 1, 1, 1, 1] },
  mobile: { name: 'Mobile', start: 2, fov: [1, 1, 1, 1, 1], xrScale: [1, 1, 1, 1, 1], probe: [12, 8, 6, 4, 4], mirror: [0, 0, 0, 0, 0], shadow: [0, 0, 0, 0, 0],
    dust: [0.3, 0.5, 0.7, 0.85, 1], lod: [0.6, 0.75, 0.9, 1, 1.1], detail: [0, 0.4, 0.7, 1, 1], pr: [0.6, 0.75, 0.9, 1, 1.25] },
  desktop: { name: 'Desktop', start: 3, fov: [1, 1, 1, 1, 1], xrScale: [0.9, 1, 1, 1.1, 1.2], probe: [8, 6, 4, 4, 4], mirror: [0, 0, 1, 1, 1], shadow: [0, 512, 1024, 2048, 2048],
    dust: [0.5, 0.7, 0.85, 1, 1], lod: [0.75, 0.9, 1, 1.15, 1.3], detail: [0.4, 0.7, 1, 1, 1], pr: [0.75, 1, 1, 1.5, 2] },
};
export function pickProfile(ua, qs) {
  const f = qs.get('gfx'); if (f && PROFILES[f]) return f;
  if (/OculusBrowser|Quest|Pico/i.test(ua)) return 'quest';
  if (/Android|iPhone|iPad|Mobile/i.test(ua)) return 'mobile';
  return 'desktop';
}
export function createGfx({ profile = 'desktop', set, fixed = null }) {
  const P = PROFILES[profile];
  const G = { profile, P, level: fixed ?? P.start, budget: 1 / 60, buf: new Float32Array(90), n: 0, i: 0, sinceChange: 0, good: 0, failedAt: new Float32Array(5).fill(-1e9),
    t: 0, hz: 0, hzTry: 0, hzBlock: 0, top: 0, late: 0, log: [] };
  const knobs = l => ({ level: l, pr: P.pr[l], xrScale: P.xrScale[l], fov: P.fov[l], probe: P.probe[l], mirror: !!P.mirror[l], shadow: P.shadow[l], dust: P.dust[l], lod: P.lod[l], detail: P.detail[l] });
  const apply = why => { set(knobs(G.level)); G.log.push(`${G.t.toFixed(1)} s L${G.level} ${why}`); if (G.log.length > 40) G.log.shift(); };
  // tick(dt, xr, session): dt = real time since the last frame (VR: the headset's frame interval)
  function tick(dt, xr, session) {
    G.t += dt; G.sinceChange += dt; G.hzBlock -= dt;
    G.budget = xr ? 1 / (G.hz || 72) : 1 / 60;
    if (dt <= 0 || dt > 0.5) return;                         // a hitch (load, tab hidden): not a frame-rate sample
    G.buf[G.i] = dt; G.i = (G.i + 1) % G.buf.length; G.n = Math.min(G.n + 1, G.buf.length);
    if (fixed !== null || G.n < 30) return;
    let s = 0, late = 0; const k = Math.min(G.n, Math.round(1.5 / G.budget));
    for (let j = 1; j <= k; j++) { const v = G.buf[(G.i - j + G.buf.length) % G.buf.length]; s += v; if (v > G.budget * 1.5) late++; }
    const avg = s / k; G.late = late / k;
    if ((avg > G.budget * 1.12 || late / k > 0.16) && G.sinceChange > 2) {
      if (xr && G.hz > 72) { setHz(session, 72); G.hzBlock = 60; G.sinceChange = 0; G.n = 0; return; }   // first give up 90 Hz
      if (G.level > 0) { G.failedAt[G.level] = G.t; G.level--; G.sinceChange = 0; G.good = 0; G.n = 0; apply(`down (avg ${(avg * 1000).toFixed(1)} ms, late ${(late / k * 100).toFixed(0)} %)`); }
      return;
    }
    if (avg < G.budget * 0.8 && late === 0) G.good += dt; else G.good = 0;
    if (G.good > 8 && G.sinceChange > 6 && G.level < 4 && G.t - G.failedAt[G.level + 1] > 20) { G.level++; G.sinceChange = 0; G.good = 0; apply('up'); }
    // VR refresh rate: 90 Hz once the top level has held cleanly for 15 s
    if (xr && session && G.level === 4 && late === 0) G.top += dt; else G.top = 0;
    if (xr && session && G.top > 15 && G.hz < 90 && G.hzBlock <= 0 && session.supportedFrameRates && [...session.supportedFrameRates].includes(90)) { setHz(session, 90); G.top = 0; G.n = 0; }
  }
  function setHz(session, hz) {
    if (!session || !session.updateTargetFrameRate) return;
    session.updateTargetFrameRate(hz).then(() => { G.hz = hz; G.log.push(`${G.t.toFixed(1)} s ${hz} Hz`); }).catch(() => {});
  }
  function sessionStart(session) {
    G.n = 0; G.hz = session.frameRate || 72; G.sinceChange = 0;
    if (session.supportedFrameRates && [...session.supportedFrameRates].includes(72)) setHz(session, 72);
  }
  apply('start (' + P.name + ')');
  return { tick, sessionStart, knobs: () => knobs(G.level), G, setLevel: l => { G.level = Math.max(0, Math.min(4, l)); apply('manual'); } };
}
