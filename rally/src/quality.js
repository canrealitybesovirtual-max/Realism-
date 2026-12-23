// Quality profiles (item 15). Quest 3 standalone vs PC / PC VR. Auto picks Quest for Quest /
// Android browsers. The settings' graphics overrides apply on top (applyOverrides).
// carShadow: size of the car-only shadow map, a 6.6 m square around the car every frame (look.js SunCascades.updateFocus;
// 0 puts the car back into the frustum cascades). shadowLazy: render period of each frustum cascade, in frames (2 and 4 never fall on the same frame).
// Lamps (src/render/lamps.js): lampSets cars lighting the world (the player's; PC also the nearest other car),
// lampPer emitters per car evaluated per fragment (Quest: one at the lamps' midpoint), lampBeam the lit air in fog / rain / snow.
export const PROFILES = {
  quest: { name: 'Quest 3', view: 520, viewFwd: 1.35, lodScale: 0.7, groundScale: 0.7, treeScale: 0.65, workers: 2, shadows: 1024, carShadow: 1024, shadowBox: 45, cascades: 2, shadowFar: 70, shadowLazy: [2, 4], shadowLod: 0, post: false, farField: 4000, msaa: 4, pixelRatio: 1, fbScale: 0.9, foveation: 1, texQ: 'lo', aniso: 4, particles: 600, rain: 1500, budgetMs: 2.5, fog: 1.6, groundThin: 0.5, carLite: true, lampSets: 1, lampPer: 1, lampBeam: false,
    occ: { full: 1.1, cull: 2.4, R: 200, ms: 1.0, size: [0.85, 1.6] } },   // src/world/vegpool.js forest occlusion: models for the first row only (beyond occ.keep 15 m), trees behind 2.4 rows not drawn
  pc:    { name: 'PC',      view: 1100, viewFwd: 1.25, lodScale: 1.0, workers: 3, shadows: 2048, carShadow: 2048, shadowBox: 70, cascades: 3, shadowFar: 240, shadowLazy: [1, 1, 2], shadowLod: 1, post: true, farField: 9000, msaa: 4, pixelRatio: Math.min(devicePixelRatio, 1.5), fbScale: 1.2, foveation: 0.0, texQ: 'hi', aniso: 8, particles: 2500, rain: 5000, budgetMs: 5, fog: 1, lampSets: 2, lampPer: 2, lampBeam: true,
    occ: { full: 2.6, cull: 0, size: [0.6, 1.6] } },
};
// ov: the player's graphics overrides (src/ui/settings.js gfx* keys), applied on top of the profile.
export function pickProfile(sel, ov) {
  let q;
  if (sel === 'quest' || sel === 'pc') q = { ...PROFILES[sel] };
  else { const ua = navigator.userAgent; const quest = /OculusBrowser|Quest|Android/i.test(ua); q = { ...PROFILES[quest ? 'quest' : 'pc'] }; }
  return ov ? applyOverrides(q, ov) : q;
}
// Shadows off / low (the Quest set) / high (the PC set); view distance (view and far field), tree and
// ground-cover density (LOD band distances), render resolution (desktop pixel ratio, VR eye buffer),
// post effects, particle and rain counts. Neutral values leave the profile untouched.
export function applyOverrides(q, ov) {
  const sh = ov.gfxShadows;
  if (sh === 'off') q.shadows = 0;
  else if (sh === 'low' || sh === 'high') { const P = PROFILES[sh === 'low' ? 'quest' : 'pc']; for (const k of ['shadows', 'carShadow', 'shadowBox', 'cascades', 'shadowFar', 'shadowLazy', 'shadowLod']) q[k] = P[k]; }
  const n = (k, d = 1) => Number.isFinite(ov[k]) ? ov[k] : d;
  q.view = Math.round(q.view * n('gfxView')); q.farField = Math.round(q.farField * n('gfxView'));
  q.treeScale = (q.treeScale ?? 1) * n('gfxVeg'); q.groundScale = (q.groundScale ?? 1) * n('gfxVeg');
  q.pixelRatio *= n('gfxRes'); q.fbScale *= n('gfxRes');
  if (ov.gfxPost === 'off') q.post = false; else if (ov.gfxPost === 'on') q.post = true;
  q.particles = Math.round(q.particles * n('gfxParticles')); q.rain = Math.round(q.rain * n('gfxParticles'));
  return q;
}
