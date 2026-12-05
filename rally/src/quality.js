// Quality profiles (item 15). Quest 3 standalone vs PC / PC VR. Auto picks Quest for Quest /
// Android browsers.
export const PROFILES = {
  quest: { name: 'Quest 3', view: 520, lodScale: 0.7, groundScale: 0.7, treeScale: 0.65, workers: 2, shadows: 1024, shadowBox: 45, cascades: 2, shadowFar: 70, shadowLazy: [1, 2], shadowLod: 0, post: false, farField: 4000, msaa: 4, pixelRatio: 1, fbScale: 1.0, foveation: 0.6, texQ: 'lo', aniso: 4, particles: 600, rain: 1500, budgetMs: 2.5, fog: 1.6 },
  pc:    { name: 'PC',      view: 1100, lodScale: 1.0, workers: 3, shadows: 2048, shadowBox: 70, cascades: 3, shadowFar: 240, shadowLazy: [1, 1, 2], shadowLod: 1, post: true, farField: 9000, msaa: 4, pixelRatio: Math.min(devicePixelRatio, 1.5), fbScale: 1.2, foveation: 0.0, texQ: 'hi', aniso: 8, particles: 2500, rain: 5000, budgetMs: 5, fog: 1 },
};
export function pickProfile(sel) {
  if (sel === 'quest' || sel === 'pc') return { ...PROFILES[sel] };
  const ua = navigator.userAgent; const quest = /OculusBrowser|Quest|Android/i.test(ua);
  return { ...PROFILES[quest ? 'quest' : 'pc'] };
}
