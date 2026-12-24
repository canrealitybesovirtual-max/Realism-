import * as THREE from 'three';

/**
 * Sun, sky and moon by clock hour. The same geometry is used by tools/room/sunpath.py for the baked bounce light:
 * latitude 47 N, mid May, solar noon 12:20, window wall (+X) facing compass 262, so the sun enters from early
 * afternoon and reaches the cage just before sunset.
 * Radiance unit: a bright noon sky is 1. Sun irradiance is in the same unit.
 */
const RAD = Math.PI / 180;
const LAT = 47 * RAD,
  DECL = 18.5 * RAD,
  NOON = 12.33,
  FACING = 262 * RAD;

export interface Daylight {
  hour: number;
  /** Unit vector toward the sun, or the moon at night. */
  dir: THREE.Vector3;
  altitude: number; // sun, degrees
  /** Live light through the window: direct sun or moon irradiance, colour included. */
  beam: THREE.Color;
  /** Clock hour at which the sun stands where the beam comes from: picks the baked bounce layers. */
  beamHour: number;
  /** Mean radiance of the sky seen through the window: weight of the baked day layer. */
  sky: THREE.Color;
  /** Sky gradient for the backdrop. */
  zenith: THREE.Color;
  horizon: THREE.Color;
  /** Light of the sky on the garden, and of the sun where it falls. */
  garden: THREE.Color;
  gardenSun: THREE.Color;
  /** 0 night .. 1 full day */
  day: number;
  /** Stars and house lights. */
  night: number;
  /** 0 while the sun stands clear of the trees .. 1 when the last colour has gone from the lawn. */
  dusk: number;
}

export function makeDaylight(): Daylight {
  return {
    hour: 12,
    dir: new THREE.Vector3(0, 1, 0),
    altitude: 60,
    beam: new THREE.Color(),
    beamHour: 12,
    sky: new THREE.Color(),
    zenith: new THREE.Color(),
    horizon: new THREE.Color(),
    garden: new THREE.Color(),
    gardenSun: new THREE.Color(),
    day: 1,
    night: 0,
    dusk: 0,
  };
}

/** Fades one light into another, for when the clock runs too fast to follow. A beam cannot stand in two places: it goes out with its share. */
export function mixDaylight(from: Daylight, to: Daylight, w: number, out: Daylight): Daylight {
  const near = w < 0.5 ? from : to,
    k = Math.abs(1 - 2 * w);
  out.hour = near.hour;
  out.altitude = near.altitude;
  out.beamHour = near.beamHour;
  out.dir.copy(near.dir);
  out.beam.copy(near.beam).multiplyScalar(k);
  out.sky.lerpColors(from.sky, to.sky, w);
  out.zenith.lerpColors(from.zenith, to.zenith, w);
  out.horizon.lerpColors(from.horizon, to.horizon, w);
  out.garden.lerpColors(from.garden, to.garden, w);
  out.gardenSun.lerpColors(from.gardenSun, to.gardenSun, w);
  out.dusk = from.dusk + (to.dusk - from.dusk) * w;
  out.day = from.day + (to.day - from.day) * w;
  out.night = from.night + (to.night - from.night) * w;
  return out;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function direction(hour: number, decl: number, noon: number, out: THREE.Vector3): number {
  const h = (hour - noon) * 15 * RAD;
  const s = Math.sin(LAT) * Math.sin(decl) + Math.cos(LAT) * Math.cos(decl) * Math.cos(h);
  const alt = Math.asin(s);
  const az = Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(LAT) - Math.tan(decl) * Math.cos(LAT)) + Math.PI - FACING;
  out.set(Math.cos(alt) * Math.cos(az), s, Math.cos(alt) * Math.sin(az));
  return alt / RAD;
}

/** Colour of sunlight after the air at an altitude in degrees (Kasten-Young air mass, clear summer air). */
function sunColour(alt: number, out: THREE.Color): THREE.Color {
  if (alt <= -0.5) return out.setRGB(0, 0, 0);
  const a = Math.max(alt, 0.1);
  const m = 1 / (Math.sin(a * RAD) + 0.50572 * Math.pow(a + 6.07995, -1.6364));
  const edge = smooth(-0.5, 2.5, alt);
  return out.setRGB(1.06 * Math.exp(-0.055 * m), 1.1 * Math.exp(-0.105 * m), 1.16 * Math.exp(-0.2 * m)).multiplyScalar(edge);
}

const NOON_ZENITH = new THREE.Color(0.24, 0.45, 0.92),
  NOON_HORIZON = new THREE.Color(0.86, 0.96, 1.08);
const WARM_HORIZON = new THREE.Color(1.5, 0.74, 0.34),
  PINK = new THREE.Color(0.95, 0.72, 0.78);
const DUSK_ZENITH = new THREE.Color(0.16, 0.26, 0.6),
  BLUE_HOUR = new THREE.Color(0.34, 0.52, 1.1),
  NIGHT = new THREE.Color(0.42, 0.62, 1.12);
