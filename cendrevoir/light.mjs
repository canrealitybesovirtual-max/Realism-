// Cendrevoir: how strongly the day lights the town. The sun and sky lamps are worked out by daytime, weather, storm and snow;
// last thing before a picture is drawn this lifts them to what the eye makes of the place. By day the street lay eight
// times darker than its own sky (a photograph of a sunny lane has three to four); at night eyes get used to the dark, so
// that a wharf without a lamp or a field is dim and blue, never a black screen. Everybody else reads the lamps as they
// were: undo() puts them back at the start of the next step.
export function makeLight({ sun, hemi }) {
  const L = { day: 1.7, sky: 2.05, high: 0.8, dusk: 1.3, night: 3.0, on: true }; let s0 = 0, h0 = 0, up = false;
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  L.apply = el => { if (!L.on || up) return; s0 = sun.intensity; h0 = hemi.intensity; up = true;
    const hi = 1 + (L.high - 1) * sm(35, 62, el), d = sm(-1, 8, el), n = 1 - sm(-12, -5, el);
    sun.intensity = s0 * (1 + (L.day * hi - 1) * d); hemi.intensity = h0 * (1 + (L.sky * hi - 1) * d + (L.dusk - 1) * (1 - d) * (1 - n) + (L.night - 1) * n); };
  L.undo = () => { if (up) { sun.intensity = s0; hemi.intensity = h0; up = false; } };
  return L;
}
