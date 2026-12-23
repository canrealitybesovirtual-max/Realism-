// Cendrevoir: moss and grass in the cracks where no foot or broom goes (step 21). Moss lives on damp shaded stone:
// along the foot of the quay walls on the wharves (the wettest strip in town, in clumps and runs that follow the joint),
// in the joints of the wharf's edge stones by the water, in the back corners of the wharf stairs' treads (against the
// wall and the riser above), and at the two ends of the house and shop door steps, more on steps facing north. Each
// cushion is a cluster of two or three low lumpy domes (vertex-coloured: bright tips, dark undersides), each tuft of
// grass three crossed blade cards. Everything sits on the drawn stone. Instanced: one draw for moss, one for grass.
export function makeMoss(THREE, scene, P, T) {
  const C = P.CANAL, hs = (a, b) => { const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return h - Math.floor(h); };
  const vn = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hs(i, 7.1) * (1 - u) + hs(i + 1, 7.1) * u; };
  // ---- a moss cushion: two or three overlapping low domes, lumpy, unit size (radius ~1, height ~0.45)
  const cushion = (() => { const parts = [], col = [];
    for (const [cx, cz, r, h] of [[0, 0, 1, 0.45], [0.62, 0.25, 0.62, 0.32], [-0.5, -0.35, 0.55, 0.28]]) {
      const g = new THREE.SphereGeometry(r, 7, 2, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (hs(x * 9 + cx, z * 9 + cz) - 0.5) * 0.5;
        p.setXYZ(i, x * k + cx, y / r * h * (0.85 + hs(z * 7, x * 5) * 0.3), z * k + cz); }
      g.computeVertexNormals(); const ng = g.toNonIndexed(); const q = ng.attributes.position;
      for (let i = 0; i < q.count; i++) { const t = Math.min(1, q.getY(i) / h), v = 0.38 + 0.5 * t * t + (hs(i, cx) - 0.5) * 0.3, y2 = hs(i * 3, cx) < 0.12 ? 1.25 : 1; col.push(v * y2, v * y2, v * 0.85); }
      parts.push(ng);
    }
    const pos = [], nor = [], uvs = []; for (const g of parts) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); const P2 = g.attributes.position; for (let i = 0; i < P2.count; i++) uvs.push(P2.getX(i) * 0.5, P2.getZ(i) * 0.5 + P2.getY(i) * 0.6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g; })();
  // ---- a grass tuft: six fine blades, some dry, on a 16 x 32 canvas; three crossed cards 1 x 1 (scaled per tuft)
  const cv = document.createElement('canvas'); cv.width = 16; cv.height = 32; const x2 = cv.getContext('2d');
  let s = 11; const rn = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 9; k++) { const x = 5 + rn() * 6, h = 12 + rn() * 19, l = (rn() - 0.5) * 9; x2.strokeStyle = rn() < 0.25 ? '#8f8a58' : `rgb(${70 + rn() * 40 | 0},${96 + rn() * 40 | 0},${38 + rn() * 20 | 0})`;
    x2.lineWidth = 1; x2.beginPath(); x2.moveTo(x, 32); x2.quadraticCurveTo(x + l * 0.2, 32 - h * 0.6, x + l, 32 - h); x2.stroke(); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
  const tuft = (() => { const gs = [0, 1, 2].map(j => { const q = new THREE.PlaneGeometry(0.5, 1).translate(0, 0.5, 0).rotateY(j * Math.PI / 3 + 0.4); const n = q.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); return q; });
    const pos = [], nor = [], uv = [], idx = []; gs.forEach(q => { const b = pos.length / 3; pos.push(...q.attributes.position.array); nor.push(...q.attributes.normal.array); uv.push(...q.attributes.uv.array); idx.push(...Array.from(q.index.array, i => i + b)); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g; })();

  const moss = [], grass = [];
  const add = (x, y, z, r, along = 0, stretch = 1) => moss.push({ x, y, z, r, along, stretch, rot: hs(x * 3, z * 5) * 6.28, t: hs(z, x) });
  const sprig = (x, y, z, h) => grass.push({ x, y, z, h, rot: hs(x * 5, z * 3) * 6.28 });
  const avoid = (sd, x) => P.STAIRS.some(t => t.side === sd && x > t.xs - P.STAIR.w - 0.2 && x < t.xs + P.stairRun() + 0.2)
    || P.DOORS.some(d => d.level === 'wharf' && Math.sign(d.p[1]) === sd && Math.abs(d.p[0] - x) < 1.3)
    || P.FEATURES.some(f => f.kind === 'lavoir' && f.side === sd && Math.abs(x - f.x) < f.w / 2 + 0.3);
  const yW = C.yWharf;
  // the wall foot on both wharves: runs of moss where a noise field says the stone stays wet, a few tufts of grass
  for (const sd of [-1, 1]) for (let x = C.wharfX[0] + 1; x < C.wharfX[1] - 1; x += 0.32) {
    if (avoid(sd, x)) continue;
    const wet = vn(x * 0.35 + sd * 40) * 0.7 + vn(x * 1.3 + sd * 9) * 0.3;
    if (wet < 0.42 || hs(x * 7.3, sd) < 0.18) continue;                    // clumps with gaps between, not a strip
    const r = 0.04 + (wet - 0.42) * 0.2 + hs(x, sd) * 0.025;
    add(x + (hs(x, 2) - 0.5) * 0.12, yW, sd * (C.wharf - r * 0.55 - 0.005), r, 0, 1.2 + hs(x, 3) * 0.8);
    if (hs(x, 11) < 0.35) add(x + (hs(x, 12) - 0.5) * 0.2, yW, sd * (C.wharf - 0.06 - hs(x, 13) * 0.14), 0.012 + hs(x, 14) * 0.014, 0, 1);   // stray bits out in the joint
    if (hs(x, sd * 5) < 0.12) sprig(x, yW, sd * (C.wharf - 0.04), 0.06 + hs(x, 6) * 0.08);
  }
  // the joints between the wharf's edge stones by the water (now behind them, where the granite coping meets the setts: canalkit.mjs), a cushion in one in four, now and then grass
  for (const sd of [-1, 1]) for (let x = C.wharfX[0] + 1.2; x < C.wharfX[1] - 1; x += 1.2) {
    if (P.STAIRS.some(t => t.side === sd && x > t.xs - 1.5 && x < t.xs + 6.2)) continue;
    const h = hs(x * 1.7, sd);
    if (h < 0.25) add(x, yW, sd * (C.water + 0.425 + hs(x, 9) * 0.12), 0.025 + hs(x, 4) * 0.025, Math.PI / 2, 1.6);
    else if (h < 0.33) sprig(x, yW, sd * (C.water + 0.425), 0.05 + hs(x, 8) * 0.06);
  }
  // the wharf stairs: the back corner of each tread against the quay wall, and some along the riser above
  const rise = -C.yWharf / P.STAIR.risers;
  for (const t of P.STAIRS) for (let k = 1; k < P.STAIR.risers; k++) {
    const x0 = t.xs + (k - 1) * P.STAIR.tread, y = -k * rise, h = hs(k * 3.1, t.xs);
    if (h < 0.55) add(x0 + 0.05, y, t.side * (C.wharf - 0.05), 0.04 + hs(k, t.xs) * 0.025, 0, 1.3);
    if (h < 0.22) add(x0 + 0.035, y, t.side * (C.wharf - 0.25 - hs(t.xs, k) * 0.6), 0.022 + hs(t.xs, k * 2) * 0.012, Math.PI / 2, 2.2);
    if (h > 0.9) sprig(x0 + 0.04, y, t.side * (C.wharf - 0.06), 0.05);
  }
  // door steps: the two ends, where nobody treads, against the plinth; more on steps facing north (no sun)
  (T.steps ?? []).forEach((st, i) => {
    const north = st.n[1] < -0.5, p = north ? 0.75 : 0.35;
    for (const [e, se] of [[0, st.s0 + 0.04], [1, st.s1 - 0.04]]) {
      if (hs(i, e) > p) continue;
      for (const d of [st.d0 + 0.05, st.d1 - 0.05]) { if (hs(i * 3 + e, d) > 0.55) continue;
        const r = 0.02 + hs(i, d * 7) * 0.02;
        add(st.o[0] + st.r[0] * se + st.n[0] * d, st.y, st.o[1] + st.r[1] * se + st.n[1] * d, r, Math.atan2(st.r[0], st.r[1]), 1.3); }
    }
  });
  // a fuzzy moss surface: a 32 px canvas of tiny shoots, light tips over dark gaps, tiled over each cushion
  const mc = document.createElement('canvas'); mc.width = mc.height = 32; const mg = mc.getContext('2d'); mg.fillStyle = '#7a7a7a'; mg.fillRect(0, 0, 32, 32);
  for (let k = 0; k < 260; k++) { const v = 70 + rn() * 185 | 0; mg.fillStyle = `rgb(${v},${v},${v * 0.9 | 0})`; mg.fillRect(rn() * 32 | 0, rn() * 32 | 0, 1, rn() < 0.5 ? 1 : 2); }
  const mtex = new THREE.CanvasTexture(mc); mtex.wrapS = mtex.wrapT = THREE.RepeatWrapping; mtex.magFilter = THREE.NearestFilter; mtex.colorSpace = THREE.SRGBColorSpace;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
  const MC = ['#3f5a1e', '#4a6524', '#33491c', '#56702a', '#2f4419', '#5b6a26'];
  const mm = new THREE.InstancedMesh(cushion, new THREE.MeshLambertMaterial({ vertexColors: true, map: mtex, color: 0xffffff }), Math.max(1, moss.length));
  moss.forEach((o, k) => { q.setFromEuler(e.set(0, o.along + (o.rot - 3.14) * 0.25, 0)); p.set(o.x, o.y, o.z); sc.set(o.r * o.stretch, o.r, o.r);
    mm.setMatrixAt(k, m4.compose(p, q, sc)); mm.setColorAt(k, c.set(MC[Math.floor(o.t * MC.length)])); });
  mm.count = moss.length; mm.userData.near = 30; mm.receiveShadow = true; mm.computeBoundingSphere(); scene.add(mm);
  const gm = new THREE.InstancedMesh(tuft, new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide }), Math.max(1, grass.length));
  grass.forEach((o, k) => { q.setFromEuler(e.set(0, o.rot, 0)); p.set(o.x, o.y, o.z); sc.set(o.h, o.h, o.h); gm.setMatrixAt(k, m4.compose(p, q, sc)); });
  gm.count = grass.length; gm.receiveShadow = true; gm.computeBoundingSphere(); scene.add(gm);
  return { moss: moss.length, grass: grass.length, list: moss.slice(0, 6).map(o => [+o.x.toFixed(2), +o.y.toFixed(2), +o.z.toFixed(2)]) };
}
