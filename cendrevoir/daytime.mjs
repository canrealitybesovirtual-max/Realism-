// Cendrevoir: the day (step 10e). It begins on Friday 2 October 2026 at 06:30 and the dates run on from there (season.mjs:
// the calendar, summer and winter time, the public holidays, the year on the land). That first day, in a town at
// 48.08 N 7.36 E (Colmar's latitude): the sun's place from the NOAA solar equations (it rises at 07:28 a little south
// of east, crosses the south at 13:42 at 35 degrees, sets at 19:09 a little south of west), and from it the light: the
// blue hour before dawn, the low gold of morning, the flat bright overcast of midday, a red sunset, the dusk and the
// night with its stars. The sky dome, the fog, the sun and sky lights, the water's reflections, the church's shafts and
// the interiors all follow; the shadow map is redrawn as the sun moves. The church clock strikes the hours and the half
// hours, and rings the Angelus at 7, 12 and 19 h. Time runs at half a minute a second (T: real time / x30 / x120 /
// x480; [ and ]: back / on half an hour, held: the days run; C: the calendar).

const LAT = 48.08, LON = 7.36, TZ = 2;
export function solar(day, min) {              // day of the year, minutes after local midnight -> elevation, azimuth (deg, from north)
  const d = Math.PI / 180, hUTC = min / 60 - TZ, g = 2 * Math.PI / 365 * (day - 1 + (hUTC - 12) / 24);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const de = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const tst = min + eq + 4 * LON - 60 * TZ, H = (tst / 4 - 180) * d, ph = LAT * d;
  const el = Math.asin(Math.sin(ph) * Math.sin(de) + Math.cos(ph) * Math.cos(de) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(ph) - Math.tan(de) * Math.cos(ph)) + Math.PI;
  return { el: el / d, az: az / d };
}

// sunrise and sunset for a day of the year (the sun's upper limb, with refraction), in summer-time minutes
export function sunTimes(doy) { let a = 11 * 60, b = 16 * 60; while (a > 3 * 60 && solar(doy, a).el > -0.83) a -= 0.5; while (b < 23 * 60 && solar(doy, b).el > -0.83) b += 0.5; return { up: a, down: b }; }

// the look of the sky and light by the sun's elevation (deg): top, horizon, the glow round the sun, sun and sky lights
// (October's sun never passes 38 degrees; the high sun of the summer half of the year has its own key)
const KEYS = [
  { e: -16, top: 0x060a16, hor: 0x141d30, glow: 0x141d30, gk: 0.0, sun: 0x000000, sunI: 0, hs: 0x4a5c8a, hg: 0x1c1c26, hI: 1.0, exp: 1.45 },
  { e: -8, top: 0x111a33, hor: 0x2b3450, glow: 0x553a4a, gk: 0.25, sun: 0x000000, sunI: 0, hs: 0x5c6c94, hg: 0x34343e, hI: 1.65, exp: 1.3 },
  { e: -6, top: 0x1a2542, hor: 0x46466a, glow: 0x86505a, gk: 0.4, sun: 0x000000, sunI: 0, hs: 0x717ea4, hg: 0x45434a, hI: 1.75, exp: 1.22 },      // (the street is still easily read half an hour after sunset; the lamps win only from here on)
  { e: -3.5, top: 0x2a3858, hor: 0x76687a, glow: 0xc4604a, gk: 0.55, sun: 0xff6a3a, sunI: 0, hs: 0x929ab6, hg: 0x5e5654, hI: 2.1, exp: 1.14 },
  { e: 0, top: 0x4a6086, hor: 0xc99c80, glow: 0xf08a4e, gk: 0.75, sun: 0xff8a48, sunI: 0.8, hs: 0xadb5c8, hg: 0x6e6258, hI: 1.9, exp: 1.08 },
  { e: 6, top: 0x6681a2, hor: 0xd6c8b6, glow: 0xf2b27a, gk: 0.35, sun: 0xffc58e, sunI: 1.8, hs: 0xb9c3d3, hg: 0x766c60, hI: 1.7, exp: 1.05 },
  { e: 16, top: 0x6f88a3, hor: 0xc4ccd0, glow: 0xe8dccb, gk: 0.12, sun: 0xffe3c4, sunI: 2.2, hs: 0xc3cedb, hg: 0x7a7266, hI: 1.7, exp: 1.05 },
  { e: 40, top: 0x6f88a3, hor: 0xc4ccd0, glow: 0xe8dccb, gk: 0.12, sun: 0xffe3c4, sunI: 2.2, hs: 0xc3cedb, hg: 0x7a7266, hI: 1.7, exp: 1.05 },
  { e: 63, top: 0x5c80a8, hor: 0xc0ccd4, glow: 0xe8e2d8, gk: 0.08, sun: 0xffeeda, sunI: 3.1, hs: 0xbccbdd, hg: 0x8a8272, hI: 1.95, exp: 1.12 },
];
const SPEEDS = [[1 / 60, 'real time'], [0.5, 'x30'], [2, 'x120'], [8, 'x480']];

