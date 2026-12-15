// Cendrevoir: the moon. Its real place for the town (48.08 N 7.36 E) from the low-precision lunar theory (Paul
// Schlyter's elements with the main perturbations, about 0.1 degree; topocentric parallax added): on Friday 2 October
// 2026, six days after the full moon of 26 September, a waning gibbous moon (two thirds lit) rises about 22:35 in the north-east,
// stands high in the south at dawn and is still up, pale, in the morning sky until it sets about 15:00. The disc is a sphere lit by the real
// sun direction, so its phase and the tilt of its terminator follow from where the two are; the near side's seas and
// bright craters are painted once (selenographic map, 256 x 128), north toward the celestial pole. Drawn additively
// over the sky (so by day it is pale and its dark side is sky blue), under the clouds. A soft halo at night, wider in
// mist. Its light (direction, colour, strength from phase and height) is handed to daytime.mjs, which lights the town
// with it when the sun is down (moon shadows, the moon's glitter path on the canal).

const D2R = Math.PI / 180, LAT = 48.08, LON = 7.36, TZ = 2;
const rev = x => x - 360 * Math.floor(x / 360);
const sind = x => Math.sin(x * D2R), cosd = x => Math.cos(x * D2R);

// day: days after 2 October 2026, min: local minutes after midnight -> { el, az } in degrees (az from north)
export function moonPos(day, min) {
  const d = 9772 + day + (min / 60 - TZ) / 24;                       // days from 2000 Jan 0.0 UT
  const N = rev(125.1228 - 0.0529538083 * d), i = 5.1454, w = rev(318.0634 + 0.1643573223 * d);
  const a = 60.2666, e = 0.0549, M = rev(115.3654 + 13.0649929509 * d);
  let E = M + (180 / Math.PI) * e * sind(M) * (1 + e * cosd(M));
  for (let k = 0; k < 6; k++) E = E - (E - (180 / Math.PI) * e * sind(E) - M) / (1 - e * cosd(E));
  const xv = a * (cosd(E) - e), yv = a * Math.sqrt(1 - e * e) * sind(E);
  const v = Math.atan2(yv, xv) / D2R, r = Math.hypot(xv, yv);
  const xh = r * (cosd(N) * cosd(v + w) - sind(N) * sind(v + w) * cosd(i));
  const yh = r * (sind(N) * cosd(v + w) + cosd(N) * sind(v + w) * cosd(i));
  const zh = r * sind(v + w) * sind(i);
  let lon = Math.atan2(yh, xh) / D2R, lat = Math.atan2(zh, Math.hypot(xh, yh)) / D2R;
  // perturbations (the Sun's mean anomaly and longitude)
  const Ms = rev(356.047 + 0.9856002585 * d), ws = 282.9404 + 4.70935e-5 * d, Ls = rev(Ms + ws);
  const Lm = rev(N + w + M), Dm = rev(Lm - Ls), F = rev(Lm - N);
  lon += -1.274 * sind(M - 2 * Dm) + 0.658 * sind(2 * Dm) - 0.186 * sind(Ms) - 0.059 * sind(2 * M - 2 * Dm)
    - 0.057 * sind(M - 2 * Dm + Ms) + 0.053 * sind(M + 2 * Dm) + 0.046 * sind(2 * Dm - Ms) + 0.041 * sind(M - Ms)
    - 0.035 * sind(Dm) - 0.031 * sind(M + Ms) - 0.015 * sind(2 * F - 2 * Dm) + 0.011 * sind(M - 4 * Dm);
  lat += -0.173 * sind(F - 2 * Dm) - 0.055 * sind(M - F - 2 * Dm) - 0.046 * sind(M + F - 2 * Dm) + 0.033 * sind(F + 2 * Dm) + 0.017 * sind(2 * M + F);
  // ecliptic -> equatorial
  const ecl = 23.4393 - 3.563e-7 * d;
  const xe = cosd(lon) * cosd(lat), ye = sind(lon) * cosd(lat), ze = sind(lat);
  const yq = ye * cosd(ecl) - ze * sind(ecl), zq = ye * sind(ecl) + ze * cosd(ecl);
  const RA = Math.atan2(yq, xe) / D2R, Dec = Math.atan2(zq, Math.hypot(xe, yq)) / D2R;
  // hour angle from the local sidereal time
  const UT = ((min / 60 - TZ) % 24 + 24) % 24, LST = rev(Ls + 180 + UT * 15 + LON);
  const HA = rev(LST - RA);
  const x = cosd(HA) * cosd(Dec), y = sind(HA) * cosd(Dec), z = sind(Dec);
  const xhor = x * sind(LAT) - z * cosd(LAT), zhor = x * cosd(LAT) + z * sind(LAT);
  let alt = Math.asin(zhor) / D2R; const az = rev(Math.atan2(y, xhor) / D2R + 180);
  alt -= Math.asin(1 / r) / D2R * cosd(alt);                        // topocentric parallax (about a degree)
  return { el: alt, az, r };
}

