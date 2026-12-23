// Cendrevoir: October spider webs (the garden spiders' season). Orb webs strung where spiders really build: across
// the top corner of a ground-floor window reveal, inside the lower corner of a Sheffield bike hoop, between a bench's
// leg and the ground under the seat. A web is all but invisible at noon and shows silver with dew in the morning (the
// opacity follows the hour and the dew, as on the lawns). One instanced draw, a two-cell atlas (a corner web anchored on
// two sides, a free orb web anchored all round).
export function makeWebs(THREE, scene, P, T) {
  const H = (a, b) => { const h = Math.sin(a * 91.17 + b * 213.43) * 43758.5453; return h - Math.floor(h); };
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g = cv.getContext('2d');
  g.strokeStyle = 'rgba(245,247,250,0.95)'; g.lineWidth = 1.2;
  const web = (ox, oy, cx, cy, R, anchors, nS, a0, a1) => {
    for (const [ax, ay] of anchors) { g.beginPath(); g.moveTo(ox + cx, oy + cy); g.lineTo(ox + ax, oy + ay); g.stroke(); }          // frame threads
    const sp = []; for (let k = 0; k < nS; k++) sp.push(a0 + (a1 - a0) * k / (nS - (a1 - a0 > 6 ? 0 : 1)));
    for (const a of sp) { g.beginPath(); g.moveTo(ox + cx, oy + cy); g.lineTo(ox + cx + Math.cos(a) * R, oy + cy + Math.sin(a) * R); g.stroke(); }   // radii
    g.beginPath(); let first = true;                                                                     // the capture spiral
    for (let t = 0; t < 1; t += 0.004) { const a = a0 + (a1 - a0) * ((t * 18) % 1), r = R * (0.12 + 0.88 * t) * (0.94 + 0.06 * Math.sin(a * 7)), x = ox + cx + Math.cos(a) * r, y = oy + cy + Math.sin(a) * r;
      if (first || (t * 18) % 1 < 0.004 * 18) { g.moveTo(x, y); first = false; } else g.lineTo(x, y); }
    g.stroke(); g.fillStyle = 'rgba(60,48,30,0.9)'; g.fillRect(ox + cx - 2, oy + cy - 2, 4, 4);               // the spider at the hub
  };
  web(0, 0, 54, 54, 52, [[0, 40], [40, 0], [0, 124], [124, 0]], 14, Math.PI * 0.5 - 0.2, Math.PI * 2.0 + 0.2);   // corner web: anchored on the top and left edges
  web(128, 0, 64, 62, 52, [[0, 20], [128, 30], [10, 128], [120, 124], [64, 0]], 18, 0, Math.PI * 2);           // orb web
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.4, emissive: 0x202428 });
  const geo = new THREE.PlaneGeometry(1, 1), aC = [], mats = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), V = (x, y, z) => new THREE.Vector3(x, y, z), up = V(0, 1, 0);
  const add = (p, quat, sx, sy, cell) => { mats.push(m4.compose(p, quat, V(sx, sy, 1)).clone()); aC.push(cell); };
  // window reveals: the top corner, across the reveal mouth (a corner web, mirrored for the right-hand corner)
  (T.windows ?? []).forEach((w, i) => {
    if (w.attic || w.q[0][1] > 2.2 || H(i, 1) > 0.12) return;
    const [a, b, c] = w.q, right = H(i, 2) < 0.5, top = right ? c : b, other = right ? b : c, n = V(...w.n);
    const ax = V(other[0] - top[0], 0, other[2] - top[2]).normalize(), s = 0.2 + H(i, 3) * 0.14;
    const p = V(...top).addScaledVector(ax, s / 2).add(V(0, -s / 2, 0)).addScaledVector(n, 0.05);
    const sg = Math.sign(new THREE.Vector3().crossVectors(ax, up).dot(n)) || 1;          // a right-handed frame; the web's corner on the window's
    q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ax.clone().multiplyScalar(sg), up, n));
    add(p, q, s * sg, s, 0);
  });
  // bike hoops: an orb web inside the hoop, between a leg and the paving
  P.BIKE_STANDS.forEach((b, i) => {
    if (H(i, 11) > 0.5) return;
    const yaw = b.along === 'z' ? Math.PI / 2 : 0, sd = H(i, 12) < 0.5 ? -1 : 1, lx = sd * 0.19, s = 0.26;
    q.setFromAxisAngle(up, yaw); const off = V(lx, (b.y ?? 0.12) + 0.15, 0).applyQuaternion(q);
    add(V(b.p[0], 0, b.p[1]).add(off), q.clone(), s, s, 1);
  });
  // benches: between a front leg and the ground, under the seat
  P.BENCHES.forEach((b, i) => {
    if (H(i, 21) > 0.3) return;
    const yaw = Math.atan2(-b.face[0], -b.face[1]), sd = H(i, 22) < 0.5 ? -1 : 1;
    q.setFromAxisAngle(up, yaw); const off = V(sd * 0.66, 0.24, -0.18).applyQuaternion(q);
    add(V(b.p[0], b.y ?? 0, b.p[1]).add(off), q.clone(), sd * 0.28, 0.4, 1);
  });
  geo.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(aC), 1));
  mat.onBeforeCompile = sh => { sh.vertexShader = 'attribute float aC;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv.x = (vMapUv.x + aC) / 2.0;\n#endif'); };
  mat.customProgramCacheKey = () => 'webs1';
  const im = new THREE.InstancedMesh(geo, mat, mats.length); mats.forEach((m, i) => im.setMatrixAt(i, m)); im.computeBoundingSphere(); scene.add(im);
  // silver with dew in the morning, faint by day, a glint against the low sun
  function update(min, wet, sunK) {
    const dew = Math.max(0, Math.min(1, (min - 300) / 60)) * Math.max(0, Math.min(1, (660 - min) / 90));
    mat.opacity = Math.min(0.95, 0.28 + 0.6 * Math.max(dew, wet * 0.8)); mat.emissive.setScalar(0.06 + 0.12 * dew * sunK);
  }
  return { update, im, n: mats.length, at: mats.filter((m, i) => i % 9 === 0).map(m => { const e = m.elements; return [+e[12].toFixed(2), +e[13].toFixed(2), +e[14].toFixed(2), aC[mats.indexOf(m)]]; }) };
}
