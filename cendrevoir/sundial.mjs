// Cendrevoir: the sundial over Saint-Val's south door. The plain stretch of the south aisle wall above the portal faces
// true south (world +z), as the old builders liked it, so the dial is a vertical south dial for latitude 48.08 N:
// a painted lime-plaster field in a carved sandstone frame, a polar style (iron rod parallel to the Earth's axis, out of
// the wall and down at 90 - latitude), hour lines from its foot at tan(theta) = tan(H) cos(phi), morning on the left,
// Roman numerals, half hours, a sun face round the foot, a red-ochre border and the motto band. It reads apparent solar
// time: about 13:20 by the clock (CEST) at its noon line in early October, as a real one would. The style's shadow on
// the plaster is worked out in the dial's shader from the game's real sun direction (ray to the sun vs. the two iron
// rods), so it is sharp and exact at any size; the frame and rods still cast and take the town's shadows as usual.
import { CHURCH as C, churchDims } from './plan.mjs';

export function makeSundial(THREE, scene, M, getDay, uvOf, TILE) {
  const D = churchDims(C), PHI = 48.08 * Math.PI / 180;
  const cx = C.x0 + D.T + D.bay * (C.southPortalBay + 0.5), zf = C.zc + D.Za, W = 1.7, H = 2.1, y0 = 7.35, yc = y0 + H / 2;
  const F = [cx, y0 + H * 0.86, zf + 0.012];                                  // the style's foot, near the top
  const S = [0, -Math.sin(PHI), Math.cos(PHI)], L = 0.62;                      // polar style: out (south) and down at 90 - phi
  const B = [F[0] + S[0] * L, F[1] + S[1] * L, F[2] + S[2] * L];
  const SA = [cx, F[1] - 0.46, zf + 0.012];                                    // the stay: from the wall below up to the style
  const SB = [F[0] + S[0] * L * 0.72, F[1] + S[1] * L * 0.72, F[2] + S[2] * L * 0.72];
  // ---------------------------------------------------------------- the painted face (canvas)
  const PX = 512, PY = Math.round(PX * H / W), cv = document.createElement('canvas'); cv.width = PX; cv.height = PY; const g = cv.getContext('2d');
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const m2p = (x, y) => [PX / 2 + x / W * PX, PY * (1 - (y - y0) / H)];      // dial metres (x across, y world) -> canvas
  g.fillStyle = '#e4d9c2'; g.fillRect(0, 0, PX, PY);                           // lime plaster, warm with age
  for (let k = 0; k < 2600; k++) { const a = rnd(); g.fillStyle = a < 0.5 ? `rgba(120,100,70,${0.03 + rnd() * 0.05})` : `rgba(255,250,235,${0.04 + rnd() * 0.06})`; const s = 1 + rnd() * 3; g.fillRect(rnd() * PX, rnd() * PY, s, s); }
  const fp = m2p(0, F[1]);
  const border = 26, inner = [border + 14, border + 14, PX - border - 14, PY - 92];   // the hour field; the motto band under it
  g.fillStyle = '#9a4a2c'; g.fillRect(0, 0, PX, border); g.fillRect(0, PY - border, PX, border); g.fillRect(0, 0, border, PY); g.fillRect(PX - border, 0, border, PY);
  g.strokeStyle = '#2e2a24'; g.lineWidth = 2; g.strokeRect(border + 4, border + 4, PX - 2 * border - 8, PY - 2 * border - 8);
  for (const [x, y] of [[border + 4, border + 4], [PX - border - 4, border + 4], [border + 4, PY - border - 4], [PX - border - 4, PY - border - 4]]) {   // little painted leaves at the corners
    g.fillStyle = '#4f6a3a'; for (let k = 0; k < 3; k++) { g.beginPath(); g.ellipse(x + (x < PX / 2 ? 1 : -1) * (12 + k * 9), y + (y < PY / 2 ? 1 : -1) * (8 + k * 3), 7, 3.2, (x < PX / 2) === (y < PY / 2) ? 0.6 : -0.6, 0, 7); g.fill(); }
  }
  // hour lines: angle from the downward vertical, tan(theta) = tan(H) cos(phi); clipped to the hour field
  const clipLine = (th) => { const dx = Math.sin(th), dy = Math.cos(th); let t = 1e9; if (dx > 1e-6) t = Math.min(t, (inner[2] - fp[0]) / dx); if (dx < -1e-6) t = Math.min(t, (inner[0] - fp[0]) / dx); t = Math.min(t, (inner[3] - fp[1]) / dy); return [fp[0] + dx * t, fp[1] + dy * t]; };
  const ROM = ['VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'I', 'II', 'III', 'IIII', 'V', 'VI'];
  g.font = 'bold 26px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let h = 6; h <= 18; h += 0.5) {
    const Ha = (h - 12) * 15 * Math.PI / 180, th = Math.atan(Math.tan(Ha) * Math.cos(PHI)) * (Math.abs(h - 12) > 6 ? -1 : 1);
    if (Math.abs(h - 12) > 5.6) continue;
    const e = clipLine(th), whole = Number.isInteger(h), r0 = whole ? 34 : 70;
    g.strokeStyle = whole ? '#2a2520' : '#5a4f44'; g.lineWidth = whole ? 3 : 1.5;
    g.beginPath(); g.moveTo(fp[0] + Math.sin(th) * r0, fp[1] + Math.cos(th) * r0); g.lineTo(e[0], e[1]); g.stroke();
    if (whole) {                                                              // the numeral just inside the field's edge, on its line
      const back = 24, nx = e[0] - Math.sin(th) * back, ny = e[1] - Math.cos(th) * back;
      g.fillStyle = h === 12 ? '#8a2a1a' : '#26211c'; g.fillText(ROM[h - 6], nx, ny);
    }
  }
  // the sun face round the style's foot, gilt and worn
  g.save(); g.translate(fp[0], fp[1]);
  for (let k = 0; k < 16; k++) { g.rotate(Math.PI / 8); g.fillStyle = k % 2 ? '#c99a3a' : '#a8782a'; g.beginPath(); g.moveTo(-5, 20); g.lineTo(0, k % 2 ? 34 : 40); g.lineTo(5, 20); g.fill(); }
  g.fillStyle = '#d8ac4a'; g.beginPath(); g.arc(0, 0, 21, 0, 7); g.fill(); g.strokeStyle = '#7a5420'; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#6e4a1c'; g.beginPath(); g.arc(-7, -4, 2.4, 0, 7); g.arc(7, -4, 2.4, 0, 7); g.fill(); g.beginPath(); g.arc(0, 4, 7, 0.2, Math.PI - 0.2); g.lineWidth = 2; g.strokeStyle = '#6e4a1c'; g.stroke();
  g.restore();
  // the motto band and the year
  g.fillStyle = '#ece3cf'; g.fillRect(border + 10, PY - 86, PX - 2 * border - 20, 54);
  g.strokeStyle = '#2e2a24'; g.lineWidth = 1.5; g.strokeRect(border + 10, PY - 86, PX - 2 * border - 20, 54);
  g.fillStyle = '#2a2520'; g.font = 'bold 21px Georgia, "Times New Roman", serif'; g.fillText("L'HEURE PASSE · L'AMITIÉ RESTE", PX / 2, PY - 66);
  g.font = 'italic 17px Georgia, serif'; g.fillStyle = '#8a2a1a'; g.fillText('Anno 1782', PX / 2, PY - 44);
  // two centuries of weather: rain runs from the top, faded paint, flaked plaster showing the stone, rust from the style
  for (let k = 0; k < 40; k++) { const x = rnd() * PX, w = 2 + rnd() * 8; const gr = g.createLinearGradient(0, 0, 0, PY); gr.addColorStop(0, `rgba(90,80,62,${0.08 + rnd() * 0.12})`); gr.addColorStop(1, 'rgba(90,80,62,0)'); g.fillStyle = gr; g.fillRect(x, 0, w, PY * (0.3 + rnd() * 0.6)); }
  { const gr = g.createLinearGradient(fp[0], fp[1], fp[0], fp[1] + 200); gr.addColorStop(0, 'rgba(120,60,25,0.35)'); gr.addColorStop(1, 'rgba(120,60,25,0)'); g.fillStyle = gr; g.fillRect(fp[0] - 5, fp[1], 10, 200); }
  for (let k = 0; k < 26; k++) {
    const x = rnd() * PX, y = rnd() < 0.6 ? PY * (0.75 + rnd() * 0.25) : rnd() * PY, r = 4 + rnd() * 16;
    g.fillStyle = '#b49a74'; g.beginPath(); for (let j = 0; j < 9; j++) { const a = j / 9 * 6.283, rr = r * (0.6 + rnd() * 0.5); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.8); } g.fill();
    g.strokeStyle = 'rgba(60,45,30,0.35)'; g.lineWidth = 1; g.stroke();
  }
  g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(220,210,190,0.12)'; g.fillRect(0, 0, PX, PY); g.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  // ---------------------------------------------------------------- the plaster face, with the style's shadow worked out per pixel
  const U = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uA: { value: new THREE.Vector3(...F) }, uB: { value: new THREE.Vector3(...B) }, uC: { value: new THREE.Vector3(...SA) }, uE: { value: new THREE.Vector3(...SB) } };
  const faceMat = new THREE.MeshLambertMaterial({ map: tex });
  faceMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDw;').replace('#include <project_vertex>', '#include <project_vertex>\nvDw = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vDw; uniform vec3 uSun, uA, uB, uC, uE;
      float rodDist(vec3 p, vec3 s, vec3 a, vec3 b) {                 // ray p + t s (t > 0) to segment a..b
        vec3 d = b - a, w = p - a; float A = dot(s, s), Bv = dot(s, d), Cv = dot(d, d), Dv = dot(s, w), E = dot(d, w), den = A * Cv - Bv * Bv;
        float t = den > 1e-8 ? (Bv * E - Cv * Dv) / den : 0.0, u = den > 1e-8 ? (A * E - Bv * Dv) / den : 0.0;
        u = clamp(u, 0.0, 1.0); t = max(0.0, (dot(s, a + d * u - p)) / A);
        return length(p + s * t - (a + d * u));
      }`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { float r1 = rodDist(vDw, uSun, uA, uB), r2 = rodDist(vDw, uSun, uC, uE);
        float sh = max(smoothstep(0.016, 0.006, r1), smoothstep(0.011, 0.004, r2) * 0.9);
        reflectedLight.directDiffuse *= 1.0 - 0.82 * sh; }`);
  };
  faceMat.customProgramCacheKey = () => 'sundial1';
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), faceMat); face.position.set(cx, yc, zf + 0.012); face.receiveShadow = true; scene.add(face);
  // ---------------------------------------------------------------- the carved frame (sandstone, the church's own material) and the iron
  const G = { stone: { p: [], n: [], c: [], u: [] }, iron: { p: [], n: [], c: [], u: [] } };
  const quad = (gg, a, b, c, d, n, col, tile) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const flip = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0;
    for (const v of flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) { gg.p.push(...v); gg.n.push(...n); gg.c.push(...col); if (tile) { const [s, t] = uvOf(v, ...n); gg.u.push(s / tile, t / tile); } else gg.u.push(0, 0); }
  };
  const box = (gg, x0, x1, y0b, y1b, z0, z1, col, tile = 0) => {
    quad(gg, [x0, y0b, z1], [x1, y0b, z1], [x1, y1b, z1], [x0, y1b, z1], [0, 0, 1], col, tile);
    quad(gg, [x0, y1b, z0], [x1, y1b, z0], [x1, y1b, z1], [x0, y1b, z1], [0, 1, 0], col, tile);
    quad(gg, [x0, y0b, z0], [x1, y0b, z0], [x1, y0b, z1], [x0, y0b, z1], [0, -1, 0], col.map(v => v * 0.7), tile);
    quad(gg, [x0, y0b, z0], [x0, y1b, z0], [x0, y1b, z1], [x0, y0b, z1], [-1, 0, 0], col, tile);
    quad(gg, [x1, y0b, z0], [x1, y1b, z0], [x1, y1b, z1], [x1, y0b, z1], [1, 0, 0], col, tile);
  };
  const ST = [1.04, 1.0, 0.95], tS = TILE.sandstone || 4, fw = 0.13, z0 = zf, z1 = zf + 0.07;
  box(G.stone, cx - W / 2 - fw, cx + W / 2 + fw, y0 + H, y0 + H + fw, z0, z1, ST, tS);                  // head
  box(G.stone, cx - W / 2 - fw - 0.05, cx + W / 2 + fw + 0.05, y0 + H + fw, y0 + H + fw + 0.07, z0, z1 + 0.05, ST, tS);   // a little cornice over it
  box(G.stone, cx - W / 2 - fw, cx - W / 2, y0, y0 + H, z0, z1, ST, tS);
  box(G.stone, cx + W / 2, cx + W / 2 + fw, y0, y0 + H, z0, z1, ST, tS);
  box(G.stone, cx - W / 2 - fw - 0.04, cx + W / 2 + fw + 0.04, y0 - 0.11, y0, z0, z1 + 0.04, ST.map(v => v * 0.92), tS);   // sill
  for (const s of [-1, 1]) box(G.stone, cx + s * (W / 2 + fw / 2) - 0.07, cx + s * (W / 2 + fw / 2) + 0.07, y0 - 0.26, y0 - 0.11, z0, z1, ST.map(v => v * 0.9), tS);   // corbels under the sill
  // the iron: the style, a stay, a fixing plate round the foot (round rods, 8 sides)
  const IR = [0.16, 0.1, 0.075];
  const rod = (a, b, r) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), u = d.map(v => v / l);
    const t = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], p = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]], pl = Math.hypot(...p);
    const e1 = p.map(v => v / pl), e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
    for (let k = 0; k < 8; k++) {
      const a0 = k / 8 * 6.2832, a1 = (k + 1) / 8 * 6.2832, n0 = e1.map((v, i) => v * Math.cos(a0) + e2[i] * Math.sin(a0)), n1 = e1.map((v, i) => v * Math.cos(a1) + e2[i] * Math.sin(a1));
      const nm = n0.map((v, i) => (v + n1[i]) / 2);
      quad(G.iron, a.map((v, i) => v + n0[i] * r), b.map((v, i) => v + n0[i] * r), b.map((v, i) => v + n1[i] * r), a.map((v, i) => v + n1[i] * r), nm, IR, 0);
    }
  };
  rod([F[0], F[1], zf + 0.005], B, 0.011);
  rod([SA[0], SA[1], zf + 0.005], SB, 0.007);
  box(G.iron, cx - 0.05, cx + 0.05, F[1] - 0.05, F[1] + 0.05, zf + 0.012, zf + 0.02, IR);
  box(G.iron, cx - 0.03, cx + 0.03, SA[1] - 0.03, SA[1] + 0.03, zf + 0.012, zf + 0.018, IR);
  const mats = { stone: M.sandstone, iron: new THREE.MeshLambertMaterial({ vertexColors: true }) };
  for (const k in G) {
    const gg = G[k], geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(gg.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(gg.n, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(gg.c, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(gg.u, 2));
    const m = new THREE.Mesh(geo, mats[k]); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  }
  function update() { U.uSun.value.copy(getDay().D.sunDir); }
  return { face, update, U, foot: F, tip: B, canvas: cv };
}