import { makeMoon } from './moon.mjs';
import { makeStars } from './stars.mjs';
import { dateOf, dayOf, tzOf, seasonOf, holiday, WD, MO, MAXDAY } from './season.mjs';

export function makeDay(THREE, o) {
  const { scene, sun, hemi, sky, renderer, M, lampGlass, vibes, rig } = o;
  const trueSun = new THREE.Vector3(), D = { min: 6 * 60 + 30, day: 0, tz: 2, speed: 1, sunDir: new THREE.Vector3(), el: 0, az: 0, lastShadow: new THREE.Vector3(), lastMin: 6 * 60 + 30, skyT: -1 };
  const C = k => new THREE.Color(k), tmp = new THREE.Color(), cTop = new THREE.Color(), cHor = new THREE.Color(), cGlow = new THREE.Color();
  // the base colours of the unlit interior materials (dimmed at dusk and night)
  const _warm = new THREE.Color();
  const inner = Object.entries(M).filter(([k]) => k.startsWith('i_')).map(([k, m]) => ({ k, m, c: m.color.clone() }));
  // the stars and the Milky Way in their real places (stars.mjs)
  const SKY = makeStars(THREE, rig), stars = SKY.stars;
  // the sun's disc (seen through the haze when low) and its glow
  const discTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const cx = cv.getContext('2d'), g = cx.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,1)'); g.addColorStop(0.24, 'rgba(255,240,220,0.5)'); g.addColorStop(1, 'rgba(255,220,180,0)'); cx.fillStyle = g; cx.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); })();
  const disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  disc.scale.setScalar(260); disc.renderOrder = -1; disc.frustumCulled = false; rig.add(disc);
  const moon = makeMoon(THREE, rig), MOONC = C(0xb4c2dc), MSKY_T = C(0x1d2a46), MSKY_H = C(0x36425e);
  const sPos = sky.geometry.getAttribute('position'), sCol = sky.geometry.getAttribute('color');

  const CK = ['top', 'hor', 'glow', 'sun', 'hs', 'hg'], KC = {}, LK = {}, WHITE_C = C(0xffffff);
  for (const k of KEYS) { KC[k.e] = {}; for (const c of CK) KC[k.e][c] = C(k[c]); }
  for (const c of CK) LK[c] = C(0);
  function look(e) {                                      // interpolate the keys
    let i = 0; while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = Math.max(0, Math.min(1, (e - a.e) / (b.e - a.e)));
    const mix = (k) => LK[k].lerpColors(KC[a.e][k], KC[b.e][k], t), num = (k) => a[k] + (b[k] - a[k]) * t;   // fixed colours: nothing new per frame
    LK.top = mix('top'); mix('hor'); mix('glow'); mix('sun'); mix('hs'); mix('hg');
    LK.gk = num('gk'); LK.sunI = num('sunI'); LK.hI = num('hI'); LK.exp = num('exp'); return LK;
  }
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // the sun, the moon and the stars are reckoned in summer time (UTC + 2); in winter the clock is an hour behind it
  const minS = () => D.min + (TZ - D.tz) * 60;
  function apply(force = false) {
    const s = solar(dateOf(D.day).doy, minS()), d = Math.PI / 180, e = s.el, az = s.az * d, el = Math.max(e, -2) * d;
    D.el = e; D.az = s.az;
    D.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    const L = look(e);
    const dk = sm(-7, 8, e); trueSun.set(Math.sin(az) * Math.cos(e * d), Math.sin(e * d), -Math.cos(az) * Math.cos(e * d)); moon.update(D.day, minS(), trueSun, dk);   // the real sun, far below at night (sunDir is held near the horizon)
    const mk = 0.45 * moon.light;                         // a bright moon lifts the night sky a little
    if (mk > 0.002) { L.top.lerp(MSKY_T, mk); L.hor.lerp(MSKY_H, mk); }
    sun.color.copy(L.sun); sun.intensity = L.sunI; sun.position.copy(D.sunDir).multiplyScalar(320);
    const ml = moon.light * (1 - sm(-6, -1, e));            // the sun's lamp becomes the moon's once the sun is down: moonlight and moon shadows
    D.lightDir = e > -1 ? D.sunDir : moon.dir;
    if (e <= -1) { sun.color.copy(MOONC); sun.intensity = 0.8 * ml; sun.position.copy(moon.dir).multiplyScalar(320); }
    hemi.color.copy(L.hs); hemi.groundColor.copy(L.hg); hemi.intensity = L.hI * (e <= -1 ? 1 + 0.4 * ml : 1);   // a high full moon: you can see the hills
    renderer.toneMappingExposure = L.exp;
    scene.fog.color.copy(L.hor); scene.background = scene.fog.color;
    // the dome: horizon to top, and the glow round the sun low in the sky
    if (force || Math.abs(D.min - D.skyT) > 1 || D.mk !== Math.round(mk * 100)) {
      D.mk = Math.round(mk * 100);
      D.skyT = D.min; cTop.copy(L.top); cHor.copy(L.hor); cGlow.copy(L.glow);
      const sx = Math.sin(az), sz = -Math.cos(az);
      for (let i = 0; i < sPos.count; i++) {
        const x = sPos.getX(i), y = sPos.getY(i), z = sPos.getZ(i), R = Math.hypot(x, y, z), t = Math.max(0, y / R), h = Math.hypot(x, z) || 1;
        tmp.copy(cHor).lerp(cTop, Math.pow(t, 0.55));
        const toward = Math.max(0, (x * sx + z * sz) / h), g = L.gk * Math.pow(toward, 3) * Math.pow(1 - t, 2.2); tmp.lerp(cGlow, Math.min(1, g));
        sCol.setXYZ(i, tmp.r, tmp.g, tmp.b);
      }
      sCol.needsUpdate = true;
    }
    stars.material.opacity = 1 - sm(-12, -5, e);              // the brightest come out first (the limit below)
    SKY.update(D.dt || 0, D.day, minS(), 1.2 + 4.4 * (1 - sm(-18, -6, e)) - 1.3 * moon.light, (1 - sm(-18, -13, e)) * (1 - 0.85 * moon.light));   // faintest star seen: 5.6 in full dark (a small town's lamps), less in twilight and moonlight
    disc.position.copy(D.sunDir).multiplyScalar(1900); disc.material.opacity = sm(-1.5, 1, e) * (1 - 0.75 * sm(4, 20, e)); disc.material.color.copy(L.sun).lerp(WHITE_C, sm(2, 20, e));
    // the water's sky and sun
    const wu = M.water.userData.u; wu.uSun.value.copy(D.sunDir); wu.uSkyTop.value.copy(L.top); wu.uSkyHor.value.copy(L.hor); wu.uSunCol.value.copy(L.sun).multiplyScalar(sm(-1, 3, e));
    if (e <= -1 && moon.light > 0.01) { wu.uSun.value.copy(moon.dir); wu.uSunCol.value.copy(MOONC).multiplyScalar(0.55 * moon.light); }   // the moon's glitter path on the canal
    // interiors dim with the day outside; the stained glass from inside glows only by daylight
    const dayK = dk;
    for (const it of inner) { it.m.color.copy(it.c).multiplyScalar(it.k === 'i_stain' ? 0.12 + 0.88 * dayK : 0.72 + 0.56 * dayK);   // by day a room keeps up with the street outside its windows; after dark it is lamp-lit: warmer
      if (it.k !== 'i_stain') it.m.color.multiply(_warm.setRGB(1 + 0.07 * (1 - dayK), 1 - 0.02 * (1 - dayK), 1 - 0.15 * (1 - dayK))); }
    // the street lamps come on in the dusk
    const night = 1 - sm(-5, 0.5, e); lampGlass?.emissive.setRGB(0.16 + 0.84 * night, 0.15 + 0.66 * night, 0.09 + 0.38 * night);
    if (vibes) vibes.setDay(D.sunDir, sm(1.5, 8, e), sm(-8, -2.5, e) * (D.min < 10 * 60 ? 1.4 : 0.85) * seasonOf(D.day).amt.song, 0.25 + 0.75 * dayK);
    // the shadow map, redrawn as the sun moves (about every half degree) while the sun is up
    if ((e > -1 || ml > 0.02) && (force || D.lastShadow.angleTo(D.lightDir) > 0.008)) { D.lastShadow.copy(D.lightDir); sun.shadow.needsUpdate = true; renderer.shadowMap.needsUpdate = true; }
  }
  function update(dt) {
    D.dt = dt; const before = D.min; D.min += dt * SPEEDS[D.speed][0];
    if (D.min >= 1440) { D.min -= 1440; D.day++; }
    const tz = D.tzd === D.day && D.tz === 1 ? 1 : tzOf(D.day, D.min);      // the last Sundays of October (3:00 is 2:00 again; the second time round it stays) and March (2:00 is 3:00)
    if (tz !== D.tz) { if (tz < D.tz && D.min < 240) D.min -= 60; else if (tz > D.tz && D.min < 240) D.min += 60; D.tz = tz; D.tzd = D.day; }

    // the church clock: hours, half hours, the Angelus (only when time runs on, not after a jump)
    const hb = Math.floor(before / 30), ha = Math.floor(D.min / 30);
    if (ha !== hb && (D.min - before + 1440) % 1440 < 2 && vibes) {                 // the wrap at midnight counts (00:00 strikes twelve)
      const hh = Math.floor(D.min / 60), half = ha % 2 === 1;
      if (half) vibes.ring('half'); else { const n = hh % 12 || 12; vibes.ring('hour', n); if (hh === 7 || hh === 12 || hh === 19) setTimeout(() => vibes.ring('angelus'), (n * 2.1 + 4) * 1000); }
    }
    apply();
  }
  function label() {
    const h = Math.floor(D.min / 60), m = Math.floor(D.min % 60);
    return `${dateLabel()} · ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const dateLabel = (day = D.day) => { const t = dateOf(day), f = holiday(day); return `${WD[t.wd]} ${t.d} ${MO[t.m - 1]} ${t.y}${f ? ' (' + f + ')' : ''}`; };
  function cycleSpeed() { D.speed = (D.speed + 1) % SPEEDS.length; return 'Time: ' + SPEEDS[D.speed][1]; }
  const settle = () => { D.tzd = null; D.tz = tzOf(D.day, D.min); apply(true); return label(); };
  function jump(dm) { D.min += dm; while (D.min < 0) { D.min += 1440; D.day--; } while (D.min >= 1440) { D.min -= 1440; D.day++; } if (D.day < 0) { D.day = 0; D.min = 0; } D.day = Math.min(MAXDAY, D.day); return settle(); }
  function setTime(h, m = 0) { D.min = h * 60 + m; settle(); }
  // travel: to a day (0 = 2 October 2026), the clock kept; whole days, whole months (the 31st falls back to the month's last day)
  function goto(day, min = D.min) { D.day = Math.max(0, Math.min(MAXDAY, Math.round(day) || 0)); D.min = min; return settle(); }
  function month(n) { const t = dateOf(D.day), m0 = t.m - 1 + n, y = t.y + Math.floor(m0 / 12), m = ((m0 % 12) + 12) % 12, last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return goto(dayOf(y, m + 1, Math.min(t.d, last))); }
  apply(true);
  const night = () => 1 - sm(-7, 0.5, D.el);             // 0 by day, 1 in the dark: the lit windows and the lamps (on some twenty minutes after sunset, as towns do)
  const ssC = { day: -1, up: 0, down: 0 };
  const suns = () => {                                      // today's sunrise and sunset (the sun's upper limb, with refraction), local minutes
    if (ssC.day !== D.day) { const s = sunTimes(dateOf(D.day).doy), k = (TZ - tzOf(D.day)) * 60; ssC.up = s.up - k; ssC.down = s.down - k; ssC.day = D.day; }
    return ssC; };
  const sunset = () => suns().down, sunrise = () => suns().up;
  const week = () => D.day * 1440 + D.min;                 // minutes from Friday 00:00 (the shops' weekly hours)
  return { D, update, label, dateLabel, cycleSpeed, jump, setTime, goto, month, night, stars, sky: SKY, disc, moon, week, sunset, sunrise, season: () => seasonOf(D.day), date: () => dateOf(D.day) };
}