// local sidereal time (degrees) for the town: day after 2 Oct 2026, local minutes
export function lstDeg(day, min) {
  const d = 9772 + day + (min / 60 - TZ) / 24, Ms = rev(356.047 + 0.9856002585 * d), Ls = rev(Ms + 282.9404 + 4.70935e-5 * d);
  const UT = ((min / 60 - TZ) % 24 + 24) % 24; return rev(Ls + 180 + UT * 15 + LON);
}
export const SITE_LAT = LAT;

// the near side, painted once: highland grey, the dark seas, bright ray craters (selenographic lon, lat in degrees)
function moonMap(THREE) {
  const W = 256, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const cx = cv.getContext('2d'), img = cx.createImageData(W, H), px = img.data;
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
  const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v; };
  // seas: [lon, lat, radius lon, radius lat, darkness]
  const SEAS = [[-15, 33, 18, 13, 1], [17, 28, 10, 8, 0.95], [30, 9, 12, 9, 1], [59, 17, 7, 6, 1], [52, -4, 7, 9, 0.9],
    [-17, -20, 11, 8, 0.85], [-48, 15, 18, 26, 0.92], [-38, -25, 8, 7, 0.8], [40, -15, 6, 5, 0.8], [0, 52, 22, 5, 0.75],
    [-5, 10, 7, 5, 0.6], [27, -10, 5, 5, 0.7], [-60, -5, 10, 18, 0.7], [-30, 5, 8, 6, 0.6]];
  const CRAT = [[-11, -43, 4, 1.6], [-20, 10, 4, 1.2], [-38, 8, 3, 1.1], [-47, 24, 3, 1.3], [-9, 51, 3, 0.7], [62, 18, 2.5, 0.6], [55, -15, 3, 0.8]];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const lon = (i / W) * 360 - 180, lat = 90 - (j / H) * 180;
    let a = 0.62 + 0.12 * (vn(i * 0.12, j * 0.12) - 0.5) + 0.08 * (vn(i * 0.5, j * 0.5) - 0.5);
    for (const [lo, la, rl, rb, k] of SEAS) {
      const dx = (lon - lo) / rl, dy = (lat - la) / rb, d2 = dx * dx + dy * dy + 0.35 * (vn(i * 0.09 + lo, j * 0.09) - 0.5);
      if (d2 < 1.25) a -= 0.27 * k * Math.min(1, (1.25 - d2) * 2.5);
    }
    for (const [lo, la, rr, k] of CRAT) {                              // bright crater and its rays
      const dx = (lon - lo) * cosd(lat), dy = lat - la, dd = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
      if (dd < rr) a += 0.22 * k * (1 - dd / rr);
      const ray = Math.pow(Math.abs(Math.sin(ang * 7 + lo)), 18) * Math.max(0, 1 - dd / (rr * 9));
      a += 0.12 * k * ray;
    }
    a = Math.max(0.18, Math.min(0.98, a));
    const o = (j * W + i) * 4; px[o] = a * 255; px[o + 1] = a * 250; px[o + 2] = a * 240; px[o + 3] = 255;
  }
  cx.putImageData(img, 0, 0);
  for (let n = 0; n < 260; n++) {
    const x = rnd() * W, y = H * 0.08 + rnd() * H * 0.84, rr = 0.7 + rnd() * rnd() * 3.2;
    cx.fillStyle = 'rgba(40,38,36,0.18)'; cx.beginPath(); cx.arc(x, y, rr, 0, 6.283); cx.fill();
    cx.strokeStyle = 'rgba(255,252,244,0.22)'; cx.lineWidth = 0.7; cx.beginPath(); cx.arc(x - 0.3, y - 0.3, rr, 3.4, 5.6); cx.stroke();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  return t;
}

