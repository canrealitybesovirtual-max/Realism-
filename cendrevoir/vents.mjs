// Cendrevoir: cellar vents (soupiraux). Old Alsace and French town houses air their cellars through low openings in
// the plinth, one under most ground-floor windows: a dressed stone surround (lintel, jambs, a sill that stands out a
// little further), the dark opening behind, and in it either square iron bars set diagonally (the old way), a cast-iron
// louvred grille, or a weathered plank board nailed over it. kit.mjs records each one (T.vents: the plinth face point,
// its run and normal, width, bottom and top, the plinth's colour, the kind); here they are drawn, merged per material,
// outside the town mesh's triangle budget. The surround uses the town's own stone material, so it weathers with it.
export function makeVents(THREE, scene, T, M, uvOf, TILE, groundAt = null) {
  const V = T.vents ?? [], hash = (a, b) => { const h = Math.sin(a * 91.37 + b * 271.9) * 43758.5453; return h - Math.floor(h); };
  const G = { stone: mk(), iron: mk(), dark: mk(), wood: mk() };
  function mk() { return { p: [], n: [], c: [], u: [] }; }
  // one quad (a b c d anticlockwise seen from `nrm`) in world space
  function quad(g, a, b, c, d, nrm, col, tile = 0, cols = null) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const flip = (uy * vz - uz * vy) * nrm[0] + (uz * vx - ux * vz) * nrm[1] + (ux * vy - uy * vx) * nrm[2] < 0;   // wind to face nrm
    const vs = flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d], ci = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    vs.forEach((v, j) => {
      const cc = cols ? cols[ci[j]] : col;
      g.p.push(v[0], v[1], v[2]); g.n.push(nrm[0], nrm[1], nrm[2]); g.c.push(cc[0], cc[1], cc[2]);
      if (tile) { const [s, t] = uvOf(v, nrm[0], nrm[1], nrm[2]); g.u.push(s / tile, t / tile); } else g.u.push(0, 0);
    });
  }
  let n = 0;
  const fits = v => !groundAt || [-v.w / 2 - 0.1, 0, v.w / 2 + 0.1].every(s => {
    const dy = v.y0 - 0.06 - groundAt(v.o[0] + v.r[0] * s + v.n[0] * 0.2, v.o[2] + v.r[2] * s + v.n[2] * 0.2); return dy > -0.03 && dy < 0.2; });
  const list = V.filter(fits);
  list.forEach((v, i) => {
    const [ox, , oz] = v.o, r = v.r, nn = v.n;
    const W = (s, y, d) => [ox + r[0] * s + nn[0] * d, y, oz + r[2] * s + nn[2] * d];
    const L = [-r[0], 0, -r[2]], R = r, UP = [0, 1, 0], DN = [0, -1, 0], OUT = nn;
    const box = (g, s0, s1, y0, y1, d0, d1, col, faces, tile = 0) => {
      if (faces.includes('o')) quad(g, W(s0, y0, d1), W(s1, y0, d1), W(s1, y1, d1), W(s0, y1, d1), OUT, col, tile);
      if (faces.includes('l')) quad(g, W(s0, y0, d0), W(s0, y0, d1), W(s0, y1, d1), W(s0, y1, d0), L, col, tile);
      if (faces.includes('r')) quad(g, W(s1, y0, d1), W(s1, y0, d0), W(s1, y1, d0), W(s1, y1, d1), R, col, tile);
      if (faces.includes('t')) quad(g, W(s0, y1, d1), W(s1, y1, d1), W(s1, y1, d0), W(s0, y1, d0), UP, col, tile);
      if (faces.includes('b')) quad(g, W(s0, y0, d0), W(s1, y0, d0), W(s1, y0, d1), W(s0, y0, d1), DN, col, tile);
    };
    const w2 = v.w / 2, y0 = v.y0, y1 = v.y1, fw = 0.075, rv = 0.055, tS = TILE.stone || 4;
    const sc = v.col, st = [sc[0] * 0.96, sc[1] * 0.95, sc[2] * 0.93], dk = [sc[0] * 0.72, sc[1] * 0.7, sc[2] * 0.68];
    // the dressed surround: lintel, jambs, and a sill standing a little further out with a weathered dark top edge
    box(G.stone, -w2 - fw, w2 + fw, y1, y1 + 0.085, 0, rv, st, 'olrtb', tS);
    box(G.stone, -w2 - fw, -w2, y0, y1, 0, rv, st, 'olr', tS);
    box(G.stone, w2, w2 + fw, y0, y1, 0, rv, st, 'olr', tS);
    box(G.stone, -w2 - fw - 0.02, w2 + fw + 0.02, y0 - 0.06, y0, 0, rv + 0.03, dk, 'olrt', tS);
    // the opening: near-black, a little lighter at the bottom where daylight reaches the splay
    const dkc = [0.018, 0.016, 0.014], dkl = [0.05, 0.045, 0.04];
    quad(G.dark, W(-w2, y0, 0.002), W(w2, y0, 0.002), W(w2, y1, 0.002), W(-w2, y1, 0.002), OUT, null, 0, [dkl, dkl, dkc, dkc]);
    const rust = k => { const h = hash(i, k); return [0.055 + 0.045 * h, 0.042 + 0.022 * h, 0.036 + 0.008 * h]; };   // black cast iron, rusting
    if (v.kind === 0) {                                     // square bars set diagonally, through a flat iron rail
      const nb = Math.max(3, Math.round(v.w / 0.12)), a = 0.0085;
      for (let k = 0; k < nb; k++) {
        const s = -w2 + (k + 0.5) * v.w / nb, d = rv * 0.55, c = rust(k);
        const D = (ds, dd, y) => W(s + ds, y, d + dd);
        const pts = [[a, 0], [0, a], [-a, 0], [0, -a]];
        for (let j = 0; j < 4; j++) {
          const [s1, d1] = pts[j], [s2, d2] = pts[(j + 1) % 4], ms = (s1 + s2) / 2, md = (d1 + d2) / 2, l = Math.hypot(ms, md);
          const nrm = [r[0] * ms / l + nn[0] * md / l, 0, r[2] * ms / l + nn[2] * md / l];
          quad(G.iron, D(s1, d1, y0), D(s2, d2, y0), D(s2, d2, y1), D(s1, d1, y1), nrm, j === 1 || j === 0 ? c : c.map(x => x * 0.7));
        }
      }
      const ym = (y0 + y1) / 2;
      box(G.iron, -w2, w2, ym - 0.02, ym + 0.02, rv * 0.55 - 0.012, rv * 0.55 + 0.012, rust(99), 'otb');
    } else if (v.kind === 1) {                              // a cast-iron grille plate with louvre slots
      const c = rust(7), frame = 0.025, ns = Math.max(3, Math.round((y1 - y0) / 0.055)), h = (y1 - y0 - 2 * frame) / ns;
      box(G.iron, -w2, w2, y1 - frame, y1, 0.004, 0.02, c, 'ob');
      box(G.iron, -w2, w2, y0, y0 + frame, 0.004, 0.02, c, 'ot');
      box(G.iron, -w2, -w2 + frame, y0, y1, 0.004, 0.02, c, 'or');
      box(G.iron, w2 - frame, w2, y0, y1, 0.004, 0.02, c, 'ol');
      for (let k = 0; k < ns; k++) {                       // each louvre: a slat tilted down and out
        const yb = y0 + frame + k * h, yt = yb + h * 0.62;
        quad(G.iron, W(-w2 + frame, yb, 0.026), W(w2 - frame, yb, 0.026), W(w2 - frame, yt, 0.006), W(-w2 + frame, yt, 0.006), [nn[0] * 0.7, 0.71, nn[2] * 0.7], c.map(x => x * 1.15));
        quad(G.iron, W(-w2 + frame, yb, 0.026), W(-w2 + frame, yb, 0.006), W(w2 - frame, yb, 0.006), W(w2 - frame, yb, 0.026), DN, c.map(x => x * 0.55));
      }
    } else {                                                // a board nailed over it: three planks gone silver-grey, damp and dark at the foot
      const np = 3, ph = (y1 - y0 + 0.03) / np, d1 = rv + 0.022;
      for (let k = 0; k < np; k++) {
        const h = hash(i, k + 20), base = [0.2 + 0.05 * h, 0.185 + 0.04 * h, 0.16 + 0.03 * h], yb = y0 - 0.01 + k * ph + 0.004, yt = yb + ph - 0.01;
        const lo = base.map(x => x * (0.62 + 0.12 * k)), hi = base.map(x => x * (0.95 + 0.1 * k));
        box(G.wood, -w2 - 0.03, w2 + 0.03, yb, yt, rv, d1, base.map(x => x * 0.8), 'ltb');
        quad(G.wood, W(-w2 - 0.03, yb, d1), W(w2 + 0.03, yb, d1), W(w2 + 0.03, yt, d1), W(-w2 - 0.03, yt, d1), OUT, null, 0, [lo, lo, hi, hi]);
        for (let j = 0; j < 4; j++) {                       // grain: long dark checks along the plank
          const gy = yb + (yt - yb) * (0.18 + 0.64 * hash(i * 7 + k, j)), s0 = -w2 + v.w * 0.7 * hash(k, j + i), s1 = Math.min(w2, s0 + v.w * (0.25 + 0.5 * hash(j, i + k)));
          box(G.wood, s0, s1, gy - 0.0022, gy + 0.0022, d1, d1 + 0.0015, base.map(x => x * 0.68), 'o');
        }
        for (const s of [-w2 + 0.01, w2 - 0.01]) box(G.iron, s - 0.006, s + 0.006, (yb + yt) / 2 - 0.006, (yb + yt) / 2 + 0.006, d1, d1 + 0.004, [0.09, 0.055, 0.04], 'o');
      }
    }
    n++;
  });
  const mats = {
    stone: M.stone,
    iron: new THREE.MeshLambertMaterial({ vertexColors: true }),
    dark: new THREE.MeshBasicMaterial({ vertexColors: true }),
    wood: new THREE.MeshLambertMaterial({ vertexColors: true }),
  };
  const meshes = [];
  for (const k in G) {
    const g = G[k]; if (!g.p.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2));
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mats[k]); m.receiveShadow = true; m.castShadow = k !== 'dark'; scene.add(m); meshes.push(m);
  }
  return { n, meshes, list };
}
