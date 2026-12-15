// Cendrevoir: the night sky. The 6331 stars of the Yale Bright Star Catalogue to magnitude 6.2 (starsdata.mjs) in their
// real places, turning with the sidereal time about the pole star for the town's latitude: on an October night the Summer
// Triangle and Cygnus overhead in the evening, the Plough low in the north, Orion rising in the east after midnight.
// Each star's brightness from its magnitude, its colour from its temperature; they twinkle, more and redder near the
// horizon, and dim through the thicker air there (extinction). The Milky Way is a band drawn on a sphere in the same
// frame: brightness from galactic latitude and longitude (the bright Sagittarius and Cygnus clouds, the Great Rift of
// dust along its middle, patchy star clouds), seen only in a dark sky and washed out by the moon.
import { STAR_N, STARS_B64 } from './starsdata.mjs';
import { lstDeg, SITE_LAT } from './moon.mjs';

const D2R = Math.PI / 180;
export function makeStars(THREE, rig) {
  const raw = Uint8Array.from(atob(STARS_B64), c => c.charCodeAt(0)), I = new Int16Array(raw.buffer);
  const pos = new Float32Array(STAR_N * 3), mag = new Float32Array(STAR_N), col = new Float32Array(STAR_N * 3), seed = new Float32Array(STAR_N);
  const kc = (T) => {                                     // approximate blackbody colour of a star's temperature (K), normalised
    const t = T / 100; let r, g, b;
    r = t <= 66 ? 1 : Math.min(1, 1.2929 * Math.pow(t - 60, -0.1332));
    g = t <= 66 ? Math.min(1, Math.max(0, 0.3901 * Math.log(t) - 0.6318)) : Math.min(1, 1.1299 * Math.pow(t - 60, -0.0755));
    b = t >= 66 ? 1 : t <= 19 ? 0 : Math.min(1, Math.max(0, 0.5432 * Math.log(t - 10) - 1.1962));
    const m = Math.max(r, g, b); return [r / m, g / m, b / m];
  };
  for (let i = 0; i < STAR_N; i++) {
    const ra = (I[i * 4] + 18000) / 100 * D2R, de = I[i * 4 + 1] / 100 * D2R;
    pos.set([Math.cos(de) * Math.cos(ra), Math.cos(de) * Math.sin(ra), Math.sin(de)], i * 3);   // equatorial unit vector
    mag[i] = I[i * 4 + 2] / 100; const c = kc(I[i * 4 + 3] * 10); col.set([0.55 + 0.45 * c[0], 0.55 + 0.45 * c[1], 0.55 + 0.45 * c[2]], i * 3);   // the eye sees star colours washed out
    seed[i] = (i * 0.6180339) % 1;
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
  G.setAttribute('aCol', new THREE.BufferAttribute(col, 3)); G.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const U = { uOp: { value: 0 }, uT: { value: 0 }, uPx: { value: 1 }, uLim: { value: 6.2 } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aMag, aSeed; attribute vec3 aCol; uniform float uOp, uT, uPx, uLim; varying vec3 vC; varying float vA;
      void main(){
        vec3 w = normalize(mat3(modelMatrix) * position);                         // its direction in the town's sky
        float alt = w.y;
        float air = min(1.0 / max(alt, 0.035), 28.0);                             // airmass
        float m = aMag + 0.22 * (air - 1.0);                                       // extinction: 0.22 mag per airmass
        float tw = 1.0 + (0.18 + 0.55 * (1.0 - smoothstep(0.05, 0.6, alt))) * sin(uT * (9.0 + 13.0 * aSeed) + aSeed * 61.0) * sin(uT * (5.3 + 7.0 * aSeed) + aSeed * 17.0);
        float f = pow(10.0, -0.4 * (m - 1.0)) * tw;                               // flux relative to a first-magnitude star
        float vis = smoothstep(uLim + 0.6, uLim - 0.6, m) * smoothstep(0.0, 0.03, alt);
        vA = clamp(pow(f, 0.42) * 0.95, 0.0, 1.5) * vis * uOp;                    // the eye's response is closer to logarithmic
        vC = aCol * mix(vec3(1.0), vec3(1.0, 0.82, 0.68), 1.0 - smoothstep(0.04, 0.35, alt));   // reddened low down
        gl_PointSize = uPx * (m < 0.6 ? 3.0 : m < 1.8 ? 2.0 : 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position * 2000.0, 1.0);
        if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ vec2 q = gl_PointCoord - 0.5; float r = dot(q, q); float k = r < 0.12 ? 1.0 : 0.45; gl_FragColor = vec4(vC * vA * k, 1.0); }` });
  const stars = new THREE.Points(G, mat); stars.renderOrder = -1; stars.frustumCulled = false;
  // the Milky Way: a sphere in the same equatorial frame, the band worked out per pixel from galactic coordinates
  const MU = { uOp: { value: 0 } };
  const mw = new THREE.Mesh(new THREE.SphereGeometry(2050, 64, 32), new THREE.ShaderMaterial({ uniforms: MU, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vE; varying float vAlt; void main(){ vE = normalize(position); vAlt = normalize(mat3(modelMatrix) * position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uOp; varying vec3 vE; varying float vAlt;
      float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vn(p); p *= 2.07; a *= 0.5; } return s; }
      void main(){
        if (vAlt < 0.0) discard;
        // equatorial (J2000) -> galactic: rows are the galactic x (centre), y (l = 90), z (north pole) axes
        vec3 e = vE;
        vec3 g = vec3(dot(e, vec3(-0.0548756, -0.8734371, -0.4838350)), dot(e, vec3(0.4941094, -0.4448296, 0.7469823)), dot(e, vec3(-0.8676661, -0.1980764, 0.4559838)));
        float b = asin(clamp(g.z, -1.0, 1.0)), l = atan(g.y, g.x);
        float lc = cos(l);                                                        // 1 toward the centre (Sagittarius), -1 toward the anticentre
        float n1 = fbm(e * 7.0), n2 = fbm(e * 19.0), n3 = vn(e * 420.0);
        float bb = b + 0.045 * (fbm(e * 4.0) - 0.5);                              // its edges and middle wander
        float width = 0.1 + 0.07 * max(lc, 0.0) + 0.05 * smoothstep(0.3, 1.0, lc) * smoothstep(0.0, -0.2, bb);
        float narrow = exp(-bb * bb / (width * width)), wide = exp(-bb * bb / (6.0 * width * width));
        float bright = 0.4 + 0.6 * smoothstep(-0.6, 1.0, lc) + 0.4 * exp(-pow((l - 1.4) / 0.35, 2.0));   // bulge, and the Cygnus star cloud (l about 80 deg)
        float mottle = 0.25 + 1.1 * smoothstep(0.35, 0.8, n1) + 0.5 * (n2 - 0.5);  // star clouds and dark gaps
        float rift = 1.0 - 0.85 * exp(-pow((bb + 0.01) / 0.028, 2.0)) * smoothstep(-0.2, 0.3, lc) * smoothstep(0.4, 0.75, fbm(e * 5.0 + 3.0));   // the Great Rift of dust
        float k = (narrow * bright * max(mottle, 0.0) + 0.3 * wide) * rift;
        k += narrow * step(0.94, n3) * 1.4 * bright;                              // unresolved stars: grain
        k *= smoothstep(0.0, 0.35, vAlt) * (0.55 + 0.45 * vAlt);                 // lost in the thick air low down
        gl_FragColor = vec4(vec3(0.78, 0.8, 0.92) * k * 0.05 * uOp, 1.0);
      }` }));
  mw.renderOrder = -1.05; mw.frustumCulled = false;
  const G0 = new THREE.Group(); G0.add(mw, stars); rig.add(G0); G0.matrixAutoUpdate = false;
  // shooting stars: a sporadic meteor every minute or two of real time in a dark sky (fewer with the moon up): a short
  // bright streak, 0.3-1.1 s, 6-24 degrees long, high in the sky, fading in and out. One line of two points.
  const mtPos = new Float32Array(6), mtCol = new Float32Array(6), MG = new THREE.BufferGeometry();
  MG.setAttribute('position', new THREE.BufferAttribute(mtPos, 3).setUsage(THREE.DynamicDrawUsage)); MG.setAttribute('color', new THREE.BufferAttribute(mtCol, 3).setUsage(THREE.DynamicDrawUsage));
  const meteor = new THREE.LineSegments(MG, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending }));
  meteor.renderOrder = -0.98; meteor.frustumCulled = false; meteor.visible = false; rig.add(meteor);
  const MT = { wait: 30, t: 0, dur: 0, a: new THREE.Vector3(), b: new THREE.Vector3(), k: 0 };
  let ms = 9; const mr = () => (ms = (ms * 16807) % 2147483647) / 2147483647;
  const dirOf = (az, el, v) => v.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  const phi = SITE_LAT * D2R, sp = Math.sin(phi), cp = Math.cos(phi);
  const S = { stars, mw, group: G0, U, MU, material: mat, mwK: 0 };
  mat.opacity = 0;                                         // set by the day each frame, dimmed by the weather; read just before drawing
  stars.onBeforeRender = () => { U.uOp.value = mat.opacity; MU.uOp.value = mat.opacity * S.mwK; };
  // day: days after 2 Oct 2026, min: local minutes; lim: the faintest magnitude seen; mwK: how much of the Milky Way shows
  S.update = (dt, day, min, lim, mwK) => {
    const L = lstDeg(day, min) * D2R, cl = Math.cos(L), sl = Math.sin(L);
    G0.matrix.set(-sl, cl, 0, 0, cp * cl, cp * sl, sp, 0, sp * cl, sp * sl, -cp, 0, 0, 0, 0, 1); G0.matrixWorldNeedsUpdate = true;
    U.uT.value += dt; U.uLim.value = lim; S.mwK = mwK;
    const dark = Math.max(0, Math.min(1, (lim - 3.5) / 1.8)) * mat.opacity;          // a dark, clear sky (the weather dims mat.opacity)
    if (MT.dur > 0) {
      MT.t += dt; const f = MT.t / MT.dur, head = Math.min(1, f * 1.15), tail = Math.max(0, f * 1.15 - 0.35), br = Math.sin(Math.PI * Math.min(1, f)) * MT.k * dark;
      const A = MT.a, B = MT.b, h = new THREE.Vector3().lerpVectors(A, B, head).normalize().multiplyScalar(1950), tl = new THREE.Vector3().lerpVectors(A, B, tail).normalize().multiplyScalar(1950);
      mtPos.set([tl.x, tl.y, tl.z, h.x, h.y, h.z]); mtCol.set([0, 0, 0, br, br * 0.97, br * 0.9]);
      MG.attributes.position.needsUpdate = MG.attributes.color.needsUpdate = true; meteor.visible = true;
      if (f >= 1) { MT.dur = 0; meteor.visible = false; }
    } else if (dark > 0.3) {
      MT.wait -= dt * (S.meteorRate || 1);
      if (MT.wait <= 0) {
        MT.wait = 40 + mr() * 110; MT.t = 0; MT.dur = 0.3 + mr() * 0.8; MT.k = 0.5 + mr() * 0.8;
        const az = mr() * Math.PI * 2, el = (25 + mr() * 50) * D2R, len = (6 + mr() * 18) * D2R, hd = mr() * Math.PI * 2;
        dirOf(az, el, MT.a); const t1 = new THREE.Vector3(Math.cos(az), 0, Math.sin(az)), up = new THREE.Vector3().crossVectors(MT.a, t1).normalize();
        MT.b.copy(MT.a).addScaledVector(t1, Math.cos(hd) * Math.tan(len)).addScaledVector(up, -Math.abs(Math.sin(hd)) * Math.tan(len)).normalize();   // mostly falling
      }
    }
  };
  S.meteor = meteor; S.MT = MT;
  return S;
}