export function makeMoon(THREE, rig) {
  const DIST = 1900, SIZE = 1.8;                                     // apparent diameter in degrees (the real moon is 0.52: drawn larger, as the eye sees it)
  const R = DIST * Math.tan(SIZE / 2 * D2R);
  const U = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uDir: { value: new THREE.Vector3(0, 0, -1) }, uNorth: { value: new THREE.Vector3(0, 1, 0) },
    uMap: { value: moonMap(THREE) }, uK: { value: 1 }, uTint: { value: new THREE.Color(1, 1, 1) }, uEarth: { value: 0.015 } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, depthTest: true, fog: false, toneMapped: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vN; void main(){ vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uSun, uDir, uNorth, uTint; uniform sampler2D uMap; uniform float uK, uEarth; varying vec3 vN;
      void main(){
        vec3 n = normalize(vN), toEye = -uDir;
        vec3 nn = normalize(uNorth - dot(uNorth, toEye) * toEye), ee = cross(nn, toEye);       // the moon's own frame: centre, north, east
        float lon = atan(dot(n, ee), dot(n, toEye)), lat = asin(clamp(dot(n, nn), -1.0, 1.0));
        vec3 alb = texture2D(uMap, vec2(lon / 6.28318 + 0.5, lat / 3.14159 + 0.5)).rgb;
        float mu0 = dot(n, uSun), mu = max(dot(n, toEye), 0.05);
        float lit = mu0 > 0.0 ? 2.0 * mu0 / (mu0 + mu) : 0.0;                                  // lunar (Lommel-Seeliger): no dark limb
        float edge = smoothstep(-0.02, 0.05, mu0); lit *= edge;
        vec3 c = alb * (1.45 * lit + uEarth) * uTint;
        gl_FragColor = vec4(c * uK, 1.0);
      }` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 16), mat);
  mesh.renderOrder = -1; mesh.frustumCulled = false; rig.add(mesh);
  // halo: the moonlit air round it
  const hT = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const cx = cv.getContext('2d'), g = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.15, 'rgba(255,255,255,0.45)'); g.addColorStop(0.45, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = g; cx.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); })();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: hT, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, color: 0x9fb0d0 }));
  halo.renderOrder = -1; halo.frustumCulled = false; rig.add(halo);
  const dir = new THREE.Vector3(), north = new THREE.Vector3(0, Math.sin(LAT * D2R), -Math.cos(LAT * D2R));
  const M = { dir, el: -90, az: 0, phase: 0, light: 0, mesh, halo, U };
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // day: days after 2 Oct, min: local minutes; sunDir: the sun's direction; dayK: 0 night .. 1 day
  M.update = (day, min, sunDir, dayK) => {
    const p = moonPos(day, min); M.el = p.el; M.az = p.az;
    const el = p.el * D2R, az = p.az * D2R;
    dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    M.phase = (1 - dir.dot(sunDir)) / 2;                              // illuminated fraction
    mesh.position.copy(dir).multiplyScalar(DIST); halo.position.copy(dir).multiplyScalar(DIST - 5);
    U.uSun.value.copy(sunDir); U.uDir.value.copy(dir); U.uNorth.value.copy(north);
    // low down the moon is dimmer and reddened by the air; by day it is a pale ghost
    const up = sm(-1.2, 1.5, p.el), low = 1 - sm(2, 22, p.el);
    U.uTint.value.setRGB(1, 1 - 0.28 * low, 1 - 0.52 * low);
    U.uK.value = up * (1 - 0.72 * dayK) * (1 - 0.35 * low);
    U.uEarth.value = 0.05 * (1 - M.phase) * (1 - dayK);
    const hk = (1 - dayK) * up * Math.pow(M.phase, 1.5);
    halo.material.opacity = 0.55 * hk; halo.scale.setScalar(R * 11);
    // its light on the town: strongest near full and high up (opposition surge), none below the horizon
    M.light = Math.pow(M.phase, 2) * sm(-0.5, 12, p.el) * (1 - dayK);
    return M;
  };
  return M;
}
