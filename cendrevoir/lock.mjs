// Cendrevoir: the working lock (step 8e). Lock No 12 lifts the canal 1.5 m: the upper pool (west, -3.9) and the
// lower pool (east, -5.4). Two pairs of oak mitre gates, each leaf hung from a hollow quoin in the chamber wall, its
// iron-strapped planking, a paddle (sluice) gear on top and a long balance beam out over the quay to push it by. Closed,
// the leaves meet in a V pointing upstream (the head of water holds them shut); open, they lie flat in their recesses.
// The chamber's water rises and falls between the two levels when the paddles are drawn, with a roar, a race of foam
// below the gate and the water gushing out of the paddle holes.
// Work it on foot at the keeper's two control posts on the north side (E / trigger: each press does the next sensible
// step: close the far gates first, then fill or empty, then open), or row up to a gate: the keeper works it for your
// boat, letting you in, closing behind you, filling or emptying, and opening the way on.

import { addDetail } from './detail.mjs';
export function makeLock(THREE, scene, P, M, sfx = {}) {
  const LK = P.CANAL.lock, W = P.CANAL.water, HI = P.CANAL.yWater, LO = P.CANAL.yWaterLow, BED = P.CANAL.yBed;
  const vd = W * Math.tan(LK.mitre), leafLen = W / Math.cos(LK.mitre);
  const S = { level: HI, gate: { up: 0, low: 0 }, want: { up: 0, low: 0 }, flow: 0, paddle: { up: 0, low: 0 }, seq: [], busy: '', t: 0, came: 0 };
  // ------------------------------------------------ geometry: a gate leaf (hinge at the origin, the leaf along +x)
  const parts = [], cols = [];
  const pushBox = (x0, y0, z0, x1, y1, z1, c) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); parts.push(g); cols.push(c, g.getAttribute('position').count); };
  const oak = [0.3, 0.23, 0.16], dark = [0.18, 0.14, 0.1], iron = [0.12, 0.12, 0.13], white = [0.9, 0.9, 0.86], slime = [0.2, 0.24, 0.16];
  const H0 = BED + 0.05, H1 = -0.28, T = 0.34;
  function leafGeo() {
    parts.length = 0; cols.length = 0;
    pushBox(0, H0, -T / 2, leafLen, H1, T / 2, oak);                                     // the leaf: planking
    for (let y = H0 + 0.6; y < H1 - 0.2; y += 0.9) pushBox(0.1, y, -T / 2 - 0.02, leafLen - 0.1, y + 0.09, T / 2 + 0.02, iron);   // iron straps
    pushBox(0, H0, -T / 2 - 0.03, 0.32, H1, T / 2 + 0.03, dark);                          // heel post (in the hollow quoin)
    pushBox(leafLen - 0.22, H0, -T / 2 - 0.03, leafLen, H1, T / 2 + 0.03, dark);           // mitre post
    pushBox(0.05, H0, -T / 2 - 0.01, leafLen - 0.05, H0 + 1.0, T / 2 + 0.01, slime);      // weed and slime low down
    pushBox(0, H1, -T / 2 - 0.04, leafLen, H1 + 0.12, T / 2 + 0.04, dark);                // top rail
    // the paddle gear: a rack post with a cast-iron cap, the paddle's square hole low in the leaf
    pushBox(leafLen * 0.55, H1 + 0.12, -0.08, leafLen * 0.55 + 0.16, H1 + 1.15, 0.08, iron);
    pushBox(leafLen * 0.55 - 0.05, H1 + 1.15, -0.12, leafLen * 0.55 + 0.21, H1 + 1.25, 0.12, white.map(v => v * 0.25));
    pushBox(leafLen * 0.45, BED + 0.7, -T / 2 - 0.05, leafLen * 0.45 + 0.6, BED + 1.3, T / 2 + 0.05, [0.06, 0.06, 0.06]);
    // the balance beam: on the heel, out the other way over the quay, white-tipped
    pushBox(-3.0, H1 + 1.12, -0.13, 0.3, H1 + 1.38, 0.13, oak.map(v => v * 1.25));
    pushBox(-3.0, H1 + 1.12, -0.135, -2.6, H1 + 1.385, 0.135, white);
    return merge(parts, cols);
  }
  function merge(list, colr) {
    const pos = [], col = []; let ci = 0;
    for (const g0 of list) { const g = g0.toNonIndexed(), p = g.getAttribute('position'), c = colr[ci]; ci += 2; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); col.push(...c.map(v => v * (0.9 + 0.1 * Math.sin(ci * 2.3 + Math.floor(i / 6) * 1.7)))); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
  }
  const lg = leafGeo(), mat = addDetail(THREE, new THREE.MeshLambertMaterial({ vertexColors: true }), 0, 1.1, 0.75);   // weathered oak (CC0 scan)
  // a leaf's angle about its hinge (y up): closed = leaf points across and upstream (-x) at the mitre; open = along the wall, upstream
  const leaves = [];
  for (const [g, key] of [[LK.x0, 'up'], [LK.x1, 'low']]) for (const sd of [-1, 1]) {
    const m = new THREE.Mesh(lg, mat); m.castShadow = m.receiveShadow = true;
    const piv = new THREE.Group(); piv.position.set(g, 0, sd * W); piv.add(m); scene.add(piv);
    // direction of the leaf: closed toward (-vd, 0, -sd W) from the hinge; open (-1, 0, 0)
    const aClosed = Math.atan2(-(-sd * W), -vd), aOpen = Math.atan2(0, -1) * (sd > 0 ? 1 : -1);   // rotation.y so that +x maps to the direction
    leaves.push({ piv, key, sd, aClosed, aOpen });
  }
  // the chamber's water: the polygon between the two closed V's, moved up and down
  const sh = new THREE.Shape([[LK.x0, -W], [LK.x0 - vd, 0], [LK.x0, W], [LK.x1, W], [LK.x1 - vd, 0], [LK.x1, -W]].map(([x, z]) => new THREE.Vector2(x, -z)));
  const cw = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), M.water);
  { const g = cw.geometry, n = g.getAttribute('position').count, c = new Float32Array(n * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); const uv = g.getAttribute('uv'); for (let i = 0; i < n; i++) uv.setXY(i, g.getAttribute('position').getX(i) / 4, g.getAttribute('position').getZ(i) / 4); }
  cw.receiveShadow = true; scene.add(cw);
  // the wet walls the falling water leaves behind: a dark band in the chamber, from the water up to the top level
  const wetM = new THREE.MeshBasicMaterial({ color: 0x0c0f0c, transparent: true, opacity: 0.38, depthWrite: false });
  const wets = [-1, 1].map(sd => { const m = new THREE.Mesh(new THREE.PlaneGeometry(LK.x1 - LK.x0, 1).translate(0, 0.5, 0), wetM); m.rotation.y = sd > 0 ? Math.PI : 0; m.position.set((LK.x0 + LK.x1) / 2, 0, sd * (W - 0.01)); scene.add(m); return m; });
  // foam: a churning patch below the gate whose paddles are drawn, and two gushes out of the paddle holes
  const foamTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; const cx = cv.getContext('2d'), im = cx.createImageData(64, 64); let sd = 9; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    const blobs = Array.from({ length: 70 }, () => [r() * 64, r() * 64, 2 + r() * 7]);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { let v = 0; for (const [bx, by, br] of blobs) for (const ox of [-64, 0, 64]) for (const oy of [-64, 0, 64]) { const d = Math.hypot(x - bx - ox, y - by - oy) / br; if (d < 1) v += 1 - d; } im.data.set([236, 240, 238, Math.min(255, v * 140)], (y * 64 + x) * 4); }
    cx.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const fmG = new THREE.PlaneGeometry(1, 1, 8, 6).rotateX(-Math.PI / 2); { const p = fmG.attributes.position, c = new Float32Array(p.count * 4); for (let i = 0; i < p.count; i++) { const e = Math.max(0, Math.min(1, (0.5 - p.getX(i)) / 0.75)) * Math.min(1, (0.5 - Math.abs(p.getZ(i))) / 0.16); c.set([1, 1, 1, e * e * (3 - 2 * e)], i * 4); } fmG.setAttribute('color', new THREE.BufferAttribute(c, 4)); }   // it dies away downstream and toward the walls
  const foam = new THREE.Mesh(fmG, new THREE.MeshBasicMaterial({ vertexColors: true, map: foamTex, transparent: true, depthWrite: false, opacity: 0 }));
  foam.renderOrder = 4; scene.add(foam);
  const gushes = [-1, 1].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.2), new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, depthWrite: false, opacity: 0, side: THREE.DoubleSide })); m.renderOrder = 4; scene.add(m); return m; });
  // the keeper's control posts: cast-iron pillars with a windlass, a painted number plate
  const postG = merge([new THREE.CylinderGeometry(0.16, 0.2, 1.0, 8).translate(0, 0.5, 0), new THREE.CylinderGeometry(0.22, 0.22, 0.08, 8).translate(0, 1.02, 0), new THREE.BoxGeometry(0.5, 0.05, 0.05).translate(0, 0.86, 0.2), new THREE.BoxGeometry(0.05, 0.05, 0.3).translate(0.25, 0.86, 0.33), new THREE.BoxGeometry(0.24, 0.16, 0.02).translate(0, 0.6, 0.2)],
    [[0.16, 0.24, 0.18], 0, [0.16, 0.24, 0.18], 0, iron, 0, iron, 0, white, 0]);
  const postM = addDetail(THREE, new THREE.MeshLambertMaterial({ vertexColors: true }), 1, 2.4, 0.4);   // painted cast iron
  for (const [x, z] of LK.posts) { const m = new THREE.Mesh(postG, postM); m.position.set(x, 0, z); m.rotation.y = Math.PI; m.castShadow = true; scene.add(m); }

  // ------------------------------------------------ operating: a queue of steps, each one when the last has finished
  const steps = {
    open: k => { S.want[k] = 1; sfx.creak?.(k === 'up' ? LK.x0 : LK.x1, -W); },
    close: k => { S.want[k] = 0; sfx.creak?.(k === 'up' ? LK.x0 : LK.x1, -W); },
    fill: () => { S.paddle.up = 1; sfx.clank?.(LK.x0, -W); }, empty: () => { S.paddle.low = 1; sfx.clank?.(LK.x1, -W); },
  };
  const moving = () => Math.abs(S.gate.up - S.want.up) > 0.01 || Math.abs(S.gate.low - S.want.low) > 0.01 || S.paddle.up || S.paddle.low;
  function plan(target) {                                    // get the chamber to one side's level with that side's gates open
    if (moving() || S.seq.length) return false;
    const other = target === 'up' ? 'low' : 'up', lvl = target === 'up' ? HI : LO;
    if (S.want[target] === 1) return false;
    if (S.want[other] === 1) S.seq.push(['close', other]);
    if (Math.abs(S.level - lvl) > 0.02) S.seq.push([target === 'up' ? 'fill' : 'empty']);
    S.seq.push(['open', target]); return true;
  }
  // a press at a post: the next sensible step for that end
  function press(k) {
    if (moving() || S.seq.length) return 'Wait: the lock is working';
    const other = k === 'up' ? 'low' : 'up', lvl = k === 'up' ? HI : LO;
    if (S.want[k] === 1) { S.seq.push(['close', k]); return k === 'up' ? 'Closing the upper gates' : 'Closing the lower gates'; }
    if (S.want[other] === 1) return k === 'up' ? 'Close the lower gates first' : 'Close the upper gates first';
    if (Math.abs(S.level - lvl) > 0.02) { S.seq.push([k === 'up' ? 'fill' : 'empty']); return k === 'up' ? 'Drawing the upper paddles: the chamber fills' : 'Drawing the lower paddles: the chamber empties'; }
    S.seq.push(['open', k]); return k === 'up' ? 'Opening the upper gates' : 'Opening the lower gates';
  }
  function nearPost(pos) { for (const [x, z] of LK.posts) if (Math.hypot(pos.x - x, pos.z - z) < 1.8 && pos.y > -1 && pos.y < 2) return x < (LK.x0 + LK.x1) / 2 ? 'up' : 'low'; return null; }

  // where a boat may be and how high it floats: the pools and the chamber, with closed gates as walls
  function levelAt(x) { return x < LK.x0 - vd * 0.5 ? HI : x > LK.x1 ? LO : S.level; }
  function clampBoat(x, halfLen) {                          // returns x kept clear of closed gates (the boat's centre)
    const up = S.gate.up > 0.97, low = S.gate.low > 0.97;
    if (x < LK.x0) { if (!up) x = Math.min(x, LK.x0 - vd - halfLen - 0.1); }
    else if (x < LK.x1) { if (!up) x = Math.max(x, LK.x0 + halfLen + 0.15); if (!low) x = Math.min(x, LK.x1 - vd - halfLen - 0.1); }
    else { if (!low) x = Math.max(x, LK.x1 + halfLen + 0.15); x = Math.min(x, P.TOWN.wallIn - 2 - halfLen); }
    return x;
  }
  // the keeper works the lock for a boat: let it in from either pool, then take it through
  function keeper(boat, onMsg) {
    if (!boat) return;
    const x = boat.x, hl = boat.len / 2;
    // the way the boat is going: -1 down (came from the upper pool), 1 up (from the lower); set in each approach,
    // kept through the chamber, forgotten well clear of the lock (so it is never stuck or sent back)
    const inUp = x < LK.x0 - vd - hl - 0.05 && x > LK.x0 - vd - hl - 9, inLow = x > LK.x1 + hl && x < LK.x1 + hl + 8;
    if (x <= LK.x0 - vd - hl - 9 || x >= LK.x1 + hl + 8) { S.came = 0; return; }
    if (inUp) { S.came = -1; if (plan('up')) onMsg?.('The lock keeper waves you in'); return; }
    if (inLow) { S.came = 1; if (plan('low')) onMsg?.('The lock keeper waves you in'); return; }
    if (x > LK.x0 + hl + 0.1 && x < LK.x1 - vd - hl - 0.05 && !moving() && !S.seq.length) {
      if (S.came === -1 && x > LK.x0 + hl + 0.6 && plan('low')) onMsg?.('Down you go: the keeper empties the lock');
      else if (S.came === 1 && x < LK.x1 - vd - hl - 0.6 && plan('up')) onMsg?.('Up you go: the keeper fills the lock');
    }
  }
  const t0 = { v: 0 };
  function update(dt, pos) {
    t0.v += dt;
    if (!moving() && S.seq.length) { const [k, a] = S.seq.shift(); steps[k](a); }
    for (const k of ['up', 'low']) { const d = S.want[k] - S.gate[k]; S.gate[k] += Math.sign(d) * Math.min(Math.abs(d), dt / 9); }   // 9 s to swing
    // the paddles: the head drives the flow (Torricelli); about 50 s to fill or empty
    let flow = 0;
    if (S.paddle.up) { const h = Math.max(0, HI - S.level); flow = 0.05 * Math.sqrt(h) + 0.003; S.level = Math.min(HI, S.level + flow * dt); if (HI - S.level < 0.005) { S.level = HI; S.paddle.up = 0; sfx.clank?.(LK.x0, -W); } }
    if (S.paddle.low) { const h = Math.max(0, S.level - LO); flow = -(0.05 * Math.sqrt(h) + 0.003); S.level = Math.max(LO, S.level + flow * dt); if (S.level - LO < 0.005) { S.level = LO; S.paddle.low = 0; sfx.clank?.(LK.x1, -W); } }
    S.flow = flow;
    cw.position.y = S.level;
    for (const L of leaves) { const a = L.aClosed + (L.aOpen - L.aClosed) * smooth(S.gate[L.key]); L.piv.rotation.y = a; }
    for (const m of wets) { const h = HI - S.level; m.visible = h > 0.05; m.scale.y = Math.max(0.01, h); m.position.y = S.level; }
    // foam: below the upper gate in the chamber while filling, below the lower gate in the lower pool while emptying
    const f = Math.min(1, Math.abs(flow) * 30), fx = flow > 0 ? LK.x0 + 2.5 : LK.x1 + 2.8, fy = flow > 0 ? S.level + 0.03 : LO + 0.03;
    foam.material.opacity = f * 0.75; foam.position.set(fx, fy, 0); foam.scale.set(4 + f * 2, 1, 2 * W - 1); foamTex.offset.set(t0.v * 0.7, t0.v * 0.13);
    gushes.forEach((m, i) => { const sd = i ? 1 : -1, gx = flow > 0 ? LK.x0 + 0.4 : LK.x1 + 0.4, top = flow > 0 ? HI : S.level, bot = flow > 0 ? S.level : LO; m.material.opacity = f * 0.8; m.visible = f > 0.01;
      m.position.set(gx + 0.3, (top + bot) / 2 - 0.2, sd * W * 0.45); m.scale.set(1, Math.max(0.2, (top - bot) + 0.6), 1); m.rotation.y = Math.PI / 2; });
    sfx.roar?.(f, flow > 0 ? LK.x0 + 1 : LK.x1 + 1, 0);
  }
  const smooth = t => t * t * (3 - 2 * t);
  return { S, update, press, nearPost, levelAt, clampBoat, keeper, vd, gates: leaves.map(l => l.piv) };
}