const DUSK_INDOORS = new THREE.Color(0.66, 0.79, 1.08),
  NIGHT_INDOORS = new THREE.Color(0.6, 0.77, 1.1);
const SUN_E = 6.5,
  MOON_E = 0.0022,
  MOON_SKY = 0.0062;
const tmp = new THREE.Color(),
  tmp2 = new THREE.Color();

export function daylightAt(hour: number, d: Daylight): Daylight {
  hour = ((hour % 24) + 24) % 24;
  d.hour = hour;
  const alt = (d.altitude = direction(hour, DECL, NOON, d.dir));
  const evening = hour > NOON ? 1 : 0; // the window faces the sunset, not the sunrise
  const up = smooth(-1, 22, alt);
  d.day = smooth(-7, 14, alt);
  d.night = 1 - smooth(-9, 0, alt);
  d.dusk = 1 - smooth(-7, 3, alt);

  // brightness of the sky from full day through civil twilight to a moonlit night
  const lum = alt > 0 ? 0.16 + 0.84 * Math.pow(Math.min(1, Math.sin(alt * RAD) / 0.8), 0.75) : 0.16 * Math.exp(alt * 0.62);
  const total = lum + MOON_SKY;

  sunColour(alt, d.beam).multiplyScalar(SUN_E);
  d.beamHour = hour;
  if (alt < -3) {
    // A waxing moon follows the sun by seven and a half hours: high in the window through the evening, down before dawn.
    d.beamHour = (hour + 24 - 7.5) % 24;
    direction(d.beamHour, 0.12, NOON, d.dir);
    const m = MOON_E * smooth(-3, -7, alt) * smooth(0.02, 0.15, d.dir.y);
    d.beam.setRGB(0.62 * m, 0.78 * m, 1.05 * m);
  }

  const warm = (evening ? 1 : 0.4) * smooth(20, 5, alt) * smooth(-7, -0.5, alt);
  const blue = smooth(1, -3.5, alt);
  const night = smooth(-6, -11, alt);
  d.zenith
    .copy(NOON_ZENITH)
    .lerp(DUSK_ZENITH, 1 - up)
    .lerp(BLUE_HOUR, blue * 0.5)
    .lerp(NIGHT, night)
    .multiplyScalar(total * (0.75 + 0.25 * up));
  d.horizon
    .copy(NOON_HORIZON)
    .lerp(evening ? WARM_HORIZON : PINK, warm)
    .lerp(BLUE_HOUR, blue * 0.75)
    .lerp(NIGHT, night)
    .multiplyScalar(total);
  // What comes through the window: mostly the lower sky. Kept a shade warmer than neutral at noon, as a photographer would balance it.
  tmp.setRGB(1.045, 1, 0.885);
  tmp2.copy(evening ? WARM_HORIZON : PINK).multiplyScalar(0.98);
  d.garden
    .copy(tmp)
    .lerp(tmp2, warm * 0.5)
    .lerp(BLUE_HOUR, blue * 0.8)
    .lerp(NIGHT, night)
    .multiplyScalar(total * 0.6);
  // Indoors the eye forgives dusk most of its blue: full strength beside a warm lamp turns white paint mauve. While the sun stands in the
  // room its warmth is what the eye goes by, and what only the sky lights looks a little cool beside it.
  const beside = smooth(12.6, 15.5, hour) * smooth(0, 9, alt);
  d.sky
    .setRGB(1.012 - 0.03 * beside, 1, 0.95 + 0.04 * beside)
    .lerp(tmp2, warm * 0.2)
    .lerp(DUSK_INDOORS, blue * 0.8)
    .lerp(NIGHT_INDOORS, night)
    .multiplyScalar(total);

  const sunny = smooth(-0.5, 9, alt);
  sunColour(alt, d.gardenSun).multiplyScalar(2.1 * sunny * (0.5 + 0.5 * up));
  return d;
}

/** Weights of the six baked sun-bounce layers (hours below) for an hour: linear between neighbours. */
export const BOUNCE_HOURS = [13, 14, 15.5, 17, 18.2, 19.2] as const;
export function bounceWeights(hour: number, out: Float32Array): Float32Array {
  out.fill(0);
  const H = BOUNCE_HOURS,
    n = H.length;
  if (hour <= 12.2 || hour >= 19.75) return out;
  if (hour < H[0]) {
    out[0] = (hour - 12.2) / (H[0] - 12.2);
    return out;
  }
  if (hour >= H[n - 1]) {
    out[n - 1] = 1;
    return out;
  }
  for (let i = 0; i < n - 1; i++)
    if (hour < H[i + 1]) {
      const t = (hour - H[i]) / (H[i + 1] - H[i]);
      out[i] = 1 - t;
      out[i + 1] = t;
      break;
    }
  return out;
}
