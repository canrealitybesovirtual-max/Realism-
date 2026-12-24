// Cendrevoir: the sun's shadow map is drawn again every few seconds (the sun moves half a degree, a gate swings), and all of the
// town went into it in one frame: five hundred draws, a million triangles, a missed frame each time in the headset. Here it is
// drawn into a second map a dozenth at a time, with the sun held still, while the picture goes on using the first; when the last
// piece is in, the two change places. At once, as before: the first time, after a jump of the clock or of yourself.
export function slowShade(THREE, renderer, scene, shade) {
  const sm = renderer.shadowMap, S = { on: true, share: 130e3, slices: 0, job: null, done: 0 }, J = { all: [], cut: [], at: 0, L: new THREE.Matrix4(), T: new THREE.Matrix4(), M: new THREE.Matrix4() };
  const l0 = new THREE.Matrix4(), t0 = new THREE.Matrix4(), m0 = new THREE.Matrix4(), dir = new THREE.Vector3(), was = new THREE.Vector3(9, 9, 9), eye = new THREE.Vector3(), eyeWas = new THREE.Vector3(1e6, 0, 0); let spare = null, again = false;
  const cost = o => { const g = o.geometry, n = g.index ? g.index.count : g.attributes.position?.count ?? 0; return Math.min(n, g.drawRange.count) / 3 * (o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? Math.min(g.instanceCount, 1e5) : 1) + 800; }, noClear = () => { };
  const pick = o => { if (!o.visible) return; if (o.castShadow && (o.isMesh || o.isLine || o.isPoints)) J.all.push(o); for (let i = 0; i < o.children.length; i++) pick(o.children[i]); };
  // true when it has taken care of the map in this frame; prep / tidy = what sight.mjs does round every drawing of it
  S.step = (self, lights, camera, prep, tidy) => {
    const L = lights[0], sh = L.shadow, ask = sm.needsUpdate; if (lights.length !== 1 || !S.on || sm.autoUpdate) return false;
    dir.setFromMatrixPosition(L.matrixWorld).sub(eye.setFromMatrixPosition(L.target.matrixWorld)).normalize(); eye.setFromMatrixPosition(camera.matrixWorld); const jump = eye.distanceToSquared(eyeWas) > 150; eyeWas.copy(eye);
    if (!sh.map || (ask && (jump || dir.angleTo(was) > 0.05)) || (S.job && spare && (spare.width !== sh.map.width))) { S.job = null; again = false; if (!ask) return false; was.copy(dir); return false; }
    if (!S.job && !ask) return false;
    prep();
    if (!S.job) { was.copy(dir); again = false; J.all.length = J.cut.length = 0; pick(scene); let c = 0; J.all.forEach((o, i) => { if (c > 0 && c + cost(o) > S.share) { J.cut.push(i); c = 0; } c += cost(o); }); J.cut.push(J.all.length); J.at = 0; J.L.copy(L.matrixWorld); J.T.copy(L.target.matrixWorld);
      if (!spare || spare.width !== sh.map.width) { spare?.dispose(); spare = new THREE.WebGLRenderTarget(sh.map.width, sh.map.height, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); spare.texture.name = 'sun.shadowMap2'; } S.job = J; }
    else if (ask) again = true;
    const a = J.at ? J.cut[J.at - 1] : 0, b = J.cut[J.at], held = J.held ??= []; held.length = 0; for (let i = 0; i < J.all.length; i++) { const o = J.all[i]; if ((i < a || i >= b) && o.castShadow) { o.castShadow = false; held.push(o); } }
    const map = sh.map, clear = renderer.clear; sh.map = spare; m0.copy(sh.matrix); l0.copy(L.matrixWorld); t0.copy(L.target.matrixWorld); L.matrixWorld.copy(J.L); L.target.matrixWorld.copy(J.T); if (J.at) renderer.clear = noClear; sm.needsUpdate = sh.needsUpdate = true;
    try { shade.call(self, lights, scene, camera); } finally { renderer.clear = clear; for (const o of held) o.castShadow = true; J.M.copy(sh.matrix); sh.matrix.copy(m0); sh.map = map; L.matrixWorld.copy(l0); L.target.matrixWorld.copy(t0); S.slices++; tidy(); }
    if (++J.at >= J.cut.length) { sh.map = spare; spare = map; sh.matrix.copy(J.M); S.job = null; S.done++; J.all.length = 0; if (again) { again = false; sm.needsUpdate = sh.needsUpdate = true; } }
    return true; };
  return S;
}
